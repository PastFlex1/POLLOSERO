import {
  CartItem,
  CreditNote,
  Order,
  SystemConfig,
} from '../types/pos';
import { roundMoney } from './posLogic';
import { apiFetch } from '../api/client';

export interface ServerCertificateMeta {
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

export interface SriEmissionClientResponse {
  ok: boolean;
  status: 'autorizada' | 'devuelta' | 'pendiente';
  claveAcceso: string;
  numeroAutorizacion?: string;
  fechaAutorizacion?: string;
  ambiente: '1' | '2';
  estadoSri?: string;
  signedXml?: string;
  authorizedXml?: string;
  errorMessage?: string;
  messages: {
    identificador?: string;
    mensaje: string;
    informacionAdicional?: string;
    tipo?: string;
  }[];
}

function getAmbienteCode(config: SystemConfig): '1' | '2' {
  return config.signature.environment === 'produccion' ? '2' : '1';
}

function resolveFormaPagoSri(order: Order, config: SystemConfig): string {
  const found = config.paymentMethods.find((p) => p.key === order.paymentMethod);
  if (found?.sriCode) return found.sriCode;
  if (order.paymentMethod === 'tarjeta') return '19';
  if (order.paymentMethod === 'transferencia') return '20';
  return '01';
}

function buildCompanyPayload(config: SystemConfig) {
  const activeEp =
    config.emissionPoints.find((ep) => ep.active) ?? config.emissionPoints[0];
  return {
    estab: activeEp?.establishment ?? '001',
    ptoEmi: activeEp?.emissionPoint ?? '001',
    company: {
      ruc: config.company.ruc,
      razonSocial: config.company.legalName,
      nombreComercial: config.company.commercialName,
      dirMatriz: config.company.address,
      dirEstablecimiento:
        config.company.branchAddress || config.company.address,
      obligadoContabilidad: (config.company.accountingRequired
        ? 'SI'
        : 'NO') as 'SI' | 'NO',
      contribuyenteEspecial: config.company.contribuyenteEspecial || undefined,
      agenteRetencion: config.company.agenteRetencion || undefined,
      regimenTributario: config.company.taxRegime,
      artesanoCalificado: config.company.artesanoCalificado,
    },
  };
}

/**
 * Construye las líneas <detalle> garantizando cuadratura matemática exacta al centavo
 * exigida por la validación XSD/negocio del SRI (precioUnitario * cantidad - descuento = precioTotalSinImpuesto).
 */
export function buildSriLineItems(params: {
  items: CartItem[];
  discountPercent: number;
  discountAmount?: number;
  taxRate: number;
  pricesIncludeTax: boolean;
  taxSriCode?: string;
  targetTotal: number;
}) {
  const {
    items,
    discountPercent,
    discountAmount = 0,
    taxRate,
    pricesIncludeTax,
    taxSriCode,
    targetTotal,
  } = params;
  const divisor = pricesIncludeTax && taxRate > 0 ? 1 + taxRate / 100 : 1;
  const safeDiscountPct = Math.min(100, Math.max(0, discountPercent || 0));
  const targetDiscTotalExcl = discountAmount > 0 ? roundMoney(discountAmount / divisor) : 0;
  const grossLinesExcl = items.map((item) => {
    const qty = Math.max(0.01, Number(item.quantity) || 1);
    return roundMoney((item.unitPrice / divisor) * qty);
  });
  const sumGrossExcl = roundMoney(grossLinesExcl.reduce((a, b) => a + b, 0));

  let allocatedDiscExcl = 0;
  const built = items.map((item, idx) => {
    const qty = Math.max(0.01, Number(item.quantity) || 1);
    const unitExcl = item.unitPrice / divisor;
    const grossLineExcl = grossLinesExcl[idx];
    let lineDiscount: number;
    if (targetDiscTotalExcl > 0 && sumGrossExcl > 0) {
      if (idx === items.length - 1) {
        lineDiscount = roundMoney(
          Math.min(grossLineExcl, Math.max(0, targetDiscTotalExcl - allocatedDiscExcl))
        );
      } else {
        lineDiscount = roundMoney(
          Math.min(grossLineExcl, (targetDiscTotalExcl * grossLineExcl) / sumGrossExcl)
        );
      }
      allocatedDiscExcl = roundMoney(allocatedDiscExcl + lineDiscount);
    } else {
      lineDiscount = roundMoney((grossLineExcl * safeDiscountPct) / 100);
    }
    const base = roundMoney(Math.max(0, grossLineExcl - lineDiscount));
    const unitRounded = Math.round((unitExcl + Number.EPSILON) * 1_000_000) / 1_000_000;
    const recalculatedDiscount = roundMoney(
      Math.max(0, roundMoney(unitRounded * qty) - base)
    );
    const taxVal = roundMoney((base * taxRate) / 100);

    const itemTitle = item.variant ? `${item.name} - ${item.variant}` : item.name;
    return {
      codigoPrincipal: item.productId || 'ITEM',
      descripcion: item.note ? `${itemTitle} (${item.note})` : itemTitle,
      cantidad: qty,
      precioUnitario: unitRounded,
      descuento: recalculatedDiscount,
      precioTotalSinImpuesto: base,
      impuestos: [
        {
          codigo: '2',
          codigoPorcentaje: taxSriCode,
          tarifa: taxRate,
          baseImponible: base,
          valor: taxVal,
        },
      ],
    };
  });

  const totalSinImpuestos = roundMoney(
    built.reduce((s, r) => s + r.precioTotalSinImpuesto, 0)
  );
  const totalDescuento = roundMoney(built.reduce((s, r) => s + r.descuento, 0));
  let totalTax = roundMoney(
    built.reduce((s, r) => s + (r.impuestos[0]?.valor ?? 0), 0)
  );

  // Ajustar diferencia de 1 centavo por redondeo en el último ítem para cuadrar exacto con targetTotal
  const computedTotal = roundMoney(totalSinImpuestos + totalTax);
  const diff = roundMoney(targetTotal - computedTotal);
  if (Math.abs(diff) > 0 && Math.abs(diff) <= 0.05 && built.length > 0) {
    const last = built[built.length - 1];
    if (taxRate > 0) {
      last.impuestos[0].valor = roundMoney(Math.max(0, last.impuestos[0].valor + diff));
    } else {
      last.precioTotalSinImpuesto = roundMoney(
        Math.max(0, last.precioTotalSinImpuesto + diff)
      );
      last.impuestos[0].baseImponible = last.precioTotalSinImpuesto;
      last.precioUnitario =
        Math.round(
          ((last.precioTotalSinImpuesto + last.descuento) / last.cantidad +
            Number.EPSILON) *
            1_000_000
        ) / 1_000_000;
    }
    totalTax = roundMoney(
      built.reduce((s, r) => s + (r.impuestos[0]?.valor ?? 0), 0)
    );
  }

  const finalSinImp = roundMoney(
    built.reduce((s, r) => s + r.precioTotalSinImpuesto, 0)
  );
  const importeTotal = roundMoney(finalSinImp + totalTax);

  return {
    items: built,
    totalSinImpuestos: finalSinImp,
    totalDescuento,
    taxAmount: totalTax,
    importeTotal,
  };
}

export async function getServerSriCertificate(): Promise<ServerCertificateMeta | null> {
  try {
    const res = await apiFetch('/api/sri/certificate');
    if (!res.ok) return null;
    const data = await res.json();
    return data.certificate || null;
  } catch {
    return null;
  }
}

export async function uploadServerSriCertificate(params: {
  fileName: string;
  p12Base64: string;
  password: string;
}): Promise<{ ok: boolean; certificate?: ServerCertificateMeta; error?: string }> {
  const res = await apiFetch('/api/sri/certificate', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(params),
  });
  return res.json();
}

