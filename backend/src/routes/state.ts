import { Router } from 'express';
import type { DatabaseSync } from 'node:sqlite';
import type { PosState, SystemConfig } from '../../../src/types/pos';
import { requireAuth, requireRole } from '../auth/middleware.ts';
import { nextCounter } from '../db/counters.ts';
import { currentCursor, docRevs, getDoc, putDoc, redactDoc } from '../db/docs.ts';
import { withoutCreditNoteXml, withoutOrderXml } from '../db/sriXml.ts';

const isObj = (v: unknown): v is Record<string, any> => !!v && typeof v === 'object' && !Array.isArray(v);

/** Quita (a cualquier profundidad) las claves `password` y `pass`. */
function stripPasswords(v: unknown): unknown {
  if (Array.isArray(v)) return v.map(stripPasswords);
  if (!isObj(v)) return v;
  const out: Record<string, unknown> = {};
  for (const [k, val] of Object.entries(v)) {
    if (k === 'password' || k === 'pass') continue;
    out[k] = stripPasswords(val);
  }
  return out;
}

/** Config apta para el cliente: sin el .p12 cifrado ni contraseñas SMTP. */
export function publicConfig(config: unknown): unknown {
  const redacted = redactDoc('config', config);
  if (!isObj(redacted)) return redacted;
  const admin = isObj(redacted.admin) ? redacted.admin : undefined;
  if (!admin) return redacted;
  const smtp = isObj(admin.smtp) ? admin.smtp : {};
  return {
    ...redacted,
    admin: { ...admin, smtp: { ...(stripPasswords(smtp) as object), configured: Boolean(smtp.host) } },
  };
}

const rows = (db: DatabaseSync, sql: string): unknown[] =>
  (db.prepare(sql).all() as { json: string }[]).map((r) => JSON.parse(r.json));

const counter = (db: DatabaseSync, key: string): number =>
  (db.prepare('SELECT value FROM counters WHERE key = ?').get(key) as { value: number } | undefined)?.value ?? 0;

/**
 * Ensambla el PosState desde tablas y documentos (sin secretos). Llamar dentro de una transacción de lectura.
 * Los documentos los siembra seedDocs al arrancar: aquí no hay datos de ejemplo de respaldo, para que el
 * cliente vea exactamente lo que el servidor usa al vender.
 */
export function buildState(db: DatabaseSync): PosState {
  const arr = <T>(name: string): T[] => {
    const { value } = getDoc(db, name);
    return Array.isArray(value) ? (value as T[]) : [];
  };
  const ovenDoc = getDoc(db, 'oven');
  const oven = isObj(ovenDoc.value) ? ovenDoc.value : {};
  const config = publicConfig(getDoc(db, 'config').value) as PosState['config'];

  const shiftRow = db
    .prepare("SELECT json FROM shifts ORDER BY (status = 'open') DESC, opened_at DESC, rowid DESC LIMIT 1")
    .get() as { json: string } | undefined;
  const currentShift = shiftRow ? (JSON.parse(shiftRow.json) as PosState['currentShift']) : undefined;
  const maxFolio = (db.prepare('SELECT MAX(folio) AS m FROM orders').get() as { m: number | null }).m ?? 0;
  const shiftCount = (db.prepare('SELECT COUNT(*) AS n FROM shifts').get() as { n: number }).n;
  const nextFolio = Math.max(counter(db, 'folio'), maxFolio) + 1;
  const hasComandaCounter = db.prepare("SELECT 1 FROM counters WHERE key = 'comanda'").get() !== undefined;
  const cfgComandaNext =
    typeof config?.admin?.nextComandaSeq === 'number' && Number.isInteger(config.admin.nextComandaSeq) && config.admin.nextComandaSeq >= 1
      ? config.admin.nextComandaSeq
      : 1;
  const nextComandaSeq = hasComandaCounter
    ? counter(db, 'comanda') + 1
    : Math.max(nextFolio, cfgComandaNext);

  return {
    version: 3,
    products: arr('products'),
    categories: arr('categories'),
    orders: rows(db, 'SELECT json FROM orders ORDER BY folio DESC').map(withoutOrderXml) as PosState['orders'],
    creditNotes: rows(db, 'SELECT json FROM credit_notes ORDER BY created_at DESC, rowid DESC').map(
      withoutCreditNoteXml,
    ) as PosState['creditNotes'],
    heldTickets: arr('heldTickets'),
    tables: arr('tables'),
    customers: arr('customers'),
    suppliers: arr('suppliers'),
    purchases: arr('purchases'),
    promotions: arr('promotions'),
    kardex: rows(db, 'SELECT json FROM kardex ORDER BY id DESC') as PosState['kardex'],
    nextFolio,
    nextComandaSeq,
    ovenAvailable: typeof oven.ovenAvailable === 'number' ? oven.ovenAvailable : 0,
    ovenCookedToday: typeof oven.ovenCookedToday === 'number' ? oven.ovenCookedToday : 0,
    ovenBatches: Array.isArray(oven.ovenBatches) ? oven.ovenBatches : [],
    registerOpen: currentShift?.status === 'open',
    registerOpenedAt: currentShift?.openedAt ?? '',
    openingFloat: currentShift?.openingCash ?? 0,
    currentShift,
    nextShiftSeq: Math.max(counter(db, 'shift'), shiftCount) + 1,
    cashMovements: currentShift?.movements ?? [],
    shiftClosures: rows(db, 'SELECT json FROM shift_closures ORDER BY closed_at DESC, rowid DESC') as PosState['shiftClosures'],
    config,
  };
}

