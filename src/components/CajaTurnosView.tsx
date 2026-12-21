import {
  AlertTriangle,
  ArrowDownCircle,
  ArrowLeftRight,
  ArrowUpCircle,
  CheckCircle2,
  Clock,
  Coins,
  CreditCard,
  Download,
  Landmark,
  Lock,
  Minus,
  Plus,
  Printer,
  Receipt,
  Trash2,
  Unlock,
  Wallet,
} from 'lucide-react';
import React, { useMemo, useState } from 'react';
import {
  CashMovementType,
  CashShift,
  CashShiftSummary,
  Order,
  Purchase,
  ShiftClosure,
  SystemConfig,
} from '../types/pos';
import { downloadCashClosingPdf } from '../utils/cashClosingPdfGenerator';
import {
  CASH_BILLS,
  CASH_COINS,
  closureToShift,
  computeShiftSummary,
  denomKey,
  denomValue,
  isShiftFromPreviousDay,
  ShiftTransaction,
  totalFromDenominations,
} from '../utils/cashShift';
import { formatChickenCount, formatCurrency } from '../utils/posLogic';
import { CashClosingTicketModal } from './CashClosingTicketModal';
import { TablePagination, usePagination } from './ui/TablePagination';

export interface CloseShiftPayload {
  countedCash: number;
  actualTransferCounted: number;
  actualCardCounted: number;
  closedBy: string;
  notes?: string;
  closingDenominations?: Record<string, number>;
  closeRegister: boolean;
}

interface CajaTurnosViewProps {
  registerOpen: boolean;
  currentShift: CashShift;
  activeUserName: string;
  orders: Order[];
  purchases: Purchase[];
  shiftClosures: ShiftClosure[];
  config: SystemConfig;
  onOpenRegister: (openingAmount: number, note: string, openedBy?: string) => void;
  onAddCashMovement: (
    type: Extract<CashMovementType, 'ingreso' | 'retiro' | 'deposito_banco'>,
    amount: number,
    reason: string
  ) => void;
  onRemoveCashMovement: (movementId: string) => void;
  onCloseRegister: (payload: CloseShiftPayload) => ShiftClosure | null | Promise<ShiftClosure | null>;
}

const emptyDenoms = (): Record<string, number> => {
  const d: Record<string, number> = {};
  CASH_BILLS.forEach((v) => (d[denomKey(v, 'bill')] = 0));
  CASH_COINS.forEach((v) => (d[denomKey(v, 'coin')] = 0));
  return d;
};

const timeOf = (iso: string) =>
  new Date(iso).toLocaleTimeString('es-EC', {
    hour: '2-digit',
    minute: '2-digit',
    hour12: false,
  });

const KIND_LABEL: Record<ShiftTransaction['kind'], string> = {
  venta: 'Venta',
  compra_efectivo: 'Compra efec.',
  devolucion: 'Devolución',
  ingreso: 'Ingreso',
  retiro: 'Retiro',
  deposito_banco: 'Depósito banco',
};

