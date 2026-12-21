import { Router } from 'express';
import type { DatabaseSync } from 'node:sqlite';
import type { PosState } from '../../../src/types/pos';
import { requireAuth } from '../auth/middleware.ts';
import { currentCursor, docRevs, getDoc, redactDoc } from '../db/docs.ts';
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
  return router;
}
