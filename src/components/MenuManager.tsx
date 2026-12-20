import { Flame, Pencil, Plus, Trash2, X } from 'lucide-react';
import { useState } from 'react';
import {
  CategoryId,
  CategoryItem,
  OvenBatch,
  Product,
  STANDARD_CHICKEN_VARIANTS,
} from '../types/pos';
import {
  availableUnits,
  formatChickenCount,
  formatPolloStock,
  getPortionParent,
  formatCurrency,
  validateNewProduct,
} from '../utils/posLogic';
import { PortionFields } from './ChickenUnitsField';
import { CustomSelect } from './ui/CustomSelect';
import { TablePagination, usePagination } from './ui/TablePagination';

interface MenuManagerProps {
  products: Product[];
  categories: CategoryItem[];
  ovenAvailable: number;
  ovenCookedToday: number;
  ovenBatches: OvenBatch[];
  onAddOvenBatch: (quantity: number, note: string) => void;
  onAddProduct: (product: Omit<Product, 'id' | 'available' | 'sku'>) => void;
  onUpdateProduct: (productId: string, updates: Omit<Product, 'id' | 'sku'>) => void;
  onDeleteProduct: (productId: string) => void;
}

interface VariantToggleFieldProps {
  variants: string[];
  onChange: (next: string[]) => void;
  idPrefix: string;
}

function VariantToggleField({ variants, onChange, idPrefix }: VariantToggleFieldProps) {
  const [customVariant, setCustomVariant] = useState('');

  const toggleVariant = (label: string) => {
    const exists = variants.some((v) => v.toLowerCase() === label.toLowerCase());
    if (exists) {
      onChange(variants.filter((v) => v.toLowerCase() !== label.toLowerCase()));
    } else {
      onChange([...variants, label]);
    }
  };

  const addCustom = () => {
    const clean = customVariant.trim();
    if (!clean) return;
    if (!variants.some((v) => v.toLowerCase() === clean.toLowerCase())) {
      onChange([...variants, clean]);
    }
    setCustomVariant('');
  };

  const extraVariants = variants.filter(
    (v) =>
      !STANDARD_CHICKEN_VARIANTS.some(
        (std) => std.toLowerCase() === v.toLowerCase()
      )
  );

  return (
    <div className="space-y-2 rounded-lg border border-[#E5E2DC] bg-[#FAF9F7] p-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <span className="text-xs font-semibold text-[#57534E]">
          Variantes de presa (para elegir en POS)
        </span>
        {variants.length > 0 && (
          <button
            type="button"
            onClick={() => onChange([])}
            className="text-[11px] font-medium text-[#78716C] hover:text-[#18181B] cursor-pointer"
          >
            Quitar todas
          </button>
        )}
      </div>

      <div className="flex flex-wrap gap-2">
        {STANDARD_CHICKEN_VARIANTS.map((preset) => {
          const active = variants.some(
            (v) => v.toLowerCase() === preset.toLowerCase()
          );
          return (
            <button
              key={preset}
              type="button"
              onClick={() => toggleVariant(preset)}
              aria-pressed={active}
              className={`inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold rounded-lg border transition-colors cursor-pointer ${
                active
                  ? 'bg-[#FFF3EC] border-[#F26B21] text-[#C2410C]'
                  : 'bg-white border-[#D6D3CD] text-[#57534E] hover:border-[#A8A29E]'
              }`}
            >
              <span>{active ? '✓' : '+'}</span>
              <span>{preset}</span>
            </button>
          );
        })}

        {extraVariants.map((extra) => (
          <span
            key={extra}
            className="inline-flex items-center gap-1 px-2.5 py-1 text-xs font-semibold rounded-lg bg-[#FFF3EC] border border-[#F26B21] text-[#C2410C]"
          >
            <span>{extra}</span>
            <button
              type="button"
              onClick={() => toggleVariant(extra)}
              aria-label={`Quitar variante ${extra}`}
              className="hover:text-[#9A3412] cursor-pointer"
            >
              <X className="w-3 h-3" />
            </button>
          </span>
        ))}
      </div>

      <div className="flex items-center gap-1.5">
        <label htmlFor={`${idPrefix}-custom-variant`} className="sr-only">
          Otra variante personalizada
        </label>
        <input
          id={`${idPrefix}-custom-variant`}
          type="text"
          value={customVariant}
          onChange={(e) => setCustomVariant(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === 'Enter') {
              e.preventDefault();
              addCustom();
            }
          }}
          placeholder="Otra variante opcional..."
          className="flex-1 px-2.5 py-1 text-xs bg-white border border-[#D6D3CD] rounded-md text-[#18181B] placeholder:text-[#78716C] focus:outline-none focus:border-[#C2410C]"
        />
        <button
          type="button"
          onClick={addCustom}
          className="px-2.5 py-1 text-xs font-semibold text-[#18181B] bg-white border border-[#D6D3CD] hover:bg-[#F1EFEA] rounded-md cursor-pointer"
        >
          Añadir
        </button>
      </div>
    </div>
  );
}

