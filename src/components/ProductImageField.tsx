import { ImagePlus, Trash2, Upload } from 'lucide-react';
import { useEffect, useState } from 'react';
import { prepareProductImage } from '../utils/sriConfigLogic';

interface ProductImageFieldProps {
  idPrefix: string;
  imageUrl: string;
  onChange: (nextUrl: string) => void;
}

/** Selector reutilizable para subir foto del producto o pegar URL de imagen (visible en el POS). */
export function ProductImageField({
  idPrefix,
  imageUrl,
  onChange,
}: ProductImageFieldProps) {
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [previewFailed, setPreviewFailed] = useState(false);

  useEffect(() => {
    setPreviewFailed(false);
  }, [imageUrl]);

  const handleFileChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.currentTarget.files?.[0];
    e.currentTarget.value = '';
    if (!file) return;
    setError('');
    setLoading(true);
    try {
      const optimized = await prepareProductImage(file);
      onChange(optimized);
    } catch (err) {
      setError(
        err instanceof DOMException
          ? 'No se pudo abrir la imagen. Verifica que el archivo sea válido.'
          : (err as Error).message
      );
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="rounded-xl border border-[#E5E2DC] bg-[#FAF9F7] p-3 space-y-2">
      <div className="flex items-center justify-between gap-2">
        <span className="text-xs font-semibold text-[#57534E]">
          Imagen en POS (opcional)
        </span>
        {imageUrl && (
          <button
            type="button"
            disabled={loading}
            onClick={() => {
              onChange('');
              setError('');
            }}
            className="inline-flex items-center gap-1 text-[11px] font-semibold text-[#B91C1C] hover:underline cursor-pointer"
          >
            <Trash2 className="w-3 h-3" aria-hidden="true" />
            <span>Quitar imagen</span>
          </button>
        )}
      </div>

      <div className="flex items-center gap-3">
        <div className="w-20 h-15 shrink-0 rounded-lg border border-[#D6D3CD] bg-white overflow-hidden flex items-center justify-center">
          {imageUrl && !previewFailed ? (
            <img
              src={imageUrl}
              alt="Vista previa del producto"
              onError={() => setPreviewFailed(true)}
              className="w-full h-full object-cover"
            />
          ) : (
            <ImagePlus className="w-5 h-5 text-[#9CA3AF]" aria-hidden="true" />
          )}
        </div>

        <div className="flex-1 min-w-0 space-y-2">
          <div className="flex flex-wrap items-center gap-2">
            <label
              htmlFor={`${idPrefix}-image-file`}
              className={`inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-[#18181B] bg-white border border-[#D6D3CD] hover:bg-[#F1EFEA] rounded-lg transition-colors ${
                loading ? 'opacity-60 cursor-wait' : 'cursor-pointer'
              }`}
            >
              <Upload className="w-3.5 h-3.5 text-[#C2410C]" aria-hidden="true" />
              <span>{loading ? 'Cargando...' : 'Subir foto'}</span>
            </label>
            <input
              id={`${idPrefix}-image-file`}
              type="file"
              accept="image/png,image/jpeg,image/webp"
              onChange={handleFileChange}
              disabled={loading}
              className="sr-only"
            />
            <span className="text-[11px] text-[#78716C]">
              PNG, JPG o WebP (máx. 5 MB)
            </span>
          </div>

          <input
            id={`${idPrefix}-image-url`}
            type="text"
            value={imageUrl.startsWith('data:') ? '' : imageUrl}
            onChange={(e) => {
              setError('');
              onChange(e.target.value);
            }}
            placeholder={
              imageUrl.startsWith('data:')
                ? 'Foto cargada desde archivo (puedes pegar una URL aquí para reemplazarla)'
                : 'O pega una URL de imagen (https://...)'
            }
            className="w-full px-2.5 py-1.5 text-xs bg-white border border-[#D6D3CD] rounded-lg text-[#18181B] placeholder:text-[#78716C] focus:outline-none focus:border-[#C2410C]"
          />
        </div>
      </div>

      {error && (
        <p role="alert" className="text-xs font-medium text-[#B91C1C]">
          {error}
        </p>
      )}
    </div>
  );
}
