import assert from 'node:assert/strict';
import type { AddressInfo } from 'node:net';
import test from 'node:test';
import { bootstrap } from './bootstrap.ts';
import { openDb } from './db/connection.ts';

const json = { 'Content-Type': 'application/json' };

test('primer arranque real: el Administrador entra con el PIN impreso y asigna PIN a usr-cajero', async (t) => {
  t.mock.method(console, 'log', () => {});
  const db = openDb(':memory:');
  const { app, initialAdmin } = bootstrap(db);
  assert.ok(initialAdmin, 'debe sembrarse un Administrador con PIN');
  const server = app.listen(0, '127.0.0.1');
  await new Promise((r) => server.once('listening', r));
  const base = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
  const login = (username: string, pin: string) =>
    fetch(`${base}/api/auth/login`, { method: 'POST', headers: json, body: JSON.stringify({ username, pin }) });
  try {
    // Todos los usuarios de la configuración existen en el servidor.
    const ids = (db.prepare('SELECT id FROM users ORDER BY id').all() as { id: string }[]).map((r) => r.id);
    assert.deepEqual(ids, ['usr-admin', 'usr-cajero', 'usr-cocina']);
    assert.equal(initialAdmin!.username, 'admin');

    const r = await login(initialAdmin!.username, initialAdmin!.pin);
    assert.equal(r.status, 200);
    const { token, user } = (await r.json()) as { token: string; user: { id: string } };
    assert.equal(user.id, 'usr-admin');

    const assign = await fetch(`${base}/api/users/usr-cajero/pin`, {
      method: 'POST',
      headers: { ...json, Authorization: `Bearer ${token}` },
      body: JSON.stringify({ pin: '4321' }),
    });
    assert.equal(assign.status, 200);
    assert.equal((await login('caja1', '4321')).status, 200);
  } finally {
    server.close();
  }
});
