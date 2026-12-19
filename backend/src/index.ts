import { openDb } from './db/connection.ts';
import { bootstrap } from './bootstrap.ts';

const PORT = Number(process.env.API_PORT) || 3001;
const HOST = process.env.HOST || '127.0.0.1';

const db = openDb(process.env.DB_PATH || undefined);
const { app } = bootstrap(db);

const server = app.listen(PORT, HOST, () => {
  console.log(`Brasa Real POS API escuchando en http://${HOST}:${PORT}`);
});

server.on('error', (err: NodeJS.ErrnoException) => {
  if (err.code === 'EADDRINUSE') {
    console.error(
      `[api] El puerto ${PORT} ya está en uso en ${HOST}. ¿Hay otra instancia de la API abierta? ` +
        'Ciérrela o use otra variable API_PORT.',
    );
  } else if (err.code === 'EACCES') {
    console.error(`[api] Sin permiso para escuchar en ${HOST}:${PORT}. Use otro puerto (API_PORT).`);
  } else {
    console.error('[api] No se pudo iniciar el servidor:', err);
  }
  try {
    db.close();
  } catch {
    /* ya cerrada */
  }
  process.exit(1);
});

let stopping = false;
function shutdown(signal: string) {
  if (stopping) return;
  stopping = true;
  console.log(`[api] ${signal} recibido: cerrando servidor...`);
  const done = () => {
    try {
      db.close();
    } catch {
      /* ya cerrada */
    }
    process.exit(0);
  };
  server.close(done);
  // Conexiones keep-alive abiertas no deben impedir el cierre.
  server.closeAllConnections?.();
  setTimeout(done, 3000).unref();
}
for (const sig of ['SIGINT', 'SIGTERM'] as const) process.on(sig, () => shutdown(sig));
