import express from 'express';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import type { DatabaseSync } from 'node:sqlite';
import { seedDocs } from './db/seedDocs.ts';
import { createAuthRouter } from './routes/auth.ts';
import { createDocsRouter } from './routes/docs.ts';
import { createImportRouter, importBodyParser } from './routes/import.ts';
import { createKardexRouter } from './routes/kardex.ts';
import { createOrdersRouter } from './routes/orders.ts';
import { createShiftsRouter } from './routes/shifts.ts';
import { createStateRouter } from './routes/state.ts';
import { createSriApiMiddleware } from './sri/sriHttpMiddleware.ts';

const ROOT_DIR = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');

export function createApp(
  db: DatabaseSync,
  mountRoutes?: (app: express.Express) => void,
): express.Express {
  // Documentos iniciales (catálogo, configuración, horno...) para una base nueva.
  seedDocs(db);
  const app = express();
  // Importación: cuerpo de hasta 25 MB solo en esta ruta (el resto conserva 5 MB).
  app.post('/api/import', ...importBodyParser(db));
  app.use(express.json({ limit: '5mb' }));
  app.use(createAuthRouter(db));
  app.use(createDocsRouter(db));
  app.use(createOrdersRouter(db));
  app.use(createKardexRouter(db));
  app.use(createShiftsRouter(db));
  app.use(createStateRouter(db));
  app.use(createImportRouter(db));
  app.use(createSriApiMiddleware(db));
  mountRoutes?.(app);

  app.use('/api', (_req, res) => {
    res.status(404).json({ ok: false, error: 'Ruta no encontrada' });
  });

  const distDir = path.join(ROOT_DIR, 'dist');
  const serveStatic =
    process.env.NODE_ENV === 'production' ||
    (fs.existsSync(distDir) && process.env.SERVE_STATIC !== '0');
  if (serveStatic) {
    app.use(express.static(distDir));
    app.get('*', (req, res) => {
      if (path.extname(req.path)) {
        res.status(404).end();
        return;
      }
      res.sendFile(path.join(distDir, 'index.html'));
    });
  }

  app.use(((err: any, _req, res, next) => {
    if (res.headersSent) return next(err);
    const code = Number(err?.status ?? err?.statusCode);
    if (code >= 400 && code < 500) {
      res.status(code).json({
        ok: false,
        error: code === 413 ? 'Cuerpo demasiado grande' : 'Solicitud inválida',
      });
      return;
    }
    console.error('[api] error no controlado:', err);
    res.status(500).json({ ok: false, error: 'Error interno del servidor' });
  }) as express.ErrorRequestHandler);

  return app;
}
