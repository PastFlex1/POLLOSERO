import assert from 'node:assert/strict';
import type { AddressInfo } from 'node:net';
import type { DatabaseSync } from 'node:sqlite';
import test from 'node:test';
import { createInitialPosState } from '../../../src/data/seedData';
import { createApp } from '../app.ts';
import { hashPin } from '../auth/passwords.ts';
import { openDb } from '../db/connection.ts';

const json = { 'Content-Type': 'application/json' };
const bearer = (t: string) => ({ ...json, Authorization: `Bearer ${t}` });

type Ctx = { base: string; db: DatabaseSync; caja: string; cocina: string };

async function withServer(fn: (ctx: Ctx) => Promise<void>) {
  const db = openDb(':memory:');
  for (const [id, username, role, pin] of [['u-caja', 'caja', 'Cajero', '4321'], ['u-coc', 'cocina', 'Cocina', '1357']]) {
    db.prepare('INSERT INTO users (id, username, name, email, role, active, pin_hash) VALUES (?, ?, ?, NULL, ?, 1, ?)')
      .run(id, username, username, role, hashPin(pin));
  }
  const server = createApp(db).listen(0, '127.0.0.1');
  await new Promise((r) => server.once('listening', r));
  const base = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
  const token = async (username: string, pin: string) => {
    const r = await fetch(`${base}/api/auth/login`, { method: 'POST', headers: json, body: JSON.stringify({ username, pin }) });
    return ((await r.json()) as { token: string }).token;
  };
  try {
    await fn({ base, db, caja: await token('caja', '4321'), cocina: await token('cocina', '1357') });
  } finally {
    server.close();
  }
}

const SIGNED = '<factura>' + 'x'.repeat(2000) + '</factura>';
const AUTH = '<autorizacion>' + 'y'.repeat(2000) + '</autorizacion>';

async function saleWithXml(ctx: Ctx) {
  const p = createInitialPosState().products.find((x) => x.available)!;
  const call = (method: string, path: string, body?: unknown) =>
    fetch(`${ctx.base}${path}`, { method, headers: bearer(ctx.caja), body: body ? JSON.stringify(body) : undefined });
  const order = ((await (await call('POST', '/api/orders', {
    documentType: '01', items: [{ productId: p.id, quantity: 1 }], discountPercent: 0,
    serviceType: 'para_llevar', paymentMethod: 'tarjeta',
  })).json()) as any).order;
  assert.equal((await call('PATCH', `/api/orders/${order.id}`, { sriStatus: 'autorizada', sriSignedXml: SIGNED, sriAuthorizedXml: AUTH })).status, 200);
  const nc = ((await (await call('POST', '/api/credit-notes', { orderId: order.id, reason: 'x' })).json()) as any).creditNote;
  assert.equal((await call('PATCH', `/api/credit-notes/${nc.id}`, { signedXml: SIGNED, authorizedXml: AUTH })).status, 200);
  return { order, nc, call };
}

const noXml = (o: any) =>
  !('sriSignedXml' in o) && !('sriAuthorizedXml' in o) && !('signedXml' in o) && !('authorizedXml' in o);

test('/api/state, /api/sync y GET /api/orders no envían el XML SRI; marcan que existe', async () => {
  await withServer(async (ctx) => {
    const { order, nc } = await saleWithXml(ctx);
    const get = async (path: string) => (await (await fetch(`${ctx.base}${path}`, { headers: bearer(ctx.caja) })).json()) as any;

    const { state } = await get('/api/state');
    const so = state.orders.find((o: any) => o.id === order.id);
    const sn = state.creditNotes.find((c: any) => c.id === nc.id);
    assert.ok(noXml(so) && noXml(sn));
    assert.equal(so.sriXmlAvailable, true);
    assert.equal(sn.xmlAvailable, true);
    assert.ok(!JSON.stringify(state).includes('xxxxxxxxxx'));

    const sync = await get('/api/sync?since=0');
    assert.ok(sync.orders.length && sync.orders.every(noXml));
    assert.ok(sync.creditNotes.length && sync.creditNotes.every(noXml));
    assert.equal(sync.orders.find((o: any) => o.id === order.id).sriXmlAvailable, true);

    const list = await get('/api/orders');
    assert.ok(list.orders.every(noXml));
  });
});

test('GET /api/orders/:id y /api/credit-notes/:id devuelven la entidad completa con XML', async () => {
  await withServer(async (ctx) => {
    const { order, nc } = await saleWithXml(ctx);
    const r = await fetch(`${ctx.base}/api/orders/${order.id}`, { headers: bearer(ctx.cocina) });
    assert.equal(r.status, 200);
    const full = ((await r.json()) as any).order;
    assert.equal(full.sriSignedXml, SIGNED);
    assert.equal(full.sriAuthorizedXml, AUTH);
    assert.equal(full.sriXmlAvailable, undefined);
    const rn = await fetch(`${ctx.base}/api/credit-notes/${nc.id}`, { headers: bearer(ctx.cocina) });
    assert.equal(rn.status, 200);
    assert.equal(((await rn.json()) as any).creditNote.authorizedXml, AUTH);
    assert.equal((await fetch(`${ctx.base}/api/orders/nada`, { headers: bearer(ctx.caja) })).status, 404);
    assert.equal((await fetch(`${ctx.base}/api/credit-notes/nada`, { headers: bearer(ctx.caja) })).status, 404);
    assert.equal((await fetch(`${ctx.base}/api/orders/${order.id}`)).status, 401);
  });
});

test('PATCH sin XML (o con XML vacío) conserva el XML guardado', async () => {
  await withServer(async (ctx) => {
    const { order, nc, call } = await saleWithXml(ctx);
    assert.equal((await call('PATCH', `/api/orders/${order.id}`, { sriErrorMessage: 'nada' })).status, 200);
    assert.equal((await call('PATCH', `/api/orders/${order.id}`, { sriSignedXml: '', sriAuthorizedXml: '' })).status, 200);
    assert.equal((await call('PATCH', `/api/credit-notes/${nc.id}`, { signedXml: '', authorizedXml: '', sriErrorMessage: 'x' })).status, 200);
    const stored = JSON.parse((ctx.db.prepare('SELECT json FROM orders WHERE id = ?').get(order.id) as any).json);
    assert.equal(stored.sriSignedXml, SIGNED);
    assert.equal(stored.sriAuthorizedXml, AUTH);
    assert.equal(stored.sriErrorMessage, 'nada');
    const storedNc = JSON.parse((ctx.db.prepare('SELECT json FROM credit_notes WHERE id = ?').get(nc.id) as any).json);
    assert.equal(storedNc.signedXml, SIGNED);
    assert.equal(storedNc.authorizedXml, AUTH);
  });
});
