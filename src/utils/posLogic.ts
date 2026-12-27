import {
  CartItem,
  CategoryId,
  ComandaContent,
  HeldTicket,
  KardexEntry,
  Order,
  PaymentMethod,
  PosState,
  Product,
  Promotion,
  PromotionTarget,
  PurchaseItem,
  ServiceType,
  SriDocumentCode,
  StockMovement,
} from '../types/pos';

export interface CartTotals {
  subtotal: number;
  promoDiscount: number;
  discountAmount: number;
  total: number;
  totalChickenUnits: number;
  totalItems: number;
}

/** Pollos del horno: 3 decimales para que ⅛ (0,125) no se redondee a 0,13. */
export function roundChickens(value: number): number {
  return Math.round((value + Number.EPSILON) * 1000) / 1000;
}

/**
 * Producto principal del que descuenta una porción, o undefined si el producto lleva su propio stock.
 * Un solo nivel: el principal no puede ser a su vez porción de otro.
 */
export function getPortionParent(
  product: Pick<Product, 'id' | 'portionOfId' | 'chickenUnits' | 'comboItems'>,
  products: Product[]
): Product | undefined {
  if (isCombo(product)) return undefined;
  if (!product.portionOfId || product.portionOfId === product.id) return undefined;
  if (!(product.chickenUnits > 0)) return undefined;
  const parent = products.find((p) => p.id === product.portionOfId);
  if (!parent || parent.portionOfId || isCombo(parent)) return undefined;
  return parent;
}

/** Indica si un producto representa pollo (por categoría, unidades o nombre). */
export function isChickenProduct(
  product?: Pick<Product, 'category' | 'chickenUnits' | 'name' | 'portionOfId'>
): boolean {
  if (!product) return false;
  if (product.category === 'pollos' || /\bpollo/i.test(product.name)) return true;
  return !product.portionOfId && (product.chickenUnits ?? 0) > 0;
}

/**
 * Unidades reales de pollo para reportes/horno.
 * Si el producto descuenta stock de otro producto que NO es pollo (ej. pan de hamburguesa), devuelve 0.
 */
export function effectiveChickenUnits(
  product: Pick<Product, 'id' | 'category' | 'chickenUnits' | 'name' | 'portionOfId' | 'comboItems'>,
  products: Product[]
): number {
  const components = getComboComponents(product, products);
  if (components.length > 0) {
    return roundChickens(
      components.reduce(
        (sum, c) => sum + c.quantity * effectiveChickenUnits(c.product, products),
        0
      )
    );
  }
  const parent = getPortionParent(product, products);
  if (parent) {
    return isChickenProduct(parent) ? product.chickenUnits : 0;
  }
  return product.chickenUnits ?? 0;
}

/** Un combo es un producto con contenido: vende sus componentes, no tiene stock propio. */
export function isCombo(product: Pick<Product, 'comboItems'>): boolean {
  return Array.isArray(product.comboItems) && product.comboItems.length > 0;
}

/** Componentes válidos de un combo (existen, no son combos y tienen cantidad > 0). */
export function getComboComponents(
  product: Pick<Product, 'id' | 'comboItems'>,
  products: Product[]
): { product: Product; quantity: number }[] {
  if (!isCombo(product)) return [];
  const result: { product: Product; quantity: number }[] = [];
  for (const item of product.comboItems!) {
    const component = products.find((p) => p.id === item.productId);
    if (!component || component.id === product.id || isCombo(component)) continue;
    if (!(item.quantity > 0)) continue;
    result.push({ product: component, quantity: item.quantity });
  }
  return result;
}

/** "1 pollos enteros + 2 papas" para mostrar el contenido de un combo. */
export function describeCombo(product: Pick<Product, 'id' | 'comboItems'>, products: Product[]): string {
  return getComboComponents(product, products)
    .map((c) => `${c.quantity} ${c.product.name}`)
    .join(' + ');
}

/** Cuánto stock descuenta cada producto al vender estas líneas (porciones → su principal). */
export function computeStockMovements(
  items: { productId: string; quantity: number }[],
  products: Product[]
): StockMovement[] {
  const byId = new Map(products.map((p) => [p.id, p]));
  const totals = new Map<string, number>();
  const add = (product: Product, quantity: number) => {
    const parent = getPortionParent(product, products);
    const targetId = parent ? parent.id : product.id;
    const qty = parent ? quantity * product.chickenUnits : quantity;
    totals.set(targetId, (totals.get(targetId) ?? 0) + qty);
  };
  for (const item of items) {
    const product = byId.get(item.productId);
    if (!product || !(item.quantity > 0)) continue;
    const components = getComboComponents(product, products);
    if (components.length > 0) {
      for (const c of components) add(c.product, item.quantity * c.quantity);
    } else {
      add(product, item.quantity);
    }
  }
  return [...totals.entries()].map(([productId, quantity]) => ({
    productId,
    quantity: roundChickens(quantity),
  }));
}

/** Unidades vendibles: porción → según su principal; combo → según el componente que menos alcance. */
export function availableUnits(product: Product, products: Product[]): number {
  const components = getComboComponents(product, products);
  if (components.length > 0) {
    return Math.min(
      ...components.map((c) => Math.floor(roundChickens(availableUnits(c.product, products) / c.quantity)))
    );
  }
  const parent = getPortionParent(product, products);
  if (!parent) return product.stock;
  return Math.floor(roundChickens(Math.max(0, parent.stock) / product.chickenUnits));
}

export function roundMoney(value: number): number {
  return Math.round((value + Number.EPSILON) * 100) / 100;
}

export function calculateCartTotals(
  items: CartItem[],
  discountPercent: number,
  promoDiscount = 0
): CartTotals {
  const safePercent = Math.min(
    100,
    Math.max(0, Number.isFinite(discountPercent) ? discountPercent : 0)
  );
  const subtotal = roundMoney(
    items.reduce((sum, item) => sum + item.unitPrice * item.quantity, 0)
  );
  const safePromo = roundMoney(
    Math.min(subtotal, Math.max(0, Number.isFinite(promoDiscount) ? promoDiscount : 0))
  );
  const afterPromo = roundMoney(Math.max(0, subtotal - safePromo));
  const manualDiscount = roundMoney((afterPromo * safePercent) / 100);
  const discountAmount = roundMoney(safePromo + manualDiscount);
  const total = roundMoney(Math.max(0, subtotal - discountAmount));
  const totalChickenUnits = roundChickens(
    items.reduce((sum, item) => sum + item.chickenUnits * item.quantity, 0)
  );
  const totalItems = items.reduce((sum, item) => sum + item.quantity, 0);

  return {
    subtotal,
    promoDiscount: safePromo,
    discountAmount,
    total,
    totalChickenUnits,
    totalItems,
  };
}

export interface TaxBreakdown {
  subtotalBeforeTax: number;
  taxAmount: number;
  grandTotal: number;
}

