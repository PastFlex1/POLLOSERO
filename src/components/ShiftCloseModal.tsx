import { Download, Lock, Printer, X } from 'lucide-react';
import { useEffect, useMemo, useState } from 'react';
import {
  CashShift,
  Order,
  Purchase,
  ShiftClosure,
  SystemConfig,
} from '../types/pos';
import { downloadCashClosingPdf } from '../utils/cashClosingPdfGenerator';
import { closureToShift, computeShiftSummary } from '../utils/cashShift';
import {
  calculateCashDiscrepancy,
  formatChickenCount,
  formatCurrency,
} from '../utils/posLogic';
import { CloseShiftPayload } from './CajaTurnosView';
import { TablePagination, usePagination } from './ui/TablePagination';

interface ShiftCloseModalProps {
  open: boolean;
  registerOpen: boolean;
  currentShift: CashShift;
  activeUserName: string;
  orders: Order[];
  purchases: Purchase[];
  openingFloat: number;
  shiftClosures: ShiftClosure[];
  config: SystemConfig;
  /** Sin este callback el fondo inicial es solo lectura (se fija al abrir el turno). */
  onOpeningFloatChange?: (val: number) => void;
  onRegisterClosure: (payload: CloseShiftPayload) => ShiftClosure | null | Promise<ShiftClosure | null>;
  onGoToFullCaja: () => void;
  onClose: () => void;
}

