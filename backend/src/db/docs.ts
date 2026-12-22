import type { DatabaseSync } from 'node:sqlite';
import { nextCounter } from './counters.ts';

export const DOC_NAMES = [
  'products',
  'categories',
  'customers',
  'suppliers',
  'purchases',
  'promotions',
  'heldTickets',
  'tables',
  'oven',
  'config',
] as const;
export type DocName = (typeof DOC_NAMES)[number];

export function isDocName(name: string): name is DocName {
  return (DOC_NAMES as readonly string[]).includes(name);
}

export class RevConflictError extends Error {
  constructor(public readonly currentRev: number) {
    super('Conflicto de revisión');
    this.name = 'RevConflictError';
  }
}

export function getDoc(db: DatabaseSync, name: string): { rev: number; value: unknown } {
  const row = db.prepare('SELECT rev, json FROM docs WHERE name = ?').get(name) as
    | { rev: number; json: string }
    | undefined;
  return row ? { rev: row.rev, value: JSON.parse(row.json) } : { rev: 0, value: null };
}

/** Conserva signature.encryptedPayload guardado si el valor entrante no lo trae. */
function keepConfigSecret(incoming: unknown, stored: unknown): unknown {
  const isObj = (v: unknown): v is Record<string, any> => !!v && typeof v === 'object' && !Array.isArray(v);
  if (!isObj(incoming) || !isObj(stored) || !isObj(stored.signature)) return incoming;
  const secret = stored.signature.encryptedPayload;
  if (secret === undefined) return incoming;
  if (isObj(incoming.signature) && incoming.signature.encryptedPayload !== undefined) return incoming;
  if (incoming.signature !== undefined && !isObj(incoming.signature)) return incoming;
  return { ...incoming, signature: { ...(incoming.signature ?? {}), encryptedPayload: secret } };
}

/**
 * Escribe un documento si `expectedRev` coincide con la revisión guardada.
 * Funciona dentro de una transacción existente o abre una propia.
 */
export function putDoc(db: DatabaseSync, name: string, value: unknown, expectedRev: number): { rev: number } {
  const own = !db.isTransaction;
  if (own) db.exec('BEGIN IMMEDIATE');
  try {
    const row = db.prepare('SELECT rev, json FROM docs WHERE name = ?').get(name) as
      | { rev: number; json: string }
      | undefined;
    const currentRev = row?.rev ?? 0;
    if (currentRev !== expectedRev) throw new RevConflictError(currentRev);
    const finalValue =
      name === 'config' && row ? keepConfigSecret(value, JSON.parse(row.json)) : value;
    const rev = currentRev + 1;
    const seq = nextCounter(db, 'change_seq');
    db.prepare(
      `INSERT INTO docs (name, rev, json, change_seq) VALUES (?, ?, ?, ?)
       ON CONFLICT(name) DO UPDATE SET rev = excluded.rev, json = excluded.json, change_seq = excluded.change_seq`,
    ).run(name, rev, JSON.stringify(finalValue ?? null), seq);
    if (own) db.exec('COMMIT');
    return { rev };
  } catch (err) {
    if (own && db.isTransaction) db.exec('ROLLBACK');
    throw err;
  }
}

/** Quita secretos de un documento antes de enviarlo al cliente. */
export function redactDoc(name: string, value: unknown): unknown {
  if (name !== 'config' || !value || typeof value !== 'object') return value;
  const cfg = value as Record<string, any>;
  if (!cfg.signature || typeof cfg.signature !== 'object' || !('encryptedPayload' in cfg.signature)) return value;
  const { encryptedPayload: _omit, ...signature } = cfg.signature;
  return { ...cfg, signature };
}

export function currentCursor(db: DatabaseSync): number {
  const row = db.prepare("SELECT value FROM counters WHERE key = 'change_seq'").get() as
    | { value: number }
    | undefined;
  return row?.value ?? 0;
}

export function docsSince(db: DatabaseSync, since: number): Record<string, { rev: number; value: unknown }> {
  const rows = db
    .prepare('SELECT name, rev, json FROM docs WHERE change_seq > ? ORDER BY name')
    .all(since) as { name: string; rev: number; json: string }[];
  const out: Record<string, { rev: number; value: unknown }> = {};
  for (const r of rows) out[r.name] = { rev: r.rev, value: redactDoc(r.name, JSON.parse(r.json)) };
  return out;
}

/** Revisión actual de cada documento (0 si nunca se escribió). */
export function docRevs(db: DatabaseSync): Record<DocName, number> {
  const out = Object.fromEntries(DOC_NAMES.map((n) => [n, 0])) as Record<DocName, number>;
  const rows = db.prepare('SELECT name, rev FROM docs').all() as { name: string; rev: number }[];
  for (const r of rows) if (isDocName(r.name)) out[r.name] = r.rev;
  return out;
}

export function entitiesSince(
  db: DatabaseSync,
  table: 'orders' | 'credit_notes' | 'shifts' | 'kardex' | 'shift_closures',
  since: number,
): unknown[] {
  const rows = db
    .prepare(`SELECT json FROM ${table} WHERE change_seq > ? ORDER BY change_seq, rowid`)
    .all(since) as { json: string }[];
  return rows.map((r) => JSON.parse(r.json));
}
