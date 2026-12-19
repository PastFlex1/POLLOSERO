import { Banknote, Building2, CreditCard, Plus, Smartphone, X } from 'lucide-react';
import { useEffect, useMemo, useState } from 'react';
import { CartItem, PaymentMethod, ServiceType } from '../types/pos';
import {
  CARD_NETWORK_CHIPS,
  useFinancialInstitutions,
} from '../utils/financialInstitutions';
import {
  calculateCartTotals,
  calculateChange,
  calculateInvoiceTax,
  formatCurrency,
  validateCheckout,
} from '../utils/posLogic';
import { CustomSelect } from './ui/CustomSelect';

interface CheckoutModalProps {
  open: boolean;
  items: CartItem[];
  serviceType: ServiceType;
  tableNumber: number;
  customerName: string;
  deliveryAddress: string;
  discountPercent: number;
  availableChickens: number;
  taxRate?: number;
  pricesIncludeTax?: boolean;
  defaultDocumentType?: '01' | '02';
  onDocumentTypeChange?: (docType: '01' | '02') => void;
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
  serviceType,
  tableNumber,
  customerName,
  deliveryAddress,
  discountPercent,
  availableChickens,
  taxRate = 15,
  pricesIncludeTax = true,
  defaultDocumentType = '01',
  onDocumentTypeChange,
  onClose,
  onConfirmPayment,
}: CheckoutModalProps) {
  const totals = calculateCartTotals(items, discountPercent);
  const [documentType, setDocumentType] = useState<'01' | '02'>(defaultDocumentType);
  const effectiveTaxRate = documentType === '02' ? 0 : taxRate;
  const taxBreakdown = calculateInvoiceTax(totals.total, effectiveTaxRate, pricesIncludeTax);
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
    () => transferInstitutions.filter((inst) => inst.featured).slice(0, 8),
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

  const quickAmounts = Array.from(
    new Set([
      taxBreakdown.grandTotal,
      ...[5, 10, 20, 50, 100].filter((bill) => bill >= taxBreakdown.grandTotal),
    ])
  ).slice(0, 4);

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const validation = validateCheckout({
      items,
      serviceType,
      tableNumber,
      customerName,
      deliveryAddress,
      paymentMethod,
      paymentBank: paymentMethod === 'transferencia' ? paymentBank : paymentBank || undefined,
      paymentReference:
        paymentMethod === 'transferencia' ? paymentReference : paymentReference || undefined,
      cashReceived: parsedCash,
      discountPercent,
      availableChickens,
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
      className="fixed inset-0 z-50 bg-[#18181B]/50 flex items-center justify-center p-4"
    >
      <div className="bg-white border border-[#E5E2DC] rounded-xl w-full max-w-lg max-h-[92dvh] flex flex-col overflow-hidden shadow-xl">
        {/* Header */}
        <div className="px-4 sm:px-6 py-3.5 sm:py-4 border-b border-[#E5E2DC] flex items-center justify-between shrink-0">
          <div>
            <h2
              id="checkout-modal-title"
              className="text-lg font-bold text-[#18181B]"
            >
              Cobrar pedido
            </h2>
            <p className="text-xs text-[#57534E]">
              {serviceType === 'mesa'
                ? `Mesa ${tableNumber}`
                : serviceType === 'domicilio'
                ? `Domicilio · ${customerName || 'Sin nombre'}`
                : `Para llevar · ${customerName || 'Mostrador'}`}
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Cerrar ventana de cobro"
            className="p-2 text-[#57534E] hover:text-[#18181B] rounded-lg hover:bg-[#F1EFEA] cursor-pointer"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="p-4 sm:p-6 space-y-4 sm:space-y-5 overflow-y-auto">
          {/* Amount Due */}
          <div className="bg-[#FAF9F7] border border-[#E5E2DC] rounded-lg p-4 space-y-2">
            <div className="flex items-center justify-between">
              <span className="text-sm font-medium text-[#57534E]">
                Total a cobrar
              </span>
              <span className="font-mono tabular-nums text-2xl font-bold text-[#18181B]">
                {formatCurrency(taxBreakdown.grandTotal)}
              </span>
            </div>
            {documentType === '01' && effectiveTaxRate > 0 ? (
              <div className="flex items-center justify-between text-xs text-[#6B7280] pt-1.5 border-t border-[#E5E2DC]">
                <span className="tabular-nums">
                  Subtotal sin IVA: <strong className="font-mono text-[#18181B]">{formatCurrency(taxBreakdown.subtotalBeforeTax)}</strong>
                </span>
                <span className="tabular-nums">
                  IVA {effectiveTaxRate}% ({pricesIncludeTax ? 'incluido' : 'adicional'}): <strong className="font-mono text-[#18181B]">{formatCurrency(taxBreakdown.taxAmount)}</strong>
                </span>
              </div>
            ) : (
              <p className="text-[11px] text-[#6B7280] pt-1.5 border-t border-[#E5E2DC]">
                Nota de Venta (IVA 0% · Sin desglose tributario de IVA)
              </p>
            )}
          </div>

          {/* Document Type (01 Factura vs 02 Nota de Venta) */}
          <div className="space-y-1.5">
            <span className="block text-xs font-semibold text-[#57534E]">
              Tipo de comprobante
            </span>
            <div className="grid grid-cols-2 gap-2">
              {(
                [
                  { id: '01', label: 'Factura Electrónica', sub: 'Estab.-Pto.-9 dígitos' },
                  { id: '02', label: 'Nota de Venta (RIMPE)', sub: 'Pto.-Estab.-7 dígitos' },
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
                    }}
                    className={`py-2 px-3 rounded-lg border text-left transition-colors cursor-pointer ${
                      active
                        ? 'bg-[#FFF3EC] border-[#F26B21] text-[#C2410C]'
                        : 'bg-white border-[#E5E2DC] text-[#57534E] hover:border-[#A8A29E]'
                    }`}
                  >
                    <span className="block text-xs font-bold">{doc.label}</span>
                    <span className="block text-[10px] opacity-80">{doc.sub}</span>
                  </button>
                );
              })}
            </div>
          </div>

          {/* Payment Method */}
          <div className="space-y-2">
            <span className="block text-xs font-semibold text-[#57534E]">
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
                    className={`flex flex-col items-center justify-center gap-1.5 py-3 px-2 rounded-lg border text-xs font-semibold transition-colors cursor-pointer ${
                      active
                        ? 'bg-[#1C1917] text-white border-[#1C1917]'
                        : 'bg-white text-[#57534E] border-[#E5E2DC] hover:border-[#A8A29E] hover:text-[#18181B]'
                    }`}
                  >
                    <Icon className="w-4 h-4" aria-hidden="true" />
                    <span>{opt.label}</span>
                  </button>
                );
              })}
            </div>
          </div>

          {/* Cash Calculator */}
          {paymentMethod === 'efectivo' && (
            <div className="space-y-3">
              <div>
                <label
                  htmlFor="checkout-cash-input"
                  className="block text-xs font-semibold text-[#57534E] mb-1.5"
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
                  className="w-full px-3.5 py-2.5 text-lg font-mono tabular-nums font-semibold bg-white border border-[#D6D3CD] rounded-lg text-[#18181B] focus:outline-none focus:border-[#C2410C]"
                />
              </div>

              <div className="flex flex-wrap gap-2">
                {quickAmounts.map((amt, index) => (
                  <button
                    key={amt}
                    type="button"
                    onClick={() => {
                      setCashInput(amt.toFixed(2));
                      setErrors([]);
                    }}
                    className="px-3 py-1.5 text-xs font-mono tabular-nums font-semibold bg-[#F1EFEA] hover:bg-[#E7E4DC] text-[#18181B] rounded-md transition-colors cursor-pointer"
                  >
                    {index === 0 ? `Exacto (${formatCurrency(amt)})` : formatCurrency(amt)}
                  </button>
                ))}
              </div>

              <div
                className={`rounded-lg p-3.5 flex items-center justify-between border ${
                  changeResult.isValid
                    ? 'bg-[#F0FDF4] border-[#BBF7D0] text-[#15803D]'
                    : 'bg-[#FEF2F2] border-[#FECACA] text-[#B91C1C]'
                }`}
              >
                <span className="text-sm font-semibold">
                  {changeResult.isValid ? 'Cambio a devolver' : 'Faltante'}
                </span>
                <span
                  data-testid="checkout-change-amount"
                  className="font-mono tabular-nums text-lg font-bold"
                >
                  {formatCurrency(
                    changeResult.isValid
                      ? changeResult.change
                      : changeResult.shortfall
                  )}
                </span>
              </div>
            </div>
          )}

          {paymentMethod === 'tarjeta' && (
            <div className="space-y-2.5 bg-[#FAF9F7] border border-[#E5E2DC] rounded-lg p-3.5">
              <p className="text-xs text-[#57534E]">
                Verifica la aprobación en tu terminal bancaria (Datafast / Medianet) antes de confirmar el cobro.
              </p>
              <div className="flex flex-wrap gap-1.5">
                {CARD_NETWORK_CHIPS.slice(0, 6).map((chip) => {
                  const active = paymentBank === chip;
                  return (
                    <button
                      key={chip}
                      type="button"
                      onClick={() => setPaymentBank(active ? '' : chip)}
                      className={`px-2 py-1 text-[11px] font-semibold rounded-md border transition-colors cursor-pointer ${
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
                  className="w-full px-3 py-2 text-xs font-mono bg-white border border-[#D6D3CD] rounded-lg text-[#18181B] focus:outline-none focus:border-[#C2410C]"
                />
              </div>
            </div>
          )}

          {paymentMethod === 'transferencia' && (
            <div className="space-y-3 bg-[#FAF9F7] border border-[#E5E2DC] rounded-lg p-3.5">
              <div className="flex items-center justify-between gap-2">
                <span className="text-xs font-semibold text-[#18181B] flex items-center gap-1.5">
                  <Building2 className="w-3.5 h-3.5 text-[#C2410C]" aria-hidden="true" />
                  <span>Banco o plataforma de transferencia *</span>
                </span>
                <span className="text-[11px] font-mono font-bold text-[#18181B]">
                  {formatCurrency(taxBreakdown.grandTotal)}
                </span>
              </div>

              <div className="flex flex-wrap gap-1.5">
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
                      className={`px-2.5 py-1 text-[11px] font-semibold rounded-md border transition-colors cursor-pointer ${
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

              <div className="space-y-1.5">
                <CustomSelect
                  id="checkout-transfer-bank"
                  ariaLabel="Banco o cooperativa de la transferencia"
                  size="sm"
                  searchable
                  searchPlaceholder="Buscar banco, cooperativa, Deuna!, Peigo..."
                  placeholder="Elegir banco, cooperativa o billetera..."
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

                {!addingCustomBank ? (
                  <button
                    type="button"
                    onClick={() => setAddingCustomBank(true)}
                    className="inline-flex items-center gap-1 text-[11px] font-semibold text-[#C2410C] hover:underline cursor-pointer"
                  >
                    <Plus className="w-3 h-3" />
                    <span>¿No está en la lista? Agregar entidad financiera</span>
                  </button>
                ) : (
                  <div className="flex items-center gap-1.5 pt-1">
                    <input
                      type="text"
                      value={customBankName}
                      onChange={(e) => setCustomBankName(e.target.value)}
                      placeholder="Nombre del banco o cooperativa"
                      className="flex-1 px-2.5 py-1.5 text-xs bg-white border border-[#D6D3CD] rounded-lg focus:outline-none focus:border-[#C2410C]"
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
                      className="px-3 py-1.5 text-xs font-semibold text-white bg-[#1C1917] rounded-lg cursor-pointer"
                    >
                      Usar
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setAddingCustomBank(false);
                        setCustomBankName('');
                      }}
                      className="px-2 py-1.5 text-xs text-[#57534E] cursor-pointer"
                    >
                      Cancelar
                    </button>
                  </div>
                )}
              </div>

              <div>
                <label
                  htmlFor="checkout-transfer-reference"
                  className="block text-xs font-semibold text-[#57534E] mb-1"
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
                  placeholder="Ej. 004829173 o Nro. de operación"
                  className="w-full px-3 py-2 text-sm font-mono bg-white border border-[#D6D3CD] rounded-lg text-[#18181B] focus:outline-none focus:border-[#C2410C]"
                />
              </div>
            </div>
          )}

          {/* Validation Errors */}
          {errors.length > 0 && (
            <div
              role="alert"
              className="bg-[#FEF2F2] border border-[#FECACA] rounded-lg p-3 space-y-1"
            >
              {errors.map((err) => (
                <p key={err} className="text-xs font-medium text-[#B91C1C]">
                  {err}
                </p>
              ))}
            </div>
          )}

          {/* Footer Actions */}
          <div className="pt-2 flex items-center justify-end gap-3">
            <button
              type="button"
              onClick={onClose}
              className="px-4 py-2.5 text-sm font-semibold text-[#57534E] hover:text-[#18181B] bg-[#F1EFEA] hover:bg-[#E7E4DC] rounded-lg transition-colors cursor-pointer"
            >
              Cancelar
            </button>
            <button
              type="submit"
              className="px-5 py-2.5 text-sm font-semibold text-white bg-[#C2410C] hover:bg-[#9A3412] rounded-lg transition-colors cursor-pointer"
            >
              Confirmar Pago
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
