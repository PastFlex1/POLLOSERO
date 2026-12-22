import { AlertTriangle, Bell, Calculator, Clock, Lock, Unlock, X } from 'lucide-react';
import { useEffect, useState } from 'react';
import { AppUser, CashShift, CashShiftSummary } from '../types/pos';
import { formatCurrency } from '../utils/posLogic';

interface OpenCashRequiredModalProps {
  open: boolean;
  defaultFloat: number;
  defaultOpenedBy: string;
  users?: AppUser[];
  registerName: string;
  actionDescription?: string;
  onConfirmOpen: (openingCash: number, openedBy: string) => Promise<boolean>;
  onGoToFullCaja: () => void;
  onClose: () => void;
}

export function OpenCashRequiredModal({
  open,
  defaultFloat,
  defaultOpenedBy,
  users = [],
  registerName,
  actionDescription,
  onConfirmOpen,
  onGoToFullCaja,
  onClose,
}: OpenCashRequiredModalProps) {
  const [amountStr, setAmountStr] = useState(String(defaultFloat || 0));
  const [openedBy, setOpenedBy] = useState(defaultOpenedBy);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (open) {
      setAmountStr(String(defaultFloat || 0));
      setOpenedBy(defaultOpenedBy);
      setError('');
      setBusy(false);
    }
  }, [open, defaultFloat, defaultOpenedBy]);

  useEffect(() => {
    if (!open) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !busy) onClose();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [open, busy, onClose]);

  if (!open) return null;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (busy) return;
    const parsed = parseFloat(amountStr);
    if (!Number.isFinite(parsed) || parsed < 0) {
      setError('Ingresa un fondo inicial válido ($0.00 o mayor).');
      return;
    }
    const cleanOpenedBy = openedBy.trim();
    if (!cleanOpenedBy) {
      setError('Ingresa el nombre de la persona que abre la caja.');
      return;
    }
    setBusy(true);
    setError('');
    try {
      const ok = await onConfirmOpen(parsed, cleanOpenedBy);
      if (!ok) setBusy(false);
    } catch {
      setBusy(false);
    }
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="open-cash-guard-title"
      className="fixed inset-0 z-50 bg-[#18181B]/55 flex items-center justify-center p-4"
    >
      <div className="bg-white border border-[#E5E7EB] rounded-2xl w-full max-w-md overflow-hidden shadow-xl">
        <div className="px-5 py-4 border-b border-[#E5E7EB] bg-[#FFFBEB] flex items-center justify-between gap-2">
          <div className="flex items-center gap-2.5 min-w-0">
            <div className="w-9 h-9 rounded-xl bg-[#FEF3C7] text-[#B45309] flex items-center justify-center shrink-0">
              <Lock className="w-4 h-4" aria-hidden="true" />
            </div>
            <div className="min-w-0">
              <h2 id="open-cash-guard-title" className="text-base font-bold text-[#18181B]">
                Caja cerrada · Abrir turno
              </h2>
              <p className="text-xs text-[#92400E] truncate">{registerName}</p>
            </div>
          </div>
          <button
            type="button"
            disabled={busy}
            onClick={onClose}
            aria-label="Cerrar aviso de caja"
            className="p-1.5 text-[#6B7280] hover:text-[#18181B] rounded-lg hover:bg-white/60 cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="p-5 space-y-4">
          <p className="text-xs text-[#4B5563] leading-relaxed">
            {actionDescription
              ? `${actionDescription} Primero abre el turno de caja para registrar correctamente tus ventas, efectivo y documentos SRI.`
              : 'No se pueden emitir Facturas, Notas de Venta ni Notas de Crédito con la caja cerrada. Abre tu turno primero.'}
          </p>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label
                htmlFor="guard-open-float"
                className="block text-xs font-semibold text-[#374151] mb-1"
              >
                Fondo inicial ($) *
              </label>
              <input
                id="guard-open-float"
                type="number"
                step="0.01"
                min="0"
                required
                autoFocus
                value={amountStr}
                onFocus={(e) => e.target.select()}
                onChange={(e) => {
                  setAmountStr(e.target.value);
                  setError('');
                }}
                className="w-full px-3 py-2 text-base font-mono font-bold bg-white border border-[#D1D5DB] rounded-xl focus:outline-none focus:border-[#F26B21]"
              />
            </div>

            <div>
              <label
                htmlFor="guard-open-person"
                className="block text-xs font-semibold text-[#374151] mb-1"
              >
                Persona que abre la caja *
              </label>
              <input
                id="guard-open-person"
                type="text"
                required
                list="guard-open-users"
                value={openedBy}
                onChange={(e) => {
                  setOpenedBy(e.target.value);
                  setError('');
                }}
                placeholder="Nombre del cajero / responsable"
                className="w-full px-3 py-2 text-sm font-semibold bg-white border border-[#D1D5DB] rounded-xl focus:outline-none focus:border-[#F26B21]"
              />
              {users.length > 0 && (
                <datalist id="guard-open-users">
                  {users
                    .filter((u) => u.active !== false)
                    .map((u) => (
                      <option key={u.id} value={u.name} />
                    ))}
                </datalist>
              )}
            </div>
          </div>

          {error && (
            <p role="alert" className="text-xs font-semibold text-[#B91C1C]">
              {error}
            </p>
          )}

          <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-[#F3F4F6]">
            <button
              type="button"
              disabled={busy}
              onClick={onGoToFullCaja}
              className="text-xs font-semibold text-[#4B5563] hover:text-[#18181B] underline cursor-pointer"
            >
              Ir a Caja Completa
            </button>
            <div className="flex items-center gap-2">
              <button
                type="button"
                disabled={busy}
                onClick={onClose}
                className="px-3.5 py-2 text-xs font-semibold text-[#4B5563] bg-[#F3F4F6] hover:bg-[#E5E7EB] rounded-xl cursor-pointer"
              >
                Cancelar
              </button>
              <button
                type="submit"
                disabled={busy}
                className="inline-flex items-center gap-1.5 px-4 py-2 text-xs sm:text-sm font-bold text-white bg-[#F26B21] hover:bg-[#EA580C] disabled:opacity-60 rounded-xl cursor-pointer"
              >
                <Unlock className="w-4 h-4" aria-hidden="true" />
                <span>{busy ? 'Abriendo...' : 'Abrir Caja y Continuar'}</span>
              </button>
            </div>
          </div>
        </form>
      </div>
    </div>
  );
}

