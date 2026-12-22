import { Plus, Trash2 } from 'lucide-react';
import type { ComboItem, Product } from '../types/pos';
import { isCombo } from '../utils/posLogic';
import { CustomSelect } from './ui/CustomSelect';

interface ComboItemsFieldProps {
  idPrefix: string;
  products: Product[];
  /** Producto que se está editando (un combo no puede contenerse a sí mismo). */
  selfId?: string;
  enabled: boolean;
  onEnabledChange: (enabled: boolean) => void;
  items: ComboItem[];
  onItemsChange: (items: ComboItem[]) => void;
  /** Si antes tenía una sola materia prima seleccionada, la conserva al activar múltiples. */
  fallbackParentId?: string;
  fallbackParentQty?: number;
}

/** "Receta o combo": lista de materias primas/productos que lleva; al venderlo descuenta cada uno. */
export function ComboItemsField({
  idPrefix,
  products,
  selfId,
  enabled,
  onEnabledChange,
  items,
  onItemsChange,
  fallbackParentId,
  fallbackParentQty = 1,
}: ComboItemsFieldProps) {
  const options = products
    .filter((p) => p.id !== selfId && !isCombo(p))
    .map((p) => ({ value: p.id, label: p.name, badge: `stock ${p.stock}` }));

  const update = (index: number, patch: Partial<ComboItem>) =>
    onItemsChange(items.map((it, i) => (i === index ? { ...it, ...patch } : it)));

  return (
    <div className="space-y-2 bg-[#FAF9F7] border border-[#E5E2DC] rounded-lg p-3">
      <label className="flex items-center gap-2 text-xs font-semibold text-[#18181B] cursor-pointer">
        <input
          id={`${idPrefix}-is-combo`}
          type="checkbox"
          checked={enabled}
          onChange={(e) => {
            const checked = e.target.checked;
            onEnabledChange(checked);
            if (checked && items.length === 0) {
              if (fallbackParentId) {
                onItemsChange([
                  { productId: fallbackParentId, quantity: fallbackParentQty > 0 ? fallbackParentQty : 1 },
                  { productId: '', quantity: 1 },
                ]);
              } else {
                onItemsChange([{ productId: '', quantity: 1 }]);
              }
            }
          }}
          className="accent-[#C2410C]"
        />
        Receta o combo (descuenta varias materias primas / productos del inventario)
      </label>

      {enabled && (
        <div className="space-y-2">
          {items.map((item, index) => (
            <div key={index} className="flex items-center gap-2">
              <div className="flex-1 min-w-0">
                <CustomSelect
                  id={`${idPrefix}-combo-item-${index}`}
                  ariaLabel={`Materia prima o producto ${index + 1}`}
                  size="sm"
                  searchable
                  placeholder="Elegir materia prima o producto..."
                  value={item.productId}
                  onChange={(val) => update(index, { productId: val })}
                  options={options}
                />
              </div>
              <input
                aria-label={`Cantidad de materia prima ${index + 1}`}
                type="number"
                min={0.001}
                step="any"
                value={item.quantity}
                onChange={(e) => update(index, { quantity: Number(e.target.value) })}
                className="w-20 px-2 py-1.5 text-xs font-mono tabular-nums bg-white border border-[#D6D3CD] rounded-lg text-[#18181B] focus:outline-none focus:border-[#C2410C]"
              />
              <button
                type="button"
                aria-label={`Quitar materia prima ${index + 1}`}
                onClick={() => onItemsChange(items.filter((_, i) => i !== index))}
                className="p-1.5 rounded-lg text-[#B91C1C] hover:bg-[#FEF2F2] cursor-pointer"
              >
                <Trash2 className="w-3.5 h-3.5" aria-hidden="true" />
              </button>
            </div>
          ))}
          <button
            type="button"
            onClick={() => onItemsChange([...items, { productId: '', quantity: 1 }])}
            className="inline-flex items-center gap-1 text-xs font-semibold text-[#C2410C] hover:text-[#9A3412] cursor-pointer"
          >
            <Plus className="w-3.5 h-3.5" aria-hidden="true" />
            Agregar materia prima / producto
          </button>
          <p className="text-[11px] text-[#57534E]">
            Ideal para platos con varios ingredientes (ej. 1 Pan + 1 Carne + 1 Huevo + 1 Queso) o combos. Al venderlo descuenta cada uno.
          </p>
        </div>
      )}
    </div>
  );
}

/** Errores del contenido de una receta o combo antes de guardar. */
export function validateComboItems(items: ComboItem[]): string[] {
  if (items.length === 0) return ['Agrega al menos una materia prima o producto.'];
  const errors: string[] = [];
  if (items.some((it) => !it.productId)) {
    errors.push('Elige la materia prima o producto de cada línea.');
  }
  if (items.some((it) => !Number.isFinite(it.quantity) || it.quantity <= 0)) {
    errors.push('La cantidad de cada ingrediente debe ser mayor a 0.');
  }
  const ids = items.map((it) => it.productId).filter(Boolean);
  if (new Set(ids).size !== ids.length) {
    errors.push('Una materia prima aparece dos veces: suma sus cantidades en una sola línea.');
  }
  return errors;
}
