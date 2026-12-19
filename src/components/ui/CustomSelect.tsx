import { Check, ChevronDown, Search, X } from 'lucide-react';
import { useCallback, useEffect, useId, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';

export interface SelectOption {
  value: string;
  label: string;
  sublabel?: string;
  badge?: string;
  disabled?: boolean;
}

interface CustomSelectProps {
  id?: string;
  ariaLabel?: string;
  value: string;
  options: SelectOption[];
  onChange: (value: string) => void;
  placeholder?: string;
  searchPlaceholder?: string;
  searchable?: boolean;
  size?: 'sm' | 'md';
  disabled?: boolean;
  className?: string;
  align?: 'left' | 'right';
}

export function CustomSelect({
  id,
  ariaLabel,
  value,
  options,
  onChange,
  placeholder = 'Seleccionar...',
  searchPlaceholder = 'Buscar opción...',
  searchable,
  size = 'md',
  disabled = false,
  className = '',
  align = 'left',
}: CustomSelectProps) {
  const generatedId = useId();
  const triggerId = id ?? `select-${generatedId}`;
  const listboxId = `listbox-${generatedId}`;

  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState('');
  const [highlightedIndex, setHighlightedIndex] = useState(0);
  const [coords, setCoords] = useState<{
    top: number;
    left: number;
    width: number;
    openUp: boolean;
    maxHeight: number;
  } | null>(null);

  const triggerRef = useRef<HTMLButtonElement>(null);
  const panelRef = useRef<HTMLDivElement>(null);
  const searchInputRef = useRef<HTMLInputElement>(null);

  const enableSearch = searchable ?? options.length >= 6;

  const selectedOption = useMemo(
    () => options.find((o) => o.value === value),
    [options, value]
  );

  const filteredOptions = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return options;
    return options.filter(
      (o) =>
        o.label.toLowerCase().includes(q) ||
        o.sublabel?.toLowerCase().includes(q) ||
        o.badge?.toLowerCase().includes(q)
    );
  }, [options, query]);

  const updatePosition = useCallback(() => {
    const btn = triggerRef.current;
    if (!btn) return;
    const rect = btn.getBoundingClientRect();
    const vw = window.innerWidth;
    const vh = window.innerHeight;
    const spaceBelow = vh - rect.bottom - 12;
    const spaceAbove = rect.top - 12;
    const openUp = spaceBelow < 220 && spaceAbove > spaceBelow;
    const maxHeight = Math.max(160, Math.min(300, (openUp ? spaceAbove : spaceBelow) - 56));
    const minWidth = Math.max(rect.width, 220);
    const width = Math.min(vw - 16, minWidth);
    let left = align === 'right' ? rect.right - width : rect.left;
    if (left + width > vw - 8) left = vw - width - 8;
    if (left < 8) left = 8;

    setCoords({
      top: openUp ? rect.top - 6 : rect.bottom + 6,
      left,
      width,
      openUp,
      maxHeight,
    });
  }, [align]);

  useEffect(() => {
    if (!open) return;
    updatePosition();
    const idx = filteredOptions.findIndex((o) => o.value === value);
    setHighlightedIndex(idx >= 0 ? idx : 0);

    const handleScrollOrResize = () => updatePosition();
    window.addEventListener('resize', handleScrollOrResize);
    window.addEventListener('scroll', handleScrollOrResize, true);
    return () => {
      window.removeEventListener('resize', handleScrollOrResize);
      window.removeEventListener('scroll', handleScrollOrResize, true);
    };
  }, [open, updatePosition, value, filteredOptions]);

  useEffect(() => {
    if (!open) return;
    if (enableSearch) {
      window.setTimeout(() => searchInputRef.current?.focus(), 10);
    }

    const handleOutsideClick = (e: MouseEvent) => {
      const target = e.target as Node;
      if (
        triggerRef.current?.contains(target) ||
        panelRef.current?.contains(target)
      ) {
        return;
      }
      setOpen(false);
    };

    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        setOpen(false);
        triggerRef.current?.focus();
      } else if (e.key === 'ArrowDown') {
        e.preventDefault();
        setHighlightedIndex((prev) =>
          filteredOptions.length === 0 ? 0 : (prev + 1) % filteredOptions.length
        );
      } else if (e.key === 'ArrowUp') {
        e.preventDefault();
        setHighlightedIndex((prev) =>
          filteredOptions.length === 0
            ? 0
            : (prev - 1 + filteredOptions.length) % filteredOptions.length
        );
      } else if (e.key === 'Enter' && open) {
        const activeOpt = filteredOptions[highlightedIndex];
        if (activeOpt && !activeOpt.disabled) {
          e.preventDefault();
          onChange(activeOpt.value);
          setOpen(false);
          setQuery('');
          triggerRef.current?.focus();
        }
      }
    };

    document.addEventListener('mousedown', handleOutsideClick);
    document.addEventListener('keydown', handleKeyDown);
    return () => {
      document.removeEventListener('mousedown', handleOutsideClick);
      document.removeEventListener('keydown', handleKeyDown);
    };
  }, [open, enableSearch, filteredOptions, highlightedIndex, onChange]);

  const handleToggle = () => {
    if (disabled) return;
    setOpen((prev) => {
      if (prev) setQuery('');
      return !prev;
    });
  };

  const sizeClasses =
    size === 'sm'
      ? 'px-3 py-1.5 text-xs rounded-lg min-h-[34px]'
      : 'px-3 py-2 text-sm rounded-xl min-h-[40px]';

  return (
    <div className={`relative ${className}`}>
      <button
        ref={triggerRef}
        id={triggerId}
        type="button"
        role="combobox"
        aria-label={ariaLabel}
        aria-expanded={open}
        aria-haspopup="listbox"
        aria-controls={listboxId}
        disabled={disabled}
        onClick={handleToggle}
        className={`w-full flex items-center justify-between gap-2 text-left bg-white border transition-all cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed ${sizeClasses} ${
          open
            ? 'border-[#F26B21] ring-2 ring-[#F26B21]/15 text-[#18181B]'
            : 'border-[#D1D5DB] hover:border-[#9CA3AF] text-[#18181B]'
        }`}
      >
        <span className="flex items-center gap-2 min-w-0 flex-1">
          {selectedOption?.badge && (
            <span className="px-1.5 py-0.5 text-[10px] font-bold font-mono rounded bg-[#FFF3EC] text-[#C2410C] border border-[#FDBA74]/60 shrink-0">
              {selectedOption.badge}
            </span>
          )}
          <span
            className={`truncate font-medium ${
              selectedOption ? 'text-[#18181B]' : 'text-[#9CA3AF]'
            }`}
          >
            {selectedOption ? selectedOption.label : placeholder}
          </span>
        </span>
        <ChevronDown
          className={`w-4 h-4 text-[#6B7280] shrink-0 transition-transform duration-150 ${
            open ? 'rotate-180 text-[#F26B21]' : ''
          }`}
          aria-hidden="true"
        />
      </button>

      {open &&
        coords &&
        createPortal(
          <div
            ref={panelRef}
            style={{
              position: 'fixed',
              top: coords.top,
              left: coords.left,
              width: coords.width,
              transform: coords.openUp ? 'translateY(-100%)' : 'none',
            }}
            className="z-[90] bg-white border border-[#E5E7EB] rounded-2xl shadow-[0_16px_40px_-8px_rgba(24,24,27,0.18)] overflow-hidden"
          >
            {enableSearch && (
              <div className="p-2 border-b border-[#F3F4F6] bg-[#FAF9F7]">
                <div className="relative">
                  <Search
                    className="w-3.5 h-3.5 text-[#9CA3AF] absolute left-2.5 top-1/2 -translate-y-1/2 pointer-events-none"
                    aria-hidden="true"
                  />
                  <input
                    ref={searchInputRef}
                    type="text"
                    value={query}
                    onChange={(e) => {
                      setQuery(e.target.value);
                      setHighlightedIndex(0);
                    }}
                    placeholder={searchPlaceholder}
                    className="w-full pl-8 pr-7 py-1.5 text-xs bg-white border border-[#E5E7EB] rounded-lg text-[#18181B] placeholder:text-[#9CA3AF] focus:outline-none focus:border-[#F26B21]"
                  />
                  {query && (
                    <button
                      type="button"
                      onClick={() => setQuery('')}
                      aria-label="Limpiar búsqueda"
                      className="absolute right-2 top-1/2 -translate-y-1/2 text-[#9CA3AF] hover:text-[#18181B] cursor-pointer"
                    >
                      <X className="w-3.5 h-3.5" />
                    </button>
                  )}
                </div>
              </div>
            )}

            <ul
              id={listboxId}
              role="listbox"
              style={{ maxHeight: coords.maxHeight }}
              className="overflow-y-auto p-1.5 space-y-0.5"
            >
              {filteredOptions.length === 0 ? (
                <li className="px-3 py-4 text-center text-xs text-[#6B7280]">
                  No se encontraron opciones
                </li>
              ) : (
                filteredOptions.map((opt, index) => {
                  const isSelected = opt.value === value;
                  const isHighlighted = index === highlightedIndex;
                  return (
                    <li
                      key={opt.value}
                      role="option"
                      aria-selected={isSelected}
                      aria-disabled={opt.disabled}
                      onMouseEnter={() => setHighlightedIndex(index)}
                      onClick={() => {
                        if (opt.disabled) return;
                        onChange(opt.value);
                        setOpen(false);
                        setQuery('');
                        triggerRef.current?.focus();
                      }}
                      className={`px-3 py-2 rounded-xl flex items-start justify-between gap-2.5 text-xs transition-colors ${
                        opt.disabled
                          ? 'opacity-45 cursor-not-allowed'
                          : 'cursor-pointer'
                      } ${
                        isSelected
                          ? 'bg-[#FFF3EC] text-[#C2410C]'
                          : isHighlighted
                          ? 'bg-[#F3F4F6] text-[#18181B]'
                          : 'text-[#374151] hover:bg-[#F9FAFB]'
                      }`}
                    >
                      <div className="min-w-0 flex-1">
                        <div className="flex items-center gap-2 flex-wrap">
                          {opt.badge && (
                            <span
                              className={`px-1.5 py-0.5 text-[10px] font-bold font-mono rounded shrink-0 ${
                                isSelected
                                  ? 'bg-[#F26B21] text-white'
                                  : 'bg-[#F3F4F6] text-[#4B5563]'
                              }`}
                            >
                              {opt.badge}
                            </span>
                          )}
                          <span className="font-semibold leading-snug">
                            {opt.label}
                          </span>
                        </div>
                        {opt.sublabel && (
                          <p className="text-[11px] text-[#6B7280] mt-0.5 leading-snug">
                            {opt.sublabel}
                          </p>
                        )}
                      </div>
                      {isSelected && (
                        <Check
                          className="w-4 h-4 text-[#F26B21] shrink-0 mt-0.5"
                          aria-hidden="true"
                        />
                      )}
                    </li>
                  );
                })
              )}
            </ul>
          </div>,
          document.body
        )}
    </div>
  );
}