interface CloseCashReminderModalProps {
  open: boolean;
  reason: 'previous_day' | 'closing_hour' | 'long_shift' | null;
  title: string;
  message: string;
  shift: CashShift;
  summary: CashShiftSummary;
  onCloseShiftNow: () => void;
  onSnooze: () => void;
  onDismissToday: () => void;
}

export function CloseCashReminderModal({
  open,
  reason,
  title,
  message,
  shift,
  summary,
  onCloseShiftNow,
  onSnooze,
  onDismissToday,
}: CloseCashReminderModalProps) {
  if (!open || !reason) return null;

  const isUrgent = reason === 'previous_day';
  const openedLabel = new Date(shift.openedAt).toLocaleString('es-EC', {
    day: '2-digit',
    month: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    hour12: false,
  });

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="close-cash-reminder-title"
      className="fixed inset-0 z-50 bg-[#18181B]/50 flex items-center justify-center p-4"
    >
      <div className="bg-white border border-[#E5E7EB] rounded-2xl w-full max-w-md overflow-hidden shadow-xl">
        <div
          className={`px-5 py-4 border-b flex items-center justify-between gap-2 ${
            isUrgent
              ? 'bg-[#FEF2F2] border-[#FECACA]'
              : 'bg-[#FFF7ED] border-[#FED7AA]'
          }`}
        >
          <div className="flex items-center gap-2.5 min-w-0">
            <div
              className={`w-9 h-9 rounded-xl flex items-center justify-center shrink-0 ${
                isUrgent
                  ? 'bg-[#FEE2E2] text-[#B91C1C]'
                  : 'bg-[#FFEDD5] text-[#C2410C]'
              }`}
            >
              {isUrgent ? (
                <AlertTriangle className="w-4 h-4" aria-hidden="true" />
              ) : (
                <Bell className="w-4 h-4" aria-hidden="true" />
              )}
            </div>
            <div className="min-w-0">
              <h2
                id="close-cash-reminder-title"
                className="text-base font-bold text-[#18181B]"
              >
                {title}
              </h2>
              <p className="text-xs text-[#6B7280]">
                Turno {shift.shiftNumber} · Abierta por <strong className="text-[#18181B]">{shift.openedBy}</strong> ({openedLabel})
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onSnooze}
            aria-label="Posponer recordatorio"
            className="p-1.5 text-[#6B7280] hover:text-[#18181B] rounded-lg hover:bg-white/60 cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="p-5 space-y-4">
          <p className="text-xs text-[#374151] leading-relaxed">{message}</p>

          <div className="grid grid-cols-2 gap-2.5 bg-[#F9FAFB] border border-[#E5E7EB] rounded-xl p-3 text-xs">
            <div>
              <span className="block text-[#6B7280]">Comprobantes emitidos</span>
              <span className="font-mono font-bold text-sm text-[#18181B]">
                {summary.invoicesCount} · {formatCurrency(summary.grossSales)}
              </span>
            </div>
            <div>
              <span className="block text-[#6B7280]">Efectivo esperado</span>
              <span className="font-mono font-bold text-sm text-[#15803D]">
                {formatCurrency(summary.expectedCash)}
              </span>
            </div>
          </div>

          <div className="flex flex-col gap-2 pt-1">
            <button
              type="button"
              onClick={onCloseShiftNow}
              className="w-full inline-flex items-center justify-center gap-2 py-2.5 px-4 text-xs sm:text-sm font-bold text-white bg-[#F26B21] hover:bg-[#EA580C] rounded-xl cursor-pointer"
            >
              <Calculator className="w-4 h-4" aria-hidden="true" />
              <span>Hacer Cierre de Caja Ahora</span>
            </button>

            <div className="grid grid-cols-2 gap-2">
              <button
                type="button"
                onClick={onSnooze}
                className="inline-flex items-center justify-center gap-1.5 py-2 px-3 text-xs font-semibold text-[#374151] bg-[#F3F4F6] hover:bg-[#E5E7EB] rounded-xl cursor-pointer"
              >
                <Clock className="w-3.5 h-3.5" aria-hidden="true" />
                <span>Recordar en 30 min</span>
              </button>
              <button
                type="button"
                onClick={onDismissToday}
                className="py-2 px-3 text-xs font-semibold text-[#6B7280] hover:text-[#18181B] bg-white border border-[#E5E7EB] hover:bg-[#F9FAFB] rounded-xl cursor-pointer"
              >
                No recordar hoy
              </button>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
