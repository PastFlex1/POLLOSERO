import assert from 'node:assert/strict';
import type { AddressInfo } from 'node:net';
import type { DatabaseSync } from 'node:sqlite';
import test from 'node:test';
import { createInitialPosState } from '../../../src/data/seedData';
import type { Order, PosState } from '../../../src/types/pos';
import { createApp } from '../app.ts';
import { hashPin } from '../auth/passwords.ts';
import { openDb } from '../db/connection.ts';
import { putDoc } from '../db/docs.ts';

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

type Ctx = { base: string; db: DatabaseSync; admin: string; caja: string };

async function withServer(fn: (ctx: Ctx) => Promise<void>, prep?: (db: DatabaseSync) => void) {
  const db = openDb(':memory:');
  addUser(db, 'u-admin', 'admin', 'Administrador', '123456');
  addUser(db, 'u-caja', 'caja', 'Cajero', '4321');
  prep?.(db);
  const server = createApp(db).listen(0, '127.0.0.1');
  await new Promise((r) => server.once('listening', r));
  const base = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
  try {
    await fn({ base, db, admin: await tokenFor(base, 'admin', '123456'), caja: await tokenFor(base, 'caja', '4321') });
  } finally {
    server.close();
  }
}

const get = (base: string, token: string, path: string) => fetch(`${base}${path}`, { headers: bearer(token) });
const post = (base: string, token: string, path: string, body: unknown) =>
  fetch(`${base}${path}`, { method: 'POST', headers: bearer(token), body: JSON.stringify(body) });

/** Estado importable: 2 ventas, 1 nota de crédito, kardex, turno abierto con movimientos, un cierre. */
function sampleState(): PosState {
  const s = createInitialPosState();
  const mk = (folio: number, seq: number): Order =>
    ({
      id: `ord-${folio}`,
      folio,
      documentType: '02',
      invoiceNumber: `001-001-${String(seq).padStart(7, '0')}`,
      accessKey: '',
      sriStatus: 'autorizada',
      status: 'entregado',
      createdAt: `2026-12-18T1${folio}:00:00.000Z`,
      items: [{ cartItemId: `ci-${folio}`, productId: s.products[0].id, name: 'X', unitPrice: 5, quantity: 1, chickenUnits: 1, note: '' }],
      total: 5,
      paymentMethod: 'efectivo',
      serviceType: 'para_llevar',
    }) as unknown as Order;
  s.orders = [mk(7, 12), mk(6, 11)]; // más nueva primero
  s.creditNotes = [
    {
      id: 'nc-1',
      creditNoteNumber: '001-001-000000003',
      createdAt: '2026-12-18T19:00:00.000Z',
      sriStatus: 'autorizada',
      affectedOrderId: 'ord-6',
      items: [{ productId: s.products[0].id, quantity: 1, unitPrice: 5 }],
    } as never,
  ];
  s.kardex = [
    { id: 'k2', createdAt: '2026-12-18T12:00:00.000Z', productId: s.products[0].id, productSku: 'S', productName: 'P', type: 'venta', reference: 'r2', qtyIn: 0, qtyOut: 1, previousStock: 9, newStock: 8, unitCost: 1, note: '' },
    { id: 'k1', createdAt: '2026-12-18T11:00:00.000Z', productId: s.products[0].id, productSku: 'S', productName: 'P', type: 'venta', reference: 'r1', qtyIn: 0, qtyOut: 1, previousStock: 10, newStock: 9, unitCost: 1, note: '' },
  ] as never;
  const mov = { id: 'cm-1', createdAt: '2026-12-18T09:00:00.000Z', type: 'apertura', amount: 50, reason: '', userName: 'Ana' } as never;
  s.currentShift = { id: 'shift-9', shiftNumber: 'T-009', status: 'open', openedAt: '2026-12-18T09:00:00.000Z', openedBy: 'Ana', openingCash: 50, movements: [mov] } as never;
  s.cashMovements = [mov];
  s.registerOpen = true;
  s.registerOpenedAt = '2026-12-18T09:00:00.000Z';
  s.openingFloat = 50;
  s.shiftClosures = [{ id: 'cl-1', shiftNumber: 'T-008', openedAt: '2026-12-17T09:00:00.000Z', closedAt: '2026-12-17T20:00:00.000Z' } as never];
  s.nextFolio = 8;
  s.nextShiftSeq = 10;
  return s;
}

