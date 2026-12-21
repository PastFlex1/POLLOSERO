import crypto from 'crypto';
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import forge from 'node-forge';

export type SriEnvCode = '1' | '2';

export interface SriCertificateMeta {
  fileName: string;
  subject: string;
  commonName: string;
  issuer: string;
  serialNumber: string;
  validFrom: string;
  validTo: string;
  uploadedAt: string;
  valid: boolean;
}

export interface SriTaxLineInput {
  codigo?: string;
  codigoPorcentaje?: string;
  tarifa: number;
  baseImponible: number;
  valor: number;
}

export interface SriInvoiceItemInput {
  codigoPrincipal: string;
  codigoAuxiliar?: string;
  descripcion: string;
  cantidad: number;
  precioUnitario: number;
  descuento: number;
  precioTotalSinImpuesto: number;
  impuestos: SriTaxLineInput[];
}

export interface SriCompanyInput {
  ruc: string;
  razonSocial: string;
  nombreComercial?: string;
  dirMatriz: string;
  dirEstablecimiento: string;
  obligadoContabilidad: 'SI' | 'NO';
  contribuyenteEspecial?: string;
  agenteRetencion?: string;
  regimenTributario?: string;
  artesanoCalificado?: boolean;
}

export interface SriInvoicePayload {
  ambiente: SriEnvCode;
  estab: string;
  ptoEmi: string;
  secuencial: string | number;
  fechaEmision?: string; // ISO or DD/MM/YYYY
  claveAcceso?: string;
  company: SriCompanyInput;
  buyer: {
    identificacion: string;
    razonSocial: string;
    direccion?: string;
    email?: string;
    telefono?: string;
  };
  totalSinImpuestos: number;
  totalDescuento: number;
  propina?: number;
  importeTotal: number;
  formaPagoSri?: string; // '01', '19', '20', etc.
  items: SriInvoiceItemInput[];
  infoAdicional?: { nombre: string; valor: string }[];
}

export interface SriCreditNotePayload {
  ambiente: SriEnvCode;
  estab: string;
  ptoEmi: string;
  secuencial: string | number;
  fechaEmision?: string;
  claveAcceso?: string;
  company: SriCompanyInput;
  buyer: {
    identificacion: string;
    razonSocial: string;
    direccion?: string;
    email?: string;
    telefono?: string;
  };
  codDocModificado?: string; // '01'
  numDocModificado: string; // '001-001-000000001'
  fechaEmisionDocSustento: string; // ISO or DD/MM/YYYY
  motivo: string;
  totalSinImpuestos: number;
  valorModificacion: number;
  items: SriInvoiceItemInput[];
  infoAdicional?: { nombre: string; valor: string }[];
}

export interface SriSoapMessage {
  identificador?: string;
  mensaje: string;
  informacionAdicional?: string;
  tipo?: string;
}

export interface SriEmissionResult {
  ok: boolean;
  status: 'autorizada' | 'devuelta' | 'pendiente';
  claveAcceso: string;
  numeroAutorizacion?: string;
  fechaAutorizacion?: string;
  ambiente: SriEnvCode;
  estadoSri?: string;
  signedXml?: string;
  authorizedXml?: string;
  errorMessage?: string;
  messages: SriSoapMessage[];
}

interface StoredVaultRecord {
  fileName: string;
  p12Base64: string;
  password: string;
  meta: SriCertificateMeta;
}

const VAULT_DIR = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..', 'data', '.sri-vault');
const VAULT_KEY_PATH = path.join(VAULT_DIR, 'vault.key');
const VAULT_CERT_PATH = path.join(VAULT_DIR, 'cert.enc.json');

const SRI_ENDPOINTS: Record<
  SriEnvCode,
  { recepcion: string; autorizacion: string }
> = {
  '1': {
    recepcion:
      'https://celcer.sri.gob.ec/comprobantes-electronicos-ws/RecepcionComprobantesOffline',
    autorizacion:
      'https://celcer.sri.gob.ec/comprobantes-electronicos-ws/AutorizacionComprobantesOffline',
  },
  '2': {
    recepcion:
      'https://cel.sri.gob.ec/comprobantes-electronicos-ws/RecepcionComprobantesOffline',
    autorizacion:
      'https://cel.sri.gob.ec/comprobantes-electronicos-ws/AutorizacionComprobantesOffline',
  },
};

function round2(n: number): number {
  return Math.round((n + Number.EPSILON) * 100) / 100;
}

function fmt2(n: number): string {
  return round2(n).toFixed(2);
}

function fmt6(n: number): string {
  return (Math.round((n + Number.EPSILON) * 1_000_000) / 1_000_000).toFixed(6);
}

export function escapeXml(value: string): string {
  return escapeXmlText(value);
}

/**
 * Escapado compatible con Inclusive C14N (REC-xml-c14n-20010315) para nodos de texto:
 * no convierte ' ni " en entidades porque C14N los decodifica al calcular el digest.
 */
function escapeXmlText(value: string): string {
  return String(value ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/\r/g, '&#xD;');
}

function escapeXmlAttr(value: string): string {
  return String(value ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/"/g, '&quot;')
    .replace(/\t/g, '&#x9;')
    .replace(/\n/g, '&#xA;')
    .replace(/\r/g, '&#xD;');
}

function unescapeXml(value: string): string {
  return String(value ?? '')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&apos;/g, "'")
    .replace(/&amp;/g, '&');
}

function sanitizeXmlText(value: string, maxLen = 300): string {
  return String(value ?? '')
    .replace(/[\r\n\t]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, maxLen);
}

export function formatEcuadorDateDdmmyyyy(input?: string): string {
  if (input && /^\d{2}\/\d{2}\/\d{4}$/.test(input.trim())) {
    return input.trim();
  }
  const date = input ? new Date(input) : new Date();
  const safeDate = Number.isNaN(date.getTime()) ? new Date() : date;
  const parts = new Intl.DateTimeFormat('en-GB', {
    timeZone: 'America/Guayaquil',
    day: '2-digit',
    month: '2-digit',
    year: 'numeric',
  }).formatToParts(safeDate);
  const dd = parts.find((p) => p.type === 'day')?.value ?? '01';
  const mm = parts.find((p) => p.type === 'month')?.value ?? '01';
  const yyyy = parts.find((p) => p.type === 'year')?.value ?? '2026';
  return `${dd}/${mm}/${yyyy}`;
}

export function computeMod11CheckDigit(digits48: string): number {
  let factor = 2;
  let sum = 0;
  for (let i = digits48.length - 1; i >= 0; i--) {
    sum += Number(digits48[i]) * factor;
    factor = factor === 7 ? 2 : factor + 1;
  }
  const mod = 11 - (sum % 11);
  if (mod === 11) return 0;
  if (mod === 10) return 1;
  return mod;
}

