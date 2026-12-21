import {
  AlertTriangle,
  ArrowRight,
  Boxes,
  DollarSign,
  ReceiptText,
  ShoppingBag,
  Store,
} from 'lucide-react';
import { ActiveTab, PosState } from '../types/pos';
import {
  calculateShiftSummary,
  formatChickenCount,
  formatCurrency,
} from '../utils/posLogic';

interface DashboardViewProps {
  state: PosState;
  onNavigate: (tab: ActiveTab) => void;
}

export function DashboardView({ state, onNavigate }: DashboardViewProps) {
  const shift = calculateShiftSummary(state.orders, state.openingFloat);
  const sriReturned = state.orders.filter((o) => o.sriStatus === 'devuelta');
  const sriPending = state.orders.filter(
    (o) => (o.documentType ?? '01') === '01' && o.sriStatus === 'pendiente' && o.status !== 'cancelado'
  );
  const lowStockProducts = state.products.filter((p) => p.stock <= p.minStock);
  const activePurchasesTotal = state.purchases
    .filter((p) => p.status === 'registrada')
    .reduce((sum, p) => sum + p.total, 0);

  const methodBars = [
    { label: 'Efectivo', amount: shift.cashSales, color: 'bg-[#15803D]' },
    { label: 'Tarjeta', amount: shift.cardSales, color: 'bg-[#F26B21]' },
    { label: 'Transferencia', amount: shift.transferSales, color: 'bg-[#2563EB]' },
  ];

  return (
    <main className="max-w-[1440px] mx-auto px-4 sm:px-6 py-6 space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
        <div>
          <h1 className="font-display text-2xl font-bold tracking-tight text-[#18181B]">
            Dashboard general
          </h1>
          <p className="text-sm text-[#6B7280] mt-0.5">
            {state.config.company.commercialName} · RUC {state.config.company.ruc} ·{' '}
            {state.registerOpen ? 'Turno de caja abierto' : 'Caja cerrada'}
          </p>
        </div>

        <button
          type="button"
          onClick={() => onNavigate('caja')}
          className="inline-flex items-center gap-2 px-4 py-2.5 text-sm font-semibold text-white bg-[#F26B21] hover:bg-[#EA580C] rounded-xl transition-colors self-start sm:self-auto cursor-pointer"
        >
          <Store className="w-4 h-4" aria-hidden="true" />
          <span>Ir al POS Táctil</span>
        </button>
      </div>

      {/* KPI Strip */}
      <div className="grid grid-cols-1 min-[420px]:grid-cols-2 xl:grid-cols-4 gap-3 sm:gap-4">
        <div className="bg-white border border-[#E5E7EB] rounded-2xl p-5">
          <div className="flex items-center justify-between">
            <span className="text-xs font-semibold text-[#6B7280]">Ventas vigentes</span>
            <div className="w-8 h-8 rounded-lg bg-[#FFF3EC] text-[#F26B21] flex items-center justify-center">
              <DollarSign className="w-4 h-4" aria-hidden="true" />
            </div>
          </div>
          <p className="font-mono tabular-nums text-2xl font-bold text-[#18181B] mt-2">
            {formatCurrency(shift.totalSales)}
          </p>
          <p className="text-xs text-[#6B7280] mt-1 tabular-nums">
            {shift.completedCount} facturas emitidas · {formatChickenCount(shift.totalChickensSold)}
          </p>
        </div>

        <div className="bg-white border border-[#E5E7EB] rounded-2xl p-5">
          <div className="flex items-center justify-between">
            <span className="text-xs font-semibold text-[#6B7280]">Compras registradas</span>
            <div className="w-8 h-8 rounded-lg bg-[#EFF6FF] text-[#2563EB] flex items-center justify-center">
              <ShoppingBag className="w-4 h-4" aria-hidden="true" />
            </div>
          </div>
          <p className="font-mono tabular-nums text-2xl font-bold text-[#18181B] mt-2">
            {formatCurrency(activePurchasesTotal)}
          </p>
          <p className="text-xs text-[#6B7280] mt-1 tabular-nums">
            {state.purchases.filter((p) => p.status === 'registrada').length} facturas de{' '}
            {state.suppliers.length} proveedores
          </p>
        </div>

        <div className="bg-white border border-[#E5E7EB] rounded-2xl p-5">
          <div className="flex items-center justify-between">
            <span className="text-xs font-semibold text-[#6B7280]">Alertas de inventario</span>
            <div className="w-8 h-8 rounded-lg bg-[#FEF3C7] text-[#B45309] flex items-center justify-center">
              <Boxes className="w-4 h-4" aria-hidden="true" />
            </div>
          </div>
          <p className="font-mono tabular-nums text-2xl font-bold text-[#18181B] mt-2">
            {lowStockProducts.length}
          </p>
          <p className="text-xs text-[#6B7280] mt-1 tabular-nums">
            {lowStockProducts.length === 1
              ? '1 producto con stock bajo'
              : `${lowStockProducts.length} productos con stock bajo`}
          </p>
        </div>

        <div className="bg-white border border-[#E5E7EB] rounded-2xl p-5">
          <div className="flex items-center justify-between">
            <span className="text-xs font-semibold text-[#6B7280]">Alertas SRI</span>
            <div className="w-8 h-8 rounded-lg bg-[#FEF2F2] text-[#B91C1C] flex items-center justify-center">
              <AlertTriangle className="w-4 h-4" aria-hidden="true" />
            </div>
          </div>
          <p className="font-mono tabular-nums text-2xl font-bold text-[#18181B] mt-2">
            {sriReturned.length}
          </p>
          <p className="text-xs text-[#6B7280] mt-1 tabular-nums">
            {sriReturned.length} devueltas SRI · {sriPending.length} pendientes
          </p>
        </div>
      </div>

      {/* Quick Actions Row */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
        {[
          {
            tab: 'devueltas_sri' as ActiveTab,
            title: 'Devueltas SRI',
            sub: `${sriReturned.length} pendiente(s) de reenvío`,
            icon: ReceiptText,
          },
          {
            tab: 'compras_registrar' as ActiveTab,
            title: 'Registrar Compras',
            sub: 'Ingresa facturas de proveedor',
            icon: ShoppingBag,
          },
          {
            tab: 'kardex' as ActiveTab,
            title: 'Kardex de Stock',
            sub: `${state.kardex.length} movimientos registrados`,
            icon: Boxes,
          },
          {
            tab: 'caja_turnos' as ActiveTab,
            title: 'Caja (Apertura / Cierre)',
            sub: `Esperado: ${formatCurrency(shift.expectedCash)}`,
            icon: DollarSign,
          },
        ].map((card) => {
          const Icon = card.icon;
          return (
            <button
              key={card.tab}
              type="button"
              onClick={() => onNavigate(card.tab)}
              className="bg-white border border-[#E5E7EB] hover:border-[#F26B21] rounded-xl p-4 text-left flex items-center justify-between gap-3 transition-colors cursor-pointer"
            >
              <div className="flex items-center gap-3 min-w-0">
                <div className="w-9 h-9 rounded-lg bg-[#F9FAFB] text-[#F26B21] flex items-center justify-center shrink-0">
                  <Icon className="w-4 h-4" aria-hidden="true" />
                </div>
                <div className="min-w-0">
                  <p className="text-sm font-bold text-[#18181B] truncate">{card.title}</p>
                  <p className="text-xs text-[#6B7280] truncate">{card.sub}</p>
                </div>
              </div>
              <ArrowRight className="w-4 h-4 text-[#9CA3AF] shrink-0" aria-hidden="true" />
            </button>
          );
        })}
      </div>

      {/* Bottom 2 Columns: Payment Breakdown + Low Stock & Recent Invoices */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        <section className="lg:col-span-5 bg-white border border-[#E5E7EB] rounded-2xl p-5 space-y-4">
          <h2 className="text-base font-bold text-[#18181B]">Ventas por forma de pago</h2>
          <div className="space-y-3.5">
            {methodBars.map((bar) => {
              const pct =
                shift.totalSales > 0 ? Math.round((bar.amount / shift.totalSales) * 100) : 0;
              return (
                <div key={bar.label} className="space-y-1.5">
                  <div className="flex items-center justify-between text-xs">
                    <span className="font-semibold text-[#374151]">{bar.label}</span>
                    <span className="font-mono tabular-nums font-bold text-[#18181B]">
                      {formatCurrency(bar.amount)} ({pct}%)
                    </span>
                  </div>
                  <div className="w-full h-2.5 bg-[#F3F4F6] rounded-full overflow-hidden">
                    <div
                      className={`h-full rounded-full ${bar.color}`}
                      style={{ width: `${pct}%` }}
                    />
                  </div>
                </div>
              );
            })}
          </div>

          <div className="pt-4 border-t border-[#F3F4F6] space-y-2">
            <div className="flex items-center justify-between">
              <h3 className="text-xs font-bold uppercase tracking-wider text-[#6B7280]">
                Artículos con stock bajo
              </h3>
              <button
                type="button"
                onClick={() => onNavigate('ajuste_stock')}
                className="text-xs font-semibold text-[#F26B21] hover:underline cursor-pointer"
              >
                Ajustar stock
              </button>
            </div>
            {lowStockProducts.length === 0 ? (
              <p className="text-xs text-[#6B7280]">
                Todos los productos se encuentran sobre el stock mínimo.
              </p>
            ) : (
              <ul className="divide-y divide-[#F3F4F6] text-xs">
                {lowStockProducts.slice(0, 5).map((p) => (
                  <li key={p.id} className="py-2 flex items-center justify-between gap-2">
                    <span className="font-medium text-[#18181B] min-w-0 truncate">
                      #{p.sku} · {p.name}
                    </span>
                    <span className="font-mono tabular-nums font-bold text-[#B91C1C] shrink-0">
                      {p.stock} / mín {p.minStock}
                    </span>
                  </li>
                ))}
              </ul>
            )}
          </div>
        </section>

        <section className="lg:col-span-7 bg-white border border-[#E5E7EB] rounded-2xl p-5 space-y-4">
          <div className="flex items-center justify-between">
            <h2 className="text-base font-bold text-[#18181B]">Últimas facturas electrónicas</h2>
            <button
              type="button"
              onClick={() => onNavigate('historial')}
              className="text-xs font-semibold text-[#F26B21] hover:underline cursor-pointer"
            >
              Ver historial completo
            </button>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse text-xs">
              <thead>
                <tr className="border-b border-[#E5E7EB] text-[#6B7280]">
                  <th className="py-2 pr-3">Factura SRI</th>
                  <th className="py-2 px-3">Cliente</th>
                  <th className="py-2 px-3">Estado SRI</th>
                  <th className="py-2 pl-3 text-right">Total</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#F3F4F6]">
                {state.orders.slice(0, 6).map((order) => (
                  <tr key={order.id}>
                    <td className="py-2.5 pr-3 font-mono font-semibold text-[#18181B] whitespace-nowrap">
                      {order.invoiceNumber}
                    </td>
                    <td className="py-2.5 px-3 text-[#374151] min-w-[140px]">{order.customerName}</td>
                    <td className="py-2.5 px-3 whitespace-nowrap">
                      <span
                        className={`font-semibold ${
                          order.sriStatus === 'autorizada'
                            ? 'text-[#15803D]'
                            : order.sriStatus === 'devuelta'
                            ? 'text-[#B91C1C]'
                            : 'text-[#6B7280]'
                        }`}
                      >
                        {order.sriStatus === 'autorizada'
                          ? 'Autorizada'
                          : order.sriStatus === 'devuelta'
                          ? 'Devuelta SRI'
                          : order.sriStatus === 'anulada'
                          ? 'Anulada'
                          : 'Pendiente'}
                      </span>
                    </td>
                    <td className="py-2.5 pl-3 text-right font-mono tabular-nums font-bold text-[#18181B]">
                      {formatCurrency(order.total)}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>
      </div>
    </main>
  );
}
