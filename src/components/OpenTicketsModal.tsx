import { Clock, FolderOpen, PauseCircle, Trash2, X } from 'lucide-react';
import { useState } from 'react';
import { CartItem, HeldTicket } from '../types/pos';
import {
  calculateCartTotals,
  formatCurrency,
  formatServiceLabel,
} from '../utils/posLogic';

interface OpenTicketsModalProps {
  open: boolean;
  heldTickets: HeldTicket[];
  currentCart: CartItem[];
  currentLabel: string;
  onParkCurrent: (customLabel: string) => void;
  onResumeTicket: (ticketId: string) => void;
  onDeleteTicket: (ticketId: string) => void;
  onClose: () => void;
}

export function OpenTicketsModal({
  open,
  heldTickets,
  currentCart,
  currentLabel,
  onParkCurrent,
  onResumeTicket,
  onDeleteTicket,
  onClose,
}: OpenTicketsModalProps) {
  const [labelInput, setLabelInput] = useState('');

  if (!open) return null;

  const handleParkSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (currentCart.length === 0) return;
    onParkCurrent(labelInput.trim() || currentLabel);
    setLabelInput('');
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="open-tickets-title"
      className="fixed inset-0 z-50 bg-[#18181B]/50 flex items-center justify-center p-4"
    >
      <div className="bg-white border border-[#E5E7EB] rounded-2xl w-full max-w-lg max-h-[92dvh] flex flex-col overflow-hidden shadow-xl">
        {/* Header */}
        <div className="px-4 sm:px-6 py-3.5 sm:py-4 border-b border-[#E5E7EB] flex items-center justify-between gap-2 shrink-0">
          <div>
            <h2
              id="open-tickets-title"
              className="text-lg font-bold text-[#18181B]"
            >
              Tickets abiertos
            </h2>
            <p className="text-xs text-[#6B7280]">
              Guarda cuentas en espera para atender a otro cliente y retómalas cuando gustes.
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Cerrar tickets abiertos"
            className="p-2 text-[#6B7280] hover:text-[#18181B] rounded-lg hover:bg-[#F3F4F6] cursor-pointer"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="p-4 sm:p-6 space-y-5 flex-1 min-h-0 overflow-y-auto">
          {/* Park Current Ticket */}
          {currentCart.length > 0 && (
            <form
              onSubmit={handleParkSubmit}
              className="bg-[#FFF7ED] border border-[#FDBA74] rounded-xl p-3.5 sm:p-4 space-y-3"
            >
              <div className="flex items-center gap-2 text-sm font-semibold text-[#9A3412]">
                <PauseCircle className="w-4 h-4 shrink-0" aria-hidden="true" />
                <span>Guardar ticket actual en espera</span>
              </div>
              <div className="flex flex-col sm:flex-row sm:items-center gap-2">
                <label htmlFor="park-ticket-label" className="sr-only">
                  Referencia del ticket en espera
                </label>
                <input
                  id="park-ticket-label"
                  type="text"
                  value={labelInput}
                  onChange={(e) => setLabelInput(e.target.value)}
                  placeholder={`Ej. ${currentLabel}`}
                  className="flex-1 px-3 py-2 text-sm bg-white border border-[#FDBA74] rounded-lg text-[#18181B] placeholder:text-[#9CA3AF] focus:outline-none focus:border-[#F26B21]"
                />
                <button
                  type="submit"
                  className="px-4 py-2 text-sm font-semibold text-white bg-[#F26B21] hover:bg-[#EA580C] rounded-lg transition-colors whitespace-nowrap cursor-pointer"
                >
                  Dejar abierto
                </button>
              </div>
            </form>
          )}

          {/* List of Open Tickets */}
          {heldTickets.length === 0 ? (
            <div className="py-8 text-center">
              <div className="w-11 h-11 rounded-xl bg-[#F3F4F6] text-[#9CA3AF] flex items-center justify-center mx-auto">
                <FolderOpen className="w-5 h-5" aria-hidden="true" />
              </div>
              <p className="text-sm font-semibold text-[#18181B] mt-3">
                No hay tickets abiertos
              </p>
              <p className="text-xs text-[#6B7280] mt-1">
                Agrega productos al ticket actual y guárdalo aquí para dejarlo en espera.
              </p>
            </div>
          ) : (
            <div className="space-y-3">
              {heldTickets.map((ticket) => {
                const totals = calculateCartTotals(
                  ticket.items,
                  ticket.discountPercent
                );
                const timeStr = new Intl.DateTimeFormat('es-MX', {
                  hour: '2-digit',
                  minute: '2-digit',
                }).format(new Date(ticket.createdAt));

                return (
                  <div
                    key={ticket.id}
                    className="border border-[#E5E7EB] rounded-xl p-3.5 sm:p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3 sm:gap-4 hover:border-[#F26B21]/60 transition-colors"
                  >
                    <div className="min-w-0">
                      <p className="text-sm font-bold text-[#18181B] truncate">
                        {ticket.label}
                      </p>
                      <p className="text-xs text-[#6B7280] mt-0.5 flex items-center gap-1.5">
                        <span>{formatServiceLabel(ticket)}</span>
                        <span aria-hidden="true">·</span>
                        <span className="tabular-nums">
                          {totals.totalItems} art.
                        </span>
                        <span aria-hidden="true">·</span>
                        <Clock className="w-3 h-3" aria-hidden="true" />
                        <span className="tabular-nums">{timeStr}</span>
                      </p>
                      <p className="font-mono tabular-nums text-sm font-bold text-[#EA580C] mt-1">
                        {formatCurrency(totals.total)}
                      </p>
                    </div>

                    <div className="flex items-center gap-2 shrink-0">
                      <button
                        type="button"
                        onClick={() => onResumeTicket(ticket.id)}
                        aria-label={`Retomar ticket ${ticket.label}`}
                        className="px-3.5 py-2 text-xs font-semibold text-white bg-[#1C1917] hover:bg-[#292524] rounded-lg transition-colors cursor-pointer"
                      >
                        Retomar
                      </button>
                      <button
                        type="button"
                        onClick={() => onDeleteTicket(ticket.id)}
                        aria-label={`Descartar ticket ${ticket.label}`}
                        className="p-2 text-[#6B7280] hover:text-[#B91C1C] hover:bg-[#FEF2F2] rounded-lg transition-colors cursor-pointer"
                      >
                        <Trash2 className="w-4 h-4" />
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
