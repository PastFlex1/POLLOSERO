import type { RequestHandler } from 'express';
import type { IncomingMessage } from 'node:http';
import type { DatabaseSync } from 'node:sqlite';
import { bearerToken, getSessionUser, type Role, type SessionUser } from './sessions.ts';

export type { Role } from './sessions.ts';

declare global {
  // eslint-disable-next-line @typescript-eslint/no-namespace
  namespace Express {
    interface Request {
      user?: SessionUser;
    }
  }
}

/** Resuelve la sesión de una petición (token Bearer); null si no es válida. */
export function authenticate(db: DatabaseSync, req: IncomingMessage): SessionUser | null {
  return getSessionUser(db, bearerToken(req.headers.authorization));
}

export function requireAuth(db: DatabaseSync): RequestHandler {
  return (req, res, next) => {
    const user = authenticate(db, req);
    if (!user) {
      res.status(401).json({ ok: false, error: 'No autorizado' });
      return;
    }
    req.user = user;
    next();
  };
}

/** Debe ir después de requireAuth. */
export function requireRole(...roles: Role[]): RequestHandler {
  return (req, res, next) => {
    if (!req.user) {
      res.status(401).json({ ok: false, error: 'No autorizado' });
      return;
    }
    if (!roles.includes(req.user.role)) {
      res.status(403).json({ ok: false, error: 'Permiso denegado' });
      return;
    }
    next();
  };
}
