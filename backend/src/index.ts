import { openDb } from './db/connection.ts';
import { createApp } from './app.ts';
import { seedUsers } from './auth/seed.ts';

const PORT = Number(process.env.API_PORT) || 3001;
const HOST = process.env.HOST || '127.0.0.1';

const db = openDb(process.env.DB_PATH || undefined);
seedUsers(db);
const app = createApp(db);

app.listen(PORT, HOST, () => {
  console.log(`Brasa Real POS API escuchando en http://${HOST}:${PORT}`);
});
