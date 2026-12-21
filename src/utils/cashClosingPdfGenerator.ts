import { jsPDF } from 'jspdf';
import type { CashShift, CashShiftSummary, SystemConfig } from '../types/pos';
import {
  CASH_BILLS,
  CASH_COINS,
  denomKey,
  denomValue,
  ShiftTransaction,
} from './cashShift';

const fmtDateTime = (iso?: string) =>
  iso
    ? new Date(iso).toLocaleString('es-EC', {
        day: '2-digit',
        month: '2-digit',
        year: 'numeric',
        hour: '2-digit',
        minute: '2-digit',
        hour12: false,
      })
    : '—';

const fmtTime = (iso?: string) =>
  iso
    ? new Date(iso).toLocaleTimeString('es-EC', {
        hour: '2-digit',
        minute: '2-digit',
        hour12: false,
      })
    : '—';

const calcDuration = (from: string, to?: string) => {
  const ms = new Date(to || Date.now()).getTime() - new Date(from).getTime();
  if (Number.isNaN(ms) || ms < 0) return '—';
  const h = Math.floor(ms / 3_600_000);
  const m = Math.floor((ms % 3_600_000) / 60_000);
  return `${h} h ${String(m).padStart(2, '0')} min`;
};

const money = (n: number | undefined | null) => {
  const v = Number(n) || 0;
  const sign = v < 0 ? '-' : '';
  return `${sign}$${Math.abs(v).toLocaleString('en-US', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  })}`;
};

const TX_KIND_LABELS: Record<ShiftTransaction['kind'], string> = {
  venta: 'Venta',
  compra_efectivo: 'Compra efec.',
  devolucion: 'Devolución',
  ingreso: 'Ingreso',
  retiro: 'Retiro',
  deposito_banco: 'Depósito banco',
};

export interface CashClosingPdfParams {
  shift: CashShift;
  summary: CashShiftSummary;
  transactions: ShiftTransaction[];
  config: SystemConfig;
  isPartial?: boolean;
}