test('GET /api/state exige autenticación', async () => {
  await withServer(async ({ base }) => {
    assert.equal((await fetch(`${base}/api/state`)).status, 401);
  });
});

test('GET /api/state nunca incluye secretos de config', async () => {
  await withServer(
    async ({ base, caja }) => {
      const r = await get(base, caja, '/api/state');
      assert.equal(r.status, 200);
      const text = await r.text();
      assert.ok(!text.includes('SECRETO-P12'));
      assert.ok(!text.includes('SECRETO-SMTP'));
      const body = JSON.parse(text) as { state: PosState };
      assert.equal((body.state.config.admin.smtp as { configured?: boolean }).configured, true);
      assert.equal(body.state.version, 3);
    },
    (db) => {
      const cfg = createInitialPosState().config as any;
      cfg.signature.encryptedPayload = 'SECRETO-P12';
      cfg.admin.smtp = { ...cfg.admin.smtp, host: 'smtp.x.ec', password: 'SECRETO-SMTP', pass: 'SECRETO-SMTP' };
      putDoc(db, 'config', cfg, 0);
    },
  );
});

test('GET /api/state sin datos devuelve los valores iniciales', async () => {
  await withServer(async ({ base, admin }) => {
    const body = (await (await get(base, admin, '/api/state')).json()) as { cursor: number; state: PosState };
    const initial = createInitialPosState();
    assert.equal(body.state.products.length, initial.products.length);
    assert.equal(body.state.orders.length, 0);
    assert.equal(body.state.nextFolio, 1);
    assert.equal(body.state.registerOpen, false);
  });
});

test('importar crea las filas y GET /api/state devuelve las mismas ventas', async () => {
  await withServer(async ({ base, admin, caja }) => {
    const state = sampleState();
    const r = await post(base, admin, '/api/import', { state });
    assert.equal(r.status, 200);
    const out = (await r.json()) as { ok: boolean; counts: Record<string, number> };
    assert.equal(out.ok, true);
    assert.deepEqual(
      { orders: out.counts.orders, creditNotes: out.counts.creditNotes, kardex: out.counts.kardex, shifts: out.counts.shifts, closures: out.counts.closures },
      { orders: 2, creditNotes: 1, kardex: 2, shifts: 1, closures: 1 },
    );
    const got = (await (await get(base, caja, '/api/state')).json()) as { cursor: number; state: PosState };
    assert.deepEqual(got.state.orders.map((o) => o.id), ['ord-7', 'ord-6']);
    assert.deepEqual(got.state.orders, state.orders);
    assert.deepEqual(got.state.creditNotes, state.creditNotes);
    assert.deepEqual(got.state.kardex.map((k) => k.id), ['k2', 'k1']);
    assert.equal(got.state.currentShift?.id, 'shift-9');
    assert.equal(got.state.registerOpen, true);
    assert.equal(got.state.openingFloat, 50);
    assert.equal(got.state.cashMovements.length, 1);
    assert.deepEqual(got.state.shiftClosures.map((c) => c.id), ['cl-1']);
    assert.equal(got.state.nextFolio, 8);
    assert.equal(got.state.nextShiftSeq, 10);
    assert.ok(got.cursor > 0);
    assert.deepEqual(got.state.products, state.products);
  });
});

test('la segunda importación responde 409 y no duplica ventas', async () => {
  await withServer(async ({ base, admin, db }) => {
    assert.equal((await post(base, admin, '/api/import', { state: sampleState() })).status, 200);
    assert.equal((await post(base, admin, '/api/import', { state: sampleState() })).status, 409);
    assert.equal((db.prepare('SELECT COUNT(*) n FROM orders').get() as { n: number }).n, 2);
  });
});

test('importar exige Administrador y estado válido', async () => {
  await withServer(async ({ base, admin, caja, db }) => {
    assert.equal((await post(base, caja, '/api/import', { state: sampleState() })).status, 403);
    assert.equal((await post(base, admin, '/api/import', { state: { ...sampleState(), version: 2 } })).status, 400);
    assert.equal((await post(base, admin, '/api/import', { state: { ...sampleState(), orders: 'x' } })).status, 400);
    assert.equal((await post(base, admin, '/api/import', {})).status, 400);
    const dup = sampleState();
    dup.orders = [dup.orders[0], { ...dup.orders[0] }];
    assert.equal((await post(base, admin, '/api/import', { state: dup })).status, 400);
    assert.equal((db.prepare('SELECT COUNT(*) n FROM orders').get() as { n: number }).n, 0);
    assert.equal((db.prepare("SELECT COUNT(*) n FROM counters WHERE key = 'imported'").get() as { n: number }).n, 0);
  });
});

