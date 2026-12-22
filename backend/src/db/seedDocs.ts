import type { DatabaseSync } from 'node:sqlite';
import { createInitialPosState } from '../../../src/data/seedData';
import { DOC_NAMES, getDoc, putDoc, type DocName } from './docs.ts';

/**
 * Escribe los valores iniciales del sistema en cada documento que aún no existe (rev 0),
 * en una sola transacción. Así el catálogo y la configuración que ve el cliente son los
 * mismos que usa el servidor para vender. No toca documentos ya escritos.
 */
export function seedDocs(db: DatabaseSync): DocName[] {
  const d = createInitialPosState();
  const initial: Record<DocName, unknown> = {
    products: d.products,
    categories: d.categories,
    customers: d.customers,
    suppliers: d.suppliers,
    purchases: d.purchases,
    promotions: d.promotions,
    heldTickets: [],
    tables: [],
    oven: { ovenAvailable: d.ovenAvailable, ovenCookedToday: d.ovenCookedToday, ovenBatches: d.ovenBatches },
    config: d.config,
  };
  const missing = DOC_NAMES.filter((name) => getDoc(db, name).rev === 0);
  if (!missing.length) return [];
  db.exec('BEGIN IMMEDIATE');
  try {
    const written: DocName[] = [];
    for (const name of missing) {
      // Se vuelve a comprobar dentro de la transacción (otro proceso pudo escribirlo).
      if (getDoc(db, name).rev !== 0) continue;
      putDoc(db, name, initial[name], 0);
      written.push(name);
    }
    db.exec('COMMIT');
    return written;
  } catch (err) {
    if (db.isTransaction) db.exec('ROLLBACK');
    throw err;
  }
}
