import {
  Minus,
  Plus,
  ScanBarcode,
  Search,
  ShoppingBag,
  ShoppingCart,
  Trash2,
  UserPlus,
  UtensilsCrossed,
  X,
} from 'lucide-react';
import { useEffect, useMemo, useRef, useState } from 'react';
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
  calculateCartPromotions,
  calculateCartTotals,
  calculateInvoiceTax,
  findProductByScanCode,
  formatPromotionBadge,
  availableUnits,
  computeStockMovements,
  formatChickenCount,
  formatPolloStock,
  getPortionParent,
  isCombo,
  getProductPromotionDisplay,
  getProductPromotionPrice,
  formatCurrency,
  CONSUMIDOR_FINAL_INVOICE_LIMIT,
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
  nextDocumentNumber?: string;
  taxRate?: number;
  pricesIncludeTax?: boolean;
  heldTicketsCount: number;
  onAddProduct: (product: Product, variant?: string) => void;
  onUpdateVariant?: (cartItemId: string, variant: string) => void;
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
  onSaveToTable?: () => void;
  onOpenSplitBill?: () => void;
  onOpenHeldTickets: () => void;
  onScanNotFound: (code: string) => void;
}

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
  nextDocumentNumber,
  taxRate = 15,
  pricesIncludeTax = true,
  onAddProduct,
  onUpdateVariant,
  onUpdateQuantity,
  onRemoveItem,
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
  onSaveToTable,
  onOpenSplitBill,
  onScanNotFound,
}: PosTerminalProps) {
  const [selectedCategory, setSelectedCategory] = useState<'todos' | CategoryId>('todos');
  const [searchQuery, setSearchQuery] = useState('');
  const [scanOpen, setScanOpen] = useState(false);
  const [scanCode, setScanCode] = useState('');
  const [quickSriId, setQuickSriId] = useState('');
  const [quickSriFeedback, setQuickSriFeedback] = useState('');
  const [tableDraft, setTableDraft] = useState(() => String(Math.max(1, tableNumber || 1)));
  useEffect(() => {
    setTableDraft(String(Math.max(1, tableNumber || 1)));
  }, [tableNumber]);
  const [variantModalProduct, setVariantModalProduct] = useState<Product | null>(null);
  const [manualCustomerOpen, setManualCustomerOpen] = useState(false);
  const [manualNotice, setManualNotice] = useState('');
  const [manualIdType, setManualIdType] = useState<'cedula' | 'ruc' | 'pasaporte'>('cedula');
  const [manualIdent, setManualIdent] = useState('');
  const [manualName, setManualName] = useState('');
  const [manualEmail, setManualEmail] = useState('');
  const [manualPhone, setManualPhone] = useState('');
  const [manualAddress, setManualAddress] = useState('');
  const [manualError, setManualError] = useState('');
  const [mobileTicketOpen, setMobileTicketOpen] = useState(false);
  const [promoClock, setPromoClock] = useState(() => new Date());
  const searchInputRef = useRef<HTMLInputElement>(null);
  const lookupBtnRef = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    setPromoClock(new Date());
  }, [promotions]);

  useEffect(() => {
    const id = window.setInterval(() => setPromoClock(new Date()), 30_000);
    return () => window.clearInterval(id);
  }, []);

  useEffect(() => {
    if (!manualCustomerOpen) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setManualCustomerOpen(false);
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [manualCustomerOpen]);

  const inferCustomerIdType = (rawId: string): 'cedula' | 'ruc' | 'pasaporte' => {
    const digits = rawId.trim().replace(/\D/g, '');
    if (digits.length === 13 && digits === rawId.trim()) return 'ruc';
    if (digits.length === 10 && digits === rawId.trim()) return 'cedula';
    return 'pasaporte';
  };

  const openManualCustomerModal = (rawId: string, notice = '') => {
    const clean = rawId.trim();
    setManualIdType(inferCustomerIdType(clean));
    setManualIdent(clean);
    setManualName('');
    setManualEmail('');
    setManualPhone('');
    setManualAddress('');
    setManualError('');
    setManualNotice(notice);
    setManualCustomerOpen(true);
  };

  const handleSaveManualCustomer = (e: React.FormEvent) => {
    e.preventDefault();
    if (!onQuickCreateCustomer) return;
    const ident = manualIdent.trim();
    const name = manualName.trim().toUpperCase();
    if (!ident || ident.length < 5) {
      setManualError('Ingresa un número de cédula, RUC o pasaporte válido.');
      return;
    }
    if (!name || name.length < 2) {
      setManualError('Ingresa el nombre completo o razón social del cliente.');
      return;
    }
    const existing = customers.find((c) => c.identification.trim() === ident);
    if (existing) {
      onSelectCustomer(existing);
      setQuickSriFeedback(`Cliente existente asignado: ${existing.name}`);
      setQuickSriId('');
      setManualCustomerOpen(false);
      return;
    }
    const created = onQuickCreateCustomer({
      idType: manualIdType,
      identification: ident,
      name,
      email: manualEmail.trim(),
      phone: manualPhone.trim(),
      address: manualAddress.trim(),
    });
    onSelectCustomer(created);
    setQuickSriFeedback(`Guardado y asignado: ${created.name}`);
    setQuickSriId('');
    setManualCustomerOpen(false);
  };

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

  const promoResult = useMemo(
    () => calculateCartPromotions(cart, promotions, promoClock),
    [cart, promotions, promoClock]
  );

  const totals = useMemo(
    () => calculateCartTotals(cart, discountPercent, promoResult.totalPromoDiscount),
    [cart, discountPercent, promoResult.totalPromoDiscount]
  );

  const effectiveTaxRate = documentType === '02' ? 0 : taxRate;
  const taxBreakdown = useMemo(
    () => calculateInvoiceTax(totals.total, effectiveTaxRate, pricesIncludeTax),
    [totals.total, effectiveTaxRate, pricesIncludeTax]
  );

  // Productos cuyo stock no alcanza para el ticket (las porciones cuentan contra su principal).
  const stockShortages = useMemo(
    () =>
      computeStockMovements(cart, products)
        .map((m) => ({ product: products.find((p) => p.id === m.productId), needed: m.quantity }))
        .filter((s): s is { product: Product; needed: number } => !!s.product && s.needed > s.product.stock),
    [cart, products]
  );
  const exceedsStock = stockShortages.length > 0;

  const handleProductSelect = (product: Product) => {
    if (!product.available) return;
    if (product.variants && product.variants.length > 0) {
      setVariantModalProduct(product);
      return;
    }
    onAddProduct(product);
  };

  const handleSearchSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = searchQuery.trim();
    if (!trimmed) return;
    const match = findProductByScanCode(products, trimmed);
    if (match) {
      handleProductSelect(match);
      setSearchQuery('');
      return;
    }
    if (filteredProducts.length === 1 && filteredProducts[0].available) {
      handleProductSelect(filteredProducts[0]);
      setSearchQuery('');
    }
  };

  const handleScanSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const match = findProductByScanCode(products, scanCode);
    if (match) {
      handleProductSelect(match);
      setScanCode('');
      setScanOpen(false);
    } else if (scanCode.trim()) {
      onScanNotFound(scanCode.trim());
    }
  };

  const consumidorFinalCustomer: Customer =
    customers.find(
      (c) => c.id === 'cust-cf' || c.identification === '9999999999999'
    ) ?? {
      id: 'cust-cf',
      idType: 'consumidor_final',
      identification: '9999999999999',
      name: 'CONSUMIDOR FINAL',
      email: '',
      phone: '',
      address: '',
      createdAt: '',
    };

  const selectedCustomer =
    customers.find((c) => c.id === selectedCustomerId) ??
    consumidorFinalCustomer;
  const isConsumidorFinal =
    selectedCustomer.id === 'cust-cf' ||
    selectedCustomer.identification === '9999999999999';

  return (
    <div className="w-full min-h-[calc(100dvh-3.5rem)] bg-[#F4F5F7] flex flex-col lg:flex-row">
      {/* LEFT WORKSPACE (~70%): Categories, Search+SCAN, Responsive Full-Bleed Tile Grid */}
      <section
        aria-label="Catálogo de productos"
        className="flex-1 min-w-0 px-3 sm:px-5 py-3.5 pb-24 lg:pb-5 space-y-3"
      >
        {/* Row 1: Category Filter Pills + Para llevar / Mesa selector */}
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div
            role="tablist"
            aria-label="Categorías del menú"
            className="flex items-center gap-2 overflow-x-auto no-scrollbar pb-0.5 sm:flex-wrap sm:overflow-visible min-w-0"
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

          <div className="flex items-center gap-1.5 ml-auto shrink-0">
            <div
              role="radiogroup"
              aria-label="Modalidad del pedido"
              className="inline-flex items-center gap-1 p-1 bg-white border border-[#E5E7EB] rounded-full shadow-2xs"
            >
              <button
                type="button"
                role="radio"
                aria-checked={serviceType !== 'mesa'}
                onClick={() => onServiceTypeChange('para_llevar')}
                className={`inline-flex items-center gap-1.5 px-3 py-1 text-xs font-bold rounded-full transition-colors whitespace-nowrap cursor-pointer ${
                  serviceType !== 'mesa'
                    ? 'bg-[#FFF3EC] text-[#C2410C] border border-[#FED7AA]'
                    : 'text-[#6B7280] hover:text-[#18181B]'
                }`}
              >
                <ShoppingBag className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                <span>Para llevar</span>
              </button>
              <button
                type="button"
                role="radio"
                aria-checked={serviceType === 'mesa'}
                onClick={() => {
                  onServiceTypeChange('mesa');
                  if (!tableNumber || tableNumber < 1) onTableNumberChange(1);
                }}
                className={`inline-flex items-center gap-1.5 px-3 py-1 text-xs font-bold rounded-full transition-colors whitespace-nowrap cursor-pointer ${
                  serviceType === 'mesa'
                    ? 'bg-[#FFF3EC] text-[#C2410C] border border-[#FED7AA]'
                    : 'text-[#6B7280] hover:text-[#18181B]'
                }`}
              >
                <UtensilsCrossed className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                <span>Mesa</span>
              </button>
            </div>

            {serviceType === 'mesa' && (
              <div className="inline-flex items-center gap-1 bg-white border border-[#F26B21] rounded-full px-2 py-1 shadow-2xs">
                <button
                  type="button"
                  onClick={() => onTableNumberChange(Math.max(1, (tableNumber || 1) - 1))}
                  aria-label="Disminuir número de mesa"
                  className="w-5 h-5 rounded-full bg-[#FFF3EC] text-[#C2410C] font-bold text-xs flex items-center justify-center hover:bg-[#FFEDD5] cursor-pointer"
                >
                  -
                </button>
                <label htmlFor="pos-table-number" className="sr-only">
                  Número de mesa
                </label>
                <input
                  id="pos-table-number"
                  type="number"
                  min={1}
                  max={99}
                  value={tableDraft}
                  onFocus={(e) => e.target.select()}
                  onChange={(e) => {
                    const val = e.target.value;
                    setTableDraft(val);
                    const n = parseInt(val, 10);
                    if (Number.isFinite(n) && n >= 1) {
                      onTableNumberChange(Math.min(99, n));
                    }
                  }}
                  onBlur={() => {
                    const n = parseInt(tableDraft, 10);
                    const clamped = Number.isFinite(n) && n >= 1 ? Math.min(99, n) : 1;
                    setTableDraft(String(clamped));
                    onTableNumberChange(clamped);
                  }}
                  className="w-9 text-center font-mono tabular-nums text-xs font-extrabold text-[#18181B] bg-[#FAF9F7] border border-[#FED7AA] rounded-full py-0.5 focus:outline-none focus:border-[#F26B21]"
                />
                <button
                  type="button"
                  onClick={() => onTableNumberChange(Math.min(99, (tableNumber || 1) + 1))}
                  aria-label="Aumentar número de mesa"
                  className="w-5 h-5 rounded-full bg-[#FFF3EC] text-[#C2410C] font-bold text-xs flex items-center justify-center hover:bg-[#FFEDD5] cursor-pointer"
                >
                  +
                </button>
              </div>
            )}
          </div>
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
          <div className="grid grid-cols-1 min-[340px]:grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-3 xl:grid-cols-4 2xl:grid-cols-5 gap-2.5 sm:gap-3">
            {filteredProducts.map((product) => {
              const isSoldOut = !product.available;
              const qtyInCart = cart
                .filter((c) => c.productId === product.id)
                .reduce((sum, c) => sum + c.quantity, 0);
              const catLabel =
                categories.find((c) => c.id === product.category)?.label ??
                product.category;
              const promoDisplay = getProductPromotionDisplay(product, promotions, promoClock);
              const activePromo = promoDisplay.promotion;
              const displayPrice = promoDisplay.minFinalPrice;

              return (
                <button
                  key={product.id}
                  type="button"
                  disabled={isSoldOut}
                  onClick={() => handleProductSelect(product)}
                  aria-label={`Agregar ${product.name} — ${formatCurrency(displayPrice)}${
                    activePromo ? ` (Promoción ${activePromo.name})` : ''
                  }${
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

                  {/* Top Row: Cart Qty (Left) & Category / Promo Chip (Right) matching reference */}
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
                    {promoDisplay.hasPromo && promoDisplay.badgeText ? (
                      <span className="text-[9px] sm:text-[10px] font-bold text-white bg-[#15803D] px-1.5 sm:px-2 py-0.5 rounded-md truncate max-w-[68%] shadow-xs">
                        {promoDisplay.badgeText}
                      </span>
                    ) : (
                      <span className="text-[9px] sm:text-[10px] font-semibold text-[#C2410C] bg-white/92 px-1.5 sm:px-2 py-0.5 rounded-md truncate max-w-[60%]">
                        {catLabel}
                      </span>
                    )}
                  </div>

                  {/* Dark Bottom Scrim with Bold White Product Name & Price */}
                  <div className="absolute inset-x-0 bottom-0 pt-6 sm:pt-10 pb-2 sm:pb-2.5 px-2.5 sm:px-3 bg-gradient-to-t from-black/90 via-black/65 to-transparent z-10">
                    <h3 className="text-[11px] sm:text-[12px] font-bold uppercase tracking-tight text-white leading-tight line-clamp-2 drop-shadow-xs">
                      {product.name}
                    </h3>
                    <div className="flex items-baseline justify-between gap-1 mt-0.5">
                      <span className="font-mono tabular-nums text-[12px] sm:text-[13px] font-bold text-white">
                        {promoDisplay.hasPromo && !promoDisplay.isMultiUnit && displayPrice < product.price ? (
                          promoDisplay.onlyCertainVariants ? (
                            `Desde ${formatCurrency(displayPrice)}`
                          ) : (
                            <>
                              <span className="line-through text-white/60 text-[10px] mr-1">
                                {formatCurrency(product.price)}
                              </span>
                              {formatCurrency(displayPrice)}
                            </>
                          )
                        ) : (
                          formatCurrency(product.price)
                        )}
                      </span>
                      {product.variants && product.variants.length > 0 ? (
                        <span className="text-[9px] sm:text-[10px] font-semibold text-[#FDBA74] truncate">
                          {product.variants.length} var.
                        </span>
                      ) : getPortionParent(product, products) || isCombo(product) ? (
                        <span className="text-[9px] sm:text-[10px] font-medium text-white/80 tabular-nums">
                          quedan {availableUnits(product, products)}
                        </span>
                      ) : null}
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
            ? 'fixed inset-y-0 right-0 z-40 flex w-full max-w-[440px] shadow-2xl'
            : 'hidden lg:flex'
        } lg:static lg:z-auto lg:w-[400px] xl:w-[430px] 2xl:w-[460px] lg:shadow-none shrink-0 bg-white border-l border-[#E5E7EB] flex-col lg:sticky lg:top-14 lg:h-[calc(100dvh-3.5rem)] overflow-y-auto`}
      >
        {/* Document Header with Live SRI / Nota de Venta Sequential */}
        <div className="px-4 pt-3 pb-2 flex items-center justify-between gap-2 shrink-0">
          <div className="min-w-0">
            <h2 className="font-display text-sm sm:text-[15px] font-bold text-[#EA580C] leading-tight font-mono tabular-nums whitespace-nowrap">
              {documentType === '02' ? 'Nota de Venta' : 'Factura'}{' '}
              {nextDocumentNumber || ''}
            </h2>
            <p className="text-[11px] text-[#6B7280] tabular-nums">
              {totals.totalItems} artículo(s)
              {totals.totalChickenUnits > 0 && (
                <>
                  <span aria-hidden="true"> · </span>
                  {formatChickenCount(totals.totalChickenUnits)}
                </>
              )}
              <span aria-hidden="true"> · </span>
              <span className="font-bold text-[#C2410C]">
                {serviceType === 'mesa' ? `Mesa ${tableNumber || 1}` : 'Para llevar'}
              </span>
            </p>
          </div>
          <div className="flex items-center gap-1.5 shrink-0">
            {totals.totalItems > 1 && onOpenSplitBill && (
              <button
                type="button"
                onClick={onOpenSplitBill}
                title="Dividir cuenta por productos"
                className="text-xs font-bold text-[#C2410C] bg-[#FFF3EC] hover:bg-[#FFEDD5] border border-[#FED7AA] px-2 py-1 rounded-md transition-colors cursor-pointer"
              >
                Dividir
              </button>
            )}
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

        {/* Comprobante & Direct Customer Selector (Compact POS layout) */}
        <div className="px-4 pb-2.5 shrink-0 space-y-2 border-b border-[#F3F4F6]">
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
                  className={`py-1 px-2 text-xs font-bold rounded-lg transition-colors whitespace-nowrap cursor-pointer ${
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

          {/* Modalidad movida arriba junto a las categorías para dejar todo el alto libre a los productos */}

          <div className="bg-[#F9FAFB] border border-[#E5E7EB] rounded-xl p-2 space-y-1.5">
            <div className="flex items-center gap-1.5">
              {customers.length > 0 && (
                <div className="min-w-0 flex-1">
                  <CustomSelect
                    id="pos-saved-customer"
                    ariaLabel="Encontrar cliente guardado"
                    size="sm"
                    searchable
                    searchPlaceholder="Buscar cliente o Cédula/RUC..."
                    value={selectedCustomer.id}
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
              <button
                type="button"
                onClick={() => {
                  onSelectCustomer(consumidorFinalCustomer);
                  setQuickSriFeedback('');
                }}
                title="Asignar Consumidor Final (9999999999999)"
                className={`px-2.5 py-1.5 text-[11px] font-bold rounded-lg border transition-colors shrink-0 whitespace-nowrap cursor-pointer ${
                  isConsumidorFinal
                    ? 'bg-[#FFF3EC] border-[#F26B21] text-[#C2410C]'
                    : 'bg-white border-[#D1D5DB] text-[#374151] hover:border-[#F26B21] hover:text-[#C2410C]'
                }`}
              >
                C. Final
              </button>
            </div>

            {onQuickCreateCustomer && (
              <div>
                <div className="flex items-center gap-1.5">
                  <input
                    id="pos-quick-sri-id"
                    aria-label="Buscar cliente por Cédula o RUC"
                    type="text"
                    value={quickSriId}
                    onChange={(e) => {
                      const val = e.target.value;
                      setQuickSriId(val);
                      setQuickSriFeedback('');
                      const clean = val.trim();
                      if (clean.length >= 5) {
                        const matched = customers.find(
                          (c) => c.identification.trim() === clean
                        );
                        if (matched) {
                          onSelectCustomer(matched);
                          setQuickSriFeedback(`Cliente cargado: ${matched.name}`);
                        }
                      }
                    }}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter') {
                        e.preventDefault();
                        lookupBtnRef.current?.click();
                      }
                    }}
                    placeholder="Cédula / RUC nuevo o guardado..."
                    className="w-full px-2.5 py-1 text-xs font-mono bg-white border border-[#D1D5DB] rounded-lg text-[#18181B] focus:outline-none focus:border-[#F26B21]"
                  />
                  <SriIdLookupButton
                    buttonRef={lookupBtnRef}
                    identificacion={quickSriId}
                    label="Buscar"
                    className="py-1 px-2.5 rounded-lg"
                    beforeLookup={(ident) => {
                      const saved = customers.find(
                        (c) => c.identification.trim() === ident
                      );
                      if (!saved) return false;
                      onSelectCustomer(saved);
                      setQuickSriFeedback(`Cliente seleccionado: ${saved.name}`);
                      setQuickSriId('');
                      return true;
                    }}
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
                    onError={(msg) => {
                      setQuickSriFeedback(msg);
                      openManualCustomerModal(quickSriId, msg);
                    }}
                  />
                </div>
                {quickSriFeedback && (
                  <p className="text-[10px] font-medium text-[#4B5563] mt-1">
                    {quickSriFeedback}
                  </p>
                )}
              </div>
            )}
          </div>
        </div>

        {/* Scrollable Ticket Items Area (Newest on Top) */}
        <div className="flex-1 min-h-[170px] overflow-y-auto divide-y divide-[#F3F4F6] px-4">
          {cart.length === 0 ? (
            <div className="h-full min-h-[150px] flex flex-col items-center justify-center text-center px-4 py-5">
              <ShoppingCart
                className="w-7 h-7 text-[#9CA3AF]"
                strokeWidth={1.75}
                aria-hidden="true"
              />
              <p className="text-sm font-bold text-[#18181B] mt-2">
                Ticket vacío
              </p>
              <p className="text-xs text-[#6B7280] mt-1 leading-relaxed max-w-[260px]">
                Toca un producto para agregarlo.
              </p>
            </div>
          ) : (
            cart.map((item, idx) => {
              const sourceProduct = products.find((p) => p.id === item.productId);
              const availableVariants = sourceProduct?.variants ?? [];
              const canCycleVariant =
                availableVariants.length > 1 && Boolean(onUpdateVariant);

              const handleCycleVariant = () => {
                if (!canCycleVariant || !onUpdateVariant) return;
                const currIdx = availableVariants.findIndex(
                  (v) => v.toLowerCase() === (item.variant || '').toLowerCase()
                );
                const nextVariant =
                  availableVariants[(currIdx + 1) % availableVariants.length];
                onUpdateVariant(item.cartItemId, nextVariant);
              };

              const itemPromoInfo = sourceProduct
                ? getProductPromotionPrice(sourceProduct, promotions, promoClock, item.variant)
                : undefined;
              const appliedOnItem = itemPromoInfo?.promotion
                ? promoResult.appliedPromotions.find(
                    (ap) => ap.promotionId === itemPromoInfo.promotion!.id
                  )
                : undefined;

              return (
              <div
                key={item.cartItemId}
                className={`py-2 flex items-center gap-2 ${idx === 0 ? 'bg-[#FFFDFB]' : ''}`}
              >
                <div className="flex-1 min-w-0 flex items-center gap-1.5">
                  <p
                    title={item.variant ? `${item.name} (${item.variant})` : item.name}
                    className="text-xs sm:text-[13px] font-semibold text-[#18181B] truncate"
                  >
                    {item.name}
                  </p>
                  {item.variant && (
                    <button
                      type="button"
                      disabled={!canCycleVariant}
                      onClick={handleCycleVariant}
                      title={canCycleVariant ? 'Toca para cambiar variante' : item.variant}
                      className={`shrink-0 px-1.5 py-0.5 rounded text-[10px] font-bold border ${
                        canCycleVariant
                          ? 'bg-[#FFF3EC] text-[#C2410C] border-[#FED7AA] hover:bg-[#FFEDD5] cursor-pointer'
                          : 'bg-[#FFF3EC] text-[#C2410C] border-[#FED7AA]'
                      }`}
                    >
                      {item.variant}
                    </button>
                  )}
                  {appliedOnItem && (
                    <span
                      title={`Promoción ${appliedOnItem.name}`}
                      className="shrink-0 px-1.5 py-0.5 rounded-md text-[10px] font-bold bg-[#DCFCE7] text-[#15803D] border border-[#BBF7D0]"
                    >
                      {appliedOnItem.badge}
                    </span>
                  )}
                </div>

                <div className="flex items-center gap-1 shrink-0">
                  <button
                    type="button"
                    onClick={() => onUpdateQuantity(item.cartItemId, -1)}
                    aria-label={`Disminuir cantidad de ${item.name}`}
                    className="w-6 h-6 rounded-md border border-[#E5E7EB] flex items-center justify-center text-[#18181B] hover:bg-[#F3F4F6] transition-colors cursor-pointer"
                  >
                    <Minus className="w-3 h-3" />
                  </button>
                  <span
                    aria-label={`Cantidad de ${item.name}`}
                    className="w-5 text-center font-mono tabular-nums text-xs font-bold text-[#18181B]"
                  >
                    {item.quantity}
                  </span>
                  <button
                    type="button"
                    onClick={() => onUpdateQuantity(item.cartItemId, 1)}
                    aria-label={`Aumentar cantidad de ${item.name}`}
                    className="w-6 h-6 rounded-md border border-[#E5E7EB] flex items-center justify-center text-[#18181B] hover:bg-[#F3F4F6] transition-colors cursor-pointer"
                  >
                    <Plus className="w-3 h-3" />
                  </button>
                </div>

                <p className="w-16 text-right font-mono tabular-nums text-xs sm:text-sm font-bold text-[#18181B] shrink-0">
                  {formatCurrency(item.unitPrice * item.quantity)}
                </p>

                <button
                  type="button"
                  onClick={() => onRemoveItem(item.cartItemId)}
                  aria-label={`Eliminar ${item.name}`}
                  className="p-1 text-[#9CA3AF] hover:text-[#B91C1C] rounded-md hover:bg-[#FEF2F2] transition-colors shrink-0 cursor-pointer"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                </button>
              </div>
              );
            })
          )}
        </div>

        {/* Compact Pinned Checkout Footer */}
        <div className="px-4 py-3 pb-[max(0.75rem,env(safe-area-inset-bottom))] lg:pb-3 border-t border-[#E5E7EB] bg-white space-y-2 shrink-0">
          {exceedsStock && (
            <p
              role="alert"
              className="text-xs font-medium text-[#B91C1C] bg-[#FEF2F2] border border-[#FECACA] rounded-lg px-2.5 py-1.5"
            >
              Stock insuficiente:{' '}
              {stockShortages
                .map((s) => `${s.product.name} (pide ${formatPolloStock(s.needed)}, quedan ${formatPolloStock(s.product.stock)})`)
                .join(', ')}
              .
            </p>
          )}

          {documentType === '01' &&
            isConsumidorFinal &&
            taxBreakdown.grandTotal > CONSUMIDOR_FINAL_INVOICE_LIMIT && (
              <div
                role="alert"
                className="text-[11px] font-medium text-[#9A3412] bg-[#FFF7ED] border border-[#FDBA74] rounded-lg px-2.5 py-1.5 flex items-center justify-between gap-2"
              >
                <span>
                  Factura a Consumidor Final supera {formatCurrency(CONSUMIDOR_FINAL_INVOICE_LIMIT)}. Selecciona cliente o cambia a Nota de Venta.
                </span>
                {onDocumentTypeChange && (
                  <button
                    type="button"
                    onClick={() => onDocumentTypeChange('02')}
                    className="shrink-0 px-2 py-0.5 rounded bg-[#C2410C] hover:bg-[#9A3412] text-white font-bold text-[10px] cursor-pointer"
                  >
                    Nota de Venta
                  </button>
                )}
              </div>
            )}

          {promoResult.appliedPromotions.length > 0 && (
            <div className="rounded-lg bg-[#F0FDF4] border border-[#BBF7D0] px-2.5 py-1.5 space-y-0.5">
              {promoResult.appliedPromotions.map((ap) => (
                <div
                  key={ap.promotionId}
                  className="flex items-center justify-between text-[11px] font-semibold text-[#15803D]"
                >
                  <span className="truncate">
                    Promo: {ap.name.toLowerCase().replace(/\*/g, 'x').includes(ap.badge.toLowerCase()) ? ap.name : `${ap.name} (${ap.badge})`}
                  </span>
                  <span className="font-mono tabular-nums shrink-0">
                    -{formatCurrency(ap.discountAmount)}
                  </span>
                </div>
              ))}
            </div>
          )}

          {promoResult.promoHints.length > 0 && (
            <div className="rounded-lg bg-[#FFFBEB] border border-[#FDE68A] px-2.5 py-1.5 space-y-1">
              {promoResult.promoHints.map((hint) => {
                const targetItem = cart.find(
                  (ci) =>
                    ci.productId === hint.sampleProductId &&
                    (ci.variant || '') === (hint.sampleVariant || '')
                );
                return (
                  <div
                    key={hint.promotionId}
                    className="flex items-center justify-between gap-2 text-[11px] font-medium text-[#92400E]"
                  >
                    <span className="truncate">
                      Falta {hint.missingCount} para {hint.name} ({hint.badge})
                    </span>
                    {targetItem && (
                      <button
                        type="button"
                        onClick={() => onUpdateQuantity(targetItem.cartItemId, hint.missingCount)}
                        className="px-2 py-0.5 rounded bg-[#F59E0B] hover:bg-[#D97706] text-white font-bold text-[10px] shrink-0 cursor-pointer"
                      >
                        +{hint.missingCount}
                      </button>
                    )}
                  </div>
                );
              })}
            </div>
          )}

          {cart.length > 0 && (
            <div className="flex items-center justify-between text-[11px] text-[#6B7280] tabular-nums">
              {documentType === '01' && effectiveTaxRate > 0 ? (
                <>
                  <span>
                    Sub. <strong className="font-mono text-[#18181B]">{formatCurrency(taxBreakdown.subtotalBeforeTax)}</strong>
                  </span>
                  <span>
                    IVA {effectiveTaxRate}% ({pricesIncludeTax ? 'incl.' : 'adic.'}){' '}
                    <strong className="font-mono text-[#18181B]">{formatCurrency(taxBreakdown.taxAmount)}</strong>
                  </span>
                </>
              ) : (
                <>
                  <span>Nota de Venta</span>
                  <span className="font-mono">IVA 0% ($0,00)</span>
                </>
              )}
            </div>
          )}

          <div className="flex items-baseline justify-between">
            <span className="font-display text-base font-bold text-[#18181B]">
              Total
            </span>
            <span
              data-testid="cart-total-amount"
              className="font-mono tabular-nums text-xl sm:text-2xl font-bold text-[#18181B]"
            >
              {formatCurrency(taxBreakdown.grandTotal)}
            </span>
          </div>

          <div className="flex items-center gap-2">
            {serviceType === 'mesa' && cart.length > 0 && onSaveToTable && (
              <button
                type="button"
                onClick={() => {
                  setMobileTicketOpen(false);
                  onSaveToTable();
                }}
                title={`Guardar pedido en Mesa ${tableNumber || 1} sin cobrar todavía`}
                className="px-3.5 py-2.5 sm:py-3 text-xs sm:text-sm font-bold text-[#C2410C] bg-[#FFF3EC] hover:bg-[#FFEDD5] border border-[#FDBA74] rounded-full transition-colors whitespace-nowrap shrink-0 cursor-pointer"
              >
                A Mesa {tableNumber || 1}
              </button>
            )}
            <button
              type="button"
              disabled={cart.length === 0}
              onClick={() => {
                setMobileTicketOpen(false);
                onOpenCheckout();
              }}
              className="flex-1 py-2.5 sm:py-3 px-4 text-sm font-bold tracking-wide text-white bg-[#F26B21] hover:bg-[#EA580C] active:scale-[0.99] disabled:bg-[#E8E2DC] disabled:text-[#9CA3AF] disabled:cursor-not-allowed rounded-full transition-all cursor-pointer truncate"
            >
              COBRAR {documentType === '02' ? 'NOTA DE VENTA' : 'FACTURA'} {formatCurrency(taxBreakdown.grandTotal)}
            </button>
          </div>
        </div>
      </aside>

      {/* Modal: Elegir variante de plato (ej. Ala y Pechuga / Pierna y Cadera) */}
      {variantModalProduct && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="variant-modal-title"
          className="fixed inset-0 z-50 bg-[#18181B]/50 flex items-center justify-center p-4"
        >
          <div className="bg-white border border-[#E5E2DC] rounded-2xl w-full max-w-sm overflow-hidden shadow-xl">
            <div className="px-5 py-3.5 border-b border-[#E5E2DC] flex items-center justify-between gap-3">
              <div className="min-w-0">
                <h2
                  id="variant-modal-title"
                  className="text-base font-bold text-[#18181B] truncate"
                >
                  {variantModalProduct.name}
                </h2>
                <p className="text-xs text-[#57534E]">
                  Selecciona la variante de presa ·{' '}
                  <strong className="font-mono text-[#18181B]">
                    {formatCurrency(variantModalProduct.price)}
                  </strong>
                </p>
              </div>
              <button
                type="button"
                onClick={() => setVariantModalProduct(null)}
                aria-label="Cerrar selección de variante"
                className="p-1.5 text-[#57534E] hover:text-[#18181B] rounded-lg hover:bg-[#F1EFEA] cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="p-4 space-y-2.5">
              <div className="grid grid-cols-1 gap-2.5">
                {(variantModalProduct.variants ?? []).map((variant) => {
                  const varPromo = getProductPromotionPrice(
                    variantModalProduct,
                    promotions,
                    promoClock,
                    variant
                  );
                  return (
                    <button
                      key={variant}
                      type="button"
                      onClick={() => {
                        onAddProduct(variantModalProduct, variant);
                        setVariantModalProduct(null);
                      }}
                      className="w-full py-3.5 px-4 rounded-xl border border-[#E5E2DC] bg-[#FAF9F7] hover:bg-[#FFF3EC] hover:border-[#F26B21] text-sm font-bold text-[#18181B] hover:text-[#C2410C] transition-colors flex items-center justify-between gap-2 cursor-pointer"
                    >
                      <span>{variant}</span>
                      {varPromo.promotion ? (
                        <span className="inline-flex items-center gap-1.5 font-mono text-xs shrink-0">
                          <span className="px-1.5 py-0.5 rounded bg-[#DCFCE7] text-[#15803D] font-bold">
                            {varPromo.isMultiUnit
                              ? formatPromotionBadge(varPromo.promotion)
                              : formatPromotionBadge(varPromo.promotion, {
                                  type: varPromo.appliedType === 'monto_fijo' ? 'monto_fijo' : 'porcentaje',
                                  value: varPromo.appliedValue,
                                })}
                          </span>
                          {!varPromo.isMultiUnit && varPromo.finalPrice < variantModalProduct.price ? (
                            <>
                              <span className="line-through text-[#9CA3AF]">
                                {formatCurrency(variantModalProduct.price)}
                              </span>
                              <strong className="text-[#15803D] text-sm">
                                {formatCurrency(varPromo.finalPrice)}
                              </strong>
                            </>
                          ) : (
                            <span className="font-mono text-xs font-semibold text-[#57534E]">
                              {formatCurrency(variantModalProduct.price)}
                            </span>
                          )}
                        </span>
                      ) : (
                        <span className="font-mono text-xs font-semibold text-[#57534E] shrink-0">
                          {formatCurrency(variantModalProduct.price)}
                        </span>
                      )}
                    </button>
                  );
                })}
              </div>

              <button
                type="button"
                onClick={() => setVariantModalProduct(null)}
                className="w-full py-2 text-xs font-semibold text-[#57534E] hover:text-[#18181B] cursor-pointer"
              >
                Cancelar
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Modal: Registrar cliente manualmente cuando el SRI / Registro Civil no lo encuentra */}
      {manualCustomerOpen && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="manual-customer-modal-title"
          className="fixed inset-0 z-50 bg-[#18181B]/50 flex items-center justify-center p-4"
        >
          <div className="bg-white border border-[#E5E2DC] rounded-2xl w-full max-w-md max-h-[92dvh] flex flex-col overflow-hidden shadow-xl">
            <div className="px-5 py-4 border-b border-[#E5E2DC] flex items-center justify-between gap-3 shrink-0">
              <div className="flex items-center gap-2.5">
                <div className="w-9 h-9 rounded-xl bg-[#FFF3EC] text-[#C2410C] flex items-center justify-center shrink-0">
                  <UserPlus className="w-4 h-4" aria-hidden="true" />
                </div>
                <div>
                  <h2
                    id="manual-customer-modal-title"
                    className="text-base font-bold text-[#18181B]"
                  >
                    Registrar cliente manualmente
                  </h2>
                  <p className="text-[11px] text-[#6B7280]">
                    Al guardarlo aparecerá automáticamente al anotar su cédula o RUC.
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setManualCustomerOpen(false)}
                aria-label="Cerrar ventana"
                className="p-1.5 text-[#57534E] hover:text-[#18181B] rounded-lg hover:bg-[#F1EFEA] cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <form onSubmit={handleSaveManualCustomer} className="p-5 space-y-3.5 overflow-y-auto">
              {manualNotice && (
                <p className="text-xs text-[#9A3412] bg-[#FFF7ED] border border-[#FED7AA] rounded-xl px-3 py-2">
                  {manualNotice}
                </p>
              )}

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
                <div>
                  <label
                    htmlFor="manual-cust-type"
                    className="block text-xs font-semibold text-[#4B5563] mb-1"
                  >
                    Tipo ID
                  </label>
                  <CustomSelect
                    id="manual-cust-type"
                    size="sm"
                    value={manualIdType}
                    onChange={(v) => setManualIdType(v as 'cedula' | 'ruc' | 'pasaporte')}
                    options={[
                      { value: 'cedula', label: 'Cédula' },
                      { value: 'ruc', label: 'RUC' },
                      { value: 'pasaporte', label: 'Pasaporte' },
                    ]}
                  />
                </div>
                <div className="sm:col-span-2">
                  <label
                    htmlFor="manual-cust-id"
                    className="block text-xs font-semibold text-[#4B5563] mb-1"
                  >
                    Identificación *
                  </label>
                  <input
                    id="manual-cust-id"
                    type="text"
                    required
                    value={manualIdent}
                    onChange={(e) => {
                      setManualIdent(e.target.value);
                      setManualError('');
                    }}
                    className="w-full px-3 py-2 text-sm font-mono bg-white border border-[#D1D5DB] rounded-xl focus:outline-none focus:border-[#F26B21]"
                  />
                </div>
              </div>

              <div>
                <label
                  htmlFor="manual-cust-name"
                  className="block text-xs font-semibold text-[#4B5563] mb-1"
                >
                  Nombre completo / Razón social *
                </label>
                <input
                  id="manual-cust-name"
                  type="text"
                  required
                  autoFocus
                  value={manualName}
                  onChange={(e) => {
                    setManualName(e.target.value);
                    setManualError('');
                  }}
                  placeholder="Ej. MARÍA JOSÉ PÉREZ"
                  className="w-full px-3 py-2 text-sm bg-white border border-[#D1D5DB] rounded-xl uppercase focus:outline-none focus:border-[#F26B21]"
                />
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                <div>
                  <label
                    htmlFor="manual-cust-phone"
                    className="block text-xs font-semibold text-[#4B5563] mb-1"
                  >
                    Teléfono
                  </label>
                  <input
                    id="manual-cust-phone"
                    type="tel"
                    value={manualPhone}
                    onChange={(e) => setManualPhone(e.target.value)}
                    placeholder="099-000-0000"
                    className="w-full px-3 py-2 text-sm bg-white border border-[#D1D5DB] rounded-xl focus:outline-none focus:border-[#F26B21]"
                  />
                </div>
                <div>
                  <label
                    htmlFor="manual-cust-email"
                    className="block text-xs font-semibold text-[#4B5563] mb-1"
                  >
                    Correo (para factura)
                  </label>
                  <input
                    id="manual-cust-email"
                    type="email"
                    value={manualEmail}
                    onChange={(e) => setManualEmail(e.target.value)}
                    placeholder="cliente@correo.ec"
                    className="w-full px-3 py-2 text-sm bg-white border border-[#D1D5DB] rounded-xl focus:outline-none focus:border-[#F26B21]"
                  />
                </div>
              </div>

              <div>
                <label
                  htmlFor="manual-cust-address"
                  className="block text-xs font-semibold text-[#4B5563] mb-1"
                >
                  Dirección
                </label>
                <input
                  id="manual-cust-address"
                  type="text"
                  value={manualAddress}
                  onChange={(e) => setManualAddress(e.target.value)}
                  placeholder="Opcional"
                  className="w-full px-3 py-2 text-sm bg-white border border-[#D1D5DB] rounded-xl focus:outline-none focus:border-[#F26B21]"
                />
              </div>

              {manualError && (
                <p role="alert" className="text-xs font-medium text-[#B91C1C]">
                  {manualError}
                </p>
              )}

              <div className="pt-2 flex items-center justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setManualCustomerOpen(false)}
                  className="px-4 py-2 text-xs font-semibold text-[#57534E] bg-[#F1EFEA] hover:bg-[#E7E4DC] rounded-xl cursor-pointer"
                >
                  Cancelar
                </button>
                <button
                  type="submit"
                  className="px-4 py-2 text-xs font-bold text-white bg-[#F26B21] hover:bg-[#EA580C] rounded-xl cursor-pointer"
                >
                  Guardar y usar en venta
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
