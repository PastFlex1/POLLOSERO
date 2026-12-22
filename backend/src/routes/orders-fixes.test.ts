import assert from 'node:assert/strict';
import type { AddressInfo } from 'node:net';
import type { DatabaseSync } from 'node:sqlite';
import test from 'node:test';
import { createInitialPosState } from '../../../src/data/seedData';
import type { Order, Product } from '../../../src/types/pos';
import { createApp } from '../app.ts';
import { hashPin } from '../auth/passwords.ts';
import { openDb } from '../db/connection.ts';
import { getDoc } from '../db/docs.ts';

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

type Ctx = { base: string; db: DatabaseSync; caja: string; cocina: string };

/** Base nueva: solo usuarios; createApp siembra los documentos iniciales. */
async function withFreshServer(fn: (ctx: Ctx) => Promise<void>) {
  const db = openDb(':memory:');
  addUser(db, 'u-caja', 'caja', 'Cajero', '4321');
  addUser(db, 'u-coc', 'cocina', 'Cocina', '1357');
  const server = createApp(db).listen(0, '127.0.0.1');
  await new Promise((r) => server.once('listening', r));
  const base = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
  try {
    await fn({ base, db, caja: await tokenFor(base, 'caja', '4321'), cocina: await tokenFor(base, 'cocina', '1357') });
  } finally {
    server.close();
  }
}

const seedProduct = (): Product => {
  const p = createInitialPosState().products.find((x) => x.available && x.chickenUnits > 0);
  assert.ok(p, 'el catálogo inicial tiene un producto con pollos');
  return p!;
};

async function sell(base: string, token: string, productId: string, quantity: number, documentType: '01' | '02' = '01') {
  const r = await fetch(`${base}/api/orders`, {
    method: 'POST',
    headers: bearer(token),
    body: JSON.stringify({
      documentType,
      items: [{ productId, quantity }],
      discountPercent: 0,
      serviceType: 'para_llevar',
      paymentMethod: 'efectivo',
    }),
  });
  return { status: r.status, body: (await r.json()) as { order: Order; error?: string } };
}

const patch = (base: string, token: string, id: string, body: unknown) =>
  fetch(`${base}/api/orders/${id}`, { method: 'PATCH', headers: bearer(token), body: JSON.stringify(body) });

const stockOf = (db: DatabaseSync, id: string) => (getDoc(db, 'products').value as Product[]).find((p) => p.id === id)!.stock;
const ovenOf = (db: DatabaseSync) => (getDoc(db, 'oven').value as { ovenAvailable: number }).ovenAvailable;

test('base nueva: los documentos iniciales se siembran y la primera factura se vende', async () => {
  await withFreshServer(async ({ base, caja, db }) => {
    for (const name of ['products', 'categories', 'customers', 'suppliers', 'purchases', 'promotions', 'heldTickets', 'tables', 'oven', 'config']) {
      assert.ok(getDoc(db, name).rev >= 1, `documento ${name} sembrado`);
    }
    const p = seedProduct();
    const { status, body } = await sell(base, caja, p.id, 1, '01');
    assert.equal(status, 201, body.error);
    assert.match(body.order.accessKey, /^\d{49}$/);
    const ruc = createInitialPosState().config.company.ruc;
    assert.equal(body.order.accessKey.slice(10, 23), ruc);
  });
});

test('Cajero anula: stock, horno y kardex se restauran una sola vez', async () => {
  await withFreshServer(async ({ base, caja, db }) => {
    const p = seedProduct();
    const stock0 = stockOf(db, p.id);
    const oven0 = ovenOf(db);
    const { body } = await sell(base, caja, p.id, 2);
    assert.equal(stockOf(db, p.id), Math.max(0, stock0 - 2));
    const r = await patch(base, caja, body.order.id, { status: 'cancelado', sriStatus: 'anulada' });
    assert.equal(r.status, 200);
    const out = ((await r.json()) as { order: Order }).order;
    assert.equal(out.status, 'cancelado');
    assert.equal(out.sriStatus, 'anulada');
    assert.equal(stockOf(db, p.id), Math.max(0, stock0 - 2) + 2);
    // Venta: max(0, horno - pollos); anulación: + pollos de la venta (como hacía el cliente).
    assert.equal(ovenOf(db), Math.max(0, oven0 - 2 * p.chickenUnits) + 2 * p.chickenUnits);
    const dev = db.prepare("SELECT json, change_seq FROM kardex WHERE type = 'devolucion'").all() as { json: string; change_seq: number }[];
    assert.equal(dev.length, 1);
    assert.ok(dev[0].change_seq > 0);
    const k = JSON.parse(dev[0].json);
    assert.equal(k.qtyIn, 2);
    assert.equal(k.reference, `ANUL ${body.order.invoiceNumber}`);

    // Segunda anulación: sin efecto.
    const again = await patch(base, caja, body.order.id, { status: 'cancelado' });
    assert.equal(again.status, 200);
    assert.equal(stockOf(db, p.id), Math.max(0, stock0 - 2) + 2);
    assert.equal((db.prepare("SELECT COUNT(*) AS n FROM kardex WHERE type = 'devolucion'").get() as { n: number }).n, 1);
  });
});

