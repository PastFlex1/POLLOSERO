import assert from 'node:assert/strict';
import type { AddressInfo } from 'node:net';
import test from 'node:test';
import { createApp } from './app.ts';
import { openDb } from './db/connection.ts';

async function withServer(fn: (base: string) => Promise<void>) {
  const app = createApp(openDb(':memory:'), (a) => {
    a.get('/api/boom', () => {
      throw new Error('secreto interno');
    });
    a.post('/api/echo', (req, res) => res.json({ ok: true, body: req.body }));
  });
  const server = app.listen(0, '127.0.0.1');
  await new Promise((r) => server.once('listening', r));
  try {
    await fn(`http://127.0.0.1:${(server.address() as AddressInfo).port}`);
  } finally {
    server.close();
  }
}

const json = { 'Content-Type': 'application/json' };

test('JSON malformado responde 400 JSON', async () => {
  await withServer(async (base) => {
    const r = await fetch(`${base}/api/echo`, { method: 'POST', headers: json, body: '{bad' });
    assert.equal(r.status, 400);
    assert.deepEqual(await r.json(), { ok: false, error: 'Solicitud inválida' });
  });
});

test('cuerpo mayor a 5 MB responde 413 JSON', async () => {
  await withServer(async (base) => {
    const body = JSON.stringify({ x: 'a'.repeat(5 * 1024 * 1024 + 10) });
    const r = await fetch(`${base}/api/echo`, { method: 'POST', headers: json, body });
    assert.equal(r.status, 413);
    assert.deepEqual(await r.json(), { ok: false, error: 'Cuerpo demasiado grande' });
  });
});

test('error inesperado responde 500 genérico y se registra', async (t) => {
  const log = t.mock.method(console, 'error', () => {});
  await withServer(async (base) => {
    const r = await fetch(`${base}/api/boom`);
    assert.equal(r.status, 500);
    assert.deepEqual(await r.json(), { ok: false, error: 'Error interno del servidor' });
  });
  assert.equal(log.mock.callCount(), 1);
});

test('ruta /api desconocida responde 404 con ok:false', async () => {
  await withServer(async (base) => {
    const r = await fetch(`${base}/api/nope`);
    assert.equal(r.status, 404);
    assert.deepEqual(await r.json(), { ok: false, error: 'Ruta no encontrada' });
  });
});