export function ShiftCloseModal({
  open,
  registerOpen,
  currentShift,
  activeUserName,
  orders,
  purchases,
  openingFloat,
  shiftClosures,
  config,
  onOpeningFloatChange,
  onRegisterClosure,
  onGoToFullCaja,
  onClose,
}: ShiftCloseModalProps) {
  const { summary, transactions } = useMemo(
    () => computeShiftSummary(currentShift, orders, purchases),
    [currentShift, orders, purchases]
  );

  const [floatInput, setFloatInput] = useState(String(openingFloat));
  const [countedInput, setCountedInput] = useState('');
  const [transferInput, setTransferInput] = useState('');
  const [cardInput, setCardInput] = useState('');
  const [notes, setNotes] = useState('');
  const [error, setError] = useState('');
  const [savedNotice, setSavedNotice] = useState<'closed' | 'partial' | null>(null);
  const [lastSavedClosure, setLastSavedClosure] = useState<ShiftClosure | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const closuresPagination = usePagination(shiftClosures, 10);

  useEffect(() => {
    if (open) {
      setFloatInput(String(openingFloat));
      setCountedInput(Math.max(0, summary.expectedCash).toFixed(2));
      setTransferInput(Math.max(0, summary.expectedTransfer).toFixed(2));
      setCardInput(Math.max(0, summary.expectedCard).toFixed(2));
      setNotes('');
      setError('');
      setSavedNotice(null);
      setLastSavedClosure(null);
      setSubmitting(false);
    }
  }, [open, openingFloat, summary.expectedCash, summary.expectedTransfer, summary.expectedCard]);

  if (!open) return null;

  const parsedCounted = parseFloat(countedInput);
  const parsedTransfer = parseFloat(transferInput);
  const parsedCard = parseFloat(cardInput);
  const isValidCounted = Number.isFinite(parsedCounted) && parsedCounted >= 0;
  const safeTransfer = Number.isFinite(parsedTransfer) && parsedTransfer >= 0 ? parsedTransfer : 0;
  const safeCard = Number.isFinite(parsedCard) && parsedCard >= 0 ? parsedCard : 0;

  const discrepancy = calculateCashDiscrepancy(
    summary.expectedCash,
    isValidCounted ? parsedCounted : 0
  );
  const transferDiff = Math.round((safeTransfer - summary.expectedTransfer) * 100) / 100;
  const cardDiff = Math.round((safeCard - summary.expectedCard) * 100) / 100;
  const isAllSquare =
    discrepancy.status === 'cuadrado' &&
    Math.abs(transferDiff) < 0.01 &&
    Math.abs(cardDiff) < 0.01;

  const handleFloatBlur = () => {
    const parsed = parseFloat(floatInput);
    if (onOpeningFloatChange && Number.isFinite(parsed) && parsed >= 0) {
      onOpeningFloatChange(parsed);
    } else {
      setFloatInput(String(openingFloat));
    }
  };

  const submitClosure = async (closeRegister: boolean) => {
    if (submitting || !registerOpen) return;
    if (!isValidCounted) {
      setError('Ingresa el monto de efectivo contado en caja.');
      return;
    }
    if (!isAllSquare && !notes.trim()) {
      setError('Hay diferencias en el arqueo. Ingresa una observación antes de registrar.');
      return;
    }
    setError('');
    setSubmitting(true);
    try {
      const closure = await onRegisterClosure({
        countedCash: parsedCounted,
        actualTransferCounted: safeTransfer,
        actualCardCounted: safeCard,
        closedBy: activeUserName,
        notes: notes.trim() || undefined,
        closeRegister,
      });
      if (closure) {
        setLastSavedClosure(closure);
        setSavedNotice(closeRegister ? 'closed' : 'partial');
      }
    } finally {
      setSubmitting(false);
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    await submitClosure(true);
  };

  const statusText =
    discrepancy.status === 'cuadrado'
      ? 'Efectivo cuadrado'
      : discrepancy.status === 'sobrante'
      ? `Sobrante de ${formatCurrency(discrepancy.difference)}`
      : `Faltante de ${formatCurrency(Math.abs(discrepancy.difference))}`;

  const statusClasses =
    discrepancy.status === 'cuadrado'
      ? 'bg-[#F0FDF4] border-[#BBF7D0] text-[#15803D]'
      : discrepancy.status === 'sobrante'
      ? 'bg-[#FFFBEB] border-[#FDE68A] text-[#B45309]'
      : 'bg-[#FEF2F2] border-[#FECACA] text-[#B91C1C]';

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="shift-close-title"
      className="fixed inset-0 z-50 bg-[#18181B]/50 flex items-center justify-center p-4"
    >
      <div className="bg-white border border-[#E5E2DC] rounded-xl w-full max-w-2xl max-h-[92dvh] overflow-y-auto shadow-xl">
        {/* Header */}
        <div className="px-4 sm:px-6 py-3.5 sm:py-4 border-b border-[#E5E2DC] flex items-center justify-between sticky top-0 bg-white z-10 gap-2">
          <div className="min-w-0">
            <h2
              id="shift-close-title"
              className="text-lg font-bold text-[#18181B] truncate"
            >
              {registerOpen
                ? `Cierre y arqueo · ${currentShift.shiftNumber}`
                : 'Estado de caja'}
            </h2>
            <p className="text-xs text-[#57534E] tabular-nums">
              {registerOpen
                ? `Caja abierta por ${currentShift.openedBy}`
                : 'Caja cerrada'}
              <span aria-hidden="true"> · </span>
              {summary.invoicesCount} ventas vigentes
              <span aria-hidden="true"> · </span>
              {formatChickenCount(summary.chickensSold)} vendidos
            </p>
          </div>
          <div className="flex items-center gap-1.5 shrink-0">
            <button
              type="button"
              onClick={() =>
                downloadCashClosingPdf({
                  shift: currentShift,
                  summary,
                  transactions,
                  config,
                  isPartial: true,
                })
              }
              title="Descargar Corte Parcial PDF (A4)"
              className="px-2.5 py-1.5 text-xs font-semibold text-[#15803D] bg-[#F0FDF4] hover:bg-[#DCFCE7] border border-[#BBF7D0] rounded-lg inline-flex items-center gap-1 cursor-pointer"
            >
              <Download className="w-3.5 h-3.5" />
              <span className="hidden sm:inline">PDF (X)</span>
            </button>
            <button
              type="button"
              onClick={() => {
                onClose();
                onGoToFullCaja();
              }}
              className="px-2.5 py-1.5 text-xs font-semibold text-[#C2410C] bg-[#FFF3EC] hover:bg-[#FFEDD5] rounded-lg cursor-pointer"
            >
              Caja completa
            </button>
            <button
              type="button"
              onClick={onClose}
              aria-label="Cerrar corte de caja"
              className="p-2 text-[#57534E] hover:text-[#18181B] rounded-lg hover:bg-[#F1EFEA] cursor-pointer"
            >
              <X className="w-5 h-5" />
            </button>
          </div>
        </div>

        <div className="p-4 sm:p-6 space-y-5 sm:space-y-6">
          {/* Payment Breakdown Grid */}
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5 sm:gap-3">
            <div className="bg-[#FAF9F7] border border-[#E5E2DC] rounded-lg p-3.5">
              <p className="text-xs text-[#57534E]">Efectivo</p>
              <p className="font-mono tabular-nums text-base font-bold text-[#18181B] mt-1">
                {formatCurrency(summary.cashSales)}
              </p>
            </div>
            <div className="bg-[#FAF9F7] border border-[#E5E2DC] rounded-lg p-3.5">
              <p className="text-xs text-[#57534E]">Tarjeta</p>
              <p className="font-mono tabular-nums text-base font-bold text-[#18181B] mt-1">
                {formatCurrency(summary.cardSales)}
              </p>
            </div>
            <div className="bg-[#FAF9F7] border border-[#E5E2DC] rounded-lg p-3.5">
              <p className="text-xs text-[#57534E]">Transferencia</p>
              <p className="font-mono tabular-nums text-base font-bold text-[#18181B] mt-1">
                {formatCurrency(summary.transferSales)}
              </p>
            </div>
            <div className="bg-[#1C1917] text-white rounded-lg p-3.5">
              <p className="text-xs text-[#D6D3CD]">Venta total</p>
              <p className="font-mono tabular-nums text-base font-bold mt-1">
                {formatCurrency(summary.grossSales)}
              </p>
            </div>
          </div>

          {/* Reconciliation Form or Closed Notice */}
          {!registerOpen ? (
            <div className="bg-[#FAF9F7] border border-[#E5E2DC] rounded-xl p-5 space-y-3 text-center">
              <div className="w-10 h-10 rounded-full bg-[#FEE2E2] text-[#B91C1C] flex items-center justify-center mx-auto">
                <Lock className="w-5 h-5" aria-hidden="true" />
              </div>
              <div>
                <p className="text-sm font-bold text-[#18181B]">
                  {savedNotice === 'closed'
                    ? 'Caja cerrada correctamente'
                    : 'La caja se encuentra cerrada'}
                </p>
                <p className="text-xs text-[#57534E] mt-1">
                  Para iniciar una nueva jornada, abre el turno desde Caja completa.
                </p>
              </div>
              <div className="flex flex-wrap items-center justify-center gap-2 pt-1">
                {lastSavedClosure && (
                  <button
                    type="button"
                    onClick={() => {
                      const shiftObj = closureToShift(lastSavedClosure, currentShift.openedBy);
                      const computed = computeShiftSummary(shiftObj, orders, purchases);
                      downloadCashClosingPdf({
                        shift: shiftObj,
                        summary: lastSavedClosure.closingSummary || computed.summary,
                        transactions: computed.transactions,
                        config,
                        isPartial: false,
                      });
                    }}
                    className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-[#15803D] bg-[#F0FDF4] hover:bg-[#DCFCE7] border border-[#BBF7D0] rounded-lg cursor-pointer"
                  >
                    <Download className="w-3.5 h-3.5" />
                    <span>Descargar Acta PDF</span>
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => {
                    onClose();
                    onGoToFullCaja();
                  }}
                  className="px-4 py-2 text-xs font-semibold text-white bg-[#F26B21] hover:bg-[#EA580C] rounded-lg cursor-pointer"
                >
                  Ir a Caja completa
                </button>
                <button
                  type="button"
                  onClick={onClose}
                  className="px-4 py-2 text-xs font-semibold text-[#57534E] bg-[#F1EFEA] hover:bg-[#E7E4DC] rounded-lg cursor-pointer"
                >
                  Cerrar ventana
                </button>
              </div>
            </div>
          ) : (
          <form onSubmit={handleSubmit} className="space-y-4">
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              <div>
                <label
                  htmlFor="shift-opening-float"
                  className="block text-xs font-semibold text-[#57534E] mb-1"
                >
                  Fondo inicial en caja
                </label>
                <input
                  id="shift-opening-float"
                  type="number"
                  step="5"
                  min="0"
                  value={floatInput}
                  onChange={(e) => setFloatInput(e.target.value)}
                  onBlur={handleFloatBlur}
                  readOnly={!onOpeningFloatChange}
                  aria-describedby={onOpeningFloatChange ? undefined : 'shift-opening-float-note'}
                  className="w-full px-3 py-2 text-sm font-mono tabular-nums bg-white border border-[#D6D3CD] rounded-lg text-[#18181B] focus:outline-none focus:border-[#C2410C] read-only:bg-[#FAF9F7] read-only:text-[#57534E]"
                />
                {!onOpeningFloatChange && (
                  <p id="shift-opening-float-note" className="mt-1 text-[11px] text-[#78716C]">
                    Se define al abrir el turno y no se puede editar aquí.
                  </p>
                )}
              </div>

              <div>
                <span className="block text-xs font-semibold text-[#57534E] mb-1">
                  Efectivo esperado
                </span>
                <div
                  data-testid="shift-expected-cash"
                  className="px-3 py-2 text-sm font-mono tabular-nums font-bold bg-[#FAF9F7] border border-[#E5E2DC] rounded-lg text-[#18181B]"
                >
                  {formatCurrency(summary.expectedCash)}
                </div>
              </div>

              <div>
                <label
                  htmlFor="shift-counted-cash"
                  className="block text-xs font-semibold text-[#57534E] mb-1"
                >
                  Efectivo contado *
                </label>
                <input
                  id="shift-counted-cash"
                  type="number"
                  step="0.01"
                  min="0"
                  value={countedInput}
                  onChange={(e) => {
                    setCountedInput(e.target.value);
                    setError('');
                    setSavedNotice(null);
                  }}
                  className="w-full px-3 py-2 text-sm font-mono tabular-nums font-semibold bg-white border border-[#D6D3CD] rounded-lg text-[#18181B] focus:outline-none focus:border-[#C2410C]"
                />
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label
                  htmlFor="shift-counted-transfer"
                  className="block text-xs font-semibold text-[#57534E] mb-1"
                >
                  Transferencias / Deuna! (esp. {formatCurrency(summary.expectedTransfer)})
                </label>
                <input
                  id="shift-counted-transfer"
                  type="number"
                  step="0.01"
                  min="0"
                  value={transferInput}
                  onChange={(e) => {
                    setTransferInput(e.target.value);
                    setError('');
                    setSavedNotice(null);
                  }}
                  className="w-full px-3 py-2 text-sm font-mono tabular-nums bg-white border border-[#D6D3CD] rounded-lg text-[#18181B] focus:outline-none focus:border-[#C2410C]"
                />
              </div>
              <div>
                <label
                  htmlFor="shift-counted-card"
                  className="block text-xs font-semibold text-[#57534E] mb-1"
                >
                  Tarjetas / Datafast (esp. {formatCurrency(summary.expectedCard)})
                </label>
                <input
                  id="shift-counted-card"
                  type="number"
                  step="0.01"
                  min="0"
                  value={cardInput}
                  onChange={(e) => {
                    setCardInput(e.target.value);
                    setError('');
                    setSavedNotice(null);
                  }}
                  className="w-full px-3 py-2 text-sm font-mono tabular-nums bg-white border border-[#D6D3CD] rounded-lg text-[#18181B] focus:outline-none focus:border-[#C2410C]"
                />
              </div>
            </div>

            <div>
              <label
                htmlFor="shift-close-notes"
                className="block text-xs font-semibold text-[#57534E] mb-1"
              >
                Observaciones {isAllSquare ? '(opcional)' : '*'}
              </label>
              <input
                id="shift-close-notes"
                type="text"
                value={notes}
                onChange={(e) => {
                  setNotes(e.target.value);
                  setError('');
                }}
                placeholder="Notas del arqueo"
                className="w-full px-3 py-2 text-sm bg-white border border-[#D6D3CD] rounded-lg text-[#18181B] focus:outline-none focus:border-[#C2410C]"
              />
            </div>

            {isValidCounted && (
              <div
                data-testid="shift-discrepancy-banner"
                className={`rounded-lg border px-4 py-3 flex items-center justify-between text-sm font-semibold ${statusClasses}`}
              >
                <span>Resultado del arqueo</span>
                <span className="font-mono tabular-nums">{statusText}</span>
              </div>
            )}

            {error && (
              <p role="alert" className="text-xs font-medium text-[#B91C1C]">
                {error}
              </p>
            )}

            {savedNotice === 'partial' && (
              <p
                role="status"
                className="text-xs font-semibold text-[#15803D] bg-[#F0FDF4] border border-[#BBF7D0] rounded-lg px-3.5 py-2.5"
              >
                Corte parcial (X) registrado. La caja continúa abierta.
              </p>
            )}

            <div className="flex flex-wrap items-center justify-end gap-2.5 pt-1">
              <button
                type="button"
                onClick={onClose}
                className="px-4 py-2 text-xs sm:text-sm font-semibold text-[#57534E] bg-[#F1EFEA] hover:bg-[#E7E4DC] rounded-lg transition-colors cursor-pointer"
              >
                Cancelar
              </button>
              <button
                type="button"
                disabled={submitting}
                onClick={() => void submitClosure(false)}
                className="px-4 py-2 text-xs sm:text-sm font-semibold text-[#18181B] bg-white border border-[#D6D3CD] hover:bg-[#F1EFEA] disabled:opacity-50 rounded-lg transition-colors cursor-pointer inline-flex items-center gap-1.5"
              >
                <Printer className="w-4 h-4" />
                <span>Corte parcial (X)</span>
              </button>
              <button
                type="submit"
                disabled={submitting}
                className="px-5 py-2 text-xs sm:text-sm font-semibold text-white bg-[#C2410C] hover:bg-[#9A3412] disabled:opacity-50 rounded-lg transition-colors cursor-pointer inline-flex items-center gap-1.5"
              >
                <Lock className="w-4 h-4" />
                <span>{submitting ? 'Cerrando…' : 'Cerrar caja'}</span>
              </button>
            </div>
          </form>
          )}

          {/* Past Shift Closures */}
          {shiftClosures.length > 0 && (
            <div className="pt-4 border-t border-[#E5E2DC] space-y-2.5">
              <h3 className="text-xs font-semibold text-[#57534E]">
                Cortes registrados ({shiftClosures.length})
              </h3>
              <div className="overflow-x-auto border border-[#E5E2DC] rounded-lg">
                <table className="w-full text-left text-xs border-collapse">
                  <thead>
                    <tr className="bg-[#FAF9F7] border-b border-[#E5E2DC] text-[#57534E]">
                      <th className="py-2 px-3">Turno</th>
                      <th className="py-2 px-3">Fecha y hora</th>
                      <th className="py-2 px-3 text-right">Venta total</th>
                      <th className="py-2 px-3 text-right">Contado</th>
                      <th className="py-2 px-3 text-right">Diferencia</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#F1EFEA]">
                    {closuresPagination.pageItems.map((sc) => {
                      const d = sc.totalDiscrepancy ?? sc.difference;
                      return (
                        <tr key={sc.id}>
                          <td className="py-2 px-3 font-mono font-bold text-[#18181B]">
                            {sc.shiftNumber || '—'}
                          </td>
                          <td className="py-2 px-3 tabular-nums text-[#57534E]">
                            {new Intl.DateTimeFormat('es-EC', {
                              dateStyle: 'short',
                              timeStyle: 'short',
                            }).format(new Date(sc.closedAt))}
                          </td>
                          <td className="py-2 px-3 text-right font-mono tabular-nums font-semibold text-[#18181B]">
                            {formatCurrency(sc.totalSales)}
                          </td>
                          <td className="py-2 px-3 text-right font-mono tabular-nums text-[#18181B]">
                            {formatCurrency(sc.countedCash)}
                          </td>
                          <td
                            className={`py-2 px-3 text-right font-mono tabular-nums font-semibold ${
                              Math.abs(d) < 0.01
                                ? 'text-[#15803D]'
                                : d > 0
                                ? 'text-[#B45309]'
                                : 'text-[#B91C1C]'
                            }`}
                          >
                            {Math.abs(d) < 0.01
                              ? 'Cuadrado'
                              : `${d > 0 ? '+' : ''}${formatCurrency(d)}`}
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
                <TablePagination
                  page={closuresPagination.page}
                  totalPages={closuresPagination.totalPages}
                  totalItems={closuresPagination.totalItems}
                  startIndex={closuresPagination.startIndex}
                  endIndex={closuresPagination.endIndex}
                  onPageChange={closuresPagination.setPage}
                  itemLabel="cortes"
                />
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
