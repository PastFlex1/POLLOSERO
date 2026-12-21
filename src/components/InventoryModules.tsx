import { Clock, Download, Package, Plus, Tag, Trash2 } from 'lucide-react';
import { useMemo, useState } from 'react';
import { CategoryItem, KardexEntry, KardexMovementType, Product, Promotion } from '../types/pos';
import {
  applyStockAdjustment,
  computeDiscountedPrice,
  formatCurrency,
  formatPromotionWindow,
  getPromotionRemainingLabel,
  getPromotionStatus,
  kardexToCsv,
} from '../utils/posLogic';
import { CustomDatePicker } from './ui/CustomDatePicker';
import { CustomSelect } from './ui/CustomSelect';
import { TablePagination, usePagination } from './ui/TablePagination';

/* ==================== 1. CATEGORÍAS ==================== */
interface CategoriasViewProps {
  categories: CategoryItem[];
  products: Product[];
  onAddCategory: (cat: { label: string; description: string }) => void;
  onToggleCategory: (id: string) => void;
  onDeleteCategory: (id: string) => void;
}

export function CategoriasView({
  categories,
  products,
  onAddCategory,
  onToggleCategory,
  onDeleteCategory,
}: CategoriasViewProps) {
  const [label, setLabel] = useState('');
  const [description, setDescription] = useState('');

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!label.trim()) return;
    onAddCategory({ label: label.trim(), description: description.trim() });
    setLabel('');
    setDescription('');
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
            {categories.map((cat) => {
              const count = products.filter((p) => p.category === cat.id).length;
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
                  <div className="flex items-center gap-2 shrink-0">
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
                    {count === 0 && (
                      <button
                        type="button"
                        onClick={() => onDeleteCategory(cat.id)}
                        aria-label={`Eliminar categoría ${cat.label}`}
                        className="p-1.5 text-[#9CA3AF] hover:text-[#B91C1C] rounded-lg cursor-pointer"
                      >
                        <Trash2 className="w-4 h-4" />
                      </button>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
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

export function PromocionesView({
  promotions,
  products,
  onAddPromotion,
  onTogglePromotion,
  onDeletePromotion,
}: PromocionesViewProps) {
  const nowInit = useMemo(() => new Date(), []);
  const [name, setName] = useState('');
  const [productId, setProductId] = useState<string>(() => products[0]?.id ?? '');
  const [code, setCode] = useState('');
  const [type, setType] = useState<Promotion['type']>('porcentaje');
  const [value, setValue] = useState('15');
  const [hasTimeLimit, setHasTimeLimit] = useState(true);
  const [startDate, setStartDate] = useState(() => toLocalDateStr(nowInit));
  const [startTime, setStartTime] = useState(() => toLocalTimeStr(nowInit));
  const [endDate, setEndDate] = useState(() => toLocalDateStr(nowInit));
  const [endTime, setEndTime] = useState('23:59');
  const [formError, setFormError] = useState('');

  const effectiveProductId =
    products.some((p) => p.id === productId) ? productId : products[0]?.id ?? '';
  const selectedProduct = products.find((p) => p.id === effectiveProductId);

  const parsedValue = parseFloat(value);
  const previewFinalPrice =
    selectedProduct && Number.isFinite(parsedValue) && parsedValue > 0
      ? computeDiscountedPrice(selectedProduct.price, type, parsedValue)
      : null;

  const promoPagination = usePagination(promotions, 10);

  const applyDurationPreset = (preset: '2h' | '4h' | 'today' | '7d' | '30d') => {
    const start = new Date();
    const end = new Date(start);
    if (preset === '2h') {
      end.setHours(end.getHours() + 2);
    } else if (preset === '4h') {
      end.setHours(end.getHours() + 4);
    } else if (preset === 'today') {
      end.setHours(23, 59, 0, 0);
    } else if (preset === '7d') {
      end.setDate(end.getDate() + 7);
    } else if (preset === '30d') {
      end.setDate(end.getDate() + 30);
    }
    setHasTimeLimit(true);
    setStartDate(toLocalDateStr(start));
    setStartTime(toLocalTimeStr(start));
    setEndDate(toLocalDateStr(end));
    setEndTime(toLocalTimeStr(end));
    setFormError('');
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedProduct) {
      setFormError('Selecciona un producto del catálogo para la promoción.');
      return;
    }
    if (!name.trim()) {
      setFormError('Ingresa un nombre para la promoción.');
      return;
    }
    if (!Number.isFinite(parsedValue) || parsedValue <= 0) {
      setFormError('Ingresa un descuento mayor a 0.');
      return;
    }
    if (type === 'porcentaje' && parsedValue > 100) {
      setFormError('El porcentaje de descuento no puede superar el 100%.');
      return;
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
      `PROMO${Math.round(parsedValue)}`;

    const draftPromo: Promotion = {
      id: 'preview',
      name: name.trim(),
      code: generatedCode,
      type,
      value: Math.round(parsedValue * 100) / 100,
      scope: selectedProduct.category,
      productId: selectedProduct.id,
      productName: selectedProduct.name,
      productSku: selectedProduct.sku,
      startAt,
      endAt,
      active: true,
      schedule: '',
    };

    setFormError('');
    onAddPromotion({
      name: draftPromo.name,
      code: draftPromo.code,
      type: draftPromo.type,
      value: draftPromo.value,
      scope: draftPromo.scope,
      productId: draftPromo.productId,
      productName: draftPromo.productName,
      productSku: draftPromo.productSku,
      startAt,
      endAt,
      active: true,
      schedule: hasTimeLimit ? formatPromotionWindow(draftPromo) : 'Siempre activa',
    });

    setName('');
    setCode('');
    setValue('15');
  };

  return (
    <main className="max-w-[1440px] mx-auto px-4 sm:px-6 py-6 space-y-6">
      <div>
        <h1 className="font-display text-2xl font-bold tracking-tight text-[#18181B]">
          Promociones
        </h1>
        <p className="text-sm text-[#6B7280] mt-1">
          Elige el producto, nombra la promoción y define el tiempo que permanecerá activa automáticamente en Caja.
        </p>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        <form
          onSubmit={handleSubmit}
          noValidate
          className="lg:col-span-5 bg-white border border-[#E5E7EB] rounded-2xl p-5 space-y-3.5"
        >
          <h2 className="text-base font-bold text-[#18181B]">Nueva promoción</h2>

          <div>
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
              placeholder="Ej. Hora Feliz Pollo Asado"
              className="w-full px-3 py-2 text-sm bg-white border border-[#D1D5DB] rounded-lg focus:outline-none focus:border-[#F26B21]"
            />
          </div>

          <div>
            <label htmlFor="promo-product" className="block text-xs font-semibold text-[#4B5563] mb-1">
              Producto en promoción *
            </label>
            <CustomSelect
              id="promo-product"
              searchable
              searchPlaceholder="Buscar producto por nombre o SKU..."
              value={effectiveProductId}
              onChange={(val) => {
                setProductId(val);
                setFormError('');
              }}
              placeholder="Seleccionar producto..."
              options={products.map((p) => ({
                value: p.id,
                badge: `#${p.sku}`,
                label: p.name,
                sublabel: formatCurrency(p.price),
              }))}
            />
          </div>

          <div className="grid grid-cols-3 gap-3">
            <div>
              <label htmlFor="promo-type" className="block text-xs font-semibold text-[#4B5563] mb-1">
                Descuento
              </label>
              <CustomSelect
                id="promo-type"
                value={type}
                onChange={(val) => setType(val as Promotion['type'])}
                options={[
                  { value: 'porcentaje', label: 'Porcentaje', badge: '%' },
                  { value: 'monto_fijo', label: 'Monto fijo', badge: '$' },
                ]}
              />
            </div>
            <div>
              <label htmlFor="promo-val" className="block text-xs font-semibold text-[#4B5563] mb-1">
                Valor ({type === 'porcentaje' ? '%' : '$'}) *
              </label>
              <input
                id="promo-val"
                type="number"
                step={type === 'porcentaje' ? '1' : '0.01'}
                min="0.01"
                value={value}
                onChange={(e) => {
                  setValue(e.target.value);
                  setFormError('');
                }}
                className="w-full px-3 py-2 text-sm font-mono bg-white border border-[#D1D5DB] rounded-lg focus:outline-none focus:border-[#F26B21]"
              />
            </div>
            <div>
              <label htmlFor="promo-code" className="block text-xs font-semibold text-[#4B5563] mb-1">
                Código (opc.)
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

          {selectedProduct && previewFinalPrice !== null && (
            <div className="flex items-center justify-between gap-2 rounded-lg bg-[#FFF7ED] border border-[#FED7AA] px-3 py-2 text-xs">
              <span className="text-[#9A3412] font-medium truncate">
                {selectedProduct.name}
              </span>
              <span className="font-mono shrink-0">
                <span className="line-through text-[#9CA3AF] mr-1.5">
                  {formatCurrency(selectedProduct.price)}
                </span>
                <strong className="text-[#C2410C] text-sm">
                  {formatCurrency(previewFinalPrice)}
                </strong>
              </span>
            </div>
          )}

          <div className="space-y-2.5 rounded-xl border border-[#E5E7EB] bg-[#F9FAFB] p-3.5">
            <div className="flex items-center justify-between gap-2">
              <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#374151]">
                <Clock className="w-3.5 h-3.5 text-[#EA580C]" />
                Tiempo activa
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

          <button
            type="submit"
            className="w-full inline-flex items-center justify-center gap-1.5 py-2.5 px-4 text-sm font-semibold text-white bg-[#F26B21] hover:bg-[#EA580C] rounded-xl cursor-pointer"
          >
            <Plus className="w-4 h-4" />
            <span>Crear promoción</span>
          </button>
        </form>

        <section className="lg:col-span-7 space-y-4">
          {promotions.length === 0 ? (
            <div className="bg-white border border-[#E5E7EB] rounded-2xl p-10 text-center text-sm text-[#6B7280]">
              No hay promociones registradas. Crea una seleccionando un producto y su tiempo de vigencia.
            </div>
          ) : (
            <>
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                {promoPagination.pageItems.map((promo) => {
                  const linkedProduct = promo.productId
                    ? products.find((p) => p.id === promo.productId)
                    : undefined;
                  const status = getPromotionStatus(promo);
                  const remaining = getPromotionRemainingLabel(promo);
                  const discountedPrice = linkedProduct
                    ? computeDiscountedPrice(linkedProduct.price, promo.type, promo.value)
                    : null;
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
                      className="bg-white border border-[#E5E7EB] rounded-2xl p-5 flex flex-col justify-between gap-4"
                    >
                      <div className="space-y-2">
                        <div className="flex items-center justify-between gap-2">
                          <span className="inline-flex items-center gap-1 font-mono text-xs font-bold text-[#C2410C] bg-[#FFF3EC] px-2.5 py-1 rounded-md">
                            <Tag className="w-3 h-3" />
                            {promo.code}
                          </span>
                          <span className="font-mono text-lg font-bold text-[#18181B]">
                            {promo.type === 'porcentaje'
                              ? `-${promo.value}%`
                              : `-${formatCurrency(promo.value)}`}
                          </span>
                        </div>

                        <p className="text-base font-bold text-[#18181B]">{promo.name}</p>

                        {(linkedProduct || promo.productName) && (
                          <div className="flex items-center justify-between gap-2 rounded-lg bg-[#F9FAFB] border border-[#E5E7EB] px-2.5 py-1.5 text-xs">
                            <span className="inline-flex items-center gap-1.5 font-semibold text-[#18181B] truncate">
                              <Package className="w-3.5 h-3.5 text-[#EA580C] shrink-0" />
                              <span className="truncate">
                                {linkedProduct?.name ?? promo.productName}
                              </span>
                            </span>
                            {linkedProduct && discountedPrice !== null && (
                              <span className="font-mono shrink-0">
                                <span className="line-through text-[#9CA3AF] mr-1">
                                  {formatCurrency(linkedProduct.price)}
                                </span>
                                <strong className="text-[#15803D]">
                                  {formatCurrency(discountedPrice)}
                                </strong>
                              </span>
                            )}
                          </div>
                        )}

                        <p className="text-xs text-[#6B7280] flex items-center gap-1.5">
                          <Clock className="w-3.5 h-3.5 shrink-0 text-[#9CA3AF]" />
                          <span>{formatPromotionWindow(promo)}</span>
                        </p>
                      </div>

                      <div className="flex items-center justify-between gap-2 pt-3 border-t border-[#F3F4F6]">
                        <div className="flex items-center gap-2 min-w-0">
                          <button
                            type="button"
                            onClick={() => onTogglePromotion(promo.id)}
                            className={`px-3 py-1.5 text-xs font-semibold rounded-lg cursor-pointer ${statusBadgeClass}`}
                          >
                            {statusLabel}
                          </button>
                          {remaining && (
                            <span className="text-[11px] font-medium text-[#6B7280] truncate">
                              {remaining}
                            </span>
                          )}
                        </div>
                        <button
                          type="button"
                          onClick={() => onDeletePromotion(promo.id)}
                          aria-label={`Eliminar promoción ${promo.name}`}
                          className="p-1.5 text-[#9CA3AF] hover:text-[#B91C1C] rounded-lg cursor-pointer shrink-0"
                        >
                          <Trash2 className="w-4 h-4" />
                        </button>
                      </div>
                    </div>
                  );
                })}
              </div>

              <div className="bg-white border border-[#E5E7EB] rounded-2xl overflow-hidden">
                <TablePagination
                  page={promoPagination.page}
                  totalPages={promoPagination.totalPages}
                  totalItems={promoPagination.totalItems}
                  startIndex={promoPagination.startIndex}
                  endIndex={promoPagination.endIndex}
                  onPageChange={promoPagination.setPage}
                  itemLabel="promociones"
                />
              </div>
            </>
          )}
        </section>
      </div>
    </main>
  );
}

/* ==================== 3. AJUSTE DE STOCK ==================== */
interface AjusteStockViewProps {
  products: Product[];
  onAdjustStock: (input: {
    productId: string;
    mode: 'entrada' | 'salida' | 'merma' | 'conteo';
    quantity: number;
    reason: string;
  }) => void;
}

export function AjusteStockView({ products, onAdjustStock }: AjusteStockViewProps) {
  const [productId, setProductId] = useState(products[0]?.id ?? '');
  const [mode, setMode] = useState<'entrada' | 'salida' | 'merma' | 'conteo'>('entrada');
  const [qty, setQty] = useState('5');
  const [reason, setReason] = useState('');
  const stockPagination = usePagination(products, 10);

  const selectedProduct = products.find((p) => p.id === productId);
  const parsedQty = parseFloat(qty);
  const preview =
    selectedProduct && Number.isFinite(parsedQty)
      ? applyStockAdjustment(selectedProduct.stock, mode, parsedQty)
      : null;

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedProduct || !Number.isFinite(parsedQty) || parsedQty < 0) return;
    onAdjustStock({
      productId: selectedProduct.id,
      mode,
      quantity: parsedQty,
      reason: reason.trim() || `Ajuste manual (${mode})`,
    });
    setReason('');
  };

  return (
    <main className="max-w-[1440px] mx-auto px-4 sm:px-6 py-6 space-y-6">
      <div>
        <h1 className="font-display text-2xl font-bold tracking-tight text-[#18181B]">
          Ajuste de stock
        </h1>
        <p className="text-sm text-[#6B7280] mt-1">
          Registra entradas manuales, mermas de cocina o conteos físicos con respaldo directo en el Kardex.
        </p>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        <form
          onSubmit={handleSubmit}
          className="lg:col-span-5 bg-white border border-[#E5E7EB] rounded-2xl p-5 space-y-4"
        >
          <h2 className="text-base font-bold text-[#18181B]">Registrar movimiento</h2>
          <div>
            <label htmlFor="adj-prod" className="block text-xs font-semibold text-[#4B5563] mb-1">
              Producto
            </label>
            <CustomSelect
              id="adj-prod"
              searchable
              searchPlaceholder="Buscar por SKU o producto..."
              value={productId}
              onChange={setProductId}
              options={products.map((p) => ({
                value: p.id,
                label: p.name,
                badge: `#${p.sku}`,
                sublabel: `Stock actual: ${p.stock} · Mínimo: ${p.minStock}`,
              }))}
            />
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label htmlFor="adj-mode" className="block text-xs font-semibold text-[#4B5563] mb-1">
                Tipo de ajuste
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
              <label htmlFor="adj-qty" className="block text-xs font-semibold text-[#4B5563] mb-1">
                Cantidad
              </label>
              <input
                id="adj-qty"
                type="number"
                step="0.5"
                min="0"
                value={qty}
                onChange={(e) => setQty(e.target.value)}
                className="w-full px-3 py-2 text-sm font-mono bg-white border border-[#D1D5DB] rounded-lg"
              />
            </div>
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
              className="w-full px-3 py-2 text-sm bg-white border border-[#D1D5DB] rounded-lg"
            />
          </div>

          {selectedProduct && preview && (
            <div className="bg-[#F9FAFB] border border-[#E5E7EB] rounded-xl p-3.5 flex items-center justify-between text-xs">
              <span>
                Stock actual: <strong className="font-mono">{selectedProduct.stock}</strong>
              </span>
              <span>
                Nuevo stock:{' '}
                <strong className="font-mono text-[#F26B21] text-sm">{preview.newStock}</strong>
              </span>
            </div>
          )}

          <button
            type="submit"
            className="w-full py-2.5 px-4 text-sm font-semibold text-white bg-[#F26B21] hover:bg-[#EA580C] rounded-xl cursor-pointer"
          >
            Aplicar ajuste de stock
          </button>
        </form>

        <section className="lg:col-span-7 bg-white border border-[#E5E7EB] rounded-2xl overflow-hidden">
          <div className="px-5 py-4 border-b border-[#E5E7EB]">
            <h2 className="text-base font-bold text-[#18181B]">Resumen de existencias</h2>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse text-xs">
              <thead>
                <tr className="bg-[#F9FAFB] border-b border-[#E5E7EB] text-[#6B7280]">
                  <th className="py-2.5 px-4">SKU</th>
                  <th className="py-2.5 px-4">Producto</th>
                  <th className="py-2.5 px-4 text-right">Stock</th>
                  <th className="py-2.5 px-4 text-right">Mínimo</th>
                  <th className="py-2.5 px-4">Estado</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#F3F4F6]">
                {stockPagination.pageItems.map((p) => {
                  const low = p.stock <= p.minStock;
                  return (
                    <tr key={p.id} className="hover:bg-[#F9FAFB]">
                      <td className="py-2.5 px-4 font-mono text-[#6B7280]">#{p.sku}</td>
                      <td className="py-2.5 px-4 font-semibold text-[#18181B]">{p.name}</td>
                      <td className="py-2.5 px-4 text-right font-mono font-bold text-[#18181B]">
                        {p.stock}
                      </td>
                      <td className="py-2.5 px-4 text-right font-mono text-[#6B7280]">
                        {p.minStock}
                      </td>
                      <td className="py-2.5 px-4 font-bold">
                        <span className={low ? 'text-[#B91C1C]' : 'text-[#15803D]'}>
                          {low ? 'Stock bajo' : 'Óptimo'}
                        </span>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
          <TablePagination
            page={stockPagination.page}
            totalPages={stockPagination.totalPages}
            totalItems={stockPagination.totalItems}
            startIndex={stockPagination.startIndex}
            endIndex={stockPagination.endIndex}
            onPageChange={stockPagination.setPage}
            itemLabel="productos"
          />
        </section>
      </div>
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
