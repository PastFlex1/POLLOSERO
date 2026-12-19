/**
 * Uso: npm run reset-pin -- <usuario>
 * Asigna un PIN nuevo de 6 dígitos al usuario y cierra sus sesiones. Respeta DB_PATH.
 * Se ejecuta en el equipo del servidor (acceso directo al archivo SQLite).
 */
import { resetPin } from '../auth/resetPin.ts';
import { openDb } from '../db/connection.ts';

const username = process.argv[2];
if (!username || !username.trim()) {
  console.error('Uso: npm run reset-pin -- <usuario>');
  process.exit(2);
}

const db = openDb(process.env.DB_PATH || undefined);
try {
  const pin = resetPin(db, username);
  console.log(`PIN nuevo para "${username.trim()}": ${pin} — anótelo, no se volverá a mostrar.`);
  console.log('Sus sesiones abiertas se cerraron.');
} catch (err) {
  console.error(`[reset-pin] ${err instanceof Error ? err.message : String(err)}`);
  process.exitCode = 1;
} finally {
  db.close();
}
