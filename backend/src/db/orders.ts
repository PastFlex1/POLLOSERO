import { randomUUID } from 'node:crypto';
import type { DatabaseSync } from 'node:sqlite';
import type {
  CartItem,
  CreditNote,
  Customer,
  EmissionPoint,
  KardexEntry,
  Order,
  OrderStatus,
  PaymentMethod,
  Product,
  Promotion,
  ServiceType,
  SriDocumentCode,
  SriStatus,
  SystemConfig,
} from '../../../src/types/pos';
import {
  calculateCartPromotions,
  calculateCartTotals,
  calculateChange,
  calculateInvoiceTax,
  computeStockMovements,
  CONSUMIDOR_FINAL_IDENTIFICATION,
  CONSUMIDOR_FINAL_INVOICE_LIMIT,
  effectiveChickenUnits,
  formatCurrency,
  formatSriInvoiceNumber,
  generateSriAccessKey,
  isConsumidorFinalIdentification,
  roundChickens,
  roundMoney,
} from '../../../src/utils/posLogic';
import {
  formatSriDocumentNumber,
  getLastEmittedSequential,
  getSequentialMax,
  normalizeSeriesPart,
} from '../../../src/utils/sriConfigLogic';
import type { SessionUser } from '../auth/sessions.ts';
import { nextCounter } from './counters.ts';
import { CREDIT_NOTE_XML_FIELDS, dropEmptyXml, ORDER_XML_FIELDS, withoutOrderXml } from './sriXml.ts';
import { getDoc, putDoc } from './docs.ts';
import { openShiftId } from './shifts.ts';

/** Error de negocio con código HTTP (400 entrada inválida, 404 no existe, 409 conflicto). */
export class OrderError extends Error {
  constructor(
    public readonly status: 400 | 403 | 404 | 409,
    message: string,
  ) {
    super(message);
    this.name = 'OrderError';
  }
}

export interface NewOrderItemInput {
  productId: string;
  quantity: number;
  note?: string;
  variant?: string;
}

export interface NewOrderInput {
  documentType: '01' | '02';
  items: NewOrderItemInput[];
  discountPercent: number;
  serviceType: ServiceType;
  tableNumber?: number;
  customerId?: string;
  customerName?: string;
  customerPhone?: string;
  deliveryAddress?: string;
  paymentMethod: PaymentMethod;
  paymentBank?: string;
  paymentReference?: string;
  cashReceived?: number;
}

export interface NewCreditNoteInput {
  orderId: string;
  reason: string;
  /** Devolución parcial: líneas de la venta y cantidad a acreditar. Sin items = total. */
  items?: { cartItemId: string; quantity: number }[];
}

export const ORDER_STATUSES: readonly OrderStatus[] = ['preparando', 'listo', 'entregado', 'cancelado'];
export const SRI_STATUSES: readonly SriStatus[] = ['autorizada', 'devuelta', 'pendiente', 'anulada'];
const SERVICE_TYPES: readonly ServiceType[] = ['local', 'para_llevar', 'mesa', 'domicilio'];
const PAYMENT_METHODS: readonly PaymentMethod[] = ['efectivo', 'tarjeta', 'transferencia'];

/* ------------------------------ validación ------------------------------ */

const isObj = (v: unknown): v is Record<string, unknown> => !!v && typeof v === 'object' && !Array.isArray(v);
const isFiniteNum = (v: unknown): v is number => typeof v === 'number' && Number.isFinite(v);

function optString(body: Record<string, unknown>, key: string): string | undefined {
  const v = body[key];
  if (v === undefined || v === null) return undefined;
  if (typeof v !== 'string') throw new OrderError(400, `${key} inválido`);
  return v;
}

