import { Router } from 'express';
import type { DatabaseSync } from 'node:sqlite';
import { syncConfigUsers } from '../auth/seed.ts';
import { requireAuth, requireRole, type Role } from '../auth/middleware.ts';
import {
  currentCursor,
  docsSince,
  entitiesSince,
  getDoc,
  isDocName,
  putDoc,
  redactDoc,
  RevConflictError,
} from '../db/docs.ts';
import { withoutCreditNoteXml, withoutOrderXml } from '../db/sriXml.ts';

const WRITE_ROLES: Record<string, Role[] | null> = {
  config: ['Administrador'],
  products: ['Administrador', 'Bodega'],
  categories: ['Administrador', 'Bodega'],
  promotions: ['Administrador', 'Bodega'],
  suppliers: ['Administrador', 'Bodega'],
  purchases: ['Administrador', 'Bodega'],
  customers: null,
  heldTickets: null,
  tables: null,
  oven: null,
};

export function createDocsRouter(db: DatabaseSync): Router {
  const router = Router();
  const auth = requireAuth(db);

  router.get('/api/docs/:name', auth, (req, res) => {
    const name = String(req.params.name);
    if (!isDocName(name)) {
      res.status(400).json({ ok: false, error: 'Documento desconocido' });
      return;
    }
    const { rev, value } = getDoc(db, name);
    res.json({ rev, value: redactDoc(name, value) });
  });

  router.put(
    '/api/docs/:name',
    auth,
    (req, res, next) => {
      const name = String(req.params.name);
      if (!isDocName(name)) {
        res.status(400).json({ ok: false, error: 'Documento desconocido' });
        return;
      }
      const roles = WRITE_ROLES[name];
      if (roles) return requireRole(...roles)(req, res, next);
      next();
    },
    (req, res) => {
      const name = String(req.params.name);
      const { value, rev } = (req.body ?? {}) as { value?: unknown; rev?: unknown };
      if (value === undefined || typeof rev !== 'number' || !Number.isInteger(rev) || rev < 0) {
        res.status(400).json({ ok: false, error: 'Se requiere value y rev válidos' });
        return;
      }
      try {
        if (name !== 'config') {
          res.json({ ok: true, ...putDoc(db, name, value, rev) });
          return;
        }
        // config + usuarios + contador de comanda en la misma transacción
        db.exec('BEGIN IMMEDIATE');
        try {
          const prevConfig = getDoc(db, name).value as Record<string, any> | null;
          const out = putDoc(db, name, value, rev);
          syncConfigUsers(db, value);
          const admins = (db.prepare("SELECT COUNT(*) AS n FROM users WHERE role = 'Administrador' AND active = 1").get() as { n: number }).n;
          if (admins === 0) {
            db.exec('ROLLBACK');
            res.status(409).json({ ok: false, error: 'La configuración dejaría al sistema sin ningún Administrador activo' });
            return;
          }
          const incomingAdmin =
            value && typeof value === 'object' && !Array.isArray(value)
              ? (value as Record<string, any>).admin
              : undefined;
          const prevAdmin =
            prevConfig && typeof prevConfig === 'object' ? prevConfig.admin : undefined;
          if (
            incomingAdmin &&
            typeof incomingAdmin === 'object' &&
            typeof incomingAdmin.nextComandaSeq === 'number' &&
            Number.isInteger(incomingAdmin.nextComandaSeq) &&
            incomingAdmin.nextComandaSeq >= 1 &&
            typeof incomingAdmin.comandaSeqUpdatedAt === 'string' &&
            incomingAdmin.comandaSeqUpdatedAt !== prevAdmin?.comandaSeqUpdatedAt
          ) {
            db.prepare(
              `INSERT INTO counters(key, value) VALUES ('comanda', ?)
               ON CONFLICT(key) DO UPDATE SET value = excluded.value`,
            ).run(incomingAdmin.nextComandaSeq - 1);
          }
          db.exec('COMMIT');
          res.json({ ok: true, ...out });
        } catch (err) {
          if (db.isTransaction) db.exec('ROLLBACK');
          throw err;
        }
      } catch (err) {
        if (err instanceof RevConflictError) {
          res.status(409).json({ ok: false, error: 'El documento fue modificado por otro equipo', currentRev: err.currentRev });
          return;
        }
        throw err;
      }
    },
  );

  router.get('/api/sync', auth, (req, res) => {
    const raw = req.query.since;
    let since = 0;
    if (raw !== undefined) {
      if (typeof raw !== 'string' || !/^\d+$/.test(raw)) {
        res.status(400).json({ ok: false, error: 'since inválido' });
        return;
      }
      since = Number(raw);
    }
    db.exec('BEGIN');
    try {
      res.json({
        cursor: currentCursor(db),
        docs: docsSince(db, since),
        orders: entitiesSince(db, 'orders', since).map(withoutOrderXml),
        creditNotes: entitiesSince(db, 'credit_notes', since).map(withoutCreditNoteXml),
        shifts: entitiesSince(db, 'shifts', since),
        shiftClosures: entitiesSince(db, 'shift_closures', since),
        kardex: entitiesSince(db, 'kardex', since),
      });
    } finally {
      db.exec('COMMIT');
    }
  });

  return router;
}
