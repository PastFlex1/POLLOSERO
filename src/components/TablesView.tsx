import {
  CheckCircle2,
  Clock,
  Layers,
  Pencil,
  Plus,
  Printer,
  ReceiptText,
  ShoppingCart,
  Split,
  Trash2,
  Users,
  UtensilsCrossed,
  X,
} from 'lucide-react';
import { useEffect, useMemo, useState } from 'react';
import { HeldTicket, Promotion, RestaurantTable } from '../types/pos';
import {
  calculateCartPromotions,
  calculateCartTotals,
  formatCurrency,
} from '../utils/posLogic';

interface TablesViewProps {
  tables: RestaurantTable[];
  heldTickets: HeldTicket[];
  promotions: Promotion[];
  onCreateTable: (data: { number: number; name: string; capacity?: number }) => void;
  onCreateBatchTables: (from: number, to: number, capacity?: number) => void;
  onUpdateTable: (id: string, patch: { number: number; name: string; capacity?: number }) => void;
  onDeleteTable: (id: string) => void;
  onOccupyTable: (id: string, note?: string) => void;
  onFreeTable: (id: string) => void;
  onOpenTableInPos: (table: RestaurantTable) => void;
  onCheckoutTable: (table: RestaurantTable) => void;
  onSplitTable?: (table: RestaurantTable) => void;
  onPrintTable: (table: RestaurantTable) => void;
}

function formatOccupiedSince(iso?: string): string {
  if (!iso) return 'Ocupada';
  const start = new Date(iso).getTime();
  if (Number.isNaN(start)) return 'Ocupada';
  const mins = Math.max(0, Math.floor((Date.now() - start) / 60_000));
  const timeStr = new Date(iso).toLocaleTimeString('es-EC', {
    hour: '2-digit',
    minute: '2-digit',
    hour12: false,
  });
  if (mins < 60) return `Desde ${timeStr} (${mins} min)`;
  const h = Math.floor(mins / 60);
  const m = mins % 60;
  return `Desde ${timeStr} (${h}h ${m}m)`;
}

