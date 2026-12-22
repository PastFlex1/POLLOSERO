import { randomUUID } from 'node:crypto';
import type { DatabaseSync } from 'node:sqlite';
import type { CashMovement, CashMovementType, CashShift, Order, Purchase, ShiftClosure } from '../../../src/types/pos';
import { computeShiftSummary } from '../../../src/utils/cashShift';
import { calculateCashDiscrepancy, roundMoney } from '../../../src/utils/posLogic';
import type { SessionUser } from '../auth/sessions.ts';
import { nextCounter } from './counters.ts';
import { getDoc } from './docs.ts';

/** Error de negocio con código HTTP (400 entrada inválida, 404 no existe, 409 conflicto). */
export class ShiftError extends Error {
  constructor(
    public readonly status: 400 | 404 | 409,
    message: string,
  ) {
    super(message);
    this.name = 'ShiftError';
  }
}

export type ManualMovementType = Extract<CashMovementType, 'ingreso' | 'retiro' | 'deposito_banco'>;
const MANUAL_TYPES: readonly ManualMovementType[] = ['ingreso', 'retiro', 'deposito_banco'];

const isObj = (v: unknown): v is Record<string, unknown> => !!v && typeof v === 'object' && !Array.isArray(v);
const isFiniteNum = (v: unknown): v is number => typeof v === 'number' && Number.isFinite(v);

function inImmediateTx<T>(db: DatabaseSync, fn: () => T): T {
  db.exec('BEGIN IMMEDIATE');
  try {
    const out = fn();
    db.exec('COMMIT');
    return out;
  } catch (err) {
    if (db.isTransaction) db.exec('ROLLBACK');
    throw err;
  }
}

function userName(db: DatabaseSync, user: SessionUser): string {
  const row = db.prepare('SELECT name FROM users WHERE id = ?').get(user.id) as { name: string } | undefined;
  return row?.name?.trim() || 'Cajero';
}

function loadShift(db: DatabaseSync, id: string): CashShift {
  const row = db.prepare('SELECT json FROM shifts WHERE id = ?').get(id) as { json: string } | undefined;
  if (!row) throw new ShiftError(404, 'Turno no encontrado');
  return JSON.parse(row.json) as CashShift;
}

function saveShift(db: DatabaseSync, shift: CashShift): void {
  db.prepare('UPDATE shifts SET json = ?, status = ?, closed_at = ?, change_seq = ? WHERE id = ?').run(
    JSON.stringify(shift),
    shift.status,
    shift.closedAt ?? null,
    nextCounter(db, 'change_seq'),
    shift.id,
  );
}

function insertMovement(db: DatabaseSync, shiftId: string, m: CashMovement): void {
  db.prepare('INSERT INTO cash_movements (id, shift_id, type, amount, created_at, json) VALUES (?, ?, ?, ?, ?, ?)').run(
    m.id,
    shiftId,
    m.type,
    m.amount,
    m.createdAt,
    JSON.stringify(m),
  );
}

function requireOpen(shift: CashShift): void {
  if (shift.status !== 'open') throw new ShiftError(409, 'El turno está cerrado');
}

/** Id del turno abierto (único en toda la tienda) o null. Para usar dentro de una transacción. */
export function openShiftId(db: DatabaseSync): string | null {
  const row = db.prepare("SELECT id FROM shifts WHERE status = 'open' LIMIT 1").get() as { id: string } | undefined;
  return row?.id ?? null;
}

export function getCurrentShift(db: DatabaseSync): CashShift | null {
  const row = db.prepare("SELECT json FROM shifts WHERE status = 'open' ORDER BY opened_at DESC LIMIT 1").get() as
    | { json: string }
    | undefined;
  return row ? (JSON.parse(row.json) as CashShift) : null;
}

export function listClosures(db: DatabaseSync): ShiftClosure[] {
  const rows = db.prepare('SELECT json FROM shift_closures ORDER BY closed_at DESC, rowid DESC').all() as { json: string }[];
  return rows.map((r) => JSON.parse(r.json) as ShiftClosure);
}

/* --------------------------------- abrir ---------------------------------- */

