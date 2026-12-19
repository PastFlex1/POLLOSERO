import { useEffect, useState } from 'react';
import { CheckoutModal } from './components/CheckoutModal';
import { CreditNotesView } from './components/CreditNotesView';
import { DashboardView } from './components/DashboardView';
import {
  AjusteStockView,
  CategoriasView,
  KardexView,
  PromocionesView,
} from './components/InventoryModules';
import { KitchenBoard } from './components/KitchenBoard';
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
import { TopBar } from './components/TopBar';
import {
  ActiveTab,
  CartItem,
  CashMovementType,
  CashShift,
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
  ServiceType,
  ShiftClosure,
  Supplier,
  SystemConfig,
} from './types/pos';
import {
  addProductToCartTop,
  applyStockAdjustment,
  calculateCartTotals,
  calculateCashDiscrepancy,
  calculateInvoiceTax,
  calculatePurchaseTotals,
  formatSriInvoiceNumber,
  generateSriAccessKey,
  roundMoney,
} from './utils/posLogic';
import { computeShiftSummary } from './utils/cashShift';
import { clearPosState, loadPosState, savePosState } from './utils/storage';
import {
  checkSriAuthorizationByKey,
  emitFacturaToSri,
  emitNotaCreditoToSri,
} from './utils/sriApiClient';
import { formatSriDocumentNumber, reserveNextSequential } from './utils/sriConfigLogic';