test('importar agrega usuarios de config sin PIN y no toca los existentes', async () => {
  await withServer(async ({ base, admin, db }) => {
    const state = sampleState();
    state.config.users = [
      { id: 'u-admin', name: 'Otro', username: 'ADMIN', email: '', role: 'Cajero', active: true },
      { id: 'u-new', name: 'Nuevo', username: 'nuevo', email: 'n@x.ec', role: 'Cocina', active: true },
    ];
    const before = db.prepare("SELECT * FROM users WHERE id = 'u-admin'").get();
    const r = await post(base, admin, '/api/import', { state });
    assert.equal(((await r.json()) as any).counts.users, 1);
    assert.deepEqual(db.prepare("SELECT * FROM users WHERE id = 'u-admin'").get(), before);
    const n = db.prepare("SELECT role, pin_hash FROM users WHERE id = 'u-new'").get() as any;
    assert.equal(n.role, 'Cocina');
    assert.equal(n.pin_hash, null);
    assert.equal((db.prepare('SELECT COUNT(*) n FROM users').get() as { n: number }).n, 3);
  });
});

test('tras importar, una venta nueva continúa folio y secuencial', async () => {
  await withServer(async ({ base, admin }) => {
    const state = sampleState();
    state.nextFolio = 3; // inferior al máximo importado (7): debe ganar MAX(folio)
    const cfg = state.config as any;
    cfg.emissionPoints = [{ id: 'ep', establishment: '001', emissionPoint: '001', description: 'A', nextInvoiceSeq: 1, nextCreditNoteSeq: 1, active: true }];
    cfg.taxes = [{ id: 't', name: 'IVA 0', sriCode: '0', rate: 0, isDefault: true, active: true }];
    assert.equal((await post(base, admin, '/api/import', { state })).status, 200);
    const r = await post(base, admin, '/api/orders', {
      documentType: '02',
      items: [{ productId: state.products[0].id, quantity: 1 }],
      discountPercent: 0,
      serviceType: 'para_llevar',
      paymentMethod: 'efectivo',
    });
    assert.equal(r.status, 201);
    const o = (await r.json()) as any;
    const order = o.order ?? o;
    assert.equal(order.folio, 8);
    assert.equal(order.invoiceNumber, '001-001-0000013');
  });
});

test('POST /api/state/reset exige Administrador; operations limpia ventas/caja; all deja todo limpio conservando config/usuarios', async () => {
  await withServer(async ({ base, admin, caja }) => {
    const state = sampleState();
    assert.equal((await post(base, admin, '/api/import', { state })).status, 200);
    assert.equal((await post(base, caja, '/api/state/reset', { scope: 'all' })).status, 403);
    assert.equal((await fetch(`${base}/api/state/reset`, { method: 'POST', headers: json, body: '{}' })).status, 401);

    const opRes = await post(base, admin, '/api/state/reset', { scope: 'operations' });
    assert.equal(opRes.status, 200);
    const opBody = (await opRes.json()) as { ok: boolean; state: PosState };
    assert.equal(opBody.ok, true);
    assert.equal(opBody.state.orders.length, 0);
    assert.equal(opBody.state.creditNotes.length, 0);
    assert.equal(opBody.state.kardex.length, 0);
    assert.equal(opBody.state.purchases.length, 0);
    assert.equal(opBody.state.ovenAvailable, 0);
    assert.equal(opBody.state.nextFolio, 1);
    assert.equal(opBody.state.nextComandaSeq, 1);
    assert.ok(opBody.state.products.length > 0);
    assert.ok(opBody.state.customers.length > 1);

    const allRes = await post(base, admin, '/api/state/reset', { scope: 'all' });
    assert.equal(allRes.status, 200);
    const allBody = (await allRes.json()) as { ok: boolean; state: PosState };
    assert.equal(allBody.ok, true);
    assert.equal(allBody.state.products.length, 0);
    assert.equal(allBody.state.suppliers.length, 0);
    assert.equal(allBody.state.promotions.length, 0);
    assert.equal(allBody.state.customers.length, 1);
    assert.equal(allBody.state.customers[0].identification, '9999999999999');
    assert.equal(allBody.state.config.company.ruc, state.config.company.ruc);
    assert.ok(allBody.state.categories.length > 0);
  });
});
