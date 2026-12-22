import { Check, Minus, Plus, ReceiptText, Split, X } from 'lucide-react';
import { useEffect, useMemo, useRef, useState } from 'react';
import { CartItem, Customer, Promotion } from '../types/pos';
import {
  calculateCartPromotions,
  calculateCartTotals,
  calculateInvoiceTax,
  formatCurrency,
  splitCartItemsBySelection,
} from '../utils/posLogic';
import { SriIdLookupButton } from './SriIdLookupButton';
import { CustomSelect } from './ui/CustomSelect';

interface SplitBillModalProps {
  open: boolean;
  title: string;
  items: CartItem[];
  customers: Customer[];
  initialCustomerId?: string;
  promotions: Promotion[];
  discountPercent?: number;
  taxRate?: number;
  pricesIncludeTax?: boolean;
  defaultDocumentType?: '01' | '02';
  onQuickCreateCustomer?: (c: Omit<Customer, 'id' | 'createdAt'>) => Customer;
  onConfirmSplit: (payload: {
    selectedItems: CartItem[];
    remainingItems: CartItem[];
    customer: Customer;
    documentType: '01' | '02';
  }) => void;
  onClose: () => void;
}

export function SplitBillModal({
  open,
  title,
  items,
  customers,
  initialCustomerId,
  promotions,
  discountPercent = 0,
  taxRate = 15,
  pricesIncludeTax = true,
  defaultDocumentType = '01',
  onQuickCreateCustomer,
  onConfirmSplit,
  onClose,
}: SplitBillModalProps) {
  const consumidorFinal =
    customers.find((c) => c.id === 'cust-cf' || c.identification === '9999999999999') ?? {
      id: 'cust-cf',
      idType: 'consumidor_final' as const,
      identification: '9999999999999',
      name: 'CONSUMIDOR FINAL',
      email: '',
      phone: '',
      address: '',
      createdAt: '',
    };

  const [selectedQty, setSelectedQty] = useState<Record<string, number>>({});
  const [customerId, setCustomerId] = useState<string>(initialCustomerId || consumidorFinal.id);
  const [documentType, setDocumentType] = useState<'01' | '02'>(defaultDocumentType);
  const [sriQuery, setSriQuery] = useState('');
  const [sriFeedback, setSriFeedback] = useState('');
  const sriBtnRef = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    if (open) {
      setSelectedQty({});
      setCustomerId(initialCustomerId || consumidorFinal.id);
      setDocumentType(defaultDocumentType);
      setSriQuery('');
      setSriFeedback('');
    }
  }, [open, initialCustomerId, defaultDocumentType, consumidorFinal.id]);

  useEffect(() => {
    if (!open) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [open, onClose]);

  const { selectedItems, remainingItems } = useMemo(
    () => splitCartItemsBySelection(items, selectedQty),
    [items, selectedQty]
  );

  const selectedPromo = useMemo(
    () => calculateCartPromotions(selectedItems, promotions),
    [selectedItems, promotions]
  );
  const selectedTotals = useMemo(
    () => calculateCartTotals(selectedItems, discountPercent, selectedPromo.totalPromoDiscount),
    [selectedItems, discountPercent, selectedPromo.totalPromoDiscount]
  );
  const selectedTax = useMemo(
    () =>
      calculateInvoiceTax(
        selectedTotals.total,
        documentType === '02' ? 0 : taxRate,
        pricesIncludeTax
      ),
    [selectedTotals.total, documentType, taxRate, pricesIncludeTax]
  );

  const remainingPromo = useMemo(
    () => calculateCartPromotions(remainingItems, promotions),
    [remainingItems, promotions]
  );
  const remainingTotals = useMemo(
    () => calculateCartTotals(remainingItems, discountPercent, remainingPromo.totalPromoDiscount),
    [remainingItems, discountPercent, remainingPromo.totalPromoDiscount]
  );

  if (!open) return null;

  const chosenCustomer =
    customers.find((c) => c.id === customerId) ?? consumidorFinal;
  const isCf =
    chosenCustomer.id === 'cust-cf' ||
    chosenCustomer.identification === '9999999999999';

  const setQty = (cartItemId: string, max: number, next: number) => {
    const clamped = Math.max(0, Math.min(max, Math.floor(next)));
    setSelectedQty((prev) => ({ ...prev, [cartItemId]: clamped }));
  };

  const selectAll = () => {
    const next: Record<string, number> = {};
    items.forEach((i) => {
      next[i.cartItemId] = i.quantity;
    });
    setSelectedQty(next);
  };

  const clearSelection = () => setSelectedQty({});

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="split-bill-title"
      className="fixed inset-0 z-50 bg-[#18181B]/50 flex items-center justify-center p-3 sm:p-4"
    >
      <div className="bg-white border border-[#E5E7EB] rounded-2xl w-full max-w-2xl max-h-[92dvh] flex flex-col overflow-hidden shadow-xl">
        {/* Header */}
        <div className="px-4 sm:px-6 py-3.5 border-b border-[#E5E7EB] flex items-center justify-between gap-2 shrink-0">
          <div className="flex items-center gap-2.5 min-w-0">
            <div className="w-9 h-9 rounded-xl bg-[#FFF3EC] text-[#C2410C] flex items-center justify-center shrink-0">
              <Split className="w-4 h-4" aria-hidden="true" />
            </div>
            <div className="min-w-0">
              <h2 id="split-bill-title" className="text-base font-bold text-[#18181B] truncate">
                Dividir cuenta · {title}
              </h2>
              <p className="text-xs text-[#6B7280]">
                Elige los productos que pagará esta persona; el resto seguirá pendiente en la cuenta.
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Cerrar división de cuenta"
            className="p-1.5 text-[#6B7280] hover:text-[#18181B] rounded-lg hover:bg-[#F3F4F6] cursor-pointer"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Body */}
        <div className="p-4 sm:p-5 space-y-4 flex-1 min-h-0 overflow-y-auto">
          {items.reduce((s, i) => s + i.quantity, 0) <= 1 && (
            <div className="rounded-xl bg-[#FFFBEB] border border-[#FDE68A] px-3.5 py-2.5 text-xs text-[#92400E] font-medium">
              Esta cuenta tiene solo 1 unidad. Para separar cuentas entre varias personas, agrega más productos o unidades al pedido.
            </div>
          )}
          {/* Quick selection controls */}
          <div className="flex items-center justify-between gap-2">
            <span className="text-xs font-bold uppercase tracking-wider text-[#6B7280]">
              Productos en la cuenta
            </span>
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={selectAll}
                className="px-2.5 py-1 text-xs font-semibold text-[#C2410C] bg-[#FFF3EC] hover:bg-[#FFEDD5] rounded-lg cursor-pointer"
              >
                Seleccionar todo
              </button>
              <button
                type="button"
                onClick={clearSelection}
                className="px-2.5 py-1 text-xs font-semibold text-[#4B5563] bg-[#F3F4F6] hover:bg-[#E5E7EB] rounded-lg cursor-pointer"
              >
                Limpiar
              </button>
            </div>
          </div>

          {/* Items checklist/steppers */}
          <div className="divide-y divide-[#F3F4F6] border border-[#E5E7EB] rounded-xl overflow-hidden bg-white">
            {items.map((item) => {
              const taken = Math.max(
                0,
                Math.min(item.quantity, selectedQty[item.cartItemId] || 0)
              );
              const isAll = taken === item.quantity;
              return (
                <div
                  key={item.cartItemId}
                  className={`px-3.5 py-2.5 flex flex-wrap items-center justify-between gap-3 transition-colors ${
                    taken > 0 ? 'bg-[#FFFBF7]' : 'bg-white'
                  }`}
                >
                  <div className="min-w-0 flex-1">
                    <div className="flex items-center gap-2">
                      <p className="text-sm font-bold text-[#18181B] truncate">
                        {item.name}
                        {item.variant ? ` (${item.variant})` : ''}
                      </p>
                      <span className="px-1.5 py-0.5 text-[10px] font-mono font-bold rounded bg-[#F3F4F6] text-[#4B5563] shrink-0">
                        En cuenta: {item.quantity}
                      </span>
                    </div>
                    <p className="text-xs text-[#6B7280] font-mono tabular-nums">
                      {formatCurrency(item.unitPrice)} c/u
                      {taken > 0 && (
                        <span className="text-[#C2410C] font-bold ml-2">
                          · Cobra: {formatCurrency(item.unitPrice * taken)}
                        </span>
                      )}
                    </p>
                  </div>

                  <div className="flex items-center gap-2 shrink-0">
                    <div className="inline-flex items-center gap-1 bg-[#F9FAFB] border border-[#E5E7EB] rounded-lg p-0.5">
                      <button
                        type="button"
                        disabled={taken <= 0}
                        onClick={() => setQty(item.cartItemId, item.quantity, taken - 1)}
                        aria-label={`Restar ${item.name}`}
                        className="w-7 h-7 rounded-md bg-white border border-[#E5E7EB] text-[#18181B] flex items-center justify-center hover:bg-[#F3F4F6] disabled:opacity-40 cursor-pointer"
                      >
                        <Minus className="w-3.5 h-3.5" />
                      </button>
                      <span className="w-7 text-center font-mono font-extrabold text-sm tabular-nums text-[#18181B]">
                        {taken}
                      </span>
                      <button
                        type="button"
                        disabled={taken >= item.quantity}
                        onClick={() => setQty(item.cartItemId, item.quantity, taken + 1)}
                        aria-label={`Sumar ${item.name}`}
                        className="w-7 h-7 rounded-md bg-white border border-[#E5E7EB] text-[#18181B] flex items-center justify-center hover:bg-[#F3F4F6] disabled:opacity-40 cursor-pointer"
                      >
                        <Plus className="w-3.5 h-3.5" />
                      </button>
                    </div>

                    <button
                      type="button"
                      onClick={() =>
                        setQty(item.cartItemId, item.quantity, isAll ? 0 : item.quantity)
                      }
                      className={`inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-bold rounded-lg border cursor-pointer transition-colors ${
                        isAll
                          ? 'bg-[#F26B21] text-white border-[#F26B21]'
                          : 'bg-white text-[#4B5563] border-[#D1D5DB] hover:border-[#F26B21] hover:text-[#C2410C]'
                      }`}
                    >
                      {isAll && <Check className="w-3 h-3" />}
                      <span>Todo</span>
                    </button>
                  </div>
                </div>
              );
            })}
          </div>

          {/* Customer & Document Type for this split bill */}
          <div className="bg-[#F9FAFB] border border-[#E5E7EB] rounded-xl p-3.5 space-y-2.5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className="text-xs font-bold text-[#374151]">
                Cliente y comprobante de esta persona
              </span>
              <div className="inline-flex p-0.5 bg-white border border-[#E5E7EB] rounded-lg text-xs">
                {(
                  [
                    { id: '01', label: 'Factura SRI' },
                    { id: '02', label: 'Nota de Venta' },
                  ] as const
                ).map((opt) => (
                  <button
                    key={opt.id}
                    type="button"
                    onClick={() => setDocumentType(opt.id)}
                    className={`px-2.5 py-1 rounded-md font-bold cursor-pointer transition-colors ${
                      documentType === opt.id
                        ? 'bg-[#FFF3EC] text-[#C2410C] border border-[#FED7AA]'
                        : 'text-[#6B7280] hover:text-[#18181B]'
                    }`}
                  >
                    {opt.label}
                  </button>
                ))}
              </div>
            </div>

            <div className="flex items-center gap-1.5">
              <div className="flex-1 min-w-0">
                <CustomSelect
                  id="split-customer-select"
                  ariaLabel="Cliente para esta cuenta separada"
                  size="sm"
                  searchable
                  searchPlaceholder="Buscar cliente o Cédula/RUC..."
                  value={chosenCustomer.id}
                  onChange={(val) => setCustomerId(val)}
                  options={customers.map((c) => ({
                    value: c.id,
                    label: c.name,
                    badge: c.identification,
                    sublabel: c.email || c.address || undefined,
                  }))}
                />
              </div>
              <button
                type="button"
                onClick={() => {
                  setCustomerId(consumidorFinal.id);
                  setSriFeedback('');
                }}
                className={`px-3 py-1.5 text-xs font-bold rounded-lg border shrink-0 cursor-pointer ${
                  isCf
                    ? 'bg-[#FFF3EC] border-[#F26B21] text-[#C2410C]'
                    : 'bg-white border-[#D1D5DB] text-[#374151] hover:border-[#F26B21]'
                }`}
              >
                C. Final
              </button>
            </div>

            {onQuickCreateCustomer && (
              <div>
                <div className="flex items-center gap-1.5">
                  <input
                    type="text"
                    value={sriQuery}
                    onChange={(e) => {
                      const val = e.target.value;
                      setSriQuery(val);
                      setSriFeedback('');
                      const clean = val.trim();
                      if (clean.length >= 5) {
                        const matched = customers.find(
                          (c) => c.identification.trim() === clean
                        );
                        if (matched) {
                          setCustomerId(matched.id);
                          setSriFeedback(`Cliente cargado: ${matched.name}`);
                        }
                      }
                    }}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter') {
                        e.preventDefault();
                        sriBtnRef.current?.click();
                      }
                    }}
                    placeholder="Cédula o RUC rápido..."
                    className="w-full px-2.5 py-1.5 text-xs font-mono bg-white border border-[#D1D5DB] rounded-lg focus:outline-none focus:border-[#F26B21]"
                  />
                  <SriIdLookupButton
                    buttonRef={sriBtnRef}
                    identificacion={sriQuery}
                    label="Buscar"
                    className="py-1.5 px-3 rounded-lg"
                    beforeLookup={(ident) => {
                      const saved = customers.find(
                        (c) => c.identification.trim() === ident
                      );
                      if (!saved) return false;
                      setCustomerId(saved.id);
                      setSriFeedback(`Seleccionado: ${saved.name}`);
                      setSriQuery('');
                      return true;
                    }}
                    onSuccess={(res) => {
                      const ident = res.identificacion || sriQuery.trim();
                      const existing = customers.find((c) => c.identification === ident);
                      if (existing) {
                        setCustomerId(existing.id);
                        setSriFeedback(`Seleccionado: ${existing.name}`);
                        setSriQuery('');
                        return;
                      }
                      const created = onQuickCreateCustomer({
                        idType:
                          res.tipoIdentificacion === 'RUC'
                            ? 'ruc'
                            : res.tipoIdentificacion === 'CEDULA'
                            ? 'cedula'
                            : 'pasaporte',
                        identification: ident,
                        name: res.nombreCompleto || res.razonSocial || 'CLIENTE SRI',
                        email: '',
                        phone: '',
                        address: '',
                      });
                      setCustomerId(created.id);
                      setSriFeedback(`Registrado: ${created.name}`);
                      setSriQuery('');
                    }}
                    onError={(msg) => setSriFeedback(msg)}
                  />
                </div>
                {sriFeedback && (
                  <p className="text-[11px] font-medium text-[#4B5563] mt-1">{sriFeedback}</p>
                )}
              </div>
            )}
          </div>

          {/* Summary Boxes */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div className="rounded-xl border border-[#FDBA74] bg-[#FFF7ED] p-3">
              <span className="block text-[11px] font-bold uppercase text-[#9A3412]">
                A cobrar en esta cuenta ({selectedTotals.totalItems} art.)
              </span>
              <span className="block font-mono font-extrabold text-xl text-[#18181B] tabular-nums mt-0.5">
                {formatCurrency(selectedTax.grandTotal)}
              </span>
            </div>
            <div className="rounded-xl border border-[#E5E7EB] bg-[#F9FAFB] p-3">
              <span className="block text-[11px] font-bold uppercase text-[#6B7280]">
                Quedará pendiente ({remainingTotals.totalItems} art.)
              </span>
              <div className="flex items-baseline justify-between gap-2 mt-0.5">
                <span className="font-mono font-bold text-xl text-[#374151] tabular-nums">
                  {formatCurrency(remainingTotals.total)}
                </span>
                {selectedItems.length > 0 && remainingItems.length === 0 && (
                  <span className="text-[10px] font-bold text-[#15803D] bg-[#DCFCE7] px-2 py-0.5 rounded-full">
                    Salda toda la cuenta
                  </span>
                )}
              </div>
            </div>
          </div>
        </div>

        {/* Footer */}
        <div className="px-4 sm:px-6 py-3.5 bg-[#FAF9F7] border-t border-[#E5E7EB] flex items-center justify-end gap-2 shrink-0">
          <button
            type="button"
            onClick={onClose}
            className="px-4 py-2 text-xs sm:text-sm font-semibold text-[#4B5563] bg-white border border-[#D1D5DB] hover:bg-[#F3F4F6] rounded-xl cursor-pointer"
          >
            Cancelar
          </button>
          <button
            type="button"
            disabled={selectedItems.length === 0}
            onClick={() =>
              onConfirmSplit({
                selectedItems,
                remainingItems,
                customer: chosenCustomer,
                documentType,
              })
            }
            className="inline-flex items-center gap-1.5 px-5 py-2 text-xs sm:text-sm font-bold text-white bg-[#F26B21] hover:bg-[#EA580C] disabled:bg-[#E8E2DC] disabled:text-[#9CA3AF] disabled:cursor-not-allowed rounded-xl cursor-pointer"
          >
            <ReceiptText className="w-4 h-4" aria-hidden="true" />
            <span>Cobrar esta cuenta ({formatCurrency(selectedTax.grandTotal)})</span>
          </button>
        </div>
      </div>
    </div>
  );
}