export function openShift(db: DatabaseSync, raw: unknown, user: SessionUser): CashShift {
  if (!isObj(raw) || !isFiniteNum(raw.openingCash) || raw.openingCash < 0) {
    throw new ShiftError(400, 'openingCash inválido');
  }
  if (raw.note !== undefined && raw.note !== null && typeof raw.note !== 'string') throw new ShiftError(400, 'note inválida');
  if (raw.openedBy !== undefined && raw.openedBy !== null && typeof raw.openedBy !== 'string') {
    throw new ShiftError(400, 'openedBy inválido');
  }
  const note = typeof raw.note === 'string' ? raw.note : '';
  const customOpenedBy = typeof raw.openedBy === 'string' ? raw.openedBy.trim().slice(0, 80) : '';
  const openingCash = roundMoney(raw.openingCash);
  return inImmediateTx(db, () => {
    if (openShiftId(db)) throw new ShiftError(409, 'Ya hay un turno abierto');
    const floor = (db.prepare('SELECT COUNT(*) AS n FROM shifts').get() as { n: number }).n;
    const seq = nextCounter(db, 'shift', floor);
    const nowIso = new Date().toISOString();
    const name = customOpenedBy || userName(db, user);
    const opening: CashMovement = {
      id: `cm-${randomUUID()}`,
      createdAt: nowIso,
      type: 'apertura',
      amount: openingCash,
      reason: note,
      userName: name,
    };
    const shift: CashShift = {
      id: `shift-${randomUUID()}`,
      shiftNumber: `T-${String(seq).padStart(3, '0')}`,
      status: 'open',
      openedAt: nowIso,
      openedBy: name,
      openedById: user.id,
      openingCash,
      openingNote: note,
      movements: [opening],
    };
    db.prepare('INSERT INTO shifts (id, opened_at, closed_at, status, json, change_seq) VALUES (?, ?, NULL, ?, ?, ?)').run(
      shift.id,
      shift.openedAt,
      shift.status,
      JSON.stringify(shift),
      nextCounter(db, 'change_seq'),
    );
    insertMovement(db, shift.id, opening);
    return shift;
  });
}

/* ------------------------------- movimientos ------------------------------ */

export function addCashMovement(db: DatabaseSync, shiftId: string, raw: unknown, user: SessionUser): CashMovement {
  if (!isObj(raw)) throw new ShiftError(400, 'Cuerpo inválido');
  if (!MANUAL_TYPES.includes(raw.type as ManualMovementType)) throw new ShiftError(400, 'Tipo de movimiento inválido');
  if (!isFiniteNum(raw.amount) || raw.amount <= 0) throw new ShiftError(400, 'Monto inválido');
  if (typeof raw.reason !== 'string') throw new ShiftError(400, 'Motivo inválido');
  const amount = roundMoney(raw.amount);
  if (amount <= 0) throw new ShiftError(400, 'Monto inválido');
  return inImmediateTx(db, () => {
    const shift = loadShift(db, shiftId);
    requireOpen(shift);
    const movement: CashMovement = {
      id: `cm-${randomUUID()}`,
      createdAt: new Date().toISOString(),
      type: raw.type as ManualMovementType,
      amount,
      reason: raw.reason as string,
      userName: userName(db, user),
    };
    insertMovement(db, shiftId, movement);
    saveShift(db, { ...shift, movements: [...(shift.movements || []), movement] });
    return movement;
  });
}

export function removeCashMovement(db: DatabaseSync, shiftId: string, movementId: string): void {
  inImmediateTx(db, () => {
    const shift = loadShift(db, shiftId);
    requireOpen(shift);
    const mov = (shift.movements || []).find((m) => m.id === movementId);
    if (!mov) throw new ShiftError(404, 'Movimiento no encontrado');
    if (mov.type === 'apertura' || mov.type === 'cierre') throw new ShiftError(409, 'No se puede eliminar la apertura del turno');
    db.prepare('DELETE FROM cash_movements WHERE id = ? AND shift_id = ?').run(movementId, shiftId);
    saveShift(db, { ...shift, movements: shift.movements.filter((m) => m.id !== movementId) });
  });
}

/* --------------------------------- cierre --------------------------------- */

export interface CloseShiftInput {
  countedCash: number;
  actualTransferCounted: number;
  actualCardCounted: number;
  closedBy?: string;
  notes?: string;
  closingDenominations?: Record<string, number>;
  closeRegister: boolean;
}

function parseClose(raw: unknown): CloseShiftInput {
  if (!isObj(raw)) throw new ShiftError(400, 'Cuerpo inválido');
  for (const k of ['countedCash', 'actualTransferCounted', 'actualCardCounted'] as const) {
    if (!isFiniteNum(raw[k]) || (raw[k] as number) < 0) throw new ShiftError(400, `${k} inválido`);
  }
  if (raw.closedBy !== undefined && typeof raw.closedBy !== 'string') throw new ShiftError(400, 'closedBy inválido');
  if (raw.notes !== undefined && typeof raw.notes !== 'string') throw new ShiftError(400, 'notes inválido');
  if (typeof raw.closeRegister !== 'boolean') throw new ShiftError(400, 'closeRegister inválido');
  let denoms: Record<string, number> | undefined;
  if (raw.closingDenominations !== undefined) {
    const d = raw.closingDenominations;
    if (!isObj(d) || !Object.values(d).every((q) => isFiniteNum(q) && q >= 0)) {
      throw new ShiftError(400, 'closingDenominations inválido');
    }
    denoms = d as Record<string, number>;
  }
  return {
    countedCash: raw.countedCash as number,
    actualTransferCounted: raw.actualTransferCounted as number,
    actualCardCounted: raw.actualCardCounted as number,
    closedBy: raw.closedBy as string | undefined,
    notes: raw.notes as string | undefined,
    closingDenominations: denoms,
    closeRegister: raw.closeRegister,
  };
}

