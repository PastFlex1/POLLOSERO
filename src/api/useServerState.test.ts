import assert from 'node:assert/strict';
import test from 'node:test';
import { createInitialPosState } from '../data/seedData';
import type { PosState } from '../types/pos';
import { createApiClient, SESSION_KEY } from './client';
import { emptyRevs } from './stateSync';
import { ServerStore } from './useServerState';

const session = {
  token: 't',
  expiresAt: new Date(Date.now() + 3600_000).toISOString(),
  user: { id: 'u', username: 'a', name: 'A', email: null, role: 'Administrador', active: true },
};

function storage() {
  const m = new Map([[SESSION_KEY, JSON.stringify(session)]]);
  return { getItem: (k: string) => m.get(k) ?? null, setItem: (k: string, v: string) => void m.set(k, v), removeItem: (k: string) => void m.delete(k) };
}

type Handler = (url: string, init: RequestInit) => Response | undefined;
const jsonRes = (status: number, body: unknown) =>
  new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } });

function setup(state: PosState, handler: Handler) {
  const calls: { url: string; method: string; body: any }[] = [];
  const fetchImpl = (async (url: string, init: RequestInit = {}) => {
    const method = init.method ?? 'GET';
    calls.push({ url, method, body: init.body ? JSON.parse(String(init.body)) : undefined });
    if (url === '/api/state') return jsonRes(200, { cursor: 5, revs: { ...emptyRevs(), customers: 2 }, state });
    const res = handler(url, init);
    if (!res) throw new Error(`inesperado ${method} ${url}`);
    return res;
  }) as unknown as typeof fetch;
  const errors: string[] = [];
  const store = new ServerStore(createApiClient({ fetchImpl, storage: storage() }));
  store.onError = (m) => errors.push(m);
  return { store, calls, errors };
}

const idle = async (store: ServerStore) => {
  for (let i = 0; i < 50 && !store.isIdle; i++) await new Promise((r) => setTimeout(r, 1));
};

test('updateState: cambio optimista y PUT del documento con la rev conocida', async () => {
  const initial = { ...createInitialPosState(), customers: [] };
  const { store, calls } = setup(initial, (url, init) =>
    url === '/api/docs/customers' && init.method === 'PUT' ? jsonRes(200, { ok: true, rev: 3 }) : undefined,
  );
  await store.load();
  store.updateState((s) => ({ ...s, customers: [{ id: 'c1' } as any] }));
  assert.deepEqual(store.getSnapshot().state!.customers, [{ id: 'c1' }]);
  await idle(store);
  const put = calls.find((c) => c.method === 'PUT')!;
  assert.deepEqual(put.body, { value: [{ id: 'c1' }], rev: 2 });
});

test('updateState: con 409 vuelve a aplicar el updater sobre el valor del servidor', async () => {
  const initial = { ...createInitialPosState(), customers: [{ id: 'local-old' } as any] };
  let puts = 0;
  const { store, calls } = setup(initial, (url, init) => {
    if (url !== '/api/docs/customers') return undefined;
    if (init.method === 'PUT') return ++puts === 1 ? jsonRes(409, { ok: false, currentRev: 4 }) : jsonRes(200, { ok: true, rev: 5 });
    return jsonRes(200, { rev: 4, value: [{ id: 'remoto' }] });
  });
  await store.load();
  store.updateState((s) => ({ ...s, customers: [{ id: 'nuevo' } as any, ...s.customers] }));
  await idle(store);
  const last = calls.filter((c) => c.method === 'PUT').at(-1)!;
  assert.deepEqual(last.body, { value: [{ id: 'nuevo' }, { id: 'remoto' }], rev: 4 });
  assert.deepEqual(store.getSnapshot().state!.customers, [{ id: 'nuevo' }, { id: 'remoto' }]);
});

test('updateState: si falla (403), revierte al valor del servidor y avisa', async () => {
  const initial = { ...createInitialPosState(), customers: [{ id: 'srv' } as any] };
  const { store, errors, calls } = setup(initial, (url, init) => {
    if (url !== '/api/docs/customers') return undefined;
    return init.method === 'PUT'
      ? jsonRes(403, { ok: false, error: 'Permiso denegado' })
      : jsonRes(200, { rev: 2, value: [{ id: 'srv' }] });
  });
  await store.load();
  store.updateState((s) => ({ ...s, customers: [] }));
  await idle(store);
  await new Promise((r) => setTimeout(r, 5));
  assert.deepEqual(errors, ['Permiso denegado']);
  assert.deepEqual(store.getSnapshot().state!.customers, [{ id: 'srv' }]);
  // Revierte pidiendo solo ese documento, no el estado completo.
  assert.equal(calls.filter((c) => c.url === '/api/state').length, 1);
  assert.ok(calls.some((c) => c.url === '/api/docs/customers' && c.method === 'GET'));
});

