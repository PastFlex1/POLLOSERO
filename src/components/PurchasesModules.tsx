import { Plus, Search, ShoppingBag, Trash2 } from 'lucide-react';
import { useMemo, useState } from 'react';
import { PaymentMethod, Product, Purchase, PurchaseItem, Supplier } from '../types/pos';
import {
  calculatePurchaseTotals,
  formatCurrency,
  formatPaymentLabel,
  roundMoney,
} from '../utils/posLogic';
import { CustomSelect } from './ui/CustomSelect';
import { SriIdLookupButton } from './SriIdLookupButton';
import { TablePagination, usePagination } from './ui/TablePagination';

/* ==================== 1. REGISTRAR COMPRAS ==================== */
interface RegistrarComprasViewProps {
  suppliers: Supplier[];
  products: Product[];
  onRegisterPurchase: (input: {
    supplierId: string;
    invoiceNumber: string;
    paymentMethod: PaymentMethod;
    taxRate: number;
    items: PurchaseItem[];
    notes: string;
  }) => void;
}

export function RegistrarComprasView({
  suppliers,
  products,
  onRegisterPurchase,
}: RegistrarComprasViewProps) {
  const [supplierId, setSupplierId] = useState(suppliers[0]?.id ?? '');
  const [invoiceNumber, setInvoiceNumber] = useState('');
  const [paymentMethod, setPaymentMethod] = useState<PaymentMethod>('transferencia');
  const [taxRate, setTaxRate] = useState<number>(15);
  const [notes, setNotes] = useState('');

  // Line entry
  const [selectedProductId, setSelectedProductId] = useState(products[0]?.id ?? '');
  const [lineQty, setLineQty] = useState('10');
  const [lineCost, setLineCost] = useState(String(products[0]?.cost ?? 1));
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
      },
    ]);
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
    if (items.length === 0) {
      setError('Agrega al menos un artículo a la compra.');
      return;
    }
    setError('');
    onRegisterPurchase({
      supplierId,
      invoiceNumber: invoiceNumber.trim(),
      paymentMethod,
      taxRate,
      items,
      notes: notes.trim(),
    });
    setInvoiceNumber('');
    setNotes('');
    setItems([]);
  };

  return (
    <main className="max-w-[1440px] mx-auto px-4 sm:px-6 py-6 space-y-6">
      <div>
        <h1 className="font-display text-2xl font-bold tracking-tight text-[#18181B]">
          Registrar compras
        </h1>
        <p className="text-sm text-[#6B7280] mt-1">
          Ingresa facturas de proveedores. Al guardar se actualiza automáticamente el stock y se registra el movimiento en el Kardex.
        </p>
      </div>

      <form onSubmit={handleSubmit} className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        <div className="lg:col-span-8 space-y-5">
          {/* Header fields */}
          <section className="bg-white border border-[#E5E7EB] rounded-2xl p-5 grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label htmlFor="pur-supplier" className="block text-xs font-semibold text-[#4B5563] mb-1">
                Proveedor *
              </label>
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
            </div>
            <div>
              <label htmlFor="pur-tax" className="block text-xs font-semibold text-[#4B5563] mb-1">
                Tarifa IVA compra
              </label>
              <CustomSelect
                id="pur-tax"
                value={String(taxRate)}
                onChange={(val) => setTaxRate(Number(val))}
                options={[
                  { value: '15', label: 'IVA 15%', badge: '15%' },
                  { value: '0', label: 'IVA 0% (Alimentos básicos)', badge: '0%' },
                  { value: '5', label: 'IVA 5%', badge: '5%' },
                ]}
              />
            </div>
          </section>

          {/* Add items */}
          <section className="bg-white border border-[#E5E7EB] rounded-2xl p-5 space-y-4">
            <h2 className="text-base font-bold text-[#18181B]">Detalle de artículos</h2>
            <div className="grid grid-cols-1 sm:grid-cols-12 gap-2.5 items-end">
              <div className="sm:col-span-5">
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
              <div className="sm:col-span-3">
                <label htmlFor="pur-cost" className="block text-xs font-semibold text-[#4B5563] mb-1">
                  Costo unit. ($)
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
                      <th className="py-2 px-3 text-right">Subtotal</th>
                      <th className="py-2 pl-3 text-right"></th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#F3F4F6]">
                    {items.map((item, idx) => (
                      <tr key={`${item.productId}-${idx}`}>
                        <td className="py-2.5 pr-3 font-semibold text-[#18181B]">
                          #{item.sku} · {item.productName}
                        </td>
                        <td className="py-2.5 px-3 text-right font-mono">{item.quantity}</td>
                        <td className="py-2.5 px-3 text-right font-mono">
                          {formatCurrency(item.unitCost)}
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

          <div className="space-y-1.5 text-sm border-t border-[#F3F4F6] pt-3">
            <div className="flex justify-between text-[#6B7280]">
              <span>Subtotal</span>
              <span className="font-mono">{formatCurrency(totals.subtotal)}</span>
            </div>
            <div className="flex justify-between text-[#6B7280]">
              <span>IVA ({taxRate}%)</span>
              <span className="font-mono">{formatCurrency(totals.taxAmount)}</span>
            </div>
            <div className="flex justify-between text-base font-bold text-[#18181B] pt-1">
              <span>Total compra</span>
              <span className="font-mono">{formatCurrency(totals.total)}</span>
            </div>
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
    </main>
  );
}

/* ==================== 2. HISTORIAL DE COMPRAS ==================== */
interface HistorialComprasViewProps {
  purchases: Purchase[];
  onVoidPurchase: (purchaseId: string) => void;
}

export function HistorialComprasView({
  purchases,
  onVoidPurchase,
}: HistorialComprasViewProps) {
  const [search, setSearch] = useState('');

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
              {purchasesPagination.pageItems.map((p) => (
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
                  <td className="py-3 px-4 text-right">
                    {p.status === 'registrada' && (
                      <button
                        type="button"
                        onClick={() => onVoidPurchase(p.id)}
                        className="px-2.5 py-1.5 text-xs font-semibold text-[#B91C1C] bg-[#FEF2F2] hover:bg-[#FEE2E2] rounded-lg cursor-pointer"
                      >
                        Anular
                      </button>
                    )}
                  </td>
                </tr>
              ))}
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
    </main>
  );
}

/* ==================== 3. PROVEEDORES ==================== */
interface ProveedoresViewProps {
  suppliers: Supplier[];
  onAddSupplier: (s: Omit<Supplier, 'id'>) => void;
  onDeleteSupplier: (id: string) => void;
}

export function ProveedoresView({
  suppliers,
  onAddSupplier,
  onDeleteSupplier,
}: ProveedoresViewProps) {
  const [ruc, setRuc] = useState('');
  const [name, setName] = useState('');
  const [contactName, setContactName] = useState('');
  const [phone, setPhone] = useState('');
  const [email, setEmail] = useState('');
  const [category, setCategory] = useState('Pollos y Cárnicos');
  const [address, setAddress] = useState('');
  const [lookupHint, setLookupHint] = useState('');
  const [error, setError] = useState('');
  const suppliersPagination = usePagination(suppliers, 10);

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!ruc.trim() || !name.trim()) {
      setError('Ingresa el RUC y la razón social del proveedor.');
      return;
    }
    setError('');
    onAddSupplier({
      ruc: ruc.trim(),
      name: name.trim(),
      contactName: contactName.trim(),
      phone: phone.trim(),
      email: email.trim(),
      category: category.trim(),
      address: address.trim(),
    });
    setRuc('');
    setName('');
    setContactName('');
    setPhone('');
    setEmail('');
    setAddress('');
  };

  return (
    <main className="max-w-[1440px] mx-auto px-4 sm:px-6 py-6 space-y-6">
      <div>
        <h1 className="font-display text-2xl font-bold tracking-tight text-[#18181B]">
          Proveedores
        </h1>
        <p className="text-sm text-[#6B7280] mt-1">
          Administra los proveedores de pollo, carbón, papas, bebidas y empaques.
        </p>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        <form
          onSubmit={handleSubmit}
          className="lg:col-span-4 bg-white border border-[#E5E7EB] rounded-2xl p-5 space-y-3.5"
        >
          <h2 className="text-base font-bold text-[#18181B]">Nuevo proveedor</h2>
          <div>
            <label htmlFor="sup-ruc" className="block text-xs font-semibold text-[#4B5563] mb-1">
              RUC *
            </label>
            <div className="flex items-center gap-1.5">
              <input
                id="sup-ruc"
                type="text"
                value={ruc}
                onChange={(e) => {
                  setRuc(e.target.value.replace(/\D/g, ''));
                  setLookupHint('');
                  setError('');
                }}
                placeholder="1790016919001"
                className="w-full px-3 py-2 text-sm font-mono bg-white border border-[#D1D5DB] rounded-lg"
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
            <label htmlFor="sup-name" className="block text-xs font-semibold text-[#4B5563] mb-1">
              Razón social *
            </label>
            <input
              id="sup-name"
              type="text"
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder="Ej. Avícola Santa Clara S.A."
              className="w-full px-3 py-2 text-sm bg-white border border-[#D1D5DB] rounded-lg"
            />
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label htmlFor="sup-contact" className="block text-xs font-semibold text-[#4B5563] mb-1">
                Contacto
              </label>
              <input
                id="sup-contact"
                type="text"
                value={contactName}
                onChange={(e) => setContactName(e.target.value)}
                className="w-full px-3 py-2 text-sm bg-white border border-[#D1D5DB] rounded-lg"
              />
            </div>
            <div>
              <label htmlFor="sup-phone" className="block text-xs font-semibold text-[#4B5563] mb-1">
                Teléfono
              </label>
              <input
                id="sup-phone"
                type="tel"
                value={phone}
                onChange={(e) => setPhone(e.target.value)}
                className="w-full px-3 py-2 text-sm bg-white border border-[#D1D5DB] rounded-lg"
              />
            </div>
          </div>
          <div>
            <label htmlFor="sup-email" className="block text-xs font-semibold text-[#4B5563] mb-1">
              Correo
            </label>
            <input
              id="sup-email"
              type="email"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              className="w-full px-3 py-2 text-sm bg-white border border-[#D1D5DB] rounded-lg"
            />
          </div>
          <div>
            <label htmlFor="sup-cat" className="block text-xs font-semibold text-[#4B5563] mb-1">
              Rubro
            </label>
            <input
              id="sup-cat"
              type="text"
              value={category}
              onChange={(e) => setCategory(e.target.value)}
              className="w-full px-3 py-2 text-sm bg-white border border-[#D1D5DB] rounded-lg"
            />
          </div>
          <div>
            <label htmlFor="sup-addr" className="block text-xs font-semibold text-[#4B5563] mb-1">
              Dirección
            </label>
            <input
              id="sup-addr"
              type="text"
              value={address}
              onChange={(e) => setAddress(e.target.value)}
              className="w-full px-3 py-2 text-sm bg-white border border-[#D1D5DB] rounded-lg"
            />
          </div>
          {error && (
            <p role="alert" className="text-xs font-medium text-[#B91C1C]">
              {error}
            </p>
          )}
          <button
            type="submit"
            className="w-full inline-flex items-center justify-center gap-1.5 py-2.5 px-4 text-sm font-semibold text-white bg-[#F26B21] hover:bg-[#EA580C] rounded-xl cursor-pointer"
          >
            <Plus className="w-4 h-4" />
            <span>Guardar proveedor</span>
          </button>
        </form>

        <section className="lg:col-span-8 bg-white border border-[#E5E7EB] rounded-2xl overflow-hidden">
          <div className="px-5 py-4 border-b border-[#E5E7EB]">
            <h2 className="text-base font-bold text-[#18181B]">
              Proveedores activos ({suppliers.length})
            </h2>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse text-sm">
              <thead>
                <tr className="bg-[#F9FAFB] border-b border-[#E5E7EB] text-xs font-semibold text-[#6B7280]">
                  <th className="py-3 px-4">RUC</th>
                  <th className="py-3 px-4">Proveedor</th>
                  <th className="py-3 px-4">Rubro</th>
                  <th className="py-3 px-4">Contacto</th>
                  <th className="py-3 px-4 text-right">Acciones</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#F3F4F6]">
                {suppliersPagination.pageItems.map((s) => (
                  <tr key={s.id} className="hover:bg-[#F9FAFB]">
                    <td className="py-3 px-4 font-mono text-xs font-semibold">{s.ruc}</td>
                    <td className="py-3 px-4">
                      <p className="font-semibold text-[#18181B]">{s.name}</p>
                      <p className="text-xs text-[#6B7280]">{s.address || '—'}</p>
                    </td>
                    <td className="py-3 px-4 text-xs text-[#4B5563]">{s.category}</td>
                    <td className="py-3 px-4 text-xs text-[#4B5563]">
                      <p>{s.contactName || '—'}</p>
                      <p className="text-[#6B7280]">{s.phone || s.email || '—'}</p>
                    </td>
                    <td className="py-3 px-4 text-right">
                      <button
                        type="button"
                        onClick={() => onDeleteSupplier(s.id)}
                        aria-label={`Eliminar proveedor ${s.name}`}
                        className="p-1.5 text-[#9CA3AF] hover:text-[#B91C1C] rounded-lg hover:bg-[#FEF2F2] cursor-pointer"
                      >
                        <Trash2 className="w-4 h-4" />
                      </button>
                    </td>
                  </tr>
                ))}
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
        </section>
      </div>
    </main>
  );
}