export function closeShift(
  db: DatabaseSync,
  shiftId: string,
  rawCounted: unknown,
  user: SessionUser,
): { shift: CashShift; closure: ShiftClosure } {
  const p = parseClose(rawCounted);
  return inImmediateTx(db, () => {
    const shift = loadShift(db, shiftId);
    requireOpen(shift);
    const closedAt = new Date().toISOString();
    const snapshot: CashShift = { ...shift, closedAt: p.closeRegister ? closedAt : undefined };

    const orderRows = db
      .prepare('SELECT json FROM orders WHERE shift_id = ? OR created_at >= ?')
      .all(shift.id, shift.openedAt) as { json: string }[];
    const orders = orderRows.map((r) => JSON.parse(r.json) as Order);
    const pv = getDoc(db, 'purchases').value;
    const purchases: Purchase[] = Array.isArray(pv) ? (pv as Purchase[]) : [];
    const { summary } = computeShiftSummary(snapshot, orders, purchases);

    const countedCash = roundMoney(p.countedCash);
    const discrepancy = calculateCashDiscrepancy(summary.expectedCash, countedCash);
    const transferDiff = roundMoney(p.actualTransferCounted - summary.expectedTransfer);
    const cardDiff = roundMoney(p.actualCardCounted - summary.expectedCard);
    const countedTotal = roundMoney(countedCash + p.actualTransferCounted + p.actualCardCounted);
    const totalDiff = roundMoney(countedTotal - summary.expectedTotal);
    const closedBy = p.closedBy?.trim() || userName(db, user);

    const closure: ShiftClosure = {
      id: `shift-${Date.now()}-${randomUUID().slice(0, 8)}`,
      shiftNumber: shift.shiftNumber,
      openedAt: shift.openedAt,
      openedBy: shift.openedBy,
      closedAt,
      cashierName: closedBy,
      closedBy,
      openingFloat: summary.openingCash,
      cashSales: summary.cashSales,
      cardSales: summary.cardSales,
      transferSales: summary.transferSales,
      totalSales: summary.grossSales,
      completedOrders: summary.invoicesCount,
      chickensSold: summary.chickensSold,
      expectedCash: summary.expectedCash,
      countedCash,
      difference: discrepancy.difference,
      expectedTransfer: summary.expectedTransfer,
      actualTransferCounted: roundMoney(p.actualTransferCounted),
      transferDiscrepancy: transferDiff,
      expectedCard: summary.expectedCard,
      actualCardCounted: roundMoney(p.actualCardCounted),
      cardDiscrepancy: cardDiff,
      totalDiscrepancy: totalDiff,
      closingDenominations: p.closingDenominations,
      notes: p.notes,
      closingSummary: summary,
      movements: shift.movements,
      status:
        Math.abs(totalDiff) < 0.01 && discrepancy.status === 'cuadrado'
          ? 'cuadrado'
          : totalDiff > 0
            ? 'sobrante'
            : 'faltante',
    };
    const storedClosure = JSON.parse(JSON.stringify(closure)) as ShiftClosure;
    db.prepare('INSERT INTO shift_closures (id, shift_id, closed_at, json, change_seq) VALUES (?, ?, ?, ?, ?)').run(
      closure.id,
      shift.id,
      closedAt,
      JSON.stringify(storedClosure),
      nextCounter(db, 'change_seq'),
    );

    let out = shift;
    if (p.closeRegister) {
      out = JSON.parse(
        JSON.stringify({
          ...shift,
          status: 'closed',
          closedAt,
          closedBy,
          notes: p.notes,
          actualCashCounted: countedCash,
          actualTransferCounted: closure.actualTransferCounted,
          actualCardCounted: closure.actualCardCounted,
          discrepancy: discrepancy.difference,
          transferDiscrepancy: transferDiff,
          cardDiscrepancy: cardDiff,
          totalDiscrepancy: totalDiff,
          closingDenominations: p.closingDenominations,
          closingSummary: summary,
        }),
      ) as CashShift;
      saveShift(db, out);
    }
    return { shift: out, closure: storedClosure };
  });
}
