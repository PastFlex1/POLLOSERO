import assert from 'node:assert/strict';
import test from 'node:test';
import { createInitialPosState, INITIAL_PRODUCTS } from '../data/seedData';
import { CartItem, Order } from '../types/pos';
import {
  addProductToCartTop,
  applyStockAdjustment,
  buildComandaContent,
  buildPreCuentaOrder,
  markComandaPrinted,
  splitCartItemsBySelection,
  calculateCartTotals,
  calculateCashDiscrepancy,
  calculateChange,
  calculateInvoiceTax,
  calculatePurchaseTotals,
  calculateShiftSummary,
  findLastOrder,
  findProductByScanCode,
  formatSriInvoiceNumber,
  generateSqliteDump,
  generateSriAccessKey,
  ordersToCsv,
  validateCheckout,
  validateNewProduct,
} from './posLogic';

const sampleCart: CartItem[] = [
  {
    cartItemId: 'ci-1',
    productId: 'prod-pollo-entero',
    name: 'Pollo Entero a la Leña',
    unitPrice: 16.5,
    quantity: 2,
    chickenUnits: 1,
    note: 'Cortado en 8',
  },
  {
    cartItemId: 'ci-2',
    productId: 'prod-papas-gajo',
    name: 'Papas Gajo Asadas',
    unitPrice: 3.5,
    quantity: 1,
    chickenUnits: 0,
    note: '',
  },
];

test('calculateCartTotals computes subtotal, discount, total, and chicken units', () => {
  const result = calculateCartTotals(sampleCart, 10);
  assert.equal(result.subtotal, 36.5);
  assert.equal(result.discountAmount, 3.65);
  assert.equal(result.total, 32.85);
  assert.equal(result.totalChickenUnits, 2);
  assert.equal(result.totalItems, 3);
});

test('calculateChange validates exact, overpaid, and underpaid cash amounts', () => {
  const exact = calculateChange(25.5, 25.5);
  assert.equal(exact.isValid, true);
  assert.equal(exact.change, 0);

  const overpaid = calculateChange(25.5, 30);
  assert.equal(overpaid.isValid, true);
  assert.equal(overpaid.change, 4.5);

  const underpaid = calculateChange(25.5, 20);
  assert.equal(underpaid.isValid, false);
  assert.equal(underpaid.shortfall, 5.5);
});

test('validateCheckout enforces delivery info, stock availability, and sufficient cash', () => {
  const invalidDelivery = validateCheckout({
    items: sampleCart,
    serviceType: 'domicilio',
    customerName: '',
    deliveryAddress: '',
    paymentMethod: 'efectivo',
    cashReceived: 10,
    discountPercent: 0,
  });

  assert.equal(invalidDelivery.valid, false);
  assert.equal(invalidDelivery.errors.length, 3);

  const validPickup = validateCheckout({
    items: sampleCart,
    serviceType: 'para_llevar',
    customerName: 'Ana',
    deliveryAddress: '',
    paymentMethod: 'efectivo',
    cashReceived: 40,
    discountPercent: 0,
  });

  assert.equal(validPickup.valid, true);
  assert.equal(validPickup.errors.length, 0);

  const missingTransferDetails = validateCheckout({
    items: sampleCart,
    serviceType: 'para_llevar',
    customerName: 'Ana',
    deliveryAddress: '',
    paymentMethod: 'transferencia',
    cashReceived: 0,
    discountPercent: 0,
  });
  assert.equal(missingTransferDetails.valid, false);
  assert.equal(missingTransferDetails.errors.length, 2);

  const validTransfer = validateCheckout({
    items: sampleCart,
    serviceType: 'para_llevar',
    customerName: 'Ana',
    deliveryAddress: '',
    paymentMethod: 'transferencia',
    paymentBank: 'Banco Pichincha',
    paymentReference: 'TRF-90281',
    cashReceived: 0,
    discountPercent: 0,
  });
  assert.equal(validTransfer.valid, true);

  const highAmountItems: CartItem[] = [
    { ...sampleCart[0], quantity: 4 },
  ];
  const cfOver50Invoice = validateCheckout({
    items: highAmountItems,
    serviceType: 'para_llevar',
    customerName: 'CONSUMIDOR FINAL',
    customerIdentification: '9999999999999',
    documentType: '01',
    deliveryAddress: '',
    paymentMethod: 'efectivo',
    cashReceived: 70,
    discountPercent: 0,
  });
  assert.equal(cfOver50Invoice.valid, false);
  assert.match(cfOver50Invoice.errors[0], /50/);

  const cfOver50NotaVenta = validateCheckout({
    items: highAmountItems,
    serviceType: 'para_llevar',
    customerName: 'CONSUMIDOR FINAL',
    customerIdentification: '9999999999999',
    documentType: '02',
    deliveryAddress: '',
    paymentMethod: 'efectivo',
    cashReceived: 70,
    discountPercent: 0,
  });
  assert.equal(cfOver50NotaVenta.valid, true);

  const identifiedOver50Invoice = validateCheckout({
    items: highAmountItems,
    serviceType: 'para_llevar',
    customerName: 'Ana Pérez',
    customerIdentification: '0912345678',
    documentType: '01',
    deliveryAddress: '',
    paymentMethod: 'efectivo',
    cashReceived: 70,
    discountPercent: 0,
  });
  assert.equal(identifiedOver50Invoice.valid, true);
});