function parseOrderInput(raw: unknown): NewOrderInput {
  if (!isObj(raw)) throw new OrderError(400, 'Cuerpo inválido');
  const { documentType, items, discountPercent, serviceType, paymentMethod, tableNumber, cashReceived } = raw;
  if (documentType !== '01' && documentType !== '02') throw new OrderError(400, 'documentType debe ser 01 o 02');
  if (!Array.isArray(items) || items.length === 0) throw new OrderError(400, 'La venta no tiene productos');
  const parsedItems: NewOrderItemInput[] = items.map((it) => {
    if (!isObj(it) || typeof it.productId !== 'string' || !it.productId) {
      throw new OrderError(400, 'Producto inválido');
    }
    if (!isFiniteNum(it.quantity) || it.quantity <= 0) throw new OrderError(400, 'Cantidad inválida');
    if (it.note !== undefined && it.note !== null && typeof it.note !== 'string') {
      throw new OrderError(400, 'Nota inválida');
    }
    if (it.variant !== undefined && it.variant !== null && typeof it.variant !== 'string') {
      throw new OrderError(400, 'Variante inválida');
    }
    const cleanVariant = typeof it.variant === 'string' && it.variant.trim() ? it.variant.trim() : undefined;
    return {
      productId: it.productId,
      quantity: it.quantity,
      note: typeof it.note === 'string' ? it.note : '',
      ...(cleanVariant ? { variant: cleanVariant } : {}),
    };
  });
  const discount = discountPercent === undefined || discountPercent === null ? 0 : discountPercent;
  if (!isFiniteNum(discount) || discount < 0 || discount > 100) throw new OrderError(400, 'Descuento inválido');
  if (!SERVICE_TYPES.includes(serviceType as ServiceType)) throw new OrderError(400, 'Tipo de servicio inválido');
  if (!PAYMENT_METHODS.includes(paymentMethod as PaymentMethod)) throw new OrderError(400, 'Forma de pago inválida');
  if (tableNumber !== undefined && tableNumber !== null && (!Number.isInteger(tableNumber) || (tableNumber as number) < 0)) {
    throw new OrderError(400, 'Mesa inválida');
  }
  if (cashReceived !== undefined && cashReceived !== null && (!isFiniteNum(cashReceived) || cashReceived < 0)) {
    throw new OrderError(400, 'Efectivo recibido inválido');
  }
  return {
    documentType,
    items: parsedItems,
    discountPercent: discount,
    serviceType: serviceType as ServiceType,
    paymentMethod: paymentMethod as PaymentMethod,
    paymentBank: optString(raw, 'paymentBank')?.trim() || undefined,
    paymentReference: optString(raw, 'paymentReference')?.trim() || undefined,
    tableNumber: typeof tableNumber === 'number' ? tableNumber : undefined,
    cashReceived: typeof cashReceived === 'number' ? cashReceived : undefined,
    customerId: optString(raw, 'customerId'),
    customerName: optString(raw, 'customerName'),
    customerPhone: optString(raw, 'customerPhone'),
    deliveryAddress: optString(raw, 'deliveryAddress'),
  };
}

function parseCreditNoteInput(raw: unknown): NewCreditNoteInput {
  if (!isObj(raw)) throw new OrderError(400, 'Cuerpo inválido');
  const { orderId, reason, items } = raw;
  if (typeof orderId !== 'string' || !orderId) throw new OrderError(400, 'orderId requerido');
  if (typeof reason !== 'string' || !reason.trim()) throw new OrderError(400, 'Motivo requerido');
  if (items === undefined || items === null) return { orderId, reason: reason.trim() };
  if (!Array.isArray(items) || items.length === 0) throw new OrderError(400, 'Items inválidos');
  const seen = new Set<string>();
  return {
    orderId,
    reason: reason.trim(),
    items: items.map((it) => {
      if (!isObj(it) || typeof it.cartItemId !== 'string' || !isFiniteNum(it.quantity) || it.quantity <= 0) {
        throw new OrderError(400, 'Item inválido');
      }
      if (seen.has(it.cartItemId)) throw new OrderError(400, `Línea repetida: ${it.cartItemId}`);
      seen.add(it.cartItemId);
      return { cartItemId: it.cartItemId, quantity: it.quantity };
    }),
  };
}

/* ------------------------------ utilidades ------------------------------ */

/** Ejecuta fn en BEGIN IMMEDIATE; cualquier error deshace todo (incluidos contadores). */
function inImmediateTx<T>(db: DatabaseSync, fn: () => T): T {
  db.exec('BEGIN IMMEDIATE');
  try {
    const out = fn();
    db.exec('COMMIT');
    return out;
  } catch (err) {
    if (db.isTransaction) db.exec('ROLLBACK');
    throw err;
  }
}

/** Quita claves con undefined para que el valor devuelto sea igual al guardado en `json`. */
function withoutUndefined<T>(value: T): T {
  return JSON.parse(JSON.stringify(value)) as T;
}

function loadConfig(db: DatabaseSync): Partial<SystemConfig> | null {
  const v = getDoc(db, 'config').value;
  return isObj(v) ? (v as Partial<SystemConfig>) : null;
}

function activeEmissionPoint(config: Partial<SystemConfig> | null): EmissionPoint | undefined {
  const eps = Array.isArray(config?.emissionPoints) ? config!.emissionPoints : [];
  return eps.find((ep) => ep.active) ?? eps[0];
}

