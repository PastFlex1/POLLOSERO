import type { CreditNote, Order } from '../types/pos';
import { downloadXmlFile } from '../utils/sriApiClient';
import { api, type ApiClient } from './client';

/**
 * /api/state y /api/sync no traen el XML SRI (pesa ~20-25 KB por documento): la copia local
 * solo lo tiene si se acaba de emitir. Estas funciones lo piden al servidor cuando hace falta.
 */

export const orderHasXml = (o: Order): boolean => Boolean(o.sriAuthorizedXml || o.sriSignedXml || o.sriXmlAvailable);

export const creditNoteHasXml = (nc: CreditNote): boolean =>
  Boolean(nc.authorizedXml || nc.signedXml || nc.xmlAvailable);

/** XML firmado y autorizado de la venta (de la copia local o de GET /api/orders/:id). */
export async function loadOrderXml(
  o: Order,
  client: Pick<ApiClient, 'apiJson'> = api,
): Promise<{ signedXml?: string; authorizedXml?: string }> {
  if (o.sriSignedXml || o.sriAuthorizedXml || !o.sriXmlAvailable) {
    return { signedXml: o.sriSignedXml, authorizedXml: o.sriAuthorizedXml };
  }
  const { order } = await client.apiJson<{ order: Order }>(`/api/orders/${encodeURIComponent(o.id)}`);
  return { signedXml: order.sriSignedXml || undefined, authorizedXml: order.sriAuthorizedXml || undefined };
}

/** XML firmado y autorizado de la nota de crédito (local o GET /api/credit-notes/:id). */
export async function loadCreditNoteXml(
  nc: CreditNote,
  client: Pick<ApiClient, 'apiJson'> = api,
): Promise<{ signedXml?: string; authorizedXml?: string }> {
  if (nc.signedXml || nc.authorizedXml || !nc.xmlAvailable) {
    return { signedXml: nc.signedXml, authorizedXml: nc.authorizedXml };
  }
  const { creditNote } = await client.apiJson<{ creditNote: CreditNote }>(
    `/api/credit-notes/${encodeURIComponent(nc.id)}`,
  );
  return { signedXml: creditNote.signedXml || undefined, authorizedXml: creditNote.authorizedXml || undefined };
}

/** Descarga el XML de la venta (autorizado si existe, si no el firmado), pidiéndolo si hace falta. */
export async function downloadOrderXml(o: Order): Promise<void> {
  try {
    const { signedXml, authorizedXml } = await loadOrderXml(o);
    const xml = authorizedXml || signedXml;
    if (!xml) throw new Error('sin XML');
    downloadXmlFile(xml, `FACT_${o.invoiceNumber}.xml`);
  } catch {
    window.alert('No se pudo obtener el XML de la factura desde el servidor. Intente de nuevo.');
  }
}

/** Descarga el XML de la nota de crédito, pidiéndolo si hace falta. */
export async function downloadCreditNoteXml(nc: CreditNote): Promise<void> {
  try {
    const { signedXml, authorizedXml } = await loadCreditNoteXml(nc);
    const xml = authorizedXml || signedXml;
    if (!xml) throw new Error('sin XML');
    downloadXmlFile(xml, `NC_${nc.creditNoteNumber}.xml`);
  } catch {
    window.alert('No se pudo obtener el XML de la nota de crédito desde el servidor. Intente de nuevo.');
  }
}