export function calculateInvoiceTax(
  amountAfterDiscount: number,
  taxRatePercent: number,
  pricesIncludeTax: boolean
): TaxBreakdown {
  const safeAmount = roundMoney(Math.max(0, amountAfterDiscount));
  const safeRate = Math.max(0, Number.isFinite(taxRatePercent) ? taxRatePercent : 0);

  if (safeRate === 0) {
    return {
      subtotalBeforeTax: safeAmount,
      taxAmount: 0,
      grandTotal: safeAmount,
    };
  }

  if (pricesIncludeTax) {
    const base = roundMoney(safeAmount / (1 + safeRate / 100));
    const tax = roundMoney(safeAmount - base);
    return {
      subtotalBeforeTax: base,
      taxAmount: tax,
      grandTotal: safeAmount,
    };
  }

  const tax = roundMoney((safeAmount * safeRate) / 100);
  return {
    subtotalBeforeTax: safeAmount,
    taxAmount: tax,
    grandTotal: roundMoney(safeAmount + tax),
  };
}

export function formatSriInvoiceNumber(
  establishment: string,
  emissionPoint: string,
  sequential: number
): string {
  const est = establishment.replace(/\D/g, '').padStart(3, '0').slice(0, 3);
  const pto = emissionPoint.replace(/\D/g, '').padStart(3, '0').slice(0, 3);
  const seq = String(Math.max(1, Math.floor(sequential))).padStart(9, '0');
  return `${est}-${pto}-${seq}`;
}

export function generateSriAccessKey(
  dateIso: string,
  ruc: string,
  invoiceNumber: string,
  environment: 'pruebas' | 'produccion',
  docType: SriDocumentCode = '01'
): string {
  const d = new Date(dateIso);
  const parts = new Intl.DateTimeFormat('en-GB', {
    timeZone: 'America/Guayaquil',
    day: '2-digit',
    month: '2-digit',
    year: 'numeric',
  }).formatToParts(d);
  const dd = parts.find((p) => p.type === 'day')?.value ?? '01';
  const mm = parts.find((p) => p.type === 'month')?.value ?? '01';
  const yyyy = parts.find((p) => p.type === 'year')?.value ?? '2026';
  const cleanRuc = ruc.replace(/\D/g, '').padEnd(13, '0').slice(0, 13);
  const envDigit = environment === 'produccion' ? '2' : '1';
  const cleanSeries = invoiceNumber.replace(/\D/g, '').padEnd(15, '0').slice(0, 15);
  const numericCode = String((d.getTime() % 89999999) + 10000000);
  const emissionType = '1';
  const base48 = `${dd}${mm}${yyyy}${docType}${cleanRuc}${envDigit}${cleanSeries}${numericCode}${emissionType}`;
  // Modulo 11 check digit
  let factor = 2;
  let sum = 0;
  for (let i = base48.length - 1; i >= 0; i--) {
    sum += Number(base48[i]) * factor;
    factor = factor === 7 ? 2 : factor + 1;
  }
  const mod = 11 - (sum % 11);
  const checkDigit = mod === 11 ? 0 : mod === 10 ? 1 : mod;
  return `${base48}${checkDigit}`;
}

export interface ChangeResult {
  isValid: boolean;
  change: number;
  shortfall: number;
}

export function calculateChange(total: number, cashReceived: number): ChangeResult {
  const safeTotal = roundMoney(Math.max(0, total));
  const safeCash = roundMoney(Number.isFinite(cashReceived) ? cashReceived : 0);

  if (safeCash < safeTotal) {
    return {
      isValid: false,
      change: 0,
      shortfall: roundMoney(safeTotal - safeCash),
    };
  }

  return {
    isValid: true,
    change: roundMoney(safeCash - safeTotal),
    shortfall: 0,
  };
}

export const CONSUMIDOR_FINAL_IDENTIFICATION = '9999999999999';
export const CONSUMIDOR_FINAL_INVOICE_LIMIT = 50;

export function isConsumidorFinalIdentification(identification?: string): boolean {
  const clean = (identification ?? '').trim();
  return clean === '' || clean === CONSUMIDOR_FINAL_IDENTIFICATION;
}

export interface CheckoutInput {
  items: CartItem[];
  serviceType: ServiceType;
  tableNumber?: number;
  customerName: string;
  customerIdentification?: string;
  documentType?: '01' | '02';
  deliveryAddress: string;
  paymentMethod: PaymentMethod;
  paymentBank?: string;
  paymentReference?: string;
  cashReceived: number;
  discountPercent: number;
  promoDiscount?: number;
  expectedTotal?: number;
}

export interface ValidationResult {
  valid: boolean;
  errors: string[];
}

export function validateCheckout(input: CheckoutInput): ValidationResult {
  const errors: string[] = [];

  if (input.items.length === 0) {
    errors.push('Agrega al menos un producto al pedido antes de cobrar.');
  }

  // El stock (incluido el del pollo principal) no bloquea el cobro: se vende y queda en 0, como antes.
  const totals = calculateCartTotals(
    input.items,
    input.discountPercent,
    input.promoDiscount ?? 0
  );
  const amountDue =
    input.expectedTotal !== undefined && Number.isFinite(input.expectedTotal)
      ? Math.max(0, input.expectedTotal)
      : totals.total;

  if (
    (input.documentType ?? '01') === '01' &&
    isConsumidorFinalIdentification(input.customerIdentification) &&
    amountDue > CONSUMIDOR_FINAL_INVOICE_LIMIT
  ) {
    errors.push(
      `El SRI no permite Facturas mayores a ${formatCurrency(CONSUMIDOR_FINAL_INVOICE_LIMIT)} a Consumidor Final. Selecciona un cliente con Cédula/RUC o emite Nota de Venta.`
    );
  }

  if (input.serviceType === 'mesa') {
    if (!input.tableNumber || input.tableNumber < 1) {
      errors.push('Selecciona un número de mesa válido.');
    }
  }

  if (input.serviceType === 'domicilio') {
    if (!input.customerName.trim()) {
      errors.push('Ingresa el nombre del cliente para el pedido a domicilio.');
    }
    if (!input.deliveryAddress.trim()) {
      errors.push('Ingresa la dirección de entrega para el pedido a domicilio.');
    }
  }

  if (input.paymentMethod === 'efectivo') {
    const changeCheck = calculateChange(amountDue, input.cashReceived);
    if (!changeCheck.isValid) {
      errors.push(
        `El efectivo recibido es insuficiente. Faltan ${formatCurrency(changeCheck.shortfall)}.`
      );
    }
  }

  if (input.paymentMethod === 'transferencia') {
    if (!input.paymentBank?.trim()) {
      errors.push('Selecciona el banco o plataforma de la transferencia.');
    }
    if (!input.paymentReference?.trim()) {
      errors.push('Ingresa el número de comprobante de la transferencia.');
    }
  }

  return {
    valid: errors.length === 0,
    errors,
  };
}