export function MenuManager({
  products,
  categories,
  ovenAvailable,
  ovenCookedToday,
  ovenBatches,
  onAddOvenBatch,
  onAddProduct,
  onUpdateProduct,
  onDeleteProduct,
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
  const [portionOfId, setPortionOfId] = useState('');
  const [variants, setVariants] = useState<string[]>([]);
  const [productErrors, setProductErrors] = useState<string[]>([]);

  // Edit Modal State
  const [editingProduct, setEditingProduct] = useState<Product | null>(null);
  const [editName, setEditName] = useState('');
  const [editDescription, setEditDescription] = useState('');
  const [editCategory, setEditCategory] = useState<CategoryId>('pollos');
  const [editPrice, setEditPrice] = useState('');
  const [editCost, setEditCost] = useState('');
  const [editStock, setEditStock] = useState('');
  const [editMinStock, setEditMinStock] = useState('');
  const [editChickenUnits, setEditChickenUnits] = useState('0');
  const [editPortionOfId, setEditPortionOfId] = useState('');
  const [editAvailable, setEditAvailable] = useState(true);
  const [editVariants, setEditVariants] = useState<string[]>([]);
  const [editErrors, setEditErrors] = useState<string[]>([]);

  // Delete confirm State
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);

  const catalogPagination = usePagination(products, 10);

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

    const createErrors = [...validation.errors];
    if (portionOfId && !(parsedUnits > 0)) {
      createErrors.push('Elige cuánto del producto principal consume esta porción.');
    }
    if (createErrors.length > 0) {
      setProductErrors(createErrors);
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
      portionOfId: portionOfId || undefined,
      supportsCutNotes: category === 'pollos' || category === 'combos',
      variants: variants.length > 0 ? variants : undefined,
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
    setPortionOfId('');
    setVariants([]);
  };

  const openEditModal = (product: Product) => {
    setEditingProduct(product);
    setEditName(product.name);
    setEditDescription(product.description);
    setEditCategory(product.category);
    setEditPrice(String(product.price));
    setEditCost(String(product.cost));
    setEditStock(String(product.stock));
    setEditMinStock(String(product.minStock));
    setEditChickenUnits(String(product.chickenUnits));
    setEditPortionOfId(product.portionOfId ?? '');
    setEditAvailable(product.available);
    setEditVariants(product.variants ? [...product.variants] : []);
    setEditErrors([]);
  };

  const handleEditSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingProduct) return;

    const parsedPrice = parseFloat(editPrice);
    const parsedCost = parseFloat(editCost);
    const parsedStock = parseFloat(editStock);
    const parsedMinStock = parseFloat(editMinStock);
    const parsedUnits = parseFloat(editChickenUnits);

    const validation = validateNewProduct({
      name: editName,
      description: editDescription,
      category: editCategory,
      price: parsedPrice,
      chickenUnits: parsedUnits,
    });

    const extraErrors = [...validation.errors];
    if (!Number.isFinite(parsedStock) || parsedStock < 0) {
      extraErrors.push('El stock actual debe ser 0 o mayor.');
    }
    if (!Number.isFinite(parsedMinStock) || parsedMinStock < 0) {
      extraErrors.push('El stock mínimo debe ser 0 o mayor.');
    }
    if (editPortionOfId && !(parsedUnits > 0)) {
      extraErrors.push('Elige cuánto del producto principal consume esta porción.');
    }

    if (extraErrors.length > 0) {
      setEditErrors(extraErrors);
      return;
    }

    onUpdateProduct(editingProduct.id, {
      name: editName.trim(),
      description: editDescription.trim() || 'Preparado al momento en asadero.',
      category: editCategory,
      price: Math.round(parsedPrice * 100) / 100,
      cost:
        Number.isFinite(parsedCost) && parsedCost >= 0
          ? Math.round(parsedCost * 100) / 100
          : Math.round(parsedPrice * 0.45 * 100) / 100,
      stock: Math.round(parsedStock * 1000) / 1000,
      minStock: Math.round(parsedMinStock * 1000) / 1000,
      chickenUnits: parsedUnits,
      portionOfId: editPortionOfId || undefined,
      available: editAvailable,
      imageUrl: editingProduct.imageUrl,
      visualVariant: editingProduct.visualVariant,
      supportsCutNotes: editCategory === 'pollos' || editCategory === 'combos',
      variants: editVariants.length > 0 ? editVariants : undefined,
    });
    setEditingProduct(null);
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
                  placeholder="Ej. Maduros Fritos con Queso"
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
                <CustomSelect
                  id="new-prod-category"
                  value={category}
                  onChange={(val) => setCategory(val as CategoryId)}
                  options={categories.map((c) => ({
                    value: c.id,
                    label: c.label,
                  }))}
                />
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
                placeholder="Ej. Porción de plátano maduro frito con queso criollo"
                className="w-full px-3 py-2 text-sm bg-white border border-[#D6D3CD] rounded-lg text-[#18181B] placeholder:text-[#78716C] focus:outline-none focus:border-[#C2410C]"
              />
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div>
                <label
                  htmlFor="new-prod-price"
                  className="block text-xs font-semibold text-[#57534E] mb-1"
                >
                  Precio (USD) *
                </label>
                <input
                  id="new-prod-price"
                  type="number"
                  step="0.01"
                  min="0"
                  value={price}
                  onChange={(e) => {
                    setPrice(e.target.value);
                    setProductErrors([]);
                  }}
                  placeholder="4.50"
                  className="w-full px-3 py-2 text-sm font-mono tabular-nums bg-white border border-[#D6D3CD] rounded-lg text-[#18181B] placeholder:text-[#78716C] focus:outline-none focus:border-[#C2410C]"
                />
              </div>

              <PortionFields
                idPrefix="new-prod"
                products={products}
                portionOfId={portionOfId}
                onPortionOfIdChange={setPortionOfId}
                units={chickenUnits}
                onUnitsChange={setChickenUnits}
              />
            </div>

            <VariantToggleField
              idPrefix="new-prod"
              variants={variants}
              onChange={setVariants}
            />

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
            Edita productos, asigna variantes o elimínalos del catálogo
          </span>
        </div>

        {/* Mobile Catalog Cards (< md) */}
        <div className="md:hidden divide-y divide-[#F1EFEA]">
          {catalogPagination.pageItems.map((product) => {
            const catLabel =
              categories.find((c) => c.id === product.category)?.label ??
              product.category;
            const portionParent = getPortionParent(product, products);
            const isMainProduct = products.some((p) => getPortionParent(p, products)?.id === product.id);
            const lowStock = !portionParent && product.stock <= product.minStock;
            const isConfirmingDelete = confirmDeleteId === product.id;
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
                    {product.variants && product.variants.length > 0 && (
                      <div className="flex flex-wrap gap-1 mt-1">
                        {product.variants.map((v) => (
                          <span
                            key={v}
                            className="px-1.5 py-0.5 text-[10px] font-semibold rounded bg-[#FFF3EC] text-[#C2410C] border border-[#FED7AA]"
                          >
                            {v}
                          </span>
                        ))}
                      </div>
                    )}
                  </div>
                  <span className="font-mono tabular-nums text-sm font-bold text-[#18181B] shrink-0">
                    {formatCurrency(product.price)}
                  </span>
                </div>

                <div className="flex items-center justify-between gap-2 text-xs">
                  <div className="flex items-center gap-2">
                    <span className="font-mono tabular-nums">
                      Stock:{' '}
                      <strong className={lowStock ? 'text-[#B91C1C]' : 'text-[#18181B]'}>
                        {portionParent
                          ? availableUnits(product, products)
                          : isMainProduct
                          ? formatPolloStock(product.stock)
                          : product.stock}
                      </strong>
                      <span className="text-[#9CA3AF]">
                        {portionParent ? ` (de ${portionParent.name})` : `/${product.minStock}`}
                      </span>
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
                    <button
                      type="button"
                      onClick={() => openEditModal(product)}
                      className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-semibold text-[#18181B] bg-[#F1EFEA] hover:bg-[#E7E4DC] rounded-md cursor-pointer"
                    >
                      <Pencil className="w-3 h-3" aria-hidden="true" />
                      <span>Editar</span>
                    </button>
                    {isConfirmingDelete ? (
                      <>
                        <button
                          type="button"
                          onClick={() => {
                            onDeleteProduct(product.id);
                            setConfirmDeleteId(null);
                          }}
                          className="px-2.5 py-1.5 text-xs font-semibold text-white bg-[#B91C1C] hover:bg-[#991B1B] rounded-md cursor-pointer"
                        >
                          Confirmar
                        </button>
                        <button
                          type="button"
                          onClick={() => setConfirmDeleteId(null)}
                          className="px-2 py-1.5 text-xs font-semibold text-[#57534E] bg-[#F3F4F6] rounded-md cursor-pointer"
                        >
                          No
                        </button>
                      </>
                    ) : (
                      <button
                        type="button"
                        onClick={() => setConfirmDeleteId(product.id)}
                        className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-semibold text-[#B91C1C] bg-[#FEF2F2] hover:bg-[#FEE2E2] rounded-md cursor-pointer"
                      >
                        <Trash2 className="w-3 h-3" aria-hidden="true" />
                        <span>Eliminar</span>
                      </button>
                    )}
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
                <th className="py-3 px-4">Porción de</th>
                <th className="py-3 px-4 text-right">Precio</th>
                <th className="py-3 px-4">Estado</th>
                <th className="py-3 px-5 text-right">Acciones</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#F1EFEA] text-sm">
              {catalogPagination.pageItems.map((product) => {
                const catLabel =
                  categories.find((c) => c.id === product.category)?.label ??
                  product.category;
                const portionParent = getPortionParent(product, products);
                const isMainProduct = products.some((p) => getPortionParent(p, products)?.id === product.id);
                const lowStock = !portionParent && product.stock <= product.minStock;
                const isConfirmingDelete = confirmDeleteId === product.id;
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
                      {product.variants && product.variants.length > 0 && (
                        <div className="flex flex-wrap gap-1 mt-1">
                          {product.variants.map((v) => (
                            <span
                              key={v}
                              className="px-1.5 py-0.5 text-[10px] font-semibold rounded bg-[#FFF3EC] text-[#C2410C] border border-[#FED7AA]"
                            >
                              {v}
                            </span>
                          ))}
                        </div>
                      )}
                    </td>
                    <td className="py-3 px-4 text-xs text-[#57534E]">
                      {catLabel}
                    </td>
                    <td className="py-3 px-4 text-right font-mono tabular-nums text-xs">
                      <span className={lowStock ? 'font-bold text-[#B91C1C]' : 'font-semibold text-[#18181B]'}>
                        {portionParent
                          ? availableUnits(product, products)
                          : isMainProduct
                          ? formatPolloStock(product.stock)
                          : product.stock}
                      </span>
                      <span className="text-[#9CA3AF]">
                        {portionParent ? ' disp.' : ` / ${product.minStock}`}
                      </span>
                    </td>
                    <td className="py-3 px-4 text-xs font-mono tabular-nums text-[#57534E]">
                      {portionParent
                        ? `${formatChickenCount(product.chickenUnits).replace(/ pollos?$/, '')} de ${portionParent.name}`
                        : '—'}
                    </td>
                    <td className="py-3 px-4 text-right font-mono tabular-nums font-semibold text-[#18181B]">
                      {formatCurrency(product.price)}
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
                    <td className="py-3 px-5 text-right whitespace-nowrap space-x-1.5">
                      <button
                        type="button"
                        onClick={() => openEditModal(product)}
                        aria-label={`Editar producto ${product.name}`}
                        className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-semibold text-[#18181B] hover:bg-[#E7E4DC] bg-[#F1EFEA] rounded-md transition-colors cursor-pointer"
                      >
                        <Pencil className="w-3.5 h-3.5" aria-hidden="true" />
                        <span>Editar</span>
                      </button>
                      {isConfirmingDelete ? (
                        <>
                          <button
                            type="button"
                            onClick={() => {
                              onDeleteProduct(product.id);
                              setConfirmDeleteId(null);
                            }}
                            className="px-2.5 py-1.5 text-xs font-semibold text-white bg-[#B91C1C] hover:bg-[#991B1B] rounded-md transition-colors cursor-pointer"
                          >
                            Confirmar
                          </button>
                          <button
                            type="button"
                            onClick={() => setConfirmDeleteId(null)}
                            className="px-2 py-1.5 text-xs font-semibold text-[#57534E] bg-[#F1EFEA] hover:bg-[#E7E4DC] rounded-md transition-colors cursor-pointer"
                          >
                            Cancelar
                          </button>
                        </>
                      ) : (
                        <button
                          type="button"
                          onClick={() => setConfirmDeleteId(product.id)}
                          aria-label={`Eliminar producto ${product.name}`}
                          className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-semibold text-[#B91C1C] bg-[#FEF2F2] hover:bg-[#FEE2E2] rounded-md transition-colors cursor-pointer"
                        >
                          <Trash2 className="w-3.5 h-3.5" aria-hidden="true" />
                          <span>Eliminar</span>
                        </button>
                      )}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>

        <TablePagination
          page={catalogPagination.page}
          totalPages={catalogPagination.totalPages}
          totalItems={catalogPagination.totalItems}
          startIndex={catalogPagination.startIndex}
          endIndex={catalogPagination.endIndex}
          onPageChange={catalogPagination.setPage}
          itemLabel="productos"
        />
      </section>

      {/* Edit Product Modal */}
      {editingProduct && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="edit-product-modal-title"
          className="fixed inset-0 z-50 bg-[#18181B]/50 flex items-center justify-center p-3 sm:p-4"
        >
          <div className="bg-white border border-[#E5E2DC] rounded-2xl w-full max-w-xl max-h-[94dvh] flex flex-col overflow-hidden shadow-xl">
            <div className="px-5 py-3.5 border-b border-[#E5E2DC] flex items-center justify-between gap-3 shrink-0">
              <div>
                <h2
                  id="edit-product-modal-title"
                  className="text-base font-bold text-[#18181B]"
                >
                  Editar producto #{editingProduct.sku}
                </h2>
                <p className="text-xs text-[#57534E]">
                  Actualiza precio, existencias, disponibilidad y variantes.
                </p>
              </div>
              <button
                type="button"
                onClick={() => setEditingProduct(null)}
                aria-label="Cerrar edición de producto"
                className="p-1.5 text-[#57534E] hover:text-[#18181B] rounded-lg hover:bg-[#F1EFEA] cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <form onSubmit={handleEditSubmit} className="p-4 sm:p-5 space-y-3.5 overflow-y-auto" noValidate>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label htmlFor="edit-prod-name" className="block text-xs font-semibold text-[#57534E] mb-1">
                    Nombre *
                  </label>
                  <input
                    id="edit-prod-name"
                    type="text"
                    value={editName}
                    onChange={(e) => {
                      setEditName(e.target.value);
                      setEditErrors([]);
                    }}
                    className="w-full px-3 py-2 text-sm bg-white border border-[#D6D3CD] rounded-lg text-[#18181B] focus:outline-none focus:border-[#C2410C]"
                  />
                </div>

                <div>
                  <label htmlFor="edit-prod-cat" className="block text-xs font-semibold text-[#57534E] mb-1">
                    Categoría
                  </label>
                  <CustomSelect
                    id="edit-prod-cat"
                    value={editCategory}
                    onChange={(val) => setEditCategory(val as CategoryId)}
                    options={categories.map((c) => ({
                      value: c.id,
                      label: c.label,
                    }))}
                  />
                </div>
              </div>

              <div>
                <label htmlFor="edit-prod-desc" className="block text-xs font-semibold text-[#57534E] mb-1">
                  Descripción
                </label>
                <input
                  id="edit-prod-desc"
                  type="text"
                  value={editDescription}
                  onChange={(e) => setEditDescription(e.target.value)}
                  className="w-full px-3 py-2 text-sm bg-white border border-[#D6D3CD] rounded-lg text-[#18181B] focus:outline-none focus:border-[#C2410C]"
                />
              </div>

              <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
                <div>
                  <label htmlFor="edit-prod-price" className="block text-xs font-semibold text-[#57534E] mb-1">
                    Precio (USD) *
                  </label>
                  <input
                    id="edit-prod-price"
                    type="number"
                    step="0.01"
                    min="0"
                    value={editPrice}
                    onChange={(e) => {
                      setEditPrice(e.target.value);
                      setEditErrors([]);
                    }}
                    className="w-full px-3 py-2 text-sm font-mono tabular-nums bg-white border border-[#D6D3CD] rounded-lg text-[#18181B] focus:outline-none focus:border-[#C2410C]"
                  />
                </div>

                <div>
                  <label htmlFor="edit-prod-cost" className="block text-xs font-semibold text-[#57534E] mb-1">
                    Costo (USD)
                  </label>
                  <input
                    id="edit-prod-cost"
                    type="number"
                    step="0.01"
                    min="0"
                    value={editCost}
                    onChange={(e) => setEditCost(e.target.value)}
                    className="w-full px-3 py-2 text-sm font-mono tabular-nums bg-white border border-[#D6D3CD] rounded-lg text-[#18181B] focus:outline-none focus:border-[#C2410C]"
                  />
                </div>

                <div>
                  <label htmlFor="edit-prod-stock" className="block text-xs font-semibold text-[#57534E] mb-1">
                    Stock
                  </label>
                  <input
                    id="edit-prod-stock"
                    type="number"
                    step="any"
                    min="0"
                    disabled={!!editPortionOfId}
                    title={editPortionOfId ? 'Esta porción descuenta del stock de su producto principal' : undefined}
                    value={editStock}
                    onChange={(e) => setEditStock(e.target.value)}
                    className="w-full px-3 py-2 text-sm font-mono tabular-nums bg-white border border-[#D6D3CD] rounded-lg text-[#18181B] focus:outline-none focus:border-[#C2410C]"
                  />
                </div>

                <div>
                  <label htmlFor="edit-prod-minstock" className="block text-xs font-semibold text-[#57534E] mb-1">
                    Stock mín.
                  </label>
                  <input
                    id="edit-prod-minstock"
                    type="number"
                    step="any"
                    min="0"
                    disabled={!!editPortionOfId}
                    value={editMinStock}
                    onChange={(e) => setEditMinStock(e.target.value)}
                    className="w-full px-3 py-2 text-sm font-mono tabular-nums bg-white border border-[#D6D3CD] rounded-lg text-[#18181B] focus:outline-none focus:border-[#C2410C]"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <PortionFields
                  idPrefix="edit-prod"
                  products={products}
                  selfId={editingProduct?.id}
                  portionOfId={editPortionOfId}
                  onPortionOfIdChange={setEditPortionOfId}
                  units={editChickenUnits}
                  onUnitsChange={setEditChickenUnits}
                />

                <div>
                  <label htmlFor="edit-prod-status" className="block text-xs font-semibold text-[#57534E] mb-1">
                    Disponibilidad en POS
                  </label>
                  <CustomSelect
                    id="edit-prod-status"
                    value={editAvailable ? 'disponible' : 'agotado'}
                    onChange={(val) => setEditAvailable(val === 'disponible')}
                    options={[
                      { value: 'disponible', label: 'Disponible' },
                      { value: 'agotado', label: 'Agotado' },
                    ]}
                  />
                </div>
              </div>

              <VariantToggleField
                idPrefix="edit-prod"
                variants={editVariants}
                onChange={setEditVariants}
              />

              {editErrors.length > 0 && (
                <div
                  role="alert"
                  className="bg-[#FEF2F2] border border-[#FECACA] rounded-lg p-3 space-y-1"
                >
                  {editErrors.map((err) => (
                    <p key={err} className="text-xs font-medium text-[#B91C1C]">
                      {err}
                    </p>
                  ))}
                </div>
              )}

              <div className="pt-2 flex items-center justify-end gap-2.5 border-t border-[#F1EFEA]">
                <button
                  type="button"
                  onClick={() => setEditingProduct(null)}
                  className="px-4 py-2 text-xs sm:text-sm font-semibold text-[#57534E] bg-[#F1EFEA] hover:bg-[#E7E4DC] rounded-lg cursor-pointer"
                >
                  Cancelar
                </button>
                <button
                  type="submit"
                  className="px-5 py-2 text-xs sm:text-sm font-semibold text-white bg-[#C2410C] hover:bg-[#9A3412] rounded-lg cursor-pointer"
                >
                  Guardar cambios
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </main>
  );
}
