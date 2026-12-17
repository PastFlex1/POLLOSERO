import { Flame, Plus } from 'lucide-react';
import { useState } from 'react';
import { CATEGORIES } from '../data/seedData';
import { CategoryId, CategoryItem, OvenBatch, Product } from '../types/pos';
import {
  formatChickenCount,
  formatCurrency,
  validateNewProduct,
} from '../utils/posLogic';

interface MenuManagerProps {
  products: Product[];
  categories: CategoryItem[];
  ovenAvailable: number;
  ovenCookedToday: number;
  ovenBatches: OvenBatch[];
  onAddOvenBatch: (quantity: number, note: string) => void;
  onToggleAvailability: (productId: string) => void;
  onUpdatePrice: (productId: string, newPrice: number) => void;
  onAddProduct: (product: Omit<Product, 'id' | 'available' | 'sku'>) => void;
}

export function MenuManager({
  products,
  categories,
  ovenAvailable,
  ovenCookedToday,
  ovenBatches,
  onAddOvenBatch,
  onToggleAvailability,
  onUpdatePrice,
  onAddProduct,
}: MenuManagerProps) {
  // Oven Batch Form State
  const [batchQty, setBatchQty] = useState<string>('12');
  const [batchNote, setBatchNote] = useState<string>('');
  const [batchError, setBatchError] = useState<string>('');

  // New Product Form State
  const [name, setName] = useState('');
  const [description, setDescription] = useState('');
  const [category, setCategory] = useState<CategoryId>('pollos');
  const [price, setPrice] = useState('');
  const [chickenUnits, setChickenUnits] = useState('0');
  const [productErrors, setProductErrors] = useState<string[]>([]);

  // Inline price edit state
  const [editingPriceId, setEditingPriceId] = useState<string | null>(null);
  const [editingPriceValue, setEditingPriceValue] = useState<string>('');

  const handleBatchSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const parsed = parseInt(batchQty, 10);
    if (!Number.isFinite(parsed) || parsed < 1 || parsed > 100) {
      setBatchError('Ingresa una cantidad válida entre 1 y 100 pollos.');
      return;
    }
    setBatchError('');
    onAddOvenBatch(parsed, batchNote.trim() || 'Lote de horno');
    setBatchNote('');
  };

  const handleProductSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const parsedPrice = parseFloat(price);
    const parsedUnits = parseFloat(chickenUnits);

    const validation = validateNewProduct({
      name,
      description,
      category,
      price: parsedPrice,
      chickenUnits: parsedUnits,
    });

    if (!validation.valid) {
      setProductErrors(validation.errors);
      return;
    }

    setProductErrors([]);
    onAddProduct({
      name: name.trim(),
      description:
        description.trim() || 'Preparado al momento en asadero.',
      category,
      price: parsedPrice,
      cost: Math.round(parsedPrice * 0.45 * 100) / 100,
      stock: 20,
      minStock: 6,
      chickenUnits: parsedUnits,
      supportsCutNotes: category === 'pollos' || category === 'combos',
      visualVariant:
        category === 'bebidas'
          ? 'horchata'
          : category === 'guarniciones'
          ? 'rice'
          : category === 'extras'
          ? 'salsa'
          : 'quarter_chicken',
    });

    setName('');
    setDescription('');
    setPrice('');
    setChickenUnits('0');
  };

  const commitPriceEdit = (productId: string) => {
    const parsed = parseFloat(editingPriceValue);
    if (Number.isFinite(parsed) && parsed > 0) {
      onUpdatePrice(productId, parsed);
    }
    setEditingPriceId(null);
  };

  return (
    <main className="max-w-[1440px] mx-auto px-4 sm:px-6 py-6 space-y-8">
      <div>
        <h1 className="font-display text-2xl font-bold tracking-tight text-[#18181B]">
          Inventario y control de horno
        </h1>
        <p className="text-sm text-[#57534E] mt-1">
          Administra existencias, costos, lotes de pollos en asador, disponibilidad y precios del catálogo.
        </p>
      </div>

      {/* Top Row: Oven Management & Add Product */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        {/* Oven Batch Card */}
        <section
          aria-label="Control de horno"
          className="lg:col-span-5 bg-white border border-[#E5E2DC] rounded-xl p-5 space-y-5"
        >
          <div className="flex items-start justify-between gap-4 pb-4 border-b border-[#F1EFEA]">
            <div className="flex items-center gap-3">
              <div className="w-10 h-10 rounded-lg bg-[#FFF7ED] text-[#C2410C] flex items-center justify-center shrink-0">
                <Flame className="w-5 h-5" aria-hidden="true" />
              </div>
              <div>
                <h2 className="text-base font-bold text-[#18181B]">
                  Inventario de horno
                </h2>
                <p className="text-xs text-[#57534E]">
                  Se descuenta automáticamente en cada venta
                </p>
              </div>
            </div>
          </div>

          <div className="grid grid-cols-2 gap-4">
            <div className="bg-[#FAF9F7] border border-[#E5E2DC] rounded-lg p-3.5">
              <p className="text-xs text-[#57534E]">Disponibles ahora</p>
              <p
                data-testid="menu-oven-available"
                className="font-mono tabular-nums text-2xl font-bold text-[#C2410C] mt-1"
              >
                {ovenAvailable % 1 === 0 ? ovenAvailable : ovenAvailable.toFixed(2)}
              </p>
              <p className="text-xs text-[#78716C]">pollos enteros</p>
            </div>
            <div className="bg-[#FAF9F7] border border-[#E5E2DC] rounded-lg p-3.5">
              <p className="text-xs text-[#57534E]">Asados hoy</p>
              <p className="font-mono tabular-nums text-2xl font-bold text-[#18181B] mt-1">
                {ovenCookedToday}
              </p>
              <p className="text-xs text-[#78716C]">
                {ovenBatches.length} {ovenBatches.length === 1 ? 'lote' : 'lotes'} cargados
              </p>
            </div>
          </div>

          <form onSubmit={handleBatchSubmit} className="space-y-3 pt-1">
            <h3 className="text-xs font-semibold text-[#57534E]">
              Registrar nuevo lote al horno
            </h3>
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
              <div>
                <label htmlFor="oven-batch-qty" className="block text-xs text-[#57534E] mb-1">
                  Pollos
                </label>
                <input
                  id="oven-batch-qty"
                  type="number"
                  min={1}
                  max={100}
                  value={batchQty}
                  onChange={(e) => setBatchQty(e.target.value)}
                  className="w-full px-3 py-2 text-sm font-mono tabular-nums bg-white border border-[#D6D3CD] rounded-lg text-[#18181B] focus:outline-none focus:border-[#C2410C]"
                />
              </div>
              <div className="sm:col-span-2">
                <label htmlFor="oven-batch-note" className="block text-xs text-[#57534E] mb-1">
                  Nota del lote (opcional)
                </label>
                <input
                  id="oven-batch-note"
                  type="text"
                  value={batchNote}
                  onChange={(e) => setBatchNote(e.target.value)}
                  placeholder="Ej. Tanda tarde 3:00 PM"
                  className="w-full px-3 py-2 text-sm bg-white border border-[#D6D3CD] rounded-lg text-[#18181B] placeholder:text-[#78716C] focus:outline-none focus:border-[#C2410C]"
                />
              </div>
            </div>

            {batchError && (
              <p role="alert" className="text-xs font-medium text-[#B91C1C]">
                {batchError}
              </p>
            )}

            <button
              type="submit"
              className="w-full py-2.5 px-4 text-sm font-semibold text-white bg-[#C2410C] hover:bg-[#9A3412] rounded-lg transition-colors cursor-pointer"
            >
              + Agregar lote al horno
            </button>
          </form>

          {ovenBatches.length > 0 && (
            <div className="pt-3 border-t border-[#F1EFEA] space-y-2">
              <p className="text-xs font-semibold text-[#57534E]">
                Lotes recientes
              </p>
              <ul className="divide-y divide-[#F1EFEA] text-xs">
                {ovenBatches.slice(0, 4).map((b) => (
                  <li
                    key={b.id}
                    className="py-1.5 flex items-center justify-between gap-2"
                  >
                    <span className="text-[#18181B]">{b.note}</span>
                    <span className="font-mono tabular-nums font-semibold text-[#57534E] shrink-0">
                      +{b.quantity} pollos
                    </span>
                  </li>
                ))}
              </ul>
            </div>
          )}
        </section>

        {/* New Product Form */}
        <section
          aria-label="Agregar nuevo producto"
          className="lg:col-span-7 bg-white border border-[#E5E2DC] rounded-xl p-5 space-y-4"
        >
          <div className="pb-3 border-b border-[#F1EFEA]">
            <h2 className="text-base font-bold text-[#18181B]">
              Agregar producto al menú
            </h2>
            <p className="text-xs text-[#57534E] mt-0.5">
              Los nuevos productos aparecen de inmediato en la terminal de Caja.
            </p>
          </div>

          <form onSubmit={handleProductSubmit} className="space-y-4" noValidate>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div>
                <label
                  htmlFor="new-prod-name"
                  className="block text-xs font-semibold text-[#57534E] mb-1"
                >
                  Nombre del producto *
                </label>
                <input
                  id="new-prod-name"
                  type="text"
                  value={name}
                  onChange={(e) => {
                    setName(e.target.value);
                    setProductErrors([]);
                  }}
                  placeholder="Ej. Chiles Toreados al Carbón"
                  className="w-full px-3 py-2 text-sm bg-white border border-[#D6D3CD] rounded-lg text-[#18181B] placeholder:text-[#78716C] focus:outline-none focus:border-[#C2410C]"
                />
              </div>

              <div>
                <label
                  htmlFor="new-prod-category"
                  className="block text-xs font-semibold text-[#57534E] mb-1"
                >
                  Categoría
                </label>
                <select
                  id="new-prod-category"
                  value={category}
                  onChange={(e) => setCategory(e.target.value as CategoryId)}
                  className="w-full px-3 py-2 text-sm bg-white border border-[#D6D3CD] rounded-lg text-[#18181B] focus:outline-none focus:border-[#C2410C]"
                >
                  {categories.map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.label}
                    </option>
                  ))}
                </select>
              </div>
            </div>

            <div>
              <label
                htmlFor="new-prod-desc"
                className="block text-xs font-semibold text-[#57534E] mb-1"
              >
                Descripción breve
              </label>
              <input
                id="new-prod-desc"
                type="text"
                value={description}
                onChange={(e) => setDescription(e.target.value)}
                placeholder="Ej. Orden de 6 chiles asados con limón y sal de grano"
                className="w-full px-3 py-2 text-sm bg-white border border-[#D6D3CD] rounded-lg text-[#18181B] placeholder:text-[#78716C] focus:outline-none focus:border-[#C2410C]"
              />
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div>
                <label
                  htmlFor="new-prod-price"
                  className="block text-xs font-semibold text-[#57534E] mb-1"
                >
                  Precio (MXN) *
                </label>
                <input
                  id="new-prod-price"
                  type="number"
                  step="0.50"
                  min="0"
                  value={price}
                  onChange={(e) => {
                    setPrice(e.target.value);
                    setProductErrors([]);
                  }}
                  placeholder="45.00"
                  className="w-full px-3 py-2 text-sm font-mono tabular-nums bg-white border border-[#D6D3CD] rounded-lg text-[#18181B] placeholder:text-[#78716C] focus:outline-none focus:border-[#C2410C]"
                />
              </div>

              <div>
                <label
                  htmlFor="new-prod-chickens"
                  className="block text-xs font-semibold text-[#57534E] mb-1"
                >
                  Descuento de horno (pollos)
                </label>
                <select
                  id="new-prod-chickens"
                  value={chickenUnits}
                  onChange={(e) => setChickenUnits(e.target.value)}
                  className="w-full px-3 py-2 text-sm bg-white border border-[#D6D3CD] rounded-lg text-[#18181B] focus:outline-none focus:border-[#C2410C]"
                >
                  <option value="0">0 (No descuenta pollo)</option>
                  <option value="0.25">0.25 (Cuarto de pollo)</option>
                  <option value="0.5">0.5 (Medio pollo)</option>
                  <option value="1">1 (Pollo entero)</option>
                  <option value="2">2 (Dos pollos enteros)</option>
                </select>
              </div>
            </div>

            {productErrors.length > 0 && (
              <div
                role="alert"
                className="bg-[#FEF2F2] border border-[#FECACA] rounded-lg p-3 space-y-1"
              >
                {productErrors.map((err) => (
                  <p key={err} className="text-xs font-medium text-[#B91C1C]">
                    {err}
                  </p>
                ))}
              </div>
            )}

            <div className="flex justify-end">
              <button
                type="submit"
                className="inline-flex items-center gap-1.5 px-4 py-2.5 text-sm font-semibold text-white bg-[#1C1917] hover:bg-[#292524] rounded-lg transition-colors cursor-pointer"
              >
                <Plus className="w-4 h-4" aria-hidden="true" />
                <span>Guardar producto</span>
              </button>
            </div>
          </form>
        </section>
      </div>

      {/* Product Catalog Table */}
      <section
        aria-label="Lista de productos del menú"
        className="bg-white border border-[#E5E2DC] rounded-xl overflow-hidden"
      >
        <div className="px-4 sm:px-5 py-4 border-b border-[#E5E2DC] flex flex-col sm:flex-row sm:items-center justify-between gap-1">
          <h2 className="text-base font-bold text-[#18181B]">
            Catálogo activo ({products.length})
          </h2>
          <span className="text-xs text-[#57534E]">
            Activa o pausa productos según existencias
          </span>
        </div>

        {/* Mobile Catalog Cards (< md) */}
        <div className="md:hidden divide-y divide-[#F1EFEA]">
          {products.map((product) => {
            const isEditing = editingPriceId === product.id;
            const catLabel =
              categories.find((c) => c.id === product.category)?.label ??
              product.category;
            const lowStock = product.stock <= product.minStock;
            return (
              <div key={product.id} className="p-4 space-y-2.5">
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0">
                    <div className="flex items-center gap-1.5 flex-wrap">
                      <span className="font-mono text-[11px] font-semibold text-[#6B7280] bg-[#F3F4F6] px-1.5 py-0.5 rounded shrink-0">
                        #{product.sku}
                      </span>
                      <span className="text-[11px] text-[#57534E]">{catLabel}</span>
                    </div>
                    <p className="font-semibold text-sm text-[#18181B] mt-1">
                      {product.name}
                    </p>
                  </div>
                  <div className="text-right shrink-0">
                    {isEditing ? (
                      <div className="inline-flex items-center gap-1">
                        <input
                          aria-label={`Nuevo precio móvil para ${product.name}`}
                          type="number"
                          step="0.50"
                          min="1"
                          value={editingPriceValue}
                          onChange={(e) => setEditingPriceValue(e.target.value)}
                          onKeyDown={(e) => {
                            if (e.key === 'Enter') commitPriceEdit(product.id);
                            if (e.key === 'Escape') setEditingPriceId(null);
                          }}
                          className="w-20 px-2 py-1 text-right text-sm border border-[#C2410C] rounded bg-white"
                          autoFocus
                        />
                        <button
                          type="button"
                          onClick={() => commitPriceEdit(product.id)}
                          className="px-2 py-1 text-xs font-semibold text-white bg-[#C2410C] rounded cursor-pointer"
                        >
                          OK
                        </button>
                      </div>
                    ) : (
                      <span className="font-mono tabular-nums text-sm font-bold text-[#18181B]">
                        {formatCurrency(product.price)}
                      </span>
                    )}
                  </div>
                </div>

                <div className="flex items-center justify-between gap-2 text-xs">
                  <div className="flex items-center gap-2">
                    <span className="font-mono tabular-nums">
                      Stock:{' '}
                      <strong className={lowStock ? 'text-[#B91C1C]' : 'text-[#18181B]'}>
                        {product.stock}
                      </strong>
                      <span className="text-[#9CA3AF]">/{product.minStock}</span>
                    </span>
                    <span
                      className={`font-semibold ${
                        product.available ? 'text-[#15803D]' : 'text-[#B91C1C]'
                      }`}
                    >
                      · {product.available ? 'Disponible' : 'Agotado'}
                    </span>
                  </div>

                  <div className="flex items-center gap-1.5 shrink-0">
                    {!isEditing && (
                      <button
                        type="button"
                        onClick={() => {
                          setEditingPriceId(product.id);
                          setEditingPriceValue(String(product.price));
                        }}
                        className="px-2.5 py-1.5 text-xs font-semibold text-[#57534E] bg-[#F1EFEA] rounded-md cursor-pointer"
                      >
                        Precio
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={() => onToggleAvailability(product.id)}
                      className={`px-2.5 py-1.5 text-xs font-semibold rounded-md cursor-pointer ${
                        product.available
                          ? 'text-[#B91C1C] bg-[#FEF2F2]'
                          : 'text-[#15803D] bg-[#F0FDF4]'
                      }`}
                    >
                      {product.available ? 'Pausar' : 'Activar'}
                    </button>
                  </div>
                </div>
              </div>
            );
          })}
        </div>

        <div className="hidden md:block overflow-x-auto">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="bg-[#FAF9F7] border-b border-[#E5E2DC] text-xs font-semibold text-[#57534E]">
                <th className="py-3 px-5">Producto</th>
                <th className="py-3 px-4">Categoría</th>
                <th className="py-3 px-4 text-right">Stock</th>
                <th className="py-3 px-4">Horno</th>
                <th className="py-3 px-4 text-right">Precio</th>
                <th className="py-3 px-4">Estado</th>
                <th className="py-3 px-5 text-right">Acciones</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#F1EFEA] text-sm">
              {products.map((product) => {
                const isEditing = editingPriceId === product.id;
                const catLabel =
                  categories.find((c) => c.id === product.category)?.label ??
                  product.category;
                const lowStock = product.stock <= product.minStock;
                return (
                  <tr
                    key={product.id}
                    className="hover:bg-[#FAF9F7]/70 transition-colors"
                  >
                    <td className="py-3 px-5">
                      <div className="flex items-center gap-2">
                        <span className="font-mono text-[11px] font-semibold text-[#6B7280] bg-[#F3F4F6] px-1.5 py-0.5 rounded shrink-0">
                          #{product.sku}
                        </span>
                        <p className="font-semibold text-[#18181B]">
                          {product.name}
                        </p>
                      </div>
                      <p className="text-xs text-[#78716C] max-w-md truncate mt-0.5">
                        {product.description}
                      </p>
                    </td>
                    <td className="py-3 px-4 text-xs text-[#57534E]">
                      {catLabel}
                    </td>
                    <td className="py-3 px-4 text-right font-mono tabular-nums text-xs">
                      <span className={lowStock ? 'font-bold text-[#B91C1C]' : 'font-semibold text-[#18181B]'}>
                        {product.stock}
                      </span>
                      <span className="text-[#9CA3AF]"> / {product.minStock}</span>
                    </td>
                    <td className="py-3 px-4 text-xs font-mono tabular-nums text-[#57534E]">
                      {product.chickenUnits > 0
                        ? formatChickenCount(product.chickenUnits)
                        : '—'}
                    </td>
                    <td className="py-3 px-4 text-right font-mono tabular-nums font-semibold text-[#18181B]">
                      {isEditing ? (
                        <div className="inline-flex items-center gap-1.5">
                          <label
                            htmlFor={`edit-price-${product.id}`}
                            className="sr-only"
                          >
                            Nuevo precio para {product.name}
                          </label>
                          <input
                            id={`edit-price-${product.id}`}
                            type="number"
                            step="0.50"
                            min="1"
                            value={editingPriceValue}
                            onChange={(e) => setEditingPriceValue(e.target.value)}
                            onKeyDown={(e) => {
                              if (e.key === 'Enter') commitPriceEdit(product.id);
                              if (e.key === 'Escape') setEditingPriceId(null);
                            }}
                            className="w-24 px-2 py-1 text-right text-sm border border-[#C2410C] rounded bg-white"
                            autoFocus
                          />
                          <button
                            type="button"
                            onClick={() => commitPriceEdit(product.id)}
                            className="px-2 py-1 text-xs font-semibold text-white bg-[#C2410C] rounded cursor-pointer"
                          >
                            OK
                          </button>
                        </div>
                      ) : (
                        formatCurrency(product.price)
                      )}
                    </td>
                    <td className="py-3 px-4 text-xs font-semibold">
                      <span
                        className={
                          product.available ? 'text-[#15803D]' : 'text-[#B91C1C]'
                        }
                      >
                        {product.available ? 'Disponible' : 'Agotado'}
                      </span>
                    </td>
                    <td className="py-3 px-5 text-right whitespace-nowrap space-x-2">
                      {!isEditing && (
                        <button
                          type="button"
                          onClick={() => {
                            setEditingPriceId(product.id);
                            setEditingPriceValue(String(product.price));
                          }}
                          aria-label={`Editar precio de ${product.name}`}
                          className="px-2.5 py-1.5 text-xs font-semibold text-[#57534E] hover:text-[#18181B] bg-[#F1EFEA] hover:bg-[#E7E4DC] rounded-md transition-colors cursor-pointer"
                        >
                          Precio
                        </button>
                      )}
                      <button
                        type="button"
                        onClick={() => onToggleAvailability(product.id)}
                        aria-label={
                          product.available
                            ? `Marcar ${product.name} como agotado`
                            : `Activar ${product.name}`
                        }
                        className={`px-2.5 py-1.5 text-xs font-semibold rounded-md transition-colors cursor-pointer ${
                          product.available
                            ? 'text-[#B91C1C] bg-[#FEF2F2] hover:bg-[#FEE2E2]'
                            : 'text-[#15803D] bg-[#F0FDF4] hover:bg-[#DCFCE7]'
                        }`}
                      >
                        {product.available ? 'Pausar' : 'Activar'}
                      </button>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </section>
    </main>
  );
}