/** Mayor secuencial ya usado en la serie `prefix` (orders o credit_notes). */
function maxNumberInSeries(
  db: DatabaseSync,
  table: 'orders' | 'credit_notes',
  prefix: string,
  docType: SriDocumentCode,
): number {
  const sql =
    table === 'orders'
      ? `SELECT MAX(CAST(substr(json_extract(json, '$.invoiceNumber'), ?) AS INTEGER)) AS n
           FROM orders
          WHERE coalesce(json_extract(json, '$.documentType'), '01') = ?
            AND substr(json_extract(json, '$.invoiceNumber'), 1, ?) = ?`
      : `SELECT MAX(CAST(substr(number, ?) AS INTEGER)) AS n
           FROM credit_notes
          WHERE ? = '04' AND substr(number, 1, ?) = ?`;
  const row = db.prepare(sql).get(prefix.length + 1, docType, prefix.length, prefix) as { n: number | null };
  return row.n ?? 0;
}

/** Reserva el siguiente secuencial SRI del punto de emisión activo. */
function reserveSequential(
  db: DatabaseSync,
  config: Partial<SystemConfig> | null,
  docType: SriDocumentCode,
): { est: string; pto: string; seq: number } {
  const ep = activeEmissionPoint(config);
  const est = normalizeSeriesPart(ep?.establishment ?? '001');
  const pto = normalizeSeriesPart(ep?.emissionPoint ?? '001');
  const prefix = `${est}-${pto}-`;
  const table = docType === '04' ? 'credit_notes' : 'orders';
  const key = `seq:${est}:${pto}:${docType}`;
  const configFloor = ep ? getLastEmittedSequential(ep, docType) : 0;
  // Una vez creada la fila del contador, éste es la autoridad (toda venta pasa por él): el
  // recorrido costoso de la tabla solo se hace la primera vez, p. ej. tras importar datos.
  const hasCounter = db.prepare('SELECT 1 FROM counters WHERE key = ?').get(key) !== undefined;
  const floor = hasCounter ? configFloor : Math.max(configFloor, maxNumberInSeries(db, table, prefix, docType));
  const seq = nextCounter(db, key, floor);
  if (seq > getSequentialMax(docType)) {
    // Lanza dentro de la transacción: el ROLLBACK devuelve el contador.
    throw new OrderError(409, `Secuencial agotado para la serie ${est}-${pto} (${docType})`);
  }
  return { est, pto, seq };
}

function accessKeyFor(config: Partial<SystemConfig> | null, nowIso: string, number: string, docType: SriDocumentCode) {
  return generateSriAccessKey(
    nowIso,
    config?.company?.ruc ?? '',
    number,
    config?.signature?.environment === 'produccion' ? 'produccion' : 'pruebas',
    docType,
  );
}

interface OvenDoc {
  ovenAvailable: number;
  ovenCookedToday: number;
  ovenBatches: unknown[];
  [k: string]: unknown;
}

/* ------------------------------- createOrder ------------------------------ */

