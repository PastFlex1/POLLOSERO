import { Download, FileCode2, FileMinus2, ReceiptText, RefreshCw, Search, X } from 'lucide-react';
import { useMemo, useState } from 'react';
import { Order, OrderStatus, PaymentMethod, SystemConfig } from '../types/pos';
import {
  formatChickenCount,
  formatCurrency,
  formatPaymentLabel,
  formatServiceLabel,
  ordersToCsv,
} from '../utils/posLogic';
import { downloadOrderXml, orderHasXml } from '../api/sriXml';
import { downloadInvoiceRidePdf } from '../utils/ridePdfGenerator';
import { CustomDatePicker } from './ui/CustomDatePicker';
import { CustomSelect } from './ui/CustomSelect';
import { TablePagination, usePagination } from './ui/TablePagination';

interface SalesHistoryProps {
  orders: Order[];
  config?: SystemConfig;
  onViewReceipt: (order: Order) => void;
  onCancelOrder: (orderId: string) => void;
  onCreateCreditNote: (order: Order) => void;
  onSyncSriOrder: (orderId: string) => Promise<void>;
}

const STATUS_LABELS: Record<OrderStatus, string> = {
  preparando: 'En preparación',
  listo: 'Listo',
  entregado: 'Entregado',
  cancelado: 'Cancelado',
};

const STATUS_COLORS: Record<OrderStatus, string> = {
  preparando: 'text-[#B45309]',
  listo: 'text-[#15803D]',
  entregado: 'text-[#18181B]',
  cancelado: 'text-[#B91C1C]',
};

