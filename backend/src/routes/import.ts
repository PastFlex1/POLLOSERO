import express, { Router, type RequestHandler } from 'express';
import type { DatabaseSync } from 'node:sqlite';
import { createInitialPosState } from '../../../src/data/seedData';
import type { PosState } from '../../../src/types/pos';
import { normalizeTaxRegime } from '../../../src/utils/sriConfigLogic';
import { requireAuth, requireRole } from '../auth/middleware.ts';
import { nextCounter } from '../db/counters.ts';
import { putDoc } from '../db/docs.ts';

/** Una importación trae todo el localStorage; el límite global (5 MB) se amplía solo para esta ruta. */
export const IMPORT_BODY_LIMIT = '25mb';

/** Se monta en app.ts antes del parser global: autentica y luego lee el cuerpo con el límite ampliado. */
export function importBodyParser(db: DatabaseSync): RequestHandler[] {
  return [requireAuth(db), requireRole('Administrador'), express.json({ limit: IMPORT_BODY_LIMIT })];
}

class ImportError extends Error {
  constructor(
    public readonly status: 400 | 409,
    message: string,
  ) {
    super(message);
  }
}

const isObj = (v: unknown): v is Record<string, any> => !!v && typeof v === 'object' && !Array.isArray(v);
const list = (v: unknown, name: string): any[] => {
  if (v === undefined) return [];
  if (!Array.isArray(v)) throw new ImportError(400, `${name} debe ser un arreglo`);
  return v;
};

/** Normaliza un PosState entrante con los mismos valores por omisión que loadPosState (sin tocar window). */
function normalize(raw: unknown): PosState {
  if (!isObj(raw) || raw.version !== 3) throw new ImportError(400, 'Estado inválido: se requiere version 3');
  const d = createInitialPosState();
  const cfg = isObj(raw.config) ? raw.config : null;
  const config = cfg
    ? {
        ...d.config,
        ...cfg,
        company: { ...d.config.company, ...cfg.company, taxRegime: normalizeTaxRegime(cfg.company?.taxRegime) },
        signature: { ...d.config.signature, ...cfg.signature },
        admin: { ...d.config.admin, ...cfg.admin, smtp: { ...d.config.admin.smtp!, ...cfg.admin?.smtp } },
      }
    : d.config;
  const orders = list(raw.orders, 'orders');
  const creditNotes = list(raw.creditNotes, 'creditNotes');
  const kardex = list(raw.kardex, 'kardex');
  const shiftClosures = list(raw.shiftClosures, 'shiftClosures');
  const ids = new Set<string>();
  const folios = new Set<number>();
  for (const o of orders) {
    if (!isObj(o) || typeof o.id !== 'string' || !o.id || !Number.isInteger(o.folio) || typeof o.createdAt !== 'string' || !Array.isArray(o.items)) {
      throw new ImportError(400, 'Venta inválida en el estado');
    }
    if (ids.has(o.id) || folios.has(o.folio)) throw new ImportError(400, 'Ventas duplicadas en el estado');
    ids.add(o.id);
    folios.add(o.folio);
  }
  const ncIds = new Set<string>();
  for (const n of creditNotes) {
    if (!isObj(n) || typeof n.id !== 'string' || !n.id || typeof n.createdAt !== 'string' || !Array.isArray(n.items)) {
      throw new ImportError(400, 'Nota de crédito inválida en el estado');
    }
    if (ncIds.has(n.id)) throw new ImportError(400, 'Notas de crédito duplicadas en el estado');
    ncIds.add(n.id);
  }
  for (const k of kardex) if (!isObj(k) || typeof k.productId !== 'string') throw new ImportError(400, 'Kardex inválido en el estado');
  const clIds = new Set<string>();
  for (const c of shiftClosures) {
    if (!isObj(c) || typeof c.id !== 'string' || !c.id || typeof c.closedAt !== 'string' || clIds.has(c.id)) {
      throw new ImportError(400, 'Cierre de turno inválido en el estado');
    }
    clIds.add(c.id);
  }
  const pick = (name: string, fallback: unknown[]) => (raw[name] === undefined ? fallback : list(raw[name], name));
  return {
    ...d,
    ...(raw as unknown as PosState),
    products: pick('products', d.products),
    categories: pick('categories', d.categories),
    customers: pick('customers', d.customers),
    suppliers: pick('suppliers', d.suppliers),
    purchases: pick('purchases', d.purchases),
    promotions: pick('promotions', d.promotions),
    heldTickets: pick('heldTickets', []),
    tables: pick('tables', []),
    orders,
    creditNotes,
    kardex,
    shiftClosures,
    config,
  } as PosState;
}

