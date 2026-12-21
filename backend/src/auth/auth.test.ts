import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import type { AddressInfo } from 'node:net';
import type { DatabaseSync } from 'node:sqlite';
import test from 'node:test';
import { createApp } from '../app.ts';
import { openDb } from '../db/connection.ts';
import { requireAuth, requireRole } from './middleware.ts';
import { hashPin, verifyPin } from './passwords.ts';
import { createSession } from './sessions.ts';
import { seedUsers } from './seed.ts';

type Ctx = { base: string; db: DatabaseSync };

function addUser(db: DatabaseSync, id: string, username: string, role: string, pin: string | null, active = 1) {
  db.prepare(
    'INSERT INTO users (id, username, name, email, role, active, pin_hash) VALUES (?, ?, ?, ?, ?, ?, ?)',
  ).run(id, username, username, `${username}@x.ec`, role, active, pin ? hashPin(pin) : null);
}

async function withServer(fn: (ctx: Ctx) => Promise<void>) {
  const db = openDb(':memory:');
  addUser(db, 'u-admin', 'admin', 'Administrador', '123456');
  addUser(db, 'u-caja', 'caja', 'Cajero', '4321');
  addUser(db, 'u-off', 'off', 'Cajero', '5555', 0);
  addUser(db, 'u-nopin', 'nopin', 'Cocina', null);
  const app = createApp(db, (a) => {
    a.get('/api/test/me', requireAuth(db), (req, res) => res.json({ ok: true, user: req.user }));
    a.get('/api/test/admin', requireAuth(db), requireRole('Administrador'), (_req, res) => res.json({ ok: true }));
  });
  const server = app.listen(0, '127.0.0.1');
  await new Promise((r) => server.once('listening', r));
  try {
    await fn({ base: `http://127.0.0.1:${(server.address() as AddressInfo).port}`, db });
  } finally {
    server.close();
  }
}

const json = { 'Content-Type': 'application/json' };
const bearer = (token: string) => ({ ...json, Authorization: `Bearer ${token}` });

async function login(base: string, username: string, pin: string) {
  return fetch(`${base}/api/auth/login`, { method: 'POST', headers: json, body: JSON.stringify({ username, pin }) });
}

async function tokenFor(base: string, username: string, pin: string): Promise<string> {
  const r = await login(base, username, pin);
  assert.equal(r.status, 200);
  return ((await r.json()) as { token: string }).token;
}

test('hashPin usa sal aleatoria y verifyPin compara', () => {
  const a = hashPin('1234');
  const b = hashPin('1234');
  assert.notEqual(a, b);
  assert.ok(!a.includes('1234'));
  assert.equal(verifyPin('1234', a), true);
  assert.equal(verifyPin('1235', a), false);
  assert.equal(verifyPin('1234', 'basura'), false);
});

test('login correcto devuelve token y usuario sin pin_hash', async () => {
  await withServer(async ({ base, db }) => {
    const r = await login(base, 'admin', '123456');
    assert.equal(r.status, 200);
    const body = (await r.json()) as any;
    assert.equal(body.ok, true);
    assert.match(body.token, /^[0-9a-f]{64}$/);
    assert.deepEqual(body.user, {
      id: 'u-admin', username: 'admin', name: 'admin', email: 'admin@x.ec', role: 'Administrador', active: true,
    });
    const row = db.prepare('SELECT token_hash, expires_at FROM sessions').get() as any;
    assert.equal(row.token_hash, createHash('sha256').update(body.token).digest('hex'));
    const ttl = Date.parse(row.expires_at) - Date.now();
    assert.ok(ttl > 11.9 * 3600_000 && ttl <= 12 * 3600_000);
    const me = await fetch(`${base}/api/test/me`, { headers: bearer(body.token) });
    assert.equal(me.status, 200);
    assert.deepEqual(((await me.json()) as any).user, { id: 'u-admin', role: 'Administrador' });
  });
});