test('cambio de estado de una venta se envía como PATCH; kardex nuevo como POST', async () => {
  const initial = createInitialPosState();
  const o = { id: 'o1', folio: 1, status: 'preparando', sriStatus: 'pendiente', items: [] } as any;
  initial.orders = [o];
  const { store, calls } = setup(initial, (url, init) => {
    if (url === '/api/orders/o1' && init.method === 'PATCH') return jsonRes(200, { ok: true, order: { ...o, status: 'listo' } });
    if (url === '/api/kardex') return jsonRes(201, { ok: true, inserted: 1 });
    return undefined;
  });
  await store.load();
  store.updateState((s) => ({
    ...s,
    orders: s.orders.map((x) => ({ ...x, status: 'listo' })),
    kardex: [{ id: 'k-new' } as any, ...s.kardex],
  }));
  await idle(store);
  assert.deepEqual(calls.find((c) => c.method === 'PATCH')!.body, { status: 'listo' });
  assert.deepEqual(calls.find((c) => c.url === '/api/kardex')!.body.entries.map((k: any) => k.id), ['k-new']);
});

test('syncNow fusiona la respuesta y avanza el cursor', async () => {
  const initial = { ...createInitialPosState(), customers: [] };
  const { store, calls } = setup(initial, (url) =>
    url.startsWith('/api/sync')
      ? jsonRes(200, { cursor: 9, docs: { customers: { rev: 7, value: [{ id: 'x' }] } }, orders: [], creditNotes: [], shifts: [] })
      : undefined,
  );
  await store.load();
  await store.syncNow();
  assert.equal(calls.at(-1)!.url, '/api/sync?since=5');
  assert.deepEqual(store.getSnapshot().state!.customers, [{ id: 'x' }]);
  await store.syncNow();
  assert.equal(calls.at(-1)!.url, '/api/sync?since=9');
});

test('PATCH de venta fallido: vuelve a pedir la venta al servidor y la reemplaza', async () => {
  const initial = createInitialPosState();
  const o = { id: 'o1', folio: 1, status: 'preparando', sriStatus: 'pendiente', items: [] } as any;
  initial.orders = [o];
  const { store, errors } = setup(initial, (url, init) => {
    if (url === '/api/orders/o1' && init.method === 'PATCH') return jsonRes(409, { ok: false, error: 'La venta está cancelada' });
    if (url === '/api/orders/o1') return jsonRes(200, { ok: true, order: { ...o, status: 'cancelado', sriStatus: 'anulada' } });
    if (url.startsWith('/api/sync')) return jsonRes(200, { cursor: 5, docs: {}, orders: [], creditNotes: [], shifts: [] });
    return undefined;
  });
  await store.load();
  store.updateState((s) => ({ ...s, orders: s.orders.map((x) => ({ ...x, status: 'listo' as const })) }));
  await idle(store);
  assert.deepEqual(errors, ['La venta está cancelada']);
  assert.equal(store.getSnapshot().state!.orders[0].status, 'cancelado');
});

test('PATCH de nota de crédito fallido: vuelve a pedir la nota al servidor', async () => {
  const initial = createInitialPosState();
  const nc = { id: 'n1', sriStatus: 'pendiente', createdAt: '2026-01-01' } as any;
  initial.creditNotes = [nc];
  const { store } = setup(initial, (url, init) => {
    if (url === '/api/credit-notes/n1' && init.method === 'PATCH') return jsonRes(500, { ok: false, error: 'x' });
    if (url === '/api/credit-notes/n1') return jsonRes(200, { ok: true, creditNote: { ...nc, sriStatus: 'devuelta' } });
    if (url.startsWith('/api/sync')) return jsonRes(200, { cursor: 5, docs: {}, orders: [], creditNotes: [], shifts: [] });
    return undefined;
  });
  await store.load();
  store.updateState((s) => ({ ...s, creditNotes: s.creditNotes.map((x) => ({ ...x, sriStatus: 'autorizada' as const })) }));
  await idle(store);
  assert.equal(store.getSnapshot().state!.creditNotes[0].sriStatus, 'devuelta');
});

test('kardex no se envía si falló el PUT de products del mismo cambio', async () => {
  const initial = createInitialPosState();
  const { store, calls } = setup(initial, (url, init) => {
    if (url === '/api/docs/products' && init.method === 'PUT') return jsonRes(403, { ok: false, error: 'Permiso denegado' });
    if (url === '/api/docs/products') return jsonRes(200, { rev: 0, value: initial.products });
    if (url === '/api/kardex') return jsonRes(201, { ok: true, inserted: 1 });
    if (url.startsWith('/api/sync')) return jsonRes(200, { cursor: 5, docs: {}, orders: [], creditNotes: [], shifts: [] });
    return undefined;
  });
  await store.load();
  store.updateState((s) => ({
    ...s,
    products: s.products.map((p, i) => (i === 0 ? { ...p, stock: p.stock + 5 } : p)),
    kardex: [{ id: 'k-new' } as any, ...s.kardex],
  }));
  await idle(store);
  assert.equal(calls.filter((c) => c.url === '/api/kardex').length, 0);
});
