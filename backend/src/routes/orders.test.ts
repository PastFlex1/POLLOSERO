import assert from 'node:assert/strict';
import type { AddressInfo } from 'node:net';
import type { DatabaseSync } from 'node:sqlite';
import test from 'node:test';
import { createApp } from '../app.ts';
import { hashPin } from '../auth/passwords.ts';
import { openDb } from '../db/connection.ts';
import { getDoc, putDoc } from '../db/docs.ts';
import { createCreditNote, createOrder, OrderError } from '../db/orders.ts';

const ADMIN = { id: 'u-admin', role: 'Administrador' as const };

function product(id: string, over: Record<string, unknown> = {}) {
  return {
    id,
    sku: `SKU-${id}`,
    name: `Producto ${id}`,
    description: '',
    category: 'pollos',
    price: 10,
    cost: 4,
    stock: 20,
    minStock: 1,
    chickenUnits: 1,
    available: true,
    ...over,
  };
}

const CONFIG = {
  company: { ruc: '0912345678001' },
  signature: { environment: 'pruebas' },
  emissionPoints: [
    { id: 'ep-a', establishment: '001', emissionPoint: '001', description: 'A', nextInvoiceSeq: 1, nextCreditNoteSeq: 1, active: false },
    { id: 'ep-b', establishment: '001', emissionPoint: '002', description: 'B', nextInvoiceSeq: 1, nextCreditNoteSeq: 1, active: true },
  ],
  taxes: [
    { id: 't0', name: 'IVA 0', sriCode: '0', rate: 0, isDefault: false, active: true },
    { id: 't15', name: 'IVA 15', sriCode: '4', rate: 15, isDefault: true, active: true },
  ],
  admin: { pricesIncludeTax: true },
};

function seed(db: DatabaseSync, opts: { config?: unknown; products?: unknown[] } = {}) {
  putDoc(db, 'products', opts.products ?? [product('p1'), product('p2', { price: 2.5, chickenUnits: 0, stock: 5 })], 0);
  putDoc(db, 'config', opts.config ?? CONFIG, 0);
  putDoc(db, 'customers', [
    { id: 'cust-cf', idType: 'consumidor_final', identification: '9999999999999', name: 'CONSUMIDOR FINAL', email: '', phone: '', address: '', createdAt: '' },
    { id: 'c-1', idType: 'cedula', identification: '0912345678', name: 'Ana Pérez', email: 'ana@x.ec', phone: '0991', address: 'Av 1', createdAt: '' },
  ], 0);
}

function memDb(opts?: Parameters<typeof seed>[1]) {
  const db = openDb(':memory:');
  seed(db, opts);
  return db;
}

const baseInput = (over: Record<string, unknown> = {}) => ({
  documentType: '01',
  items: [{ productId: 'p1', quantity: 2, note: 'pierna', unitPrice: 999 }],
  discountPercent: 0,
  serviceType: 'para_llevar',
  paymentMethod: 'tarjeta',
  ...over,
});

const count = (db: DatabaseSync, table: string) =>
  (db.prepare(`SELECT COUNT(*) AS n FROM ${table}`).get() as { n: number }).n;
const counter = (db: DatabaseSync, key: string) =>
  (db.prepare('SELECT value FROM counters WHERE key = ?').get(key) as { value: number } | undefined)?.value;

/* ------------------------------ createOrder ------------------------------ */

test('dos createOrder seguidos: folio 1 y 2, secuenciales 000000001/2', () => {
  const db = memDb();
  const a = createOrder(db, baseInput(), ADMIN);
  const b = createOrder(db, baseInput(), ADMIN);
  assert.equal(a.folio, 1);
  assert.equal(b.folio, 2);
  assert.equal(a.invoiceNumber, '001-002-000000001');
  assert.equal(b.invoiceNumber, '001-002-000000002');
  assert.equal(a.documentType, '01');
  assert.equal(a.sriStatus, 'pendiente');
  assert.equal(a.status, 'preparando');
  assert.equal(a.accessKey.length, 49);
  assert.equal(a.accessKey.slice(8, 10), '01');
  assert.equal(counter(db, 'seq:001:002:01'), 2);
  assert.equal(counter(db, 'folio'), 2);
});

test('createOrder recalcula totales con el precio del servidor e impuesto por defecto', () => {
  const db = memDb();
  const o = createOrder(db, baseInput({ discountPercent: 10, total: 1, subtotal: 1 }), ADMIN);
  assert.equal(o.items[0].unitPrice, 10);
  assert.equal(o.items[0].name, 'Producto p1');
  assert.equal(o.items[0].note, 'pierna');
  assert.equal(o.items[0].chickenUnits, 1);
  assert.equal(typeof o.items[0].cartItemId, 'string');
  assert.equal(o.subtotal, 20);
  assert.equal(o.discountAmount, 2);
  assert.equal(o.taxRate, 15);
  assert.equal(o.total, 18);
  assert.equal(o.subtotalBeforeTax, 15.65);
  assert.equal(o.taxAmount, 2.35);
  assert.equal(o.totalChickenUnits, 2);
  assert.equal(o.customerName, 'CONSUMIDOR FINAL');
  assert.equal(o.customerIdentification, '9999999999999');
});

