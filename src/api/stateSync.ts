import type { CashShift, CreditNote, KardexEntry, Order, PosState, ShiftClosure } from '../types/pos';

/** Documentos versionados del servidor (PUT /api/docs/:name). */
export const DOC_NAMES = [
  'products',
  'categories',
  'customers',
  'suppliers',
  'purchases',
  'promotions',
  'heldTickets',
  'tables',
  'oven',
  'config',
] as const;
export type DocName = (typeof DOC_NAMES)[number];
export type DocRevs = Record<DocName, number>;

export const emptyRevs = (): DocRevs => Object.fromEntries(DOC_NAMES.map((n) => [n, 0])) as DocRevs;

export interface SyncPayload {
  cursor: number;
  docs: Partial<Record<string, { rev: number; value: unknown }>>;
  orders: Order[];
  creditNotes: CreditNote[];
  shifts: CashShift[];
  shiftClosures?: ShiftClosure[];
  kardex?: KardexEntry[];
}

export interface EntityPatch {
  id: string;
  patch: Record<string, unknown>;
}

const same = (a: unknown, b: unknown) => a === b || JSON.stringify(a) === JSON.stringify(b);
const isObj = (v: unknown): v is Record<string, unknown> => !!v && typeof v === 'object' && !Array.isArray(v);

/** Valor del documento `name` tal como se guarda en el servidor. */
export function docValue(state: PosState, name: DocName): unknown {
  if (name === 'oven') {
    return { ovenAvailable: state.ovenAvailable, ovenCookedToday: state.ovenCookedToday, ovenBatches: state.ovenBatches };
  }
  return state[name];
}

/** Estado con el documento `name` reemplazado por `value` (null/inválido: sin cambios). */
export function withDoc(state: PosState, name: DocName, value: unknown): PosState {
  if (name === 'oven') {
    if (!isObj(value)) return state;
    return {
      ...state,
      ovenAvailable: typeof value.ovenAvailable === 'number' ? value.ovenAvailable : state.ovenAvailable,
      ovenCookedToday: typeof value.ovenCookedToday === 'number' ? value.ovenCookedToday : state.ovenCookedToday,
      ovenBatches: Array.isArray(value.ovenBatches) ? (value.ovenBatches as PosState['ovenBatches']) : state.ovenBatches,
    };
  }
  if (name === 'config') return isObj(value) ? { ...state, config: value as unknown as PosState['config'] } : state;
  return Array.isArray(value) ? { ...state, [name]: value } : state;
}

/** Documentos cuyo contenido cambió entre prev y next (por referencia y luego por contenido). */
export function diffDocFields(prev: PosState, next: PosState): DocName[] {
  const changed: DocName[] = [];
  for (const name of DOC_NAMES) {
    if (name === 'oven') {
      const moved =
        prev.ovenAvailable !== next.ovenAvailable ||
        prev.ovenCookedToday !== next.ovenCookedToday ||
        !same(prev.ovenBatches, next.ovenBatches);
      if (moved) changed.push(name);
      continue;
    }
    if (!same(prev[name], next[name])) changed.push(name);
  }
  return changed;
}

/**
 * 'xml': XML SRI. El servidor no lo envía en /api/state ni /api/sync, así que la copia local
 * puede no tenerlo: solo se envía un XML nuevo (no vacío), nunca su ausencia.
 */
type FieldKind = 'string' | 'xml' | 'other';
const ORDER_PATCH_FIELDS: Record<string, FieldKind> = {
  status: 'other',
  sriStatus: 'other',
  accessKey: 'string',
  sriAuthorizationNumber: 'string',
  sriAuthorizationDate: 'string',
  sriSignedXml: 'xml',
  sriAuthorizedXml: 'xml',
  sriErrorMessage: 'string',
  sriMessages: 'other',
  // Datos del comprador (el servidor los acepta solo si la factura no está autorizada).
  customerIdentification: 'string',
  customerName: 'string',
  customerEmail: 'string',
};
const CREDIT_NOTE_PATCH_FIELDS: Record<string, FieldKind> = {
  sriStatus: 'other',
  accessKey: 'string',
  authorizationNumber: 'string',
  authorizationDate: 'string',
  signedXml: 'xml',
  authorizedXml: 'xml',
  sriErrorMessage: 'string',
  sriMessages: 'other',
};

