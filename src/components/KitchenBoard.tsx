import { Check, Clock, Flame, PackageCheck, ReceiptText, XCircle } from 'lucide-react';
import { Order, OrderStatus } from '../types/pos';
import {
  formatChickenCount,
  formatCurrency,
  formatServiceLabel,
} from '../utils/posLogic';

interface KitchenBoardProps {
  orders: Order[];
  onUpdateStatus: (orderId: string, nextStatus: OrderStatus) => void;
  onViewReceipt: (order: Order) => void;
}

function formatElapsedMinutes(isoDate: string): string {
  const diffMs = Math.max(0, Date.now() - new Date(isoDate).getTime());
  const mins = Math.floor(diffMs / 60_000);
  if (mins < 1) return 'Ahora mismo';
  if (mins === 1) return 'Hace 1 min';
  if (mins < 60) return `Hace ${mins} min`;
  const hours = Math.floor(mins / 60);
  const rem = mins % 60;
  return `Hace ${hours}h ${rem}m`;
}

export function KitchenBoard({
  orders,
  onUpdateStatus,
  onViewReceipt,
}: KitchenBoardProps) {
  const preparing = orders.filter((o) => o.status === 'preparando');
  const ready = orders.filter((o) => o.status === 'listo');
  const delivered = orders
    .filter((o) => o.status === 'entregado')
    .slice(0, 8);

  const columns: {
    id: 'preparando' | 'listo' | 'entregado';
    title: string;
    subtitle: string;
    orders: Order[];
    accentText: string;
    emptyText: string;
  }[] = [
    {
      id: 'preparando',
      title: 'En preparación',
      subtitle: 'Asador y empaque',
      orders: preparing,
      accentText: 'text-[#B45309]',
      emptyText: 'Sin comandas pendientes en asador.',
    },
    {
      id: 'listo',
      title: 'Listo para entregar',
      subtitle: 'Esperando cliente o repartidor',
      orders: ready,
      accentText: 'text-[#15803D]',
      emptyText: 'No hay pedidos esperando entrega.',
    },
    {
      id: 'entregado',
      title: 'Entregados hoy',
      subtitle: 'Últimos despachos completados',
      orders: delivered,
      accentText: 'text-[#57534E]',
      emptyText: 'Aún no se han entregado pedidos en este turno.',
    },
  ];

  return (
    <main className="max-w-[1440px] mx-auto px-4 sm:px-6 py-6 space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-[#18181B]">
            Comandas de cocina
          </h1>
          <p className="text-sm text-[#57534E] mt-1 tabular-nums">
            {preparing.length} en preparación
            <span aria-hidden="true"> · </span>
            {ready.length} {ready.length === 1 ? 'listo' : 'listos'} para entregar
            <span aria-hidden="true"> · </span>
            {delivered.length}{' '}
            {delivered.length === 1 ? 'entregado reciente' : 'entregados recientes'}
          </p>
        </div>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-5 lg:gap-6 items-start">
        {columns.map((col) => (
          <section
            key={col.id}
            aria-label={col.title}
            className="bg-[#F1EFEA]/70 border border-[#E5E2DC] rounded-xl p-4 space-y-3"
          >
            <div className="flex items-baseline justify-between gap-2 pb-2 border-b border-[#E5E2DC]">
              <div>
                <h2 className="text-base font-bold text-[#18181B]">
                  {col.title}
                </h2>
                <p className="text-xs text-[#57534E]">{col.subtitle}</p>
              </div>
              <span className={`font-mono tabular-nums text-sm font-bold ${col.accentText}`}>
                {col.orders.length}
              </span>
            </div>

            {col.orders.length === 0 ? (
              <div className="py-10 px-4 text-center text-xs text-[#78716C]">
                {col.emptyText}
              </div>
            ) : (
              <div className="space-y-3">
                {col.orders.map((order) => (
                  <article
                    key={order.id}
                    className="bg-white border border-[#E5E2DC] rounded-lg p-4 space-y-3"
                  >
                    <div className="flex items-start justify-between gap-2">
                      <div>
                        <div className="flex items-center gap-2 text-xs text-[#57534E]">
                          <span className="font-mono tabular-nums font-bold text-sm text-[#18181B]">
                            #{order.folio}
                          </span>
                          <span aria-hidden="true">·</span>
                          <span className="font-semibold text-[#18181B]">
                            {formatServiceLabel(order)}
                          </span>
                        </div>
                        <p className="text-xs text-[#57534E] mt-0.5">
                          {order.customerName &&
                          order.customerName !== formatServiceLabel(order)
                            ? order.customerName
                            : order.serviceType === 'mesa'
                            ? 'Servicio en comedor'
                            : 'Mostrador'}
                          {order.deliveryAddress ? ` — ${order.deliveryAddress}` : ''}
                        </p>
                      </div>
                      <div className="flex items-center gap-1 text-xs text-[#78716C] shrink-0">
                        <Clock className="w-3.5 h-3.5" aria-hidden="true" />
                        <span className="tabular-nums">
                          {formatElapsedMinutes(order.createdAt)}
                        </span>
                      </div>
                    </div>

                    <ul className="divide-y divide-[#F1EFEA] border-t border-b border-[#F1EFEA] py-1">
                      {order.items.map((item) => (
                        <li key={item.cartItemId} className="py-1.5 text-sm">
                          <div className="flex items-baseline gap-2">
                            <span className="font-mono tabular-nums font-bold text-[#C2410C]">
                              {item.quantity}×
                            </span>
                            <span className="font-medium text-[#18181B]">
                              {item.name}
                              {item.variant && (
                                <span className="ml-1.5 inline-block px-1.5 py-0.5 text-[11px] font-bold rounded bg-[#FFF3EC] text-[#C2410C] border border-[#FED7AA]">
                                  {item.variant}
                                </span>
                              )}
                            </span>
                          </div>
                          {item.note && (
                            <p className="text-xs text-[#9A3412] bg-[#FFF7ED] px-2 py-0.5 rounded mt-1 ml-6">
                              {item.note}
                            </p>
                          )}
                        </li>
                      ))}
                    </ul>

                    <div className="flex items-center justify-between text-xs text-[#57534E]">
                      <span className="tabular-nums">
                        {order.totalChickenUnits > 0
                          ? formatChickenCount(order.totalChickenUnits)
                          : 'Sin pollo entero'}
                      </span>
                      <span className="font-mono tabular-nums font-semibold text-[#18181B]">
                        {formatCurrency(order.total)}
                      </span>
                    </div>

                    <div className="flex items-center gap-2 pt-1">
                      {col.id === 'preparando' && (
                        <>
                          <button
                            type="button"
                            onClick={() => onUpdateStatus(order.id, 'listo')}
                            aria-label={`Marcar pedido #${order.folio} como listo`}
                            className="flex-1 inline-flex items-center justify-center gap-1.5 py-2 px-3 text-xs font-semibold text-white bg-[#C2410C] hover:bg-[#9A3412] rounded-lg transition-colors cursor-pointer"
                          >
                            <Flame className="w-3.5 h-3.5" aria-hidden="true" />
                            <span>Marcar listo</span>
                          </button>
                          <button
                            type="button"
                            onClick={() => onUpdateStatus(order.id, 'cancelado')}
                            aria-label={`Cancelar pedido #${order.folio}`}
                            className="p-2 text-[#57534E] hover:text-[#B91C1C] hover:bg-[#FEF2F2] border border-[#E5E2DC] rounded-lg transition-colors cursor-pointer"
                          >
                            <XCircle className="w-4 h-4" />
                          </button>
                        </>
                      )}

                      {col.id === 'listo' && (
                        <>
                          <button
                            type="button"
                            onClick={() => onUpdateStatus(order.id, 'entregado')}
                            aria-label={`Entregar pedido #${order.folio}`}
                            className="flex-1 inline-flex items-center justify-center gap-1.5 py-2 px-3 text-xs font-semibold text-white bg-[#15803D] hover:bg-[#166534] rounded-lg transition-colors cursor-pointer"
                          >
                            <PackageCheck className="w-3.5 h-3.5" aria-hidden="true" />
                            <span>Entregar pedido</span>
                          </button>
                          <button
                            type="button"
                            onClick={() => onViewReceipt(order)}
                            aria-label={`Ver ticket del pedido #${order.folio}`}
                            className="p-2 text-[#57534E] hover:text-[#18181B] hover:bg-[#F1EFEA] border border-[#E5E2DC] rounded-lg transition-colors cursor-pointer"
                          >
                            <ReceiptText className="w-4 h-4" />
                          </button>
                        </>
                      )}

                      {col.id === 'entregado' && (
                        <button
                          type="button"
                          onClick={() => onViewReceipt(order)}
                          aria-label={`Ver ticket del pedido #${order.folio}`}
                          className="w-full inline-flex items-center justify-center gap-1.5 py-2 px-3 text-xs font-semibold text-[#18181B] bg-[#F1EFEA] hover:bg-[#E7E4DC] rounded-lg transition-colors cursor-pointer"
                        >
                          <Check className="w-3.5 h-3.5 text-[#15803D]" aria-hidden="true" />
                          <span>Ver ticket</span>
                        </button>
                      )}
                    </div>
                  </article>
                ))}
              </div>
            )}
          </section>
        ))}
      </div>
    </main>
  );
}