test('createOrder descuenta stock (sube rev de products), escribe kardex e items; no toca el horno', () => {
  const db = memDb();
  const revBefore = getDoc(db, 'products').rev;
  const o = createOrder(db, baseInput({ items: [{ productId: 'p1', quantity: 2 }, { productId: 'p2', quantity: 1 }] }), ADMIN);
  const prods = getDoc(db, 'products');
  assert.equal(prods.rev, revBefore + 1);
  const p1 = (prods.value as any[]).find((p) => p.id === 'p1');
  assert.equal(p1.stock, 18);
  const kdx = db.prepare('SELECT product_id, type, quantity, reference, json FROM kardex ORDER BY product_id').all() as any[];
  assert.equal(kdx.length, 2);
  assert.equal(kdx[0].product_id, 'p1');
  assert.equal(kdx[0].type, 'venta');
  assert.equal(kdx[0].quantity, 2);
  assert.equal(kdx[0].reference, `FACT ${o.invoiceNumber}`);
  const k = JSON.parse(kdx[0].json);
  assert.equal(k.previousStock, 20);
  assert.equal(k.newStock, 18);
  assert.equal(k.qtyOut, 2);
  assert.equal(k.unitCost, 4);
  assert.equal(count(db, 'order_items'), 2);
  const row = db.prepare('SELECT folio, status, json, change_seq FROM orders WHERE id = ?').get(o.id) as any;
  assert.deepEqual(JSON.parse(row.json), o);
  assert.equal(row.status, 'preparando');
  assert.ok(row.change_seq > 0);
  assert.deepEqual(o.stockMovements, [{ productId: 'p1', quantity: 2 }, { productId: 'p2', quantity: 1 }]);
  assert.equal(getDoc(db, 'oven').rev, 0);
});

test('createOrder no descuenta el horno', () => {
  const db = memDb();
  putDoc(db, 'oven', { ovenAvailable: 10, ovenCookedToday: 12, ovenBatches: [{ id: 'b' }] }, 0);
  createOrder(db, baseInput({ items: [{ productId: 'p1', quantity: 3 }] }), ADMIN);
  assert.deepEqual(getDoc(db, 'oven').value, { ovenAvailable: 10, ovenCookedToday: 12, ovenBatches: [{ id: 'b' }] });
});

const PORTION_PRODUCTS = () => [
  product('pollo', { name: 'Pollo Entero', stock: 3 }),
  product('medio', { name: 'Medio Pollo', stock: 99, chickenUnits: 0.5, portionOfId: 'pollo' }),
  product('presa', { name: 'Presa', stock: 99, chickenUnits: 0.125, portionOfId: 'pollo' }),
  product('papas', { name: 'Papas', stock: 10, chickenUnits: 0 }),
];

test('porciones descuentan su fracción del pollo principal, no su propio stock', () => {
  const db = memDb({ products: PORTION_PRODUCTS() });
  const o = createOrder(db, baseInput({ customerId: 'c-1', items: [
    { productId: 'medio', quantity: 2 },
    { productId: 'presa', quantity: 3 },
    { productId: 'pollo', quantity: 1 },
    { productId: 'papas', quantity: 1 },
  ] }), ADMIN);
  const prods = getDoc(db, 'products').value as any[];
  const stock = (id: string) => prods.find((p) => p.id === id).stock;
  assert.equal(stock('pollo'), 0.625); // 3 - (2×½ + 3×⅛ + 1)
  assert.equal(stock('medio'), 99);
  assert.equal(stock('presa'), 99);
  assert.equal(stock('papas'), 9);
  assert.deepEqual(o.stockMovements, [{ productId: 'pollo', quantity: 2.375 }, { productId: 'papas', quantity: 1 }]);
  const k = JSON.parse((db.prepare("SELECT json FROM kardex WHERE product_id = 'pollo'").get() as any).json);
  assert.equal(k.qtyOut, 2.375);
  assert.equal(k.newStock, 0.625);
});

test('anular una venta de porciones devuelve el stock al pollo principal y no toca el horno', async () => {
  const { patchOrder } = await import('../db/orders.ts');
  const db = memDb({ products: PORTION_PRODUCTS() });
  putDoc(db, 'oven', { ovenAvailable: 5, ovenCookedToday: 5, ovenBatches: [] }, 0);
  const o = createOrder(db, baseInput({ items: [{ productId: 'medio', quantity: 3 }] }), ADMIN);
  patchOrder(db, o.id, { status: 'cancelado' }, true);
  const prods = getDoc(db, 'products').value as any[];
  assert.equal(prods.find((p) => p.id === 'pollo').stock, 3);
  assert.equal(prods.find((p) => p.id === 'medio').stock, 99);
  assert.equal((getDoc(db, 'oven').value as any).ovenAvailable, 5);
});

test('stock menor que la cantidad: la venta pasa, stock 0 y kardex qtyOut = cantidad', () => {
  const db = memDb();
  createOrder(db, baseInput({ items: [{ productId: 'p2', quantity: 8 }] }), ADMIN);
  const p2 = (getDoc(db, 'products').value as any[]).find((p) => p.id === 'p2');
  assert.equal(p2.stock, 0);
  const k = JSON.parse((db.prepare('SELECT json FROM kardex').get() as any).json);
  assert.equal(k.qtyOut, 8);
  assert.equal(k.previousStock, 5);
  assert.equal(k.newStock, 0);
});

test('producto con available=false: 409, sin filas y sin consumir contadores', () => {
  const db = memDb({ products: [product('p1'), product('p3', { available: false })] });
  const seqBefore = counter(db, 'change_seq');
  assert.throws(
    () => createOrder(db, baseInput({ items: [{ productId: 'p1', quantity: 1 }, { productId: 'p3', quantity: 1 }] }), ADMIN),
    (e: any) => e instanceof OrderError && e.status === 409,
  );
  assert.equal(count(db, 'orders'), 0);
  assert.equal(count(db, 'order_items'), 0);
  assert.equal(count(db, 'kardex'), 0);
  assert.equal(counter(db, 'folio'), undefined);
  assert.equal(counter(db, 'seq:001:002:01'), undefined);
  assert.equal(counter(db, 'change_seq'), seqBefore);
  assert.equal(getDoc(db, 'products').rev, 1);
  assert.equal((getDoc(db, 'products').value as any[])[0].stock, 20);
  assert.equal(db.isTransaction, false);
});

