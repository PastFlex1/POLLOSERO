import assert from 'node:assert/strict';
import test from 'node:test';
import { CashShift, Order, Purchase } from '../types/pos';
import {
  CASH_BILLS,
  CASH_COINS,
  computeShiftSummary,
  denomKey,
  isShiftFromPreviousDay,
  isWithinShift,
  shouldRemindCloseCashShift,
  totalFromDenominations,
} from './cashShift';

test('USD Ecuador denominations compute total accurately without $1 bill/coin collision', () => {
  assert.equal(denomKey('1', 'bill'), '1');
  assert.equal(denomKey('1', 'coin'), 'c1');
  assert.deepEqual(CASH_BILLS, ['100', '50', '20', '10', '5', '1']);
  assert.deepEqual(CASH_COINS, ['1', '0.50', '0.25', '0.10', '0.05', '0.01']);

  const total = totalFromDenominations({
    '20': 2, // 40
    '5': 1, // 5
    '1': 3, // 3 (billetes)
    c1: 4, // 4 (monedas $1)
    '0.25': 3, // 0.75
    '0.01': 5, // 0.05
  });
  assert.equal(total, 52.8);
});

test('isWithinShift and isShiftFromPreviousDay respect shift boundaries', () => {
  const shift: CashShift = {
    id: 's-1',
    shiftNumber: 'T-001',
    status: 'open',
    openedAt: '2026-12-17T08:00:00.000Z',
    openedBy: 'Juan',
    openingCash: 100,
    movements: [],
    closedAt: '2026-12-17T20:00:00.000Z',
  };

  assert.equal(isWithinShift('2026-12-17T07:59:59.000Z', shift), false);
  assert.equal(isWithinShift('2026-12-17T12:00:00.000Z', shift), true);
  assert.equal(isWithinShift('2026-12-17T20:01:00.000Z', shift), false);

  const yesterdayShift: CashShift = {
    ...shift,
    openedAt: '2026-12-10T08:00:00.000Z',
    closedAt: undefined,
  };
  assert.equal(isShiftFromPreviousDay(yesterdayShift), true);
});

test('shouldRemindCloseCashShift detects previous day, long shift, and closing hour', () => {
  const openTodayMorning: CashShift = {
    id: 's-today',
    shiftNumber: 'T-010',
    status: 'open',
    openedAt: new Date(2026, 11, 22, 8, 0, 0).toISOString(),
    openedBy: 'Cajero',
    openingCash: 100,
    movements: [],
  };

  assert.equal(
    shouldRemindCloseCashShift(
      openTodayMorning,
      { cashReminderEnabled: true, cashReminderHour: '21:00' },
      new Date(2026, 11, 22, 15, 0, 0)
    ).remind,
    false
  );

  assert.equal(
    shouldRemindCloseCashShift(
      openTodayMorning,
      { cashReminderEnabled: true, cashReminderHour: '21:00' },
      new Date(2026, 11, 22, 21, 5, 0)
    ).reason,
    'closing_hour'
  );

  assert.equal(
    shouldRemindCloseCashShift(
      openTodayMorning,
      { cashReminderEnabled: true, cashReminderHour: '23:30' },
      new Date(2026, 11, 22, 20, 30, 0)
    ).reason,
    'long_shift'
  );

  assert.equal(
    shouldRemindCloseCashShift(
      openTodayMorning,
      { cashReminderEnabled: true, cashReminderHour: '21:00' },
      new Date(2026, 11, 23, 9, 0, 0)
    ).reason,
    'previous_day'
  );

  assert.equal(
    shouldRemindCloseCashShift(
      { ...openTodayMorning, status: 'closed' },
      { cashReminderEnabled: true, cashReminderHour: '21:00' },
      new Date(2026, 11, 22, 22, 0, 0)
    ).remind,
    false
  );
});

