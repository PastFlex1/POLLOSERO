import { jsPDF } from 'jspdf';
import type { Purchase, Supplier, SystemConfig } from '../types/pos';
import { encodeCode128 } from './code128';
import { calculatePurchaseTotals, roundMoney } from './posLogic';
import { getTaxRegimeLabel } from './sriConfigLogic';

const num2 = (n: number | undefined | null): string => (Number(n) || 0).toFixed(2);
const money = (n: number | undefined | null): string => `$${num2(n)}`;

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

export function purchasePaymentDescription(
  method: Purchase['paymentMethod'],
  config?: SystemConfig
): string {
  const matched = config?.paymentMethods.find((p) => p.key === method);
  const code =
    matched?.sriCode ||
    (method === 'tarjeta' ? '19' : method === 'transferencia' ? '20' : '01');

  if (code === '01') return '01 - SIN UTILIZACIÓN DEL SISTEMA FINANCIERO';
  if (code === '19') return '19 - TARJETA DE CRÉDITO';
  if (code === '20') return '20 - OTROS CON UTILIZACIÓN DEL SISTEMA FINANCIERO';
  return `${code} - ${(matched?.name || method).toUpperCase()}`;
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

  doc.setFillColor(0, 0, 0);
  for (const bar of encoded.bars) {
    doc.rect(x + bar.x * moduleW, y, bar.width * moduleW, barHeight, 'F');
  }
}