export interface NewProductInput {
  name: string;
  description: string;
  category: CategoryId;
  price: number;
  chickenUnits: number;
  allowZeroPrice?: boolean;
}

export function validateNewProduct(input: NewProductInput): ValidationResult {
  const errors: string[] = [];

  if (!input.name.trim() || input.name.trim().length < 2) {
    errors.push('El nombre del producto debe tener al menos 2 caracteres.');
  }

  if (
    !Number.isFinite(input.price) ||
    (input.allowZeroPrice ? input.price < 0 : input.price <= 0)
  ) {
    errors.push(
      input.allowZeroPrice
        ? 'El precio debe ser $0.00 o mayor.'
        : 'El precio debe ser mayor a $0.00.'
    );
  }

  if (
    !Number.isFinite(input.chickenUnits) ||
    input.chickenUnits < 0 ||
    input.chickenUnits > 10
  ) {
    errors.push('La equivalencia en pollos debe estar entre 0 y 10.');
  }

  return {
    valid: errors.length === 0,
    errors,
  };
}

export interface ShiftSummary {
  cashSales: number;
  cardSales: number;
  transferSales: number;
  totalSales: number;
  completedCount: number;
  cancelledCount: number;
  totalChickensSold: number;
  expectedCash: number;
}

export function calculateShiftSummary(
  orders: Order[],
  openingFloat: number
): ShiftSummary {
  let cashSales = 0;
  let cardSales = 0;
  let transferSales = 0;
  let completedCount = 0;
  let cancelledCount = 0;
  let totalChickensSold = 0;

  for (const order of orders) {
    if (order.status === 'cancelado') {
      cancelledCount += 1;
      continue;
    }

    completedCount += 1;
    totalChickensSold += order.totalChickenUnits;

    if (order.paymentMethod === 'efectivo') {
      cashSales += order.total;
    } else if (order.paymentMethod === 'tarjeta') {
      cardSales += order.total;
    } else if (order.paymentMethod === 'transferencia') {
      transferSales += order.total;
    }
  }

  const safeFloat = roundMoney(
    Math.max(0, Number.isFinite(openingFloat) ? openingFloat : 0)
  );
  const roundedCash = roundMoney(cashSales);
  const roundedCard = roundMoney(cardSales);
  const roundedTransfer = roundMoney(transferSales);
  const totalSales = roundMoney(roundedCash + roundedCard + roundedTransfer);

  return {
    cashSales: roundedCash,
    cardSales: roundedCard,
    transferSales: roundedTransfer,
    totalSales,
    completedCount,
    cancelledCount,
    totalChickensSold: roundChickens(totalChickensSold),
    expectedCash: roundMoney(safeFloat + roundedCash),
  };
}

export interface DiscrepancyResult {
  difference: number;
  status: 'cuadrado' | 'sobrante' | 'faltante';
}

export function calculateCashDiscrepancy(
  expectedCash: number,
  countedCash: number
): DiscrepancyResult {
  const diff = roundMoney(countedCash - expectedCash);
  if (Math.abs(diff) < 0.01) {
    return { difference: 0, status: 'cuadrado' };
  }
  if (diff > 0) {
    return { difference: diff, status: 'sobrante' };
  }
  return { difference: diff, status: 'faltante' };
}

export interface PurchaseTaxBucket {
  rate: number;
  subtotal: number;
  taxAmount: number;
}

export interface PurchaseTotals {
  subtotal: number;
  subtotal0: number;
  subtotalTaxed: number;
  taxAmount: number;
  total: number;
  byRate: PurchaseTaxBucket[];
}

export function calculatePurchaseTotals(
  items: PurchaseItem[],
  taxRatePercent: number
): PurchaseTotals {
  const fallback = Math.max(
    0,
    Number.isFinite(taxRatePercent) ? taxRatePercent : 0
  );
  let subtotal = 0;
  let subtotal0 = 0;
  let subtotalTaxed = 0;
  let taxAmount = 0;
  const bucketMap = new Map<number, PurchaseTaxBucket>();

  for (const i of items) {
    const lineSub = roundMoney(i.quantity * i.unitCost);
    const rate =
      i.taxRate !== undefined && Number.isFinite(i.taxRate)
        ? Math.max(0, i.taxRate)
        : fallback;
    const lineTax = rate === 0 ? 0 : roundMoney((lineSub * rate) / 100);
    subtotal = roundMoney(subtotal + lineSub);
    if (rate === 0) {
      subtotal0 = roundMoney(subtotal0 + lineSub);
    } else {
      subtotalTaxed = roundMoney(subtotalTaxed + lineSub);
      taxAmount = roundMoney(taxAmount + lineTax);
    }

    const prev = bucketMap.get(rate);
    if (prev) {
      prev.subtotal = roundMoney(prev.subtotal + lineSub);
      prev.taxAmount = roundMoney(prev.taxAmount + lineTax);
    } else {
      bucketMap.set(rate, { rate, subtotal: lineSub, taxAmount: lineTax });
    }
  }

  const byRate = Array.from(bucketMap.values()).sort((a, b) => b.rate - a.rate);

  return {
    subtotal,
    subtotal0,
    subtotalTaxed,
    taxAmount,
    total: roundMoney(subtotal + taxAmount),
    byRate,
  };
}

export interface StockAdjustmentResult {
  newStock: number;
  qtyIn: number;
  qtyOut: number;
}

export function applyStockAdjustment(
  currentStock: number,
  mode: 'entrada' | 'salida' | 'merma' | 'conteo',
  quantity: number
): StockAdjustmentResult {
  const safeCurrent = Math.max(0, Number.isFinite(currentStock) ? currentStock : 0);
  const safeQty = Math.max(0, Number.isFinite(quantity) ? quantity : 0);

  if (mode === 'entrada') {
    return {
      newStock: roundMoney(safeCurrent + safeQty),
      qtyIn: roundMoney(safeQty),
      qtyOut: 0,
    };
  }
  if (mode === 'salida' || mode === 'merma') {
    const actualOut = roundMoney(Math.min(safeCurrent, safeQty));
    return {
      newStock: roundMoney(Math.max(0, safeCurrent - safeQty)),
      qtyIn: 0,
      qtyOut: actualOut,
    };
  }
  // conteo físico: sets exact stock
  const diff = roundMoney(safeQty - safeCurrent);
  return {
    newStock: roundMoney(safeQty),
    qtyIn: diff > 0 ? diff : 0,
    qtyOut: diff < 0 ? roundMoney(Math.abs(diff)) : 0,
  };
}

export function formatCurrency(amount: number): string {
  const safe = Number.isFinite(amount) ? amount : 0;
  return new Intl.NumberFormat('es-EC', {
    style: 'currency',
    currency: 'USD',
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  }).format(safe);
}

/** Presas por pollo entero (2 alas, 2 pechugas, 2 piernas, 2 caderas). */
export const PRESAS_POR_POLLO = 8;

/**
 * Stock de un pollo principal en pollos enteros y presas sueltas: 16.875 → "16 pollos y 7 presas".
 * Si la fracción no es un número exacto de presas, muestra el decimal.
 */