test('Cocina puede anular (con o sin sriStatus anulada) pero no tocar otros campos', async () => {
  await withFreshServer(async ({ base, caja, cocina, db }) => {
    const p = seedProduct();
    const a = (await sell(base, caja, p.id, 1)).body.order;
    const b = (await sell(base, caja, p.id, 1)).body.order;
    const stockBefore = stockOf(db, p.id);
    assert.equal((await patch(base, cocina, a.id, { status: 'cancelado' })).status, 200);
    assert.equal((await patch(base, cocina, b.id, { status: 'cancelado', sriStatus: 'anulada' })).status, 200);
    assert.equal(stockOf(db, p.id), stockBefore + 2);
    assert.equal((await patch(base, cocina, a.id, { sriStatus: 'anulada' })).status, 403);
    assert.equal((await patch(base, cocina, a.id, { status: 'listo', sriStatus: 'anulada' })).status, 403);
  });
});

test('datos del comprador editables solo mientras la factura no está autorizada', async () => {
  await withFreshServer(async ({ base, caja, db }) => {
    const p = seedProduct();
    const o = (await sell(base, caja, p.id, 1, '01')).body.order;
    const fix = { customerIdentification: '0912345678', customerName: 'JUAN PEREZ', customerEmail: 'j@x.ec', sriStatus: 'pendiente' };
    const r = await patch(base, caja, o.id, fix);
    assert.equal(r.status, 200);
    const stored = JSON.parse((db.prepare('SELECT json FROM orders WHERE id = ?').get(o.id) as { json: string }).json) as Order;
    assert.equal(stored.customerName, 'JUAN PEREZ');
    assert.equal(stored.customerIdentification, '0912345678');
    assert.equal(stored.customerEmail, 'j@x.ec');

    assert.equal((await patch(base, caja, o.id, { sriStatus: 'autorizada' })).status, 200);
    const late = await patch(base, caja, o.id, { customerName: 'OTRO' });
    assert.equal(late.status, 409);
    assert.equal((await patch(base, caja, o.id, { customerName: 5 })).status, 400);
  });
});

test('una venta anulada no se puede reactivar: 409 y el stock no se devuelve dos veces', async () => {
  await withFreshServer(async ({ base, caja, cocina, db }) => {
    const p = seedProduct();
    const { body } = await sell(base, caja, p.id, 2);
    assert.equal((await patch(base, caja, body.order.id, { status: 'cancelado' })).status, 200);
    const stockAfterCancel = stockOf(db, p.id);
    for (const status of ['preparando', 'listo', 'entregado']) {
      const r = await patch(base, caja, body.order.id, { status });
      assert.equal(r.status, 409);
      assert.equal(typeof ((await r.json()) as { error: string }).error, 'string');
      assert.equal((await patch(base, cocina, body.order.id, { status })).status, 409);
    }
    // Volver a anular tras el intento sigue sin devolver stock.
    assert.equal((await patch(base, caja, body.order.id, { status: 'cancelado' })).status, 200);
    assert.equal(stockOf(db, p.id), stockAfterCancel);
    const stored = JSON.parse((db.prepare('SELECT json FROM orders WHERE id = ?').get(body.order.id) as { json: string }).json);
    assert.equal(stored.status, 'cancelado');
    // Los campos SRI de una venta anulada se pueden seguir actualizando.
    assert.equal((await patch(base, caja, body.order.id, { sriErrorMessage: 'x' })).status, 200);
  });
});
