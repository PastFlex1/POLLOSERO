import { jsPDF } from 'jspdf';
import type { Order, SystemConfig } from '../types/pos';
import { encodeCode128 } from './code128';
import { formatPaymentLabel, roundMoney } from './posLogic';
import { getTaxRegimeLabel } from './sriConfigLogic';

const money = (n: number | undefined | null): string => {
  const v = Number(n) || 0;
  return `$${v.toFixed(2)}`;
};

const fmtDate = (iso?: string): string =>
  iso
    ? new Date(iso).toLocaleDateString('es-EC', {
        day: '2-digit',
        month: '2-digit',
        year: 'numeric',
      })
    : '—';

const fmtDateTime = (iso?: string): string =>
  iso
    ? new Date(iso).toLocaleString('es-EC', {
        day: '2-digit',
        month: '2-digit',
        year: 'numeric',
        hour: '2-digit',
        minute: '2-digit',
        second: '2-digit',
        hour12: false,
      })
    : '—';

function sriPaymentCode(order: Order, config?: SystemConfig): string {
  const matched = config?.paymentMethods.find((p) => p.key === order.paymentMethod);
  if (matched?.sriCode) return matched.sriCode;
  if (order.paymentMethod === 'tarjeta') return '19';
  if (order.paymentMethod === 'transferencia') return '20';
  return '01';
}

function drawCode128InPdf(
  doc: jsPDF,
  value: string,
  x: number,
  y: number,
  maxWidth: number,
  barHeight: number
) {
  const encoded = encodeCode128(value);
  if (!encoded.bars.length || encoded.totalModules === 0) return;

  const moduleW = maxWidth / encoded.totalModules;
  doc.setFillColor(255, 255, 255);
  doc.rect(x, y, maxWidth, barHeight, 'F');

  doc.setFillColor(15, 23, 42);
  for (const bar of encoded.bars) {
    doc.rect(x + bar.x * moduleW, y + 0.5, bar.width * moduleW, barHeight - 1, 'F');
  }
}