test('validateNewProduct rejects empty names and invalid prices', () => {
  const invalid = validateNewProduct({
    name: ' ',
    description: '',
    category: 'extras',
    price: 0,
    chickenUnits: -1,
  });
  assert.equal(invalid.valid, false);
  assert.equal(invalid.errors.length, 3);

  const valid = validateNewProduct({
    name: 'Maduros con Queso',
    description: 'Porción al carbón con queso criollo',
    category: 'extras',
    price: 2.5,
    chickenUnits: 0,
  });
  assert.equal(valid.valid, true);
});

test('calculateShiftSummary ignores cancelled orders and computes expected cash', () => {
  const orders: Order[] = [
    {
      id: 'o1',
      folio: 1001,
      invoiceNumber: '001-001-000001001',
      accessKey: '123',
      sriStatus: 'autorizada',
      createdAt: '2026-12-16T12:00:00Z',
      serviceType: 'para_llevar',
      customerName: 'A',
      items: [],
      subtotal: 20,
      discountPercent: 0,
      discountAmount: 0,
      subtotalBeforeTax: 17.39,
      taxRate: 15,
      taxAmount: 2.61,
      total: 20,
      totalChickenUnits: 1,
      paymentMethod: 'efectivo',
      status: 'entregado',
    },
    {
      id: 'o2',
      folio: 1002,
      invoiceNumber: '001-001-000001002',
      accessKey: '124',
      sriStatus: 'autorizada',
      createdAt: '2026-12-16T12:15:00Z',
      serviceType: 'mesa',
      tableNumber: 3,
      customerName: 'Mesa 3',
      items: [],
      subtotal: 15,
      discountPercent: 0,
      discountAmount: 0,
      subtotalBeforeTax: 13.04,
      taxRate: 15,
      taxAmount: 1.96,
      total: 15,
      totalChickenUnits: 0.5,
      paymentMethod: 'tarjeta',
      status: 'preparando',
    },
    {
      id: 'o3',
      folio: 1003,
      invoiceNumber: '001-001-000001003',
      accessKey: '125',
      sriStatus: 'anulada',
      createdAt: '2026-12-16T12:30:00Z',
      serviceType: 'para_llevar',
      customerName: 'Cancelado',
      items: [],
      subtotal: 40,
      discountPercent: 0,
      discountAmount: 0,
      subtotalBeforeTax: 34.78,
      taxRate: 15,
      taxAmount: 5.22,
      total: 40,
      totalChickenUnits: 2,
      paymentMethod: 'efectivo',
      status: 'cancelado',
    },
  ];

  const summary = calculateShiftSummary(orders, 100);
  assert.equal(summary.cashSales, 20);
  assert.equal(summary.cardSales, 15);
  assert.equal(summary.totalSales, 35);
  assert.equal(summary.completedCount, 2);
  assert.equal(summary.cancelledCount, 1);
  assert.equal(summary.totalChickensSold, 1.5);
  assert.equal(summary.expectedCash, 120);
});

