import {
  CashMovement,
  CashShift,
  CashShiftSummary,
  Order,
  Purchase,
  ShiftClosure,
} from '../types/pos';

const r2 = (n: number): number => Math.round((Number(n) || 0) * 100) / 100;

/** Denominaciones de dólar en circulación en Ecuador (billetes y monedas). */
export const CASH_BILLS = ['100', '50', '20', '10', '5', '1'];
export const CASH_COINS = ['1', '0.50', '0.25', '0.10', '0.05', '0.01'];

/** Claves únicas: el dólar en moneda se guarda como 'c1' para no chocar con el billete de $1 */
export const denomKey = (value: string, kind: 'bill' | 'coin'): string =>
  kind === 'coin' && value === '1' ? 'c1' : value;

export const denomValue = (key: string): number =>
  key === 'c1' ? 1 : parseFloat(key);

export const totalFromDenominations = (d: Record<string, number>): number =>
  r2(Object.entries(d).reduce((acc, [k, q]) => acc + denomValue(k) * (q || 0), 0));

/** ¿La fecha cae dentro del turno (desde la apertura hasta el cierre o ahora)? */
export const isWithinShift = (dateStr: string, shift: Pick<CashShift, 'openedAt' | 'closedAt'>): boolean => {
  const t = new Date(dateStr).getTime();
  if (Number.isNaN(t)) return false;
  const start = new Date(shift.openedAt).getTime();
  const end = shift.closedAt ? new Date(shift.closedAt).getTime() : Date.now() + 60_000;
  return t >= start && t <= end;
};

/** Detecta si un turno abierto viene de un día calendario anterior */
export const isShiftFromPreviousDay = (shift: Pick<CashShift, 'status' | 'openedAt'>): boolean => {
  if (shift.status !== 'open') return false;
  const opened = new Date(shift.openedAt);
  const now = new Date();
  return (
    opened.getFullYear() !== now.getFullYear() ||
    opened.getMonth() !== now.getMonth() ||
    opened.getDate() !== now.getDate()
  );
};

export interface ShiftTransaction {
  id: string;
  date: string;
  kind: 'venta' | 'compra_efectivo' | 'devolucion' | 'ingreso' | 'retiro' | 'deposito_banco';
  label: string;
  method: string;
  /** Efecto en el cajón de efectivo (+ entra, − sale, 0 no afecta) */
  cashEffect: number;
  /** Efecto en transferencias / Deuna! (+ entra, 0 no afecta) */
  transferEffect?: number;
  /** Efecto en tarjetas / Datafast (+ entra, 0 no afecta) */
  cardEffect?: number;
  amount: number;
}

/**
 * Calcula el resumen del turno en curso o cerrado:
 * - Solo incluye ventas (orders), compras pagadas en efectivo (purchases) y movimientos dentro de [openedAt, closedAt].
 * - Si una venta en efectivo fue cancelada/anulada durante el turno, registra la venta original y la devolución de efectivo por separado (o descuenta si no entró dinero).
 * - Efectivo esperado = fondo inicial + ventas en efectivo + ingresos manuales − compras en efectivo − devoluciones − retiros − depósitos al banco.
 */
