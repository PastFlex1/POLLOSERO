import assert from 'node:assert/strict';
import test from 'node:test';
import { ApiError, createApiClient, SESSION_KEY, type Session } from './client';

function memoryStorage(initial: Record<string, string> = {}) {
  const data = new Map(Object.entries(initial));
  return {
    getItem: (k: string) => (data.has(k) ? data.get(k)! : null),
    setItem: (k: string, v: string) => void data.set(k, v),
    removeItem: (k: string) => void data.delete(k),
    data,
  };
}

const session: Session = {
  token: 'tok-123',
  expiresAt: new Date(Date.now() + 3600_000).toISOString(),
  user: { id: 'u1', username: 'caja', name: 'Caja', email: null, role: 'Cajero', active: true },
};

type Call = { url: string; init: RequestInit };

function fakeFetch(responses: Array<(call: Call) => Response>) {
  const calls: Call[] = [];
  const impl = (async (url: string, init: RequestInit = {}) => {
    const call = { url: String(url), init };
    calls.push(call);
    const next = responses.shift();
    if (!next) throw new Error(`petición inesperada: ${url}`);
    return next(call);
  }) as unknown as typeof fetch;
  return { impl, calls };
}

const jsonRes = (status: number, body: unknown) =>
  new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } });

test('apiFetch añade Authorization: Bearer <token> de la sesión guardada', async () => {
  const storage = memoryStorage({ [SESSION_KEY]: JSON.stringify(session) });
  const { impl, calls } = fakeFetch([() => jsonRes(200, { ok: true })]);
  const api = createApiClient({ fetchImpl: impl, storage });
  const res = await api.apiFetch('/api/state');
  assert.equal(res.status, 200);
  assert.equal(new Headers(calls[0].init.headers).get('Authorization'), 'Bearer tok-123');
});

test('apiFetch con cuerpo string pone Content-Type JSON', async () => {
  const storage = memoryStorage({ [SESSION_KEY]: JSON.stringify(session) });
  const { impl, calls } = fakeFetch([() => jsonRes(200, {})]);
  const api = createApiClient({ fetchImpl: impl, storage });
  await api.apiFetch('/api/orders', { method: 'POST', body: '{}' });
  assert.equal(new Headers(calls[0].init.headers).get('Content-Type'), 'application/json');
});

test('respuesta 401 llama a onUnauthorized y limpia la sesión', async () => {
  const storage = memoryStorage({ [SESSION_KEY]: JSON.stringify(session) });
  const { impl } = fakeFetch([() => jsonRes(401, { ok: false, error: 'No autorizado' })]);
  let called = 0;
  const api = createApiClient({ fetchImpl: impl, storage, onUnauthorized: () => called++ });
  const res = await api.apiFetch('/api/sync?since=0');
  assert.equal(res.status, 401);
  assert.equal(called, 1);
  assert.equal(storage.getItem(SESSION_KEY), null);
  assert.equal(api.getSession(), null);
});

test('sesión vencida no se devuelve y no se envía el token', async () => {
  const expired = { ...session, expiresAt: new Date(Date.now() - 1000).toISOString() };
  const storage = memoryStorage({ [SESSION_KEY]: JSON.stringify(expired) });
  const { impl, calls } = fakeFetch([() => jsonRes(200, {})]);
  const api = createApiClient({ fetchImpl: impl, storage });
  assert.equal(api.getSession(), null);
  await api.apiFetch('/api/state');
  assert.equal(new Headers(calls[0].init.headers).get('Authorization'), null);
});

test('login guarda la sesión; 401 en login lanza ApiError sin llamar a onUnauthorized', async () => {
  const storage = memoryStorage();
  let called = 0;
  const { impl, calls } = fakeFetch([
    () => jsonRes(401, { ok: false, error: 'Usuario o PIN incorrectos' }),
    () => jsonRes(200, { ok: true, ...session }),
  ]);
  const api = createApiClient({ fetchImpl: impl, storage, onUnauthorized: () => called++ });
  await assert.rejects(api.login('caja', '0000'), (e: unknown) => e instanceof ApiError && e.status === 401 && e.message === 'Usuario o PIN incorrectos');
  assert.equal(called, 0);
  const s = await api.login('caja', '4321');
  assert.equal(s.token, 'tok-123');
  assert.equal(JSON.parse(String(calls[1].init.body)).pin, '4321');
  assert.equal(api.getSession()?.user.role, 'Cajero');
  assert.ok(storage.getItem(SESSION_KEY));
});

