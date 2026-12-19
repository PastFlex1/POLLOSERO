import assert from 'node:assert/strict';
import test from 'node:test';
import { createInitialPosState } from '../data/seedData';
import type { CashShift, CreditNote, KardexEntry, Order, PosState, ShiftClosure } from '../types/pos';
import {
  diffCreditNotePatches,
  diffDocFields,
  diffOrderPatches,
  emptyRevs,
  mergeSync,
  newKardexEntries,
  withDoc,
} from './stateSync';

const base = (): PosState => ({ ...createInitialPosState(), orders: [], creditNotes: [], kardex: [], shiftClosures: [] });

const order = (id: string, folio: number, over: Partial<Order> = {}): Order =>
  ({
    id,
    folio,
    documentType: '01',
    invoiceNumber: `001-001-${String(folio).padStart(9, '0')}`,
    accessKey: 'k',
    sriStatus: 'pendiente',
    createdAt: '2026-12-19T10:00:00.000Z',
    serviceType: 'para_llevar',
    customerName: 'CF',
    customerIdentification: '9999999999999',
    items: [],
    subtotal: 1,
    discountPercent: 0,
    discountAmount: 0,
    subtotalBeforeTax: 1,
    taxRate: 0,
    taxAmount: 0,
    total: 1,
    totalChickenUnits: 0,
    paymentMethod: 'efectivo',
    status: 'preparando',
    ...over,
  }) as Order;

const kdx = (id: string): KardexEntry => ({
  id,
  createdAt: '2026-12-19T10:00:00.000Z',
  productId: 'p',
  productSku: 's',
  productName: 'n',
  type: 'compra',
  reference: 'r',
  qtyIn: 1,
  qtyOut: 0,
  previousStock: 0,
  newStock: 1,
  unitCost: 1,
  note: '',
});

/* ------------------------------ diffDocFields ----------------------------- */

test('diffDocFields: sin cambios devuelve vacío', () => {
  const s = base();
  assert.deepEqual(diffDocFields(s, s), []);
  assert.deepEqual(diffDocFields(s, { ...s }), []);
});

test('diffDocFields detecta cada documento cambiado y no confunde ventas con documentos', () => {
  const s = base();
  const next: PosState = {
    ...s,
    products: s.products.map((p, i) => (i === 0 ? { ...p, price: p.price + 1 } : p)),
    customers: [...s.customers, { ...s.customers[0], id: 'nuevo' }],
    orders: [order('o1', 1)],
    kardex: [kdx('k1')],
  };
  assert.deepEqual(diffDocFields(s, next), ['products', 'customers']);
});

test('diffDocFields: un arreglo nuevo con el mismo contenido no es un cambio', () => {
  const s = base();
  const next = { ...s, products: s.products.map((p) => ({ ...p })), categories: [...s.categories] };
  assert.deepEqual(diffDocFields(s, next), []);
});

test('diffDocFields: horno por cualquiera de sus tres campos; config y heldTickets', () => {
  const s = base();
  assert.deepEqual(diffDocFields(s, { ...s, ovenAvailable: s.ovenAvailable + 1 }), ['oven']);
  assert.deepEqual(diffDocFields(s, { ...s, ovenCookedToday: s.ovenCookedToday + 1 }), ['oven']);
  assert.deepEqual(diffDocFields(s, { ...s, ovenBatches: [] , ovenAvailable: s.ovenAvailable + 2 }), ['oven']);
  assert.deepEqual(
    diffDocFields(s, { ...s, config: { ...s.config, register: { ...s.config.register, registerName: 'X' } } }),
    ['config'],
  );
  assert.deepEqual(diffDocFields(s, { ...s, heldTickets: [{ id: 'h' } as any] }), ['heldTickets']);
});

test('withDoc reemplaza un documento (horno reparte sus tres campos)', () => {
  const s = base();
  const o = withDoc(s, 'oven', { ovenAvailable: 9, ovenCookedToday: 3, ovenBatches: [] });
  assert.equal(o.ovenAvailable, 9);
  assert.equal(o.ovenCookedToday, 3);
  assert.deepEqual(o.ovenBatches, []);
  assert.deepEqual(withDoc(s, 'customers', []).customers, []);
  assert.equal(withDoc(s, 'customers', null), s);
});