export async function deleteServerSriCertificate(): Promise<boolean> {
  const res = await apiFetch('/api/sri/certificate', { method: 'DELETE' });
  const data = await res.json();
  return Boolean(data?.ok);
}

export async function testSriServerConnection(
  ambiente: '1' | '2'
): Promise<{ ok: boolean; message: string; endpoint?: string }> {
  const res = await apiFetch('/api/sri/test-connection', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ ambiente }),
  });
  return res.json();
}

export async function emitFacturaToSri(params: {
  order: Order;
  config: SystemConfig;
}): Promise<SriEmissionClientResponse> {
  const { order, config } = params;
  const ambiente = getAmbienteCode(config);
  const { estab: defaultEstab, ptoEmi: defaultPto, company } =
    buildCompanyPayload(config);

  const parts = order.invoiceNumber.split('-');
  const estab = parts.length === 3 ? parts[0] : defaultEstab;
  const ptoEmi = parts.length === 3 ? parts[1] : defaultPto;
  const secuencial = parts.length === 3 ? parts[2] : String(order.folio);

  const taxRate = order.taxRate ?? 15;
  const matchedTax =
    config.taxes.find((t) => Math.round(t.rate) === Math.round(taxRate)) ??
    config.taxes.find((t) => t.isDefault);

  const linesResult = buildSriLineItems({
    items: order.items,
    discountPercent: order.discountPercent || 0,
    discountAmount: order.discountAmount || 0,
    taxRate,
    pricesIncludeTax: config.admin.pricesIncludeTax,
    taxSriCode: matchedTax?.sriCode,
    targetTotal: order.total,
  });

  const extraInfo: { nombre: string; valor: string }[] = [];
  if (order.promotionName) {
    extraInfo.push({ nombre: 'Promocion', valor: order.promotionName });
  }

  const res = await apiFetch('/api/sri/emit-invoice', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      ambiente,
      estab,
      ptoEmi,
      secuencial,
      fechaEmision: order.createdAt,
      claveAcceso: order.accessKey || undefined,
      company,
      buyer: {
        identificacion: order.customerIdentification || '9999999999999',
        razonSocial: order.customerName || 'CONSUMIDOR FINAL',
        direccion: order.deliveryAddress || undefined,
        email: order.customerEmail || undefined,
        telefono: order.customerPhone || undefined,
      },
      totalSinImpuestos: linesResult.totalSinImpuestos,
      totalDescuento: linesResult.totalDescuento,
      propina: 0,
      importeTotal: linesResult.importeTotal,
      formaPagoSri: resolveFormaPagoSri(order, config),
      items: linesResult.items,
      ...(extraInfo.length > 0 ? { infoAdicional: extraInfo } : {}),
    }),
  });

  return res.json();
}

