import assert from 'node:assert/strict';
import type { AddressInfo } from 'node:net';
import type { DatabaseSync } from 'node:sqlite';
import test from 'node:test';
import type { KardexEntry } from '../../../src/types/pos';
import { createApp } from '../app.ts';
import { hashPin } from '../auth/passwords.ts';
import { openDb } from '../db/connection.ts';
import { getDoc, putDoc } from '../db/docs.ts';
import { createOrder } from '../db/orders.ts';
import { openShift, closeShift } from '../db/shifts.ts';

const json = { 'Content-Type': 'application/json' };
const bearer = (t: string) => ({ ...json, Authorization: `Bearer ${t}` });

function addUser(db: DatabaseSync, id: string, username: string, role: string, pin: string) {
  db.prepare(
    'INSERT INTO users (id, username, name, email, role, active, pin_hash) VALUES (?, ?, ?, ?, ?, 1, ?)',
  ).run(id, username, username, `${username}@x.ec`, role, hashPin(pin));
}

async function tokenFor(base: string, username: string, pin: string): Promise<string> {
  const r = await fetch(`${base}/api/auth/login`, { method: 'POST', headers: json, body: JSON.stringify({ username, pin }) });
  assert.equal(r.status, 200);
  return ((await r.json()) as { token: string }).token;
}

type Ctx = { base: string; db: DatabaseSync; admin: string; caja: string; bodega: string };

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

const entry = (id: string, over: Partial<KardexEntry> = {}): KardexEntry => ({
  id,
  createdAt: '2026-12-19T10:00:00.000Z',
  productId: 'p1',
  productSku: 'S1',
  productName: 'Pollo',
  type: 'compra',
  reference: 'COMP 001',
  qtyIn: 5,
  qtyOut: 0,
  previousStock: 10,
  newStock: 15,
  unitCost: 4,
  note: 'Compra',
  ...over,
});

const postKardex = (base: string, token: string, body: unknown) =>
  fetch(`${base}/api/kardex`, { method: 'POST', headers: bearer(token), body: JSON.stringify(body) });
const sync = async (base: string, token: string, since = 0) =>
  (await (await fetch(`${base}/api/sync?since=${since}`, { headers: bearer(token) })).json()) as any;

test('POST /api/kardex guarda las entradas y sync las devuelve', async () => {
  await withServer(async ({ base, bodega, caja, db }) => {
    // Como en PosState.kardex, el arreglo llega con el más reciente primero (k2).
    const r = await postKardex(base, bodega, { entries: [entry('k2', { type: 'merma', qtyIn: 0, qtyOut: 2 }), entry('k1')] });
    assert.equal(r.status, 201);
    assert.deepEqual(await r.json(), { ok: true, inserted: 2 });
    const rows = db.prepare('SELECT product_id, type, quantity, reference, json FROM kardex ORDER BY id').all() as any[];
    assert.equal(rows.length, 2);
    assert.equal(rows[0].type, 'compra');
    assert.equal(rows[0].quantity, 5);
    assert.equal(rows[1].quantity, 2);
    assert.deepEqual(JSON.parse(rows[0].json), entry('k1'));

    const all = await sync(base, caja);
    assert.deepEqual(all.kardex.map((k: KardexEntry) => k.id), ['k1', 'k2']);
    const none = await sync(base, caja, all.cursor);
    assert.deepEqual(none.kardex, []);
  });
});

test('POST /api/kardex ignora ids ya guardados (reintento idempotente)', async () => {
  await withServer(async ({ base, admin, db }) => {
    await postKardex(base, admin, { entries: [entry('k1')] });
    const r = await postKardex(base, admin, { entries: [entry('k1'), entry('k3')] });
    assert.equal(r.status, 201);
    assert.deepEqual(await r.json(), { ok: true, inserted: 1 });
    assert.equal((db.prepare('SELECT COUNT(*) AS n FROM kardex').get() as any).n, 2);
  });
});

test('POST /api/kardex: roles y validación', async () => {
  await withServer(async ({ base, caja, admin }) => {
    assert.equal((await fetch(`${base}/api/kardex`, { method: 'POST', headers: json, body: '{}' })).status, 401);
    assert.equal((await postKardex(base, caja, { entries: [entry('k1')] })).status, 403);
    assert.equal((await postKardex(base, admin, {})).status, 400);
    assert.equal((await postKardex(base, admin, { entries: [] })).status, 400);
    assert.equal((await postKardex(base, admin, { entries: [{ id: 'x' }] })).status, 400);
    assert.equal((await postKardex(base, admin, { entries: [entry('a', { type: 'otro' as any })] })).status, 400);
    assert.equal((await postKardex(base, admin, { entries: [entry('a', { qtyIn: -1 })] })).status, 400);
  });
});

test('la venta deja su kardex visible en sync', async () => {
  await withServer(async ({ base, caja, db }) => {
    putDoc(db, 'products', [
      { id: 'p1', sku: 'S1', name: 'Pollo', price: 10, cost: 4, stock: 50, chickenUnits: 1, available: true },
    ], getDoc(db, 'products').rev);
    const before = await sync(base, caja);
    createOrder(
      db,
      { documentType: '02', items: [{ productId: 'p1', quantity: 2 }], serviceType: 'para_llevar', paymentMethod: 'efectivo' },
      { id: 'u-caja', role: 'Cajero' } as any,
    );
    const delta = await sync(base, caja, before.cursor);
    assert.equal(delta.kardex.length, 1);
    assert.equal(delta.kardex[0].type, 'venta');
    assert.equal(delta.kardex[0].qtyOut, 2);
  });
});

test('sync devuelve los cierres de turno nuevos', async () => {
  await withServer(async ({ base, caja, db }) => {
    const user = { id: 'u-caja', role: 'Cajero' } as any;
    const shift = openShift(db, { openingCash: 10 }, user);
    const before = await sync(base, caja);
    assert.deepEqual(before.shiftClosures, []);
    const { closure } = closeShift(
      db,
      shift.id,
      { countedCash: 10, actualTransferCounted: 0, actualCardCounted: 0, closeRegister: false },
      user,
    );
    const delta = await sync(base, caja, before.cursor);
    assert.deepEqual(delta.shiftClosures.map((c: any) => c.id), [closure.id]);
  });
});

test('GET /api/state incluye la rev de cada documento', async () => {
  await withServer(async ({ base, caja, db }) => {
    // createApp sembró todo en rev 1.
    putDoc(db, 'customers', [], 1);
    putDoc(db, 'customers', [], 2);
    const body = (await (await fetch(`${base}/api/state`, { headers: bearer(caja) })).json()) as any;
    assert.equal(body.revs.customers, 3);
    assert.equal(body.revs.products, 1);
    assert.deepEqual(Object.keys(body.revs).sort(), [
      'categories', 'config', 'customers', 'heldTickets', 'oven', 'products', 'promotions', 'purchases', 'suppliers', 'tables',
    ]);
  });
});
