import { useEffect, useRef, useSyncExternalStore } from 'react';
import type {
  AppUser,
  CashMovement,
  CashMovementType,
  CashShift,
  CreditNote,
  Order,
  PaymentMethod,
  PosState,
  ServiceType,
  ShiftClosure,
} from '../types/pos';
import { api, ApiError, type ApiClient } from './client';
import {
  diffCreditNotePatches,
  diffDocFields,
  diffOrderPatches,
  docValue,
  emptyRevs,
  mergeSync,
  newKardexEntries,
  upsertById,
  withDoc,
  type DocName,
  type DocRevs,
  type SyncPayload,
} from './stateSync';

export const SYNC_INTERVAL_MS = 4000;

export type ServerStatus = 'loading' | 'ready' | 'error';
export type StateUpdater = (prev: PosState) => PosState;

export interface NewOrderInput {
  documentType: '01' | '02';
  items: { productId: string; quantity: number; note?: string; variant?: string }[];
  discountPercent: number;
  serviceType: ServiceType;
  tableNumber?: number;
  customerId?: string;
  customerName?: string;
  customerPhone?: string;
  deliveryAddress?: string;
  paymentMethod: PaymentMethod;
  paymentBank?: string;
  paymentReference?: string;
  cashReceived?: number;
}

export interface NewCreditNoteInput {
  orderId: string;
  reason: string;
  items?: { cartItemId: string; quantity: number }[];
}

export interface CloseShiftInput {
  countedCash: number;
  actualTransferCounted: number;
  actualCardCounted: number;
  closedBy?: string;
  notes?: string;
  closingDenominations?: Record<string, number>;
  closeRegister: boolean;
}

interface Snapshot {
  state: PosState | null;
  status: ServerStatus;
  error: string | null;
}

interface PendingDocChange {
  updater: StateUpdater;
  prev: PosState;
  /** El servidor rechazó el guardado (el documento se revirtió). */
  failed?: boolean;
}

const errorMessage = (err: unknown, fallback: string) =>
  err instanceof ApiError ? err.message : (err as Error)?.message || fallback;

const byFolioDesc = (a: Order, b: Order) => b.folio - a.folio;
const byCreatedDesc = (a: { createdAt: string }, b: { createdAt: string }) => b.createdAt.localeCompare(a.createdAt);

/**
 * Estado del POS respaldado por la API: cambios optimistas en memoria, escritura de
 * documentos con rev (rebase ante 409), PATCH de ventas/notas y consulta periódica de /api/sync.
 */
export class ServerStore {
  private snap: Snapshot = { state: null, status: 'loading', error: null };
  private listeners = new Set<() => void>();
  private revs: DocRevs = emptyRevs();
  private cursor = 0;
  private pendingDocs = new Map<DocName, PendingDocChange[]>();
  private entityOps: Array<() => Promise<void>> = [];
  private flushing: Promise<void> | null = null;
  private busy = 0;
  private syncing = false;
  private localVersion = 0;
  onError: ((msg: string) => void) | undefined;

  constructor(private readonly client: ApiClient = api) {}

  /* --------------------------- suscripción React --------------------------- */

  subscribe = (fn: () => void) => {
    this.listeners.add(fn);
    return () => this.listeners.delete(fn);
  };

  getSnapshot = () => this.snap;

  private set(patch: Partial<Snapshot>) {
    this.snap = { ...this.snap, ...patch };
    for (const fn of this.listeners) fn();
  }

  private setLocal(state: PosState) {
    this.localVersion++;
    this.set({ state });
  }

  private report(err: unknown, fallback = 'No se pudo guardar en el servidor') {
    // 401 ya cerró la sesión (apiFetch): no hace falta avisar.
    if (err instanceof ApiError && err.status === 401) return;
    this.onError?.(errorMessage(err, fallback));
  }

  get isIdle() {
    return this.busy === 0 && !this.flushing && this.pendingDocs.size === 0 && this.entityOps.length === 0;
  }

  /* -------------------------------- carga ---------------------------------- */

