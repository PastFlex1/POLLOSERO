import { Pencil, Plus, Trash2, X } from 'lucide-react';
import { useEffect, useMemo, useState } from 'react';
import {
  CategoryId,
  ComboItem,
  CategoryItem,
  Product,
  STANDARD_CHICKEN_VARIANTS,
} from '../types/pos';
import {
  availableUnits,
  formatChickenCount,
  formatPolloStock,
  getPortionParent,
  isChickenProduct,
  isCombo,
  describeCombo,
  formatCurrency,
  validateNewProduct,
} from '../utils/posLogic';
import { PortionFields } from './ChickenUnitsField';
import { ComboItemsField, validateComboItems } from './ComboItemsField';
import { ProductImageField } from './ProductImageField';
import { ProductVisual } from './ProductVisual';
import { CustomSelect } from './ui/CustomSelect';
import { TablePagination, usePagination } from './ui/TablePagination';

interface MenuManagerProps {
  products: Product[];
  categories: CategoryItem[];
  onAddProduct: (product: Omit<Product, 'id' | 'sku' | 'available'> & { available?: boolean }) => void;
  onUpdateProduct: (productId: string, updates: Omit<Product, 'id' | 'sku'>) => void;
  onDeleteProduct: (productId: string) => void;
}

const CUSTOM_VARIANTS_STORAGE_KEY = 'pollosero_custom_variants_v1';

function loadSavedCustomVariants(): string[] {
  try {
    const raw = window.localStorage.getItem(CUSTOM_VARIANTS_STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw) as unknown;
    return Array.isArray(parsed)
      ? parsed.filter((v): v is string => typeof v === 'string' && v.trim().length > 0)
      : [];
  } catch {
    return [];
  }
}

function persistCustomVariants(list: string[]) {
  try {
    window.localStorage.setItem(CUSTOM_VARIANTS_STORAGE_KEY, JSON.stringify(list));
  } catch {
    // Ignore storage quota errors
  }
}

interface VariantToggleFieldProps {
  variants: string[];
  presetVariants: string[];
  removablePresets: Set<string>;
  onChange: (next: string[]) => void;
  onAddPreset: (label: string) => void;
  onRemovePreset: (label: string) => void;
  idPrefix: string;
}