export default function App() {
  const [posState, setPosState] = useState<PosState>(() => loadPosState());
  const [activeTab, setActiveTab] = useState<ActiveTab>('caja');

  // Active Ticket (Draft Order) state
  const [cart, setCart] = useState<CartItem[]>([]);
  const [serviceType, setServiceType] = useState<ServiceType>('para_llevar');
  const [tableNumber, setTableNumber] = useState<number>(1);
  const [selectedCustomerId, setSelectedCustomerId] = useState<string>('cust-cf');
  const [customerName, setCustomerName] = useState<string>('');
  const [customerPhone, setCustomerPhone] = useState<string>('');
  const [deliveryAddress, setDeliveryAddress] = useState<string>('');
  const [discountPercent, setDiscountPercent] = useState<number>(0);

  // Modals & notifications
  const [checkoutOpen, setCheckoutOpen] = useState<boolean>(false);
  const [receiptOrder, setReceiptOrder] = useState<Order | null>(null);
  const [creditNoteTargetOrderId, setCreditNoteTargetOrderId] = useState<string | null>(null);
  const [shiftModalOpen, setShiftModalOpen] = useState<boolean>(false);
  const [openTicketsModalOpen, setOpenTicketsModalOpen] = useState<boolean>(false);
  const [toastMessage, setToastMessage] = useState<string | null>(null);

  useEffect(() => {
    savePosState(posState);
  }, [posState]);

  useEffect(() => {
    if (!toastMessage) return;
    const timer = window.setTimeout(() => setToastMessage(null), 3200);
    return () => window.clearTimeout(timer);
  }, [toastMessage]);

  const showToast = (msg: string) => {
    setToastMessage(msg);
  };

  const activeUser =
    posState.config.users.find((u) => u.id === posState.config.admin.activeUserId) ??
    posState.config.users[0];

  // Cart Handlers
  const handleAddProductToCart = (product: Product) => {
    if (!product.available) return;
    setCart((prev) => addProductToCartTop(prev, product));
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
    return serviceType === 'domicilio' ? 'Pedido a domicilio' : 'Ticket mostrador';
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
    setServiceType('para_llevar');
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

  // Complete Checkout (SRI Invoice / Nota de Venta + Stock & Kardex deduction)
  const handleConfirmPayment = ({
    paymentMethod,
    documentType = '01',
    cashReceived,
    changeGiven,
  }: {
    paymentMethod: PaymentMethod;
    documentType?: '01' | '02';
    cashReceived?: number;
    changeGiven?: number;
  }) => {
    const totals = calculateCartTotals(cart, discountPercent);
    const folio = posState.nextFolio;
    const nowIso = new Date().toISOString();

    const activeEp =
      posState.config.emissionPoints.find((ep) => ep.active) ??
      posState.config.emissionPoints[0];
    const est = activeEp?.establishment ?? '001';
    const pto = activeEp?.emissionPoint ?? '001';
    const seriesPrefix =
      documentType === '02' ? `${pto}-${est}-` : `${est}-${pto}-`;
    const lastKnownInOrders = posState.orders.reduce((maxSeq, ord) => {
      if ((ord.documentType ?? '01') !== documentType) return maxSeq;
      if (!ord.invoiceNumber.startsWith(seriesPrefix)) return maxSeq;
      const num = parseInt(ord.invoiceNumber.slice(seriesPrefix.length), 10);
      return Number.isFinite(num) && num > maxSeq ? num : maxSeq;
    }, 0);

    const reserved = activeEp
      ? reserveNextSequential(activeEp, documentType, lastKnownInOrders)
      : null;
    const nextSeq = reserved ? reserved.sequentialNumber : folio;
    const invoiceNumber =
      documentType === '02'
        ? formatSriDocumentNumber(est, pto, nextSeq, '02')
        : formatSriInvoiceNumber(est, pto, nextSeq);
    const accessKey =
      documentType === '01'
        ? generateSriAccessKey(
            nowIso,
            posState.config.company.ruc,
            invoiceNumber,
            posState.config.signature.environment,
            '01'
          )
        : '';

    const defaultTax =
      posState.config.taxes.find((t) => t.isDefault) ?? posState.config.taxes[0];
    const taxRate = defaultTax?.rate ?? 15;
    const taxBreakdown = calculateInvoiceTax(
      totals.total,
      taxRate,
      posState.config.admin.pricesIncludeTax
    );

    const matchedCustomer = posState.customers.find((c) => c.id === selectedCustomerId);

    const newOrder: Order = {
      id: `ord-${folio}-${Date.now()}`,
      folio,
      documentType,
      invoiceNumber,
      accessKey,
      sriStatus: documentType === '02' ? 'autorizada' : 'pendiente',
      createdAt: nowIso,
      serviceType,
      tableNumber: serviceType === 'mesa' ? tableNumber : undefined,
      customerId: matchedCustomer?.id,
      customerIdentification: matchedCustomer?.identification ?? '9999999999999',
      customerName:
        customerName.trim() ||
        (serviceType === 'mesa'
          ? `Mesa ${tableNumber}`
          : matchedCustomer?.name ?? 'CONSUMIDOR FINAL'),
      customerEmail: matchedCustomer?.email,
      customerPhone: customerPhone.trim() || matchedCustomer?.phone || undefined,
      deliveryAddress:
        serviceType === 'domicilio' ? deliveryAddress.trim() : undefined,
      items: cart,
      subtotal: totals.subtotal,
      discountPercent,
      discountAmount: totals.discountAmount,
      subtotalBeforeTax: taxBreakdown.subtotalBeforeTax,
      taxRate,
      taxAmount: taxBreakdown.taxAmount,
      total: taxBreakdown.grandTotal,
      totalChickenUnits: totals.totalChickenUnits,
      paymentMethod,
      cashReceived,
      changeGiven,
      status: 'preparando',
    };

    setPosState((prev) => {
      const newKardexEntries: KardexEntry[] = [];
      const updatedProducts = prev.products.map((prod) => {
        const soldQty = cart
          .filter((ci) => ci.productId === prod.id)
          .reduce((sum, ci) => sum + ci.quantity, 0);
        if (soldQty <= 0) return prod;
        const nextStock = roundMoney(Math.max(0, prod.stock - soldQty));
        newKardexEntries.push({
          id: `kdx-${Date.now()}-${prod.sku}`,
          createdAt: nowIso,
          productId: prod.id,
          productSku: prod.sku,
          productName: prod.name,
          type: 'venta',
          reference: `${documentType === '02' ? 'NV' : 'FACT'} ${invoiceNumber}`,
          qtyIn: 0,
          qtyOut: soldQty,
          previousStock: prod.stock,
          newStock: nextStock,
          unitCost: prod.cost,
          note: `Venta ${newOrder.customerName}`,
        });
        return { ...prod, stock: nextStock };
      });

      return {
        ...prev,
        products: updatedProducts,
        orders: [newOrder, ...prev.orders],
        kardex: [...newKardexEntries, ...prev.kardex],
        nextFolio: prev.nextFolio + 1,
        ovenAvailable: roundMoney(
          Math.max(0, prev.ovenAvailable - totals.totalChickenUnits)
        ),
        config: {
          ...prev.config,
          emissionPoints: prev.config.emissionPoints.map((ep) =>
            ep.id === activeEp?.id && reserved ? reserved.updatedPoint : ep
          ),
        },
      };
    });

    setCheckoutOpen(false);
    if (posState.config.register.autoPrintReceipt) {
      setReceiptOrder(newOrder);
    }
    handleClearCart();
    showToast(
      `${
        documentType === '02' ? 'Nota de Venta' : 'Factura'
      } ${invoiceNumber} cobrada y enviada a cocina.`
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
    setPosState((prev) => {
      const target = prev.orders.find((o) => o.id === orderId);
      if (!target || target.status === nextStatus) return prev;

      const restoringStock =
        nextStatus === 'cancelado' && target.status !== 'cancelado';

      let nextProducts = prev.products;
      const newKardex: KardexEntry[] = [];

      if (restoringStock) {
        const nowIso = new Date().toISOString();
        nextProducts = prev.products.map((prod) => {
          const qty = target.items
            .filter((i) => i.productId === prod.id)
            .reduce((s, i) => s + i.quantity, 0);
          if (qty <= 0) return prod;
          const restored = roundMoney(prod.stock + qty);
          newKardex.push({
            id: `kdx-void-${Date.now()}-${prod.sku}`,
            createdAt: nowIso,
            productId: prod.id,
            productSku: prod.sku,
            productName: prod.name,
            type: 'devolucion',
            reference: `ANUL ${target.invoiceNumber}`,
            qtyIn: qty,
            qtyOut: 0,
            previousStock: prod.stock,
            newStock: restored,
            unitCost: prod.cost,
            note: 'Anulación de factura',
          });
          return { ...prod, stock: restored };
        });
      }

      return {
        ...prev,
        products: nextProducts,
        kardex: [...newKardex, ...prev.kardex],
        orders: prev.orders.map((o) =>
          o.id === orderId
            ? {
                ...o,
                status: nextStatus,
                sriStatus: nextStatus === 'cancelado' ? 'anulada' : o.sriStatus,
              }
            : o
        ),
        ovenAvailable: restoringStock
          ? roundMoney(prev.ovenAvailable + target.totalChickenUnits)
          : prev.ovenAvailable,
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
    if (target.sriSignedXml && target.accessKey) {
      const envCode = posState.config.signature.environment === 'produccion' ? '2' : '1';
      const checkRes = await checkSriAuthorizationByKey(
        target.accessKey,
        envCode,
        target.sriSignedXml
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

  const handleEmitCreditNote = async (payload: {
    affectedOrder: Order;
    reason: string;
    items: CartItem[];
    subtotalBeforeTax: number;
    taxRate: number;
    taxAmount: number;
    total: number;
  }) => {
    const nowIso = new Date().toISOString();
    const activeEp =
      posState.config.emissionPoints.find((ep) => ep.active) ??
      posState.config.emissionPoints[0];
    const est = activeEp?.establishment ?? '001';
    const pto = activeEp?.emissionPoint ?? '001';
    const seriesPrefix = `${est}-${pto}-`;
    const lastKnownNc = posState.creditNotes.reduce((maxSeq, cn) => {
      if (!cn.creditNoteNumber.startsWith(seriesPrefix)) return maxSeq;
      const num = parseInt(cn.creditNoteNumber.slice(seriesPrefix.length), 10);
      return Number.isFinite(num) && num > maxSeq ? num : maxSeq;
    }, 0);

    const reserved = activeEp
      ? reserveNextSequential(activeEp, '04', lastKnownNc)
      : null;
    const seq = reserved ? reserved.sequentialNumber : lastKnownNc + 1;
    const creditNoteNumber = formatSriDocumentNumber(est, pto, seq, '04');
    const accessKey = generateSriAccessKey(
      nowIso,
      posState.config.company.ruc,
      creditNoteNumber,
      posState.config.signature.environment,
      '04'
    );

    const newNc: CreditNote = {
      id: `nc-${Date.now()}`,
      creditNoteNumber,
      accessKey,
      sriStatus: 'pendiente',
      createdAt: nowIso,
      affectedOrderId: payload.affectedOrder.id,
      affectedInvoiceNumber: payload.affectedOrder.invoiceNumber,
      affectedInvoiceDate: payload.affectedOrder.createdAt,
      customerIdentification:
        payload.affectedOrder.customerIdentification || '9999999999999',
      customerName: payload.affectedOrder.customerName || 'CONSUMIDOR FINAL',
      customerEmail: payload.affectedOrder.customerEmail,
      reason: payload.reason,
      items: payload.items,
      subtotalBeforeTax: payload.subtotalBeforeTax,
      taxRate: payload.taxRate,
      taxAmount: payload.taxAmount,
      total: payload.total,
    };

    setPosState((prev) => ({
      ...prev,
      creditNotes: [newNc, ...prev.creditNotes],
      orders: prev.orders.map((o) =>
        o.id === payload.affectedOrder.id
          ? { ...o, creditNoteId: newNc.id, creditNoteNumber: newNc.creditNoteNumber }
          : o
      ),
      config: {
        ...prev.config,
        emissionPoints: prev.config.emissionPoints.map((ep) =>
          ep.id === activeEp?.id && reserved ? reserved.updatedPoint : ep
        ),
      },
    }));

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

  const handleCheckCreditNoteAuth = async (creditNoteId: string) => {
    const nc = posState.creditNotes.find((c) => c.id === creditNoteId);
    if (!nc) return;
    const envCode = posState.config.signature.environment === 'produccion' ? '2' : '1';
    const res = await checkSriAuthorizationByKey(nc.accessKey, envCode, nc.signedXml);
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
  }) => {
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
  };

  const handleVoidPurchase = (purchaseId: string) => {
    setPosState((prev) => {
      const target = prev.purchases.find((p) => p.id === purchaseId);
      if (!target || target.status === 'anulada') return prev;
      const nowIso = new Date().toISOString();
      const newKardex: KardexEntry[] = [];
      const updatedProducts = prev.products.map((prod) => {
        const qty = target.items
          .filter((i) => i.productId === prod.id)
          .reduce((s, i) => s + i.quantity, 0);
        if (qty <= 0) return prod;
        const nextStock = roundMoney(Math.max(0, prod.stock - qty));
        newKardex.push({
          id: `kdx-vp-${Date.now()}-${prod.sku}`,
          createdAt: nowIso,
          productId: prod.id,
          productSku: prod.sku,
          productName: prod.name,
          type: 'ajuste_salida',
          reference: `ANUL COMP ${target.invoiceNumber}`,
          qtyIn: 0,
          qtyOut: qty,
          previousStock: prod.stock,
          newStock: nextStock,
          unitCost: prod.cost,
          note: 'Anulación de compra a proveedor',
        });
        return { ...prod, stock: nextStock };
      });

      return {
        ...prev,
        products: updatedProducts,
        kardex: [...newKardex, ...prev.kardex],
        purchases: prev.purchases.map((p) =>
          p.id === purchaseId ? { ...p, status: 'anulada' } : p
        ),
      };
    });
    showToast('Compra anulada y stock ajustado.');
  };

  const handleAddSupplier = (s: Omit<Supplier, 'id'>) => {
    const created: Supplier = { ...s, id: `sup-${Date.now()}` };
    setPosState((prev) => ({ ...prev, suppliers: [created, ...prev.suppliers] }));
    showToast(`Proveedor "${created.name}" registrado.`);
  };

  const handleDeleteSupplier = (id: string) => {
    setPosState((prev) => ({
      ...prev,
      suppliers: prev.suppliers.filter((s) => s.id !== id),
    }));
    showToast('Proveedor eliminado.');
  };

  // Inventory, Oven, Categories, Promotions, Stock Adjustment
  const handleAddOvenBatch = (quantity: number, note: string) => {
    const newBatch = {
      id: `batch-${Date.now()}`,
      createdAt: new Date().toISOString(),
      quantity,
      note,
    };
    setPosState((prev) => ({
      ...prev,
      ovenAvailable: roundMoney(prev.ovenAvailable + quantity),
      ovenCookedToday: prev.ovenCookedToday + quantity,
      ovenBatches: [newBatch, ...prev.ovenBatches],
    }));
    showToast(`Se cargaron +${quantity} pollos al inventario del horno.`);
  };

  const handleToggleProductAvailability = (productId: string) => {
    setPosState((prev) => ({
      ...prev,
      products: prev.products.map((p) =>
        p.id === productId ? { ...p, available: !p.available } : p
      ),
    }));
  };

  const handleUpdateProductPrice = (productId: string, newPrice: number) => {
    setPosState((prev) => ({
      ...prev,
      products: prev.products.map((p) =>
        p.id === productId ? { ...p, price: roundMoney(newPrice) } : p
      ),
    }));
    showToast('Precio actualizado en el catálogo.');
  };

  const handleAddNewProduct = (
    newProd: Omit<Product, 'id' | 'available' | 'sku'>
  ) => {
    setPosState((prev) => {
      const maxSku = prev.products.reduce((max, p) => {
        const num = parseInt(p.sku, 10);
        return Number.isFinite(num) && num > max ? num : max;
      }, 100);
      const product: Product = {
        ...newProd,
        id: `prod-${Date.now()}`,
        sku: String(maxSku + 1),
        available: true,
      };
      return {
        ...prev,
        products: [product, ...prev.products],
      };
    });
    showToast(`"${newProd.name}" agregado al inventario.`);
  };

  const handleAddCategory = ({ label, description }: { label: string; description: string }) => {
    const slug = label
      .toLowerCase()
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '')
      .replace(/[^a-z0-9]+/g, '_')
      .replace(/^_|_$/g, '');
    const id = slug || `cat_${Date.now()}`;
    setPosState((prev) => ({
      ...prev,
      categories: [...prev.categories, { id, label, description, active: true }],
    }));
    showToast(`Categoría "${label}" creada.`);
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
    setPosState((prev) => ({
      ...prev,
      categories: prev.categories.filter((c) => c.id !== id),
    }));
    showToast('Categoría eliminada.');
  };

  const handleAddPromotion = (p: Omit<Promotion, 'id'>) => {
    setPosState((prev) => ({
      ...prev,
      promotions: [{ ...p, id: `promo-${Date.now()}` }, ...prev.promotions],
    }));
    showToast(`Promoción "${p.name}" creada.`);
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
    productId: string;
    mode: 'entrada' | 'salida' | 'merma' | 'conteo';
    quantity: number;
    reason: string;
  }) => {
    const nowIso = new Date().toISOString();
    setPosState((prev) => {
      const target = prev.products.find((p) => p.id === input.productId);
      if (!target) return prev;
      const result = applyStockAdjustment(target.stock, input.mode, input.quantity);
      const kardexType =
        input.mode === 'entrada'
          ? 'ajuste_entrada'
          : input.mode === 'merma'
          ? 'merma'
          : result.qtyIn > 0
          ? 'ajuste_entrada'
          : 'ajuste_salida';

      const entry: KardexEntry = {
        id: `kdx-adj-${Date.now()}`,
        createdAt: nowIso,
        productId: target.id,
        productSku: target.sku,
        productName: target.name,
        type: kardexType,
        reference: `AJU-${String(prev.kardex.length + 1).padStart(3, '0')}`,
        qtyIn: result.qtyIn,
        qtyOut: result.qtyOut,
        previousStock: target.stock,
        newStock: result.newStock,
        unitCost: target.cost,
        note: input.reason,
      };

      return {
        ...prev,
        products: prev.products.map((p) =>
          p.id === target.id ? { ...p, stock: result.newStock } : p
        ),
        kardex: [entry, ...prev.kardex],
      };
    });
    showToast('Ajuste de stock aplicado y registrado en Kardex.');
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

  // Register Open / Close & Shift Reconciliation
  const handleOpeningFloatChange = (val: number) => {
    const rounded = roundMoney(val);
    setPosState((prev) => ({
      ...prev,
      openingFloat: rounded,
      currentShift: prev.currentShift
        ? { ...prev.currentShift, openingCash: rounded }
        : undefined,
    }));
  };

  const handleOpenRegister = (
    openingAmount: number,
    note: string,
    openedBy?: string
  ) => {
    const nowIso = new Date().toISOString();
    const seqNum = posState.nextShiftSeq ?? posState.shiftClosures.length + 1;
    const shiftNumber = `T-${String(seqNum).padStart(3, '0')}`;
    const opener = openedBy?.trim() || activeUser?.name || 'Cajero';
    const openingMov = {
      id: `cm-${Date.now()}`,
      createdAt: nowIso,
      type: 'apertura' as const,
      amount: roundMoney(openingAmount),
      reason: note,
      userName: opener,
    };
    const nextShift: CashShift = {
      id: `shift-${Date.now()}`,
      shiftNumber,
      status: 'open',
      openedAt: nowIso,
      openedBy: opener,
      openedById: activeUser?.id,
      openingCash: roundMoney(openingAmount),
      openingNote: note,
      movements: [openingMov],
    };

    setPosState((prev) => ({
      ...prev,
      registerOpen: true,
      registerOpenedAt: nowIso,
      openingFloat: roundMoney(openingAmount),
      currentShift: nextShift,
      nextShiftSeq: seqNum + 1,
      cashMovements: [openingMov, ...prev.cashMovements],
    }));
    showToast(`Turno ${shiftNumber} abierto correctamente.`);
  };

  const handleAddCashMovement = (
    type: Extract<CashMovementType, 'ingreso' | 'retiro' | 'deposito_banco'>,
    amount: number,
    reason: string
  ) => {
    const movement = {
      id: `cm-${Date.now()}`,
      createdAt: new Date().toISOString(),
      type,
      amount: roundMoney(amount),
      reason,
      userName: activeUser?.name ?? 'Cajero',
    };
    setPosState((prev) => {
      const current = prev.currentShift ?? activeShift;
      return {
        ...prev,
        currentShift: {
          ...current,
          movements: [...(current.movements || []), movement],
        },
        cashMovements: [movement, ...prev.cashMovements],
      };
    });
    const label =
      type === 'deposito_banco'
        ? 'depósito bancario'
        : type === 'retiro'
        ? 'retiro'
        : 'ingreso';
    showToast(`Movimiento de ${label} registrado en caja.`);
  };

  const handleRemoveCashMovement = (movementId: string) => {
    setPosState((prev) => {
      const current = prev.currentShift ?? activeShift;
      return {
        ...prev,
        currentShift: {
          ...current,
          movements: (current.movements || []).filter((m) => m.id !== movementId),
        },
        cashMovements: prev.cashMovements.filter((m) => m.id !== movementId),
      };
    });
    showToast('Movimiento eliminado del turno.');
  };

  const handleRegisterShiftClosure = (payload: CloseShiftPayload): ShiftClosure | null => {
    const closedAt = new Date().toISOString();
    const shiftSnapshot: CashShift = {
      ...activeShift,
      closedAt: payload.closeRegister ? closedAt : undefined,
    };
    const { summary } = computeShiftSummary(
      shiftSnapshot,
      posState.orders,
      posState.purchases
    );
    const countedCash = roundMoney(payload.countedCash);
    const discrepancy = calculateCashDiscrepancy(summary.expectedCash, countedCash);
    const transferDiff = roundMoney(payload.actualTransferCounted - summary.expectedTransfer);
    const cardDiff = roundMoney(payload.actualCardCounted - summary.expectedCard);
    const countedTotal = roundMoney(
      countedCash + payload.actualTransferCounted + payload.actualCardCounted
    );
    const totalDiff = roundMoney(countedTotal - summary.expectedTotal);

    const closure: ShiftClosure = {
      id: `shift-${Date.now()}`,
      shiftNumber: activeShift.shiftNumber,
      openedAt: activeShift.openedAt,
      openedBy: activeShift.openedBy,
      closedAt,
      cashierName: payload.closedBy || activeUser?.name,
      closedBy: payload.closedBy || activeUser?.name,
      openingFloat: summary.openingCash,
      cashSales: summary.cashSales,
      cardSales: summary.cardSales,
      transferSales: summary.transferSales,
      totalSales: summary.grossSales,
      completedOrders: summary.invoicesCount,
      chickensSold: summary.chickensSold,
      expectedCash: summary.expectedCash,
      countedCash,
      difference: discrepancy.difference,
      expectedTransfer: summary.expectedTransfer,
      actualTransferCounted: roundMoney(payload.actualTransferCounted),
      transferDiscrepancy: transferDiff,
      expectedCard: summary.expectedCard,
      actualCardCounted: roundMoney(payload.actualCardCounted),
      cardDiscrepancy: cardDiff,
      totalDiscrepancy: totalDiff,
      closingDenominations: payload.closingDenominations,
      notes: payload.notes,
      closingSummary: summary,
      movements: activeShift.movements,
      status:
        Math.abs(totalDiff) < 0.01 && discrepancy.status === 'cuadrado'
          ? 'cuadrado'
          : totalDiff > 0
          ? 'sobrante'
          : 'faltante',
    };

    setPosState((prev) => ({
      ...prev,
      registerOpen: payload.closeRegister ? false : prev.registerOpen,
      currentShift: payload.closeRegister
        ? {
            ...activeShift,
            status: 'closed',
            closedAt,
            closedBy: closure.closedBy,
            notes: payload.notes,
            actualCashCounted: countedCash,
            actualTransferCounted: closure.actualTransferCounted,
            actualCardCounted: closure.actualCardCounted,
            discrepancy: discrepancy.difference,
            transferDiscrepancy: transferDiff,
            cardDiscrepancy: cardDiff,
            totalDiscrepancy: totalDiff,
            closingDenominations: payload.closingDenominations,
            closingSummary: summary,
          }
        : prev.currentShift,
      shiftClosures: [closure, ...prev.shiftClosures],
    }));
    showToast(
      payload.closeRegister
        ? `Caja ${activeShift.shiftNumber} cerrada y acta registrada.`
        : `Corte parcial ${activeShift.shiftNumber} registrado.`
    );
    return closure;
  };

  // Config updates & DB operations
  const handleUpdateConfig = (
    updater: (prev: SystemConfig) => SystemConfig,
    toast?: string
  ) => {
    setPosState((prev) => ({
      ...prev,
      config: updater(prev.config),
    }));
    if (toast) showToast(toast);
  };

  const pendingKitchenCount = posState.orders.filter(
    (o) => o.status === 'preparando' || o.status === 'listo'
  ).length;

  const sriReturnedCount = posState.orders.filter(
    (o) => o.sriStatus === 'devuelta'
  ).length;

  const isConfigTab = activeTab.startsWith('config_');

  return (
    <div className="min-h-dvh bg-[#F4F5F7] text-[#18181B] flex flex-col">
      <TopBar
        activeTab={activeTab}
        onTabChange={setActiveTab}
        pendingKitchenCount={pendingKitchenCount}
        sriReturnedCount={sriReturnedCount}
        ovenAvailable={posState.ovenAvailable}
        registerOpen={posState.registerOpen}
        companyName={posState.config.company.commercialName}
        branchName={posState.config.company.branchName}
        registerName={posState.config.register.registerName}
        onOpenShiftClose={() => setShiftModalOpen(true)}
      />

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
            heldTicketsCount={posState.heldTickets.length}
            pendingKitchenCount={pendingKitchenCount}
            onAddProduct={handleAddProductToCart}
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
            onOpenCheckout={() => setCheckoutOpen(true)}
            onOpenHeldTickets={() => setOpenTicketsModalOpen(true)}
            onOpenKitchenOrders={() => setActiveTab('comandas')}
            onScanNotFound={(code) =>
              showToast(`Código "${code}" no encontrado en el menú.`)
            }
          />
        )}

        {activeTab === 'comandas' && (
          <KitchenBoard
            orders={posState.orders}
            onUpdateStatus={handleUpdateOrderStatus}
            onViewReceipt={setReceiptOrder}
          />
        )}

        {activeTab === 'historial' && (
          <SalesHistory
            orders={posState.orders}
            onViewReceipt={setReceiptOrder}
            onCancelOrder={(orderId) =>
              handleUpdateOrderStatus(orderId, 'cancelado')
            }
            onCreateCreditNote={(order) => {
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
            onViewReceipt={setReceiptOrder}
          />
        )}

        {activeTab === 'clientes' && (
          <ClientesView
            customers={posState.customers}
            onAddCustomer={handleAddCustomer}
            onDeleteCustomer={handleDeleteCustomer}
            onSelectForPos={(c) => {
              handleSelectCustomerForTicket(c);
              setActiveTab('caja');
              showToast(`Cliente "${c.name}" asignado al ticket actual.`);
            }}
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
            onRegisterPurchase={handleRegisterPurchase}
          />
        )}

        {activeTab === 'compras_historial' && (
          <HistorialComprasView
            purchases={posState.purchases}
            onVoidPurchase={handleVoidPurchase}
          />
        )}

        {activeTab === 'proveedores' && (
          <ProveedoresView
            suppliers={posState.suppliers}
            onAddSupplier={handleAddSupplier}
            onDeleteSupplier={handleDeleteSupplier}
          />
        )}

        {/* 3. INVENTARIO */}
        {activeTab === 'menu' && (
          <MenuManager
            products={posState.products}
            categories={posState.categories}
            ovenAvailable={posState.ovenAvailable}
            ovenCookedToday={posState.ovenCookedToday}
            ovenBatches={posState.ovenBatches}
            onAddOvenBatch={handleAddOvenBatch}
            onToggleAvailability={handleToggleProductAvailability}
            onUpdatePrice={handleUpdateProductPrice}
            onAddProduct={handleAddNewProduct}
          />
        )}

        {activeTab === 'categorias' && (
          <CategoriasView
            categories={posState.categories}
            products={posState.products}
            onAddCategory={handleAddCategory}
            onToggleCategory={handleToggleCategory}
            onDeleteCategory={handleDeleteCategory}
          />
        )}

        {activeTab === 'promociones' && (
          <PromocionesView
            promotions={posState.promotions}
            categories={posState.categories}
            onAddPromotion={handleAddPromotion}
            onTogglePromotion={handleTogglePromotion}
            onDeletePromotion={handleDeletePromotion}
          />
        )}

        {activeTab === 'ajuste_stock' && (
          <AjusteStockView
            products={posState.products}
            onAdjustStock={handleAdjustStock}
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
            onSelectTab={setActiveTab}
            onUpdateConfig={handleUpdateConfig}
            onImportBackup={(imported) => {
              setPosState({ ...imported, version: 3 });
              showToast('Respaldo importado y aplicado.');
            }}
            onResetDatabase={() => {
              setPosState(clearPosState());
              handleClearCart();
              showToast('Base de datos local restablecida.');
            }}
          />
        )}
      </div>

      {/* Modals */}
      <CheckoutModal
        open={checkoutOpen}
        items={cart}
        serviceType={serviceType}
        tableNumber={tableNumber}
        customerName={customerName}
        deliveryAddress={deliveryAddress}
        discountPercent={discountPercent}
        availableChickens={posState.ovenAvailable}
        defaultDocumentType={
          posState.config.company.taxRegime === 'RIMPE_NEGOCIO_POPULAR'
            ? '02'
            : '01'
        }
        onClose={() => setCheckoutOpen(false)}
        onConfirmPayment={handleConfirmPayment}
      />

      <ReceiptModal
        order={receiptOrder}
        config={posState.config}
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
        onOpeningFloatChange={handleOpeningFloatChange}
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
