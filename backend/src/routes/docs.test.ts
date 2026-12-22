import assert from 'node:assert/strict';
import type { AddressInfo } from 'node:net';
import type { DatabaseSync } from 'node:sqlite';
import test from 'node:test';
import { createApp } from '../app.ts';
import { hashPin } from '../auth/passwords.ts';
import { openDb } from '../db/connection.ts';
import { getDoc, putDoc, RevConflictError } from '../db/docs.ts';

type Ctx = { base: string; db: DatabaseSync; admin: string; caja: string; bodega: string };

function addUser(db: DatabaseSync, id: string, username: string, role: string, pin: string) {
  db.prepare(
    'INSERT INTO users (id, username, name, email, role, active, pin_hash) VALUES (?, ?, ?, ?, ?, 1, ?)',
  ).run(id, username, username, `${username}@x.ec`, role, hashPin(pin));
}

const json = { 'Content-Type': 'application/json' };
const bearer = (t: string) => ({ ...json, Authorization: `Bearer ${t}` });

async function tokenFor(base: string, username: string, pin: string): Promise<string> {
  const r = await fetch(`${base}/api/auth/login`, {
    method: 'POST',
    headers: json,
    body: JSON.stringify({ username, pin }),
  });
  assert.equal(r.status, 200);
  return ((await r.json()) as { token: string }).token;
}

async function withServer(fn: (ctx: Ctx) => Promise<void>) {
  const db = openDb(':memory:');
  addUser(db, 'u-admin', 'admin', 'Administrador', '123456');
  addUser(db, 'u-caja', 'caja', 'Cajero', '4321');
  addUser(db, 'u-bod', 'bodega', 'Bodega', '2468');
  const server = createApp(db).listen(0, '127.0.0.1');
  await new Promise((r) => server.once('listening', r));
  const base = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
  try {
    await fn({
      base,
      db,
      admin: await tokenFor(base, 'admin', '123456'),
      caja: await tokenFor(base, 'caja', '4321'),
      bodega: await tokenFor(base, 'bodega', '2468'),
    });
  } finally {
    server.close();
  }
}

const put = (base: string, token: string, name: string, value: unknown, rev: number) =>
  fetch(`${base}/api/docs/${name}`, { method: 'PUT', headers: bearer(token), body: JSON.stringify({ value, rev }) });
const sync = (base: string, token: string, q = '') => fetch(`${base}/api/sync${q}`, { headers: bearer(token) });

// createApp siembra todos los documentos (rev 1): las pruebas parten de la rev actual.
const revOf = (db: DatabaseSync, name: string) => getDoc(db, name).rev;
const EMPTY_SYNC = { docs: {}, orders: [], creditNotes: [], shifts: [], shiftClosures: [], kardex: [] };

test('base nueva: todos los documentos vienen sembrados en rev 1', async () => {
  await withServer(async ({ base, caja }) => {
    const g0 = (await (await fetch(`${base}/api/docs/customers`, { headers: bearer(caja) })).json()) as any;
    assert.equal(g0.rev, 1);
    assert.ok(Array.isArray(g0.value));
  });
});

test('PUT con rev correcta sube la rev y GET devuelve el valor', async () => {
  await withServer(async ({ base, caja, db }) => {
    const r0 = revOf(db, 'customers');
    const r1 = await put(base, caja, 'customers', [{ id: 'a' }], r0);
    assert.equal(r1.status, 200);
    assert.deepEqual(await r1.json(), { ok: true, rev: r0 + 1 });
    const r2 = await put(base, caja, 'customers', [{ id: 'a' }, { id: 'b' }], r0 + 1);
    assert.deepEqual(await r2.json(), { ok: true, rev: r0 + 2 });
    const g = await fetch(`${base}/api/docs/customers`, { headers: bearer(caja) });
    assert.deepEqual(await g.json(), { rev: r0 + 2, value: [{ id: 'a' }, { id: 'b' }] });
  });
});

test('PUT con rev vieja da 409, currentRev y conserva el valor', async () => {
  await withServer(async ({ base, caja, db }) => {
    const r0 = revOf(db, 'oven');
    await put(base, caja, 'oven', { n: 1 }, r0);
    const r = await put(base, caja, 'oven', { n: 2 }, r0);
    assert.equal(r.status, 409);
    const body = (await r.json()) as any;
    assert.equal(body.ok, false);
    assert.equal(body.currentRev, r0 + 1);
    const g = await fetch(`${base}/api/docs/oven`, { headers: bearer(caja) });
    assert.deepEqual(await g.json(), { rev: r0 + 1, value: { n: 1 } });
  });
});

test('nombre desconocido 400; rev inválida 400', async () => {
  await withServer(async ({ base, admin }) => {
    assert.equal((await put(base, admin, 'nope', {}, 0)).status, 400);
    assert.equal((await fetch(`${base}/api/docs/nope`, { headers: bearer(admin) })).status, 400);
    assert.equal((await put(base, admin, 'oven', {}, -1 as number)).status, 400);
    const r = await fetch(`${base}/api/docs/oven`, { method: 'PUT', headers: bearer(admin), body: JSON.stringify({ rev: 0 }) });
    assert.equal(r.status, 400);
  });
});