/* ------------------------------ patches y kardex -------------------------- */

test('diffOrderPatches envía solo campos permitidos que cambiaron', () => {
  const prev = [order('o1', 1, { sriErrorMessage: 'falló' }), order('o2', 2)];
  const next = [
    order('o1', 1, {
      status: 'cancelado',
      sriStatus: 'anulada',
      total: 999, // no editable
      sriErrorMessage: undefined,
      sriMessages: ['m'],
    }),
    prev[1],
    order('o3', 3),
  ];
  assert.deepEqual(diffOrderPatches(prev, next), [
    { id: 'o1', patch: { status: 'cancelado', sriStatus: 'anulada', sriErrorMessage: '', sriMessages: ['m'] } },
  ]);
});

test('diffOrderPatches incluye los datos del comprador corregidos (reintento SRI)', () => {
  const prev = [order('o1', 1, { sriStatus: 'devuelta' })];
  const next = [
    order('o1', 1, {
      sriStatus: 'pendiente',
      customerIdentification: '0912345678',
      customerName: 'JUAN',
      customerEmail: 'j@x.ec',
    }),
  ];
  assert.deepEqual(diffOrderPatches(prev, next), [
    {
      id: 'o1',
      patch: { sriStatus: 'pendiente', customerIdentification: '0912345678', customerName: 'JUAN', customerEmail: 'j@x.ec' },
    },
  ]);
});

test('diffCreditNotePatches envía el resultado SRI', () => {
  const nc = { id: 'n1', sriStatus: 'pendiente', accessKey: 'a', reason: 'r' } as unknown as CreditNote;
  const next = { ...nc, sriStatus: 'autorizada', authorizationNumber: '123', reason: 'otro' } as CreditNote;
  assert.deepEqual(diffCreditNotePatches([nc], [next]), [
    { id: 'n1', patch: { sriStatus: 'autorizada', authorizationNumber: '123' } },
  ]);
});

test('newKardexEntries devuelve solo los ids nuevos', () => {
  const prev = [kdx('a')];
  assert.deepEqual(newKardexEntries(prev, [kdx('b'), kdx('c'), kdx('a')]).map((k) => k.id), ['b', 'c']);
  assert.deepEqual(newKardexEntries(prev, prev), []);
});

/* -------------------------------- mergeSync ------------------------------- */

const emptyPayload = { cursor: 10, docs: {}, orders: [], creditNotes: [], shifts: [], shiftClosures: [], kardex: [] };

test('mergeSync: documentos reemplazan el campo completo y actualizan la rev', () => {
  const s = base();
  const revs = emptyRevs();
  const out = mergeSync(s, revs, {
    ...emptyPayload,
    docs: {
      customers: { rev: 4, value: [] },
      oven: { rev: 2, value: { ovenAvailable: 7, ovenCookedToday: 1, ovenBatches: [] } },
    },
  });
  assert.deepEqual(out.state.customers, []);
  assert.equal(out.state.ovenAvailable, 7);
  assert.equal(out.revs.customers, 4);
  assert.equal(out.revs.oven, 2);
  assert.equal(out.revs.products, 0);
  assert.equal(out.cursor, 10);
  assert.equal(revs.customers, 0, 'no muta las revs de entrada');
});

test('mergeSync: ventas por id (reemplaza y agrega), orden por folio descendente', () => {
  const s = { ...base(), orders: [order('o2', 2), order('o1', 1)] };
  const out = mergeSync(s, emptyRevs(), {
    ...emptyPayload,
    orders: [order('o1', 1, { status: 'listo' }), order('o3', 3)],
  });
  assert.deepEqual(out.state.orders.map((o) => [o.id, o.status]), [
    ['o3', 'preparando'],
    ['o2', 'preparando'],
    ['o1', 'listo'],
  ]);
});