export function TablesView({
  tables,
  heldTickets,
  promotions,
  onCreateTable,
  onCreateBatchTables,
  onUpdateTable,
  onDeleteTable,
  onOccupyTable,
  onFreeTable,
  onOpenTableInPos,
  onCheckoutTable,
  onSplitTable,
  onPrintTable,
}: TablesViewProps) {
  const [filter, setFilter] = useState<'all' | 'libre' | 'ocupada'>('all');
  const [formOpen, setFormOpen] = useState(false);
  const [editingTable, setEditingTable] = useState<RestaurantTable | null>(null);
  const [formNumber, setFormNumber] = useState('1');
  const [formName, setFormName] = useState('');
  const [formCapacity, setFormCapacity] = useState('4');
  const [formError, setFormError] = useState('');

  const [batchOpen, setBatchOpen] = useState(false);
  const [batchFrom, setBatchFrom] = useState('1');
  const [batchTo, setBatchTo] = useState('8');
  const [batchCapacity, setBatchCapacity] = useState('4');
  const [batchError, setBatchError] = useState('');

  const [confirmFreeId, setConfirmFreeId] = useState<string | null>(null);
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);

  const sortedTables = useMemo(
    () => [...tables].sort((a, b) => a.number - b.number),
    [tables]
  );

  const freeCount = sortedTables.filter((t) => t.status === 'libre').length;
  const occupiedCount = sortedTables.filter((t) => t.status === 'ocupada').length;

  const visibleTables = useMemo(() => {
    if (filter === 'libre') return sortedTables.filter((t) => t.status === 'libre');
    if (filter === 'ocupada') return sortedTables.filter((t) => t.status === 'ocupada');
    return sortedTables;
  }, [sortedTables, filter]);

  const ticketByTableNumber = useMemo(() => {
    const map = new Map<number, HeldTicket>();
    for (const tk of heldTickets) {
      if (tk.serviceType === 'mesa' && tk.tableNumber && !map.has(tk.tableNumber)) {
        map.set(tk.tableNumber, tk);
      }
    }
    return map;
  }, [heldTickets]);

  const nextAvailableNumber = useMemo(() => {
    const used = new Set(sortedTables.map((t) => t.number));
    let n = 1;
    while (used.has(n)) n++;
    return n;
  }, [sortedTables]);

  useEffect(() => {
    if (!formOpen && !batchOpen) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setFormOpen(false);
        setBatchOpen(false);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [formOpen, batchOpen]);

  const openCreateModal = () => {
    setEditingTable(null);
    setFormNumber(String(nextAvailableNumber));
    setFormName('');
    setFormCapacity('4');
    setFormError('');
    setFormOpen(true);
  };

  const openEditModal = (t: RestaurantTable) => {
    setEditingTable(t);
    setFormNumber(String(t.number));
    setFormName(t.name);
    setFormCapacity(t.capacity ? String(t.capacity) : '');
    setFormError('');
    setFormOpen(true);
  };

  const openBatchModal = () => {
    const start = nextAvailableNumber;
    setBatchFrom(String(start));
    setBatchTo(String(start + 7));
    setBatchCapacity('4');
    setBatchError('');
    setBatchOpen(true);
  };

  const handleSubmitTable = (e: React.FormEvent) => {
    e.preventDefault();
    const num = Math.floor(Number(formNumber));
    if (!Number.isFinite(num) || num < 1 || num > 999) {
      setFormError('Ingresa un número de mesa válido (1 a 999).');
      return;
    }
    const duplicate = tables.some(
      (t) => t.number === num && t.id !== editingTable?.id
    );
    if (duplicate) {
      setFormError(`Ya existe la Mesa ${num}. Elige otro número.`);
      return;
    }
    const cap = Number(formCapacity);
    const cleanCapacity =
      Number.isFinite(cap) && cap >= 1 ? Math.floor(cap) : undefined;
    const cleanName = formName.trim() || `Mesa ${num}`;

    if (editingTable) {
      onUpdateTable(editingTable.id, {
        number: num,
        name: cleanName,
        capacity: cleanCapacity,
      });
    } else {
      onCreateTable({
        number: num,
        name: cleanName,
        capacity: cleanCapacity,
      });
    }
    setFormOpen(false);
  };

  const handleSubmitBatch = (e: React.FormEvent) => {
    e.preventDefault();
    const from = Math.floor(Number(batchFrom));
    const to = Math.floor(Number(batchTo));
    if (!Number.isFinite(from) || !Number.isFinite(to) || from < 1 || to < from) {
      setBatchError('El rango "Hasta" debe ser mayor o igual que "Desde".');
      return;
    }
    if (to - from + 1 > 50) {
      setBatchError('Puedes crear máximo 50 mesas por lote.');
      return;
    }
    const cap = Number(batchCapacity);
    const cleanCapacity =
      Number.isFinite(cap) && cap >= 1 ? Math.floor(cap) : undefined;
    onCreateBatchTables(from, to, cleanCapacity);
    setBatchOpen(false);
  };

  return (
    <main className="max-w-[1440px] mx-auto px-4 sm:px-6 py-6 space-y-5">
      {/* Header + Actions */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="font-display text-2xl font-bold tracking-tight text-[#18181B]">
            Mesas del Local
          </h1>
          <p className="text-sm text-[#6B7280] mt-0.5">
            Crea tus mesas, márcalas como ocupadas al llegar los clientes y cóbralas al desocupar.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2 shrink-0">
          <button
            type="button"
            onClick={openBatchModal}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-bold text-[#374151] bg-white border border-[#D1D5DB] hover:bg-[#F3F4F6] rounded-xl transition-colors cursor-pointer"
          >
            <Layers className="w-4 h-4 text-[#6B7280]" aria-hidden="true" />
            <span>Crear varias</span>
          </button>
          <button
            type="button"
            onClick={openCreateModal}
            className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-bold text-white bg-[#F26B21] hover:bg-[#EA580C] rounded-xl transition-colors cursor-pointer shadow-xs"
          >
            <Plus className="w-4 h-4" aria-hidden="true" />
            <span>Nueva Mesa</span>
          </button>
        </div>
      </div>

      {/* Summary & Filters */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="inline-flex items-center gap-1 p-1 bg-white border border-[#E5E7EB] rounded-xl">
          {(
            [
              { id: 'all', label: `Todas (${sortedTables.length})` },
              { id: 'libre', label: `Libres (${freeCount})` },
              { id: 'ocupada', label: `Ocupadas (${occupiedCount})` },
            ] as const
          ).map((tab) => {
            const active = filter === tab.id;
            return (
              <button
                key={tab.id}
                type="button"
                onClick={() => setFilter(tab.id)}
                className={`px-3 py-1.5 text-xs font-bold rounded-lg transition-colors cursor-pointer ${
                  active
                    ? 'bg-[#FFF3EC] text-[#C2410C] border border-[#FED7AA]'
                    : 'text-[#6B7280] hover:text-[#18181B]'
                }`}
              >
                {tab.label}
              </button>
            );
          })}
        </div>

        <div className="flex items-center gap-3 text-xs font-semibold text-[#6B7280]">
          <span className="inline-flex items-center gap-1.5">
            <span className="w-2.5 h-2.5 rounded-full bg-[#16A34A]" aria-hidden="true" />
            Libre
          </span>
          <span className="inline-flex items-center gap-1.5">
            <span className="w-2.5 h-2.5 rounded-full bg-[#F26B21]" aria-hidden="true" />
            Ocupada
          </span>
        </div>
      </div>

      {/* Tables Grid */}
      {sortedTables.length === 0 ? (
        <div className="bg-white border border-[#E5E7EB] rounded-2xl p-10 text-center space-y-4">
          <div className="w-12 h-12 rounded-2xl bg-[#FFF3EC] text-[#F26B21] flex items-center justify-center mx-auto">
            <UtensilsCrossed className="w-6 h-6" aria-hidden="true" />
          </div>
          <div className="max-w-md mx-auto space-y-1">
            <p className="text-base font-bold text-[#18181B]">
              Aún no hay mesas creadas
            </p>
            <p className="text-xs text-[#6B7280]">
              Crea tus mesas individuales o genera varias de golpe (ej. Mesa 1 a Mesa 8) para controlar cuando se ocupan y cobrarlas al salir.
            </p>
          </div>
          <div className="flex flex-wrap items-center justify-center gap-2.5 pt-1">
            <button
              type="button"
              onClick={openCreateModal}
              className="inline-flex items-center gap-1.5 px-4 py-2.5 text-xs font-bold text-white bg-[#F26B21] hover:bg-[#EA580C] rounded-xl cursor-pointer"
            >
              <Plus className="w-4 h-4" />
              <span>Crear primera mesa</span>
            </button>
            <button
              type="button"
              onClick={openBatchModal}
              className="inline-flex items-center gap-1.5 px-4 py-2.5 text-xs font-bold text-[#374151] bg-[#F3F4F6] hover:bg-[#E5E7EB] rounded-xl cursor-pointer"
            >
              <Layers className="w-4 h-4" />
              <span>Crear varias mesas</span>
            </button>
          </div>
        </div>
      ) : visibleTables.length === 0 ? (
        <div className="bg-white border border-[#E5E7EB] rounded-2xl p-8 text-center">
          <p className="text-sm font-semibold text-[#18181B]">
            No hay mesas {filter === 'libre' ? 'libres' : 'ocupadas'} en este momento.
          </p>
        </div>
      ) : (
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-4">
          {visibleTables.map((table) => {
            const isOccupied = table.status === 'ocupada';
            const ticket = ticketByTableNumber.get(table.number);
            const hasTicketItems = Boolean(ticket && ticket.items.length > 0);
            const promo = ticket
              ? calculateCartPromotions(ticket.items, promotions)
              : null;
            const totals = ticket
              ? calculateCartTotals(
                  ticket.items,
                  ticket.discountPercent,
                  promo?.totalPromoDiscount ?? 0
                )
              : null;

            return (
              <div
                key={table.id}
                className={`rounded-2xl border p-4 flex flex-col justify-between gap-3.5 transition-all shadow-2xs ${
                  isOccupied
                    ? 'bg-[#FFFBF7] border-[#FDBA74] ring-1 ring-[#FDBA74]/50'
                    : 'bg-white border-[#E5E7EB]'
                }`}
              >
                {/* Card Top */}
                <div className="space-y-2.5">
                  <div className="flex items-start justify-between gap-2">
                    <div className="flex items-center gap-2.5 min-w-0">
                      <div
                        className={`w-10 h-10 rounded-xl font-mono font-extrabold text-sm flex items-center justify-center shrink-0 ${
                          isOccupied
                            ? 'bg-[#F26B21] text-white'
                            : 'bg-[#F0FDF4] text-[#15803D] border border-[#BBF7D0]'
                        }`}
                      >
                        M{table.number}
                      </div>
                      <div className="min-w-0">
                        <h2 className="text-sm font-bold text-[#18181B] truncate">
                          {table.name || `Mesa ${table.number}`}
                        </h2>
                        <div className="flex flex-wrap items-center gap-2 text-[11px] text-[#6B7280]">
                          {table.capacity && (
                            <span className="inline-flex items-center gap-1">
                              <Users className="w-3 h-3" aria-hidden="true" />
                              {table.capacity} pers.
                            </span>
                          )}
                          {isOccupied && (
                            <span className="inline-flex items-center gap-1 text-[#C2410C] font-semibold">
                              <Clock className="w-3 h-3" aria-hidden="true" />
                              {formatOccupiedSince(table.occupiedAt)}
                            </span>
                          )}
                        </div>
                      </div>
                    </div>

                    <span
                      className={`px-2 py-0.5 rounded-full text-[10px] font-extrabold uppercase tracking-wide shrink-0 ${
                        isOccupied
                          ? 'bg-[#FFEDD5] text-[#C2410C] border border-[#FDBA74]'
                          : 'bg-[#DCFCE7] text-[#15803D] border border-[#BBF7D0]'
                      }`}
                    >
                      {isOccupied ? 'Ocupada' : 'Libre'}
                    </span>
                  </div>

                  {/* Ticket Preview inside Occupied Table */}
                  {isOccupied && (
                    <div className="rounded-xl bg-white border border-[#FED7AA] p-2.5 space-y-1.5">
                      {hasTicketItems && ticket && totals ? (
                        <>
                          <div className="flex items-center justify-between gap-2 text-xs">
                            <span className="font-semibold text-[#374151] truncate">
                              {ticket.customerName &&
                              ticket.customerName !== 'CONSUMIDOR FINAL'
                                ? ticket.customerName
                                : `${totals.totalItems} artículo(s)`}
                            </span>
                            <span className="font-mono font-extrabold text-sm text-[#18181B] tabular-nums shrink-0">
                              {formatCurrency(totals.total)}
                            </span>
                          </div>
                          <ul className="space-y-0.5 text-[11px] text-[#4B5563]">
                            {ticket.items.slice(0, 3).map((item) => (
                              <li
                                key={item.cartItemId}
                                className="flex justify-between gap-2"
                              >
                                <span className="truncate">
                                  {item.quantity}x {item.name}
                                  {item.variant ? ` (${item.variant})` : ''}
                                </span>
                                <span className="font-mono tabular-nums shrink-0">
                                  {formatCurrency(item.unitPrice * item.quantity)}
                                </span>
                              </li>
                            ))}
                            {ticket.items.length > 3 && (
                              <li className="text-[10px] font-semibold text-[#C2410C]">
                                + {ticket.items.length - 3} producto(s) más...
                              </li>
                            )}
                          </ul>
                        </>
                      ) : (
                        <p className="text-[11px] text-[#6B7280]">
                          Mesa ocupada sin pedido cargado en caja todavía.
                        </p>
                      )}
                    </div>
                  )}
                </div>

                {/* Card Footer Actions */}
                <div className="space-y-2 pt-1 border-t border-[#F3F4F6]">
                  {isOccupied ? (
                    <>
                      <button
                        type="button"
                        onClick={() => onCheckoutTable(table)}
                        className="w-full inline-flex items-center justify-center gap-1.5 py-2 px-3 text-xs font-bold text-white bg-[#F26B21] hover:bg-[#EA580C] rounded-xl transition-colors cursor-pointer"
                      >
                        <ReceiptText className="w-3.5 h-3.5" aria-hidden="true" />
                        <span>
                          {hasTicketItems ? 'Cobrar y Desocupar' : 'Cobrar Mesa en POS'}
                        </span>
                      </button>

                      <div className="flex items-center gap-1.5">
                        <button
                          type="button"
                          onClick={() => onOpenTableInPos(table)}
                          className="flex-1 inline-flex items-center justify-center gap-1.5 py-1.5 px-2.5 text-xs font-semibold text-[#18181B] bg-white border border-[#D1D5DB] hover:bg-[#F3F4F6] rounded-lg transition-colors cursor-pointer"
                        >
                          <ShoppingCart className="w-3.5 h-3.5 text-[#6B7280]" aria-hidden="true" />
                          <span>{hasTicketItems ? 'Agregar' : 'Tomar pedido'}</span>
                        </button>

                        {hasTicketItems && (
                          <button
                            type="button"
                            onClick={() => onPrintTable(table)}
                            title="Imprimir comanda o pre-cuenta"
                            aria-label={`Imprimir comanda de ${table.name}`}
                            className="inline-flex items-center justify-center py-1.5 px-2 text-[#18181B] bg-white border border-[#D1D5DB] hover:bg-[#F3F4F6] rounded-lg transition-colors cursor-pointer shrink-0"
                          >
                            <Printer className="w-3.5 h-3.5" aria-hidden="true" />
                          </button>
                        )}

                        {hasTicketItems && onSplitTable && (
                          <button
                            type="button"
                            onClick={() => onSplitTable(table)}
                            title="Dividir cuenta por productos (cuentas separadas)"
                            className="inline-flex items-center justify-center gap-1 py-1.5 px-2.5 text-xs font-bold text-[#C2410C] bg-[#FFF3EC] hover:bg-[#FFEDD5] border border-[#FED7AA] rounded-lg transition-colors cursor-pointer shrink-0"
                          >
                            <Split className="w-3.5 h-3.5" aria-hidden="true" />
                            <span>Dividir</span>
                          </button>
                        )}

                        {confirmFreeId === table.id ? (
                          <button
                            type="button"
                            onClick={() => {
                              onFreeTable(table.id);
                              setConfirmFreeId(null);
                            }}
                            className="px-2.5 py-1.5 text-[11px] font-bold text-white bg-[#B91C1C] hover:bg-[#991B1B] rounded-lg cursor-pointer shrink-0"
                          >
                            Confirmar
                          </button>
                        ) : (
                          <button
                            type="button"
                            onClick={() => {
                              if (hasTicketItems) {
                                setConfirmFreeId(table.id);
                              } else {
                                onFreeTable(table.id);
                              }
                            }}
                            title="Desocupar mesa sin cobrar"
                            className="px-2.5 py-1.5 text-[11px] font-semibold text-[#6B7280] hover:text-[#B91C1C] bg-white border border-[#E5E7EB] hover:border-[#FCA5A5] rounded-lg transition-colors cursor-pointer shrink-0"
                          >
                            Liberar
                          </button>
                        )}
                      </div>
                    </>
                  ) : (
                    <div className="flex items-center gap-1.5">
                      <button
                        type="button"
                        onClick={() => onOpenTableInPos(table)}
                        className="flex-1 inline-flex items-center justify-center gap-1.5 py-2 px-2.5 text-xs font-bold text-white bg-[#1C1917] hover:bg-[#292524] rounded-xl transition-colors cursor-pointer"
                      >
                        <ShoppingCart className="w-3.5 h-3.5" aria-hidden="true" />
                        <span>Tomar pedido</span>
                      </button>

                      <button
                        type="button"
                        onClick={() => onOccupyTable(table.id)}
                        title="Marcar mesa como ocupada"
                        className="inline-flex items-center justify-center gap-1 py-2 px-2.5 text-xs font-bold text-[#C2410C] bg-[#FFF3EC] hover:bg-[#FFEDD5] border border-[#FDBA74] rounded-xl transition-colors cursor-pointer shrink-0"
                      >
                        <CheckCircle2 className="w-3.5 h-3.5" aria-hidden="true" />
                        <span>Ocupar</span>
                      </button>

                      <button
                        type="button"
                        onClick={() => openEditModal(table)}
                        aria-label={`Editar ${table.name}`}
                        className="p-2 text-[#6B7280] hover:text-[#18181B] bg-[#F3F4F6] hover:bg-[#E5E7EB] rounded-xl transition-colors cursor-pointer shrink-0"
                      >
                        <Pencil className="w-3.5 h-3.5" />
                      </button>

                      {confirmDeleteId === table.id ? (
                        <button
                          type="button"
                          onClick={() => {
                            onDeleteTable(table.id);
                            setConfirmDeleteId(null);
                          }}
                          className="px-2 py-1.5 text-[11px] font-bold text-white bg-[#B91C1C] hover:bg-[#991B1B] rounded-xl cursor-pointer shrink-0"
                        >
                          Borrar
                        </button>
                      ) : (
                        <button
                          type="button"
                          onClick={() => setConfirmDeleteId(table.id)}
                          aria-label={`Eliminar ${table.name}`}
                          className="p-2 text-[#9CA3AF] hover:text-[#B91C1C] bg-[#F3F4F6] hover:bg-[#FEE2E2] rounded-xl transition-colors cursor-pointer shrink-0"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      )}
                    </div>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      )}

      {/* Modal: Nueva / Editar Mesa */}
      {formOpen && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="table-form-title"
          className="fixed inset-0 z-50 bg-[#18181B]/50 flex items-center justify-center p-4"
        >
          <div className="bg-white border border-[#E5E7EB] rounded-2xl w-full max-w-md overflow-hidden shadow-xl">
            <div className="px-5 py-3.5 border-b border-[#E5E7EB] flex items-center justify-between">
              <h2 id="table-form-title" className="text-base font-bold text-[#18181B]">
                {editingTable ? `Editar ${editingTable.name}` : 'Nueva Mesa'}
              </h2>
              <button
                type="button"
                onClick={() => setFormOpen(false)}
                aria-label="Cerrar formulario de mesa"
                className="p-1.5 text-[#6B7280] hover:text-[#18181B] rounded-lg hover:bg-[#F3F4F6] cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <form onSubmit={handleSubmitTable} className="p-5 space-y-4">
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label
                    htmlFor="table-num-input"
                    className="block text-xs font-semibold text-[#4B5563] mb-1"
                  >
                    Número de mesa *
                  </label>
                  <input
                    id="table-num-input"
                    type="number"
                    min={1}
                    max={999}
                    required
                    value={formNumber}
                    onChange={(e) => {
                      setFormNumber(e.target.value);
                      setFormError('');
                    }}
                    className="w-full px-3 py-2 text-sm font-mono font-bold border border-[#D1D5DB] rounded-xl focus:outline-none focus:border-[#F26B21]"
                  />
                </div>
                <div>
                  <label
                    htmlFor="table-cap-input"
                    className="block text-xs font-semibold text-[#4B5563] mb-1"
                  >
                    Capacidad (personas)
                  </label>
                  <input
                    id="table-cap-input"
                    type="number"
                    min={1}
                    max={50}
                    value={formCapacity}
                    onChange={(e) => setFormCapacity(e.target.value)}
                    placeholder="4"
                    className="w-full px-3 py-2 text-sm font-mono border border-[#D1D5DB] rounded-xl focus:outline-none focus:border-[#F26B21]"
                  />
                </div>
              </div>

              <div>
                <label
                  htmlFor="table-name-input"
                  className="block text-xs font-semibold text-[#4B5563] mb-1"
                >
                  Nombre / Zona (opcional)
                </label>
                <input
                  id="table-name-input"
                  type="text"
                  value={formName}
                  onChange={(e) => setFormName(e.target.value)}
                  placeholder={`Ej. Mesa ${formNumber || '1'} · Salón`}
                  className="w-full px-3 py-2 text-sm border border-[#D1D5DB] rounded-xl focus:outline-none focus:border-[#F26B21]"
                />
              </div>

              {formError && (
                <p role="alert" className="text-xs font-semibold text-[#B91C1C]">
                  {formError}
                </p>
              )}

              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setFormOpen(false)}
                  className="px-4 py-2 text-xs font-semibold text-[#4B5563] bg-[#F3F4F6] hover:bg-[#E5E7EB] rounded-xl cursor-pointer"
                >
                  Cancelar
                </button>
                <button
                  type="submit"
                  className="px-4 py-2 text-xs font-bold text-white bg-[#F26B21] hover:bg-[#EA580C] rounded-xl cursor-pointer"
                >
                  {editingTable ? 'Guardar cambios' : 'Crear Mesa'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Modal: Crear varias mesas */}
      {batchOpen && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="table-batch-title"
          className="fixed inset-0 z-50 bg-[#18181B]/50 flex items-center justify-center p-4"
        >
          <div className="bg-white border border-[#E5E7EB] rounded-2xl w-full max-w-md overflow-hidden shadow-xl">
            <div className="px-5 py-3.5 border-b border-[#E5E7EB] flex items-center justify-between">
              <h2 id="table-batch-title" className="text-base font-bold text-[#18181B]">
                Crear varias mesas
              </h2>
              <button
                type="button"
                onClick={() => setBatchOpen(false)}
                aria-label="Cerrar creación múltiple"
                className="p-1.5 text-[#6B7280] hover:text-[#18181B] rounded-lg hover:bg-[#F3F4F6] cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <form onSubmit={handleSubmitBatch} className="p-5 space-y-4">
              <div className="grid grid-cols-3 gap-3">
                <div>
                  <label
                    htmlFor="batch-from"
                    className="block text-xs font-semibold text-[#4B5563] mb-1"
                  >
                    Desde mesa #
                  </label>
                  <input
                    id="batch-from"
                    type="number"
                    min={1}
                    max={999}
                    required
                    value={batchFrom}
                    onChange={(e) => {
                      setBatchFrom(e.target.value);
                      setBatchError('');
                    }}
                    className="w-full px-3 py-2 text-sm font-mono font-bold border border-[#D1D5DB] rounded-xl focus:outline-none focus:border-[#F26B21]"
                  />
                </div>
                <div>
                  <label
                    htmlFor="batch-to"
                    className="block text-xs font-semibold text-[#4B5563] mb-1"
                  >
                    Hasta mesa #
                  </label>
                  <input
                    id="batch-to"
                    type="number"
                    min={1}
                    max={999}
                    required
                    value={batchTo}
                    onChange={(e) => {
                      setBatchTo(e.target.value);
                      setBatchError('');
                    }}
                    className="w-full px-3 py-2 text-sm font-mono font-bold border border-[#D1D5DB] rounded-xl focus:outline-none focus:border-[#F26B21]"
                  />
                </div>
                <div>
                  <label
                    htmlFor="batch-cap"
                    className="block text-xs font-semibold text-[#4B5563] mb-1"
                  >
                    Capacidad
                  </label>
                  <input
                    id="batch-cap"
                    type="number"
                    min={1}
                    max={50}
                    value={batchCapacity}
                    onChange={(e) => setBatchCapacity(e.target.value)}
                    className="w-full px-3 py-2 text-sm font-mono border border-[#D1D5DB] rounded-xl focus:outline-none focus:border-[#F26B21]"
                  />
                </div>
              </div>

              <p className="text-xs text-[#6B7280]">
                Los números que ya existan se conservarán sin duplicarse.
              </p>

              {batchError && (
                <p role="alert" className="text-xs font-semibold text-[#B91C1C]">
                  {batchError}
                </p>
              )}

              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setBatchOpen(false)}
                  className="px-4 py-2 text-xs font-semibold text-[#4B5563] bg-[#F3F4F6] hover:bg-[#E5E7EB] rounded-xl cursor-pointer"
                >
                  Cancelar
                </button>
                <button
                  type="submit"
                  className="px-4 py-2 text-xs font-bold text-white bg-[#F26B21] hover:bg-[#EA580C] rounded-xl cursor-pointer"
                >
                  Crear mesas
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </main>
  );
}