test('calculateCashDiscrepancy classifies cuadrado, sobrante, and faltante', () => {
  assert.deepEqual(calculateCashDiscrepancy(120, 120), { difference: 0, status: 'cuadrado' });
  assert.deepEqual(calculateCashDiscrepancy(120, 125.5), { difference: 5.5, status: 'sobrante' });
  assert.deepEqual(calculateCashDiscrepancy(120, 118), { difference: -2, status: 'faltante' });
});

test('ordersToCsv escapes commas and formats order rows cleanly', () => {
  const csv = ordersToCsv([
    {
      id: 'o1',
      folio: 1001,
      invoiceNumber: '001-001-000001001',
      accessKey: '49digits',
      sriStatus: 'autorizada',
      createdAt: '2026-12-16T12:00:00Z',
      serviceType: 'para_llevar',
      customerName: 'Pérez, Juan',
      items: sampleCart,
      subtotal: 36.5,
      discountPercent: 0,
      discountAmount: 0,
      subtotalBeforeTax: 31.74,
      taxRate: 15,
      taxAmount: 4.76,
      total: 36.5,
      totalChickenUnits: 2,
      paymentMethod: 'efectivo',
      status: 'entregado',
    },
  ]);

  assert.match(csv, /^Folio,FacturaSRI,EstadoSRI,Fecha,/);
  assert.match(csv, /"Pérez, Juan"/);
  assert.match(csv, /#1001,001-001-000001001,autorizada/);
});

test('findProductByScanCode matches available products by SKU or exact name', () => {
  const bySku = findProductByScanCode(INITIAL_PRODUCTS, '101');
  assert.equal(bySku?.id, 'prod-pollo-entero');

  const byName = findProductByScanCode(INITIAL_PRODUCTS, 'papas gajo asadas');
  assert.equal(byName?.id, 'prod-papas-gajo');

  assert.equal(findProductByScanCode(INITIAL_PRODUCTS, '999'), undefined);
});

test('addProductToCartTop inserts newest product at index 0 and moves incremented item to top', () => {
  const pollo = INITIAL_PRODUCTS[0];
  const papas = INITIAL_PRODUCTS[4];

  let cart = addProductToCartTop([], pollo, () => 'ci-a');
  cart = addProductToCartTop(cart, papas, () => 'ci-b');
  assert.equal(cart[0].productId, papas.id);
  assert.equal(cart[1].productId, pollo.id);

  cart = addProductToCartTop(cart, pollo, () => 'ci-c');
  assert.equal(cart[0].productId, pollo.id);
  assert.equal(cart[0].quantity, 2);
});

test('calculateInvoiceTax, SRI invoice numbering, and 49-digit access key generation', () => {
  const included = calculateInvoiceTax(115, 15, true);
  assert.equal(included.subtotalBeforeTax, 100);
  assert.equal(included.taxAmount, 15);
  assert.equal(included.grandTotal, 115);

  const added = calculateInvoiceTax(100, 15, false);
  assert.equal(added.subtotalBeforeTax, 100);
  assert.equal(added.taxAmount, 15);
  assert.equal(added.grandTotal, 115);

  const inv = formatSriInvoiceNumber('1', '2', 1005);
  assert.equal(inv, '001-002-000001005');

  const key = generateSriAccessKey('2026-12-16T12:00:00Z', '1792485631001', inv, 'produccion');
  assert.equal(key.length, 49);
  assert.match(key, /^\d{49}$/);
});

test('calculatePurchaseTotals, applyStockAdjustment, and generateSqliteDump', () => {
  const pt = calculatePurchaseTotals(
    [
      { productId: 'p1', productName: 'Pollo', sku: '101', quantity: 10, unitCost: 8, subtotal: 80 },
      { productId: 'p2', productName: 'Gaseosa', sku: '113', quantity: 5, unitCost: 2, subtotal: 10 },
    ],
    15
  );
  assert.equal(pt.subtotal, 90);
  assert.equal(pt.taxAmount, 13.5);
  assert.equal(pt.total, 103.5);

  assert.deepEqual(applyStockAdjustment(10, 'entrada', 5), { newStock: 15, qtyIn: 5, qtyOut: 0 });
  assert.deepEqual(applyStockAdjustment(10, 'merma', 3), { newStock: 7, qtyIn: 0, qtyOut: 3 });
  assert.deepEqual(applyStockAdjustment(10, 'conteo', 8), { newStock: 8, qtyIn: 0, qtyOut: 2 });

  const dump = generateSqliteDump(createInitialPosState());
  assert.match(dump, /CREATE TABLE IF NOT EXISTS products/);
  assert.match(dump, /INSERT OR REPLACE INTO orders/);
  assert.match(dump, /COMMIT;/);
});

test('addProductToCartTop keeps distinct variants as separate cart items and merges same variant', () => {
  const cuarto = INITIAL_PRODUCTS.find((p) => p.id === 'prod-cuarto-pollo')!;
  let cart = addProductToCartTop([], cuarto, 'Ala y Pechuga', () => 'ci-ala');
  cart = addProductToCartTop(cart, cuarto, 'Pierna y Cadera', () => 'ci-pierna');
  assert.equal(cart.length, 2);
  assert.equal(cart[0].variant, 'Pierna y Cadera');
  assert.equal(cart[1].variant, 'Ala y Pechuga');

  cart = addProductToCartTop(cart, cuarto, 'Ala y Pechuga', () => 'ci-ala-2');
  assert.equal(cart.length, 2);
  assert.equal(cart[0].variant, 'Ala y Pechuga');
  assert.equal(cart[0].quantity, 2);
});

test('fracciones de pollo: presas de 1/8 no se redondean a 0.13', async () => {
  const { roundChickens, formatChickenCount } = await import('./posLogic');
  const presa = { cartItemId: 'p', productId: 'p', name: 'Presa', unitPrice: 2, quantity: 1, chickenUnits: 0.125, note: '' } as CartItem;
  assert.equal(calculateCartTotals([presa], 0).totalChickenUnits, 0.125);
  assert.equal(calculateCartTotals([{ ...presa, quantity: 8 }], 0).totalChickenUnits, 1);
  let oven = 1;
  for (let i = 0; i < 8; i++) oven = roundChickens(oven - 0.125);
  assert.equal(oven, 0);
  assert.equal(formatChickenCount(0.125), '⅛ pollo');
  assert.equal(formatChickenCount(0.75), '¾ pollo');
  assert.equal(formatChickenCount(1.5), '1.5 pollos');
  assert.equal(formatChickenCount(0.375), '0.375 pollos');
});

test('porciones: descuentan del principal y muestran cuántas quedan', async () => {
  const { computeStockMovements, availableUnits, getPortionParent } = await import('./posLogic');
  const base = INITIAL_PRODUCTS[0];
  const pollo = { ...base, id: 'pollo', stock: 3, portionOfId: undefined };
  const medio = { ...base, id: 'medio', stock: 50, chickenUnits: 0.5, portionOfId: 'pollo' };
  const presa = { ...base, id: 'presa', stock: 50, chickenUnits: 0.125, portionOfId: 'pollo' };
  const huerfana = { ...base, id: 'huerfana', stock: 7, chickenUnits: 0.5, portionOfId: 'no-existe' };
  const products = [pollo, medio, presa, huerfana];
  assert.deepEqual(
    computeStockMovements(
      [
        { productId: 'medio', quantity: 1 },
        { productId: 'presa', quantity: 2 },
        { productId: 'huerfana', quantity: 1 },
      ],
      products
    ),
    [
      { productId: 'pollo', quantity: 0.75 },
      { productId: 'huerfana', quantity: 1 },
    ]
  );
  assert.equal(availableUnits(medio, products), 6);
  assert.equal(availableUnits(presa, products), 24);
  assert.equal(availableUnits(huerfana, products), 7);
  // Un principal no puede ser porción de otro: la cadena se corta.
  assert.equal(getPortionParent({ ...presa, portionOfId: 'medio' }, products), undefined);
});

test('stock del pollo principal en pollos y presas', async () => {
  const { formatPolloStock } = await import('./posLogic');
  assert.equal(formatPolloStock(17), '17 pollos');
  assert.equal(formatPolloStock(17.75), '17 pollos y 6 presas');
  assert.equal(formatPolloStock(16.875), '16 pollos y 7 presas');
  assert.equal(formatPolloStock(1.125), '1 pollo y 1 presa');
  assert.equal(formatPolloStock(0.25), '2 presas');
  assert.equal(formatPolloStock(0), '0 pollos');
  assert.equal(formatPolloStock(2.3), '2.3');
});

test('promociones 2x1, 3x2, segundo/tercer plato, por variante y por vigencia', async () => {
  const { calculateCartPromotions, calculateCartTotals } = await import('./posLogic');
  const now = new Date('2026-12-21T15:00:00Z');
  const activeWindow = {
    startAt: '2026-12-21T12:00:00Z',
    endAt: '2026-12-21T20:00:00Z',
  };

  // 1) 2x1 solo para variante Pierna y Cadera
  const promo2x1 = {
    id: 'p2x1',
    name: '2x1 Pierna',
    code: '2X1',
    type: 'dos_por_uno' as const,
    value: 100,
    scope: 'pollos',
    targets: [{ productId: 'cuarto', variants: ['Pierna y Cadera'] }],
    active: true,
    schedule: 'Hoy',
    ...activeWindow,
  };
  const cartMixedVariants = [
    { cartItemId: '1', productId: 'cuarto', name: '1/4 Pollo', unitPrice: 6, quantity: 2, chickenUnits: 0.25, note: '', variant: 'Pierna y Cadera' },
    { cartItemId: '2', productId: 'cuarto', name: '1/4 Pollo', unitPrice: 6, quantity: 1, chickenUnits: 0.25, note: '', variant: 'Ala y Pechuga' },
  ];
  const r1 = calculateCartPromotions(cartMixedVariants, [promo2x1], now);
  assert.equal(r1.totalPromoDiscount, 6);
  const t1 = calculateCartTotals(cartMixedVariants, 0, r1.totalPromoDiscount);
  assert.equal(t1.subtotal, 18);
  assert.equal(t1.total, 12);

  // 2) 50% en el 2do plato
  const promo2do = {
    id: 'p2do',
    name: '50% en 2do',
    code: '2DO50',
    type: 'segundo_plato' as const,
    discountMode: 'porcentaje' as const,
    value: 50,
    scope: 'pollos',
    targets: [{ productId: 'medio' }],
    active: true,
    schedule: 'Hoy',
    ...activeWindow,
  };
  const r2 = calculateCartPromotions(
    [{ productId: 'medio', unitPrice: 10, quantity: 2 }],
    [promo2do],
    now
  );
  assert.equal(r2.totalPromoDiscount, 5);

  // 3) 3er plato con $3 de descuento (y no aplica con solo 2 platos)
  const promo3ro = {
    id: 'p3ro',
    name: '$3 en 3ro',
    code: '3RO3',
    type: 'tercer_plato' as const,
    discountMode: 'monto_fijo' as const,
    value: 3,
    scope: 'combos',
    targets: [{ productId: 'combo' }],
    active: true,
    schedule: 'Hoy',
    ...activeWindow,
  };
  assert.equal(
    calculateCartPromotions([{ productId: 'combo', unitPrice: 12, quantity: 2 }], [promo3ro], now).totalPromoDiscount,
    0
  );
  assert.equal(
    calculateCartPromotions([{ productId: 'combo', unitPrice: 12, quantity: 3 }], [promo3ro], now).totalPromoDiscount,
    3
  );

  // 4) Fuera de vigencia no aplica
  const expired = { ...promo2do, endAt: '2026-12-21T14:00:00Z' };
  assert.equal(
    calculateCartPromotions([{ productId: 'medio', unitPrice: 10, quantity: 2 }], [expired], now).totalPromoDiscount,
    0
  );
});

test('combos: descuentan cada componente (porciones → su pollo principal)', async () => {
  const { computeStockMovements, availableUnits, describeCombo } = await import('./posLogic');
  const base = INITIAL_PRODUCTS[0];
  const pollo = { ...base, id: 'pollo', name: 'Pollo', stock: 10, portionOfId: undefined, comboItems: undefined };
  const medio = { ...base, id: 'medio', name: 'Medio', stock: 0, chickenUnits: 0.5, portionOfId: 'pollo', comboItems: undefined };
  const papas = { ...base, id: 'papas', name: 'Papas', stock: 5, portionOfId: undefined, comboItems: undefined };
  const cola = { ...base, id: 'cola', name: 'Cola', stock: 30, portionOfId: undefined, comboItems: undefined };
  const combo = {
    ...base,
    id: 'combo',
    name: 'Combo',
    stock: 99,
    portionOfId: undefined,
    comboItems: [
      { productId: 'medio', quantity: 1 },
      { productId: 'papas', quantity: 2 },
      { productId: 'cola', quantity: 1 },
      { productId: 'no-existe', quantity: 1 },
    ],
  };
  const products = [pollo, medio, papas, cola, combo];
  assert.deepEqual(
    computeStockMovements(
      [
        { productId: 'combo', quantity: 2 },
        { productId: 'papas', quantity: 1 },
      ],
      products
    ),
    [
      { productId: 'pollo', quantity: 1 },
      { productId: 'papas', quantity: 5 },
      { productId: 'cola', quantity: 2 },
    ]
  );
  // Papas (5, lleva 2) es lo que menos alcanza: 2 combos.
  assert.equal(availableUnits(combo, products), 2);
  assert.equal(describeCombo(combo, products), '1 Medio + 2 Papas + 1 Cola');
});

test('splitCartItemsBySelection separa los ítems elegidos y deja el resto pendiente', async () => {
  const { splitCartItemsBySelection } = await import('./posLogic');
  const a: CartItem = {
    cartItemId: 'c1',
    productId: 'p1',
    name: 'Pollo Entero',
    variant: 'Ala y Pechuga',
    unitPrice: 20,
    quantity: 2,
    chickenUnits: 1,
    note: '',
  };
  const b: CartItem = {
    cartItemId: 'c2',
    productId: 'p2',
    name: 'Cola 300ml',
    unitPrice: 0.5,
    quantity: 3,
    chickenUnits: 0,
    note: '',
  };

  const split1 = splitCartItemsBySelection([a, b], { c1: 1, c2: 2 });
  assert.deepEqual(
    split1.selectedItems.map((i) => [i.cartItemId, i.quantity]),
    [['c1', 1], ['c2', 2]]
  );
  assert.deepEqual(
    split1.remainingItems.map((i) => [i.cartItemId, i.quantity]),
    [['c1', 1], ['c2', 1]]
  );

  const splitAll = splitCartItemsBySelection([a, b], { c1: 99, c2: 3 });
  assert.equal(splitAll.selectedItems.length, 2);
  assert.equal(splitAll.selectedItems[0].quantity, 2);
  assert.equal(splitAll.remainingItems.length, 0);
});

test('effectiveChickenUnits devuelve 0 cuando una porción descuenta de un producto que no es pollo', async () => {
  const { effectiveChickenUnits, isChickenProduct, computeStockMovements } = await import('./posLogic');
  const base = INITIAL_PRODUCTS[0];
  const pan = { ...base, id: 'pan', name: 'Pan de hamburguesa', category: 'guarniciones', stock: 20, chickenUnits: 0, portionOfId: undefined, comboItems: undefined };
  const burg = { ...base, id: 'burg', name: 'Hamburguesa sencilla', category: 'combos', stock: 0, chickenUnits: 1, portionOfId: 'pan', comboItems: undefined };
  const pollo = { ...base, id: 'pollo', name: 'Pollo entero', category: 'pollos', stock: 10, chickenUnits: 1, portionOfId: undefined, comboItems: undefined };
  const medio = { ...base, id: 'medio', name: 'Medio pollo', category: 'pollos', stock: 0, chickenUnits: 0.5, portionOfId: 'pollo', comboItems: undefined };
  const catalog = [pan, burg, pollo, medio];

  assert.equal(isChickenProduct(pan), false);
  assert.equal(isChickenProduct(pollo), true);
  assert.equal(effectiveChickenUnits(burg, catalog), 0);
  assert.equal(effectiveChickenUnits(medio, catalog), 0.5);
  assert.deepEqual(computeStockMovements([{ productId: 'burg', quantity: 2 }], catalog), [
    { productId: 'pan', quantity: 2 },
  ]);

  const carne = { ...base, id: 'carne', name: 'Carne molida', category: 'guarniciones', stock: 10, chickenUnits: 0, portionOfId: undefined, comboItems: undefined };
  const queso = { ...base, id: 'queso', name: 'Queso chedar', category: 'guarniciones', stock: 15, chickenUnits: 0, portionOfId: undefined, comboItems: undefined };
  const receta = {
    ...base,
    id: 'receta-burg',
    name: 'Hamburguesa completa',
    category: 'combos',
    stock: 0,
    chickenUnits: 1,
    portionOfId: undefined,
    comboItems: [
      { productId: 'pan', quantity: 1 },
      { productId: 'carne', quantity: 0.25 },
      { productId: 'queso', quantity: 1 },
    ],
  };
  const catalogReceta = [...catalog, carne, queso, receta];
  assert.equal(effectiveChickenUnits(receta, catalogReceta), 0);
  assert.deepEqual(computeStockMovements([{ productId: 'receta-burg', quantity: 2 }], catalogReceta), [
    { productId: 'pan', quantity: 2 },
    { productId: 'carne', quantity: 0.5 },
    { productId: 'queso', quantity: 2 },
  ]);
});

test('formatStockQuantity y isProductVisibleInPos distinguen insumos no pollo y categorías ocultas', async () => {
  const { formatStockQuantity, isProductVisibleInPos, validateNewProduct } = await import('./posLogic');
  const base = INITIAL_PRODUCTS[0];
  const pan = { ...base, id: 'pan', name: 'pan de hamburguesa', category: 'ingredientes', stock: 0, chickenUnits: 0, hideInPos: true };
  const pollo = { ...base, id: 'pollo', name: 'Pollo entero', category: 'pollos', stock: 2.5, chickenUnits: 1, hideInPos: false };

  assert.equal(formatStockQuantity(pan, 1), '1');
  assert.equal(formatStockQuantity(pan, 0), '0');
  assert.equal(formatStockQuantity(pan, 0.25), '0.25');
  assert.equal(formatStockQuantity(pollo, 1), '1 pollo');
  assert.equal(formatStockQuantity(pollo, 0), '0 pollos');
  assert.equal(formatStockQuantity(pollo, 2.5), '2 pollos y 4 presas');

  const cats = [
    { id: 'pollos', active: true },
    { id: 'ingredientes', active: false },
    { id: 'combos', active: true },
  ];
  assert.equal(isProductVisibleInPos(pan, cats), false);
  assert.equal(isProductVisibleInPos({ ...pan, hideInPos: false }, cats), false);
  assert.equal(isProductVisibleInPos(pollo, cats), true);
  assert.equal(isProductVisibleInPos({ ...pollo, hideInPos: true }, cats), false);

  assert.equal(validateNewProduct({ name: 'Queso', description: '', category: 'ingredientes', price: 0, chickenUnits: 0 }).valid, false);
  assert.equal(validateNewProduct({ name: 'Queso', description: '', category: 'ingredientes', price: 0, chickenUnits: 0, allowZeroPrice: true }).valid, true);
});

test('buildPreCuentaOrder: pedido de mesa imprimible, sin número de comprobante', () => {
  const ticket = {
    id: 'held-mesa-5-1',
    label: 'Mesa 5',
    createdAt: '2026-12-26T12:00:00.000Z',
    serviceType: 'mesa' as const,
    tableNumber: 5,
    customerName: '',
    customerPhone: '',
    deliveryAddress: '',
    items: sampleCart,
    discountPercent: 10,
  };
  const opts = { promotions: [], taxRate: 15, pricesIncludeTax: false };
  const totals = calculateCartTotals(sampleCart, 10);

  const nota = buildPreCuentaOrder(ticket, { ...opts, documentType: '02' });
  assert.equal(nota.invoiceNumber, '');
  assert.equal(nota.accessKey, '');
  assert.equal(nota.tableNumber, 5);
  assert.equal(nota.items.length, sampleCart.length);
  assert.equal(nota.taxAmount, 0);
  assert.equal(nota.total, totals.total);

  const factura = buildPreCuentaOrder(ticket, { ...opts, documentType: '01' });
  assert.equal(factura.total, calculateInvoiceTax(totals.total, 15, false).grandTotal);
});

test('buildComandaContent: solo lleva lo que cocina no ha recibido', () => {
  const papas: CartItem = {
    cartItemId: 'c1', productId: 'papas', name: 'Papas', unitPrice: 3.5, quantity: 2, chickenUnits: 0, note: '',
  };
  const cola: CartItem = { ...papas, cartItemId: 'c2', productId: 'cola', name: 'Cola', quantity: 1 };

  assert.equal(buildComandaContent([papas]).kind, 'completa');

  const printed = markComandaPrinted([papas]);
  assert.equal(buildComandaContent(printed).kind, 'reimpresion');

  // Mismo producto con una unidad más, y un producto nuevo.
  const next = buildComandaContent([cola, { ...printed[0], quantity: 3 }]);
  assert.equal(next.kind, 'adicional');
  assert.deepEqual(next.items.map((i) => [i.name, i.quantity]), [['Cola', 1], ['Papas', 1]]);

  // Dividir la cuenta conserva lo ya impreso: 3 unidades, 2 impresas.
  const { selectedItems, remainingItems } = splitCartItemsBySelection(
    [{ ...printed[0], quantity: 3 }],
    { c1: 1 }
  );
  assert.equal(buildComandaContent(selectedItems).kind, 'reimpresion');
  assert.equal(buildComandaContent(remainingItems).items[0].quantity, 1);
});

test('findLastOrder: gana lo más reciente entre ventas no anuladas y mesas guardadas', () => {
  const sale = (id: string, createdAt: string, status = 'preparando') =>
    ({ id, createdAt, status }) as unknown as Order;
  const mesa = {
    id: 'held-mesa-1', label: 'Mesa 1', createdAt: '2026-12-26T12:05:00.000Z', serviceType: 'mesa' as const,
    tableNumber: 1, customerName: '', customerPhone: '', deliveryAddress: '', items: sampleCart, discountPercent: 0,
  };
  const old = sale('a', '2026-12-26T12:00:00.000Z');
  assert.equal(findLastOrder([], []), null);
  assert.deepEqual(findLastOrder([old], [mesa]), { ticket: mesa });
  const recent = sale('b', '2026-12-26T12:10:00.000Z');
  assert.deepEqual(findLastOrder([recent, old], [mesa]), { sale: recent });
  assert.deepEqual(findLastOrder([{ ...recent, status: 'cancelado' }, old], [mesa]), { ticket: mesa });
});