export function createOrder(db: DatabaseSync, rawInput: unknown, _user: SessionUser): Order {
  const input = parseOrderInput(rawInput);
  return inImmediateTx(db, () => {
    const productsDoc = getDoc(db, 'products');
    const products: Product[] = Array.isArray(productsDoc.value) ? (productsDoc.value as Product[]) : [];
    const promotionsDoc = getDoc(db, 'promotions').value;
    const promotions: Promotion[] = Array.isArray(promotionsDoc) ? (promotionsDoc as Promotion[]) : [];
    const config = loadConfig(db);

    const byId = new Map(products.map((p) => [p.id, p]));
    const cart: CartItem[] = input.items.map((it) => {
      const p = byId.get(it.productId);
      if (!p) throw new OrderError(409, `Producto no encontrado: ${it.productId}`);
      if (p.available === false) throw new OrderError(409, `Producto no disponible: ${p.name}`);
      return {
        cartItemId: `ci-${randomUUID()}`,
        productId: p.id,
        name: p.name,
        unitPrice: p.price,
        quantity: it.quantity,
        chickenUnits: effectiveChickenUnits(p, products),
        note: it.note ?? '',
        ...(it.variant ? { variant: it.variant } : {}),
        supportsCutNotes: p.supportsCutNotes,
      };
    });

    const nowIso = new Date().toISOString();
    const promoResult = calculateCartPromotions(cart, promotions, new Date(nowIso));
    const totals = calculateCartTotals(cart, input.discountPercent, promoResult.totalPromoDiscount);
    const taxes = Array.isArray(config?.taxes) ? config!.taxes : [];
    const defaultTax = taxes.find((t) => t.isDefault) ?? taxes[0];
    const taxRate = input.documentType === '02' ? 0 : (defaultTax?.rate ?? 15);
    const pricesIncludeTax = config?.admin?.pricesIncludeTax !== false;
    const tax = calculateInvoiceTax(totals.total, taxRate, pricesIncludeTax);

    let cashReceived: number | undefined;
    let changeGiven: number | undefined;
    if (input.paymentMethod === 'efectivo' && input.cashReceived !== undefined) {
      const change = calculateChange(tax.grandTotal, input.cashReceived);
      if (!change.isValid) throw new OrderError(400, `Efectivo insuficiente: faltan ${change.shortfall.toFixed(2)}`);
      cashReceived = input.cashReceived;
      changeGiven = change.change;
    }

    if (input.paymentMethod === 'transferencia') {
      if (!input.paymentBank?.trim()) {
        throw new OrderError(400, 'Selecciona el banco o plataforma de la transferencia.');
      }
      if (!input.paymentReference?.trim()) {
        throw new OrderError(400, 'Ingresa el número de comprobante de la transferencia.');
      }
    }

    const customersDoc = getDoc(db, 'customers').value;
    const customers: Customer[] = Array.isArray(customersDoc) ? (customersDoc as Customer[]) : [];
    const matched = input.customerId ? customers.find((c) => c.id === input.customerId) : undefined;
    const customerIdentification = matched?.identification ?? CONSUMIDOR_FINAL_IDENTIFICATION;

    if (
      input.documentType === '01' &&
      isConsumidorFinalIdentification(customerIdentification) &&
      tax.grandTotal > CONSUMIDOR_FINAL_INVOICE_LIMIT
    ) {
      throw new OrderError(
        400,
        `El SRI no permite emitir Facturas mayores a ${formatCurrency(CONSUMIDOR_FINAL_INVOICE_LIMIT)} a Consumidor Final. Selecciona un cliente con Cédula/RUC o emite Nota de Venta.`,
      );
    }

    const maxFolio = (db.prepare('SELECT MAX(folio) AS m FROM orders').get() as { m: number | null }).m ?? 0;
    const folio = nextCounter(db, 'folio', maxFolio);
    const hasComandaCounter = db.prepare("SELECT 1 FROM counters WHERE key = 'comanda'").get() !== undefined;
    const cfgComandaLast =
      typeof config?.admin?.nextComandaSeq === 'number' && Number.isInteger(config.admin.nextComandaSeq) && config.admin.nextComandaSeq >= 1
        ? config.admin.nextComandaSeq - 1
        : 0;
    const comandaFloor = hasComandaCounter ? 0 : Math.max(maxFolio, cfgComandaLast);
    const comandaNumber = nextCounter(db, 'comanda', comandaFloor);
    const { est, pto, seq } = reserveSequential(db, config, input.documentType);
    const invoiceNumber =
      input.documentType === '02' ? formatSriDocumentNumber(est, pto, seq, '02') : formatSriInvoiceNumber(est, pto, seq);
    const accessKey = input.documentType === '01' ? accessKeyFor(config, nowIso, invoiceNumber, '01') : '';

    const tableNumber = input.serviceType === 'mesa' ? input.tableNumber : undefined;

    const order: Order = withoutUndefined({
      id: `ord-${folio}-${Date.now()}`,
      folio,
      comandaNumber,
      documentType: input.documentType,
      invoiceNumber,
      accessKey,
      sriStatus: input.documentType === '02' ? 'autorizada' : 'pendiente',
      createdAt: nowIso,
      serviceType: input.serviceType,
      tableNumber,
      customerId: matched?.id,
      customerIdentification,
      customerName:
        input.customerName?.trim() ||
        (input.serviceType === 'mesa' ? `Mesa ${tableNumber}` : matched?.name ?? 'CONSUMIDOR FINAL'),
      customerEmail: matched?.email,
      customerPhone: input.customerPhone?.trim() || matched?.phone || undefined,
      deliveryAddress: input.serviceType === 'domicilio' ? (input.deliveryAddress ?? '').trim() : undefined,
      items: cart,
      subtotal: totals.subtotal,
      discountPercent: input.discountPercent,
      discountAmount: totals.discountAmount,
      subtotalBeforeTax: tax.subtotalBeforeTax,
      taxRate,
      taxAmount: tax.taxAmount,
      total: tax.grandTotal,
      totalChickenUnits: totals.totalChickenUnits,
      paymentMethod: input.paymentMethod,
      paymentBank: input.paymentBank?.trim() || undefined,
      paymentReference: input.paymentReference?.trim() || undefined,
      cashReceived,
      changeGiven,
      promotionName: promoResult.promotionName,
      status: 'preparando',
    });

    // Stock + kardex (stock nunca baja de 0; el kardex registra lo vendido).
    // Las porciones (medio pollo, presa…) descuentan su fracción del producto principal.
    const reference = `${input.documentType === '02' ? 'NV' : 'FACT'} ${invoiceNumber}`;
    const movements = computeStockMovements(cart, products);
    order.stockMovements = movements;
    const kardex: KardexEntry[] = [];
    const updatedProducts = products.map((prod) => {
      const soldQty = movements.find((m) => m.productId === prod.id)?.quantity ?? 0;
      if (soldQty <= 0) return prod;
      const newStock = roundChickens(Math.max(0, prod.stock - soldQty));
      kardex.push({
        id: `kdx-${randomUUID()}`,
        createdAt: nowIso,
        productId: prod.id,
        productSku: prod.sku,
        productName: prod.name,
        type: 'venta',
        reference,
        qtyIn: 0,
        qtyOut: soldQty,
        previousStock: prod.stock,
        newStock,
        unitCost: prod.cost,
        note: `Venta ${order.customerName}`,
      });
      return { ...prod, stock: newStock };
    });
    putDoc(db, 'products', updatedProducts, productsDoc.rev);
    // El horno ya no se descuenta al vender: el stock del producto principal es la fuente de verdad.

    const changeSeq = nextCounter(db, 'change_seq');
    db.prepare(
      'INSERT INTO orders (id, folio, created_at, status, shift_id, json, change_seq) VALUES (?, ?, ?, ?, ?, ?, ?)',
    ).run(order.id, order.folio, order.createdAt, order.status, openShiftId(db), JSON.stringify(order), changeSeq);
    const insItem = db.prepare(
      'INSERT INTO order_items (order_id, product_id, quantity, unit_price, json) VALUES (?, ?, ?, ?, ?)',
    );
    for (const ci of cart) insItem.run(order.id, ci.productId, ci.quantity, ci.unitPrice, JSON.stringify(ci));
    const insKdx = db.prepare(
      'INSERT INTO kardex (product_id, type, quantity, reference, created_at, json, change_seq) VALUES (?, ?, ?, ?, ?, ?, ?)',
    );
    for (const k of kardex) {
      insKdx.run(k.productId, k.type, k.qtyOut, k.reference, k.createdAt, JSON.stringify(k), nextCounter(db, 'change_seq'));
    }

    return order;
  });
}

