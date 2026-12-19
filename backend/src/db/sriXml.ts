/**
 * El XML firmado/autorizado del SRI (~20-25 KB por documento) no viaja en /api/state, /api/sync
 * ni en listados: el cliente lo pide con GET /api/orders/:id o /api/credit-notes/:id cuando lo
 * necesita. En su lugar se marca `sriXmlAvailable` (ventas) o `xmlAvailable` (notas de crédito).
 */
export const ORDER_XML_FIELDS = ['sriSignedXml', 'sriAuthorizedXml'] as const;
export const CREDIT_NOTE_XML_FIELDS = ['signedXml', 'authorizedXml'] as const;

function strip<T>(entity: T, fields: readonly string[], flag: string): T {
  if (!entity || typeof entity !== 'object') return entity;
  const src = entity as Record<string, unknown>;
  if (!fields.some((f) => f in src)) return entity;
  const out: Record<string, unknown> = {};
  let has = false;
  for (const [k, v] of Object.entries(src)) {
    if (fields.includes(k)) {
      if (typeof v === 'string' && v) has = true;
      continue;
    }
    out[k] = v;
  }
  if (has) out[flag] = true;
  return out as T;
}

export const withoutOrderXml = <T>(order: T): T => strip(order, ORDER_XML_FIELDS, 'sriXmlAvailable');
export const withoutCreditNoteXml = <T>(nc: T): T => strip(nc, CREDIT_NOTE_XML_FIELDS, 'xmlAvailable');

/** Quita del PATCH los campos XML vacíos: un cliente sin la copia local nunca borra el XML guardado. */
export function dropEmptyXml(changes: Record<string, unknown>, fields: readonly string[]): Record<string, unknown> {
  const out = { ...changes };
  for (const f of fields) if (out[f] === '') delete out[f];
  return out;
}
