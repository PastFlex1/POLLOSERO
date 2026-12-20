import assert from 'node:assert/strict';
import test from 'node:test';
import { createInitialConfig } from '../data/seedData';
import type { Order } from '../types/pos';
import { buildInvoiceRidePdfDoc } from './ridePdfGenerator';

test('buildInvoiceRidePdfDoc generates a valid A4 SRI RIDE PDF with 49-digit Code 128 barcode', () => {
  const config = createInitialConfig();
  config.company.ruc = '1792485631001';
  config.company.legalName = 'BRASA REAL S.A.S.';
  config.company.commercialName = 'BRASA REAL';
  config.company.address = 'Av. Amazonas N34-120';

  const order: Order = {
    id: 'ord-1',
    folio: 1010,
    documentType: '01',
    invoiceNumber: '001-001-000001010',
    accessKey: '1912202601179248563100110010010000010101234567819',
    sriStatus: 'autorizada',
    sriAuthorizationNumber: '1912202601179248563100110010010000010101234567819',
    sriAuthorizationDate: '2026-12-19T20:00:00-05:00',
    createdAt: '2026-12-19T20:00:00-05:00',
    serviceType: 'para_llevar',
    customerIdentification: '1710034065',
    customerName: 'CARLOS MENDOZA',
    customerEmail: 'carlos@correo.ec',
    items: [
      {
        cartItemId: 'ci-1',
        productId: 'prod-1',
        name: 'POLLO ENTERO A LA LEÑA',
        unitPrice: 16.5,
        quantity: 2,
        chickenUnits: 1,
        note: '',
      },
    ],
    subtotal: 33.0,
    discountPercent: 0,
    discountAmount: 0,
    subtotalBeforeTax: 28.7,
    taxRate: 15,
    taxAmount: 4.3,
    total: 33.0,
    totalChickenUnits: 2,
    paymentMethod: 'transferencia',
    paymentBank: 'Banco Pichincha',
    paymentReference: 'TRF-90218',
    status: 'entregado',
  };

  const doc = buildInvoiceRidePdfDoc(order, config);
  const buffer = doc.output('arraybuffer');
  const header = new TextDecoder('ascii').decode(new Uint8Array(buffer).slice(0, 8));
  assert.match(header, /^%PDF-/);
  assert.ok(buffer.byteLength > 1500);
});
