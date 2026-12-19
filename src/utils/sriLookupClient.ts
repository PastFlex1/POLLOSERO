import type { SriConsultarResult } from '../../backend/src/sri/sriLookupService';
import { TaxRegime } from '../types/pos';
import { apiFetch } from '../api/client';

export type { SriConsultarResult };

export function mapSriRegimeString(rawRegime: string | undefined, category?: string | null): TaxRegime {
  const combined = `${rawRegime || ''} ${category || ''}`.toUpperCase();
  if (combined.includes('NEGOCIO POPULAR')) return 'RIMPE_NEGOCIO_POPULAR';
  if (combined.includes('EMPRENDEDOR') || combined.includes('RIMPE')) return 'RIMPE_EMPRENDEDOR';
  if (combined.includes('ARTESANO')) return 'ARTESANO_CALIFICADO';
  if (combined.includes('AGRO')) return 'AGROPECUARIO';
  if (combined.includes('BANAN')) return 'BANANERO';
  if (combined.includes('TRANSPORTE')) return 'TRANSPORTE';
  if (combined.includes('CONSTRUCCION')) return 'CONSTRUCCION';
  if (combined.includes('EPS') || combined.includes('ECONOMIA POPULAR')) return 'SIMPLIFICADO_EPS';
  if (combined.includes('PUBLICO') || combined.includes('ESTADO')) return 'SECTOR_PUBLICO';
  if (combined.includes('LUCRO')) return 'SIN_FINES_DE_LUCRO';
  return 'GENERAL';
}

export async function lookupSriIdentification(
  rawId: string,
  mode: 'auto' | 'ruc' = 'auto'
): Promise<SriConsultarResult> {
  const trimmed = (rawId || '').trim();
  const digits = trimmed.replace(/\D/g, '');

  if (!trimmed) {
    return {
      success: false,
      found: false,
      error: 'Ingresa un número de Cédula o RUC para consultar.',
    };
  }

  if (digits === '9999999999999') {
    return {
      success: true,
      found: true,
      identificacion: '9999999999999',
      documento: '9999999999999',
      nombre: 'CONSUMIDOR FINAL',
      nombreCompleto: 'CONSUMIDOR FINAL',
      razonSocial: 'CONSUMIDOR FINAL',
      estado: 'ACTIVO',
      source: 'LOCAL_CF',
    };
  }

  const endpoint =
    mode === 'ruc' || digits.length === 13
      ? `/api/sri/ruc?ruc=${encodeURIComponent(digits || trimmed)}`
      : `/api/sri/consultar?identificacion=${encodeURIComponent(trimmed)}`;

  try {
    const res = await apiFetch(endpoint, {
      method: 'GET',
      headers: { Accept: 'application/json' },
    });
    const data = (await res.json()) as SriConsultarResult;
    return data;
  } catch (err) {
    return {
      success: false,
      found: false,
      error:
        (err as Error)?.message ||
        'No se pudo conectar con el servicio de consulta SRI.',
    };
  }
}