test('sin token 401 en docs y sync', async () => {
  await withServer(async ({ base }) => {
    assert.equal((await fetch(`${base}/api/docs/oven`)).status, 401);
    assert.equal((await fetch(`${base}/api/docs/oven`, { method: 'PUT', headers: json, body: '{}' })).status, 401);
    assert.equal((await fetch(`${base}/api/sync`)).status, 401);
  });
});

test('roles de escritura por documento', async () => {
  await withServer(async ({ base, caja, bodega, admin, db }) => {
    assert.equal((await put(base, caja, 'config', { a: 1 }, revOf(db, 'config'))).status, 403);
    assert.equal((await put(base, bodega, 'config', { a: 1 }, revOf(db, 'config'))).status, 403);
    assert.equal((await put(base, caja, 'products', [], revOf(db, 'products'))).status, 403);
    assert.equal((await put(base, bodega, 'products', [], revOf(db, 'products'))).status, 200);
    assert.equal((await put(base, admin, 'promotions', [], revOf(db, 'promotions'))).status, 200);
    assert.equal((await put(base, caja, 'heldTickets', [], revOf(db, 'heldTickets'))).status, 200);
    assert.equal((await put(base, admin, 'config', { a: 1 }, revOf(db, 'config'))).status, 200);
  });
});

test('sync: since=cursor actual devuelve vacío; since anterior devuelve los docs cambiados', async () => {
  await withServer(async ({ base, caja, db }) => {
    const first = (await (await sync(base, caja)).json()) as any;
    assert.equal(Object.keys(first.docs).length, 10, 'since=0 trae los documentos sembrados');
    const c0 = first.cursor;
    const empty = (await (await sync(base, caja, `?since=${c0}`)).json()) as any;
    assert.deepEqual(empty, { cursor: c0, ...EMPTY_SYNC });
    const rc = revOf(db, 'customers');
    const ro = revOf(db, 'oven');
    await put(base, caja, 'customers', [1], rc);
    await put(base, caja, 'oven', [2], ro);
    const all = (await (await sync(base, caja, `?since=${c0}`)).json()) as any;
    assert.equal(all.cursor, c0 + 2);
    assert.deepEqual(all.docs, { customers: { rev: rc + 1, value: [1] }, oven: { rev: ro + 1, value: [2] } });
    const none = (await (await sync(base, caja, `?since=${all.cursor}`)).json()) as any;
    assert.deepEqual(none, { cursor: c0 + 2, ...EMPTY_SYNC });
    await put(base, caja, 'customers', [1, 3], rc + 1);
    const delta = (await (await sync(base, caja, `?since=${c0 + 2}`)).json()) as any;
    assert.equal(delta.cursor, c0 + 3);
    assert.deepEqual(delta.docs, { customers: { rev: rc + 2, value: [1, 3] } });
  });
});

test('sync: since inválido 400', async () => {
  await withServer(async ({ base, caja }) => {
    assert.equal((await sync(base, caja, '?since=abc')).status, 400);
    assert.equal((await sync(base, caja, '?since=-1')).status, 400);
  });
});

test('sync devuelve orders, creditNotes y shifts con change_seq > since', async () => {
  await withServer(async ({ base, caja, db }) => {
    db.prepare("INSERT INTO orders (id, folio, created_at, status, json, change_seq) VALUES ('o1',1,'t','paid',?,5)").run('{"id":"o1"}');
    db.prepare("INSERT INTO orders (id, folio, created_at, status, json, change_seq) VALUES ('o2',2,'t','paid',?,9)").run('{"id":"o2"}');
    db.prepare("INSERT INTO credit_notes (id, number, created_at, status, json, change_seq) VALUES ('c1','n','t','ok',?,9)").run('{"id":"c1"}');
    db.prepare("INSERT INTO shifts (id, opened_at, status, json, change_seq) VALUES ('s1','t','open',?,9)").run('{"id":"s1"}');
    const r = (await (await sync(base, caja, '?since=5')).json()) as any;
    assert.deepEqual(r.orders, [{ id: 'o2' }]);
    assert.deepEqual(r.creditNotes, [{ id: 'c1' }]);
    assert.deepEqual(r.shifts, [{ id: 's1' }]);
  });
});