  load = async (): Promise<void> => {
    if (!this.snap.state) this.set({ status: 'loading', error: null });
    try {
      const body = await this.client.apiJson<{ cursor: number; revs?: Partial<DocRevs>; state: PosState }>('/api/state');
      this.revs = { ...emptyRevs(), ...(body.revs ?? {}) };
      this.cursor = body.cursor ?? 0;
      this.pendingDocs.clear();
      this.entityOps = [];
      this.localVersion++;
      this.set({ state: body.state, status: 'ready', error: null });
    } catch (err) {
      if (err instanceof ApiError && err.status === 401) return;
      this.set({ status: this.snap.state ? 'ready' : 'error', error: errorMessage(err, 'No se pudo cargar el estado') });
      if (this.snap.state) this.report(err, 'No se pudo recargar el estado');
    }
  };

  /* --------------------------- cambios optimistas -------------------------- */

  updateState = (updater: StateUpdater): void => {
    const prev = this.snap.state;
    if (!prev) return;
    const next = updater(prev);
    if (next === prev) return;
    this.setLocal(next);

    let productsChange: PendingDocChange | undefined;
    for (const name of diffDocFields(prev, next)) {
      const list = this.pendingDocs.get(name) ?? [];
      const change: PendingDocChange = { updater, prev };
      if (name === 'products') productsChange = change;
      list.push(change);
      this.pendingDocs.set(name, list);
    }
    for (const { id, patch } of diffOrderPatches(prev.orders, next.orders)) {
      this.entityOps.push(async () => {
        try {
          const { order } = await this.client.apiJson<{ order: Order }>(`/api/orders/${encodeURIComponent(id)}`, {
            method: 'PATCH',
            body: JSON.stringify(patch),
          });
          this.replaceLocal((s) => ({ ...s, orders: s.orders.map((o) => (o.id === order.id ? { ...o, ...order } : o)) }));
        } catch (err) {
          this.report(err);
          await this.refetchOrder(id);
        }
      });
    }
    for (const { id, patch } of diffCreditNotePatches(prev.creditNotes, next.creditNotes)) {
      this.entityOps.push(async () => {
        try {
          await this.client.apiJson(`/api/credit-notes/${encodeURIComponent(id)}`, {
            method: 'PATCH',
            body: JSON.stringify(patch),
          });
        } catch (err) {
          this.report(err);
          await this.refetchCreditNote(id);
        }
      });
    }
    const entries = newKardexEntries(prev.kardex, next.kardex);
    if (entries.length) {
      this.entityOps.push(async () => {
        if (productsChange?.failed) {
          // El stock no se guardó: sus movimientos de kardex tampoco se envían.
          const ids = new Set(entries.map((k) => k.id));
          this.replaceLocal((s) => ({ ...s, kardex: s.kardex.filter((k) => !ids.has(k.id)) }));
          return;
        }
        await this.client.apiJson('/api/kardex', { method: 'POST', body: JSON.stringify({ entries }) });
      });
    }
    this.scheduleFlush();
  };

  /** Cambia un solo documento: `updater` recibe y devuelve su valor. */
  setDoc = (name: DocName, updater: (value: unknown) => unknown): void => {
    this.updateState((s) => withDoc(s, name, updater(docValue(s, name))));
  };

  private replaceLocal(fn: StateUpdater) {
    const s = this.snap.state;
    if (s) this.setLocal(fn(s));
  }

  /** Aplica cambios pendientes (sus updaters, con el prev que vieron) sobre un valor del servidor. */
  private replay(name: DocName, serverValue: unknown, changes: PendingDocChange[]): unknown {
    let v = serverValue;
    for (const { updater, prev } of changes) v = docValue(updater(withDoc(prev, name, v)), name);
    return v;
  }

  private scheduleFlush() {
    if (this.flushing) return;
    this.flushing = this.flush().finally(() => {
      this.flushing = null;
      if (this.pendingDocs.size || this.entityOps.length) this.scheduleFlush();
      // Trae enseguida los efectos del servidor (p. ej. stock y kardex de una anulación).
      else setTimeout(() => void this.syncNow(), 0);
    });
  }

