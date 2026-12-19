import assert from 'node:assert/strict';
import test from 'node:test';
import type { CreditNote, Order } from '../types/pos';
import { creditNoteHasXml, loadCreditNoteXml, loadOrderXml, orderHasXml } from './sriXml';

function fakeClient(responses: Record<string, unknown>) {
  const calls: string[] = [];
  return {
    calls,
    apiJson: (async (path: string) => {
      calls.push(path);
      if (!(path in responses)) throw new Error(`inesperado ${path}`);
      return responses[path];
    }) as any,
  };
}

test('loadOrderXml usa la copia local si la tiene y si no la pide por id', async () => {
  const local = { id: 'o1', sriSignedXml: '<f/>' } as Order;
  const c1 = fakeClient({});
  assert.deepEqual(await loadOrderXml(local, c1), { signedXml: '<f/>', authorizedXml: undefined });
  assert.equal(c1.calls.length, 0);

  const stripped = { id: 'o 1', sriXmlAvailable: true } as Order;
  assert.equal(orderHasXml(stripped), true);
  const c2 = fakeClient({ '/api/orders/o%201': { order: { id: 'o 1', sriSignedXml: '<f/>', sriAuthorizedXml: '<a/>' } } });
  assert.deepEqual(await loadOrderXml(stripped, c2), { signedXml: '<f/>', authorizedXml: '<a/>' });

  const none = { id: 'o2' } as Order;
  assert.equal(orderHasXml(none), false);
  assert.deepEqual(await loadOrderXml(none, fakeClient({})), { signedXml: undefined, authorizedXml: undefined });
});

test('loadCreditNoteXml pide la nota completa cuando solo hay la marca', async () => {
  const nc = { id: 'n1', xmlAvailable: true } as CreditNote;
  assert.equal(creditNoteHasXml(nc), true);
  const c = fakeClient({ '/api/credit-notes/n1': { creditNote: { id: 'n1', signedXml: '<f/>', authorizedXml: '<a/>' } } });
  assert.deepEqual(await loadCreditNoteXml(nc, c), { signedXml: '<f/>', authorizedXml: '<a/>' });
});
