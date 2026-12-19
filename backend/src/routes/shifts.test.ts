import assert from 'node:assert/strict';
import type { AddressInfo } from 'node:net';
import type { DatabaseSync } from 'node:sqlite';
import test from 'node:test';
import { createApp } from '../app.ts';
import { hashPin } from '../auth/passwords.ts';
import { openDb } from '../db/connection.ts';
import { putDoc } from '../db/docs.ts';
import { createOrder } from '../db/orders.ts';

const ADMIN = { id: 'u-admin', role: 'Administrador' as const };
const json = { 'Content-Type': 'application/json' };
const bearer = (t: string) => ({ ...json, Authorization: `Bearer ${t}` });

function memDb() {
  const db = openDb(':memory:');
  putDoc(db, 'products', [
    { id: 'p1', sku: 'S1', name: 'Pollo', description: '', category: 'pollos', price: 10, cost: 4, stock: 50, minStock: 1, chickenUnits: 1, available: true },
  ], 0);
  putDoc(db, 'config', {
    company: { ruc: '0912345678001' },
    signature: { environment: 'pruebas' },
    emissionPoints: [{ id: 'ep', establishment: '001', emissionPoint: '001', description: 'A', nextInvoiceSeq: 1, nextCreditNoteSeq: 1, active: true }],
    taxes: [{ id: 't', name: 'IVA 0', sriCode: '0', rate: 0, isDefault: true, active: true }],
    admin: { pricesIncludeTax: true },
  }, 0);
  putDoc(db, 'customers', [], 0);
  return db;
}

const sale = (over: Record<string, unknown> = {}) => ({
  documentType: '02',
  items: [{ productId: 'p1', quantity: 2 }],
  discountPercent: 0,
  serviceType: 'para_llevar',
  paymentMethod: 'efectivo',
  ...over,
});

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

type Ctx = { base: string; db: DatabaseSync; admin: string; caja: string; cocina: string };

async function withServer(fn: (ctx: Ctx) => Promise<void>) {
  const db = memDb();
  addUser(db, 'u-admin', 'admin', 'Administrador', '123456');
  addUser(db, 'u-caja', 'caja', 'Cajero', '4321');
  addUser(db, 'u-coc', 'cocina', 'Cocina', '1357');
  const server = createApp(db).listen(0, '127.0.0.1');
  await new Promise((r) => server.once('listening', r));
  const base = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
  try {
    await fn({
      base,
      db,
      admin: await tokenFor(base, 'admin', '123456'),
      caja: await tokenFor(base, 'caja', '4321'),
      cocina: await tokenFor(base, 'cocina', '1357'),
    });
  } finally {
    server.close();
  }
}

const post = (base: string, token: string | null, path: string, body: unknown) =>
  fetch(`${base}${path}`, { method: 'POST', headers: token ? bearer(token) : json, body: JSON.stringify(body) });
const del = (base: string, token: string, path: string) => fetch(`${base}${path}`, { method: 'DELETE', headers: bearer(token) });
const get = (base: string, token: string, path: string) => fetch(`${base}${path}`, { headers: bearer(token) });

const CLOSE = { countedCash: 130, actualTransferCounted: 0, actualCardCounted: 0, closedBy: 'caja', closeRegister: true };

test('abrir un segundo turno con uno abierto da 409', async () => {
  await withServer(async ({ base, caja }) => {
    const r = await post(base, caja, '/api/shifts/open', { openingCash: 100 });
    assert.equal(r.status, 201);
    const { shift } = (await r.json()) as any;
    assert.equal(shift.shiftNumber, 'T-001');
    assert.equal(shift.status, 'open');
    assert.equal(shift.openedBy, 'caja');
    assert.equal(shift.openingCash, 100);
    const cur = (await (await get(base, caja, '/api/shifts/current')).json()) as any;
    assert.equal(cur.shift.id, shift.id);
    assert.equal((await post(base, caja, '/api/shifts/open', { openingCash: 50 })).status, 409);
    assert.equal((await post(base, caja, '/api/shifts/open', { openingCash: -1 })).status, 400);
  });
});

test('movimiento en turno cerrado da 409; borrar movimiento en turno cerrado da 409', async () => {
  await withServer(async ({ base, caja }) => {
    const { shift } = (await (await post(base, caja, '/api/shifts/open', { openingCash: 100 })).json()) as any;
    const m = await post(base, caja, `/api/shifts/${shift.id}/movements`, { type: 'ingreso', amount: 5, reason: 'cambio' });
    assert.equal(m.status, 201);
    const mov = ((await m.json()) as any).movement;
    assert.equal(mov.userName, 'caja');
    assert.equal((await post(base, caja, `/api/shifts/${shift.id}/movements`, { type: 'ingreso', amount: 0, reason: 'x' })).status, 400);
    assert.equal((await post(base, caja, `/api/shifts/${shift.id}/movements`, { type: 'apertura', amount: 1, reason: 'x' })).status, 400);
    assert.equal((await post(base, caja, `/api/shifts/${shift.id}/close`, CLOSE)).status, 200);
    assert.equal((await post(base, caja, `/api/shifts/${shift.id}/movements`, { type: 'retiro', amount: 5, reason: 'x' })).status, 409);
    assert.equal((await del(base, caja, `/api/shifts/${shift.id}/movements/${mov.id}`)).status, 409);
  });
});

