import { Download, FileCode2, FileText, Printer, Receipt, X } from 'lucide-react';
import { useEffect, useState } from 'react';
import { CreditNote, SystemConfig } from '../types/pos';
import { creditNoteHasXml, downloadCreditNoteXml } from '../api/sriXml';
import { formatCurrency, roundMoney } from '../utils/posLogic';
import { downloadCreditNoteRidePdf } from '../utils/ridePdfGenerator';
import { getTaxRegimeLabel } from '../utils/sriConfigLogic';
import { PrintPaperSize, PrintPortal } from './PrintPortal';
import { SriAccessKeyBarcode } from './SriAccessKeyBarcode';

interface CreditNotePrintModalProps {
  creditNote: CreditNote | null;
  config?: SystemConfig;
  onClose: () => void;
}

export function CreditNotePrintModal({
  creditNote,
  config,
  onClose,
}: CreditNotePrintModalProps) {
  const configuredSize: PrintPaperSize = config?.printFormat.paperSize ?? '80mm';
  const thermalSize: '80mm' | '58mm' = configuredSize === '58mm' ? '58mm' : '80mm';
  const [paperFormat, setPaperFormat] = useState<PrintPaperSize>(configuredSize);

  useEffect(() => {
    if (creditNote) {
      setPaperFormat(config?.printFormat.paperSize ?? '80mm');
    }
  }, [creditNote?.id, config?.printFormat.paperSize]);

  useEffect(() => {
    if (!creditNote) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [creditNote, onClose]);

  if (!creditNote) return null;

  const company = config?.company;
  const commercialName = company?.commercialName || 'MI EMPRESA';
  const legalName = company?.legalName || commercialName;
  const ruc = company?.ruc || 'Sin RUC configurado';
  const address = company?.branchAddress || company?.address || '';
  const dirMatriz = company?.address || address || '—';
  const dirSucursal = company?.branchAddress || dirMatriz;
  const obligado = company?.accountingRequired ? 'SI' : 'NO';
  const regimeLabel = company?.taxRegime
    ? getTaxRegimeLabel(company.taxRegime, company.taxRegimeOther)
    : undefined;
  const envLabel =
    config?.signature?.environment === 'produccion' ? 'PRODUCCIÓN' : 'PRUEBAS';
  const showSriKey = config?.printFormat.showSriAccessKey ?? true;

  const formattedDateTime = new Date(creditNote.createdAt).toLocaleString('es-EC', {
    dateStyle: 'medium',
    timeStyle: 'short',
  });
  const formattedShortDate = new Date(creditNote.createdAt).toLocaleDateString('es-EC');
  const formattedSustentoDate = new Date(creditNote.affectedInvoiceDate).toLocaleDateString('es-EC');
  const authSameAsKey = creditNote.authorizationNumber === creditNote.accessKey;

  const divisor =
    config?.admin?.pricesIncludeTax !== false && creditNote.taxRate > 0
      ? 1 + creditNote.taxRate / 100
      : 1;

  const thermalSheet = (
    <div className="p-3 sm:p-5 space-y-3.5 font-mono text-xs text-[#18181B] bg-white">
      <div className="text-center border-b border-dashed border-[#D6D3CD] pb-3">
        {company?.logoUrl && (
          <img
            src={company.logoUrl}
            alt={commercialName}
            className="max-h-20 max-w-[210px] w-auto mx-auto mb-2 object-contain"
          />
        )}
        <p className="font-display text-base font-bold tracking-tight">{commercialName}</p>
        {legalName !== commercialName && (
          <p className="text-[10px] text-[#57534E]">{legalName}</p>
        )}
        <p className="text-[11px] text-[#57534E] mt-0.5">RUC: {ruc}</p>
        {address && <p className="text-[11px] text-[#57534E]">{address}</p>}
        {regimeLabel && (
          <p className="text-[10px] font-semibold text-[#18181B] mt-0.5">{regimeLabel}</p>
        )}
        <p className="font-bold text-xs uppercase mt-1.5">NOTA DE CRÉDITO ELECTRÓNICA</p>
        <p className="font-bold tabular-nums">{creditNote.creditNoteNumber}</p>
        <p className="text-[#57534E] mt-0.5 tabular-nums">{formattedDateTime}</p>
      </div>

      <div className="space-y-1 border-b border-dashed border-[#D6D3CD] pb-3 text-[11px]">
        <div className="flex justify-between gap-3">
          <span className="text-[#57534E]">Cliente:</span>
          <span className="text-right font-semibold">{creditNote.customerName}</span>
        </div>
        <div className="flex justify-between gap-3">
          <span className="text-[#57534E]">Cédula/RUC:</span>
          <span className="text-right tabular-nums">{creditNote.customerIdentification}</span>
        </div>
        <div className="flex justify-between gap-3">
          <span className="text-[#57534E]">Factura Modif.:</span>
          <span className="text-right font-semibold tabular-nums">
            {creditNote.affectedInvoiceNumber}
          </span>
        </div>
        <div className="flex justify-between gap-3">
          <span className="text-[#57534E]">Fecha Sustento:</span>
          <span className="text-right tabular-nums">{formattedSustentoDate}</span>
        </div>
        <div>
          <span className="text-[#57534E] block">Motivo:</span>
          <span className="font-semibold break-words">{creditNote.reason}</span>
        </div>
      </div>

      <div className="space-y-2 border-b border-dashed border-[#D6D3CD] pb-3">
        {creditNote.items.map((item) => (
          <div key={item.cartItemId} className="flex justify-between gap-3">
            <span>
              {item.quantity}x {item.name}
              {item.variant ? ` (${item.variant})` : ''}
            </span>
            <span className="tabular-nums shrink-0">
              {formatCurrency(item.unitPrice * item.quantity)}
            </span>
          </div>
        ))}
      </div>

      <div className="space-y-1">
        <div className="flex justify-between text-[#57534E]">
          <span>Subtotal sin IVA</span>
          <span className="tabular-nums">{formatCurrency(creditNote.subtotalBeforeTax)}</span>
        </div>
        <div className="flex justify-between text-[#57534E]">
          <span>IVA ({creditNote.taxRate}%)</span>
          <span className="tabular-nums">{formatCurrency(creditNote.taxAmount)}</span>
        </div>
        <div className="flex justify-between text-sm font-bold pt-1">
          <span>TOTAL NC</span>
          <span className="tabular-nums">{formatCurrency(creditNote.total)}</span>
        </div>
      </div>

      {showSriKey && creditNote.accessKey && (
        <div className="pt-2 border-t border-dashed border-[#D6D3CD] text-[10px] text-[#57534E] break-all space-y-1.5">
          <div className="flex items-center justify-between">
            <span className="font-semibold text-[#18181B]">ESTADO SRI:</span>
            <span className="font-bold uppercase text-[#18181B]">{creditNote.sriStatus}</span>
          </div>
          <p className="font-semibold text-[#18181B]">
            {authSameAsKey
              ? 'CLAVE DE ACCESO / AUTORIZACIÓN SRI:'
              : 'CLAVE DE ACCESO SRI:'}
          </p>
          <SriAccessKeyBarcode accessKey={creditNote.accessKey} />
          {creditNote.authorizationNumber && !authSameAsKey && (
            <>
              <p className="font-semibold text-[#18181B]">AUTORIZACIÓN SRI:</p>
              <p>{creditNote.authorizationNumber}</p>
            </>
          )}
        </div>
      )}
    </div>
  );

  const a4Sheet = (
    <div className="bg-white text-black p-5 sm:p-7 space-y-4 font-sans text-xs">
      <div className="grid grid-cols-1 md:grid-cols-2 gap-4 items-stretch">
        <div className="flex flex-col justify-between gap-2.5">
          <div className="h-28 flex items-center justify-center">
            {company?.logoUrl ? (
              <img src={company.logoUrl} alt={commercialName} className="max-h-28 max-w-full w-auto object-contain" />
            ) : (
              <p className="text-lg font-extrabold tracking-tight text-center uppercase">
                {commercialName}
              </p>
            )}
          </div>
          <div className="border border-black rounded-lg p-3 space-y-1 text-[11px] leading-snug">
            <p className="font-bold uppercase text-xs">{legalName}</p>
            {commercialName !== legalName && (
              <p className="font-bold uppercase">{commercialName}</p>
            )}
            <p>
              <span className="font-semibold">Dirección Matriz:</span> {dirMatriz}
            </p>
            <p>
              <span className="font-semibold">Dirección Sucursal:</span> {dirSucursal}
            </p>
            {regimeLabel && <p>{regimeLabel}</p>}
            <p className="font-semibold pt-0.5">OBLIGADO A LLEVAR CONTABILIDAD: {obligado}</p>
          </div>
        </div>

        <div className="border border-black rounded-lg p-3.5 space-y-2 text-[11px]">
          <p className="text-sm font-bold">R.U.C.: {ruc}</p>
          <p className="text-base font-extrabold tracking-wide">NOTA DE CRÉDITO</p>
          <p className="font-mono text-sm font-bold">No. {creditNote.creditNoteNumber}</p>
          <div>
            <p className="font-bold text-[10px]">NÚMERO DE AUTORIZACIÓN:</p>
            <p className="font-mono text-[10px] break-all">
              {creditNote.authorizationNumber || creditNote.accessKey || 'PENDIENTE'}
            </p>
          </div>
          <div className="grid grid-cols-2 gap-1 text-[10.5px]">
            <span className="font-semibold">AMBIENTE:</span>
            <span>{envLabel}</span>
            <span className="font-semibold">EMISIÓN:</span>
            <span>NORMAL</span>
          </div>
          {showSriKey && creditNote.accessKey && (
            <div className="pt-1">
              <p className="font-bold text-[10px] mb-1">CLAVE DE ACCESO</p>
              <SriAccessKeyBarcode accessKey={creditNote.accessKey} />
            </div>
          )}
        </div>
      </div>

      <div className="border border-black rounded-lg p-3 grid grid-cols-1 sm:grid-cols-2 gap-2 text-[11px]">
        <p>
          <span className="font-semibold">Razón Social / Nombres:</span>{' '}
          <strong className="uppercase">{creditNote.customerName}</strong>
        </p>
        <p>
          <span className="font-semibold">Identificación:</span>{' '}
          <strong className="font-mono">{creditNote.customerIdentification}</strong>
        </p>
        <p>
          <span className="font-semibold">Fecha Emisión:</span> {formattedShortDate}
        </p>
        <p>
          <span className="font-semibold">Comprobante que se modifica:</span>{' '}
          <strong className="font-mono">FACTURA {creditNote.affectedInvoiceNumber}</strong> ({formattedSustentoDate})
        </p>
        <p className="sm:col-span-2">
          <span className="font-semibold">Razón de Modificación:</span>{' '}
          <strong>{creditNote.reason}</strong>
        </p>
      </div>

      <table className="w-full border-collapse text-[11px]">
        <thead>
          <tr className="bg-neutral-100">
            <th className="border border-black py-1.5 px-2 text-left">Cód.</th>
            <th className="border border-black py-1.5 px-2 text-right w-20">Cant.</th>
            <th className="border border-black py-1.5 px-2 text-left">Descripción</th>
            <th className="border border-black py-1.5 px-2 text-right w-24">P. Unitario</th>
            <th className="border border-black py-1.5 px-2 text-right w-24">Total</th>
          </tr>
        </thead>
        <tbody>
          {creditNote.items.map((item) => {
            const unitSinIva = item.unitPrice / divisor;
            const lineTot = roundMoney(unitSinIva * item.quantity);
            return (
              <tr key={item.cartItemId}>
                <td className="border border-black py-1.5 px-2 font-mono">{item.productId.slice(0, 10)}</td>
                <td className="border border-black py-1.5 px-2 text-right font-mono">{item.quantity}</td>
                <td className="border border-black py-1.5 px-2">
                  {item.name}
                  {item.variant ? ` (${item.variant})` : ''}
                </td>
                <td className="border border-black py-1.5 px-2 text-right font-mono">
                  {unitSinIva.toFixed(2)}
                </td>
                <td className="border border-black py-1.5 px-2 text-right font-mono">
                  {lineTot.toFixed(2)}
                </td>
              </tr>
            );
          })}
        </tbody>
      </table>

      <div className="grid grid-cols-1 md:grid-cols-12 gap-4 items-start">
        <div className="md:col-span-7 border border-black p-3 text-[11px] space-y-1">
          <p className="font-bold border-b border-black pb-1 mb-1">Información Adicional</p>
          <p>Email: {creditNote.customerEmail || '—'}</p>
          <p>Estado SRI: {creditNote.sriStatus.toUpperCase()}</p>
        </div>
        <table className="md:col-span-5 w-full border-collapse text-[11px]">
          <tbody>
            <tr>
              <td className="border border-black py-1 px-2">SUBTOTAL {creditNote.taxRate}%</td>
              <td className="border border-black py-1 px-2 text-right font-mono">
                {(creditNote.taxRate > 0 ? creditNote.subtotalBeforeTax : 0).toFixed(2)}
              </td>
            </tr>
            <tr>
              <td className="border border-black py-1 px-2">SUBTOTAL 0%</td>
              <td className="border border-black py-1 px-2 text-right font-mono">
                {(creditNote.taxRate === 0 ? creditNote.subtotalBeforeTax : 0).toFixed(2)}
              </td>
            </tr>
            <tr>
              <td className="border border-black py-1 px-2">SUBTOTAL SIN IMPUESTOS</td>
              <td className="border border-black py-1 px-2 text-right font-mono">
                {creditNote.subtotalBeforeTax.toFixed(2)}
              </td>
            </tr>
            <tr>
              <td className="border border-black py-1 px-2">IVA {creditNote.taxRate}%</td>
              <td className="border border-black py-1 px-2 text-right font-mono">
                {creditNote.taxAmount.toFixed(2)}
              </td>
            </tr>
            <tr className="font-bold text-xs">
              <td className="border border-black py-1.5 px-2">VALOR MODIFICACIÓN</td>
              <td className="border border-black py-1.5 px-2 text-right font-mono">
                {creditNote.total.toFixed(2)}
              </td>
            </tr>
          </tbody>
        </table>
      </div>
    </div>
  );

  const activeSheet = paperFormat === 'A4' ? a4Sheet : thermalSheet;

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="nc-print-modal-title"
      className="fixed inset-0 z-50 bg-[#18181B]/50 flex items-center justify-center p-3 sm:p-4"
    >
      <PrintPortal paperSize={paperFormat}>{activeSheet}</PrintPortal>

      <div
        className={`bg-white border border-[#E5E2DC] rounded-xl w-full max-h-[92dvh] flex flex-col overflow-hidden shadow-xl ${
          paperFormat === 'A4' ? 'max-w-4xl' : 'max-w-md'
        }`}
      >
        <div className="px-4 sm:px-5 py-3 border-b border-[#E5E2DC] flex flex-wrap items-center justify-between gap-2 shrink-0">
          <h2 id="nc-print-modal-title" className="text-sm sm:text-base font-bold text-[#18181B]">
            Nota de Crédito {creditNote.creditNoteNumber}
          </h2>

          <div className="flex items-center gap-2">
            <div className="inline-flex rounded-lg bg-[#F3F4F6] p-0.5 text-xs">
              <button
                type="button"
                onClick={() => setPaperFormat(thermalSize)}
                className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-md font-semibold cursor-pointer ${
                  paperFormat !== 'A4'
                    ? 'bg-white text-[#18181B] shadow-2xs'
                    : 'text-[#6B7280] hover:text-[#18181B]'
                }`}
              >
                <Receipt className="w-3.5 h-3.5" aria-hidden="true" />
                <span>{thermalSize}</span>
              </button>
              <button
                type="button"
                onClick={() => setPaperFormat('A4')}
                className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-md font-semibold cursor-pointer ${
                  paperFormat === 'A4'
                    ? 'bg-white text-[#18181B] shadow-2xs'
                    : 'text-[#6B7280] hover:text-[#18181B]'
                }`}
              >
                <FileText className="w-3.5 h-3.5" aria-hidden="true" />
                <span>A4</span>
              </button>
            </div>
            <button
              type="button"
              onClick={onClose}
              aria-label="Cerrar vista previa de nota de crédito"
              className="p-1.5 text-[#57534E] hover:text-[#18181B] rounded-lg hover:bg-[#F1EFEA] cursor-pointer"
            >
              <X className="w-5 h-5" />
            </button>
          </div>
        </div>

        <div className="flex-1 min-h-0 overflow-y-auto bg-[#F4F5F7] p-3 sm:p-4">
          <div className={`mx-auto bg-white shadow-sm ${paperFormat === 'A4' ? 'max-w-[794px]' : 'max-w-[340px]'}`}>
            {activeSheet}
          </div>
        </div>

        <div className="px-4 sm:px-5 py-3 bg-[#FAF9F7] border-t border-[#E5E2DC] flex flex-wrap items-center justify-between gap-2 shrink-0">
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => window.print()}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs sm:text-sm font-semibold text-white bg-[#F26B21] hover:bg-[#EA580C] rounded-lg cursor-pointer"
            >
              <Printer className="w-4 h-4" />
              <span>Imprimir ({paperFormat})</span>
            </button>
            <button
              type="button"
              onClick={() => downloadCreditNoteRidePdf(creditNote, config)}
              className="inline-flex items-center gap-1.5 px-3 py-2 text-xs sm:text-sm font-semibold text-[#C2410C] bg-[#FFF7ED] border border-[#FED7AA] hover:bg-[#FFEDD5] rounded-lg cursor-pointer"
            >
              <Download className="w-4 h-4" />
              <span>RIDE PDF</span>
            </button>
            {creditNoteHasXml(creditNote) && (
              <button
                type="button"
                onClick={() => void downloadCreditNoteXml(creditNote)}
                className="inline-flex items-center gap-1.5 px-3 py-2 text-xs sm:text-sm font-semibold text-[#18181B] bg-white border border-[#D6D3CD] hover:bg-[#F1EFEA] rounded-lg cursor-pointer"
              >
                <FileCode2 className="w-4 h-4" />
                <span>XML</span>
              </button>
            )}
          </div>
          <button
            type="button"
            onClick={onClose}
            className="px-5 py-2 text-sm font-semibold text-white bg-[#1C1917] hover:bg-[#292524] rounded-lg cursor-pointer"
          >
            Listo
          </button>
        </div>
      </div>
    </div>
  );
}
