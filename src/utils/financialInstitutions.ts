import { useEffect, useMemo, useState } from 'react';

export function normalizeSearchText(value: string): string {
  return (value || '')
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .trim();
}

export function sameSearchText(a: string, b: string): boolean {
  return normalizeSearchText(a) === normalizeSearchText(b);
}

export type InstitutionKind =
  | 'plataforma'
  | 'banco_privado'
  | 'banco_publico'
  | 'cooperativa'
  | 'mutualista'
  | 'red_tarjeta';

export interface FinancialInstitution {
  id: string;
  name: string;
  kind: InstitutionKind;
  categoryLabel: string;
  /** Which payment methods typically show this institution. */
  methods: Array<'transfer' | 'card' | 'cheque'>;
  featured?: boolean;
}

const KIND_LABELS: Record<InstitutionKind, string> = {
  plataforma: 'Plataforma / Billetera Digital',
  banco_privado: 'Banco Privado (Superintendencia de Bancos)',
  banco_publico: 'Banca Pública Ecuador',
  cooperativa: 'Cooperativa de Ahorro y Crédito (SEPS)',
  mutualista: 'Mutualista (SEPS)',
  red_tarjeta: 'Red / Franquicia de Tarjeta',
};

function inst(
  id: string,
  name: string,
  kind: InstitutionKind,
  methods: Array<'transfer' | 'card' | 'cheque'> = ['transfer', 'card', 'cheque'],
  featured = false,
): FinancialInstitution {
  return {
    id,
    name,
    kind,
    categoryLabel: KIND_LABELS[kind],
    methods,
    featured,
  };
}

/**
 * Catálogo completo de entidades financieras del Ecuador (Superintendencia de Bancos + SEPS)
 * más plataformas digitales (incluyendo Mercado Libre / Mercado Pago, Deuna!, Peigo, PayPhone).
 */
