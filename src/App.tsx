import { useEffect, useMemo, useRef, useState } from 'react';
import { api, logout, type Session } from './api/client';
import { loadCreditNoteXml, loadOrderXml, orderHasXml } from './api/sriXml';
import { useServerState, type ServerState } from './api/useServerState';
import {
  CloseCashReminderModal,
  OpenCashRequiredModal,
} from './components/CashShiftGuardModal';
import { CheckoutModal } from './components/CheckoutModal';
import { CreditNotesView } from './components/CreditNotesView';
import { DashboardView } from './components/DashboardView';
import {
  AjusteStockView,
  CategoriasView,
  KardexView,
  PromocionesView,
} from './components/InventoryModules';
import { LoginScreen } from './components/LoginScreen';
import { MenuManager } from './components/MenuManager';
import { OpenTicketsModal } from './components/OpenTicketsModal';
import { PosTerminal } from './components/PosTerminal';
import {
  HistorialComprasView,
  ProveedoresView,
  RegistrarComprasView,
} from './components/PurchasesModules';
import { ReceiptModal } from './components/ReceiptModal';
import { SalesHistory } from './components/SalesHistory';
import { CajaTurnosView, CloseShiftPayload } from './components/CajaTurnosView';
import { ClientesView, DevueltasSriView } from './components/SalesModules';
import { SettingsModules } from './components/SettingsModules';
import { ShiftCloseModal } from './components/ShiftCloseModal';
import { SplitBillModal } from './components/SplitBillModal';
import { TablesView } from './components/TablesView';
import { TopBar } from './components/TopBar';
import {
  ActiveTab,
  CartItem,
  CashMovementType,
  AppUser,
  CashShift,
  ComandaContent,
  CreditNote,
  Customer,
  HeldTicket,
  KardexEntry,
  Order,
  OrderStatus,
  PaymentMethod,
  PosState,
  Product,
  Promotion,
  Purchase,
  PurchaseItem,
  RestaurantTable,
  ServiceType,
  ShiftClosure,
  Supplier,
  SystemConfig,
} from './types/pos';
import {
  addProductToCartTop,
  applyStockAdjustment,
  buildComandaContent,
  buildPreCuentaOrder,
  calculatePurchaseTotals,
  effectiveChickenUnits,
  findLastOrder,
  generateSriAccessKey,
  getProductPromotionPrice,
  markComandaPrinted,
  roundMoney,
} from './utils/posLogic';
import { computeShiftSummary, shouldRemindCloseCashShift } from './utils/cashShift';
import { clearLegacyPosState, hasLegacyPosState, loadPosState } from './utils/storage';
import {
  checkSriAuthorizationByKey,
  emitFacturaToSri,
  emitNotaCreditoToSri,
} from './utils/sriApiClient';
import { formatSriDocumentNumber, getServerNextSequential } from './utils/sriConfigLogic';

const errorMessage = (err: unknown, fallback: string) =>
  (err as Error)?.message || fallback;

export default function App() {
  const [session, setSession] = useState<Session | null>(() => api.getSession());

  useEffect(() => {
    // Cualquier 401 de la API (token vencido, usuario desactivado) vuelve al login.
    api.setUnauthorizedHandler(() => setSession(null));
    return () => api.setUnauthorizedHandler(undefined);
  }, []);

  if (!session) return <LoginScreen onLoggedIn={setSession} />;

  return (
    <PosApp
      key={session.token}
      session={session}
      onLogout={async () => {
        await logout();
        setSession(null);
      }}
    />
  );
}

/** Carga el estado del servidor y muestra el POS cuando está listo. */
function PosApp({ session, onLogout }: { session: Session; onLogout: () => void }) {
  const errorHandler = useRef<(msg: string) => void>(() => {});
  const server = useServerState({ onError: (msg) => errorHandler.current(msg) });

  if (!server.state) {
    return (
      <div className="min-h-dvh bg-[#F4F5F7] text-[#18181B] flex items-center justify-center p-4">
        <div className="w-full max-w-sm bg-white border border-[#E5E7EB] rounded-2xl shadow-sm p-6 space-y-4 text-center">
          {server.status === 'error' ? (
            <>
              <p className="font-display text-lg font-bold">No se pudo cargar el sistema</p>
              <p className="text-xs text-[#6B7280]">{server.error}</p>
              <div className="flex gap-2 justify-center">
                <button
                  type="button"
                  onClick={() => void server.reload()}
                  className="px-4 py-2.5 text-xs font-bold text-white bg-[#F26B21] hover:bg-[#EA580C] rounded-xl cursor-pointer"
                >
                  Reintentar
                </button>
                <button
                  type="button"
                  onClick={onLogout}
                  className="px-4 py-2.5 text-xs font-semibold text-[#18181B] bg-white border border-[#D1D5DB] hover:bg-[#F3F4F6] rounded-xl cursor-pointer"
                >
                  Cerrar sesión
                </button>
              </div>
            </>
          ) : (
            <p className="text-sm font-medium text-[#6B7280]">Cargando datos del servidor…</p>
          )}
        </div>
      </div>
    );
  }

  return (
    <PosMain
      posState={server.state}
      server={server}
      session={session}
      onLogout={onLogout}
      errorHandler={errorHandler}
    />
  );
}

interface PosMainProps {
  posState: PosState;
  server: ServerState;
  session: Session;
  onLogout: () => void;
  errorHandler: { current: (msg: string) => void };
}