export function buildInvoiceRidePdfDoc(
  order: Order,
  config?: SystemConfig
): jsPDF {
  const doc = new jsPDF({
    orientation: 'portrait',
    unit: 'mm',
    format: 'a4',
  });

  const margin = 12;
  const pageW = 210;
  const contentW = pageW - margin * 2;
  const leftBoxW = 90;
  const rightBoxX = margin + leftBoxW + 4;
  const rightBoxW = contentW - leftBoxW - 4;
  const topY = 12;
  const headerH = 74;

  const company = config?.company;
  const commercialName = company?.commercialName || 'MI EMPRESA';
  const legalName = company?.legalName || commercialName;
  const ruc = company?.ruc || 'Sin RUC';
  const dirMatriz = company?.address || '—';
  const dirSucursal = company?.branchAddress || dirMatriz;
  const obligado = company?.accountingRequired ? 'SI' : 'NO';
  const regimeLabel = company?.taxRegime
    ? getTaxRegimeLabel(company.taxRegime, company.taxRegimeOther)
    : undefined;
  const envLabel =
    config?.signature?.environment === 'produccion' ? 'PRODUCCIÓN' : 'PRUEBAS';

  // ---- Cuadro Izquierdo: Logo + Datos del Emisor ----
  let logoOffsetY = topY + 4;
  if (company?.logoUrl && company.logoUrl.startsWith('data:image/')) {
    try {
      const fmt = company.logoUrl.includes('image/png')
        ? 'PNG'
        : company.logoUrl.includes('image/webp')
        ? 'WEBP'
        : 'JPEG';
      doc.addImage(company.logoUrl, fmt, margin + 2, topY + 1, 28, 18);
      logoOffsetY = topY + 21;
    } catch {
      // Continuar sin logo si el formato embebido no es soportado
    }
  }

  doc.setDrawColor(203, 213, 225);
  doc.setLineWidth(0.35);
  doc.roundedRect(margin, logoOffsetY, leftBoxW, topY + headerH - logoOffsetY, 2, 2);

  let ly = logoOffsetY + 5;
  doc.setTextColor(15, 23, 42);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(9.5);
  const legalLines = doc.splitTextToSize(legalName.toUpperCase(), leftBoxW - 6);
  doc.text(legalLines, margin + 3, ly);
  ly += legalLines.length * 4 + 1;

  if (commercialName && commercialName.toUpperCase() !== legalName.toUpperCase()) {
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(8);
    doc.setTextColor(71, 85, 105);
    const commLines = doc.splitTextToSize(commercialName.toUpperCase(), leftBoxW - 6);
    doc.text(commLines, margin + 3, ly);
    ly += commLines.length * 3.5 + 1.5;
  }

  const addEmitterLine = (label: string, val: string) => {
    if (ly > topY + headerH - 3) return;
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(7.2);
    doc.setTextColor(51, 65, 85);
    doc.text(label, margin + 3, ly);
    const labelW = doc.getTextWidth(`${label} `);
    doc.setFont('helvetica', 'normal');
    doc.setTextColor(15, 23, 42);
    const wrapped = doc.splitTextToSize(val, Math.max(25, leftBoxW - 6 - labelW));
    doc.text(wrapped[0] || '', margin + 3 + labelW, ly);
    ly += 3.8;
    for (let i = 1; i < wrapped.length && ly <= topY + headerH - 3; i++) {
      doc.text(wrapped[i], margin + 3, ly);
      ly += 3.6;
    }
  };

  addEmitterLine('Dir. Matriz:', dirMatriz);
  addEmitterLine('Dir. Sucursal:', dirSucursal);
  if (company?.contribuyenteEspecial) {
    addEmitterLine('Contribuyente Especial Nro.:', company.contribuyenteEspecial);
  }
  addEmitterLine('Obligado a llevar Contabilidad:', obligado);
  if (company?.agenteRetencion) {
    addEmitterLine('Agente de Retención Res. No.:', company.agenteRetencion);
  }
  if (regimeLabel) {
    addEmitterLine('Régimen:', regimeLabel);
  }

  // ---- Cuadro Derecho: Datos Tributarios SRI + Código de Barras ----
  doc.setDrawColor(203, 213, 225);
  doc.roundedRect(rightBoxX, topY, rightBoxW, headerH, 2, 2);

  let ry = topY + 6;
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(9.5);
  doc.setTextColor(15, 23, 42);
  doc.text(`R.U.C.: ${ruc}`, rightBoxX + 4, ry);

  ry += 5.5;
  doc.setFontSize(11);
  doc.setTextColor(194, 65, 12);
  doc.text('F A C T U R A', rightBoxX + 4, ry);

  ry += 5;
  doc.setFontSize(9);
  doc.setTextColor(15, 23, 42);
  doc.text(`No.  ${order.invoiceNumber}`, rightBoxX + 4, ry);

  ry += 5.5;
  doc.setFontSize(7.2);
  doc.setTextColor(71, 85, 105);
  doc.text('NÚMERO DE AUTORIZACIÓN:', rightBoxX + 4, ry);
  ry += 3.6;
  doc.setFont('courier', 'bold');
  doc.setFontSize(6.6);
  doc.setTextColor(15, 23, 42);
  const authNum = order.sriAuthorizationNumber || order.accessKey || 'PENDIENTE';
  doc.text(doc.splitTextToSize(authNum, rightBoxW - 8), rightBoxX + 4, ry);

  ry += 5.5;
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(7.2);
  doc.setTextColor(71, 85, 105);
  doc.text('FECHA Y HORA DE AUTORIZACIÓN:', rightBoxX + 4, ry);
  ry += 3.6;
  doc.setFont('helvetica', 'normal');
  doc.setTextColor(15, 23, 42);
  doc.text(
    order.sriAuthorizationDate ? fmtDateTime(order.sriAuthorizationDate) : fmtDateTime(order.createdAt),
    rightBoxX + 4,
    ry
  );

  ry += 4.8;
  doc.setFont('helvetica', 'bold');
  doc.text(`AMBIENTE: ${envLabel}`, rightBoxX + 4, ry);
  doc.text('EMISIÓN: NORMAL', rightBoxX + rightBoxW / 2 + 2, ry);

  ry += 4.8;
  doc.setTextColor(71, 85, 105);
  doc.text('CLAVE DE ACCESO:', rightBoxX + 4, ry);
  ry += 1.5;

  if (order.accessKey) {
    drawCode128InPdf(doc, order.accessKey, rightBoxX + 4, ry, rightBoxW - 8, 12.5);
    ry += 15.2;
    doc.setFont('courier', 'bold');
    doc.setFontSize(6.3);
    doc.setTextColor(15, 23, 42);
    doc.text(order.accessKey, rightBoxX + rightBoxW / 2, ry, { align: 'center' });
  } else {
    ry += 5;
    doc.setFont('helvetica', 'italic');
    doc.text('Sin clave de acceso generada', rightBoxX + 4, ry);
  }

  // ---- Recuadro Comprador ----
  let y = topY + headerH + 4;
  const buyerH = 19;
  doc.setDrawColor(203, 213, 225);
  doc.roundedRect(margin, y, contentW, buyerH, 2, 2);

  doc.setFontSize(7.8);
  doc.setFont('helvetica', 'bold');
  doc.setTextColor(71, 85, 105);
  doc.text('Razón Social / Nombres:', margin + 3, y + 5.5);
  doc.setFont('helvetica', 'normal');
  doc.setTextColor(15, 23, 42);
  doc.text(
    doc.splitTextToSize(order.customerName || 'CONSUMIDOR FINAL', 105)[0] || '',
    margin + 39,
    y + 5.5
  );

  doc.setFont('helvetica', 'bold');
  doc.setTextColor(71, 85, 105);
  doc.text('RUC / Cédula:', margin + 132, y + 5.5);
  doc.setFont('courier', 'bold');
  doc.setTextColor(15, 23, 42);
  doc.text(order.customerIdentification || '9999999999999', margin + 153, y + 5.5);

  doc.setFont('helvetica', 'bold');
  doc.setTextColor(71, 85, 105);
  doc.text('Fecha Emisión:', margin + 3, y + 11.2);
  doc.setFont('helvetica', 'normal');
  doc.setTextColor(15, 23, 42);
  doc.text(fmtDate(order.createdAt), margin + 27, y + 11.2);

  doc.setFont('helvetica', 'bold');
  doc.setTextColor(71, 85, 105);
  doc.text('Dirección:', margin + 62, y + 11.2);
  doc.setFont('helvetica', 'normal');
  doc.setTextColor(15, 23, 42);
  doc.text(
    doc.splitTextToSize(order.deliveryAddress || '—', 105)[0] || '—',
    margin + 78,
    y + 11.2
  );

  doc.setFont('helvetica', 'bold');
  doc.setTextColor(71, 85, 105);
  doc.text('Comanda:', margin + 3, y + 16.5);
  doc.setFont('courier', 'bold');
  doc.setTextColor(15, 23, 42);
  doc.text(`#${order.folio}`, margin + 20, y + 16.5);

  if (order.customerEmail) {
    doc.setFont('helvetica', 'bold');
    doc.setTextColor(71, 85, 105);
    doc.text('Correo:', margin + 62, y + 16.5);
    doc.setFont('helvetica', 'normal');
    doc.setTextColor(15, 23, 42);
    doc.text(order.customerEmail, margin + 75, y + 16.5);
  }

  // ---- Tabla de Detalles ----
  y += buyerH + 4;
  const colCod = margin + 2;
  const colCant = margin + 22;
  const colDesc = margin + 38;
  const colUnit = margin + 135;
  const colDescAmt = margin + 157;
  const colTotal = margin + contentW - 3;

  const drawTableHeader = (currY: number) => {
    doc.setFillColor(241, 245, 249);
    doc.setDrawColor(203, 213, 225);
    doc.rect(margin, currY, contentW, 7, 'FD');
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(7.5);
    doc.setTextColor(30, 41, 59);
    doc.text('Cod.', colCod, currY + 4.7);
    doc.text('Cant.', colCant, currY + 4.7);
    doc.text('Descripción', colDesc, currY + 4.7);
    doc.text('P. Unit.', colUnit, currY + 4.7, { align: 'right' });
    doc.text('Desc.', colDescAmt, currY + 4.7, { align: 'right' });
    doc.text('Subtotal', colTotal, currY + 4.7, { align: 'right' });
    return currY + 7;
  };

  y = drawTableHeader(y);

  const taxRate = order.taxRate ?? 15;
  const pricesIncludeTax = config?.admin?.pricesIncludeTax !== false;
  const divisor = pricesIncludeTax && taxRate > 0 ? 1 + taxRate / 100 : 1;
  const discPct = Math.min(100, Math.max(0, order.discountPercent || 0));

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(7.8);

  for (const item of order.items) {
    const unitSinIva = item.unitPrice / divisor;
    const grossLine = roundMoney(unitSinIva * item.quantity);
    const discLine = roundMoney((grossLine * discPct) / 100);
    const netLine = roundMoney(grossLine - discLine);
    const descText = item.note ? `${item.name} (${item.note})` : item.name;
    const descLines = doc.splitTextToSize(descText, 78);
    const rowH = Math.max(6.2, descLines.length * 3.8 + 2.5);

    if (y + rowH > 228) {
      doc.addPage();
      y = drawTableHeader(14);
    }

    doc.setDrawColor(226, 232, 240);
    doc.rect(margin, y, contentW, rowH);
    doc.setTextColor(15, 23, 42);
    doc.setFont('courier', 'normal');
    doc.text(String(item.productId || 'ITEM').slice(0, 10), colCod, y + 4.2);
    doc.text(String(item.quantity), colCant, y + 4.2);
    doc.setFont('helvetica', 'normal');
    doc.text(descLines, colDesc, y + 4.2);
    doc.setFont('courier', 'normal');
    doc.text(money(unitSinIva), colUnit, y + 4.2, { align: 'right' });
    doc.text(money(discLine), colDescAmt, y + 4.2, { align: 'right' });
    doc.text(money(netLine), colTotal, y + 4.2, { align: 'right' });

    y += rowH;
  }

  // ---- Sección Inferior: Info Adicional / Pago + Totales SRI ----
  y += 5;
  if (y > 230) {
    doc.addPage();
    y = 16;
  }

  const infoW = 104;
  const totX = margin + infoW + 4;
  const totW = contentW - infoW - 4;

  // Bloque Info Adicional & Forma de Pago
  doc.setDrawColor(203, 213, 225);
  doc.roundedRect(margin, y, infoW, 38, 2, 2);
  let iy = y + 5;
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(7.8);
  doc.setTextColor(30, 41, 59);
  doc.text('INFORMACIÓN ADICIONAL Y FORMA DE PAGO', margin + 3, iy);

  iy += 5;
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(7.4);
  doc.setTextColor(51, 65, 85);
  const pagoLabel = formatPaymentLabel(order.paymentMethod);
  const pagoCode = sriPaymentCode(order, config);
  doc.text(`Forma de Pago SRI: ${pagoCode} - ${pagoLabel} (${money(order.total)})`, margin + 3, iy);

  if (order.paymentBank) {
    iy += 4.2;
    doc.text(`Banco / Entidad: ${order.paymentBank}`, margin + 3, iy);
  }
  if (order.paymentReference) {
    iy += 4.2;
    doc.text(`Nro. Comprobante: ${order.paymentReference}`, margin + 3, iy);
  }
  if (order.customerPhone) {
    iy += 4.2;
    doc.text(`Teléfono: ${order.customerPhone}`, margin + 3, iy);
  }
  if (order.customerEmail) {
    iy += 4.2;
    doc.text(`Email: ${order.customerEmail}`, margin + 3, iy);
  }

  // Bloque Totales SRI
  const subTax = taxRate > 0 ? order.subtotalBeforeTax : 0;
  const subZero = taxRate === 0 ? order.subtotalBeforeTax : 0;
  const discTotal =
    order.discountAmount > 0 ? roundMoney(order.discountAmount / divisor) : 0;

  const summaryRows: [string, string, boolean?][] = [
    [`SUBTOTAL ${taxRate > 0 ? `${taxRate}%` : 'IVA'}`, money(subTax)],
    ['SUBTOTAL 0%', money(subZero)],
    ['SUBTOTAL SIN IMPUESTOS', money(order.subtotalBeforeTax)],
    ['TOTAL DESCUENTO', money(discTotal)],
    [`IVA ${taxRate}%`, money(order.taxAmount)],
    ['PROPINA', money(0)],
    ['VALOR TOTAL', money(order.total), true],
  ];

  let ty = y;
  for (const [label, val, bold] of summaryRows) {
    const h = bold ? 7 : 5.6;
    if (bold) {
      doc.setFillColor(255, 247, 237);
      doc.setDrawColor(242, 107, 33);
      doc.rect(totX, ty, totW, h, 'FD');
      doc.setFont('helvetica', 'bold');
      doc.setFontSize(8.5);
      doc.setTextColor(194, 65, 12);
    } else {
      doc.setDrawColor(203, 213, 225);
      doc.rect(totX, ty, totW, h);
      doc.setFont('helvetica', 'normal');
      doc.setFontSize(7.4);
      doc.setTextColor(51, 65, 85);
    }
    doc.text(label, totX + 2.5, ty + (bold ? 4.8 : 3.9));
    doc.setFont('courier', bold ? 'bold' : 'normal');
    doc.text(val, totX + totW - 2.5, ty + (bold ? 4.8 : 3.9), { align: 'right' });
    ty += h;
  }

  return doc;
}

export function downloadInvoiceRidePdf(
  order: Order,
  config?: SystemConfig
): void {
  const doc = buildInvoiceRidePdfDoc(order, config);
  doc.save(`RIDE_${order.invoiceNumber}.pdf`);
}
