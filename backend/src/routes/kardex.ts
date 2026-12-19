import { Router } from 'express';
import type { DatabaseSync } from 'node:sqlite';
import { requireAuth, requireRole } from '../auth/middleware.ts';
import { insertKardexEntries, KardexError } from '../db/kardex.ts';

export function createKardexRouter(db: DatabaseSync): Router {
  const router = Router();
  router.post('/api/kardex', requireAuth(db), requireRole('Administrador', 'Bodega'), (req, res) => {
    try {
      const inserted = insertKardexEntries(db, req.body);
      res.status(201).json({ ok: true, inserted });
    } catch (err) {
      if (err instanceof KardexError) {
        res.status(400).json({ ok: false, error: err.message });
        return;
      }
      throw err;
    }
  });
  return router;
}
