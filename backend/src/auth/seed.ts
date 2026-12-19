import { randomInt } from 'node:crypto';
import type { DatabaseSync } from 'node:sqlite';
import { hashPin } from './passwords.ts';
import { ROLES } from './sessions.ts';

interface ConfigUser {
  id: string;
  name: string;
  username: string | null;
  email: string | null;
  role: string;
  active: boolean;
}

function readConfigUsers(db: DatabaseSync): ConfigUser[] {
  const row = db.prepare("SELECT json FROM docs WHERE name = 'config'").get() as { json: string } | undefined;
  if (!row) return [];
  let value: unknown;
  try {
    value = JSON.parse(row.json);
  } catch {
    return [];
  }
  return parseConfigUsers(value);
}

function parseConfigUsers(value: unknown): ConfigUser[] {
  const list = (value as { users?: unknown })?.users;
  if (!Array.isArray(list)) return [];
  const out: ConfigUser[] = [];
  const seen = new Set<string>();
  for (const u of list as Record<string, unknown>[]) {
    if (!u || typeof u.id !== 'string' || !u.id || typeof u.name !== 'string') continue;
    if (typeof u.role !== 'string' || !(ROLES as readonly string[]).includes(u.role)) continue;
    const username = typeof u.username === 'string' && u.username.trim() ? u.username.trim() : null;
    if (seen.has(u.id) || (username && seen.has(`@${username}`))) continue;
    seen.add(u.id);
    if (username) seen.add(`@${username}`);
    out.push({
      id: u.id,
      name: u.name,
      username,
      email: typeof u.email === 'string' && u.email ? u.email : null,
      role: u.role,
      active: u.active !== false,
    });
  }
  return out;
}

function randomPin(): string {
  return String(randomInt(0, 1_000_000)).padStart(6, '0');
}

function announcePin(username: string, pin: string): void {
  console.log(
    `[auth] PIN inicial del Administrador "${username}": ${pin} — anótelo, no se volverá a mostrar.`,
  );
}

/**
 * Primer arranque: si `users` está vacío, siembra desde `config.users` (sin PIN) y da un PIN
 * inicial aleatorio, impreso una sola vez, al primer Administrador activo. Si no hay ninguno,
 * crea el Administrador `admin` (id `user-admin`). El PIN nunca se guarda en claro.
 */
export function seedUsers(db: DatabaseSync): { username: string; pin: string } | null {
  const count = (db.prepare('SELECT COUNT(*) AS n FROM users').get() as { n: number }).n;
  if (count > 0) return null;

  const insert = db.prepare(
    'INSERT INTO users (id, username, name, email, role, active, pin_hash) VALUES (?, ?, ?, ?, ?, ?, ?)',
  );
  db.exec('BEGIN IMMEDIATE');
  try {
    // Se vuelve a contar con el bloqueo tomado: otro proceso pudo sembrar mientras esperábamos.
    if ((db.prepare('SELECT COUNT(*) AS n FROM users').get() as { n: number }).n > 0) {
      db.exec('COMMIT');
      return null;
    }
    const users = readConfigUsers(db);
    const admin = users.find((u) => u.role === 'Administrador' && u.active && u.username);
    const pin = randomPin();
    for (const u of users) {
      insert.run(u.id, u.username, u.name, u.email, u.role, u.active ? 1 : 0, u === admin ? hashPin(pin) : null);
    }
    let adminUsername = admin?.username ?? null;
    if (!admin) {
      const taken = users.some((u) => u.username === 'admin') || users.some((u) => u.id === 'user-admin');
      adminUsername = taken ? 'admin-inicial' : 'admin';
      insert.run(taken ? 'user-admin-inicial' : 'user-admin', adminUsername, 'Administrador', null, 'Administrador', 1, hashPin(pin));
    }
    db.exec('COMMIT');
    announcePin(adminUsername!, pin);
    return { username: adminUsername!, pin };
  } catch (err) {
    if (db.isTransaction) db.exec('ROLLBACK');
    throw err;
  }
}

/**
 * Tras guardar `config`: crea en `users` (sin PIN) los usuarios de `config.users` que aún no existen
 * y desactiva los que vienen con `active: false`. Nunca modifica nombre, rol ni PIN de los existentes.
 */
export function syncConfigUsers(db: DatabaseSync, configValue: unknown): void {
  const users = parseConfigUsers(configValue);
  const find = db.prepare('SELECT 1 FROM users WHERE id = ? OR lower(username) = lower(?)');
  const insert = db.prepare(
    'INSERT INTO users (id, username, name, email, role, active, pin_hash) VALUES (?, ?, ?, ?, ?, ?, NULL)',
  );
  const deactivate = db.prepare('UPDATE users SET active = 0 WHERE id = ?');
  for (const u of users) {
    if (find.get(u.id, u.username ?? '')) {
      if (!u.active) deactivate.run(u.id);
      continue;
    }
    insert.run(u.id, u.username, u.name, u.email, u.role, u.active ? 1 : 0);
  }
}
