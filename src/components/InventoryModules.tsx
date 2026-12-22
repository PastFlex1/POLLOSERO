import { Check, ClipboardList, Clock, Download, Package, Pencil, Plus, Search, Tag, Trash2, X } from 'lucide-react';
import { useEffect, useMemo, useState } from 'react';
import {
  CategoryId,
  CategoryItem,
  KardexEntry,
  KardexMovementType,
  Product,
  Promotion,
  PromotionTarget,
} from '../types/pos';
import {
  applyStockAdjustment,
  computeDiscountedPrice,
  formatCurrency,
  formatPromotionBadge,
  formatPromotionWindow,
  getPromotionRemainingLabel,
  getPromotionStatus,
  getPromotionTargets,
  isMultiUnitPromotionType,
  kardexToCsv,
  validateNewProduct,
} from '../utils/posLogic';
import { ProductImageField } from './ProductImageField';
import { CustomDatePicker } from './ui/CustomDatePicker';
import { CustomSelect } from './ui/CustomSelect';
import { TablePagination, usePagination } from './ui/TablePagination';

/* ==================== 1. CATEGORÍAS ==================== */
interface CategoriasViewProps {
  categories: CategoryItem[];
  products: Product[];
  onAddCategory: (cat: { label: string; description: string }) => void;
  onUpdateCategory: (id: string, cat: { label: string; description: string }) => void;
  onToggleCategory: (id: string) => void;
  onDeleteCategory: (id: string) => void;
}

