import express from 'express';
import type { DatabaseSync } from 'node:sqlite';
import { requireAuth, requireRole } from '../auth/middleware.ts';
import { syncConfigUsers } from '../auth/seed.ts';
import { getDoc, putDoc } from '../db/docs.ts';
import { DUMMY_PIN_HASH, hashPin, isValidPinFormat, verifyPin } from '../auth/passwords.ts';
import {
  bearerToken,
  createSession,
  deleteSession,
  deleteUserSessions,
  hashToken,
  ROLES,
} from '../auth/sessions.ts';

const MAX_FAILURES = 5;
const FAILURE_WINDOW_MS = 10 * 60 * 1000;
const LOGIN_FAILED = 'Usuario o PIN incorrectos';
const MAX_FIELD_LEN = 64;
const MAX_TRACKED_KEYS = 10_000;

interface UserRow {
  id: string;
  username: string | null;
  name: string;
  email: string | null;
  role: string;
  active: number;
  pin_hash: string | null;
}

export function publicUser(row: UserRow) {
  return {
    id: row.id,
    username: row.username,
    name: row.name,
    email: row.email,
    role: row.role,
    active: row.active === 1,
  };
}

/** Contador en memoria de intentos fallidos por usuario (ventana deslizante de 10 min). */
function createLoginLimiter() {
  const failures = new Map<string, number[]>();
  const recent = (key: string, now: number) => {
    const list = (failures.get(key) ?? []).filter((t) => now - t < FAILURE_WINDOW_MS);
    if (list.length) failures.set(key, list);
    else failures.delete(key);
    return list;
  };
  return {
    isBlocked(key: string) {
      return recent(key, Date.now()).length >= MAX_FAILURES;
    },
    fail(key: string) {
      const now = Date.now();
      const list = [...recent(key, now), now];
      failures.delete(key);
      if (failures.size >= MAX_TRACKED_KEYS) {
        for (const k of [...failures.keys()]) recent(k, now);
        // Map conserva el orden de inserción: se descartan las claves más antiguas.
        for (const k of failures.keys()) {
          if (failures.size < MAX_TRACKED_KEYS) break;
          failures.delete(k);
        }
      }
      failures.set(key, list);
    },
    reset(key: string) {
      failures.delete(key);
    },
  };
}

