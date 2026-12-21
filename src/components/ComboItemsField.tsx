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
}

/** "Es un combo": lista de productos que lleva; al venderlo se descuenta cada uno. */
export function ComboItemsField({
  idPrefix,
  products,
  selfId,
  enabled,
  onEnabledChange,
  items,
  onItemsChange,
}: ComboItemsFieldProps) {
  const options = products
    .filter((p) => p.id !== selfId && !isCombo(p))
    .map((p) => ({ value: p.id, label: p.name, badge: `#${p.sku}` }));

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
            onEnabledChange(e.target.checked);
            if (e.target.checked && items.length === 0) {
              onItemsChange([{ productId: '', quantity: 1 }]);
            }
          }}
          className="accent-[#C2410C]"
        />
        Es un combo (descuenta del inventario cada producto que lleva)
      </label>

      {enabled && (
        <div className="space-y-2">
          {items.map((item, index) => (
            <div key={index} className="flex items-center gap-2">
              <div className="flex-1 min-w-0">
                <CustomSelect
                  id={`${idPrefix}-combo-item-${index}`}
                  ariaLabel={`Producto ${index + 1} del combo`}
                  size="sm"
                  searchable
                  placeholder="Elegir producto..."
                  value={item.productId}
                  onChange={(val) => update(index, { productId: val })}
                  options={options}
                />
              </div>
              <input
                aria-label={`Cantidad del producto ${index + 1}`}
                type="number"
                min={1}
                step={1}
                value={item.quantity}
                onChange={(e) => update(index, { quantity: Number(e.target.value) })}
                className="w-16 px-2 py-1.5 text-xs font-mono tabular-nums bg-white border border-[#D6D3CD] rounded-lg text-[#18181B] focus:outline-none focus:border-[#C2410C]"
              />
              <button
                type="button"
                aria-label={`Quitar producto ${index + 1} del combo`}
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
            Agregar producto
          </button>
          <p className="text-[11px] text-[#57534E]">
            Para medio pollo, presas o cuartos, elige la porción: descuenta de su pollo principal.
          </p>
        </div>
      )}
    </div>
  );
}

/** Errores del contenido de un combo antes de guardar. */
export function validateComboItems(items: ComboItem[]): string[] {
  if (items.length === 0) return ['Agrega al menos un producto al combo.'];
  const errors: string[] = [];
  if (items.some((it) => !it.productId)) errors.push('Elige el producto de cada línea del combo.');
  if (items.some((it) => !Number.isInteger(it.quantity) || it.quantity < 1)) {
    errors.push('La cantidad de cada producto del combo debe ser un entero mayor a 0.');
  }
  const ids = items.map((it) => it.productId).filter(Boolean);
  if (new Set(ids).size !== ids.length) errors.push('Un producto aparece dos veces en el combo: suma las cantidades.');
  return errors;
}