export function buildPurchaseRidePdfDoc(
  purchase: Purchase,
  supplier?: Supplier,
  config?: SystemConfig
): jsPDF {
  const doc = new jsPDF({
    orientation: 'portrait',
    unit: 'mm',
    format: 'a4',
  });

  const margin = 8;
  const pageW = 210;
  const pageH = 297;
  const contentW = pageW - margin * 2; // 194 mm
  const leftColW = 91;
  const colGap = 5;
  const rightColX = margin + leftColW + colGap;
  const rightColW = contentW - leftColW - colGap; // 98 mm

  const topY = 9;
  const headerH = 84;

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

  doc.setDrawColor(0, 0, 0);
  doc.setTextColor(0, 0, 0);
  doc.setLineWidth(0.32);

  // ==================== 1. BLOQUE SUPERIOR IZQUIERDO: LOGO + EMISOR ====================
  const logoAreaH = 32;
  if (company?.logoUrl && company.logoUrl.startsWith('data:image/')) {
    try {
      const fmt = company.logoUrl.includes('image/png')
        ? 'PNG'
        : company.logoUrl.includes('image/webp')
        ? 'WEBP'
        : 'JPEG';
      doc.addImage(company.logoUrl, fmt, margin + 22, topY + 1, 46, logoAreaH - 4);
    } catch {
      // Fallback limpio si la imagen falla
    }
  } else {
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(14);
    const titleLines = doc.splitTextToSize(commercialName, leftColW - 8);
    doc.text(titleLines.slice(0, 2), margin + leftColW / 2, topY + 16, {
      align: 'center',
    });
  }

  const emitterBoxY = topY + logoAreaH + 2;
  const emitterBoxH = headerH - logoAreaH - 2;
  doc.roundedRect(margin, emitterBoxY, leftColW, emitterBoxH, 2.5, 2.5);

  let ey = emitterBoxY + 6.5;
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(9.2);
  const legalLines = doc.splitTextToSize(legalName, leftColW - 7);
  doc.text(legalLines.slice(0, 2), margin + 3.5, ey);
  ey += legalLines.slice(0, 2).length * 4 + 1.5;

  if (commercialName && commercialName !== legalName) {
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(8.8);
    const commLines = doc.splitTextToSize(commercialName, leftColW - 7);
    doc.text(commLines.slice(0, 1), margin + 3.5, ey);
    ey += 4.5;
  }

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(7.5);
  doc.text('Dirección Matriz:', margin + 3.5, ey);
  ey += 3.5;
  const matLines = doc.splitTextToSize(dirMatriz, leftColW - 7);
  doc.text(matLines.slice(0, 2), margin + 3.5, ey);
  ey += matLines.slice(0, 2).length * 3.3 + 1.5;

  doc.text('Dirección Sucursal:', margin + 3.5, ey);
  ey += 3.5;
  const sucLines = doc.splitTextToSize(dirSucursal, leftColW - 7);
  doc.text(sucLines.slice(0, 2), margin + 3.5, ey);

  const footerMetaY = emitterBoxY + emitterBoxH - 4.2;
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(7.5);
  doc.text(`OBLIGADO A LLEVAR CONTABILIDAD: ${obligado}`, margin + 3.5, footerMetaY);
  if (regimeLabel && footerMetaY - ey > 6) {
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(7);
    const regLines = doc.splitTextToSize(regimeLabel, leftColW - 7);
    doc.text(regLines[0], margin + 3.5, footerMetaY - 4);
  }

  // ==================== 2. BLOQUE SUPERIOR DERECHO: ORDEN DE COMPRA ====================
  doc.roundedRect(rightColX, topY, rightColW, headerH, 2.5, 2.5);

  let ry = topY + 7.5;
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(10.5);
  doc.text(`R.U.C.: ${ruc}`, rightColX + 4.5, ry);

  ry += 7.5;
  doc.setFontSize(12);
  doc.text('ORDEN DE COMPRA', rightColX + 4.5, ry);

  ry += 6.5;
  doc.setFontSize(9.5);
  doc.text(`No. Factura Ref.: ${purchase.invoiceNumber}`, rightColX + 4.5, ry);

  ry += 6.5;
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(7.8);
  doc.text('CÓDIGO INTERNO DE COMPRA:', rightColX + 4.5, ry);
  ry += 4.3;
  doc.setFont('courier', 'bold');
  doc.setFontSize(8.2);
  doc.text(purchase.id.toUpperCase(), rightColX + 4.5, ry);

  const labelX = rightColX + 4.5;
  const valX = rightColX + 43;

  ry += 7.5;
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(7.8);
  doc.text('FECHA DE REGISTRO:', labelX, ry);
  doc.setFont('helvetica', 'normal');
  doc.text(fmtDateTime(purchase.createdAt), valX, ry);

  ry += 6;
  doc.setFont('helvetica', 'bold');
  doc.text('ESTADO:', labelX, ry);
  doc.setFont('helvetica', 'normal');
  doc.text(purchase.status === 'registrada' ? 'REGISTRADA' : 'ANULADA', valX, ry);

  ry += 6;
  doc.setFont('helvetica', 'bold');
  doc.text('FORMA DE PAGO:', labelX, ry);
  doc.setFont('helvetica', 'normal');
  doc.text(purchase.paymentMethod.toUpperCase(), valX, ry);

  const barcodeText = (purchase.invoiceNumber || purchase.id).replace(/[^A-Za-z0-9-]/g, '');
  const barcodeY = topY + headerH - 19.5;
  drawCode128InPdf(doc, barcodeText || purchase.id, rightColX + 8, barcodeY, rightColW - 16, 11.5);
  doc.setFont('courier', 'normal');
  doc.setFontSize(7);
  doc.text(purchase.invoiceNumber || purchase.id, rightColX + rightColW / 2, barcodeY + 15.2, {
    align: 'center',
  });

  // ==================== 3. RECUADRO PROVEEDOR ====================
  let y = topY + headerH + 4;
  const supplierH = 26;
  doc.roundedRect(margin, y, contentW, supplierH, 2.2, 2.2);

  const supName = supplier?.name || purchase.supplierName || 'Proveedor';
  const supRuc = supplier?.ruc || '—';
  const supAddr = supplier?.address || 'Sin dirección registrada';
  const supPhone = supplier?.phone || '—';
  const supEmail = supplier?.email || '—';
  const supCat = supplier?.category || 'Insumos / Mercadería';

  const sLeftX = margin + 3.5;
  const sValX = margin + 45;
  const sRightLblX = margin + 122;
  const sRightValX = margin + 148;

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(7.8);
  doc.text('Proveedor / Razón Social:', sLeftX, y + 6);
  doc.setFont('helvetica', 'bold');
  const supNameLines = doc.splitTextToSize(supName, 74);
  doc.text(supNameLines[0], sValX, y + 6);

  doc.setFont('helvetica', 'normal');
  doc.text('R.U.C. Proveedor:', sLeftX, y + 12);
  doc.setFont('helvetica', 'bold');
  doc.text(supRuc, sValX, y + 12);

  doc.setFont('helvetica', 'normal');
  doc.text('Fecha de Emisión:', sLeftX, y + 18);
  doc.setFont('helvetica', 'bold');
  doc.text(fmtDate(purchase.createdAt), sValX, y + 18);

  doc.setFont('helvetica', 'normal');
  doc.text('Dirección:', sLeftX, y + 23.5);
  const sAddrLines = doc.splitTextToSize(supAddr, 76);
  doc.text(sAddrLines[0], sValX, y + 23.5);

  doc.text('Rubro:', sRightLblX, y + 6);
  const catLines = doc.splitTextToSize(supCat, 42);
  doc.text(catLines[0], sRightValX, y + 6);

  doc.text('Teléfono:', sRightLblX, y + 12);
  doc.text(supPhone, sRightValX, y + 12);

  doc.text('Correo:', sRightLblX, y + 18);
  const mailLines = doc.splitTextToSize(supEmail, 42);
  doc.text(mailLines[0], sRightValX, y + 18);

  // ==================== 4. TABLA DE DETALLES ====================
  y += supplierH + 4;

  const cols: Array<{ key: string; label: string; w: number; align: 'left' | 'right' | 'center' }> = [
    { key: 'sku', label: 'Cód. SKU', w: 20, align: 'center' },
    { key: 'cant', label: 'Cantidad', w: 18, align: 'center' },
    { key: 'desc', label: 'Descripción', w: 72, align: 'left' },
    { key: 'cUnit', label: 'Costo Unit.', w: 24, align: 'right' },
    { key: 'ivaPct', label: 'IVA %', w: 16, align: 'center' },
    { key: 'ivaUsd', label: 'IVA ($)', w: 20, align: 'right' },
    { key: 'pTot', label: 'Subtotal', w: 24, align: 'right' },
  ]; // Suma = 194 mm exacto

  const drawDetailsHeader = (currY: number): number => {
    const hdrH = 9.5;
    let cx = margin;
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(7.2);
    for (const c of cols) {
      doc.rect(cx, currY, c.w, hdrH);
      doc.text(c.label, cx + c.w / 2, currY + hdrH / 2 + 1.2, { align: 'center' });
      cx += c.w;
    }
    return currY + hdrH;
  };

  y = drawDetailsHeader(y);

  const fallbackRate =
    purchase.subtotal > 0
      ? Math.round((purchase.taxAmount / purchase.subtotal) * 100)
      : 15;
  const totals = calculatePurchaseTotals(purchase.items, fallbackRate);
  const bottomBlockReservedH = 74;
  const bottomTargetY = pageH - margin - bottomBlockReservedH;

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(7.5);

  for (const item of purchase.items) {
    const lineRate =
      item.taxRate !== undefined && Number.isFinite(item.taxRate)
        ? Math.max(0, item.taxRate)
        : fallbackRate;
    const lineSub = roundMoney(item.quantity * item.unitCost);
    const lineTax = lineRate === 0 ? 0 : roundMoney((lineSub * lineRate) / 100);
    const descLines = doc.splitTextToSize(item.productName, cols[2].w - 3);
    const rowH = Math.max(9, descLines.length * 3.8 + 3.2);

    if (y + rowH > pageH - margin - 14) {
      doc.addPage();
      y = drawDetailsHeader(margin + 2);
    }

    const rowValues: Record<string, string | string[]> = {
      sku: `#${item.sku}`,
      cant: Number(item.quantity).toFixed(2),
      desc: descLines,
      cUnit: money(item.unitCost),
      ivaPct: `${lineRate}%`,
      ivaUsd: money(lineTax),
      pTot: money(lineSub),
    };

    let cx = margin;
    for (const c of cols) {
      doc.rect(cx, y, c.w, rowH);
      const val = rowValues[c.key];
      if (Array.isArray(val)) {
        doc.text(val, cx + 1.5, y + 4.4);
      } else if (c.align === 'right') {
        doc.text(val, cx + c.w - 1.5, y + rowH / 2 + 1.2, { align: 'right' });
      } else if (c.align === 'center') {
        doc.text(val, cx + c.w / 2, y + rowH / 2 + 1.2, { align: 'center' });
      } else {
        doc.text(val, cx + 1.5, y + rowH / 2 + 1.2);
      }
      cx += c.w;
    }
    y += rowH;
  }

  if (y < bottomTargetY - 4) {
    const fillerH = bottomTargetY - 4 - y;
    let cx = margin;
    for (const c of cols) {
      doc.rect(cx, y, c.w, fillerH);
      cx += c.w;
    }
    y = bottomTargetY;
  } else {
    y += 4;
    if (y + bottomBlockReservedH > pageH - margin) {
      doc.addPage();
      y = margin + 4;
    }
  }

  // ==================== 5. SECCIÓN INFERIOR: INFO ADICIONAL + PAGO | TOTALES ====================
  const infoW = 110;
  const totX = margin + infoW + 5;
  const totW = contentW - infoW - 5; // 79 mm

  const infoHdrH = 7;
  doc.rect(margin, y, infoW, infoHdrH);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(8.2);
  doc.text('Información Adicional', margin + infoW / 2, y + 4.8, { align: 'center' });

  const infoEntries: [string, string][] = [
    ['Factura Proveedor:', purchase.invoiceNumber],
    ['Contacto Proveedor:', supplier?.contactName || supName],
    ['Observaciones:', purchase.notes || 'Sin observaciones adicionales'],
  ];

  const infoBodyH = Math.max(22, infoEntries.length * 6 + 6);
  doc.rect(margin, y + infoHdrH, infoW, infoBodyH);

  let iy = y + infoHdrH + 5.5;
  for (const [lbl, val] of infoEntries) {
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(7.6);
    doc.text(lbl, margin + 3, iy);
    doc.setFont('helvetica', 'normal');
    const wrappedVal = doc.splitTextToSize(val, infoW - 38);
    doc.text(wrappedVal[0], margin + 36, iy);
    iy += 6;
  }

  const payY = y + infoHdrH + infoBodyH + 4;
  const payCol1W = 80;
  const payCol2W = infoW - payCol1W;
  const payHdrH = 6.5;

  doc.rect(margin, payY, payCol1W, payHdrH);
  doc.rect(margin + payCol1W, payY, payCol2W, payHdrH);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(7.8);
  doc.text('Forma de pago', margin + payCol1W / 2, payY + 4.4, { align: 'center' });
  doc.text('Valor', margin + payCol1W + payCol2W / 2, payY + 4.4, { align: 'center' });

  const payDesc = purchasePaymentDescription(purchase.paymentMethod, config);
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(7.3);
  const payLines = doc.splitTextToSize(payDesc, payCol1W - 4);
  const payBodyH = Math.max(8, payLines.length * 3.6 + 3.6);

  doc.rect(margin, payY + payHdrH, payCol1W, payBodyH);
  doc.rect(margin + payCol1W, payY + payHdrH, payCol2W, payBodyH);
  doc.text(payLines, margin + 2, payY + payHdrH + 4.4);
  doc.text(num2(totals.total), margin + payCol1W + payCol2W - 2.5, payY + payHdrH + payBodyH / 2 + 1.2, {
    align: 'right',
  });

  // 5B. Resumen de impuestos y totales (Derecha)
  const totLblW = 54;
  const totValW = totW - totLblW;
  const rowH = 5.8;

  const summaryRows: Array<{ label: string; value: string; bold?: boolean }> = [];
  for (const b of totals.byRate) {
    summaryRows.push({
      label: b.rate === 0 ? 'SUBTOTAL SIN IVA (0%)' : `SUBTOTAL IVA ${b.rate}%`,
      value: num2(b.subtotal),
    });
  }
  const taxedBuckets = totals.byRate.filter((b) => b.rate > 0);
  if (taxedBuckets.length === 0) {
    summaryRows.push({ label: 'IVA 0%', value: num2(0) });
  } else {
    for (const b of taxedBuckets) {
      summaryRows.push({ label: `IVA ${b.rate}%`, value: num2(b.taxAmount) });
    }
  }
  summaryRows.push({ label: 'VALOR TOTAL', value: num2(totals.total), bold: true });

  let ty = y;
  for (const r of summaryRows) {
    doc.rect(totX, ty, totLblW, rowH);
    doc.rect(totX + totLblW, ty, totValW, rowH);
    doc.setFont('helvetica', r.bold ? 'bold' : 'normal');
    doc.setFontSize(r.bold ? 8.2 : 7.3);
    doc.text(r.label, totX + 2, ty + 4.1);
    doc.text(r.value, totX + totW - 2, ty + 4.1, { align: 'right' });
    ty += rowH;
  }

  return doc;
}

export function downloadPurchaseRidePdf(
  purchase: Purchase,
  supplier?: Supplier,
  config?: SystemConfig
): void {
  const doc = buildPurchaseRidePdfDoc(purchase, supplier, config);
  const safeName = (purchase.invoiceNumber || purchase.id).replace(/[^A-Za-z0-9-_]/g, '_');
  doc.save(`ORDEN_COMPRA_RIDE_${safeName}.pdf`);
}
