import { Calendar, ChevronLeft, ChevronRight } from 'lucide-react';
import { useCallback, useEffect, useId, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';

interface CustomDatePickerProps {
  id?: string;
  ariaLabel?: string;
  value: string; // YYYY-MM-DD
  onChange: (isoDate: string) => void;
  placeholder?: string;
  disabled?: boolean;
  className?: string;
}

const MONTHS_ES = [
  'Enero',
  'Febrero',
  'Marzo',
  'Abril',
  'Mayo',
  'Junio',
  'Julio',
  'Agosto',
  'Septiembre',
  'Octubre',
  'Noviembre',
  'Diciembre',
];

const MONTHS_SHORT_ES = [
  'ene',
  'feb',
  'mar',
  'abr',
  'may',
  'jun',
  'jul',
  'ago',
  'sep',
  'oct',
  'nov',
  'dic',
];

const WEEKDAYS_ES = ['Lu', 'Ma', 'Mi', 'Ju', 'Vi', 'Sá', 'Do'];

function parseIsoDate(iso: string): Date | null {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(iso)) return null;
  const [y, m, d] = iso.split('-').map(Number);
  const dt = new Date(y, m - 1, d);
  if (dt.getFullYear() !== y || dt.getMonth() !== m - 1 || dt.getDate() !== d) {
    return null;
  }
  return dt;
}

