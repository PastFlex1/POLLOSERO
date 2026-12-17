import { useEffect, useState } from 'react';
import { CheckoutModal } from './components/CheckoutModal';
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
import {
  CajaTurnosView,
  ClientesView,
  DevueltasSriView,
} from './components/SalesModules';
import { SettingsModules } from './components/SettingsModules';
import { ShiftCloseModal } from './components/ShiftCloseModal';
import { TopBar } from './components/TopBar';
import {
  ActiveTab,
  CartItem,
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
  calculateShiftSummary,
  formatSriInvoiceNumber,
  generateSriAccessKey,
  roundMoney,
} from './utils/posLogic';
import { clearPosState, loadPosState, savePosState } from './utils/storage';
import { reserveNextSequential } from './utils/sriConfigLogic';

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

  // Complete Checkout (SRI Invoice + Stock & Kardex deduction)
  const handleConfirmPayment = ({
    paymentMethod,
    cashReceived,
    changeGiven,
  }: {
    paymentMethod: PaymentMethod;
    cashReceived?: number;
    changeGiven?: number;
  }) => {
    const totals = calculateCartTotals(cart, discountPercent);
    const folio = posState.nextFolio;
    const nowIso = new Date().toISOString();

    const activeEp =
      posState.config.emissionPoints.find((ep) => ep.active) ??
      posState.config.emissionPoints[0];
    const seriesPrefix = `${activeEp?.establishment ?? '001'}-${activeEp?.emissionPoint ?? '001'}-`;
    const lastKnownInOrders = posState.orders.reduce((maxSeq, ord) => {
      if (!ord.invoiceNumber.startsWith(seriesPrefix)) return maxSeq;
      const num = parseInt(ord.invoiceNumber.slice(seriesPrefix.length), 10);
      return Number.isFinite(num) && num > maxSeq ? num : maxSeq;
    }, 0);

    const reserved = activeEp
      ? reserveNextSequential(activeEp, '01', lastKnownInOrders)
      : null;
    const nextSeq = reserved ? reserved.sequentialNumber : folio;
    const invoiceNumber = formatSriInvoiceNumber(
      activeEp?.establishment ?? '001',
      activeEp?.emissionPoint ?? '001',
      nextSeq
    );
    const accessKey = generateSriAccessKey(
      nowIso,
      posState.config.company.ruc,
      invoiceNumber,
      posState.config.signature.environment,
      '01'
    );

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
      invoiceNumber,
      accessKey,
      sriStatus: posState.config.admin.autoSendSri ? 'autorizada' : 'pendiente',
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
          reference: `FACT ${invoiceNumber}`,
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
    showToast(`Factura ${invoiceNumber} cobrada y enviada a cocina.`);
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

  // SRI Retry Handler
  const handleRetrySri = (
    orderId: string,
    updates: { customerIdentification: string; customerName: string; customerEmail: string }
  ) => {
    setPosState((prev) => ({
      ...prev,
      orders: prev.orders.map((o) =>
        o.id === orderId
          ? {
              ...o,
              customerIdentification: updates.customerIdentification,
              customerName: updates.customerName,
              customerEmail: updates.customerEmail,
              sriStatus: 'autorizada',
              sriErrorMessage: undefined,
              accessKey: generateSriAccessKey(
                new Date().toISOString(),
                prev.config.company.ruc,
                o.invoiceNumber,
                prev.config.signature.environment
              ),
            }
          : o
      ),
    }));
    showToast('Factura reenviada y autorizada correctamente por el SRI.');
  };

  // Customers CRUD
  const handleAddCustomer = (input: Omit<Customer, 'id' | 'createdAt'>) => {
    const created: Customer = {
      ...input,
      id: `cust-${Date.now()}`,
      createdAt: new Date().toISOString(),
    };
    setPosState((prev) => ({ ...prev, customers: [created, ...prev.customers] }));
    showToast(`Cliente "${created.name}" registrado.`);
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

  // Register Open / Close & Shift Reconciliation
  const handleOpeningFloatChange = (val: number) => {
    setPosState((prev) => ({
      ...prev,
      openingFloat: roundMoney(val),
    }));
  };

  const handleOpenRegister = (openingAmount: number, note: string) => {
    const nowIso = new Date().toISOString();
    setPosState((prev) => ({
      ...prev,
      registerOpen: true,
      registerOpenedAt: nowIso,
      openingFloat: roundMoney(openingAmount),
      cashMovements: [
        {
          id: `cm-${Date.now()}`,
          createdAt: nowIso,
          type: 'apertura',
          amount: roundMoney(openingAmount),
          reason: note,
          userName: activeUser?.name ?? 'Cajero',
        },
        ...prev.cashMovements,
      ],
    }));
    showToast('Caja abierta correctamente.');
  };

  const handleAddCashMovement = (
    type: 'ingreso' | 'egreso',
    amount: number,
    reason: string
  ) => {
    setPosState((prev) => ({
      ...prev,
      cashMovements: [
        {
          id: `cm-${Date.now()}`,
          createdAt: new Date().toISOString(),
          type,
          amount: roundMoney(amount),
          reason,
          userName: activeUser?.name ?? 'Cajero',
        },
        ...prev.cashMovements,
      ],
    }));
    showToast(`Movimiento de ${type} registrado en caja.`);
  };

  const handleRegisterShiftClosure = (countedCash: number, closeRegister = false) => {
    const summary = calculateShiftSummary(posState.orders, posState.openingFloat);
    const manualDelta = posState.cashMovements.reduce((acc, m) => {
      if (m.type === 'ingreso') return acc + m.amount;
      if (m.type === 'egreso') return acc - m.amount;
      return acc;
    }, 0);
    const expected = roundMoney(Math.max(0, summary.expectedCash + manualDelta));
    const discrepancy = calculateCashDiscrepancy(expected, countedCash);

    const closure: ShiftClosure = {
      id: `shift-${Date.now()}`,
      closedAt: new Date().toISOString(),
      cashierName: activeUser?.name,
      openingFloat: posState.openingFloat,
      cashSales: summary.cashSales,
      cardSales: summary.cardSales,
      transferSales: summary.transferSales,
      totalSales: summary.totalSales,
      completedOrders: summary.completedCount,
      chickensSold: summary.totalChickensSold,
      expectedCash: expected,
      countedCash: roundMoney(countedCash),
      difference: discrepancy.difference,
      status: discrepancy.status,
    };

    setPosState((prev) => ({
      ...prev,
      registerOpen: closeRegister ? false : prev.registerOpen,
      shiftClosures: [closure, ...prev.shiftClosures],
    }));
    showToast(closeRegister ? 'Caja cerrada y corte registrado.' : 'Corte de caja registrado.');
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
            registerName={posState.config.register.registerName}
            openingFloat={posState.openingFloat}
            orders={posState.orders}
            cashMovements={posState.cashMovements}
            shiftClosures={posState.shiftClosures}
            onOpenRegister={handleOpenRegister}
            onAddCashMovement={handleAddCashMovement}
            onCloseRegister={(counted) => handleRegisterShiftClosure(counted, true)}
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
        orders={posState.orders}
        openingFloat={posState.openingFloat}
        shiftClosures={posState.shiftClosures}
        onOpeningFloatChange={handleOpeningFloatChange}
        onRegisterClosure={(counted) => handleRegisterShiftClosure(counted, false)}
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