export function formatPolloStock(stock: number): string {
  const value = roundChickens(Math.max(0, stock));
  const whole = Math.floor(value + 1e-9);
  const presas = Math.round((value - whole) * PRESAS_POR_POLLO);
  if (Math.abs(presas / PRESAS_POR_POLLO - (value - whole)) > 0.001) return String(value);
  if (presas === PRESAS_POR_POLLO) return formatPolloStock(whole + 1);
  const pollos = `${whole} ${whole === 1 ? 'pollo' : 'pollos'}`;
  if (presas === 0) return pollos;
  const sueltas = `${presas} ${presas === 1 ? 'presa' : 'presas'}`;
  return whole === 0 ? sueltas : `${pollos} y ${sueltas}`;
}

/**
 * Formatea una cantidad de stock según si el producto representa pollo o un insumo/producto general.
 * Evita mostrar "pollo / pollos" en ingredientes o platos que no son pollo.
 */
export function formatStockQuantity(
  product: Pick<Product, 'category' | 'chickenUnits' | 'name' | 'portionOfId'>,
  quantity: number
): string {
  if (isChickenProduct(product)) {
    return formatPolloStock(quantity);
  }
  return String(roundChickens(Math.max(0, quantity)));
}

/**
 * Determina si un producto debe mostrarse como vendible en el POS:
 * se oculta cuando está marcado como materia prima/insumo (`hideInPos`)
 * o cuando su categoría está marcada como oculta (`active === false`).
 */
export function isProductVisibleInPos(
  product: Pick<Product, 'category' | 'hideInPos'>,
  categories: { id: string; label?: string; active: boolean }[]
): boolean {
  if (product.hideInPos) return false;
  const rawCat = String(product.category ?? '').trim();
  const normalizedCat = rawCat.toLowerCase();
  const category = categories.find(
    (c) =>
      c.id === product.category ||
      c.id.trim().toLowerCase() === normalizedCat ||
      (c.label && c.label.trim().toLowerCase() === normalizedCat)
  );
  if (category && category.active === false) return false;
  return true;
}

export function formatChickenCount(units: number): string {
  const rounded = roundChickens(units);
  if (rounded === 1) return '1 pollo';
  if (rounded === 0.5) return '½ pollo';
  if (rounded === 0.25) return '¼ pollo';
  if (rounded === 0.125) return '⅛ pollo';
  if (rounded === 0.75) return '¾ pollo';
  return `${
    rounded % 1 === 0 ? rounded.toFixed(0) : String(rounded)
  } pollos`;
}

/** Qué debe llevar la comanda: solo lo que cocina aún no recibió o, si no hay nada nuevo, todo. */
export function buildComandaContent(items: CartItem[]): ComandaContent {
  const pending = items
    .map((item) => ({ ...item, quantity: item.quantity - (item.comandaPrintedQty ?? 0) }))
    .filter((item) => item.quantity > 0);
  if (pending.length === 0) return { items, kind: 'reimpresion' };
  const anyPrinted = items.some((item) => (item.comandaPrintedQty ?? 0) > 0);
  return { items: pending, kind: anyPrinted ? 'adicional' : 'completa' };
}

/** Pedido más reciente: la última venta no anulada o la última mesa guardada sin cobrar. */
export function findLastOrder(
  orders: Order[],
  heldTickets: HeldTicket[]
): { sale: Order } | { ticket: HeldTicket } | null {
  const latest = <T extends { createdAt: string }>(list: T[]): T | undefined =>
    list.reduce<T | undefined>(
      (best, x) => (!best || Date.parse(x.createdAt) > Date.parse(best.createdAt) ? x : best),
      undefined
    );
  const sale = latest(orders.filter((o) => o.status !== 'cancelado'));
  const ticket = latest(
    heldTickets.filter((tk) => tk.serviceType === 'mesa' && tk.items.length > 0)
  );
  if (ticket && (!sale || Date.parse(ticket.createdAt) > Date.parse(sale.createdAt))) {
    return { ticket };
  }
  return sale ? { sale } : null;
}

/** Marca todas las unidades actuales como ya enviadas en una comanda. */
export function markComandaPrinted(items: CartItem[]): CartItem[] {
  return items.map((item) => ({ ...item, comandaPrintedQty: item.quantity }));
}

/**
 * Vista imprimible de un pedido abierto (mesa sin cobrar). No es una venta: va sin número de
 * comprobante, folio ni clave de acceso; esos los asigna el servidor al cobrar.
 */
export function buildPreCuentaOrder(
  ticket: HeldTicket,
  opts: {
    promotions: Promotion[];
    documentType: '01' | '02';
    taxRate: number;
    pricesIncludeTax: boolean;
    customerIdentification?: string;
  }
): Order {
  const promo = calculateCartPromotions(ticket.items, opts.promotions);
  const totals = calculateCartTotals(ticket.items, ticket.discountPercent, promo.totalPromoDiscount);
  const taxRate = opts.documentType === '02' ? 0 : opts.taxRate;
  const tax = calculateInvoiceTax(totals.total, taxRate, opts.pricesIncludeTax);
  return {
    id: ticket.id,
    folio: 0,
    documentType: opts.documentType,
    invoiceNumber: '',
    accessKey: '',
    sriStatus: 'pendiente',
    createdAt: ticket.createdAt,
    serviceType: ticket.serviceType,
    tableNumber: ticket.tableNumber,
    customerId: ticket.customerId,
    customerIdentification: opts.customerIdentification,
    customerName: ticket.customerName.trim() || 'CONSUMIDOR FINAL',
    customerPhone: ticket.customerPhone,
    items: ticket.items,
    subtotal: totals.subtotal,
    discountPercent: ticket.discountPercent,
    discountAmount: totals.discountAmount,
    subtotalBeforeTax: tax.subtotalBeforeTax,
    taxRate,
    taxAmount: tax.taxAmount,
    total: tax.grandTotal,
    totalChickenUnits: totals.totalChickenUnits,
    paymentMethod: 'efectivo',
    status: 'preparando',
    promotionName: promo.promotionName,
  };
}

export function formatServiceLabel(
  order: Pick<Order, 'serviceType' | 'tableNumber'>
): string {
  if (order.serviceType === 'mesa') {
    return `Mesa ${order.tableNumber ?? 1}`;
  }
  if (order.serviceType === 'para_llevar') {
    return 'Para llevar';
  }
  if (order.serviceType === 'domicilio') {
    return 'Domicilio';
  }
  return 'En el local';
}

export function formatPaymentLabel(method: PaymentMethod): string {
  if (method === 'efectivo') return 'Efectivo';
  if (method === 'tarjeta') return 'Tarjeta';
  return 'Transferencia';
}

function escapeCsvCell(value: string | number): string {
  const str = String(value);
  if (str.includes(',') || str.includes('"') || str.includes('\n')) {
    return `"${str.replace(/"/g, '""')}"`;
  }
  return str;
}