export function computeShiftSummary(
  shift: Pick<CashShift, 'openedAt' | 'closedAt' | 'openingCash' | 'movements'>,
  orders: Order[],
  purchases: Purchase[] = []
): { summary: CashShiftSummary; transactions: ShiftTransaction[] } {
  const tx: ShiftTransaction[] = [];

  let cashSales = 0;
  let cardSales = 0;
  let transferSales = 0;
  let invoicesCount = 0;
  let cancelledCount = 0;
  let chickensSold = 0;
  let grossSales = 0;
  let cashRefunds = 0;

  orders
    .filter((o) => isWithinShift(o.createdAt, shift))
    .forEach((o) => {
      const total = r2(o.total);
      if (o.status === 'cancelado') {
        cancelledCount += 1;
        // Si la venta ocurrió dentro del turno y fue anulada, registramos ingreso + devolución neta = 0 en efectivo
        if (o.paymentMethod === 'efectivo') {
          cashSales += total;
          cashRefunds += total;
          tx.push({
            id: `sale-void-${o.id}`,
            date: o.createdAt,
            kind: 'venta',
            label: `${o.invoiceNumber || `#${o.folio}`} · ${o.customerName} (Anulada)`,
            method: 'Efectivo',
            cashEffect: total,
            amount: total,
          });
          tx.push({
            id: `refund-${o.id}`,
            date: o.createdAt,
            kind: 'devolucion',
            label: `Anulación ${o.invoiceNumber || `#${o.folio}`} (${o.customerName})`,
            method: 'Efectivo',
            cashEffect: -total,
            amount: total,
          });
        } else {
          tx.push({
            id: `refund-bank-${o.id}`,
            date: o.createdAt,
            kind: 'devolucion',
            label: `Anulación ${o.invoiceNumber || `#${o.folio}`} (${o.customerName})`,
            method: o.paymentMethod === 'tarjeta' ? 'Tarjeta' : 'Transferencia',
            cashEffect: 0,
            amount: total,
          });
        }
        return;
      }

      invoicesCount += 1;
      chickensSold += o.totalChickenUnits || 0;
      grossSales += total;

      let cashEff = 0;
      let transferEff = 0;
      let cardEff = 0;

      if (o.paymentMethod === 'efectivo') {
        cashSales += total;
        cashEff = total;
      } else if (o.paymentMethod === 'tarjeta') {
        cardSales += total;
        cardEff = total;
      } else {
        transferSales += total;
        transferEff = total;
      }

      const bankRef = [o.paymentBank, o.paymentReference ? `#${o.paymentReference}` : '']
        .filter(Boolean)
        .join(' · ');

      tx.push({
        id: `sale-${o.id}`,
        date: o.createdAt,
        kind: 'venta',
        label: `${o.invoiceNumber || `#${o.folio}`} · ${o.customerName}${bankRef ? ` · ${bankRef}` : ''}`,
        method:
          o.paymentMethod === 'efectivo'
            ? 'Efectivo'
            : o.paymentMethod === 'tarjeta'
            ? 'Tarjeta'
            : 'Transferencia',
        cashEffect: cashEff,
        transferEffect: transferEff,
        cardEffect: cardEff,
        amount: total,
      });
    });

  let cashPurchases = 0;
  purchases
    .filter(
      (p) =>
        p.status === 'registrada' &&
        p.paymentMethod === 'efectivo' &&
        !p.excludeFromCashRegister &&
        isWithinShift(p.createdAt, shift)
    )
    .forEach((p) => {
      const total = r2(p.total);
      cashPurchases += total;
      tx.push({
        id: `pur-${p.id}`,
        date: p.createdAt,
        kind: 'compra_efectivo',
        label: `Compra ${p.invoiceNumber} · ${p.supplierName}`,
        method: 'Efectivo',
        cashEffect: -total,
        amount: total,
      });
    });

  let manualIn = 0;
  let manualOut = 0;
  let bankDeposits = 0;

  (shift.movements || []).forEach((m: CashMovement) => {
    if (m.type === 'apertura' || m.type === 'cierre') return;
    const amt = r2(m.amount);
    if (m.type === 'ingreso') {
      manualIn += amt;
      tx.push({
        id: m.id,
        date: m.createdAt,
        kind: 'ingreso',
        label: m.reason,
        method: 'Efectivo',
        cashEffect: amt,
        amount: amt,
      });
    } else if (m.type === 'deposito_banco') {
      bankDeposits += amt;
      tx.push({
        id: m.id,
        date: m.createdAt,
        kind: 'deposito_banco',
        label: m.reason,
        method: 'Efectivo → Banco',
        cashEffect: -amt,
        amount: amt,
      });
    } else {
      // 'retiro' or legacy 'egreso'
      manualOut += amt;
      tx.push({
        id: m.id,
        date: m.createdAt,
        kind: 'retiro',
        label: m.reason,
        method: 'Efectivo',
        cashEffect: -amt,
        amount: amt,
      });
    }
  });

  const openingCash = r2(Math.max(0, shift.openingCash || 0));
  const expectedCash = r2(
    openingCash + cashSales + manualIn - cashPurchases - cashRefunds - manualOut - bankDeposits
  );
  const expectedTransfer = r2(transferSales);
  const expectedCard = r2(cardSales);
  const expectedTotal = r2(expectedCash + expectedTransfer + expectedCard);

  tx.sort((a, b) => new Date(a.date).getTime() - new Date(b.date).getTime());

  return {
    summary: {
      openingCash,
      salesCount: invoicesCount,
      invoicesCount,
      cancelledCount,
      chickensSold: r2(chickensSold),
      grossSales: r2(grossSales),
      cashSales: r2(cashSales),
      cardSales: r2(cardSales),
      transferSales: r2(transferSales),
      cashPurchases: r2(cashPurchases),
      cashRefunds: r2(cashRefunds),
      manualIn: r2(manualIn),
      manualOut: r2(manualOut),
      bankDeposits: r2(bankDeposits),
      expectedCash,
      expectedTransfer,
      expectedCard,
      expectedTotal,
    },
    transactions: tx,
  };
}

export function closureToShift(closure: ShiftClosure, openingFallback?: string): CashShift {
  const openedAt = closure.openedAt ?? closure.closedAt;
  return {
    id: closure.id,
    shiftNumber: closure.shiftNumber ?? closure.id.replace('shift-', 'T-').slice(0, 10),
    status: 'closed',
    openedAt,
    openedBy: closure.openedBy ?? openingFallback ?? closure.cashierName ?? 'Cajero',
    openingCash: closure.openingFloat,
    closedAt: closure.closedAt,
    closedBy: closure.closedBy ?? closure.cashierName ?? 'Cajero',
    notes: closure.notes,
    movements: closure.movements ?? [],
    actualCashCounted: closure.countedCash,
    actualTransferCounted: closure.actualTransferCounted ?? closure.transferSales,
    actualCardCounted: closure.actualCardCounted ?? closure.cardSales,
    discrepancy: closure.difference,
    transferDiscrepancy: closure.transferDiscrepancy ?? 0,
    cardDiscrepancy: closure.cardDiscrepancy ?? 0,
    totalDiscrepancy: closure.totalDiscrepancy ?? closure.difference,
    closingDenominations: closure.closingDenominations,
    closingSummary: closure.closingSummary,
  };
}