  private async flush(): Promise<void> {
    while (this.pendingDocs.size || this.entityOps.length) {
      for (const [name, changes] of [...this.pendingDocs]) {
        this.pendingDocs.delete(name);
        await this.saveDocChanges(name, changes);
      }
      const ops = this.entityOps.splice(0);
      for (const op of ops) {
        try {
          await op();
        } catch (err) {
          this.report(err);
        }
      }
    }
  }

  private async saveDocChanges(name: DocName, changes: PendingDocChange[]) {
    const state = this.snap.state;
    if (!state) return;
    const value = docValue(state, name);
    try {
      const out = await this.client.saveDoc(name, this.revs[name], value, (server) => this.replay(name, server, changes));
      this.revs[name] = out.rev;
      if (out.value !== value) this.adoptServerDoc(name, out.value);
    } catch (err) {
      for (const c of changes) c.failed = true;
      this.report(err);
      await this.revertDoc(name);
    }
  }

  /** Toma el valor del servidor para `name` y vuelve a aplicar los cambios locales aún no enviados. */
  private adoptServerDoc(name: DocName, serverValue: unknown) {
    const newer = this.pendingDocs.get(name) ?? [];
    this.replaceLocal((s) => withDoc(s, name, this.replay(name, serverValue, newer)));
  }

  private async revertDoc(name: DocName) {
    try {
      const body = await this.client.apiJson<{ rev: number; value: unknown }>(`/api/docs/${name}`);
      this.revs[name] = body.rev;
      this.adoptServerDoc(name, body.value);
    } catch {
      // sin conexión: queda el valor local hasta la próxima sincronización
    }
  }

  /** Venta completa del servidor (incluye el XML SRI, que /api/state y /api/sync omiten). */
  fetchOrder = (id: string): Promise<Order> =>
    this.client.apiJson<{ order: Order }>(`/api/orders/${encodeURIComponent(id)}`).then((b) => b.order);

  /** Nota de crédito completa del servidor (incluye el XML SRI). */
  fetchCreditNote = (id: string): Promise<CreditNote> =>
    this.client
      .apiJson<{ creditNote: CreditNote }>(`/api/credit-notes/${encodeURIComponent(id)}`)
      .then((b) => b.creditNote);

  /** Tras un PATCH rechazado, la copia local vuelve a ser la del servidor. */
  private async refetchOrder(id: string) {
    try {
      const order = await this.fetchOrder(id);
      this.replaceLocal((s) => ({ ...s, orders: s.orders.map((o) => (o.id === id ? order : o)) }));
    } catch {
      // sin conexión: la próxima sincronización la corrige si el servidor cambia
    }
  }

  private async refetchCreditNote(id: string) {
    try {
      const nc = await this.fetchCreditNote(id);
      this.replaceLocal((s) => ({ ...s, creditNotes: s.creditNotes.map((c) => (c.id === id ? nc : c)) }));
    } catch {
      // sin conexión
    }
  }

  /* ------------------------------ sincronización --------------------------- */

  syncNow = async (): Promise<void> => {
    if (!this.snap.state || this.syncing || !this.isIdle) return;
    this.syncing = true;
    const version = this.localVersion;
    try {
      const payload = await this.client.apiJson<SyncPayload>(`/api/sync?since=${this.cursor}`);
      // Si hubo cambios locales mientras tanto, se descarta y se reintenta en la próxima vuelta.
      if (version !== this.localVersion || !this.isIdle || !this.snap.state) return;
      const merged = mergeSync(this.snap.state, this.revs, payload);
      this.revs = merged.revs;
      this.cursor = merged.cursor;
      if (merged.state !== this.snap.state) this.set({ state: merged.state });
    } catch {
      // red caída: se reintenta en la próxima vuelta (401 ya cerró la sesión)
    } finally {
      this.syncing = false;
    }
  };

  /* --------------------------- operaciones dedicadas ----------------------- */

