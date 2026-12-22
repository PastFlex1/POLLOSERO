import { useEffect, useRef, useState } from 'react';
import type { Product } from '../types/pos';
import { isChickenProduct } from '../utils/posLogic';
import { CustomSelect } from './ui/CustomSelect';

/** Fracciones de pollo entero que un producto descuenta del horno. */
export const CHICKEN_UNIT_PRESETS: { value: string; label: string; badge: string }[] = [
  { value: '0', label: 'No descuenta pollo', badge: '0' },
  { value: '0.125', label: 'Presa / pierna (⅛ de pollo)', badge: '⅛' },
  { value: '0.25', label: 'Cuarto de pollo', badge: '¼' },
  { value: '0.5', label: 'Medio pollo', badge: '½' },
  { value: '0.75', label: 'Tres cuartos de pollo', badge: '¾' },
  { value: '1', label: 'Pollo entero', badge: '1' },
  { value: '1.5', label: 'Pollo y medio', badge: '1½' },
  { value: '2', label: 'Dos pollos enteros', badge: '2' },
];

export const GENERAL_UNIT_PRESETS: { value: string; label: string; badge: string }[] = [
  { value: '0.5', label: 'Media unidad (0.5)', badge: '½' },
  { value: '1', label: '1 unidad', badge: '1' },
  { value: '2', label: '2 unidades', badge: '2' },
  { value: '3', label: '3 unidades', badge: '3' },
  { value: '4', label: '4 unidades', badge: '4' },
];

const CUSTOM = 'custom';

function isPreset(value: string, presets: { value: string }[]): boolean {
  const n = Number(value);
  return presets.some((p) => Number(p.value) === n);
}

interface ChickenUnitsFieldProps {
  id: string;
  value: string;
  onChange: (value: string) => void;
  chickenMode?: boolean;
}

export function ChickenUnitsField({
  id,
  value,
  onChange,
  chickenMode = true,
}: ChickenUnitsFieldProps) {
  const presets = chickenMode ? CHICKEN_UNIT_PRESETS : GENERAL_UNIT_PRESETS;
  const [customMode, setCustomMode] = useState(() => value.trim() !== '' && !isPreset(value, presets));
  const lastEmitted = useRef(value);

  // Valor cambiado desde fuera (otro producto abierto, formulario reiniciado): recalcula el modo.
  useEffect(() => {
    if (value === lastEmitted.current) return;
    lastEmitted.current = value;
    setCustomMode(value.trim() !== '' && !isPreset(value, presets));
  }, [value, presets]);

  const emit = (next: string) => {
    lastEmitted.current = next;
    onChange(next);
  };
  const selectValue = customMode
    ? CUSTOM
    : presets.find((p) => Number(p.value) === Number(value))?.value ?? (chickenMode ? '0' : '1');

  return (
    <div className="space-y-1.5">
      <CustomSelect
        id={id}
        value={selectValue}
        onChange={(val) => {
          if (val === CUSTOM) {
            setCustomMode(true);
            return;
          }
          setCustomMode(false);
          emit(val);
        }}
        options={[
          ...presets,
          { value: CUSTOM, label: 'Otra cantidad…', badge: '#' },
        ]}
      />
      {customMode && (
        <input
          id={`${id}-custom`}
          aria-label={chickenMode ? 'Cantidad de pollo que descuenta (ej. 0.375)' : 'Cantidad de unidades que descuenta'}
          type="number"
          inputMode="decimal"
          min={0}
          max={100}
          step={chickenMode ? 0.125 : 'any'}
          value={value}
          onChange={(e) => emit(e.target.value)}
          placeholder={chickenMode ? 'Ej. 0.375 (3 presas)' : 'Ej. 1.5'}
          className="w-full px-3 py-2 text-sm font-mono tabular-nums bg-white border border-[#D6D3CD] rounded-lg text-[#18181B] placeholder:text-[#78716C] focus:outline-none focus:border-[#C2410C]"
        />
      )}
    </div>
  );
}

interface PortionFieldsProps {
  idPrefix: string;
  products: Product[];
  /** Producto que se está editando (no puede ser porción de sí mismo). */
  selfId?: string;
  portionOfId: string;
  onPortionOfIdChange: (id: string) => void;
  units: string;
  onUnitsChange: (value: string) => void;
}

/** "Porción de": el producto descuenta una fracción del stock de su producto principal. */
export function PortionFields({
  idPrefix,
  products,
  selfId,
  portionOfId,
  onPortionOfIdChange,
  units,
  onUnitsChange,
}: PortionFieldsProps) {
  const isParentOfOthers = !!selfId && products.some((p) => p.portionOfId === selfId);
  const parentOptions = products.filter(
    (p) => p.id !== selfId && !p.portionOfId && !(p.comboItems && p.comboItems.length > 0)
  );
  const parent = products.find((p) => p.id === portionOfId);

  return (
    <>
      <div>
        <label
          htmlFor={`${idPrefix}-portion-of`}
          className="block text-xs font-semibold text-[#57534E] mb-1"
        >
          Descuenta stock de
        </label>
        {isParentOfOthers ? (
          <p className="text-xs text-[#57534E] bg-[#FAF9F7] border border-[#E5E2DC] rounded-lg px-3 py-2">
            Es un producto principal: otras porciones descuentan de su stock.
          </p>
        ) : (
          <CustomSelect
            id={`${idPrefix}-portion-of`}
            searchable
            value={portionOfId}
            onChange={onPortionOfIdChange}
            options={[
              { value: '', label: 'Su propio stock' },
              ...parentOptions.map((p) => ({
                value: p.id,
                label: p.name,
                badge: `stock ${p.stock}`,
              })),
            ]}
          />
        )}
      </div>
      {portionOfId && !isParentOfOthers && (
        <div>
          <label
            htmlFor={`${idPrefix}-chickens`}
            className="block text-xs font-semibold text-[#57534E] mb-1"
          >
            Cuánto de {parent?.name ?? 'el principal'} consume
          </label>
          <ChickenUnitsField
            id={`${idPrefix}-chickens`}
            value={units}
            onChange={onUnitsChange}
            chickenMode={isChickenProduct(parent)}
          />
        </div>
      )}
    </>
  );
}