export const ECUADOR_FINANCIAL_INSTITUTIONS: FinancialInstitution[] = [
  // 1. Plataformas digitales y comercio electrónico (Mercado Libre incluido y destacado)
  inst('mercado-libre', 'Mercado Libre / Mercado Pago', 'plataforma', ['transfer', 'card'], true),
  inst('deuna', 'Deuna! (Banco Pichincha)', 'plataforma', ['transfer'], true),
  inst('peigo', 'Peigo (Banco Guayaquil)', 'plataforma', ['transfer', 'card'], true),
  inst('payphone', 'PayPhone', 'plataforma', ['transfer', 'card'], true),
  inst('pagoplux', 'PagoPlux', 'plataforma', ['transfer', 'card']),
  inst('kushki', 'Kushki / Link de pago', 'plataforma', ['transfer', 'card']),
  inst('placetopay', 'PlacetoPay', 'plataforma', ['transfer', 'card']),
  inst('paypal', 'PayPal', 'plataforma', ['transfer', 'card']),
  inst('binance-pay', 'Binance Pay / USDT', 'plataforma', ['transfer']),

  // 2. Bancos Privados del Ecuador (Catastro Superintendencia de Bancos)
  inst('bco-pichincha', 'Banco Pichincha', 'banco_privado', ['transfer', 'card', 'cheque'], true),
  inst('bco-guayaquil', 'Banco Guayaquil', 'banco_privado', ['transfer', 'card', 'cheque'], true),
  inst('produbanco', 'Produbanco (Grupo Promerica)', 'banco_privado', ['transfer', 'card', 'cheque'], true),
  inst('bco-pacifico', 'Banco del Pacífico', 'banco_privado', ['transfer', 'card', 'cheque'], true),
  inst('bco-bolivariano', 'Banco Bolivariano', 'banco_privado', ['transfer', 'card', 'cheque'], true),
  inst('bco-internacional', 'Banco Internacional', 'banco_privado', ['transfer', 'card', 'cheque'], true),
  inst('bco-austro', 'Banco del Austro', 'banco_privado', ['transfer', 'card', 'cheque'], true),
  inst('diners-club', 'Diners Club del Ecuador', 'banco_privado', ['card', 'transfer'], true),
  inst('bco-bgr', 'Banco General Rumiñahui (BGR)', 'banco_privado'),
  inst('bco-machala', 'Banco de Machala', 'banco_privado'),
  inst('bco-loja', 'Banco de Loja', 'banco_privado'),
  inst('bco-solidario', 'Banco Solidario', 'banco_privado'),
  inst('bco-procredit', 'Banco ProCredit', 'banco_privado'),
  inst('citibank-ec', 'Citibank Ecuador', 'banco_privado'),
  inst('bco-amazonas', 'Banco Amazonas', 'banco_privado'),
  inst('bco-comercial-manabi', 'Banco Comercial de Manabí', 'banco_privado'),
  inst('bco-coopnacional', 'Banco Coopnacional', 'banco_privado'),
  inst('bco-capital', 'Banco Capital', 'banco_privado'),
  inst('bco-d-miro', 'Banco D-Miro', 'banco_privado'),
  inst('bco-delbank', 'Banco Delbank', 'banco_privado'),
  inst('bco-codesarrollo', 'Banco Desarrollo de los Pueblos (Codesarrollo)', 'banco_privado'),
  inst('bco-visionfund', 'Banco VisionFund Ecuador', 'banco_privado'),
  inst('bco-amibank', 'Banco Amibank', 'banco_privado'),
  inst('bco-litoral', 'Banco Litoral', 'banco_privado'),

  // 3. Banca Pública del Ecuador
  inst('banecuador', 'BanEcuador B.P.', 'banco_publico'),
  inst('biess', 'BIESS', 'banco_publico', ['transfer']),
  inst('cfn', 'Corporación Financiera Nacional (CFN)', 'banco_publico', ['transfer']),
  inst('bde', 'Banco de Desarrollo del Ecuador (BDE)', 'banco_publico', ['transfer']),
  inst('bce', 'Banco Central del Ecuador (BCE)', 'banco_publico', ['transfer']),

  // 4. Mutualistas (Catastro SEPS)
  inst('mut-pichincha', 'Mutualista Pichincha', 'mutualista'),
  inst('mut-azuay', 'Mutualista Azuay', 'mutualista'),
  inst('mut-ambato', 'Mutualista Ambato', 'mutualista'),
  inst('mut-imbabura', 'Mutualista Imbabura', 'mutualista'),

  // 5. Cooperativas de Ahorro y Crédito (Catastro SEPS — Segmentos 1, 2 y regionales)
  inst('coop-jep', 'Cooperativa JEP', 'cooperativa', ['transfer', 'card', 'cheque'], true),
  inst('coop-alianza-valle', 'Cooperativa Alianza del Valle', 'cooperativa', ['transfer', 'card', 'cheque'], true),
  inst('coop-jardin-azuayo', 'Cooperativa Jardín Azuayo', 'cooperativa', ['transfer', 'card', 'cheque'], true),
  inst('coop-policia-nacional', 'Cooperativa Policía Nacional (CPN)', 'cooperativa', ['transfer', 'card', 'cheque'], true),
  inst('coop-29-octubre', 'Cooperativa 29 de Octubre', 'cooperativa', ['transfer', 'card', 'cheque'], true),
  inst('coop-cooprogreso', 'Cooperativa Cooprogreso', 'cooperativa', ['transfer', 'card', 'cheque'], true),
  inst('coop-andalucia', 'Cooperativa Andalucía', 'cooperativa'),
  inst('coop-mushuc-runa', 'Cooperativa Mushuc Runa', 'cooperativa'),
  inst('coop-san-francisco', 'Cooperativa San Francisco', 'cooperativa'),
  inst('coop-fernando-daquilema', 'Cooperativa Fernando Daquilema', 'cooperativa'),
  inst('coop-oscus', 'Cooperativa Oscus', 'cooperativa'),
  inst('coop-riobamba', 'Cooperativa Riobamba', 'cooperativa'),
  inst('coop-el-sagrario', 'Cooperativa El Sagrario', 'cooperativa'),
  inst('coop-23-julio', 'Cooperativa 23 de Julio', 'cooperativa'),
  inst('coop-mego', 'Cooperativa CoopMego (Manuel Esteban Godoy Ortega)', 'cooperativa'),
  inst('coop-atuntaqui', 'Cooperativa Atuntaqui', 'cooperativa'),
  inst('coop-cacpeco', 'Cooperativa CACPECO (Cotopaxi)', 'cooperativa'),
  inst('coop-chibuleo', 'Cooperativa Chibuleo', 'cooperativa'),
  inst('coop-kullki-wasi', 'Cooperativa Kullki Wasi', 'cooperativa'),
  inst('coop-luz-del-valle', 'Cooperativa Luz del Valle', 'cooperativa'),
  inst('coop-pablo-munoz-vega', 'Cooperativa Pablo Muñoz Vega', 'cooperativa'),
  inst('coop-tulcan', 'Cooperativa Tulcán', 'cooperativa'),
  inst('coop-pilahuin-tio', 'Cooperativa Pilahuín Tío', 'cooperativa'),
  inst('coop-camara-comercio-ambato', 'Cooperativa Cámara de Comercio de Ambato', 'cooperativa'),
  inst('coop-ambato', 'Cooperativa Ambato', 'cooperativa'),
  inst('coop-san-jose', 'Cooperativa San José', 'cooperativa'),
  inst('coop-santa-rosa', 'Cooperativa Santa Rosa', 'cooperativa'),
  inst('coop-padre-julian-lorente', 'Cooperativa Padre Julián Lorente', 'cooperativa'),
  inst('coop-cacpe-biblian', 'Cooperativa CACPE Biblián', 'cooperativa'),
  inst('coop-cacpe-loja', 'Cooperativa CACPE Loja', 'cooperativa'),
  inst('coop-cacpe-pastaza', 'Cooperativa CACPE Pastaza', 'cooperativa'),
  inst('coop-cacpe-zamora', 'Cooperativa CACPE Zamora', 'cooperativa'),
  inst('coop-cacpe-gualaquiza', 'Cooperativa CACPE Gualaquiza', 'cooperativa'),
  inst('coop-cacpe-yantzaza', 'Cooperativa CACPE Yantzaza', 'cooperativa'),
  inst('coop-15-abril', 'Cooperativa 15 de Abril', 'cooperativa'),
  inst('coop-comercio', 'Cooperativa Comercio (Portoviejo)', 'cooperativa'),
  inst('coop-chone', 'Cooperativa Chone', 'cooperativa'),
  inst('coop-calceta', 'Cooperativa Calceta', 'cooperativa'),
  inst('coop-guaranda', 'Cooperativa Guaranda', 'cooperativa'),
  inst('coop-9-octubre', 'Cooperativa 9 de Octubre', 'cooperativa'),
  inst('coop-la-merced', 'Cooperativa La Merced', 'cooperativa'),
  inst('coop-erco', 'Cooperativa Erco', 'cooperativa'),
  inst('coop-virgen-cisne', 'Cooperativa Virgen del Cisne', 'cooperativa'),
  inst('coop-alfonso-jaramillo', 'Cooperativa Alfonso Jaramillo León (Caja)', 'cooperativa'),
  inst('coop-coopad', 'Cooperativa Coopad', 'cooperativa'),
  inst('coop-crear', 'Cooperativa Crear', 'cooperativa'),
  inst('coop-cotocollao', 'Cooperativa Cotocollao', 'cooperativa'),
  inst('coop-puellaro', 'Cooperativa Puéllaro', 'cooperativa'),
  inst('coop-pedro-moncayo', 'Cooperativa Pedro Moncayo', 'cooperativa'),
  inst('coop-juan-pio-mora', 'Cooperativa Juan Pío de Mora', 'cooperativa'),
  inst('coop-alianza-minas', 'Cooperativa Alianza Minas', 'cooperativa'),
  inst('coop-san-francisco-asis', 'Cooperativa San Francisco de Asís', 'cooperativa'),
  inst('coop-lucha-campesina', 'Cooperativa Lucha Campesina', 'cooperativa'),
  inst('coop-cacmu', 'Cooperativa Mujeres Unidas (CACMU)', 'cooperativa'),
  inst('coop-maquita', 'Cooperativa Maquita Cushunchic', 'cooperativa'),
  inst('coop-san-antonio', 'Cooperativa San Antonio (Imbabura)', 'cooperativa'),
  inst('coop-educadores-azuay', 'Cooperativa Educadores del Azuay', 'cooperativa'),
  inst('coop-educadores-chimborazo', 'Cooperativa Educadores de Chimborazo', 'cooperativa'),
  inst('coop-educadores-tungurahua', 'Cooperativa Educadores de Tungurahua', 'cooperativa'),
  inst('coop-educadores-loja', 'Cooperativa Educadores de Loja (CACEL)', 'cooperativa'),
  inst('coop-artesanos', 'Cooperativa Artesanos', 'cooperativa'),
  inst('coop-minga', 'Cooperativa Minga', 'cooperativa'),
  inst('coop-sumak-kawsay', 'Cooperativa Sumak Kawsay', 'cooperativa'),
  inst('coop-huancavilca', 'Cooperativa Huancavilca', 'cooperativa'),
  inst('coop-senor-giron', 'Cooperativa Señor de Girón', 'cooperativa'),
  inst('coop-santa-ana', 'Cooperativa Santa Ana', 'cooperativa'),
  inst('coop-once-junio', 'Cooperativa Once de Junio', 'cooperativa'),
  inst('coop-prevision', 'Cooperativa Previsión Ahorro y Desarrollo', 'cooperativa'),

  // 6. Redes adquirentes y franquicias de tarjetas (para pagos con Tarjeta)
  inst('red-datafast', 'Datafast (POS / Link)', 'red_tarjeta', ['card'], true),
  inst('red-medianet', 'Medianet (POS / PayClub)', 'red_tarjeta', ['card'], true),
  inst('red-austrogiros', 'Red Bancard / Banco del Austro', 'red_tarjeta', ['card']),
];