export function ordersToCsv(orders: Order[]): string {
  const header = [
    'Folio',
    'FacturaSRI',
    'EstadoSRI',
    'Fecha',
    'Servicio',
    'Cliente',
    'Articulos',
    'Pollos',
    'Metodo',
    'Total',
    'Estado',
  ];

  const rows = orders.map((order) => [
    `#${order.folio}`,
    order.invoiceNumber || '',
    order.sriStatus || 'autorizada',
    order.createdAt,
    formatServiceLabel(order),
    order.customerName || 'Consumidor Final',
    order.items.map((i) => `${i.quantity}x ${i.name}`).join(' | '),
    order.totalChickenUnits,
    formatPaymentLabel(order.paymentMethod),
    order.total.toFixed(2),
    order.status,
  ]);

  return [header, ...rows]
    .map((row) => row.map(escapeCsvCell).join(','))
    .join('\n');
}

export function kardexToCsv(entries: KardexEntry[]): string {
  const header = [
    'Fecha',
    'SKU',
    'Producto',
    'Movimiento',
    'Referencia',
    'Entrada',
    'Salida',
    'SaldoAnterior',
    'SaldoNuevo',
    'CostoUnitario',
    'Nota',
  ];

  const rows = entries.map((e) => [
    e.createdAt,
    e.productSku,
    e.productName,
    e.type,
    e.reference,
    e.qtyIn,
    e.qtyOut,
    e.previousStock,
    e.newStock,
    e.unitCost.toFixed(2),
    e.note,
  ]);

  return [header, ...rows]
    .map((row) => row.map(escapeCsvCell).join(','))
    .join('\n');
}

function sqlQuote(val: string | number | boolean | undefined): string {
  if (val === undefined || val === null) return 'NULL';
  if (typeof val === 'number') return String(val);
  if (typeof val === 'boolean') return val ? '1' : '0';
  return `'${String(val).replace(/'/g, "''")}'`;
}

export function generateSqliteDump(state: PosState): string {
  const lines: string[] = [
    '-- Respaldo SQLite3 generado por el sistema POS',
    `-- Empresa: ${state.config.company.commercialName} (RUC ${state.config.company.ruc})`,
    `-- Fecha: ${new Date().toISOString()}`,
    'PRAGMA foreign_keys = ON;',
    'BEGIN TRANSACTION;',
    '',
    'CREATE TABLE IF NOT EXISTS categories (id TEXT PRIMARY KEY, label TEXT NOT NULL, active INTEGER NOT NULL);',
    'CREATE TABLE IF NOT EXISTS products (id TEXT PRIMARY KEY, sku TEXT NOT NULL, name TEXT NOT NULL, category TEXT NOT NULL, price REAL NOT NULL, cost REAL NOT NULL, stock REAL NOT NULL, min_stock REAL NOT NULL, available INTEGER NOT NULL);',
    'CREATE TABLE IF NOT EXISTS customers (id TEXT PRIMARY KEY, id_type TEXT NOT NULL, identification TEXT NOT NULL, name TEXT NOT NULL, email TEXT, phone TEXT, address TEXT);',
    'CREATE TABLE IF NOT EXISTS suppliers (id TEXT PRIMARY KEY, ruc TEXT NOT NULL, name TEXT NOT NULL, contact_name TEXT, phone TEXT, email TEXT);',
    'CREATE TABLE IF NOT EXISTS orders (id TEXT PRIMARY KEY, folio INTEGER NOT NULL, invoice_number TEXT NOT NULL, sri_status TEXT NOT NULL, created_at TEXT NOT NULL, customer_name TEXT NOT NULL, payment_method TEXT NOT NULL, total REAL NOT NULL, status TEXT NOT NULL);',
    'CREATE TABLE IF NOT EXISTS purchases (id TEXT PRIMARY KEY, invoice_number TEXT NOT NULL, supplier_name TEXT NOT NULL, created_at TEXT NOT NULL, total REAL NOT NULL, status TEXT NOT NULL);',
    'CREATE TABLE IF NOT EXISTS kardex (id TEXT PRIMARY KEY, created_at TEXT NOT NULL, product_sku TEXT NOT NULL, product_name TEXT NOT NULL, type TEXT NOT NULL, reference TEXT NOT NULL, qty_in REAL NOT NULL, qty_out REAL NOT NULL, new_stock REAL NOT NULL);',
    '',
  ];

  for (const c of state.categories) {
    lines.push(
      `INSERT OR REPLACE INTO categories VALUES (${sqlQuote(c.id)}, ${sqlQuote(c.label)}, ${sqlQuote(c.active)});`
    );
  }
  for (const p of state.products) {
    lines.push(
      `INSERT OR REPLACE INTO products VALUES (${sqlQuote(p.id)}, ${sqlQuote(p.sku)}, ${sqlQuote(p.name)}, ${sqlQuote(p.category)}, ${sqlQuote(p.price)}, ${sqlQuote(p.cost)}, ${sqlQuote(p.stock)}, ${sqlQuote(p.minStock)}, ${sqlQuote(p.available)});`
    );
  }
  for (const cu of state.customers) {
    lines.push(
      `INSERT OR REPLACE INTO customers VALUES (${sqlQuote(cu.id)}, ${sqlQuote(cu.idType)}, ${sqlQuote(cu.identification)}, ${sqlQuote(cu.name)}, ${sqlQuote(cu.email)}, ${sqlQuote(cu.phone)}, ${sqlQuote(cu.address)});`
    );
  }
  for (const s of state.suppliers) {
    lines.push(
      `INSERT OR REPLACE INTO suppliers VALUES (${sqlQuote(s.id)}, ${sqlQuote(s.ruc)}, ${sqlQuote(s.name)}, ${sqlQuote(s.contactName)}, ${sqlQuote(s.phone)}, ${sqlQuote(s.email)});`
    );
  }
  for (const o of state.orders) {
    lines.push(
      `INSERT OR REPLACE INTO orders VALUES (${sqlQuote(o.id)}, ${sqlQuote(o.folio)}, ${sqlQuote(o.invoiceNumber)}, ${sqlQuote(o.sriStatus)}, ${sqlQuote(o.createdAt)}, ${sqlQuote(o.customerName)}, ${sqlQuote(o.paymentMethod)}, ${sqlQuote(o.total)}, ${sqlQuote(o.status)});`
    );
  }
  for (const pu of state.purchases) {
    lines.push(
      `INSERT OR REPLACE INTO purchases VALUES (${sqlQuote(pu.id)}, ${sqlQuote(pu.invoiceNumber)}, ${sqlQuote(pu.supplierName)}, ${sqlQuote(pu.createdAt)}, ${sqlQuote(pu.total)}, ${sqlQuote(pu.status)});`
    );
  }
  for (const k of state.kardex) {
    lines.push(
      `INSERT OR REPLACE INTO kardex VALUES (${sqlQuote(k.id)}, ${sqlQuote(k.createdAt)}, ${sqlQuote(k.productSku)}, ${sqlQuote(k.productName)}, ${sqlQuote(k.type)}, ${sqlQuote(k.reference)}, ${sqlQuote(k.qtyIn)}, ${sqlQuote(k.qtyOut)}, ${sqlQuote(k.newStock)});`
    );
  }

  lines.push('', 'COMMIT;');
  return lines.join('\n');
}

