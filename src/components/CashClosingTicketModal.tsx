import { CheckCircle2, Download, FileText, Printer, Receipt, X } from 'lucide-react';
import React, { useState } from 'react';
import { CashShift, CashShiftSummary, SystemConfig } from '../types/pos';
import { downloadCashClosingPdf } from '../utils/cashClosingPdfGenerator';
import {
  CASH_BILLS,
  CASH_COINS,
  denomKey,
  denomValue,
  ShiftTransaction,
} from '../utils/cashShift';
import { formatChickenCount, formatCurrency } from '../utils/posLogic';

interface CashClosingTicketModalProps {
  shift: CashShift | null;
  summary: CashShiftSummary | null;
  transactions: ShiftTransaction[];
  config: SystemConfig;
  isPartial?: boolean;
  justClosed?: boolean;
  onClose: () => void;
}

type PrintFormat = 'a4' | 'thermal';
const FORMAT_STORAGE_KEY = 'brasa_real_cash_closing_format';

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

const duration = (from: string, to?: string) => {
  const ms = new Date(to || Date.now()).getTime() - new Date(from).getTime();
  if (Number.isNaN(ms) || ms < 0) return '—';
  const h = Math.floor(ms / 3_600_000);
  const m = Math.floor((ms % 3_600_000) / 60_000);
  return `${h} h ${String(m).padStart(2, '0')} min`;
};

const TX_KIND_LABELS: Record<ShiftTransaction['kind'], string> = {
  venta: 'Venta',
  compra_efectivo: 'Compra efec.',
  devolucion: 'Devolución',
  ingreso: 'Ingreso',
  retiro: 'Retiro',
  deposito_banco: 'Depósito banco',
};