export function createStateRouter(db: DatabaseSync): Router {
  const router = Router();
  router.get('/api/state', requireAuth(db), (_req, res) => {
    db.exec('BEGIN');
    try {
      res.json({ cursor: currentCursor(db), revs: docRevs(db), state: buildState(db) });
    } finally {
      db.exec('COMMIT');
    }
  });

  router.post('/api/state/reset', requireAuth(db), requireRole('Administrador'), (req, res) => {
    const scope = (req.body as { scope?: string } | undefined)?.scope === 'operations' ? 'operations' : 'all';
    db.exec('BEGIN IMMEDIATE');
    try {
      db.exec(`
        DELETE FROM order_items;
        DELETE FROM orders;
        DELETE FROM credit_note_items;
        DELETE FROM credit_notes;
        DELETE FROM cash_movements;
        DELETE FROM shift_closures;
        DELETE FROM shifts;
        DELETE FROM kardex;
        DELETE FROM counters WHERE key IN ('folio', 'comanda', 'shift', 'imported') OR key LIKE 'seq:%';
      `);
      nextCounter(db, 'change_seq');

      const resetDoc = (name: string, value: unknown) => {
        const cur = getDoc(db, name);
        putDoc(db, name, value, cur.rev);
      };

      resetDoc('purchases', []);
      resetDoc('heldTickets', []);
      resetDoc('oven', { ovenAvailable: 0, ovenCookedToday: 0, ovenBatches: [] });

      if (scope === 'all') {
        resetDoc('tables', []);
        resetDoc('products', []);
        resetDoc('promotions', []);
        resetDoc('suppliers', []);
        resetDoc('customers', [
          {
            id: 'cust-cf',
            idType: 'consumidor_final',
            identification: '9999999999999',
            name: 'CONSUMIDOR FINAL',
            email: '',
            phone: '',
            address: '',
            createdAt: '2026-01-01T00:00:00.000Z',
          },
        ]);
      } else {
        const curTablesDoc = getDoc(db, 'tables').value;
        const existingTables = Array.isArray(curTablesDoc)
          ? (curTablesDoc as Record<string, unknown>[]).map((t) => ({
              id: t.id,
              number: t.number,
              name: t.name,
              ...(t.capacity !== undefined ? { capacity: t.capacity } : {}),
              status: 'libre',
            }))
          : [];
        resetDoc('tables', existingTables);
      }

      const cfgDoc = getDoc(db, 'config');
      if (isObj(cfgDoc.value)) {
        const cfg = cfgDoc.value as SystemConfig;
        const emissionPoints = Array.isArray(cfg.emissionPoints)
          ? cfg.emissionPoints.map((ep) => ({
              ...ep,
              nextInvoiceSeq: 1,
              nextCreditNoteSeq: 1,
              sequentials: { '01': 0, '02': 0, '03': 0, '04': 0, '05': 0, '06': 0, '07': 0 },
            }))
          : cfg.emissionPoints;
        const admin = isObj(cfg.admin)
          ? (() => {
              const { nextComandaSeq: _nc, comandaSeqUpdatedAt: _ts, ...rest } = cfg.admin;
              return rest;
            })()
          : cfg.admin;
        putDoc(db, 'config', { ...cfg, emissionPoints, admin }, cfgDoc.rev);
      }

      const state = buildState(db);
      db.exec('COMMIT');
      res.json({ ok: true, state });
    } catch (err) {
      if (db.isTransaction) db.exec('ROLLBACK');
      throw err;
    }
  });

  return router;
}
