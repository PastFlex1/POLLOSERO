import { Router, type Response } from 'express';
import type { DatabaseSync } from 'node:sqlite';
import { requireAuth, requireRole } from '../auth/middleware.ts';
import {
  createCreditNote,
  createOrder,
  getCreditNote,
  getOrder,
  listOrders,
  OrderError,
  patchCreditNote,
  patchOrder,
} from '../db/orders.ts';

/** Traduce OrderError a respuesta JSON; cualquier otro error sigue al manejador global (500). */
function handle(res: Response, fn: () => void): void {
  try {
    fn();
  } catch (err) {
    if (err instanceof OrderError) {
      res.status(err.status).json({ ok: false, error: err.message });
      return;
    }
    throw err;
  }
}

function isoParam(raw: unknown): string | undefined | null {
  if (raw === undefined) return undefined;
  if (typeof raw !== 'string' || !/^\d{4}-\d{2}-\d{2}/.test(raw)) return null;
  const t = Date.parse(raw);
  return Number.isNaN(t) ? null : new Date(t).toISOString();
}

export function createOrdersRouter(db: DatabaseSync): Router {
  const router = Router();
  const auth = requireAuth(db);
  const sellers = requireRole('Administrador', 'Cajero');

  router.post('/api/orders', auth, sellers, (req, res) => {
    handle(res, () => {
      const order = createOrder(db, req.body, req.user!);
      res.status(201).json({ ok: true, order });
    });
  });

  router.get('/api/orders', auth, (req, res) => {
    const from = isoParam(req.query.from);
    const to = isoParam(req.query.to);
    if (from === null || to === null) {
      res.status(400).json({ ok: false, error: 'from/to deben ser fechas ISO' });
      return;
    }
    res.json({ orders: listOrders(db, from, to) });
  });

  router.get('/api/orders/:id', auth, (req, res) => {
    const order = getOrder(db, String(req.params.id));
    if (!order) {
      res.status(404).json({ ok: false, error: 'Venta no encontrada' });
      return;
    }
    res.json({ ok: true, order });
  });

  router.get('/api/credit-notes/:id', auth, (req, res) => {
    const creditNote = getCreditNote(db, String(req.params.id));
    if (!creditNote) {
      res.status(404).json({ ok: false, error: 'Nota de crédito no encontrada' });
      return;
    }
    res.json({ ok: true, creditNote });
  });

  router.patch(
    '/api/orders/:id',
    auth,
    requireRole('Administrador', 'Cajero', 'Cocina'),
    (req, res) => {
      handle(res, () => {
        const order = patchOrder(db, String(req.params.id), req.body, req.user!.role === 'Cocina');
        res.json({ ok: true, order });
      });
    },
  );

  router.post('/api/credit-notes', auth, sellers, (req, res) => {
    handle(res, () => {
      const creditNote = createCreditNote(db, req.body, req.user!);
      res.status(201).json({ ok: true, creditNote });
    });
  });

  router.patch('/api/credit-notes/:id', auth, sellers, (req, res) => {
    handle(res, () => {
      const creditNote = patchCreditNote(db, String(req.params.id), req.body);
      res.json({ ok: true, creditNote });
    });
  });

  return router;
}