export function buildSriAccessKey(params: {
  fechaEmisionDdmmyyyy: string;
  codDoc: '01' | '04';
  ruc: string;
  ambiente: SriEnvCode;
  estab: string;
  ptoEmi: string;
  secuencial: string | number;
  codigoNumerico?: string;
}): string {
  const date8 = params.fechaEmisionDdmmyyyy.replace(/\D/g, '').slice(0, 8);
  const ruc13 = params.ruc.replace(/\D/g, '').padStart(13, '0').slice(0, 13);
  const estab3 = params.estab.replace(/\D/g, '').padStart(3, '0').slice(-3);
  const pto3 = params.ptoEmi.replace(/\D/g, '').padStart(3, '0').slice(-3);
  const sec9 = String(params.secuencial).replace(/\D/g, '').padStart(9, '0').slice(-9);
  const num8 = (
    params.codigoNumerico ||
    String(Math.floor(10_000_000 + Math.random() * 89_999_999))
  )
    .replace(/\D/g, '')
    .padStart(8, '0')
    .slice(0, 8);

  const base48 = `${date8}${params.codDoc}${ruc13}${params.ambiente}${estab3}${pto3}${sec9}${num8}1`;
  const dv = computeMod11CheckDigit(base48);
  return `${base48}${dv}`;
}

export function resolveBuyerIdType(identificacion: string): {
  tipo: '04' | '05' | '06' | '07';
  identificacion: string;
} {
  const clean = (identificacion || '').trim();
  if (!clean || clean === '9999999999999') {
    return { tipo: '07', identificacion: '9999999999999' };
  }
  const digits = clean.replace(/\D/g, '');
  if (digits.length === 13 && clean === digits) {
    return { tipo: '04', identificacion: digits };
  }
  if (digits.length === 10 && clean === digits) {
    return { tipo: '05', identificacion: digits };
  }
  return { tipo: '06', identificacion: clean.toUpperCase() };
}

export function resolveIvaCodigoPorcentaje(
  tarifa: number,
  explicit?: string
): string {
  if (explicit && ['0', '2', '3', '4', '5', '6', '7', '8', '10'].includes(explicit)) {
    return explicit;
  }
  const r = Math.round(tarifa);
  if (r === 0) return '0';
  if (r === 12) return '2';
  if (r === 14) return '3';
  if (r === 15) return '4';
  if (r === 5) return '5';
  if (r === 13) return '10';
  return '4';
}

function buildInfoTributariaXml(params: {
  ambiente: SriEnvCode;
  codDoc: '01' | '04';
  estab: string;
  ptoEmi: string;
  secuencial9: string;
  claveAcceso: string;
  company: SriCompanyInput;
}): string {
  const { company } = params;
  const lines: string[] = [
    '  <infoTributaria>',
    `    <ambiente>${params.ambiente}</ambiente>`,
    '    <tipoEmision>1</tipoEmision>',
    `    <razonSocial>${escapeXml(sanitizeXmlText(company.razonSocial))}</razonSocial>`,
  ];
  if (company.nombreComercial?.trim()) {
    lines.push(
      `    <nombreComercial>${escapeXml(sanitizeXmlText(company.nombreComercial))}</nombreComercial>`
    );
  }
  lines.push(
    `    <ruc>${escapeXml(company.ruc.replace(/\D/g, '').padStart(13, '0').slice(0, 13))}</ruc>`,
    `    <claveAcceso>${params.claveAcceso}</claveAcceso>`,
    `    <codDoc>${params.codDoc}</codDoc>`,
    `    <estab>${params.estab}</estab>`,
    `    <ptoEmi>${params.ptoEmi}</ptoEmi>`,
    `    <secuencial>${params.secuencial9}</secuencial>`,
    `    <dirMatriz>${escapeXml(sanitizeXmlText(company.dirMatriz))}</dirMatriz>`
  );
  if (company.agenteRetencion?.trim()) {
    lines.push(
      `    <agenteRetencion>${escapeXml(sanitizeXmlText(company.agenteRetencion, 20))}</agenteRetencion>`
    );
  }
  if (company.regimenTributario === 'RIMPE_EMPRENDEDOR') {
    lines.push(
      '    <contribuyenteRimpe>CONTRIBUYENTE RÉGIMEN RIMPE</contribuyenteRimpe>'
    );
  } else if (company.regimenTributario === 'RIMPE_NEGOCIO_POPULAR') {
    lines.push(
      '    <contribuyenteRimpe>CONTRIBUYENTE NEGOCIO POPULAR - RÉGIMEN RIMPE</contribuyenteRimpe>'
    );
  }
  lines.push('  </infoTributaria>');
  return lines.join('\n');
}

function groupTaxes(items: SriInvoiceItemInput[]): {
  codigo: string;
  codigoPorcentaje: string;
  tarifa: number;
  baseImponible: number;
  valor: number;
}[] {
  const map = new Map<
    string,
    {
      codigo: string;
      codigoPorcentaje: string;
      tarifa: number;
      baseImponible: number;
      valor: number;
    }
  >();

  for (const item of items) {
    for (const tax of item.impuestos) {
      const codigo = tax.codigo || '2';
      const codigoPorcentaje = resolveIvaCodigoPorcentaje(
        tax.tarifa,
        tax.codigoPorcentaje
      );
      const key = `${codigo}:${codigoPorcentaje}`;
      const existing = map.get(key);
      if (existing) {
        existing.baseImponible = round2(existing.baseImponible + tax.baseImponible);
        existing.valor = round2(existing.valor + tax.valor);
      } else {
        map.set(key, {
          codigo,
          codigoPorcentaje,
          tarifa: tax.tarifa,
          baseImponible: round2(tax.baseImponible),
          valor: round2(tax.valor),
        });
      }
    }
  }
  return Array.from(map.values());
}

function buildDetallesXml(items: SriInvoiceItemInput[], isCreditNote = false): string {
  const rows: string[] = ['  <detalles>'];
  for (const item of items) {
    rows.push('    <detalle>');
    if (isCreditNote) {
      rows.push(
        `      <codigoInterno>${escapeXml(sanitizeXmlText(item.codigoPrincipal, 25))}</codigoInterno>`
      );
    } else {
      rows.push(
        `      <codigoPrincipal>${escapeXml(sanitizeXmlText(item.codigoPrincipal, 25))}</codigoPrincipal>`
      );
      if (item.codigoAuxiliar?.trim()) {
        rows.push(
          `      <codigoAuxiliar>${escapeXml(sanitizeXmlText(item.codigoAuxiliar, 25))}</codigoAuxiliar>`
        );
      }
    }
    rows.push(
      `      <descripcion>${escapeXml(sanitizeXmlText(item.descripcion, 300))}</descripcion>`,
      `      <cantidad>${fmt6(item.cantidad)}</cantidad>`,
      `      <precioUnitario>${fmt6(item.precioUnitario)}</precioUnitario>`,
      `      <descuento>${fmt2(item.descuento)}</descuento>`,
      `      <precioTotalSinImpuesto>${fmt2(item.precioTotalSinImpuesto)}</precioTotalSinImpuesto>`,
      '      <impuestos>'
    );
    for (const tax of item.impuestos) {
      const codigo = tax.codigo || '2';
      const codigoPorcentaje = resolveIvaCodigoPorcentaje(
        tax.tarifa,
        tax.codigoPorcentaje
      );
      rows.push(
        '        <impuesto>',
        `          <codigo>${codigo}</codigo>`,
        `          <codigoPorcentaje>${codigoPorcentaje}</codigoPorcentaje>`,
        `          <tarifa>${fmt2(tax.tarifa)}</tarifa>`,
        `          <baseImponible>${fmt2(tax.baseImponible)}</baseImponible>`,
        `          <valor>${fmt2(tax.valor)}</valor>`,
        '        </impuesto>'
      );
    }
    rows.push('      </impuestos>', '    </detalle>');
  }
  rows.push('  </detalles>');
  return rows.join('\n');
}