export function createAuthRouter(db: DatabaseSync): express.Router {
  const router = express.Router();
  const limiter = createLoginLimiter();

  router.post('/api/auth/login', (req, res) => {
    const { username, pin } = (req.body ?? {}) as { username?: unknown; pin?: unknown };
    if (
      typeof username !== 'string' || !username.trim() || username.length > MAX_FIELD_LEN ||
      typeof pin !== 'string' || pin.length > MAX_FIELD_LEN
    ) {
      res.status(400).json({ ok: false, error: 'Usuario y PIN son obligatorios' });
      return;
    }
    const name = username.trim();
    const key = name.toLowerCase();
    if (limiter.isBlocked(key)) {
      res.status(429).json({ ok: false, error: 'Demasiados intentos. Intente de nuevo en unos minutos' });
      return;
    }
    const row = db.prepare('SELECT * FROM users WHERE username = ?').get(name) as UserRow | undefined;
    // Siempre se calcula un scrypt para no revelar por tiempo si el usuario existe.
    const pinOk = verifyPin(pin, row?.pin_hash ?? DUMMY_PIN_HASH) && Boolean(row?.pin_hash);
    if (!row || !pinOk || row.active !== 1) {
      limiter.fail(key);
      res.status(401).json({ ok: false, error: LOGIN_FAILED });
      return;
    }
    limiter.reset(key);
    const { token, expiresAt } = createSession(db, row.id);
    res.json({ ok: true, token, expiresAt, user: publicUser(row) });
  });

  router.post('/api/auth/logout', requireAuth(db), (req, res) => {
    deleteSession(db, bearerToken(req.headers.authorization));
    res.json({ ok: true });
  });

  router.post('/api/users/:id/pin', requireAuth(db), requireRole('Administrador'), (req, res) => {
    const { pin } = (req.body ?? {}) as { pin?: unknown };
    if (!isValidPinFormat(pin)) {
      res.status(400).json({ ok: false, error: 'El PIN debe tener entre 4 y 8 dígitos' });
      return;
    }
    const pinHash = hashPin(pin);
    const setPin = () => db.prepare('UPDATE users SET pin_hash = ? WHERE id = ?').run(pinHash, req.params.id);
    let result = setPin();
    if (result.changes === 0) {
      // Puede ser un usuario de la configuración aún no registrado en `users`: se sincroniza y se reintenta.
      syncConfigUsers(db, getDoc(db, 'config').value);
      result = setPin();
    }
    if (result.changes === 0) {
      res.status(404).json({ ok: false, error: 'Usuario no encontrado' });
      return;
    }
    // Un PIN nuevo invalida las sesiones abiertas de ese usuario (salvo la de quien lo cambia).
    const keep = req.params.id === req.user!.id ? hashToken(bearerToken(req.headers.authorization)) : null;
    deleteUserSessions(db, req.params.id, keep);
    res.json({ ok: true });
  });

  router.patch('/api/users/:id', requireAuth(db), requireRole('Administrador'), (req, res) => {
    const id = String(req.params.id);
    const body = (req.body ?? {}) as Record<string, unknown>;
    const name = typeof body.name === 'string' ? body.name.trim() : '';
    const username = typeof body.username === 'string' ? body.username.trim().toLowerCase() : '';
    const email = typeof body.email === 'string' ? body.email.trim() : '';
    const role = typeof body.role === 'string' ? body.role : '';
    const active = typeof body.active === 'boolean' ? body.active : true;

    if (!name || name.length > MAX_FIELD_LEN) {
      res.status(400).json({ ok: false, error: 'Nombre de usuario inválido' });
      return;
    }
    if (!username || username.length > MAX_FIELD_LEN || /\s/.test(username)) {
      res.status(400).json({ ok: false, error: 'El nombre de usuario (@usuario) no puede estar vacío ni tener espacios' });
      return;
    }
    if (!(ROLES as readonly string[]).includes(role)) {
      res.status(400).json({ ok: false, error: 'Rol inválido' });
      return;
    }
    if (email.length > 128) {
      res.status(400).json({ ok: false, error: 'Correo electrónico demasiado largo' });
      return;
    }

    db.exec('BEGIN IMMEDIATE');
    try {
      let existing = db.prepare('SELECT * FROM users WHERE id = ?').get(id) as UserRow | undefined;
      if (!existing) {
        syncConfigUsers(db, getDoc(db, 'config').value);
        existing = db.prepare('SELECT * FROM users WHERE id = ?').get(id) as UserRow | undefined;
      }
      if (!existing) {
        db.exec('ROLLBACK');
        res.status(404).json({ ok: false, error: 'Usuario no encontrado' });
        return;
      }

      const duplicate = db
        .prepare('SELECT 1 FROM users WHERE lower(username) = lower(?) AND id != ?')
        .get(username, id);
      if (duplicate) {
        db.exec('ROLLBACK');
        res.status(409).json({ ok: false, error: `Ya existe otro usuario con @${username}` });
        return;
      }

      db.prepare('UPDATE users SET name = ?, username = ?, email = ?, role = ?, active = ? WHERE id = ?').run(
        name,
        username,
        email || null,
        role,
        active ? 1 : 0,
        id,
      );

      const admins = (
        db.prepare("SELECT COUNT(*) AS n FROM users WHERE role = 'Administrador' AND active = 1").get() as { n: number }
      ).n;
      if (admins === 0) {
        db.exec('ROLLBACK');
        res.status(409).json({ ok: false, error: 'Debe permanecer al menos un Administrador activo' });
        return;
      }

      const updatedRow = db.prepare('SELECT * FROM users WHERE id = ?').get(id) as unknown as UserRow;
      let configRev: number | undefined;
      const cfgDoc = getDoc(db, 'config');
      if (cfgDoc.value && typeof cfgDoc.value === 'object' && !Array.isArray(cfgDoc.value)) {
        const cfg = cfgDoc.value as Record<string, any>;
        const curUsers = Array.isArray(cfg.users) ? cfg.users : [];
        const hasMatch = curUsers.some((u: any) => u && u.id === id);
        const nextUsers = hasMatch
          ? curUsers.map((u: any) =>
              u && u.id === id
                ? { ...u, name, username, email, role, active }
                : u,
            )
          : [...curUsers, { id, name, username, email, role, active }];
        configRev = putDoc(db, 'config', { ...cfg, users: nextUsers }, cfgDoc.rev).rev;
      }

      if (!active || existing.role !== role) {
        const keep = !active ? null : id === req.user!.id ? hashToken(bearerToken(req.headers.authorization)) : null;
        deleteUserSessions(db, id, keep);
      }

      db.exec('COMMIT');
      res.json({ ok: true, user: publicUser(updatedRow), ...(configRev !== undefined ? { configRev } : {}) });
    } catch (err) {
      if (db.isTransaction) db.exec('ROLLBACK');
      throw err;
    }
  });

  router.delete('/api/users/:id', requireAuth(db), requireRole('Administrador'), (req, res) => {
    const id = String(req.params.id);
    if (id === req.user!.id) {
      res.status(409).json({ ok: false, error: 'No puedes eliminar tu propio usuario en sesión' });
      return;
    }
    db.exec('BEGIN IMMEDIATE');
    try {
      const existing = db.prepare('SELECT id FROM users WHERE id = ?').get(id) as { id: string } | undefined;
      if (existing) {
        db.prepare('DELETE FROM sessions WHERE user_id = ?').run(id);
        db.prepare('DELETE FROM users WHERE id = ?').run(id);
      }
      const admins = (
        db.prepare("SELECT COUNT(*) AS n FROM users WHERE role = 'Administrador' AND active = 1").get() as { n: number }
      ).n;
      if (admins === 0) {
        db.exec('ROLLBACK');
        res.status(409).json({ ok: false, error: 'Debe permanecer al menos un Administrador activo' });
        return;
      }

      let configRev: number | undefined;
      const cfgDoc = getDoc(db, 'config');
      if (cfgDoc.value && typeof cfgDoc.value === 'object' && !Array.isArray(cfgDoc.value)) {
        const cfg = cfgDoc.value as Record<string, any>;
        const curUsers = Array.isArray(cfg.users) ? cfg.users : [];
        const nextUsers = curUsers.filter((u: any) => !u || u.id !== id);
        if (!existing && nextUsers.length === curUsers.length) {
          db.exec('ROLLBACK');
          res.status(404).json({ ok: false, error: 'Usuario no encontrado' });
          return;
        }
        configRev = putDoc(db, 'config', { ...cfg, users: nextUsers }, cfgDoc.rev).rev;
      } else if (!existing) {
        db.exec('ROLLBACK');
        res.status(404).json({ ok: false, error: 'Usuario no encontrado' });
        return;
      }

      db.exec('COMMIT');
      res.json({ ok: true, ...(configRev !== undefined ? { configRev } : {}) });
    } catch (err) {
      if (db.isTransaction) db.exec('ROLLBACK');
      throw err;
    }
  });

  return router;
}
