import assert from 'node:assert/strict';
import { spawn, spawnSync, type ChildProcess } from 'node:child_process';
import { mkdtempSync, rmSync } from 'node:fs';
import { createServer } from 'node:net';
import type { Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import type { DatabaseSync } from 'node:sqlite';
import test from 'node:test';
import { createInitialPosState } from '../../src/data/seedData';
import type { Order } from '../../src/types/pos';
import { createApp } from './app.ts';
import { hashPin } from './auth/passwords.ts';
import { openDb } from './db/connection.ts';

const json = { 'Content-Type': 'application/json' };

function addUser(db: DatabaseSync, id: string, username: string, pin: string) {
  db.prepare(
    "INSERT INTO users (id, username, name, email, role, active, pin_hash) VALUES (?, ?, ?, ?, 'Cajero', 1, ?)",
  ).run(id, username, username, `${username}@x.ec`, hashPin(pin));
}

async function listen(db: DatabaseSync): Promise<{ server: Server; base: string }> {
  const server = createApp(db).listen(0, '127.0.0.1');
  await new Promise((r) => server.once('listening', r));
  return { server, base: `http://127.0.0.1:${(server.address() as AddressInfo).port}` };
}

async function tokenFor(base: string, username: string, pin: string): Promise<string> {
  const r = await fetch(`${base}/api/auth/login`, { method: 'POST', headers: json, body: JSON.stringify({ username, pin }) });
  assert.equal(r.status, 200);
  return ((await r.json()) as { token: string }).token;
}

function productId(): string {
  const p = createInitialPosState().products.find((x) => x.available && x.chickenUnits > 0);
  assert.ok(p);
  return p!.id;
}

async function sell(base: string, token: string, pid: string) {
  const r = await fetch(`${base}/api/orders`, {
    method: 'POST',
    headers: { ...json, Authorization: `Bearer ${token}` },
    body: JSON.stringify({
      documentType: '01',
      items: [{ productId: pid, quantity: 1 }],
      discountPercent: 0,
      serviceType: 'para_llevar',
      paymentMethod: 'efectivo',
    }),
  });
  return { status: r.status, body: (await r.json()) as { order: Order; error?: string } };
}

function assertUnique(results: { status: number; body: { order: Order; error?: string } }[], n: number) {
  for (const r of results) assert.equal(r.status, 201, r.body.error);
  const folios = results.map((r) => r.body.order.folio).sort((a, b) => a - b);
  assert.deepEqual(folios, Array.from({ length: n }, (_, i) => i + 1), 'folios únicos y consecutivos');
  const seqs = results.map((r) => Number(r.body.order.invoiceNumber.split('-').pop()));
  assert.equal(new Set(seqs).size, n, 'secuenciales únicos');
  const sorted = [...seqs].sort((a, b) => a - b);
  for (let i = 1; i < sorted.length; i++) assert.equal(sorted[i], sorted[i - 1] + 1, 'secuenciales consecutivos');
  assert.equal(new Set(results.map((r) => r.body.order.accessKey)).size, n, 'claves de acceso únicas');
}

test('20 ventas en paralelo con dos usuarios: folios y secuenciales únicos y consecutivos', async () => {
  const db = openDb(':memory:');
  addUser(db, 'u-a', 'caja1', '1111');
  addUser(db, 'u-b', 'caja2', '2222');
  const { server, base } = await listen(db);
  try {
    const tokens = [await tokenFor(base, 'caja1', '1111'), await tokenFor(base, 'caja2', '2222')];
    const pid = productId();
    const results = await Promise.all(Array.from({ length: 20 }, (_, i) => sell(base, tokens[i % 2], pid)));
    assertUnique(results, 20);
  } finally {
    server.close();
    db.close();
  }
});

// Nota: node:sqlite es síncrono y ambos servidores comparten hilo, así que aquí las transacciones no
// compiten; esto solo prueba contadores compartidos en el archivo y visibilidad WAL entre conexiones.
// La contención real (SQLITE_BUSY) se prueba abajo con procesos separados.
test('dos servidores con conexiones separadas al mismo archivo: contadores compartidos y visibilidad WAL', async () => {
  const dir = mkdtempSync(join(tmpdir(), 'pos-conc-'));
  const file = join(dir, 'pos.sqlite');
  const dbA = openDb(file);
  addUser(dbA, 'u-a', 'caja1', '1111');
  addUser(dbA, 'u-b', 'caja2', '2222');
  const dbB = openDb(file);
  const a = await listen(dbA);
  const b = await listen(dbB);
  try {
    const tokA = await tokenFor(a.base, 'caja1', '1111');
    const tokB = await tokenFor(b.base, 'caja2', '2222');
    const pid = productId();
    const results = await Promise.all(
      Array.from({ length: 20 }, (_, i) => (i % 2 ? sell(a.base, tokA, pid) : sell(b.base, tokB, pid))),
    );
    assertUnique(results, 20);
  } finally {
    a.server.close();
    b.server.close();
    dbA.close();
    dbB.close();
    rmSync(dir, { recursive: true, force: true });
  }
});

async function freePort(): Promise<number> {
  const srv = createServer();
  await new Promise<void>((r) => srv.listen(0, '127.0.0.1', r));
  const port = (srv.address() as AddressInfo).port;
  await new Promise((r) => srv.close(r));
  return port;
}

function killTree(p: ChildProcess) {
  if (p.exitCode !== null || !p.pid) return;
  if (process.platform === 'win32') spawnSync('taskkill', ['/pid', String(p.pid), '/t', '/f'], { stdio: 'ignore' });
  else p.kill();
}

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..', '..');

/** Lanza la API y la registra en `children` antes de esperar, para que siempre se limpie. */
async function startApi(file: string, port: number, children: ChildProcess[]): Promise<ChildProcess> {
  const child = spawn(process.execPath, [join(ROOT, 'node_modules/tsx/dist/cli.mjs'), join(ROOT, 'backend/src/index.ts')], {
    cwd: ROOT,
    env: { ...process.env, DB_PATH: file, API_PORT: String(port), HOST: '127.0.0.1' },
    stdio: ['ignore', 'pipe', 'pipe'],
  });
  children.push(child);
  let log = '';
  child.stdout!.on('data', (d) => (log += d));
  child.stderr!.on('data', (d) => (log += d));
  const deadline = Date.now() + 20000;
  while (!/escuchando/.test(log)) {
    if (child.exitCode !== null) throw new Error(`la API terminó antes de arrancar:\n${log}`);
    if (Date.now() > deadline) throw new Error(`la API no arrancó:\n${log}`);
    await new Promise((r) => setTimeout(r, 100));
  }
  return child;
}

test('dos procesos de la API sobre el mismo archivo: 40 ventas en paralelo sin duplicados ni 500', { timeout: 60000 }, async () => {
  const dir = mkdtempSync(join(tmpdir(), 'pos-mp-'));
  const file = join(dir, 'pos.sqlite');
  const seed = openDb(file);
  addUser(seed, 'u-a', 'caja1', '1111');
  addUser(seed, 'u-b', 'caja2', '2222');
  seed.close();
  const children: ChildProcess[] = [];
  try {
    const [pa, pb] = [await freePort(), await freePort()];
    // Se arrancan en serie: la siembra de documentos del primer arranque no debe competir.
    await startApi(file, pa, children);
    await startApi(file, pb, children);
    const a = `http://127.0.0.1:${pa}`;
    const b = `http://127.0.0.1:${pb}`;
    const [tokA, tokB] = [await tokenFor(a, 'caja1', '1111'), await tokenFor(b, 'caja2', '2222')];
    const pid = productId();
    const N = 40;
    const results = await Promise.all(
      Array.from({ length: N }, (_, i) => (i % 2 ? sell(a, tokA, pid) : sell(b, tokB, pid))),
    );
    assertUnique(results, N);
  } finally {
    for (const c of children) killTree(c);
    await new Promise((r) => setTimeout(r, 500));
    rmSync(dir, { recursive: true, force: true });
  }
});
