import { Router, type Response } from 'express';
import type { DatabaseSync } from 'node:sqlite';
import { requireAuth, requireRole } from '../auth/middleware.ts';
import {
  addCashMovement,
  closeShift,
  getCurrentShift,
  listClosures,
  openShift,
  removeCashMovement,
  ShiftError,
} from '../db/shifts.ts';

function handle(res: Response, fn: () => void): void {
  try {
    fn();
  } catch (err) {
    if (err instanceof ShiftError) {
      res.status(err.status).json({ ok: false, error: err.message });
      return;
    }
    throw err;
  }
}

export function createShiftsRouter(db: DatabaseSync): Router {
  const router = Router();
  const auth = requireAuth(db);
  const cashiers = requireRole('Administrador', 'Cajero');

  router.get('/api/shifts/current', auth, (_req, res) => {
    res.json({ shift: getCurrentShift(db) });
  });

  router.get('/api/shift-closures', auth, (_req, res) => {
    res.json({ closures: listClosures(db) });
  });

  router.post('/api/shifts/open', auth, cashiers, (req, res) => {
    handle(res, () => {
      res.status(201).json({ ok: true, shift: openShift(db, req.body, req.user!) });
    });
  });

  router.post('/api/shifts/:id/movements', auth, cashiers, (req, res) => {
    handle(res, () => {
      const movement = addCashMovement(db, String(req.params.id), req.body, req.user!);
      res.status(201).json({ ok: true, movement });
    });
  });

  router.delete('/api/shifts/:id/movements/:movementId', auth, cashiers, (req, res) => {
    handle(res, () => {
      removeCashMovement(db, String(req.params.id), String(req.params.movementId));
      res.json({ ok: true });
    });
  });

  router.post('/api/shifts/:id/close', auth, cashiers, (req, res) => {
    handle(res, () => {
      const { shift, closure } = closeShift(db, String(req.params.id), req.body, req.user!);
      res.json({ ok: true, shift, closure });
    });
  });

  return router;
}
