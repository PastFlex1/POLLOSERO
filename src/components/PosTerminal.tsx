import {
  Minus,
  PencilLine,
  Plus,
  ScanBarcode,
  Search,
  ShoppingCart,
  Trash2,
  X,
} from 'lucide-react';
import { useEffect, useMemo, useRef, useState } from 'react';
import { QUICK_CUT_NOTES } from '../data/seedData';
import {
  CartItem,
  CategoryId,
  CategoryItem,
  Customer,
  Product,
  Promotion,
  ServiceType,
} from '../types/pos';
import {
  calculateCartTotals,
  calculateInvoiceTax,
  findProductByScanCode,
  formatChickenCount,
  formatCurrency,
} from '../utils/posLogic';
import { ProductVisual } from './ProductVisual';
import { SriIdLookupButton } from './SriIdLookupButton';
import { CustomSelect } from './ui/CustomSelect';

interface PosTerminalProps {
  products: Product[];
  categories: CategoryItem[];
  customers: Customer[];
  promotions: Promotion[];
  ovenAvailable: number;
  cart: CartItem[];
  serviceType: ServiceType;
  tableNumber: number;
  selectedCustomerId?: string;
  customerName: string;
  customerPhone: string;
  deliveryAddress: string;
  discountPercent: number;
  documentType?: '01' | '02';
  taxRate?: number;
  pricesIncludeTax?: boolean;
  heldTicketsCount: number;
  pendingKitchenCount: number;
  onAddProduct: (product: Product) => void;
  onUpdateQuantity: (cartItemId: string, delta: number) => void;
  onRemoveItem: (cartItemId: string) => void;
  onUpdateItemNote: (cartItemId: string, note: string) => void;
  onClearCart: () => void;
  onServiceTypeChange: (type: ServiceType) => void;
  onTableNumberChange: (table: number) => void;
  onSelectCustomer: (customer: Customer) => void;
  onQuickCreateCustomer?: (c: Omit<Customer, 'id' | 'createdAt'>) => Customer;
  onCustomerNameChange: (val: string) => void;
  onCustomerPhoneChange: (val: string) => void;
  onDeliveryAddressChange: (val: string) => void;
  onDiscountPercentChange: (pct: number) => void;
  onDocumentTypeChange?: (docType: '01' | '02') => void;
  onOpenCheckout: () => void;
  onOpenHeldTickets: () => void;
  onOpenKitchenOrders: () => void;
  onScanNotFound: (code: string) => void;
}

const SERVICE_OPTIONS: { id: ServiceType; label: string }[] = [
  { id: 'para_llevar', label: 'Para llevar' },
  { id: 'mesa', label: 'Mesa' },
  { id: 'domicilio', label: 'Domicilio' },
];

const DISCOUNT_OPTIONS = [0, 5, 10, 15];