  private async op<T>(fn: () => Promise<T>): Promise<T> {
    this.busy++;
    try {
      while (this.flushing) await this.flushing;
      return await fn();
    } finally {
      this.busy--;
      setTimeout(() => void this.syncNow(), 0);
    }
  }

  createOrder = (input: NewOrderInput): Promise<Order> =>
    this.op(async () => {
      const { order } = await this.client.apiJson<{ order: Order }>('/api/orders', {
        method: 'POST',
        body: JSON.stringify(input),
      });
      this.replaceLocal((s) => ({
        ...s,
        orders: upsertById(s.orders, [order], byFolioDesc),
        nextFolio: Math.max(s.nextFolio, order.folio + 1),
        nextComandaSeq: (order.comandaNumber ?? order.folio) + 1,
      }));
      return order;
    });

  createCreditNote = (input: NewCreditNoteInput): Promise<CreditNote> =>
    this.op(async () => {
      const { creditNote } = await this.client.apiJson<{ creditNote: CreditNote }>('/api/credit-notes', {
        method: 'POST',
        body: JSON.stringify(input),
      });
      this.replaceLocal((s) => ({
        ...s,
        creditNotes: upsertById(s.creditNotes, [creditNote], byCreatedDesc),
        orders: s.orders.map((o) =>
          o.id === creditNote.affectedOrderId
            ? { ...o, creditNoteId: creditNote.id, creditNoteNumber: creditNote.creditNoteNumber }
            : o,
        ),
      }));
      return creditNote;
    });

  openShift = (input: { openingCash: number; note?: string; openedBy?: string }): Promise<CashShift> =>
    this.op(async () => {
      const { shift } = await this.client.apiJson<{ shift: CashShift }>('/api/shifts/open', {
        method: 'POST',
        body: JSON.stringify(input),
      });
      const seq = parseInt(shift.shiftNumber.replace(/\D/g, ''), 10);
      this.replaceLocal((s) => ({
        ...s,
        currentShift: shift,
        registerOpen: true,
        registerOpenedAt: shift.openedAt,
        openingFloat: shift.openingCash,
        cashMovements: shift.movements ?? [],
        nextShiftSeq: Number.isFinite(seq) ? seq + 1 : s.nextShiftSeq,
      }));
      return shift;
    });

  addCashMovement = (
    shiftId: string,
    input: { type: Extract<CashMovementType, 'ingreso' | 'retiro' | 'deposito_banco'>; amount: number; reason: string },
  ): Promise<CashMovement> =>
    this.op(async () => {
      const { movement } = await this.client.apiJson<{ movement: CashMovement }>(
        `/api/shifts/${encodeURIComponent(shiftId)}/movements`,
        { method: 'POST', body: JSON.stringify(input) },
      );
      this.replaceLocal((s) => ({
        ...s,
        currentShift:
          s.currentShift && s.currentShift.id === shiftId
            ? { ...s.currentShift, movements: [...(s.currentShift.movements || []), movement] }
            : s.currentShift,
        cashMovements: [movement, ...s.cashMovements],
      }));
      return movement;
    });

  removeCashMovement = (shiftId: string, movementId: string): Promise<void> =>
    this.op(async () => {
      await this.client.apiJson(
        `/api/shifts/${encodeURIComponent(shiftId)}/movements/${encodeURIComponent(movementId)}`,
        { method: 'DELETE' },
      );
      this.replaceLocal((s) => ({
        ...s,
        currentShift:
          s.currentShift && s.currentShift.id === shiftId
            ? { ...s.currentShift, movements: (s.currentShift.movements || []).filter((m) => m.id !== movementId) }
            : s.currentShift,
        cashMovements: s.cashMovements.filter((m) => m.id !== movementId),
      }));
    });