test('movimientos: se guardan en tabla y json; borrar los quita', async () => {
  await withServer(async ({ base, db, caja }) => {
    const { shift } = (await (await post(base, caja, '/api/shifts/open', { openingCash: 100 })).json()) as any;
    const mov = ((await (await post(base, caja, `/api/shifts/${shift.id}/movements`, { type: 'retiro', amount: 7.5, reason: 'gas' })).json()) as any).movement;
    const n = () => (db.prepare('SELECT COUNT(*) AS n FROM cash_movements WHERE shift_id = ?').get(shift.id) as any).n;
    assert.equal(n(), 2); // apertura + retiro
    assert.equal(((await (await get(base, caja, '/api/shifts/current')).json()) as any).shift.movements.length, 2);
    assert.equal((await del(base, caja, `/api/shifts/${shift.id}/movements/${mov.id}`)).status, 200);
    assert.equal(n(), 1);
    assert.equal(((await (await get(base, caja, '/api/shifts/current')).json()) as any).shift.movements.length, 1);
    assert.equal((await del(base, caja, `/api/shifts/${shift.id}/movements/nope`)).status, 404);
    assert.equal((await del(base, caja, `/api/shifts/${shift.id}/movements/${shift.movements[0].id}`)).status, 409); // apertura no se borra
  });
});

test('cierre calcula la diferencia con cashShift y deja el turno closed', async () => {
  await withServer(async ({ base, db, caja }) => {
    const { shift } = (await (await post(base, caja, '/api/shifts/open', { openingCash: 100 })).json()) as any;
    createOrder(db, sale(), ADMIN); // 20 efectivo
    await post(base, caja, `/api/shifts/${shift.id}/movements`, { type: 'ingreso', amount: 5, reason: 'x' });
    // esperado = 100 + 20 + 5 = 125; contado 130 => +5
    const r = await post(base, caja, `/api/shifts/${shift.id}/close`, { ...CLOSE, notes: 'ok', closingDenominations: { '100': 1, '20': 1, '10': 1 } });
    assert.equal(r.status, 200);
    const { shift: closed, closure } = (await r.json()) as any;
    assert.equal(closed.status, 'closed');
    assert.equal(closure.expectedCash, 125);
    assert.equal(closure.countedCash, 130);
    assert.equal(closure.difference, 5);
    assert.equal(closure.status, 'sobrante');
    assert.equal(closure.cashSales, 20);
    assert.equal(closure.completedOrders, 1);
    assert.equal(closed.discrepancy, 5);
    assert.equal(closed.closingSummary.expectedCash, 125);
    assert.equal(((await (await get(base, caja, '/api/shifts/current')).json()) as any).shift, null);
    const list = (await (await get(base, caja, '/api/shift-closures')).json()) as any;
    assert.equal(list.closures.length, 1);
    assert.equal(list.closures[0].id, closure.id);
    assert.equal((await post(base, caja, `/api/shifts/${shift.id}/close`, CLOSE)).status, 409);
    // siguiente turno: T-002
    const n = ((await (await post(base, caja, '/api/shifts/open', { openingCash: 10 })).json()) as any).shift;
    assert.equal(n.shiftNumber, 'T-002');
  });
});

test('corte parcial (closeRegister=false) deja el turno abierto', async () => {
  await withServer(async ({ base, caja }) => {
    const { shift } = (await (await post(base, caja, '/api/shifts/open', { openingCash: 100 })).json()) as any;
    const r = await post(base, caja, `/api/shifts/${shift.id}/close`, { ...CLOSE, countedCash: 100, closeRegister: false });
    assert.equal(r.status, 200);
    assert.equal(((await r.json()) as any).shift.status, 'open');
    assert.equal(((await (await get(base, caja, '/api/shifts/current')).json()) as any).shift.id, shift.id);
  });
});

test('createOrder asigna shift_id del turno abierto o NULL', async () => {
  await withServer(async ({ base, db, caja }) => {
    const a = createOrder(db, sale(), ADMIN);
    const sid = (id: string) => (db.prepare('SELECT shift_id AS s FROM orders WHERE id = ?').get(id) as any).s;
    assert.equal(sid(a.id), null);
    const { shift } = (await (await post(base, caja, '/api/shifts/open', { openingCash: 1 })).json()) as any;
    const b = createOrder(db, sale(), ADMIN);
    assert.equal(sid(b.id), shift.id);
  });
});

test('sync incluye el turno; 401 sin token; Cocina 403', async () => {
  await withServer(async ({ base, caja, cocina }) => {
    assert.equal((await post(base, null, '/api/shifts/open', { openingCash: 1 })).status, 401);
    assert.equal((await fetch(`${base}/api/shifts/current`)).status, 401);
    assert.equal((await fetch(`${base}/api/shift-closures`)).status, 401);
    assert.equal((await post(base, cocina, '/api/shifts/open', { openingCash: 1 })).status, 403);
    const { shift } = (await (await post(base, caja, '/api/shifts/open', { openingCash: 1 })).json()) as any;
    assert.equal((await post(base, cocina, `/api/shifts/${shift.id}/movements`, { type: 'ingreso', amount: 1, reason: 'x' })).status, 403);
    assert.equal((await post(base, cocina, `/api/shifts/${shift.id}/close`, CLOSE)).status, 403);
    assert.equal((await del(base, cocina, `/api/shifts/${shift.id}/movements/x`)).status, 403);
    const s = (await (await get(base, caja, '/api/sync?since=0')).json()) as any;
    assert.equal(s.shifts.length, 1);
    assert.equal(s.shifts[0].id, shift.id);
    assert.equal((await post(base, caja, '/api/shifts/nope/close', CLOSE)).status, 404);
  });
});
