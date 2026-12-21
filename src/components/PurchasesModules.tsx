import { Eye, Pencil, Plus, Search, ShoppingBag, Trash2, X } from 'lucide-react';
import { useEffect, useMemo, useState } from 'react';
import {
  PaymentMethod,
  Product,
  Purchase,
  PurchaseItem,
  Supplier,
  SystemConfig,
} from '../types/pos';
import {
  calculatePurchaseTotals,
  formatCurrency,
  formatPaymentLabel,
  PurchaseTotals,
  roundMoney,
} from '../utils/posLogic';
import { CustomSelect } from './ui/CustomSelect';
import { PurchaseRidePreviewModal } from './PurchaseRidePreviewModal';
import { SriIdLookupButton } from './SriIdLookupButton';
import { TablePagination, usePagination } from './ui/TablePagination';

interface SupplierFormProps {
  idPrefix: string;
  initialData?: Supplier | null;
  onSubmitSupplier: (s: Omit<Supplier, 'id'>) => Supplier | void;
  onSaved?: (created?: Supplier) => void;
  onCancel?: () => void;
}

function SupplierForm({
  idPrefix,
  initialData,
  onSubmitSupplier,
  onSaved,
  onCancel,
}: SupplierFormProps) {
  const [ruc, setRuc] = useState(initialData?.ruc ?? '');
  const [name, setName] = useState(initialData?.name ?? '');
  const [contactName, setContactName] = useState(initialData?.contactName ?? '');
  const [phone, setPhone] = useState(initialData?.phone ?? '');
  const [email, setEmail] = useState(initialData?.email ?? '');
  const [category, setCategory] = useState(initialData?.category || 'Pollos y Cárnicos');
  const [address, setAddress] = useState(initialData?.address ?? '');
  const [lookupHint, setLookupHint] = useState('');
  const [error, setError] = useState('');

  useEffect(() => {
    setRuc(initialData?.ruc ?? '');
    setName(initialData?.name ?? '');
    setContactName(initialData?.contactName ?? '');
    setPhone(initialData?.phone ?? '');
    setEmail(initialData?.email ?? '');
    setCategory(initialData?.category || 'Pollos y Cárnicos');
    setAddress(initialData?.address ?? '');
    setLookupHint('');
    setError('');
  }, [initialData]);

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!ruc.trim() || !name.trim()) {
      setError('Ingresa el RUC y la razón social del proveedor.');
      return;
    }
    setError('');
    const result = onSubmitSupplier({
      ruc: ruc.trim(),
      name: name.trim(),
      contactName: contactName.trim(),
      phone: phone.trim(),
      email: email.trim(),
      category: category.trim(),
      address: address.trim(),
    });
    if (!initialData) {
      setRuc('');
      setName('');
      setContactName('');
      setPhone('');
      setEmail('');
      setAddress('');
      setLookupHint('');
    }
    onSaved?.(result ?? undefined);
  };

  const submitText = initialData ? 'Guardar cambios' : 'Guardar proveedor';

  return (
    <form onSubmit={handleSubmit} className="space-y-3.5">
      <div>
        <label htmlFor={`${idPrefix}-ruc`} className="block text-xs font-semibold text-[#4B5563] mb-1">
          RUC *
        </label>
        <div className="flex items-center gap-1.5">
          <input
            id={`${idPrefix}-ruc`}
            type="text"
            value={ruc}
            onChange={(e) => {
              setRuc(e.target.value.replace(/\D/g, ''));
              setLookupHint('');
              setError('');
            }}
            placeholder="1790016919001"
            className="w-full px-3 py-2 text-sm font-mono bg-white border border-[#D1D5DB] rounded-lg focus:outline-none focus:border-[#F26B21]"
          />
          <SriIdLookupButton
            identificacion={ruc}
            mode="ruc"
            label="SRI"
            onSuccess={(res) => {
              setError('');
              setRuc(res.identificacion || ruc);
              setName(res.razonSocial || res.nombreCompleto || '');
              if (res.actividadEconomicaPrincipal) {
                setCategory(res.actividadEconomicaPrincipal.slice(0, 60));
              }
              setLookupHint(`Consultado en ${res.source || 'SRI'} (${res.estado || 'ACTIVO'})`);
            }}
            onError={(msg) => {
              setLookupHint('');
              setError(msg);
            }}
          />
        </div>
        {lookupHint && (
          <p className="text-[11px] font-medium text-[#15803D] mt-1">{lookupHint}</p>
        )}
      </div>

      <div>
        <label htmlFor={`${idPrefix}-name`} className="block text-xs font-semibold text-[#4B5563] mb-1">
          Razón social *
        </label>
        <input
          id={`${idPrefix}-name`}
          type="text"
          value={name}
          onChange={(e) => setName(e.target.value)}
          placeholder="Ej. Avícola Santa Clara S.A."
          className="w-full px-3 py-2 text-sm bg-white border border-[#D1D5DB] rounded-lg focus:outline-none focus:border-[#F26B21]"
        />
      </div>

      <div className="grid grid-cols-2 gap-3">
        <div>
          <label htmlFor={`${idPrefix}-contact`} className="block text-xs font-semibold text-[#4B5563] mb-1">
            Contacto
          </label>
          <input
            id={`${idPrefix}-contact`}
            type="text"
            value={contactName}
            onChange={(e) => setContactName(e.target.value)}
            className="w-full px-3 py-2 text-sm bg-white border border-[#D1D5DB] rounded-lg focus:outline-none focus:border-[#F26B21]"
          />
        </div>
        <div>
          <label htmlFor={`${idPrefix}-phone`} className="block text-xs font-semibold text-[#4B5563] mb-1">
            Teléfono
          </label>
          <input
            id={`${idPrefix}-phone`}
            type="tel"
            value={phone}
            onChange={(e) => setPhone(e.target.value)}
            className="w-full px-3 py-2 text-sm bg-white border border-[#D1D5DB] rounded-lg focus:outline-none focus:border-[#F26B21]"
          />
        </div>
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
        <div>
          <label htmlFor={`${idPrefix}-email`} className="block text-xs font-semibold text-[#4B5563] mb-1">
            Correo
          </label>
          <input
            id={`${idPrefix}-email`}
            type="email"
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            className="w-full px-3 py-2 text-sm bg-white border border-[#D1D5DB] rounded-lg focus:outline-none focus:border-[#F26B21]"
          />
        </div>
        <div>
          <label htmlFor={`${idPrefix}-cat`} className="block text-xs font-semibold text-[#4B5563] mb-1">
            Rubro
          </label>
          <input
            id={`${idPrefix}-cat`}
            type="text"
            value={category}
            onChange={(e) => setCategory(e.target.value)}
            className="w-full px-3 py-2 text-sm bg-white border border-[#D1D5DB] rounded-lg focus:outline-none focus:border-[#F26B21]"
          />
        </div>
      </div>

      <div>
        <label htmlFor={`${idPrefix}-addr`} className="block text-xs font-semibold text-[#4B5563] mb-1">
          Dirección
        </label>
        <input
          id={`${idPrefix}-addr`}
          type="text"
          value={address}
          onChange={(e) => setAddress(e.target.value)}
          className="w-full px-3 py-2 text-sm bg-white border border-[#D1D5DB] rounded-lg focus:outline-none focus:border-[#F26B21]"
        />
      </div>

      {error && (
        <p role="alert" className="text-xs font-medium text-[#B91C1C]">
          {error}
        </p>
      )}

      {onCancel ? (
        <div className="pt-2 flex items-center justify-end gap-2.5 border-t border-[#F1EFEA]">
          <button
            type="button"
            onClick={onCancel}
            className="px-4 py-2 text-xs sm:text-sm font-semibold text-[#57534E] bg-[#F1EFEA] hover:bg-[#E7E4DC] rounded-xl cursor-pointer"
          >
            Cancelar
          </button>
          <button
            type="submit"
            className="inline-flex items-center justify-center gap-1.5 py-2 px-5 text-xs sm:text-sm font-semibold text-white bg-[#F26B21] hover:bg-[#EA580C] rounded-xl cursor-pointer"
          >
            <span>{submitText}</span>
          </button>
        </div>
      ) : (
        <button
          type="submit"
          className="w-full inline-flex items-center justify-center gap-1.5 py-2.5 px-4 text-sm font-semibold text-white bg-[#F26B21] hover:bg-[#EA580C] rounded-xl cursor-pointer"
        >
          <Plus className="w-4 h-4" />
          <span>{submitText}</span>
        </button>
      )}
    </form>
  );
}

