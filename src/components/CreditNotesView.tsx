import {
  AlertCircle,
  CheckCircle2,
  Clock,
  Download,
  FileCode2,
  FileMinus2,
  Plus,
  Printer,
  RefreshCw,
  Search,
} from 'lucide-react';
import { useEffect, useMemo, useState } from 'react';
import { CartItem, CreditNote, Order, SystemConfig } from '../types/pos';
import { calculateInvoiceTax, formatCurrency, isConsumidorFinalIdentification, roundMoney } from '../utils/posLogic';
import { creditNoteHasXml, downloadCreditNoteXml } from '../api/sriXml';
import { downloadCreditNoteRidePdf } from '../utils/ridePdfGenerator';
import { formatSriDocumentNumber, getNextSequential } from '../utils/sriConfigLogic';
import { CreditNotePrintModal } from './CreditNotePrintModal';
import { CustomSelect } from './ui/CustomSelect';
import { TablePagination, usePagination } from './ui/TablePagination';

interface CreditNotesViewProps {
  orders: Order[];
  creditNotes: CreditNote[];
  config: SystemConfig;
  initialOrderId?: string | null;
  onEmitCreditNote: (payload: {
    affectedOrder: Order;
    reason: string;
    items: CartItem[];
    subtotalBeforeTax: number;
    taxRate: number;
    taxAmount: number;
    total: number;
  }) => Promise<void>;
  onCheckAuthorization: (creditNoteId: string) => Promise<void>;
  onRetryCreditNote: (creditNoteId: string) => Promise<void>;
}