export function SalesHistory({
  orders,
  config,
  onViewReceipt,
  onCancelOrder,
  onCreateCreditNote,
  onSyncSriOrder,
}: SalesHistoryProps) {
  const [search, setSearch] = useState('');
  const [methodFilter, setMethodFilter] = useState<'todos' | PaymentMethod>('todos');
  const [statusFilter, setStatusFilter] = useState<'todos' | 'activos' | 'cancelado'>('todos');
  const [dateFilter, setDateFilter] = useState('');
  const [confirmCancelId, setConfirmCancelId] = useState<string | null>(null);
  const [syncingOrderId, setSyncingOrderId] = useState<string | null>(null);

  const filteredOrders = useMemo(() => {
    const q = search.trim().toLowerCase();
    return orders
      .filter((order) => {
        const matchMethod =
          methodFilter === 'todos' || order.paymentMethod === methodFilter;
        const matchStatus =
          statusFilter === 'todos' ||
          (statusFilter === 'cancelado'
            ? order.status === 'cancelado'
            : order.status !== 'cancelado');
        const matchDate = !dateFilter || order.createdAt.slice(0, 10) === dateFilter;
        const matchQuery =
          !q ||
          String(order.folio).includes(q) ||
          order.customerName.toLowerCase().includes(q) ||
          order.items.some((i) => i.name.toLowerCase().includes(q));
        return matchMethod && matchStatus && matchDate && matchQuery;
      })
      .sort((a, b) => b.folio - a.folio);
  }, [orders, search, methodFilter, statusFilter, dateFilter]);

  const totalFilteredSales = useMemo(
    () =>
      filteredOrders
        .filter((o) => o.status !== 'cancelado')
        .reduce((sum, o) => sum + o.total, 0),
    [filteredOrders]
  );

  const ordersPagination = usePagination(
    filteredOrders,
    10,
    `${methodFilter}|${statusFilter}|${dateFilter}|${search}`
  );

  const handleExportCsv = () => {
    const csv = ordersToCsv(filteredOrders);
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = `brasa-real-ventas-${new Date().toISOString().slice(0, 10)}.csv`;
    link.click();
    URL.revokeObjectURL(url);
  };

  return (
    <main className="max-w-[1440px] mx-auto px-4 sm:px-6 py-6 space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
        <div>
          <h1 className="font-display text-2xl font-bold tracking-tight text-[#18181B]">
            Historial de facturas
          </h1>
          <p className="text-sm text-[#57534E] mt-1 tabular-nums">
            {filteredOrders.length}{' '}
            {filteredOrders.length === 1 ? 'registro' : 'registros'}
            <span aria-hidden="true"> · </span>
            Total vendido en selección:{' '}
            <span className="font-mono font-semibold text-[#18181B]">
              {formatCurrency(totalFilteredSales)}
            </span>
          </p>
        </div>

        <button
          type="button"
          onClick={handleExportCsv}
          disabled={filteredOrders.length === 0}
          className="inline-flex items-center gap-2 px-4 py-2 text-sm font-semibold text-[#18181B] bg-white border border-[#D6D3CD] hover:bg-[#F1EFEA] disabled:opacity-50 rounded-lg transition-colors self-start sm:self-auto cursor-pointer"
        >
          <Download className="w-4 h-4" aria-hidden="true" />
          <span>Descargar CSV</span>
        </button>
      </div>

      {/* Filters */}
      <div className="bg-white border border-[#E5E2DC] rounded-xl p-4 flex flex-col md:flex-row md:items-center justify-between gap-4">
        <div className="flex flex-wrap items-center gap-3">
          <div
            role="tablist"
            aria-label="Filtrar por método de pago"
            className="flex flex-wrap items-center gap-1 p-1 bg-[#EDEAE4] rounded-lg max-w-full"
          >
            {(
              [
                { id: 'todos', label: 'Todos' },
                { id: 'efectivo', label: 'Efectivo' },
                { id: 'tarjeta', label: 'Tarjeta' },
                { id: 'transferencia', label: 'Transferencia' },
              ] as const
            ).map((opt) => (
              <button
                key={opt.id}
                type="button"
                role="tab"
                aria-selected={methodFilter === opt.id}
                onClick={() => setMethodFilter(opt.id)}
                className={`px-3 py-1.5 text-xs font-semibold rounded-md transition-colors whitespace-nowrap cursor-pointer ${
                  methodFilter === opt.id
                    ? 'bg-white text-[#18181B] shadow-xs'
                    : 'text-[#57534E] hover:text-[#18181B]'
                }`}
              >
                {opt.label}
              </button>
            ))}
          </div>

          <label htmlFor="history-status-select" className="sr-only">
            Filtrar por estado
          </label>
          <CustomSelect
            id="history-status-select"
            ariaLabel="Filtrar por estado"
            size="sm"
            className="w-44"
            value={statusFilter}
            onChange={(val) =>
              setStatusFilter(val as 'todos' | 'activos' | 'cancelado')
            }
            options={[
              { value: 'todos', label: 'Todos los estados' },
              { value: 'activos', label: 'Solo vigentes' },
              { value: 'cancelado', label: 'Solo cancelados' },
            ]}
          />

          <div className="flex items-center gap-1.5">
            <CustomDatePicker
              ariaLabel="Filtrar por fecha"
              className="w-52"
              value={dateFilter}
              onChange={setDateFilter}
              placeholder="Todas las fechas"
            />
            {dateFilter && (
              <button
                type="button"
                onClick={() => setDateFilter('')}
                aria-label="Limpiar filtro de fecha"
                className="p-2 text-[#6B7280] hover:text-[#18181B] bg-[#F3F4F6] hover:bg-[#E5E7EB] rounded-lg cursor-pointer"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            )}
          </div>
        </div>

        <div className="relative w-full md:w-72">
          <label htmlFor="history-search" className="sr-only">
            Buscar por comanda o cliente
          </label>
          <Search
            className="w-4 h-4 text-[#78716C] absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none"
            aria-hidden="true"
          />
          <input
            id="history-search"
            type="search"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Buscar comanda, cliente o platillo..."
            className="w-full pl-9 pr-3 py-2 text-sm bg-white border border-[#E5E2DC] rounded-lg text-[#18181B] placeholder:text-[#78716C] focus:outline-none focus:border-[#C2410C]"
          />
        </div>
      </div>

      {/* Table */}
      <div className="bg-white border border-[#E5E2DC] rounded-xl overflow-hidden">
        {filteredOrders.length === 0 ? (
          <div className="py-12 px-6 text-center">
            <p className="text-sm font-semibold text-[#18181B]">
              Sin ventas que coincidan con el filtro
            </p>
            <p className="text-xs text-[#57534E] mt-1">
              Ajusta los criterios de búsqueda o realiza un cobro en Caja.
            </p>
          </div>
        ) : (
          <>
            {/* Mobile Card List (< md) */}
            <div className="md:hidden divide-y divide-[#F1EFEA]">
              {ordersPagination.pageItems.map((order) => {
                const timeStr = new Intl.DateTimeFormat('es-EC', {
                  hour: '2-digit',
                  minute: '2-digit',
                }).format(new Date(order.createdAt));
                const isConfirming = confirmCancelId === order.id;

                return (
                  <div key={order.id} className="p-4 space-y-2.5">
                    <div className="flex items-start justify-between gap-2">
                      <div className="min-w-0">
                        <p className="font-mono text-xs font-bold text-[#18181B] truncate">
                          {order.invoiceNumber || `#${order.folio}`}
                        </p>
                        <p className="text-[11px] text-[#78716C] tabular-nums">
                          Comanda #{order.folio} · {timeStr} · {formatPaymentLabel(order.paymentMethod)}
                          {order.paymentBank ? ` (${order.paymentBank})` : ''}
                          {order.paymentReference ? ` · #${order.paymentReference}` : ''}
                        </p>
                      </div>
                      <span className="font-mono tabular-nums text-base font-bold text-[#18181B] shrink-0">
                        {formatCurrency(order.total)}
                      </span>
                    </div>

                    <div className="text-xs">
                      <p className="font-semibold text-[#18181B]">
                        {formatServiceLabel(order)} ·{' '}
                        <span className="font-normal text-[#57534E]">
                          {order.customerName &&
                          order.customerName !== formatServiceLabel(order)
                            ? order.customerName
                            : order.serviceType === 'mesa'
                            ? 'Servicio en comedor'
                            : 'Consumidor Final'}
                        </span>
                      </p>
                      <p className="text-[#57534E] line-clamp-2 mt-0.5">
                        {order.items
                          .map((i) => `${i.quantity}× ${i.name}${i.variant ? ` (${i.variant})` : ''}`)
                          .join(', ')}
                      </p>
                    </div>

                    <div className="flex items-center justify-between gap-2 pt-1">
                      <div className="flex items-center gap-2 text-[11px]">
                        <span
                          className={`font-bold ${
                            order.sriStatus === 'autorizada'
                              ? 'text-[#15803D]'
                              : order.sriStatus === 'devuelta'
                              ? 'text-[#B91C1C]'
                              : 'text-[#6B7280]'
                          }`}
                        >
                          {order.sriStatus === 'autorizada'
                            ? 'SRI Autorizada'
                            : order.sriStatus === 'devuelta'
                            ? 'Devuelta SRI'
                            : order.sriStatus === 'anulada'
                            ? 'Anulada'
                            : 'Pendiente SRI'}
                        </span>
                        <span aria-hidden="true" className="text-[#D6D3CD]">·</span>
                        <span className={`font-medium ${STATUS_COLORS[order.status]}`}>
                          {STATUS_LABELS[order.status]}
                        </span>
                      </div>

                      <div className="flex flex-wrap items-center gap-1.5 shrink-0">
                        <button
                          type="button"
                          onClick={() => onViewReceipt(order)}
                          aria-label={`Ver ticket #${order.folio}`}
                          className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-semibold text-[#18181B] bg-[#F1EFEA] hover:bg-[#E7E4DC] rounded-md transition-colors cursor-pointer"
                        >
                          <ReceiptText className="w-3.5 h-3.5" aria-hidden="true" />
                          <span>Ticket</span>
                        </button>
                        {(order.documentType ?? '01') === '01' && (
                          <button
                            type="button"
                            onClick={() => downloadInvoiceRidePdf(order, config)}
                            className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-semibold text-[#C2410C] bg-[#FFF7ED] hover:bg-[#FFEDD5] rounded-md transition-colors cursor-pointer"
                          >
                            <Download className="w-3.5 h-3.5" aria-hidden="true" />
                            <span>RIDE</span>
                          </button>
                        )}
                        {orderHasXml(order) && (
                          <button
                            type="button"
                            onClick={() => void downloadOrderXml(order)}
                            className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-semibold text-[#18181B] bg-[#F1EFEA] hover:bg-[#E7E4DC] rounded-md transition-colors cursor-pointer"
                          >
                            <FileCode2 className="w-3.5 h-3.5" aria-hidden="true" />
                            <span>XML</span>
                          </button>
                        )}
                        {(order.documentType ?? '01') === '01' &&
                          order.sriStatus === 'pendiente' && (
                            <button
                              type="button"
                              disabled={syncingOrderId === order.id}
                              onClick={async () => {
                                setSyncingOrderId(order.id);
                                try {
                                  await onSyncSriOrder(order.id);
                                } finally {
                                  setSyncingOrderId(null);
                                }
                              }}
                              className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-semibold text-[#B45309] bg-[#FEF3C7] hover:bg-[#FDE68A] rounded-md transition-colors cursor-pointer"
                            >
                              <RefreshCw
                                className={`w-3.5 h-3.5 ${
                                  syncingOrderId === order.id ? 'animate-spin' : ''
                                }`}
                                aria-hidden="true"
                              />
                              <span>SRI</span>
                            </button>
                          )}
                        {(order.documentType ?? '01') === '01' &&
                          order.status !== 'cancelado' && (
                            <button
                              type="button"
                              onClick={() => onCreateCreditNote(order)}
                              className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-semibold text-[#C2410C] bg-[#FFF7ED] hover:bg-[#FFEDD5] rounded-md transition-colors cursor-pointer"
                            >
                              <FileMinus2 className="w-3.5 h-3.5" aria-hidden="true" />
                              <span>NC</span>
                            </button>
                          )}
                        {order.status !== 'cancelado' &&
                          (isConfirming ? (
                            <button
                              type="button"
                              onClick={() => {
                                onCancelOrder(order.id);
                                setConfirmCancelId(null);
                              }}
                              className="px-2.5 py-1.5 text-xs font-semibold text-white bg-[#B91C1C] hover:bg-[#991B1B] rounded-md transition-colors cursor-pointer"
                            >
                              Confirmar
                            </button>
                          ) : (
                            <button
                              type="button"
                              onClick={() => setConfirmCancelId(order.id)}
                              aria-label={`Anular venta #${order.folio}`}
                              className="px-2.5 py-1.5 text-xs font-semibold text-[#B91C1C] bg-[#FEF2F2] hover:bg-[#FEE2E2] rounded-md transition-colors cursor-pointer"
                            >
                              Anular
                            </button>
                          ))}
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>

            {/* Desktop Table (md+) */}
            <div className="hidden md:block overflow-x-auto">
              <table className="w-full text-left border-collapse">
                <thead>
                  <tr className="bg-[#FAF9F7] border-b border-[#E5E2DC] text-xs font-semibold text-[#57534E]">
                    <th className="py-3 px-5">Factura SRI</th>
                    <th className="py-3 px-4">Hora</th>
                    <th className="py-3 px-4">Servicio y cliente</th>
                    <th className="py-3 px-4">Resumen</th>
                    <th className="py-3 px-4">Método</th>
                    <th className="py-3 px-4">SRI / Estado</th>
                    <th className="py-3 px-4 text-right">Total</th>
                    <th className="py-3 px-5 text-right">Acciones</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#F1EFEA] text-sm">
                  {ordersPagination.pageItems.map((order) => {
                    const timeStr = new Intl.DateTimeFormat('es-EC', {
                      hour: '2-digit',
                      minute: '2-digit',
                    }).format(new Date(order.createdAt));

                    const isConfirming = confirmCancelId === order.id;

                    return (
                      <tr
                        key={order.id}
                        className="hover:bg-[#FAF9F7]/70 transition-colors"
                      >
                        <td className="py-3 px-5 font-mono tabular-nums text-xs whitespace-nowrap">
                          <span className="font-bold text-[#18181B] block">
                            {order.invoiceNumber || `#${order.folio}`}
                          </span>
                          <span className="text-[11px] text-[#78716C]">Comanda #{order.folio}</span>
                        </td>
                        <td className="py-3 px-4 font-mono tabular-nums text-xs text-[#57534E] whitespace-nowrap">
                          {timeStr}
                        </td>
                        <td className="py-3 px-4">
                          <p className="text-sm font-medium text-[#18181B]">
                            {formatServiceLabel(order)}
                          </p>
                          <p className="text-xs text-[#78716C]">
                            {order.customerName &&
                            order.customerName !== formatServiceLabel(order)
                              ? order.customerName
                              : order.serviceType === 'mesa'
                              ? 'Servicio en comedor'
                              : 'Consumidor Final'}
                          </p>
                        </td>
                        <td className="py-3 px-4 max-w-xs">
                          <p className="text-xs text-[#18181B] truncate">
                            {order.items
                              .map((i) => `${i.quantity}× ${i.name}${i.variant ? ` (${i.variant})` : ''}`)
                              .join(', ')}
                          </p>
                          {order.totalChickenUnits > 0 && (
                            <p className="text-xs text-[#78716C] tabular-nums">
                              {formatChickenCount(order.totalChickenUnits)}
                            </p>
                          )}
                        </td>
                        <td className="py-3 px-4 text-xs font-medium text-[#57534E] whitespace-nowrap">
                          <span className="block">{formatPaymentLabel(order.paymentMethod)}</span>
                          {(order.paymentBank || order.paymentReference) && (
                            <span className="block text-[11px] text-[#78716C] font-normal">
                              {[order.paymentBank, order.paymentReference ? `#${order.paymentReference}` : '']
                                .filter(Boolean)
                                .join(' · ')}
                            </span>
                          )}
                        </td>
                        <td className="py-3 px-4 text-xs whitespace-nowrap">
                          <span
                            className={`block font-bold ${
                              order.sriStatus === 'autorizada'
                                ? 'text-[#15803D]'
                                : order.sriStatus === 'devuelta'
                                ? 'text-[#B91C1C]'
                                : 'text-[#6B7280]'
                            }`}
                          >
                            {order.sriStatus === 'autorizada'
                              ? 'SRI Autorizada'
                              : order.sriStatus === 'devuelta'
                              ? 'Devuelta SRI'
                              : order.sriStatus === 'anulada'
                              ? 'Anulada'
                              : 'Pendiente SRI'}
                          </span>
                          <span className={`text-[11px] font-medium ${STATUS_COLORS[order.status]}`}>
                            {STATUS_LABELS[order.status]}
                          </span>
                        </td>
                        <td className="py-3 px-4 text-right font-mono tabular-nums font-semibold text-[#18181B] whitespace-nowrap">
                          {formatCurrency(order.total)}
                        </td>
                        <td className="py-3 px-5 text-right whitespace-nowrap space-x-1.5">
                          <button
                            type="button"
                            onClick={() => onViewReceipt(order)}
                            aria-label={`Ver ticket #${order.folio}`}
                            className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-semibold text-[#18181B] bg-[#F1EFEA] hover:bg-[#E7E4DC] rounded-md transition-colors cursor-pointer"
                          >
                            <ReceiptText className="w-3.5 h-3.5" aria-hidden="true" />
                            <span>Ticket</span>
                          </button>
                          {(order.documentType ?? '01') === '01' && (
                            <button
                              type="button"
                              onClick={() => downloadInvoiceRidePdf(order, config)}
                              title="Descargar RIDE en PDF"
                              className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-semibold text-[#C2410C] bg-[#FFF7ED] hover:bg-[#FFEDD5] rounded-md transition-colors cursor-pointer"
                            >
                              <Download className="w-3.5 h-3.5" aria-hidden="true" />
                              <span>RIDE</span>
                            </button>
                          )}
                          {orderHasXml(order) && (
                            <button
                              type="button"
                              onClick={() => void downloadOrderXml(order)}
                              title="Descargar XML firmado/autorizado SRI"
                              className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-semibold text-[#18181B] bg-[#F1EFEA] hover:bg-[#E7E4DC] rounded-md transition-colors cursor-pointer"
                            >
                              <FileCode2 className="w-3.5 h-3.5" aria-hidden="true" />
                              <span>XML</span>
                            </button>
                          )}
                          {(order.documentType ?? '01') === '01' &&
                            order.sriStatus === 'pendiente' && (
                              <button
                                type="button"
                                disabled={syncingOrderId === order.id}
                                onClick={async () => {
                                  setSyncingOrderId(order.id);
                                  try {
                                    await onSyncSriOrder(order.id);
                                  } finally {
                                    setSyncingOrderId(null);
                                  }
                                }}
                                title="Enviar / consultar autorización SRI"
                                className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-semibold text-[#B45309] bg-[#FEF3C7] hover:bg-[#FDE68A] rounded-md transition-colors cursor-pointer"
                              >
                                <RefreshCw
                                  className={`w-3.5 h-3.5 ${
                                    syncingOrderId === order.id ? 'animate-spin' : ''
                                  }`}
                                  aria-hidden="true"
                                />
                                <span>SRI</span>
                              </button>
                            )}
                          {(order.documentType ?? '01') === '01' &&
                            order.status !== 'cancelado' && (
                              <button
                                type="button"
                                onClick={() => onCreateCreditNote(order)}
                                title="Emitir Nota de Crédito SRI (04)"
                                className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-semibold text-[#C2410C] bg-[#FFF7ED] hover:bg-[#FFEDD5] rounded-md transition-colors cursor-pointer"
                              >
                                <FileMinus2 className="w-3.5 h-3.5" aria-hidden="true" />
                                <span>NC</span>
                              </button>
                            )}
                          {order.status !== 'cancelado' &&
                            (isConfirming ? (
                              <button
                                type="button"
                                onClick={() => {
                                  onCancelOrder(order.id);
                                  setConfirmCancelId(null);
                                }}
                                className="px-2.5 py-1.5 text-xs font-semibold text-white bg-[#B91C1C] hover:bg-[#991B1B] rounded-md transition-colors cursor-pointer"
                              >
                                Confirmar anulación
                              </button>
                            ) : (
                              <button
                                type="button"
                                onClick={() => setConfirmCancelId(order.id)}
                                aria-label={`Anular venta #${order.folio}`}
                                className="px-2.5 py-1.5 text-xs font-semibold text-[#B91C1C] bg-[#FEF2F2] hover:bg-[#FEE2E2] rounded-md transition-colors cursor-pointer"
                              >
                                Anular
                              </button>
                            ))}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>

            <TablePagination
              page={ordersPagination.page}
              totalPages={ordersPagination.totalPages}
              totalItems={ordersPagination.totalItems}
              startIndex={ordersPagination.startIndex}
              endIndex={ordersPagination.endIndex}
              onPageChange={ordersPagination.setPage}
              itemLabel="ventas"
            />
          </>
        )}
      </div>
    </main>
  );
}
