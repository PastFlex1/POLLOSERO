import assert from 'node:assert/strict';
import test from 'node:test';
import { createInitialPosState } from '../data/seedData';
import type { Purchase } from '../types/pos';
import { buildPurchaseRidePdfDoc } from './purchaseRidePdfGenerator';

test('buildPurchaseRidePdfDoc generates a valid A4 RIDE PDF for mixed IVA purchase', () => {
  const state = createInitialPosState();
  const supplier = state.suppliers[0];
  const purchase: Purchase = {
    id: 'pur-test-001',
    invoiceNumber: '001-002-000048392',
    supplierId: supplier?.id || 'sup-1',
    supplierName: supplier?.name || 'Avícola Santa Clara S.A.',
    createdAt: '2026-12-21T11:20:00.000Z',
    paymentMethod: 'transferencia',
    items: [
      {
        productId: 'prod-1',
        productName: 'Pollos enteros',
        sku: '118',
        quantity: 10,
        unitCost: 8.1,
        subtotal: 81,
        taxRate: 0,
      },
      {
        productId: 'prod-2',
        productName: 'Aceite vegetal',
        sku: '120',
        quantity: 2,
        unitCost: 10,
        subtotal: 20,
        taxRate: 15,
      },
    ],
    subtotal: 101,
    taxAmount: 3,
    total: 104,
    notes: 'Entrega bodega principal',
    status: 'registrada',
  };

  const doc = buildPurchaseRidePdfDoc(purchase, supplier, state.config);
  const bytes = doc.output('arraybuffer');
  const header = new TextDecoder().decode(new Uint8Array(bytes).slice(0, 5));
  assert.equal(header, '%PDF-');
  assert.ok(bytes.byteLength > 1500);
});
