import type { DatabaseSync } from 'node:sqlite';

/** Migraciones versionadas: la posición + 1 en el arreglo es el valor de PRAGMA user_version. */
export const MIGRATIONS: string[] = [
  `
  CREATE TABLE orders (
    id TEXT PRIMARY KEY,
    folio INTEGER NOT NULL,
    created_at TEXT NOT NULL,
    status TEXT NOT NULL,
    shift_id TEXT,
    json TEXT NOT NULL
  );
  CREATE UNIQUE INDEX idx_orders_folio ON orders(folio);
  CREATE INDEX idx_orders_created_at ON orders(created_at);
  CREATE INDEX idx_orders_shift ON orders(shift_id);

  CREATE TABLE order_items (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    order_id TEXT NOT NULL REFERENCES orders(id),
    product_id TEXT NOT NULL,
    quantity REAL NOT NULL,
    unit_price REAL NOT NULL,
    json TEXT NOT NULL
  );
  CREATE INDEX idx_order_items_order ON order_items(order_id);

  CREATE TABLE credit_notes (
    id TEXT PRIMARY KEY,
    number TEXT NOT NULL,
    created_at TEXT NOT NULL,
    status TEXT NOT NULL,
    order_id TEXT,
    shift_id TEXT,
    json TEXT NOT NULL
  );
  CREATE INDEX idx_credit_notes_created_at ON credit_notes(created_at);
  CREATE INDEX idx_credit_notes_order ON credit_notes(order_id);

  CREATE TABLE credit_note_items (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    credit_note_id TEXT NOT NULL REFERENCES credit_notes(id),
    product_id TEXT NOT NULL,
    quantity REAL NOT NULL,
    unit_price REAL NOT NULL,
    json TEXT NOT NULL
  );
  CREATE INDEX idx_credit_note_items_note ON credit_note_items(credit_note_id);

  CREATE TABLE shifts (
    id TEXT PRIMARY KEY,
    opened_at TEXT NOT NULL,
    closed_at TEXT,
    status TEXT NOT NULL,
    json TEXT NOT NULL
  );
  CREATE INDEX idx_shifts_status ON shifts(status);

  CREATE TABLE cash_movements (
    id TEXT PRIMARY KEY,
    shift_id TEXT NOT NULL,
    type TEXT NOT NULL,
    amount REAL NOT NULL,
    created_at TEXT NOT NULL,
    json TEXT NOT NULL
  );
  CREATE INDEX idx_cash_movements_shift ON cash_movements(shift_id);

  CREATE TABLE shift_closures (
    id TEXT PRIMARY KEY,
    shift_id TEXT NOT NULL,
    closed_at TEXT NOT NULL,
    json TEXT NOT NULL
  );
  CREATE INDEX idx_shift_closures_shift ON shift_closures(shift_id);

  CREATE TABLE kardex (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    product_id TEXT NOT NULL,
    type TEXT NOT NULL,
    quantity REAL NOT NULL,
    reference TEXT,
    created_at TEXT NOT NULL,
    json TEXT NOT NULL
  );
  CREATE INDEX idx_kardex_product ON kardex(product_id);

  CREATE TABLE counters (
    key TEXT PRIMARY KEY,
    value INTEGER NOT NULL
  );

  CREATE TABLE users (
    id TEXT PRIMARY KEY,
    username TEXT UNIQUE,
    name TEXT NOT NULL,
    email TEXT,
    role TEXT NOT NULL,
    active INTEGER NOT NULL DEFAULT 1,
    pin_hash TEXT
  );

  CREATE TABLE sessions (
    token_hash TEXT PRIMARY KEY,
    user_id TEXT NOT NULL REFERENCES users(id),
    expires_at TEXT NOT NULL
  );
  CREATE INDEX idx_sessions_user ON sessions(user_id);

  CREATE TABLE docs (
    name TEXT PRIMARY KEY,
    rev INTEGER NOT NULL,
    json TEXT NOT NULL,
    change_seq INTEGER NOT NULL
  );
  `,
  `
  ALTER TABLE orders ADD COLUMN change_seq INTEGER NOT NULL DEFAULT 0;
  ALTER TABLE credit_notes ADD COLUMN change_seq INTEGER NOT NULL DEFAULT 0;
  ALTER TABLE shifts ADD COLUMN change_seq INTEGER NOT NULL DEFAULT 0;
  CREATE INDEX idx_orders_change_seq ON orders(change_seq);
  CREATE INDEX idx_credit_notes_change_seq ON credit_notes(change_seq);
  CREATE INDEX idx_shifts_change_seq ON shifts(change_seq);
  `,
  `
  ALTER TABLE kardex ADD COLUMN change_seq INTEGER NOT NULL DEFAULT 0;
  ALTER TABLE shift_closures ADD COLUMN change_seq INTEGER NOT NULL DEFAULT 0;
  CREATE INDEX idx_kardex_change_seq ON kardex(change_seq);
  CREATE INDEX idx_shift_closures_change_seq ON shift_closures(change_seq);
  `,
];

/** Aplica las migraciones pendientes hasta `target` (por defecto, todas). */
export function migrate(db: DatabaseSync, target: number = MIGRATIONS.length): void {
  const limit = Math.min(target, MIGRATIONS.length);
  const version = () => (db.prepare('PRAGMA user_version').get() as { user_version: number }).user_version;
  if (version() >= limit) return;
  for (;;) {
    db.exec('BEGIN IMMEDIATE');
    try {
      // Se vuelve a leer con el bloqueo tomado: otro proceso pudo migrar mientras esperábamos.
      const v = version();
      if (v >= limit) {
        db.exec('COMMIT');
        return;
      }
      db.exec(MIGRATIONS[v]);
      db.exec(`PRAGMA user_version = ${v + 1}`);
      db.exec('COMMIT');
    } catch (err) {
      if (db.isTransaction) db.exec('ROLLBACK');
      throw err;
    }
  }
}
