import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { fileURLToPath } from 'node:url';
import test from 'node:test';
import { openDb } from './connection.ts';
import { MIGRATIONS } from './migrations.ts';

const HERE = dirname(fileURLToPath(import.meta.url));
const ROOT = resolve(HERE, '..', '..', '..');

/**
 * Lanza el proceso auxiliar mientras `holder` tiene el bloqueo de escritura; cuando el hijo ya
 * leyó el estado (imprime "start" y se bloquea en BEGIN IMMEDIATE), `whileLocked` escribe y libera.
 */
async function raceWithChild(file: string, what: 'migrate' | 'seed', holder: DatabaseSync, whileLocked: () => void) {
  const child = spawn(process.execPath, [join(ROOT, 'node_modules/tsx/dist/cli.mjs'), join(HERE, 'startupRace.child.ts'), file, what], {
    cwd: ROOT,
    stdio: ['ignore', 'pipe', 'pipe'],
  });
  let out = '';
  child.stdout!.on('data', (d) => (out += d));
  child.stderr!.on('data', (d) => (out += d));
  const exited = new Promise<number | null>((r) => child.on('exit', (code) => r(code)));
  const deadline = Date.now() + 20000;
  while (!out.includes('start')) {
    if (Date.now() > deadline) throw new Error(`el proceso auxiliar no arrancó:\n${out}`);
    await new Promise((r) => setTimeout(r, 50));
  }
  await new Promise((r) => setTimeout(r, 700));
  whileLocked();
  holder.exec('COMMIT');
  const code = await exited;
  return { code, out };
}

test('dos procesos sobre un archivo nuevo: migrate vuelve a leer user_version dentro de la transacción', { timeout: 30000 }, async () => {
  const dir = mkdtempSync(join(tmpdir(), 'pos-race-'));
  const file = join(dir, 'pos.sqlite');
  const holder = new DatabaseSync(file);
  try {
    holder.exec('PRAGMA journal_mode = WAL');
    holder.exec('BEGIN IMMEDIATE');
    const { code, out } = await raceWithChild(file, 'migrate', holder, () => {
      for (const sql of MIGRATIONS) holder.exec(sql);
      holder.exec(`PRAGMA user_version = ${MIGRATIONS.length}`);
    });
    assert.equal(code, 0, out);
    assert.match(out, /ok/);
  } finally {
    if (holder.isTransaction) holder.exec('ROLLBACK');
    holder.close();
    rmSync(dir, { recursive: true, force: true });
  }
});

test('dos procesos sobre una base vacía: seedUsers vuelve a contar usuarios dentro de la transacción', { timeout: 30000 }, async () => {
  const dir = mkdtempSync(join(tmpdir(), 'pos-race-'));
  const file = join(dir, 'pos.sqlite');
  const holder = openDb(file);
  try {
    holder.exec('BEGIN IMMEDIATE');
    const { code, out } = await raceWithChild(file, 'seed', holder, () => {
      holder
        .prepare("INSERT INTO users (id, username, name, role, active) VALUES ('user-admin', 'admin', 'Administrador', 'Administrador', 1)")
        .run();
    });
    assert.equal(code, 0, out);
    assert.doesNotMatch(out, /PIN inicial/);
    assert.equal((holder.prepare('SELECT COUNT(*) AS n FROM users').get() as { n: number }).n, 1);
  } finally {
    if (holder.isTransaction) holder.exec('ROLLBACK');
    holder.close();
    rmSync(dir, { recursive: true, force: true });
  }
});