/* ---------------------------- createCreditNote ---------------------------- */

export function createCreditNote(db: DatabaseSync, rawInput: unknown, _user: SessionUser): CreditNote {
  const input = parseCreditNoteInput(rawInput);
  return inImmediateTx(db, () => {
    const row = db.prepare('SELECT json FROM orders WHERE id = ?').get(input.orderId) as { json: string } | undefined;
    if (!row) throw new OrderError(404, 'Venta no encontrada');
    const order = JSON.parse(row.json) as Order;
    if ((order.documentType ?? '01') !== '01') throw new OrderError(409, 'Sólo se emiten notas de crédito sobre facturas');
    if (isConsumidorFinalIdentification(order.customerIdentification)) {
      throw new OrderError(
        409,
        'El SRI no permite emitir Notas de Crédito a Consumidor Final (9999999999999).',
      );
    }
    if (order.status === 'cancelado') throw new OrderError(409, 'La venta está cancelada');
    const existing = db.prepare('SELECT 1 FROM credit_notes WHERE order_id = ? LIMIT 1').get(order.id);
    if (order.creditNoteId || existing) throw new OrderError(409, 'La venta ya tiene una nota de crédito');

    const config = loadConfig(db);

    let items: CartItem[];
    let subtotalBeforeTax: number;
    let taxAmount: number;
    let total: number;
    if (!input.items) {
      items = order.items;
      subtotalBeforeTax = order.subtotalBeforeTax;
      taxAmount = order.taxAmount;
      total = order.total;
    } else {
      items = input.items.map((req) => {
        const line = order.items.find((it) => it.cartItemId === req.cartItemId);
        if (!line) throw new OrderError(400, `Línea no pertenece a la venta: ${req.cartItemId}`);
        return { ...line, quantity: Math.min(line.quantity, req.quantity) };
      });
      const fullyCovered = order.items.every((line) =>
        items.some((it) => it.cartItemId === line.cartItemId && it.quantity >= line.quantity),
      );
      if (fullyCovered) {
        // Cubre toda la venta: mismas cifras que la factura, sin deriva de redondeo.
        items = order.items;
        subtotalBeforeTax = order.subtotalBeforeTax;
        taxAmount = order.taxAmount;
        total = order.total;
      } else {
        // Proporcional a las cifras guardadas de la venta (nunca a la config actual).
        const creditedGross = items.reduce((s, it) => s + it.unitPrice * it.quantity, 0);
        const ratio = order.subtotal > 0 ? Math.min(1, creditedGross / order.subtotal) : 0;
        total = Math.min(order.total, roundMoney(order.total * ratio));
        subtotalBeforeTax = Math.min(total, order.subtotalBeforeTax, roundMoney(order.subtotalBeforeTax * ratio));
        taxAmount = roundMoney(total - subtotalBeforeTax);
      }
    }

    const { est, pto, seq } = reserveSequential(db, config, '04');
    const nowIso = new Date().toISOString();
    const creditNoteNumber = formatSriDocumentNumber(est, pto, seq, '04');
    const nc: CreditNote = withoutUndefined({
      id: `nc-${Date.now()}-${randomUUID().slice(0, 8)}`,
      creditNoteNumber,
      accessKey: accessKeyFor(config, nowIso, creditNoteNumber, '04'),
      sriStatus: 'pendiente',
      createdAt: nowIso,
      affectedOrderId: order.id,
      affectedInvoiceNumber: order.invoiceNumber,
      affectedInvoiceDate: order.createdAt,
      customerIdentification: order.customerIdentification || '9999999999999',
      customerName: order.customerName || 'CONSUMIDOR FINAL',
      customerEmail: order.customerEmail,
      reason: input.reason,
      items,
      subtotalBeforeTax,
      taxRate: order.taxRate,
      taxAmount,
      total,
    });

    const ncSeq = nextCounter(db, 'change_seq');
    db.prepare(
      `INSERT INTO credit_notes (id, number, created_at, status, order_id, shift_id, json, change_seq)
       VALUES (?, ?, ?, ?, ?, NULL, ?, ?)`,
    ).run(nc.id, nc.creditNoteNumber, nc.createdAt, nc.sriStatus, order.id, JSON.stringify(nc), ncSeq);
    const insItem = db.prepare(
      'INSERT INTO credit_note_items (credit_note_id, product_id, quantity, unit_price, json) VALUES (?, ?, ?, ?, ?)',
    );
    for (const it of items) insItem.run(nc.id, it.productId, it.quantity, it.unitPrice, JSON.stringify(it));

    const updatedOrder: Order = { ...order, creditNoteId: nc.id, creditNoteNumber: nc.creditNoteNumber };
    db.prepare('UPDATE orders SET json = ?, change_seq = ? WHERE id = ?').run(
      JSON.stringify(updatedOrder),
      nextCounter(db, 'change_seq'),
      order.id,
    );
    return nc;
  });
}