export const CARD_NETWORK_CHIPS = [
  'Datafast · Visa',
  'Datafast · Mastercard',
  'Medianet · Visa',
  'Medianet · Mastercard',
  'Diners Club',
  'Discover',
  'American Express',
  'Débito',
  'Corriente',
  'Diferido',
];

/**
 * Endpoint público Open-Data (CC BY 4.0) de instituciones financieras del Ecuador
 * para enriquecer dinámicamente el catálogo local sin bloquear la caja si no hay red.
 */
const OPEN_DATA_ECUADOR_ENTITIES_URL =
  'https://raw.githubusercontent.com/Vreinn-Tech/Credito-Hipotecario-Ecuador/main/data/entidades.json';

const API_CACHE_KEY = 'pe-ec-financial-api-cache-v1';
const CUSTOM_INSTITUTIONS_KEY = 'pe-ec-financial-custom-v1';
const CACHE_TTL_MS = 24 * 60 * 60 * 1000; // 24 horas

interface CachedRemoteInstitutions {
  fetchedAt: number;
  items: FinancialInstitution[];
}

function parseRemoteEntities(raw: unknown): FinancialInstitution[] {
  const list: unknown[] = Array.isArray(raw)
    ? raw
    : raw && typeof raw === 'object' && Array.isArray((raw as Record<string, unknown>).entidades)
      ? ((raw as Record<string, unknown>).entidades as unknown[])
      : [];

  const parsed: FinancialInstitution[] = [];
  for (const entry of list) {
    if (!entry || typeof entry !== 'object') continue;
    const rec = entry as Record<string, unknown>;
    const rawName = String(rec.nombre ?? rec.name ?? rec.razonSocial ?? '').trim();
    if (!rawName || rawName.length < 3) continue;
    const rawKind = normalizeSearchText(String(rec.tipo ?? rec.categoria ?? rec.type ?? ''));
    const kind: InstitutionKind = rawKind.includes('coop')
      ? 'cooperativa'
      : rawKind.includes('mutual')
        ? 'mutualista'
        : rawKind.includes('public')
          ? 'banco_publico'
          : 'banco_privado';
    const slug = normalizeSearchText(rawName).replace(/[^a-z0-9]+/g, '-');
    parsed.push(inst(`api-${slug}`, rawName, kind));
  }
  return parsed;
}

