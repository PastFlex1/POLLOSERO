import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { openDb } from './connection.ts';
import { migrate } from './migrations.ts';
import { nextCounter } from './counters.ts';

const TABLES = [
  'orders', 'order_items', 'credit_notes', 'credit_note_items', 'shifts',
  'cash_movements', 'shift_closures', 'kardex', 'counters', 'users', 'sessions', 'docs',
];

test('openDb crea todas las tablas', () => {
  const db = openDb(':memory:');
  const rows = db.prepare("SELECT name FROM sqlite_master WHERE type='table'").all() as { name: string }[];
  const names = rows.map((r) => r.name);
  for (const t of TABLES) assert.ok(names.includes(t), `falta la tabla ${t}`);
  db.close();
});

test('nextCounter incrementa y respeta el piso', () => {
  const db = openDb(':memory:');
  assert.equal(nextCounter(db, 'folio'), 1);
  assert.equal(nextCounter(db, 'folio'), 2);
  assert.equal(nextCounter(db, 'otro', 10), 11);
  assert.equal(nextCounter(db, 'otro', 10), 12);
  db.close();
});

function tempDbFile() {
  const dir = mkdtempSync(join(tmpdir(), 'pos-db-'));
  return { dir, file: join(dir, 'pos.sqlite') };
}

const userVersion = (db: DatabaseSync) => (db.prepare('PRAGMA user_version').get() as { user_version: number }).user_version;

test('reabrir una base en archivo es idempotente y conserva los datos', () => {
  const { dir, file } = tempDbFile();
  try {
    const db1 = openDb(file);
    const latest = userVersion(db1);
    assert.ok(latest > 1);
    assert.equal(nextCounter(db1, 'folio'), 1);
    db1.close();
    const db2 = openDb(file);
    assert.equal(userVersion(db2), latest);
    assert.equal(nextCounter(db2, 'folio'), 2);
    db2.close();
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test('una base en archivo usa journal_mode wal', () => {
  const { dir, file } = tempDbFile();
  try {
    const db = openDb(file);
    const row = db.prepare('PRAGMA journal_mode').get() as { journal_mode: string };
    assert.equal(row.journal_mode, 'wal');
    db.close();
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test('una base creada en user_version 1 migra limpiamente a la última versión', () => {
  const { dir, file } = tempDbFile();
  try {
    const latest = userVersion(openDb(':memory:'));
    const old = new DatabaseSync(file);
    migrate(old, 1);
    assert.equal(userVersion(old), 1);
    old.prepare("INSERT INTO shifts (id, opened_at, status, json) VALUES ('s1', '2026-01-01', 'abierto', '{}')").run();
    old.close();
    const db = openDb(file);
    assert.equal(userVersion(db), latest);
    assert.ok(latest > 1);
    assert.equal((db.prepare("SELECT COUNT(*) AS n FROM shifts WHERE id = 's1'").get() as { n: number }).n, 1);
    db.prepare('SELECT change_seq FROM kardex LIMIT 1').all(); // columna de una migración posterior
    db.close();
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});
