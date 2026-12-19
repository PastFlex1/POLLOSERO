import { CheckCircle2, FileCode2, Printer, X } from 'lucide-react';
import { Order, SystemConfig } from '../types/pos';
import {
  formatCurrency,
  formatPaymentLabel,
  formatServiceLabel,
} from '../utils/posLogic';
import { downloadOrderXml, orderHasXml } from '../api/sriXml';
import { getTaxRegimeLabel } from '../utils/sriConfigLogic';

interface ReceiptModalProps {
  order: Order | null;
  config?: SystemConfig;
  onClose: () => void;
}

export function ReceiptModal({ order, config, onClose }: ReceiptModalProps) {
  if (!order) return null;

  const formattedDate = new Intl.DateTimeFormat('es-EC', {
    dateStyle: 'medium',
    timeStyle: 'short',
  }).format(new Date(order.createdAt));

  const commercialName = config?.company.commercialName || 'BRASA REAL · RICO POLLO';
  const legalName = config?.company.legalName;
  const ruc = config?.company.ruc || '1792485631001';
  const address = config?.company.branchAddress || config?.company.address || 'Matriz · Fuente de Soda';
  const logoUrl = config?.company.logoUrl;
  const regimeLabel = config?.company.taxRegime
    ? getTaxRegimeLabel(config.company.taxRegime, config.company.taxRegimeOther)
    : undefined;
  const footerNote = config?.printFormat.footerNote || '¡Gracias por su preferencia!';
  const showSriKey = config?.printFormat.showSriAccessKey ?? true;

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="receipt-modal-title"
      className="fixed inset-0 z-50 bg-[#18181B]/50 flex items-center justify-center p-4"
    >
      <div className="bg-white border border-[#E5E2DC] rounded-xl w-full max-w-md max-h-[92dvh] flex flex-col overflow-hidden shadow-xl">
        {/* Top confirmation header */}
        <div className="px-4 sm:px-5 py-3.5 sm:py-4 border-b border-[#E5E2DC] flex items-center justify-between shrink-0">
          <div className="flex items-center gap-2.5">
            <CheckCircle2 className="w-5 h-5 text-[#15803D]" aria-hidden="true" />
            <h2
              id="receipt-modal-title"
              className="text-base font-bold text-[#18181B]"
            >
              {order.documentType === '02' ? 'Nota de Venta' : 'Factura'}{' '}
              {order.invoiceNumber}
            </h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Cerrar ticket"
            className="p-1.5 text-[#57534E] hover:text-[#18181B] rounded-lg hover:bg-[#F1EFEA] cursor-pointer"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Printable Thermal Receipt Surface */}
        <div id="printable-receipt" className="p-4 sm:p-6 space-y-4 font-mono text-xs text-[#18181B] flex-1 min-h-0 overflow-y-auto">
          <div className="text-center border-b border-dashed border-[#D6D3CD] pb-3">
            {logoUrl && (
              <img
                src={logoUrl}
                alt={commercialName}
                className="h-12 w-auto mx-auto mb-2 object-contain"
              />
            )}
            <p className="font-display text-base font-bold tracking-tight">
              {commercialName}
            </p>
            {legalName && legalName !== commercialName && (
              <p className="text-[10px] text-[#57534E]">{legalName}</p>
            )}
            <p className="text-[11px] text-[#57534E] mt-0.5">RUC: {ruc}</p>
            <p className="text-[11px] text-[#57534E]">{address}</p>
            {regimeLabel && (
              <p className="text-[10px] font-semibold text-[#18181B] mt-0.5">
                {regimeLabel}
              </p>
            )}
            {config?.company.agenteRetencion && (
              <p className="text-[10px] text-[#57534E]">
                Agente de Retención Res. {config.company.agenteRetencion}
              </p>
            )}
            {config?.company.contribuyenteEspecial && (
              <p className="text-[10px] text-[#57534E]">
                Contribuyente Especial Nro. {config.company.contribuyenteEspecial}
              </p>
            )}
            <p className="text-[#57534E] mt-1 tabular-nums">{formattedDate}</p>
          </div>

          <div className="space-y-1 border-b border-dashed border-[#D6D3CD] pb-3">
            <div className="flex justify-between">
              <span className="text-[#57534E]">
                {order.documentType === '02' ? 'Nota de Venta:' : 'Factura:'}
              </span>
              <span className="font-semibold tabular-nums">{order.invoiceNumber}</span>
            </div>
            <div className="flex justify-between">
              <span className="text-[#57534E]">Folio:</span>
              <span className="font-semibold tabular-nums">#{order.folio}</span>
            </div>
            <div className="flex justify-between">
              <span className="text-[#57534E]">Servicio:</span>
              <span className="font-semibold">{formatServiceLabel(order)}</span>
            </div>
            {order.customerName && (
              <div className="flex justify-between gap-4">
                <span className="text-[#57534E]">Cliente:</span>
                <span className="text-right">{order.customerName}</span>
              </div>
            )}
            {order.customerIdentification && (
              <div className="flex justify-between gap-4">
                <span className="text-[#57534E]">Cédula/RUC:</span>
                <span className="text-right tabular-nums">{order.customerIdentification}</span>
              </div>
            )}
            {order.deliveryAddress && (
              <div className="flex justify-between gap-4">
                <span className="text-[#57534E]">Dirección:</span>
                <span className="text-right">{order.deliveryAddress}</span>
              </div>
            )}
          </div>

          <div className="space-y-2 border-b border-dashed border-[#D6D3CD] pb-3">
            {order.items.map((item) => (
              <div key={item.cartItemId} className="space-y-0.5">
                <div className="flex justify-between gap-3">
                  <span>
                    {item.quantity}x {item.name}
                  </span>
                  <span className="tabular-nums shrink-0">
                    {formatCurrency(item.unitPrice * item.quantity)}
                  </span>
                </div>
                {item.note && (
                  <p className="text-[11px] text-[#57534E] pl-4">* {item.note}</p>
                )}
              </div>
            ))}
          </div>

          <div className="space-y-1">
            <div className="flex justify-between text-[#57534E]">
              <span>Subtotal sin IVA</span>
              <span className="tabular-nums">
                {formatCurrency(order.subtotalBeforeTax ?? order.subtotal)}
              </span>
            </div>
            {order.discountAmount > 0 && (
              <div className="flex justify-between text-[#15803D]">
                <span>Descuento ({order.discountPercent}%)</span>
                <span className="tabular-nums">-{formatCurrency(order.discountAmount)}</span>
              </div>
            )}
            <div className="flex justify-between text-[#57534E]">
              <span>IVA ({order.taxRate ?? 15}%)</span>
              <span className="tabular-nums">{formatCurrency(order.taxAmount ?? 0)}</span>
            </div>
            <div className="flex justify-between text-sm font-bold pt-1">
              <span>TOTAL</span>
              <span className="tabular-nums">{formatCurrency(order.total)}</span>
            </div>
            <div className="flex justify-between text-[#57534E] pt-1">
              <span>Pago ({formatPaymentLabel(order.paymentMethod)})</span>
              <span className="tabular-nums">
                {formatCurrency(order.cashReceived ?? order.total)}
              </span>
            </div>
            {order.paymentBank && (
              <div className="flex justify-between gap-4 text-[11px] text-[#57534E]">
                <span>Banco / Entidad:</span>
                <span className="text-right font-medium text-[#18181B]">
                  {order.paymentBank}
                </span>
              </div>
            )}
            {order.paymentReference && (
              <div className="flex justify-between gap-4 text-[11px] text-[#57534E]">
                <span>Nro. Comprobante:</span>
                <span className="text-right font-mono font-semibold text-[#18181B]">
                  {order.paymentReference}
                </span>
              </div>
            )}
            {order.paymentMethod === 'efectivo' && (
              <div className="flex justify-between font-semibold">
                <span>Cambio</span>
                <span className="tabular-nums">
                  {formatCurrency(order.changeGiven ?? 0)}
                </span>
              </div>
            )}
          </div>

          {showSriKey && order.accessKey && (
            <div className="pt-2 border-t border-dashed border-[#D6D3CD] text-[10px] text-[#57534E] break-all space-y-1">
              <div className="flex items-center justify-between">
                <span className="font-semibold text-[#18181B]">ESTADO SRI:</span>
                <span
                  className={`font-bold uppercase ${
                    order.sriStatus === 'autorizada'
                      ? 'text-[#15803D]'
                      : order.sriStatus === 'devuelta'
                      ? 'text-[#B91C1C]'
                      : 'text-[#B45309]'
                  }`}
                >
                  {order.sriStatus}
                </span>
              </div>
              <p className="font-semibold text-[#18181B]">CLAVE DE ACCESO SRI:</p>
              <p className="mt-0.5">{order.accessKey}</p>
              {order.sriAuthorizationNumber && (
                <>
                  <p className="font-semibold text-[#18181B]">AUTORIZACIÓN SRI:</p>
                  <p>{order.sriAuthorizationNumber}</p>
                </>
              )}
              {order.sriErrorMessage && order.sriStatus !== 'autorizada' && (
                <p className="text-[#B91C1C] font-sans">{order.sriErrorMessage}</p>
              )}
            </div>
          )}

          <p className="text-center text-[11px] text-[#57534E] pt-2 border-t border-dashed border-[#D6D3CD]">
            {footerNote}
          </p>
        </div>

        {/* Actions */}
        <div className="px-4 sm:px-5 py-3.5 sm:py-4 bg-[#FAF9F7] border-t border-[#E5E2DC] flex items-center justify-between gap-2 shrink-0">
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => window.print()}
              className="inline-flex items-center gap-2 px-4 py-2 text-sm font-semibold text-[#18181B] bg-white border border-[#D6D3CD] hover:bg-[#F1EFEA] rounded-lg transition-colors cursor-pointer"
            >
              <Printer className="w-4 h-4" />
              <span>Imprimir</span>
            </button>
            {orderHasXml(order) && (
              <button
                type="button"
                onClick={() => void downloadOrderXml(order)}
                className="inline-flex items-center gap-1.5 px-3 py-2 text-sm font-semibold text-[#18181B] bg-white border border-[#D6D3CD] hover:bg-[#F1EFEA] rounded-lg transition-colors cursor-pointer"
              >
                <FileCode2 className="w-4 h-4" />
                <span>XML</span>
              </button>
            )}
          </div>
          <button
            type="button"
            onClick={onClose}
            className="px-5 py-2 text-sm font-semibold text-white bg-[#1C1917] hover:bg-[#292524] rounded-lg transition-colors cursor-pointer"
          >
            Listo
          </button>
        </div>
      </div>
    </div>
  );
}