test('mergeSync: notas de crédito, kardex y cierres por id sin duplicar', () => {
  const nc = (id: string, createdAt: string) => ({ id, createdAt, sriStatus: 'pendiente' }) as unknown as CreditNote;
  const s = { ...base(), creditNotes: [nc('n1', '2026-12-19T09:00:00Z')], kardex: [kdx('a')], shiftClosures: [{ id: 'c1' } as ShiftClosure] };
  const out = mergeSync(s, emptyRevs(), {
    ...emptyPayload,
    creditNotes: [{ ...nc('n1', '2026-12-19T09:00:00Z'), sriStatus: 'autorizada' } as CreditNote, nc('n2', '2026-12-19T11:00:00Z')],
    kardex: [kdx('a'), kdx('b')],
    shiftClosures: [{ id: 'c2' } as ShiftClosure],
  });
  assert.deepEqual(out.state.creditNotes.map((n) => [n.id, n.sriStatus]), [['n2', 'pendiente'], ['n1', 'autorizada']]);
  assert.deepEqual(out.state.kardex.map((k) => k.id), ['b', 'a']);
  assert.deepEqual(out.state.shiftClosures.map((c) => c.id), ['c2', 'c1']);
});

test('mergeSync: turno abierto pasa a currentShift; al cerrarse, registerOpen = false', () => {
  const open: CashShift = {
    id: 's1',
    shiftNumber: 'T-001',
    status: 'open',
    openedAt: '2026-12-19T08:00:00Z',
    openedBy: 'Caja',
    openingCash: 20,
    movements: [{ id: 'm1', createdAt: '2026-12-19T08:00:00Z', type: 'apertura', amount: 20, reason: '', userName: 'Caja' }],
  };
  const s = { ...base(), registerOpen: false, currentShift: undefined };
  const a = mergeSync(s, emptyRevs(), { ...emptyPayload, shifts: [open] });
  assert.equal(a.state.registerOpen, true);
  assert.equal(a.state.currentShift?.id, 's1');
  assert.equal(a.state.openingFloat, 20);
  assert.equal(a.state.registerOpenedAt, open.openedAt);
  assert.deepEqual(a.state.cashMovements, open.movements);

  const closed = { ...open, status: 'closed' as const, closedAt: '2026-12-19T18:00:00Z' };
  const b = mergeSync(a.state, a.revs, { ...emptyPayload, shifts: [closed] });
  assert.equal(b.state.registerOpen, false);
  assert.equal(b.state.currentShift?.status, 'closed');

  // Un turno viejo cerrado no reemplaza al abierto actual.
  const other = { ...closed, id: 's0' };
  const c = mergeSync(a.state, a.revs, { ...emptyPayload, shifts: [other] });
  assert.equal(c.state.currentShift?.id, 's1');
  assert.equal(c.state.registerOpen, true);
});

test('mergeSync sin cambios conserva la misma referencia de estado', () => {
  const s = base();
  const out = mergeSync(s, emptyRevs(), emptyPayload);
  assert.equal(out.state, s);
});

test('diff de ventas/notas nunca envía el XML SRI ausente en la copia local (no lo borra en el servidor)', () => {
  const prev = [order('o1', 1, { sriSignedXml: '<f/>', sriAuthorizedXml: '<a/>' })];
  const next = [order('o1', 1, { sriStatus: 'devuelta', sriSignedXml: undefined, sriAuthorizedXml: undefined })];
  const patches = diffOrderPatches(prev, next);
  assert.equal(patches.length, 1);
  assert.ok(!('sriSignedXml' in patches[0].patch) && !('sriAuthorizedXml' in patches[0].patch));
  // XML nuevo sí se envía.
  assert.deepEqual(diffOrderPatches([order('o1', 1)], [order('o1', 1, { sriSignedXml: '<f/>' })]), [
    { id: 'o1', patch: { sriSignedXml: '<f/>' } },
  ]);
  const nc = { id: 'n1', sriStatus: 'pendiente', signedXml: '<f/>', authorizedXml: '<a/>' } as unknown as CreditNote;
  const ncNext = { ...nc, sriStatus: 'autorizada', signedXml: undefined, authorizedXml: '' } as unknown as CreditNote;
  assert.deepEqual(diffCreditNotePatches([nc], [ncNext]), [{ id: 'n1', patch: { sriStatus: 'autorizada' } }]);
});