function loadCustomInstitutions(): FinancialInstitution[] {
  if (typeof window === 'undefined') return [];
  try {
    const raw = window.localStorage.getItem(CUSTOM_INSTITUTIONS_KEY);
    if (!raw) return [];
    const names = JSON.parse(raw) as unknown;
    if (!Array.isArray(names)) return [];
    return names
      .filter((n): n is string => typeof n === 'string' && n.trim().length > 1)
      .map((name) =>
        inst(
          `custom-${normalizeSearchText(name).replace(/[^a-z0-9]+/g, '-')}`,
          name.trim(),
          normalizeSearchText(name).includes('coop') ? 'cooperativa' : 'banco_privado',
        ),
      );
  } catch {
    return [];
  }
}

export function saveCustomFinancialInstitution(rawName: string): string | null {
  const clean = rawName.trim();
  if (clean.length < 2) return null;
  if (typeof window === 'undefined') return clean;
  try {
    const current = loadCustomInstitutions().map((i) => i.name);
    if (!current.some((n) => sameSearchText(n, clean))) {
      window.localStorage.setItem(
        CUSTOM_INSTITUTIONS_KEY,
        JSON.stringify([clean, ...current].slice(0, 40)),
      );
    }
  } catch {
    // Ignore storage quota errors
  }
  return clean;
}