/* --------------------------------- PATCH ---------------------------------- */

type FieldCheck = (v: unknown) => boolean;
const str: FieldCheck = (v) => typeof v === 'string';
const strArr: FieldCheck = (v) => Array.isArray(v) && v.every((x) => typeof x === 'string');
const sriStatus: FieldCheck = (v) => SRI_STATUSES.includes(v as SriStatus);

const ORDER_PATCH_FIELDS: Record<string, FieldCheck> = {
  status: (v) => ORDER_STATUSES.includes(v as OrderStatus),
  sriStatus,
  accessKey: str,
  sriAuthorizationNumber: str,
  sriAuthorizationDate: str,
  sriSignedXml: str,
  sriAuthorizedXml: str,
  sriErrorMessage: str,
  sriMessages: strArr,
  // Datos del comprador: solo mientras la factura no esté autorizada (corrección de devueltas SRI).
  customerIdentification: str,
  customerName: str,
  customerEmail: str,
};

const BUYER_FIELDS = ['customerIdentification', 'customerName', 'customerEmail'] as const;

const CREDIT_NOTE_PATCH_FIELDS: Record<string, FieldCheck> = {
  sriStatus,
  accessKey: str,
  authorizationNumber: str,
  authorizationDate: str,
  signedXml: str,
  authorizedXml: str,
  sriErrorMessage: str,
  sriMessages: strArr,
};