function buildInfoAdicionalXml(
  buyer: SriInvoicePayload['buyer'],
  extra?: { nombre: string; valor: string }[]
): string {
  const fields: { nombre: string; valor: string }[] = [];
  if (buyer.email?.trim()) {
    fields.push({ nombre: 'Email', valor: sanitizeXmlText(buyer.email, 300) });
  }
  if (buyer.direccion?.trim()) {
    fields.push({ nombre: 'Dirección', valor: sanitizeXmlText(buyer.direccion, 300) });
  }
  if (buyer.telefono?.trim()) {
    fields.push({ nombre: 'Teléfono', valor: sanitizeXmlText(buyer.telefono, 50) });
  }
  if (extra) {
    for (const item of extra) {
      if (item.nombre.trim() && item.valor.trim()) {
        fields.push({
          nombre: sanitizeXmlText(item.nombre, 50),
          valor: sanitizeXmlText(item.valor, 300),
        });
      }
    }
  }
  if (fields.length === 0) return '';
  const lines = ['  <infoAdicional>'];
  for (const f of fields) {
    lines.push(
      `    <campoAdicional nombre="${escapeXmlAttr(f.nombre)}">${escapeXmlText(f.valor)}</campoAdicional>`
    );
  }
  lines.push('  </infoAdicional>');
  return lines.join('\n');
}

export function generateFacturaXml(payload: SriInvoicePayload): {
  xml: string;
  claveAcceso: string;
  fechaEmision: string;
} {
  const fechaEmision = formatEcuadorDateDdmmyyyy(payload.fechaEmision);
  const estab = payload.estab.replace(/\D/g, '').padStart(3, '0').slice(-3);
  const ptoEmi = payload.ptoEmi.replace(/\D/g, '').padStart(3, '0').slice(-3);
  const secuencial9 = String(payload.secuencial)
    .replace(/\D/g, '')
    .padStart(9, '0')
    .slice(-9);

  const claveAcceso =
    payload.claveAcceso && /^\d{49}$/.test(payload.claveAcceso)
      ? payload.claveAcceso
      : buildSriAccessKey({
          fechaEmisionDdmmyyyy: fechaEmision,
          codDoc: '01',
          ruc: payload.company.ruc,
          ambiente: payload.ambiente,
          estab,
          ptoEmi,
          secuencial: secuencial9,
        });

  const buyerId = resolveBuyerIdType(payload.buyer.identificacion);
  const buyerName =
    buyerId.tipo === '07'
      ? 'CONSUMIDOR FINAL'
      : sanitizeXmlText(payload.buyer.razonSocial || 'CLIENTE', 300);

  const grouped = groupTaxes(payload.items);
  const lines: string[] = [
    '<?xml version="1.0" encoding="UTF-8"?>',
    '<factura id="comprobante" version="1.1.0">',
    buildInfoTributariaXml({
      ambiente: payload.ambiente,
      codDoc: '01',
      estab,
      ptoEmi,
      secuencial9,
      claveAcceso,
      company: payload.company,
    }),
    '  <infoFactura>',
    `    <fechaEmision>${fechaEmision}</fechaEmision>`,
    `    <dirEstablecimiento>${escapeXml(sanitizeXmlText(payload.company.dirEstablecimiento || payload.company.dirMatriz))}</dirEstablecimiento>`,
  ];

  if (payload.company.contribuyenteEspecial?.trim()) {
    lines.push(
      `    <contribuyenteEspecial>${escapeXml(sanitizeXmlText(payload.company.contribuyenteEspecial, 13))}</contribuyenteEspecial>`
    );
  }

  lines.push(
    `    <obligadoContabilidad>${payload.company.obligadoContabilidad}</obligadoContabilidad>`,
    `    <tipoIdentificacionComprador>${buyerId.tipo}</tipoIdentificacionComprador>`,
    `    <razonSocialComprador>${escapeXml(buyerName)}</razonSocialComprador>`,
    `    <identificacionComprador>${escapeXml(buyerId.identificacion)}</identificacionComprador>`
  );

  if (payload.buyer.direccion?.trim()) {
    lines.push(
      `    <direccionComprador>${escapeXml(sanitizeXmlText(payload.buyer.direccion, 300))}</direccionComprador>`
    );
  }

  lines.push(
    `    <totalSinImpuestos>${fmt2(payload.totalSinImpuestos)}</totalSinImpuestos>`,
    `    <totalDescuento>${fmt2(payload.totalDescuento)}</totalDescuento>`,
    '    <totalConImpuestos>'
  );

  for (const t of grouped) {
    lines.push(
      '      <totalImpuesto>',
      `        <codigo>${t.codigo}</codigo>`,
      `        <codigoPorcentaje>${t.codigoPorcentaje}</codigoPorcentaje>`,
      `        <baseImponible>${fmt2(t.baseImponible)}</baseImponible>`,
      `        <valor>${fmt2(t.valor)}</valor>`,
      '      </totalImpuesto>'
    );
  }

  lines.push(
    '    </totalConImpuestos>',
    `    <propina>${fmt2(payload.propina ?? 0)}</propina>`,
    `    <importeTotal>${fmt2(payload.importeTotal)}</importeTotal>`,
    '    <moneda>DOLAR</moneda>',
    '    <pagos>',
    '      <pago>',
    `        <formaPago>${escapeXml(payload.formaPagoSri || '01')}</formaPago>`,
    `        <total>${fmt2(payload.importeTotal)}</total>`,
    '      </pago>',
    '    </pagos>',
    '  </infoFactura>',
    buildDetallesXml(payload.items, false)
  );

  const infoAdic = buildInfoAdicionalXml(payload.buyer, payload.infoAdicional);
  if (infoAdic) lines.push(infoAdic);
  lines.push('</factura>');

  return { xml: lines.join('\n'), claveAcceso, fechaEmision };
}