test('PIN erróneo y usuario inexistente responden 401 con el mismo mensaje', async () => {
  await withServer(async ({ base }) => {
    const a = await login(base, 'admin', '000000');
    const b = await login(base, 'nadie', '000000');
    const c = await login(base, 'nopin', '000000');
    assert.equal(a.status, 401);
    assert.equal(b.status, 401);
    assert.equal(c.status, 401);
    const [ja, jb, jc] = await Promise.all([a.json(), b.json(), c.json()]);
    assert.deepEqual(ja, { ok: false, error: 'Usuario o PIN incorrectos' });
    assert.deepEqual(jb, ja);
    assert.deepEqual(jc, ja);
  });
});

test('usuario inactivo no puede iniciar sesión', async () => {
  await withServer(async ({ base }) => {
    const r = await login(base, 'off', '5555');
    assert.equal(r.status, 401);
  });
});

test('token vencido responde 401', async () => {
  await withServer(async ({ base, db }) => {
    const { token } = createSession(db, 'u-admin');
    db.prepare('UPDATE sessions SET expires_at = ?').run(new Date(Date.now() - 1000).toISOString());
    const r = await fetch(`${base}/api/test/me`, { headers: bearer(token) });
    assert.equal(r.status, 401);
    assert.deepEqual(await r.json(), { ok: false, error: 'No autorizado' });
  });
});

test('Cajero recibe 403 en ruta de Administrador', async () => {
  await withServer(async ({ base }) => {
    const token = await tokenFor(base, 'caja', '4321');
    const r = await fetch(`${base}/api/test/admin`, { headers: bearer(token) });
    assert.equal(r.status, 403);
    assert.deepEqual(await r.json(), { ok: false, error: 'Permiso denegado' });
  });
});

test('ruta sin token o con token inventado responde 401', async () => {
  await withServer(async ({ base }) => {
    assert.equal((await fetch(`${base}/api/test/me`)).status, 401);
    const r = await fetch(`${base}/api/test/me`, { headers: bearer('f'.repeat(64)) });
    assert.equal(r.status, 401);
  });
});

test('5 intentos fallidos bloquean el usuario con 429', async () => {
  await withServer(async ({ base }) => {
    for (let i = 0; i < 5; i++) assert.equal((await login(base, 'caja', '0000')).status, 401);
    const r = await login(base, 'caja', '4321');
    assert.equal(r.status, 429);
    assert.equal(((await r.json()) as any).ok, false);
    assert.equal((await login(base, 'admin', '123456')).status, 200);
  });
});

test('un login correcto reinicia el contador de fallos', async () => {
  await withServer(async ({ base }) => {
    for (let i = 0; i < 4; i++) await login(base, 'caja', '0000');
    assert.equal((await login(base, 'caja', '4321')).status, 200);
    for (let i = 0; i < 4; i++) await login(base, 'caja', '0000');
    assert.equal((await login(base, 'caja', '4321')).status, 200);
  });
});

test('Administrador asigna PIN; no administrador recibe 403', async () => {
  await withServer(async ({ base }) => {
    const caja = await tokenFor(base, 'caja', '4321');
    const denied = await fetch(`${base}/api/users/u-nopin/pin`, {
      method: 'POST', headers: bearer(caja), body: JSON.stringify({ pin: '9999' }),
    });
    assert.equal(denied.status, 403);
    assert.equal((await fetch(`${base}/api/users/u-nopin/pin`, {
      method: 'POST', headers: json, body: JSON.stringify({ pin: '9999' }),
    })).status, 401);

    const admin = await tokenFor(base, 'admin', '123456');
    for (const pin of ['123', '123456789', 'abcd', 1234]) {
      const bad = await fetch(`${base}/api/users/u-nopin/pin`, {
        method: 'POST', headers: bearer(admin), body: JSON.stringify({ pin }),
      });
      assert.equal(bad.status, 400);
    }
    const missing = await fetch(`${base}/api/users/nadie/pin`, {
      method: 'POST', headers: bearer(admin), body: JSON.stringify({ pin: '9999' }),
    });
    assert.equal(missing.status, 404);
    const ok = await fetch(`${base}/api/users/u-nopin/pin`, {
      method: 'POST', headers: bearer(admin), body: JSON.stringify({ pin: '9999' }),
    });
    assert.equal(ok.status, 200);
    assert.deepEqual(await ok.json(), { ok: true });
    assert.equal((await login(base, 'nopin', '9999')).status, 200);
  });
});