test('producto desconocido: 409', () => {
  const db = memDb();
  assert.throws(
    () => createOrder(db, baseInput({ items: [{ productId: 'nope', quantity: 1 }] }), ADMIN),
    (e: any) => e instanceof OrderError && e.status === 409,
  );
});

test('entrada inválida: 400', () => {
  const db = memDb();
  const bad = [
    baseInput({ items: [] }),
    baseInput({ items: [{ productId: 'p1', quantity: 0 }] }),
    baseInput({ items: [{ productId: 'p1', quantity: -1 }] }),
    baseInput({ documentType: '04' }),
    baseInput({ serviceType: 'avion' }),
    baseInput({ paymentMethod: 'cripto' }),
    baseInput({ discountPercent: 150 }),
    null,
  ];
  for (const input of bad) {
    assert.throws(() => createOrder(db, input, ADMIN), (e: any) => e instanceof OrderError && e.status === 400);
  }
  assert.equal(count(db, 'orders'), 0);
});

test('efectivo insuficiente: 400 y rollback sin consumir folio', () => {
  const db = memDb();
  assert.throws(
    () => createOrder(db, baseInput({ paymentMethod: 'efectivo', cashReceived: 5 }), ADMIN),
    (e: any) => e instanceof OrderError && e.status === 400,
  );
  assert.equal(counter(db, 'folio'), undefined);
  assert.equal(count(db, 'orders'), 0);
  const o = createOrder(db, baseInput({ paymentMethod: 'efectivo', cashReceived: 50 }), ADMIN);
  assert.equal(o.folio, 1);
  assert.equal(o.cashReceived, 50);
  assert.equal(o.changeGiven, 30);
  const t = createOrder(db, baseInput({ paymentMethod: 'tarjeta', cashReceived: 50 }), ADMIN);
  assert.equal(t.cashReceived, undefined);
  assert.equal(t.changeGiven, undefined);
});

test('ventas 02 usan 7 dígitos, serie est-pto, sin clave y autorizadas; contador propio', () => {
  const db = memDb();
  const nv = createOrder(db, baseInput({ documentType: '02' }), ADMIN);
  const f = createOrder(db, baseInput(), ADMIN);
  assert.equal(nv.invoiceNumber, '001-002-0000001');
  assert.equal(nv.accessKey, '');
  assert.equal(nv.sriStatus, 'autorizada');
  assert.equal(nv.taxRate, 0);
  assert.equal(nv.taxAmount, 0);
  assert.equal(nv.subtotalBeforeTax, 20);
  assert.equal(nv.total, 20);
  assert.equal(f.invoiceNumber, '001-002-000000001');
  assert.equal(f.folio, 2);
  const k = JSON.parse((db.prepare('SELECT json FROM kardex WHERE reference LIKE ?').get('NV %') as any).json);
  assert.equal(k.reference, 'NV 001-002-0000001');
});

test('createOrder sin pricesIncludeTax definido desglosa el IVA 15% sin aumentarlo al total', () => {
  const cfg = structuredClone(CONFIG) as any;
  delete cfg.admin;
  const db = memDb({ config: cfg });
  const o = createOrder(db, baseInput(), ADMIN);
  assert.equal(o.total, 20);
  assert.equal(o.subtotalBeforeTax, 17.39);
  assert.equal(o.taxAmount, 2.61);
});

test('transferencia exige banco y numero de comprobante en factura y nota de venta', () => {
  const db = memDb();
  assert.throws(
    () => createOrder(db, baseInput({ paymentMethod: 'transferencia' }), ADMIN),
    (e: any) => e instanceof OrderError && e.status === 400,
  );
  assert.throws(
    () => createOrder(db, baseInput({ paymentMethod: 'transferencia', paymentBank: 'Banco Pichincha' }), ADMIN),
    (e: any) => e instanceof OrderError && e.status === 400,
  );
  const tr = createOrder(
    db,
    baseInput({
      documentType: '02',
      paymentMethod: 'transferencia',
      paymentBank: 'Deuna! (Banco Pichincha)',
      paymentReference: 'DN-884120',
    }),
    ADMIN,
  );
  assert.equal(tr.paymentBank, 'Deuna! (Banco Pichincha)');
  assert.equal(tr.paymentReference, 'DN-884120');
  assert.equal(tr.documentType, '02');
});

test('piso del secuencial: config sequentials y, sin contador aún, números ya presentes en orders', () => {
  const cfg = structuredClone(CONFIG) as any;
  cfg.emissionPoints[1].sequentials = { '01': 41 };
  const db = memDb({ config: cfg });
  assert.equal(createOrder(db, baseInput(), ADMIN).invoiceNumber, '001-002-000000042');

  // Serie sin contador todavía (p. ej. datos importados): el piso es el mayor número existente.
  const db2 = memDb({ config: cfg });
  db2.prepare("INSERT INTO orders (id, folio, created_at, status, json) VALUES ('x', 30, 't', 'entregado', ?)").run(
    JSON.stringify({ id: 'x', documentType: '01', invoiceNumber: '001-002-000000100' }),
  );
  const o = createOrder(db2, baseInput(), ADMIN);
  assert.equal(o.invoiceNumber, '001-002-000000101');
  assert.equal(o.folio, 31);
});

test('con la fila seq: ya creada el contador es la autoridad: no se escanea orders en cada venta', () => {
  const cfg = structuredClone(CONFIG) as any;
  cfg.emissionPoints[1].sequentials = { '01': 41 };
  const db = memDb({ config: cfg });
  assert.equal(createOrder(db, baseInput(), ADMIN).invoiceNumber, '001-002-000000042');
  // Una venta con número mayor que aparece por fuera del contador (no ocurre en el flujo normal:
  // toda venta pasa por el contador) ya no mueve la serie: comportamiento intencional para no
  // recorrer todas las ventas dentro del bloqueo de escritura.
  db.prepare("INSERT INTO orders (id, folio, created_at, status, json) VALUES ('x', 30, 't', 'entregado', ?)").run(
    JSON.stringify({ id: 'x', documentType: '01', invoiceNumber: '001-002-000000100' }),
  );
  assert.equal(createOrder(db, baseInput(), ADMIN).invoiceNumber, '001-002-000000043');
  // El piso barato de la configuración (secuencial ya emitido) sigue aplicando.
  const cfg2 = structuredClone(cfg);
  cfg2.emissionPoints[1].sequentials = { '01': 60 };
  putDoc(db, 'config', cfg2, getDoc(db, 'config').rev);
  assert.equal(createOrder(db, baseInput(), ADMIN).invoiceNumber, '001-002-000000061');
});

