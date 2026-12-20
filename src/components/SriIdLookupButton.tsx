import { Loader2, Search } from 'lucide-react';
import { RefObject, useState } from 'react';
import {
  lookupSriIdentification,
  SriConsultarResult,
} from '../utils/sriLookupClient';

interface SriIdLookupButtonProps {
  identificacion: string;
  mode?: 'auto' | 'ruc';
  label?: string;
  onSuccess: (result: SriConsultarResult) => void;
  onError?: (message: string) => void;
  /** Return true when the id was resolved locally (e.g. saved customer); skips the remote lookup. */
  beforeLookup?: (cleanId: string) => boolean;
  buttonRef?: RefObject<HTMLButtonElement | null>;
  className?: string;
}

export function SriIdLookupButton({
  identificacion,
  mode = 'auto',
  label = 'SRI',
  onSuccess,
  onError,
  beforeLookup,
  buttonRef,
  className = '',
}: SriIdLookupButtonProps) {
  const [loading, setLoading] = useState(false);

  const handleLookup = async () => {
    const clean = identificacion.trim();
    if (!clean) {
      onError?.('Ingresa una Cédula o RUC antes de consultar.');
      return;
    }
    if (beforeLookup?.(clean)) return;
    setLoading(true);
    try {
      const res = await lookupSriIdentification(clean, mode);
      if (res.success && res.found) {
        onSuccess(res);
      } else {
        onError?.(
          res.error ||
            res.message ||
            `No se encontraron datos en el SRI para ${clean}.`
        );
      }
    } finally {
      setLoading(false);
    }
  };

  return (
    <button
      ref={buttonRef}
      type="button"
      onClick={() => void handleLookup()}
      disabled={loading || !identificacion.trim()}
      title="Consultar datos oficiales en el SRI / Registro Civil"
      className={`inline-flex items-center justify-center gap-1.5 px-3 py-2 rounded-xl border border-[#FDBA74] bg-[#FFF3EC] hover:bg-[#FFEDD5] text-[#C2410C] text-xs font-bold transition-colors shrink-0 cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed ${className}`}
    >
      {loading ? (
        <Loader2 className="w-3.5 h-3.5 animate-spin" aria-hidden="true" />
      ) : (
        <Search className="w-3.5 h-3.5" aria-hidden="true" />
      )}
      <span>{loading ? 'Consultando...' : label}</span>
    </button>
  );
}