test('cambiar el PIN cierra las sesiones abiertas de ese usuario', async () => {
  await withServer(async ({ base }) => {
    const caja = await tokenFor(base, 'caja', '4321');
    const admin = await tokenFor(base, 'admin', '123456');
    const r = await fetch(`${base}/api/users/u-caja/pin`, {
      method: 'POST', headers: bearer(admin), body: JSON.stringify({ pin: '8888' }),
    });
    assert.equal(r.status, 200);
    assert.equal((await fetch(`${base}/api/test/me`, { headers: bearer(caja) })).status, 401);
  });
});

test('token de usuario desactivado responde 401', async () => {
  await withServer(async ({ base, db }) => {
    const token = await tokenFor(base, 'caja', '4321');
    db.prepare("UPDATE users SET active = 0 WHERE id = 'u-caja'").run();
    assert.equal((await fetch(`${base}/api/test/me`, { headers: bearer(token) })).status, 401);
  });
});

test('logout elimina la sesión', async () => {
  await withServer(async ({ base, db }) => {
    const token = await tokenFor(base, 'caja', '4321');
    const r = await fetch(`${base}/api/auth/logout`, { method: 'POST', headers: bearer(token) });
    assert.equal(r.status, 200);
    assert.equal((db.prepare('SELECT COUNT(*) AS n FROM sessions').get() as any).n, 0);
    assert.equal((await fetch(`${base}/api/test/me`, { headers: bearer(token) })).status, 401);
  });
});

test('rutas SRI exigen sesión y rol', async () => {
  await withServer(async ({ base, db }) => {
    const anon = await fetch(`${base}/api/sri/certificate`);
    assert.equal(anon.status, 401);
    assert.equal(((await anon.json()) as any).ok, false);

    const caja = await tokenFor(base, 'caja', '4321');
    const del = await fetch(`${base}/api/sri/certificate`, { method: 'DELETE', headers: bearer(caja) });
    assert.equal(del.status, 403);
    const post = await fetch(`${base}/api/sri/certificate`, {
      method: 'POST', headers: bearer(caja), body: JSON.stringify({ p12Base64: 'x', password: 'y' }),
    });
    assert.equal(post.status, 403);

    // Cajero puede emitir: pasa la autorización y llega a la validación del payload.
    const emit = await fetch(`${base}/api/sri/emit-invoice`, {
      method: 'POST', headers: bearer(caja), body: JSON.stringify({ ambiente: 'x' }),
    });
    assert.equal(emit.status, 400);

    const cocina = createSession(db, 'u-nopin').token;
    const denied = await fetch(`${base}/api/sri/emit-invoice`, {
      method: 'POST', headers: bearer(cocina), body: '{}',
    });
    assert.equal(denied.status, 403);
    assert.deepEqual(await denied.json(), { ok: false, success: false, error: 'Permiso denegado' });
  });
});

test('seedUsers: base vacía siembra un Administrador con PIN impreso una vez', (t) => {
  const log = t.mock.method(console, 'log', () => {});
  const db = openDb(':memory:');
  seedUsers(db);
  const rows = db.prepare('SELECT * FROM users').all() as any[];
  assert.equal(rows.length, 1);
  assert.equal(rows[0].id, 'user-admin');
  assert.equal(rows[0].username, 'admin');
  assert.equal(rows[0].role, 'Administrador');
  assert.equal(log.mock.callCount(), 1);
  const printed = String(log.mock.calls[0].arguments.join(' '));
  const pin = printed.match(/\b(\d{6})\b/)?.[1];
  assert.ok(pin, 'el PIN debe imprimirse');
  assert.ok(!rows[0].pin_hash.includes(pin));
  assert.equal(verifyPin(pin, rows[0].pin_hash), true);
  seedUsers(db);
  assert.equal(log.mock.callCount(), 1);
  assert.equal((db.prepare('SELECT COUNT(*) AS n FROM users').get() as any).n, 1);
});