function diffPatches<T extends { id: string }>(prev: T[], next: T[], fields: Record<string, FieldKind>): EntityPatch[] {
  if (prev === next) return [];
  const byId = new Map(prev.map((e) => [e.id, e]));
  const out: EntityPatch[] = [];
  for (const item of next) {
    const before = byId.get(item.id);
    if (!before || before === item) continue;
    const patch: Record<string, unknown> = {};
    for (const [key, kind] of Object.entries(fields)) {
      const a = (before as Record<string, unknown>)[key];
      const b = (item as Record<string, unknown>)[key];
      if (same(a, b)) continue;
      if (kind === 'xml') {
        if (typeof b === 'string' && b) patch[key] = b;
        continue;
      }
      if (b === undefined || b === null) {
        // El servidor solo acepta strings: un texto borrado se envía vacío.
        if (kind === 'string') patch[key] = '';
        continue;
      }
      patch[key] = b;
    }
    if (Object.keys(patch).length) out.push({ id: item.id, patch });
  }
  return out;
}

/** PATCH de ventas con solo los campos que el servidor permite editar. */
export const diffOrderPatches = (prev: Order[], next: Order[]) => diffPatches(prev, next, ORDER_PATCH_FIELDS);
export const diffCreditNotePatches = (prev: CreditNote[], next: CreditNote[]) =>
  diffPatches(prev, next, CREDIT_NOTE_PATCH_FIELDS);

/** Movimientos de kardex de next que no estaban en prev. */
export function newKardexEntries(prev: KardexEntry[], next: KardexEntry[]): KardexEntry[] {
  if (prev === next) return [];
  const known = new Set(prev.map((k) => k.id));
  return next.filter((k) => !known.has(k.id));
}

/** Reemplaza por id y agrega los nuevos al inicio. Devuelve la misma lista si no llega nada. */
export function upsertById<T extends { id: string }>(list: T[], incoming: T[], sort?: (a: T, b: T) => number): T[] {
  if (!incoming.length) return list;
  const map = new Map(incoming.map((e) => [e.id, e]));
  const replaced = list.map((e) => map.get(e.id) ?? e);
  const existing = new Set(list.map((e) => e.id));
  const added = incoming.filter((e) => !existing.has(e.id)).reverse();
  const out = [...added, ...replaced];
  return sort ? out.sort(sort) : out;
}

/** Aplica la respuesta de GET /api/sync al estado local (puro: no muta las entradas). */
export function mergeSync(
  state: PosState,
  revs: DocRevs,
  payload: SyncPayload,
): { state: PosState; revs: DocRevs; cursor: number } {
  let s = state;
  const nextRevs: DocRevs = { ...revs };
  for (const name of DOC_NAMES) {
    const doc = payload.docs?.[name];
    if (!doc) continue;
    s = withDoc(s, name, doc.value);
    nextRevs[name] = doc.rev;
  }

  const orders = upsertById(s.orders, payload.orders ?? [], (a, b) => b.folio - a.folio);
  const creditNotes = upsertById(s.creditNotes, payload.creditNotes ?? [], (a, b) =>
    b.createdAt.localeCompare(a.createdAt),
  );
  const kardex = upsertById(s.kardex, payload.kardex ?? []);
  const shiftClosures = upsertById(s.shiftClosures, payload.shiftClosures ?? []);
  if (orders !== s.orders || creditNotes !== s.creditNotes || kardex !== s.kardex || shiftClosures !== s.shiftClosures) {
    s = { ...s, orders, creditNotes, kardex, shiftClosures };
  }

  for (const shift of payload.shifts ?? []) {
    const isCurrent = s.currentShift?.id === shift.id;
    if (shift.status === 'open') {
      s = {
        ...s,
        currentShift: shift,
        registerOpen: true,
        registerOpenedAt: shift.openedAt,
        openingFloat: shift.openingCash,
        cashMovements: shift.movements ?? [],
      };
    } else if (isCurrent || !s.currentShift || s.currentShift.status !== 'open') {
      s = { ...s, currentShift: shift, registerOpen: false };
    }
  }

  return { state: s, revs: nextRevs, cursor: payload.cursor };
}