export function generateNotaCreditoXml(payload: SriCreditNotePayload): {
  xml: string;
  claveAcceso: string;
  fechaEmision: string;
} {
  const fechaEmision = formatEcuadorDateDdmmyyyy(payload.fechaEmision);
  const fechaSustento = formatEcuadorDateDdmmyyyy(
    payload.fechaEmisionDocSustento
  );
  const estab = payload.estab.replace(/\D/g, '').padStart(3, '0').slice(-3);
  const ptoEmi = payload.ptoEmi.replace(/\D/g, '').padStart(3, '0').slice(-3);
  const secuencial9 = String(payload.secuencial)
    .replace(/\D/g, '')
    .padStart(9, '0')
    .slice(-9);

  const claveAcceso =
    payload.claveAcceso && /^\d{49}$/.test(payload.claveAcceso)
      ? payload.claveAcceso
      : buildSriAccessKey({
          fechaEmisionDdmmyyyy: fechaEmision,
          codDoc: '04',
          ruc: payload.company.ruc,
          ambiente: payload.ambiente,
          estab,
          ptoEmi,
          secuencial: secuencial9,
        });

  const buyerId = resolveBuyerIdType(payload.buyer.identificacion);
  const buyerName =
    buyerId.tipo === '07'
      ? 'CONSUMIDOR FINAL'
      : sanitizeXmlText(payload.buyer.razonSocial || 'CLIENTE', 300);

  const grouped = groupTaxes(payload.items);
  const lines: string[] = [
    '<?xml version="1.0" encoding="UTF-8"?>',
    '<notaCredito id="comprobante" version="1.1.0">',
    buildInfoTributariaXml({
      ambiente: payload.ambiente,
      codDoc: '04',
      estab,
      ptoEmi,
      secuencial9,
      claveAcceso,
      company: payload.company,
    }),
    '  <infoNotaCredito>',
    `    <fechaEmision>${fechaEmision}</fechaEmision>`,
    `    <dirEstablecimiento>${escapeXml(sanitizeXmlText(payload.company.dirEstablecimiento || payload.company.dirMatriz))}</dirEstablecimiento>`,
    `    <tipoIdentificacionComprador>${buyerId.tipo}</tipoIdentificacionComprador>`,
    `    <razonSocialComprador>${escapeXml(buyerName)}</razonSocialComprador>`,
    `    <identificacionComprador>${escapeXml(buyerId.identificacion)}</identificacionComprador>`,
  ];

  if (payload.company.contribuyenteEspecial?.trim()) {
    lines.push(
      `    <contribuyenteEspecial>${escapeXml(sanitizeXmlText(payload.company.contribuyenteEspecial, 13))}</contribuyenteEspecial>`
    );
  }

  lines.push(
    `    <obligadoContabilidad>${payload.company.obligadoContabilidad}</obligadoContabilidad>`,
    `    <codDocModificado>${escapeXml(payload.codDocModificado || '01')}</codDocModificado>`,
    `    <numDocModificado>${escapeXml(payload.numDocModificado)}</numDocModificado>`,
    `    <fechaEmisionDocSustento>${fechaSustento}</fechaEmisionDocSustento>`,
    `    <totalSinImpuestos>${fmt2(payload.totalSinImpuestos)}</totalSinImpuestos>`,
    `    <valorModificacion>${fmt2(payload.valorModificacion)}</valorModificacion>`,
    '    <moneda>DOLAR</moneda>',
    '    <totalConImpuestos>'
  );

  for (const t of grouped) {
    lines.push(
      '      <totalImpuesto>',
      `        <codigo>${t.codigo}</codigo>`,
      `        <codigoPorcentaje>${t.codigoPorcentaje}</codigoPorcentaje>`,
      `        <baseImponible>${fmt2(t.baseImponible)}</baseImponible>`,
      `        <valor>${fmt2(t.valor)}</valor>`,
      '      </totalImpuesto>'
    );
  }

  lines.push(
    '    </totalConImpuestos>',
    `    <motivo>${escapeXml(sanitizeXmlText(payload.motivo || 'ANULACIÓN / DEVOLUCIÓN', 300))}</motivo>`,
    '  </infoNotaCredito>',
    buildDetallesXml(payload.items, true)
  );

  const infoAdic = buildInfoAdicionalXml(payload.buyer, payload.infoAdicional);
  if (infoAdic) lines.push(infoAdic);
  lines.push('</notaCredito>');

  return { xml: lines.join('\n'), claveAcceso, fechaEmision };
}

function sha1Base64(input: string | Buffer): string {
  return crypto.createHash('sha1').update(input).digest('base64');
}

function wrapBase64(b64: string, width = 76): string {
  return b64.replace(new RegExp(`(.{1,${width}})`, 'g'), '$1\n').trim();
}

const RFC2253_SHORT_NAMES = new Set([
  'CN',
  'L',
  'ST',
  'O',
  'OU',
  'C',
  'STREET',
  'DC',
  'UID',
]);

function decodeX509AttrValue(attr: forge.pki.CertificateField): string {
  const raw = String(attr.value ?? '');
  if (Number(attr.valueTagClass) === forge.asn1.Type.UTF8) {
    try {
      return forge.util.decodeUtf8(raw);
    } catch {
      return raw;
    }
  }
  return raw;
}