function seedConfig(db: DatabaseSync, users: unknown[]) {
  db.prepare('INSERT INTO docs (name, rev, json, change_seq) VALUES (?, 1, ?, 1)')
    .run('config', JSON.stringify({ users }));
}

test('seedUsers: siembra desde config.users; solo el primer Administrador activo recibe PIN', (t) => {
  const log = t.mock.method(console, 'log', () => {});
  const db = openDb(':memory:');
  seedConfig(db, [
    { id: 'c1', name: 'Carlos', username: 'carlos', email: '', role: 'Cajero', active: false },
    { id: 'a1', name: 'Ana', username: 'ana', email: 'ana@x.ec', role: 'Administrador', active: true },
    { id: 'a2', name: 'Beto', username: 'beto', role: 'Administrador', active: true },
    { id: 'bad', name: 'Rol raro', username: 'raro', role: 'Hacker', active: true },
  ]);
  seedUsers(db);
  const rows = db.prepare('SELECT * FROM users ORDER BY id').all() as any[];
  assert.deepEqual(rows.map((r) => [r.id, r.username, r.name, r.role, r.active, r.pin_hash === null]), [
    ['a1', 'ana', 'Ana', 'Administrador', 1, false],
    ['a2', 'beto', 'Beto', 'Administrador', 1, true],
    ['c1', 'carlos', 'Carlos', 'Cajero', 0, true],
  ]);
  assert.equal(log.mock.callCount(), 1);
  const printed = String(log.mock.calls[0].arguments.join(' '));
  assert.match(printed, /ana/);
  const pin = printed.match(/\b(\d{6})\b/)![1];
  assert.equal(verifyPin(pin, rows[0].pin_hash), true);
});

test('seedUsers: config sin Administrador activo agrega el admin inicial', (t) => {
  t.mock.method(console, 'log', () => {});
  const db = openDb(':memory:');
  seedConfig(db, [{ id: 'c1', name: 'Carlos', username: 'carlos', role: 'Cajero', active: true }]);
  seedUsers(db);
  const rows = db.prepare('SELECT id, role, pin_hash FROM users ORDER BY id').all() as any[];
  assert.deepEqual(rows.map((r) => [r.id, r.role, r.pin_hash === null]), [
    ['c1', 'Cajero', true],
    ['user-admin', 'Administrador', false],
  ]);
});

test('login rechaza username o PIN demasiado largos con 400 sin tocar el limitador', async () => {
  await withServer(async ({ base }) => {
    const huge = 'x'.repeat(10_000);
    for (let i = 0; i < 6; i++) {
      assert.equal((await login(base, huge, '0000')).status, 400);
    }
    assert.equal((await login(base, 'caja', '1'.repeat(65))).status, 400);
    const r = await fetch(`${base}/api/auth/login`, {
      method: 'POST', headers: json, body: JSON.stringify({ username: 'caja', pin: 4321 }),
    });
    assert.equal(r.status, 400);
    assert.equal((await login(base, 'caja', '4321')).status, 200);
    for (let i = 0; i < 5; i++) assert.equal((await login(base, 'caja', '0000')).status, 401);
    assert.equal((await login(base, 'caja', '4321')).status, 429);
  });
});

test('Administrador que cambia su propio PIN conserva su sesión y revoca las demás', async () => {
  await withServer(async ({ base }) => {
    const current = await tokenFor(base, 'admin', '123456');
    const other = await tokenFor(base, 'admin', '123456');
    const r = await fetch(`${base}/api/users/u-admin/pin`, {
      method: 'POST', headers: bearer(current), body: JSON.stringify({ pin: '7777' }),
    });
    assert.equal(r.status, 200);
    assert.equal((await fetch(`${base}/api/test/me`, { headers: bearer(current) })).status, 200);
    assert.equal((await fetch(`${base}/api/test/me`, { headers: bearer(other) })).status, 401);
  });
});