const counterValue = (db: DatabaseSync, key: string): number =>
  (db.prepare('SELECT value FROM counters WHERE key = ?').get(key) as { value: number } | undefined)?.value ?? 0;

function setCounterAtLeast(db: DatabaseSync, key: string, value: number): void {
  db.prepare(
    `INSERT INTO counters(key, value) VALUES (?, ?)
     ON CONFLICT(key) DO UPDATE SET value = MAX(value, excluded.value)`,
  ).run(key, Math.max(0, Math.floor(value)));
}

export function importState(db: DatabaseSync, raw: unknown): Record<string, number> {
  const s = normalize(raw);
  db.exec('BEGIN IMMEDIATE');
  try {
    const existing = db
      .prepare('SELECT (SELECT COUNT(*) FROM orders) + (SELECT COUNT(*) FROM credit_notes) + (SELECT COUNT(*) FROM shifts) AS n')
      .get() as { n: number };
    if (existing.n > 0 || counterValue(db, 'imported') === 1) {
      throw new ImportError(409, 'Ya existen ventas, notas de crédito o turnos: la importación solo se permite una vez');
    }

    const oven = { ovenAvailable: s.ovenAvailable, ovenCookedToday: s.ovenCookedToday, ovenBatches: s.ovenBatches };
    const docs: Record<string, unknown> = {
      products: s.products,
      categories: s.categories,
      customers: s.customers,
      suppliers: s.suppliers,
      purchases: s.purchases,
      promotions: s.promotions,
      heldTickets: s.heldTickets,
      tables: s.tables ?? [],
      oven,
      config: s.config,
    };
    for (const [name, value] of Object.entries(docs)) {
      const row = db.prepare('SELECT rev FROM docs WHERE name = ?').get(name) as { rev: number } | undefined;
      putDoc(db, name, value, row?.rev ?? 0);
    }

    // Turno: el actual del estado, o uno abierto sintetizado como hace loadPosState.
    let shift = s.currentShift;
    if (!shift && s.registerOpen) {
      shift = {
        id: 'shift-migrated',
        shiftNumber: `T-${String(s.shiftClosures.length + 1).padStart(3, '0')}`,
        status: 'open',
        openedAt: s.registerOpenedAt,
        openedBy: s.config.users?.[0]?.name ?? 'Cajero',
        openingCash: s.openingFloat,
        movements: s.cashMovements ?? [],
      } as PosState['currentShift'];
    }
    const openIso = shift?.openedAt ?? '';

    // Cronológico (más antiguas primero) para que los ids autoincrementales conserven el orden.
    const insOrder = db.prepare(
      'INSERT INTO orders (id, folio, created_at, status, shift_id, json, change_seq) VALUES (?, ?, ?, ?, ?, ?, ?)',
    );
    const insItem = db.prepare('INSERT INTO order_items (order_id, product_id, quantity, unit_price, json) VALUES (?, ?, ?, ?, ?)');
    for (const o of [...s.orders].reverse()) {
      const inShift = shift?.status === 'open' && o.createdAt >= openIso;
      insOrder.run(o.id, o.folio, o.createdAt, String(o.status ?? ''), inShift ? shift!.id : null, JSON.stringify(o), nextCounter(db, 'change_seq'));
      for (const ci of o.items) insItem.run(o.id, String(ci.productId ?? ''), Number(ci.quantity) || 0, Number(ci.unitPrice) || 0, JSON.stringify(ci));
    }
    const insNote = db.prepare(
      'INSERT INTO credit_notes (id, number, created_at, status, order_id, shift_id, json, change_seq) VALUES (?, ?, ?, ?, ?, NULL, ?, ?)',
    );
    const insNoteItem = db.prepare(
      'INSERT INTO credit_note_items (credit_note_id, product_id, quantity, unit_price, json) VALUES (?, ?, ?, ?, ?)',
    );
    for (const n of [...s.creditNotes].reverse()) {
      insNote.run(n.id, String(n.creditNoteNumber ?? ''), n.createdAt, String(n.sriStatus ?? ''), n.affectedOrderId ?? null, JSON.stringify(n), nextCounter(db, 'change_seq'));
      for (const it of n.items) insNoteItem.run(n.id, String(it.productId ?? ''), Number(it.quantity) || 0, Number(it.unitPrice) || 0, JSON.stringify(it));
    }
    const insKdx = db.prepare('INSERT INTO kardex (product_id, type, quantity, reference, created_at, json) VALUES (?, ?, ?, ?, ?, ?)');
    for (const k of [...s.kardex].reverse()) {
      insKdx.run(k.productId, String(k.type ?? ''), Number(k.qtyOut) || Number(k.qtyIn) || 0, k.reference ?? null, String(k.createdAt ?? ''), JSON.stringify(k));
    }

    let shifts = 0;
    if (shift) {
      db.prepare('INSERT INTO shifts (id, opened_at, closed_at, status, json, change_seq) VALUES (?, ?, ?, ?, ?, ?)').run(
        shift.id,
        shift.openedAt,
        shift.closedAt ?? null,
        shift.status,
        JSON.stringify(shift),
        nextCounter(db, 'change_seq'),
      );
      const insMov = db.prepare('INSERT INTO cash_movements (id, shift_id, type, amount, created_at, json) VALUES (?, ?, ?, ?, ?, ?)');
      for (const m of shift.movements ?? []) insMov.run(m.id, shift.id, m.type, m.amount, m.createdAt, JSON.stringify(m));
      shifts = 1;
    }
    const insClosure = db.prepare('INSERT INTO shift_closures (id, shift_id, closed_at, json) VALUES (?, ?, ?, ?)');
    for (const c of [...s.shiftClosures].reverse()) {
      const sid = (c as { shiftId?: string }).shiftId ?? (shift && shift.shiftNumber === c.shiftNumber ? shift.id : c.id);
      insClosure.run(c.id, sid, c.closedAt, JSON.stringify(c));
    }

    const maxFolio = s.orders.reduce((m, o) => Math.max(m, o.folio), 0);
    setCounterAtLeast(db, 'folio', Math.max((Number(s.nextFolio) || 1) - 1, maxFolio));
    setCounterAtLeast(db, 'shift', Math.max((Number(s.nextShiftSeq) || 1) - 1, shifts));
    setCounterAtLeast(db, 'imported', 1);

    // Usuarios de config.users que aún no existen: sin PIN (el Administrador los asigna después).
    let users = 0;
    const findUser = db.prepare('SELECT 1 FROM users WHERE id = ? OR lower(username) = lower(?)');
    const insUser = db.prepare('INSERT INTO users (id, username, name, email, role, active, pin_hash) VALUES (?, ?, ?, ?, ?, ?, NULL)');
    const roles = ['Administrador', 'Cajero', 'Cocina', 'Bodega'];
    for (const u of Array.isArray(s.config.users) ? s.config.users : []) {
      if (!isObj(u) || typeof u.id !== 'string' || !u.id || typeof u.name !== 'string' || !roles.includes(u.role)) continue;
      const username = typeof u.username === 'string' && u.username.trim() ? u.username.trim() : null;
      if (findUser.get(u.id, username)) continue;
      insUser.run(u.id, username, u.name, typeof u.email === 'string' && u.email ? u.email : null, u.role, u.active === false ? 0 : 1);
      users++;
    }

    db.exec('COMMIT');
    return {
      orders: s.orders.length,
      creditNotes: s.creditNotes.length,
      kardex: s.kardex.length,
      shifts,
      closures: s.shiftClosures.length,
      users,
    };
  } catch (err) {
    if (db.isTransaction) db.exec('ROLLBACK');
    throw err;
  }
}

export function createImportRouter(db: DatabaseSync): Router {
  const router = Router();
  router.post('/api/import', requireAuth(db), requireRole('Administrador'), (req, res) => {
    try {
      const counts = importState(db, (req.body as { state?: unknown } | undefined)?.state);
      res.json({ ok: true, counts });
    } catch (err) {
      if (err instanceof ImportError) {
        res.status(err.status).json({ ok: false, error: err.message });
        return;
      }
      throw err;
    }
  });
  return router;
}
