import {
  ArrowRight,
  CheckCircle2,
  ChefHat,
  Download,
  FileCode2,
  FileText,
  Printer,
  Receipt,
  ReceiptText,
  X,
} from 'lucide-react';
import { useEffect, useState } from 'react';
import { Order, SystemConfig } from '../types/pos';
import {
  formatChickenCount,
  formatCurrency,
  formatPaymentLabel,
  formatServiceLabel,
  roundMoney,
} from '../utils/posLogic';
import { downloadOrderXml, orderHasXml } from '../api/sriXml';
import { downloadInvoiceRidePdf } from '../utils/ridePdfGenerator';
import { getTaxRegimeLabel } from '../utils/sriConfigLogic';
import { PrintPaperSize, PrintPortal } from './PrintPortal';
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
  const configuredSize: PrintPaperSize = config?.printFormat.paperSize ?? '80mm';
  const thermalSize: '80mm' | '58mm' = configuredSize === '58mm' ? '58mm' : '80mm';
  const [paperFormat, setPaperFormat] = useState<PrintPaperSize>(configuredSize);

  useEffect(() => {
    if (order) {
      setStep(initialStep);
      setPaperFormat(config?.printFormat.paperSize ?? '80mm');
    }
  }, [order?.id, initialStep, config?.printFormat.paperSize]);

  if (!order) return null;

  const formattedDate = new Intl.DateTimeFormat('es-EC', {
    dateStyle: 'medium',
    timeStyle: 'short',
  }).format(new Date(order.createdAt));
  const formattedShortDate = new Date(order.createdAt).toLocaleDateString('es-EC');

  const kitchenPrefix = config?.admin.kitchenPrefix || 'CMD';
  const comandaNumber = order.comandaNumber ?? order.folio;
  const isNotaVenta = order.documentType === '02';
  const docLabel = isNotaVenta ? 'Nota de Venta' : 'Factura';
  const commercialName = config?.company.commercialName || 'MI EMPRESA';
  const legalName = config?.company.legalName || commercialName;
  const ruc = config?.company.ruc || 'Sin RUC configurado';
  const address = config?.company.branchAddress || config?.company.address || '';
  const dirMatriz = config?.company.address || address || '—';
  const dirSucursal = config?.company.branchAddress || dirMatriz;
  const obligado = config?.company.accountingRequired ? 'SI' : 'NO';
  const envLabel =
    config?.signature?.environment === 'produccion' ? 'PRODUCCIÓN' : 'PRUEBAS';
  const logoUrl = config?.company.logoUrl;
  const regimeLabel = config?.company.taxRegime
    ? getTaxRegimeLabel(config.company.taxRegime, config.company.taxRegimeOther)
    : undefined;
  const footerNote = config?.printFormat.footerNote || '¡Gracias por su preferencia!';
  const showSriKey = config?.printFormat.showSriAccessKey ?? true;

  const taxRate = order.taxRate ?? 15;
  const pricesIncludeTax = config?.admin?.pricesIncludeTax !== false;
  const divisor = !isNotaVenta && pricesIncludeTax && taxRate > 0 ? 1 + taxRate / 100 : 1;

  const thermalComandaSheet = (
    <div className="p-3 sm:p-5 space-y-3.5 font-mono text-xs text-[#18181B] bg-white">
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
              <p className="text-xs font-semibold text-[#C2410C] pl-6">* {item.note}</p>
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
  );

  const a4ComandaSheet = (
    <div className="bg-white text-black p-6 space-y-5 font-sans text-sm">
      <div className="flex items-start justify-between border-b-2 border-black pb-3">
        <div>
          <p className="text-xl font-black uppercase tracking-wide">COMANDA DE COCINA</p>
          <p className="text-xs text-neutral-700">{commercialName}</p>
        </div>
        <div className="text-right font-mono">
          <p className="text-2xl font-extrabold">
            {kitchenPrefix}-{comandaNumber}
          </p>
          <p className="text-xs text-neutral-700">{formattedDate}</p>
        </div>
      </div>

      <div className="grid grid-cols-3 gap-3 border border-black rounded-lg p-3 text-xs">
        <div>
          <span className="block text-neutral-600">Servicio</span>
          <strong className="uppercase">{formatServiceLabel(order)}</strong>
        </div>
        <div>
          <span className="block text-neutral-600">Cliente</span>
          <strong>{order.customerName || 'CONSUMIDOR FINAL'}</strong>
        </div>
        <div>
          <span className="block text-neutral-600">{docLabel}</span>
          <strong className="font-mono">{order.invoiceNumber}</strong>
        </div>
        {order.deliveryAddress && (
          <div className="col-span-3">
            <span className="text-neutral-600">Dirección: </span>
            <strong>{order.deliveryAddress}</strong>
          </div>
        )}
      </div>

      <table className="w-full border-collapse text-sm">
        <thead>
          <tr className="bg-neutral-100">
            <th className="border border-black py-2 px-3 text-center w-24">Cant.</th>
            <th className="border border-black py-2 px-3 text-left">Producto / Variante</th>
            <th className="border border-black py-2 px-3 text-left">Observaciones</th>
          </tr>
        </thead>
        <tbody>
          {order.items.map((item) => (
            <tr key={item.cartItemId}>
              <td className="border border-black py-2 px-3 text-center font-mono font-bold text-base">
                {item.quantity}x
              </td>
              <td className="border border-black py-2 px-3 font-bold">
                {item.name}
                {item.variant ? ` (${item.variant})` : ''}
              </td>
              <td className="border border-black py-2 px-3 text-xs">{item.note || '—'}</td>
            </tr>
          ))}
        </tbody>
      </table>

      <div className="flex items-center justify-between text-xs font-bold pt-2 border-t border-black">
        <span>{order.promotionName ? `PROMOCIÓN: ${order.promotionName}` : ''}</span>
        {order.totalChickenUnits > 0 && (
          <span>Total horno: {formatChickenCount(order.totalChickenUnits)}</span>
        )}
      </div>
    </div>
  );

  const thermalTicketSheet = (
    <div className="p-3 sm:p-5 space-y-3.5 font-mono text-xs text-[#18181B] bg-white">
      <div className="text-center border-b border-dashed border-[#D6D3CD] pb-3">
        {logoUrl && (
          <img src={logoUrl} alt={commercialName} className="max-h-20 max-w-[210px] w-auto mx-auto mb-2 object-contain" />
        )}
        <p className="font-display text-base font-bold tracking-tight">{commercialName}</p>
        {legalName !== commercialName && (
          <p className="text-[10px] text-[#57534E]">{legalName}</p>
        )}
        <p className="text-[11px] text-[#57534E] mt-0.5">RUC: {ruc}</p>
        <p className="text-[11px] text-[#57534E]">{address}</p>
        {regimeLabel && (
          <p className="text-[10px] font-semibold text-[#18181B] mt-0.5">{regimeLabel}</p>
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
          <span className="text-[#57534E]">{isNotaVenta ? 'Nota de Venta:' : 'Factura:'}</span>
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
            {item.note && <p className="text-[11px] text-[#57534E] pl-4">* {item.note}</p>}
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
        {!isNotaVenta && (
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
          <span className="tabular-nums">{formatCurrency(order.cashReceived ?? order.total)}</span>
        </div>
        {order.paymentBank && (
          <div className="flex justify-between gap-4 text-[11px] text-[#57534E]">
            <span>Banco / Entidad:</span>
            <span className="text-right font-medium text-[#18181B]">{order.paymentBank}</span>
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
            <span className="tabular-nums">{formatCurrency(order.changeGiven ?? 0)}</span>
          </div>
        )}
      </div>

      {showSriKey && !isNotaVenta && order.accessKey && (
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

      {!isNotaVenta && footerNote && (
        <p className="text-center text-[11px] text-[#57534E] pt-2 border-t border-dashed border-[#D6D3CD]">
          {footerNote}
        </p>
      )}
    </div>
  );

  const a4TicketSheet = (
    <div className="bg-white text-black p-5 sm:p-7 space-y-4 font-sans text-xs">
      <div className="grid grid-cols-1 md:grid-cols-2 gap-4 items-stretch">
        <div className="flex flex-col justify-between gap-2.5">
          <div className="h-28 flex items-center justify-center">
            {logoUrl ? (
              <img src={logoUrl} alt={commercialName} className="max-h-28 max-w-full w-auto object-contain" />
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
            {config?.company.contribuyenteEspecial && (
              <p>Contribuyente Especial Nro: {config.company.contribuyenteEspecial}</p>
            )}
            {config?.company.agenteRetencion && (
              <p>Agente de Retención Res. Nro: {config.company.agenteRetencion}</p>
            )}
            {regimeLabel && <p>{regimeLabel}</p>}
            <p className="font-semibold pt-0.5">OBLIGADO A LLEVAR CONTABILIDAD: {obligado}</p>
          </div>
        </div>

        <div className="border border-black rounded-lg p-3.5 space-y-2 text-[11px]">
          <p className="text-sm font-bold">R.U.C.: {ruc}</p>
          <p className="text-base font-extrabold tracking-wide uppercase">
            {isNotaVenta ? 'NOTA DE VENTA' : 'FACTURA'}
          </p>
          <p className="font-mono text-sm font-bold">No. {order.invoiceNumber}</p>
          {!isNotaVenta && (
            <>
              <div>
                <p className="font-bold text-[10px]">NÚMERO DE AUTORIZACIÓN:</p>
                <p className="font-mono text-[10px] break-all">
                  {order.sriAuthorizationNumber || order.accessKey || 'PENDIENTE'}
                </p>
              </div>
              <div className="grid grid-cols-2 gap-1 text-[10.5px]">
                <span className="font-semibold">AMBIENTE:</span>
                <span>{envLabel}</span>
                <span className="font-semibold">EMISIÓN:</span>
                <span>NORMAL</span>
              </div>
              {showSriKey && order.accessKey && (
                <div className="pt-1">
                  <p className="font-bold text-[10px] mb-1">CLAVE DE ACCESO</p>
                  <SriAccessKeyBarcode accessKey={order.accessKey} />
                </div>
              )}
            </>
          )}
          {isNotaVenta && (
            <p className="text-[11px] text-neutral-700 pt-2">
              Fecha de emisión: <strong>{formattedDate}</strong>
            </p>
          )}
        </div>
      </div>

      <div className="border border-black rounded-lg p-3 grid grid-cols-1 sm:grid-cols-2 gap-1.5 text-[11px]">
        <p>
          <span className="font-semibold">Razón Social / Nombres:</span>{' '}
          <strong className="uppercase">{order.customerName || 'CONSUMIDOR FINAL'}</strong>
        </p>
        <p>
          <span className="font-semibold">Identificación:</span>{' '}
          <strong className="font-mono">{order.customerIdentification || '9999999999999'}</strong>
        </p>
        <p>
          <span className="font-semibold">Fecha Emisión:</span> {formattedShortDate}
        </p>
        <p>
          <span className="font-semibold">Comanda / Servicio:</span> #{comandaNumber} ·{' '}
          {formatServiceLabel(order)}
        </p>
        {order.deliveryAddress && (
          <p className="sm:col-span-2">
            <span className="font-semibold">Dirección:</span> {order.deliveryAddress}
          </p>
        )}
      </div>

      <table className="w-full border-collapse text-[11px]">
        <thead>
          <tr className="bg-neutral-100">
            <th className="border border-black py-1.5 px-2 text-left">Cód.</th>
            <th className="border border-black py-1.5 px-2 text-right w-16">Cant.</th>
            <th className="border border-black py-1.5 px-2 text-left">Descripción</th>
            <th className="border border-black py-1.5 px-2 text-right w-24">P. Unitario</th>
            <th className="border border-black py-1.5 px-2 text-right w-24">Total</th>
          </tr>
        </thead>
        <tbody>
          {order.items.map((item) => {
            const unitPriceShown = item.unitPrice / divisor;
            const lineTotalShown = roundMoney(unitPriceShown * item.quantity);
            return (
              <tr key={item.cartItemId}>
                <td className="border border-black py-1.5 px-2 font-mono">{item.productId.slice(0, 10)}</td>
                <td className="border border-black py-1.5 px-2 text-right font-mono">{item.quantity}</td>
                <td className="border border-black py-1.5 px-2">
                  {item.name}
                  {item.variant ? ` (${item.variant})` : ''}
                  {item.note ? ` · ${item.note}` : ''}
                </td>
                <td className="border border-black py-1.5 px-2 text-right font-mono">
                  {unitPriceShown.toFixed(2)}
                </td>
                <td className="border border-black py-1.5 px-2 text-right font-mono">
                  {lineTotalShown.toFixed(2)}
                </td>
              </tr>
            );
          })}
        </tbody>
      </table>

      <div className="grid grid-cols-1 md:grid-cols-12 gap-4 items-start">
        <div className="md:col-span-7 border border-black p-3 text-[11px] space-y-1">
          <p className="font-bold border-b border-black pb-1 mb-1">Forma de Pago / Información Adicional</p>
          <p>
            Pago: <strong>{formatPaymentLabel(order.paymentMethod)}</strong> ({formatCurrency(order.total)})
          </p>
          {order.paymentBank && <p>Banco / Entidad: {order.paymentBank}</p>}
          {order.paymentReference && <p>Comprobante: #{order.paymentReference}</p>}
          {order.customerEmail && <p>Email: {order.customerEmail}</p>}
        </div>

        <table className="md:col-span-5 w-full border-collapse text-[11px]">
          <tbody>
            {!isNotaVenta ? (
              <>
                <tr>
                  <td className="border border-black py-1 px-2">
                    SUBTOTAL {taxRate > 0 ? `${taxRate}%` : 'IVA'}
                  </td>
                  <td className="border border-black py-1 px-2 text-right font-mono">
                    {(taxRate > 0 ? order.subtotalBeforeTax : 0).toFixed(2)}
                  </td>
                </tr>
                <tr>
                  <td className="border border-black py-1 px-2">SUBTOTAL SIN IMPUESTOS</td>
                  <td className="border border-black py-1 px-2 text-right font-mono">
                    {(order.subtotalBeforeTax ?? order.subtotal).toFixed(2)}
                  </td>
                </tr>
                {order.discountAmount > 0 && (
                  <tr>
                    <td className="border border-black py-1 px-2">DESCUENTO</td>
                    <td className="border border-black py-1 px-2 text-right font-mono">
                      {roundMoney(order.discountAmount / divisor).toFixed(2)}
                    </td>
                  </tr>
                )}
                <tr>
                  <td className="border border-black py-1 px-2">IVA {taxRate}%</td>
                  <td className="border border-black py-1 px-2 text-right font-mono">
                    {(order.taxAmount ?? 0).toFixed(2)}
                  </td>
                </tr>
              </>
            ) : (
              <>
                <tr>
                  <td className="border border-black py-1 px-2">SUBTOTAL</td>
                  <td className="border border-black py-1 px-2 text-right font-mono">
                    {order.subtotal.toFixed(2)}
                  </td>
                </tr>
                {order.discountAmount > 0 && (
                  <tr>
                    <td className="border border-black py-1 px-2">DESCUENTO</td>
                    <td className="border border-black py-1 px-2 text-right font-mono">
                      {order.discountAmount.toFixed(2)}
                    </td>
                  </tr>
                )}
              </>
            )}
            <tr className="font-bold text-xs">
              <td className="border border-black py-1.5 px-2">VALOR TOTAL</td>
              <td className="border border-black py-1.5 px-2 text-right font-mono">
                {order.total.toFixed(2)}
              </td>
            </tr>
          </tbody>
        </table>
      </div>
    </div>
  );

  const activeSheet =
    step === 'comanda'
      ? paperFormat === 'A4'
        ? a4ComandaSheet
        : thermalComandaSheet
      : paperFormat === 'A4'
      ? a4TicketSheet
      : thermalTicketSheet;

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="receipt-modal-title"
      className="fixed inset-0 z-50 bg-[#18181B]/50 flex items-center justify-center p-3 sm:p-4"
    >
      {/* Portal exclusivo de impresión: imprime ÚNICAMENTE la vista activa en 80mm/58mm o A4 */}
      <PrintPortal paperSize={paperFormat}>{activeSheet}</PrintPortal>

      <div
        className={`bg-white border border-[#E5E2DC] rounded-xl w-full max-h-[92dvh] flex flex-col overflow-hidden shadow-xl ${
          paperFormat === 'A4' ? 'max-w-4xl' : 'max-w-md'
        }`}
      >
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

            <div className="flex items-center gap-1.5 shrink-0">
              <div className="inline-flex rounded-lg bg-[#F3F4F6] p-0.5 text-xs">
                <button
                  type="button"
                  onClick={() => setPaperFormat(thermalSize)}
                  className={`inline-flex items-center gap-1 px-2 py-1 rounded-md font-semibold cursor-pointer ${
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
                  className={`inline-flex items-center gap-1 px-2 py-1 rounded-md font-semibold cursor-pointer ${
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
                aria-label="Cerrar ticket"
                className="p-1.5 text-[#57534E] hover:text-[#18181B] rounded-lg hover:bg-[#F1EFEA] cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>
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

        {/* Scrollable Document Preview */}
        <div className="flex-1 min-h-0 overflow-y-auto bg-[#F4F5F7] p-3 sm:p-4">
          <div className={`mx-auto bg-white shadow-sm ${paperFormat === 'A4' ? 'max-w-[794px]' : 'max-w-[340px]'}`}>
            {activeSheet}
          </div>
        </div>

        {/* Actions */}
        <div className="px-4 sm:px-5 py-3.5 sm:py-4 bg-[#FAF9F7] border-t border-[#E5E2DC] flex items-center justify-between gap-2 shrink-0">
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => window.print()}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs sm:text-sm font-semibold text-[#18181B] bg-white border border-[#D6D3CD] hover:bg-[#F1EFEA] rounded-lg transition-colors cursor-pointer"
            >
              <Printer className="w-4 h-4" />
              <span>
                {step === 'comanda' ? `Imprimir Comanda (${paperFormat})` : `Imprimir (${paperFormat})`}
              </span>
            </button>
            {step === 'ticket' && !isNotaVenta && (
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
