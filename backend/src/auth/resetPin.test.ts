import assert from 'node:assert/strict';
import test from 'node:test';
import { openDb } from '../db/connection.ts';
import { hashPin, verifyPin } from './passwords.ts';
import { resetPin } from './resetPin.ts';
import { createSession, getSessionUser } from './sessions.ts';

test('resetPin pone un PIN aleatorio de 6 dígitos, revoca sesiones y no toca rol ni estado', () => {
  const db = openDb(':memory:');
  db.prepare(
    "INSERT INTO users (id, username, name, email, role, active, pin_hash) VALUES ('u1', 'ana', 'Ana', NULL, 'Cajero', 0, ?)",
  ).run(hashPin('1111'));
  db.prepare(
    "INSERT INTO users (id, username, name, email, role, active, pin_hash) VALUES ('u2', 'beto', 'Beto', NULL, 'Administrador', 1, NULL)",
  ).run();
  const s1 = createSession(db, 'u1').token;
  const s2 = createSession(db, 'u2').token;

  const pin = resetPin(db, 'ana');
  assert.match(pin, /^\d{6}$/);
  const row = db.prepare("SELECT * FROM users WHERE id = 'u1'").get() as any;
  assert.equal(verifyPin(pin, row.pin_hash), true);
  assert.equal(verifyPin('1111', row.pin_hash), false);
  assert.equal(row.role, 'Cajero');
  assert.equal(row.active, 0);
  assert.equal((db.prepare("SELECT COUNT(*) AS n FROM sessions WHERE user_id = 'u1'").get() as any).n, 0);
  assert.ok(getSessionUser(db, s2), 'las sesiones de otros usuarios siguen');
  void s1;

  // El usuario se busca sin distinguir mayúsculas, igual que la sincronización.
  assert.match(resetPin(db, 'BETO'), /^\d{6}$/);
  assert.throws(() => resetPin(db, 'nadie'), /no existe/);
});