export function CreditNotesView({
  orders,
  creditNotes,
  config,
  initialOrderId,
  onEmitCreditNote,
  onCheckAuthorization,
  onRetryCreditNote,
}: CreditNotesViewProps) {
  const activeEp =
    config.emissionPoints.find((ep) => ep.active) ?? config.emissionPoints[0];

  const eligibleOrders = useMemo(
    () =>
      orders
        .filter(
          (o) =>
            (o.documentType ?? '01') === '01' &&
            o.sriStatus === 'autorizada' &&
            o.status !== 'cancelado' &&
            !o.creditNoteId &&
            !isConsumidorFinalIdentification(o.customerIdentification)
        )
        .sort((a, b) => b.folio - a.folio),
    [orders]
  );

  const blockedCfOrder = useMemo(() => {
    if (!initialOrderId) return null;
    const match = orders.find((o) => o.id === initialOrderId);
    if (match && isConsumidorFinalIdentification(match.customerIdentification)) {
      return match;
    }
    return null;
  }, [initialOrderId, orders]);

  const [selectedOrderId, setSelectedOrderId] = useState<string>('');
  const [reason, setReason] = useState('DEVOLUCIÓN / ANULACIÓN DE FACTURA');
  const [mode, setMode] = useState<'total' | 'parcial'>('total');
  const [qtyMap, setQtyMap] = useState<Record<string, number>>({});
  const [submitting, setSubmitting] = useState(false);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [search, setSearch] = useState('');
  const [printingNc, setPrintingNc] = useState<CreditNote | null>(null);

  useEffect(() => {
    if (initialOrderId && eligibleOrders.some((o) => o.id === initialOrderId)) {
      setSelectedOrderId(initialOrderId);
    } else if ((!selectedOrderId || !eligibleOrders.some((o) => o.id === selectedOrderId)) && eligibleOrders[0]) {
      setSelectedOrderId(eligibleOrders[0].id);
    } else if (eligibleOrders.length === 0) {
      setSelectedOrderId('');
    }
  }, [initialOrderId, eligibleOrders, selectedOrderId]);

  const selectedOrder = useMemo(
    () => eligibleOrders.find((o) => o.id === selectedOrderId) ?? null,
    [eligibleOrders, selectedOrderId]
  );

  useEffect(() => {
    if (!selectedOrder) {
      setQtyMap({});
      return;
    }
    const next: Record<string, number> = {};
    for (const item of selectedOrder.items) {
      next[item.cartItemId] = item.quantity;
    }
    setQtyMap(next);
    setMode('total');
  }, [selectedOrder]);

  const maxExistingNcSeq = creditNotes.reduce((max, nc) => {
    const n = parseInt(nc.creditNoteNumber.split('-')[2] || '0', 10);
    return Number.isFinite(n) && n > max ? n : max;
  }, 0);
  const nextNcSeq = activeEp
    ? Math.max(getNextSequential(activeEp, '04'), maxExistingNcSeq + 1)
    : maxExistingNcSeq + 1;

  const previewNcNumber = activeEp
    ? formatSriDocumentNumber(
        activeEp.establishment,
        activeEp.emissionPoint,
        nextNcSeq,
        '04'
      )
    : `001-001-${String(nextNcSeq).padStart(9, '0')}`;

  const ncCalculation = useMemo(() => {
    if (!selectedOrder) {
      return { items: [] as CartItem[], subtotalBeforeTax: 0, taxRate: 15, taxAmount: 0, total: 0 };
    }
    const selectedItems: CartItem[] =
      mode === 'total'
        ? selectedOrder.items
        : selectedOrder.items
            .map((it) => ({
              ...it,
              quantity: Math.min(it.quantity, Math.max(0, qtyMap[it.cartItemId] ?? 0)),
            }))
            .filter((it) => it.quantity > 0);

    if (mode === 'total') {
      return {
        items: selectedItems,
        subtotalBeforeTax: selectedOrder.subtotalBeforeTax,
        taxRate: selectedOrder.taxRate,
        taxAmount: selectedOrder.taxAmount,
        total: selectedOrder.total,
      };
    }

    const rawGross = roundMoney(
      selectedItems.reduce((s, it) => s + it.unitPrice * it.quantity, 0)
    );
    const discountFactor = 1 - (selectedOrder.discountPercent || 0) / 100;
    const afterDiscount = roundMoney(rawGross * discountFactor);
    const breakdown = calculateInvoiceTax(
      afterDiscount,
      selectedOrder.taxRate,
      config.admin.pricesIncludeTax
    );
    return {
      items: selectedItems,
      subtotalBeforeTax: breakdown.subtotalBeforeTax,
      taxRate: selectedOrder.taxRate,
      taxAmount: breakdown.taxAmount,
      total: breakdown.grandTotal,
    };
  }, [selectedOrder, mode, qtyMap, config.admin.pricesIncludeTax]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (
      !selectedOrder ||
      isConsumidorFinalIdentification(selectedOrder.customerIdentification) ||
      ncCalculation.items.length === 0 ||
      !reason.trim()
    ) {
      return;
    }
    setSubmitting(true);
    try {
      await onEmitCreditNote({
        affectedOrder: selectedOrder,
        reason: reason.trim().toUpperCase(),
        items: ncCalculation.items,
        subtotalBeforeTax: ncCalculation.subtotalBeforeTax,
        taxRate: ncCalculation.taxRate,
        taxAmount: ncCalculation.taxAmount,
        total: ncCalculation.total,
      });
    } finally {
      setSubmitting(false);
    }
  };

  const filteredNotes = useMemo(() => {
    const q = search.trim().toLowerCase();
    return [...creditNotes]
      .filter((cn) => {
        if (!q) return true;
        return (
          cn.creditNoteNumber.toLowerCase().includes(q) ||
          cn.affectedInvoiceNumber.toLowerCase().includes(q) ||
          cn.customerName.toLowerCase().includes(q) ||
          cn.customerIdentification.includes(q)
        );
      })
      .sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime());
  }, [creditNotes, search]);

  const notesPagination = usePagination(filteredNotes, 10, search);

  return (
    <main className="max-w-[1440px] mx-auto px-4 sm:px-6 py-6 space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
        <div>
          <h1 className="font-display text-2xl font-bold tracking-tight text-[#18181B]">
            Notas de Crédito Electrónicas (Cod. 04)
          </h1>
          <p className="text-sm text-[#57534E] mt-1">
            Emite, firma con XAdES-BES y autoriza ante el SRI devoluciones o anulaciones vinculadas a una factura.
          </p>
        </div>
        <div className="bg-white border border-[#E5E2DC] rounded-xl px-4 py-2 text-xs">
          <span className="text-[#6B7280] block">Próximo secuencial (04)</span>
          <span className="font-mono font-bold text-sm text-[#18181B]">
            {previewNcNumber}
          </span>
        </div>
      </div>

      {/* Emission Form */}
      <form
        onSubmit={handleSubmit}
        className="bg-white border border-[#E5E2DC] rounded-2xl p-5 sm:p-6 space-y-5"
      >
        <div className="flex items-center gap-2 border-b border-[#F1EFEA] pb-3">
          <FileMinus2 className="w-5 h-5 text-[#F26B21]" aria-hidden="true" />
          <h2 className="text-base font-bold text-[#18181B]">
            Emitir nueva Nota de Crédito SRI
          </h2>
        </div>

        {blockedCfOrder && (
          <div
            role="alert"
            className="rounded-xl bg-[#FEF2F2] border border-[#FECACA] px-4 py-3 text-xs text-[#B91C1C]"
          >
            La factura <strong>{blockedCfOrder.invoiceNumber}</strong> fue emitida a{' '}
            <strong>CONSUMIDOR FINAL (9999999999999)</strong>. Por normativa del SRI, no se pueden emitir Notas de Crédito a Consumidor Final.
          </div>
        )}

        {eligibleOrders.length === 0 && (
          <div className="rounded-xl bg-[#FFFBEB] border border-[#FDE68A] px-4 py-3 text-xs text-[#92400E]">
            No existen Facturas SRI autorizadas emitidas a clientes con Cédula, RUC o Pasaporte disponibles para Nota de Crédito (el SRI prohíbe emitir Notas de Crédito o anular Facturas autorizadas a Consumidor Final).
          </div>
        )}

        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          <div>
            <label htmlFor="nc-order" className="block text-xs font-semibold text-[#4B5563] mb-1">
              Factura sustento afectada (Cod. 01)
            </label>
            <CustomSelect
              id="nc-order"
              value={selectedOrderId}
              onChange={setSelectedOrderId}
              placeholder="Selecciona una factura..."
              options={eligibleOrders.map((o) => ({
                value: o.id,
                label: `${o.invoiceNumber} — ${o.customerName} (${formatCurrency(o.total)})`,
                badge: o.sriStatus === 'autorizada' ? 'Autorizada' : o.sriStatus,
                sublabel: `${o.customerIdentification || '9999999999999'} · ${new Date(
                  o.createdAt
                ).toLocaleDateString('es-EC')}`,
              }))}
            />
          </div>

          <div>
            <label htmlFor="nc-reason" className="block text-xs font-semibold text-[#4B5563] mb-1">
              Motivo de modificación (obligatorio SRI)
            </label>
            <input
              id="nc-reason"
              type="text"
              required
              maxLength={300}
              value={reason}
              onChange={(e) => setReason(e.target.value)}
              placeholder="Ej. DEVOLUCIÓN PARCIAL O ANULACIÓN DE FACTURA"
              className="w-full px-3.5 py-2.5 text-sm bg-white border border-[#D1D5DB] rounded-xl focus:outline-none focus:border-[#F26B21]"
            />
          </div>
        </div>

        {selectedOrder && (
          <div className="space-y-4 bg-[#FAF9F7] border border-[#E5E2DC] rounded-xl p-4">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div className="text-xs space-y-0.5">
                <p className="font-bold text-[#18181B]">
                  Cliente: {selectedOrder.customerName} ({selectedOrder.customerIdentification || '9999999999999'})
                </p>
                <p className="text-[#57534E]">
                  Fecha factura: {new Date(selectedOrder.createdAt).toLocaleString('es-EC')} ·
                  Estado SRI: <span className="font-semibold uppercase">{selectedOrder.sriStatus}</span>
                </p>
              </div>

              <div className="flex items-center gap-1 p-1 bg-[#EDEAE4] rounded-lg self-start">
                <button
                  type="button"
                  onClick={() => setMode('total')}
                  className={`px-3 py-1 text-xs font-semibold rounded-md cursor-pointer ${
                    mode === 'total' ? 'bg-white text-[#18181B] shadow-xs' : 'text-[#57534E]'
                  }`}
                >
                  Anulación total
                </button>
                <button
                  type="button"
                  onClick={() => setMode('parcial')}
                  className={`px-3 py-1 text-xs font-semibold rounded-md cursor-pointer ${
                    mode === 'parcial' ? 'bg-white text-[#18181B] shadow-xs' : 'text-[#57534E]'
                  }`}
                >
                  Devolución parcial
                </button>
              </div>
            </div>

            <div className="divide-y divide-[#E5E2DC] bg-white rounded-lg border border-[#E5E2DC]">
              {selectedOrder.items.map((item) => {
                const qty = mode === 'total' ? item.quantity : qtyMap[item.cartItemId] ?? 0;
                return (
                  <div
                    key={item.cartItemId}
                    className="px-3.5 py-2.5 flex items-center justify-between gap-3 text-xs"
                  >
                    <div className="min-w-0">
                      <p className="font-semibold text-[#18181B] truncate">{item.name}</p>
                      <p className="text-[#6B7280] tabular-nums">
                        Facturado: {item.quantity} × {formatCurrency(item.unitPrice)}
                      </p>
                    </div>
                    <div className="flex items-center gap-2 shrink-0">
                      {mode === 'parcial' ? (
                        <input
                          type="number"
                          min={0}
                          max={item.quantity}
                          step={1}
                          value={qty}
                          onChange={(e) =>
                            setQtyMap((prev) => ({
                              ...prev,
                              [item.cartItemId]: Math.min(
                                item.quantity,
                                Math.max(0, Number(e.target.value) || 0)
                              ),
                            }))
                          }
                          aria-label={`Cantidad a acreditar de ${item.name}`}
                          className="w-20 px-2.5 py-1 text-right font-mono border border-[#D1D5DB] rounded-lg"
                        />
                      ) : (
                        <span className="font-mono text-[#57534E]">×{qty}</span>
                      )}
                      <span className="w-20 text-right font-mono font-bold text-[#18181B] tabular-nums">
                        {formatCurrency(item.unitPrice * qty)}
                      </span>
                    </div>
                  </div>
                );
              })}
            </div>

            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 pt-1">
              <div className="flex flex-wrap items-center gap-4 text-xs text-[#57534E] tabular-nums">
                <span>
                  Base sin IVA:{' '}
                  <strong className="text-[#18181B] font-mono">
                    {formatCurrency(ncCalculation.subtotalBeforeTax)}
                  </strong>
                </span>
                <span>
                  IVA ({ncCalculation.taxRate}%):{' '}
                  <strong className="text-[#18181B] font-mono">
                    {formatCurrency(ncCalculation.taxAmount)}
                  </strong>
                </span>
                <span className="text-sm">
                  Total Nota de Crédito:{' '}
                  <strong className="text-[#B91C1C] font-mono">
                    {formatCurrency(ncCalculation.total)}
                  </strong>
                </span>
              </div>

              <button
                type="submit"
                disabled={submitting || ncCalculation.items.length === 0 || !reason.trim()}
                className="inline-flex items-center justify-center gap-2 px-5 py-2.5 text-xs font-bold text-white bg-[#F26B21] hover:bg-[#EA580C] disabled:opacity-50 rounded-xl cursor-pointer"
              >
                {submitting ? (
                  <RefreshCw className="w-4 h-4 animate-spin" />
                ) : (
                  <Plus className="w-4 h-4" />
                )}
                <span>{submitting ? 'Enviando al SRI...' : 'Firmar y autorizar Nota de Crédito'}</span>
              </button>
            </div>
          </div>
        )}
      </form>

      {/* Credit Notes History */}
      <div className="bg-white border border-[#E5E2DC] rounded-2xl overflow-hidden">
        <div className="px-5 py-4 border-b border-[#E5E2DC] flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <h2 className="text-base font-bold text-[#18181B]">
            Historial de Notas de Crédito ({filteredNotes.length})
          </h2>
          <div className="relative w-full sm:w-72">
            <Search
              className="w-4 h-4 text-[#78716C] absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none"
              aria-hidden="true"
            />
            <input
              type="search"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Buscar NC, factura o cliente..."
              className="w-full pl-9 pr-3 py-1.5 text-xs bg-white border border-[#E5E2DC] rounded-lg focus:outline-none focus:border-[#F26B21]"
            />
          </div>
        </div>

        {filteredNotes.length === 0 ? (
          <div className="py-12 px-6 text-center text-xs text-[#6B7280]">
            Aún no se han emitido Notas de Crédito electrónicas.
          </div>
        ) : (
          <>
            <div className="divide-y divide-[#F1EFEA]">
              {notesPagination.pageItems.map((nc) => {
              const xmlAvailable = creditNoteHasXml(nc);
              const isBusy = busyId === nc.id;
              return (
                <div
                  key={nc.id}
                  className="p-4 sm:px-5 flex flex-col md:flex-row md:items-center justify-between gap-3"
                >
                  <div className="space-y-1 min-w-0">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="font-mono text-sm font-bold text-[#18181B]">
                        NC {nc.creditNoteNumber}
                      </span>
                      <span
                        className={`inline-flex items-center gap-1 px-2 py-0.5 text-[11px] font-bold rounded-md ${
                          nc.sriStatus === 'autorizada'
                            ? 'bg-[#DCFCE7] text-[#15803D]'
                            : nc.sriStatus === 'devuelta'
                            ? 'bg-[#FEF2F2] text-[#B91C1C]'
                            : 'bg-[#FEF3C7] text-[#B45309]'
                        }`}
                      >
                        {nc.sriStatus === 'autorizada' ? (
                          <CheckCircle2 className="w-3 h-3" />
                        ) : nc.sriStatus === 'devuelta' ? (
                          <AlertCircle className="w-3 h-3" />
                        ) : (
                          <Clock className="w-3 h-3" />
                        )}
                        {nc.sriStatus === 'autorizada'
                          ? 'AUTORIZADA SRI'
                          : nc.sriStatus === 'devuelta'
                          ? 'DEVUELTA SRI'
                          : 'PENDIENTE SRI'}
                      </span>
                      <span className="text-xs text-[#57534E] font-mono">
                        Afecta Factura {nc.affectedInvoiceNumber}
                      </span>
                    </div>
                    <p className="text-xs text-[#4B5563]">
                      {nc.customerName} ({nc.customerIdentification}) · Motivo: {nc.reason} · Total:{' '}
                      <strong className="font-mono text-[#18181B]">
                        {formatCurrency(nc.total)}
                      </strong>
                    </p>
                    <p className="text-[11px] font-mono text-[#6B7280] break-all">
                      Clave de acceso: {nc.accessKey}
                    </p>
                    {nc.sriErrorMessage && nc.sriStatus !== 'autorizada' && (
                      <p className="text-xs text-[#991B1B] bg-[#FEF2F2] border border-[#FECACA] rounded-lg px-2.5 py-1.5 mt-1">
                        {nc.sriErrorMessage}
                      </p>
                    )}
                  </div>

                  <div className="flex flex-wrap items-center gap-2 shrink-0">
                    <button
                      type="button"
                      onClick={() => setPrintingNc(nc)}
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-[#18181B] bg-[#F1EFEA] hover:bg-[#E7E4DC] rounded-lg cursor-pointer"
                    >
                      <Printer className="w-3.5 h-3.5" />
                      <span>Imprimir</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => downloadCreditNoteRidePdf(nc, config)}
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-[#C2410C] bg-[#FFF7ED] border border-[#FED7AA] hover:bg-[#FFEDD5] rounded-lg cursor-pointer"
                    >
                      <Download className="w-3.5 h-3.5" />
                      <span>RIDE PDF</span>
                    </button>
                    {xmlAvailable && (
                      <button
                        type="button"
                        onClick={() => void downloadCreditNoteXml(nc)}
                        className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-[#18181B] bg-[#F1EFEA] hover:bg-[#E7E4DC] rounded-lg cursor-pointer"
                      >
                        <FileCode2 className="w-3.5 h-3.5" />
                        <span>XML</span>
                      </button>
                    )}
                    {nc.sriStatus === 'pendiente' && (
                      <button
                        type="button"
                        disabled={isBusy}
                        onClick={async () => {
                          setBusyId(nc.id);
                          try {
                            await onCheckAuthorization(nc.id);
                          } finally {
                            setBusyId(null);
                          }
                        }}
                        className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-white bg-[#B45309] hover:bg-[#92400E] rounded-lg cursor-pointer disabled:opacity-60"
                      >
                        <RefreshCw className={`w-3.5 h-3.5 ${isBusy ? 'animate-spin' : ''}`} />
                        <span>Consultar SRI</span>
                      </button>
                    )}
                    {nc.sriStatus !== 'autorizada' && (
                      <button
                        type="button"
                        disabled={isBusy}
                        onClick={async () => {
                          setBusyId(nc.id);
                          try {
                            await onRetryCreditNote(nc.id);
                          } finally {
                            setBusyId(null);
                          }
                        }}
                        className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-white bg-[#15803D] hover:bg-[#166534] rounded-lg cursor-pointer disabled:opacity-60"
                      >
                        <RefreshCw className={`w-3.5 h-3.5 ${isBusy ? 'animate-spin' : ''}`} />
                        <span>Reenviar SRI</span>
                      </button>
                    )}
                  </div>
                </div>
              );
            })}
            </div>
            <TablePagination
              page={notesPagination.page}
              totalPages={notesPagination.totalPages}
              totalItems={notesPagination.totalItems}
              startIndex={notesPagination.startIndex}
              endIndex={notesPagination.endIndex}
              onPageChange={notesPagination.setPage}
              itemLabel="notas de crédito"
            />
          </>
        )}
      </div>

      <CreditNotePrintModal
        creditNote={
          printingNc
            ? creditNotes.find((c) => c.id === printingNc.id) ?? printingNc
            : null
        }
        config={config}
        onClose={() => setPrintingNc(null)}
      />
    </main>
  );
}