export function CategoriasView({
  categories,
  products,
  onAddCategory,
  onUpdateCategory,
  onToggleCategory,
  onDeleteCategory,
}: CategoriasViewProps) {
  const [label, setLabel] = useState('');
  const [description, setDescription] = useState('');
  const [editingId, setEditingId] = useState<string | null>(null);
  const [editLabel, setEditLabel] = useState('');
  const [editDescription, setEditDescription] = useState('');
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);
  const pagination = usePagination(categories, 10);

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!label.trim()) return;
    onAddCategory({ label: label.trim(), description: description.trim() });
    setLabel('');
    setDescription('');
  };

  const startEdit = (cat: CategoryItem) => {
    setConfirmDeleteId(null);
    setEditingId(cat.id);
    setEditLabel(cat.label);
    setEditDescription(cat.description || '');
  };

  const saveEdit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingId || !editLabel.trim()) return;
    onUpdateCategory(editingId, {
      label: editLabel.trim(),
      description: editDescription.trim(),
    });
    setEditingId(null);
  };

  return (
    <main className="max-w-[1440px] mx-auto px-4 sm:px-6 py-6 space-y-6">
      <div>
        <h1 className="font-display text-2xl font-bold tracking-tight text-[#18181B]">
          Categorías
        </h1>
        <p className="text-sm text-[#6B7280] mt-1">
          Organiza las pestañas visibles en el POS Táctil y clasifica tus productos.
        </p>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        <form
          onSubmit={handleSubmit}
          className="lg:col-span-4 bg-white border border-[#E5E7EB] rounded-2xl p-5 space-y-3.5"
        >
          <h2 className="text-base font-bold text-[#18181B]">Nueva categoría</h2>
          <div>
            <label htmlFor="cat-label" className="block text-xs font-semibold text-[#4B5563] mb-1">
              Nombre *
            </label>
            <input
              id="cat-label"
              type="text"
              required
              value={label}
              onChange={(e) => setLabel(e.target.value)}
              placeholder="Ej. Pollo Broaster"
              className="w-full px-3 py-2 text-sm bg-white border border-[#D1D5DB] rounded-lg"
            />
          </div>
          <div>
            <label htmlFor="cat-desc" className="block text-xs font-semibold text-[#4B5563] mb-1">
              Descripción
            </label>
            <input
              id="cat-desc"
              type="text"
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              placeholder="Ej. Piezas crujientes con papas"
              className="w-full px-3 py-2 text-sm bg-white border border-[#D1D5DB] rounded-lg"
            />
          </div>
          <button
            type="submit"
            className="w-full inline-flex items-center justify-center gap-1.5 py-2.5 px-4 text-sm font-semibold text-white bg-[#F26B21] hover:bg-[#EA580C] rounded-xl cursor-pointer"
          >
            <Plus className="w-4 h-4" />
            <span>Crear categoría</span>
          </button>
        </form>

        <section className="lg:col-span-8 bg-white border border-[#E5E7EB] rounded-2xl overflow-hidden">
          <div className="px-5 py-4 border-b border-[#E5E7EB]">
            <h2 className="text-base font-bold text-[#18181B]">
              Categorías registradas ({categories.length})
            </h2>
          </div>
          <div className="divide-y divide-[#F3F4F6]">
            {pagination.pageItems.map((cat) => {
              const count = products.filter((p) => p.category === cat.id).length;
              const isEditing = editingId === cat.id;
              const isConfirmingDelete = confirmDeleteId === cat.id;
              const canDelete = categories.length > 1;
              const fallbackCategory = categories.find((c) => c.id !== cat.id);

              if (isEditing) {
                return (
                  <form
                    key={cat.id}
                    onSubmit={saveEdit}
                    className="px-4 sm:px-5 py-3.5 bg-[#FFFBF7] space-y-2.5"
                  >
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                      <div>
                        <label
                          htmlFor={`edit-cat-label-${cat.id}`}
                          className="block text-[11px] font-semibold text-[#4B5563] mb-1"
                        >
                          Nombre *
                        </label>
                        <input
                          id={`edit-cat-label-${cat.id}`}
                          type="text"
                          required
                          autoFocus
                          value={editLabel}
                          onChange={(e) => setEditLabel(e.target.value)}
                          className="w-full px-3 py-1.5 text-sm font-semibold bg-white border border-[#FDBA74] rounded-lg focus:outline-none focus:border-[#F26B21]"
                        />
                      </div>
                      <div>
                        <label
                          htmlFor={`edit-cat-desc-${cat.id}`}
                          className="block text-[11px] font-semibold text-[#4B5563] mb-1"
                        >
                          Descripción
                        </label>
                        <input
                          id={`edit-cat-desc-${cat.id}`}
                          type="text"
                          value={editDescription}
                          onChange={(e) => setEditDescription(e.target.value)}
                          placeholder="Sin descripción"
                          className="w-full px-3 py-1.5 text-sm bg-white border border-[#D1D5DB] rounded-lg focus:outline-none focus:border-[#F26B21]"
                        />
                      </div>
                    </div>
                    <div className="flex items-center justify-end gap-2">
                      <button
                        type="button"
                        onClick={() => setEditingId(null)}
                        className="px-3 py-1.5 text-xs font-semibold text-[#4B5563] bg-white border border-[#D1D5DB] hover:bg-[#F3F4F6] rounded-lg cursor-pointer"
                      >
                        Cancelar
                      </button>
                      <button
                        type="submit"
                        className="inline-flex items-center gap-1 px-3.5 py-1.5 text-xs font-bold text-white bg-[#F26B21] hover:bg-[#EA580C] rounded-lg cursor-pointer"
                      >
                        <Check className="w-3.5 h-3.5" />
                        <span>Guardar</span>
                      </button>
                    </div>
                  </form>
                );
              }

              return (
                <div
                  key={cat.id}
                  className="px-4 sm:px-5 py-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-3 hover:bg-[#F9FAFB]"
                >
                  <div className="min-w-0">
                    <p className="text-sm font-bold text-[#18181B]">
                      {cat.label}{' '}
                      <span className="font-mono text-xs font-normal text-[#6B7280]">
                        ({count} prod.)
                      </span>
                    </p>
                    <p className="text-xs text-[#6B7280]">{cat.description || 'Sin descripción'}</p>
                  </div>
                  <div className="flex flex-wrap items-center gap-2 shrink-0">
                    <button
                      type="button"
                      onClick={() => onToggleCategory(cat.id)}
                      className={`px-3 py-1.5 text-xs font-semibold rounded-lg cursor-pointer ${
                        cat.active
                          ? 'bg-[#DCFCE7] text-[#15803D]'
                          : 'bg-[#F3F4F6] text-[#6B7280]'
                      }`}
                    >
                      {cat.active ? 'Activa en POS' : 'Oculta'}
                    </button>

                    <button
                      type="button"
                      onClick={() => startEdit(cat)}
                      aria-label={`Editar categoría ${cat.label}`}
                      className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-semibold text-[#374151] bg-[#F3F4F6] hover:bg-[#E5E7EB] rounded-lg cursor-pointer"
                    >
                      <Pencil className="w-3.5 h-3.5" />
                      <span>Editar</span>
                    </button>

                    {canDelete &&
                      (isConfirmingDelete ? (
                        <div className="flex items-center gap-1.5">
                          <button
                            type="button"
                            onClick={() => {
                              onDeleteCategory(cat.id);
                              setConfirmDeleteId(null);
                            }}
                            title={
                              count > 0 && fallbackCategory
                                ? `Moverá ${count} producto(s) a "${fallbackCategory.label}"`
                                : undefined
                            }
                            className="px-2.5 py-1.5 text-xs font-bold text-white bg-[#B91C1C] hover:bg-[#991B1B] rounded-lg cursor-pointer"
                          >
                            {count > 0 && fallbackCategory
                              ? `Mover ${count} a ${fallbackCategory.label} y borrar`
                              : 'Confirmar'}
                          </button>
                          <button
                            type="button"
                            onClick={() => setConfirmDeleteId(null)}
                            className="px-2 py-1.5 text-xs font-semibold text-[#4B5563] bg-white border border-[#D1D5DB] rounded-lg cursor-pointer"
                          >
                            No
                          </button>
                        </div>
                      ) : (
                        <button
                          type="button"
                          onClick={() => setConfirmDeleteId(cat.id)}
                          aria-label={`Eliminar categoría ${cat.label}`}
                          className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-semibold text-[#B91C1C] bg-[#FEF2F2] hover:bg-[#FEE2E2] rounded-lg cursor-pointer"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                          <span>Eliminar</span>
                        </button>
                      ))}
                  </div>
                </div>
              );
            })}
          </div>
          <TablePagination
            page={pagination.page}
            totalPages={pagination.totalPages}
            totalItems={pagination.totalItems}
            startIndex={pagination.startIndex}
            endIndex={pagination.endIndex}
            onPageChange={pagination.setPage}
            itemLabel="categorías"
          />
        </section>
      </div>
    </main>
  );
}

/* ==================== 2. PROMOCIONES ==================== */
interface PromocionesViewProps {
  promotions: Promotion[];
  products: Product[];
  onAddPromotion: (p: Omit<Promotion, 'id'>) => void;
  onUpdatePromotion: (id: string, p: Omit<Promotion, 'id'>) => void;
  onTogglePromotion: (id: string) => void;
  onDeletePromotion: (id: string) => void;
}

function toLocalDateStr(d: Date): string {
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}

function toLocalTimeStr(d: Date): string {
  return `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`;
}

function combineDateTimeIso(dateStr: string, timeStr: string): string {
  const cleanTime = /^\d{2}:\d{2}$/.test(timeStr) ? timeStr : '00:00';
  const [y, m, d] = dateStr.split('-').map(Number);
  const [hh, mm] = cleanTime.split(':').map(Number);
  return new Date(y, m - 1, d, hh, mm, 0, 0).toISOString();
}

interface DraftTarget {
  productId: string;
  variants: string[]; // empty => todas las variantes
  customDiscount: boolean;
  type: 'porcentaje' | 'monto_fijo';
  value: string;
}

const PROMO_TYPE_OPTIONS: {
  value: Promotion['type'];
  label: string;
  badge: string;
  sublabel: string;
}[] = [
  { value: 'dos_por_uno', label: '2x1 (Lleva 2, paga 1)', badge: '2x1', sublabel: 'El 2do plato sale gratis' },
  { value: 'tres_por_dos', label: '3x2 (Lleva 3, paga 2)', badge: '3x2', sublabel: 'El 3er plato sale gratis' },
  { value: 'segundo_plato', label: 'Descuento en el 2do plato', badge: '2do', sublabel: 'Ej. 50% o $ de descuento en el 2do' },
  { value: 'tercer_plato', label: 'Descuento en el 3er plato', badge: '3ro', sublabel: 'Ej. 50% o $ de descuento en el 3ro' },
  { value: 'porcentaje', label: 'Descuento % directo', badge: '%', sublabel: 'Se descuenta en cada plato elegido' },
  { value: 'monto_fijo', label: 'Descuento $ directo', badge: '$', sublabel: 'Monto fijo menos por plato' },
];

export function PromocionesView({
  promotions,
  products,
  onAddPromotion,
  onUpdatePromotion,
  onTogglePromotion,
  onDeletePromotion,
}: PromocionesViewProps) {
  const [modalOpen, setModalOpen] = useState(false);
  const [editingPromo, setEditingPromo] = useState<Promotion | null>(null);
  const [listSearch, setListSearch] = useState('');
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);

  // Form state
  const [name, setName] = useState('');
  const [code, setCode] = useState('');
  const [type, setType] = useState<Promotion['type']>('dos_por_uno');
  const [discountMode, setDiscountMode] = useState<'porcentaje' | 'monto_fijo'>('porcentaje');
  const [value, setValue] = useState('50');
  const [productSearch, setProductSearch] = useState('');
  const [targets, setTargets] = useState<Record<string, DraftTarget>>({});
  const [hasTimeLimit, setHasTimeLimit] = useState(true);
  const [startDate, setStartDate] = useState(() => toLocalDateStr(new Date()));
  const [startTime, setStartTime] = useState(() => toLocalTimeStr(new Date()));
  const [endDate, setEndDate] = useState(() => toLocalDateStr(new Date()));
  const [endTime, setEndTime] = useState('23:59');
  const [formError, setFormError] = useState('');

  useEffect(() => {
    if (!modalOpen) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setModalOpen(false);
        setEditingPromo(null);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [modalOpen]);

  const applyDurationPreset = (preset: '2h' | '4h' | 'today' | '7d' | '30d') => {
    const start = new Date();
    const end = new Date(start);
    if (preset === '2h') end.setHours(end.getHours() + 2);
    else if (preset === '4h') end.setHours(end.getHours() + 4);
    else if (preset === 'today') end.setHours(23, 59, 0, 0);
    else if (preset === '7d') end.setDate(end.getDate() + 7);
    else if (preset === '30d') end.setDate(end.getDate() + 30);
    setHasTimeLimit(true);
    setStartDate(toLocalDateStr(start));
    setStartTime(toLocalTimeStr(start));
    setEndDate(toLocalDateStr(end));
    setEndTime(toLocalTimeStr(end));
    setFormError('');
  };

  const openCreateModal = () => {
    const now = new Date();
    setEditingPromo(null);
    setName('');
    setCode('');
    setType('dos_por_uno');
    setDiscountMode('porcentaje');
    setValue('50');
    setProductSearch('');
    setTargets({});
    setHasTimeLimit(true);
    setStartDate(toLocalDateStr(now));
    setStartTime(toLocalTimeStr(now));
    setEndDate(toLocalDateStr(now));
    setEndTime('23:59');
    setFormError('');
    setModalOpen(true);
  };

  const openEditModal = (promo: Promotion) => {
    setEditingPromo(promo);
    setName(promo.name);
    setCode(promo.code);
    setType(promo.type);
    setDiscountMode(promo.discountMode ?? 'porcentaje');
    setValue(String(promo.value || 50));
    setProductSearch('');
    const mapped: Record<string, DraftTarget> = {};
    for (const t of getPromotionTargets(promo)) {
      const hasCustom = !isMultiUnitPromotionType(promo.type) && (t.type !== undefined || t.value !== undefined);
      mapped[t.productId] = {
        productId: t.productId,
        variants: t.variants ? [...t.variants] : [],
        customDiscount: hasCustom,
        type: t.type ?? (promo.type === 'monto_fijo' ? 'monto_fijo' : 'porcentaje'),
        value: String(t.value ?? promo.value),
      };
    }
    setTargets(mapped);
    if (promo.startAt || promo.endAt) {
      const s = promo.startAt ? new Date(promo.startAt) : new Date();
      const e = promo.endAt ? new Date(promo.endAt) : new Date();
      setHasTimeLimit(true);
      setStartDate(toLocalDateStr(s));
      setStartTime(toLocalTimeStr(s));
      setEndDate(toLocalDateStr(e));
      setEndTime(toLocalTimeStr(e));
    } else {
      const now = new Date();
      setHasTimeLimit(false);
      setStartDate(toLocalDateStr(now));
      setStartTime(toLocalTimeStr(now));
      setEndDate(toLocalDateStr(now));
      setEndTime('23:59');
    }
    setFormError('');
    setModalOpen(true);
  };

  const toggleProductTarget = (prod: Product) => {
    setFormError('');
    setTargets((prev) => {
      if (prev[prod.id]) {
        const next = { ...prev };
        delete next[prod.id];
        return next;
      }
      return {
        ...prev,
        [prod.id]: {
          productId: prod.id,
          variants: [],
          customDiscount: false,
          type: type === 'monto_fijo' ? 'monto_fijo' : 'porcentaje',
          value,
        },
      };
    });
  };

  const toggleTargetVariant = (prod: Product, variant: string) => {
    setTargets((prev) => {
      const curr = prev[prod.id];
      if (!curr) return prev;
      const allVars = prod.variants ?? [];
      const exists = curr.variants.some((v) => v.toLowerCase() === variant.toLowerCase());
      let nextVars: string[];
      if (curr.variants.length === 0) {
        // Estaba en "Todas": al tocar una variante, activa solo esa (para excluir las demás)
        nextVars = [variant];
      } else if (exists) {
        nextVars = curr.variants.filter((v) => v.toLowerCase() !== variant.toLowerCase());
      } else {
        nextVars = [...curr.variants, variant];
      }
      // Si ya seleccionó todas individualmente, equivale a "Todas" ([])
      if (allVars.length > 0 && nextVars.length >= allVars.length) {
        nextVars = [];
      }
      return { ...prev, [prod.id]: { ...curr, variants: nextVars } };
    });
  };

  const setTargetAllVariants = (prodId: string) => {
    setTargets((prev) => {
      const curr = prev[prodId];
      if (!curr) return prev;
      return { ...prev, [prodId]: { ...curr, variants: [] } };
    });
  };

  const updateTargetDiscount = (
    prodId: string,
    patch: Partial<Pick<DraftTarget, 'customDiscount' | 'type' | 'value'>>
  ) => {
    setTargets((prev) => {
      const curr = prev[prodId];
      if (!curr) return prev;
      return { ...prev, [prodId]: { ...curr, ...patch } };
    });
  };

  const modalFilteredProducts = useMemo(() => {
    const q = productSearch.trim().toLowerCase();
    return products.filter(
      (p) => !q || p.name.toLowerCase().includes(q) || p.sku.toLowerCase().includes(q)
    );
  }, [products, productSearch]);

  const selectedTargetsList = Object.values(targets);
  const parsedValue = parseFloat(value);
  const isTwoForOneOrThreeForTwo = type === 'dos_por_uno' || type === 'tres_por_dos';
  const isNthDishDiscount = type === 'segundo_plato' || type === 'tercer_plato';
  const isDirectDiscount = type === 'porcentaje' || type === 'monto_fijo';

  const filteredPromotions = useMemo(() => {
    const q = listSearch.trim().toLowerCase();
    if (!q) return promotions;
    return promotions.filter((promo) => {
      const tNames = getPromotionTargets(promo)
        .map((t) => products.find((p) => p.id === t.productId)?.name ?? t.productName ?? '')
        .join(' ')
        .toLowerCase();
      return (
        promo.name.toLowerCase().includes(q) ||
        promo.code.toLowerCase().includes(q) ||
        tNames.includes(q)
      );
    });
  }, [promotions, listSearch, products]);

  const promoPagination = usePagination(filteredPromotions, 10, listSearch);

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!name.trim()) {
      setFormError('Ingresa un nombre para la promoción.');
      return;
    }
    if (selectedTargetsList.length === 0) {
      setFormError('Selecciona al menos un plato o variante para la promoción.');
      return;
    }

    const effectiveValue = isTwoForOneOrThreeForTwo ? 100 : parsedValue;
    if (!isTwoForOneOrThreeForTwo) {
      if (!Number.isFinite(effectiveValue) || effectiveValue <= 0) {
        setFormError('Ingresa un descuento mayor a 0.');
        return;
      }
      const usesPct =
        type === 'porcentaje' || (isNthDishDiscount && discountMode === 'porcentaje');
      if (usesPct && effectiveValue > 100) {
        setFormError('El porcentaje de descuento no puede superar el 100%.');
        return;
      }
    }

    const finalTargets: PromotionTarget[] = [];
    for (const dt of selectedTargetsList) {
      const prod = products.find((p) => p.id === dt.productId);
      if (!prod) continue;
      let targetType: 'porcentaje' | 'monto_fijo' | undefined;
      let targetVal: number | undefined;
      if (isDirectDiscount && dt.customDiscount) {
        const v = parseFloat(dt.value);
        if (!Number.isFinite(v) || v <= 0) {
          setFormError(`Ingresa un descuento válido para "${prod.name}".`);
          return;
        }
        if (dt.type === 'porcentaje' && v > 100) {
          setFormError(`El porcentaje para "${prod.name}" no puede superar 100%.`);
          return;
        }
        targetType = dt.type;
        targetVal = Math.round(v * 100) / 100;
      }
      finalTargets.push({
        productId: prod.id,
        productName: prod.name,
        productSku: prod.sku,
        variants: dt.variants.length > 0 ? dt.variants : undefined,
        ...(targetType ? { type: targetType, value: targetVal } : {}),
      });
    }

    let startAt: string | undefined;
    let endAt: string | undefined;
    if (hasTimeLimit) {
      if (!startDate || !endDate) {
        setFormError('Selecciona fecha de inicio y fin para la promoción.');
        return;
      }
      startAt = combineDateTimeIso(startDate, startTime);
      endAt = combineDateTimeIso(endDate, endTime);
      if (new Date(endAt).getTime() <= new Date(startAt).getTime()) {
        setFormError('La fecha y hora de fin debe ser posterior al inicio.');
        return;
      }
    }

    const generatedCode =
      code.trim().toUpperCase() ||
      name
        .trim()
        .normalize('NFD')
        .replace(/[\u0300-\u036f]/g, '')
        .replace(/[^a-zA-Z0-9]+/g, '')
        .toUpperCase()
        .slice(0, 10) ||
      (type === 'dos_por_uno'
        ? '2X1'
        : type === 'tres_por_dos'
        ? '3X2'
        : `PROMO${Math.round(effectiveValue)}`);

    const firstTarget = finalTargets[0];
    const draftPromo: Promotion = {
      id: editingPromo?.id ?? 'preview',
      name: name.trim(),
      code: generatedCode,
      type,
      value: Math.round(effectiveValue * 100) / 100,
      ...(isNthDishDiscount ? { discountMode } : {}),
      scope: 'todo',
      productId: firstTarget?.productId,
      productName: firstTarget?.productName,
      productSku: firstTarget?.productSku,
      targets: finalTargets,
      startAt,
      endAt,
      active: editingPromo?.active ?? true,
      schedule: '',
    };

    const payload: Omit<Promotion, 'id'> = {
      name: draftPromo.name,
      code: draftPromo.code,
      type: draftPromo.type,
      value: draftPromo.value,
      ...(isNthDishDiscount ? { discountMode } : {}),
      scope: draftPromo.scope,
      productId: draftPromo.productId,
      productName: draftPromo.productName,
      productSku: draftPromo.productSku,
      targets: finalTargets,
      startAt,
      endAt,
      active: draftPromo.active,
      schedule: hasTimeLimit ? formatPromotionWindow(draftPromo) : 'Siempre activa',
    };

    setFormError('');
    if (editingPromo) {
      onUpdatePromotion(editingPromo.id, payload);
    } else {
      onAddPromotion(payload);
    }
    setModalOpen(false);
    setEditingPromo(null);
  };

  return (
    <main className="max-w-[1440px] mx-auto px-4 sm:px-6 py-6 space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-3">
        <div>
          <h1 className="font-display text-2xl font-bold tracking-tight text-[#18181B]">
            Promociones
          </h1>
          <p className="text-sm text-[#6B7280] mt-1">
            Elige qué platos y qué variantes llevan descuento y define cuánto tiempo estará activa cada promoción.
          </p>
        </div>

        <button
          type="button"
          onClick={openCreateModal}
          className="inline-flex items-center justify-center gap-1.5 py-2.5 px-4 text-sm font-semibold text-white bg-[#F26B21] hover:bg-[#EA580C] rounded-xl transition-colors cursor-pointer self-start sm:self-auto"
        >
          <Plus className="w-4 h-4" aria-hidden="true" />
          <span>Nueva promoción</span>
        </button>
      </div>

      <section className="bg-white border border-[#E5E7EB] rounded-2xl overflow-hidden">
        <div className="p-4 border-b border-[#E5E7EB] flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <h2 className="text-base font-bold text-[#18181B]">
            Promociones ({filteredPromotions.length})
          </h2>
          <div className="relative w-full sm:w-72">
            <Search className="w-4 h-4 text-[#9CA3AF] absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="search"
              value={listSearch}
              onChange={(e) => setListSearch(e.target.value)}
              placeholder="Buscar promoción, código o plato..."
              className="w-full pl-9 pr-3 py-1.5 text-sm bg-[#F9FAFB] border border-[#E5E7EB] rounded-lg focus:outline-none focus:border-[#F26B21]"
            />
          </div>
        </div>

        {filteredPromotions.length === 0 ? (
          <div className="p-10 text-center text-sm text-[#6B7280]">
            No hay promociones registradas. Usa <strong>+ Nueva promoción</strong> para elegir platos, variantes y tiempo de vigencia.
          </div>
        ) : (
          <>
            <div className="p-4 grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
              {promoPagination.pageItems.map((promo) => {
                const promoTargets = getPromotionTargets(promo);
                const status = getPromotionStatus(promo);
                const remaining = getPromotionRemainingLabel(promo);
                const isConfirming = confirmDeleteId === promo.id;
                const statusBadgeClass =
                  status === 'activa'
                    ? 'bg-[#DCFCE7] text-[#15803D]'
                    : status === 'programada'
                    ? 'bg-[#DBEAFE] text-[#1D4ED8]'
                    : status === 'expirada'
                    ? 'bg-[#FEF3C7] text-[#B45309]'
                    : 'bg-[#F3F4F6] text-[#6B7280]';
                const statusLabel =
                  status === 'activa'
                    ? 'Activa'
                    : status === 'programada'
                    ? 'Programada'
                    : status === 'expirada'
                    ? 'Expirada'
                    : 'Inactiva';

                return (
                  <div
                    key={promo.id}
                    className="bg-[#FAFAFA] border border-[#E5E7EB] rounded-xl p-4 flex flex-col justify-between gap-3.5"
                  >
                    <div className="space-y-2.5">
                      <div className="flex items-center justify-between gap-2">
                        <span className="inline-flex items-center gap-1 font-mono text-xs font-bold text-[#C2410C] bg-[#FFF3EC] px-2.5 py-1 rounded-md">
                          <Tag className="w-3 h-3" />
                          {promo.code}
                        </span>
                        <span className="font-mono text-sm font-bold text-[#15803D] bg-[#DCFCE7] px-2.5 py-0.5 rounded-md">
                          {formatPromotionBadge(promo)}
                        </span>
                      </div>

                      <p className="text-base font-bold text-[#18181B]">{promo.name}</p>

                      {promoTargets.length > 0 && (
                        <div className="space-y-1.5">
                          {promoTargets.map((t) => {
                            const prod = products.find((p) => p.id === t.productId);
                            const directType = t.type ?? (promo.type === 'monto_fijo' ? 'monto_fijo' : 'porcentaje');
                            const directVal = t.value ?? promo.value;
                            const isMulti = isMultiUnitPromotionType(promo.type);
                            const discounted =
                              prod && !isMulti
                                ? computeDiscountedPrice(prod.price, directType, directVal)
                                : null;
                            const nthPrice =
                              prod && (promo.type === 'segundo_plato' || promo.type === 'tercer_plato')
                                ? computeDiscountedPrice(
                                    prod.price,
                                    promo.discountMode ?? 'porcentaje',
                                    promo.value
                                  )
                                : null;

                            return (
                              <div
                                key={`${promo.id}-${t.productId}`}
                                className="rounded-lg bg-white border border-[#E5E7EB] px-2.5 py-1.5 text-xs space-y-1"
                              >
                                <div className="flex items-center justify-between gap-2">
                                  <span className="inline-flex items-center gap-1.5 font-semibold text-[#18181B] truncate">
                                    <Package className="w-3.5 h-3.5 text-[#EA580C] shrink-0" />
                                    <span className="truncate">
                                      {prod?.name ?? t.productName ?? 'Producto'}
                                    </span>
                                  </span>
                                  {prod && !isMulti && discounted !== null && (
                                    <span className="font-mono shrink-0">
                                      <span className="line-through text-[#9CA3AF] mr-1">
                                        {formatCurrency(prod.price)}
                                      </span>
                                      <strong className="text-[#15803D]">
                                        {formatCurrency(discounted)}
                                      </strong>
                                    </span>
                                  )}
                                  {prod && promo.type === 'dos_por_uno' && (
                                    <span className="font-mono shrink-0 text-[#15803D] font-bold">
                                      2 × {formatCurrency(prod.price)}
                                    </span>
                                  )}
                                  {prod && promo.type === 'tres_por_dos' && (
                                    <span className="font-mono shrink-0 text-[#15803D] font-bold">
                                      3 × {formatCurrency(prod.price * 2)}
                                    </span>
                                  )}
                                  {prod && nthPrice !== null && (
                                    <span className="font-mono shrink-0 text-[#15803D] font-bold">
                                      {promo.type === 'segundo_plato' ? '2do: ' : '3ro: '}
                                      {formatCurrency(nthPrice)}
                                    </span>
                                  )}
                                </div>
                                <div className="flex flex-wrap items-center gap-1 text-[11px] text-[#6B7280]">
                                  <span>
                                    {t.variants && t.variants.length > 0
                                      ? `Solo variantes: ${t.variants.join(', ')}`
                                      : 'Todas las variantes'}
                                  </span>
                                  {!isMulti && (t.type !== undefined || t.value !== undefined) && (
                                    <span className="px-1.5 py-0.5 rounded bg-[#FFF3EC] text-[#C2410C] font-mono font-semibold">
                                      {formatPromotionBadge(promo, { type: directType, value: directVal })}
                                    </span>
                                  )}
                                </div>
                              </div>
                            );
                          })}
                        </div>
                      )}

                      <p className="text-xs text-[#6B7280] flex items-center gap-1.5">
                        <Clock className="w-3.5 h-3.5 shrink-0 text-[#9CA3AF]" />
                        <span>{formatPromotionWindow(promo)}</span>
                      </p>
                    </div>

                    <div className="flex items-center justify-between gap-2 pt-3 border-t border-[#E5E7EB]">
                      <div className="flex items-center gap-2 min-w-0">
                        <button
                          type="button"
                          onClick={() => onTogglePromotion(promo.id)}
                          className={`px-2.5 py-1 text-xs font-semibold rounded-lg cursor-pointer ${statusBadgeClass}`}
                        >
                          {statusLabel}
                        </button>
                        {remaining && (
                          <span className="text-[11px] font-medium text-[#6B7280] truncate">
                            {remaining}
                          </span>
                        )}
                      </div>

                      <div className="flex items-center gap-1 shrink-0">
                        <button
                          type="button"
                          onClick={() => openEditModal(promo)}
                          aria-label={`Editar promoción ${promo.name}`}
                          className="p-1.5 text-[#57534E] hover:text-[#18181B] hover:bg-[#F1EFEA] rounded-lg cursor-pointer"
                        >
                          <Pencil className="w-3.5 h-3.5" />
                        </button>
                        {isConfirming ? (
                          <>
                            <button
                              type="button"
                              onClick={() => {
                                onDeletePromotion(promo.id);
                                setConfirmDeleteId(null);
                              }}
                              className="px-2 py-1 text-[11px] font-semibold text-white bg-[#B91C1C] rounded-md cursor-pointer"
                            >
                              Sí
                            </button>
                            <button
                              type="button"
                              onClick={() => setConfirmDeleteId(null)}
                              className="px-2 py-1 text-[11px] font-semibold text-[#57534E] bg-[#F1EFEA] rounded-md cursor-pointer"
                            >
                              No
                            </button>
                          </>
                        ) : (
                          <button
                            type="button"
                            onClick={() => setConfirmDeleteId(promo.id)}
                            aria-label={`Eliminar promoción ${promo.name}`}
                            className="p-1.5 text-[#9CA3AF] hover:text-[#B91C1C] rounded-lg cursor-pointer"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        )}
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>

            <TablePagination
              page={promoPagination.page}
              totalPages={promoPagination.totalPages}
              totalItems={promoPagination.totalItems}
              startIndex={promoPagination.startIndex}
              endIndex={promoPagination.endIndex}
              onPageChange={promoPagination.setPage}
              itemLabel="promociones"
            />
          </>
        )}
      </section>

      {/* Modal: Crear / Editar Promoción */}
      {modalOpen && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="promo-modal-title"
          className="fixed inset-0 z-50 bg-[#18181B]/50 flex items-center justify-center p-3 sm:p-4"
        >
          <div className="bg-white border border-[#E5E7EB] rounded-2xl w-full max-w-2xl max-h-[94dvh] flex flex-col overflow-hidden shadow-xl">
            <div className="px-5 py-3.5 border-b border-[#E5E7EB] flex items-center justify-between gap-3 shrink-0">
              <div>
                <h2 id="promo-modal-title" className="text-base font-bold text-[#18181B]">
                  {editingPromo ? `Editar promoción: ${editingPromo.name}` : 'Nueva promoción'}
                </h2>
                <p className="text-xs text-[#6B7280]">
                  Escoge los platos y variantes que llevan descuento y el tiempo de vigencia.
                </p>
              </div>
              <button
                type="button"
                onClick={() => {
                  setModalOpen(false);
                  setEditingPromo(null);
                }}
                aria-label="Cerrar formulario de promoción"
                className="p-1.5 text-[#57534E] hover:text-[#18181B] rounded-lg hover:bg-[#F1EFEA] cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <form onSubmit={handleSubmit} noValidate className="p-4 sm:p-5 space-y-4 overflow-y-auto">
              <div className="grid grid-cols-1 sm:grid-cols-12 gap-3">
                <div className="sm:col-span-6">
                  <label htmlFor="promo-name" className="block text-xs font-semibold text-[#4B5563] mb-1">
                    Nombre de la promoción *
                  </label>
                  <input
                    id="promo-name"
                    type="text"
                    value={name}
                    onChange={(e) => {
                      setName(e.target.value);
                      setFormError('');
                    }}
                    placeholder="Ej. Martes 2x1 / 50% en 2do plato"
                    className="w-full px-3 py-2 text-sm bg-white border border-[#D1D5DB] rounded-lg focus:outline-none focus:border-[#F26B21]"
                  />
                </div>
                <div className="sm:col-span-4">
                  <label htmlFor="promo-type" className="block text-xs font-semibold text-[#4B5563] mb-1">
                    Tipo de promoción *
                  </label>
                  <CustomSelect
                    id="promo-type"
                    value={type}
                    onChange={(val) => {
                      const nextType = val as Promotion['type'];
                      setType(nextType);
                      setFormError('');
                    }}
                    options={PROMO_TYPE_OPTIONS}
                  />
                </div>
                <div className="sm:col-span-2">
                  <label htmlFor="promo-code" className="block text-xs font-semibold text-[#4B5563] mb-1">
                    Código
                  </label>
                  <input
                    id="promo-code"
                    type="text"
                    value={code}
                    onChange={(e) => setCode(e.target.value)}
                    placeholder="Auto"
                    className="w-full px-3 py-2 text-sm font-mono uppercase bg-white border border-[#D1D5DB] rounded-lg focus:outline-none focus:border-[#F26B21]"
                  />
                </div>
              </div>

              {!isTwoForOneOrThreeForTwo ? (
                <div className="grid grid-cols-1 sm:grid-cols-12 gap-3 items-end rounded-xl bg-[#FFF7ED] border border-[#FED7AA] p-3">
                  {isNthDishDiscount && (
                    <div className="sm:col-span-5">
                      <label htmlFor="promo-nth-mode" className="block text-xs font-semibold text-[#9A3412] mb-1">
                        {type === 'segundo_plato' ? 'Descuento en el 2do plato' : 'Descuento en el 3er plato'}
                      </label>
                      <CustomSelect
                        id="promo-nth-mode"
                        value={discountMode}
                        onChange={(val) => setDiscountMode(val as 'porcentaje' | 'monto_fijo')}
                        options={[
                          { value: 'porcentaje', label: 'Porcentaje (%)', badge: '%' },
                          { value: 'monto_fijo', label: 'Monto fijo ($)', badge: '$' },
                        ]}
                      />
                    </div>
                  )}
                  <div className={isNthDishDiscount ? 'sm:col-span-4' : 'sm:col-span-4'}>
                    <label htmlFor="promo-val" className="block text-xs font-semibold text-[#9A3412] mb-1">
                      Valor ({type === 'monto_fijo' || (isNthDishDiscount && discountMode === 'monto_fijo') ? '$' : '%'}) *
                    </label>
                    <input
                      id="promo-val"
                      type="number"
                      step={type === 'monto_fijo' || (isNthDishDiscount && discountMode === 'monto_fijo') ? '0.01' : '1'}
                      min="0.01"
                      value={value}
                      onChange={(e) => {
                        setValue(e.target.value);
                        setFormError('');
                      }}
                      className="w-full px-3 py-2 text-sm font-mono bg-white border border-[#FED7AA] rounded-lg focus:outline-none focus:border-[#F26B21]"
                    />
                  </div>
                  <p className={`${isNthDishDiscount ? 'sm:col-span-3' : 'sm:col-span-8'} text-xs text-[#9A3412]`}>
                    {type === 'segundo_plato'
                      ? 'El 1er plato se cobra normal y el 2do recibe este descuento.'
                      : type === 'tercer_plato'
                      ? 'Los 2 primeros se cobran normal y el 3ro recibe este descuento.'
                      : 'Se aplica automáticamente a cada plato seleccionado.'}
                  </p>
                </div>
              ) : (
                <div className="rounded-xl bg-[#F0FDF4] border border-[#BBF7D0] px-3.5 py-2.5 text-xs text-[#15803D] font-medium">
                  {type === 'dos_por_uno'
                    ? '2x1 automático: cuando el cliente lleve 2 platos incluidos (iguales o combinados), el 2do sale gratis ($0,00).'
                    : '3x2 automático: cuando el cliente lleve 3 platos incluidos (iguales o combinados), el 3er plato sale gratis ($0,00).'}
                </div>
              )}

              {/* Platos y variantes */}
              <div className="space-y-2.5 rounded-xl border border-[#E5E7EB] bg-[#F9FAFB] p-3.5">
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                  <span className="text-xs font-semibold text-[#374151]">
                    Platos y variantes incluidos ({selectedTargetsList.length} seleccionados) *
                  </span>
                  <div className="relative w-full sm:w-60">
                    <Search className="w-3.5 h-3.5 text-[#9CA3AF] absolute left-2.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                    <input
                      type="search"
                      value={productSearch}
                      onChange={(e) => setProductSearch(e.target.value)}
                      placeholder="Buscar plato o SKU..."
                      className="w-full pl-8 pr-2.5 py-1 text-xs bg-white border border-[#D1D5DB] rounded-lg focus:outline-none focus:border-[#F26B21]"
                    />
                  </div>
                </div>

                <div className="max-h-60 overflow-y-auto space-y-2 pr-1">
                  {modalFilteredProducts.map((prod) => {
                    const selected = targets[prod.id];
                    const isChecked = Boolean(selected);
                    const prodVars = prod.variants ?? [];
                    const effType = selected?.customDiscount ? selected.type : (type === 'monto_fijo' ? 'monto_fijo' : 'porcentaje');
                    const effVal = selected?.customDiscount ? parseFloat(selected.value) : parsedValue;
                    const previewPrice =
                      Number.isFinite(effVal) && effVal > 0
                        ? computeDiscountedPrice(prod.price, effType, effVal)
                        : prod.price;
                    const nthAfterPrice =
                      isNthDishDiscount && Number.isFinite(parsedValue) && parsedValue > 0
                        ? computeDiscountedPrice(prod.price, discountMode, parsedValue)
                        : prod.price;

                    return (
                      <div
                        key={prod.id}
                        className={`rounded-xl border p-2.5 transition-colors ${
                          isChecked
                            ? 'bg-white border-[#F26B21] shadow-2xs'
                            : 'bg-white/70 border-[#E5E7EB] hover:border-[#D1D5DB]'
                        }`}
                      >
                        <div className="flex items-center justify-between gap-2">
                          <button
                            type="button"
                            onClick={() => toggleProductTarget(prod)}
                            className="flex items-center gap-2.5 min-w-0 flex-1 text-left cursor-pointer"
                          >
                            <span
                              className={`w-4 h-4 rounded flex items-center justify-center border shrink-0 ${
                                isChecked
                                  ? 'bg-[#F26B21] border-[#F26B21] text-white'
                                  : 'bg-white border-[#D1D5DB]'
                              }`}
                            >
                              {isChecked && <Check className="w-3 h-3" />}
                            </span>
                            <span className="font-mono text-[11px] font-semibold text-[#6B7280] bg-[#F3F4F6] px-1.5 py-0.5 rounded shrink-0">
                              #{prod.sku}
                            </span>
                            <span className="text-xs sm:text-sm font-semibold text-[#18181B] truncate">
                              {prod.name}
                            </span>
                          </button>

                          <div className="font-mono text-xs shrink-0">
                            {isChecked ? (
                              type === 'dos_por_uno' ? (
                                <span className="text-[#15803D] font-bold">
                                  2 × {formatCurrency(prod.price)} (2do gratis)
                                </span>
                              ) : type === 'tres_por_dos' ? (
                                <span className="text-[#15803D] font-bold">
                                  3 × {formatCurrency(prod.price * 2)} (3ro gratis)
                                </span>
                              ) : isNthDishDiscount ? (
                                <span className="text-[#15803D] font-bold">
                                  {type === 'segundo_plato' ? '2do: ' : '3ro: '}
                                  {formatCurrency(nthAfterPrice)}
                                </span>
                              ) : (
                                <>
                                  <span className="line-through text-[#9CA3AF] mr-1.5">
                                    {formatCurrency(prod.price)}
                                  </span>
                                  <strong className="text-[#15803D]">
                                    {formatCurrency(previewPrice)}
                                  </strong>
                                </>
                              )
                            ) : (
                              <span className="text-[#6B7280]">
                                {formatCurrency(prod.price)}
                              </span>
                            )}
                          </div>
                        </div>

                        {isChecked && (prodVars.length > 0 || isDirectDiscount) && (
                          <div className="mt-2.5 pt-2 border-t border-[#F3F4F6] pl-6 space-y-2">
                            {prodVars.length > 0 && (
                              <div className="flex flex-wrap items-center gap-1.5">
                                <span className="text-[11px] font-semibold text-[#6B7280] mr-1">
                                  Variantes:
                                </span>
                                <button
                                  type="button"
                                  onClick={() => setTargetAllVariants(prod.id)}
                                  className={`px-2 py-0.5 text-[11px] font-semibold rounded-md border cursor-pointer ${
                                    selected.variants.length === 0
                                      ? 'bg-[#FFF3EC] border-[#F26B21] text-[#C2410C]'
                                      : 'bg-white border-[#D1D5DB] text-[#6B7280]'
                                  }`}
                                >
                                  Todas
                                </button>
                                {prodVars.map((variant) => {
                                  const varActive =
                                    selected.variants.length > 0 &&
                                    selected.variants.some(
                                      (v) => v.toLowerCase() === variant.toLowerCase()
                                    );
                                  return (
                                    <button
                                      key={variant}
                                      type="button"
                                      onClick={() => toggleTargetVariant(prod, variant)}
                                      className={`px-2 py-0.5 text-[11px] font-semibold rounded-md border cursor-pointer ${
                                        varActive
                                          ? 'bg-[#FFF3EC] border-[#F26B21] text-[#C2410C]'
                                          : 'bg-white border-[#D1D5DB] text-[#57534E] hover:border-[#A8A29E]'
                                      }`}
                                    >
                                      {varActive ? '✓ ' : '+ '}
                                      {variant}
                                    </button>
                                  );
                                })}
                              </div>
                            )}

                            {isDirectDiscount && (
                              <div className="flex flex-wrap items-center gap-2">
                                <label className="inline-flex items-center gap-1.5 text-[11px] font-medium text-[#4B5563] cursor-pointer">
                                  <input
                                    type="checkbox"
                                    checked={selected.customDiscount}
                                    onChange={(e) =>
                                      updateTargetDiscount(prod.id, {
                                        customDiscount: e.target.checked,
                                        type: selected.type,
                                        value: selected.value || value,
                                      })
                                    }
                                    className="rounded border-[#D1D5DB] text-[#F26B21]"
                                  />
                                  <span>Descuento distinto para este plato</span>
                                </label>
                                {selected.customDiscount && (
                                  <div className="inline-flex items-center gap-1.5">
                                    <select
                                      aria-label={`Tipo de descuento para ${prod.name}`}
                                      value={selected.type}
                                      onChange={(e) =>
                                        updateTargetDiscount(prod.id, {
                                          type: e.target.value as 'porcentaje' | 'monto_fijo',
                                        })
                                      }
                                      className="px-2 py-0.5 text-xs bg-white border border-[#D1D5DB] rounded-md"
                                    >
                                      <option value="porcentaje">%</option>
                                      <option value="monto_fijo">$</option>
                                    </select>
                                    <input
                                      type="number"
                                      aria-label={`Valor de descuento para ${prod.name}`}
                                      step={selected.type === 'porcentaje' ? '1' : '0.01'}
                                      min="0.01"
                                      value={selected.value}
                                      onChange={(e) =>
                                        updateTargetDiscount(prod.id, { value: e.target.value })
                                      }
                                      className="w-20 px-2 py-0.5 text-xs font-mono bg-white border border-[#D1D5DB] rounded-md"
                                    />
                                  </div>
                                )}
                              </div>
                            )}
                          </div>
                        )}
                      </div>
                    );
                  })}
                </div>
              </div>

              {/* Tiempo activa */}
              <div className="space-y-2.5 rounded-xl border border-[#E5E7EB] bg-[#F9FAFB] p-3.5">
                <div className="flex items-center justify-between gap-2">
                  <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#374151]">
                    <Clock className="w-3.5 h-3.5 text-[#EA580C]" />
                    Tiempo que estará activa
                  </span>
                  <label className="inline-flex items-center gap-1.5 text-[11px] font-medium text-[#4B5563] cursor-pointer">
                    <input
                      type="checkbox"
                      checked={!hasTimeLimit}
                      onChange={(e) => {
                        setHasTimeLimit(!e.target.checked);
                        setFormError('');
                      }}
                      className="rounded border-[#D1D5DB] text-[#F26B21]"
                    />
                    <span>Sin vencimiento</span>
                  </label>
                </div>

                {hasTimeLimit && (
                  <>
                    <div className="flex flex-wrap gap-1.5">
                      {(
                        [
                          ['2h', '2 horas'],
                          ['4h', '4 horas'],
                          ['today', 'Solo hoy'],
                          ['7d', '7 días'],
                          ['30d', '30 días'],
                        ] as const
                      ).map(([preset, label]) => (
                        <button
                          key={preset}
                          type="button"
                          onClick={() => applyDurationPreset(preset)}
                          className="px-2.5 py-1 text-[11px] font-semibold rounded-md bg-white border border-[#E5E7EB] text-[#4B5563] hover:border-[#F26B21] hover:text-[#C2410C] cursor-pointer"
                        >
                          {label}
                        </button>
                      ))}
                    </div>

                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                      <div className="space-y-1">
                        <span className="block text-[11px] font-semibold text-[#6B7280]">
                          Inicio
                        </span>
                        <CustomDatePicker
                          ariaLabel="Fecha de inicio de promoción"
                          value={startDate}
                          onChange={setStartDate}
                        />
                        <input
                          type="time"
                          aria-label="Hora de inicio de promoción"
                          value={startTime}
                          onChange={(e) => setStartTime(e.target.value)}
                          className="w-full px-2.5 py-1.5 text-xs font-mono bg-white border border-[#D1D5DB] rounded-lg"
                        />
                      </div>
                      <div className="space-y-1">
                        <span className="block text-[11px] font-semibold text-[#6B7280]">
                          Fin
                        </span>
                        <CustomDatePicker
                          ariaLabel="Fecha de fin de promoción"
                          value={endDate}
                          onChange={setEndDate}
                        />
                        <input
                          type="time"
                          aria-label="Hora de fin de promoción"
                          value={endTime}
                          onChange={(e) => setEndTime(e.target.value)}
                          className="w-full px-2.5 py-1.5 text-xs font-mono bg-white border border-[#D1D5DB] rounded-lg"
                        />
                      </div>
                    </div>
                  </>
                )}
              </div>

              {formError && (
                <p role="alert" className="text-xs font-medium text-[#B91C1C] bg-[#FEF2F2] border border-[#FECACA] rounded-lg px-3 py-2">
                  {formError}
                </p>
              )}

              <div className="pt-2 flex items-center justify-end gap-2.5 border-t border-[#E5E7EB]">
                <button
                  type="button"
                  onClick={() => {
                    setModalOpen(false);
                    setEditingPromo(null);
                  }}
                  className="px-4 py-2 text-xs sm:text-sm font-semibold text-[#57534E] bg-[#F1EFEA] hover:bg-[#E7E4DC] rounded-lg cursor-pointer"
                >
                  Cancelar
                </button>
                <button
                  type="submit"
                  className="px-5 py-2 text-xs sm:text-sm font-semibold text-white bg-[#F26B21] hover:bg-[#EA580C] rounded-lg cursor-pointer"
                >
                  {editingPromo ? 'Guardar cambios' : 'Crear promoción'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </main>
  );
}

/* ==================== 3. AJUSTE DE STOCK ==================== */
interface StockAdjustmentDraftItem {
  productId: string;
  productName: string;
  sku: string;
  currentStock: number;
  quantity: number;
}

interface AjusteStockViewProps {
  products: Product[];
  categories: CategoryItem[];
  onAdjustStock: (input: {
    mode: 'entrada' | 'salida' | 'merma' | 'conteo';
    reason: string;
    items: { productId: string; quantity: number }[];
  }) => void;
  onAddProduct: (
    product: Omit<Product, 'id' | 'sku' | 'available'> & { available?: boolean }
  ) => Product;
}

const ADJUSTMENT_MODE_LABELS: Record<'entrada' | 'salida' | 'merma' | 'conteo', string> = {
  entrada: 'Entrada (+)',
  salida: 'Salida (-)',
  merma: 'Merma / Desperdicio (-)',
  conteo: 'Conteo físico (=)',
};

export function AjusteStockView({
  products,
  categories,
  onAdjustStock,
  onAddProduct,
}: AjusteStockViewProps) {
  const [productId, setProductId] = useState(products[0]?.id ?? '');
  const [mode, setMode] = useState<'entrada' | 'salida' | 'merma' | 'conteo'>('entrada');
  const [lineQty, setLineQty] = useState('5');
  const [reason, setReason] = useState('');
  const [items, setItems] = useState<StockAdjustmentDraftItem[]>([]);
  const [formError, setFormError] = useState('');

  // Modal de nuevo producto
  const [newProductOpen, setNewProductOpen] = useState(false);
  const [newName, setNewName] = useState('');
  const [newDescription, setNewDescription] = useState('');
  const [newCategory, setNewCategory] = useState<CategoryId>(categories[0]?.id ?? 'pollos');
  const [newPrice, setNewPrice] = useState('');
  const [newCost, setNewCost] = useState('');
  const [newStock, setNewStock] = useState('20');
  const [newMinStock, setNewMinStock] = useState('6');
  const [newAvailable, setNewAvailable] = useState(true);
  const [newHideInPos, setNewHideInPos] = useState(false);
  const [newImageUrl, setNewImageUrl] = useState('');
  const [newProductErrors, setNewProductErrors] = useState<string[]>([]);

  useEffect(() => {
    if (!newProductOpen) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setNewProductOpen(false);
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [newProductOpen]);

  const effectiveProductId =
    products.some((p) => p.id === productId) ? productId : products[0]?.id ?? '';

  const handleAddLine = () => {
    const prod = products.find((p) => p.id === effectiveProductId);
    const qty = parseFloat(lineQty);
    if (!prod || !Number.isFinite(qty) || qty < 0 || (mode !== 'conteo' && qty === 0)) {
      setFormError(
        mode === 'conteo'
          ? 'Selecciona un producto y una cantidad válida (0 o mayor).'
          : 'Selecciona un producto y una cantidad mayor a 0.'
      );
      return;
    }
    setFormError('');
    setItems((prev) => {
      const existingIdx = prev.findIndex((x) => x.productId === prod.id);
      if (existingIdx >= 0) {
        return prev.map((x, idx) =>
          idx === existingIdx
            ? {
                ...x,
                currentStock: prod.stock,
                quantity: mode === 'conteo' ? qty : x.quantity + qty,
              }
            : x
        );
      }
      return [
        ...prev,
        {
          productId: prod.id,
          productName: prod.name,
          sku: prod.sku,
          currentStock: prod.stock,
          quantity: qty,
        },
      ];
    });
  };

  const handleLineQtyChange = (idx: number, raw: string) => {
    const val = parseFloat(raw);
    const safe = Number.isFinite(val) && val >= 0 ? val : 0;
    setItems((prev) =>
      prev.map((it, i) => (i === idx ? { ...it, quantity: safe } : it))
    );
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (items.length === 0) {
      setFormError('Agrega al menos un producto al detalle del ajuste.');
      return;
    }
    if (items.some((it) => !Number.isFinite(it.quantity) || it.quantity < 0 || (mode !== 'conteo' && it.quantity === 0))) {
      setFormError('Verifica que todas las cantidades sean válidas.');
      return;
    }
    setFormError('');
    onAdjustStock({
      mode,
      reason: reason.trim() || `Ajuste manual (${mode})`,
      items: items.map((it) => ({ productId: it.productId, quantity: it.quantity })),
    });
    setItems([]);
    setReason('');
  };

  const openNewProductModal = () => {
    setNewName('');
    setNewDescription('');
    setNewCategory(categories[0]?.id ?? 'pollos');
    setNewPrice('');
    setNewCost('');
    setNewStock('20');
    setNewMinStock('6');
    setNewAvailable(true);
    setNewHideInPos(false);
    setNewImageUrl('');
    setNewProductErrors([]);
    setNewProductOpen(true);
  };

  const handleCreateProduct = (e: React.FormEvent) => {
    e.preventDefault();
    const parsedPrice =
      newHideInPos && newPrice.trim() === '' ? 0 : parseFloat(newPrice);
    const parsedCost = parseFloat(newCost);
    const parsedStock = parseFloat(newStock);
    const parsedMinStock = parseFloat(newMinStock);

    const validation = validateNewProduct({
      name: newName,
      description: newDescription,
      category: newCategory,
      price: parsedPrice,
      chickenUnits: 0,
      allowZeroPrice: newHideInPos,
    });
    const extraErrors = [...validation.errors];
    if (!Number.isFinite(parsedStock) || parsedStock < 0) {
      extraErrors.push('El stock inicial debe ser 0 o mayor.');
    }
    if (!Number.isFinite(parsedMinStock) || parsedMinStock < 0) {
      extraErrors.push('El stock mínimo debe ser 0 o mayor.');
    }
    if (extraErrors.length > 0) {
      setNewProductErrors(extraErrors);
      return;
    }

    const cleanPrice = Math.round(parsedPrice * 100) / 100;
    const cleanCost =
      Number.isFinite(parsedCost) && parsedCost >= 0
        ? Math.round(parsedCost * 100) / 100
        : Math.round(cleanPrice * 0.45 * 100) / 100;
    const created = onAddProduct({
      name: newName.trim(),
      description: newDescription.trim(),
      category: newCategory,
      price: cleanPrice,
      cost: cleanCost,
      stock: Math.round(parsedStock * 1000) / 1000,
      minStock: Math.round(parsedMinStock * 1000) / 1000,
      chickenUnits: 0,
      available: newHideInPos ? true : newAvailable,
      hideInPos: newHideInPos ? true : undefined,
      imageUrl: newImageUrl.trim() || undefined,
      supportsCutNotes: newCategory === 'pollos' || newCategory === 'combos',
      visualVariant:
        newCategory === 'bebidas'
          ? 'horchata'
          : newCategory === 'guarniciones'
          ? 'rice'
          : newCategory === 'extras'
          ? 'salsa'
          : 'quarter_chicken',
    });
    setProductId(created.id);
    setNewProductOpen(false);
  };

  const totalUnits = items.reduce((sum, it) => sum + it.quantity, 0);

  return (
    <main className="max-w-[1440px] mx-auto px-4 sm:px-6 py-6 space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-3">
        <div>
          <h1 className="font-display text-2xl font-bold tracking-tight text-[#18181B]">
            Ajuste de stock
          </h1>
          <p className="text-sm text-[#6B7280] mt-1">
            Registra entradas manuales, mermas de cocina o conteos físicos con respaldo directo en el Kardex.
          </p>
        </div>

        <button
          type="button"
          onClick={openNewProductModal}
          className="inline-flex items-center justify-center gap-1.5 py-2.5 px-4 text-sm font-semibold text-white bg-[#F26B21] hover:bg-[#EA580C] rounded-xl transition-colors cursor-pointer self-start sm:self-auto"
        >
          <Plus className="w-4 h-4" aria-hidden="true" />
          <span>Nuevo producto</span>
        </button>
      </div>

      <form onSubmit={handleSubmit} className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        <div className="lg:col-span-8 space-y-5">
          {/* Header fields */}
          <section className="bg-white border border-[#E5E7EB] rounded-2xl p-5 grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label htmlFor="adj-mode" className="block text-xs font-semibold text-[#4B5563] mb-1">
                Tipo de ajuste *
              </label>
              <CustomSelect
                id="adj-mode"
                value={mode}
                onChange={(val) =>
                  setMode(val as 'entrada' | 'salida' | 'merma' | 'conteo')
                }
                options={[
                  { value: 'entrada', label: 'Entrada', badge: '+' },
                  { value: 'salida', label: 'Salida', badge: '-' },
                  { value: 'merma', label: 'Merma / Desperdicio', badge: '-' },
                  { value: 'conteo', label: 'Conteo físico', badge: '=' },
                ]}
              />
            </div>
            <div>
              <label htmlFor="adj-reason" className="block text-xs font-semibold text-[#4B5563] mb-1">
                Motivo / Justificación
              </label>
              <input
                id="adj-reason"
                type="text"
                value={reason}
                onChange={(e) => setReason(e.target.value)}
                placeholder="Ej. Conteo cierre de jornada"
                className="w-full px-3 py-2 text-sm bg-white border border-[#D1D5DB] rounded-xl focus:outline-none focus:border-[#F26B21]"
              />
            </div>
          </section>

          {/* Add items */}
          <section className="bg-white border border-[#E5E7EB] rounded-2xl p-5 space-y-4">
            <h2 className="text-base font-bold text-[#18181B]">Detalle de artículos</h2>
            <div className="grid grid-cols-1 sm:grid-cols-12 gap-2.5 items-end">
              <div className="sm:col-span-7">
                <label htmlFor="adj-prod" className="block text-xs font-semibold text-[#4B5563] mb-1">
                  Producto / Insumo
                </label>
                <div className="flex items-center gap-1.5">
                  <div className="flex-1 min-w-0">
                    <CustomSelect
                      id="adj-prod"
                      searchable
                      searchPlaceholder="Buscar por SKU o producto..."
                      value={effectiveProductId}
                      onChange={setProductId}
                      options={products.map((p) => ({
                        value: p.id,
                        label: p.name,
                        badge: `#${p.sku}`,
                        sublabel: `Stock actual: ${p.stock} · Mínimo: ${p.minStock}`,
                      }))}
                    />
                  </div>
                  <button
                    type="button"
                    onClick={openNewProductModal}
                    title="Crear nuevo producto"
                    aria-label="Crear nuevo producto"
                    className="inline-flex items-center gap-1 px-3 py-2 text-xs font-semibold text-[#C2410C] bg-[#FFF3EC] hover:bg-[#FFEDD5] border border-[#FED7AA] rounded-xl transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                  >
                    <Plus className="w-3.5 h-3.5" aria-hidden="true" />
                    <span>Nuevo</span>
                  </button>
                </div>
              </div>
              <div className="sm:col-span-3">
                <label htmlFor="adj-qty" className="block text-xs font-semibold text-[#4B5563] mb-1">
                  Cantidad
                </label>
                <input
                  id="adj-qty"
                  type="number"
                  step="any"
                  min="0"
                  value={lineQty}
                  onChange={(e) => setLineQty(e.target.value)}
                  className="w-full px-3 py-2 text-sm font-mono bg-white border border-[#D1D5DB] rounded-lg"
                />
              </div>
              <div className="sm:col-span-2">
                <button
                  type="button"
                  onClick={handleAddLine}
                  className="w-full py-2 px-3 text-xs font-semibold text-white bg-[#1C1917] hover:bg-[#292524] rounded-lg cursor-pointer"
                >
                  + Añadir
                </button>
              </div>
            </div>

            {items.length === 0 ? (
              <p className="text-xs text-[#6B7280] py-6 text-center bg-[#F9FAFB] rounded-xl border border-dashed border-[#D1D5DB]">
                Agrega uno o más productos para ajustar su inventario.
              </p>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-left border-collapse text-xs">
                  <thead>
                    <tr className="border-b border-[#E5E7EB] text-[#6B7280]">
                      <th className="py-2 pr-3">Producto</th>
                      <th className="py-2 px-3 text-right">Stock actual</th>
                      <th className="py-2 px-3 text-right">Cant. ajuste</th>
                      <th className="py-2 px-3 text-right">Nuevo stock</th>
                      <th className="py-2 pl-3 text-right"></th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#F3F4F6]">
                    {items.map((item, idx) => {
                      const liveProd = products.find((p) => p.id === item.productId);
                      const baseStock = liveProd?.stock ?? item.currentStock;
                      const res = applyStockAdjustment(baseStock, mode, item.quantity);
                      return (
                        <tr key={item.productId}>
                          <td className="py-2 pr-3 font-semibold text-[#18181B]">
                            #{item.sku} · {item.productName}
                          </td>
                          <td className="py-2 px-3 text-right font-mono text-[#6B7280]">
                            {baseStock}
                          </td>
                          <td className="py-1.5 px-2 text-right">
                            <input
                              type="number"
                              min="0"
                              step="any"
                              aria-label={`Cantidad para ${item.productName}`}
                              value={item.quantity}
                              onChange={(e) => handleLineQtyChange(idx, e.target.value)}
                              className="w-20 px-2 py-1 text-right font-mono border border-[#D1D5DB] rounded bg-white focus:outline-none focus:border-[#F26B21]"
                            />
                          </td>
                          <td className="py-2 px-3 text-right font-mono font-bold text-[#F26B21]">
                            {res.newStock}
                          </td>
                          <td className="py-2 pl-3 text-right">
                            <button
                              type="button"
                              onClick={() =>
                                setItems((prev) => prev.filter((_, i) => i !== idx))
                              }
                              aria-label={`Quitar ${item.productName}`}
                              className="p-1 text-[#9CA3AF] hover:text-[#B91C1C] cursor-pointer"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            )}
          </section>
        </div>

        {/* Summary card */}
        <aside className="lg:col-span-4 bg-white border border-[#E5E7EB] rounded-2xl p-5 space-y-4">
          <div className="flex items-center gap-2">
            <ClipboardList className="w-4 h-4 text-[#F26B21]" />
            <h2 className="text-base font-bold text-[#18181B]">Resumen de ajuste</h2>
          </div>

          <div className="space-y-2 border-t border-[#F3F4F6] pt-3 text-xs">
            <div className="flex items-center justify-between text-[#6B7280]">
              <span>Tipo de ajuste</span>
              <span className="font-semibold text-[#18181B]">
                {ADJUSTMENT_MODE_LABELS[mode]}
              </span>
            </div>
            <div className="flex items-center justify-between text-[#6B7280]">
              <span>Productos en lista</span>
              <span className="font-mono font-bold text-[#18181B]">{items.length}</span>
            </div>
            <div className="flex items-center justify-between text-[#6B7280]">
              <span>Total unidades</span>
              <span className="font-mono font-bold text-[#18181B]">
                {Math.round(totalUnits * 1000) / 1000}
              </span>
            </div>
            <div className="flex items-center justify-between gap-2 text-[#6B7280]">
              <span>Motivo</span>
              <span className="text-right font-medium text-[#18181B] truncate max-w-[180px]">
                {reason.trim() || `Ajuste manual (${mode})`}
              </span>
            </div>
          </div>

          {formError && (
            <p
              role="alert"
              className="text-xs font-medium text-[#B91C1C] bg-[#FEF2F2] border border-[#FECACA] rounded-lg p-2.5"
            >
              {formError}
            </p>
          )}

          <button
            type="submit"
            className="w-full py-3 px-4 text-sm font-semibold text-white bg-[#F26B21] hover:bg-[#EA580C] rounded-xl transition-colors cursor-pointer"
          >
            Aplicar ajuste de stock
          </button>
        </aside>
      </form>

      {/* Modal: Nuevo producto desde Ajuste de stock */}
      {newProductOpen && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="adj-new-prod-title"
          className="fixed inset-0 z-50 bg-[#18181B]/50 flex items-center justify-center p-3 sm:p-4"
        >
          <div className="bg-white border border-[#E5E7EB] rounded-2xl w-full max-w-lg max-h-[94dvh] flex flex-col overflow-hidden shadow-xl">
            <div className="px-5 py-3.5 border-b border-[#E5E7EB] flex items-center justify-between gap-3 shrink-0">
              <div>
                <h2 id="adj-new-prod-title" className="text-base font-bold text-[#18181B]">
                  Nuevo producto
                </h2>
                <p className="text-xs text-[#6B7280]">
                  Se agregará al inventario y quedará seleccionado para ajustar o vender.
                </p>
              </div>
              <button
                type="button"
                onClick={() => setNewProductOpen(false)}
                aria-label="Cerrar creación de producto"
                className="p-1.5 text-[#57534E] hover:text-[#18181B] rounded-lg hover:bg-[#F1EFEA] cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <form onSubmit={handleCreateProduct} noValidate className="p-4 sm:p-5 space-y-3.5 overflow-y-auto">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label htmlFor="adj-new-name" className="block text-xs font-semibold text-[#4B5563] mb-1">
                    Nombre *
                  </label>
                  <input
                    id="adj-new-name"
                    type="text"
                    value={newName}
                    onChange={(e) => {
                      setNewName(e.target.value);
                      setNewProductErrors([]);
                    }}
                    placeholder="Ej. Arroz con Pollo"
                    className="w-full px-3 py-2 text-sm bg-white border border-[#D1D5DB] rounded-lg focus:outline-none focus:border-[#F26B21]"
                  />
                </div>
                <div>
                  <label htmlFor="adj-new-cat" className="block text-xs font-semibold text-[#4B5563] mb-1">
                    Categoría
                  </label>
                  <CustomSelect
                    id="adj-new-cat"
                    value={newCategory}
                    onChange={(val) => setNewCategory(val as CategoryId)}
                    options={categories.map((c) => ({ value: c.id, label: c.label }))}
                  />
                </div>
              </div>

              <div>
                <label htmlFor="adj-new-desc" className="block text-xs font-semibold text-[#4B5563] mb-1">
                  Descripción
                </label>
                <input
                  id="adj-new-desc"
                  type="text"
                  value={newDescription}
                  onChange={(e) => setNewDescription(e.target.value)}
                  placeholder="Descripción breve opcional"
                  className="w-full px-3 py-2 text-sm bg-white border border-[#D1D5DB] rounded-lg focus:outline-none focus:border-[#F26B21]"
                />
              </div>

              <ProductImageField
                idPrefix="adj-new"
                imageUrl={newImageUrl}
                onChange={setNewImageUrl}
              />

              <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
                <div>
                  <label htmlFor="adj-new-price" className="block text-xs font-semibold text-[#4B5563] mb-1">
                    Precio (USD) *
                  </label>
                  <input
                    id="adj-new-price"
                    type="number"
                    step="0.01"
                    min="0"
                    value={newPrice}
                    onChange={(e) => {
                      setNewPrice(e.target.value);
                      setNewProductErrors([]);
                    }}
                    placeholder="4.50"
                    className="w-full px-3 py-2 text-sm font-mono bg-white border border-[#D1D5DB] rounded-lg focus:outline-none focus:border-[#F26B21]"
                  />
                </div>
                <div>
                  <label htmlFor="adj-new-cost" className="block text-xs font-semibold text-[#4B5563] mb-1">
                    Costo (USD)
                  </label>
                  <input
                    id="adj-new-cost"
                    type="number"
                    step="0.01"
                    min="0"
                    value={newCost}
                    onChange={(e) => setNewCost(e.target.value)}
                    placeholder="Auto 45%"
                    className="w-full px-3 py-2 text-sm font-mono bg-white border border-[#D1D5DB] rounded-lg focus:outline-none focus:border-[#F26B21]"
                  />
                </div>
                <div>
                  <label htmlFor="adj-new-stock" className="block text-xs font-semibold text-[#4B5563] mb-1">
                    Stock inicial
                  </label>
                  <input
                    id="adj-new-stock"
                    type="number"
                    step="any"
                    min="0"
                    value={newStock}
                    onChange={(e) => setNewStock(e.target.value)}
                    className="w-full px-3 py-2 text-sm font-mono bg-white border border-[#D1D5DB] rounded-lg focus:outline-none focus:border-[#F26B21]"
                  />
                </div>
                <div>
                  <label htmlFor="adj-new-minstock" className="block text-xs font-semibold text-[#4B5563] mb-1">
                    Stock mín.
                  </label>
                  <input
                    id="adj-new-minstock"
                    type="number"
                    step="any"
                    min="0"
                    value={newMinStock}
                    onChange={(e) => setNewMinStock(e.target.value)}
                    className="w-full px-3 py-2 text-sm font-mono bg-white border border-[#D1D5DB] rounded-lg focus:outline-none focus:border-[#F26B21]"
                  />
                </div>
              </div>

              <div>
                <label htmlFor="adj-new-status" className="block text-xs font-semibold text-[#4B5563] mb-1">
                  Disponibilidad en POS
                </label>
                <CustomSelect
                  id="adj-new-status"
                  value={
                    newHideInPos
                      ? 'insumo'
                      : newAvailable
                      ? 'disponible'
                      : 'agotado'
                  }
                  onChange={(val) => {
                    if (val === 'insumo') {
                      setNewHideInPos(true);
                      setNewAvailable(true);
                    } else {
                      setNewHideInPos(false);
                      setNewAvailable(val === 'disponible');
                    }
                    setNewProductErrors([]);
                  }}
                  options={[
                    { value: 'disponible', label: 'Disponible en POS' },
                    { value: 'agotado', label: 'Agotado en POS' },
                    {
                      value: 'insumo',
                      label: 'Solo materia prima (oculto en POS)',
                    },
                  ]}
                />
              </div>

              {newProductErrors.length > 0 && (
                <div
                  role="alert"
                  className="bg-[#FEF2F2] border border-[#FECACA] rounded-lg p-3 space-y-1"
                >
                  {newProductErrors.map((err) => (
                    <p key={err} className="text-xs font-medium text-[#B91C1C]">
                      {err}
                    </p>
                  ))}
                </div>
              )}

              <div className="pt-2 flex items-center justify-end gap-2.5 border-t border-[#E5E7EB]">
                <button
                  type="button"
                  onClick={() => setNewProductOpen(false)}
                  className="px-4 py-2 text-xs sm:text-sm font-semibold text-[#57534E] bg-[#F1EFEA] hover:bg-[#E7E4DC] rounded-lg cursor-pointer"
                >
                  Cancelar
                </button>
                <button
                  type="submit"
                  className="px-5 py-2 text-xs sm:text-sm font-semibold text-white bg-[#F26B21] hover:bg-[#EA580C] rounded-lg cursor-pointer"
                >
                  Guardar producto
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </main>
  );
}

/* ==================== 4. KARDEX ==================== */
interface KardexViewProps {
  entries: KardexEntry[];
  products: Product[];
}

const KARDEX_LABELS: Record<KardexMovementType, string> = {
  venta: 'Venta',
  compra: 'Compra',
  ajuste_entrada: 'Ajuste (+)',
  ajuste_salida: 'Ajuste (-)',
  merma: 'Merma',
  devolucion: 'Devolución',
};

export function KardexView({ entries, products }: KardexViewProps) {
  const [productFilter, setProductFilter] = useState('todos');
  const [typeFilter, setTypeFilter] = useState<'todos' | KardexMovementType>('todos');

  const filtered = useMemo(
    () =>
      entries.filter((e) => {
        const matchProd = productFilter === 'todos' || e.productId === productFilter;
        const matchType = typeFilter === 'todos' || e.type === typeFilter;
        return matchProd && matchType;
      }),
    [entries, productFilter, typeFilter]
  );

  const kardexPagination = usePagination(
    filtered,
    10,
    `${productFilter}|${typeFilter}`
  );

  const handleExportCsv = () => {
    const csv = kardexToCsv(filtered);
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = `kardex-${new Date().toISOString().slice(0, 10)}.csv`;
    link.click();
    URL.revokeObjectURL(url);
  };

  return (
    <main className="max-w-[1440px] mx-auto px-4 sm:px-6 py-6 space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
        <div>
          <h1 className="font-display text-2xl font-bold tracking-tight text-[#18181B]">
            Kardex de inventario
          </h1>
          <p className="text-sm text-[#6B7280] mt-1">
            Trazabilidad completa de entradas, salidas, compras, ventas y ajustes por artículo.
          </p>
        </div>

        <button
          type="button"
          onClick={handleExportCsv}
          className="inline-flex items-center gap-2 px-4 py-2 text-xs font-semibold text-[#18181B] bg-white border border-[#D1D5DB] hover:bg-[#F3F4F6] rounded-xl cursor-pointer self-start sm:self-auto"
        >
          <Download className="w-4 h-4" />
          <span>Exportar Kardex CSV</span>
        </button>
      </div>

      <div className="bg-white border border-[#E5E7EB] rounded-2xl p-4 flex flex-wrap items-center gap-3">
        <CustomSelect
          ariaLabel="Filtrar Kardex por producto"
          size="sm"
          searchable
          className="w-full sm:w-64"
          value={productFilter}
          onChange={setProductFilter}
          options={[
            { value: 'todos', label: 'Todos los productos' },
            ...products.map((p) => ({
              value: p.id,
              label: p.name,
              badge: `#${p.sku}`,
            })),
          ]}
        />

        <CustomSelect
          ariaLabel="Filtrar Kardex por tipo de movimiento"
          size="sm"
          className="w-full sm:w-52"
          value={typeFilter}
          onChange={(val) => setTypeFilter(val as 'todos' | KardexMovementType)}
          options={[
            { value: 'todos', label: 'Todos los movimientos' },
            { value: 'compra', label: 'Compras' },
            { value: 'venta', label: 'Ventas' },
            { value: 'ajuste_entrada', label: 'Ajuste entrada' },
            { value: 'ajuste_salida', label: 'Ajuste salida' },
            { value: 'merma', label: 'Mermas' },
            { value: 'devolucion', label: 'Devoluciones' },
          ]}
        />

        <span className="text-xs text-[#6B7280] ml-auto tabular-nums">
          {filtered.length} movimiento(s)
        </span>
      </div>

      <section className="bg-white border border-[#E5E7EB] rounded-2xl overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse text-xs">
            <thead>
              <tr className="bg-[#F9FAFB] border-b border-[#E5E7EB] text-[#6B7280]">
                <th className="py-3 px-4">Fecha</th>
                <th className="py-3 px-4">Producto</th>
                <th className="py-3 px-4">Tipo</th>
                <th className="py-3 px-4">Referencia</th>
                <th className="py-3 px-3 text-right">Entrada</th>
                <th className="py-3 px-3 text-right">Salida</th>
                <th className="py-3 px-3 text-right">Saldo ant.</th>
                <th className="py-3 px-3 text-right">Saldo nuevo</th>
                <th className="py-3 px-4">Nota</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#F3F4F6]">
              {kardexPagination.pageItems.map((k) => (
                <tr key={k.id} className="hover:bg-[#F9FAFB]">
                  <td className="py-2.5 px-4 font-mono text-[#6B7280] whitespace-nowrap">
                    {new Intl.DateTimeFormat('es-EC', {
                      dateStyle: 'short',
                      timeStyle: 'short',
                    }).format(new Date(k.createdAt))}
                  </td>
                  <td className="py-2.5 px-4 font-semibold text-[#18181B]">
                    #{k.productSku} · {k.productName}
                  </td>
                  <td className="py-2.5 px-4 font-semibold text-[#374151]">
                    {KARDEX_LABELS[k.type]}
                  </td>
                  <td className="py-2.5 px-4 font-mono text-[#4B5563]">{k.reference}</td>
                  <td className="py-2.5 px-3 text-right font-mono font-bold text-[#15803D]">
                    {k.qtyIn > 0 ? `+${k.qtyIn}` : '—'}
                  </td>
                  <td className="py-2.5 px-3 text-right font-mono font-bold text-[#B91C1C]">
                    {k.qtyOut > 0 ? `-${k.qtyOut}` : '—'}
                  </td>
                  <td className="py-2.5 px-3 text-right font-mono text-[#6B7280]">
                    {k.previousStock}
                  </td>
                  <td className="py-2.5 px-3 text-right font-mono font-bold text-[#18181B]">
                    {k.newStock}
                  </td>
                  <td className="py-2.5 px-4 text-[#6B7280] max-w-xs truncate">{k.note}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <TablePagination
          page={kardexPagination.page}
          totalPages={kardexPagination.totalPages}
          totalItems={kardexPagination.totalItems}
          startIndex={kardexPagination.startIndex}
          endIndex={kardexPagination.endIndex}
          onPageChange={kardexPagination.setPage}
          itemLabel="movimientos"
        />
      </section>
    </main>
  );
}