test('cliente: usa datos del documento customers; mesa y domicilio', () => {
  const db = memDb();
  const a = createOrder(db, baseInput({ customerId: 'c-1' }), ADMIN);
  assert.equal(a.customerId, 'c-1');
  assert.equal(a.customerName, 'Ana Pérez');
  assert.equal(a.customerIdentification, '0912345678');
  assert.equal(a.customerEmail, 'ana@x.ec');
  assert.equal(a.customerPhone, '0991');
  const m = createOrder(db, baseInput({ serviceType: 'mesa', tableNumber: 4, deliveryAddress: 'x' }), ADMIN);
  assert.equal(m.customerName, 'Mesa 4');
  assert.equal(m.tableNumber, 4);
  assert.equal(m.deliveryAddress, undefined);
  const d = createOrder(db, baseInput({ serviceType: 'domicilio', tableNumber: 4, customerName: ' Luis ', deliveryAddress: ' Calle 9 ', customerId: 'zzz' }), ADMIN);
  assert.equal(d.tableNumber, undefined);
  assert.equal(d.customerId, undefined);
  assert.equal(d.customerName, 'Luis');
  assert.equal(d.deliveryAddress, 'Calle 9');
});

/* ---------------------------- createCreditNote ---------------------------- */

test('nota de crédito: contador 04 propio, referencia la venta y la marca', () => {
  const db = memDb();
  const o = createOrder(db, baseInput({ customerId: 'c-1' }), ADMIN);
  const nc = createCreditNote(db, { orderId: o.id, reason: 'DEVOLUCIÓN' }, ADMIN);
  assert.equal(nc.creditNoteNumber, '001-002-000000001');
  assert.equal(nc.accessKey.length, 49);
  assert.equal(nc.accessKey.slice(8, 10), '04');
  assert.equal(nc.sriStatus, 'pendiente');
  assert.equal(nc.affectedOrderId, o.id);
  assert.equal(nc.affectedInvoiceNumber, o.invoiceNumber);
  assert.equal(nc.affectedInvoiceDate, o.createdAt);
  assert.equal(nc.customerName, 'Ana Pérez');
  assert.equal(nc.customerIdentification, '0912345678');
  assert.equal(nc.reason, 'DEVOLUCIÓN');
  assert.deepEqual(nc.items, o.items);
  assert.equal(nc.total, o.total);
  assert.equal(nc.taxAmount, o.taxAmount);
  assert.equal(nc.subtotalBeforeTax, o.subtotalBeforeTax);
  assert.equal(counter(db, 'seq:001:002:04'), 1);
  assert.equal(counter(db, 'seq:001:002:01'), 1);
  const row = db.prepare('SELECT number, order_id, status, json, change_seq FROM credit_notes').get() as any;
  assert.equal(row.number, nc.creditNoteNumber);
  assert.equal(row.order_id, o.id);
  assert.deepEqual(JSON.parse(row.json), nc);
  assert.equal(count(db, 'credit_note_items'), 1);
  const ord = JSON.parse((db.prepare('SELECT json, change_seq FROM orders WHERE id = ?').get(o.id) as any).json);
  assert.equal(ord.creditNoteId, nc.id);
  assert.equal(ord.creditNoteNumber, nc.creditNoteNumber);
});

test('createOrder guarda variantes de producto (Ala y Pechuga / Pierna y Cadera) en order items', () => {
  const db = memDb();
  const o = createOrder(
    db,
    baseInput({
      items: [
        { productId: 'p1', quantity: 1, variant: 'Ala y Pechuga' },
        { productId: 'p1', quantity: 2, variant: 'Pierna y Cadera' },
      ],
    }),
    ADMIN
  );
  assert.equal(o.items.length, 2);
  assert.equal(o.items[0].variant, 'Ala y Pechuga');
  assert.equal(o.items[1].variant, 'Pierna y Cadera');
  assert.equal(o.total, 30);
});

test('nota de crédito parcial recalcula con descuento y tarifa de la venta', () => {
  const db = memDb();
  const o = createOrder(db, baseInput({ customerId: 'c-1', discountPercent: 10, items: [{ productId: 'p1', quantity: 2 }, { productId: 'p2', quantity: 4 }] }), ADMIN);
  const p2Item = o.items.find((i) => i.productId === 'p2')!;
  const nc = createCreditNote(db, { orderId: o.id, reason: 'parcial', items: [{ cartItemId: p2Item.cartItemId, quantity: 2 }] }, ADMIN);
  assert.equal(nc.items.length, 1);
  assert.equal(nc.items[0].quantity, 2);
  assert.equal(nc.total, 4.5);
  assert.equal(nc.taxRate, 15);
  assert.equal(nc.subtotalBeforeTax, 3.91);
  assert.equal(nc.taxAmount, 0.59);
});