test('computeShiftSummary reconciles cash, transfers, cards, purchases, refunds, and bank deposits within shift', () => {
  const shift: CashShift = {
    id: 's-2',
    shiftNumber: 'T-002',
    status: 'closed',
    openedAt: '2026-12-17T08:00:00.000Z',
    closedAt: '2026-12-17T22:00:00.000Z',
    openedBy: 'Andrea',
    openingCash: 150,
    movements: [
      {
        id: 'm1',
        createdAt: '2026-12-17T08:00:00.000Z',
        type: 'apertura',
        amount: 150,
        reason: 'Apertura',
        userName: 'Andrea',
      },
      {
        id: 'm2',
        createdAt: '2026-12-17T11:00:00.000Z',
        type: 'ingreso',
        amount: 20,
        reason: 'Cambio extra',
        userName: 'Andrea',
      },
      {
        id: 'm3',
        createdAt: '2026-12-17T14:00:00.000Z',
        type: 'retiro',
        amount: 15,
        reason: 'Compra carbón',
        userName: 'Andrea',
      },
      {
        id: 'm4',
        createdAt: '2026-12-17T18:00:00.000Z',
        type: 'deposito_banco',
        amount: 50,
        reason: 'Depósito Banco Pichincha',
        userName: 'Andrea',
      },
    ],
  };

  const makeOrder = (partial: Partial<Order>): Order => ({
    id: 'o',
    folio: 1,
    invoiceNumber: '001-001-000000001',
    accessKey: '0',
    sriStatus: 'autorizada',
    createdAt: '2026-12-17T10:00:00.000Z',
    serviceType: 'para_llevar',
    customerName: 'Cliente',
    items: [],
    subtotal: 0,
    discountPercent: 0,
    discountAmount: 0,
    subtotalBeforeTax: 0,
    taxRate: 15,
    taxAmount: 0,
    total: 0,
    totalChickenUnits: 1,
    paymentMethod: 'efectivo',
    status: 'entregado',
    ...partial,
  });

  const orders: Order[] = [
    // Outside shift (must be ignored)
    makeOrder({ id: 'o-old', createdAt: '2026-12-17T07:00:00.000Z', total: 999 }),
    // Cash sale inside shift
    makeOrder({ id: 'o-cash', total: 60, totalChickenUnits: 2, paymentMethod: 'efectivo' }),
    // Transfer sale
    makeOrder({ id: 'o-tr', total: 35, totalChickenUnits: 1, paymentMethod: 'transferencia' }),
    // Card sale
    makeOrder({ id: 'o-card', total: 25, totalChickenUnits: 0.5, paymentMethod: 'tarjeta' }),
    // Cancelled cash sale inside shift (adds 10 to cashSales and 10 to cashRefunds => net 0)
    makeOrder({
      id: 'o-void',
      total: 10,
      totalChickenUnits: 0.5,
      paymentMethod: 'efectivo',
      status: 'cancelado',
    }),
  ];

  const purchases: Purchase[] = [
    {
      id: 'p-cash',
      invoiceNumber: '001-001-00001',
      supplierId: 'sup-1',
      supplierName: 'Avícola',
      createdAt: '2026-12-17T12:00:00.000Z',
      paymentMethod: 'efectivo',
      items: [],
      subtotal: 10,
      taxAmount: 0,
      total: 10,
      notes: '',
      status: 'registrada',
    },
    {
      id: 'p-transfer',
      invoiceNumber: '001-001-00002',
      supplierId: 'sup-2',
      supplierName: 'Bebidas',
      createdAt: '2026-12-17T13:00:00.000Z',
      paymentMethod: 'transferencia',
      items: [],
      subtotal: 40,
      taxAmount: 0,
      total: 40,
      notes: '',
      status: 'registrada',
    },
    {
      id: 'p-external-cash',
      invoiceNumber: '001-001-00003',
      supplierId: 'sup-2',
      supplierName: 'Avícola Externa',
      createdAt: '2026-12-17T13:30:00.000Z',
      paymentMethod: 'efectivo',
      excludeFromCashRegister: true,
      items: [],
      subtotal: 200,
      taxAmount: 0,
      total: 200,
      notes: '',
      status: 'registrada',
    },
  ];

  const { summary, transactions } = computeShiftSummary(shift, orders, purchases);

  assert.equal(summary.invoicesCount, 3);
  assert.equal(summary.cancelledCount, 1);
  assert.equal(summary.chickensSold, 3.5);
  assert.equal(summary.grossSales, 120);
  assert.equal(summary.cashSales, 70); // 60 + 10 (cancelled cash sale)
  assert.equal(summary.cashRefunds, 10);
  assert.equal(summary.cashPurchases, 10);
  assert.equal(summary.manualIn, 20);
  assert.equal(summary.manualOut, 15);
  assert.equal(summary.bankDeposits, 50);
  // expectedCash = 150 + 70 + 20 - 10 - 10 - 15 - 50 = 155
  assert.equal(summary.expectedCash, 155);
  assert.equal(summary.expectedTransfer, 35);
  assert.equal(summary.expectedCard, 25);
  assert.equal(summary.expectedTotal, 215);
  assert.equal(transactions.length, 9);
});