function toIsoDate(dt: Date): string {
  const y = dt.getFullYear();
  const m = String(dt.getMonth() + 1).padStart(2, '0');
  const d = String(dt.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

export function CustomDatePicker({
  id,
  ariaLabel,
  value,
  onChange,
  placeholder = 'Seleccionar fecha',
  disabled = false,
  className = '',
}: CustomDatePickerProps) {
  const generatedId = useId();
  const triggerId = id ?? `date-${generatedId}`;

  const parsedValue = useMemo(() => parseIsoDate(value), [value]);
  const today = useMemo(() => new Date(), []);

  const [open, setOpen] = useState(false);
  const [viewMode, setViewMode] = useState<'days' | 'months'>('days');
  const [viewYear, setViewYear] = useState(() => (parsedValue ?? today).getFullYear());
  const [viewMonth, setViewMonth] = useState(() => (parsedValue ?? today).getMonth());
  const [coords, setCoords] = useState<{
    top: number;
    left: number;
    openUp: boolean;
  } | null>(null);

  const triggerRef = useRef<HTMLButtonElement>(null);
  const panelRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (parsedValue) {
      setViewYear(parsedValue.getFullYear());
      setViewMonth(parsedValue.getMonth());
    }
  }, [parsedValue]);

  const updatePosition = useCallback(() => {
    const btn = triggerRef.current;
    if (!btn) return;
    const rect = btn.getBoundingClientRect();
    const vw = window.innerWidth;
    const vh = window.innerHeight;
    const panelWidth = Math.min(310, vw - 16);
    const spaceBelow = vh - rect.bottom - 12;
    const spaceAbove = rect.top - 12;
    const openUp = spaceBelow < 340 && spaceAbove > spaceBelow;
    let left = rect.left;
    if (left + panelWidth > vw - 8) left = vw - panelWidth - 8;
    if (left < 8) left = 8;

    setCoords({
      top: openUp ? rect.top - 6 : rect.bottom + 6,
      left,
      openUp,
    });
  }, []);

  useEffect(() => {
    if (!open) return;
    setViewMode('days');
    updatePosition();

    const handleScrollOrResize = () => updatePosition();
    const handleOutside = (e: MouseEvent) => {
      const target = e.target as Node;
      if (triggerRef.current?.contains(target) || panelRef.current?.contains(target)) {
        return;
      }
      setOpen(false);
    };
    const handleKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setOpen(false);
        triggerRef.current?.focus();
      }
    };

    window.addEventListener('resize', handleScrollOrResize);
    window.addEventListener('scroll', handleScrollOrResize, true);
    document.addEventListener('mousedown', handleOutside);
    document.addEventListener('keydown', handleKey);
    return () => {
      window.removeEventListener('resize', handleScrollOrResize);
      window.removeEventListener('scroll', handleScrollOrResize, true);
      document.removeEventListener('mousedown', handleOutside);
      document.removeEventListener('keydown', handleKey);
    };
  }, [open, updatePosition]);

  const calendarCells = useMemo(() => {
    const firstDay = new Date(viewYear, viewMonth, 1);
    const mondayOffset = (firstDay.getDay() + 6) % 7;
    const daysInMonth = new Date(viewYear, viewMonth + 1, 0).getDate();
    const daysInPrevMonth = new Date(viewYear, viewMonth, 0).getDate();

    const cells: { date: Date; inMonth: boolean }[] = [];
    for (let i = mondayOffset - 1; i >= 0; i--) {
      cells.push({
        date: new Date(viewYear, viewMonth - 1, daysInPrevMonth - i),
        inMonth: false,
      });
    }
    for (let d = 1; d <= daysInMonth; d++) {
      cells.push({ date: new Date(viewYear, viewMonth, d), inMonth: true });
    }
    const remaining = 42 - cells.length;
    for (let d = 1; d <= remaining; d++) {
      cells.push({ date: new Date(viewYear, viewMonth + 1, d), inMonth: false });
    }
    return cells;
  }, [viewYear, viewMonth]);

  const goPrevMonth = () => {
    if (viewMonth === 0) {
      setViewMonth(11);
      setViewYear((y) => y - 1);
    } else {
      setViewMonth((m) => m - 1);
    }
  };

  const goNextMonth = () => {
    if (viewMonth === 11) {
      setViewMonth(0);
      setViewYear((y) => y + 1);
    } else {
      setViewMonth((m) => m + 1);
    }
  };

  const selectDate = (dt: Date) => {
    onChange(toIsoDate(dt));
    setOpen(false);
    triggerRef.current?.focus();
  };

  const displayLabel = parsedValue
    ? `${parsedValue.getDate()} ${MONTHS_SHORT_ES[parsedValue.getMonth()]} ${parsedValue.getFullYear()}`
    : placeholder;

  const todayIso = toIsoDate(today);

  return (
    <div className={`relative ${className}`}>
      <button
        ref={triggerRef}
        id={triggerId}
        type="button"
        aria-label={ariaLabel}
        aria-expanded={open}
        aria-haspopup="dialog"
        disabled={disabled}
        onClick={() => !disabled && setOpen((prev) => !prev)}
        className={`w-full min-h-[40px] px-3 py-2 rounded-xl border bg-white flex items-center justify-between gap-2 text-left transition-all cursor-pointer disabled:opacity-50 ${
          open
            ? 'border-[#F26B21] ring-2 ring-[#F26B21]/15'
            : 'border-[#D1D5DB] hover:border-[#9CA3AF]'
        }`}
      >
        <span className="flex items-center gap-2 min-w-0">
          <Calendar className="w-4 h-4 text-[#F26B21] shrink-0" aria-hidden="true" />
          <span
            className={`text-sm font-medium truncate ${
              parsedValue ? 'text-[#18181B]' : 'text-[#9CA3AF]'
            }`}
          >
            {displayLabel}
          </span>
        </span>
        {parsedValue && (
          <span className="font-mono text-[11px] font-semibold text-[#6B7280] bg-[#F3F4F6] px-2 py-0.5 rounded shrink-0">
            {value}
          </span>
        )}
      </button>

      {open &&
        coords &&
        createPortal(
          <div
            ref={panelRef}
            role="dialog"
            aria-label="Selector de fecha"
            style={{
              position: 'fixed',
              top: coords.top,
              left: coords.left,
              width: Math.min(310, window.innerWidth - 16),
              transform: coords.openUp ? 'translateY(-100%)' : 'none',
            }}
            className="z-[90] bg-white border border-[#E5E7EB] rounded-2xl shadow-[0_18px_42px_-8px_rgba(24,24,27,0.2)] overflow-hidden p-3 space-y-3"
          >
            {/* Calendar Header */}
            <div className="flex items-center justify-between gap-1">
              <button
                type="button"
                onClick={() =>
                  viewMode === 'days' ? goPrevMonth() : setViewYear((y) => y - 1)
                }
                aria-label={viewMode === 'days' ? 'Mes anterior' : 'Año anterior'}
                className="w-8 h-8 rounded-lg hover:bg-[#F3F4F6] text-[#4B5563] flex items-center justify-center cursor-pointer"
              >
                <ChevronLeft className="w-4 h-4" />
              </button>

              <button
                type="button"
                onClick={() =>
                  setViewMode((prev) => (prev === 'days' ? 'months' : 'days'))
                }
                className="px-3 py-1 rounded-lg hover:bg-[#FFF3EC] text-xs font-bold text-[#18181B] hover:text-[#C2410C] transition-colors cursor-pointer"
              >
                {viewMode === 'days'
                  ? `${MONTHS_ES[viewMonth]} ${viewYear}`
                  : `Año ${viewYear}`}
              </button>

              <button
                type="button"
                onClick={() =>
                  viewMode === 'days' ? goNextMonth() : setViewYear((y) => y + 1)
                }
                aria-label={viewMode === 'days' ? 'Mes siguiente' : 'Año siguiente'}
                className="w-8 h-8 rounded-lg hover:bg-[#F3F4F6] text-[#4B5563] flex items-center justify-center cursor-pointer"
              >
                <ChevronRight className="w-4 h-4" />
              </button>
            </div>

            {viewMode === 'months' ? (
              <div className="grid grid-cols-3 gap-1.5 py-1">
                {MONTHS_SHORT_ES.map((mLabel, mIdx) => {
                  const isCurrent = mIdx === viewMonth;
                  return (
                    <button
                      key={mLabel}
                      type="button"
                      onClick={() => {
                        setViewMonth(mIdx);
                        setViewMode('days');
                      }}
                      className={`py-2 rounded-xl text-xs font-semibold capitalize transition-colors cursor-pointer ${
                        isCurrent
                          ? 'bg-[#F26B21] text-white'
                          : 'bg-[#F9FAFB] text-[#374151] hover:bg-[#FFF3EC] hover:text-[#C2410C]'
                      }`}
                    >
                      {mLabel}
                    </button>
                  );
                })}
              </div>
            ) : (
              <>
                <div className="grid grid-cols-7 gap-1 text-center">
                  {WEEKDAYS_ES.map((wd) => (
                    <span
                      key={wd}
                      className="text-[10px] font-bold uppercase tracking-wider text-[#9CA3AF] py-1"
                    >
                      {wd}
                    </span>
                  ))}
                </div>

                <div className="grid grid-cols-7 gap-1">
                  {calendarCells.map(({ date, inMonth }) => {
                    const iso = toIsoDate(date);
                    const isSelected = iso === value;
                    const isToday = iso === todayIso;
                    return (
                      <button
                        key={iso}
                        type="button"
                        onClick={() => selectDate(date)}
                        className={`h-8 rounded-lg text-xs font-mono tabular-nums transition-colors cursor-pointer flex items-center justify-center ${
                          isSelected
                            ? 'bg-[#F26B21] text-white font-bold shadow-xs'
                            : isToday
                            ? 'border border-[#F26B21] text-[#C2410C] font-bold bg-[#FFF3EC]/50'
                            : inMonth
                            ? 'text-[#18181B] hover:bg-[#F3F4F6] font-medium'
                            : 'text-[#9CA3AF] hover:bg-[#F9FAFB]'
                        }`}
                      >
                        {date.getDate()}
                      </button>
                    );
                  })}
                </div>
              </>
            )}

            {/* Quick Presets Footer */}
            <div className="pt-2 border-t border-[#F3F4F6] flex items-center justify-between gap-1.5 text-[11px]">
              <div className="flex items-center gap-1">
                <button
                  type="button"
                  onClick={() => selectDate(new Date())}
                  className="px-2 py-1 font-semibold text-[#C2410C] bg-[#FFF3EC] hover:bg-[#FFEDD5] rounded-md cursor-pointer"
                >
                  Hoy
                </button>
                <button
                  type="button"
                  onClick={() => {
                    const base = parsedValue ? new Date(parsedValue) : new Date();
                    base.setFullYear(base.getFullYear() + 1);
                    selectDate(base);
                  }}
                  className="px-2 py-1 font-semibold text-[#4B5563] bg-[#F3F4F6] hover:bg-[#E5E7EB] rounded-md cursor-pointer"
                >
                  +1 año
                </button>
              </div>
              <button
                type="button"
                onClick={() => setOpen(false)}
                className="px-2 py-1 font-semibold text-[#6B7280] hover:text-[#18181B] cursor-pointer"
              >
                Cerrar
              </button>
            </div>
          </div>,
          document.body
        )}
    </div>
  );
}