test('asignar PIN a un usuario de config que aún no está en users lo sincroniza antes de responder', async () => {
  await withServer(async ({ base, db }) => {
    // createApp sembró config con usr-cajero/caja1, que no existe en `users` en este servidor.
    assert.equal(db.prepare("SELECT 1 FROM users WHERE id = 'usr-cajero'").get(), undefined);
    const admin = await tokenFor(base, 'admin', '123456');
    const r = await fetch(`${base}/api/users/usr-cajero/pin`, {
      method: 'POST', headers: bearer(admin), body: JSON.stringify({ pin: '2468' }),
    });
    assert.equal(r.status, 200);
    assert.equal((await login(base, 'caja1', '2468')).status, 200);
    const missing = await fetch(`${base}/api/users/no-existe/pin`, {
      method: 'POST', headers: bearer(admin), body: JSON.stringify({ pin: '2468' }),
    });
    assert.equal(missing.status, 404);
  });
});

test('PATCH /api/users/:id y DELETE /api/users/:id permiten editar/eliminar usuarios manteniendo un Admin activo', async () => {
  await withServer(async ({ base, db }) => {
    const caja = await tokenFor(base, 'caja', '4321');
    const admin = await tokenFor(base, 'admin', '123456');

    // No administrador recibe 403
    assert.equal(
      (await fetch(`${base}/api/users/u-caja`, {
        method: 'PATCH',
        headers: bearer(caja),
        body: JSON.stringify({ name: 'X', username: 'caja', email: '', role: 'Cajero', active: true }),
      })).status,
      403,
    );

    // Editar nombre, usuario, correo y rol actualiza tabla users y docs['config']
    const editOk = await fetch(`${base}/api/users/u-caja`, {
      method: 'PATCH',
      headers: bearer(admin),
      body: JSON.stringify({
        name: 'Cajero Principal',
        username: 'caja_principal',
        email: 'caja@pollo.ec',
        role: 'Bodega',
        active: true,
      }),
    });
    assert.equal(editOk.status, 200);
    const editBody = (await editOk.json()) as any;
    assert.equal(editBody.user.name, 'Cajero Principal');
    assert.equal(editBody.user.username, 'caja_principal');
    assert.equal(editBody.user.role, 'Bodega');
    const row = db.prepare("SELECT name, username, email, role FROM users WHERE id = 'u-caja'").get() as any;
    assert.deepEqual({ ...row }, { name: 'Cajero Principal', username: 'caja_principal', email: 'caja@pollo.ec', role: 'Bodega' });

    // Cambio de rol revoca sesión anterior del usuario editado
    assert.equal((await fetch(`${base}/api/test/me`, { headers: bearer(caja) })).status, 401);
    assert.equal((await login(base, 'caja_principal', '4321')).status, 200);

    // Usuario duplicado da 409
    assert.equal(
      (await fetch(`${base}/api/users/u-caja`, {
        method: 'PATCH',
        headers: bearer(admin),
        body: JSON.stringify({ name: 'X', username: 'admin', email: '', role: 'Cajero', active: true }),
      })).status,
      409,
    );

    // No se puede eliminar o desactivar al último administrador
    assert.equal(
      (await fetch(`${base}/api/users/u-admin`, {
        method: 'PATCH',
        headers: bearer(admin),
        body: JSON.stringify({ name: 'Admin', username: 'admin', email: '', role: 'Cajero', active: true }),
      })).status,
      409,
    );
    assert.equal((await fetch(`${base}/api/users/u-admin`, { method: 'DELETE', headers: bearer(admin) })).status, 409);

    // Eliminar otro usuario sí funciona
    assert.equal((await fetch(`${base}/api/users/u-caja`, { method: 'DELETE', headers: bearer(admin) })).status, 200);
    assert.equal(db.prepare("SELECT 1 FROM users WHERE id = 'u-caja'").get(), undefined);
  });
});