test('nota de crédito: segunda para la misma venta 409; venta 02 409; consumidor final 409; venta inexistente 404; entrada inválida 400', () => {
  const db = memDb();
  const o = createOrder(db, baseInput({ customerId: 'c-1' }), ADMIN);
  createCreditNote(db, { orderId: o.id, reason: 'x' }, ADMIN);
  const before = counter(db, 'seq:001:002:04');
  assert.throws(() => createCreditNote(db, { orderId: o.id, reason: 'x' }, ADMIN), (e: any) => e instanceof OrderError && e.status === 409);
  assert.equal(counter(db, 'seq:001:002:04'), before);
  const cfOrder = createOrder(db, baseInput(), ADMIN);
  assert.throws(() => createCreditNote(db, { orderId: cfOrder.id, reason: 'x' }, ADMIN), (e: any) => e instanceof OrderError && e.status === 409);
  assert.equal(counter(db, 'seq:001:002:04'), before);
  const nv = createOrder(db, baseInput({ customerId: 'c-1', documentType: '02' }), ADMIN);
  assert.throws(() => createCreditNote(db, { orderId: nv.id, reason: 'x' }, ADMIN), (e: any) => e.status === 409);
  assert.throws(() => createCreditNote(db, { orderId: 'nada', reason: 'x' }, ADMIN), (e: any) => e.status === 404);
  const o2 = createOrder(db, baseInput({ customerId: 'c-1' }), ADMIN);
  assert.throws(() => createCreditNote(db, { orderId: o2.id, reason: '  ' }, ADMIN), (e: any) => e.status === 400);
  assert.throws(() => createCreditNote(db, { orderId: o2.id, reason: 'x', items: [{ cartItemId: 'zz', quantity: 1 }] }, ADMIN), (e: any) => e.status === 400);
  assert.throws(() => createCreditNote(db, { orderId: o2.id, reason: 'x', items: [] }, ADMIN), (e: any) => e.status === 400);
  assert.equal(count(db, 'credit_notes'), 1);
});

test('nota de crédito: cartItemId repetido 400 y nada escrito', () => {
  const db = memDb();
  const o = createOrder(db, baseInput({ customerId: 'c-1' }), ADMIN);
  const id = o.items[0].cartItemId;
  assert.throws(
    () => createCreditNote(db, { orderId: o.id, reason: 'x', items: [{ cartItemId: id, quantity: 2 }, { cartItemId: id, quantity: 2 }] }, ADMIN),
    (e: any) => e instanceof OrderError && e.status === 400,
  );
  assert.equal(count(db, 'credit_notes'), 0);
  assert.equal(counter(db, 'seq:001:002:04'), undefined);
});

test('nota de crédito: cambiar pricesIncludeTax tras la venta no altera el total', () => {
  const db = memDb();
  const o = createOrder(db, baseInput({ customerId: 'c-1', items: [{ productId: 'p1', quantity: 2 }, { productId: 'p2', quantity: 4 }] }), ADMIN);
  const cfg = getDoc(db, 'config');
  putDoc(db, 'config', { ...(cfg.value as any), admin: { pricesIncludeTax: false } }, cfg.rev);
  // Parcial que cubre todas las líneas completas: igual a la venta, sin deriva.
  const nc = createCreditNote(
    db,
    { orderId: o.id, reason: 'x', items: o.items.map((i) => ({ cartItemId: i.cartItemId, quantity: i.quantity + 5 })) },
    ADMIN,
  );
  assert.equal(nc.total, o.total);
  assert.equal(nc.subtotalBeforeTax, o.subtotalBeforeTax);
  assert.equal(nc.taxAmount, o.taxAmount);
  assert.deepEqual(nc.items, o.items);
  const o2 = createOrder(db, baseInput({ customerId: 'c-1' }), ADMIN);
  const full = createCreditNote(db, { orderId: o2.id, reason: 'x' }, ADMIN);
  assert.equal(full.total, o2.total);
});

test('nota de crédito parcial: total proporcional y nunca mayor que la venta', () => {
  const db = memDb();
  const o = createOrder(db, baseInput({ customerId: 'c-1', discountPercent: 7, items: [{ productId: 'p1', quantity: 3 }, { productId: 'p2', quantity: 3 }] }), ADMIN);
  const cfg = getDoc(db, 'config');
  putDoc(db, 'config', { ...(cfg.value as any), admin: { pricesIncludeTax: false } }, cfg.rev);
  const p1 = o.items.find((i) => i.productId === 'p1')!;
  const nc = createCreditNote(db, { orderId: o.id, reason: 'x', items: [{ cartItemId: p1.cartItemId, quantity: 3 }] }, ADMIN);
  assert.ok(nc.total < o.total);
  assert.ok(nc.total <= o.total);
  assert.equal(nc.total, Math.round(o.total * (30 / 37.5) * 100) / 100);
  assert.equal(Math.round((nc.subtotalBeforeTax + nc.taxAmount) * 100) / 100, nc.total);
});

test('secuencial agotado: 409, rollback y contador intacto', () => {
  const db = memDb();
  db.prepare("INSERT INTO counters (key, value) VALUES ('seq:001:002:02', 9999999)").run();
  assert.throws(
    () => createOrder(db, baseInput({ documentType: '02' }), ADMIN),
    (e: any) => e instanceof OrderError && e.status === 409,
  );
  assert.equal(counter(db, 'seq:001:002:02'), 9999999);
  assert.equal(counter(db, 'folio'), undefined);
  assert.equal(count(db, 'orders'), 0);
});

/* --------------------------------- HTTP ---------------------------------- */

type Ctx = { base: string; db: DatabaseSync; admin: string; caja: string; cocina: string; bodega: string };

function addUser(db: DatabaseSync, id: string, username: string, role: string, pin: string) {
  db.prepare(
    'INSERT INTO users (id, username, name, email, role, active, pin_hash) VALUES (?, ?, ?, ?, ?, 1, ?)',
  ).run(id, username, username, `${username}@x.ec`, role, hashPin(pin));
}

const json = { 'Content-Type': 'application/json' };
const bearer = (t: string) => ({ ...json, Authorization: `Bearer ${t}` });

