import { Download, Plus, Tag, Trash2 } from 'lucide-react';
import { useMemo, useState } from 'react';
import { CategoryItem, KardexEntry, KardexMovementType, Product, Promotion } from '../types/pos';
import { applyStockAdjustment, formatCurrency, kardexToCsv } from '../utils/posLogic';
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
  categories: CategoryItem[];
  onAddPromotion: (p: Omit<Promotion, 'id'>) => void;
  onTogglePromotion: (id: string) => void;
  onDeletePromotion: (id: string) => void;
}

export function PromocionesView({
  promotions,
  categories,
  onAddPromotion,
  onTogglePromotion,
  onDeletePromotion,
}: PromocionesViewProps) {
  const [name, setName] = useState('');
  const [code, setCode] = useState('');
  const [type, setType] = useState<Promotion['type']>('porcentaje');
  const [value, setValue] = useState('10');
  const [scope, setScope] = useState<string>('todo');
  const [schedule, setSchedule] = useState('Lunes a Viernes');

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const num = parseFloat(value);
    if (!name.trim() || !code.trim() || !Number.isFinite(num) || num <= 0) return;
    onAddPromotion({
      name: name.trim(),
      code: code.trim().toUpperCase(),
      type,
      value: num,
      scope,
      active: true,
      schedule: schedule.trim() || 'Todos los días',
    });
    setName('');
    setCode('');
    setValue('10');
  };

  return (
    <main className="max-w-[1440px] mx-auto px-4 sm:px-6 py-6 space-y-6">
      <div>
        <h1 className="font-display text-2xl font-bold tracking-tight text-[#18181B]">
          Promociones
        </h1>
        <p className="text-sm text-[#6B7280] mt-1">
          Configura descuentos por día, combos especiales y cupones rápidos aplicables en Caja.
        </p>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        <form
          onSubmit={handleSubmit}
          className="lg:col-span-4 bg-white border border-[#E5E7EB] rounded-2xl p-5 space-y-3.5"
        >
          <h2 className="text-base font-bold text-[#18181B]">Nueva promoción</h2>
          <div>
            <label htmlFor="promo-name" className="block text-xs font-semibold text-[#4B5563] mb-1">
              Nombre *
            </label>
            <input
              id="promo-name"
              type="text"
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder="Ej. Miércoles Broaster 15%"
              className="w-full px-3 py-2 text-sm bg-white border border-[#D1D5DB] rounded-lg"
            />
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label htmlFor="promo-code" className="block text-xs font-semibold text-[#4B5563] mb-1">
                Código *
              </label>
              <input
                id="promo-code"
                type="text"
                value={code}
                onChange={(e) => setCode(e.target.value)}
                placeholder="BROASTER15"
                className="w-full px-3 py-2 text-sm font-mono uppercase bg-white border border-[#D1D5DB] rounded-lg"
              />
            </div>
            <div>
              <label htmlFor="promo-val" className="block text-xs font-semibold text-[#4B5563] mb-1">
                Valor *
              </label>
              <input
                id="promo-val"
                type="number"
                step="1"
                min="1"
                value={value}
                onChange={(e) => setValue(e.target.value)}
                className="w-full px-3 py-2 text-sm font-mono bg-white border border-[#D1D5DB] rounded-lg"
              />
            </div>
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label htmlFor="promo-type" className="block text-xs font-semibold text-[#4B5563] mb-1">
                Tipo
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
              <label htmlFor="promo-scope" className="block text-xs font-semibold text-[#4B5563] mb-1">
                Aplica a
              </label>
              <CustomSelect
                id="promo-scope"
                value={scope}
                onChange={setScope}
                options={[
                  { value: 'todo', label: 'Todo el ticket' },
                  ...categories.map((c) => ({ value: c.id, label: c.label })),
                ]}
              />
            </div>
          </div>
          <div>
            <label htmlFor="promo-sched" className="block text-xs font-semibold text-[#4B5563] mb-1">
              Vigencia / Horario
            </label>
            <input
              id="promo-sched"
              type="text"
              value={schedule}
              onChange={(e) => setSchedule(e.target.value)}
              className="w-full px-3 py-2 text-sm bg-white border border-[#D1D5DB] rounded-lg"
            />
          </div>
          <button
            type="submit"
            className="w-full inline-flex items-center justify-center gap-1.5 py-2.5 px-4 text-sm font-semibold text-white bg-[#F26B21] hover:bg-[#EA580C] rounded-xl cursor-pointer"
          >
            <Plus className="w-4 h-4" />
            <span>Crear promoción</span>
          </button>
        </form>

        <section className="lg:col-span-8 grid grid-cols-1 md:grid-cols-2 gap-4">
          {promotions.map((promo) => (
            <div
              key={promo.id}
              className="bg-white border border-[#E5E7EB] rounded-2xl p-5 flex flex-col justify-between gap-4"
            >
              <div className="space-y-1.5">
                <div className="flex items-center justify-between gap-2">
                  <span className="inline-flex items-center gap-1 font-mono text-xs font-bold text-[#C2410C] bg-[#FFF3EC] px-2.5 py-1 rounded-md">
                    <Tag className="w-3 h-3" />
                    {promo.code}
                  </span>
                  <span className="font-mono text-lg font-bold text-[#18181B]">
                    {promo.type === 'porcentaje' ? `-${promo.value}%` : `-${formatCurrency(promo.value)}`}
                  </span>
                </div>
                <p className="text-base font-bold text-[#18181B]">{promo.name}</p>
                <p className="text-xs text-[#6B7280]">
                  Alcance: {promo.scope === 'todo' ? 'Todo el ticket' : promo.scope} · {promo.schedule}
                </p>
              </div>
              <div className="flex items-center justify-between pt-3 border-t border-[#F3F4F6]">
                <button
                  type="button"
                  onClick={() => onTogglePromotion(promo.id)}
                  className={`px-3 py-1.5 text-xs font-semibold rounded-lg cursor-pointer ${
                    promo.active
                      ? 'bg-[#DCFCE7] text-[#15803D]'
                      : 'bg-[#F3F4F6] text-[#6B7280]'
                  }`}
                >
                  {promo.active ? 'Activa' : 'Inactiva'}
                </button>
                <button
                  type="button"
                  onClick={() => onDeletePromotion(promo.id)}
                  aria-label={`Eliminar promoción ${promo.name}`}
                  className="p-1.5 text-[#9CA3AF] hover:text-[#B91C1C] rounded-lg cursor-pointer"
                >
                  <Trash2 className="w-4 h-4" />
                </button>
              </div>
            </div>
          ))}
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