export function CashClosingTicketModal({
  shift,
  summary,
  transactions,
  config,
  isPartial = false,
  justClosed = false,
  onClose,
}: CashClosingTicketModalProps) {
  const [format, setFormat] = useState<PrintFormat>(() => {
    try {
      const saved = window.localStorage.getItem(FORMAT_STORAGE_KEY);
      return saved === 'thermal' ? 'thermal' : 'a4';
    } catch {
      return 'a4';
    }
  });

  if (!shift || !summary) return null;

  const changeFormat = (next: PrintFormat) => {
    setFormat(next);
    try {
      window.localStorage.setItem(FORMAT_STORAGE_KEY, next);
    } catch {
      // ignore storage errors
    }
  };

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

  const cashTx = transactions.filter((t) => Math.abs(t.cashEffect) > 0.004);
  const denoms = shift.closingDenominations || {};
  const denomRows = [
    ...CASH_BILLS.map((v) => ({ key: denomKey(v, 'bill'), label: `Billete $${v}` })),
    ...CASH_COINS.map((v) => ({ key: denomKey(v, 'coin'), label: `Moneda $${v}` })),
  ].filter((r) => (denoms[r.key] || 0) > 0);

  const shiftCode = shift.shiftNumber || shift.id.slice(-6);
  const printedAt = fmtDateTime(new Date().toISOString());
  const supervisorName =
    config.users.find((u) => u.role === 'Administrador')?.name || 'Supervisor';

  const Row: React.FC<{ label: string; value: string; bold?: boolean }> = ({
    label,
    value,
    bold,
  }) => (
    <div className={`flex justify-between gap-2 ${bold ? 'font-bold' : ''}`}>
      <span>{label}</span>
      <span className="font-mono tabular-nums text-right whitespace-nowrap">{value}</span>
    </div>
  );
  const Sep = () => <div className="border-t border-dashed border-black my-2" />;
  const Title: React.FC<{ children: React.ReactNode }> = ({ children }) => (
    <div className="font-bold uppercase text-center mb-1">{children}</div>
  );

  const fmtDiff = (v: number) => `${v > 0 ? '+' : ''}${formatCurrency(v)}`;

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Acta de cierre de caja"
      className="fixed inset-0 z-50 bg-[#18181B]/60 backdrop-blur-xs flex items-center justify-center p-2 sm:p-4 overflow-y-auto"
    >
      {format === 'thermal' ? (
        <style>{`
          @media print {
            @page { size: 80mm auto; margin: 0; }
            #printable-receipt {
              width: 76mm !important;
              max-width: 76mm !important;
              padding: 2mm !important;
              font-size: 10.5px !important;
              box-shadow: none !important;
              border: none !important;
            }
          }
        `}</style>
      ) : (
        <style>{`
          @media print {
            @page { size: A4 portrait; margin: 8mm; }
            #printable-receipt {
              width: 100% !important;
              max-width: 100% !important;
              position: static !important;
              padding: 0 !important;
            }
          }
        `}</style>
      )}

      <div
        className={`bg-white border border-[#E5E7EB] rounded-2xl w-full max-h-[94dvh] flex flex-col shadow-2xl overflow-hidden my-auto ${
          format === 'a4' ? 'max-w-4xl' : 'max-w-md'
        }`}
      >
        {/* Header */}
        <div className="px-4 sm:px-5 py-3.5 border-b border-[#E5E7EB] flex flex-wrap items-center justify-between gap-2.5 bg-[#FAF9F7] shrink-0">
          <div className="flex items-center gap-2 min-w-0">
            {justClosed && <CheckCircle2 className="w-4 h-4 text-[#15803D] shrink-0" />}
            <h3 className="text-sm font-bold text-[#18181B] truncate">
              {isPartial
                ? 'Corte parcial de caja (X)'
                : `${justClosed ? 'Caja cerrada · ' : ''}Cierre ${shiftCode}`}
            </h3>
          </div>

          <div className="flex items-center gap-2">
            <div className="inline-flex items-center p-0.5 rounded-xl bg-[#EDEFF2] border border-[#E5E7EB]">
              <button
                type="button"
                onClick={() => changeFormat('a4')}
                className={`px-3 py-1.5 rounded-lg text-[11px] font-bold inline-flex items-center gap-1.5 transition-colors cursor-pointer ${
                  format === 'a4'
                    ? 'bg-[#F26B21] text-white'
                    : 'text-[#4B5563] hover:text-[#18181B]'
                }`}
              >
                <FileText className="w-3.5 h-3.5" />
                <span>Hoja A4</span>
              </button>
              <button
                type="button"
                onClick={() => changeFormat('thermal')}
                className={`px-3 py-1.5 rounded-lg text-[11px] font-bold inline-flex items-center gap-1.5 transition-colors cursor-pointer ${
                  format === 'thermal'
                    ? 'bg-[#F26B21] text-white'
                    : 'text-[#4B5563] hover:text-[#18181B]'
                }`}
              >
                <Receipt className="w-3.5 h-3.5" />
                <span>Térmica 80mm</span>
              </button>
            </div>

            <button
              type="button"
              onClick={onClose}
              className="p-1.5 rounded-lg text-[#6B7280] hover:text-[#18181B] hover:bg-[#E5E7EB] cursor-pointer"
              aria-label="Cerrar"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>

        {/* Printable Preview */}
        <div className="p-4 sm:p-5 overflow-y-auto flex-1 bg-[#F3F4F6]">
          {format === 'a4' ? (
            <div
              id="printable-receipt"
              className="bg-white text-black mx-auto w-full max-w-[794px] p-6 sm:p-8 text-[11.5px] leading-snug font-sans rounded-lg shadow-md flex flex-col gap-4"
            >
              <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-4 border-b-2 border-black pb-3.5">
                <div className="space-y-0.5 min-w-0">
                  <div className="text-[17px] font-black uppercase tracking-tight text-black">
                    {config.company.commercialName}
                  </div>
                  <div className="text-[11px] font-bold uppercase text-neutral-800">
                    {config.company.legalName}
                  </div>
                  <div className="text-[10.5px] text-neutral-700 space-y-0.5 pt-0.5">
                    <div>
                      <strong>RUC:</strong> {config.company.ruc} · {config.register.registerName}
                    </div>
                    <div>{config.company.branchAddress || config.company.address}</div>
                    {config.company.phone && <div>Tel: {config.company.phone}</div>}
                  </div>
                </div>

                <div className="border-2 border-black rounded-lg px-4 py-2.5 text-right shrink-0 min-w-[215px]">
                  <div className="text-[12.5px] font-black uppercase tracking-wide">
                    {isPartial ? 'CORTE PARCIAL DE CAJA' : 'ACTA DE CIERRE DE CAJA'}
                  </div>
                  <div className="font-mono font-black text-[15px] mt-0.5">N° {shiftCode}</div>
                  {!isPartial && (
                    <div className="mt-1 inline-block px-2 py-0.5 rounded border border-black text-[10px] font-bold uppercase tracking-wider">
                      ESTADO: {totalDiffLabel}
                    </div>
                  )}
                </div>
              </div>

              <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5 border border-black/30 rounded-lg p-3 bg-neutral-50 text-[10.5px]">
                <div>
                  <span className="text-[9.5px] uppercase font-bold text-neutral-600 block">
                    Apertura
                  </span>
                  <span className="font-mono font-bold block">{fmtDateTime(shift.openedAt)}</span>
                  <span className="text-neutral-700 block truncate">Por: {shift.openedBy}</span>
                </div>
                <div>
                  <span className="text-[9.5px] uppercase font-bold text-neutral-600 block">
                    {isPartial ? 'Corte parcial' : 'Cierre'}
                  </span>
                  <span className="font-mono font-bold block">
                    {fmtDateTime(isPartial ? new Date().toISOString() : shift.closedAt)}
                  </span>
                  <span className="text-neutral-700 block truncate">
                    {isPartial ? 'Turno en curso' : `Por: ${shift.closedBy || '—'}`}
                  </span>
                </div>
                <div>
                  <span className="text-[9.5px] uppercase font-bold text-neutral-600 block">
                    Duración
                  </span>
                  <span className="font-mono font-bold block">
                    {duration(shift.openedAt, isPartial ? undefined : shift.closedAt)}
                  </span>
                  <span className="text-neutral-700 block">
                    Fondo inicial: {formatCurrency(summary.openingCash)}
                  </span>
                </div>
                <div>
                  <span className="text-[9.5px] uppercase font-bold text-neutral-600 block">
                    Ventas / Horno
                  </span>
                  <span className="font-bold block">
                    {summary.invoicesCount} Fact. ({summary.cancelledCount} anul.)
                  </span>
                  <span className="text-neutral-700 block">
                    {formatChickenCount(summary.chickensSold)} vendidos
                  </span>
                </div>
              </div>

              <div>
                <div className="text-[11px] font-black uppercase tracking-wider mb-1.5">
                  1. Resumen de Arqueo por Medio de Pago
                </div>
                <div className="overflow-x-auto">
                  <table className="w-full border-collapse border border-black text-[11px]">
                    <thead>
                      <tr className="bg-neutral-100">
                        <th className="border border-black py-1.5 px-2.5 text-left font-bold">
                          Medio de pago
                        </th>
                        <th className="border border-black py-1.5 px-2.5 text-right font-bold">
                          Esperado (Sistema)
                        </th>
                        {!isPartial && (
                          <>
                            <th className="border border-black py-1.5 px-2.5 text-right font-bold">
                              Contabilizado / Verificado
                            </th>
                            <th className="border border-black py-1.5 px-2.5 text-right font-bold">
                              Diferencia
                            </th>
                          </>
                        )}
                      </tr>
                    </thead>
                    <tbody>
                      <tr>
                        <td className="border border-black py-1.5 px-2.5 font-semibold">
                          Efectivo físico en caja
                        </td>
                        <td className="border border-black py-1.5 px-2.5 text-right font-mono">
                          {formatCurrency(summary.expectedCash)}
                        </td>
                        {!isPartial && (
                          <>
                            <td className="border border-black py-1.5 px-2.5 text-right font-mono font-bold">
                              {formatCurrency(counted)}
                            </td>
                            <td className="border border-black py-1.5 px-2.5 text-right font-mono font-bold">
                              {fmtDiff(diff)} ({diffLabel})
                            </td>
                          </>
                        )}
                      </tr>
                      <tr>
                        <td className="border border-black py-1.5 px-2.5 font-semibold">
                          Transferencias bancarias / Deuna!
                        </td>
                        <td className="border border-black py-1.5 px-2.5 text-right font-mono">
                          {formatCurrency(expectedTransfer)}
                        </td>
                        {!isPartial && (
                          <>
                            <td className="border border-black py-1.5 px-2.5 text-right font-mono font-bold">
                              {formatCurrency(countedTransfer)}
                            </td>
                            <td className="border border-black py-1.5 px-2.5 text-right font-mono">
                              {fmtDiff(transferDiff)}
                            </td>
                          </>
                        )}
                      </tr>
                      <tr>
                        <td className="border border-black py-1.5 px-2.5 font-semibold">
                          Tarjetas (Datafast / POS)
                        </td>
                        <td className="border border-black py-1.5 px-2.5 text-right font-mono">
                          {formatCurrency(expectedCard)}
                        </td>
                        {!isPartial && (
                          <>
                            <td className="border border-black py-1.5 px-2.5 text-right font-mono font-bold">
                              {formatCurrency(countedCard)}
                            </td>
                            <td className="border border-black py-1.5 px-2.5 text-right font-mono">
                              {fmtDiff(cardDiff)}
                            </td>
                          </>
                        )}
                      </tr>
                      <tr className="bg-neutral-100 font-black">
                        <td className="border border-black py-2 px-2.5 uppercase">
                          Total general del turno
                        </td>
                        <td className="border border-black py-2 px-2.5 text-right font-mono">
                          {formatCurrency(expectedTotal)}
                        </td>
                        {!isPartial && (
                          <>
                            <td className="border border-black py-2 px-2.5 text-right font-mono">
                              {formatCurrency(countedTotal)}
                            </td>
                            <td className="border border-black py-2 px-2.5 text-right font-mono">
                              {fmtDiff(totalDiff)} ({totalDiffLabel})
                            </td>
                          </>
                        )}
                      </tr>
                    </tbody>
                  </table>
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div className="border border-black/40 rounded-lg p-3 space-y-1">
                  <div className="text-[11px] font-black uppercase border-b border-black pb-1 mb-1.5">
                    2. Flujo de Efectivo en Cajón
                  </div>
                  <Row label="Fondo inicial de caja" value={formatCurrency(summary.openingCash)} />
                  <Row label="(+) Ventas en efectivo" value={formatCurrency(summary.cashSales)} />
                  {summary.manualIn > 0 && (
                    <Row label="(+) Ingresos manuales" value={formatCurrency(summary.manualIn)} />
                  )}
                  {summary.cashPurchases > 0 && (
                    <Row
                      label="(−) Compras pagadas en efectivo"
                      value={formatCurrency(summary.cashPurchases)}
                    />
                  )}
                  {summary.cashRefunds > 0 && (
                    <Row
                      label="(−) Devoluciones por anulación"
                      value={formatCurrency(summary.cashRefunds)}
                    />
                  )}
                  {summary.manualOut > 0 && (
                    <Row label="(−) Retiros / Egresos" value={formatCurrency(summary.manualOut)} />
                  )}
                  {summary.bankDeposits > 0 && (
                    <Row
                      label="(−) Depósitos al banco"
                      value={formatCurrency(summary.bankDeposits)}
                    />
                  )}
                  <div className="border-t border-black pt-1.5 mt-1.5">
                    <Row
                      label="EFECTIVO ESPERADO"
                      value={formatCurrency(summary.expectedCash)}
                      bold
                    />
                  </div>
                </div>

                <div className="border border-black/40 rounded-lg p-3 space-y-2.5">
                  <div className="space-y-1">
                    <div className="text-[11px] font-black uppercase border-b border-black pb-1 mb-1.5">
                      3. Comprobantes y Horno
                    </div>
                    <Row label="Facturas vigentes emitidas" value={String(summary.invoicesCount)} />
                    <Row label="Facturas anuladas" value={String(summary.cancelledCount)} />
                    <Row
                      label="Pollos vendidos en el turno"
                      value={formatChickenCount(summary.chickensSold)}
                    />
                    <Row
                      label="Total vendido (bruto)"
                      value={formatCurrency(summary.grossSales)}
                      bold
                    />
                    <Row label="Cobrado en efectivo" value={formatCurrency(summary.cashSales)} />
                    <Row
                      label="Cobrado en transferencias"
                      value={formatCurrency(expectedTransfer)}
                    />
                    <Row label="Cobrado en tarjetas" value={formatCurrency(expectedCard)} />
                  </div>

                  {!isPartial && denomRows.length > 0 && (
                    <div className="space-y-1 pt-2 border-t border-black/30">
                      <div className="text-[10.5px] font-black uppercase">
                        Desglose por denominación
                      </div>
                      <div className="grid grid-cols-2 gap-x-4 gap-y-0.5 text-[10.5px]">
                        {denomRows.map((r) => (
                          <Row
                            key={r.key}
                            label={`${r.label} × ${denoms[r.key]}`}
                            value={formatCurrency(denomValue(r.key) * (denoms[r.key] || 0))}
                          />
                        ))}
                      </div>
                    </div>
                  )}
                </div>
              </div>

              <div>
                <div className="text-[11px] font-black uppercase tracking-wider mb-1.5">
                  4. Detalle de Movimientos del Turno ({transactions.length})
                </div>
                {transactions.length === 0 ? (
                  <div className="border border-black/30 rounded-lg py-4 text-center text-[10.5px] text-neutral-600">
                    No se registraron movimientos en este turno.
                  </div>
                ) : (
                  <div className="overflow-x-auto">
                    <table className="w-full border-collapse border border-black text-[10px]">
                      <thead>
                        <tr className="bg-neutral-100">
                          <th className="border border-black py-1 px-2 text-left w-12">Hora</th>
                          <th className="border border-black py-1 px-2 text-left w-22">Tipo</th>
                          <th className="border border-black py-1 px-2 text-left">
                            Detalle / Comprobante
                          </th>
                          <th className="border border-black py-1 px-2 text-left w-22">Método</th>
                          <th className="border border-black py-1 px-2 text-right w-18">
                            Efectivo
                          </th>
                          <th className="border border-black py-1 px-2 text-right w-18">
                            Transf.
                          </th>
                          <th className="border border-black py-1 px-2 text-right w-18">
                            Tarjeta
                          </th>
                        </tr>
                      </thead>
                      <tbody>
                        {transactions.map((t) => (
                          <tr key={t.id}>
                            <td className="border border-black/40 py-1 px-2 font-mono whitespace-nowrap">
                              {new Date(t.date).toLocaleTimeString('es-EC', {
                                hour: '2-digit',
                                minute: '2-digit',
                                hour12: false,
                              })}
                            </td>
                            <td className="border border-black/40 py-1 px-2 font-semibold whitespace-nowrap">
                              {TX_KIND_LABELS[t.kind] || t.kind}
                            </td>
                            <td className="border border-black/40 py-1 px-2">{t.label}</td>
                            <td className="border border-black/40 py-1 px-2 whitespace-nowrap">
                              {t.method}
                            </td>
                            <td className="border border-black/40 py-1 px-2 text-right font-mono whitespace-nowrap">
                              {Math.abs(t.cashEffect) > 0.004
                                ? `${t.cashEffect > 0 ? '+' : '−'}${formatCurrency(
                                    Math.abs(t.cashEffect)
                                  )}`
                                : '—'}
                            </td>
                            <td className="border border-black/40 py-1 px-2 text-right font-mono whitespace-nowrap">
                              {(t.transferEffect || 0) > 0.004
                                ? formatCurrency(t.transferEffect || 0)
                                : '—'}
                            </td>
                            <td className="border border-black/40 py-1 px-2 text-right font-mono whitespace-nowrap">
                              {(t.cardEffect || 0) > 0.004
                                ? formatCurrency(t.cardEffect || 0)
                                : '—'}
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                )}
              </div>

              {shift.notes && (
                <div className="border border-black/40 rounded-lg p-3 text-[10.5px]">
                  <span className="font-black uppercase block mb-0.5">
                    Observaciones del cierre:
                  </span>
                  <span>{shift.notes}</span>
                </div>
              )}

              <div className="mt-auto pt-8">
                {!isPartial && (
                  <div className="grid grid-cols-2 gap-12 pt-4">
                    <div className="text-center">
                      <div className="border-t border-black pt-1.5 mx-4">
                        <div className="font-bold uppercase text-[11px]">
                          {shift.closedBy || ' '}
                        </div>
                        <div className="text-[10px] text-neutral-700">CAJERO(A) RESPONSABLE</div>
                      </div>
                    </div>
                    <div className="text-center">
                      <div className="border-t border-black pt-1.5 mx-4">
                        <div className="font-bold uppercase text-[11px]">{supervisorName}</div>
                        <div className="text-[10px] text-neutral-700">
                          SUPERVISOR / ADMINISTRADOR
                        </div>
                      </div>
                    </div>
                  </div>
                )}
                <div className="flex items-center justify-between text-[9.5px] text-neutral-600 border-t border-black/20 mt-5 pt-2">
                  <span>
                    {config.company.commercialName} · Arqueo de Caja N° {shiftCode}
                  </span>
                  <span>Impreso: {printedAt}</span>
                </div>
              </div>
            </div>
          ) : (
            <div
              id="printable-receipt"
              className="bg-white text-black mx-auto w-full max-w-[300px] p-4 text-[11px] leading-snug font-sans rounded-md shadow-md"
            >
              <div className="text-center space-y-0.5">
                <div className="font-bold text-[13px] uppercase">
                  {config.company.commercialName}
                </div>
                <div className="uppercase">{config.company.legalName}</div>
                <div>RUC: {config.company.ruc}</div>
                <div>{config.company.branchAddress || config.company.address}</div>
              </div>
              <Sep />
              <div className="text-center font-bold uppercase text-[12px]">
                {isPartial ? 'Corte parcial de caja (X)' : 'Cierre de caja'}
              </div>
              <div className="text-center font-mono font-bold">N° {shiftCode}</div>
              <Sep />

              <Row label="Apertura" value={fmtDateTime(shift.openedAt)} />
              <Row label="Abrió" value={shift.openedBy} />
              <Row
                label={isPartial ? 'Corte' : 'Cierre'}
                value={fmtDateTime(isPartial ? new Date().toISOString() : shift.closedAt)}
              />
              {!isPartial && <Row label="Cerró" value={shift.closedBy || '—'} />}
              <Row
                label="Duración"
                value={duration(shift.openedAt, isPartial ? undefined : shift.closedAt)}
              />
              <Sep />

              <Title>Comprobantes del turno</Title>
              <Row label="Facturas vigentes" value={String(summary.invoicesCount)} />
              <Row label="Anuladas" value={String(summary.cancelledCount)} />
              <Row label="Pollos vendidos" value={formatChickenCount(summary.chickensSold)} />
              <Row label="Total vendido" value={formatCurrency(summary.grossSales)} bold />
              <Row label="Cobrado en efectivo" value={formatCurrency(summary.cashSales)} />
              <Row label="Transferencia / Deuna!" value={formatCurrency(expectedTransfer)} />
              <Row label="Tarjeta / Datafast" value={formatCurrency(expectedCard)} />
              <Sep />

              <Title>Flujo de efectivo</Title>
              <Row label="Fondo inicial" value={formatCurrency(summary.openingCash)} />
              <Row label="(+) Ventas efectivo" value={formatCurrency(summary.cashSales)} />
              {summary.manualIn > 0 && (
                <Row label="(+) Ingresos caja" value={formatCurrency(summary.manualIn)} />
              )}
              {summary.cashPurchases > 0 && (
                <Row label="(−) Compras efec." value={formatCurrency(summary.cashPurchases)} />
              )}
              {summary.cashRefunds > 0 && (
                <Row label="(−) Devoluciones" value={formatCurrency(summary.cashRefunds)} />
              )}
              {summary.manualOut > 0 && (
                <Row label="(−) Retiros" value={formatCurrency(summary.manualOut)} />
              )}
              {summary.bankDeposits > 0 && (
                <Row label="(−) Depósitos banco" value={formatCurrency(summary.bankDeposits)} />
              )}
              <div className="border-t border-black my-1" />
              <Row
                label="EFECTIVO ESPERADO"
                value={formatCurrency(summary.expectedCash)}
                bold
              />
              {!isPartial && (
                <>
                  <Row label="EFECTIVO CONTADO" value={formatCurrency(counted)} bold />
                  <Row label={`DIF. EFECTIVO (${diffLabel})`} value={fmtDiff(diff)} />
                  <Sep />
                  <Title>Transferencias y tarjetas</Title>
                  <Row label="Transf. esperado" value={formatCurrency(expectedTransfer)} />
                  <Row label="Transf. verificado" value={formatCurrency(countedTransfer)} bold />
                  {Math.abs(transferDiff) >= 0.01 && (
                    <Row label="Dif. transferencias" value={fmtDiff(transferDiff)} />
                  )}
                  <Row label="Tarjeta esperado" value={formatCurrency(expectedCard)} />
                  <Row label="Tarjeta verificado" value={formatCurrency(countedCard)} bold />
                  {Math.abs(cardDiff) >= 0.01 && (
                    <Row label="Dif. tarjetas" value={fmtDiff(cardDiff)} />
                  )}
                  <div className="border-t border-black my-1" />
                  <Row label="TOTAL ESPERADO" value={formatCurrency(expectedTotal)} bold />
                  <Row label="TOTAL CONTABILIZADO" value={formatCurrency(countedTotal)} bold />
                  <Row label={`ARQUEO (${totalDiffLabel})`} value={fmtDiff(totalDiff)} bold />
                </>
              )}

              {!isPartial && denomRows.length > 0 && (
                <>
                  <Sep />
                  <Title>Conteo por denominación</Title>
                  {denomRows.map((r) => (
                    <Row
                      key={r.key}
                      label={`${r.label} × ${denoms[r.key]}`}
                      value={formatCurrency(denomValue(r.key) * (denoms[r.key] || 0))}
                    />
                  ))}
                </>
              )}

              {cashTx.length > 0 && (
                <>
                  <Sep />
                  <Title>Movimientos efectivo ({cashTx.length})</Title>
                  {cashTx.map((t) => (
                    <div key={t.id} className="flex justify-between gap-2">
                      <span className="truncate">
                        {new Date(t.date).toLocaleTimeString('es-EC', {
                          hour: '2-digit',
                          minute: '2-digit',
                          hour12: false,
                        })}{' '}
                        {t.label}
                      </span>
                      <span className="font-mono tabular-nums whitespace-nowrap">
                        {t.cashEffect > 0 ? '+' : '−'}
                        {formatCurrency(Math.abs(t.cashEffect))}
                      </span>
                    </div>
                  ))}
                </>
              )}

              {shift.notes && (
                <>
                  <Sep />
                  <div>
                    <strong>Observaciones:</strong> {shift.notes}
                  </div>
                </>
              )}

              {!isPartial && (
                <div className="mt-10 space-y-10">
                  <div className="text-center">
                    <div className="border-t border-black mx-4 pt-1">
                      <div className="font-bold uppercase">{shift.closedBy || ' '}</div>
                      <div>CAJERO(A) RESPONSABLE</div>
                    </div>
                  </div>
                  <div className="text-center">
                    <div className="border-t border-black mx-4 pt-1">
                      <div className="font-bold uppercase">{supervisorName}</div>
                      <div>SUPERVISOR / ADMINISTRADOR</div>
                    </div>
                  </div>
                </div>
              )}
              <div className="text-center text-[9px] mt-4">Impreso: {printedAt}</div>
            </div>
          )}
        </div>

        {/* Footer */}
        <div className="px-4 sm:px-5 py-3.5 border-t border-[#E5E7EB] bg-[#FAF9F7] flex flex-wrap items-center justify-between gap-2 shrink-0">
          <button
            type="button"
            onClick={() =>
              downloadCashClosingPdf({
                shift,
                summary,
                transactions,
                config,
                isPartial,
              })
            }
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl border border-[#BBF7D0] bg-[#F0FDF4] hover:bg-[#DCFCE7] text-[#15803D] text-xs font-bold cursor-pointer"
          >
            <Download className="w-3.5 h-3.5" />
            <span>Descargar PDF (A4)</span>
          </button>

          <div className="flex items-center gap-2 ml-auto">
            <button
              type="button"
              onClick={onClose}
              className="px-4 py-2 text-xs font-semibold text-[#4B5563] hover:text-[#18181B] cursor-pointer"
            >
              Cerrar
            </button>
            <button
              type="button"
              onClick={() => window.print()}
              className="px-5 py-2 rounded-full bg-[#F26B21] hover:bg-[#EA580C] text-white text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer"
            >
              <Printer className="w-3.5 h-3.5" />
              <span>Imprimir ({format === 'a4' ? 'A4' : '80mm'})</span>
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