function PosMain({ posState, server, session, onLogout, errorHandler }: PosMainProps) {
  // Cambios optimistas: se aplican en memoria y el hook los guarda en el servidor.
  const setPosState = server.updateState;
  const [activeTab, setActiveTab] = useState<ActiveTab>('caja');

  // Active Ticket (Draft Order) state
  const [cart, setCart] = useState<CartItem[]>([]);
  const [serviceType, setServiceType] = useState<ServiceType>('local');
  const [tableNumber, setTableNumber] = useState<number>(1);
  const [selectedCustomerId, setSelectedCustomerId] = useState<string>('cust-cf');
  const [customerName, setCustomerName] = useState<string>('');
  const [customerPhone, setCustomerPhone] = useState<string>('');
  const [deliveryAddress, setDeliveryAddress] = useState<string>('');
  const [discountPercent, setDiscountPercent] = useState<number>(0);
  const [splitModalTarget, setSplitModalTarget] = useState<
    | { source: 'pos' }
    | { source: 'table'; table: RestaurantTable; ticket: HeldTicket }
    | null
  >(null);
  const [pendingSplitCheckout, setPendingSplitCheckout] = useState<{
    source: 'pos' | 'table';
    tableId?: string;
    tableNumber?: number;
    selectedItems: CartItem[];
    remainingItems: CartItem[];
    customer: Customer;
    documentType: '01' | '02';
    discountPercent: number;
  } | null>(null);
  const [documentType, setDocumentTypeState] = useState<'01' | '02'>(() => {
    try {
      const saved = window.sessionStorage.getItem('pos_selected_document_type');
      if (saved === '01' || saved === '02') return saved;
    } catch {
      // Ignore storage errors
    }
    return posState.config.company.taxRegime === 'RIMPE_NEGOCIO_POPULAR' ? '02' : '01';
  });

  const setDocumentType = (next: '01' | '02') => {
    setDocumentTypeState(next);
    try {
      window.sessionStorage.setItem('pos_selected_document_type', next);
    } catch {
      // Ignore storage errors
    }
  };

  // Modals & notifications
  const [checkoutOpen, setCheckoutOpen] = useState<boolean>(false);
  const [receiptOrder, setReceiptOrder] = useState<Order | null>(null);
  const [receiptInitialStep, setReceiptInitialStep] = useState<'comanda' | 'ticket'>('ticket');
  const [receiptComanda, setReceiptComanda] = useState<ComandaContent | null>(null);
  const [creditNoteTargetOrderId, setCreditNoteTargetOrderId] = useState<string | null>(null);
  const [shiftModalOpen, setShiftModalOpen] = useState<boolean>(false);
  const [openTicketsModalOpen, setOpenTicketsModalOpen] = useState<boolean>(false);
  const [openCashGuard, setOpenCashGuard] = useState<{
    description?: string;
    onAfterOpen?: () => void;
  } | null>(null);
  const [reminderClock, setReminderClock] = useState<number>(() => Date.now());
  const [reminderSnoozedUntil, setReminderSnoozedUntil] = useState<number>(0);
  const [reminderDismissedKey, setReminderDismissedKey] = useState<string>('');
  const [toastMessage, setToastMessage] = useState<string | null>(null);

  useEffect(() => {
    const id = window.setInterval(() => setReminderClock(Date.now()), 60_000);
    return () => window.clearInterval(id);
  }, []);

  useEffect(() => {
    if (!toastMessage) return;
    const timer = window.setTimeout(() => setToastMessage(null), 3200);
    return () => window.clearTimeout(timer);
  }, [toastMessage]);

  const showToast = (msg: string) => {
    setToastMessage(msg);
  };
  errorHandler.current = showToast;

  const checkoutBusy = useRef(false);
  const [legacyImportAvailable, setLegacyImportAvailable] = useState<boolean>(() => hasLegacyPosState());
  const [importing, setImporting] = useState(false);

  // Usuario de la sesión (el servidor valida su rol en cada operación).
  const activeUser: AppUser = posState.config.users.find((u) => u.id === session.user.id) ?? {
    id: session.user.id,
    name: session.user.name,
    username: session.user.username ?? '',
    email: session.user.email ?? '',
    role: session.user.role,
    active: session.user.active,
  };

  const showImportBanner =
    legacyImportAvailable && session.user.role === 'Administrador' && posState.orders.length === 0;

  const handleImportLegacy = async (state: PosState = loadPosState()) => {
    if (importing) return;
    setImporting(true);
    try {
      const counts = await server.importState(state);
      setLegacyImportAvailable(false);
      showToast(
        `Datos importados: ${counts.orders ?? 0} ventas, ${counts.creditNotes ?? 0} notas de crédito, ${
          counts.kardex ?? 0
        } movimientos de kardex.`
      );
    } catch (err) {
      showToast(errorMessage(err, 'No se pudo importar los datos.'));
    } finally {
      setImporting(false);
    }
  };

  // Cart Handlers
  const handleAddProductToCart = (product: Product, variant?: string) => {
    if (!product.available) return;
    const { promotion } = getProductPromotionPrice(
      product,
      posState.promotions,
      new Date(),
      variant
    );
    const qtyToAdd =
      promotion?.type === 'dos_por_uno'
        ? 2
        : promotion?.type === 'tres_por_dos'
        ? 3
        : 1;
    const cartProduct = {
      ...product,
      chickenUnits: effectiveChickenUnits(product, posState.products),
    };
    setCart((prev) => {
      let next = prev;
      for (let i = 0; i < qtyToAdd; i++) {
        next = addProductToCartTop(next, cartProduct, variant);
      }
      return next;
    });
  };

  const handleUpdateCartVariant = (cartItemId: string, variant: string) => {
    setCart((prev) =>
      prev.map((item) =>
        item.cartItemId === cartItemId ? { ...item, variant } : item
      )
    );
  };

  const handleUpdateCartQuantity = (cartItemId: string, delta: number) => {
    setCart((prev) =>
      prev
        .map((item) =>
          item.cartItemId === cartItemId
            ? { ...item, quantity: item.quantity + delta }
            : item
        )
        .filter((item) => item.quantity > 0)
    );
  };

  const handleRemoveCartItem = (cartItemId: string) => {
    setCart((prev) => prev.filter((item) => item.cartItemId !== cartItemId));
  };

  const handleUpdateCartNote = (cartItemId: string, note: string) => {
    setCart((prev) =>
      prev.map((item) =>
        item.cartItemId === cartItemId ? { ...item, note } : item
      )
    );
  };

  const handleClearCart = () => {
    setCart([]);
    setDiscountPercent(0);
    setSelectedCustomerId('cust-cf');
    setCustomerName('');
    setCustomerPhone('');
    setDeliveryAddress('');
  };

  const handleSelectCustomerForTicket = (customer: Customer) => {
    setSelectedCustomerId(customer.id);
    setCustomerName(customer.id === 'cust-cf' ? '' : customer.name);
    setCustomerPhone(customer.phone);
    if (customer.address && customer.id !== 'cust-cf') {
      setDeliveryAddress(customer.address);
    }
  };

  // Open / Parked Tickets Handlers
  const buildDefaultTicketLabel = () => {
    if (serviceType === 'mesa') {
      return customerName.trim()
        ? `Mesa ${tableNumber} · ${customerName.trim()}`
        : `Mesa ${tableNumber}`;
    }
    if (customerName.trim()) return customerName.trim();
    return serviceType === 'para_llevar' ? 'Para llevar' : 'En el local';
  };

  const handleParkCurrentTicket = (customLabel: string) => {
    if (cart.length === 0) return;
    const held: HeldTicket = {
      id: `held-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      label: customLabel.trim() || buildDefaultTicketLabel(),
      createdAt: new Date().toISOString(),
      serviceType,
      tableNumber,
      customerId: selectedCustomerId,
      customerName,
      customerPhone,
      deliveryAddress,
      discountPercent,
      items: cart,
    };
    setPosState((prev) => ({
      ...prev,
      heldTickets: [held, ...prev.heldTickets],
    }));
    handleClearCart();
    setServiceType('local');
    setOpenTicketsModalOpen(false);
    showToast(`Ticket "${held.label}" guardado en tickets abiertos.`);
  };

  const handleResumeHeldTicket = (ticketId: string) => {
    const target = posState.heldTickets.find((t) => t.id === ticketId);
    if (!target) return;

    setPosState((prev) => {
      const remaining = prev.heldTickets.filter((t) => t.id !== ticketId);
      if (cart.length > 0) {
        const autoParked: HeldTicket = {
          id: `held-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
          label: buildDefaultTicketLabel(),
          createdAt: new Date().toISOString(),
          serviceType,
          tableNumber,
          customerId: selectedCustomerId,
          customerName,
          customerPhone,
          deliveryAddress,
          discountPercent,
          items: cart,
        };
        return { ...prev, heldTickets: [autoParked, ...remaining] };
      }
      return { ...prev, heldTickets: remaining };
    });

    setCart(target.items);
    setServiceType(target.serviceType);
    if (target.tableNumber) setTableNumber(target.tableNumber);
    setSelectedCustomerId(target.customerId || 'cust-cf');
    setCustomerName(target.customerName);
    setCustomerPhone(target.customerPhone);
    setDeliveryAddress(target.deliveryAddress);
    setDiscountPercent(target.discountPercent);
    setOpenTicketsModalOpen(false);
    showToast(`Ticket "${target.label}" retomado en caja.`);
  };

  const handleDeleteHeldTicket = (ticketId: string) => {
    setPosState((prev) => ({
      ...prev,
      heldTickets: prev.heldTickets.filter((t) => t.id !== ticketId),
    }));
    showToast('Ticket abierto descartado.');
  };

  // Mesas: CRUD, ocupar, guardar pedido en mesa, retomar y cobrar
  const handleCreateTable = (data: { number: number; name: string; capacity?: number }) => {
    const newTable: RestaurantTable = {
      id: `tbl-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      number: data.number,
      name: data.name,
      ...(data.capacity ? { capacity: data.capacity } : {}),
      status: 'libre',
    };
    setPosState((prev) => ({
      ...prev,
      tables: [...(prev.tables ?? []), newTable],
    }));
    showToast(`${newTable.name} creada.`);
  };

  const handleCreateBatchTables = (from: number, to: number, capacity?: number) => {
    const existingNums = new Set((posState.tables ?? []).map((t) => t.number));
    const created: RestaurantTable[] = [];
    for (let n = from; n <= to; n++) {
      if (existingNums.has(n)) continue;
      created.push({
        id: `tbl-${Date.now()}-${n}-${Math.random().toString(36).slice(2, 5)}`,
        number: n,
        name: `Mesa ${n}`,
        ...(capacity ? { capacity } : {}),
        status: 'libre',
      });
    }
    if (created.length === 0) {
      showToast('Todas las mesas de ese rango ya existen.');
      return;
    }
    setPosState((prev) => ({
      ...prev,
      tables: [...(prev.tables ?? []), ...created],
    }));
    showToast(`${created.length} mesa(s) creada(s).`);
  };

  const handleUpdateTable = (
    id: string,
    patch: { number: number; name: string; capacity?: number }
  ) => {
    setPosState((prev) => ({
      ...prev,
      tables: (prev.tables ?? []).map((t) =>
        t.id === id
          ? {
              ...t,
              number: patch.number,
              name: patch.name,
              capacity: patch.capacity,
            }
          : t
      ),
    }));
    showToast(`${patch.name} actualizada.`);
  };

  const handleDeleteTable = (id: string) => {
    setPosState((prev) => ({
      ...prev,
      tables: (prev.tables ?? []).filter((t) => t.id !== id),
    }));
    showToast('Mesa eliminada.');
  };

  const handleOccupyTable = (id: string) => {
    const now = new Date().toISOString();
    setPosState((prev) => ({
      ...prev,
      tables: (prev.tables ?? []).map((t) =>
        t.id === id
          ? { ...t, status: 'ocupada', occupiedAt: t.occupiedAt || now }
          : t
      ),
    }));
    showToast('Mesa marcada como ocupada.');
  };

  const handleFreeTable = (id: string) => {
    const target = (posState.tables ?? []).find((t) => t.id === id);
    setPosState((prev) => ({
      ...prev,
      tables: (prev.tables ?? []).map((t) =>
        t.id === id
          ? {
              id: t.id,
              number: t.number,
              name: t.name,
              ...(t.capacity !== undefined ? { capacity: t.capacity } : {}),
              status: 'libre',
            }
          : t
      ),
      heldTickets: target
        ? prev.heldTickets.filter(
            (tk) => !(tk.serviceType === 'mesa' && tk.tableNumber === target.number)
          )
        : prev.heldTickets,
    }));
    if (target && serviceType === 'mesa' && tableNumber === target.number) {
      handleClearCart();
      setServiceType('local');
    }
    showToast(`${target?.name || 'Mesa'} marcada como libre.`);
  };

  /** Abre comanda / pre-cuenta de un pedido de mesa que todavía no se cobra. */
  const openTablePrint = (
    ticket: HeldTicket,
    comanda: ComandaContent = buildComandaContent(ticket.items)
  ) => {
    setReceiptInitialStep('comanda');
    setReceiptComanda(comanda);
    setReceiptOrder(
      buildPreCuentaOrder(ticket, {
        promotions: posState.promotions,
        documentType,
        taxRate: activeTaxRate,
        pricesIncludeTax: posState.config.admin.pricesIncludeTax !== false,
        customerIdentification: posState.customers.find((c) => c.id === ticket.customerId)
          ?.identification,
      })
    );
  };

  const lastOrder = findLastOrder(posState.orders, posState.heldTickets);
  const handlePrintLastOrder = () => {
    if (!lastOrder) return;
    if ('ticket' in lastOrder) {
      openTablePrint(lastOrder.ticket, lastOrder.ticket.lastComanda);
      return;
    }
    setReceiptInitialStep('comanda');
    setReceiptComanda(null);
    setReceiptOrder(lastOrder.sale);
  };

  /** Comprobante tras cobrar: la comanda solo lleva lo que cocina todavía no recibió. */
  const showSaleReceipt = (order: Order, soldItems: CartItem[]) => {
    const comanda = buildComandaContent(soldItems);
    setReceiptInitialStep(comanda.kind === 'reimpresion' ? 'ticket' : 'comanda');
    setReceiptComanda(comanda);
    setReceiptOrder(order);
  };

  const handleSaveCurrentCartToTable = () => {
    if (cart.length === 0) return;
    const targetNum = Math.max(1, tableNumber || 1);
    const now = new Date().toISOString();
    const tableTicket: HeldTicket = {
      id: `held-mesa-${targetNum}-${Date.now()}`,
      label: customerName.trim()
        ? `Mesa ${targetNum} · ${customerName.trim()}`
        : `Mesa ${targetNum}`,
      createdAt: now,
      serviceType: 'mesa',
      tableNumber: targetNum,
      customerId: selectedCustomerId,
      customerName,
      customerPhone,
      deliveryAddress,
      discountPercent,
      items: cart,
    };
    const comanda = buildComandaContent(tableTicket.items);
    const hasNewItems = comanda.kind !== 'reimpresion';

    setPosState((prev) => ({
      ...prev,
      heldTickets: [
        // Al guardar se muestra la comanda: lo guardado ya no vuelve a salir al agregar más.
        {
          ...tableTicket,
          items: markComandaPrinted(tableTicket.items),
          ...(hasNewItems ? { lastComanda: comanda } : {}),
        },
        ...prev.heldTickets.filter(
          (tk) => !(tk.serviceType === 'mesa' && tk.tableNumber === targetNum)
        ),
      ],
      tables: (prev.tables ?? []).map((t) =>
        t.number === targetNum
          ? { ...t, status: 'ocupada', occupiedAt: t.occupiedAt || now }
          : t
      ),
    }));

    handleClearCart();
    setServiceType('local');
    if (hasNewItems) openTablePrint(tableTicket, comanda);
    showToast(
      hasNewItems
        ? `Pedido guardado en Mesa ${targetNum}.`
        : `Pedido guardado en Mesa ${targetNum}. No hay productos nuevos para cocina.`
    );
  };

  const handleOpenTableInPos = (
    table: RestaurantTable,
    openCheckoutNow = false
  ) => {
    const now = new Date().toISOString();
    const tableTicket = posState.heldTickets.find(
      (tk) => tk.serviceType === 'mesa' && tk.tableNumber === table.number
    );
    const isSameTableAlreadyInPos =
      serviceType === 'mesa' && tableNumber === table.number;

    setPosState((prev) => {
      let nextHeld = prev.heldTickets.filter(
        (tk) => !(tk.serviceType === 'mesa' && tk.tableNumber === table.number)
      );
      if (cart.length > 0 && !isSameTableAlreadyInPos) {
        const parkNum = tableNumber;
        const autoParked: HeldTicket = {
          id: `held-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
          label: buildDefaultTicketLabel(),
          createdAt: now,
          serviceType,
          tableNumber: parkNum,
          customerId: selectedCustomerId,
          customerName,
          customerPhone,
          deliveryAddress,
          discountPercent,
          items: cart,
        };
        if (serviceType === 'mesa' && parkNum) {
          nextHeld = nextHeld.filter(
            (tk) => !(tk.serviceType === 'mesa' && tk.tableNumber === parkNum)
          );
        }
        nextHeld = [autoParked, ...nextHeld];
      }
      return {
        ...prev,
        heldTickets: nextHeld,
        tables: (prev.tables ?? []).map((t) =>
          t.id === table.id
            ? { ...t, status: 'ocupada', occupiedAt: t.occupiedAt || now }
            : t
        ),
      };
    });

    if (tableTicket) {
      // Mesas guardadas ("held-mesa-") antes de existir la marca: su pedido ya pasó por comanda.
      // Un pedido apartado sin guardar conserva sus productos pendientes para cocina.
      setCart(
        tableTicket.id.startsWith('held-mesa-')
          ? markComandaPrinted(tableTicket.items)
          : tableTicket.items
      );
      setSelectedCustomerId(tableTicket.customerId || 'cust-cf');
      setCustomerName(tableTicket.customerName);
      setCustomerPhone(tableTicket.customerPhone);
      setDeliveryAddress(tableTicket.deliveryAddress);
      setDiscountPercent(tableTicket.discountPercent);
    } else if (!isSameTableAlreadyInPos) {
      handleClearCart();
    }

    setServiceType('mesa');
    setTableNumber(table.number);
    setActiveTab('caja');

    const hasItemsAfterLoad = Boolean(
      (tableTicket && tableTicket.items.length > 0) ||
        (isSameTableAlreadyInPos && cart.length > 0)
    );
    if (openCheckoutNow && hasItemsAfterLoad) {
      setCheckoutOpen(true);
    } else if (openCheckoutNow) {
      showToast(`Agrega los productos de ${table.name} y presiona COBRAR para desocuparla.`);
    }
  };

  // Complete Checkout (SRI Invoice / Nota de Venta + Stock & Kardex deduction)
  const handleConfirmPayment = async ({
    paymentMethod,
    documentType = '01',
    paymentBank,
    paymentReference,
    cashReceived,
  }: {
    paymentMethod: PaymentMethod;
    documentType?: '01' | '02';
    paymentBank?: string;
    paymentReference?: string;
    cashReceived?: number;
    changeGiven?: number;
  }) => {
    const split = pendingSplitCheckout;
    const activeItems = split ? split.selectedItems : cart;
    if (checkoutBusy.current || activeItems.length === 0) return;

    const effectiveServiceType: ServiceType = split
      ? split.tableNumber
        ? 'mesa'
        : serviceType
      : serviceType;
    if (!isRegisterOpen) {
      setOpenCashGuard({
        description: 'La caja está cerrada; no se puede emitir el comprobante hasta abrir turno.',
        onAfterOpen: () => setCheckoutOpen(true),
      });
      return;
    }
    const effectiveTableNum = split ? split.tableNumber : tableNumber;
    const effectiveDiscount = split ? split.discountPercent : discountPercent;
    const effectiveCustomerId = split ? split.customer.id : selectedCustomerId;
    const effectiveCustomerName = split ? split.customer.name : customerName;
    const effectiveCustomerPhone = split ? split.customer.phone : customerPhone;

    checkoutBusy.current = true;
    let newOrder: Order;
    try {
      // Folio, secuencial SRI, clave de acceso, totales, stock, kardex y horno los calcula el servidor.
      newOrder = await server.createOrder({
        documentType,
        items: activeItems.map((ci) => ({
          productId: ci.productId,
          quantity: ci.quantity,
          note: ci.note,
          ...(ci.variant ? { variant: ci.variant } : {}),
        })),
        discountPercent: effectiveDiscount,
        serviceType: effectiveServiceType,
        tableNumber:
          effectiveServiceType === 'mesa' ? effectiveTableNum : undefined,
        customerId: effectiveCustomerId || undefined,
        customerName: effectiveCustomerName.trim() || undefined,
        customerPhone: effectiveCustomerPhone.trim() || undefined,
        deliveryAddress:
          effectiveServiceType === 'domicilio'
            ? deliveryAddress.trim()
            : undefined,
        paymentMethod,
        paymentBank,
        paymentReference,
        cashReceived: paymentMethod === 'efectivo' ? cashReceived : undefined,
      });
    } catch (err) {
      showToast(errorMessage(err, 'No se pudo registrar la venta.'));
      return;
    } finally {
      checkoutBusy.current = false;
    }

    const docLabel = documentType === '02' ? 'Nota de Venta' : 'Factura';

    if (split) {
      const remCount = split.remainingItems.reduce((s, i) => s + i.quantity, 0);
      if (split.remainingItems.length > 0) {
        if (split.source === 'table' && split.tableNumber) {
          const tblNum = split.tableNumber;
          setPosState((prev) => ({
            ...prev,
            heldTickets: prev.heldTickets.map((tk) =>
              tk.serviceType === 'mesa' && tk.tableNumber === tblNum
                ? { ...tk, items: split.remainingItems }
                : tk
            ),
          }));
        } else {
          setCart(split.remainingItems);
        }
        setPendingSplitCheckout(null);
        setCheckoutOpen(false);
        if (posState.config.register.autoPrintReceipt) {
          showSaleReceipt(newOrder, activeItems);
        }
        showToast(
          `${docLabel} ${newOrder.invoiceNumber} cobrada. Quedan ${remCount} artículo(s) pendientes${
            effectiveServiceType === 'mesa' && effectiveTableNum
              ? ` en Mesa ${effectiveTableNum}`
              : ''
          }.`
        );
      } else {
        if (effectiveServiceType === 'mesa' && effectiveTableNum) {
          const paidTableNum = effectiveTableNum;
          setPosState((prev) => ({
            ...prev,
            tables: (prev.tables ?? []).map((t) =>
              t.number === paidTableNum
                ? {
                    id: t.id,
                    number: t.number,
                    name: t.name,
                    ...(t.capacity !== undefined ? { capacity: t.capacity } : {}),
                    status: 'libre',
                  }
                : t
            ),
            heldTickets: prev.heldTickets.filter(
              (tk) => !(tk.serviceType === 'mesa' && tk.tableNumber === paidTableNum)
            ),
          }));
        }
        if (split.source === 'pos') {
          handleClearCart();
          setServiceType('local');
        }
        setPendingSplitCheckout(null);
        setCheckoutOpen(false);
        if (posState.config.register.autoPrintReceipt) {
          showSaleReceipt(newOrder, activeItems);
        }
        showToast(
          effectiveServiceType === 'mesa' && effectiveTableNum
            ? `${docLabel} ${newOrder.invoiceNumber} cobrada y Mesa ${effectiveTableNum} desocupada.`
            : `${docLabel} ${newOrder.invoiceNumber} cobrada por completo.`
        );
      }

      if (documentType === '01' && posState.config.admin.autoSendSri) {
        void sendOrderToSriReal(newOrder, posState.config);
      }
      return;
    }

    if (serviceType === 'mesa') {
      const paidTableNum = tableNumber;
      setPosState((prev) => ({
        ...prev,
        tables: (prev.tables ?? []).map((t) =>
          t.number === paidTableNum
            ? {
                id: t.id,
                number: t.number,
                name: t.name,
                ...(t.capacity !== undefined ? { capacity: t.capacity } : {}),
                status: 'libre',
              }
            : t
        ),
        heldTickets: prev.heldTickets.filter(
          (tk) => !(tk.serviceType === 'mesa' && tk.tableNumber === paidTableNum)
        ),
      }));
      setServiceType('local');
    }

    setCheckoutOpen(false);
    if (posState.config.register.autoPrintReceipt) {
      showSaleReceipt(newOrder, activeItems);
    }
    handleClearCart();
    if (serviceType === 'para_llevar') setServiceType('local');
    showToast(
      serviceType === 'mesa'
        ? `${docLabel} ${newOrder.invoiceNumber} cobrada y Mesa ${tableNumber} desocupada.`
        : `${docLabel} ${newOrder.invoiceNumber} cobrada y enviada a cocina.`
    );

    if (documentType === '01' && posState.config.admin.autoSendSri) {
      void sendOrderToSriReal(newOrder, posState.config);
    }
  };

  const applySriOrderResult = (
    orderId: string,
    res: Awaited<ReturnType<typeof emitFacturaToSri>>
  ) => {
    setPosState((prev) => ({
      ...prev,
      orders: prev.orders.map((o) =>
        o.id === orderId
          ? {
              ...o,
              accessKey: res.claveAcceso || o.accessKey,
              sriStatus: res.status,
              sriAuthorizationNumber: res.numeroAutorizacion,
              sriAuthorizationDate: res.fechaAutorizacion,
              sriSignedXml: res.signedXml || o.sriSignedXml,
              sriAuthorizedXml: res.authorizedXml || o.sriAuthorizedXml,
              sriErrorMessage:
                res.status === 'autorizada' ? undefined : res.errorMessage,
              sriMessages: res.messages.map((m) => m.mensaje),
            }
          : o
      ),
    }));
    setReceiptOrder((curr) =>
      curr && curr.id === orderId
        ? {
            ...curr,
            accessKey: res.claveAcceso || curr.accessKey,
            sriStatus: res.status,
            sriAuthorizationNumber: res.numeroAutorizacion,
            sriAuthorizationDate: res.fechaAutorizacion,
            sriSignedXml: res.signedXml || curr.sriSignedXml,
            sriAuthorizedXml: res.authorizedXml || curr.sriAuthorizedXml,
            sriErrorMessage:
              res.status === 'autorizada' ? undefined : res.errorMessage,
          }
        : curr
    );
  };

  const sendOrderToSriReal = async (order: Order, config: SystemConfig) => {
    try {
      const res = await emitFacturaToSri({ order, config });
      applySriOrderResult(order.id, res);
      if (res.status === 'autorizada') {
        showToast(`Factura ${order.invoiceNumber} AUTORIZADA por el SRI.`);
      } else if (res.status === 'devuelta') {
        showToast(`Factura ${order.invoiceNumber} DEVUELTA por el SRI: ${res.errorMessage || 'Revisa Devueltas SRI'}`);
      } else if (res.errorMessage) {
        showToast(`Factura ${order.invoiceNumber} pendiente SRI: ${res.errorMessage}`);
      }
    } catch (err) {
      const msg = (err as Error)?.message || 'Error de conexión con servidor SRI.';
      setPosState((prev) => ({
        ...prev,
        orders: prev.orders.map((o) =>
          o.id === order.id ? { ...o, sriStatus: 'pendiente', sriErrorMessage: msg } : o
        ),
      }));
    }
  };

  // Kitchen & Order Status Updates
  const handleUpdateOrderStatus = (orderId: string, nextStatus: OrderStatus) => {
    // Solo cambia el estado: al anular, el servidor devuelve stock, horno y kardex en una
    // transacción (una sola vez aunque dos equipos anulen la misma venta).
    setPosState((prev) => {
      const target = prev.orders.find((o) => o.id === orderId);
      if (!target || target.status === nextStatus) return prev;
      return {
        ...prev,
        orders: prev.orders.map((o) =>
          o.id === orderId
            ? {
                ...o,
                status: nextStatus,
                sriStatus: nextStatus === 'cancelado' ? 'anulada' : o.sriStatus,
              }
            : o
        ),
      };
    });

    if (nextStatus === 'cancelado') {
      showToast('Factura anulada y stock devuelto al inventario.');
    }
  };

  // SRI Retry & Check Handlers
  const handleRetrySri = async (
    orderId: string,
    updates: { customerIdentification: string; customerName: string; customerEmail: string }
  ) => {
    const target = posState.orders.find((o) => o.id === orderId);
    if (!target) return;

    const updatedOrder: Order = {
      ...target,
      customerIdentification: updates.customerIdentification,
      customerName: updates.customerName,
      customerEmail: updates.customerEmail,
      sriStatus: 'pendiente',
      sriErrorMessage: undefined,
      accessKey: generateSriAccessKey(
        target.createdAt || new Date().toISOString(),
        posState.config.company.ruc,
        target.invoiceNumber,
        posState.config.signature.environment,
        '01'
      ),
    };

    setPosState((prev) => ({
      ...prev,
      orders: prev.orders.map((o) => (o.id === orderId ? updatedOrder : o)),
    }));

    await sendOrderToSriReal(updatedOrder, posState.config);
  };

  const handleSyncSriOrder = async (orderId: string) => {
    const target = posState.orders.find((o) => o.id === orderId);
    if (!target) return;
    // El XML no viene en el estado: se pide al servidor antes de decidir si se consulta o se reenvía.
    let signedXml: string | undefined;
    if (target.accessKey && orderHasXml(target)) {
      try {
        signedXml = (await loadOrderXml(target)).signedXml;
      } catch (err) {
        showToast(errorMessage(err, 'No se pudo obtener el XML de la factura.'));
        return;
      }
    }
    if (signedXml && target.accessKey) {
      const envCode = posState.config.signature.environment === 'produccion' ? '2' : '1';
      const checkRes = await checkSriAuthorizationByKey(
        target.accessKey,
        envCode,
        signedXml
      );
      if (checkRes.status === 'autorizada' || checkRes.status === 'devuelta') {
        applySriOrderResult(orderId, checkRes);
        showToast(
          checkRes.status === 'autorizada'
            ? `Factura ${target.invoiceNumber} AUTORIZADA por el SRI.`
            : `SRI devolvió ${target.invoiceNumber}: ${checkRes.errorMessage || ''}`
        );
        return;
      }
    }
    await sendOrderToSriReal(target, posState.config);
  };

  // Credit Notes (04) Handlers
  const applySriCreditNoteResult = (
    creditNoteId: string,
    res: Awaited<ReturnType<typeof emitNotaCreditoToSri>>
  ) => {
    setPosState((prev) => ({
      ...prev,
      creditNotes: prev.creditNotes.map((cn) =>
        cn.id === creditNoteId
          ? {
              ...cn,
              accessKey: res.claveAcceso || cn.accessKey,
              sriStatus: res.status,
              authorizationNumber: res.numeroAutorizacion,
              authorizationDate: res.fechaAutorizacion,
              signedXml: res.signedXml || cn.signedXml,
              authorizedXml: res.authorizedXml || cn.authorizedXml,
              sriErrorMessage:
                res.status === 'autorizada' ? undefined : res.errorMessage,
              sriMessages: res.messages.map((m) => m.mensaje),
            }
          : cn
      ),
    }));
  };

  const executeEmitCreditNote = async (payload: {
    affectedOrder: Order;
    reason: string;
    items: CartItem[];
    subtotalBeforeTax: number;
    taxRate: number;
    taxAmount: number;
    total: number;
  }) => {
    // Devolución total: sin items (el servidor usa las cifras de la factura). Parcial: líneas y cantidades.
    const order = payload.affectedOrder;
    const isTotal = order.items.every((line) =>
      payload.items.some((it) => it.cartItemId === line.cartItemId && it.quantity >= line.quantity)
    );
    let newNc: CreditNote;
    try {
      newNc = await server.createCreditNote({
        orderId: order.id,
        reason: payload.reason,
        items: isTotal
          ? undefined
          : payload.items.map((it) => ({ cartItemId: it.cartItemId, quantity: it.quantity })),
      });
    } catch (err) {
      showToast(errorMessage(err, 'No se pudo emitir la Nota de Crédito.'));
      return;
    }
    const creditNoteNumber = newNc.creditNoteNumber;

    try {
      const res = await emitNotaCreditoToSri({
        creditNote: newNc,
        config: posState.config,
      });
      applySriCreditNoteResult(newNc.id, res);
      if (res.status === 'autorizada') {
        showToast(`Nota de Crédito ${creditNoteNumber} AUTORIZADA por el SRI.`);
      } else if (res.status === 'devuelta') {
        showToast(`Nota de Crédito ${creditNoteNumber} DEVUELTA: ${res.errorMessage || ''}`);
      } else {
        showToast(`Nota de Crédito ${creditNoteNumber} pendiente: ${res.errorMessage || ''}`);
      }
    } catch (err) {
      const msg = (err as Error)?.message || 'Error enviando Nota de Crédito al SRI.';
      setPosState((prev) => ({
        ...prev,
        creditNotes: prev.creditNotes.map((cn) =>
          cn.id === newNc.id ? { ...cn, sriErrorMessage: msg } : cn
        ),
      }));
      showToast(msg);
    }
  };

  const handleEmitCreditNote = async (
    payload: Parameters<typeof executeEmitCreditNote>[0]
  ) => {
    if (!isRegisterOpen) {
      setOpenCashGuard({
        description: `Para emitir la Nota de Crédito sobre la factura ${payload.affectedOrder.invoiceNumber}, primero abre la caja.`,
        onAfterOpen: () => {
          void executeEmitCreditNote(payload);
        },
      });
      return;
    }
    await executeEmitCreditNote(payload);
  };

  const handleCheckCreditNoteAuth = async (creditNoteId: string) => {
    const nc = posState.creditNotes.find((c) => c.id === creditNoteId);
    if (!nc) return;
    const envCode = posState.config.signature.environment === 'produccion' ? '2' : '1';
    let signedXml: string | undefined;
    try {
      signedXml = (await loadCreditNoteXml(nc)).signedXml;
    } catch {
      // la consulta por clave de acceso funciona sin el XML
    }
    const res = await checkSriAuthorizationByKey(nc.accessKey, envCode, signedXml);
    applySriCreditNoteResult(creditNoteId, res);
    showToast(
      res.status === 'autorizada'
        ? `Nota de Crédito ${nc.creditNoteNumber} AUTORIZADA.`
        : res.errorMessage || `Estado SRI: ${res.status}`
    );
  };

  const handleRetryCreditNote = async (creditNoteId: string) => {
    const nc = posState.creditNotes.find((c) => c.id === creditNoteId);
    if (!nc) return;
    const res = await emitNotaCreditoToSri({
      creditNote: nc,
      config: posState.config,
    });
    applySriCreditNoteResult(creditNoteId, res);
    showToast(
      res.status === 'autorizada'
        ? `Nota de Crédito ${nc.creditNoteNumber} AUTORIZADA por el SRI.`
        : res.errorMessage || `Estado SRI: ${res.status}`
    );
  };

  // Customers CRUD
  const handleAddCustomer = (input: Omit<Customer, 'id' | 'createdAt'>): Customer => {
    const created: Customer = {
      ...input,
      id: `cust-${Date.now()}`,
      createdAt: new Date().toISOString(),
    };
    setPosState((prev) => ({ ...prev, customers: [created, ...prev.customers] }));
    showToast(`Cliente "${created.name}" registrado.`);
    return created;
  };

  const handleUpdateCustomer = (
    id: string,
    updates: Omit<Customer, 'id' | 'createdAt'>
  ) => {
    setPosState((prev) => ({
      ...prev,
      customers: prev.customers.map((c) =>
        c.id === id ? { ...c, ...updates } : c
      ),
    }));
    showToast(`Cliente "${updates.name}" actualizado.`);
  };

  const handleDeleteCustomer = (id: string) => {
    setPosState((prev) => ({
      ...prev,
      customers: prev.customers.filter((c) => c.id !== id),
    }));
    showToast('Cliente eliminado.');
  };

  // Purchases & Suppliers Handlers
  const handleRegisterPurchase = (input: {
    supplierId: string;
    invoiceNumber: string;
    paymentMethod: PaymentMethod;
    taxRate: number;
    items: PurchaseItem[];
    notes: string;
    excludeFromCashRegister?: boolean;
  }): Purchase => {
    const supplier = posState.suppliers.find((s) => s.id === input.supplierId);
    const totals = calculatePurchaseTotals(input.items, input.taxRate);
    const nowIso = new Date().toISOString();

    const purchase: Purchase = {
      id: `pur-${Date.now()}`,
      invoiceNumber: input.invoiceNumber,
      supplierId: input.supplierId,
      supplierName: supplier?.name ?? 'Proveedor',
      createdAt: nowIso,
      paymentMethod: input.paymentMethod,
      items: input.items,
      subtotal: totals.subtotal,
      taxAmount: totals.taxAmount,
      total: totals.total,
      notes: input.notes,
      status: 'registrada',
      ...(input.excludeFromCashRegister ? { excludeFromCashRegister: true } : {}),
    };

    setPosState((prev) => {
      const newKardex: KardexEntry[] = [];
      const updatedProducts = prev.products.map((prod) => {
        const matchedLines = input.items.filter((i) => i.productId === prod.id);
        if (matchedLines.length === 0) return prod;
        const qtyAdded = matchedLines.reduce((s, l) => s + l.quantity, 0);
        const latestCost = matchedLines[matchedLines.length - 1].unitCost;
        const nextStock = roundMoney(prod.stock + qtyAdded);
        newKardex.push({
          id: `kdx-pur-${Date.now()}-${prod.sku}`,
          createdAt: nowIso,
          productId: prod.id,
          productSku: prod.sku,
          productName: prod.name,
          type: 'compra',
          reference: `COMP ${purchase.invoiceNumber}`,
          qtyIn: qtyAdded,
          qtyOut: 0,
          previousStock: prod.stock,
          newStock: nextStock,
          unitCost: latestCost,
          note: `Compra a ${purchase.supplierName}`,
        });
        return { ...prod, stock: nextStock, cost: latestCost };
      });

      return {
        ...prev,
        products: updatedProducts,
        purchases: [purchase, ...prev.purchases],
        kardex: [...newKardex, ...prev.kardex],
      };
    });

    showToast(`Compra ${purchase.invoiceNumber} registrada y sumada al inventario.`);
    return purchase;
  };

  const handleUpdatePurchase = (
    purchaseId: string,
    input: {
      supplierId: string;
      invoiceNumber: string;
      paymentMethod: PaymentMethod;
      taxRate: number;
      items: PurchaseItem[];
      notes: string;
    }
  ) => {
    const supplier = posState.suppliers.find((s) => s.id === input.supplierId);
    const totals = calculatePurchaseTotals(input.items, input.taxRate);
    const nowIso = new Date().toISOString();

    setPosState((prev) => {
      const target = prev.purchases.find((p) => p.id === purchaseId);
      if (!target) return prev;

      const newKardex: KardexEntry[] = [];
      const updatedProducts =
        target.status !== 'registrada'
          ? prev.products
          : prev.products.map((prod) => {
              const oldQty = target.items
                .filter((i) => i.productId === prod.id)
                .reduce((s, i) => s + i.quantity, 0);
              const matchedNew = input.items.filter((i) => i.productId === prod.id);
              const newQty = matchedNew.reduce((s, i) => s + i.quantity, 0);
              const delta = roundMoney(newQty - oldQty);
              const latestCost =
                matchedNew.length > 0
                  ? matchedNew[matchedNew.length - 1].unitCost
                  : prod.cost;
              if (delta === 0 && latestCost === prod.cost) return prod;

              const nextStock = roundMoney(Math.max(0, prod.stock + delta));
              if (delta !== 0) {
                newKardex.push({
                  id: `kdx-ep-${Date.now()}-${prod.sku}`,
                  createdAt: nowIso,
                  productId: prod.id,
                  productSku: prod.sku,
                  productName: prod.name,
                  type: delta > 0 ? 'ajuste_entrada' : 'ajuste_salida',
                  reference: `EDIT COMP ${input.invoiceNumber}`,
                  qtyIn: delta > 0 ? delta : 0,
                  qtyOut: delta < 0 ? Math.abs(delta) : 0,
                  previousStock: prod.stock,
                  newStock: nextStock,
                  unitCost: latestCost,
                  note: 'Edición de compra a proveedor',
                });
              }
              return { ...prod, stock: nextStock, cost: latestCost };
            });

      return {
        ...prev,
        products: updatedProducts,
        kardex: [...newKardex, ...prev.kardex],
        purchases: prev.purchases.map((p) =>
          p.id === purchaseId
            ? {
                ...p,
                supplierId: input.supplierId,
                supplierName: supplier?.name ?? p.supplierName,
                invoiceNumber: input.invoiceNumber,
                paymentMethod: input.paymentMethod,
                items: input.items,
                subtotal: totals.subtotal,
                taxAmount: totals.taxAmount,
                total: totals.total,
                notes: input.notes,
              }
            : p
        ),
      };
    });

    showToast(`Compra ${input.invoiceNumber} actualizada.`);
  };

  const handleDeletePurchase = (purchaseId: string) => {
    setPosState((prev) => {
      const target = prev.purchases.find((p) => p.id === purchaseId);
      if (!target) return prev;
      const nowIso = new Date().toISOString();
      const newKardex: KardexEntry[] = [];
      const updatedProducts =
        target.status !== 'registrada'
          ? prev.products
          : prev.products.map((prod) => {
              const qty = target.items
                .filter((i) => i.productId === prod.id)
                .reduce((s, i) => s + i.quantity, 0);
              if (qty <= 0) return prod;
              const nextStock = roundMoney(Math.max(0, prod.stock - qty));
              newKardex.push({
                id: `kdx-dp-${Date.now()}-${prod.sku}`,
                createdAt: nowIso,
                productId: prod.id,
                productSku: prod.sku,
                productName: prod.name,
                type: 'ajuste_salida',
                reference: `ELIM COMP ${target.invoiceNumber}`,
                qtyIn: 0,
                qtyOut: qty,
                previousStock: prod.stock,
                newStock: nextStock,
                unitCost: prod.cost,
                note: 'Eliminación de compra a proveedor',
              });
              return { ...prod, stock: nextStock };
            });

      return {
        ...prev,
        products: updatedProducts,
        kardex: [...newKardex, ...prev.kardex],
        purchases: prev.purchases.filter((p) => p.id !== purchaseId),
      };
    });
    showToast('Registro de compra eliminado.');
  };

  const handleAddSupplier = (s: Omit<Supplier, 'id'>): Supplier => {
    const created: Supplier = { ...s, id: `sup-${Date.now()}` };
    setPosState((prev) => ({ ...prev, suppliers: [created, ...prev.suppliers] }));
    showToast(`Proveedor "${created.name}" registrado.`);
    return created;
  };

  const handleUpdateSupplier = (id: string, updates: Omit<Supplier, 'id'>) => {
    setPosState((prev) => ({
      ...prev,
      suppliers: prev.suppliers.map((s) => (s.id === id ? { ...s, ...updates } : s)),
    }));
    showToast(`Proveedor "${updates.name}" actualizado.`);
  };

  const handleDeleteSupplier = (id: string) => {
    setPosState((prev) => ({
      ...prev,
      suppliers: prev.suppliers.filter((s) => s.id !== id),
    }));
    showToast('Proveedor eliminado.');
  };

  // Inventory, Categories, Promotions, Stock Adjustment
  const handleUpdateProduct = (
    productId: string,
    updates: Omit<Product, 'id' | 'sku'>
  ) => {
    setPosState((prev) => ({
      ...prev,
      products: prev.products.map((p) =>
        p.id === productId ? { ...p, ...updates } : p
      ),
    }));
    showToast(`"${updates.name}" actualizado en el inventario.`);
  };

  const handleDeleteProduct = (productId: string) => {
    const target = posState.products.find((p) => p.id === productId);
    setPosState((prev) => ({
      ...prev,
      products: prev.products.filter((p) => p.id !== productId),
    }));
    setCart((prev) => prev.filter((item) => item.productId !== productId));
    showToast(
      target
        ? `"${target.name}" eliminado del inventario.`
        : 'Producto eliminado del inventario.'
    );
  };

  const handleAddNewProduct = (
    newProd: Omit<Product, 'id' | 'sku' | 'available'> & { available?: boolean }
  ): Product => {
    const maxSku = posState.products.reduce((max, p) => {
      const num = parseInt(p.sku, 10);
      return Number.isFinite(num) && num > max ? num : max;
    }, 100);
    const created: Product = {
      ...newProd,
      id: `prod-${Date.now()}`,
      sku: String(maxSku + 1),
      available: newProd.available ?? true,
    };
    setPosState((prev) => ({
      ...prev,
      products: [created, ...prev.products],
    }));
    showToast(`"${newProd.name}" agregado al inventario.`);
    return created;
  };

  const handleAddCategory = ({ label, description }: { label: string; description: string }) => {
    const slug = label
      .toLowerCase()
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '')
      .replace(/[^a-z0-9]+/g, '_')
      .replace(/^_|_$/g, '');
    const baseId = slug || `cat_${Date.now()}`;
    setPosState((prev) => {
      const id = prev.categories.some((c) => c.id === baseId)
        ? `${baseId}_${Date.now().toString(36)}`
        : baseId;
      return {
        ...prev,
        categories: [...prev.categories, { id, label, description, active: true }],
      };
    });
    showToast(`Categoría "${label}" creada.`);
  };

  const handleUpdateCategory = (
    id: string,
    updates: { label: string; description: string }
  ) => {
    setPosState((prev) => ({
      ...prev,
      categories: prev.categories.map((c) =>
        c.id === id
          ? { ...c, label: updates.label, description: updates.description }
          : c
      ),
    }));
    showToast(`Categoría "${updates.label}" actualizada.`);
  };

  const handleToggleCategory = (id: string) => {
    setPosState((prev) => ({
      ...prev,
      categories: prev.categories.map((c) =>
        c.id === id ? { ...c, active: !c.active } : c
      ),
    }));
  };

  const handleDeleteCategory = (id: string) => {
    setPosState((prev) => {
      const remaining = prev.categories.filter((c) => c.id !== id);
      if (remaining.length === 0) return prev;
      const fallbackId = remaining[0].id;
      return {
        ...prev,
        categories: remaining,
        products: prev.products.map((p) =>
          p.category === id ? { ...p, category: fallbackId } : p
        ),
      };
    });
    showToast('Categoría eliminada.');
  };

  const handleAddPromotion = (p: Omit<Promotion, 'id'>) => {
    setPosState((prev) => ({
      ...prev,
      promotions: [{ ...p, id: `promo-${Date.now()}` }, ...prev.promotions],
    }));
    showToast(`Promoción "${p.name}" creada.`);
  };

  const handleUpdatePromotion = (id: string, updates: Omit<Promotion, 'id'>) => {
    setPosState((prev) => ({
      ...prev,
      promotions: prev.promotions.map((p) => (p.id === id ? { ...updates, id } : p)),
    }));
    showToast(`Promoción "${updates.name}" actualizada.`);
  };

  const handleTogglePromotion = (id: string) => {
    setPosState((prev) => ({
      ...prev,
      promotions: prev.promotions.map((p) =>
        p.id === id ? { ...p, active: !p.active } : p
      ),
    }));
  };

  const handleDeletePromotion = (id: string) => {
    setPosState((prev) => ({
      ...prev,
      promotions: prev.promotions.filter((p) => p.id !== id),
    }));
    showToast('Promoción eliminada.');
  };

  const handleAdjustStock = (input: {
    mode: 'entrada' | 'salida' | 'merma' | 'conteo';
    reason: string;
    items: { productId: string; quantity: number }[];
  }) => {
    if (input.items.length === 0) return;
    const nowIso = new Date().toISOString();
    setPosState((prev) => {
      const updatedProducts = [...prev.products];
      const newEntries: KardexEntry[] = [];
      let seq = prev.kardex.length;

      for (const item of input.items) {
        const idx = updatedProducts.findIndex((p) => p.id === item.productId);
        if (idx < 0) continue;
        const target = updatedProducts[idx];
        const result = applyStockAdjustment(target.stock, input.mode, item.quantity);
        const kardexType =
          input.mode === 'entrada'
            ? 'ajuste_entrada'
            : input.mode === 'merma'
            ? 'merma'
            : result.qtyIn > 0
            ? 'ajuste_entrada'
            : 'ajuste_salida';

        seq += 1;
        newEntries.push({
          id: `kdx-adj-${Date.now()}-${seq}`,
          createdAt: nowIso,
          productId: target.id,
          productSku: target.sku,
          productName: target.name,
          type: kardexType,
          reference: `AJU-${String(seq).padStart(3, '0')}`,
          qtyIn: result.qtyIn,
          qtyOut: result.qtyOut,
          previousStock: target.stock,
          newStock: result.newStock,
          unitCost: target.cost,
          note: input.reason,
        });

        updatedProducts[idx] = { ...target, stock: result.newStock };
      }

      if (newEntries.length === 0) return prev;
      return {
        ...prev,
        products: updatedProducts,
        kardex: [...newEntries.reverse(), ...prev.kardex],
      };
    });
    showToast(
      input.items.length === 1
        ? 'Ajuste de stock aplicado y registrado en Kardex.'
        : `Ajuste aplicado a ${input.items.length} productos y registrado en Kardex.`
    );
  };

  const activeShift: CashShift = posState.currentShift ?? {
    id: 'shift-fallback',
    shiftNumber: `T-${String((posState.shiftClosures?.length ?? 0) + 1).padStart(3, '0')}`,
    status: posState.registerOpen ? 'open' : 'closed',
    openedAt: posState.registerOpenedAt,
    openedBy: activeUser?.name ?? 'Cajero',
    openingCash: posState.openingFloat,
    movements: posState.cashMovements,
  };
  const isRegisterOpen = Boolean(posState.registerOpen && activeShift.status === 'open');

  const todayKey = new Date(reminderClock).toISOString().slice(0, 10);
  const currentDismissKey = `${activeShift.id}:${todayKey}`;
  const closeReminder = useMemo(
    () =>
      isRegisterOpen
        ? shouldRemindCloseCashShift(
            activeShift,
            posState.config.register,
            new Date(reminderClock)
          )
        : { remind: false, reason: null, title: '', message: '' },
    [isRegisterOpen, activeShift, posState.config.register, reminderClock]
  );
  const showCloseReminderModal =
    closeReminder.remind &&
    reminderDismissedKey !== currentDismissKey &&
    reminderClock >= reminderSnoozedUntil &&
    !shiftModalOpen &&
    !checkoutOpen &&
    !receiptOrder;

  const activeShiftSummary = useMemo(
    () => computeShiftSummary(activeShift, posState.orders, posState.purchases).summary,
    [activeShift, posState.orders, posState.purchases]
  );

  // Register Open / Close & Shift Reconciliation
  const handleOpenRegister = async (
    openingAmount: number,
    note: string,
    openedBy?: string
  ): Promise<boolean> => {
    try {
      const shift = await server.openShift({
        openingCash: roundMoney(openingAmount),
        note,
        ...(openedBy?.trim() ? { openedBy: openedBy.trim() } : {}),
      });
      showToast(`Turno ${shift.shiftNumber} abierto por ${shift.openedBy}.`);
      return true;
    } catch (err) {
      showToast(errorMessage(err, 'No se pudo abrir el turno.'));
      return false;
    }
  };

  const guardOpenCashThen = (description: string, onProceed: () => void) => {
    if (isRegisterOpen) {
      onProceed();
      return;
    }
    setOpenCashGuard({ description, onAfterOpen: onProceed });
  };

  const handleAddCashMovement = async (
    type: Extract<CashMovementType, 'ingreso' | 'retiro' | 'deposito_banco'>,
    amount: number,
    reason: string
  ) => {
    try {
      await server.addCashMovement(activeShift.id, { type, amount: roundMoney(amount), reason });
      const label =
        type === 'deposito_banco'
          ? 'depósito bancario'
          : type === 'retiro'
          ? 'retiro'
          : 'ingreso';
      showToast(`Movimiento de ${label} registrado en caja.`);
    } catch (err) {
      showToast(errorMessage(err, 'No se pudo registrar el movimiento.'));
    }
  };

  const handleRemoveCashMovement = async (movementId: string) => {
    try {
      await server.removeCashMovement(activeShift.id, movementId);
      showToast('Movimiento eliminado del turno.');
    } catch (err) {
      showToast(errorMessage(err, 'No se pudo eliminar el movimiento.'));
    }
  };

  const handleRegisterShiftClosure = async (
    payload: CloseShiftPayload
  ): Promise<ShiftClosure | null> => {
    try {
      // Totales esperados, diferencias y acta los calcula el servidor con las ventas del turno.
      const { closure } = await server.closeShift(activeShift.id, {
        countedCash: roundMoney(payload.countedCash),
        actualTransferCounted: roundMoney(payload.actualTransferCounted),
        actualCardCounted: roundMoney(payload.actualCardCounted),
        closedBy: payload.closedBy || activeUser?.name,
        notes: payload.notes,
        closingDenominations: payload.closingDenominations,
        closeRegister: payload.closeRegister,
      });
      showToast(
        payload.closeRegister
          ? `Caja ${closure.shiftNumber} cerrada y acta registrada.`
          : `Corte parcial ${closure.shiftNumber} registrado.`
      );
      return closure;
    } catch (err) {
      showToast(errorMessage(err, 'No se pudo registrar el cierre.'));
      return null;
    }
  };

  // Config updates & DB operations
  const handleUpdateConfig = (
    updater: (prev: SystemConfig) => SystemConfig,
    toast?: string
  ) => {
    setPosState((prev) => {
      const nextConfig = updater(prev.config);
      const comandaChanged =
        nextConfig.admin.comandaSeqUpdatedAt !== prev.config.admin.comandaSeqUpdatedAt &&
        typeof nextConfig.admin.nextComandaSeq === 'number' &&
        nextConfig.admin.nextComandaSeq >= 1;
      return {
        ...prev,
        config: nextConfig,
        ...(comandaChanged ? { nextComandaSeq: nextConfig.admin.nextComandaSeq } : {}),
      };
    });
    if (toast) showToast(toast);
  };

  const handleResetDatabase = async (scope: 'all' | 'operations' = 'all') => {
    try {
      await server.resetDatabase(scope);
      clearLegacyPosState();
      setLegacyImportAvailable(false);
      setCart([]);
      setSelectedCustomerId('cust-cf');
      setCustomerName('');
      setCustomerPhone('');
      setDeliveryAddress('');
      setDiscountPercent(0);
      setCreditNoteTargetOrderId(null);
      setReceiptOrder(null);
      showToast(
        scope === 'all'
          ? 'Sistema limpiado por completo. Empresa, firma y usuarios conservados.'
          : 'Ventas, caja, compras y kardex limpiados.'
      );
    } catch (err) {
      showToast(errorMessage(err, 'No se pudo limpiar el sistema.'));
    }
  };

  const sriReturnedCount = posState.orders.filter(
    (o) => o.sriStatus === 'devuelta'
  ).length;
  const occupiedTablesCount = (posState.tables ?? []).filter(
    (t) => t.status === 'ocupada'
  ).length;

  const defaultTax =
    posState.config.taxes.find((t) => t.isDefault) ?? posState.config.taxes[0];
  const activeTaxRate = defaultTax?.rate ?? 15;
  const pricesIncludeTax = posState.config.admin.pricesIncludeTax !== false;

  const activeEmissionPoint =
    posState.config.emissionPoints.find((ep) => ep.active) ??
    posState.config.emissionPoints[0];
  const nextDocumentNumber = activeEmissionPoint
    ? formatSriDocumentNumber(
        activeEmissionPoint.establishment,
        activeEmissionPoint.emissionPoint,
        getServerNextSequential(
          activeEmissionPoint,
          documentType,
          posState.orders,
          posState.creditNotes
        ),
        documentType
      )
    : undefined;

  const isConfigTab = activeTab.startsWith('config_');

  return (
    <div className="min-h-dvh bg-[#F4F5F7] text-[#18181B] flex flex-col">
      <TopBar
        activeTab={activeTab}
        onTabChange={setActiveTab}
        sriReturnedCount={sriReturnedCount}
        occupiedTablesCount={occupiedTablesCount}
        serviceType={serviceType}
        tableNumber={tableNumber}
        onSelectTakeaway={() => {
          setServiceType((prev) =>
            activeTab === 'caja' && prev === 'para_llevar' ? 'local' : 'para_llevar'
          );
          setActiveTab('caja');
        }}
        ovenAvailable={posState.ovenAvailable}
        registerOpen={isRegisterOpen}
        closeReminderActive={closeReminder.remind}
        openedBy={isRegisterOpen ? activeShift.openedBy : undefined}
        companyName={posState.config.company.commercialName}
        branchName={posState.config.company.branchName}
        registerName={posState.config.register.registerName}
        onOpenShiftClose={() => {
          if (!isRegisterOpen) {
            setOpenCashGuard({ description: 'Abre un turno de caja para comenzar a facturar y registrar movimientos.' });
          } else {
            setShiftModalOpen(true);
          }
        }}
        userName={activeUser.name}
        userRole={session.user.role}
        onLogout={onLogout}
      />

      {showImportBanner && (
        <div className="bg-[#FFF3EC] border-b border-[#FED7AA] px-4 sm:px-5 py-3 flex flex-col sm:flex-row sm:items-center justify-between gap-2">
          <p className="text-xs text-[#9A3412]">
            Este navegador tiene datos de la versión anterior (guardados localmente) y el servidor aún no tiene ventas.
          </p>
          <button
            type="button"
            onClick={() => void handleImportLegacy()}
            disabled={importing}
            className="shrink-0 inline-flex items-center justify-center gap-2 px-4 py-2 text-xs font-bold text-white bg-[#F26B21] hover:bg-[#EA580C] disabled:opacity-60 rounded-xl cursor-pointer"
          >
            {importing ? 'Importando…' : 'Importar datos de este navegador'}
          </button>
        </div>
      )}

      <div className="flex-1">
        {activeTab === 'dashboard' && (
          <DashboardView state={posState} onNavigate={setActiveTab} />
        )}

        {/* 1. VENTAS */}
        {activeTab === 'caja' && (
          <PosTerminal
            products={posState.products}
            categories={posState.categories}
            customers={posState.customers}
            promotions={posState.promotions}
            ovenAvailable={posState.ovenAvailable}
            cart={cart}
            serviceType={serviceType}
            tableNumber={tableNumber}
            selectedCustomerId={selectedCustomerId}
            customerName={customerName}
            customerPhone={customerPhone}
            deliveryAddress={deliveryAddress}
            discountPercent={discountPercent}
            documentType={documentType}
            nextDocumentNumber={nextDocumentNumber}
            taxRate={activeTaxRate}
            pricesIncludeTax={pricesIncludeTax}
            heldTicketsCount={posState.heldTickets.length}
            onAddProduct={handleAddProductToCart}
            onUpdateVariant={handleUpdateCartVariant}
            onUpdateQuantity={handleUpdateCartQuantity}
            onRemoveItem={handleRemoveCartItem}
            onUpdateItemNote={handleUpdateCartNote}
            onClearCart={handleClearCart}
            onServiceTypeChange={setServiceType}
            onTableNumberChange={setTableNumber}
            onSelectCustomer={handleSelectCustomerForTicket}
            onQuickCreateCustomer={handleAddCustomer}
            onCustomerNameChange={setCustomerName}
            onCustomerPhoneChange={setCustomerPhone}
            onDeliveryAddressChange={setDeliveryAddress}
            onDiscountPercentChange={setDiscountPercent}
            onDocumentTypeChange={setDocumentType}
            onOpenCheckout={() => {
              guardOpenCashThen(
                'Antes de cobrar o emitir un comprobante debes tener la caja abierta.',
                () => {
                  setPendingSplitCheckout(null);
                  setCheckoutOpen(true);
                }
              );
            }}
            onSaveToTable={handleSaveCurrentCartToTable}
            onOpenSplitBill={() => setSplitModalTarget({ source: 'pos' })}
            onOpenHeldTickets={() => setOpenTicketsModalOpen(true)}
            onPrintLastOrder={lastOrder ? handlePrintLastOrder : undefined}
            onScanNotFound={(code) =>
              showToast(`Código "${code}" no encontrado en el menú.`)
            }
          />
        )}

        {activeTab === 'mesas' && (
          <TablesView
            tables={posState.tables ?? []}
            heldTickets={posState.heldTickets}
            promotions={posState.promotions}
            onCreateTable={handleCreateTable}
            onCreateBatchTables={handleCreateBatchTables}
            onUpdateTable={handleUpdateTable}
            onDeleteTable={handleDeleteTable}
            onOccupyTable={handleOccupyTable}
            onFreeTable={handleFreeTable}
            onOpenTableInPos={(tbl) => handleOpenTableInPos(tbl, false)}
            onCheckoutTable={(tbl) =>
              guardOpenCashThen(
                `Para cobrar ${tbl.name} y emitir su comprobante, primero abre la caja.`,
                () => handleOpenTableInPos(tbl, true)
              )
            }
            onPrintTable={(tbl) => {
              const ticket = posState.heldTickets.find(
                (tk) => tk.serviceType === 'mesa' && tk.tableNumber === tbl.number
              );
              if (ticket) openTablePrint(ticket);
            }}
            onSplitTable={(tbl) => {
              const ticket = posState.heldTickets.find(
                (tk) => tk.serviceType === 'mesa' && tk.tableNumber === tbl.number
              );
              if (ticket && ticket.items.length > 0) {
                setSplitModalTarget({ source: 'table', table: tbl, ticket });
              } else {
                showToast(`No hay productos cargados en ${tbl.name} para dividir.`);
              }
            }}
          />
        )}

        {activeTab === 'historial' && (
          <SalesHistory
            orders={posState.orders}
            config={posState.config}
            onViewReceipt={(o) => {
              setReceiptInitialStep('ticket');
              setReceiptComanda(null);
              setReceiptOrder(o);
            }}
            onCancelOrder={(orderId) =>
              handleUpdateOrderStatus(orderId, 'cancelado')
            }
            onCreateCreditNote={(order) => {
              if ((order.customerIdentification || '9999999999999').trim() === '9999999999999') {
                showToast('El SRI no permite emitir Notas de Crédito a Consumidor Final (9999999999999).');
                return;
              }
              setCreditNoteTargetOrderId(order.id);
              setActiveTab('notas_credito');
            }}
            onSyncSriOrder={handleSyncSriOrder}
          />
        )}

        {activeTab === 'notas_credito' && (
          <CreditNotesView
            orders={posState.orders}
            creditNotes={posState.creditNotes}
            config={posState.config}
            initialOrderId={creditNoteTargetOrderId}
            onEmitCreditNote={handleEmitCreditNote}
            onCheckAuthorization={handleCheckCreditNoteAuth}
            onRetryCreditNote={handleRetryCreditNote}
          />
        )}

        {activeTab === 'devueltas_sri' && (
          <DevueltasSriView
            orders={posState.orders}
            onRetrySri={handleRetrySri}
            onViewReceipt={(o) => {
              setReceiptInitialStep('ticket');
              setReceiptComanda(null);
              setReceiptOrder(o);
            }}
          />
        )}

        {activeTab === 'clientes' && (
          <ClientesView
            customers={posState.customers}
            onAddCustomer={handleAddCustomer}
            onUpdateCustomer={handleUpdateCustomer}
            onDeleteCustomer={handleDeleteCustomer}
          />
        )}

        {activeTab === 'caja_turnos' && (
          <CajaTurnosView
            registerOpen={posState.registerOpen}
            currentShift={activeShift}
            activeUserName={activeUser?.name ?? 'Cajero'}
            orders={posState.orders}
            purchases={posState.purchases}
            shiftClosures={posState.shiftClosures}
            config={posState.config}
            onOpenRegister={handleOpenRegister}
            onAddCashMovement={handleAddCashMovement}
            onRemoveCashMovement={handleRemoveCashMovement}
            onCloseRegister={handleRegisterShiftClosure}
          />
        )}

        {/* 2. COMPRAS */}
        {activeTab === 'compras_registrar' && (
          <RegistrarComprasView
            suppliers={posState.suppliers}
            products={posState.products}
            config={posState.config}
            onRegisterPurchase={handleRegisterPurchase}
            onAddSupplier={handleAddSupplier}
          />
        )}

        {activeTab === 'compras_historial' && (
          <HistorialComprasView
            purchases={posState.purchases}
            suppliers={posState.suppliers}
            products={posState.products}
            config={posState.config}
            onUpdatePurchase={handleUpdatePurchase}
            onDeletePurchase={handleDeletePurchase}
          />
        )}

        {activeTab === 'proveedores' && (
          <ProveedoresView
            suppliers={posState.suppliers}
            onAddSupplier={handleAddSupplier}
            onUpdateSupplier={handleUpdateSupplier}
            onDeleteSupplier={handleDeleteSupplier}
          />
        )}

        {/* 3. INVENTARIO */}
        {activeTab === 'menu' && (
          <MenuManager
            products={posState.products}
            categories={posState.categories}
            onAddProduct={handleAddNewProduct}
            onUpdateProduct={handleUpdateProduct}
            onDeleteProduct={handleDeleteProduct}
          />
        )}

        {activeTab === 'categorias' && (
          <CategoriasView
            categories={posState.categories}
            products={posState.products}
            onAddCategory={handleAddCategory}
            onUpdateCategory={handleUpdateCategory}
            onToggleCategory={handleToggleCategory}
            onDeleteCategory={handleDeleteCategory}
          />
        )}

        {activeTab === 'promociones' && (
          <PromocionesView
            promotions={posState.promotions}
            products={posState.products}
            onAddPromotion={handleAddPromotion}
            onUpdatePromotion={handleUpdatePromotion}
            onTogglePromotion={handleTogglePromotion}
            onDeletePromotion={handleDeletePromotion}
          />
        )}

        {activeTab === 'ajuste_stock' && (
          <AjusteStockView
            products={posState.products}
            categories={posState.categories}
            onAdjustStock={handleAdjustStock}
            onAddProduct={handleAddNewProduct}
          />
        )}

        {activeTab === 'kardex' && (
          <KardexView entries={posState.kardex} products={posState.products} />
        )}

        {/* 4. CONFIGURACIÓN (10 secciones) */}
        {isConfigTab && (
          <SettingsModules
            activeTab={
              activeTab as Parameters<typeof SettingsModules>[0]['activeTab']
            }
            state={posState}
            canAssignPin={session.user.role === 'Administrador'}
            currentUserId={session.user.id}
            onSelectTab={setActiveTab}
            onUpdateConfig={handleUpdateConfig}
            onUpdateUser={
              session.user.role === 'Administrador'
                ? async (userId, updates) => {
                    await server.updateUser(userId, updates);
                    showToast(`Usuario "${updates.name}" actualizado.`);
                  }
                : undefined
            }
            onDeleteUser={
              session.user.role === 'Administrador'
                ? async (userId) => {
                    await server.deleteUser(userId);
                    showToast('Usuario eliminado.');
                  }
                : undefined
            }
            onImportBackup={(imported) => {
              // Solo se admite en un servidor sin ventas (POST /api/import responde 409 si ya hay datos).
              void handleImportLegacy({ ...imported, version: 3 });
            }}
            onResetDatabase={
              session.user.role === 'Administrador'
                ? handleResetDatabase
                : undefined
            }
          />
        )}
      </div>

      {/* Modals */}
      <SplitBillModal
        open={Boolean(splitModalTarget)}
        title={
          splitModalTarget?.source === 'table'
            ? splitModalTarget.table.name
            : serviceType === 'mesa'
            ? `Mesa ${tableNumber || 1}`
            : 'Ticket POS'
        }
        items={
          splitModalTarget?.source === 'table'
            ? splitModalTarget.ticket.items
            : cart
        }
        customers={posState.customers}
        initialCustomerId={
          splitModalTarget?.source === 'table'
            ? splitModalTarget.ticket.customerId || 'cust-cf'
            : selectedCustomerId
        }
        promotions={posState.promotions}
        discountPercent={
          splitModalTarget?.source === 'table'
            ? splitModalTarget.ticket.discountPercent
            : discountPercent
        }
        taxRate={activeTaxRate}
        pricesIncludeTax={pricesIncludeTax}
        defaultDocumentType={documentType}
        onQuickCreateCustomer={handleAddCustomer}
        onClose={() => setSplitModalTarget(null)}
        onConfirmSplit={({ selectedItems, remainingItems, customer, documentType: splitDocType }) => {
          const target = splitModalTarget;
          if (!target) return;
          const proceedToCheckout = () => {
            setPendingSplitCheckout({
              source: target.source,
              tableId: target.source === 'table' ? target.table.id : undefined,
              tableNumber:
                target.source === 'table'
                  ? target.table.number
                  : serviceType === 'mesa'
                  ? tableNumber
                  : undefined,
              selectedItems,
              remainingItems,
              customer,
              documentType: splitDocType,
              discountPercent:
                target.source === 'table'
                  ? target.ticket.discountPercent
                  : discountPercent,
            });
            setSplitModalTarget(null);
            setCheckoutOpen(true);
          };
          if (!isRegisterOpen) {
            setSplitModalTarget(null);
            setOpenCashGuard({
              description: 'Antes de cobrar la cuenta separada debes abrir la caja.',
              onAfterOpen: proceedToCheckout,
            });
            return;
          }
          proceedToCheckout();
        }}
      />

      <CheckoutModal
        open={checkoutOpen}
        items={pendingSplitCheckout ? pendingSplitCheckout.selectedItems : cart}
        promotions={posState.promotions}
        serviceType={
          pendingSplitCheckout?.tableNumber ? 'mesa' : serviceType
        }
        tableNumber={
          pendingSplitCheckout?.tableNumber ?? tableNumber
        }
        customerName={
          pendingSplitCheckout
            ? pendingSplitCheckout.customer.name
            : customerName
        }
        customerIdentification={
          pendingSplitCheckout
            ? pendingSplitCheckout.customer.identification
            : posState.customers.find((c) => c.id === selectedCustomerId)
                ?.identification ?? '9999999999999'
        }
        deliveryAddress={deliveryAddress}
        discountPercent={
          pendingSplitCheckout
            ? pendingSplitCheckout.discountPercent
            : discountPercent
        }
        taxRate={activeTaxRate}
        pricesIncludeTax={pricesIncludeTax}
        defaultDocumentType={
          pendingSplitCheckout
            ? pendingSplitCheckout.documentType
            : documentType
        }
        splitBadgeLabel={
          pendingSplitCheckout ? 'Cuenta separada' : undefined
        }
        onOpenSplitBill={
          !pendingSplitCheckout
            ? () => {
                setCheckoutOpen(false);
                setSplitModalTarget({ source: 'pos' });
              }
            : undefined
        }
        onDocumentTypeChange={setDocumentType}
        onServiceTypeChange={pendingSplitCheckout ? undefined : setServiceType}
        onTableNumberChange={pendingSplitCheckout ? undefined : setTableNumber}
        onClose={() => {
          setCheckoutOpen(false);
          setPendingSplitCheckout(null);
        }}
        onConfirmPayment={handleConfirmPayment}
      />

      <ReceiptModal
        order={receiptOrder}
        config={posState.config}
        initialStep={receiptInitialStep}
        comanda={receiptComanda}
        onClose={() => setReceiptOrder(null)}
      />

      <ShiftCloseModal
        open={shiftModalOpen}
        registerOpen={posState.registerOpen}
        currentShift={activeShift}
        activeUserName={activeUser?.name ?? 'Cajero'}
        orders={posState.orders}
        purchases={posState.purchases}
        openingFloat={posState.openingFloat}
        shiftClosures={posState.shiftClosures}
        config={posState.config}
        onRegisterClosure={handleRegisterShiftClosure}
        onGoToFullCaja={() => setActiveTab('caja_turnos')}
        onClose={() => setShiftModalOpen(false)}
      />

      <OpenTicketsModal
        open={openTicketsModalOpen}
        heldTickets={posState.heldTickets}
        currentCart={cart}
        currentLabel={buildDefaultTicketLabel()}
        onParkCurrent={handleParkCurrentTicket}
        onResumeTicket={handleResumeHeldTicket}
        onDeleteTicket={handleDeleteHeldTicket}
        onClose={() => setOpenTicketsModalOpen(false)}
      />

      <OpenCashRequiredModal
        open={Boolean(openCashGuard)}
        defaultFloat={posState.config.register.defaultOpeningFloat}
        defaultOpenedBy={activeUser?.name ?? 'Cajero'}
        users={posState.config.users}
        registerName={posState.config.register.registerName}
        actionDescription={openCashGuard?.description}
        onConfirmOpen={async (openingCash, openedBy) => {
          const ok = await handleOpenRegister(openingCash, 'Apertura de turno', openedBy);
          if (ok) {
            const next = openCashGuard?.onAfterOpen;
            setOpenCashGuard(null);
            next?.();
          }
          return ok;
        }}
        onGoToFullCaja={() => {
          setOpenCashGuard(null);
          setActiveTab('caja_turnos');
        }}
        onClose={() => setOpenCashGuard(null)}
      />

      <CloseCashReminderModal
        open={showCloseReminderModal}
        reason={closeReminder.reason}
        title={closeReminder.title}
        message={closeReminder.message}
        shift={activeShift}
        summary={activeShiftSummary}
        onCloseShiftNow={() => {
          setReminderDismissedKey(currentDismissKey);
          setShiftModalOpen(true);
        }}
        onSnooze={() => {
          setReminderSnoozedUntil(Date.now() + 30 * 60_000);
          showToast('Te recordaremos cerrar la caja en 30 minutos.');
        }}
        onDismissToday={() => {
          setReminderDismissedKey(currentDismissKey);
        }}
      />

      {/* Transient Confirmation Toast */}
      {toastMessage && (
        <div
          role="status"
          aria-live="polite"
          className={`fixed z-50 bg-[#1C1917] text-white text-sm font-medium px-4 py-3 rounded-xl shadow-lg border border-[#292524] left-4 right-4 sm:left-auto sm:right-5 sm:max-w-sm ${
            activeTab === 'caja' ? 'bottom-20 lg:bottom-5' : 'bottom-5'
          }`}
        >
          {toastMessage}
        </div>
      )}
    </div>
  );
}
