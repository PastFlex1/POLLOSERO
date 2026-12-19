import express from 'express';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import type { DatabaseSync } from 'node:sqlite';
import { createSriApiMiddleware } from './sri/sriHttpMiddleware.ts';

const ROOT_DIR = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');

export function createApp(_db: DatabaseSync): express.Express {
  const app = express();
  app.use(express.json({ limit: '5mb' }));
  app.use(createSriApiMiddleware());

  app.use(((err: any, _req, res, next) => {
    if (res.headersSent) return next(err);
    const status = err?.status === 413 || err?.type === 'entity.too.large' ? 413 : err?.status >= 400 && err?.status < 500 ? err.status : 400;
    res.status(status).json({ ok: false, error: status === 413 ? 'Cuerpo demasiado grande' : 'Solicitud inválida' });
  }) as express.ErrorRequestHandler);

  app.use('/api', (_req, res) => {
    res.status(404).json({ error: 'Ruta no encontrada' });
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

  return app;
}