  closeShift = (shiftId: string, input: CloseShiftInput): Promise<{ shift: CashShift; closure: ShiftClosure }> =>
    this.op(async () => {
      const out = await this.client.apiJson<{ shift: CashShift; closure: ShiftClosure }>(
        `/api/shifts/${encodeURIComponent(shiftId)}/close`,
        { method: 'POST', body: JSON.stringify(input) },
      );
      this.replaceLocal((s) => ({
        ...s,
        currentShift: input.closeRegister ? out.shift : s.currentShift,
        registerOpen: input.closeRegister ? false : s.registerOpen,
        shiftClosures: upsertById(s.shiftClosures, [out.closure]),
      }));
      return out;
    });

  /** POST /api/import con un PosState completo y recarga el estado del servidor. */
  importState = (state: PosState): Promise<Record<string, number>> =>
    this.op(async () => {
      const { counts } = await this.client.apiJson<{ counts: Record<string, number> }>('/api/import', {
        method: 'POST',
        body: JSON.stringify({ state }),
      });
      await this.load();
      return counts;
    });

  /** POST /api/state/reset: limpia el sistema en el servidor y recarga el estado limpio. */
  resetDatabase = (scope: 'all' | 'operations' = 'all'): Promise<void> =>
    this.op(async () => {
      await this.client.apiJson<{ ok: boolean }>('/api/state/reset', {
        method: 'POST',
        body: JSON.stringify({ scope }),
      });
      this.pendingDocs.clear();
      this.entityOps.length = 0;
      await this.load();
    });

  updateUser = (
    userId: string,
    updates: {
      name: string;
      username: string;
      email: string;
      role: AppUser['role'];
      active: boolean;
    },
  ): Promise<AppUser> =>
    this.op(async () => {
      const res = await this.client.apiJson<{ ok: boolean; user: AppUser; configRev?: number }>(
        `/api/users/${encodeURIComponent(userId)}`,
        {
          method: 'PATCH',
          body: JSON.stringify(updates),
        },
      );
      if (typeof res.configRev === 'number') this.revs.config = res.configRev;
      this.replaceLocal((s) => ({
        ...s,
        config: {
          ...s.config,
          users: s.config.users.map((u) =>
            u.id === userId ? { ...u, ...updates, email: updates.email } : u,
          ),
        },
      }));
      return res.user;
    });

  deleteUser = (userId: string): Promise<void> =>
    this.op(async () => {
      const res = await this.client.apiJson<{ ok: boolean; configRev?: number }>(
        `/api/users/${encodeURIComponent(userId)}`,
        { method: 'DELETE' },
      );
      if (typeof res.configRev === 'number') this.revs.config = res.configRev;
      this.replaceLocal((s) => ({
        ...s,
        config: {
          ...s.config,
          users: s.config.users.filter((u) => u.id !== userId),
        },
      }));
    });
}

/** Estado del POS desde el servidor: carga inicial, cambios con rev y consulta cada 4 s. */
export function useServerState(options: { onError?: (msg: string) => void } = {}) {
  const ref = useRef<ServerStore | null>(null);
  if (!ref.current) ref.current = new ServerStore();
  const store = ref.current;
  store.onError = options.onError;
  const snap = useSyncExternalStore(store.subscribe, store.getSnapshot);

  useEffect(() => {
    void store.load();
    const timer = window.setInterval(() => void store.syncNow(), SYNC_INTERVAL_MS);
    const onVisible = () => {
      if (document.visibilityState === 'visible') void store.syncNow();
    };
    document.addEventListener('visibilitychange', onVisible);
    return () => {
      window.clearInterval(timer);
      document.removeEventListener('visibilitychange', onVisible);
    };
  }, [store]);

  return {
    state: snap.state,
    status: snap.status,
    error: snap.error,
    reload: store.load,
    updateState: store.updateState,
    setDoc: store.setDoc,
    createOrder: store.createOrder,
    createCreditNote: store.createCreditNote,
    openShift: store.openShift,
    addCashMovement: store.addCashMovement,
    removeCashMovement: store.removeCashMovement,
    closeShift: store.closeShift,
    importState: store.importState,
    resetDatabase: store.resetDatabase,
    updateUser: store.updateUser,
    deleteUser: store.deleteUser,
  };
}

export type ServerState = ReturnType<typeof useServerState>;
