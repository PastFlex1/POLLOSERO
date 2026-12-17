import { X } from 'lucide-react';
import { useEffect, useState } from 'react';
import { Order, ShiftClosure } from '../types/pos';
import {
  calculateCashDiscrepancy,
  calculateShiftSummary,
  formatChickenCount,
  formatCurrency,
} from '../utils/posLogic';

interface ShiftCloseModalProps {
  open: boolean;
  orders: Order[];
  openingFloat: number;
  shiftClosures: ShiftClosure[];
  onOpeningFloatChange: (val: number) => void;
  onRegisterClosure: (countedCash: number) => void;
  onClose: () => void;
}

export function ShiftCloseModal({
  open,
  orders,
  openingFloat,
  shiftClosures,
  onOpeningFloatChange,
  onRegisterClosure,
  onClose,
}: ShiftCloseModalProps) {
  const summary = calculateShiftSummary(orders, openingFloat);
  const [floatInput, setFloatInput] = useState(String(openingFloat));
  const [countedInput, setCountedInput] = useState('');
  const [error, setError] = useState('');
  const [savedNotice, setSavedNotice] = useState(false);

  useEffect(() => {
    if (open) {
      setFloatInput(String(openingFloat));
      setCountedInput(summary.expectedCash.toFixed(2));
      setError('');
      setSavedNotice(false);
    }
  }, [open, openingFloat, summary.expectedCash]);

  if (!open) return null;

  const parsedCounted = parseFloat(countedInput);
  const isValidCounted = Number.isFinite(parsedCounted) && parsedCounted >= 0;
  const discrepancy = calculateCashDiscrepancy(
    summary.expectedCash,
    isValidCounted ? parsedCounted : 0
  );

  const handleFloatBlur = () => {
    const parsed = parseFloat(floatInput);
    if (Number.isFinite(parsed) && parsed >= 0) {
      onOpeningFloatChange(parsed);
    } else {
      setFloatInput(String(openingFloat));
    }
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!isValidCounted) {
      setError('Ingresa el monto de efectivo contado en caja.');
      return;
    }
    setError('');
    onRegisterClosure(parsedCounted);
    setSavedNotice(true);
  };

  const statusText =
    discrepancy.status === 'cuadrado'
      ? 'Caja cuadrada'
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
        <div className="px-4 sm:px-6 py-3.5 sm:py-4 border-b border-[#E5E2DC] flex items-center justify-between sticky top-0 bg-white z-10">
          <div>
            <h2
              id="shift-close-title"
              className="text-lg font-bold text-[#18181B]"
            >
              Corte de caja del turno
            </h2>
            <p className="text-xs text-[#57534E] tabular-nums">
              {summary.completedCount} ventas vigentes
              <span aria-hidden="true"> · </span>
              {formatChickenCount(summary.totalChickensSold)} vendidos
              {summary.cancelledCount > 0 && (
                <>
                  <span aria-hidden="true"> · </span>
                  {summary.cancelledCount} canceladas
                </>
              )}
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Cerrar corte de caja"
            className="p-2 text-[#57534E] hover:text-[#18181B] rounded-lg hover:bg-[#F1EFEA] cursor-pointer"
          >
            <X className="w-5 h-5" />
          </button>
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
                {formatCurrency(summary.totalSales)}
              </p>
            </div>
          </div>

          {/* Reconciliation Form */}
          <form onSubmit={handleSubmit} className="space-y-4">
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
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
                  step="10"
                  min="0"
                  value={floatInput}
                  onChange={(e) => setFloatInput(e.target.value)}
                  onBlur={handleFloatBlur}
                  className="w-full px-3 py-2 text-sm font-mono tabular-nums bg-white border border-[#D6D3CD] rounded-lg text-[#18181B] focus:outline-none focus:border-[#C2410C]"
                />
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
                  step="0.50"
                  min="0"
                  value={countedInput}
                  onChange={(e) => {
                    setCountedInput(e.target.value);
                    setError('');
                    setSavedNotice(false);
                  }}
                  className="w-full px-3 py-2 text-sm font-mono tabular-nums font-semibold bg-white border border-[#D6D3CD] rounded-lg text-[#18181B] focus:outline-none focus:border-[#C2410C]"
                />
              </div>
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

            {savedNotice && (
              <p
                role="status"
                className="text-xs font-semibold text-[#15803D] bg-[#F0FDF4] border border-[#BBF7D0] rounded-lg px-3.5 py-2.5"
              >
                Corte de caja registrado correctamente en el historial de turnos.
              </p>
            )}

            <div className="flex items-center justify-end gap-3 pt-1">
              <button
                type="button"
                onClick={onClose}
                className="px-4 py-2 text-sm font-semibold text-[#57534E] bg-[#F1EFEA] hover:bg-[#E7E4DC] rounded-lg transition-colors cursor-pointer"
              >
                Cerrar
              </button>
              <button
                type="submit"
                className="px-5 py-2 text-sm font-semibold text-white bg-[#C2410C] hover:bg-[#9A3412] rounded-lg transition-colors cursor-pointer"
              >
                Registrar corte
              </button>
            </div>
          </form>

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
                      <th className="py-2 px-3">Fecha y hora</th>
                      <th className="py-2 px-3 text-right">Venta total</th>
                      <th className="py-2 px-3 text-right">Contado</th>
                      <th className="py-2 px-3 text-right">Diferencia</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#F1EFEA]">
                    {shiftClosures.map((sc) => (
                      <tr key={sc.id}>
                        <td className="py-2 px-3 tabular-nums text-[#57534E]">
                          {new Intl.DateTimeFormat('es-MX', {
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
                            sc.status === 'cuadrado'
                              ? 'text-[#15803D]'
                              : sc.status === 'sobrante'
                              ? 'text-[#B45309]'
                              : 'text-[#B91C1C]'
                          }`}
                        >
                          {sc.status === 'cuadrado'
                            ? 'Cuadrado'
                            : `${sc.difference > 0 ? '+' : ''}${formatCurrency(
                                sc.difference
                              )}`}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