const PURCHASE_TAX_RATES = [0, 5, 15] as const;

function updatePurchaseItemField(
  items: PurchaseItem[],
  idx: number,
  field: 'quantity' | 'unitCost',
  raw: string
): PurchaseItem[] {
  const val = parseFloat(raw);
  const safe = Number.isFinite(val) && val >= 0 ? val : 0;
  return items.map((item, i) => {
    if (i !== idx) return item;
    const nextQty = field === 'quantity' ? safe : item.quantity;
    const nextCost = field === 'unitCost' ? safe : item.unitCost;
    return {
      ...item,
      quantity: nextQty,
      unitCost: nextCost,
      subtotal: roundMoney(nextQty * nextCost),
    };
  });
}

function TaxRatePills({
  value,
  onChange,
}: {
  value: number;
  onChange: (rate: number) => void;
}) {
  return (
    <div
      role="group"
      aria-label="Tarifa IVA del producto"
      className="inline-flex items-center rounded-lg bg-[#F3F4F6] p-0.5 gap-0.5"
    >
      {PURCHASE_TAX_RATES.map((rate) => {
        const active = value === rate;
        return (
          <button
            key={rate}
            type="button"
            onClick={() => onChange(rate)}
            className={`px-2 py-0.5 text-[11px] font-mono font-bold rounded-md transition-colors cursor-pointer ${
              active
                ? 'bg-[#FFF3EC] text-[#C2410C] border border-[#FED7AA] shadow-2xs'
                : 'text-[#6B7280] hover:text-[#18181B]'
            }`}
          >
            {rate}%
          </button>
        );
      })}
    </div>
  );
}

function PurchaseTotalsBreakdown({ totals }: { totals: PurchaseTotals }) {
  const taxedBuckets = totals.byRate.filter((b) => b.rate > 0);

  return (
    <div className="space-y-1.5 text-sm">
      {totals.byRate.length === 0 ? (
        <>
          <div className="flex justify-between text-[#6B7280]">
            <span>Subtotal</span>
            <span className="font-mono">{formatCurrency(0)}</span>
          </div>
          <div className="flex justify-between text-[#6B7280]">
            <span>IVA</span>
            <span className="font-mono">{formatCurrency(0)}</span>
          </div>
        </>
      ) : (
        <>
          {totals.byRate.map((b) => (
            <div key={`sub-${b.rate}`} className="flex justify-between text-xs text-[#6B7280]">
              <span>
                {b.rate === 0 ? 'Subtotal sin IVA (0%)' : `Subtotal IVA ${b.rate}%`}
              </span>
              <span className="font-mono">{formatCurrency(b.subtotal)}</span>
            </div>
          ))}
          {taxedBuckets.length === 0 ? (
            <div className="flex justify-between text-xs text-[#6B7280]">
              <span>IVA 0%</span>
              <span className="font-mono">{formatCurrency(0)}</span>
            </div>
          ) : (
            taxedBuckets.map((b) => (
              <div key={`tax-${b.rate}`} className="flex justify-between text-xs text-[#6B7280]">
                <span>IVA {b.rate}%</span>
                <span className="font-mono">{formatCurrency(b.taxAmount)}</span>
              </div>
            ))
          )}
        </>
      )}
      <div className="flex justify-between text-base font-bold text-[#18181B] pt-1 border-t border-[#E5E7EB]">
        <span>Total compra</span>
        <span className="font-mono">{formatCurrency(totals.total)}</span>
      </div>
    </div>
  );
}

/* ==================== 1. REGISTRAR COMPRAS ==================== */
interface RegistrarComprasViewProps {
  suppliers: Supplier[];
  products: Product[];
  config?: SystemConfig;
  onRegisterPurchase: (input: {
    supplierId: string;
    invoiceNumber: string;
    paymentMethod: PaymentMethod;
    taxRate: number;
    items: PurchaseItem[];
    notes: string;
    excludeFromCashRegister?: boolean;
  }) => Purchase | void;
  onAddSupplier?: (s: Omit<Supplier, 'id'>) => Supplier | void;
}