export function findProductByScanCode(
  products: Product[],
  rawCode: string
): Product | undefined {
  const normalized = rawCode.trim().toLowerCase();
  if (!normalized) return undefined;

  const bySku = products.find(
    (p) => p.available && p.sku.toLowerCase() === normalized
  );
  if (bySku) return bySku;

  const byExactName = products.find(
    (p) => p.available && p.name.toLowerCase() === normalized
  );
  if (byExactName) return byExactName;

  return undefined;
}

export function addProductToCartTop(
  cart: CartItem[],
  product: Product,
  variantOrIdFactory?: string | (() => string),
  maybeIdFactory?: () => string
): CartItem[] {
  if (!product.available) return cart;

  const selectedVariant =
    typeof variantOrIdFactory === 'string' && variantOrIdFactory.trim()
      ? variantOrIdFactory.trim()
      : undefined;
  const idFactory: () => string =
    typeof variantOrIdFactory === 'function'
      ? variantOrIdFactory
      : maybeIdFactory ??
        (() => `ci-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`);

  const existingIndex = cart.findIndex(
    (item) =>
      item.productId === product.id &&
      (item.variant || undefined) === selectedVariant &&
      item.note === ''
  );

  if (existingIndex >= 0) {
    const existing = cart[existingIndex];
    const updated: CartItem = { ...existing, quantity: existing.quantity + 1 };
    return [updated, ...cart.filter((_, idx) => idx !== existingIndex)];
  }

  return [
    {
      cartItemId: idFactory(),
      productId: product.id,
      name: product.name,
      unitPrice: product.price,
      quantity: 1,
      chickenUnits: product.chickenUnits,
      note: '',
      ...(selectedVariant ? { variant: selectedVariant } : {}),
      supportsCutNotes: product.supportsCutNotes,
    },
    ...cart,
  ];
}

export type PromotionStatus = 'activa' | 'programada' | 'expirada' | 'inactiva';

/** Estado real de una promoción considerando activación manual y rango de fechas. */
export function getPromotionStatus(
  promo: Promotion,
  now: Date = new Date()
): PromotionStatus {
  if (!promo.active) return 'inactiva';
  const nowMs = now.getTime();
  if (promo.startAt) {
    const startMs = new Date(promo.startAt).getTime();
    if (Number.isFinite(startMs) && nowMs < startMs) return 'programada';
  }
  if (promo.endAt) {
    const endMs = new Date(promo.endAt).getTime();
    if (Number.isFinite(endMs) && nowMs > endMs) return 'expirada';
  }
  return 'activa';
}

export function isPromotionCurrentlyActive(
  promo: Promotion,
  now: Date = new Date()
): boolean {
  return getPromotionStatus(promo, now) === 'activa';
}

export function computeDiscountedPrice(
  basePrice: number,
  type: 'porcentaje' | 'monto_fijo',
  value: number
): number {
  const safeBase = Math.max(0, basePrice);
  const safeVal = Math.max(0, Number.isFinite(value) ? value : 0);
  if (type === 'porcentaje') {
    const pct = Math.min(100, safeVal);
    return roundMoney(Math.max(0, safeBase * (1 - pct / 100)));
  }
  return roundMoney(Math.max(0, safeBase - safeVal));
}

export function isMultiUnitPromotionType(type: Promotion['type']): boolean {
  return (
    type === 'dos_por_uno' ||
    type === 'tres_por_dos' ||
    type === 'segundo_plato' ||
    type === 'tercer_plato'
  );
}

/** Etiqueta corta de la mecánica de la promoción (ej. 2x1, -50% 2do, -15%). */
export function formatPromotionBadge(
  promo: Pick<Promotion, 'type' | 'value' | 'discountMode'>,
  override?: { type?: 'porcentaje' | 'monto_fijo'; value?: number }
): string {
  if (promo.type === 'dos_por_uno') return '2x1';
  if (promo.type === 'tres_por_dos') return '3x2';
  if (promo.type === 'segundo_plato') {
    const mode = promo.discountMode ?? 'porcentaje';
    return mode === 'monto_fijo'
      ? `-${formatCurrency(promo.value)} 2do`
      : `-${promo.value}% 2do`;
  }
  if (promo.type === 'tercer_plato') {
    const mode = promo.discountMode ?? 'porcentaje';
    return mode === 'monto_fijo'
      ? `-${formatCurrency(promo.value)} 3ro`
      : `-${promo.value}% 3ro`;
  }
  const effType = override?.type ?? promo.type;
  const effVal = override?.value ?? promo.value;
  return effType === 'porcentaje' ? `-${effVal}%` : `-${formatCurrency(effVal)}`;
}

/** Lista normalizada de platos/variantes incluidos en una promoción. */
export function getPromotionTargets(promo: Promotion): PromotionTarget[] {
  if (promo.targets && promo.targets.length > 0) {
    return promo.targets;
  }
  if (promo.productId) {
    return [
      {
        productId: promo.productId,
        productName: promo.productName,
        productSku: promo.productSku,
      },
    ];
  }
  return [];
}

function targetMatchesVariant(target: PromotionTarget, variant?: string): boolean {
  const restricted = target.variants?.filter((v) => v.trim().length > 0) ?? [];
  if (restricted.length === 0) return true;
  if (!variant || !variant.trim()) return false;
  const clean = variant.trim().toLowerCase();
  return restricted.some((v) => v.trim().toLowerCase() === clean);
}

