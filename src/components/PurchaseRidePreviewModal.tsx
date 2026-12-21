import { Download, Printer, X } from 'lucide-react';
import { useEffect, useMemo } from 'react';
import { Purchase, Supplier, SystemConfig } from '../types/pos';
import { calculatePurchaseTotals, formatCurrency, roundMoney } from '../utils/posLogic';
import {
  downloadPurchaseRidePdf,
  purchasePaymentDescription,
} from '../utils/purchaseRidePdfGenerator';
import { getTaxRegimeLabel } from '../utils/sriConfigLogic';
import { PrintPortal } from './PrintPortal';
import { SriAccessKeyBarcode } from './SriAccessKeyBarcode';

interface PurchaseRidePreviewModalProps {
  purchase: Purchase | null;
  supplier?: Supplier;
  config?: SystemConfig;
  onClose: () => void;
}

export function PurchaseRidePreviewModal({
  purchase,
  supplier,
  config,
  onClose,
}: PurchaseRidePreviewModalProps) {
  useEffect(() => {
    if (!purchase) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [purchase, onClose]);

  const fallbackRate = useMemo(() => {
    if (!purchase || purchase.subtotal <= 0) return 15;
    return Math.round((purchase.taxAmount / purchase.subtotal) * 100);
  }, [purchase]);

  const totals = useMemo(
    () =>
      purchase
        ? calculatePurchaseTotals(purchase.items, fallbackRate)
        : calculatePurchaseTotals([], 15),
    [purchase, fallbackRate]
  );

  if (!purchase) return null;

  const company = config?.company;
  const commercialName = company?.commercialName || 'MI EMPRESA';
  const legalName = company?.legalName || commercialName;
  const companyRuc = company?.ruc || 'Sin RUC';
  const dirMatriz = company?.address || '—';
  const dirSucursal = company?.branchAddress || dirMatriz;
  const obligado = company?.accountingRequired ? 'SI' : 'NO';
  const regimeLabel = company?.taxRegime
    ? getTaxRegimeLabel(company.taxRegime, company.taxRegimeOther)
    : undefined;

  const formattedDate = new Date(purchase.createdAt).toLocaleDateString('es-EC', {
    day: '2-digit',
    month: '2-digit',
    year: 'numeric',
  });
  const formattedDateTime = new Date(purchase.createdAt).toLocaleString('es-EC', {
    day: '2-digit',
    month: '2-digit',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
    hour12: false,
  });

  const taxedBuckets = totals.byRate.filter((b) => b.rate > 0);
  const barcodeCode = (purchase.invoiceNumber || purchase.id).replace(/[^A-Za-z0-9-]/g, '');

  const rideSheet = (
    <div className="bg-white text-black mx-auto max-w-[794px] border border-[#D1D5DB] print:border-none shadow-md print:shadow-none p-4 sm:p-6 space-y-4 font-sans text-xs">
      {/* Header Row */}
      <div className="grid grid-cols-1 md:grid-cols-2 gap-4 items-stretch">
              {/* Top-Left: Logo + Company Box */}
              <div className="flex flex-col justify-between gap-2.5">
                <div className="h-28 flex items-center justify-center">
                  {company?.logoUrl ? (
                    <img
                      src={company.logoUrl}
                      alt={commercialName}
                      className="max-h-28 max-w-full w-auto object-contain"
                    />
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
                  {regimeLabel && <p className="text-[10px]">{regimeLabel}</p>}
                  <p className="font-bold pt-0.5">
                    OBLIGADO A LLEVAR CONTABILIDAD: {obligado}
                  </p>
                </div>
              </div>

              {/* Top-Right: Fiscal / Order Info Box */}
              <div className="border border-black rounded-lg p-3.5 flex flex-col justify-between space-y-2 text-[11px]">
                <div className="space-y-1.5">
                  <p className="font-bold text-sm">R.U.C.: {companyRuc}</p>
                  <p className="font-extrabold text-base tracking-wide">ORDEN DE COMPRA</p>
                  <p className="font-bold text-xs font-mono">
                    No. Factura Ref.: {purchase.invoiceNumber}
                  </p>
                  <div>
                    <p className="text-[10px] font-semibold text-[#374151]">
                      CÓDIGO DE REGISTRO:
                    </p>
                    <p className="font-mono text-[11px] font-bold">{purchase.id.toUpperCase()}</p>
                  </div>
                  <div className="grid grid-cols-[auto_1fr] gap-x-3 gap-y-1 pt-1 text-[11px]">
                    <span className="font-bold">FECHA REGISTRO:</span>
                    <span className="font-mono">{formattedDateTime}</span>
                    <span className="font-bold">ESTADO:</span>
                    <span>{purchase.status === 'registrada' ? 'REGISTRADA' : 'ANULADA'}</span>
                    <span className="font-bold">FORMA DE PAGO:</span>
                    <span className="uppercase">{purchase.paymentMethod}</span>
                  </div>
                </div>

                <div className="pt-1">
                  <SriAccessKeyBarcode accessKey={barcodeCode || purchase.id} />
                </div>
              </div>
            </div>

            {/* Supplier Info Box */}
            <div className="border border-black rounded-lg p-3 grid grid-cols-1 sm:grid-cols-2 gap-x-6 gap-y-1.5 text-[11px]">
              <p>
                <span className="font-semibold">Proveedor / Razón Social: </span>
                <span className="font-bold">{supplier?.name || purchase.supplierName}</span>
              </p>
              <p>
                <span className="font-semibold">Rubro: </span>
                <span>{supplier?.category || 'Insumos / Mercadería'}</span>
              </p>
              <p>
                <span className="font-semibold">R.U.C. Proveedor: </span>
                <span className="font-mono font-bold">{supplier?.ruc || '—'}</span>
              </p>
              <p>
                <span className="font-semibold">Teléfono: </span>
                <span className="font-mono">{supplier?.phone || '—'}</span>
              </p>
              <p>
                <span className="font-semibold">Fecha de Emisión: </span>
                <span className="font-mono font-bold">{formattedDate}</span>
              </p>
              <p>
                <span className="font-semibold">Correo: </span>
                <span>{supplier?.email || '—'}</span>
              </p>
              <p className="sm:col-span-2">
                <span className="font-semibold">Dirección: </span>
                <span>{supplier?.address || 'Sin dirección registrada'}</span>
              </p>
            </div>

            {/* Details Table */}
            <div className="overflow-x-auto">
              <table className="w-full border-collapse text-[11px]">
                <thead>
                  <tr className="font-bold text-center">
                    <th className="border border-black py-1.5 px-2">Cód. SKU</th>
                    <th className="border border-black py-1.5 px-2">Cantidad</th>
                    <th className="border border-black py-1.5 px-2 text-left">Descripción</th>
                    <th className="border border-black py-1.5 px-2 text-right">Costo Unit.</th>
                    <th className="border border-black py-1.5 px-2">IVA %</th>
                    <th className="border border-black py-1.5 px-2 text-right">IVA ($)</th>
                    <th className="border border-black py-1.5 px-2 text-right">Subtotal</th>
                  </tr>
                </thead>
                <tbody>
                  {purchase.items.map((item, idx) => {
                    const lineRate =
                      item.taxRate !== undefined && Number.isFinite(item.taxRate)
                        ? Math.max(0, item.taxRate)
                        : fallbackRate;
                    const lineSub = roundMoney(item.quantity * item.unitCost);
                    const lineTax = lineRate === 0 ? 0 : roundMoney((lineSub * lineRate) / 100);
                    return (
                      <tr key={`${item.productId}-${idx}`}>
                        <td className="border border-black py-1.5 px-2 text-center font-mono">
                          #{item.sku}
                        </td>
                        <td className="border border-black py-1.5 px-2 text-center font-mono">
                          {Number(item.quantity).toFixed(2)}
                        </td>
                        <td className="border border-black py-1.5 px-2">{item.productName}</td>
                        <td className="border border-black py-1.5 px-2 text-right font-mono">
                          {formatCurrency(item.unitCost)}
                        </td>
                        <td className="border border-black py-1.5 px-2 text-center font-mono font-semibold">
                          {lineRate}%
                        </td>
                        <td className="border border-black py-1.5 px-2 text-right font-mono">
                          {formatCurrency(lineTax)}
                        </td>
                        <td className="border border-black py-1.5 px-2 text-right font-mono font-semibold">
                          {formatCurrency(lineSub)}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>

            {/* Bottom Section: Additional Info + Payment | Tax Summary */}
            <div className="grid grid-cols-1 md:grid-cols-12 gap-4 items-start pt-1">
              {/* Left 7 cols */}
              <div className="md:col-span-7 space-y-3 text-[11px]">
                <div className="border border-black">
                  <div className="border-b border-black py-1 px-2 text-center font-bold">
                    Información Adicional
                  </div>
                  <div className="p-2.5 space-y-1">
                    <p>
                      <span className="font-bold">Factura Proveedor: </span>
                      <span className="font-mono">{purchase.invoiceNumber}</span>
                    </p>
                    <p>
                      <span className="font-bold">Contacto: </span>
                      <span>{supplier?.contactName || supplier?.name || purchase.supplierName}</span>
                    </p>
                    <p>
                      <span className="font-bold">Observaciones: </span>
                      <span>{purchase.notes || 'Sin observaciones adicionales'}</span>
                    </p>
                  </div>
                </div>

                <table className="w-full border-collapse text-[11px]">
                  <thead>
                    <tr className="font-bold text-center">
                      <th className="border border-black py-1 px-2">Forma de pago</th>
                      <th className="border border-black py-1 px-2 w-24">Valor</th>
                    </tr>
                  </thead>
                  <tbody>
                    <tr>
                      <td className="border border-black py-1.5 px-2">
                        {purchasePaymentDescription(purchase.paymentMethod, config)}
                      </td>
                      <td className="border border-black py-1.5 px-2 text-right font-mono font-semibold">
                        {totals.total.toFixed(2)}
                      </td>
                    </tr>
                  </tbody>
                </table>
              </div>

              {/* Right 5 cols: SRI Tax Totals */}
              <div className="md:col-span-5">
                <table className="w-full border-collapse text-[11px]">
                  <tbody>
                    {totals.byRate.map((b) => (
                      <tr key={`ride-sub-${b.rate}`}>
                        <td className="border border-black py-1 px-2">
                          {b.rate === 0
                            ? 'SUBTOTAL SIN IVA (0%)'
                            : `SUBTOTAL IVA ${b.rate}%`}
                        </td>
                        <td className="border border-black py-1 px-2 text-right font-mono w-24">
                          {b.subtotal.toFixed(2)}
                        </td>
                      </tr>
                    ))}
                    {taxedBuckets.length === 0 ? (
                      <tr>
                        <td className="border border-black py-1 px-2">IVA 0%</td>
                        <td className="border border-black py-1 px-2 text-right font-mono">
                          0.00
                        </td>
                      </tr>
                    ) : (
                      taxedBuckets.map((b) => (
                        <tr key={`ride-tax-${b.rate}`}>
                          <td className="border border-black py-1 px-2">IVA {b.rate}%</td>
                          <td className="border border-black py-1 px-2 text-right font-mono">
                            {b.taxAmount.toFixed(2)}
                          </td>
                        </tr>
                      ))
                    )}
                    <tr className="font-bold text-xs">
                      <td className="border border-black py-1.5 px-2">VALOR TOTAL</td>
                      <td className="border border-black py-1.5 px-2 text-right font-mono">
                        {totals.total.toFixed(2)}
                      </td>
                    </tr>
                  </tbody>
                </table>
              </div>
            </div>
          </div>
  );

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="purchase-ride-preview-title"
      className="fixed inset-0 z-50 bg-[#18181B]/65 flex items-center justify-center p-2.5 sm:p-5"
    >
      <PrintPortal paperSize="A4">{rideSheet}</PrintPortal>

      <div className="bg-[#F4F5F7] border border-[#D6D3CD] rounded-2xl w-full max-w-4xl max-h-[95dvh] flex flex-col overflow-hidden shadow-2xl">
        <div className="bg-white px-4 sm:px-5 py-3 border-b border-[#E5E2DC] flex flex-wrap items-center justify-between gap-2 shrink-0">
          <div>
            <h2
              id="purchase-ride-preview-title"
              className="text-sm sm:text-base font-bold text-[#18181B]"
            >
              Vista previa Orden de Compra (RIDE) · {purchase.invoiceNumber}
            </h2>
            <p className="text-[11px] text-[#57534E]">
              Formato documento A4 para archivo, impresión o descarga en PDF.
            </p>
          </div>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => window.print()}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-[#18181B] bg-white border border-[#D6D3CD] hover:bg-[#F1EFEA] rounded-lg cursor-pointer"
            >
              <Printer className="w-3.5 h-3.5" aria-hidden="true" />
              <span>Imprimir</span>
            </button>
            <button
              type="button"
              onClick={() => downloadPurchaseRidePdf(purchase, supplier, config)}
              className="inline-flex items-center gap-1.5 px-3.5 py-1.5 text-xs font-semibold text-white bg-[#F26B21] hover:bg-[#EA580C] rounded-lg cursor-pointer"
            >
              <Download className="w-3.5 h-3.5" aria-hidden="true" />
              <span>Descargar PDF</span>
            </button>
            <button
              type="button"
              onClick={onClose}
              aria-label="Cerrar vista previa"
              className="p-1.5 text-[#57534E] hover:text-[#18181B] rounded-lg hover:bg-[#F1EFEA] cursor-pointer"
            >
              <X className="w-5 h-5" />
            </button>
          </div>
        </div>

        <div className="p-3 sm:p-6 overflow-y-auto flex-1">{rideSheet}</div>
      </div>
    </div>
  );
}
