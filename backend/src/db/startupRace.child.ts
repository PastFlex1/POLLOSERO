/** Proceso auxiliar de startupRace.test.ts: abre el archivo y ejecuta migrate o seedUsers. */
import { DatabaseSync } from 'node:sqlite';
import { seedUsers } from '../auth/seed.ts';
import { migrate } from './migrations.ts';

const [file, what] = process.argv.slice(2);
const db = new DatabaseSync(file);
db.exec('PRAGMA busy_timeout = 15000');
console.log('start');
try {
  if (what === 'migrate') migrate(db);
  else seedUsers(db);
  console.log('ok');
} catch (err) {
  console.log(`error: ${(err as Error).message}`);
  process.exitCode = 1;
} finally {
  db.close();
}