/** Mejor precio promocional directo (para tarjetas con descuento directo o vista previa de variante). */
export function getProductPromotionPrice(
  product: Pick<Product, 'id' | 'price'>,
  promotions: Promotion[],
  now: Date = new Date(),
  variant?: string
): {
  originalPrice: number;
  finalPrice: number;
  promotion?: Promotion;
  appliedType?: Promotion['type'];
  appliedValue?: number;
  isMultiUnit?: boolean;
} {
  let bestDirectPromo: Promotion | undefined;
  let bestDirectPrice = product.price;
  let bestDirectType: 'porcentaje' | 'monto_fijo' | undefined;
  let bestDirectValue: number | undefined;
  let matchedMultiPromo: Promotion | undefined;

  for (const promo of promotions) {
    if (!isPromotionCurrentlyActive(promo, now)) continue;
    const targets = getPromotionTargets(promo);
    for (const target of targets) {
      if (target.productId !== product.id) continue;
      if (!targetMatchesVariant(target, variant)) continue;
      if (isMultiUnitPromotionType(promo.type)) {
        if (!matchedMultiPromo) matchedMultiPromo = promo;
        continue;
      }
      const effType = target.type ?? (promo.type === 'monto_fijo' ? 'monto_fijo' : 'porcentaje');
      const effValue = target.value ?? promo.value;
      const candidate = computeDiscountedPrice(product.price, effType, effValue);
      if (!bestDirectPromo || candidate < bestDirectPrice) {
        bestDirectPromo = promo;
        bestDirectPrice = candidate;
        bestDirectType = effType;
        bestDirectValue = effValue;
      }
    }
  }

  if (bestDirectPromo) {
    return {
      originalPrice: product.price,
      finalPrice: bestDirectPrice,
      promotion: bestDirectPromo,
      appliedType: bestDirectType,
      appliedValue: bestDirectValue,
      isMultiUnit: false,
    };
  }

  if (matchedMultiPromo) {
    return {
      originalPrice: product.price,
      finalPrice: product.price,
      promotion: matchedMultiPromo,
      appliedType: matchedMultiPromo.type,
      appliedValue: matchedMultiPromo.value,
      isMultiUnit: true,
    };
  }

  return { originalPrice: product.price, finalPrice: product.price };
}

/** Resumen de promoción para mostrar en la tarjeta del POS (incluyendo 2x1, 3x2, 2do/3er plato y variantes). */
export function getProductPromotionDisplay(
  product: Pick<Product, 'id' | 'price' | 'variants'>,
  promotions: Promotion[],
  now: Date = new Date()
): {
  hasPromo: boolean;
  onlyCertainVariants: boolean;
  applicableVariants: string[];
  minFinalPrice: number;
  promotion?: Promotion;
  badgeText?: string;
  isMultiUnit: boolean;
} {
  const productVariants = product.variants ?? [];
  if (productVariants.length === 0) {
    const info = getProductPromotionPrice(product, promotions, now);
    if (!info.promotion) {
      return {
        hasPromo: false,
        onlyCertainVariants: false,
        applicableVariants: [],
        minFinalPrice: product.price,
        isMultiUnit: false,
      };
    }
    const badgeText =
      !info.isMultiUnit && info.appliedType && info.appliedValue !== undefined
        ? formatPromotionBadge(info.promotion, {
            type: info.appliedType === 'monto_fijo' ? 'monto_fijo' : 'porcentaje',
            value: info.appliedValue,
          })
        : formatPromotionBadge(info.promotion);
    return {
      hasPromo: true,
      onlyCertainVariants: false,
      applicableVariants: [],
      minFinalPrice: info.finalPrice,
      promotion: info.promotion,
      badgeText,
      isMultiUnit: Boolean(info.isMultiUnit),
    };
  }

  const perVariant = productVariants.map((v) => ({
    variant: v,
    ...getProductPromotionPrice(product, promotions, now, v),
  }));
  const matched = perVariant.filter((r) => Boolean(r.promotion));
  if (matched.length === 0) {
    return {
      hasPromo: false,
      onlyCertainVariants: false,
      applicableVariants: [],
      minFinalPrice: product.price,
      isMultiUnit: false,
    };
  }

  const best = matched.reduce((a, b) => (b.finalPrice < a.finalPrice ? b : a));
  const bestPromo = best.promotion!;
  const badgeText =
    !best.isMultiUnit && best.appliedType && best.appliedValue !== undefined
      ? formatPromotionBadge(bestPromo, {
          type: best.appliedType === 'monto_fijo' ? 'monto_fijo' : 'porcentaje',
          value: best.appliedValue,
        })
      : formatPromotionBadge(bestPromo);

  return {
    hasPromo: true,
    onlyCertainVariants: matched.length < productVariants.length,
    applicableVariants: matched.map((m) => m.variant),
    minFinalPrice: best.finalPrice,
    promotion: bestPromo,
    badgeText,
    isMultiUnit: Boolean(best.isMultiUnit),
  };
}

export interface AppliedPromotionSummary {
  promotionId: string;
  name: string;
  code: string;
  badge: string;
  discountAmount: number;
}

export interface PromotionHintSummary {
  promotionId: string;
  name: string;
  badge: string;
  missingCount: number;
  sampleProductId: string;
  sampleVariant?: string;
}

export interface CartPromotionsResult {
  totalPromoDiscount: number;
  appliedPromotions: AppliedPromotionSummary[];
  promoHints: PromotionHintSummary[];
  promotionName?: string;
}

/**
 * Calcula las promociones activas aplicables al carrito (2x1, 3x2, 2do plato, 3er plato y descuentos directos).
 * Cada unidad del carrito participa como máximo en la promoción que mayor ahorro le dé al cliente.
 */