export function CajaTurnosView({
  registerOpen,
  currentShift,
  activeUserName,
  orders,
  purchases,
  shiftClosures,
  config,
  onOpenRegister,
  onAddCashMovement,
  onRemoveCashMovement,
  onCloseRegister,
}: CajaTurnosViewProps) {
  const isOpen = registerOpen && currentShift.status === 'open';
  const fromYesterday = isOpen && isShiftFromPreviousDay(currentShift);

  // Apertura
  const [openFund, setOpenFund] = useState(String(currentShift.openingCash || 150));
  const [openedByName, setOpenedByName] = useState(activeUserName);
  const [openNote, setOpenNote] = useState('Apertura de turno');
  const [openError, setOpenError] = useState('');

  // Movimientos
  const [movType, setMovType] = useState<'ingreso' | 'retiro' | 'deposito_banco'>('retiro');
  const [movAmount, setMovAmount] = useState('');
  const [movReason, setMovReason] = useState('');
  const [movError, setMovError] = useState('');

  // Arqueo y cierre (3 medios + desglose opcional USD)
  const [useDenoms, setUseDenoms] = useState(false);
  const [denoms, setDenoms] = useState<Record<string, number>>(emptyDenoms);
  const [cashCountedStr, setCashCountedStr] = useState('');
  const [transferCountedStr, setTransferCountedStr] = useState('');
  const [cardCountedStr, setCardCountedStr] = useState('');
  const [closedByName, setClosedByName] = useState(activeUserName);
  const [closeNotes, setCloseNotes] = useState('');
  const [closeError, setCloseError] = useState('');
  const [txFilter, setTxFilter] = useState<'all' | 'cash' | 'transfer' | 'card'>('all');

  // Modal Acta / Ticket A4 o 80mm
  const [ticket, setTicket] = useState<{
    shift: CashShift;
    summary: CashShiftSummary;
    transactions: ShiftTransaction[];
    partial: boolean;
    justClosed: boolean;
  } | null>(null);

  const { summary: sm, transactions: shiftTransactions } = useMemo(
    () => computeShiftSummary(currentShift, orders, purchases),
    [currentShift, orders, purchases]
  );

  const countedCash = useDenoms
    ? totalFromDenominations(denoms)
    : Math.round((parseFloat(cashCountedStr) || 0) * 100) / 100;
  const countedTransfer = Math.round((parseFloat(transferCountedStr) || 0) * 100) / 100;
  const countedCard = Math.round((parseFloat(cardCountedStr) || 0) * 100) / 100;
  const countedTotal = Math.round((countedCash + countedTransfer + countedCard) * 100) / 100;

  const cashDiff = Math.round((countedCash - sm.expectedCash) * 100) / 100;
  const transferDiff = Math.round((countedTransfer - sm.expectedTransfer) * 100) / 100;
  const cardDiff = Math.round((countedCard - sm.expectedCard) * 100) / 100;
  const totalDiff = Math.round((countedTotal - sm.expectedTotal) * 100) / 100;

  const isCashSquare = Math.abs(cashDiff) < 0.01;
  const isTransferSquare = Math.abs(transferDiff) < 0.01;
  const isCardSquare = Math.abs(cardDiff) < 0.01;
  const isSquare = isCashSquare && isTransferSquare && isCardSquare;

  const visibleTx = useMemo(() => {
    if (txFilter === 'cash') {
      return shiftTransactions.filter((t) => Math.abs(t.cashEffect) > 0.004);
    }
    if (txFilter === 'transfer') {
      return shiftTransactions.filter(
        (t) => (t.transferEffect || 0) > 0.004 || t.method === 'Transferencia'
      );
    }
    if (txFilter === 'card') {
      return shiftTransactions.filter(
        (t) => (t.cardEffect || 0) > 0.004 || t.method === 'Tarjeta'
      );
    }
    return shiftTransactions;
  }, [shiftTransactions, txFilter]);

  const txPagination = usePagination(visibleTx, 10, txFilter);
  const closuresPagination = usePagination(shiftClosures, 10);

  const setDenom = (key: string, qty: number) =>
    setDenoms((prev) => ({ ...prev, [key]: Math.max(0, Math.floor(qty) || 0) }));

  const handleOpenSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const fund = parseFloat(openFund);
    if (!Number.isFinite(fund) || fund < 0) {
      setOpenError('Ingresa un fondo inicial válido (puede ser 0.00).');
      return;
    }
    setOpenError('');
    onOpenRegister(
      fund,
      openNote.trim() || 'Apertura de caja',
      openedByName.trim() || activeUserName
    );
    setCashCountedStr('');
    setTransferCountedStr('');
    setCardCountedStr('');
    setDenoms(emptyDenoms());
    setUseDenoms(false);
    setCloseNotes('');
    setClosedByName(activeUserName);
  };

  const handleMovementSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const amt = parseFloat(movAmount);
    if (!Number.isFinite(amt) || amt <= 0) {
      setMovError('Ingresa un monto mayor a $0.00.');
      return;
    }
    if (!movReason.trim()) {
      setMovError('Ingresa el motivo o detalle del movimiento.');
      return;
    }
    if (movType !== 'ingreso' && amt > sm.expectedCash + 0.005) {
      setMovError(
        `En caja hay ${formatCurrency(sm.expectedCash)}; no se puede retirar ni depositar ${formatCurrency(
          amt
        )}.`
      );
      return;
    }
    setMovError('');
    onAddCashMovement(movType, amt, movReason.trim());
    setMovAmount('');
    setMovReason('');
  };

  const handleCloseSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setCloseError('');
    if (!isSquare && !closeNotes.trim()) {
      const diffs: string[] = [];
      if (!isCashSquare)
        diffs.push(`Efectivo: ${cashDiff > 0 ? '+' : ''}${formatCurrency(cashDiff)}`);
      if (!isTransferSquare)
        diffs.push(
          `Transferencias: ${transferDiff > 0 ? '+' : ''}${formatCurrency(transferDiff)}`
        );
      if (!isCardSquare)
        diffs.push(`Tarjetas: ${cardDiff > 0 ? '+' : ''}${formatCurrency(cardDiff)}`);
      setCloseError(
        `Hay diferencias en el arqueo (${diffs.join(
          ' · '
        )}). Escribe una observación obligatoria antes de cerrar.`
      );
      return;
    }

    const closure = await onCloseRegister({
      countedCash,
      actualTransferCounted: countedTransfer,
      actualCardCounted: countedCard,
      closedBy: closedByName.trim() || activeUserName,
      notes: closeNotes.trim() || undefined,
      closingDenominations: useDenoms ? denoms : undefined,
      closeRegister: true,
    });

    if (closure) {
      const shiftObj = closureToShift(closure, currentShift.openedBy);
      const computed = computeShiftSummary(shiftObj, orders, purchases);
      setTicket({
        shift: shiftObj,
        summary: closure.closingSummary || computed.summary,
        transactions: computed.transactions,
        partial: false,
        justClosed: true,
      });
      setCashCountedStr('');
      setTransferCountedStr('');
      setCardCountedStr('');
      setDenoms(emptyDenoms());
      setCloseNotes('');
    }
  };

  const openTicketForClosure = (sc: ShiftClosure) => {
    const shiftObj = closureToShift(sc, activeUserName);
    const computed = computeShiftSummary(shiftObj, orders, purchases);
    setTicket({
      shift: shiftObj,
      summary: sc.closingSummary || computed.summary,
      transactions: computed.transactions,
      partial: false,
      justClosed: false,
    });
  };

  const downloadPdfForClosure = (sc: ShiftClosure) => {
    const shiftObj = closureToShift(sc, activeUserName);
    const computed = computeShiftSummary(shiftObj, orders, purchases);
    downloadCashClosingPdf({
      shift: shiftObj,
      summary: sc.closingSummary || computed.summary,
      transactions: computed.transactions,
      config,
      isPartial: false,
    });
  };

  const lastClosure = shiftClosures[0];

  return (
    <main className="max-w-[1440px] mx-auto px-4 sm:px-6 py-6 space-y-6">
      {/* Header */}
      <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3 border-b border-[#E5E7EB] pb-4">
        <div className="flex items-center gap-3">
          <div
            className={`w-11 h-11 rounded-2xl flex items-center justify-center shrink-0 ${
              isOpen
                ? 'bg-[#FFF3EC] text-[#F26B21] border border-[#FDBA74]'
                : 'bg-[#F3F4F6] text-[#6B7280]'
            }`}
          >
            {isOpen ? <Unlock className="w-5 h-5" /> : <Lock className="w-5 h-5" />}
          </div>
          <div className="min-w-0">
            <div className="flex items-center gap-2 flex-wrap">
              <h1 className="font-display text-xl sm:text-2xl font-bold tracking-tight text-[#18181B]">
                Arqueo y Cierre de Caja
              </h1>
              <span
                className={`text-[11px] px-2.5 py-0.5 rounded-full font-mono font-bold ${
                  isOpen
                    ? 'bg-[#DCFCE7] text-[#15803D]'
                    : 'bg-[#FEE2E2] text-[#B91C1C]'
                }`}
              >
                {isOpen ? `TURNO ABIERTO ${currentShift.shiftNumber}` : 'CAJA CERRADA'}
              </span>
            </div>
            <p className="text-xs text-[#6B7280] mt-0.5">
              {isOpen ? (
                <>
                  Abierto por <strong className="text-[#18181B]">{currentShift.openedBy}</strong> el{' '}
                  {new Date(currentShift.openedAt).toLocaleDateString('es-EC')} a las{' '}
                  {timeOf(currentShift.openedAt)} · {config.register.registerName}
                </>
              ) : (
                `Abre un turno con el fondo inicial para ${config.register.registerName}.`
              )}
            </p>
          </div>
        </div>

        {isOpen && (
          <button
            type="button"
            onClick={() =>
              setTicket({
                shift: currentShift,
                summary: sm,
                transactions: shiftTransactions,
                partial: true,
                justClosed: false,
              })
            }
            className="px-4 py-2 rounded-full border border-[#D1D5DB] bg-white hover:border-[#F26B21] text-[#18181B] text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer self-start lg:self-auto"
          >
            <Printer className="w-3.5 h-3.5 text-[#F26B21]" />
            <span>Corte parcial (X)</span>
          </button>
        )}
      </div>

      {fromYesterday && (
        <div
          role="alert"
          className="p-3.5 rounded-2xl bg-[#FEF2F2] border border-[#FECACA] text-[#991B1B] text-xs flex items-start gap-2.5"
        >
          <AlertTriangle className="w-4 h-4 text-[#B91C1C] shrink-0 mt-0.5" />
          <div>
            <strong className="text-[#7F1D1D]">
              Este turno quedó abierto desde un día anterior (
              {new Date(currentShift.openedAt).toLocaleDateString('es-EC')}).
            </strong>{' '}
            Realiza el conteo físico y cierra este turno antes de registrar las ventas del nuevo día.
          </div>
        </div>
      )}

      {/* ==================== CAJA CERRADA -> APERTURA ==================== */}
      {!isOpen && (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
          <form
            onSubmit={handleOpenSubmit}
            className="bg-white border border-[#E5E7EB] rounded-2xl p-5 space-y-4"
          >
            <div>
              <h2 className="text-base font-bold text-[#18181B]">Abrir turno de caja</h2>
              <p className="text-xs text-[#6B7280]">
                Cuenta el dinero base en USD con el que inicia la jornada.
              </p>
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label
                  htmlFor="open-float"
                  className="block text-xs font-semibold text-[#4B5563] mb-1"
                >
                  Fondo inicial (USD) *
                </label>
                <input
                  id="open-float"
                  type="number"
                  step="0.01"
                  min="0"
                  required
                  value={openFund}
                  onChange={(e) => setOpenFund(e.target.value)}
                  className="w-full px-3 py-2 text-sm font-mono font-bold bg-white border border-[#D1D5DB] rounded-xl focus:outline-none focus:border-[#F26B21]"
                />
              </div>
              <div>
                <label
                  htmlFor="open-user"
                  className="block text-xs font-semibold text-[#4B5563] mb-1"
                >
                  Responsable *
                </label>
                <input
                  id="open-user"
                  type="text"
                  required
                  value={openedByName}
                  onChange={(e) => setOpenedByName(e.target.value)}
                  className="w-full px-3 py-2 text-sm bg-white border border-[#D1D5DB] rounded-xl focus:outline-none focus:border-[#F26B21]"
                />
              </div>
            </div>
            <div>
              <label
                htmlFor="open-note"
                className="block text-xs font-semibold text-[#4B5563] mb-1"
              >
                Observaciones de apertura
              </label>
              <input
                id="open-note"
                type="text"
                value={openNote}
                onChange={(e) => setOpenNote(e.target.value)}
                className="w-full px-3 py-2 text-sm bg-white border border-[#D1D5DB] rounded-xl focus:outline-none focus:border-[#F26B21]"
              />
            </div>
            {openError && (
              <p role="alert" className="text-xs font-semibold text-[#B91C1C]">
                {openError}
              </p>
            )}
            <button
              type="submit"
              className="w-full sm:w-auto px-6 py-2.5 rounded-full bg-[#15803D] hover:bg-[#166534] text-white font-bold text-xs inline-flex items-center justify-center gap-2 cursor-pointer"
            >
              <Unlock className="w-4 h-4" />
              <span>Abrir turno</span>
            </button>
          </form>

          <div className="bg-white border border-[#E5E7EB] rounded-2xl p-5 space-y-3">
            <h2 className="text-base font-bold text-[#18181B]">Último cierre registrado</h2>
            {lastClosure ? (
              <div className="space-y-2.5 text-xs">
                <div className="flex justify-between">
                  <span className="text-[#6B7280]">Turno</span>
                  <span className="font-mono font-bold text-[#18181B]">
                    {lastClosure.shiftNumber || '—'}
                  </span>
                </div>
                <div className="flex justify-between">
                  <span className="text-[#6B7280]">Cerrado</span>
                  <span className="text-[#18181B]">
                    {new Date(lastClosure.closedAt).toLocaleString('es-EC')} ·{' '}
                    {lastClosure.closedBy || lastClosure.cashierName}
                  </span>
                </div>
                <div className="flex justify-between">
                  <span className="text-[#6B7280]">Efectivo (Esperado / Contado)</span>
                  <span className="font-mono font-semibold text-[#18181B]">
                    {formatCurrency(lastClosure.expectedCash)} /{' '}
                    {formatCurrency(lastClosure.countedCash)}
                  </span>
                </div>
                <div className="flex justify-between">
                  <span className="text-[#6B7280]">Diferencia total</span>
                  <span
                    className={`font-mono font-bold ${
                      Math.abs(lastClosure.totalDiscrepancy ?? lastClosure.difference) < 0.01
                        ? 'text-[#15803D]'
                        : (lastClosure.totalDiscrepancy ?? lastClosure.difference) > 0
                        ? 'text-[#2563EB]'
                        : 'text-[#B91C1C]'
                    }`}
                  >
                    {Math.abs(lastClosure.totalDiscrepancy ?? lastClosure.difference) < 0.01
                      ? 'Cuadrado'
                      : `${
                          (lastClosure.totalDiscrepancy ?? lastClosure.difference) > 0 ? '+' : ''
                        }${formatCurrency(
                          lastClosure.totalDiscrepancy ?? lastClosure.difference
                        )}`}
                  </span>
                </div>
                <div className="pt-2 flex flex-wrap items-center gap-2">
                  <button
                    type="button"
                    onClick={() => openTicketForClosure(lastClosure)}
                    className="px-4 py-2 rounded-full border border-[#D1D5DB] bg-white hover:border-[#F26B21] text-[#18181B] text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer"
                  >
                    <Printer className="w-3.5 h-3.5 text-[#F26B21]" />
                    <span>Ver / imprimir cierre</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => downloadPdfForClosure(lastClosure)}
                    className="px-4 py-2 rounded-full border border-[#BBF7D0] bg-[#F0FDF4] hover:bg-[#DCFCE7] text-[#15803D] text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer"
                  >
                    <Download className="w-3.5 h-3.5" />
                    <span>Descargar PDF</span>
                  </button>
                </div>
              </div>
            ) : (
              <p className="text-xs text-[#6B7280]">
                Todavía no hay cierres de caja registrados en esta sesión.
              </p>
            )}
          </div>
        </div>
      )}

      {/* ==================== TURNO ABIERTO ==================== */}
      {isOpen && (
        <>
          {/* 4 KPIs */}
          <div className="grid grid-cols-1 min-[420px]:grid-cols-2 lg:grid-cols-4 gap-3 sm:gap-4">
            <div className="p-4 rounded-2xl border bg-[#FFF3EC] border-[#FDBA74]">
              <div className="flex items-center justify-between text-[11px] font-semibold text-[#9A3412] mb-1">
                <span className="uppercase tracking-wider">Efectivo esperado</span>
                <Wallet className="w-4 h-4 text-[#F26B21]" />
              </div>
              <div className="font-mono tabular-nums text-2xl font-bold text-[#C2410C]">
                {formatCurrency(sm.expectedCash)}
              </div>
              <div className="text-[11px] text-[#9A3412]/80 mt-1">
                Fondo + ventas efectivo − salidas
              </div>
            </div>

            <div className="p-4 rounded-2xl border bg-white border-[#E5E7EB]">
              <div className="flex items-center justify-between text-[11px] font-semibold text-[#6B7280] mb-1">
                <span className="uppercase tracking-wider">Ventas del turno</span>
                <Receipt className="w-4 h-4 text-[#6B7280]" />
              </div>
              <div className="font-mono tabular-nums text-xl font-bold text-[#18181B]">
                {formatCurrency(sm.grossSales)}
              </div>
              <div className="text-[11px] text-[#6B7280] mt-1">
                {sm.invoicesCount} fact. · {formatChickenCount(sm.chickensSold)}
              </div>
            </div>

            <div className="p-4 rounded-2xl border bg-white border-[#E5E7EB]">
              <div className="flex items-center justify-between text-[11px] font-semibold text-[#6B7280] mb-1">
                <span className="uppercase tracking-wider">Transferencias</span>
                <ArrowLeftRight className="w-4 h-4 text-[#2563EB]" />
              </div>
              <div className="font-mono tabular-nums text-xl font-bold text-[#18181B]">
                {formatCurrency(sm.expectedTransfer)}
              </div>
              <div className="text-[11px] text-[#6B7280] mt-1">
                Transferencias bancarias / Deuna!
              </div>
            </div>

            <div className="p-4 rounded-2xl border bg-white border-[#E5E7EB]">
              <div className="flex items-center justify-between text-[11px] font-semibold text-[#6B7280] mb-1">
                <span className="uppercase tracking-wider">Tarjetas</span>
                <CreditCard className="w-4 h-4 text-[#15803D]" />
              </div>
              <div className="font-mono tabular-nums text-xl font-bold text-[#18181B]">
                {formatCurrency(sm.expectedCard)}
              </div>
              <div className="text-[11px] text-[#6B7280] mt-1">Vouchers Datafast / POS</div>
            </div>
          </div>

          {/* Flujo de Efectivo + Movimientos del turno */}
          <div className="grid grid-cols-1 xl:grid-cols-3 gap-5 items-start">
            {/* Flujo */}
            <section className="bg-white border border-[#E5E7EB] rounded-2xl p-5 space-y-1">
              <h2 className="text-xs font-bold uppercase tracking-wider text-[#18181B] mb-2">
                Flujo de efectivo en gaveta
              </h2>
              {[
                { label: 'Fondo inicial', value: sm.openingCash, sign: '' as const, muted: false },
                { label: 'Ventas en efectivo', value: sm.cashSales, sign: '+' as const, muted: false },
                { label: 'Ingresos de caja', value: sm.manualIn, sign: '+' as const, muted: true },
                {
                  label: 'Compras pagadas en efectivo',
                  value: sm.cashPurchases,
                  sign: '−' as const,
                  muted: true,
                },
                {
                  label: 'Devoluciones por anulación',
                  value: sm.cashRefunds,
                  sign: '−' as const,
                  muted: true,
                },
                { label: 'Retiros / Egresos', value: sm.manualOut, sign: '−' as const, muted: true },
                {
                  label: 'Depósitos al banco',
                  value: sm.bankDeposits,
                  sign: '−' as const,
                  muted: true,
                },
              ].map((row) => (
                <div
                  key={row.label}
                  className={`flex items-center justify-between py-2 px-2.5 rounded-lg text-xs ${
                    row.muted && row.value === 0 ? 'opacity-50' : ''
                  }`}
                >
                  <span className="text-[#4B5563]">{row.label}</span>
                  <span
                    className={`font-mono tabular-nums font-semibold ${
                      row.sign === '+'
                        ? 'text-[#15803D]'
                        : row.sign === '−'
                        ? 'text-[#B91C1C]'
                        : 'text-[#18181B]'
                    }`}
                  >
                    {row.sign && row.value > 0 ? `${row.sign} ` : ''}
                    {formatCurrency(row.value)}
                  </span>
                </div>
              ))}
              <div className="border-t border-[#E5E7EB] pt-2 mt-1">
                <div className="flex items-center justify-between py-2 px-3 rounded-xl bg-[#FFF3EC]">
                  <span className="text-xs font-bold text-[#9A3412]">Efectivo esperado</span>
                  <span className="font-mono tabular-nums text-base font-bold text-[#C2410C]">
                    {formatCurrency(sm.expectedCash)}
                  </span>
                </div>
              </div>
            </section>

            {/* Movimientos del turno + Registrar movimiento */}
            <section className="xl:col-span-2 bg-white border border-[#E5E7EB] rounded-2xl p-5 space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h2 className="text-xs font-bold uppercase tracking-wider text-[#18181B]">
                  Movimientos del turno ({visibleTx.length})
                </h2>
                <div className="bg-[#F3F4F6] p-1 rounded-xl flex flex-wrap gap-0.5 text-[11px]">
                  {[
                    { id: 'all', label: 'Todos' },
                    { id: 'cash', label: 'Efectivo' },
                    { id: 'transfer', label: 'Transferencias' },
                    { id: 'card', label: 'Tarjetas' },
                  ].map((o) => (
                    <button
                      key={o.id}
                      type="button"
                      onClick={() => setTxFilter(o.id as typeof txFilter)}
                      className={`px-2.5 py-1 rounded-lg font-semibold cursor-pointer ${
                        txFilter === o.id
                          ? 'bg-[#F26B21] text-white'
                          : 'text-[#4B5563] hover:text-[#18181B]'
                      }`}
                    >
                      {o.label}
                    </button>
                  ))}
                </div>
              </div>

              <div className="border border-[#E5E7EB] rounded-xl overflow-hidden">
                {/* Mobile cards (< sm) */}
                <div className="sm:hidden divide-y divide-[#F3F4F6]">
                  {visibleTx.length === 0 ? (
                    <p className="py-8 text-center text-xs text-[#6B7280]">
                      Sin movimientos en este turno.
                    </p>
                  ) : (
                    txPagination.pageItems.map((t) => {
                      const isManual =
                        t.kind === 'ingreso' ||
                        t.kind === 'retiro' ||
                        t.kind === 'deposito_banco';
                      return (
                        <div key={`m-${t.id}`} className="p-3 space-y-1 text-xs">
                          <div className="flex items-center justify-between gap-2">
                            <span className="font-mono text-[11px] text-[#6B7280]">
                              {timeOf(t.date)} ·{' '}
                              <strong className="font-sans text-[#18181B]">
                                {KIND_LABEL[t.kind]}
                              </strong>
                            </span>
                            <div className="flex items-center gap-1.5">
                              <span
                                className={`font-mono font-bold tabular-nums ${
                                  t.cashEffect > 0
                                    ? 'text-[#15803D]'
                                    : t.cashEffect < 0
                                    ? 'text-[#B91C1C]'
                                    : 'text-[#6B7280]'
                                }`}
                              >
                                {t.cashEffect === 0
                                  ? `(${formatCurrency(t.amount)})`
                                  : `${t.cashEffect > 0 ? '+' : '−'}${formatCurrency(
                                      Math.abs(t.cashEffect)
                                    )}`}
                              </span>
                              {isManual && (
                                <button
                                  type="button"
                                  onClick={() => onRemoveCashMovement(t.id)}
                                  aria-label="Eliminar movimiento"
                                  className="p-1 text-[#9CA3AF] hover:text-[#B91C1C] cursor-pointer"
                                >
                                  <Trash2 className="w-3.5 h-3.5" />
                                </button>
                              )}
                            </div>
                          </div>
                          <div className="flex items-center justify-between gap-2 text-[11px]">
                            <span className="text-[#374151] truncate">{t.label}</span>
                            <span className="text-[#6B7280] shrink-0">{t.method}</span>
                          </div>
                        </div>
                      );
                    })
                  )}
                </div>

                {/* Desktop table (sm+) */}
                <div className="hidden sm:block overflow-x-auto">
                  <table className="w-full text-xs text-left border-collapse">
                    <thead className="sticky top-0 bg-[#F9FAFB] border-b border-[#E5E7EB]">
                      <tr className="text-[10px] uppercase tracking-wider text-[#6B7280]">
                        <th className="py-2 px-3">Hora</th>
                        <th className="py-2 px-3">Tipo</th>
                        <th className="py-2 px-3">Detalle</th>
                        <th className="py-2 px-3">Método</th>
                        <th className="py-2 px-3 text-right">Efecto en caja</th>
                        <th className="py-2 px-2"></th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-[#F3F4F6]">
                      {visibleTx.length === 0 ? (
                        <tr>
                          <td colSpan={6} className="py-8 text-center text-[#6B7280]">
                            Sin movimientos en este turno.
                          </td>
                        </tr>
                      ) : (
                        txPagination.pageItems.map((t) => {
                          const isManual =
                            t.kind === 'ingreso' ||
                            t.kind === 'retiro' ||
                            t.kind === 'deposito_banco';
                          return (
                            <tr key={t.id} className="hover:bg-[#F9FAFB]">
                              <td className="py-2 px-3 font-mono text-[#6B7280] whitespace-nowrap">
                                {timeOf(t.date)}
                              </td>
                              <td className="py-2 px-3 whitespace-nowrap font-semibold text-[#18181B]">
                                {KIND_LABEL[t.kind]}
                              </td>
                              <td className="py-2 px-3 text-[#374151] max-w-[260px] truncate">
                                {t.label}
                              </td>
                              <td className="py-2 px-3 text-[#6B7280] whitespace-nowrap">
                                {t.method}
                              </td>
                              <td
                                className={`py-2 px-3 text-right font-mono tabular-nums font-bold whitespace-nowrap ${
                                  t.cashEffect > 0
                                    ? 'text-[#15803D]'
                                    : t.cashEffect < 0
                                    ? 'text-[#B91C1C]'
                                    : 'text-[#6B7280]'
                                }`}
                              >
                                {t.cashEffect === 0
                                  ? `(${formatCurrency(t.amount)})`
                                  : `${t.cashEffect > 0 ? '+' : '−'}${formatCurrency(
                                      Math.abs(t.cashEffect)
                                    )}`}
                              </td>
                              <td className="py-2 px-2 text-right">
                                {isManual && (
                                  <button
                                    type="button"
                                    onClick={() => onRemoveCashMovement(t.id)}
                                    aria-label="Eliminar movimiento"
                                    className="p-1 text-[#9CA3AF] hover:text-[#B91C1C] cursor-pointer"
                                  >
                                    <Trash2 className="w-3.5 h-3.5" />
                                  </button>
                                )}
                              </td>
                            </tr>
                          );
                        })
                      )}
                    </tbody>
                  </table>
                </div>

                <TablePagination
                  page={txPagination.page}
                  totalPages={txPagination.totalPages}
                  totalItems={txPagination.totalItems}
                  startIndex={txPagination.startIndex}
                  endIndex={txPagination.endIndex}
                  onPageChange={txPagination.setPage}
                  itemLabel="movimientos"
                />
              </div>

              {/* Registrar movimiento manual */}
              <form
                onSubmit={handleMovementSubmit}
                className="grid grid-cols-1 md:grid-cols-[auto_110px_1fr_auto] gap-2 items-center"
              >
                <div className="flex flex-wrap bg-[#F3F4F6] p-1 rounded-xl gap-0.5 text-[11px]">
                  {[
                    { id: 'ingreso', label: 'Ingreso', Icon: ArrowDownCircle },
                    { id: 'retiro', label: 'Retiro', Icon: ArrowUpCircle },
                    { id: 'deposito_banco', label: 'Depósito', Icon: Landmark },
                  ].map((o) => (
                    <button
                      type="button"
                      key={o.id}
                      onClick={() => setMovType(o.id as typeof movType)}
                      className={`px-2.5 py-1.5 rounded-lg font-semibold inline-flex items-center gap-1 cursor-pointer whitespace-nowrap ${
                        movType === o.id
                          ? 'bg-[#F26B21] text-white'
                          : 'text-[#4B5563] hover:text-[#18181B]'
                      }`}
                    >
                      <o.Icon className="w-3.5 h-3.5" />
                      <span>{o.label}</span>
                    </button>
                  ))}
                </div>
                <input
                  aria-label="Monto del movimiento"
                  type="number"
                  step="0.01"
                  min="0.01"
                  value={movAmount}
                  onChange={(e) => {
                    setMovAmount(e.target.value);
                    setMovError('');
                  }}
                  placeholder="Monto $"
                  className="px-3 py-2 text-sm font-mono bg-white border border-[#D1D5DB] rounded-xl focus:outline-none focus:border-[#F26B21]"
                />
                <input
                  aria-label="Motivo del movimiento"
                  type="text"
                  value={movReason}
                  onChange={(e) => {
                    setMovReason(e.target.value);
                    setMovError('');
                  }}
                  placeholder={
                    movType === 'deposito_banco'
                      ? 'Ej. Depósito Banco Pichincha'
                      : movType === 'retiro'
                      ? 'Ej. Compra carbón / Retiro'
                      : 'Ej. Aporte de cambio'
                  }
                  className="px-3 py-2 text-sm bg-white border border-[#D1D5DB] rounded-xl focus:outline-none focus:border-[#F26B21]"
                />
                <button
                  type="submit"
                  className="px-4 py-2 rounded-xl bg-[#1C1917] hover:bg-[#292524] text-white text-xs font-bold cursor-pointer whitespace-nowrap"
                >
                  Registrar
                </button>
              </form>
              {movError && (
                <p role="alert" className="text-xs font-semibold text-[#B91C1C]">
                  {movError}
                </p>
              )}
            </section>
          </div>

          {/* ==================== ARQUEO DE 3 MEDIOS Y CIERRE ==================== */}
          <form
            onSubmit={handleCloseSubmit}
            className="bg-white border border-[#E5E7EB] rounded-2xl p-4 sm:p-6 space-y-5"
          >
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <h2 className="text-sm font-bold text-[#18181B] uppercase tracking-wider flex items-center gap-2">
                  <Coins className="w-4 h-4 text-[#F26B21]" />
                  <span>Arqueo de caja y cierre de turno</span>
                </h2>
                <p className="text-xs text-[#6B7280] mt-0.5">
                  Registra los montos verificados de efectivo, transferencias y tarjetas para cuadrar el turno.
                </p>
              </div>
              <div className="flex flex-wrap items-center gap-3">
                <button
                  type="button"
                  onClick={() => {
                    setUseDenoms(false);
                    setCashCountedStr(Math.max(0, sm.expectedCash).toFixed(2));
                    setTransferCountedStr(Math.max(0, sm.expectedTransfer).toFixed(2));
                    setCardCountedStr(Math.max(0, sm.expectedCard).toFixed(2));
                    setCloseError('');
                  }}
                  className="px-3.5 py-1.5 rounded-xl bg-[#F3F4F6] hover:bg-[#E5E7EB] text-[#18181B] text-xs font-semibold cursor-pointer"
                >
                  Cargar montos esperados
                </button>
                <label className="flex items-center gap-2 text-xs font-medium text-[#4B5563] cursor-pointer">
                  <input
                    type="checkbox"
                    checked={useDenoms}
                    onChange={(e) => setUseDenoms(e.target.checked)}
                  />
                  <span>Desglosar billetes y monedas USD (opcional)</span>
                </label>
              </div>
            </div>

            {/* 3 Canales */}
            <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
              {/* Efectivo */}
              <div className="p-4 rounded-xl bg-[#FAF9F7] border border-[#E5E7EB] space-y-2.5">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-xs font-bold text-[#18181B] flex items-center gap-1.5">
                    <Wallet className="w-3.5 h-3.5 text-[#F26B21]" />
                    <span>Efectivo físico</span>
                  </span>
                  {!useDenoms && (
                    <button
                      type="button"
                      onClick={() => setCashCountedStr(Math.max(0, sm.expectedCash).toFixed(2))}
                      className="text-[11px] text-[#EA580C] hover:underline font-semibold cursor-pointer"
                    >
                      Igualar ({formatCurrency(Math.max(0, sm.expectedCash))})
                    </button>
                  )}
                </div>
                <div className="text-xs text-[#6B7280] flex justify-between">
                  <span>Esperado en cajón:</span>
                  <span
                    className={`font-mono font-bold ${
                      sm.expectedCash < 0 ? 'text-[#B91C1C]' : 'text-[#18181B]'
                    }`}
                  >
                    {formatCurrency(sm.expectedCash)}
                  </span>
                </div>
                {sm.expectedCash < 0 && (
                  <p className="text-[11px] leading-snug text-[#991B1B] bg-[#FEF2F2] border border-[#FECACA] rounded-lg px-2.5 py-1.5">
                    Saldo negativo porque las salidas en efectivo del turno (
                    {formatCurrency(
                      sm.cashPurchases + sm.cashRefunds + sm.manualOut + sm.bankDeposits
                    )}
                    ) superan el fondo inicial y las ventas en efectivo (
                    {formatCurrency(sm.openingCash + sm.cashSales + sm.manualIn)}).
                  </p>
                )}
                {!useDenoms ? (
                  <input
                    aria-label="Efectivo contado"
                    type="number"
                    step="0.01"
                    min="0"
                    value={cashCountedStr}
                    onChange={(e) => {
                      setCashCountedStr(e.target.value);
                      setCloseError('');
                    }}
                    placeholder="0.00"
                    className="w-full px-3 py-2 text-sm font-mono font-bold bg-white border border-[#D1D5DB] rounded-xl focus:outline-none focus:border-[#F26B21]"
                  />
                ) : (
                  <div className="px-3 py-2 rounded-xl bg-white border border-[#E5E7EB] font-mono text-sm font-bold text-[#18181B]">
                    {formatCurrency(countedCash)}{' '}
                    <span className="text-[10px] font-normal text-[#6B7280]">(por desglose)</span>
                  </div>
                )}
                <div
                  className={`text-xs font-mono font-bold flex items-center justify-between ${
                    isCashSquare
                      ? 'text-[#15803D]'
                      : cashDiff > 0
                      ? 'text-[#2563EB]'
                      : 'text-[#B91C1C]'
                  }`}
                >
                  <span>
                    {isCashSquare ? 'Cuadrado' : cashDiff > 0 ? 'Sobrante' : 'Faltante'}
                  </span>
                  <span>
                    {cashDiff > 0 ? '+' : ''}
                    {formatCurrency(cashDiff)}
                  </span>
                </div>
              </div>

              {/* Transferencias */}
              <div className="p-4 rounded-xl bg-[#FAF9F7] border border-[#E5E7EB] space-y-2.5">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-xs font-bold text-[#18181B] flex items-center gap-1.5">
                    <ArrowLeftRight className="w-3.5 h-3.5 text-[#2563EB]" />
                    <span>Transferencias / Deuna!</span>
                  </span>
                  <button
                    type="button"
                    onClick={() => setTransferCountedStr(sm.expectedTransfer.toFixed(2))}
                    className="text-[11px] text-[#2563EB] hover:underline font-semibold cursor-pointer"
                  >
                    Igualar ({formatCurrency(sm.expectedTransfer)})
                  </button>
                </div>
                <div className="text-xs text-[#6B7280] flex justify-between">
                  <span>Esperado en banco:</span>
                  <span className="font-mono font-bold text-[#18181B]">
                    {formatCurrency(sm.expectedTransfer)}
                  </span>
                </div>
                <input
                  aria-label="Transferencias verificadas"
                  type="number"
                  step="0.01"
                  min="0"
                  value={transferCountedStr}
                  onChange={(e) => {
                    setTransferCountedStr(e.target.value);
                    setCloseError('');
                  }}
                  placeholder="0.00"
                  className="w-full px-3 py-2 text-sm font-mono font-bold bg-white border border-[#D1D5DB] rounded-xl focus:outline-none focus:border-[#F26B21]"
                />
                <div
                  className={`text-xs font-mono font-bold flex items-center justify-between ${
                    isTransferSquare
                      ? 'text-[#15803D]'
                      : transferDiff > 0
                      ? 'text-[#2563EB]'
                      : 'text-[#B91C1C]'
                  }`}
                >
                  <span>
                    {isTransferSquare
                      ? 'Cuadrado'
                      : transferDiff > 0
                      ? 'Sobrante'
                      : 'Faltante'}
                  </span>
                  <span>
                    {transferDiff > 0 ? '+' : ''}
                    {formatCurrency(transferDiff)}
                  </span>
                </div>
              </div>

              {/* Tarjetas */}
              <div className="p-4 rounded-xl bg-[#FAF9F7] border border-[#E5E7EB] space-y-2.5">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-xs font-bold text-[#18181B] flex items-center gap-1.5">
                    <CreditCard className="w-3.5 h-3.5 text-[#15803D]" />
                    <span>Tarjetas / Datafast</span>
                  </span>
                  <button
                    type="button"
                    onClick={() => setCardCountedStr(sm.expectedCard.toFixed(2))}
                    className="text-[11px] text-[#15803D] hover:underline font-semibold cursor-pointer"
                  >
                    Igualar ({formatCurrency(sm.expectedCard)})
                  </button>
                </div>
                <div className="text-xs text-[#6B7280] flex justify-between">
                  <span>Esperado en vouchers:</span>
                  <span className="font-mono font-bold text-[#18181B]">
                    {formatCurrency(sm.expectedCard)}
                  </span>
                </div>
                <input
                  aria-label="Tarjetas verificadas"
                  type="number"
                  step="0.01"
                  min="0"
                  value={cardCountedStr}
                  onChange={(e) => {
                    setCardCountedStr(e.target.value);
                    setCloseError('');
                  }}
                  placeholder="0.00"
                  className="w-full px-3 py-2 text-sm font-mono font-bold bg-white border border-[#D1D5DB] rounded-xl focus:outline-none focus:border-[#F26B21]"
                />
                <div
                  className={`text-xs font-mono font-bold flex items-center justify-between ${
                    isCardSquare
                      ? 'text-[#15803D]'
                      : cardDiff > 0
                      ? 'text-[#2563EB]'
                      : 'text-[#B91C1C]'
                  }`}
                >
                  <span>
                    {isCardSquare ? 'Cuadrado' : cardDiff > 0 ? 'Sobrante' : 'Faltante'}
                  </span>
                  <span>
                    {cardDiff > 0 ? '+' : ''}
                    {formatCurrency(cardDiff)}
                  </span>
                </div>
              </div>
            </div>

            {/* Desglose opcional Billetes y Monedas USD */}
            {useDenoms && (
              <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
                {[
                  { title: 'Billetes USD', values: CASH_BILLS, kind: 'bill' as const },
                  { title: 'Monedas USD', values: CASH_COINS, kind: 'coin' as const },
                ].map((group) => (
                  <div
                    key={group.title}
                    className="rounded-xl border border-[#E5E7EB] overflow-hidden"
                  >
                    <div className="px-3 py-2 bg-[#F9FAFB] border-b border-[#E5E7EB] text-[10px] uppercase tracking-wider text-[#6B7280] font-bold">
                      {group.title}
                    </div>
                    <div className="divide-y divide-[#F3F4F6] bg-white">
                      {group.values.map((v) => {
                        const key = denomKey(v, group.kind);
                        const qty = denoms[key] || 0;
                        return (
                          <div
                            key={key}
                            className="grid grid-cols-[64px_1fr_84px] items-center gap-2 px-3 py-1.5"
                          >
                            <span className="font-mono font-bold text-[#18181B] text-xs">
                              ${v}
                            </span>
                            <div className="flex items-center gap-1.5">
                              <button
                                type="button"
                                onClick={() => setDenom(key, qty - 1)}
                                aria-label={`Restar $${v}`}
                                className="w-7 h-7 rounded-lg bg-[#F9FAFB] border border-[#E5E7EB] flex items-center justify-center text-[#4B5563] hover:text-[#18181B] cursor-pointer"
                              >
                                <Minus className="w-3 h-3" />
                              </button>
                              <input
                                type="number"
                                min="0"
                                value={qty || ''}
                                onChange={(e) => setDenom(key, parseInt(e.target.value, 10))}
                                placeholder="0"
                                aria-label={`Cantidad de $${v}`}
                                className="w-16 text-center px-2 py-1 bg-white border border-[#D1D5DB] rounded-lg text-[#18181B] font-mono text-xs focus:outline-none focus:border-[#F26B21]"
                              />
                              <button
                                type="button"
                                onClick={() => setDenom(key, qty + 1)}
                                aria-label={`Sumar $${v}`}
                                className="w-7 h-7 rounded-lg bg-[#FFF3EC] border border-[#FDBA74] flex items-center justify-center text-[#C2410C] cursor-pointer"
                              >
                                <Plus className="w-3 h-3" />
                              </button>
                            </div>
                            <span className="text-right font-mono tabular-nums text-[#374151] text-xs font-semibold">
                              {formatCurrency(parseFloat(v) * qty)}
                            </span>
                          </div>
                        );
                      })}
                    </div>
                  </div>
                ))}
              </div>
            )}

            {/* Resultado Global del Cuadre */}
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              <div className="p-3.5 rounded-xl bg-[#FAF9F7] border border-[#E5E7EB]">
                <div className="text-[10px] font-semibold text-[#6B7280] uppercase">
                  Total esperado del turno
                </div>
                <div className="font-mono text-lg font-bold text-[#18181B]">
                  {formatCurrency(sm.expectedTotal)}
                </div>
                <div className="text-[10px] text-[#6B7280]">
                  Efectivo + Transferencias + Tarjetas
                </div>
              </div>
              <div className="p-3.5 rounded-xl bg-[#FAF9F7] border border-[#E5E7EB]">
                <div className="text-[10px] font-semibold text-[#6B7280] uppercase">
                  Total contabilizado
                </div>
                <div className="font-mono text-lg font-bold text-[#18181B]">
                  {formatCurrency(countedTotal)}
                </div>
                <div className="text-[10px] text-[#6B7280]">
                  Suma de los 3 medios verificados
                </div>
              </div>
              <div
                className={`p-3.5 rounded-xl border ${
                  isSquare
                    ? 'bg-[#F0FDF4] border-[#BBF7D0]'
                    : totalDiff > 0
                    ? 'bg-[#EFF6FF] border-[#BFDBFE]'
                    : 'bg-[#FEF2F2] border-[#FECACA]'
                }`}
              >
                <div
                  className={`text-[10px] font-bold uppercase flex items-center gap-1 ${
                    isSquare
                      ? 'text-[#15803D]'
                      : totalDiff > 0
                      ? 'text-[#2563EB]'
                      : 'text-[#B91C1C]'
                  }`}
                >
                  {isSquare ? (
                    <CheckCircle2 className="w-3.5 h-3.5" />
                  ) : (
                    <AlertTriangle className="w-3.5 h-3.5" />
                  )}
                  <span>
                    {isSquare
                      ? 'Arqueo cuadrado'
                      : totalDiff > 0
                      ? 'Sobrante total'
                      : totalDiff < 0
                      ? 'Faltante total'
                      : 'Descuadre entre medios'}
                  </span>
                </div>
                <div
                  className={`font-mono text-lg font-bold ${
                    isSquare
                      ? 'text-[#15803D]'
                      : totalDiff > 0
                      ? 'text-[#2563EB]'
                      : 'text-[#B91C1C]'
                  }`}
                >
                  {totalDiff > 0 ? '+' : ''}
                  {formatCurrency(totalDiff)}
                </div>
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              <div>
                <label
                  htmlFor="close-by"
                  className="block text-xs font-semibold text-[#4B5563] mb-1"
                >
                  Responsable del cierre *
                </label>
                <input
                  id="close-by"
                  type="text"
                  required
                  value={closedByName}
                  onChange={(e) => setClosedByName(e.target.value)}
                  className="w-full px-3 py-2 text-sm bg-white border border-[#D1D5DB] rounded-xl focus:outline-none focus:border-[#F26B21]"
                />
              </div>
              <div className="sm:col-span-2">
                <label
                  htmlFor="close-notes"
                  className="block text-xs font-semibold text-[#4B5563] mb-1"
                >
                  Observaciones {isSquare ? '(opcional)' : '* (obligatorio si hay diferencia)'}
                </label>
                <input
                  id="close-notes"
                  type="text"
                  value={closeNotes}
                  onChange={(e) => {
                    setCloseNotes(e.target.value);
                    setCloseError('');
                  }}
                  placeholder="Incidencias del turno o justificación de diferencia"
                  className="w-full px-3 py-2 text-sm bg-white border border-[#D1D5DB] rounded-xl focus:outline-none focus:border-[#F26B21]"
                />
              </div>
            </div>

            {closeError && (
              <p role="alert" className="text-xs font-semibold text-[#B91C1C]">
                {closeError}
              </p>
            )}

            <div className="flex justify-end">
              <button
                type="submit"
                className="w-full sm:w-auto px-6 py-2.5 rounded-full bg-[#F26B21] hover:bg-[#EA580C] text-white font-bold text-xs inline-flex items-center justify-center gap-2 cursor-pointer"
              >
                <Lock className="w-3.5 h-3.5" />
                <span>Cerrar caja e imprimir acta</span>
              </button>
            </div>
          </form>
        </>
      )}

      {/* ==================== HISTORIAL DE CIERRES ==================== */}
      <section className="bg-white border border-[#E5E7EB] rounded-2xl overflow-hidden">
        <div className="px-5 py-4 border-b border-[#E5E7EB] flex items-center justify-between gap-2">
          <h2 className="text-sm font-bold text-[#18181B] uppercase tracking-wider flex items-center gap-2">
            <Clock className="w-4 h-4 text-[#F26B21]" />
            <span>Historial de cierres de caja</span>
          </h2>
          <span className="text-xs text-[#6B7280]">{shiftClosures.length} cierre(s)</span>
        </div>

        {shiftClosures.length === 0 ? (
          <p className="p-8 text-center text-xs text-[#6B7280]">
            Aún no se han registrado cierres en esta sesión.
          </p>
        ) : (
          <>
            {/* Mobile cards (< md) */}
            <div className="md:hidden divide-y divide-[#F3F4F6]">
              {closuresPagination.pageItems.map((sc) => {
                const d = sc.totalDiscrepancy ?? sc.difference;
                return (
                  <div key={`m-sc-${sc.id}`} className="p-4 space-y-2.5 text-xs">
                    <div className="flex items-center justify-between gap-2">
                      <div>
                        <span className="font-mono font-bold text-[#18181B]">
                          {sc.shiftNumber || '—'}
                        </span>
                        <span className="text-[#6B7280] ml-2">
                          · {sc.closedBy || sc.cashierName || 'Cajero'}
                        </span>
                      </div>
                      <div className="flex items-center gap-1.5">
                        <button
                          type="button"
                          onClick={() => downloadPdfForClosure(sc)}
                          className="px-2.5 py-1 rounded-lg border border-[#BBF7D0] bg-[#F0FDF4] text-[#15803D] font-semibold inline-flex items-center gap-1 cursor-pointer"
                        >
                          <Download className="w-3.5 h-3.5" />
                          <span>PDF</span>
                        </button>
                        <button
                          type="button"
                          onClick={() => openTicketForClosure(sc)}
                          className="px-2.5 py-1 rounded-lg border border-[#D1D5DB] bg-white text-[#18181B] font-semibold inline-flex items-center gap-1 cursor-pointer"
                        >
                          <Printer className="w-3.5 h-3.5 text-[#F26B21]" />
                          <span>Imprimir</span>
                        </button>
                      </div>
                    </div>

                    <div className="text-[11px] font-mono text-[#6B7280]">
                      Cierre: {new Date(sc.closedAt).toLocaleString('es-EC')}
                    </div>

                    <div className="grid grid-cols-2 gap-2 p-2.5 rounded-xl bg-[#F9FAFB] border border-[#E5E7EB]">
                      <div>
                        <span className="text-[10px] text-[#6B7280] block">Ventas totales</span>
                        <span className="font-mono font-bold text-[#18181B]">
                          {formatCurrency(sc.totalSales)}
                        </span>
                      </div>
                      <div>
                        <span className="text-[10px] text-[#6B7280] block">Efectivo contado</span>
                        <span className="font-mono font-bold text-[#18181B]">
                          {formatCurrency(sc.countedCash)}
                        </span>
                      </div>
                      <div>
                        <span className="text-[10px] text-[#6B7280] block">Transf. / Tarj.</span>
                        <span className="font-mono text-[#374151]">
                          {formatCurrency(sc.actualTransferCounted ?? sc.transferSales)} /{' '}
                          {formatCurrency(sc.actualCardCounted ?? sc.cardSales)}
                        </span>
                      </div>
                      <div>
                        <span className="text-[10px] text-[#6B7280] block">Diferencia</span>
                        <span
                          className={`font-mono font-bold ${
                            Math.abs(d) < 0.01
                              ? 'text-[#15803D]'
                              : d > 0
                              ? 'text-[#2563EB]'
                              : 'text-[#B91C1C]'
                          }`}
                        >
                          {Math.abs(d) < 0.01 ? 'Cuadrado' : `${d > 0 ? '+' : ''}${formatCurrency(d)}`}
                        </span>
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>

            {/* Desktop table (md+) */}
            <div className="hidden md:block overflow-x-auto">
              <table className="w-full text-left border-collapse text-xs">
                <thead>
                  <tr className="bg-[#F9FAFB] border-b border-[#E5E7EB] text-[#6B7280]">
                    <th className="py-2.5 px-4">Turno</th>
                    <th className="py-2.5 px-3">Fecha cierre</th>
                    <th className="py-2.5 px-3">Responsable</th>
                    <th className="py-2.5 px-3 text-right">Ventas</th>
                    <th className="py-2.5 px-3 text-right">Efectivo</th>
                    <th className="py-2.5 px-3 text-right">Transf.</th>
                    <th className="py-2.5 px-3 text-right">Tarjetas</th>
                    <th className="py-2.5 px-3 text-right">Diferencia</th>
                    <th className="py-2.5 px-4 text-center">Acta</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#F3F4F6]">
                  {closuresPagination.pageItems.map((sc) => {
                    const d = sc.totalDiscrepancy ?? sc.difference;
                    return (
                      <tr key={sc.id} className="hover:bg-[#F9FAFB]">
                        <td className="py-2.5 px-4 font-mono font-bold text-[#18181B] whitespace-nowrap">
                          {sc.shiftNumber || '—'}
                        </td>
                        <td className="py-2.5 px-3 font-mono text-[#6B7280] whitespace-nowrap">
                          {new Intl.DateTimeFormat('es-EC', {
                            dateStyle: 'short',
                            timeStyle: 'short',
                          }).format(new Date(sc.closedAt))}
                        </td>
                        <td className="py-2.5 px-3 text-[#374151] whitespace-nowrap">
                          {sc.closedBy || sc.cashierName || 'Cajero'}
                        </td>
                        <td className="py-2.5 px-3 text-right font-mono font-semibold text-[#18181B] whitespace-nowrap">
                          {formatCurrency(sc.totalSales)}
                        </td>
                        <td className="py-2.5 px-3 text-right font-mono whitespace-nowrap">
                          <span className="font-semibold text-[#18181B]">
                            {formatCurrency(sc.countedCash)}
                          </span>
                          <span className="block text-[10px] text-[#6B7280]">
                            esp. {formatCurrency(sc.expectedCash)}
                          </span>
                        </td>
                        <td className="py-2.5 px-3 text-right font-mono whitespace-nowrap text-[#2563EB]">
                          {formatCurrency(sc.actualTransferCounted ?? sc.transferSales)}
                        </td>
                        <td className="py-2.5 px-3 text-right font-mono whitespace-nowrap text-[#15803D]">
                          {formatCurrency(sc.actualCardCounted ?? sc.cardSales)}
                        </td>
                        <td
                          className={`py-2.5 px-3 text-right font-mono font-bold whitespace-nowrap ${
                            Math.abs(d) < 0.01
                              ? 'text-[#15803D]'
                              : d > 0
                              ? 'text-[#2563EB]'
                              : 'text-[#B91C1C]'
                          }`}
                        >
                          {Math.abs(d) < 0.01 ? '0.00' : `${d > 0 ? '+' : ''}${formatCurrency(d)}`}
                        </td>
                        <td className="py-2.5 px-4 text-center whitespace-nowrap">
                          <div className="inline-flex items-center gap-1.5">
                            <button
                              type="button"
                              onClick={() => downloadPdfForClosure(sc)}
                              title="Descargar PDF (Hoja A4)"
                              className="p-1.5 rounded-lg border border-[#BBF7D0] bg-[#F0FDF4] text-[#15803D] hover:bg-[#DCFCE7] cursor-pointer"
                            >
                              <Download className="w-3.5 h-3.5" />
                            </button>
                            <button
                              type="button"
                              onClick={() => openTicketForClosure(sc)}
                              title="Ver / imprimir acta (A4 o 80mm)"
                              className="p-1.5 rounded-lg border border-[#D1D5DB] text-[#374151] hover:border-[#F26B21] hover:text-[#F26B21] cursor-pointer"
                            >
                              <Printer className="w-3.5 h-3.5" />
                            </button>
                          </div>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>

            <TablePagination
              page={closuresPagination.page}
              totalPages={closuresPagination.totalPages}
              totalItems={closuresPagination.totalItems}
              startIndex={closuresPagination.startIndex}
              endIndex={closuresPagination.endIndex}
              onPageChange={closuresPagination.setPage}
              itemLabel="cierres"
            />
          </>
        )}
      </section>

      <CashClosingTicketModal
        shift={ticket?.shift || null}
        summary={ticket?.summary || null}
        transactions={ticket?.transactions || []}
        config={config}
        isPartial={ticket?.partial}
        justClosed={ticket?.justClosed}
        onClose={() => setTicket(null)}
      />
    </main>
  );
}