export async function emitNotaCreditoToSri(params: {
  creditNote: Pick<
    CreditNote,
    | 'creditNoteNumber'
    | 'accessKey'
    | 'createdAt'
    | 'affectedInvoiceNumber'
    | 'affectedInvoiceDate'
    | 'customerIdentification'
    | 'customerName'
    | 'customerEmail'
    | 'reason'
    | 'items'
    | 'taxRate'
    | 'total'
  >;
  config: SystemConfig;
}): Promise<SriEmissionClientResponse> {
  const { creditNote, config } = params;
  const ambiente = getAmbienteCode(config);
  const { estab: defaultEstab, ptoEmi: defaultPto, company } =
    buildCompanyPayload(config);

  const parts = creditNote.creditNoteNumber.split('-');
  const estab = parts.length === 3 ? parts[0] : defaultEstab;
  const ptoEmi = parts.length === 3 ? parts[1] : defaultPto;
  const secuencial = parts.length === 3 ? parts[2] : '1';

  const taxRate = creditNote.taxRate ?? 15;
  const matchedTax =
    config.taxes.find((t) => Math.round(t.rate) === Math.round(taxRate)) ??
    config.taxes.find((t) => t.isDefault);

  const linesResult = buildSriLineItems({
    items: creditNote.items,
    discountPercent: 0,
    taxRate,
    pricesIncludeTax: config.admin.pricesIncludeTax,
    taxSriCode: matchedTax?.sriCode,
    targetTotal: creditNote.total,
  });

  const res = await apiFetch('/api/sri/emit-credit-note', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      ambiente,
      estab,
      ptoEmi,
      secuencial,
      fechaEmision: creditNote.createdAt,
      claveAcceso: creditNote.accessKey || undefined,
      company,
      buyer: {
        identificacion: creditNote.customerIdentification || '9999999999999',
        razonSocial: creditNote.customerName || 'CONSUMIDOR FINAL',
        email: creditNote.customerEmail || undefined,
      },
      codDocModificado: '01',
      numDocModificado: creditNote.affectedInvoiceNumber,
      fechaEmisionDocSustento: creditNote.affectedInvoiceDate,
      motivo: creditNote.reason,
      totalSinImpuestos: linesResult.totalSinImpuestos,
      valorModificacion: linesResult.importeTotal,
      items: linesResult.items,
    }),
  });

  return res.json();
}

export async function checkSriAuthorizationByKey(
  claveAcceso: string,
  ambiente: '1' | '2',
  signedXml?: string
): Promise<SriEmissionClientResponse> {
  const res = await apiFetch('/api/sri/check-authorization', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ claveAcceso, ambiente, signedXml }),
  });
  return res.json();
}

export function downloadXmlFile(xml: string, filename: string): void {
  const blob = new Blob([xml], { type: 'application/xml;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  a.click();
  URL.revokeObjectURL(url);
}