export function downloadCashClosingPdf({
  shift,
  summary,
  transactions,
  config,
  isPartial = false,
}: CashClosingPdfParams): void {
  const doc = new jsPDF({ orientation: 'portrait', unit: 'mm', format: 'a4' });
  const pageW = 210;
  const pageH = 297;
  const m = 12;
  const contentW = pageW - m * 2;

  const counted = shift.actualCashCounted ?? 0;
  const expectedTransfer = summary.expectedTransfer;
  const expectedCard = summary.expectedCard;
  const expectedTotal = summary.expectedTotal;
  const countedTransfer = shift.actualTransferCounted ?? expectedTransfer;
  const countedCard = shift.actualCardCounted ?? expectedCard;
  const countedTotal = Math.round((counted + countedTransfer + countedCard) * 100) / 100;

  const diff = isPartial ? 0 : Math.round((counted - summary.expectedCash) * 100) / 100;
  const transferDiff = isPartial
    ? 0
    : Math.round((countedTransfer - expectedTransfer) * 100) / 100;
  const cardDiff = isPartial ? 0 : Math.round((countedCard - expectedCard) * 100) / 100;
  const totalDiff = isPartial ? 0 : Math.round((countedTotal - expectedTotal) * 100) / 100;

  const diffLabel =
    Math.abs(diff) < 0.01 ? 'CUADRADO' : diff > 0 ? 'SOBRANTE' : 'FALTANTE';
  const totalDiffLabel =
    Math.abs(totalDiff) < 0.01 &&
    Math.abs(diff) < 0.01 &&
    Math.abs(transferDiff) < 0.01 &&
    Math.abs(cardDiff) < 0.01
      ? 'CUADRADO'
      : totalDiff > 0
      ? 'SOBRANTE'
      : totalDiff < 0
      ? 'FALTANTE'
      : 'DESCUADRE';

  const denoms = shift.closingDenominations || {};
  const denomRows = [
    ...CASH_BILLS.map((v) => ({ key: denomKey(v, 'bill'), label: `Billete $${v}` })),
    ...CASH_COINS.map((v) => ({ key: denomKey(v, 'coin'), label: `Moneda $${v}` })),
  ].filter((r) => (denoms[r.key] || 0) > 0);

  const shiftCode = shift.shiftNumber || shift.id.slice(-6);
  const studioTitle = (
    config.company.commercialName ||
    config.company.legalName ||
    'LORA BROSTER'
  ).toUpperCase();
  const fmtDiff = (v: number) => `${v > 0 ? '+' : ''}${money(v)}`;

  let y = m;

  const ensureSpace = (neededMm: number) => {
    if (y + neededMm > pageH - 16) {
      doc.addPage();
      y = m;
    }
  };

  // ==================== ENCABEZADO ====================
  const boxW = 64;
  const boxH = isPartial ? 18 : 23;
  const leftMaxW = contentW - boxW - 6;

  doc.setTextColor(15, 23, 42);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(14);
  doc.text(studioTitle, m, y + 5, { maxWidth: leftMaxW });

  let leftY = y + 10;
  if (config.company.legalName) {
    doc.setFontSize(8.5);
    doc.setFont('helvetica', 'bold');
    doc.setTextColor(50, 50, 55);
    doc.text(config.company.legalName.toUpperCase(), m, leftY, { maxWidth: leftMaxW });
    leftY += 4.2;
  }
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(8);
  doc.setTextColor(70, 70, 80);
  if (config.company.ruc) {
    doc.text(`RUC: ${config.company.ruc} · ${config.register.registerName}`, m, leftY);
    leftY += 3.8;
  }
  const addr = config.company.branchAddress || config.company.address;
  if (addr) {
    const addrLines = doc.splitTextToSize(addr, leftMaxW);
    doc.text(addrLines.slice(0, 2), m, leftY);
    leftY += addrLines.slice(0, 2).length * 3.6;
  }
  if (config.company.phone) {
    doc.text(`Tel: ${config.company.phone}`, m, leftY);
    leftY += 3.6;
  }

  const boxX = pageW - m - boxW;
  doc.setDrawColor(20, 20, 24);
  doc.setLineWidth(0.5);
  doc.roundedRect(boxX, y, boxW, boxH, 2, 2, 'S');
  doc.setTextColor(15, 23, 42);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(9.5);
  doc.text(
    isPartial ? 'CORTE PARCIAL DE CAJA' : 'ACTA DE CIERRE DE CAJA',
    boxX + boxW - 3,
    y + 6,
    { align: 'right' }
  );
  doc.setFontSize(12);
  doc.text(`N° ${shiftCode}`, boxX + boxW - 3, y + 12.5, { align: 'right' });
  if (!isPartial) {
    doc.setFontSize(7.5);
    const badgeColor =
      totalDiffLabel === 'CUADRADO'
        ? ([22, 101, 52] as const)
        : totalDiffLabel === 'SOBRANTE'
        ? ([3, 105, 161] as const)
        : ([185, 28, 28] as const);
    doc.setTextColor(badgeColor[0], badgeColor[1], badgeColor[2]);
    doc.text(`ESTADO: ${totalDiffLabel}`, boxX + boxW - 3, y + 19, { align: 'right' });
  }

  y = Math.max(leftY + 2, y + boxH + 3);
  doc.setDrawColor(20, 20, 24);
  doc.setLineWidth(0.6);
  doc.line(m, y, pageW - m, y);
  y += 4;

  // ==================== FICHA DEL TURNO ====================
  const metaH = 16;
  doc.setFillColor(248, 249, 250);
  doc.setDrawColor(180, 185, 195);
  doc.setLineWidth(0.25);
  doc.roundedRect(m, y, contentW, metaH, 1.5, 1.5, 'FD');

  const colW = contentW / 4;
  const metaCols = [
    { label: 'APERTURA', main: fmtDateTime(shift.openedAt), sub: `Por: ${shift.openedBy}` },
    {
      label: isPartial ? 'CORTE PARCIAL' : 'CIERRE',
      main: fmtDateTime(isPartial ? new Date().toISOString() : shift.closedAt),
      sub: isPartial ? 'Turno en curso' : `Por: ${shift.closedBy || '—'}`,
    },
    {
      label: 'DURACIÓN',
      main: calcDuration(shift.openedAt, isPartial ? undefined : shift.closedAt),
      sub: `Fondo inicial: ${money(summary.openingCash)}`,
    },
    {
      label: 'VENTAS / HORNO',
      main: `${summary.invoicesCount} Fact. (${summary.cancelledCount} anul.)`,
      sub: `${summary.chickensSold} pollo(s) vendidos`,
    },
  ];

  metaCols.forEach((col, i) => {
    const cx = m + i * colW + 3;
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(6.8);
    doc.setTextColor(100, 105, 115);
    doc.text(col.label, cx, y + 4.2);
    doc.setFontSize(8.2);
    doc.setTextColor(15, 23, 42);
    doc.text(col.main, cx, y + 8.8, { maxWidth: colW - 5 });
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(7.2);
    doc.setTextColor(75, 80, 90);
    doc.text(col.sub, cx, y + 13.2, { maxWidth: colW - 5 });
  });
  y += metaH + 5;

  // ==================== 1. TABLA RESUMEN DE ARQUEO ====================
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(9);
  doc.setTextColor(15, 23, 42);
  doc.text('1. RESUMEN DE ARQUEO POR MEDIO DE PAGO', m, y);
  y += 2.5;

  const tCols = isPartial
    ? [
        { label: 'Medio de pago', w: contentW * 0.65, align: 'left' as const },
        { label: 'Esperado (Sistema)', w: contentW * 0.35, align: 'right' as const },
      ]
    : [
        { label: 'Medio de pago', w: contentW * 0.36, align: 'left' as const },
        { label: 'Esperado (Sistema)', w: contentW * 0.21, align: 'right' as const },
        { label: 'Contabilizado', w: contentW * 0.21, align: 'right' as const },
        { label: 'Diferencia', w: contentW * 0.22, align: 'right' as const },
      ];

  const drawSummaryRow = (
    cells: string[],
    opts: { header?: boolean; bold?: boolean; fill?: boolean } = {}
  ) => {
    const rowH = opts.header ? 6.5 : 6.2;
    if (opts.fill || opts.header) {
      doc.setFillColor(241, 243, 246);
      doc.rect(m, y, contentW, rowH, 'F');
    }
    doc.setDrawColor(40, 40, 48);
    doc.setLineWidth(0.25);
    let cx = m;
    tCols.forEach((col, i) => {
      doc.rect(cx, y, col.w, rowH, 'S');
      doc.setFont('helvetica', opts.header || opts.bold || i === 2 ? 'bold' : 'normal');
      doc.setFontSize(opts.header ? 7.8 : 8.2);
      doc.setTextColor(15, 23, 42);
      const tx = col.align === 'right' ? cx + col.w - 2.5 : cx + 2.5;
      doc.text(cells[i] ?? '', tx, y + 4.3, { align: col.align });
      cx += col.w;
    });
    y += rowH;
  };

  drawSummaryRow(
    tCols.map((c) => c.label),
    { header: true }
  );
  drawSummaryRow(
    isPartial
      ? ['Efectivo físico en caja', money(summary.expectedCash)]
      : [
          'Efectivo físico en caja',
          money(summary.expectedCash),
          money(counted),
          `${fmtDiff(diff)} (${diffLabel})`,
        ]
  );
  drawSummaryRow(
    isPartial
      ? ['Transferencias / Deuna!', money(expectedTransfer)]
      : [
          'Transferencias / Deuna!',
          money(expectedTransfer),
          money(countedTransfer),
          fmtDiff(transferDiff),
        ]
  );
  drawSummaryRow(
    isPartial
      ? ['Tarjetas (Datafast / POS)', money(expectedCard)]
      : ['Tarjetas (Datafast / POS)', money(expectedCard), money(countedCard), fmtDiff(cardDiff)]
  );
  drawSummaryRow(
    isPartial
      ? ['TOTAL GENERAL DEL TURNO', money(expectedTotal)]
      : [
          'TOTAL GENERAL DEL TURNO',
          money(expectedTotal),
          money(countedTotal),
          `${fmtDiff(totalDiff)} (${totalDiffLabel})`,
        ],
    { bold: true, fill: true }
  );
  y += 5;

  // ==================== 2 & 3. FLUJO DE EFECTIVO + COMPROBANTES ====================
  const halfGap = 4;
  const halfW = (contentW - halfGap) / 2;

  const flowLines: Array<{ label: string; value: string; bold?: boolean; topRule?: boolean }> = [
    { label: 'Fondo inicial de caja', value: money(summary.openingCash) },
    { label: '(+) Ventas en efectivo', value: money(summary.cashSales) },
    ...(summary.manualIn > 0
      ? [{ label: '(+) Ingresos manuales', value: money(summary.manualIn) }]
      : []),
    ...(summary.cashPurchases > 0
      ? [{ label: '(-) Compras pagadas en efectivo', value: money(summary.cashPurchases) }]
      : []),
    ...(summary.cashRefunds > 0
      ? [{ label: '(-) Devoluciones por anulación', value: money(summary.cashRefunds) }]
      : []),
    ...(summary.manualOut > 0
      ? [{ label: '(-) Retiros / Egresos de caja', value: money(summary.manualOut) }]
      : []),
    ...(summary.bankDeposits > 0
      ? [{ label: '(-) Depósitos al banco', value: money(summary.bankDeposits) }]
      : []),
    {
      label: 'EFECTIVO ESPERADO',
      value: money(summary.expectedCash),
      bold: true,
      topRule: true,
    },
  ];

  const docsLines: Array<{ label: string; value: string; bold?: boolean }> = [
    { label: 'Facturas vigentes emitidas', value: String(summary.invoicesCount) },
    { label: 'Facturas anuladas en turno', value: String(summary.cancelledCount) },
    { label: 'Pollos vendidos en turno', value: String(summary.chickensSold) },
    { label: 'Total vendido (bruto)', value: money(summary.grossSales), bold: true },
    { label: 'Cobrado en efectivo', value: money(summary.cashSales) },
    { label: 'Cobrado en transferencias / Deuna!', value: money(expectedTransfer) },
    { label: 'Cobrado en tarjetas', value: money(expectedCard) },
  ];

  const denomBlockH =
    !isPartial && denomRows.length > 0 ? 6 + Math.ceil(denomRows.length / 2) * 4.1 : 0;
  const leftCardH = 10 + flowLines.length * 4.3 + 2;
  const rightCardH = 10 + docsLines.length * 4.3 + denomBlockH + 2;
  const twoColH = Math.max(leftCardH, rightCardH);

  ensureSpace(twoColH + 4);

  const drawKeyValueBox = (
    x: number,
    title: string,
    rows: Array<{ label: string; value: string; bold?: boolean; topRule?: boolean }>,
    height: number
  ) => {
    doc.setDrawColor(140, 145, 155);
    doc.setLineWidth(0.25);
    doc.roundedRect(x, y, halfW, height, 1.5, 1.5, 'S');
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(8.2);
    doc.setTextColor(15, 23, 42);
    doc.text(title, x + 3, y + 5.2);
    doc.setDrawColor(40, 40, 48);
    doc.line(x + 3, y + 6.8, x + halfW - 3, y + 6.8);

    let ry = y + 10.5;
    rows.forEach((r) => {
      if (r.topRule) {
        doc.setDrawColor(40, 40, 48);
        doc.line(x + 3, ry - 2.6, x + halfW - 3, ry - 2.6);
        ry += 0.8;
      }
      doc.setFont('helvetica', r.bold ? 'bold' : 'normal');
      doc.setFontSize(7.8);
      doc.setTextColor(25, 28, 35);
      doc.text(r.label, x + 3, ry);
      doc.text(r.value, x + halfW - 3, ry, { align: 'right' });
      ry += 4.2;
    });
    return ry;
  };

  drawKeyValueBox(m, '2. FLUJO DE EFECTIVO EN CAJÓN', flowLines, twoColH);
  const rightEndY = drawKeyValueBox(
    m + halfW + halfGap,
    '3. COMPROBANTES Y HORNO',
    docsLines,
    twoColH
  );

  if (!isPartial && denomRows.length > 0) {
    const rx = m + halfW + halfGap;
    let dy = rightEndY + 1;
    doc.setDrawColor(190, 195, 205);
    doc.line(rx + 3, dy - 2, rx + halfW - 3, dy - 2);
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(7.3);
    doc.setTextColor(40, 45, 55);
    doc.text('DESGLOSE POR DENOMINACIÓN', rx + 3, dy + 1.2);
    dy += 4.5;
    const subColW = (halfW - 8) / 2;
    denomRows.forEach((d, idx) => {
      const colIdx = idx % 2;
      const rowIdx = Math.floor(idx / 2);
      const dx = rx + 3 + colIdx * (subColW + 2);
      const yPos = dy + rowIdx * 4;
      doc.setFont('helvetica', 'normal');
      doc.setFontSize(7.2);
      doc.text(`${d.label} x${denoms[d.key]}`, dx, yPos);
      doc.text(money(denomValue(d.key) * (denoms[d.key] || 0)), dx + subColW, yPos, {
        align: 'right',
      });
    });
  }

  y += twoColH + 5;

  // ==================== 4. DETALLE DE MOVIMIENTOS ====================
  ensureSpace(22);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(9);
  doc.setTextColor(15, 23, 42);
  doc.text(`4. DETALLE DE MOVIMIENTOS DEL TURNO (${transactions.length})`, m, y);
  y += 2.5;

  const mCols = [
    { label: 'Hora', w: 13, align: 'left' as const },
    { label: 'Tipo', w: 22, align: 'left' as const },
    { label: 'Detalle / Comprobante', w: 76, align: 'left' as const },
    { label: 'Método', w: 22, align: 'left' as const },
    { label: 'Efectivo', w: 18, align: 'right' as const },
    { label: 'Transf.', w: 18, align: 'right' as const },
    { label: 'Tarjeta', w: 17, align: 'right' as const },
  ];

  const drawMovHeader = () => {
    const h = 6;
    doc.setFillColor(241, 243, 246);
    doc.rect(m, y, contentW, h, 'F');
    doc.setDrawColor(40, 40, 48);
    doc.setLineWidth(0.25);
    let cx = m;
    mCols.forEach((col) => {
      doc.rect(cx, y, col.w, h, 'S');
      doc.setFont('helvetica', 'bold');
      doc.setFontSize(7.2);
      doc.setTextColor(15, 23, 42);
      const tx = col.align === 'right' ? cx + col.w - 1.5 : cx + 1.5;
      doc.text(col.label, tx, y + 4, { align: col.align });
      cx += col.w;
    });
    y += h;
  };

  if (transactions.length === 0) {
    doc.setDrawColor(180, 185, 195);
    doc.roundedRect(m, y, contentW, 10, 1.5, 1.5, 'S');
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(8);
    doc.setTextColor(100, 105, 115);
    doc.text('No se registraron movimientos en este turno.', pageW / 2, y + 6.2, {
      align: 'center',
    });
    y += 14;
  } else {
    drawMovHeader();
    transactions.forEach((t) => {
      doc.setFont('helvetica', 'normal');
      doc.setFontSize(7.1);
      const detailLines = doc.splitTextToSize(t.label || '', mCols[2].w - 3);
      const rowH = Math.max(5.4, detailLines.length * 3.3 + 2.2);

      if (y + rowH > pageH - 18) {
        doc.addPage();
        y = m;
        drawMovHeader();
      }

      const cells = [
        fmtTime(t.date),
        TX_KIND_LABELS[t.kind] || t.kind,
        detailLines,
        t.method || '',
        Math.abs(t.cashEffect) > 0.004
          ? `${t.cashEffect > 0 ? '+' : '-'}${money(Math.abs(t.cashEffect))}`
          : '-',
        (t.transferEffect || 0) > 0.004 ? money(t.transferEffect || 0) : '-',
        (t.cardEffect || 0) > 0.004 ? money(t.cardEffect || 0) : '-',
      ];

      doc.setDrawColor(180, 185, 195);
      doc.setLineWidth(0.2);
      let cx = m;
      mCols.forEach((col, i) => {
        doc.rect(cx, y, col.w, rowH, 'S');
        doc.setFont('helvetica', i === 1 ? 'bold' : 'normal');
        doc.setFontSize(7.1);
        doc.setTextColor(25, 28, 35);
        const tx = col.align === 'right' ? cx + col.w - 1.5 : cx + 1.5;
        const val = cells[i];
        if (Array.isArray(val)) {
          doc.text(val, tx, y + 3.6);
        } else {
          doc.text(val, tx, y + 3.6, { align: col.align });
        }
        cx += col.w;
      });
      y += rowH;
    });
    y += 5;
  }

  // ==================== OBSERVACIONES ====================
  if (shift.notes) {
    const noteLines = doc.splitTextToSize(shift.notes, contentW - 6);
    const noteH = 7 + noteLines.length * 3.8;
    ensureSpace(noteH + 6);
    doc.setDrawColor(140, 145, 155);
    doc.setLineWidth(0.25);
    doc.roundedRect(m, y, contentW, noteH, 1.5, 1.5, 'S');
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(7.8);
    doc.setTextColor(15, 23, 42);
    doc.text('OBSERVACIONES DEL CIERRE:', m + 3, y + 4.8);
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(7.8);
    doc.text(noteLines, m + 3, y + 8.8);
    y += noteH + 6;
  }

  // ==================== FIRMAS ====================
  if (!isPartial) {
    ensureSpace(28);
    const sigY = Math.max(y + 14, pageH - 28);
    const sigW = 68;
    const leftSigX = m + 12;
    const rightSigX = pageW - m - 12 - sigW;

    doc.setDrawColor(20, 20, 24);
    doc.setLineWidth(0.35);
    doc.line(leftSigX, sigY, leftSigX + sigW, sigY);
    doc.line(rightSigX, sigY, rightSigX + sigW, sigY);

    doc.setFont('helvetica', 'bold');
    doc.setFontSize(8.2);
    doc.setTextColor(15, 23, 42);
    doc.text((shift.closedBy || ' ').toUpperCase(), leftSigX + sigW / 2, sigY + 4.5, {
      align: 'center',
    });
    doc.text(
      (config.users.find((u) => u.role === 'Administrador')?.name || ' ').toUpperCase(),
      rightSigX + sigW / 2,
      sigY + 4.5,
      { align: 'center' }
    );

    doc.setFont('helvetica', 'normal');
    doc.setFontSize(7.2);
    doc.setTextColor(80, 85, 95);
    doc.text('CAJERO(A) RESPONSABLE', leftSigX + sigW / 2, sigY + 8.5, { align: 'center' });
    doc.text('SUPERVISOR / ADMINISTRADOR', rightSigX + sigW / 2, sigY + 8.5, {
      align: 'center',
    });
  }

  // ==================== PIE DE PÁGINA ====================
  const pageCount = doc.getNumberOfPages();
  const printedAt = fmtDateTime(new Date().toISOString());
  for (let p = 1; p <= pageCount; p++) {
    doc.setPage(p);
    doc.setDrawColor(210, 214, 220);
    doc.setLineWidth(0.2);
    doc.line(m, pageH - 12, pageW - m, pageH - 12);
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(7);
    doc.setTextColor(100, 105, 115);
    doc.text(`${studioTitle} · Arqueo de Caja N° ${shiftCode}`, m, pageH - 8);
    doc.text(`Impreso: ${printedAt} · Pág. ${p}/${pageCount}`, pageW - m, pageH - 8, {
      align: 'right',
    });
  }

  const dateSlug = (shift.closedAt || shift.openedAt || new Date().toISOString()).slice(0, 10);
  const kindSlug = isPartial ? 'Corte_Parcial' : 'Arqueo_Caja';
  const safeCode = String(shiftCode).replace(/[^A-Za-z0-9_-]/g, '');
  doc.save(`${kindSlug}_${safeCode}_${dateSlug}.pdf`);
}