export function calculateCartPromotions(
  items: Pick<CartItem, 'productId' | 'unitPrice' | 'quantity' | 'variant'>[],
  promotions: Promotion[],
  now: Date = new Date()
): CartPromotionsResult {
  const activePromos = promotions.filter((p) => isPromotionCurrentlyActive(p, now));
  if (activePromos.length === 0 || items.length === 0) {
    return { totalPromoDiscount: 0, appliedPromotions: [], promoHints: [] };
  }

  interface UnitSlot {
    idx: number;
    productId: string;
    variant?: string;
    unitPrice: number;
  }

  const units: UnitSlot[] = [];
  for (const item of items) {
    const qty = Math.max(0, Math.floor(item.quantity));
    for (let i = 0; i < qty; i++) {
      units.push({
        idx: units.length,
        productId: item.productId,
        variant: item.variant,
        unitPrice: Math.max(0, item.unitPrice),
      });
    }
  }

  if (units.length === 0) {
    return { totalPromoDiscount: 0, appliedPromotions: [], promoHints: [] };
  }

  const claimed = new Set<number>();
  const appliedPromotions: AppliedPromotionSummary[] = [];

  const evaluatePromoOnUnclaimed = (promo: Promotion) => {
    const targets = getPromotionTargets(promo);
    if (targets.length === 0) return { savings: 0, consumed: [] as number[] };

    const matching: { unit: UnitSlot; target: PromotionTarget }[] = [];
    for (const u of units) {
      if (claimed.has(u.idx)) continue;
      const target = targets.find(
        (t) => t.productId === u.productId && targetMatchesVariant(t, u.variant)
      );
      if (target) matching.push({ unit: u, target });
    }
    if (matching.length === 0) return { savings: 0, consumed: [] as number[] };

    if (isMultiUnitPromotionType(promo.type)) {
      const groupSize = promo.type === 'dos_por_uno' || promo.type === 'segundo_plato' ? 2 : 3;
      if (matching.length < groupSize) return { savings: 0, consumed: [] as number[] };

      const sorted = [...matching].sort((a, b) => b.unit.unitPrice - a.unit.unitPrice);
      const numGroups = Math.floor(sorted.length / groupSize);
      let savings = 0;
      const consumed: number[] = [];

      for (let g = 0; g < numGroups; g++) {
        const start = g * groupSize;
        for (let offset = 0; offset < groupSize; offset++) {
          consumed.push(sorted[start + offset].unit.idx);
        }
        const discountedUnit = sorted[start + groupSize - 1].unit;
        if (promo.type === 'dos_por_uno' || promo.type === 'tres_por_dos') {
          savings = roundMoney(savings + discountedUnit.unitPrice);
        } else {
          const mode = promo.discountMode ?? 'porcentaje';
          const after = computeDiscountedPrice(discountedUnit.unitPrice, mode, promo.value);
          savings = roundMoney(savings + Math.max(0, discountedUnit.unitPrice - after));
        }
      }

      return { savings, consumed };
    }

    // Descuento directo por unidad ('porcentaje' | 'monto_fijo')
    let savings = 0;
    const consumed: number[] = [];
    const baseType = promo.type === 'monto_fijo' ? 'monto_fijo' : 'porcentaje';
    for (const { unit, target } of matching) {
      const effType = target.type ?? baseType;
      const effVal = target.value ?? promo.value;
      const after = computeDiscountedPrice(unit.unitPrice, effType, effVal);
      const diff = roundMoney(Math.max(0, unit.unitPrice - after));
      if (diff > 0) {
        savings = roundMoney(savings + diff);
        consumed.push(unit.idx);
      }
    }
    return { savings, consumed };
  };

  while (true) {
    let best: {
      promo: Promotion;
      savings: number;
      consumed: number[];
    } | null = null;

    for (const promo of activePromos) {
      const res = evaluatePromoOnUnclaimed(promo);
      if (res.savings > 0 && (!best || res.savings > best.savings)) {
        best = { promo, savings: res.savings, consumed: res.consumed };
      }
    }

    if (!best) break;
    best.consumed.forEach((id) => claimed.add(id));
    appliedPromotions.push({
      promotionId: best.promo.id,
      name: best.promo.name,
      code: best.promo.code,
      badge: formatPromotionBadge(best.promo),
      discountAmount: best.savings,
    });
  }

  const promoHints: PromotionHintSummary[] = [];
  for (const promo of activePromos) {
    if (!isMultiUnitPromotionType(promo.type)) continue;
    const targets = getPromotionTargets(promo);
    if (targets.length === 0) continue;
    const groupSize = promo.type === 'dos_por_uno' || promo.type === 'segundo_plato' ? 2 : 3;
    const unclaimedMatching = units.filter(
      (u) =>
        !claimed.has(u.idx) &&
        targets.some((t) => t.productId === u.productId && targetMatchesVariant(t, u.variant))
    );
    if (unclaimedMatching.length > 0 && unclaimedMatching.length < groupSize) {
      const sample = unclaimedMatching[unclaimedMatching.length - 1];
      promoHints.push({
        promotionId: promo.id,
        name: promo.name,
        badge: formatPromotionBadge(promo),
        missingCount: groupSize - unclaimedMatching.length,
        sampleProductId: sample.productId,
        sampleVariant: sample.variant,
      });
    }
  }

  const totalPromoDiscount = roundMoney(
    appliedPromotions.reduce((sum, p) => sum + p.discountAmount, 0)
  );
  const promotionName =
    appliedPromotions.length > 0
      ? appliedPromotions
          .map((p) => {
            const normName = p.name.toLowerCase().replace(/\*/g, 'x');
            const normBadge = p.badge.toLowerCase().replace(/\*/g, 'x');
            return normName.includes(normBadge) ? p.name : `${p.name} (${p.badge})`;
          })
          .join(', ')
      : undefined;

  return {
    totalPromoDiscount,
    appliedPromotions,
    promoHints,
    promotionName,
  };
}

export function formatPromotionWindow(promo: Promotion): string {
  if (!promo.startAt && !promo.endAt) {
    return promo.schedule || 'Siempre activa';
  }
  const fmt = (iso: string) =>
    new Date(iso).toLocaleString('es-EC', {
      day: '2-digit',
      month: '2-digit',
      year: 'numeric',
      hour: '2-digit',
      minute: '2-digit',
      hour12: false,
    });
  if (promo.startAt && promo.endAt) {
    return `${fmt(promo.startAt)} → ${fmt(promo.endAt)}`;
  }
  if (promo.endAt) return `Hasta ${fmt(promo.endAt)}`;
  return `Desde ${fmt(promo.startAt!)}`;
}

export function getPromotionRemainingLabel(
  promo: Promotion,
  now: Date = new Date()
): string | null {
  const status = getPromotionStatus(promo, now);
  if (status === 'inactiva') return 'Desactivada';
  if (status === 'expirada') return 'Tiempo cumplido';
  if (status === 'programada' && promo.startAt) {
    const diffMs = new Date(promo.startAt).getTime() - now.getTime();
    const hours = Math.ceil(diffMs / 3_600_000);
    return hours >= 24
      ? `Inicia en ${Math.ceil(hours / 24)} d`
      : `Inicia en ${Math.max(1, hours)} h`;
  }
  if (!promo.endAt) return 'Sin vencimiento';
  const diffMs = Math.max(0, new Date(promo.endAt).getTime() - now.getTime());
  const totalMins = Math.floor(diffMs / 60_000);
  const days = Math.floor(totalMins / (60 * 24));
  const hours = Math.floor((totalMins % (60 * 24)) / 60);
  const mins = totalMins % 60;
  if (days >= 1) return `Quedan ${days}d ${hours}h`;
  if (hours >= 1) return `Quedan ${hours}h ${mins}m`;
  return `Quedan ${Math.max(1, mins)}m`;
}

/**
 * Divide una lista de ítems de una cuenta en los ítems seleccionados para cobrar ahora
 * y los ítems que quedan pendientes en la mesa / ticket.
 */
export function splitCartItemsBySelection(
  items: CartItem[],
  selectedQuantities: Record<string, number>
): { selectedItems: CartItem[]; remainingItems: CartItem[] } {
  const selectedItems: CartItem[] = [];
  const remainingItems: CartItem[] = [];

  for (const item of items) {
    const rawQty = Number(selectedQuantities[item.cartItemId] ?? 0);
    const take = Math.max(
      0,
      Math.min(item.quantity, Number.isFinite(rawQty) ? Math.floor(rawQty) : 0)
    );
    const rem = item.quantity - take;
    // Lo ya impreso en cocina se reparte entre ambas cuentas sin duplicarse ni perderse.
    const printed = Math.min(item.quantity, item.comandaPrintedQty ?? 0);
    const takePrinted = Math.min(take, printed);
    const withPrinted = (quantity: number, qty: number): CartItem => ({
      ...item,
      quantity,
      ...(item.comandaPrintedQty !== undefined ? { comandaPrintedQty: qty } : {}),
    });
    if (take > 0) {
      selectedItems.push(withPrinted(take, takePrinted));
    }
    if (rem > 0) {
      remainingItems.push(withPrinted(rem, printed - takePrinted));
    }
  }

  return { selectedItems, remainingItems };
}