export function RegistrarComprasView({
  suppliers,
  products,
  config,
  onRegisterPurchase,
  onAddSupplier,
}: RegistrarComprasViewProps) {
  const [supplierId, setSupplierId] = useState(suppliers[0]?.id ?? '');
  const [invoiceNumber, setInvoiceNumber] = useState('');
  const [paymentMethod, setPaymentMethod] = useState<PaymentMethod>('transferencia');
  const [payFromCashDrawer, setPayFromCashDrawer] = useState(false);
  const taxRate = 15;
  const [notes, setNotes] = useState('');
  const [supplierModalOpen, setSupplierModalOpen] = useState(false);
  const [lastSavedPurchase, setLastSavedPurchase] = useState<Purchase | null>(null);
  const [previewPurchase, setPreviewPurchase] = useState<Purchase | null>(null);

  useEffect(() => {
    if (!supplierModalOpen) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setSupplierModalOpen(false);
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [supplierModalOpen]);

  // Line entry
  const [selectedProductId, setSelectedProductId] = useState(products[0]?.id ?? '');
  const [lineQty, setLineQty] = useState('10');
  const [lineCost, setLineCost] = useState(String(products[0]?.cost ?? 1));
  const [lineTaxRate, setLineTaxRate] = useState<number>(15);
  const [items, setItems] = useState<PurchaseItem[]>([]);
  const [error, setError] = useState('');

  const handleProductChange = (prodId: string) => {
    setSelectedProductId(prodId);
    const p = products.find((x) => x.id === prodId);
    if (p) setLineCost(String(p.cost));
  };

  const handleAddLine = () => {
    const product = products.find((p) => p.id === selectedProductId);
    const qty = parseFloat(lineQty);
    const cost = parseFloat(lineCost);
    if (!product || !Number.isFinite(qty) || qty <= 0 || !Number.isFinite(cost) || cost < 0) {
      setError('Verifica el producto, cantidad (> 0) y costo unitario.');
      return;
    }
    setError('');
    setItems((prev) => [
      ...prev,
      {
        productId: product.id,
        productName: product.name,
        sku: product.sku,
        quantity: qty,
        unitCost: roundMoney(cost),
        subtotal: roundMoney(qty * cost),
        taxRate: lineTaxRate,
      },
    ]);
  };

  const handleItemFieldChange = (
    idx: number,
    field: 'quantity' | 'unitCost',
    raw: string
  ) => {
    setItems((prev) => updatePurchaseItemField(prev, idx, field, raw));
  };

  const handleItemTaxChange = (idx: number, nextRate: number) => {
    setItems((prev) =>
      prev.map((item, i) => (i === idx ? { ...item, taxRate: nextRate } : item))
    );
  };

  const totals = useMemo(() => calculatePurchaseTotals(items, taxRate), [items, taxRate]);

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!supplierId) {
      setError('Selecciona un proveedor.');
      return;
    }
    if (!invoiceNumber.trim()) {
      setError('Ingresa el número de factura del proveedor.');
      return;
    }
    if (items.length === 0 || items.some((i) => i.quantity <= 0)) {
      setError('Agrega al menos un artículo con cantidad mayor a 0.');
      return;
    }
    setError('');
    const created = onRegisterPurchase({
      supplierId,
      invoiceNumber: invoiceNumber.trim(),
      paymentMethod,
      taxRate,
      items,
      notes: notes.trim(),
      excludeFromCashRegister: paymentMethod === 'efectivo' ? !payFromCashDrawer : undefined,
    });
    if (created) setLastSavedPurchase(created);
    setInvoiceNumber('');
    setNotes('');
    setItems([]);
    setPayFromCashDrawer(false);
  };

  return (
    <main className="max-w-[1440px] mx-auto px-4 sm:px-6 py-6 space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-3">
        <div>
          <h1 className="font-display text-2xl font-bold tracking-tight text-[#18181B]">
            Registrar compras
          </h1>
          <p className="text-sm text-[#6B7280] mt-1">
            Ingresa facturas de proveedores. Al guardar se actualiza automáticamente el stock y se registra el movimiento en el Kardex.
          </p>
        </div>

        {lastSavedPurchase && (
          <button
            type="button"
            onClick={() => setPreviewPurchase(lastSavedPurchase)}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-[#C2410C] bg-[#FFF3EC] hover:bg-[#FFEDD5] border border-[#FED7AA] rounded-xl cursor-pointer self-start sm:self-auto"
          >
            <Eye className="w-3.5 h-3.5" aria-hidden="true" />
            <span>Ver última orden RIDE ({lastSavedPurchase.invoiceNumber})</span>
          </button>
        )}
      </div>

      <form onSubmit={handleSubmit} className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        <div className="lg:col-span-8 space-y-5">
          {/* Header fields */}
          <section className="bg-white border border-[#E5E7EB] rounded-2xl p-5 grid grid-cols-1 sm:grid-cols-3 gap-4">
            <div>
              <label htmlFor="pur-supplier" className="block text-xs font-semibold text-[#4B5563] mb-1">
                Proveedor *
              </label>
              <div className="flex items-center gap-1.5">
                <div className="flex-1 min-w-0">
                  <CustomSelect
                    id="pur-supplier"
                    searchable
                    searchPlaceholder="Buscar proveedor o RUC..."
                    value={supplierId}
                    onChange={setSupplierId}
                    options={suppliers.map((s) => ({
                      value: s.id,
                      label: s.name,
                      badge: s.ruc,
                      sublabel: s.category,
                    }))}
                  />
                </div>
                {onAddSupplier && (
                  <button
                    type="button"
                    onClick={() => setSupplierModalOpen(true)}
                    title="Crear nuevo proveedor"
                    aria-label="Crear nuevo proveedor"
                    className="inline-flex items-center gap-1 px-3 py-2 text-xs font-semibold text-[#C2410C] bg-[#FFF3EC] hover:bg-[#FFEDD5] border border-[#FED7AA] rounded-xl transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                  >
                    <Plus className="w-3.5 h-3.5" aria-hidden="true" />
                    <span>Nuevo</span>
                  </button>
                )}
              </div>
            </div>
            <div>
              <label htmlFor="pur-invoice" className="block text-xs font-semibold text-[#4B5563] mb-1">
                N° Factura proveedor *
              </label>
              <input
                id="pur-invoice"
                type="text"
                value={invoiceNumber}
                onChange={(e) => setInvoiceNumber(e.target.value)}
                placeholder="001-002-000048392"
                className="w-full px-3 py-2 text-sm font-mono bg-white border border-[#D1D5DB] rounded-xl focus:outline-none focus:border-[#F26B21]"
              />
            </div>
            <div>
              <label htmlFor="pur-payment" className="block text-xs font-semibold text-[#4B5563] mb-1">
                Forma de pago
              </label>
              <CustomSelect
                id="pur-payment"
                value={paymentMethod}
                onChange={(val) => setPaymentMethod(val as PaymentMethod)}
                options={[
                  { value: 'transferencia', label: 'Transferencia bancaria' },
                  { value: 'efectivo', label: 'Efectivo' },
                  { value: 'tarjeta', label: 'Tarjeta' },
                ]}
              />
              {paymentMethod === 'efectivo' && (
                <label className="mt-2 flex items-center gap-2 text-xs text-[#4B5563] cursor-pointer">
                  <input
                    type="checkbox"
                    checked={payFromCashDrawer}
                    onChange={(e) => setPayFromCashDrawer(e.target.checked)}
                  />
                  <span>Descontar del cajón de efectivo de caja (turno actual)</span>
                </label>
              )}
            </div>
          </section>

          {/* Add items */}
          <section className="bg-white border border-[#E5E7EB] rounded-2xl p-5 space-y-4">
            <h2 className="text-base font-bold text-[#18181B]">Detalle de artículos</h2>
            <div className="grid grid-cols-1 sm:grid-cols-12 gap-2.5 items-end">
              <div className="sm:col-span-4">
                <label htmlFor="pur-prod" className="block text-xs font-semibold text-[#4B5563] mb-1">
                  Producto / Insumo
                </label>
                <CustomSelect
                  id="pur-prod"
                  searchable
                  searchPlaceholder="Buscar insumo o SKU..."
                  value={selectedProductId}
                  onChange={handleProductChange}
                  options={products.map((p) => ({
                    value: p.id,
                    label: p.name,
                    badge: `#${p.sku}`,
                    sublabel: `Stock actual: ${p.stock}`,
                  }))}
                />
              </div>
              <div className="sm:col-span-2">
                <label htmlFor="pur-qty" className="block text-xs font-semibold text-[#4B5563] mb-1">
                  Cantidad
                </label>
                <input
                  id="pur-qty"
                  type="number"
                  step="1"
                  min="1"
                  value={lineQty}
                  onChange={(e) => setLineQty(e.target.value)}
                  className="w-full px-3 py-2 text-sm font-mono bg-white border border-[#D1D5DB] rounded-lg"
                />
              </div>
              <div className="sm:col-span-2">
                <label htmlFor="pur-cost" className="block text-xs font-semibold text-[#4B5563] mb-1">
                  Costo ($)
                </label>
                <input
                  id="pur-cost"
                  type="number"
                  step="0.01"
                  min="0"
                  value={lineCost}
                  onChange={(e) => setLineCost(e.target.value)}
                  className="w-full px-3 py-2 text-sm font-mono bg-white border border-[#D1D5DB] rounded-lg"
                />
              </div>
              <div className="sm:col-span-2">
                <label htmlFor="pur-line-tax" className="block text-xs font-semibold text-[#4B5563] mb-1">
                  IVA %
                </label>
                <CustomSelect
                  id="pur-line-tax"
                  size="sm"
                  value={String(lineTaxRate)}
                  onChange={(val) => setLineTaxRate(Number(val))}
                  options={[
                    { value: '0', label: '0%' },
                    { value: '5', label: '5%' },
                    { value: '15', label: '15%' },
                  ]}
                />
              </div>
              <div className="sm:col-span-2">
                <button
                  type="button"
                  onClick={handleAddLine}
                  className="w-full py-2 px-3 text-xs font-semibold text-white bg-[#1C1917] hover:bg-[#292524] rounded-lg cursor-pointer"
                >
                  + Añadir
                </button>
              </div>
            </div>

            {items.length === 0 ? (
              <p className="text-xs text-[#6B7280] py-6 text-center bg-[#F9FAFB] rounded-xl border border-dashed border-[#D1D5DB]">
                Agrega uno o más productos a la factura de compra.
              </p>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-left border-collapse text-xs">
                  <thead>
                    <tr className="border-b border-[#E5E7EB] text-[#6B7280]">
                      <th className="py-2 pr-3">Producto</th>
                      <th className="py-2 px-3 text-right">Cant.</th>
                      <th className="py-2 px-3 text-right">Costo unit.</th>
                      <th className="py-2 px-3">IVA</th>
                      <th className="py-2 px-3 text-right">Subtotal</th>
                      <th className="py-2 pl-3 text-right"></th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#F3F4F6]">
                    {items.map((item, idx) => (
                      <tr key={`${item.productId}-${idx}`}>
                        <td className="py-2 pr-3 font-semibold text-[#18181B]">
                          #{item.sku} · {item.productName}
                        </td>
                        <td className="py-1.5 px-2 text-right">
                          <input
                            type="number"
                            min="0.01"
                            step="any"
                            aria-label={`Cantidad de ${item.productName}`}
                            placeholder="0"
                            value={item.quantity || ''}
                            onChange={(e) =>
                              handleItemFieldChange(idx, 'quantity', e.target.value)
                            }
                            className="w-16 px-1.5 py-1 text-right font-mono border border-[#D1D5DB] rounded bg-white focus:outline-none focus:border-[#F26B21]"
                          />
                        </td>
                        <td className="py-1.5 px-2 text-right">
                          <input
                            type="number"
                            min="0"
                            step="0.01"
                            aria-label={`Costo unitario de ${item.productName}`}
                            placeholder="0.00"
                            value={item.unitCost || ''}
                            onChange={(e) =>
                              handleItemFieldChange(idx, 'unitCost', e.target.value)
                            }
                            className="w-20 px-1.5 py-1 text-right font-mono border border-[#D1D5DB] rounded bg-white focus:outline-none focus:border-[#F26B21]"
                          />
                        </td>
                        <td className="py-2 px-3">
                          <TaxRatePills
                            value={item.taxRate ?? taxRate}
                            onChange={(nextRate) => handleItemTaxChange(idx, nextRate)}
                          />
                        </td>
                        <td className="py-2.5 px-3 text-right font-mono font-bold">
                          {formatCurrency(item.subtotal)}
                        </td>
                        <td className="py-2.5 pl-3 text-right">
                          <button
                            type="button"
                            onClick={() => setItems((prev) => prev.filter((_, i) => i !== idx))}
                            aria-label={`Quitar ${item.productName}`}
                            className="p-1 text-[#9CA3AF] hover:text-[#B91C1C] cursor-pointer"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </section>
        </div>

        {/* Summary card */}
        <aside className="lg:col-span-4 bg-white border border-[#E5E7EB] rounded-2xl p-5 space-y-4">
          <div className="flex items-center gap-2">
            <ShoppingBag className="w-4 h-4 text-[#F26B21]" />
            <h2 className="text-base font-bold text-[#18181B]">Resumen de compra</h2>
          </div>
          <div>
            <label htmlFor="pur-notes" className="block text-xs font-semibold text-[#4B5563] mb-1">
              Notas / Observaciones
            </label>
            <textarea
              id="pur-notes"
              rows={2}
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              placeholder="Ej. Entrega en bodega principal"
              className="w-full px-3 py-2 text-xs bg-white border border-[#D1D5DB] rounded-lg focus:outline-none focus:border-[#F26B21]"
            />
          </div>

          <div className="border-t border-[#F3F4F6] pt-3">
            <PurchaseTotalsBreakdown totals={totals} />
          </div>

          {error && (
            <p role="alert" className="text-xs font-medium text-[#B91C1C]">
              {error}
            </p>
          )}

          <button
            type="submit"
            className="w-full py-3 px-4 text-sm font-bold text-white bg-[#F26B21] hover:bg-[#EA580C] rounded-xl cursor-pointer"
          >
            Guardar compra e ingresar stock
          </button>
        </aside>
      </form>

      {supplierModalOpen && onAddSupplier && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="purchase-supplier-modal-title"
          className="fixed inset-0 z-50 bg-[#18181B]/50 flex items-center justify-center p-3 sm:p-4"
        >
          <div className="bg-white border border-[#E5E2DC] rounded-2xl w-full max-w-lg max-h-[92dvh] flex flex-col overflow-hidden shadow-xl">
            <div className="px-5 py-4 border-b border-[#E5E2DC] flex items-center justify-between gap-3 shrink-0">
              <div>
                <h2
                  id="purchase-supplier-modal-title"
                  className="text-base font-bold text-[#18181B]"
                >
                  Nuevo proveedor
                </h2>
                <p className="text-xs text-[#6B7280]">
                  Regístralo con consulta SRI o manualmente para usarlo en esta compra.
                </p>
              </div>
              <button
                type="button"
                onClick={() => setSupplierModalOpen(false)}
                aria-label="Cerrar ventana"
                className="p-1.5 text-[#57534E] hover:text-[#18181B] rounded-lg hover:bg-[#F1EFEA] cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="p-5 overflow-y-auto">
              <SupplierForm
                idPrefix="pur-sup-modal"
                onSubmitSupplier={onAddSupplier}
                onSaved={(created) => {
                  if (created?.id) setSupplierId(created.id);
                  setSupplierModalOpen(false);
                }}
                onCancel={() => setSupplierModalOpen(false)}
              />
            </div>
          </div>
        </div>
      )}

      <PurchaseRidePreviewModal
        purchase={previewPurchase}
        supplier={suppliers.find((s) => s.id === previewPurchase?.supplierId)}
        config={config}
        onClose={() => setPreviewPurchase(null)}
      />
    </main>
  );
}

/* ==================== 2. HISTORIAL DE COMPRAS ==================== */
export interface UpdatePurchaseInput {
  supplierId: string;
  invoiceNumber: string;
  paymentMethod: PaymentMethod;
  taxRate: number;
  items: PurchaseItem[];
  notes: string;
}

interface HistorialComprasViewProps {
  purchases: Purchase[];
  suppliers: Supplier[];
  products: Product[];
  config?: SystemConfig;
  onUpdatePurchase: (purchaseId: string, input: UpdatePurchaseInput) => void;
  onDeletePurchase: (purchaseId: string) => void;
}

export function HistorialComprasView({
  purchases,
  suppliers,
  products,
  config,
  onUpdatePurchase,
  onDeletePurchase,
}: HistorialComprasViewProps) {
  const [search, setSearch] = useState('');
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);
  const [previewPurchase, setPreviewPurchase] = useState<Purchase | null>(null);

  // Edit modal state
  const [editingPurchase, setEditingPurchase] = useState<Purchase | null>(null);
  const [editSupplierId, setEditSupplierId] = useState('');
  const [editInvoiceNumber, setEditInvoiceNumber] = useState('');
  const [editPaymentMethod, setEditPaymentMethod] = useState<PaymentMethod>('transferencia');
  const [editTaxRate, setEditTaxRate] = useState<number>(15);
  const [editNotes, setEditNotes] = useState('');
  const [editItems, setEditItems] = useState<PurchaseItem[]>([]);
  const [editSelectedProductId, setEditSelectedProductId] = useState(products[0]?.id ?? '');
  const [editLineQty, setEditLineQty] = useState('1');
  const [editLineCost, setEditLineCost] = useState('0');
  const [editLineTaxRate, setEditLineTaxRate] = useState<number>(15);
  const [editError, setEditError] = useState('');

  useEffect(() => {
    if (!editingPurchase) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setEditingPurchase(null);
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [editingPurchase]);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) return purchases;
    return purchases.filter(
      (p) =>
        p.invoiceNumber.toLowerCase().includes(q) ||
        p.supplierName.toLowerCase().includes(q) ||
        p.items.some((i) => i.productName.toLowerCase().includes(q))
    );
  }, [purchases, search]);

  const totalAmount = filtered
    .filter((p) => p.status === 'registrada')
    .reduce((sum, p) => sum + p.total, 0);

  const purchasesPagination = usePagination(filtered, 10, search);

  const openEditModal = (purchase: Purchase) => {
    setEditingPurchase(purchase);
    setEditSupplierId(purchase.supplierId || suppliers[0]?.id || '');
    setEditInvoiceNumber(purchase.invoiceNumber);
    setEditPaymentMethod(purchase.paymentMethod);
    const inferredRate =
      purchase.subtotal > 0
        ? Math.round((purchase.taxAmount / purchase.subtotal) * 100)
        : 15;
    setEditTaxRate([0, 5, 15].includes(inferredRate) ? inferredRate : 15);
    setEditLineTaxRate([0, 5, 15].includes(inferredRate) ? inferredRate : 15);
    setEditNotes(purchase.notes || '');
    setEditItems(
      purchase.items.map((i) => ({
        ...i,
        taxRate: i.taxRate ?? ([0, 5, 15].includes(inferredRate) ? inferredRate : 15),
      }))
    );
    const firstProd = products[0];
    setEditSelectedProductId(firstProd?.id ?? '');
    setEditLineQty('1');
    setEditLineCost(String(firstProd?.cost ?? 0));
    setEditError('');
  };

  const handleEditProductChange = (prodId: string) => {
    setEditSelectedProductId(prodId);
    const p = products.find((x) => x.id === prodId);
    if (p) setEditLineCost(String(p.cost));
  };

  const handleEditAddLine = () => {
    const product = products.find((p) => p.id === editSelectedProductId);
    const qty = parseFloat(editLineQty);
    const cost = parseFloat(editLineCost);
    if (!product || !Number.isFinite(qty) || qty <= 0 || !Number.isFinite(cost) || cost < 0) {
      setEditError('Verifica el producto, cantidad (> 0) y costo unitario.');
      return;
    }
    setEditError('');
    setEditItems((prev) => [
      ...prev,
      {
        productId: product.id,
        productName: product.name,
        sku: product.sku,
        quantity: qty,
        unitCost: roundMoney(cost),
        subtotal: roundMoney(qty * cost),
        taxRate: editLineTaxRate,
      },
    ]);
  };

  const handleEditLineTaxChange = (idx: number, nextRate: number) => {
    setEditItems((prev) =>
      prev.map((item, i) => (i === idx ? { ...item, taxRate: nextRate } : item))
    );
  };

  const handleEditLineChange = (idx: number, field: 'quantity' | 'unitCost', raw: string) => {
    setEditItems((prev) => updatePurchaseItemField(prev, idx, field, raw));
  };

  const editTotals = useMemo(
    () => calculatePurchaseTotals(editItems, editTaxRate),
    [editItems, editTaxRate]
  );

  const handleEditSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingPurchase) return;
    if (!editSupplierId) {
      setEditError('Selecciona un proveedor.');
      return;
    }
    if (!editInvoiceNumber.trim()) {
      setEditError('Ingresa el número de factura del proveedor.');
      return;
    }
    if (editItems.length === 0 || editItems.some((i) => i.quantity <= 0)) {
      setEditError('La compra debe tener al menos un artículo con cantidad mayor a 0.');
      return;
    }
    onUpdatePurchase(editingPurchase.id, {
      supplierId: editSupplierId,
      invoiceNumber: editInvoiceNumber.trim(),
      paymentMethod: editPaymentMethod,
      taxRate: editTaxRate,
      items: editItems,
      notes: editNotes.trim(),
    });
    setEditingPurchase(null);
  };

  return (
    <main className="max-w-[1440px] mx-auto px-4 sm:px-6 py-6 space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-3">
        <div>
          <h1 className="font-display text-2xl font-bold tracking-tight text-[#18181B]">
            Historial de compras
          </h1>
          <p className="text-sm text-[#6B7280] mt-1 tabular-nums">
            {filtered.length} registro(s) · Total vigente:{' '}
            <span className="font-mono font-bold text-[#18181B]">
              {formatCurrency(totalAmount)}
            </span>
          </p>
        </div>

        <div className="relative w-full sm:w-72">
          <Search className="w-4 h-4 text-[#9CA3AF] absolute left-3 top-1/2 -translate-y-1/2" />
          <input
            type="search"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Buscar factura, proveedor o producto..."
            className="w-full pl-9 pr-3 py-2 text-sm bg-white border border-[#E5E7EB] rounded-xl focus:outline-none focus:border-[#F26B21]"
          />
        </div>
      </div>

      <section className="bg-white border border-[#E5E7EB] rounded-2xl overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse text-sm">
            <thead>
              <tr className="bg-[#F9FAFB] border-b border-[#E5E7EB] text-xs font-semibold text-[#6B7280]">
                <th className="py-3 px-4">Factura</th>
                <th className="py-3 px-4">Proveedor</th>
                <th className="py-3 px-4">Artículos</th>
                <th className="py-3 px-4">Pago</th>
                <th className="py-3 px-4">Estado</th>
                <th className="py-3 px-4 text-right">Total</th>
                <th className="py-3 px-4 text-right">Acciones</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#F3F4F6]">
              {purchasesPagination.pageItems.map((p) => {
                const isConfirmingDelete = confirmDeleteId === p.id;
                return (
                <tr key={p.id} className="hover:bg-[#F9FAFB]">
                  <td className="py-3 px-4 font-mono text-xs font-bold text-[#18181B]">
                    {p.invoiceNumber}
                    <span className="block font-normal text-[#6B7280]">
                      {new Intl.DateTimeFormat('es-EC', {
                        dateStyle: 'short',
                        timeStyle: 'short',
                      }).format(new Date(p.createdAt))}
                    </span>
                  </td>
                  <td className="py-3 px-4 font-semibold text-[#18181B]">{p.supplierName}</td>
                  <td className="py-3 px-4 text-xs text-[#4B5563] max-w-xs truncate">
                    {p.items.map((i) => `${i.quantity}× ${i.productName}`).join(', ')}
                  </td>
                  <td className="py-3 px-4 text-xs text-[#4B5563]">
                    {formatPaymentLabel(p.paymentMethod)}
                  </td>
                  <td className="py-3 px-4 text-xs font-bold">
                    <span
                      className={
                        p.status === 'registrada' ? 'text-[#15803D]' : 'text-[#B91C1C]'
                      }
                    >
                      {p.status === 'registrada' ? 'Registrada' : 'Anulada'}
                    </span>
                  </td>
                  <td className="py-3 px-4 text-right font-mono font-bold text-[#18181B]">
                    {formatCurrency(p.total)}
                  </td>
                  <td className="py-3 px-4 text-right whitespace-nowrap space-x-1.5">
                    <button
                      type="button"
                      onClick={() => setPreviewPurchase(p)}
                      title="Previsualizar orden de compra tipo RIDE"
                      aria-label={`Ver orden de compra RIDE ${p.invoiceNumber}`}
                      className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-semibold text-[#C2410C] bg-[#FFF7ED] hover:bg-[#FFEDD5] rounded-lg cursor-pointer"
                    >
                      <Eye className="w-3.5 h-3.5" aria-hidden="true" />
                      <span>Ver RIDE</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => openEditModal(p)}
                      aria-label={`Editar compra ${p.invoiceNumber}`}
                      className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-semibold text-[#18181B] bg-[#F1EFEA] hover:bg-[#E7E4DC] rounded-lg cursor-pointer"
                    >
                      <Pencil className="w-3.5 h-3.5" aria-hidden="true" />
                      <span>Editar</span>
                    </button>
                    {isConfirmingDelete ? (
                      <>
                        <button
                          type="button"
                          onClick={() => {
                            onDeletePurchase(p.id);
                            setConfirmDeleteId(null);
                          }}
                          className="px-2.5 py-1.5 text-xs font-semibold text-white bg-[#B91C1C] hover:bg-[#991B1B] rounded-lg cursor-pointer"
                        >
                          Confirmar
                        </button>
                        <button
                          type="button"
                          onClick={() => setConfirmDeleteId(null)}
                          className="px-2 py-1.5 text-xs font-semibold text-[#57534E] bg-[#F3F4F6] hover:bg-[#E5E7EB] rounded-lg cursor-pointer"
                        >
                          No
                        </button>
                      </>
                    ) : (
                      <button
                        type="button"
                        onClick={() => setConfirmDeleteId(p.id)}
                        aria-label={`Eliminar compra ${p.invoiceNumber}`}
                        className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-semibold text-[#B91C1C] bg-[#FEF2F2] hover:bg-[#FEE2E2] rounded-lg cursor-pointer"
                      >
                        <Trash2 className="w-3.5 h-3.5" aria-hidden="true" />
                        <span>Eliminar</span>
                      </button>
                    )}
                  </td>
                </tr>
                );
              })}
            </tbody>
          </table>
        </div>
        <TablePagination
          page={purchasesPagination.page}
          totalPages={purchasesPagination.totalPages}
          totalItems={purchasesPagination.totalItems}
          startIndex={purchasesPagination.startIndex}
          endIndex={purchasesPagination.endIndex}
          onPageChange={purchasesPagination.setPage}
          itemLabel="compras"
        />
      </section>

      {/* Edit Purchase Modal */}
      {editingPurchase && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="edit-purchase-modal-title"
          className="fixed inset-0 z-50 bg-[#18181B]/50 flex items-center justify-center p-3 sm:p-4"
        >
          <div className="bg-white border border-[#E5E2DC] rounded-2xl w-full max-w-2xl max-h-[94dvh] flex flex-col overflow-hidden shadow-xl">
            <div className="px-5 py-4 border-b border-[#E5E2DC] flex items-center justify-between gap-3 shrink-0">
              <div>
                <h2
                  id="edit-purchase-modal-title"
                  className="text-base font-bold text-[#18181B]"
                >
                  Editar compra {editingPurchase.invoiceNumber}
                </h2>
                <p className="text-xs text-[#6B7280]">
                  Los cambios en cantidades actualizan automáticamente el stock y Kardex.
                </p>
              </div>
              <button
                type="button"
                onClick={() => setEditingPurchase(null)}
                aria-label="Cerrar edición de compra"
                className="p-1.5 text-[#57534E] hover:text-[#18181B] rounded-lg hover:bg-[#F1EFEA] cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <form onSubmit={handleEditSubmit} className="p-5 space-y-4 overflow-y-auto">
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <div>
                  <label htmlFor="edit-pur-sup" className="block text-xs font-semibold text-[#4B5563] mb-1">
                    Proveedor *
                  </label>
                  <CustomSelect
                    id="edit-pur-sup"
                    searchable
                    value={editSupplierId}
                    onChange={setEditSupplierId}
                    options={suppliers.map((s) => ({
                      value: s.id,
                      label: s.name,
                      badge: s.ruc,
                    }))}
                  />
                </div>
                <div>
                  <label htmlFor="edit-pur-inv" className="block text-xs font-semibold text-[#4B5563] mb-1">
                    N° Factura proveedor *
                  </label>
                  <input
                    id="edit-pur-inv"
                    type="text"
                    value={editInvoiceNumber}
                    onChange={(e) => setEditInvoiceNumber(e.target.value)}
                    className="w-full px-3 py-2 text-sm font-mono bg-white border border-[#D1D5DB] rounded-xl focus:outline-none focus:border-[#F26B21]"
                  />
                </div>
                <div>
                  <label htmlFor="edit-pur-pay" className="block text-xs font-semibold text-[#4B5563] mb-1">
                    Forma de pago
                  </label>
                  <CustomSelect
                    id="edit-pur-pay"
                    value={editPaymentMethod}
                    onChange={(val) => setEditPaymentMethod(val as PaymentMethod)}
                    options={[
                      { value: 'transferencia', label: 'Transferencia bancaria' },
                      { value: 'efectivo', label: 'Efectivo' },
                      { value: 'tarjeta', label: 'Tarjeta' },
                    ]}
                  />
                </div>
              </div>

              <div className="space-y-2.5 border border-[#E5E7EB] rounded-xl p-3.5 bg-[#FAF9F7]">
                <p className="text-xs font-bold text-[#18181B]">Artículos de la compra</p>
                <div className="grid grid-cols-1 sm:grid-cols-12 gap-2 items-end">
                  <div className="sm:col-span-4">
                    <label htmlFor="edit-pur-prod" className="block text-[11px] font-semibold text-[#4B5563] mb-1">
                      Agregar producto
                    </label>
                    <CustomSelect
                      id="edit-pur-prod"
                      size="sm"
                      searchable
                      value={editSelectedProductId}
                      onChange={handleEditProductChange}
                      options={products.map((p) => ({
                        value: p.id,
                        label: p.name,
                        badge: `#${p.sku}`,
                      }))}
                    />
                  </div>
                  <div className="sm:col-span-2">
                    <label htmlFor="edit-pur-qty" className="block text-[11px] font-semibold text-[#4B5563] mb-1">
                      Cant.
                    </label>
                    <input
                      id="edit-pur-qty"
                      type="number"
                      step="1"
                      min="1"
                      value={editLineQty}
                      onChange={(e) => setEditLineQty(e.target.value)}
                      className="w-full px-2.5 py-1.5 text-xs font-mono bg-white border border-[#D1D5DB] rounded-lg"
                    />
                  </div>
                  <div className="sm:col-span-2">
                    <label htmlFor="edit-pur-cost" className="block text-[11px] font-semibold text-[#4B5563] mb-1">
                      Costo ($)
                    </label>
                    <input
                      id="edit-pur-cost"
                      type="number"
                      step="0.01"
                      min="0"
                      value={editLineCost}
                      onChange={(e) => setEditLineCost(e.target.value)}
                      className="w-full px-2.5 py-1.5 text-xs font-mono bg-white border border-[#D1D5DB] rounded-lg"
                    />
                  </div>
                  <div className="sm:col-span-2">
                    <label htmlFor="edit-pur-line-tax" className="block text-[11px] font-semibold text-[#4B5563] mb-1">
                      IVA %
                    </label>
                    <CustomSelect
                      id="edit-pur-line-tax"
                      size="sm"
                      value={String(editLineTaxRate)}
                      onChange={(val) => setEditLineTaxRate(Number(val))}
                      options={[
                        { value: '0', label: '0%' },
                        { value: '5', label: '5%' },
                        { value: '15', label: '15%' },
                      ]}
                    />
                  </div>
                  <div className="sm:col-span-2">
                    <button
                      type="button"
                      onClick={handleEditAddLine}
                      className="w-full py-1.5 px-2.5 text-xs font-semibold text-white bg-[#1C1917] hover:bg-[#292524] rounded-lg cursor-pointer"
                    >
                      + Añadir
                    </button>
                  </div>
                </div>

                {editItems.length > 0 && (
                  <div className="overflow-x-auto bg-white border border-[#E5E7EB] rounded-lg">
                    <table className="w-full text-left border-collapse text-xs">
                      <thead>
                        <tr className="border-b border-[#E5E7EB] text-[#6B7280] bg-[#F9FAFB]">
                          <th className="py-2 px-3">Producto</th>
                          <th className="py-2 px-2 text-right w-20">Cant.</th>
                          <th className="py-2 px-2 text-right w-24">Costo unit.</th>
                          <th className="py-2 px-2">IVA</th>
                          <th className="py-2 px-3 text-right">Subtotal</th>
                          <th className="py-2 px-2"></th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-[#F3F4F6]">
                        {editItems.map((item, idx) => (
                          <tr key={`${item.productId}-${idx}`}>
                            <td className="py-2 px-3 font-semibold text-[#18181B]">
                              #{item.sku} · {item.productName}
                            </td>
                            <td className="py-1.5 px-2 text-right">
                              <input
                                type="number"
                                min="0.01"
                                step="any"
                                aria-label={`Cantidad de ${item.productName}`}
                                placeholder="0"
                                value={item.quantity || ''}
                                onChange={(e) =>
                                  handleEditLineChange(idx, 'quantity', e.target.value)
                                }
                                className="w-16 px-1.5 py-1 text-right font-mono border border-[#D1D5DB] rounded bg-white"
                              />
                            </td>
                            <td className="py-1.5 px-2 text-right">
                              <input
                                type="number"
                                min="0"
                                step="0.01"
                                aria-label={`Costo de ${item.productName}`}
                                placeholder="0.00"
                                value={item.unitCost || ''}
                                onChange={(e) =>
                                  handleEditLineChange(idx, 'unitCost', e.target.value)
                                }
                                className="w-20 px-1.5 py-1 text-right font-mono border border-[#D1D5DB] rounded bg-white"
                              />
                            </td>
                            <td className="py-1.5 px-2">
                              <TaxRatePills
                                value={item.taxRate ?? editTaxRate}
                                onChange={(nextRate) => handleEditLineTaxChange(idx, nextRate)}
                              />
                            </td>
                            <td className="py-2 px-3 text-right font-mono font-bold">
                              {formatCurrency(item.subtotal)}
                            </td>
                            <td className="py-2 px-2 text-right">
                              <button
                                type="button"
                                onClick={() =>
                                  setEditItems((prev) => prev.filter((_, i) => i !== idx))
                                }
                                aria-label={`Quitar ${item.productName}`}
                                className="p-1 text-[#9CA3AF] hover:text-[#B91C1C] cursor-pointer"
                              >
                                <Trash2 className="w-3.5 h-3.5" />
                              </button>
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                )}
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 items-start">
                <div>
                  <label htmlFor="edit-pur-notes" className="block text-xs font-semibold text-[#4B5563] mb-1">
                    Notas / Observaciones
                  </label>
                  <input
                    id="edit-pur-notes"
                    type="text"
                    value={editNotes}
                    onChange={(e) => setEditNotes(e.target.value)}
                    className="w-full px-3 py-2 text-xs bg-white border border-[#D1D5DB] rounded-lg"
                  />
                </div>
                <div className="bg-[#FAF9F7] border border-[#E5E7EB] rounded-xl p-3">
                  <PurchaseTotalsBreakdown totals={editTotals} />
                </div>
              </div>

              {editError && (
                <p role="alert" className="text-xs font-medium text-[#B91C1C]">
                  {editError}
                </p>
              )}

              <div className="pt-2 flex items-center justify-end gap-2.5 border-t border-[#F1EFEA]">
                <button
                  type="button"
                  onClick={() => setEditingPurchase(null)}
                  className="px-4 py-2 text-xs sm:text-sm font-semibold text-[#57534E] bg-[#F1EFEA] hover:bg-[#E7E4DC] rounded-xl cursor-pointer"
                >
                  Cancelar
                </button>
                <button
                  type="submit"
                  className="px-5 py-2 text-xs sm:text-sm font-semibold text-white bg-[#F26B21] hover:bg-[#EA580C] rounded-xl cursor-pointer"
                >
                  Guardar cambios
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      <PurchaseRidePreviewModal
        purchase={previewPurchase}
        supplier={suppliers.find((s) => s.id === previewPurchase?.supplierId)}
        config={config}
        onClose={() => setPreviewPurchase(null)}
      />
    </main>
  );
}

/* ==================== 3. PROVEEDORES ==================== */
interface ProveedoresViewProps {
  suppliers: Supplier[];
  onAddSupplier: (s: Omit<Supplier, 'id'>) => Supplier | void;
  onUpdateSupplier: (id: string, updates: Omit<Supplier, 'id'>) => void;
  onDeleteSupplier: (id: string) => void;
}

export function ProveedoresView({
  suppliers,
  onAddSupplier,
  onUpdateSupplier,
  onDeleteSupplier,
}: ProveedoresViewProps) {
  const [search, setSearch] = useState('');
  const [modalOpen, setModalOpen] = useState(false);
  const [editingSupplier, setEditingSupplier] = useState<Supplier | null>(null);
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);

  useEffect(() => {
    if (!modalOpen) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setModalOpen(false);
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [modalOpen]);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) return suppliers;
    return suppliers.filter(
      (s) =>
        s.name.toLowerCase().includes(q) ||
        s.ruc.toLowerCase().includes(q) ||
        s.category.toLowerCase().includes(q) ||
        s.contactName.toLowerCase().includes(q)
    );
  }, [suppliers, search]);

  const suppliersPagination = usePagination(filtered, 10, search);

  const openCreateModal = () => {
    setEditingSupplier(null);
    setModalOpen(true);
  };

  const openEditModal = (supplier: Supplier) => {
    setEditingSupplier(supplier);
    setModalOpen(true);
  };

  return (
    <main className="max-w-[1440px] mx-auto px-4 sm:px-6 py-6 space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-3">
        <div>
          <h1 className="font-display text-2xl font-bold tracking-tight text-[#18181B]">
            Proveedores
          </h1>
          <p className="text-sm text-[#6B7280] mt-1">
            Administra los proveedores de pollo, carbón, papas, bebidas y empaques.
          </p>
        </div>

        <button
          type="button"
          onClick={openCreateModal}
          className="inline-flex items-center justify-center gap-1.5 py-2.5 px-4 text-sm font-semibold text-white bg-[#F26B21] hover:bg-[#EA580C] rounded-xl transition-colors cursor-pointer self-start sm:self-auto"
        >
          <Plus className="w-4 h-4" aria-hidden="true" />
          <span>Nuevo proveedor</span>
        </button>
      </div>

      <section className="bg-white border border-[#E5E7EB] rounded-2xl overflow-hidden">
        <div className="p-4 border-b border-[#E5E7EB] flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <h2 className="text-base font-bold text-[#18181B]">
            Proveedores activos ({filtered.length})
          </h2>
          <div className="relative w-full sm:w-72">
            <Search className="w-4 h-4 text-[#9CA3AF] absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="search"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Buscar RUC, proveedor o rubro..."
              className="w-full pl-9 pr-3 py-1.5 text-sm bg-[#F9FAFB] border border-[#E5E7EB] rounded-lg focus:outline-none focus:border-[#F26B21]"
            />
          </div>
        </div>

        {filtered.length === 0 ? (
          <div className="py-12 px-6 text-center text-sm text-[#6B7280]">
            No se encontraron proveedores que coincidan con la búsqueda.
          </div>
        ) : (
          <>
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse text-sm">
                <thead>
                  <tr className="bg-[#F9FAFB] border-b border-[#E5E7EB] text-xs font-semibold text-[#6B7280]">
                    <th className="py-3 px-4">RUC</th>
                    <th className="py-3 px-4">Proveedor / Dirección</th>
                    <th className="py-3 px-4">Rubro</th>
                    <th className="py-3 px-4">Contacto</th>
                    <th className="py-3 px-4 text-right">Acciones</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#F3F4F6]">
                  {suppliersPagination.pageItems.map((s) => {
                    const isConfirming = confirmDeleteId === s.id;
                    return (
                      <tr key={s.id} className="hover:bg-[#F9FAFB]">
                        <td className="py-3 px-4 font-mono text-xs font-semibold text-[#18181B] whitespace-nowrap">
                          {s.ruc}
                        </td>
                        <td className="py-3 px-4">
                          <p className="font-semibold text-[#18181B]">{s.name}</p>
                          <p className="text-xs text-[#6B7280]">{s.address || 'Sin dirección'}</p>
                        </td>
                        <td className="py-3 px-4 text-xs text-[#4B5563]">{s.category}</td>
                        <td className="py-3 px-4 text-xs text-[#4B5563]">
                          <p>{s.contactName || '—'}</p>
                          <p className="text-[#6B7280]">{s.phone || s.email || '—'}</p>
                        </td>
                        <td className="py-3 px-4 text-right whitespace-nowrap space-x-1.5">
                          <button
                            type="button"
                            onClick={() => openEditModal(s)}
                            aria-label={`Editar proveedor ${s.name}`}
                            className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-semibold text-[#18181B] bg-[#F1EFEA] hover:bg-[#E7E4DC] rounded-lg cursor-pointer"
                          >
                            <Pencil className="w-3.5 h-3.5" aria-hidden="true" />
                            <span>Editar</span>
                          </button>
                          {isConfirming ? (
                            <>
                              <button
                                type="button"
                                onClick={() => {
                                  onDeleteSupplier(s.id);
                                  setConfirmDeleteId(null);
                                }}
                                className="px-2.5 py-1.5 text-xs font-semibold text-white bg-[#B91C1C] hover:bg-[#991B1B] rounded-lg cursor-pointer"
                              >
                                Confirmar
                              </button>
                              <button
                                type="button"
                                onClick={() => setConfirmDeleteId(null)}
                                className="px-2 py-1.5 text-xs font-semibold text-[#57534E] bg-[#F3F4F6] hover:bg-[#E5E7EB] rounded-lg cursor-pointer"
                              >
                                No
                              </button>
                            </>
                          ) : (
                            <button
                              type="button"
                              onClick={() => setConfirmDeleteId(s.id)}
                              aria-label={`Eliminar proveedor ${s.name}`}
                              className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-semibold text-[#B91C1C] bg-[#FEF2F2] hover:bg-[#FEE2E2] rounded-lg cursor-pointer"
                            >
                              <Trash2 className="w-3.5 h-3.5" aria-hidden="true" />
                              <span>Eliminar</span>
                            </button>
                          )}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
            <TablePagination
              page={suppliersPagination.page}
              totalPages={suppliersPagination.totalPages}
              totalItems={suppliersPagination.totalItems}
              startIndex={suppliersPagination.startIndex}
              endIndex={suppliersPagination.endIndex}
              onPageChange={suppliersPagination.setPage}
              itemLabel="proveedores"
            />
          </>
        )}
      </section>

      {/* Modal: Nuevo / Editar Proveedor */}
      {modalOpen && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="supplier-modal-title"
          className="fixed inset-0 z-50 bg-[#18181B]/50 flex items-center justify-center p-3 sm:p-4"
        >
          <div className="bg-white border border-[#E5E2DC] rounded-2xl w-full max-w-lg max-h-[92dvh] flex flex-col overflow-hidden shadow-xl">
            <div className="px-5 py-4 border-b border-[#E5E2DC] flex items-center justify-between gap-3 shrink-0">
              <div>
                <h2
                  id="supplier-modal-title"
                  className="text-base font-bold text-[#18181B]"
                >
                  {editingSupplier ? 'Editar proveedor' : 'Nuevo proveedor'}
                </h2>
                <p className="text-xs text-[#6B7280]">
                  {editingSupplier
                    ? 'Actualiza los datos de contacto, RUC o rubro del proveedor.'
                    : 'Regístralo con consulta SRI o ingresando los datos manualmente.'}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setModalOpen(false)}
                aria-label="Cerrar ventana"
                className="p-1.5 text-[#57534E] hover:text-[#18181B] rounded-lg hover:bg-[#F1EFEA] cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="p-5 overflow-y-auto">
              <SupplierForm
                idPrefix="sup-modal"
                initialData={editingSupplier}
                onSubmitSupplier={(payload) => {
                  if (editingSupplier) {
                    onUpdateSupplier(editingSupplier.id, payload);
                    return undefined;
                  }
                  return onAddSupplier(payload);
                }}
                onSaved={() => setModalOpen(false)}
                onCancel={() => setModalOpen(false)}
              />
            </div>
          </div>
        </div>
      )}
    </main>
  );
}
