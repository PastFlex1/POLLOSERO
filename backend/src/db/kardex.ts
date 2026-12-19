import type { DatabaseSync } from 'node:sqlite';
import type { KardexEntry, KardexMovementType } from '../../../src/types/pos';
import { nextCounter } from './counters.ts';

export class KardexError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'KardexError';
  }
}

const TYPES: readonly KardexMovementType[] = ['venta', 'compra', 'ajuste_entrada', 'ajuste_salida', 'merma', 'devolucion'];
export const MAX_KARDEX_ENTRIES = 500;

const isObj = (v: unknown): v is Record<string, unknown> => !!v && typeof v === 'object' && !Array.isArray(v);
const isNum = (v: unknown): v is number => typeof v === 'number' && Number.isFinite(v);
const isStr = (v: unknown): v is string => typeof v === 'string';

function parseEntry(v: unknown): KardexEntry {
  if (!isObj(v)) throw new KardexError('Movimiento de kardex inválido');
  const { id, createdAt, productId, productSku, productName, type, reference, qtyIn, qtyOut, previousStock, newStock, unitCost, note } = v;
  if (!isStr(id) || !id || !isStr(productId) || !productId || !isStr(createdAt) || Number.isNaN(Date.parse(createdAt))) {
    throw new KardexError('Movimiento de kardex inválido');
  }
  if (!TYPES.includes(type as KardexMovementType)) throw new KardexError('Tipo de movimiento de kardex inválido');
  if (!isNum(qtyIn) || !isNum(qtyOut) || qtyIn < 0 || qtyOut < 0) throw new KardexError('Cantidades de kardex inválidas');
  if (!isNum(previousStock) || !isNum(newStock) || !isNum(unitCost)) throw new KardexError('Valores de kardex inválidos');
  if (!isStr(productSku) || !isStr(productName) || !isStr(reference) || (note !== undefined && !isStr(note))) {
    throw new KardexError('Movimiento de kardex inválido');
  }
  return {
    id,
    createdAt,
    productId,
    productSku,
    productName,
    type: type as KardexMovementType,
    reference,
    qtyIn,
    qtyOut,
    previousStock,
    newStock,
    unitCost,
    note: note ?? '',
  };
}

/** Guarda movimientos de kardex creados en el cliente (compras, ajustes, anulaciones). Ignora ids ya guardados. */
export function insertKardexEntries(db: DatabaseSync, raw: unknown): number {
  const list = isObj(raw) ? raw.entries : undefined;
  if (!Array.isArray(list) || list.length === 0) throw new KardexError('Se requiere entries con al menos un movimiento');
  if (list.length > MAX_KARDEX_ENTRIES) throw new KardexError(`Máximo ${MAX_KARDEX_ENTRIES} movimientos por envío`);
  const entries = list.map(parseEntry);
  db.exec('BEGIN IMMEDIATE');
  try {
    const exists = db.prepare("SELECT 1 FROM kardex WHERE json_extract(json, '$.id') = ? LIMIT 1");
    const ins = db.prepare(
      'INSERT INTO kardex (product_id, type, quantity, reference, created_at, json, change_seq) VALUES (?, ?, ?, ?, ?, ?, ?)',
    );
    let inserted = 0;
    const seen = new Set<string>();
    // Llegan más recientes primero (como en PosState.kardex): se insertan en orden cronológico.
    for (const k of [...entries].reverse()) {
      if (seen.has(k.id) || exists.get(k.id)) continue;
      seen.add(k.id);
      ins.run(k.productId, k.type, k.qtyOut || k.qtyIn, k.reference, k.createdAt, JSON.stringify(k), nextCounter(db, 'change_seq'));
      inserted++;
    }
    db.exec('COMMIT');
    return inserted;
  } catch (err) {
    if (db.isTransaction) db.exec('ROLLBACK');
    throw err;
  }
}
