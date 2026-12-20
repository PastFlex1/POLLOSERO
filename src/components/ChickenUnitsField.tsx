import { useEffect, useRef, useState } from 'react';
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

const CUSTOM = 'custom';

function isPreset(value: string): boolean {
  const n = Number(value);
  return CHICKEN_UNIT_PRESETS.some((p) => Number(p.value) === n);
}

interface ChickenUnitsFieldProps {
  id: string;
  value: string;
  onChange: (value: string) => void;
}

export function ChickenUnitsField({ id, value, onChange }: ChickenUnitsFieldProps) {
  const [customMode, setCustomMode] = useState(() => value.trim() !== '' && !isPreset(value));
  const lastEmitted = useRef(value);

  // Valor cambiado desde fuera (otro producto abierto, formulario reiniciado): recalcula el modo.
  useEffect(() => {
    if (value === lastEmitted.current) return;
    lastEmitted.current = value;
    setCustomMode(value.trim() !== '' && !isPreset(value));
  }, [value]);

  const emit = (next: string) => {
    lastEmitted.current = next;
    onChange(next);
  };
  const selectValue = customMode
    ? CUSTOM
    : CHICKEN_UNIT_PRESETS.find((p) => Number(p.value) === Number(value))?.value ?? '0';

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
          ...CHICKEN_UNIT_PRESETS,
          { value: CUSTOM, label: 'Otra cantidad…', badge: '#' },
        ]}
      />
      {customMode && (
        <input
          id={`${id}-custom`}
          aria-label="Cantidad de pollo que descuenta (ej. 0.375)"
          type="number"
          inputMode="decimal"
          min={0}
          max={10}
          step={0.125}
          value={value}
          onChange={(e) => emit(e.target.value)}
          placeholder="Ej. 0.375 (3 presas)"
          className="w-full px-3 py-2 text-sm font-mono tabular-nums bg-white border border-[#D6D3CD] rounded-lg text-[#18181B] placeholder:text-[#78716C] focus:outline-none focus:border-[#C2410C]"
        />
      )}
    </div>
  );
}