function parsePatch(raw: unknown, fields: Record<string, FieldCheck>): Record<string, unknown> {
  if (!isObj(raw)) throw new OrderError(400, 'Cuerpo inválido');
  const keys = Object.keys(raw);
  if (keys.length === 0) throw new OrderError(400, 'No hay campos para actualizar');
  for (const k of keys) {
    const check = Object.hasOwn(fields, k) ? fields[k] : undefined;
    if (!check) throw new OrderError(400, `Campo no editable: ${k}`);
    if (!check(raw[k])) throw new OrderError(400, `Valor inválido para ${k}`);
  }
  return raw;
}

/** Anulación: devuelve stock, pollos al horno y registra kardex 'devolucion' (dentro de la transacción). */
function restoreForCancel(db: DatabaseSync, order: Order, nowIso: string): void {
  const productsDoc = getDoc(db, 'products');
  const products: Product[] = Array.isArray(productsDoc.value) ? (productsDoc.value as Product[]) : [];
  const kardex: KardexEntry[] = [];
  let touched = false;
  // Ventas nuevas guardan lo que descontaron; las anteriores descontaban por producto y del horno.
  const legacy = !Array.isArray(order.stockMovements);
  const movements = legacy
    ? order.items.map((i) => ({ productId: i.productId, quantity: i.quantity }))
    : order.stockMovements!;
  const updated = products.map((prod) => {
    const qty = roundChickens(movements.filter((m) => m.productId === prod.id).reduce((s, m) => s + m.quantity, 0));
    if (qty <= 0) return prod;
    touched = true;
    const restored = roundChickens(prod.stock + qty);
    kardex.push({
      id: `kdx-void-${randomUUID()}`,
      createdAt: nowIso,
      productId: prod.id,
      productSku: prod.sku,
      productName: prod.name,
      type: 'devolucion',
      reference: `ANUL ${order.invoiceNumber}`,
      qtyIn: qty,
      qtyOut: 0,
      previousStock: prod.stock,
      newStock: restored,
      unitCost: prod.cost,
      note: 'Anulación de factura',
    });
    return { ...prod, stock: restored };
  });
  if (touched) putDoc(db, 'products', updated, productsDoc.rev);

  const chickens = legacy ? Number(order.totalChickenUnits) || 0 : 0;
  if (chickens > 0) {
    const ovenDoc = getDoc(db, 'oven');
    const ovenPrev: OvenDoc = isObj(ovenDoc.value)
      ? (ovenDoc.value as OvenDoc)
      : { ovenAvailable: 0, ovenCookedToday: 0, ovenBatches: [] };
    const ovenAvailable = roundChickens((Number(ovenPrev.ovenAvailable) || 0) + chickens);
    putDoc(db, 'oven', { ...ovenPrev, ovenAvailable }, ovenDoc.rev);
  }

  const ins = db.prepare(
    'INSERT INTO kardex (product_id, type, quantity, reference, created_at, json, change_seq) VALUES (?, ?, ?, ?, ?, ?, ?)',
  );
  for (const k of kardex) {
    ins.run(k.productId, k.type, k.qtyIn, k.reference, k.createdAt, JSON.stringify(k), nextCounter(db, 'change_seq'));
  }
}

/**
 * Actualiza estado y/o resultado SRI de una venta. `onlyStatus` (rol Cocina) limita a `status`,
 * más `sriStatus: 'anulada'` cuando se anula. Al pasar a 'cancelado' por primera vez se devuelven
 * stock, horno y kardex en la misma transacción; anular de nuevo no repite la devolución.
 */