async function tokenFor(base: string, username: string, pin: string): Promise<string> {
  const r = await fetch(`${base}/api/auth/login`, { method: 'POST', headers: json, body: JSON.stringify({ username, pin }) });
  assert.equal(r.status, 200);
  return ((await r.json()) as { token: string }).token;
}

async function withServer(fn: (ctx: Ctx) => Promise<void>) {
  const db = memDb();
  addUser(db, 'u-admin', 'admin', 'Administrador', '123456');
  addUser(db, 'u-caja', 'caja', 'Cajero', '4321');
  addUser(db, 'u-coc', 'cocina', 'Cocina', '1357');
  addUser(db, 'u-bod', 'bodega', 'Bodega', '2468');
  const server = createApp(db).listen(0, '127.0.0.1');
  await new Promise((r) => server.once('listening', r));
  const base = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
  try {
    await fn({
      base,
      db,
      admin: await tokenFor(base, 'admin', '123456'),
      caja: await tokenFor(base, 'caja', '4321'),
      cocina: await tokenFor(base, 'cocina', '1357'),
      bodega: await tokenFor(base, 'bodega', '2468'),
    });
  } finally {
    server.close();
  }
}

const post = (base: string, token: string | null, path: string, body: unknown) =>
  fetch(`${base}${path}`, { method: 'POST', headers: token ? bearer(token) : json, body: JSON.stringify(body) });
const patch = (base: string, token: string, path: string, body: unknown) =>
  fetch(`${base}${path}`, { method: 'PATCH', headers: bearer(token), body: JSON.stringify(body) });

test('POST /api/orders: 201 para Cajero, 403 Bodega/Cocina, 401 sin token, 400/409 con error JSON', async () => {
  await withServer(async ({ base, caja, bodega, cocina }) => {
    const r = await post(base, caja, '/api/orders', baseInput());
    assert.equal(r.status, 201);
    const body = (await r.json()) as any;
    assert.equal(body.ok, true);
    assert.equal(body.order.folio, 1);
    assert.equal((await post(base, bodega, '/api/orders', baseInput())).status, 403);
    assert.equal((await post(base, cocina, '/api/orders', baseInput())).status, 403);
    assert.equal((await post(base, null, '/api/orders', baseInput())).status, 401);
    const bad = await post(base, caja, '/api/orders', baseInput({ items: [] }));
    assert.equal(bad.status, 400);
    assert.equal(((await bad.json()) as any).ok, false);
    const unk = await post(base, caja, '/api/orders', baseInput({ items: [{ productId: 'zz', quantity: 1 }] }));
    assert.equal(unk.status, 409);
    assert.equal(typeof ((await unk.json()) as any).error, 'string');
  });
});

test('POST /api/orders simultáneos: folios y secuenciales distintos y consecutivos', async () => {
  await withServer(async ({ base, caja, admin }) => {
    const rs = await Promise.all([
      post(base, caja, '/api/orders', baseInput()),
      post(base, admin, '/api/orders', baseInput()),
      post(base, caja, '/api/orders', baseInput()),
    ]);
    const orders = (await Promise.all(rs.map((r) => r.json()))).map((b: any) => b.order);
    assert.deepEqual(orders.map((o: any) => o.folio).sort(), [1, 2, 3]);
    assert.deepEqual(
      orders.map((o: any) => o.invoiceNumber).sort(),
      ['001-002-000000001', '001-002-000000002', '001-002-000000003'],
    );
  });
});

test('GET /api/orders?from&to filtra por createdAt; sync incluye ventas y notas', async () => {
  await withServer(async ({ base, caja, db }) => {
    db.prepare("INSERT INTO orders (id, folio, created_at, status, json) VALUES ('old', 50, '2020-01-01T10:00:00.000Z', 'entregado', ?)").run(
      JSON.stringify({ id: 'old', createdAt: '2020-01-01T10:00:00.000Z' }),
    );
    const created = ((await (await post(base, caja, '/api/orders', baseInput({ customerId: 'c-1' }))).json()) as any).order;
    const all = (await (await fetch(`${base}/api/orders`, { headers: bearer(caja) })).json()) as any;
    assert.equal(all.orders.length, 2);
    const ranged = (await (await fetch(`${base}/api/orders?from=2020-01-01T00:00:00.000Z&to=2020-01-02T00:00:00.000Z`, { headers: bearer(caja) })).json()) as any;
    assert.deepEqual(ranged.orders.map((o: any) => o.id), ['old']);
    const recent = (await (await fetch(`${base}/api/orders?from=2021-01-01`, { headers: bearer(caja) })).json()) as any;
    assert.deepEqual(recent.orders.map((o: any) => o.id), [created.id]);
    assert.equal((await fetch(`${base}/api/orders?from=ayer`, { headers: bearer(caja) })).status, 400);
    assert.equal((await fetch(`${base}/api/orders`)).status, 401);

    const s0 = (await (await fetch(`${base}/api/sync?since=0`, { headers: bearer(caja) })).json()) as any;
    assert.ok(s0.orders.some((o: any) => o.id === created.id));
    const ncRes = await post(base, caja, '/api/credit-notes', { orderId: created.id, reason: 'x' });
    assert.equal(ncRes.status, 201);
    const nc = ((await ncRes.json()) as any).creditNote;
    const s1 = (await (await fetch(`${base}/api/sync?since=${s0.cursor}`, { headers: bearer(caja) })).json()) as any;
    assert.deepEqual(s1.creditNotes.map((c: any) => c.id), [nc.id]);
    assert.deepEqual(s1.orders.map((o: any) => [o.id, o.creditNoteId]), [[created.id, nc.id]]);
    assert.ok(s1.cursor > s0.cursor);
    assert.equal((await post(base, caja, '/api/credit-notes', { orderId: created.id, reason: 'x' })).status, 409);
  });
});

