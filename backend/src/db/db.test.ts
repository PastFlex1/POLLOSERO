import { test } from 'node:test';
import assert from 'node:assert/strict';
import { openDb } from './connection.ts';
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
