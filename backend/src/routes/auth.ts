import express from 'express';
import type { DatabaseSync } from 'node:sqlite';
import { requireAuth, requireRole } from '../auth/middleware.ts';
import { DUMMY_PIN_HASH, hashPin, isValidPinFormat, verifyPin } from '../auth/passwords.ts';
import {
  bearerToken,
  createSession,
  deleteSession,
  deleteUserSessions,
} from '../auth/sessions.ts';

const MAX_FAILURES = 5;
const FAILURE_WINDOW_MS = 10 * 60 * 1000;
const LOGIN_FAILED = 'Usuario o PIN incorrectos';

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
      if (failures.size > 10_000) for (const k of [...failures.keys()]) recent(k, now);
      failures.set(key, [...recent(key, now), now]);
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
    if (typeof username !== 'string' || !username.trim() || typeof pin !== 'string') {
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
    const result = db.prepare('UPDATE users SET pin_hash = ? WHERE id = ?').run(hashPin(pin), req.params.id);
    if (result.changes === 0) {
      res.status(404).json({ ok: false, error: 'Usuario no encontrado' });
      return;
    }
    // Un PIN nuevo invalida las sesiones abiertas de ese usuario (salvo la de quien lo cambia).
    if (req.params.id !== req.user!.id) deleteUserSessions(db, req.params.id);
    res.json({ ok: true });
  });

  return router;
}