export function patchOrder(db: DatabaseSync, id: string, raw: unknown, onlyStatus = false): Order {
  const changes = dropEmptyXml(parsePatch(raw, ORDER_PATCH_FIELDS), ORDER_XML_FIELDS);
  if (onlyStatus) {
    const allowed = Object.keys(changes).every(
      (k) => k === 'status' || (k === 'sriStatus' && changes.sriStatus === 'anulada' && changes.status === 'cancelado'),
    );
    if (!allowed) throw new OrderError(403, 'Permiso denegado');
  }
  return inImmediateTx(db, () => {
    const row = db.prepare('SELECT json FROM orders WHERE id = ?').get(id) as { json: string } | undefined;
    if (!row) throw new OrderError(404, 'Venta no encontrada');
    const current = JSON.parse(row.json) as Order;
    // Anular es definitivo: reactivar devolvería el stock dos veces al anular de nuevo.
    if (current.status === 'cancelado' && changes.status !== undefined && changes.status !== 'cancelado') {
      throw new OrderError(409, 'La venta está anulada: no se puede cambiar su estado');
    }
    if (BUYER_FIELDS.some((k) => k in changes) && current.sriStatus === 'autorizada') {
      throw new OrderError(409, 'La factura ya está autorizada por el SRI: no se pueden cambiar los datos del comprador');
    }
    if (
      changes.status === 'cancelado' &&
      current.status !== 'cancelado' &&
      (current.documentType ?? '01') === '01' &&
      current.sriStatus === 'autorizada'
    ) {
      if (isConsumidorFinalIdentification(current.customerIdentification)) {
        throw new OrderError(
          409,
          'Por normativa del SRI, una Factura autorizada a Consumidor Final no se puede anular.',
        );
      }
      if (!current.creditNoteId) {
        throw new OrderError(
          409,
          'Una Factura autorizada por el SRI solo se puede anular emitiendo una Nota de Crédito electrónica (04).',
        );
      }
    }
    const order = { ...current, ...changes } as Order;
    if (changes.status === 'cancelado' && current.status !== 'cancelado') {
      order.sriStatus = 'anulada';
      restoreForCancel(db, current, new Date().toISOString());
    }
    db.prepare('UPDATE orders SET json = ?, status = ?, change_seq = ? WHERE id = ?').run(
      JSON.stringify(order),
      order.status,
      nextCounter(db, 'change_seq'),
      id,
    );
    return order;
  });
}

export function patchCreditNote(db: DatabaseSync, id: string, raw: unknown): CreditNote {
  const changes = dropEmptyXml(parsePatch(raw, CREDIT_NOTE_PATCH_FIELDS), CREDIT_NOTE_XML_FIELDS);
  return inImmediateTx(db, () => {
    const row = db.prepare('SELECT json FROM credit_notes WHERE id = ?').get(id) as { json: string } | undefined;
    if (!row) throw new OrderError(404, 'Nota de crédito no encontrada');
    const prevNc = JSON.parse(row.json) as CreditNote;
    const nc = { ...prevNc, ...changes } as CreditNote;
    db.prepare('UPDATE credit_notes SET json = ?, status = ?, change_seq = ? WHERE id = ?').run(
      JSON.stringify(nc),
      nc.sriStatus,
      nextCounter(db, 'change_seq'),
      id,
    );
    if (nc.sriStatus === 'autorizada' && prevNc.sriStatus !== 'autorizada') {
      const ordRow = db
        .prepare('SELECT json FROM orders WHERE id = ?')
        .get(nc.affectedOrderId) as { json: string } | undefined;
      if (ordRow) {
        const order = JSON.parse(ordRow.json) as Order;
        if (order.status !== 'cancelado' && nc.total >= order.total - 0.01) {
          const updatedOrder: Order = {
            ...order,
            status: 'cancelado',
            sriStatus: 'anulada',
          };
          restoreForCancel(db, order, new Date().toISOString());
          db.prepare('UPDATE orders SET json = ?, status = ?, change_seq = ? WHERE id = ?').run(
            JSON.stringify(updatedOrder),
            updatedOrder.status,
            nextCounter(db, 'change_seq'),
            order.id,
          );
        }
      }
    }
    return nc;
  });
}

/* ---------------------------------- GET ----------------------------------- */

/** Venta completa (incluido el XML SRI) o null. */
export function getOrder(db: DatabaseSync, id: string): Order | null {
  const row = db.prepare('SELECT json FROM orders WHERE id = ?').get(id) as { json: string } | undefined;
  return row ? (JSON.parse(row.json) as Order) : null;
}

/** Nota de crédito completa (incluido el XML SRI) o null. */
export function getCreditNote(db: DatabaseSync, id: string): CreditNote | null {
  const row = db.prepare('SELECT json FROM credit_notes WHERE id = ?').get(id) as { json: string } | undefined;
  return row ? (JSON.parse(row.json) as CreditNote) : null;
}

/** Ventas con createdAt en [from, to] (ISO, ambos opcionales), más recientes primero; sin XML SRI. */
export function listOrders(db: DatabaseSync, from?: string, to?: string): Order[] {
  const rows = db
    .prepare(
      `SELECT json FROM orders
        WHERE (? IS NULL OR created_at >= ?) AND (? IS NULL OR created_at <= ?)
        ORDER BY created_at DESC, folio DESC`,
    )
    .all(from ?? null, from ?? null, to ?? null, to ?? null) as { json: string }[];
  return rows.map((r) => withoutOrderXml(JSON.parse(r.json) as Order));
}
