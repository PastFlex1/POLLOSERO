import { Check, CheckCircle2, ChefHat, Hash, Pencil, Save, Trash2, X } from 'lucide-react';
import { useEffect, useState } from 'react';
import { CreditNote, EmissionPoint, Order, SriDocumentCode, SystemConfig } from '../types/pos';
import {
  formatSriDocumentNumber,
  getLastEmittedSequential,
  getServerNextSequential,
  getSequentialDigits,
  getSequentialMax,
  normalizeSeriesPart,
  setSequentialForDoc,
  SRI_DOCUMENT_TYPES,
} from '../utils/sriConfigLogic';

interface SriSecuencialesSectionProps {
  config: SystemConfig;
  onUpdateConfig: (updater: (prev: SystemConfig) => SystemConfig, toast?: string) => void;
  /** Ventas y notas del servidor: el próximo número mostrado es el que asignará el servidor. */
  orders?: Order[];
  creditNotes?: CreditNote[];
  /** Próximo número de comanda del servidor (contador 'comanda' + 1). */
  nextComandaSeq?: number;
}

export function SriSecuencialesSection({
  config,
  onUpdateConfig,
  orders = [],
  creditNotes = [],
  nextComandaSeq = 1,
}: SriSecuencialesSectionProps) {
  const nextFor = (ep: EmissionPoint, code: SriDocumentCode) =>
    getServerNextSequential(ep, code, orders, creditNotes);

  const [newEst, setNewEst] = useState('001');
  const [newPto, setNewPto] = useState('003');
  const [newEpDesc, setNewEpDesc] = useState('');

  const [editingEpId, setEditingEpId] = useState<string | null>(null);
  const [editEst, setEditEst] = useState('001');
  const [editPto, setEditPto] = useState('001');
  const [editDesc, setEditDesc] = useState('');
  const [confirmDeleteEpId, setConfirmDeleteEpId] = useState<string | null>(null);

  const [comandaNextInput, setComandaNextInput] = useState<number>(Math.max(1, nextComandaSeq));

  useEffect(() => {
    setComandaNextInput(Math.max(1, nextComandaSeq));
  }, [nextComandaSeq]);

  const activeEp =
    config.emissionPoints.find((ep) => ep.active) ?? config.emissionPoints[0];

  const [activeEst, setActiveEst] = useState(activeEp?.establishment ?? '001');
  const [activePto, setActivePto] = useState(activeEp?.emissionPoint ?? '001');
  const [activeDesc, setActiveDesc] = useState(activeEp?.description ?? '');

  const [nextValues, setNextValues] = useState<Record<SriDocumentCode, number>>(() => {
    const map = {} as Record<SriDocumentCode, number>;
    for (const d of SRI_DOCUMENT_TYPES) {
      map[d.code] = activeEp ? nextFor(activeEp, d.code) : 1;
    }
    return map;
  });
  const [savedBanner, setSavedBanner] = useState('');

  useEffect(() => {
    if (!activeEp) return;
    setActiveEst(activeEp.establishment);
    setActivePto(activeEp.emissionPoint);
    setActiveDesc(activeEp.description);
    const map = {} as Record<SriDocumentCode, number>;
    for (const d of SRI_DOCUMENT_TYPES) {
      map[d.code] = nextFor(activeEp, d.code);
    }
    setNextValues(map);
  }, [activeEp?.id, activeEp?.establishment, activeEp?.emissionPoint, activeEp?.description, activeEp?.nextInvoiceSeq, activeEp?.nextCreditNoteSeq, activeEp?.sequentials, orders.length, creditNotes.length]);

  const handleSaveActiveSeries = () => {
    if (!activeEp) return;
    const cleanEst = normalizeSeriesPart(activeEst, '001');
    const cleanPto = normalizeSeriesPart(activePto, '001');
    const cleanDesc = activeDesc.trim() || activeEp.description;
    onUpdateConfig(
      (prev) => ({
        ...prev,
        emissionPoints: prev.emissionPoints.map((ep) =>
          ep.id === activeEp.id
            ? {
                ...ep,
                establishment: cleanEst,
                emissionPoint: cleanPto,
                description: cleanDesc,
              }
            : ep
        ),
      }),
      `Serie activa actualizada a ${cleanEst}-${cleanPto}.`
    );
    setActiveEst(cleanEst);
    setActivePto(cleanPto);
    setActiveDesc(cleanDesc);
  };

  const handleNextChange = (code: SriDocumentCode, raw: string) => {
    const digits = raw.replace(/\D/g, '');
    const max = getSequentialMax(code);
    const parsed = Math.max(1, Math.min(max, parseInt(digits || '1', 10) || 1));
    setNextValues((prev) => ({ ...prev, [code]: parsed }));
    setSavedBanner('');
  };

  const handleSaveSequentials = () => {
    if (!activeEp) return;
    onUpdateConfig((prev) => {
      const updatedPoints = prev.emissionPoints.map((ep) => {
        if (ep.id !== activeEp.id) return ep;
        let nextEp = ep;
        for (const doc of SRI_DOCUMENT_TYPES) {
          nextEp = setSequentialForDoc(nextEp, doc.code, nextValues[doc.code] ?? 1);
        }
        return nextEp;
      });
      return { ...prev, emissionPoints: updatedPoints };
    }, `Secuenciales actualizados para la serie ${activeEp.establishment}-${activeEp.emissionPoint}.`);

    setSavedBanner(
      `Secuenciales guardados para la serie ${activeEp.establishment}-${activeEp.emissionPoint} (${
        config.signature.environment === 'produccion' ? 'Producción' : 'Pruebas'
      }).`
    );
  };

  const handleSaveComandaSeq = () => {
    const safeNext = Math.max(1, Math.min(999999999, Math.floor(comandaNextInput || 1)));
    const prefix = config.admin.kitchenPrefix || 'CMD';
    const stamp = `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
    onUpdateConfig(
      (prev) => ({
        ...prev,
        admin: {
          ...prev.admin,
          nextComandaSeq: safeNext,
          comandaSeqUpdatedAt: stamp,
        },
      }),
      `Próxima comanda establecida en ${prefix}-${safeNext}.`
    );
    setComandaNextInput(safeNext);
  };

  const handleSaveEditPoint = (ep: EmissionPoint) => {
    const cleanEst = normalizeSeriesPart(editEst, ep.establishment);
    const cleanPto = normalizeSeriesPart(editPto, ep.emissionPoint);
    const cleanDesc = editDesc.trim() || ep.description;
    onUpdateConfig(
      (prev) => ({
        ...prev,
        emissionPoints: prev.emissionPoints.map((x) =>
          x.id === ep.id
            ? {
                ...x,
                establishment: cleanEst,
                emissionPoint: cleanPto,
                description: cleanDesc,
              }
            : x
        ),
      }),
      `Punto de emisión actualizado a ${cleanEst}-${cleanPto}.`
    );
    setEditingEpId(null);
  };

  const handleDeletePoint = (ep: EmissionPoint) => {
    if (config.emissionPoints.length <= 1) return;
    onUpdateConfig((prev) => {
      const remaining = prev.emissionPoints.filter((x) => x.id !== ep.id);
      if (remaining.length === 0) return prev;
      const hasActive = remaining.some((x) => x.active);
      const nextPoints = hasActive
        ? remaining
        : remaining.map((x, idx) => ({ ...x, active: idx === 0 }));
      const nextActive = nextPoints.find((x) => x.active) ?? nextPoints[0];
      return {
        ...prev,
        emissionPoints: nextPoints,
        register: { ...prev.register, emissionPointId: nextActive.id },
      };
    }, `Punto de emisión ${ep.establishment}-${ep.emissionPoint} eliminado.`);
    setConfirmDeleteEpId(null);
    if (editingEpId === ep.id) setEditingEpId(null);
  };

  return (
    <div className="space-y-6">
      {/* Puntos de emisión */}
      <div className="space-y-4">
        <div>
          <h2 className="text-lg font-bold text-[#18181B]">Puntos de emisión SRI</h2>
          <p className="text-xs text-[#6B7280]">
            Define establecimientos, puntos de emisión y secuenciales por cada tipo de comprobante electrónico.
          </p>
        </div>

        {activeEp && (
          <div className="rounded-xl border border-[#FED7AA] bg-[#FFF7ED]/70 p-4 space-y-3">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
              <div>
                <h3 className="text-xs font-bold uppercase tracking-wide text-[#9A3412]">
                  Serie del punto de emisión activo
                </h3>
                <p className="text-[11px] text-[#78716C]">
                  Edita el código de establecimiento y punto de emisión de la caja activa.
                </p>
              </div>
              <button
                type="button"
                onClick={handleSaveActiveSeries}
                className="inline-flex items-center justify-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-white bg-[#F26B21] hover:bg-[#EA580C] rounded-lg cursor-pointer self-start sm:self-auto"
              >
                <Save className="w-3.5 h-3.5" aria-hidden="true" />
                <span>Guardar serie</span>
              </button>
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-12 gap-3">
              <div className="sm:col-span-3">
                <label htmlFor="ep-active-est" className="block text-xs font-semibold text-[#4B5563] mb-1">
                  Código establecimiento (3 dígitos)
                </label>
                <input
                  id="ep-active-est"
                  type="text"
                  maxLength={3}
                  value={activeEst}
                  onChange={(e) => setActiveEst(e.target.value.replace(/\D/g, ''))}
                  className="w-full px-3 py-2 text-sm font-mono font-bold text-center bg-white border border-[#D1D5DB] rounded-lg focus:outline-none focus:border-[#F26B21]"
                />
              </div>
              <div className="sm:col-span-3">
                <label htmlFor="ep-active-pto" className="block text-xs font-semibold text-[#4B5563] mb-1">
                  Punto de emisión activo (3 dígitos)
                </label>
                <input
                  id="ep-active-pto"
                  type="text"
                  maxLength={3}
                  value={activePto}
                  onChange={(e) => setActivePto(e.target.value.replace(/\D/g, ''))}
                  className="w-full px-3 py-2 text-sm font-mono font-bold text-center bg-white border border-[#D1D5DB] rounded-lg focus:outline-none focus:border-[#F26B21]"
                />
              </div>
              <div className="sm:col-span-6">
                <label htmlFor="ep-active-desc" className="block text-xs font-semibold text-[#4B5563] mb-1">
                  Descripción del punto de emisión
                </label>
                <input
                  id="ep-active-desc"
                  type="text"
                  value={activeDesc}
                  onChange={(e) => setActiveDesc(e.target.value)}
                  placeholder="Ej. Caja Principal"
                  className="w-full px-3 py-2 text-sm bg-white border border-[#D1D5DB] rounded-lg focus:outline-none focus:border-[#F26B21]"
                />
              </div>
            </div>
          </div>
        )}

        <div className="space-y-2.5">
          {config.emissionPoints.map((ep) => {
            const isEditing = editingEpId === ep.id;
            const isConfirmingDelete = confirmDeleteEpId === ep.id;
            const canDelete = config.emissionPoints.length > 1;

            if (isEditing) {
              return (
                <div
                  key={ep.id}
                  className="border border-[#FDBA74] bg-[#FFF7ED]/60 rounded-xl p-4 space-y-3"
                >
                  <div className="grid grid-cols-1 sm:grid-cols-12 gap-2.5 items-end">
                    <div className="sm:col-span-2">
                      <label className="block text-[11px] font-semibold text-[#4B5563] mb-1">
                        Estab.
                      </label>
                      <input
                        type="text"
                        maxLength={3}
                        aria-label={`Editar establecimiento ${ep.establishment}-${ep.emissionPoint}`}
                        value={editEst}
                        onChange={(e) => setEditEst(e.target.value.replace(/\D/g, ''))}
                        className="w-full px-3 py-1.5 text-sm font-mono font-bold text-center bg-white border border-[#D1D5DB] rounded-lg"
                      />
                    </div>
                    <div className="sm:col-span-2">
                      <label className="block text-[11px] font-semibold text-[#4B5563] mb-1">
                        Pto. Emis.
                      </label>
                      <input
                        type="text"
                        maxLength={3}
                        aria-label={`Editar punto de emisión ${ep.establishment}-${ep.emissionPoint}`}
                        value={editPto}
                        onChange={(e) => setEditPto(e.target.value.replace(/\D/g, ''))}
                        className="w-full px-3 py-1.5 text-sm font-mono font-bold text-center bg-white border border-[#D1D5DB] rounded-lg"
                      />
                    </div>
                    <div className="sm:col-span-5">
                      <label className="block text-[11px] font-semibold text-[#4B5563] mb-1">
                        Descripción
                      </label>
                      <input
                        type="text"
                        aria-label={`Editar descripción ${ep.establishment}-${ep.emissionPoint}`}
                        value={editDesc}
                        onChange={(e) => setEditDesc(e.target.value)}
                        className="w-full px-3 py-1.5 text-sm bg-white border border-[#D1D5DB] rounded-lg"
                      />
                    </div>
                    <div className="sm:col-span-3 flex items-center gap-1.5">
                      <button
                        type="button"
                        onClick={() => handleSaveEditPoint(ep)}
                        className="flex-1 inline-flex items-center justify-center gap-1 py-1.5 px-3 text-xs font-semibold text-white bg-[#F26B21] hover:bg-[#EA580C] rounded-lg cursor-pointer"
                      >
                        <Check className="w-3.5 h-3.5" aria-hidden="true" />
                        <span>Guardar</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => setEditingEpId(null)}
                        aria-label="Cancelar edición"
                        className="p-1.5 text-[#57534E] bg-white border border-[#D1D5DB] hover:bg-[#F3F4F6] rounded-lg cursor-pointer"
                      >
                        <X className="w-4 h-4" aria-hidden="true" />
                      </button>
                    </div>
                  </div>
                </div>
              );
            }

            return (
              <div
                key={ep.id}
                className="border border-[#E5E7EB] rounded-xl p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
              >
                <div className="min-w-0">
                  <p className="font-mono text-sm font-bold text-[#18181B]">
                    {ep.establishment}-{ep.emissionPoint}{' '}
                    <span className="font-sans font-semibold text-[#4B5563]">
                      · {ep.description}
                    </span>
                  </p>
                  <p className="text-xs text-[#6B7280] font-mono mt-0.5">
                    Próxima Factura (01): #{String(nextFor(ep, '01')).padStart(9, '0')} · Nota Crédito (04): #
                    {String(nextFor(ep, '04')).padStart(9, '0')}
                  </p>
                </div>

                <div className="flex items-center gap-1.5 flex-wrap shrink-0">
                  <button
                    type="button"
                    onClick={() =>
                      onUpdateConfig(
                        (prev) => ({
                          ...prev,
                          emissionPoints: prev.emissionPoints.map((x) => ({
                            ...x,
                            active: x.id === ep.id,
                          })),
                          register: { ...prev.register, emissionPointId: ep.id },
                        }),
                        `Punto de emisión ${ep.establishment}-${ep.emissionPoint} activado.`
                      )
                    }
                    className={`px-3 py-1.5 text-xs font-semibold rounded-lg cursor-pointer ${
                      ep.active
                        ? 'bg-[#DCFCE7] text-[#15803D]'
                        : 'bg-[#F3F4F6] text-[#4B5563] hover:bg-[#E5E7EB]'
                    }`}
                  >
                    {ep.active ? 'Activo en caja' : 'Activar'}
                  </button>

                  <button
                    type="button"
                    onClick={() => {
                      setConfirmDeleteEpId(null);
                      setEditingEpId(ep.id);
                      setEditEst(ep.establishment);
                      setEditPto(ep.emissionPoint);
                      setEditDesc(ep.description);
                    }}
                    title="Editar punto de emisión"
                    aria-label={`Editar punto ${ep.establishment}-${ep.emissionPoint}`}
                    className="p-2 text-[#4B5563] bg-[#F3F4F6] hover:bg-[#E5E7EB] hover:text-[#18181B] rounded-lg transition-colors cursor-pointer"
                  >
                    <Pencil className="w-3.5 h-3.5" aria-hidden="true" />
                  </button>

                  {isConfirmingDelete ? (
                    <>
                      <button
                        type="button"
                        onClick={() => handleDeletePoint(ep)}
                        title="Confirmar eliminación"
                        aria-label={`Confirmar eliminar punto ${ep.establishment}-${ep.emissionPoint}`}
                        className="px-2.5 py-1.5 text-xs font-semibold text-white bg-[#B91C1C] hover:bg-[#991B1B] rounded-lg cursor-pointer"
                      >
                        Eliminar
                      </button>
                      <button
                        type="button"
                        onClick={() => setConfirmDeleteEpId(null)}
                        aria-label="Cancelar eliminación"
                        className="p-2 text-[#57534E] bg-[#F3F4F6] hover:bg-[#E5E7EB] rounded-lg cursor-pointer"
                      >
                        <X className="w-3.5 h-3.5" aria-hidden="true" />
                      </button>
                    </>
                  ) : (
                    <button
                      type="button"
                      disabled={!canDelete}
                      onClick={() => {
                        setEditingEpId(null);
                        setConfirmDeleteEpId(ep.id);
                      }}
                      title={
                        canDelete
                          ? 'Eliminar punto de emisión'
                          : 'Debe existir al menos un punto de emisión'
                      }
                      aria-label={`Eliminar punto ${ep.establishment}-${ep.emissionPoint}`}
                      className={`p-2 rounded-lg transition-colors ${
                        canDelete
                          ? 'text-[#B91C1C] bg-[#FEF2F2] hover:bg-[#FEE2E2] cursor-pointer'
                          : 'text-[#9CA3AF] bg-[#F3F4F6] opacity-60 cursor-not-allowed'
                      }`}
                    >
                      <Trash2 className="w-3.5 h-3.5" aria-hidden="true" />
                    </button>
                  )}
                </div>
              </div>
            );
          })}
        </div>

        <form
          onSubmit={(e) => {
            e.preventDefault();
            if (!newEpDesc.trim()) return;
            const ep: EmissionPoint = {
              id: `ep-${Date.now()}`,
              establishment: normalizeSeriesPart(newEst, '001'),
              emissionPoint: normalizeSeriesPart(newPto, '003'),
              description: newEpDesc.trim(),
              nextInvoiceSeq: 1,
              nextCreditNoteSeq: 1,
              sequentials: {
                '01': 0,
                '02': 0,
                '03': 0,
                '04': 0,
                '05': 0,
                '06': 0,
                '07': 0,
              },
              active: false,
            };
            onUpdateConfig(
              (prev) => ({ ...prev, emissionPoints: [...prev.emissionPoints, ep] }),
              `Punto ${ep.establishment}-${ep.emissionPoint} creado.`
            );
            setNewEpDesc('');
          }}
          className="pt-4 border-t border-[#F3F4F6] grid grid-cols-1 sm:grid-cols-12 gap-2.5 items-end"
        >
          <div className="sm:col-span-2">
            <label htmlFor="ep-new-est" className="block text-xs font-semibold text-[#4B5563] mb-1">
              Estab.
            </label>
            <input
              id="ep-new-est"
              type="text"
              maxLength={3}
              value={newEst}
              onChange={(e) => setNewEst(e.target.value.replace(/\D/g, ''))}
              className="w-full px-3 py-2 text-sm font-mono border border-[#D1D5DB] rounded-lg"
            />
          </div>
          <div className="sm:col-span-2">
            <label htmlFor="ep-new-pto" className="block text-xs font-semibold text-[#4B5563] mb-1">
              Pto. Emis.
            </label>
            <input
              id="ep-new-pto"
              type="text"
              maxLength={3}
              value={newPto}
              onChange={(e) => setNewPto(e.target.value.replace(/\D/g, ''))}
              className="w-full px-3 py-2 text-sm font-mono border border-[#D1D5DB] rounded-lg"
            />
          </div>
          <div className="sm:col-span-5">
            <label htmlFor="ep-new-desc" className="block text-xs font-semibold text-[#4B5563] mb-1">
              Descripción
            </label>
            <input
              id="ep-new-desc"
              type="text"
              value={newEpDesc}
              onChange={(e) => setNewEpDesc(e.target.value)}
              placeholder="Ej. Caja Terraza"
              className="w-full px-3 py-2 text-sm border border-[#D1D5DB] rounded-lg"
            />
          </div>
          <div className="sm:col-span-3">
            <button
              type="submit"
              className="w-full py-2 px-3 text-xs font-semibold text-white bg-[#1C1917] hover:bg-[#292524] rounded-lg cursor-pointer"
            >
              + Agregar punto
            </button>
          </div>
        </form>
      </div>

      {/* Secuenciales por Tipo de Comprobante SRI */}
      {activeEp && (
        <div className="pt-5 border-t border-[#E5E7EB] space-y-4">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div className="flex items-center gap-2.5">
              <div className="w-9 h-9 rounded-xl bg-[#FFF3EC] border border-[#FDBA74] text-[#C2410C] flex items-center justify-center shrink-0">
                <Hash className="w-4 h-4" aria-hidden="true" />
              </div>
              <div>
                <h3 className="font-bold text-sm text-[#18181B]">
                  Secuenciales por Tipo de Comprobante SRI
                </h3>
                <p className="text-[11px] text-[#6B7280]">
                  Serie activa{' '}
                  <strong className="font-mono text-[#18181B]">
                    {activeEp.establishment}-{activeEp.emissionPoint}
                  </strong>{' '}
                  ({config.signature.environment === 'produccion' ? 'Producción' : 'Pruebas'})
                </p>
              </div>
            </div>

            <button
              type="button"
              onClick={handleSaveSequentials}
              className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-bold text-white bg-[#F26B21] hover:bg-[#EA580C] rounded-xl cursor-pointer self-start sm:self-auto"
            >
              <Save className="w-3.5 h-3.5" aria-hidden="true" />
              <span>Guardar Secuenciales</span>
            </button>
          </div>

          {/* Mobile cards (< md) */}
          <div className="md:hidden divide-y divide-[#F3F4F6] border border-[#E5E7EB] rounded-2xl overflow-hidden">
            {SRI_DOCUMENT_TYPES.map((doc) => {
              const last = getLastEmittedSequential(activeEp, doc.code);
              const next = nextValues[doc.code] ?? 1;
              const digits = getSequentialDigits(doc.code);
              const maxSeq = getSequentialMax(doc.code);
              const preview = formatSriDocumentNumber(
                activeEp.establishment,
                activeEp.emissionPoint,
                next,
                doc.code
              );
              return (
                <div key={doc.code} className="p-3.5 space-y-2 bg-white">
                  <div className="flex items-center justify-between gap-2">
                    <div className="flex items-center gap-2 min-w-0">
                      <span className="px-2 py-0.5 rounded bg-[#F3F4F6] font-mono text-xs font-bold text-[#18181B]">
                        {doc.code}
                      </span>
                      <span className="text-xs font-bold text-[#18181B] truncate">
                        {doc.name}
                      </span>
                    </div>
                    <span className="text-[10px] font-semibold text-[#6B7280] shrink-0">
                      {doc.badge}
                    </span>
                  </div>

                  <div className="grid grid-cols-2 gap-2 items-center text-xs">
                    <div>
                      <span className="block text-[10px] text-[#6B7280]">Último emitido</span>
                      <span className="font-mono font-semibold text-[#4B5563]">
                        {String(last).padStart(digits, '0')}
                      </span>
                    </div>
                    <div>
                      <label
                        htmlFor={`seq-mob-${doc.code}`}
                        className="block text-[10px] text-[#6B7280] mb-0.5"
                      >
                        Próximo secuencial
                      </label>
                      <input
                        id={`seq-mob-${doc.code}`}
                        type="number"
                        min={1}
                        max={maxSeq}
                        value={next}
                        onChange={(e) => handleNextChange(doc.code, e.target.value)}
                        className="w-full px-2.5 py-1.5 rounded-lg border border-[#D1D5DB] bg-[#F9FAFB] font-mono font-bold text-right text-xs"
                      />
                    </div>
                  </div>
                  <p className="text-[11px] font-mono font-bold text-[#15803D]">
                    Vista previa: {preview}
                  </p>
                </div>
              );
            })}
          </div>

          {/* Desktop Table (md+) */}
          <div className="hidden md:block border border-[#E5E7EB] rounded-2xl overflow-x-auto">
            <table className="w-full text-xs text-left border-collapse">
              <thead className="bg-[#F9FAFB] border-b border-[#E5E7EB] text-[11px] uppercase tracking-wider text-[#6B7280] font-bold">
                <tr>
                  <th className="px-4 py-2.5 w-20">Cód. SRI</th>
                  <th className="px-4 py-2.5">Tipo de Comprobante</th>
                  <th className="px-4 py-2.5 text-right w-32">Último Emitido</th>
                  <th className="px-4 py-2.5 w-40">Próximo Secuencial</th>
                  <th className="px-4 py-2.5 text-right w-48">Vista Previa N°</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#F3F4F6] bg-white">
                {SRI_DOCUMENT_TYPES.map((doc) => {
                  const last = getLastEmittedSequential(activeEp, doc.code);
                  const next = nextValues[doc.code] ?? 1;
                  const digits = getSequentialDigits(doc.code);
                  const maxSeq = getSequentialMax(doc.code);
                  const preview = formatSriDocumentNumber(
                    activeEp.establishment,
                    activeEp.emissionPoint,
                    next,
                    doc.code
                  );
                  return (
                    <tr key={doc.code} className="hover:bg-[#F9FAFB]">
                      <td className="px-4 py-2.5">
                        <span className="px-2 py-0.5 rounded-md bg-[#F3F4F6] border border-[#E5E7EB] font-mono font-bold text-[#18181B]">
                          {doc.code}
                        </span>
                      </td>
                      <td className="px-4 py-2.5">
                        <div className="font-semibold text-[#18181B]">{doc.name}</div>
                        <div className="text-[10px] text-[#6B7280]">
                          {doc.badge}
                          {doc.code === '02' && ' · Estab. - Pto. Emisión - 7 dígitos'}
                        </div>
                      </td>
                      <td className="px-4 py-2.5 text-right font-mono text-[#6B7280]">
                        {String(last).padStart(digits, '0')}
                      </td>
                      <td className="px-4 py-2.5">
                        <input
                          aria-label={`Próximo secuencial ${doc.name}`}
                          type="number"
                          min={1}
                          max={maxSeq}
                          value={next}
                          onChange={(e) => handleNextChange(doc.code, e.target.value)}
                          className="w-full px-3 py-1.5 rounded-lg border border-[#D1D5DB] bg-[#F9FAFB] font-mono font-bold text-[#18181B] text-right focus:outline-none focus:border-[#F26B21]"
                        />
                      </td>
                      <td className="px-4 py-2.5 text-right font-mono font-bold text-[#15803D]">
                        {preview}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>

          {savedBanner && (
            <div className="p-3 rounded-xl bg-[#F0FDF4] border border-[#BBF7D0] text-[#15803D] text-xs font-semibold flex items-center gap-2">
              <CheckCircle2 className="w-4 h-4 shrink-0" />
              <span>{savedBanner}</span>
            </div>
          )}

          <p className="text-[11px] text-[#6B7280]">
            Al emitir una factura en Caja, el sistema reserva el mayor entre el contador configurado y el último comprobante registrado en esa serie para evitar duplicados ante el SRI.
          </p>

          {/* Secuencial de Comanda de Cocina */}
          <div className="pt-4 border-t border-[#E5E7EB]">
            <div className="rounded-xl border border-[#E5E7EB] bg-[#F9FAFB] p-4 flex flex-col sm:flex-row sm:items-end justify-between gap-3">
              <div className="flex items-start gap-2.5">
                <div className="w-9 h-9 rounded-xl bg-white border border-[#E5E7EB] text-[#F26B21] flex items-center justify-center shrink-0">
                  <ChefHat className="w-4 h-4" aria-hidden="true" />
                </div>
                <div>
                  <h4 className="font-bold text-xs text-[#18181B]">
                    Secuencial de Comanda de Cocina
                  </h4>
                  <p className="text-[11px] text-[#6B7280]">
                    Puedes reiniciar o ajustar el próximo número de comanda (vista previa:{' '}
                    <strong className="font-mono text-[#15803D]">
                      {config.admin.kitchenPrefix || 'CMD'}-{comandaNextInput}
                    </strong>
                    ).
                  </p>
                </div>
              </div>

              <div className="flex items-end gap-2 shrink-0">
                <div>
                  <label
                    htmlFor="comanda-next-seq"
                    className="block text-[11px] font-semibold text-[#4B5563] mb-1"
                  >
                    Próxima comanda
                  </label>
                  <input
                    id="comanda-next-seq"
                    type="number"
                    min={1}
                    max={999999999}
                    value={comandaNextInput}
                    onChange={(e) => {
                      const val = parseInt(e.target.value || '1', 10);
                      setComandaNextInput(Number.isFinite(val) && val >= 1 ? val : 1);
                    }}
                    className="w-32 px-3 py-1.5 rounded-lg border border-[#D1D5DB] bg-white font-mono font-bold text-right text-sm text-[#18181B] focus:outline-none focus:border-[#F26B21]"
                  />
                </div>
                <button
                  type="button"
                  onClick={handleSaveComandaSeq}
                  className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-bold text-white bg-[#F26B21] hover:bg-[#EA580C] rounded-lg cursor-pointer"
                >
                  <Save className="w-3.5 h-3.5" aria-hidden="true" />
                  <span>Guardar Comanda</span>
                </button>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
