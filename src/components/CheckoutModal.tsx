import { Banknote, Building2, CreditCard, Plus, Smartphone, Split, X } from 'lucide-react';
import { useEffect, useMemo, useState } from 'react';
import { CartItem, PaymentMethod, Promotion, ServiceType } from '../types/pos';
import {
  CARD_NETWORK_CHIPS,
  useFinancialInstitutions,
} from '../utils/financialInstitutions';
import {
  calculateCartPromotions,
  calculateCartTotals,
  calculateChange,
  calculateInvoiceTax,
  CONSUMIDOR_FINAL_IDENTIFICATION,
  CONSUMIDOR_FINAL_INVOICE_LIMIT,
  formatCurrency,
  isConsumidorFinalIdentification,
  validateCheckout,
} from '../utils/posLogic';
import { CustomSelect } from './ui/CustomSelect';

interface CheckoutModalProps {
  open: boolean;
  items: CartItem[];
  promotions?: Promotion[];
  serviceType: ServiceType;
  tableNumber: number;
  customerName: string;
  customerIdentification?: string;
  deliveryAddress: string;
  discountPercent: number;
  taxRate?: number;
  pricesIncludeTax?: boolean;
  defaultDocumentType?: '01' | '02';
  splitBadgeLabel?: string;
  onOpenSplitBill?: () => void;
  onDocumentTypeChange?: (docType: '01' | '02') => void;
  onServiceTypeChange?: (type: ServiceType) => void;
  onTableNumberChange?: (table: number) => void;
  onClose: () => void;
  onConfirmPayment: (payload: {
    paymentMethod: PaymentMethod;
    documentType: '01' | '02';
    paymentBank?: string;
    paymentReference?: string;
    cashReceived?: number;
    changeGiven?: number;
  }) => void;
}

const PAYMENT_OPTIONS: {
  id: PaymentMethod;
  label: string;
  icon: typeof Banknote;
}[] = [
  { id: 'efectivo', label: 'Efectivo', icon: Banknote },
  { id: 'transferencia', label: 'Transferencia', icon: Smartphone },
  { id: 'tarjeta', label: 'Tarjeta', icon: CreditCard },
];

