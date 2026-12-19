import type { DatabaseSync } from 'node:sqlite';

/**
 * Incrementa el contador `key` y devuelve el nuevo valor. No abre transacción:
 * el llamador debe estar dentro de una. Si el contador no existe o está por debajo
 * de `floor`, el nuevo valor es floor + 1.
 */
export function nextCounter(db: DatabaseSync, key: string, floor = 0): number {
  const row = db
    .prepare(
      `INSERT INTO counters(key, value) VALUES (?, ? + 1)
       ON CONFLICT(key) DO UPDATE SET value = MAX(value, ?) + 1
       RETURNING value`,
    )
    .get(key, floor, floor) as { value: number };
  return row.value;
}
