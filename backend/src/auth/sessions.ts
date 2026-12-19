import { createHash, randomBytes } from 'node:crypto';
import type { DatabaseSync } from 'node:sqlite';

export const ROLES = ['Administrador', 'Cajero', 'Cocina', 'Bodega'] as const;
export type Role = (typeof ROLES)[number];

export const SESSION_TTL_MS = 12 * 60 * 60 * 1000;

export interface SessionUser {
  id: string;
  role: Role;
}

export function hashToken(token: string): string {
  return createHash('sha256').update(token).digest('hex');
}

/** Crea una sesión: token aleatorio de 32 bytes; en la base solo queda su SHA-256. */
export function createSession(db: DatabaseSync, userId: string): { token: string; expiresAt: string } {
  const token = randomBytes(32).toString('hex');
  const expiresAt = new Date(Date.now() + SESSION_TTL_MS).toISOString();
  db.prepare('DELETE FROM sessions WHERE expires_at <= ?').run(new Date().toISOString());
  db.prepare('INSERT INTO sessions (token_hash, user_id, expires_at) VALUES (?, ?, ?)')
    .run(hashToken(token), userId, expiresAt);
  return { token, expiresAt };
}

/** Usuario de la sesión si el token existe, no venció y el usuario sigue activo. */
export function getSessionUser(db: DatabaseSync, token: string): SessionUser | null {
  if (!/^[0-9a-f]{64}$/.test(token)) return null;
  const row = db.prepare(
    `SELECT s.expires_at AS expiresAt, u.id AS id, u.role AS role, u.active AS active
       FROM sessions s JOIN users u ON u.id = s.user_id
      WHERE s.token_hash = ?`,
  ).get(hashToken(token)) as { expiresAt: string; id: string; role: string; active: number } | undefined;
  if (!row) return null;
  if (!(Date.parse(row.expiresAt) > Date.now())) return null;
  if (row.active !== 1) return null;
  if (!(ROLES as readonly string[]).includes(row.role)) return null;
  return { id: row.id, role: row.role as Role };
}

export function deleteSession(db: DatabaseSync, token: string): void {
  db.prepare('DELETE FROM sessions WHERE token_hash = ?').run(hashToken(token));
}

/** Borra las sesiones del usuario; `keepTokenHash` conserva una (la de quien hace el cambio). */
export function deleteUserSessions(db: DatabaseSync, userId: string, keepTokenHash: string | null = null): void {
  if (keepTokenHash) {
    db.prepare('DELETE FROM sessions WHERE user_id = ? AND token_hash <> ?').run(userId, keepTokenHash);
  } else {
    db.prepare('DELETE FROM sessions WHERE user_id = ?').run(userId);
  }
}

/** Extrae el token de `Authorization: Bearer <token>`. */
export function bearerToken(header: unknown): string {
  const value = typeof header === 'string' ? header : '';
  return value.startsWith('Bearer ') ? value.slice(7).trim() : '';
}
