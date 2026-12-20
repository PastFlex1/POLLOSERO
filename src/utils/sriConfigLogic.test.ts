import assert from 'node:assert/strict';
import test from 'node:test';
import { createInitialConfig } from '../data/seedData';
import {
  computeSignatureStatus,
  formatSriDocumentNumber,
  getLastEmittedSequential,
  getNextSequential,
  getSequentialDigits,
  getTaxRegimeLabel,
  normalizeSeriesPart,
  normalizeTaxRegime,
  reserveNextSequential,
  runSriReadinessCheck,
  setSequentialForDoc,
  SRI_DOCUMENT_TYPES,
  SRI_REGIME_OPTIONS,
  validateEcuadorianId,
} from './sriConfigLogic';

test('validateEcuadorianId validates consumidor final, cedula modulo 10, and RUCs modulo 11', () => {
  assert.deepEqual(validateEcuadorianId('9999999999999'), {
    valid: true,
    type: 'consumidor_final',
  });

  // Valid Ecuadorian Cedula (1710034065)
  assert.deepEqual(validateEcuadorianId('1710034065'), {
    valid: true,
    type: 'cedula',
  });

  // Invalid Cedula check digit
  assert.equal(validateEcuadorianId('1710034066').valid, false);

  // Valid RUC Persona Natural (1710034065001)
  assert.deepEqual(validateEcuadorianId('1710034065001'), {
    valid: true,
    type: 'ruc_natural',
  });

  // Valid RUC Sociedad Privada (1791251237001 -> check digit: 1*4+7*3+9*2+1*7+2*6+5*5+1*4+2*3+3*2 = 4+21+18+7+12+25+4+6+6 = 103; 103%11=4; 11-4=7 -> 10th digit is 7)
  assert.deepEqual(validateEcuadorianId('1791251237001'), {
    valid: true,
    type: 'ruc_privado',
  });

  // Valid RUC Publico (1760001550001 -> 1*3+7*2+6*7+0+0+0+1*3+5*2 = 3+14+42+0+0+0+3+10 = 72; 72%11=6; 11-6=5 -> 9th digit is 5)
  assert.deepEqual(validateEcuadorianId('1760001550001'), {
    valid: true,
    type: 'ruc_publico',
  });

  // Invalid province code & invalid length
  assert.equal(validateEcuadorianId('9910034065').valid, false);
  assert.equal(validateEcuadorianId('12345').valid, false);
});

test('SRI tax regimes normalize legacy labels and support all 14 regimes', () => {
  assert.equal(SRI_REGIME_OPTIONS.length, 14);
  assert.equal(normalizeTaxRegime('RIMPE Emprendedor'), 'RIMPE_EMPRENDEDOR');
  assert.equal(normalizeTaxRegime('RIMPE Negocio Popular'), 'RIMPE_NEGOCIO_POPULAR');
  assert.equal(normalizeTaxRegime('Régimen General'), 'GENERAL');
  assert.equal(normalizeTaxRegime('ARTESANO_CALIFICADO'), 'ARTESANO_CALIFICADO');
  assert.equal(getTaxRegimeLabel('OTRO', 'Régimen Especial Turismo'), 'Régimen Especial Turismo');
});

test('SRI sequentials cover 01..07, reserve atomically without duplicates, and sync 01/04', () => {
  assert.equal(SRI_DOCUMENT_TYPES.length, 7);
  assert.equal(normalizeSeriesPart('1', '001'), '001');
  assert.equal(normalizeSeriesPart('12', '001'), '012');

  const config = createInitialConfig();
  let ep = config.emissionPoints[0];

  assert.equal(getLastEmittedSequential(ep, '01'), 1004);
  assert.equal(getNextSequential(ep, '01'), 1005);

  // Reserve taking higher of stored (1004) and lastKnownInOrders (1010)
  const reserved = reserveNextSequential(ep, '01', 1010);
  assert.equal(reserved.sequentialNumber, 1011);
  assert.equal(reserved.formattedSeq, '000001011');
  assert.equal(reserved.updatedPoint.nextInvoiceSeq, 1012);

  // Setting doc 04 syncs nextCreditNoteSeq
  ep = setSequentialForDoc(reserved.updatedPoint, '04', 25);
  assert.equal(getNextSequential(ep, '04'), 25);
  assert.equal(ep.nextCreditNoteSeq, 25);
  assert.equal(getLastEmittedSequential(ep, '04'), 24);

  // Nota de Venta (02) formats as est-pto-0000001 (7 digits)
  assert.equal(getSequentialDigits('02'), 7);
  assert.equal(getSequentialDigits('01'), 9);
  assert.equal(formatSriDocumentNumber('001', '002', 1, '02'), '001-002-0000001');
  assert.equal(formatSriDocumentNumber('001', '002', 1, '01'), '001-002-000000001');

  const nvReserved = reserveNextSequential(ep, '02', 0);
  assert.equal(nvReserved.formattedSeq, '0000001');
  assert.equal(
    formatSriDocumentNumber('001', '002', nvReserved.sequentialNumber, '02'),
    '001-002-0000001'
  );
});

test('computeSignatureStatus and runSriReadinessCheck evaluate signature and RUC health', () => {
  const refDate = new Date('2026-12-17T12:00:00Z');
  assert.equal(computeSignatureStatus('2027-08-30', true, refDate), 'vigente');
  assert.equal(computeSignatureStatus('2027-01-05', true, refDate), 'por_vencer');
  assert.equal(computeSignatureStatus('2026-11-01', true, refDate), 'vencida');
  assert.equal(computeSignatureStatus('2027-08-30', false, refDate), 'sin_cargar');

  const config = createInitialConfig();
  config.company.ruc = '1791251237001'; // valid modulo 11 private RUC
  const report = runSriReadinessCheck(config);
  assert.equal(report.ok, true);
  assert.equal(report.checks.length, 5);
});

test('getServerNextSequential: el mayor número ya emitido en la serie manda sobre la configuración', async () => {
  const { getServerNextSequential } = await import('./sriConfigLogic');
  const ep = { id: 'e', establishment: '001', emissionPoint: '002', description: '', active: true, nextInvoiceSeq: 1, nextCreditNoteSeq: 1, sequentials: { '01': 5 } } as any;
  const orders = [
    { documentType: '01', invoiceNumber: '001-002-000000041' },
    { invoiceNumber: '001-002-000000040' },
    { documentType: '01', invoiceNumber: '001-001-000000900' }, // otra serie
    { documentType: '02', invoiceNumber: '001-002-0000007' },
  ] as any[];
  const notes = [{ creditNoteNumber: '001-002-000000003' }, { creditNoteNumber: '001-009-000000050' }] as any[];
  assert.equal(getServerNextSequential(ep, '01', orders, notes), 42);
  assert.equal(getServerNextSequential(ep, '02', orders, notes), 8);
  assert.equal(getServerNextSequential(ep, '04', orders, notes), 4);
  // Sin ventas: la configuración.
  assert.equal(getServerNextSequential(ep, '01', [], []), 6);
  assert.equal(getServerNextSequential(ep, '05', orders, notes), 1);
});