function mergeInstitutions(...groups: FinancialInstitution[][]): FinancialInstitution[] {
  const result: FinancialInstitution[] = [];
  const seen = new Set<string>();
  for (const group of groups) {
    for (const item of group) {
      const prefix =
        item.kind === 'cooperativa'
          ? 'coop:'
          : item.kind === 'mutualista'
            ? 'mut:'
            : item.kind === 'plataforma'
              ? 'plat:'
              : 'bank:';
      const core =
        normalizeSearchText(item.name)
          .replace(/\b(banco|cooperativa|de ahorro y credito|ltda|s\.?a\.?|c\.?a\.?)\b/g, '')
          .replace(/[^a-z0-9]+/g, ' ')
          .trim() || normalizeSearchText(item.name);
      const key = `${prefix}${core}`;
      const exactKey = normalizeSearchText(item.name);
      if (seen.has(key) || seen.has(exactKey)) continue;
      seen.add(key);
      seen.add(exactKey);
      result.push(item);
    }
  }
  return result;
}

export function useFinancialInstitutions() {
  const [remoteItems, setRemoteItems] = useState<FinancialInstitution[]>(() => {
    if (typeof window === 'undefined') return [];
    try {
      const raw = window.localStorage.getItem(API_CACHE_KEY);
      if (!raw) return [];
      const parsed = JSON.parse(raw) as CachedRemoteInstitutions;
      return Array.isArray(parsed?.items) ? parsed.items : [];
    } catch {
      return [];
    }
  });
  const [customVersion, setCustomVersion] = useState(0);

  useEffect(() => {
    if (typeof window === 'undefined') return;
    let cancelled = false;
    try {
      const raw = window.localStorage.getItem(API_CACHE_KEY);
      if (raw) {
        const cached = JSON.parse(raw) as CachedRemoteInstitutions;
        if (cached?.fetchedAt && Date.now() - cached.fetchedAt < CACHE_TTL_MS) {
          return;
        }
      }
    } catch {
      // Proceed to fetch
    }

    fetch(OPEN_DATA_ECUADOR_ENTITIES_URL, { signal: AbortSignal.timeout(4500) })
      .then((res) => (res.ok ? res.json() : null))
      .then((data) => {
        if (cancelled || !data) return;
        const items = parseRemoteEntities(data);
        if (items.length > 0) {
          setRemoteItems(items);
          try {
            const payload: CachedRemoteInstitutions = { fetchedAt: Date.now(), items };
            window.localStorage.setItem(API_CACHE_KEY, JSON.stringify(payload));
          } catch {
            // Ignore storage errors
          }
        }
      })
      .catch(() => {
        // Offline or unreachable: local Superintendencia de Bancos + SEPS catalog stays active
      });

    return () => {
      cancelled = true;
    };
  }, []);

  const institutions = useMemo(() => {
    void customVersion;
    const custom = loadCustomInstitutions();
    return mergeInstitutions(ECUADOR_FINANCIAL_INSTITUTIONS, custom, remoteItems);
  }, [remoteItems, customVersion]);

  const addCustomInstitution = (name: string): string | null => {
    const saved = saveCustomFinancialInstitution(name);
    if (saved) setCustomVersion((v) => v + 1);
    return saved;
  };

  return { institutions, addCustomInstitution };
}
