import { randomInt } from 'node:crypto';
import type { DatabaseSync } from 'node:sqlite';
import { hashPin } from './passwords.ts';
import { deleteUserSessions } from './sessions.ts';

/**
 * Recuperación local de PIN: asigna un PIN aleatorio de 6 dígitos al usuario `username`
 * y revoca todas sus sesiones. No cambia rol ni estado activo. Devuelve el PIN en claro
 * (solo para mostrarlo una vez); en la base queda únicamente su hash.
 */
export function resetPin(db: DatabaseSync, username: string): string {
  const name = username.trim();
  let row = db.prepare('SELECT id FROM users WHERE username = ?').get(name) as { id: string } | undefined;
  if (!row) {
    const matches = db.prepare('SELECT id FROM users WHERE lower(username) = lower(?)').all(name) as { id: string }[];
    if (matches.length === 1) row = matches[0];
  }
  if (!row) throw new Error(`El usuario "${name}" no existe`);
  const pin = String(randomInt(0, 1_000_000)).padStart(6, '0');
  db.exec('BEGIN IMMEDIATE');
  try {
    db.prepare('UPDATE users SET pin_hash = ? WHERE id = ?').run(hashPin(pin), row.id);
    deleteUserSessions(db, row.id);
    db.exec('COMMIT');
  } catch (err) {
    if (db.isTransaction) db.exec('ROLLBACK');
    throw err;
  }
  return pin;
}