function escapeRfc2253Value(val: string): string {
  let out = val
    .replace(/\\/g, '\\\\')
    .replace(/,/g, '\\,')
    .replace(/\+/g, '\\+')
    .replace(/"/g, '\\"')
    .replace(/</g, '\\<')
    .replace(/>/g, '\\>')
    .replace(/;/g, '\\;');
  if (out.startsWith('#') || out.startsWith(' ')) out = `\\${out}`;
  if (out.endsWith(' ')) out = `${out.slice(0, -1)}\\ `;
  return out;
}

function formatX509DistinguishedName(
  attrs: forge.pki.CertificateField[]
): string {
  const reversed = [...attrs].reverse();
  return reversed
    .map((attr) => {
      const short = attr.shortName?.toUpperCase();
      if (short && RFC2253_SHORT_NAMES.has(short)) {
        return `${short}=${escapeRfc2253Value(decodeX509AttrValue(attr))}`;
      }
      const oid = attr.type || attr.shortName || attr.name;
      if (oid && /^\d+(\.\d+)+$/.test(oid) && typeof attr.value === 'string') {
        const tag = (
          typeof attr.valueTagClass === 'number'
            ? Number(attr.valueTagClass)
            : forge.asn1.Type.UTF8
        ) as forge.asn1.Type;
        const asn1Val = forge.asn1.create(
          forge.asn1.Class.UNIVERSAL,
          tag,
          false,
          attr.value
        );
        const derHex = Buffer.from(
          forge.asn1.toDer(asn1Val).getBytes(),
          'binary'
        ).toString('hex');
        return `${oid}=#${derHex}`;
      }
      const fallbackName = attr.shortName || attr.name || '2.5.4.3';
      return `${fallbackName}=${escapeRfc2253Value(decodeX509AttrValue(attr))}`;
    })
    .join(',');
}

function formatSigningTimeIso(date = new Date()): string {
  const iso = date.toISOString();
  return iso.replace(/\.\d{3}Z$/, 'Z');
}

function randomSigNum(): number {
  return Math.floor(100_000 + Math.random() * 899_999);
}

export interface ParsedPkcs12 {
  privateKey: forge.pki.rsa.PrivateKey;
  certificate: forge.pki.Certificate;
  meta: SriCertificateMeta;
}

export function parsePkcs12Certificate(
  p12Base64: string,
  password: string,
  fileName = 'certificado.p12'
): ParsedPkcs12 {
  if (!p12Base64 || !password) {
    throw new Error('Se requiere el archivo .p12/.pfx y su contraseña.');
  }
  const cleanB64 = p12Base64.replace(/^data:[^;]+;base64,/, '').trim();
  const derBytes = forge.util.decode64(cleanB64);
  if (!derBytes || derBytes.length < 32) {
    throw new Error('El archivo .p12 está vacío o corrupto.');
  }

  let p12: forge.pkcs12.Pkcs12Pfx;
  try {
    const asn1 = forge.asn1.fromDer(derBytes);
    p12 = forge.pkcs12.pkcs12FromAsn1(asn1, false, password);
  } catch (err) {
    const msg = (err as Error)?.message || '';
    if (/mac|password|decrypt|padding/i.test(msg)) {
      throw new Error('Contraseña incorrecta para el certificado .p12/.pfx.');
    }
    throw new Error(`No se pudo abrir el archivo PKCS#12: ${msg}`);
  }

  const keyBags = [
    ...(p12.getBags({ bagType: forge.pki.oids.pkcs8ShroudedKeyBag })[
      forge.pki.oids.pkcs8ShroudedKeyBag
    ] || []),
    ...(p12.getBags({ bagType: forge.pki.oids.keyBag })[forge.pki.oids.keyBag] ||
      []),
  ];
  const certBags =
    p12.getBags({ bagType: forge.pki.oids.certBag })[forge.pki.oids.certBag] || [];

  const keys = keyBags
    .map((b) => b.key as forge.pki.rsa.PrivateKey | undefined)
    .filter((k): k is forge.pki.rsa.PrivateKey => Boolean(k));
  const certs = certBags
    .map((b) => b.cert)
    .filter((c): c is forge.pki.Certificate => Boolean(c));

  if (keys.length === 0 || certs.length === 0) {
    throw new Error(
      'El archivo .p12 no contiene un par clave privada + certificado X.509 válido.'
    );
  }

  let matchedKey = keys[0];
  let matchedCert = certs[0];
  let foundMatch = false;
  for (const k of keys) {
    for (const c of certs) {
      const pub = c.publicKey as forge.pki.rsa.PublicKey;
      if (pub?.n && k.n && pub.n.compareTo(k.n) === 0) {
        matchedKey = k;
        matchedCert = c;
        foundMatch = true;
        break;
      }
    }
    if (foundMatch) break;
  }

  const cnField = matchedCert.subject.getField('CN');
  const issuerCn =
    matchedCert.issuer.getField('CN') || matchedCert.issuer.getField('O');
  const subjectDn = formatX509DistinguishedName(matchedCert.subject.attributes);
  const issuerDn = formatX509DistinguishedName(matchedCert.issuer.attributes);
  const serialDecimal = BigInt(
    '0x' + (matchedCert.serialNumber || '0').replace(/[^0-9a-fA-F]/g, '')
  ).toString(10);

  const validFrom = matchedCert.validity.notBefore.toISOString();
  const validTo = matchedCert.validity.notAfter.toISOString();

  return {
    privateKey: matchedKey,
    certificate: matchedCert,
    meta: {
      fileName,
      subject: subjectDn,
      commonName: cnField ? decodeX509AttrValue(cnField) : subjectDn,
      issuer: issuerCn ? decodeX509AttrValue(issuerCn) : issuerDn,
      serialNumber: serialDecimal,
      validFrom,
      validTo,
      uploadedAt: new Date().toISOString(),
      valid: matchedCert.validity.notAfter.getTime() > Date.now(),
    },
  };
}

/**
 * Firma un XML SRI (<factura> o <notaCredito>) en formato XAdES-BES (RSA-SHA1 + SHA1)
 * respetando Inclusive C14N (REC-xml-c14n-20010315) en los namespaces heredados.
 */
export function signSriXmlWithP12(
  unsignedXml: string,
  p12Base64: string,
  password: string
): { signedXml: string; meta: SriCertificateMeta } {
  const { privateKey, certificate, meta } = parsePkcs12Certificate(
    p12Base64,
    password
  );

  const certAsn1 = forge.pki.certificateToAsn1(certificate);
  const certDer = forge.asn1.toDer(certAsn1).getBytes();
  const certB64Raw = forge.util.encode64(certDer);
  const certB64Wrapped = wrapBase64(certB64Raw);
  const certDigestB64 = sha1Base64(Buffer.from(certDer, 'binary'));

  const pubKey = certificate.publicKey as forge.pki.rsa.PublicKey;
  const modulusHex = pubKey.n.toString(16);
  const modulusBytes = Buffer.from(
    modulusHex.length % 2 === 1 ? `0${modulusHex}` : modulusHex,
    'hex'
  );
  const modulusB64 = wrapBase64(modulusBytes.toString('base64'));
  const expHex = pubKey.e.toString(16);
  const expBytes = Buffer.from(expHex.length % 2 === 1 ? `0${expHex}` : expHex, 'hex');
  const expB64 = expBytes.toString('base64');

  const issuerDn = formatX509DistinguishedName(certificate.issuer.attributes);
  const serialDecimal = meta.serialNumber;

  const sigId = `Signature${randomSigNum()}`;
  const signedPropsId = `Signature${randomSigNum()}-SignedProperties${randomSigNum()}`;
  const signedInfoId = `Signature-SignedInfo${randomSigNum()}`;
  const sigValueId = `SignatureValue${randomSigNum()}`;
  const certId = `Certificate${randomSigNum()}`;
  const objId = `${sigId}-Object${randomSigNum()}`;
  const refComprobanteId = `Reference-ID-${randomSigNum()}`;
  const signedPropsRefId = `SignedPropertiesID${randomSigNum()}`;
  const signingTime = formatSigningTimeIso();

  const nsDecl =
    'xmlns:ds="http://www.w3.org/2000/09/xmldsig#" xmlns:etsi="http://uri.etsi.org/01903/v1.3.2#"';

  const signedPropertiesInner = [
    '<etsi:SignedSignatureProperties>',
    `<etsi:SigningTime>${signingTime}</etsi:SigningTime>`,
    '<etsi:SigningCertificate>',
    '<etsi:Cert>',
    '<etsi:CertDigest>',
    '<ds:DigestMethod Algorithm="http://www.w3.org/2000/09/xmldsig#sha1"></ds:DigestMethod>',
    `<ds:DigestValue>${certDigestB64}</ds:DigestValue>`,
    '</etsi:CertDigest>',
    '<etsi:IssuerSerial>',
    `<ds:X509IssuerName>${escapeXmlText(issuerDn)}</ds:X509IssuerName>`,
    `<ds:X509SerialNumber>${serialDecimal}</ds:X509SerialNumber>`,
    '</etsi:IssuerSerial>',
    '</etsi:Cert>',
    '</etsi:SigningCertificate>',
    '</etsi:SignedSignatureProperties>',
    '<etsi:SignedDataObjectProperties>',
    `<etsi:DataObjectFormat ObjectReference="#${refComprobanteId}">`,
    '<etsi:Description>contenido comprobante</etsi:Description>',
    '<etsi:MimeType>text/xml</etsi:MimeType>',
    '</etsi:DataObjectFormat>',
    '</etsi:SignedDataObjectProperties>',
  ].join('');

  const signedPropertiesCanonical = `<etsi:SignedProperties ${nsDecl} Id="${signedPropsId}">${signedPropertiesInner}</etsi:SignedProperties>`;
  const signedPropertiesInDoc = `<etsi:SignedProperties Id="${signedPropsId}">${signedPropertiesInner}</etsi:SignedProperties>`;
  const signedPropsDigest = sha1Base64(Buffer.from(signedPropertiesCanonical, 'utf8'));

  const keyInfoInner = [
    '<ds:X509Data>',
    `<ds:X509Certificate>\n${certB64Wrapped}\n</ds:X509Certificate>`,
    '</ds:X509Data>',
    '<ds:KeyValue>',
    '<ds:RSAKeyValue>',
    `<ds:Modulus>\n${modulusB64}\n</ds:Modulus>`,
    `<ds:Exponent>${expB64}</ds:Exponent>`,
    '</ds:RSAKeyValue>',
    '</ds:KeyValue>',
  ].join('\n');

  const keyInfoCanonical = `<ds:KeyInfo ${nsDecl} Id="${certId}">\n${keyInfoInner}\n</ds:KeyInfo>`;
  const keyInfoInDoc = `<ds:KeyInfo Id="${certId}">\n${keyInfoInner}\n</ds:KeyInfo>`;
  const keyInfoDigest = sha1Base64(Buffer.from(keyInfoCanonical, 'utf8'));

  // Canonical document digest for #comprobante (without XML prolog)
  const docCanonical = unsignedXml
    .replace(/^\uFEFF?<\?xml[^>]*\?>\s*/i, '')
    .replace(/\r\n/g, '\n')
    .trim();
  const docDigest = sha1Base64(Buffer.from(docCanonical, 'utf8'));

  const signedInfoInner = [
    '<ds:CanonicalizationMethod Algorithm="http://www.w3.org/TR/2001/REC-xml-c14n-20010315"></ds:CanonicalizationMethod>',
    '<ds:SignatureMethod Algorithm="http://www.w3.org/2000/09/xmldsig#rsa-sha1"></ds:SignatureMethod>',
    `<ds:Reference Id="${signedPropsRefId}" Type="http://uri.etsi.org/01903#SignedProperties" URI="#${signedPropsId}">`,
    '<ds:DigestMethod Algorithm="http://www.w3.org/2000/09/xmldsig#sha1"></ds:DigestMethod>',
    `<ds:DigestValue>${signedPropsDigest}</ds:DigestValue>`,
    '</ds:Reference>',
    `<ds:Reference URI="#${certId}">`,
    '<ds:DigestMethod Algorithm="http://www.w3.org/2000/09/xmldsig#sha1"></ds:DigestMethod>',
    `<ds:DigestValue>${keyInfoDigest}</ds:DigestValue>`,
    '</ds:Reference>',
    `<ds:Reference Id="${refComprobanteId}" URI="#comprobante">`,
    '<ds:Transforms>',
    '<ds:Transform Algorithm="http://www.w3.org/2000/09/xmldsig#enveloped-signature"></ds:Transform>',
    '</ds:Transforms>',
    '<ds:DigestMethod Algorithm="http://www.w3.org/2000/09/xmldsig#sha1"></ds:DigestMethod>',
    `<ds:DigestValue>${docDigest}</ds:DigestValue>`,
    '</ds:Reference>',
  ].join('\n');

  const signedInfoCanonical = `<ds:SignedInfo ${nsDecl} Id="${signedInfoId}">\n${signedInfoInner}\n</ds:SignedInfo>`;
  const signedInfoInDoc = `<ds:SignedInfo Id="${signedInfoId}">\n${signedInfoInner}\n</ds:SignedInfo>`;

  const md = forge.md.sha1.create();
  md.update(signedInfoCanonical, 'utf8');
  const signatureBytes = privateKey.sign(md);
  const signatureB64 = wrapBase64(forge.util.encode64(signatureBytes));

  const signatureBlock = [
    `<ds:Signature ${nsDecl} Id="${sigId}">`,
    signedInfoInDoc,
    `<ds:SignatureValue Id="${sigValueId}">\n${signatureB64}\n</ds:SignatureValue>`,
    keyInfoInDoc,
    `<ds:Object Id="${objId}"><etsi:QualifyingProperties Target="#${sigId}">${signedPropertiesInDoc}</etsi:QualifyingProperties></ds:Object>`,
    '</ds:Signature>',
  ].join('\n');

  const closingTagMatch = docCanonical.match(/<\/(factura|notaCredito)>\s*$/);
  if (!closingTagMatch) {
    throw new Error('XML inválido: falta etiqueta raíz </factura> o </notaCredito>.');
  }
  const signedBody = docCanonical.replace(
    /<\/(factura|notaCredito)>\s*$/,
    `${signatureBlock}</$1>`
  );
  return {
    signedXml: `<?xml version="1.0" encoding="UTF-8"?>\n${signedBody}`,
    meta,
  };
}

// ==================== SERVER-SIDE ENCRYPTED CERTIFICATE VAULT ====================

/**
 * Clave de la bóveda. Si SRI_VAULT_SECRET está definido (recomendado), la clave se
 * deriva de ese secreto externo y NO se guarda en disco. Si no, se usa un archivo
 * vault.key local (solo protege frente a lecturas parciales; defínelo en producción).
 */
function getOrCreateVaultKey(): Buffer {
  const secret = process.env.SRI_VAULT_SECRET;
  if (secret && secret.length >= 16) {
    return crypto.scryptSync(secret, 'brasa-real-sri-vault-v1', 32);
  }
  fs.mkdirSync(VAULT_DIR, { recursive: true });
  if (fs.existsSync(VAULT_KEY_PATH)) {
    const hex = fs.readFileSync(VAULT_KEY_PATH, 'utf8').trim();
    if (/^[0-9a-f]{64}$/i.test(hex)) {
      return Buffer.from(hex, 'hex');
    }
  }
  console.warn(
    '[SRI] SRI_VAULT_SECRET no definido: la clave de la bóveda se guarda en disco. Defínelo (>=16 caracteres) en producción.'
  );
  const key = crypto.randomBytes(32);
  fs.writeFileSync(VAULT_KEY_PATH, key.toString('hex'), { mode: 0o600 });
  return key;
}

export function saveCertificateToVault(
  fileName: string,
  p12Base64: string,
  password: string
): SriCertificateMeta {
  const parsed = parsePkcs12Certificate(p12Base64, password, fileName);
  const cleanB64 = p12Base64.replace(/^data:[^;]+;base64,/, '').trim();
  const payload: StoredVaultRecord = {
    fileName,
    p12Base64: cleanB64,
    password,
    meta: parsed.meta,
  };
  const key = getOrCreateVaultKey();
  const iv = crypto.randomBytes(12);
  const cipher = crypto.createCipheriv('aes-256-gcm', key, iv);
  const encrypted = Buffer.concat([
    cipher.update(JSON.stringify(payload), 'utf8'),
    cipher.final(),
  ]);
  const tag = cipher.getAuthTag();
  fs.writeFileSync(
    VAULT_CERT_PATH,
    JSON.stringify({
      v: 1,
      iv: iv.toString('base64'),
      tag: tag.toString('base64'),
      data: encrypted.toString('base64'),
      meta: parsed.meta,
    }),
    { mode: 0o600 }
  );
  return parsed.meta;
}

export function getCertificateMetaFromVault(): SriCertificateMeta | null {
  if (!fs.existsSync(VAULT_CERT_PATH)) return null;
  try {
    const raw = JSON.parse(fs.readFileSync(VAULT_CERT_PATH, 'utf8'));
    if (!raw?.meta) return null;
    return {
      ...raw.meta,
      valid: new Date(raw.meta.validTo).getTime() > Date.now(),
    };
  } catch {
    return null;
  }
}

export function readCertificateSecretFromVault(): StoredVaultRecord | null {
  if (!fs.existsSync(VAULT_CERT_PATH)) return null;
  try {
    const raw = JSON.parse(fs.readFileSync(VAULT_CERT_PATH, 'utf8'));
    const key = getOrCreateVaultKey();
    const decipher = crypto.createDecipheriv(
      'aes-256-gcm',
      key,
      Buffer.from(raw.iv, 'base64')
    );
    decipher.setAuthTag(Buffer.from(raw.tag, 'base64'));
    const decrypted = Buffer.concat([
      decipher.update(Buffer.from(raw.data, 'base64')),
      decipher.final(),
    ]).toString('utf8');
    return JSON.parse(decrypted) as StoredVaultRecord;
  } catch {
    return null;
  }
}

export function deleteCertificateFromVault(): boolean {
  if (fs.existsSync(VAULT_CERT_PATH)) {
    fs.unlinkSync(VAULT_CERT_PATH);
    return true;
  }
  return false;
}

// ==================== SRI SOAP CLIENT ====================

function extractTagValue(xml: string, tag: string): string | undefined {
  const re = new RegExp(`<(?:[\\w-]+:)?${tag}[^>]*>([\\s\\S]*?)<\\/(?:[\\w-]+:)?${tag}>`, 'i');
  const m = xml.match(re);
  if (!m) return undefined;
  let content = m[1].trim();
  const cdata = content.match(/^<!\[CDATA\[([\s\S]*?)\]\]>$/);
  if (cdata) return cdata[1].trim();
  return unescapeXml(content);
}

function extractBalancedBlocks(xml: string, tagName: string): string[] {
  const openRe = new RegExp(`<(?:[\\w-]+:)?${tagName}(?:\\s[^>]*)?>`, 'gi');
  const closeRe = new RegExp(`<\\/(?:[\\w-]+:)?${tagName}>`, 'gi');
  const blocks: string[] = [];
  let cursor = 0;

  while (cursor < xml.length) {
    openRe.lastIndex = cursor;
    const openMatch = openRe.exec(xml);
    if (!openMatch) break;

    let depth = 1;
    let scanPos = openMatch.index + openMatch[0].length;
    const contentStart = scanPos;

    while (depth > 0 && scanPos < xml.length) {
      openRe.lastIndex = scanPos;
      closeRe.lastIndex = scanPos;
      const nextOpen = openRe.exec(xml);
      const nextClose = closeRe.exec(xml);
      if (!nextClose) break;

      if (nextOpen && nextOpen.index < nextClose.index) {
        depth += 1;
        scanPos = nextOpen.index + nextOpen[0].length;
      } else {
        depth -= 1;
        if (depth === 0) {
          blocks.push(xml.slice(contentStart, nextClose.index));
          cursor = nextClose.index + nextClose[0].length;
          break;
        }
        scanPos = nextClose.index + nextClose[0].length;
      }
    }
    if (depth > 0) break;
  }
  return blocks;
}

function extractMessagesFromSoap(xml: string): SriSoapMessage[] {
  const messages: SriSoapMessage[] = [];
  const mensajeriaScopes = extractBalancedBlocks(xml, 'mensajes');
  const blocks =
    mensajeriaScopes.length > 0
      ? mensajeriaScopes.flatMap((scope) => extractBalancedBlocks(scope, 'mensaje'))
      : extractBalancedBlocks(xml, 'mensaje');

  for (const block of blocks) {
    const innerMsg = extractTagValue(block, 'mensaje') ?? extractTagValue(block, 'tipo');
    const id = extractTagValue(block, 'identificador');
    const info = extractTagValue(block, 'informacionAdicional');
    const tipo = extractTagValue(block, 'tipo');
    if (innerMsg || id || info) {
      messages.push({
        identificador: id,
        mensaje: innerMsg || info || 'Mensaje SRI',
        informacionAdicional: info,
        tipo,
      });
    }
  }
  return messages;
}

export function parseRecepcionSoapResponse(soapXml: string): {
  estado: string;
  messages: SriSoapMessage[];
} {
  const estado = extractTagValue(soapXml, 'estado') || 'ERROR';
  const messages = extractMessagesFromSoap(soapXml);
  return { estado, messages };
}

export function parseAutorizacionSoapResponse(soapXml: string): {
  estado: string;
  numeroAutorizacion?: string;
  fechaAutorizacion?: string;
  comprobanteXml?: string;
  messages: SriSoapMessage[];
} {
  const autBlockMatch = soapXml.match(
    /<(?:[\w-]+:)?autorizacion>([\s\S]*?)<\/(?:[\w-]+:)?autorizacion>/i
  );
  const scope = autBlockMatch ? autBlockMatch[1] : soapXml;
  const estado = extractTagValue(scope, 'estado') || 'EN PROCESAMIENTO';
  const numeroAutorizacion = extractTagValue(scope, 'numeroAutorizacion');
  const fechaAutorizacion = extractTagValue(scope, 'fechaAutorizacion');
  const comprobanteXml = extractTagValue(scope, 'comprobante');
  const messages = extractMessagesFromSoap(scope);
  return {
    estado,
    numeroAutorizacion,
    fechaAutorizacion,
    comprobanteXml,
    messages,
  };
}

export async function testSriSoapConnection(
  ambiente: SriEnvCode
): Promise<{ ok: boolean; message: string; endpoint: string }> {
  const endpoint = SRI_ENDPOINTS[ambiente].recepcion;
  try {
    const res = await fetch(`${endpoint}?wsdl`, {
      method: 'GET',
      signal: AbortSignal.timeout(7000),
    });
    if (res.ok) {
      const text = await res.text();
      if (/definitions|wsdl|RecepcionComprobantesOffline/i.test(text)) {
        return {
          ok: true,
          endpoint,
          message: `Conexión exitosa con SRI (${ambiente === '2' ? 'Producción' : 'Pruebas'}). WSDL accesible.`,
        };
      }
    }
    return {
      ok: false,
      endpoint,
      message: `El servidor del SRI respondió HTTP ${res.status}.`,
    };
  } catch (err) {
    return {
      ok: false,
      endpoint,
      message: `No se pudo conectar con ${endpoint}: ${(err as Error).message}`,
    };
  }
}

export async function sendSignedXmlToSri(params: {
  signedXml: string;
  claveAcceso: string;
  ambiente: SriEnvCode;
}): Promise<SriEmissionResult> {
  const { recepcion, autorizacion } = SRI_ENDPOINTS[params.ambiente];
  const xmlBase64 = Buffer.from(params.signedXml, 'utf8').toString('base64');

  const recepcionEnvelope = [
    '<?xml version="1.0" encoding="UTF-8"?>',
    '<soapenv:Envelope xmlns:soapenv="http://schemas.xmlsoap.org/soap/envelope/" xmlns:ec="http://ec.gob.sri.ws.recepcion">',
    '  <soapenv:Header/>',
    '  <soapenv:Body>',
    '    <ec:validarComprobante>',
    `      <xml>${xmlBase64}</xml>`,
    '    </ec:validarComprobante>',
    '  </soapenv:Body>',
    '</soapenv:Envelope>',
  ].join('\n');

  let recResponseXml = '';
  try {
    const recRes = await fetch(recepcion, {
      method: 'POST',
      headers: {
        'Content-Type': 'text/xml; charset=utf-8',
        SOAPAction: '""',
      },
      body: recepcionEnvelope,
      signal: AbortSignal.timeout(12000),
    });
    recResponseXml = await recRes.text();
  } catch (err) {
    return {
      ok: false,
      status: 'pendiente',
      claveAcceso: params.claveAcceso,
      ambiente: params.ambiente,
      signedXml: params.signedXml,
      errorMessage: `No se pudo contactar al SRI (Recepción): ${(err as Error).message}`,
      messages: [
        {
          mensaje: 'Error de conexión con Web Service de Recepción SRI',
          informacionAdicional: (err as Error).message,
        },
      ],
    };
  }

  const recParsed = parseRecepcionSoapResponse(recResponseXml);
  const alreadyRegistered = recParsed.messages.some(
    (m) => m.identificador === '43' || m.identificador === '45'
  );

  if (recParsed.estado !== 'RECIBIDA' && !alreadyRegistered) {
    const summary =
      recParsed.messages
        .map((m) =>
          [m.identificador ? `[${m.identificador}]` : '', m.mensaje, m.informacionAdicional]
            .filter(Boolean)
            .join(' ')
        )
        .join(' | ') || `Comprobante devuelto por SRI (${recParsed.estado}).`;
    return {
      ok: false,
      status: 'devuelta',
      claveAcceso: params.claveAcceso,
      ambiente: params.ambiente,
      estadoSri: recParsed.estado,
      signedXml: params.signedXml,
      errorMessage: summary,
      messages: recParsed.messages,
    };
  }

  // Consultar Autorización (con breves reintentos porque el SRI procesa en ~1-2s)
  for (let attempt = 0; attempt < 3; attempt++) {
    if (attempt > 0) {
      await new Promise((resolve) => setTimeout(resolve, 1400));
    }
    const authResult = await checkSriAuthorization({
      claveAcceso: params.claveAcceso,
      ambiente: params.ambiente,
      signedXml: params.signedXml,
    });
    if (authResult.status === 'autorizada' || authResult.status === 'devuelta') {
      return authResult;
    }
  }

  return {
    ok: false,
    status: 'pendiente',
    claveAcceso: params.claveAcceso,
    ambiente: params.ambiente,
    estadoSri: 'EN PROCESAMIENTO',
    signedXml: params.signedXml,
    errorMessage:
      'Comprobante recibido por el SRI y en procesamiento. Puedes consultar su autorización en unos segundos.',
    messages: recParsed.messages,
  };
}

export async function checkSriAuthorization(params: {
  claveAcceso: string;
  ambiente: SriEnvCode;
  signedXml?: string;
}): Promise<SriEmissionResult> {
  if (!/^\d{49}$/.test(params.claveAcceso)) {
    throw new Error('La clave de acceso debe tener 49 dígitos.');
  }
  const { autorizacion } = SRI_ENDPOINTS[params.ambiente];
  const envelope = [
    '<?xml version="1.0" encoding="UTF-8"?>',
    '<soapenv:Envelope xmlns:soapenv="http://schemas.xmlsoap.org/soap/envelope/" xmlns:ec="http://ec.gob.sri.ws.autorizacion">',
    '  <soapenv:Header/>',
    '  <soapenv:Body>',
    '    <ec:autorizacionComprobante>',
    `      <claveAccesoComprobante>${params.claveAcceso}</claveAccesoComprobante>`,
    '    </ec:autorizacionComprobante>',
    '  </soapenv:Body>',
    '</soapenv:Envelope>',
  ].join('\n');

  try {
    const res = await fetch(autorizacion, {
      method: 'POST',
      headers: {
        'Content-Type': 'text/xml; charset=utf-8',
        SOAPAction: '""',
      },
      body: envelope,
      signal: AbortSignal.timeout(12000),
    });
    const authXml = await res.text();
    const parsed = parseAutorizacionSoapResponse(authXml);

    if (parsed.estado === 'AUTORIZADO') {
      return {
        ok: true,
        status: 'autorizada',
        claveAcceso: params.claveAcceso,
        numeroAutorizacion: parsed.numeroAutorizacion || params.claveAcceso,
        fechaAutorizacion: parsed.fechaAutorizacion,
        ambiente: params.ambiente,
        estadoSri: 'AUTORIZADO',
        signedXml: params.signedXml,
        authorizedXml: parsed.comprobanteXml || params.signedXml,
        messages: parsed.messages,
      };
    }

    if (parsed.estado === 'NO AUTORIZADO') {
      const summary =
        parsed.messages
          .map((m) =>
            [m.identificador ? `[${m.identificador}]` : '', m.mensaje, m.informacionAdicional]
              .filter(Boolean)
              .join(' ')
          )
          .join(' | ') || 'Comprobante NO AUTORIZADO por el SRI.';
      return {
        ok: false,
        status: 'devuelta',
        claveAcceso: params.claveAcceso,
        ambiente: params.ambiente,
        estadoSri: 'NO AUTORIZADO',
        signedXml: params.signedXml,
        errorMessage: summary,
        messages: parsed.messages,
      };
    }

    return {
      ok: false,
      status: 'pendiente',
      claveAcceso: params.claveAcceso,
      ambiente: params.ambiente,
      estadoSri: parsed.estado,
      signedXml: params.signedXml,
      errorMessage: 'El comprobante aún está en procesamiento en el SRI.',
      messages: parsed.messages,
    };
  } catch (err) {
    return {
      ok: false,
      status: 'pendiente',
      claveAcceso: params.claveAcceso,
      ambiente: params.ambiente,
      signedXml: params.signedXml,
      errorMessage: `Error consultando autorización SRI: ${(err as Error).message}`,
      messages: [],
    };
  }
}

export async function emitFacturaSriBackend(
  payload: SriInvoicePayload
): Promise<SriEmissionResult> {
  const { xml, claveAcceso } = generateFacturaXml(payload);
  const certRecord = readCertificateSecretFromVault();
  if (!certRecord) {
    return {
      ok: false,
      status: 'pendiente',
      claveAcceso,
      ambiente: payload.ambiente,
      signedXml: xml,
      errorMessage:
        'Falta cargar el certificado de firma electrónica (.p12) en Configuración → Firma Electrónica.',
      messages: [
        {
          mensaje: 'Firma electrónica no cargada en el servidor.',
        },
      ],
    };
  }
  const { signedXml } = signSriXmlWithP12(
    xml,
    certRecord.p12Base64,
    certRecord.password
  );
  return sendSignedXmlToSri({
    signedXml,
    claveAcceso,
    ambiente: payload.ambiente,
  });
}

export async function emitNotaCreditoSriBackend(
  payload: SriCreditNotePayload
): Promise<SriEmissionResult> {
  const { xml, claveAcceso } = generateNotaCreditoXml(payload);
  const certRecord = readCertificateSecretFromVault();
  if (!certRecord) {
    return {
      ok: false,
      status: 'pendiente',
      claveAcceso,
      ambiente: payload.ambiente,
      signedXml: xml,
      errorMessage:
        'Falta cargar el certificado de firma electrónica (.p12) en Configuración → Firma Electrónica.',
      messages: [
        {
          mensaje: 'Firma electrónica no cargada en el servidor.',
        },
      ],
    };
  }
  const { signedXml } = signSriXmlWithP12(
    xml,
    certRecord.p12Base64,
    certRecord.password
  );
  return sendSignedXmlToSri({
    signedXml,
    claveAcceso,
    ambiente: payload.ambiente,
  });
}
