import type express from 'express';
import type { DatabaseSync } from 'node:sqlite';
import { createApp } from './app.ts';
import { seedUsers } from './auth/seed.ts';
import { seedDocs } from './db/seedDocs.ts';

/**
 * Prepara la base y la app en el orden real de arranque. Devuelve el PIN inicial del
 * Administrador si se acaba de sembrar (solo en el primer arranque).
 */
export function bootstrap(db: DatabaseSync): { app: express.Express; initialAdmin: { username: string; pin: string } | null } {
  // Primero los documentos: así los usuarios se siembran desde la configuración inicial
  // (todos existen en `users` y el primer Administrador recibe el PIN impreso).
  seedDocs(db);
  const initialAdmin = seedUsers(db);
  const app = createApp(db);
  return { app, initialAdmin };
}