export function PosTerminal({
  products,
  categories,
  customers,
  promotions,
  ovenAvailable,
  cart,
  serviceType,
  tableNumber,
  selectedCustomerId,
  customerName,
  customerPhone,
  deliveryAddress,
  discountPercent,
  documentType = '01',
  taxRate = 15,
  pricesIncludeTax = true,
  heldTicketsCount,
  pendingKitchenCount,
  onAddProduct,
  onUpdateQuantity,
  onRemoveItem,
  onUpdateItemNote,
  onClearCart,
  onServiceTypeChange,
  onTableNumberChange,
  onSelectCustomer,
  onQuickCreateCustomer,
  onCustomerNameChange,
  onCustomerPhoneChange,
  onDeliveryAddressChange,
  onDiscountPercentChange,
  onDocumentTypeChange,
  onOpenCheckout,
  onOpenHeldTickets,
  onOpenKitchenOrders,
  onScanNotFound,
}: PosTerminalProps) {
  const [selectedCategory, setSelectedCategory] = useState<'todos' | CategoryId>('todos');
  const [searchQuery, setSearchQuery] = useState('');
  const [editingNoteId, setEditingNoteId] = useState<string | null>(null);
  const [editingCustomer, setEditingCustomer] = useState(false);
  const [scanOpen, setScanOpen] = useState(false);
  const [scanCode, setScanCode] = useState('');
  const [quickSriId, setQuickSriId] = useState('');
  const [quickSriFeedback, setQuickSriFeedback] = useState('');
  const [mobileTicketOpen, setMobileTicketOpen] = useState(false);
  const searchInputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (!mobileTicketOpen) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setMobileTicketOpen(false);
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [mobileTicketOpen]);

  const visibleCategories = useMemo(
    () => [
      { id: 'todos', label: 'Todos' },
      ...categories.filter((c) => c.active).map((c) => ({ id: c.id, label: c.label })),
    ],
    [categories]
  );

  const activePercentPromos = useMemo(
    () => promotions.filter((p) => p.active && p.type === 'porcentaje'),
    [promotions]
  );

  const filteredProducts = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return products.filter((p) => {
      const matchCategory = selectedCategory === 'todos' || p.category === selectedCategory;
      const matchSearch =
        !q ||
        p.name.toLowerCase().includes(q) ||
        p.sku.toLowerCase().includes(q) ||
        p.description.toLowerCase().includes(q);
      return matchCategory && matchSearch;
    });
  }, [products, selectedCategory, searchQuery]);

  const totals = useMemo(
    () => calculateCartTotals(cart, discountPercent),
    [cart, discountPercent]
  );

  const effectiveTaxRate = documentType === '02' ? 0 : taxRate;
  const taxBreakdown = useMemo(
    () => calculateInvoiceTax(totals.total, effectiveTaxRate, pricesIncludeTax),
    [totals.total, effectiveTaxRate, pricesIncludeTax]
  );

  const exceedsStock = totals.totalChickenUnits > ovenAvailable;

  const handleSearchSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = searchQuery.trim();
    if (!trimmed) return;
    const match = findProductByScanCode(products, trimmed);
    if (match) {
      onAddProduct(match);
      setSearchQuery('');
      return;
    }
    if (filteredProducts.length === 1 && filteredProducts[0].available) {
      onAddProduct(filteredProducts[0]);
      setSearchQuery('');
    }
  };

  const handleScanSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const match = findProductByScanCode(products, scanCode);
    if (match) {
      onAddProduct(match);
      setScanCode('');
      setScanOpen(false);
    } else if (scanCode.trim()) {
      onScanNotFound(scanCode.trim());
    }
  };

  const customerHeadline =
    serviceType === 'mesa'
      ? `MESA ${tableNumber}${customerName.trim() ? ` · ${customerName.trim().toUpperCase()}` : ''}`
      : serviceType === 'domicilio'
      ? (customerName.trim() || 'PEDIDO A DOMICILIO').toUpperCase()
      : (customerName.trim() || 'PÚBLICO EN GENERAL').toUpperCase();

  const customerSubline =
    serviceType === 'mesa'
      ? 'Servicio en comedor'
      : serviceType === 'domicilio'
      ? deliveryAddress.trim() || 'Falta capturar dirección'
      : 'Lista 1 · Para llevar';

  return (
    <div className="w-full min-h-[calc(100dvh-3.5rem)] bg-[#F4F5F7] flex flex-col lg:flex-row">
      {/* LEFT WORKSPACE (~70%): Categories, Search+SCAN, Responsive Full-Bleed Tile Grid */}
      <section
        aria-label="Catálogo de productos"
        className="flex-1 min-w-0 px-3 sm:px-5 py-3.5 pb-24 lg:pb-5 space-y-3"
      >
        {/* Row 1: Category Filter Pills (Horizontal swipe on mobile, wrap on sm+) */}
        <div
          role="tablist"
          aria-label="Categorías del menú"
          className="flex items-center gap-2 overflow-x-auto no-scrollbar pb-0.5 sm:flex-wrap sm:overflow-visible"
        >
          {visibleCategories.map((cat) => {
            const active = selectedCategory === cat.id;
            return (
              <button
                key={cat.id}
                type="button"
                role="tab"
                aria-selected={active}
                onClick={() => setSelectedCategory(cat.id)}
                className={`px-3.5 sm:px-4 py-1.5 text-xs font-semibold rounded-full border transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                  active
                    ? 'bg-[#FFF3EC] border-[#F26B21] text-[#C2410C]'
                    : 'bg-white border-[#E5E7EB] text-[#4B5563] hover:border-[#D1D5DB] hover:text-[#18181B]'
                }`}
              >
                {cat.label}
              </button>
            );
          })}
        </div>

        {/* Row 2: Wide Search Input + Orange Search Button + SCAN Button */}
        <div className="flex items-stretch gap-2 min-w-0">
          <form onSubmit={handleSearchSubmit} className="flex-1 min-w-0 flex items-stretch gap-2">
            <div className="relative flex-1 min-w-0">
              <label htmlFor="pos-product-search" className="sr-only">
                Buscar o escanear artículo por nombre o código
              </label>
              <Search
                className="w-4 h-4 text-[#9CA3AF] absolute left-3 sm:left-3.5 top-1/2 -translate-y-1/2 pointer-events-none"
                aria-hidden="true"
              />
              <input
                ref={searchInputRef}
                id="pos-product-search"
                type="search"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Buscar o escanear (ej. 101, Pollo...)"
                className="w-full h-11 pl-9 sm:pl-10 pr-3 text-sm bg-white border border-[#E5E7EB] rounded-xl text-[#18181B] placeholder:text-[#9CA3AF] focus:outline-none focus:border-[#F26B21]"
              />
            </div>
            <button
              type="submit"
              aria-label="Buscar o agregar código"
              className="w-11 h-11 rounded-xl bg-[#F26B21] hover:bg-[#EA580C] text-white flex items-center justify-center shrink-0 transition-colors cursor-pointer"
            >
              <Search className="w-4 h-4" aria-hidden="true" />
            </button>
          </form>

          <button
            type="button"
            onClick={() => setScanOpen((prev) => !prev)}
            aria-expanded={scanOpen}
            aria-label="Escanear código SKU"
            className={`px-2.5 sm:px-3.5 h-11 rounded-xl border text-xs font-bold flex items-center gap-1.5 shrink-0 transition-colors cursor-pointer ${
              scanOpen
                ? 'bg-[#FFF3EC] border-[#F26B21] text-[#C2410C]'
                : 'bg-white border-[#E5E7EB] text-[#4B5563] hover:border-[#D1D5DB]'
            }`}
          >
            <ScanBarcode className="w-4 h-4" aria-hidden="true" />
            <span className="hidden min-[400px]:inline">SCAN</span>
          </button>
        </div>

        {/* Inline Quick Scanner Bar when SCAN is toggled */}
        {scanOpen && (
          <form
            onSubmit={handleScanSubmit}
            className="bg-white border border-[#FDBA74] rounded-xl p-3 flex flex-col sm:flex-row sm:items-center gap-2.5"
          >
            <div className="flex-1">
              <label htmlFor="pos-scan-input" className="sr-only">
                Código rápido SKU del producto
              </label>
              <input
                id="pos-scan-input"
                type="text"
                value={scanCode}
                onChange={(e) => setScanCode(e.target.value)}
                placeholder="Ingresa código SKU (101 = Pollo Entero, 102 = Medio Pollo, 103 = Combo Familiar...)"
                autoFocus
                className="w-full px-3 py-2 text-sm font-mono bg-[#FAF9F7] border border-[#E5E7EB] rounded-lg text-[#18181B] placeholder:text-[#9CA3AF] focus:outline-none focus:border-[#F26B21]"
              />
            </div>
            <div className="flex items-center gap-2 shrink-0">
              <button
                type="submit"
                className="px-4 py-2 text-xs font-semibold text-white bg-[#F26B21] hover:bg-[#EA580C] rounded-lg cursor-pointer"
              >
                Agregar código
              </button>
              <button
                type="button"
                onClick={() => setScanOpen(false)}
                aria-label="Cerrar escáner"
                className="p-2 text-[#6B7280] hover:text-[#18181B] rounded-lg hover:bg-[#F3F4F6] cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
          </form>
        )}

        {/* Row 3: 5-Column Full-Bleed Visual Product Tiles */}
        {filteredProducts.length === 0 ? (
          <div className="bg-white border border-[#E5E7EB] rounded-2xl p-10 text-center">
            <p className="text-sm font-semibold text-[#18181B]">
              No se encontraron artículos
            </p>
            <p className="text-xs text-[#6B7280] mt-1">
              Prueba otra categoría o limpia el término de búsqueda.
            </p>
            <button
              type="button"
              onClick={() => {
                setSelectedCategory('todos');
                setSearchQuery('');
              }}
              className="mt-4 px-4 py-2 text-xs font-semibold text-[#18181B] bg-[#F3F4F6] hover:bg-[#E5E7EB] rounded-lg transition-colors cursor-pointer"
            >
              Ver todo el menú
            </button>
          </div>
        ) : (
          <div className="grid grid-cols-1 min-[340px]:grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-3 xl:grid-cols-5 min-[1750px]:grid-cols-6 gap-2.5 sm:gap-3">
            {filteredProducts.map((product) => {
              const isSoldOut = !product.available;
              const qtyInCart = cart
                .filter((c) => c.productId === product.id)
                .reduce((sum, c) => sum + c.quantity, 0);
              const catLabel =
                categories.find((c) => c.id === product.category)?.label ??
                product.category;

              return (
                <button
                  key={product.id}
                  type="button"
                  disabled={isSoldOut}
                  onClick={() => onAddProduct(product)}
                  aria-label={`Agregar ${product.name} — ${formatCurrency(product.price)}${
                    isSoldOut ? ' (Agotado)' : ''
                  }`}
                  className={`group relative aspect-[4/3] w-full rounded-2xl overflow-hidden bg-white text-left border transition-all duration-150 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#F26B21] ${
                    isSoldOut
                      ? 'border-[#E5E7EB] opacity-55 cursor-not-allowed'
                      : qtyInCart > 0
                      ? 'border-[#F26B21] ring-2 ring-[#F26B21]/25 hover:-translate-y-0.5 cursor-pointer shadow-xs'
                      : 'border-[#E5E7EB] hover:border-[#FDBA74] hover:-translate-y-0.5 cursor-pointer shadow-2xs'
                  }`}
                >
                  {/* Full-Bleed Image or Custom Studio Visual */}
                  <div className="absolute inset-0 bg-[#F3F0EB]">
                    <ProductVisual product={product} />
                  </div>

                  {/* Top Row: Cart Qty (Left) & Category Chip (Right) matching reference */}
                  <div className="absolute top-1.5 sm:top-2 inset-x-1.5 sm:inset-x-2 flex items-start justify-between gap-1 z-10">
                    {qtyInCart > 0 ? (
                      <span className="font-mono tabular-nums text-[10px] sm:text-[11px] font-bold text-white bg-[#F26B21] px-1.5 sm:px-2 py-0.5 rounded-md shadow-xs">
                        ×{qtyInCart}
                      </span>
                    ) : (
                      <span className="font-mono text-[9px] sm:text-[10px] font-semibold text-[#4B5563] bg-white/85 px-1.5 py-0.5 rounded">
                        #{product.sku}
                      </span>
                    )}
                    <span className="text-[9px] sm:text-[10px] font-semibold text-[#C2410C] bg-white/92 px-1.5 sm:px-2 py-0.5 rounded-md truncate max-w-[60%]">
                      {catLabel}
                    </span>
                  </div>

                  {/* Dark Bottom Scrim with Bold White Product Name & Price */}
                  <div className="absolute inset-x-0 bottom-0 pt-6 sm:pt-10 pb-2 sm:pb-2.5 px-2.5 sm:px-3 bg-gradient-to-t from-black/90 via-black/65 to-transparent z-10">
                    <h3 className="text-[11px] sm:text-[12px] font-bold uppercase tracking-tight text-white leading-tight line-clamp-2 drop-shadow-xs">
                      {product.name}
                    </h3>
                    <div className="flex items-baseline justify-between gap-1 mt-0.5">
                      <span className="font-mono tabular-nums text-[12px] sm:text-[13px] font-bold text-white">
                        {formatCurrency(product.price)}
                      </span>
                      {product.chickenUnits > 0 && (
                        <span className="text-[9px] sm:text-[10px] font-medium text-white/80 tabular-nums">
                          {formatChickenCount(product.chickenUnits)}
                        </span>
                      )}
                    </div>
                  </div>

                  {isSoldOut && (
                    <div className="absolute inset-0 bg-[#18181B]/60 z-20 flex items-center justify-center">
                      <span className="text-xs font-bold tracking-wide text-white bg-[#18181B]/90 px-3 py-1 rounded-md">
                        AGOTADO
                      </span>
                    </div>
                  )}
                </button>
              );
            })}
          </div>
        )}
      </section>

      {/* MOBILE / TABLET STICKY BOTTOM TICKET BAR (< lg) */}
      <div className="lg:hidden fixed inset-x-0 bottom-0 z-30 bg-white/95 backdrop-blur-sm border-t border-[#E5E7EB] shadow-[0_-4px_20px_rgba(0,0,0,0.08)] px-3 py-2.5 pb-[max(0.625rem,env(safe-area-inset-bottom))]">
        <div className="flex items-center justify-between gap-2 max-w-3xl mx-auto">
          <button
            type="button"
            onClick={() => setMobileTicketOpen(true)}
            className="flex items-center gap-2.5 min-w-0 text-left cursor-pointer rounded-xl px-2 py-1 hover:bg-[#F3F4F6] transition-colors"
          >
            <span className="relative w-10 h-10 rounded-xl bg-[#FFF3EC] text-[#EA580C] flex items-center justify-center shrink-0">
              <ShoppingCart className="w-5 h-5" aria-hidden="true" />
              {totals.totalItems > 0 && (
                <span className="absolute -top-1 -right-1 min-w-[18px] h-[18px] px-1 rounded-full bg-[#F26B21] text-white font-mono text-[10px] font-bold flex items-center justify-center tabular-nums">
                  {totals.totalItems}
                </span>
              )}
            </span>
            <span className="min-w-0">
              <span className="block text-[11px] font-semibold text-[#6B7280] truncate">
                {totals.totalItems > 0
                  ? `${totals.totalItems} art.${
                      totals.totalChickenUnits > 0
                        ? ` · ${formatChickenCount(totals.totalChickenUnits)}`
                        : ''
                    }`
                  : 'Ticket vacío'}
              </span>
              <span className="block font-mono tabular-nums text-base font-bold text-[#18181B] leading-tight">
                {formatCurrency(totals.total)}
              </span>
            </span>
          </button>

          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={() => setMobileTicketOpen(true)}
              className="px-3.5 py-2.5 text-xs font-semibold text-[#18181B] bg-[#F3F4F6] hover:bg-[#E5E7EB] rounded-full transition-colors cursor-pointer whitespace-nowrap"
            >
              Ver ticket
            </button>
            {cart.length > 0 && (
              <button
                type="button"
                onClick={onOpenCheckout}
                className="px-4 py-2.5 text-xs font-bold tracking-wide text-white bg-[#F26B21] hover:bg-[#EA580C] rounded-full transition-colors cursor-pointer whitespace-nowrap"
              >
                COBRAR
              </button>
            )}
          </div>
        </div>
      </div>

      {/* Mobile Backdrop for Slide-Over Ticket Drawer */}
      {mobileTicketOpen && (
        <button
          type="button"
          aria-label="Cerrar panel de ticket"
          onClick={() => setMobileTicketOpen(false)}
          className="lg:hidden fixed inset-0 z-40 bg-[#18181B]/50 cursor-default"
        />
      )}

      {/* RIGHT WORKSPACE (~30%): Persistent Sidebar on lg+, Slide-Over Drawer on < lg */}
      <aside
        id="ticket-actual"
        aria-label="Ticket actual"
        className={`${
          mobileTicketOpen
            ? 'fixed inset-y-0 right-0 z-40 flex w-full max-w-[420px] shadow-2xl'
            : 'hidden lg:flex'
        } lg:static lg:z-auto lg:w-[340px] xl:w-[380px] 2xl:w-[400px] lg:shadow-none shrink-0 bg-white border-l border-[#E5E7EB] flex-col lg:sticky lg:top-14 lg:h-[calc(100dvh-3.5rem)] overflow-hidden`}
      >
        {/* Ticket Header */}
        <div className="px-4 pt-3.5 pb-2.5 flex items-start justify-between gap-2 shrink-0">
          <div>
            <h2 className="font-display text-base font-bold text-[#EA580C] leading-tight">
              Ticket
            </h2>
            <p className="text-xs text-[#6B7280] tabular-nums mt-0.5">
              {totals.totalItems} artículo(s)
              {totals.totalChickenUnits > 0 && (
                <>
                  <span aria-hidden="true"> · </span>
                  {formatChickenCount(totals.totalChickenUnits)}
                </>
              )}
            </p>
          </div>
          <div className="flex items-center gap-1.5">
            {cart.length > 0 && (
              <button
                type="button"
                onClick={onClearCart}
                className="text-xs font-semibold text-[#6B7280] hover:text-[#B91C1C] px-2 py-1 rounded-md hover:bg-[#FEF2F2] transition-colors cursor-pointer"
              >
                Limpiar
              </button>
            )}
            <button
              type="button"
              onClick={() => setMobileTicketOpen(false)}
              aria-label="Cerrar ticket"
              className="lg:hidden p-1.5 text-[#6B7280] hover:text-[#18181B] rounded-lg hover:bg-[#F3F4F6] cursor-pointer"
            >
              <X className="w-5 h-5" />
            </button>
          </div>
        </div>

        {/* Cliente / Servicio Selector Card */}
        <div className="px-4 pb-2.5 shrink-0 space-y-2.5">
          {/* Comprobante Selector: Factura (01) vs Nota de Venta (02) */}
          <div
            role="radiogroup"
            aria-label="Tipo de comprobante a emitir"
            className="grid grid-cols-2 gap-1 p-1 bg-[#F3F4F6] border border-[#E5E7EB] rounded-xl"
          >
            {(
              [
                { id: '01', label: 'Factura SRI' },
                { id: '02', label: 'Nota de Venta' },
              ] as const
            ).map((opt) => {
              const active = documentType === opt.id;
              return (
                <button
                  key={opt.id}
                  type="button"
                  role="radio"
                  aria-checked={active}
                  onClick={() => onDocumentTypeChange?.(opt.id)}
                  className={`py-1.5 px-2 text-xs font-bold rounded-lg transition-colors whitespace-nowrap cursor-pointer ${
                    active
                      ? 'bg-white text-[#C2410C] shadow-xs border border-[#FED7AA]'
                      : 'text-[#6B7280] hover:text-[#18181B]'
                  }`}
                >
                  {opt.label}
                </button>
              );
            })}
          </div>

          <div className="bg-[#F9FAFB] border border-[#E5E7EB] rounded-xl p-3 space-y-2.5">
            <div className="flex items-center justify-between gap-2">
              <div className="min-w-0">
                <span className="block text-[10px] font-semibold tracking-wider text-[#9CA3AF]">
                  CLIENTE
                </span>
                <p className="text-xs font-bold text-[#18181B] truncate mt-0.5">
                  {customerHeadline}
                </p>
                <p className="text-[11px] text-[#6B7280] truncate">
                  {customerSubline}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setEditingCustomer((prev) => !prev)}
                aria-expanded={editingCustomer}
                className="text-xs font-semibold text-[#EA580C] hover:text-[#C2410C] px-2.5 py-1.5 rounded-lg hover:bg-[#FFF3EC] transition-colors shrink-0 cursor-pointer"
              >
                {editingCustomer ? 'Listo' : 'Cambiar'}
              </button>
            </div>

            {editingCustomer && (
              <div className="pt-2 border-t border-[#E5E7EB] space-y-2.5">
                {customers.length > 0 && (
                  <div>
                    <label
                      htmlFor="pos-saved-customer"
                      className="block text-[11px] font-semibold text-[#4B5563] mb-1"
                    >
                      Cliente facturación (SRI)
                    </label>
                    <CustomSelect
                      id="pos-saved-customer"
                      size="sm"
                      searchable
                      searchPlaceholder="Buscar cliente o cédula/RUC..."
                      value={selectedCustomerId || 'cust-cf'}
                      onChange={(val) => {
                        const found = customers.find((c) => c.id === val);
                        if (found) onSelectCustomer(found);
                      }}
                      options={customers.map((c) => ({
                        value: c.id,
                        label: c.name,
                        badge: c.identification,
                        sublabel: c.email || c.address || undefined,
                      }))}
                    />
                  </div>
                )}

                {onQuickCreateCustomer && (
                  <div>
                    <label
                      htmlFor="pos-quick-sri-id"
                      className="block text-[11px] font-semibold text-[#4B5563] mb-1"
                    >
                      Consulta rápida Cédula / RUC (SRI)
                    </label>
                    <div className="flex items-center gap-1.5">
                      <input
                        id="pos-quick-sri-id"
                        type="text"
                        value={quickSriId}
                        onChange={(e) => {
                          setQuickSriId(e.target.value);
                          setQuickSriFeedback('');
                        }}
                        placeholder="Ej. 1791251237001 o cédula"
                        className="w-full px-2.5 py-1.5 text-xs font-mono bg-white border border-[#D1D5DB] rounded-lg text-[#18181B] focus:outline-none focus:border-[#F26B21]"
                      />
                      <SriIdLookupButton
                        identificacion={quickSriId}
                        label="SRI"
                        className="py-1.5 px-2.5 rounded-lg"
                        onSuccess={(res) => {
                          const targetIdent = res.identificacion || quickSriId.trim();
                          const existing = customers.find(
                            (c) => c.identification === targetIdent
                          );
                          if (existing) {
                            onSelectCustomer(existing);
                            setQuickSriFeedback(`Seleccionado: ${existing.name}`);
                            setQuickSriId('');
                            return;
                          }
                          const created = onQuickCreateCustomer({
                            idType:
                              res.tipoIdentificacion === 'RUC'
                                ? 'ruc'
                                : res.tipoIdentificacion === 'CEDULA'
                                ? 'cedula'
                                : 'pasaporte',
                            identification: targetIdent,
                            name: res.nombreCompleto || res.razonSocial || 'CLIENTE SRI',
                            email: '',
                            phone: '',
                            address: '',
                          });
                          onSelectCustomer(created);
                          setQuickSriFeedback(`Registrado: ${created.name}`);
                          setQuickSriId('');
                        }}
                        onError={(msg) => setQuickSriFeedback(msg)}
                      />
                    </div>
                    {quickSriFeedback && (
                      <p className="text-[10px] font-medium text-[#4B5563] mt-1">
                        {quickSriFeedback}
                      </p>
                    )}
                  </div>
                )}

                <div
                  role="radiogroup"
                  aria-label="Tipo de servicio"
                  className="grid grid-cols-3 gap-1 p-1 bg-[#EDEFF2] rounded-lg"
                >
                  {SERVICE_OPTIONS.map((opt) => {
                    const active = serviceType === opt.id;
                    return (
                      <button
                        key={opt.id}
                        type="button"
                        role="radio"
                        aria-checked={active}
                        onClick={() => onServiceTypeChange(opt.id)}
                        className={`py-1.5 text-xs font-semibold rounded-md transition-colors whitespace-nowrap cursor-pointer ${
                          active
                            ? 'bg-white text-[#18181B] shadow-xs'
                            : 'text-[#6B7280] hover:text-[#18181B]'
                        }`}
                      >
                        {opt.label}
                      </button>
                    );
                  })}
                </div>

                {serviceType === 'mesa' && (
                  <div className="flex items-center justify-between gap-2">
                    <label
                      htmlFor="pos-table-select"
                      className="text-xs font-medium text-[#4B5563]"
                    >
                      Número de mesa
                    </label>
                    <CustomSelect
                      id="pos-table-select"
                      size="sm"
                      align="right"
                      className="w-36"
                      value={String(tableNumber)}
                      onChange={(val) => onTableNumberChange(Number(val))}
                      options={[1, 2, 3, 4, 5, 6, 7, 8].map((n) => ({
                        value: String(n),
                        label: `Mesa ${n}`,
                      }))}
                    />
                  </div>
                )}

                {serviceType === 'para_llevar' && (
                  <div>
                    <label htmlFor="pos-customer-name" className="sr-only">
                      Nombre del cliente (opcional)
                    </label>
                    <input
                      id="pos-customer-name"
                      type="text"
                      value={customerName}
                      onChange={(e) => onCustomerNameChange(e.target.value)}
                      placeholder="Nombre del cliente (opcional)"
                      className="w-full px-3 py-1.5 text-xs bg-white border border-[#D1D5DB] rounded-lg text-[#18181B] placeholder:text-[#9CA3AF] focus:outline-none focus:border-[#F26B21]"
                    />
                  </div>
                )}

                {serviceType === 'domicilio' && (
                  <div className="space-y-2">
                    <input
                      aria-label="Nombre del cliente para domicilio"
                      type="text"
                      value={customerName}
                      onChange={(e) => onCustomerNameChange(e.target.value)}
                      placeholder="Nombre del cliente *"
                      className="w-full px-3 py-1.5 text-xs bg-white border border-[#D1D5DB] rounded-lg text-[#18181B] placeholder:text-[#9CA3AF] focus:outline-none focus:border-[#F26B21]"
                    />
                    <input
                      aria-label="Teléfono de contacto"
                      type="tel"
                      value={customerPhone}
                      onChange={(e) => onCustomerPhoneChange(e.target.value)}
                      placeholder="Teléfono"
                      className="w-full px-3 py-1.5 text-xs bg-white border border-[#D1D5DB] rounded-lg text-[#18181B] placeholder:text-[#9CA3AF] focus:outline-none focus:border-[#F26B21]"
                    />
                    <input
                      aria-label="Dirección de entrega"
                      type="text"
                      value={deliveryAddress}
                      onChange={(e) => onDeliveryAddressChange(e.target.value)}
                      placeholder="Dirección de entrega *"
                      className="w-full px-3 py-1.5 text-xs bg-white border border-[#D1D5DB] rounded-lg text-[#18181B] placeholder:text-[#9CA3AF] focus:outline-none focus:border-[#F26B21]"
                    />
                  </div>
                )}
              </div>
            )}
          </div>
        </div>

        {/* Register Open / Running Subtotal Strip matching reference */}
        <div className="px-4 py-2 border-y border-[#F3F4F6] flex items-center justify-between text-xs shrink-0">
          <span className="font-medium text-[#15803D]">Caja abierta</span>
          <span className="font-mono tabular-nums font-semibold text-[#4B5563]">
            {formatCurrency(totals.subtotal)}
          </span>
        </div>

        {/* Scrollable Ticket Items Area (Newest on Top) */}
        <div className="flex-1 min-h-0 overflow-y-auto divide-y divide-[#F3F4F6] px-4">
          {cart.length === 0 ? (
            <div className="h-full min-h-[140px] flex flex-col items-center justify-center text-center px-4 py-6">
              <ShoppingCart
                className="w-8 h-8 text-[#9CA3AF]"
                strokeWidth={1.75}
                aria-hidden="true"
              />
              <p className="text-sm font-bold text-[#18181B] mt-3">
                Ticket vacío
              </p>
              <p className="text-xs text-[#6B7280] mt-1.5 leading-relaxed max-w-[260px]">
                Escanea un código o toca un artículo para agregarlo a la venta. El último artículo agregado quedará arriba para modificarlo rápido.
              </p>
            </div>
          ) : (
            cart.map((item, idx) => {
              const isEditing = editingNoteId === item.cartItemId;
              return (
                <div
                  key={item.cartItemId}
                  className={`py-3 space-y-2 ${idx === 0 ? 'bg-[#FFFDFB]' : ''}`}
                >
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0">
                      <p className="text-sm font-semibold text-[#18181B] leading-snug">
                        {item.name}
                      </p>
                      <p className="text-[11px] text-[#6B7280] font-mono tabular-nums">
                        {formatCurrency(item.unitPrice)} c/u
                      </p>
                    </div>
                    <p className="font-mono tabular-nums text-sm font-bold text-[#18181B] shrink-0">
                      {formatCurrency(item.unitPrice * item.quantity)}
                    </p>
                  </div>

                  {item.note && !isEditing && (
                    <p className="text-[11px] text-[#9A3412] bg-[#FFF7ED] px-2.5 py-1 rounded-md">
                      Nota: {item.note}
                    </p>
                  )}

                  <div className="flex items-center justify-between gap-2">
                    <div className="flex items-center gap-1">
                      <button
                        type="button"
                        onClick={() => onUpdateQuantity(item.cartItemId, -1)}
                        aria-label={`Disminuir cantidad de ${item.name}`}
                        className="w-7 h-7 rounded-lg border border-[#E5E7EB] flex items-center justify-center text-[#18181B] hover:bg-[#F3F4F6] transition-colors cursor-pointer"
                      >
                        <Minus className="w-3.5 h-3.5" />
                      </button>
                      <span
                        aria-label={`Cantidad de ${item.name}`}
                        className="w-7 text-center font-mono tabular-nums text-xs font-bold text-[#18181B]"
                      >
                        {item.quantity}
                      </span>
                      <button
                        type="button"
                        onClick={() => onUpdateQuantity(item.cartItemId, 1)}
                        aria-label={`Aumentar cantidad de ${item.name}`}
                        className="w-7 h-7 rounded-lg border border-[#E5E7EB] flex items-center justify-center text-[#18181B] hover:bg-[#F3F4F6] transition-colors cursor-pointer"
                      >
                        <Plus className="w-3.5 h-3.5" />
                      </button>
                    </div>

                    <div className="flex items-center gap-1.5">
                      <button
                        type="button"
                        onClick={() =>
                          setEditingNoteId(isEditing ? null : item.cartItemId)
                        }
                        aria-label={`Agregar nota a ${item.name}`}
                        className="inline-flex items-center gap-1 text-[11px] font-semibold text-[#6B7280] hover:text-[#18181B] px-2 py-1 rounded-md hover:bg-[#F3F4F6] transition-colors cursor-pointer"
                      >
                        <PencilLine className="w-3.5 h-3.5" />
                        <span>Nota</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => onRemoveItem(item.cartItemId)}
                        aria-label={`Eliminar ${item.name}`}
                        className="p-1.5 text-[#9CA3AF] hover:text-[#B91C1C] rounded-md hover:bg-[#FEF2F2] transition-colors cursor-pointer"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </div>

                  {isEditing && (
                    <div className="pt-1 space-y-2">
                      {item.supportsCutNotes && (
                        <div className="flex flex-wrap gap-1">
                          {QUICK_CUT_NOTES.map((quick) => {
                            const included = item.note.includes(quick);
                            return (
                              <button
                                key={quick}
                                type="button"
                                onClick={() => {
                                  const next = included
                                    ? item.note
                                        .split(', ')
                                        .filter((part) => part !== quick)
                                        .join(', ')
                                    : item.note
                                    ? `${item.note}, ${quick}`
                                    : quick;
                                  onUpdateItemNote(item.cartItemId, next);
                                }}
                                className={`px-2 py-1 text-[11px] font-medium rounded-md border transition-colors cursor-pointer ${
                                  included
                                    ? 'bg-[#F26B21] text-white border-[#F26B21]'
                                    : 'bg-white text-[#4B5563] border-[#E5E7EB] hover:border-[#F26B21]'
                                }`}
                              >
                                {quick}
                              </button>
                            );
                          })}
                        </div>
                      )}
                      <div className="flex items-center gap-1.5">
                        <input
                          aria-label={`Indicaciones para cocina de ${item.name}`}
                          type="text"
                          value={item.note}
                          onChange={(e) =>
                            onUpdateItemNote(item.cartItemId, e.target.value)
                          }
                          placeholder="Ej. Cortado en 8, salsa aparte..."
                          className="flex-1 px-2.5 py-1.5 text-xs bg-[#F9FAFB] border border-[#D1D5DB] rounded-md text-[#18181B] focus:outline-none focus:border-[#F26B21]"
                        />
                        <button
                          type="button"
                          onClick={() => setEditingNoteId(null)}
                          className="px-2.5 py-1.5 text-xs font-semibold text-[#18181B] bg-[#F3F4F6] hover:bg-[#E5E7EB] rounded-md cursor-pointer"
                        >
                          OK
                        </button>
                      </div>
                    </div>
                  )}
                </div>
              );
            })
          )}
        </div>

        {/* Pinned Checkout Footer matching Reference */}
        <div className="p-4 pb-[max(1rem,env(safe-area-inset-bottom))] lg:pb-4 border-t border-[#E5E7EB] bg-white space-y-3 shrink-0">
          {cart.length > 0 && (
            <div className="space-y-1.5">
              <div className="flex items-center justify-between gap-2">
                <span className="text-xs font-medium text-[#6B7280]">Descuento / Promo</span>
                <div className="flex items-center gap-1">
                  {DISCOUNT_OPTIONS.map((pct) => {
                    const active = discountPercent === pct;
                    return (
                      <button
                        key={pct}
                        type="button"
                        onClick={() => onDiscountPercentChange(pct)}
                        className={`px-2 py-0.5 text-[11px] font-mono tabular-nums font-semibold rounded border transition-colors cursor-pointer ${
                          active
                            ? 'bg-[#18181B] text-white border-[#18181B]'
                            : 'bg-white text-[#6B7280] border-[#E5E7EB] hover:border-[#9CA3AF]'
                        }`}
                      >
                        {pct}%
                      </button>
                    );
                  })}
                </div>
              </div>
              {activePercentPromos.length > 0 && (
                <div className="flex flex-wrap gap-1">
                  {activePercentPromos.slice(0, 3).map((promo) => (
                    <button
                      key={promo.id}
                      type="button"
                      onClick={() => onDiscountPercentChange(promo.value)}
                      className={`px-2 py-0.5 text-[10px] font-semibold rounded border cursor-pointer ${
                        discountPercent === promo.value
                          ? 'bg-[#FFF3EC] border-[#F26B21] text-[#C2410C]'
                          : 'bg-[#F9FAFB] border-[#E5E7EB] text-[#4B5563] hover:border-[#F26B21]'
                      }`}
                    >
                      {promo.code} (-{promo.value}%)
                    </button>
                  ))}
                </div>
              )}
            </div>
          )}

          {exceedsStock && (
            <p
              role="alert"
              className="text-xs font-medium text-[#B91C1C] bg-[#FEF2F2] border border-[#FECACA] rounded-lg px-3 py-2"
            >
              Excede los pollos disponibles en horno ({formatChickenCount(ovenAvailable)}).
            </p>
          )}

          {cart.length > 0 && (
            <div className="space-y-1 text-xs border-b border-[#F3F4F6] pb-2">
              {documentType === '01' && effectiveTaxRate > 0 ? (
                <>
                  <div className="flex justify-between text-[#6B7280]">
                    <span>Subtotal sin IVA</span>
                    <span className="font-mono tabular-nums">
                      {formatCurrency(taxBreakdown.subtotalBeforeTax)}
                    </span>
                  </div>
                  <div className="flex justify-between text-[#6B7280]">
                    <span>
                      IVA ({effectiveTaxRate}%) {pricesIncludeTax ? 'desglosado' : ''}
                    </span>
                    <span className="font-mono tabular-nums">
                      {formatCurrency(taxBreakdown.taxAmount)}
                    </span>
                  </div>
                </>
              ) : (
                <div className="flex justify-between text-[#6B7280]">
                  <span>Nota de Venta (IVA 0%)</span>
                  <span className="font-mono tabular-nums">{formatCurrency(0)}</span>
                </div>
              )}
            </div>
          )}

          <div className="flex items-baseline justify-between">
            <span className="font-display text-base font-bold text-[#18181B]">
              Total
            </span>
            <span
              data-testid="cart-total-amount"
              className="font-mono tabular-nums text-2xl font-bold text-[#18181B]"
            >
              {formatCurrency(taxBreakdown.grandTotal)}
            </span>
          </div>

          {/* Two Side-by-Side Rounded Action Buttons: Tickets abiertos | Orden */}
          <div className="grid grid-cols-2 gap-2.5">
            <button
              type="button"
              onClick={() => {
                setMobileTicketOpen(false);
                onOpenHeldTickets();
              }}
              className="py-2.5 px-2.5 text-xs font-semibold text-[#374151] bg-white hover:bg-[#F9FAFB] border border-[#D1D5DB] rounded-full transition-colors truncate cursor-pointer"
            >
              {heldTicketsCount > 0
                ? `Tickets abiertos (${heldTicketsCount})`
                : 'Tickets abiertos'}
            </button>
            <button
              type="button"
              onClick={() => {
                setMobileTicketOpen(false);
                onOpenKitchenOrders();
              }}
              className="py-2.5 px-2.5 text-xs font-semibold text-[#374151] bg-white hover:bg-[#F9FAFB] border border-[#D1D5DB] rounded-full transition-colors truncate cursor-pointer"
            >
              {pendingKitchenCount > 0
                ? `Orden (${pendingKitchenCount})`
                : 'Orden'}
            </button>
          </div>

          {/* Full-Width COBRAR Primary CTA */}
          <button
            type="button"
            disabled={cart.length === 0}
            onClick={() => {
              setMobileTicketOpen(false);
              onOpenCheckout();
            }}
            className="w-full py-3.5 px-4 text-sm font-bold tracking-wide text-white bg-[#F26B21] hover:bg-[#EA580C] active:scale-[0.99] disabled:bg-[#E8E2DC] disabled:text-[#9CA3AF] disabled:cursor-not-allowed rounded-full transition-all cursor-pointer"
          >
            COBRAR {documentType === '02' ? 'NOTA DE VENTA' : 'FACTURA'} {formatCurrency(taxBreakdown.grandTotal)}
          </button>
        </div>
      </aside>
    </div>
  );
}