test('PATCH /api/orders/:id: estado y SRI; Cocina sólo estado; campos ajenos 400', async () => {
  await withServer(async ({ base, caja, cocina, bodega, db }) => {
    const o = ((await (await post(base, caja, '/api/orders', baseInput())).json()) as any).order;
    const seqBefore = (db.prepare('SELECT change_seq FROM orders WHERE id = ?').get(o.id) as any).change_seq;
    const r1 = await patch(base, cocina, `/api/orders/${o.id}`, { status: 'listo' });
    assert.equal(r1.status, 200);
    assert.equal(((await r1.json()) as any).order.status, 'listo');
    const row = db.prepare('SELECT status, change_seq, json FROM orders WHERE id = ?').get(o.id) as any;
    assert.equal(row.status, 'listo');
    assert.ok(row.change_seq > seqBefore);
    assert.equal((await patch(base, cocina, `/api/orders/${o.id}`, { sriStatus: 'autorizada' })).status, 403);
    assert.equal((await patch(base, bodega, `/api/orders/${o.id}`, { status: 'listo' })).status, 403);
    const r2 = await patch(base, caja, `/api/orders/${o.id}`, {
      sriStatus: 'autorizada',
      sriAuthorizationNumber: '123',
      sriAuthorizationDate: '2026-12-19',
      sriMessages: ['ok'],
    });
    assert.equal(r2.status, 200);
    const stored = JSON.parse((db.prepare('SELECT json FROM orders WHERE id = ?').get(o.id) as any).json);
    assert.equal(stored.sriStatus, 'autorizada');
    assert.equal(stored.sriAuthorizationNumber, '123');
    assert.deepEqual(stored.sriMessages, ['ok']);
    assert.equal(stored.total, o.total);
    assert.equal((await patch(base, caja, `/api/orders/${o.id}`, { total: 0 })).status, 400);
    assert.equal((await patch(base, caja, `/api/orders/${o.id}`, { status: 'volando' })).status, 400);
    assert.equal((await patch(base, caja, `/api/orders/${o.id}`, { sriMessages: [1] })).status, 400);
    assert.equal((await patch(base, caja, `/api/orders/${o.id}`, {})).status, 400);
    assert.equal((await patch(base, caja, `/api/orders/${o.id}`, { constructor: 'x' })).status, 400);
    assert.equal((await patch(base, caja, `/api/orders/${o.id}`, { toString: 'x' })).status, 400);
    assert.equal((await patch(base, caja, `/api/orders/nada`, { status: 'listo' })).status, 404);
  });
});

test('PATCH /api/credit-notes/:id: campos SRI; Cocina 403; ajenos 400', async () => {
  await withServer(async ({ base, caja, cocina, db }) => {
    const o = ((await (await post(base, caja, '/api/orders', baseInput({ customerId: 'c-1' }))).json()) as any).order;
    const nc = ((await (await post(base, caja, '/api/credit-notes', { orderId: o.id, reason: 'x' })).json()) as any).creditNote;
    const r = await patch(base, caja, `/api/credit-notes/${nc.id}`, { sriStatus: 'autorizada', authorizationNumber: '9', signedXml: '<x/>' });
    assert.equal(r.status, 200);
    const row = db.prepare('SELECT status, json FROM credit_notes WHERE id = ?').get(nc.id) as any;
    assert.equal(row.status, 'autorizada');
    assert.equal(JSON.parse(row.json).authorizationNumber, '9');
    assert.equal((await patch(base, cocina, `/api/credit-notes/${nc.id}`, { sriStatus: 'autorizada' })).status, 403);
    assert.equal((await patch(base, caja, `/api/credit-notes/${nc.id}`, { total: 1 })).status, 400);
    assert.equal((await patch(base, caja, `/api/credit-notes/nada`, { sriStatus: 'anulada' })).status, 404);
  });
});

test('createOrder aplica promoción 2x1 en precio y descuenta el stock normal por unidades entregadas', () => {
  const db = memDb();
  const revPromos = getDoc(db, 'promotions').rev;
  putDoc(
    db,
    'promotions',
    [
      {
        id: 'promo-2x1-test',
        name: '2x1 Test',
        code: '2X1TEST',
        type: 'dos_por_uno',
        value: 100,
        scope: 'todo',
        targets: [{ productId: 'p1' }],
        active: true,
        schedule: 'Siempre',
      },
    ],
    revPromos,
  );

  const o = createOrder(db, baseInput({ items: [{ productId: 'p1', quantity: 2 }], paymentMethod: 'efectivo', cashReceived: 20 }), ADMIN);
  assert.equal(o.subtotal, 20);
  assert.equal(o.discountAmount, 10);
  assert.equal(o.total, 10);
  assert.equal(o.promotionName, '2x1 Test');

  const prods = getDoc(db, 'products').value as any[];
  assert.equal(prods.find((p) => p.id === 'p1').stock, 18);
  const kdx = db.prepare('SELECT quantity FROM kardex WHERE product_id = ?').get('p1') as { quantity: number };
  assert.equal(kdx.quantity, 2);
});


test('combo: la venta descuenta cada componente y la anulación los devuelve', async () => {
  const { patchOrder } = await import('../db/orders.ts');
  const products = [
    ...PORTION_PRODUCTS(),
    product('combo', { name: 'Combo Familiar', price: 20, stock: 50, comboItems: [
      { productId: 'medio', quantity: 1 },
      { productId: 'papas', quantity: 2 },
    ] }),
  ];
  const db = memDb({ products });
  const o = createOrder(db, baseInput({ items: [{ productId: 'combo', quantity: 2 }] }), ADMIN);
  const stock = (id: string) => (getDoc(db, 'products').value as any[]).find((p) => p.id === id).stock;
  assert.equal(o.subtotal, 40);
  assert.equal(stock('pollo'), 2);
  assert.equal(stock('papas'), 6);
  assert.equal(stock('combo'), 50);
  assert.deepEqual(o.stockMovements, [{ productId: 'pollo', quantity: 1 }, { productId: 'papas', quantity: 4 }]);
  patchOrder(db, o.id, { status: 'cancelado' }, true);
  assert.equal(stock('pollo'), 3);
  assert.equal(stock('papas'), 10);
});