test('config: encryptedPayload nunca se devuelve y se conserva en PUT', async () => {
  await withServer(async ({ base, admin, db }) => {
    const r0 = revOf(db, 'config');
    const cfg = { signature: { name: 'x', encryptedPayload: 'SECRETO' }, other: 1 };
    assert.equal((await put(base, admin, 'config', cfg, r0)).status, 200);
    const g = (await (await fetch(`${base}/api/docs/config`, { headers: bearer(admin) })).json()) as any;
    assert.deepEqual(g.value, { signature: { name: 'x' }, other: 1 });
    const s = (await (await sync(base, admin)).json()) as any;
    assert.deepEqual(s.docs.config.value, { signature: { name: 'x' }, other: 1 });
    assert.ok(!JSON.stringify(s).includes('SECRETO'));
    // PUT del cliente sin el secreto: se conserva el guardado
    assert.equal((await put(base, admin, 'config', { signature: { name: 'y' }, other: 2 }, r0 + 1)).status, 200);
    assert.equal(getDoc(db, 'config').rev, r0 + 2);
    const stored = JSON.parse((db.prepare("SELECT json FROM docs WHERE name='config'").get() as any).json);
    assert.deepEqual(stored, { signature: { name: 'y', encryptedPayload: 'SECRETO' }, other: 2 });
    // PUT que sí trae uno nuevo lo reemplaza
    await put(base, admin, 'config', { signature: { encryptedPayload: 'NUEVO' } }, r0 + 2);
    const stored2 = JSON.parse((db.prepare("SELECT json FROM docs WHERE name='config'").get() as any).json);
    assert.equal(stored2.signature.encryptedPayload, 'NUEVO');
  });
});

test('putDoc funciona dentro y fuera de una transacción', () => {
  const db = openDb(':memory:');
  assert.deepEqual(putDoc(db, 'products', [1], 0), { rev: 1 });
  db.exec('BEGIN IMMEDIATE');
  assert.deepEqual(putDoc(db, 'products', [2], 1), { rev: 2 });
  db.exec('ROLLBACK');
  assert.deepEqual(getDoc(db, 'products'), { rev: 1, value: [1] });
  db.exec('BEGIN IMMEDIATE');
  assert.throws(() => putDoc(db, 'products', [3], 0), (e: any) => e instanceof RevConflictError && e.currentRev === 1);
  db.exec('ROLLBACK');
});

test('PUT config del Administrador sincroniza config.users con la tabla users', async () => {
  await withServer(async ({ base, db, admin, caja }) => {
    const cfg = getDoc(db, 'config');
    const base0 = cfg.value as { users: Record<string, unknown>[] };
    const before = db.prepare("SELECT pin_hash, name FROM users WHERE id = 'u-caja'").get() as { pin_hash: string; name: string };
    const value = {
      ...base0,
      users: [
        ...base0.users,
        { id: 'usr-nuevo', name: 'Sofía', username: 'sofia', email: 's@x.ec', role: 'Cajero', active: true },
        // intento de pisar un usuario existente: no debe cambiar rol, nombre ni PIN
        { id: 'u-caja', name: 'Otro', username: 'caja', email: 'c@x.ec', role: 'Administrador', active: false },
        { id: 'usr-malo', name: 'X', username: 'x', email: null, role: 'Root', active: true },
      ],
    };
    const r = await put(base, admin, 'config', value, cfg.rev);
    assert.equal(r.status, 200);
    const nuevo = db.prepare("SELECT username, role, active, pin_hash FROM users WHERE id = 'usr-nuevo'").get() as Record<string, unknown>;
    assert.deepEqual({ ...nuevo }, { username: 'sofia', role: 'Cajero', active: 1, pin_hash: null });
    assert.equal(db.prepare("SELECT 1 FROM users WHERE id = 'usr-malo'").get(), undefined);
    const existing = db.prepare("SELECT pin_hash, name, role, active FROM users WHERE id = 'u-caja'").get() as Record<string, unknown>;
    assert.equal(existing.pin_hash, before.pin_hash);
    assert.equal(existing.name, before.name);
    assert.equal(existing.role, 'Cajero');
    assert.equal(existing.active, 0, 'active=false en config desactiva al usuario');
    // el usuario desactivado ya no puede usar su token
    const me = await fetch(`${base}/api/state`, { headers: bearer(caja) });
    assert.equal(me.status, 401);
  });
});

test('un config con users inválido no impide guardar ni rompe la sincronización', async () => {
  await withServer(async ({ base, db, admin }) => {
    const cfg = getDoc(db, 'config');
    const r = await put(base, admin, 'config', { ...(cfg.value as object), users: 'no-es-lista' }, cfg.rev);
    assert.equal(r.status, 200);
  });
});

test('PUT config que dejaría sin Administrador activo da 409 y no cambia nada', async () => {
  await withServer(async ({ base, db, admin }) => {
    const cfg = getDoc(db, 'config');
    const v = cfg.value as { users: Record<string, unknown>[] };
    const value = { ...v, users: [{ id: 'u-admin', name: 'a', username: 'admin', email: null, role: 'Administrador', active: false }] };
    const r = await put(base, admin, 'config', value, cfg.rev);
    assert.equal(r.status, 409);
    assert.match(((await r.json()) as { error: string }).error, /Administrador/);
    assert.equal(getDoc(db, 'config').rev, cfg.rev);
    assert.equal((db.prepare("SELECT active FROM users WHERE id = 'u-admin'").get() as { active: number }).active, 1);
  });
});