function VariantToggleField({
  variants,
  presetVariants,
  removablePresets,
  onChange,
  onAddPreset,
  onRemovePreset,
  idPrefix,
}: VariantToggleFieldProps) {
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
    onAddPreset(clean);
    if (!variants.some((v) => v.toLowerCase() === clean.toLowerCase())) {
      onChange([...variants, clean]);
    }
    setCustomVariant('');
  };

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
        {presetVariants.map((preset) => {
          const active = variants.some(
            (v) => v.toLowerCase() === preset.toLowerCase()
          );
          const canRemove = removablePresets.has(preset.toLowerCase());
          return (
            <div
              key={preset}
              className={`inline-flex items-center rounded-lg border transition-colors ${
                active
                  ? 'bg-[#FFF3EC] border-[#F26B21] text-[#C2410C]'
                  : 'bg-white border-[#D6D3CD] text-[#57534E] hover:border-[#A8A29E]'
              }`}
            >
              <button
                type="button"
                onClick={() => toggleVariant(preset)}
                aria-pressed={active}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold cursor-pointer"
              >
                <span>{active ? '✓' : '+'}</span>
                <span>{preset}</span>
              </button>
              {canRemove && (
                <button
                  type="button"
                  onClick={() => onRemovePreset(preset)}
                  title={`Eliminar variante "${preset}"`}
                  aria-label={`Eliminar variante ${preset}`}
                  className="pr-2 pl-0.5 py-1.5 opacity-60 hover:opacity-100 cursor-pointer"
                >
                  <X className="w-3 h-3" />
                </button>
              )}
            </div>
          );
        })}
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
  onAddProduct,
  onUpdateProduct,
  onDeleteProduct,
}: MenuManagerProps) {
  // Shared Create / Edit Product Modal State
  const [modalOpen, setModalOpen] = useState(false);
  const [editingProduct, setEditingProduct] = useState<Product | null>(null);
  const [formName, setFormName] = useState('');
  const [formDescription, setFormDescription] = useState('');
  const [formCategory, setFormCategory] = useState<CategoryId>('pollos');
  const [formPrice, setFormPrice] = useState('');
  const [formCost, setFormCost] = useState('');
  const [formStock, setFormStock] = useState('20');
  const [formMinStock, setFormMinStock] = useState('6');
  const [formChickenUnits, setFormChickenUnits] = useState('0');
  const [formPortionOfId, setFormPortionOfId] = useState('');
  const [formIsCombo, setFormIsCombo] = useState(false);
  const [formComboItems, setFormComboItems] = useState<ComboItem[]>([]);
  const [formAvailable, setFormAvailable] = useState(true);
  const [formHideInPos, setFormHideInPos] = useState(false);
  const [formImageUrl, setFormImageUrl] = useState('');
  const [formVariants, setFormVariants] = useState<string[]>([]);
  const [formErrors, setFormErrors] = useState<string[]>([]);
  const [savedCustomVariants, setSavedCustomVariants] = useState<string[]>(loadSavedCustomVariants);

  // Delete confirm State
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);

  const catalogPagination = usePagination(products, 10);

  const { allVariantPresets, removablePresets } = useMemo(() => {
    const seen = new Set<string>();
    const list: string[] = [];
    const pushUnique = (label: string) => {
      const clean = label.trim();
      if (!clean) return;
      const key = clean.toLowerCase();
      if (seen.has(key)) return;
      seen.add(key);
      list.push(clean);
    };
    STANDARD_CHICKEN_VARIANTS.forEach(pushUnique);
    savedCustomVariants.forEach(pushUnique);
    products.forEach((p) => (p.variants ?? []).forEach(pushUnique));
    formVariants.forEach(pushUnique);

    const stdSet = new Set(STANDARD_CHICKEN_VARIANTS.map((v) => v.toLowerCase()));
    const usedByOthers = new Set<string>();
    products.forEach((p) => {
      if (p.id === editingProduct?.id) return;
      (p.variants ?? []).forEach((v) => usedByOthers.add(v.toLowerCase()));
    });
    const removable = new Set<string>();
    list.forEach((v) => {
      const key = v.toLowerCase();
      if (!stdSet.has(key) && !usedByOthers.has(key)) {
        removable.add(key);
      }
    });

    return { allVariantPresets: list, removablePresets: removable };
  }, [savedCustomVariants, products, formVariants, editingProduct]);

  const registerCustomVariant = (label: string) => {
    const clean = label.trim();
    if (!clean) return;
    setSavedCustomVariants((prev) => {
      if (prev.some((v) => v.toLowerCase() === clean.toLowerCase())) return prev;
      if (STANDARD_CHICKEN_VARIANTS.some((v) => v.toLowerCase() === clean.toLowerCase())) {
        return prev;
      }
      const next = [...prev, clean];
      persistCustomVariants(next);
      return next;
    });
  };

  const removeCustomVariant = (label: string) => {
    const key = label.toLowerCase();
    setSavedCustomVariants((prev) => {
      const next = prev.filter((v) => v.toLowerCase() !== key);
      persistCustomVariants(next);
      return next;
    });
    setFormVariants((prev) => prev.filter((v) => v.toLowerCase() !== key));
  };

  useEffect(() => {
    if (!modalOpen) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setModalOpen(false);
        setEditingProduct(null);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [modalOpen]);

  const closeModal = () => {
    setModalOpen(false);
    setEditingProduct(null);
    setFormErrors([]);
  };

  const openCreateModal = () => {
    setEditingProduct(null);
    setFormName('');
    setFormDescription('');
    setFormCategory('pollos');
    setFormPrice('');
    setFormCost('');
    setFormStock('20');
    setFormMinStock('6');
    setFormChickenUnits('0');
    setFormPortionOfId('');
    setFormIsCombo(false);
    setFormComboItems([]);
    setFormAvailable(true);
    setFormHideInPos(false);
    setFormImageUrl('');
    setFormVariants([]);
    setFormErrors([]);
    setModalOpen(true);
  };

  const openEditModal = (product: Product) => {
    setEditingProduct(product);
    setFormName(product.name);
    setFormDescription(product.description);
    setFormCategory(product.category);
    setFormPrice(String(product.price));
    setFormCost(String(product.cost));
    setFormStock(String(product.stock));
    setFormMinStock(String(product.minStock));
    setFormChickenUnits(String(product.chickenUnits));
    setFormPortionOfId(product.portionOfId ?? '');
    setFormIsCombo(isCombo(product));
    setFormComboItems(product.comboItems ? product.comboItems.map((it) => ({ ...it })) : []);
    setFormAvailable(product.available);
    setFormHideInPos(Boolean(product.hideInPos));
    setFormImageUrl(product.imageUrl ?? '');
    setFormVariants(product.variants ? [...product.variants] : []);
    setFormErrors([]);
    setModalOpen(true);
  };

  const handleProductSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const parsedPrice =
      formHideInPos && formPrice.trim() === '' ? 0 : parseFloat(formPrice);
    const parsedCost = parseFloat(formCost);
    const parsedStock = parseFloat(formStock);
    const parsedMinStock = parseFloat(formMinStock);
    const parsedUnits = parseFloat(formChickenUnits);

    const validation = validateNewProduct({
      name: formName,
      description: formDescription,
      category: formCategory,
      price: parsedPrice,
      chickenUnits: parsedUnits,
      allowZeroPrice: formHideInPos,
    });

    const extraErrors = [...validation.errors];
    if (!Number.isFinite(parsedStock) || parsedStock < 0) {
      extraErrors.push('El stock actual debe ser 0 o mayor.');
    }
    if (!Number.isFinite(parsedMinStock) || parsedMinStock < 0) {
      extraErrors.push('El stock mínimo debe ser 0 o mayor.');
    }
    if (formIsCombo) {
      extraErrors.push(...validateComboItems(formComboItems));
      if (editingProduct && products.some((p) => p.comboItems?.some((it) => it.productId === editingProduct.id))) {
        extraErrors.push('Este producto forma parte de otro combo: no puede ser un combo a la vez.');
      }
    } else if (formPortionOfId && !(parsedUnits > 0)) {
      extraErrors.push('Elige cuánto del producto principal consume esta porción.');
    }

    if (extraErrors.length > 0) {
      setFormErrors(extraErrors);
      return;
    }

    formVariants.forEach(registerCustomVariant);

    const cleanPrice = Math.round(parsedPrice * 100) / 100;
    const cleanCost =
      Number.isFinite(parsedCost) && parsedCost >= 0
        ? Math.round(parsedCost * 100) / 100
        : Math.round(cleanPrice * 0.45 * 100) / 100;
    const cleanStock = Math.round(parsedStock * 1000) / 1000;
    const cleanMinStock = Math.round(parsedMinStock * 1000) / 1000;
    const commonData = {
      name: formName.trim(),
      description: formDescription.trim(),
      category: formCategory,
      price: cleanPrice,
      cost: cleanCost,
      stock: cleanStock,
      minStock: cleanMinStock,
      chickenUnits: formIsCombo ? 0 : parsedUnits,
      portionOfId: !formIsCombo && formPortionOfId ? formPortionOfId : undefined,
      comboItems: formIsCombo ? formComboItems : undefined,
      available: formHideInPos ? true : formAvailable,
      hideInPos: formHideInPos ? true : undefined,
      supportsCutNotes: formCategory === 'pollos' || formCategory === 'combos',
      variants: formVariants.length > 0 ? formVariants : undefined,
    };

    const cleanImageUrl = formImageUrl.trim() || undefined;
    if (editingProduct) {
      onUpdateProduct(editingProduct.id, {
        ...commonData,
        imageUrl: cleanImageUrl,
        visualVariant: editingProduct.visualVariant,
      });
    } else {
      onAddProduct({
        ...commonData,
        imageUrl: cleanImageUrl,
        visualVariant:
          formCategory === 'bebidas'
            ? 'horchata'
            : formCategory === 'guarniciones'
            ? 'rice'
            : formCategory === 'extras'
            ? 'salsa'
            : 'quarter_chicken',
      });
    }

    closeModal();
  };

  return (
    <main className="max-w-[1440px] mx-auto px-4 sm:px-6 py-6 space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-3">
        <div>
          <h1 className="font-display text-2xl font-bold tracking-tight text-[#18181B]">
            Inventario y catálogo de productos
          </h1>
          <p className="text-sm text-[#57534E] mt-1">
            Administra existencias, costos, variantes, disponibilidad y precios del catálogo.
          </p>
        </div>

        <button
          type="button"
          onClick={openCreateModal}
          className="inline-flex items-center justify-center gap-1.5 py-2.5 px-4 text-sm font-semibold text-white bg-[#F26B21] hover:bg-[#EA580C] rounded-xl transition-colors cursor-pointer self-start sm:self-auto"
        >
          <Plus className="w-4 h-4" aria-hidden="true" />
          <span>Nuevo producto</span>
        </button>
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
            const isChickenMain = isMainProduct && isChickenProduct(product);
            const lowStock = !portionParent && !isCombo(product) && product.stock <= product.minStock;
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
                        {portionParent || isCombo(product)
                          ? availableUnits(product, products)
                          : isChickenMain
                          ? formatPolloStock(product.stock)
                          : product.stock}
                      </strong>
                      <span className="text-[#9CA3AF]">
                        {portionParent ? ` (de ${portionParent.name})` : isCombo(product) ? ' combos' : `/${product.minStock}`}
                      </span>
                    </span>
                    <span
                      className={`font-semibold ${
                        product.hideInPos
                          ? 'text-[#57534E]'
                          : product.available
                          ? 'text-[#15803D]'
                          : 'text-[#B91C1C]'
                      }`}
                    >
                      ·{' '}
                      {product.hideInPos
                        ? 'Solo insumo'
                        : product.available
                        ? 'Disponible'
                        : 'Agotado'}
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
                <th className="py-3 px-4">Porción / combo</th>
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
                const isChickenMain = isMainProduct && isChickenProduct(product);
                const lowStock = !portionParent && !isCombo(product) && product.stock <= product.minStock;
                const isConfirmingDelete = confirmDeleteId === product.id;
                return (
                  <tr
                    key={product.id}
                    className="hover:bg-[#FAF9F7]/70 transition-colors"
                  >
                    <td className="py-3 px-5">
                      <div className="flex items-center gap-3">
                        <div className="w-11 h-8 rounded-md overflow-hidden border border-[#E5E2DC] bg-[#FAF9F7] shrink-0">
                          <ProductVisual product={product} />
                        </div>
                        <div className="min-w-0">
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
                        </div>
                      </div>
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
                        {portionParent || isCombo(product)
                          ? availableUnits(product, products)
                          : isChickenMain
                          ? formatPolloStock(product.stock)
                          : product.stock}
                      </span>
                      <span className="text-[#9CA3AF]">
                        {portionParent || isCombo(product) ? ' disp.' : ` / ${product.minStock}`}
                      </span>
                    </td>
                    <td className="py-3 px-4 text-xs font-mono tabular-nums text-[#57534E]">
                      {portionParent
                        ? `${formatChickenCount(product.chickenUnits).replace(/ pollos?$/, '')} de ${portionParent.name}`
                        : isCombo(product)
                        ? `Combo: ${describeCombo(product, products)}`
                        : '—'}
                    </td>
                    <td className="py-3 px-4 text-right font-mono tabular-nums font-semibold text-[#18181B]">
                      {formatCurrency(product.price)}
                    </td>
                    <td className="py-3 px-4 text-xs font-semibold">
                      <span
                        className={
                          product.hideInPos
                            ? 'text-[#57534E]'
                            : product.available
                            ? 'text-[#15803D]'
                            : 'text-[#B91C1C]'
                        }
                      >
                        {product.hideInPos
                          ? 'Solo insumo'
                          : product.available
                          ? 'Disponible'
                          : 'Agotado'}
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

      {/* Create / Edit Product Modal */}
      {modalOpen && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="product-modal-title"
          className="fixed inset-0 z-50 bg-[#18181B]/50 flex items-center justify-center p-3 sm:p-4"
        >
          <div className="bg-white border border-[#E5E2DC] rounded-2xl w-full max-w-xl max-h-[94dvh] flex flex-col overflow-hidden shadow-xl">
            <div className="px-5 py-3.5 border-b border-[#E5E2DC] flex items-center justify-between gap-3 shrink-0">
              <div>
                <h2
                  id="product-modal-title"
                  className="text-base font-bold text-[#18181B]"
                >
                  {editingProduct ? `Editar producto #${editingProduct.sku}` : 'Nuevo producto'}
                </h2>
                <p className="text-xs text-[#57534E]">
                  {editingProduct
                    ? 'Actualiza precio, existencias, disponibilidad y variantes.'
                    : 'Registra precio, costo, existencias, disponibilidad y variantes.'}
                </p>
              </div>
              <button
                type="button"
                onClick={closeModal}
                aria-label="Cerrar formulario de producto"
                className="p-1.5 text-[#57534E] hover:text-[#18181B] rounded-lg hover:bg-[#F1EFEA] cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <form onSubmit={handleProductSubmit} className="p-4 sm:p-5 space-y-3.5 overflow-y-auto" noValidate>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label htmlFor="modal-prod-name" className="block text-xs font-semibold text-[#57534E] mb-1">
                    Nombre *
                  </label>
                  <input
                    id="modal-prod-name"
                    type="text"
                    value={formName}
                    onChange={(e) => {
                      setFormName(e.target.value);
                      setFormErrors([]);
                    }}
                    placeholder="Ej. Maduros Fritos con Queso"
                    className="w-full px-3 py-2 text-sm bg-white border border-[#D6D3CD] rounded-lg text-[#18181B] placeholder:text-[#78716C] focus:outline-none focus:border-[#C2410C]"
                  />
                </div>

                <div>
                  <label htmlFor="modal-prod-cat" className="block text-xs font-semibold text-[#57534E] mb-1">
                    Categoría
                  </label>
                  <CustomSelect
                    id="modal-prod-cat"
                    value={formCategory}
                    onChange={(val) => setFormCategory(val as CategoryId)}
                    options={categories.map((c) => ({
                      value: c.id,
                      label: c.label,
                    }))}
                  />
                </div>
              </div>

              <div>
                <label htmlFor="modal-prod-desc" className="block text-xs font-semibold text-[#57534E] mb-1">
                  Descripción
                </label>
                <input
                  id="modal-prod-desc"
                  type="text"
                  value={formDescription}
                  onChange={(e) => setFormDescription(e.target.value)}
                  placeholder="Ej. Porción de plátano maduro frito con queso criollo"
                  className="w-full px-3 py-2 text-sm bg-white border border-[#D6D3CD] rounded-lg text-[#18181B] placeholder:text-[#78716C] focus:outline-none focus:border-[#C2410C]"
                />
              </div>

              <ProductImageField
                idPrefix="modal-prod"
                imageUrl={formImageUrl}
                onChange={setFormImageUrl}
              />

              <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
                <div>
                  <label htmlFor="modal-prod-price" className="block text-xs font-semibold text-[#57534E] mb-1">
                    {formHideInPos ? 'Precio (USD)' : 'Precio (USD) *'}
                  </label>
                  <input
                    id="modal-prod-price"
                    type="number"
                    step="0.01"
                    min="0"
                    value={formPrice}
                    onChange={(e) => {
                      setFormPrice(e.target.value);
                      setFormErrors([]);
                    }}
                    placeholder={formHideInPos ? '0.00' : '4.50'}
                    className="w-full px-3 py-2 text-sm font-mono tabular-nums bg-white border border-[#D6D3CD] rounded-lg text-[#18181B] placeholder:text-[#78716C] focus:outline-none focus:border-[#C2410C]"
                  />
                </div>

                <div>
                  <label htmlFor="modal-prod-cost" className="block text-xs font-semibold text-[#57534E] mb-1">
                    Costo (USD)
                  </label>
                  <input
                    id="modal-prod-cost"
                    type="number"
                    step="0.01"
                    min="0"
                    value={formCost}
                    onChange={(e) => setFormCost(e.target.value)}
                    placeholder="Auto 45%"
                    className="w-full px-3 py-2 text-sm font-mono tabular-nums bg-white border border-[#D6D3CD] rounded-lg text-[#18181B] placeholder:text-[#78716C] focus:outline-none focus:border-[#C2410C]"
                  />
                </div>

                <div>
                  <label htmlFor="modal-prod-stock" className="block text-xs font-semibold text-[#57534E] mb-1">
                    Stock
                  </label>
                  <input
                    id="modal-prod-stock"
                    type="number"
                    step="any"
                    min="0"
                    disabled={!!formPortionOfId || formIsCombo}
                    title={formPortionOfId ? 'Esta porción descuenta del stock de su producto principal' : undefined}
                    value={formStock}
                    onChange={(e) => setFormStock(e.target.value)}
                    className="w-full px-3 py-2 text-sm font-mono tabular-nums bg-white border border-[#D6D3CD] rounded-lg text-[#18181B] focus:outline-none focus:border-[#C2410C]"
                  />
                </div>

                <div>
                  <label htmlFor="modal-prod-minstock" className="block text-xs font-semibold text-[#57534E] mb-1">
                    Stock mín.
                  </label>
                  <input
                    id="modal-prod-minstock"
                    type="number"
                    step="any"
                    min="0"
                    disabled={!!formPortionOfId || formIsCombo}
                    value={formMinStock}
                    onChange={(e) => setFormMinStock(e.target.value)}
                    className="w-full px-3 py-2 text-sm font-mono tabular-nums bg-white border border-[#D6D3CD] rounded-lg text-[#18181B] focus:outline-none focus:border-[#C2410C]"
                  />
                </div>
              </div>

              <ComboItemsField
                idPrefix="modal-prod"
                products={products}
                selfId={editingProduct?.id}
                enabled={formIsCombo}
                onEnabledChange={setFormIsCombo}
                items={formComboItems}
                onItemsChange={setFormComboItems}
                fallbackParentId={formPortionOfId || undefined}
                fallbackParentQty={parseFloat(formChickenUnits) || 1}
              />
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                {!formIsCombo && (
                  <PortionFields
                    idPrefix="modal-prod"
                    products={products}
                    selfId={editingProduct?.id}
                    portionOfId={formPortionOfId}
                    onPortionOfIdChange={(nextId) => {
                      setFormPortionOfId(nextId);
                      if (nextId && formChickenUnits === '0') {
                        const targetParent = products.find((p) => p.id === nextId);
                        if (targetParent && !isChickenProduct(targetParent)) {
                          setFormChickenUnits('1');
                        }
                      } else if (!nextId) {
                        setFormChickenUnits('0');
                      }
                    }}
                    units={formChickenUnits}
                    onUnitsChange={setFormChickenUnits}
                  />
                )}

                <div>
                  <label htmlFor="modal-prod-status" className="block text-xs font-semibold text-[#57534E] mb-1">
                    Disponibilidad en POS
                  </label>
                  <CustomSelect
                    id="modal-prod-status"
                    value={
                      formHideInPos
                        ? 'insumo'
                        : formAvailable
                        ? 'disponible'
                        : 'agotado'
                    }
                    onChange={(val) => {
                      if (val === 'insumo') {
                        setFormHideInPos(true);
                        setFormAvailable(true);
                      } else {
                        setFormHideInPos(false);
                        setFormAvailable(val === 'disponible');
                      }
                      setFormErrors([]);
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
              </div>

              <VariantToggleField
                idPrefix="modal-prod"
                variants={formVariants}
                presetVariants={allVariantPresets}
                removablePresets={removablePresets}
                onChange={setFormVariants}
                onAddPreset={registerCustomVariant}
                onRemovePreset={removeCustomVariant}
              />

              {formErrors.length > 0 && (
                <div
                  role="alert"
                  className="bg-[#FEF2F2] border border-[#FECACA] rounded-lg p-3 space-y-1"
                >
                  {formErrors.map((err) => (
                    <p key={err} className="text-xs font-medium text-[#B91C1C]">
                      {err}
                    </p>
                  ))}
                </div>
              )}

              <div className="pt-2 flex items-center justify-end gap-2.5 border-t border-[#F1EFEA]">
                <button
                  type="button"
                  onClick={closeModal}
                  className="px-4 py-2 text-xs sm:text-sm font-semibold text-[#57534E] bg-[#F1EFEA] hover:bg-[#E7E4DC] rounded-lg cursor-pointer"
                >
                  Cancelar
                </button>
                <button
                  type="submit"
                  className="px-5 py-2 text-xs sm:text-sm font-semibold text-white bg-[#C2410C] hover:bg-[#9A3412] rounded-lg cursor-pointer"
                >
                  {editingProduct ? 'Guardar cambios' : 'Guardar producto'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </main>
  );
}