test('SRI Consumidor Final: prohíbe Factura > $50 sin consumir folio/secuencial, permite <= $50, Nota de Venta o cliente identificado', () => {
  const db = memDb();
  assert.throws(
    () =>
      createOrder(
        db,
        baseInput({ items: [{ productId: 'p1', quantity: 6 }], paymentMethod: 'efectivo', cashReceived: 60 }),
        ADMIN,
      ),
    (e: any) => e instanceof OrderError && e.status === 400,
  );
  assert.equal(counter(db, 'folio'), undefined);
  assert.equal(counter(db, 'seq:001:002:01'), undefined);

  // Exactamente $50.00 con Consumidor Final sí se permite
  const exact50 = createOrder(
    db,
    baseInput({ items: [{ productId: 'p1', quantity: 5 }], paymentMethod: 'efectivo', cashReceived: 50 }),
    ADMIN,
  );
  assert.equal(exact50.total, 50);

  // > $50 con Nota de Venta (02) a Consumidor Final sí se permite
  const nv = createOrder(
    db,
    baseInput({ documentType: '02', items: [{ productId: 'p1', quantity: 6 }], paymentMethod: 'efectivo', cashReceived: 60 }),
    ADMIN,
  );
  assert.equal(nv.total, 60);

  // > $50 con Factura (01) a cliente identificado sí se permite
  const factIdentified = createOrder(
    db,
    baseInput({ customerId: 'c-1', items: [{ productId: 'p1', quantity: 6 }], paymentMethod: 'efectivo', cashReceived: 60 }),
    ADMIN,
  );
  assert.equal(factIdentified.total, 60);
});

test('PUT /api/docs/config actualiza el secuencial de comanda (arriba y reinicio a 1) sin chocar con folio', async () => {
  await withServer(async ({ base, admin, caja }) => {
    const first = ((await (await post(base, caja, '/api/orders', baseInput())).json()) as any).order;
    assert.equal(first.folio, 1);
    assert.equal(first.comandaNumber, 1);

    const cfgDoc = (await (await fetch(`${base}/api/docs/config`, { headers: bearer(admin) })).json()) as {
      rev: number;
      value: any;
    };
    const putConfig = (rev: number, nextComandaSeq: number, stamp: string) =>
      fetch(`${base}/api/docs/config`, {
        method: 'PUT',
        headers: bearer(admin),
        body: JSON.stringify({
          rev,
          value: {
            ...cfgDoc.value,
            users: [{ id: 'u-admin', username: 'admin', name: 'Administrador', role: 'Administrador', active: true }],
            admin: { ...cfgDoc.value.admin, nextComandaSeq, comandaSeqUpdatedAt: stamp },
          },
        }),
      });

    const rUp = await putConfig(cfgDoc.rev, 500, 't-1');
    assert.equal(rUp.status, 200);
    const rev1 = ((await rUp.json()) as any).rev;

    const second = ((await (await post(base, caja, '/api/orders', baseInput())).json()) as any).order;
    assert.equal(second.folio, 2);
    assert.equal(second.comandaNumber, 500);

    // Reiniciar secuencial de comanda a 1 aunque ya exista folio 1 en orders
    const rReset = await putConfig(rev1, 1, 't-2');
    assert.equal(rReset.status, 200);
    const stateRes = (await (await fetch(`${base}/api/state`, { headers: bearer(caja) })).json()) as any;
    assert.equal(stateRes.state.nextComandaSeq, 1);

    const third = ((await (await post(base, caja, '/api/orders', baseInput())).json()) as any).order;
    assert.equal(third.folio, 3);
    assert.equal(third.comandaNumber, 1);
  });
});

test('SRI anulación: factura autorizada a Consumidor Final 409; factura autorizada con cliente 409 sin NC; NC autorizada total anula factura y devuelve stock', async () => {
  await withServer(async ({ base, caja, db }) => {
    const cfInv = ((await (await post(base, caja, '/api/orders', baseInput())).json()) as any).order;
    assert.equal((await patch(base, caja, `/api/orders/${cfInv.id}`, { sriStatus: 'autorizada' })).status, 200);
    const cfCancel = await patch(base, caja, `/api/orders/${cfInv.id}`, { status: 'cancelado' });
    assert.equal(cfCancel.status, 409);

    const idInv = ((await (await post(base, caja, '/api/orders', baseInput({ customerId: 'c-1' }))).json()) as any).order;
    assert.equal((await patch(base, caja, `/api/orders/${idInv.id}`, { sriStatus: 'autorizada' })).status, 200);
    const directCancel = await patch(base, caja, `/api/orders/${idInv.id}`, { status: 'cancelado' });
    assert.equal(directCancel.status, 409);

    const stockBeforeNc = (getDoc(db, 'products').value as any[]).find((p) => p.id === 'p1').stock;
    const nc = ((await (await post(base, caja, '/api/credit-notes', { orderId: idInv.id, reason: 'ANULACIÓN' })).json()) as any).creditNote;
    const authRes = await patch(base, caja, `/api/credit-notes/${nc.id}`, { sriStatus: 'autorizada', authorizationNumber: nc.accessKey });
    assert.equal(authRes.status, 200);

    const updatedOrd = JSON.parse((db.prepare('SELECT json FROM orders WHERE id = ?').get(idInv.id) as any).json);
    assert.equal(updatedOrd.status, 'cancelado');
    assert.equal(updatedOrd.sriStatus, 'anulada');
    const stockAfterNc = (getDoc(db, 'products').value as any[]).find((p) => p.id === 'p1').stock;
    assert.equal(stockAfterNc, stockBeforeNc + 2);
  });
});