export function CheckoutModal({
  open,
  items,
  promotions = [],
  serviceType,
  tableNumber,
  customerName,
  customerIdentification = CONSUMIDOR_FINAL_IDENTIFICATION,
  deliveryAddress,
  discountPercent,
  taxRate = 15,
  pricesIncludeTax = true,
  defaultDocumentType = '01',
  splitBadgeLabel,
  onOpenSplitBill,
  onDocumentTypeChange,
  onServiceTypeChange,
  onTableNumberChange,
  onClose,
  onConfirmPayment,
}: CheckoutModalProps) {
  const promoResult = calculateCartPromotions(items, promotions);
  const totals = calculateCartTotals(items, discountPercent, promoResult.totalPromoDiscount);
  const [documentType, setDocumentType] = useState<'01' | '02'>(defaultDocumentType);
  const effectiveTaxRate = documentType === '02' ? 0 : taxRate;
  const taxBreakdown = calculateInvoiceTax(totals.total, effectiveTaxRate, pricesIncludeTax);
  const isCfLimitExceeded =
    documentType === '01' &&
    isConsumidorFinalIdentification(customerIdentification) &&
    taxBreakdown.grandTotal > CONSUMIDOR_FINAL_INVOICE_LIMIT;
  const { institutions, addCustomInstitution } = useFinancialInstitutions();
  const [paymentMethod, setPaymentMethod] = useState<PaymentMethod>('efectivo');
  const [cashInput, setCashInput] = useState<string>('');
  const [paymentBank, setPaymentBank] = useState<string>('');
  const [paymentReference, setPaymentReference] = useState<string>('');
  const [addingCustomBank, setAddingCustomBank] = useState(false);
  const [customBankName, setCustomBankName] = useState('');
  const [errors, setErrors] = useState<string[]>([]);

  const transferInstitutions = useMemo(
    () => institutions.filter((inst) => inst.methods.includes('transfer')),
    [institutions]
  );
  const featuredTransferBanks = useMemo(
    () => transferInstitutions.filter((inst) => inst.featured).slice(0, 6),
    [transferInstitutions]
  );

  useEffect(() => {
    if (open) {
      setDocumentType(defaultDocumentType);
      setPaymentMethod('efectivo');
      setCashInput(taxBreakdown.grandTotal > 0 ? taxBreakdown.grandTotal.toFixed(2) : '');
      setPaymentBank('');
      setPaymentReference('');
      setAddingCustomBank(false);
      setCustomBankName('');
      setErrors([]);
    }
  }, [open, taxBreakdown.grandTotal, defaultDocumentType]);

  if (!open) return null;

  const parsedCash = parseFloat(cashInput) || 0;
  const changeResult = calculateChange(taxBreakdown.grandTotal, parsedCash);

  const quickCashOptions = [
    { key: 'exact', label: `Exacto (${formatCurrency(taxBreakdown.grandTotal)})`, amount: taxBreakdown.grandTotal },
    ...[5, 10, 20, 50, ...(taxBreakdown.grandTotal > 50 ? [100] : [])].map((bill) => ({
      key: `bill-${bill}`,
      label: formatCurrency(bill),
      amount: bill,
    })),
  ];

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const validation = validateCheckout({
      items,
      serviceType,
      tableNumber,
      customerName,
      customerIdentification,
      documentType,
      deliveryAddress,
      paymentMethod,
      paymentBank: paymentMethod === 'transferencia' ? paymentBank : paymentBank || undefined,
      paymentReference:
        paymentMethod === 'transferencia' ? paymentReference : paymentReference || undefined,
      cashReceived: parsedCash,
      discountPercent,
      promoDiscount: promoResult.totalPromoDiscount,
      expectedTotal: taxBreakdown.grandTotal,
    });

    if (!validation.valid) {
      setErrors(validation.errors);
      return;
    }

    onConfirmPayment({
      paymentMethod,
      documentType,
      paymentBank: paymentMethod !== 'efectivo' && paymentBank.trim() ? paymentBank.trim() : undefined,
      paymentReference:
        paymentMethod !== 'efectivo' && paymentReference.trim()
          ? paymentReference.trim()
          : undefined,
      cashReceived: paymentMethod === 'efectivo' ? parsedCash : undefined,
      changeGiven: paymentMethod === 'efectivo' ? changeResult.change : undefined,
    });
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="checkout-modal-title"
      className="fixed inset-0 z-50 bg-[#18181B]/50 flex items-center justify-center p-2.5 sm:p-4"
    >
      <div className="bg-white border border-[#E5E2DC] rounded-xl w-full max-w-xl max-h-[96dvh] flex flex-col overflow-hidden shadow-xl">
        {/* Header */}
        <div className="px-4 py-2.5 border-b border-[#E5E2DC] flex items-center justify-between gap-2 shrink-0">
          <div className="flex flex-wrap items-center gap-2 min-w-0">
            <h2
              id="checkout-modal-title"
              className="text-base font-bold text-[#18181B]"
            >
              Cobrar pedido
            </h2>
            {splitBadgeLabel && (
              <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-[#FFF3EC] text-[#C2410C] border border-[#FED7AA]">
                {splitBadgeLabel}
              </span>
            )}
            {onServiceTypeChange ? (
              <div className="inline-flex items-center gap-1 bg-[#F3F4F6] border border-[#E5E7EB] rounded-lg p-0.5 text-[11px]">
                <button
                  type="button"
                  onClick={() => onServiceTypeChange('local')}
                  className={`px-2 py-0.5 rounded-md font-bold cursor-pointer transition-colors ${
                    serviceType !== 'mesa' && serviceType !== 'para_llevar'
                      ? 'bg-white text-[#C2410C] shadow-2xs border border-[#FED7AA]'
                      : 'text-[#57534E] hover:text-[#18181B]'
                  }`}
                >
                  En el local
                </button>
                <button
                  type="button"
                  onClick={() => onServiceTypeChange('para_llevar')}
                  className={`px-2 py-0.5 rounded-md font-bold cursor-pointer transition-colors ${
                    serviceType === 'para_llevar'
                      ? 'bg-white text-[#C2410C] shadow-2xs border border-[#FED7AA]'
                      : 'text-[#57534E] hover:text-[#18181B]'
                  }`}
                >
                  Para llevar
                </button>
                <button
                  type="button"
                  onClick={() => {
                    onServiceTypeChange('mesa');
                    if (!tableNumber || tableNumber < 1) onTableNumberChange?.(1);
                  }}
                  className={`px-2 py-0.5 rounded-md font-bold cursor-pointer transition-colors ${
                    serviceType === 'mesa'
                      ? 'bg-white text-[#C2410C] shadow-2xs border border-[#FED7AA]'
                      : 'text-[#57534E] hover:text-[#18181B]'
                  }`}
                >
                  Mesa
                </button>
                {serviceType === 'mesa' && (
                  <input
                    type="number"
                    min={1}
                    max={99}
                    aria-label="Número de mesa"
                    value={tableNumber || 1}
                    onFocus={(e) => e.target.select()}
                    onChange={(e) => {
                      const n = parseInt(e.target.value, 10);
                      if (Number.isFinite(n) && n >= 1) {
                        onTableNumberChange?.(Math.min(99, n));
                      }
                    }}
                    className="w-10 text-center font-mono font-extrabold text-[#18181B] bg-white border border-[#FED7AA] rounded-md py-0.5 focus:outline-none focus:border-[#F26B21]"
                  />
                )}
              </div>
            ) : (
              <span className="text-xs font-semibold text-[#57534E]">
                {serviceType === 'mesa'
                  ? `Mesa ${tableNumber || 1}`
                  : serviceType === 'para_llevar'
                  ? 'Para llevar'
                  : 'En el local'}
              </span>
            )}
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Cerrar ventana de cobro"
            className="p-1.5 text-[#57534E] hover:text-[#18181B] rounded-lg hover:bg-[#F1EFEA] cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="p-3.5 sm:p-4 space-y-2.5 overflow-y-auto">
          {/* Amount Due */}
          <div className="bg-[#FAF9F7] border border-[#E5E2DC] rounded-lg px-3.5 py-2.5 space-y-1">
            <div className="flex items-center justify-between">
              <span className="text-xs font-medium text-[#57534E]">
                Total a cobrar
              </span>
              <span className="font-mono tabular-nums text-xl font-bold text-[#18181B]">
                {formatCurrency(taxBreakdown.grandTotal)}
              </span>
            </div>
            {promoResult.totalPromoDiscount > 0 && (
              <div className="flex items-center justify-between text-[11px] font-semibold text-[#15803D] pt-1 border-t border-[#E5E2DC]">
                <span className="truncate pr-2">
                  Promoción ({promoResult.promotionName})
                </span>
                <span className="font-mono tabular-nums shrink-0">
                  -{formatCurrency(promoResult.totalPromoDiscount)}
                </span>
              </div>
            )}
            {documentType === '01' && effectiveTaxRate > 0 ? (
              <div className="flex items-center justify-between text-[11px] text-[#6B7280] pt-1 border-t border-[#E5E2DC]">
                <span className="tabular-nums">
                  Subtotal sin IVA: <strong className="font-mono text-[#18181B]">{formatCurrency(taxBreakdown.subtotalBeforeTax)}</strong>
                </span>
                <span className="tabular-nums">
                  IVA {effectiveTaxRate}% ({pricesIncludeTax ? 'incluido' : 'adicional'}): <strong className="font-mono text-[#18181B]">{formatCurrency(taxBreakdown.taxAmount)}</strong>
                </span>
              </div>
            ) : (
              <p className="text-[11px] text-[#6B7280] pt-1 border-t border-[#E5E2DC]">
                Nota de Venta (IVA 0% · Sin desglose tributario de IVA)
              </p>
            )}
          </div>

          {/* Document Type (01 Factura vs 02 Nota de Venta) */}
          <div className="space-y-1">
            <span className="block text-[11px] font-semibold text-[#57534E]">
              Tipo de comprobante
            </span>
            <div className="grid grid-cols-2 gap-2">
              {(
                [
                  { id: '01', label: 'Factura Electrónica' },
                  { id: '02', label: 'Nota de Venta' },
                ] as const
              ).map((doc) => {
                const active = documentType === doc.id;
                return (
                  <button
                    key={doc.id}
                    type="button"
                    onClick={() => {
                      setDocumentType(doc.id);
                      onDocumentTypeChange?.(doc.id);
                      setErrors([]);
                    }}
                    className={`py-2 px-3 rounded-lg border text-center text-xs font-bold transition-colors cursor-pointer ${
                      active
                        ? 'bg-[#FFF3EC] border-[#F26B21] text-[#C2410C]'
                        : 'bg-white border-[#E5E2DC] text-[#57534E] hover:border-[#A8A29E]'
                    }`}
                  >
                    {doc.label}
                  </button>
                );
              })}
            </div>
            {isCfLimitExceeded && (
              <div
                role="alert"
                className="mt-1.5 rounded-lg bg-[#FEF2F2] border border-[#FECACA] px-3 py-2 flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-xs text-[#B91C1C]"
              >
                <span>
                  El SRI prohíbe emitir Facturas mayores a {formatCurrency(CONSUMIDOR_FINAL_INVOICE_LIMIT)} a Consumidor Final. Selecciona un cliente con Cédula/RUC o usa Nota de Venta.
                </span>
                <button
                  type="button"
                  onClick={() => {
                    setDocumentType('02');
                    onDocumentTypeChange?.('02');
                    setErrors([]);
                  }}
                  className="shrink-0 px-2.5 py-1 rounded-md bg-[#B91C1C] hover:bg-[#991B1B] text-white font-bold text-[11px] cursor-pointer"
                >
                  Usar Nota de Venta
                </button>
              </div>
            )}
          </div>

          {/* Payment Method */}
          <div className="space-y-1">
            <span className="block text-[11px] font-semibold text-[#57534E]">
              Método de pago
            </span>
            <div className="grid grid-cols-3 gap-2">
              {PAYMENT_OPTIONS.map((opt) => {
                const Icon = opt.icon;
                const active = paymentMethod === opt.id;
                return (
                  <button
                    key={opt.id}
                    type="button"
                    onClick={() => {
                      setPaymentMethod(opt.id);
                      setErrors([]);
                    }}
                    className={`flex items-center justify-center gap-1.5 py-2 px-2.5 rounded-lg border text-xs font-semibold transition-colors cursor-pointer ${
                      active
                        ? 'bg-[#1C1917] text-white border-[#1C1917]'
                        : 'bg-white text-[#57534E] border-[#E5E2DC] hover:border-[#A8A29E] hover:text-[#18181B]'
                    }`}
                  >
                    <Icon className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                    <span className="truncate">{opt.label}</span>
                  </button>
                );
              })}
            </div>
          </div>

          {/* Cash Calculator */}
          {paymentMethod === 'efectivo' && (
            <div className="space-y-2">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 items-end">
                <div>
                  <label
                    htmlFor="checkout-cash-input"
                    className="block text-[11px] font-semibold text-[#57534E] mb-1"
                  >
                    Efectivo recibido
                  </label>
                  <input
                    id="checkout-cash-input"
                    type="number"
                    step="0.01"
                    min="0"
                    value={cashInput}
                    onChange={(e) => {
                      setCashInput(e.target.value);
                      setErrors([]);
                    }}
                    className="w-full px-3 py-1.5 text-base font-mono tabular-nums font-semibold bg-white border border-[#D6D3CD] rounded-lg text-[#18181B] focus:outline-none focus:border-[#C2410C]"
                  />
                </div>

                <div
                  className={`rounded-lg px-3 py-2 flex items-center justify-between border ${
                    changeResult.isValid
                      ? 'bg-[#F0FDF4] border-[#BBF7D0] text-[#15803D]'
                      : 'bg-[#FEF2F2] border-[#FECACA] text-[#B91C1C]'
                  }`}
                >
                  <span className="text-xs font-semibold">
                    {changeResult.isValid ? 'Cambio a devolver' : 'Faltante'}
                  </span>
                  <span
                    data-testid="checkout-change-amount"
                    className="font-mono tabular-nums text-base font-bold"
                  >
                    {formatCurrency(
                      changeResult.isValid
                        ? changeResult.change
                        : changeResult.shortfall
                    )}
                  </span>
                </div>
              </div>

              <div className="flex flex-wrap gap-1.5">
                {quickCashOptions.map((opt) => (
                  <button
                    key={opt.key}
                    type="button"
                    onClick={() => {
                      setCashInput(opt.amount.toFixed(2));
                      setErrors([]);
                    }}
                    className="px-2.5 py-1 text-xs font-mono tabular-nums font-semibold bg-[#F1EFEA] hover:bg-[#E7E4DC] text-[#18181B] rounded-md transition-colors cursor-pointer"
                  >
                    {opt.label}
                  </button>
                ))}
              </div>
            </div>
          )}

          {paymentMethod === 'tarjeta' && (
            <div className="space-y-2 bg-[#FAF9F7] border border-[#E5E2DC] rounded-lg p-3">
              <p className="text-[11px] text-[#57534E]">
                Verifica la aprobación en tu terminal bancaria (Datafast / Medianet) antes de confirmar.
              </p>
              <div className="flex flex-wrap gap-1.5">
                {CARD_NETWORK_CHIPS.slice(0, 6).map((chip) => {
                  const active = paymentBank === chip;
                  return (
                    <button
                      key={chip}
                      type="button"
                      onClick={() => setPaymentBank(active ? '' : chip)}
                      className={`px-2 py-0.5 text-[11px] font-semibold rounded-md border transition-colors cursor-pointer ${
                        active
                          ? 'bg-[#1C1917] text-white border-[#1C1917]'
                          : 'bg-white text-[#57534E] border-[#E5E2DC] hover:border-[#A8A29E]'
                      }`}
                    >
                      {chip}
                    </button>
                  );
                })}
              </div>
              <div>
                <label
                  htmlFor="checkout-card-reference"
                  className="block text-[11px] font-semibold text-[#57534E] mb-1"
                >
                  Nro. de voucher / lote (opcional)
                </label>
                <input
                  id="checkout-card-reference"
                  type="text"
                  value={paymentReference}
                  onChange={(e) => setPaymentReference(e.target.value)}
                  placeholder="Ej. Lote 004 · Aut. 849201"
                  className="w-full px-3 py-1.5 text-xs font-mono bg-white border border-[#D6D3CD] rounded-lg text-[#18181B] focus:outline-none focus:border-[#C2410C]"
                />
              </div>
            </div>
          )}

          {paymentMethod === 'transferencia' && (
            <div className="space-y-2 bg-[#FAF9F7] border border-[#E5E2DC] rounded-lg p-3">
              <div className="flex items-center justify-between gap-2">
                <span className="text-[11px] font-semibold text-[#18181B] flex items-center gap-1.5">
                  <Building2 className="w-3.5 h-3.5 text-[#C2410C]" aria-hidden="true" />
                  <span>Banco o plataforma de transferencia *</span>
                </span>
                <span className="text-[11px] font-mono font-bold text-[#18181B]">
                  {formatCurrency(taxBreakdown.grandTotal)}
                </span>
              </div>

              <div className="flex flex-wrap gap-1">
                {featuredTransferBanks.map((inst) => {
                  const active = paymentBank === inst.name;
                  return (
                    <button
                      key={inst.id}
                      type="button"
                      onClick={() => {
                        setPaymentBank(inst.name);
                        setErrors([]);
                      }}
                      className={`px-2 py-0.5 text-[11px] font-semibold rounded-md border transition-colors cursor-pointer ${
                        active
                          ? 'bg-[#FFF3EC] border-[#F26B21] text-[#C2410C]'
                          : 'bg-white border-[#E5E2DC] text-[#57534E] hover:border-[#A8A29E]'
                      }`}
                    >
                      {inst.name}
                    </button>
                  );
                })}
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 items-start">
                <div className="space-y-1">
                  <CustomSelect
                    id="checkout-transfer-bank"
                    ariaLabel="Banco o cooperativa de la transferencia"
                    size="sm"
                    searchable
                    searchPlaceholder="Buscar banco, Deuna!, Peigo..."
                    placeholder="Elegir entidad..."
                    value={paymentBank}
                    onChange={(val) => {
                      setPaymentBank(val);
                      setErrors([]);
                    }}
                    options={transferInstitutions.map((inst) => ({
                      value: inst.name,
                      label: inst.name,
                      sublabel: inst.categoryLabel,
                      badge: inst.featured ? 'Popular' : undefined,
                    }))}
                  />
                  {!addingCustomBank && (
                    <button
                      type="button"
                      onClick={() => setAddingCustomBank(true)}
                      className="inline-flex items-center gap-1 text-[11px] font-semibold text-[#C2410C] hover:underline cursor-pointer"
                    >
                      <Plus className="w-3 h-3" />
                      <span>Agregar otra entidad</span>
                    </button>
                  )}
                </div>

                <div>
                  <label
                    htmlFor="checkout-transfer-reference"
                    className="sr-only"
                  >
                    Número de comprobante / referencia *
                  </label>
                  <input
                    id="checkout-transfer-reference"
                    type="text"
                    value={paymentReference}
                    onChange={(e) => {
                      setPaymentReference(e.target.value);
                      setErrors([]);
                    }}
                    placeholder="Nro. comprobante * (Ej. 004829173)"
                    className="w-full px-3 py-1.5 text-xs font-mono bg-white border border-[#D6D3CD] rounded-lg text-[#18181B] focus:outline-none focus:border-[#C2410C]"
                  />
                </div>
              </div>

              {addingCustomBank && (
                <div className="flex items-center gap-1.5 pt-0.5">
                  <input
                    type="text"
                    value={customBankName}
                    onChange={(e) => setCustomBankName(e.target.value)}
                    placeholder="Nombre del banco o cooperativa"
                    className="flex-1 px-2.5 py-1 text-xs bg-white border border-[#D6D3CD] rounded-lg focus:outline-none focus:border-[#C2410C]"
                  />
                  <button
                    type="button"
                    onClick={() => {
                      const saved = addCustomInstitution(customBankName);
                      if (saved) {
                        setPaymentBank(saved);
                        setCustomBankName('');
                        setAddingCustomBank(false);
                        setErrors([]);
                      }
                    }}
                    className="px-2.5 py-1 text-xs font-semibold text-white bg-[#1C1917] rounded-lg cursor-pointer"
                  >
                    Usar
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setAddingCustomBank(false);
                      setCustomBankName('');
                    }}
                    className="px-2 py-1 text-xs text-[#57534E] cursor-pointer"
                  >
                    Cancelar
                  </button>
                </div>
              )}
            </div>
          )}

          {/* Validation Errors */}
          {errors.length > 0 && (
            <div
              role="alert"
              className="bg-[#FEF2F2] border border-[#FECACA] rounded-lg p-2.5 space-y-0.5"
            >
              {errors.map((err) => (
                <p key={err} className="text-xs font-medium text-[#B91C1C]">
                  {err}
                </p>
              ))}
            </div>
          )}

          {/* Footer Actions */}
          <div className="pt-1 flex flex-wrap items-center justify-end gap-2.5 border-t border-[#F1EFEA]">
            {!splitBadgeLabel && items.length > 0 && onOpenSplitBill && (
              <button
                type="button"
                onClick={onOpenSplitBill}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs sm:text-sm font-bold text-[#C2410C] bg-[#FFF3EC] hover:bg-[#FFEDD5] border border-[#FED7AA] rounded-lg transition-colors cursor-pointer mr-auto"
              >
                <Split className="w-4 h-4" aria-hidden="true" />
                <span>Dividir cuenta</span>
              </button>
            )}
            <button
              type="button"
              onClick={onClose}
              className="px-4 py-2 text-xs sm:text-sm font-semibold text-[#57534E] hover:text-[#18181B] bg-[#F1EFEA] hover:bg-[#E7E4DC] rounded-lg transition-colors cursor-pointer"
            >
              Cancelar
            </button>
            <button
              type="submit"
              className="px-5 py-2 text-xs sm:text-sm font-semibold text-white bg-[#C2410C] hover:bg-[#9A3412] rounded-lg transition-colors cursor-pointer"
            >
              Confirmar Pago
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
