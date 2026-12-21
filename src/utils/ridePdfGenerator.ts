import { jsPDF } from 'jspdf';
import type { CreditNote, Order, SystemConfig } from '../types/pos';
import { encodeCode128 } from './code128';
import { roundMoney } from './posLogic';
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

function sriPaymentDescription(order: Order, config?: SystemConfig): string {
  const matched = config?.paymentMethods.find((p) => p.key === order.paymentMethod);
  const code =
    matched?.sriCode ||
    (order.paymentMethod === 'tarjeta'
      ? '19'
      : order.paymentMethod === 'transferencia'
      ? '20'
      : '01');

  if (code === '01') return '01 - SIN UTILIZACIÓN DEL SISTEMA FINANCIERO';
  if (code === '19') return '19 - TARJETA DE CRÉDITO';
  if (code === '20') return '20 - OTROS CON UTILIZACIÓN DEL SISTEMA FINANCIERO';
  return `${code} - ${(matched?.name || order.paymentMethod).toUpperCase()}`;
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

export async function normalizeLogoDataUrlForPdf(
  logoUrl?: string
): Promise<string | undefined> {
  if (
    !logoUrl ||
    !logoUrl.startsWith('data:image/webp') ||
    typeof document === 'undefined'
  ) {
    return logoUrl;
  }
  return new Promise((resolve) => {
    const img = new Image();
    img.onload = () => {
      try {
        const canvas = document.createElement('canvas');
        canvas.width = img.naturalWidth || img.width || 512;
        canvas.height = img.naturalHeight || img.height || 512;
        const ctx = canvas.getContext('2d');
        if (!ctx) {
          resolve(logoUrl);
          return;
        }
        ctx.drawImage(img, 0, 0);
        resolve(canvas.toDataURL('image/png'));
      } catch {
        resolve(logoUrl);
      }
    };
    img.onerror = () => resolve(logoUrl);
    img.src = logoUrl;
  });
}

export async function withPngLogoConfig(
  config?: SystemConfig
): Promise<SystemConfig | undefined> {
  const logoUrl = config?.company?.logoUrl;
  if (!config || !logoUrl || !logoUrl.startsWith('data:image/webp')) {
    return config;
  }
  const pngLogo = await normalizeLogoDataUrlForPdf(logoUrl);
  if (!pngLogo || pngLogo === logoUrl) return config;
  return {
    ...config,
    company: { ...config.company, logoUrl: pngLogo },
  };
}

export function drawCompanyLogoInPdf(
  doc: jsPDF,
  logoUrl: string,
  boxX: number,
  boxY: number,
  boxW: number,
  boxH: number
): boolean {
  try {
    const fmt = logoUrl.includes('image/png')
      ? 'PNG'
      : logoUrl.includes('image/webp')
      ? 'WEBP'
      : 'JPEG';
    const props = doc.getImageProperties(logoUrl);
    const iw = props?.width || boxW;
    const ih = props?.height || boxH;
    const scale = Math.min(boxW / iw, boxH / ih);
    const drawW = Math.max(1, iw * scale);
    const drawH = Math.max(1, ih * scale);
    const dx = boxX + (boxW - drawW) / 2;
    const dy = boxY + (boxH - drawH) / 2;
    doc.addImage(logoUrl, fmt, dx, dy, drawW, drawH);
    return true;
  } catch {
    return false;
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

  // Márgenes estrechos para aprovechar toda la hoja A4 (210 x 297 mm)
  const margin = 8;
  const pageW = 210;
  const pageH = 297;
  const contentW = pageW - margin * 2; // 194 mm
  const leftColW = 91;
  const colGap = 5;
  const rightColX = margin + leftColW + colGap;
  const rightColW = contentW - leftColW - colGap; // 98 mm

  const topY = 9;
  const headerH = 92;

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

  doc.setDrawColor(0, 0, 0);
  doc.setTextColor(0, 0, 0);
  doc.setLineWidth(0.32);

  // ==================== 1. BLOQUE SUPERIOR IZQUIERDO: LOGO + EMISOR ====================
  const logoAreaH = 36;
  const drewLogo =
    Boolean(company?.logoUrl && company.logoUrl.startsWith('data:image/')) &&
    drawCompanyLogoInPdf(doc, company!.logoUrl!, margin + 2, topY + 0.5, leftColW - 4, logoAreaH - 1.5);
  if (!drewLogo) {
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(14);
    const logoText = doc.splitTextToSize(commercialName.toUpperCase(), leftColW - 10);
    doc.text(logoText, margin + leftColW / 2, topY + 18, { align: 'center' });
  }

  const emitterBoxY = topY + logoAreaH + 2;
  const emitterBoxH = topY + headerH - emitterBoxY;
  doc.roundedRect(margin, emitterBoxY, leftColW, emitterBoxH, 2.5, 2.5);

  let ly = emitterBoxY + 6.5;
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(9.5);
  const legalLines = doc.splitTextToSize(legalName.toUpperCase(), leftColW - 8);
  doc.text(legalLines, margin + 4, ly);
  ly += legalLines.length * 4.2 + 1;

  if (commercialName && commercialName.toUpperCase() !== legalName.toUpperCase()) {
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(9);
    const commLines = doc.splitTextToSize(commercialName.toUpperCase(), leftColW - 8);
    doc.text(commLines, margin + 4, ly);
    ly += commLines.length * 4 + 1.5;
  }

  const drawStackedAddr = (label: string, val: string) => {
    if (ly > emitterBoxY + emitterBoxH - 12) return;
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(7.5);
    doc.text(label, margin + 4, ly);
    ly += 3.6;
    const lines = doc.splitTextToSize(val, leftColW - 8);
    doc.text(lines, margin + 4, ly);
    ly += lines.length * 3.5 + 1.5;
  };

  drawStackedAddr('Dirección Matriz:', dirMatriz);
  drawStackedAddr('Dirección Sucursal:', dirSucursal);

  if (company?.contribuyenteEspecial && ly <= emitterBoxY + emitterBoxH - 12) {
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(7.2);
    doc.text(`Contribuyente Especial Nro: ${company.contribuyenteEspecial}`, margin + 4, ly);
    ly += 3.8;
  }
  if (company?.agenteRetencion && ly <= emitterBoxY + emitterBoxH - 10) {
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(7.2);
    doc.text(`Agente de Retención Res. Nro: ${company.agenteRetencion}`, margin + 4, ly);
    ly += 3.8;
  }
  if (regimeLabel && ly <= emitterBoxY + emitterBoxH - 8) {
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(7.2);
    doc.text(regimeLabel, margin + 4, ly);
  }

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(8);
  doc.text(`OBLIGADO A LLEVAR CONTABILIDAD: ${obligado}`, margin + 4, emitterBoxY + emitterBoxH - 4);

  // ==================== 2. BLOQUE SUPERIOR DERECHO: DATOS SRI ====================
  doc.roundedRect(rightColX, topY, rightColW, headerH, 2.5, 2.5);

  let ry = topY + 8;
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(10.5);
  doc.text(`R.U.C.: ${ruc}`, rightColX + 5, ry);

  ry += 7.5;
  doc.setFontSize(13);
  doc.text('FACTURA', rightColX + 5, ry);

  ry += 6.5;
  doc.setFontSize(10.5);
  doc.text(`No. ${order.invoiceNumber}`, rightColX + 5, ry);

  ry += 7;
  doc.setFontSize(8.2);
  doc.text('NÚMERO DE AUTORIZACIÓN:', rightColX + 5, ry);
  ry += 4.5;
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(7.5);
  const authNum = order.sriAuthorizationNumber || order.accessKey || 'PENDIENTE';
  doc.text(authNum, rightColX + 5, ry);

  ry += 7.5;
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(8);
  const valColX = rightColX + 43;
  doc.text('FECHA Y HORA', rightColX + 5, ry);
  ry += 3.8;
  doc.text('AUTORIZACIÓN:', rightColX + 5, ry);
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(8);
  doc.text(
    order.sriAuthorizationDate ? fmtDateTime(order.sriAuthorizationDate) : fmtDateTime(order.createdAt),
    valColX,
    ry
  );

  ry += 6.5;
  doc.setFont('helvetica', 'bold');
  doc.text('AMBIENTE:', rightColX + 5, ry);
  doc.setFont('helvetica', 'normal');
  doc.text(envLabel, valColX, ry);

  ry += 6.5;
  doc.setFont('helvetica', 'bold');
  doc.text('EMISIÓN:', rightColX + 5, ry);
  doc.setFont('helvetica', 'normal');
  doc.text('NORMAL', valColX, ry);

  ry += 5;
  if (order.accessKey) {
    drawCode128InPdf(doc, order.accessKey, rightColX + 5, ry, rightColW - 10, 14);
    ry += 17;
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(7.2);
    doc.text(order.accessKey, rightColX + rightColW / 2, ry, { align: 'center' });
  } else {
    doc.setFont('helvetica', 'italic');
    doc.setFontSize(7.5);
    doc.text('Clave de acceso pendiente', rightColX + 5, ry + 6);
  }

  // ==================== 3. RECUADRO COMPRADOR ====================
  let y = topY + headerH + 3.5;
  const buyerH = 26;
  doc.roundedRect(margin, y, contentW, buyerH, 2.2, 2.2);

  const bValX = margin + 52;
  const bRightLblX = margin + 125;
  const bRightValX = margin + 154;

  doc.setFontSize(8);
  doc.setFont('helvetica', 'normal');
  doc.text('Razón Social / Nombres y Apellidos:', margin + 4, y + 6);
  doc.setFont('helvetica', 'bold');
  doc.text(
    doc.splitTextToSize(order.customerName || 'CONSUMIDOR FINAL', 70)[0] || '',
    bValX,
    y + 6
  );
  doc.setFont('helvetica', 'normal');
  doc.text('Placa / Matrícula:', bRightLblX, y + 6);

  doc.text('Identificación:', margin + 4, y + 11.8);
  doc.setFont('helvetica', 'bold');
  doc.text(order.customerIdentification || '9999999999999', bValX, y + 11.8);
  doc.setFont('helvetica', 'normal');
  doc.text('Guía:', bRightLblX, y + 11.8);
  doc.text(`Comanda #${order.folio}`, bRightValX, y + 11.8);

  doc.text('Fecha:', margin + 4, y + 17.6);
  doc.setFont('helvetica', 'bold');
  doc.text(fmtDate(order.createdAt), bValX, y + 17.6);

  doc.setFont('helvetica', 'normal');
  doc.text('Dirección:', margin + 4, y + 23.2);
  doc.text(
    doc.splitTextToSize(order.deliveryAddress || '—', contentW - 58)[0] || '—',
    bValX,
    y + 23.2
  );

  // ==================== 4. TABLA DE DETALLES (10 COLUMNAS OFICIALES SRI) ====================
  y += buyerH + 3.5;

  // Anchos exactos sumando contentW = 194 mm
  const cols = [
    { key: 'codP', w: 18, h1: 'Cod.', h2: 'Principal', align: 'left' as const },
    { key: 'codA', w: 16, h1: 'Cod.', h2: 'Auxiliar', align: 'left' as const },
    { key: 'cant', w: 15, h1: 'Cantidad', h2: '', align: 'left' as const },
    { key: 'desc', w: 37, h1: 'Descripción', h2: '', align: 'left' as const },
    { key: 'detA', w: 20, h1: 'Detalle', h2: 'Adicional', align: 'left' as const },
    { key: 'pUnit', w: 19, h1: 'Precio', h2: 'Unitario', align: 'right' as const },
    { key: 'sub', w: 15, h1: 'Subsidio', h2: '', align: 'right' as const },
    { key: 'pSinSub', w: 20, h1: 'Precio sin', h2: 'Subsidio', align: 'right' as const },
    { key: 'dcto', w: 16, h1: 'Descuento', h2: '', align: 'right' as const },
    { key: 'pTot', w: 18, h1: 'Precio', h2: 'Total', align: 'right' as const },
  ];

  const drawDetailsHeader = (currY: number): number => {
    const hdrH = 10;
    let cx = margin;
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(7.2);
    for (const c of cols) {
      doc.rect(cx, currY, c.w, hdrH);
      const centerX = cx + c.w / 2;
      if (c.h2) {
        doc.text(c.h1, centerX, currY + 4, { align: 'center' });
        doc.text(c.h2, centerX, currY + 7.8, { align: 'center' });
      } else {
        doc.text(c.h1, centerX, currY + 6, { align: 'center' });
      }
      cx += c.w;
    }
    return currY + hdrH;
  };

  const tableStartY = y;
  y = drawDetailsHeader(tableStartY);

  const taxRate = order.taxRate ?? 15;
  const pricesIncludeTax = config?.admin?.pricesIncludeTax !== false;
  const divisor = pricesIncludeTax && taxRate > 0 ? 1 + taxRate / 100 : 1;
  const discPct = Math.min(100, Math.max(0, order.discountPercent || 0));
  const targetDiscTotalExcl =
    order.discountAmount > 0 ? roundMoney(order.discountAmount / divisor) : 0;
  const grossLinesExcl = order.items.map((item) =>
    roundMoney((item.unitPrice / divisor) * item.quantity)
  );
  const sumGrossExcl = roundMoney(grossLinesExcl.reduce((a, b) => a + b, 0));

  // Espacio reservado al bloque inferior para ocupar toda la hoja A4
  const bottomBlockReservedH = 88;
  const bottomTargetY = pageH - margin - bottomBlockReservedH; // ~201 mm

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(7.3);

  let allocatedDiscExcl = 0;
  for (let idx = 0; idx < order.items.length; idx++) {
    const item = order.items[idx];
    const unitSinIva = item.unitPrice / divisor;
    const grossLine = grossLinesExcl[idx];
    let discLine: number;
    if (targetDiscTotalExcl > 0 && sumGrossExcl > 0) {
      if (idx === order.items.length - 1) {
        discLine = roundMoney(
          Math.min(grossLine, Math.max(0, targetDiscTotalExcl - allocatedDiscExcl))
        );
      } else {
        discLine = roundMoney(
          Math.min(grossLine, (targetDiscTotalExcl * grossLine) / sumGrossExcl)
        );
      }
      allocatedDiscExcl = roundMoney(allocatedDiscExcl + discLine);
    } else {
      discLine = roundMoney((grossLine * discPct) / 100);
    }
    const netLine = roundMoney(Math.max(0, grossLine - discLine));

    const codeStr = String(item.productId || 'ITEM').slice(0, 10);
    const descLabel = item.variant ? `${item.name} (${item.variant})` : item.name;
    const descLines = doc.splitTextToSize(descLabel, cols[3].w - 3);
    const noteLines = item.note ? doc.splitTextToSize(item.note, cols[4].w - 3) : [];
    const maxLines = Math.max(1, descLines.length, noteLines.length);
    const rowH = Math.max(9.5, maxLines * 3.6 + 3.5);

    if (y + rowH > pageH - margin - 14) {
      doc.addPage();
      y = drawDetailsHeader(margin + 2);
    }

    const rowValues: Record<string, string | string[]> = {
      codP: codeStr,
      codA: codeStr,
      cant: Number(item.quantity).toFixed(2),
      desc: descLines,
      detA: noteLines.length > 0 ? noteLines : '',
      pUnit: money(unitSinIva),
      sub: '0.00',
      pSinSub: '0.00',
      dcto: money(discLine),
      pTot: money(netLine),
    };

    let cx = margin;
    for (const c of cols) {
      doc.rect(cx, y, c.w, rowH);
      const val = rowValues[c.key];
      if (Array.isArray(val)) {
        doc.text(val, cx + 1.5, y + 4.4);
      } else if (c.align === 'right') {
        doc.text(val, cx + c.w - 1.5, y + rowH / 2 + 1.2, { align: 'right' });
      } else {
        doc.text(val, cx + 1.5, y + rowH / 2 + 1.2);
      }
      cx += c.w;
    }
    y += rowH;
  }

  // Si la tabla terminó por encima del área inferior, extendemos las divisiones verticales
  // hasta bottomTargetY - 4 para que el diseño llene toda la hoja A4 limpiamente.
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

  // ==================== 5. SECCIÓN INFERIOR: INFO ADICIONAL + PAGO | TOTALES SRI ====================
  const infoW = 110;
  const totX = margin + infoW + 5;
  const totW = contentW - infoW - 5; // 79 mm

  // 5A. Información Adicional (Izquierda arriba)
  const infoHdrH = 7;
  doc.rect(margin, y, infoW, infoHdrH);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(8.2);
  doc.text('Información Adicional', margin + infoW / 2, y + 4.8, { align: 'center' });

  const infoEntries: [string, string][] = [];
  if (order.customerEmail) infoEntries.push(['email:', order.customerEmail]);
  if (order.customerPhone) infoEntries.push(['teléfono:', order.customerPhone]);
  infoEntries.push(['Comanda:', `#${order.folio}`]);
  if (order.promotionName) infoEntries.push(['Promoción:', order.promotionName]);
  if (order.paymentBank) infoEntries.push(['Banco / Entidad:', order.paymentBank]);
  if (order.paymentReference) infoEntries.push(['Comp. No:', order.paymentReference]);

  const infoBodyH = Math.max(20, infoEntries.length * 4.8 + 4);
  doc.rect(margin, y + infoHdrH, infoW, infoBodyH);

  let iy = y + infoHdrH + 5;
  doc.setFontSize(7.6);
  for (const [lbl, val] of infoEntries) {
    const boldRow = lbl === 'Comp. No:';
    doc.setFont('helvetica', boldRow ? 'bold' : 'normal');
    doc.text(lbl, margin + 2.5, iy);
    doc.text(val, margin + 42, iy);
    iy += 4.6;
  }

  // 5B. Forma de pago | Valor (Izquierda abajo)
  const payY = y + infoHdrH + infoBodyH + 4.5;
  const payCol1W = 80;
  const payCol2W = infoW - payCol1W;
  const payHdrH = 7;

  doc.rect(margin, payY, payCol1W, payHdrH);
  doc.rect(margin + payCol1W, payY, payCol2W, payHdrH);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(8);
  doc.text('Forma de pago', margin + payCol1W / 2, payY + 4.8, { align: 'center' });
  doc.text('Valor', margin + payCol1W + payCol2W / 2, payY + 4.8, { align: 'center' });

  const payDesc = sriPaymentDescription(order, config);
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(7.6);
  const payLines = doc.splitTextToSize(payDesc, payCol1W - 4);
  const payBodyH = Math.max(11, payLines.length * 4 + 4.5);

  doc.rect(margin, payY + payHdrH, payCol1W, payBodyH);
  doc.rect(margin + payCol1W, payY + payHdrH, payCol2W, payBodyH);
  doc.text(payLines, margin + 2.5, payY + payHdrH + 5);
  doc.text(num2(order.total), margin + infoW - 2.5, payY + payHdrH + payBodyH / 2 + 1.2, {
    align: 'right',
  });

  // 5C. Tabla de Totales SRI (Derecha)
  const subTax = taxRate > 0 ? order.subtotalBeforeTax : 0;
  const discTotal =
    order.discountAmount > 0 ? roundMoney(order.discountAmount / divisor) : 0;

  const totLabelW = 54;
  const totValW = totW - totLabelW;
  const summaryRows: [string, string, boolean?][] = [
    [`SUBTOTAL ${taxRate > 0 ? `${taxRate}%` : 'IVA'}`, num2(subTax)],
    ['SUBTOTAL NO OBJETO DE IVA', num2(0)],
    ['SUBTOTAL EXENTO DE IVA', num2(0)],
    ['SUBTOTAL SIN IMPUESTOS', num2(order.subtotalBeforeTax)],
    ['TOTAL DESCUENTO', num2(discTotal)],
    ['ICE', num2(0)],
    ['IRBPNR', num2(0)],
    [`IVA ${taxRate}%`, num2(order.taxAmount)],
    ['PROPINA', num2(0)],
    ['VALOR TOTAL', num2(order.total), true],
  ];

  let ty = y;
  const rowTotH = 5.9;
  for (const [label, val, isTotal] of summaryRows) {
    doc.rect(totX, ty, totLabelW, rowTotH);
    doc.rect(totX + totLabelW, ty, totValW, rowTotH);
    doc.setFont('helvetica', isTotal ? 'bold' : 'normal');
    doc.setFontSize(isTotal ? 8.2 : 7.5);
    doc.text(label, totX + 2, ty + 4.2);
    doc.text(val, totX + totW - 2, ty + 4.2, { align: 'right' });
    ty += rowTotH;
  }

  // Recuadro inferior de Subsidio (igual al formato SRI)
  ty += 3;
  const subBoxH = 12.5;
  doc.rect(totX, ty, totW, subBoxH);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(7.6);
  doc.text('VALOR TOTAL SIN SUBSIDIO', totX + 2, ty + 4.8);
  doc.text('0.00', totX + totW - 2, ty + 4.8, { align: 'right' });
  doc.text('AHORRO POR SUBSIDIO:', totX + 2, ty + 9.8);
  doc.text('0.00', totX + totW - 2, ty + 9.8, { align: 'right' });

  return doc;
}

export async function downloadInvoiceRidePdf(
  order: Order,
  config?: SystemConfig
): Promise<void> {
  const safeConfig = await withPngLogoConfig(config);
  const doc = buildInvoiceRidePdfDoc(order, safeConfig);
  doc.save(`RIDE_${order.invoiceNumber}.pdf`);
}

export function buildCreditNoteRidePdfDoc(
  nc: CreditNote,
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
  const contentW = pageW - margin * 2;
  const leftColW = 91;
  const colGap = 5;
  const rightColX = margin + leftColW + colGap;
  const rightColW = contentW - leftColW - colGap;

  const topY = 9;
  const headerH = 92;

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

  doc.setDrawColor(0, 0, 0);
  doc.setTextColor(0, 0, 0);
  doc.setLineWidth(0.32);

  // Logo + Emisor
  const logoAreaH = 36;
  const drewNcLogo =
    Boolean(company?.logoUrl && company.logoUrl.startsWith('data:image/')) &&
    drawCompanyLogoInPdf(doc, company!.logoUrl!, margin + 2, topY + 0.5, leftColW - 4, logoAreaH - 1.5);
  if (!drewNcLogo) {
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(14);
    const logoText = doc.splitTextToSize(commercialName.toUpperCase(), leftColW - 10);
    doc.text(logoText, margin + leftColW / 2, topY + 18, { align: 'center' });
  }

  const emitterBoxY = topY + logoAreaH + 2;
  const emitterBoxH = topY + headerH - emitterBoxY;
  doc.roundedRect(margin, emitterBoxY, leftColW, emitterBoxH, 2.5, 2.5);

  let ly = emitterBoxY + 6.5;
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(9.5);
  const legalLines = doc.splitTextToSize(legalName.toUpperCase(), leftColW - 8);
  doc.text(legalLines, margin + 4, ly);
  ly += legalLines.length * 4.2 + 1;

  if (commercialName && commercialName.toUpperCase() !== legalName.toUpperCase()) {
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(9);
    const commLines = doc.splitTextToSize(commercialName.toUpperCase(), leftColW - 8);
    doc.text(commLines, margin + 4, ly);
    ly += commLines.length * 4 + 1.5;
  }

  const drawStackedAddr = (label: string, val: string) => {
    if (ly > emitterBoxY + emitterBoxH - 12) return;
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(7.5);
    doc.text(label, margin + 4, ly);
    ly += 3.6;
    const lines = doc.splitTextToSize(val, leftColW - 8);
    doc.text(lines, margin + 4, ly);
    ly += lines.length * 3.5 + 1.5;
  };
  drawStackedAddr('Dirección Matriz:', dirMatriz);
  drawStackedAddr('Dirección Sucursal:', dirSucursal);

  if (regimeLabel && ly <= emitterBoxY + emitterBoxH - 8) {
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(7.2);
    doc.text(regimeLabel, margin + 4, ly);
  }
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(8);
  doc.text(`OBLIGADO A LLEVAR CONTABILIDAD: ${obligado}`, margin + 4, emitterBoxY + emitterBoxH - 4);

  // Bloque derecho SRI Nota de Crédito
  doc.roundedRect(rightColX, topY, rightColW, headerH, 2.5, 2.5);
  let ry = topY + 8;
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(10.5);
  doc.text(`R.U.C.: ${ruc}`, rightColX + 5, ry);

  ry += 7.5;
  doc.setFontSize(13);
  doc.text('NOTA DE CRÉDITO', rightColX + 5, ry);

  ry += 6.5;
  doc.setFontSize(10.5);
  doc.text(`No. ${nc.creditNoteNumber}`, rightColX + 5, ry);

  ry += 7;
  doc.setFontSize(8.2);
  doc.text('NÚMERO DE AUTORIZACIÓN:', rightColX + 5, ry);
  ry += 4.5;
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(7.5);
  doc.text(nc.authorizationNumber || nc.accessKey || 'PENDIENTE', rightColX + 5, ry);

  ry += 7.5;
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(8);
  const valColX = rightColX + 43;
  doc.text('FECHA Y HORA', rightColX + 5, ry);
  ry += 3.8;
  doc.text('AUTORIZACIÓN:', rightColX + 5, ry);
  doc.setFont('helvetica', 'normal');
  doc.text(
    nc.authorizationDate ? fmtDateTime(nc.authorizationDate) : fmtDateTime(nc.createdAt),
    valColX,
    ry
  );

  ry += 6.5;
  doc.setFont('helvetica', 'bold');
  doc.text('AMBIENTE:', rightColX + 5, ry);
  doc.setFont('helvetica', 'normal');
  doc.text(envLabel, valColX, ry);

  ry += 6.5;
  doc.setFont('helvetica', 'bold');
  doc.text('EMISIÓN:', rightColX + 5, ry);
  doc.setFont('helvetica', 'normal');
  doc.text('NORMAL', valColX, ry);

  ry += 5;
  if (nc.accessKey) {
    drawCode128InPdf(doc, nc.accessKey, rightColX + 5, ry, rightColW - 10, 14);
    ry += 17;
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(7.2);
    doc.text(nc.accessKey, rightColX + rightColW / 2, ry, { align: 'center' });
  }

  // Bloque Comprador + Documento que modifica
  let y = topY + headerH + 3.5;
  const buyerH = 34;
  doc.roundedRect(margin, y, contentW, buyerH, 2.2, 2.2);

  const bValX = margin + 58;
  doc.setFontSize(8);
  doc.setFont('helvetica', 'normal');
  doc.text('Razón Social / Nombres:', margin + 4, y + 6);
  doc.setFont('helvetica', 'bold');
  doc.text(doc.splitTextToSize(nc.customerName || 'CLIENTE', 78)[0] || '', bValX, y + 6);

  doc.setFont('helvetica', 'normal');
  doc.text('Identificación:', margin + 4, y + 11.5);
  doc.setFont('helvetica', 'bold');
  doc.text(nc.customerIdentification, bValX, y + 11.5);

  doc.setFont('helvetica', 'normal');
  doc.text('Fecha Emisión:', margin + 125, y + 11.5);
  doc.setFont('helvetica', 'bold');
  doc.text(fmtDate(nc.createdAt), margin + 154, y + 11.5);

  doc.line(margin + 3, y + 14.5, margin + contentW - 3, y + 14.5);

  doc.setFont('helvetica', 'normal');
  doc.text('Comprobante que se modifica:', margin + 4, y + 20);
  doc.setFont('helvetica', 'bold');
  doc.text(`FACTURA ${nc.affectedInvoiceNumber}`, bValX, y + 20);

  doc.setFont('helvetica', 'normal');
  doc.text('Fecha Doc. Sustento:', margin + 125, y + 20);
  doc.text(fmtDate(nc.affectedInvoiceDate), margin + 162, y + 20);

  doc.text('Razón de Modificación:', margin + 4, y + 27);
  doc.setFont('helvetica', 'bold');
  doc.text(doc.splitTextToSize(nc.reason, contentW - 64)[0] || nc.reason, bValX, y + 27);

  // Tabla de detalles
  y += buyerH + 3.5;
  const cols = [
    { h: 'Cod. Principal', w: 22, align: 'left' as const },
    { h: 'Cantidad', w: 20, align: 'right' as const },
    { h: 'Descripción', w: 86, align: 'left' as const },
    { h: 'Precio Unitario', w: 32, align: 'right' as const },
    { h: 'Precio Total', w: 34, align: 'right' as const },
  ];

  const hdrH = 8.5;
  let cx = margin;
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(7.6);
  for (const c of cols) {
    doc.rect(cx, y, c.w, hdrH);
    doc.text(c.h, cx + c.w / 2, y + 5.5, { align: 'center' });
    cx += c.w;
  }
  y += hdrH;

  const divisor =
    config?.admin?.pricesIncludeTax !== false && nc.taxRate > 0 ? 1 + nc.taxRate / 100 : 1;
  const bottomBlockH = 58;
  const targetY = pageH - margin - bottomBlockH;

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(7.8);
  for (const item of nc.items) {
    const unitSinIva = item.unitPrice / divisor;
    const lineTot = roundMoney(unitSinIva * item.quantity);
    const label = item.variant ? `${item.name} (${item.variant})` : item.name;
    const rowH = 7;
    let rx = margin;
    const vals = [
      item.productId.slice(0, 12),
      String(item.quantity),
      doc.splitTextToSize(label, cols[2].w - 4)[0] || label,
      num2(unitSinIva),
      num2(lineTot),
    ];
    cols.forEach((c, idx) => {
      doc.rect(rx, y, c.w, rowH);
      if (c.align === 'right') {
        doc.text(vals[idx], rx + c.w - 2.5, y + 4.8, { align: 'right' });
      } else {
        doc.text(vals[idx], rx + 2.5, y + 4.8);
      }
      rx += c.w;
    });
    y += rowH;
  }

  if (y < targetY) {
    let rx = margin;
    const fillH = targetY - y;
    for (const c of cols) {
      doc.rect(rx, y, c.w, fillH);
      rx += c.w;
    }
    y = targetY;
  } else {
    y += 4;
  }

  // Totales abajo derecha + Info adicional izquierda
  const infoW = 104;
  const totX = margin + infoW + 4;
  const totW = contentW - infoW - 4;
  const totLabelW = 54;
  const totValW = totW - totLabelW;

  doc.rect(margin, y, infoW, 7);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(8);
  doc.text('Información Adicional', margin + 3, y + 4.8);

  doc.rect(margin, y + 7, infoW, 24);
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(7.6);
  doc.text(`Email: ${nc.customerEmail || '—'}`, margin + 3, y + 13);
  doc.text(`Estado SRI: ${(nc.sriStatus || 'pendiente').toUpperCase()}`, margin + 3, y + 19);

  const summaryRows: [string, string, boolean?][] = [
    [`SUBTOTAL ${nc.taxRate > 0 ? `${nc.taxRate}%` : 'IVA'}`, num2(nc.taxRate > 0 ? nc.subtotalBeforeTax : 0)],
    ['SUBTOTAL 0%', num2(nc.taxRate === 0 ? nc.subtotalBeforeTax : 0)],
    ['SUBTOTAL SIN IMPUESTOS', num2(nc.subtotalBeforeTax)],
    [`IVA ${nc.taxRate}%`, num2(nc.taxAmount)],
    ['VALOR MODIFICACIÓN', num2(nc.total), true],
  ];

  let ty = y;
  const rowTotH = 6.2;
  for (const [label, val, isTotal] of summaryRows) {
    doc.rect(totX, ty, totLabelW, rowTotH);
    doc.rect(totX + totLabelW, ty, totValW, rowTotH);
    doc.setFont('helvetica', isTotal ? 'bold' : 'normal');
    doc.setFontSize(isTotal ? 8.2 : 7.6);
    doc.text(label, totX + 2, ty + 4.3);
    doc.text(val, totX + totW - 2, ty + 4.3, { align: 'right' });
    ty += rowTotH;
  }

  return doc;
}

export async function downloadCreditNoteRidePdf(
  nc: CreditNote,
  config?: SystemConfig
): Promise<void> {
  const safeConfig = await withPngLogoConfig(config);
  const doc = buildCreditNoteRidePdfDoc(nc, safeConfig);
  doc.save(`RIDE_NC_${nc.creditNoteNumber}.pdf`);
}