test('apiJson lanza ApiError con el mensaje del servidor (403)', async () => {
  const storage = memoryStorage({ [SESSION_KEY]: JSON.stringify(session) });
  const { impl } = fakeFetch([() => jsonRes(403, { ok: false, error: 'Permiso denegado' })]);
  const api = createApiClient({ fetchImpl: impl, storage });
  await assert.rejects(api.apiJson('/api/docs/config', { method: 'PUT', body: '{}' }), (e: unknown) => e instanceof ApiError && e.status === 403 && e.message === 'Permiso denegado');
});

test('saveDoc con 409 recarga el documento y reintenta una vez con la rev nueva', async () => {
  const storage = memoryStorage({ [SESSION_KEY]: JSON.stringify(session) });
  const { impl, calls } = fakeFetch([
    () => jsonRes(409, { ok: false, error: 'conflicto', currentRev: 7 }),
    () => jsonRes(200, { rev: 7, value: ['remoto'] }),
    () => jsonRes(200, { ok: true, rev: 8 }),
  ]);
  const api = createApiClient({ fetchImpl: impl, storage });
  const out = await api.saveDoc('customers', 3, ['local'], (server) => [...(server as string[]), 'local']);
  assert.deepEqual(out, { rev: 8, value: ['remoto', 'local'] });
  assert.equal(calls.length, 3);
  assert.equal(calls[0].init.method, 'PUT');
  assert.deepEqual(JSON.parse(String(calls[0].init.body)), { value: ['local'], rev: 3 });
  assert.equal(calls[1].url, '/api/docs/customers');
  assert.equal(calls[1].init.method ?? 'GET', 'GET');
  assert.deepEqual(JSON.parse(String(calls[2].init.body)), { value: ['remoto', 'local'], rev: 7 });
});

test('saveDoc: un segundo 409 se propaga como ApiError (solo un reintento)', async () => {
  const storage = memoryStorage({ [SESSION_KEY]: JSON.stringify(session) });
  const { impl, calls } = fakeFetch([
    () => jsonRes(409, { ok: false, currentRev: 7 }),
    () => jsonRes(200, { rev: 7, value: [] }),
    () => jsonRes(409, { ok: false, currentRev: 8 }),
  ]);
  const api = createApiClient({ fetchImpl: impl, storage });
  await assert.rejects(api.saveDoc('customers', 3, [], (v) => v), (e: unknown) => e instanceof ApiError && e.status === 409);
  assert.equal(calls.length, 3);
});

test('saveDoc sin conflicto hace un solo PUT', async () => {
  const storage = memoryStorage({ [SESSION_KEY]: JSON.stringify(session) });
  const { impl, calls } = fakeFetch([() => jsonRes(200, { ok: true, rev: 4 })]);
  const api = createApiClient({ fetchImpl: impl, storage });
  assert.deepEqual(await api.saveDoc('oven', 3, { ovenAvailable: 1 }, (v) => v), { rev: 4, value: { ovenAvailable: 1 } });
  assert.equal(calls.length, 1);
});

test('apiFetch rechaza rutas fuera de /api/ (el token no sale del API)', async () => {
  const storage = memoryStorage({ [SESSION_KEY]: JSON.stringify(session) });
  const { impl, calls } = fakeFetch([]);
  const api = createApiClient({ fetchImpl: impl, storage });
  for (const bad of ['https://evil.example/api/x', '//evil.example/api/x', '/apix', 'api/state', '/other']) {
    await assert.rejects(api.apiFetch(bad), /\/api\//);
  }
  assert.equal(calls.length, 0);
});

test('401 de una petición con un token viejo no cierra la sesión nueva', async () => {
  const storage = memoryStorage({ [SESSION_KEY]: JSON.stringify(session) });
  const newer = { ...session, token: 'tok-nuevo' };
  let called = 0;
  // La petición sale con tok-123; mientras tanto el usuario vuelve a ingresar (tok-nuevo).
  const { impl } = fakeFetch([
    () => {
      storage.setItem(SESSION_KEY, JSON.stringify(newer));
      return jsonRes(401, { ok: false });
    },
  ]);
  const api = createApiClient({ fetchImpl: impl, storage, onUnauthorized: () => called++ });
  const res = await api.apiFetch('/api/sync?since=0');
  assert.equal(res.status, 401);
  assert.equal(called, 0);
  assert.equal(api.getSession()?.token, 'tok-nuevo');
});
