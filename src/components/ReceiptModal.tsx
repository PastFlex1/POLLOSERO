import { ArrowRight, CheckCircle2, ChefHat, Download, FileCode2, Printer, ReceiptText, X } from 'lucide-react';
import { useEffect, useState } from 'react';
import { Order, SystemConfig } from '../types/pos';
import {
  formatChickenCount,
  formatCurrency,
  formatPaymentLabel,
  formatServiceLabel,
} from '../utils/posLogic';
import { downloadOrderXml, orderHasXml } from '../api/sriXml';
import { downloadInvoiceRidePdf } from '../utils/ridePdfGenerator';
import { getTaxRegimeLabel } from '../utils/sriConfigLogic';
import { SriAccessKeyBarcode } from './SriAccessKeyBarcode';

interface ReceiptModalProps {
  order: Order | null;
  config?: SystemConfig;
  initialStep?: 'comanda' | 'ticket';
  onClose: () => void;
}

export function ReceiptModal({
  order,
  config,
  initialStep = 'ticket',
  onClose,
}: ReceiptModalProps) {
  const [step, setStep] = useState<'comanda' | 'ticket'>(initialStep);

  useEffect(() => {
    if (order) {
      setStep(initialStep);
    }
  }, [order?.id, initialStep]);

  if (!order) return null;

  const formattedDate = new Intl.DateTimeFormat('es-EC', {
    dateStyle: 'medium',
    timeStyle: 'short',
  }).format(new Date(order.createdAt));

  const kitchenPrefix = config?.admin.kitchenPrefix || 'CMD';
  const comandaNumber = order.comandaNumber ?? order.folio;
  const docLabel = order.documentType === '02' ? 'Nota de Venta' : 'Factura';
  const commercialName = config?.company.commercialName || 'MI EMPRESA';
  const legalName = config?.company.legalName;
  const ruc = config?.company.ruc || 'Sin RUC configurado';
  const address = config?.company.branchAddress || config?.company.address || '';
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
        <div className="px-4 sm:px-5 pt-3.5 pb-3 border-b border-[#E5E2DC] space-y-2.5 shrink-0">
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-2.5 min-w-0">
              {step === 'comanda' ? (
                <ChefHat className="w-5 h-5 text-[#F26B21] shrink-0" aria-hidden="true" />
              ) : (
                <CheckCircle2 className="w-5 h-5 text-[#15803D] shrink-0" aria-hidden="true" />
              )}
              <h2
                id="receipt-modal-title"
                className="text-base font-bold text-[#18181B] truncate"
              >
                {step === 'comanda'
                  ? `Comanda ${kitchenPrefix}-${comandaNumber}`
                  : `${docLabel} ${order.invoiceNumber}`}
              </h2>
            </div>
            <button
              type="button"
              onClick={onClose}
              aria-label="Cerrar ticket"
              className="p-1.5 text-[#57534E] hover:text-[#18181B] rounded-lg hover:bg-[#F1EFEA] cursor-pointer shrink-0"
            >
              <X className="w-5 h-5" />
            </button>
          </div>

          <div
            role="tablist"
            aria-label="Paso de impresión"
            className="grid grid-cols-2 gap-1 p-1 bg-[#F3F4F6] rounded-lg"
          >
            <button
              type="button"
              role="tab"
              aria-selected={step === 'comanda'}
              onClick={() => setStep('comanda')}
              className={`inline-flex items-center justify-center gap-1.5 py-1.5 px-2 text-xs font-bold rounded-md transition-colors cursor-pointer ${
                step === 'comanda'
                  ? 'bg-white text-[#C2410C] shadow-xs'
                  : 'text-[#6B7280] hover:text-[#18181B]'
              }`}
            >
              <ChefHat className="w-3.5 h-3.5" aria-hidden="true" />
              <span>1. Comanda</span>
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={step === 'ticket'}
              onClick={() => setStep('ticket')}
              className={`inline-flex items-center justify-center gap-1.5 py-1.5 px-2 text-xs font-bold rounded-md transition-colors cursor-pointer ${
                step === 'ticket'
                  ? 'bg-white text-[#15803D] shadow-xs'
                  : 'text-[#6B7280] hover:text-[#18181B]'
              }`}
            >
              <ReceiptText className="w-3.5 h-3.5" aria-hidden="true" />
              <span>2. {docLabel}</span>
            </button>
          </div>
        </div>

        {/* Printable Thermal Receipt Surface */}
        {step === 'comanda' ? (
          <div id="printable-receipt" className="p-4 sm:p-6 space-y-4 font-mono text-xs text-[#18181B] flex-1 min-h-0 overflow-y-auto">
            <div className="text-center border-b-2 border-dashed border-[#18181B] pb-3 space-y-1">
              <p className="font-display text-lg font-extrabold tracking-wide uppercase">
                COMANDA DE COCINA
              </p>
              <p className="text-base font-bold tabular-nums">
                {kitchenPrefix}-{comandaNumber}
              </p>
              <p className="text-[11px] text-[#57534E] tabular-nums">{formattedDate}</p>
            </div>

            <div className="space-y-1 border-b border-dashed border-[#D6D3CD] pb-3 text-xs">
              <div className="flex justify-between">
                <span className="text-[#57534E]">Servicio:</span>
                <span className="font-bold uppercase">{formatServiceLabel(order)}</span>
              </div>
              {order.customerName && (
                <div className="flex justify-between gap-4">
                  <span className="text-[#57534E]">Cliente:</span>
                  <span className="font-semibold text-right">{order.customerName}</span>
                </div>
              )}
              {order.deliveryAddress && (
                <div className="flex justify-between gap-4">
                  <span className="text-[#57534E]">Dirección:</span>
                  <span className="text-right">{order.deliveryAddress}</span>
                </div>
              )}
              <div className="flex justify-between">
                <span className="text-[#57534E]">{docLabel}:</span>
                <span className="tabular-nums">{order.invoiceNumber}</span>
              </div>
            </div>

            <div className="space-y-2.5 border-b-2 border-dashed border-[#18181B] pb-3">
              {order.items.map((item) => (
                <div key={item.cartItemId} className="space-y-0.5">
                  <div className="flex items-baseline gap-2.5 text-sm font-bold text-[#18181B]">
                    <span className="tabular-nums shrink-0">{item.quantity}x</span>
                    <span>
                      {item.name}
                      {item.variant ? ` (${item.variant})` : ''}
                    </span>
                  </div>
                  {item.note && (
                    <p className="text-xs font-semibold text-[#C2410C] pl-6">
                      * {item.note}
                    </p>
                  )}
                </div>
              ))}
            </div>

            {order.promotionName && (
              <div className="rounded-lg border border-[#BBF7D0] bg-[#F0FDF4] px-3 py-2 text-xs font-bold text-[#15803D]">
                PROMOCIÓN: {order.promotionName}
              </div>
            )}

            {order.totalChickenUnits > 0 && (
              <div className="flex justify-between text-xs font-bold pt-1">
                <span>Total horno:</span>
                <span>{formatChickenCount(order.totalChickenUnits)}</span>
              </div>
            )}
          </div>
        ) : (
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
              <span className="text-[#57534E]">Comanda:</span>
              <span className="font-semibold tabular-nums">#{comandaNumber}</span>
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
                    {item.variant ? ` (${item.variant})` : ''}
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
            {order.discountAmount > 0 && (
              <>
                <div className="flex justify-between text-[#57534E]">
                  <span>Subtotal</span>
                  <span className="tabular-nums">{formatCurrency(order.subtotal)}</span>
                </div>
                <div className="flex justify-between gap-2 text-[#15803D]">
                  <span className="truncate">
                    {order.promotionName
                      ? `Promo: ${order.promotionName}`
                      : `Descuento (${order.discountPercent}%)`}
                  </span>
                  <span className="tabular-nums shrink-0">-{formatCurrency(order.discountAmount)}</span>
                </div>
              </>
            )}
            {(order.documentType ?? '01') === '01' && (
              <>
                <div className="flex justify-between text-[#57534E]">
                  <span>Subtotal sin IVA</span>
                  <span className="tabular-nums">
                    {formatCurrency(order.subtotalBeforeTax ?? order.subtotal)}
                  </span>
                </div>
                <div className="flex justify-between text-[#57534E]">
                  <span>IVA ({order.taxRate ?? 15}%)</span>
                  <span className="tabular-nums">{formatCurrency(order.taxAmount ?? 0)}</span>
                </div>
              </>
            )}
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

          {showSriKey && order.documentType !== '02' && order.accessKey && (
            <div className="pt-2 border-t border-dashed border-[#D6D3CD] text-[10px] text-[#57534E] break-all space-y-1.5">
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
              <p className="font-semibold text-[#18181B]">
                {order.sriAuthorizationNumber === order.accessKey
                  ? 'CLAVE DE ACCESO / AUTORIZACIÓN SRI:'
                  : 'CLAVE DE ACCESO SRI:'}
              </p>
              <SriAccessKeyBarcode accessKey={order.accessKey} />
              {order.sriAuthorizationNumber &&
                order.sriAuthorizationNumber !== order.accessKey && (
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

          {order.documentType !== '02' && footerNote && (
            <p className="text-center text-[11px] text-[#57534E] pt-2 border-t border-dashed border-[#D6D3CD]">
              {footerNote}
            </p>
          )}
        </div>
        )}

        {/* Actions */}
        <div className="px-4 sm:px-5 py-3.5 sm:py-4 bg-[#FAF9F7] border-t border-[#E5E2DC] flex items-center justify-between gap-2 shrink-0">
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => window.print()}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs sm:text-sm font-semibold text-[#18181B] bg-white border border-[#D6D3CD] hover:bg-[#F1EFEA] rounded-lg transition-colors cursor-pointer"
            >
              <Printer className="w-4 h-4" />
              <span>{step === 'comanda' ? 'Imprimir Comanda' : 'Imprimir'}</span>
            </button>
            {step === 'ticket' && order.documentType !== '02' && (
              <button
                type="button"
                onClick={() => downloadInvoiceRidePdf(order, config)}
                className="inline-flex items-center gap-1.5 px-3 py-2 text-xs sm:text-sm font-semibold text-[#C2410C] bg-[#FFF7ED] border border-[#FED7AA] hover:bg-[#FFEDD5] rounded-lg transition-colors cursor-pointer"
              >
                <Download className="w-4 h-4" />
                <span>RIDE PDF</span>
              </button>
            )}
            {step === 'ticket' && orderHasXml(order) && (
              <button
                type="button"
                onClick={() => void downloadOrderXml(order)}
                className="inline-flex items-center gap-1.5 px-3 py-2 text-xs sm:text-sm font-semibold text-[#18181B] bg-white border border-[#D6D3CD] hover:bg-[#F1EFEA] rounded-lg transition-colors cursor-pointer"
              >
                <FileCode2 className="w-4 h-4" />
                <span>XML</span>
              </button>
            )}
          </div>
          {step === 'comanda' ? (
            <button
              type="button"
              onClick={() => setStep('ticket')}
              className="inline-flex items-center gap-1.5 px-4 py-2 text-sm font-semibold text-white bg-[#F26B21] hover:bg-[#EA580C] rounded-lg transition-colors cursor-pointer"
            >
              <span>Ver {docLabel}</span>
              <ArrowRight className="w-4 h-4" aria-hidden="true" />
            </button>
          ) : (
            <button
              type="button"
              onClick={onClose}
              className="px-5 py-2 text-sm font-semibold text-white bg-[#1C1917] hover:bg-[#292524] rounded-lg transition-colors cursor-pointer"
            >
              Listo
            </button>
          )}
        </div>
      </div>
    </div>
  );
}
