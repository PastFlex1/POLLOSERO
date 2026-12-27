export type CategoryId = string;

export interface CategoryItem {
  id: string;
  label: string;
  description: string;
  active: boolean;
}

export type VisualVariant =
  | 'quarter_chicken'
  | 'double_combo'
  | 'rice'
  | 'beans'
  | 'grilled_onions'
  | 'horchata'
  | 'soda'
  | 'tortillas'
  | 'salsa';

export const STANDARD_CHICKEN_VARIANTS = [
  'Ala y Pechuga',
  'Pierna y Cadera',
] as const;

export interface Product {
  id: string;
  sku: string;
  name: string;
  description: string;
  category: CategoryId;
  price: number;
  cost: number;
  stock: number;
  minStock: number;
  /**
   * Fracción del producto principal que consume cada unidad vendida (⅛, ¼, ½, 1, 2…).
   * Solo se usa cuando `portionOfId` apunta a un producto principal.
   */
  chickenUnits: number;
  /** Producto principal (ej. Pollo Entero) del que esta porción descuenta su stock. */
  portionOfId?: string;
  /**
   * Contenido del combo: al venderlo se descuenta cada componente (no tiene stock propio).
   * Un componente no puede ser otro combo; si es una porción, descuenta de su principal.
   */
  comboItems?: ComboItem[];
  available: boolean;
  /** Solo materia prima / insumo: se usa en inventario, compras y recetas, pero no aparece como producto vendible en el POS. */
  hideInPos?: boolean;
  imageUrl?: string;
  visualVariant?: VisualVariant;
  supportsCutNotes?: boolean;
  /** Variantes elegibles en POS al agregar este plato (ej. ['Ala y Pechuga', 'Pierna y Cadera']) */
  variants?: string[];
}

export interface CartItem {
  cartItemId: string;
  productId: string;
  name: string;
  unitPrice: number;
  quantity: number;
  chickenUnits: number;
  note: string;
  variant?: string;
  supportsCutNotes?: boolean;
  /** Unidades de esta línea que ya salieron en una comanda de cocina (al guardar la mesa). */
  comandaPrintedQty?: number;
}

export interface ComboItem {
  productId: string;
  quantity: number;
}

export interface StockMovement {
  productId: string;
  quantity: number;
}

export type ServiceType = 'local' | 'para_llevar' | 'mesa' | 'domicilio';

export type PaymentMethod = 'efectivo' | 'tarjeta' | 'transferencia';

export type OrderStatus = 'preparando' | 'listo' | 'entregado' | 'cancelado';

export type SriStatus = 'autorizada' | 'devuelta' | 'pendiente' | 'anulada';

export interface Order {
  id: string;
  folio: number;
  comandaNumber?: number;
  documentType?: '01' | '02';
  invoiceNumber: string;
  accessKey: string;
  sriStatus: SriStatus;
  sriErrorMessage?: string;
  sriAuthorizationNumber?: string;
  sriAuthorizationDate?: string;
  sriSignedXml?: string;
  sriAuthorizedXml?: string;
  /** Lo pone el servidor en /api/state y /api/sync cuando omite el XML (pedirlo con GET /api/orders/:id). */
  sriXmlAvailable?: boolean;
  sriMessages?: string[];
  creditNoteId?: string;
  creditNoteNumber?: string;
  createdAt: string;
  serviceType: ServiceType;
  tableNumber?: number;
  customerId?: string;
  customerIdentification?: string;
  customerName: string;
  customerEmail?: string;
  customerPhone?: string;
  deliveryAddress?: string;
  items: CartItem[];
  subtotal: number;
  discountPercent: number;
  discountAmount: number;
  subtotalBeforeTax: number;
  taxRate: number;
  taxAmount: number;
  total: number;
  totalChickenUnits: number;
  /** Stock descontado por producto al vender (las porciones descuentan del principal). Se devuelve igual al anular. */
  stockMovements?: StockMovement[];
  paymentMethod: PaymentMethod;
  paymentBank?: string;
  paymentReference?: string;
  cashReceived?: number;
  changeGiven?: number;
  status: OrderStatus;
  promotionName?: string;
}

export interface HeldTicket {
  id: string;
  label: string;
  createdAt: string;
  serviceType: ServiceType;
  tableNumber: number;
  customerId?: string;
  customerName: string;
  customerPhone: string;
  deliveryAddress: string;
  items: CartItem[];
  discountPercent: number;
  /** Última comanda mostrada al guardar la mesa, para poder volver a imprimirla igual. */
  lastComanda?: ComandaContent;
}

export interface ComandaContent {
  items: CartItem[];
  /** completa: primera comanda; adicional: solo lo nuevo; reimpresion: todo ya había salido. */
  kind: 'completa' | 'adicional' | 'reimpresion';
}

export interface OvenBatch {
  id: string;
  createdAt: string;
  quantity: number;
  note: string;
}

export type CashMovementType = 'apertura' | 'ingreso' | 'egreso' | 'retiro' | 'deposito_banco' | 'cierre';

export interface CashMovement {
  id: string;
  createdAt: string;
  type: CashMovementType;
  amount: number;
  reason: string;
  userName: string;
}

export interface CashShiftSummary {
  openingCash: number;
  salesCount: number;
  invoicesCount: number;
  cancelledCount: number;
  chickensSold: number;
  grossSales: number;
  cashSales: number;
  cardSales: number;
  transferSales: number;
  cashPurchases: number;
  cashRefunds: number;
  manualIn: number;
  manualOut: number;
  bankDeposits: number;
  expectedCash: number;
  expectedTransfer: number;
  expectedCard: number;
  expectedTotal: number;
}

export interface CashShift {
  id: string;
  shiftNumber: string;
  status: 'open' | 'closed';
  openedAt: string;
  openedBy: string;
  openedById?: string;
  openingCash: number;
  openingNote?: string;
  closedAt?: string;
  closedBy?: string;
  notes?: string;
  movements: CashMovement[];
  actualCashCounted?: number;
  actualTransferCounted?: number;
  actualCardCounted?: number;
  discrepancy?: number;
  transferDiscrepancy?: number;
  cardDiscrepancy?: number;
  totalDiscrepancy?: number;
  closingDenominations?: Record<string, number>;
  closingSummary?: CashShiftSummary;
}

export interface ShiftClosure {
  id: string;
  shiftNumber?: string;
  openedAt?: string;
  openedBy?: string;
  closedAt: string;
  cashierName?: string;
  closedBy?: string;
  openingFloat: number;
  cashSales: number;
  cardSales: number;
  transferSales: number;
  totalSales: number;
  completedOrders: number;
  chickensSold: number;
  expectedCash: number;
  countedCash: number;
  difference: number;
  expectedTransfer?: number;
  actualTransferCounted?: number;
  transferDiscrepancy?: number;
  expectedCard?: number;
  actualCardCounted?: number;
  cardDiscrepancy?: number;
  totalDiscrepancy?: number;
  closingDenominations?: Record<string, number>;
  notes?: string;
  closingSummary?: CashShiftSummary;
  movements?: CashMovement[];
  status: 'cuadrado' | 'sobrante' | 'faltante';
}

export interface Customer {
  id: string;
  idType: 'consumidor_final' | 'cedula' | 'ruc' | 'pasaporte';
  identification: string;
  name: string;
  email: string;
  phone: string;
  address: string;
  createdAt: string;
}

export interface Supplier {
  id: string;
  ruc: string;
  name: string;
  contactName: string;
  phone: string;
  email: string;
  category: string;
  address: string;
}

export interface PurchaseItem {
  productId: string;
  productName: string;
  sku: string;
  quantity: number;
  unitCost: number;
  subtotal: number;
  taxRate?: number;
}

export interface Purchase {
  id: string;
  invoiceNumber: string;
  supplierId: string;
  supplierName: string;
  createdAt: string;
  paymentMethod: PaymentMethod;
  items: PurchaseItem[];
  subtotal: number;
  taxAmount: number;
  total: number;
  notes: string;
  status: 'registrada' | 'anulada';
  /** Si es true, la compra en efectivo salió de fondos externos y no se descuenta de la caja del turno. */
  excludeFromCashRegister?: boolean;
}

export type PromotionType =
  | 'porcentaje'
  | 'monto_fijo'
  | 'dos_por_uno'
  | 'tres_por_dos'
  | 'segundo_plato'
  | 'tercer_plato';

export interface PromotionTarget {
  productId: string;
  productName?: string;
  productSku?: string;
  /** Si está vacío o indefinido, aplica a todas las variantes del plato; si tiene elementos, solo a esas variantes. */
  variants?: string[];
  /** Descuento específico opcional para este plato cuando el tipo es porcentaje o monto_fijo. */
  type?: 'porcentaje' | 'monto_fijo';
  value?: number;
}

export interface Promotion {
  id: string;
  name: string;
  code: string;
  type: PromotionType;
  /** Para porcentaje/monto_fijo o para segundo_plato/tercer_plato (% o $ aplicado al 2do/3er plato). */
  value: number;
  /** En segundo_plato y tercer_plato indica si el descuento del 2do/3er plato es % o $. */
  discountMode?: 'porcentaje' | 'monto_fijo';
  scope: 'todo' | CategoryId;
  /** Compatibilidad con promociones de un solo producto */
  productId?: string;
  productName?: string;
  productSku?: string;
  /** Platos y variantes específicas incluidas en la promoción */
  targets?: PromotionTarget[];
  /** Ventana ISO de inicio y fin en la que la promoción permanece activa */
  startAt?: string;
  endAt?: string;
  active: boolean;
  schedule: string;
}

export type KardexMovementType =
  | 'venta'
  | 'compra'
  | 'ajuste_entrada'
  | 'ajuste_salida'
  | 'merma'
  | 'devolucion';

export interface KardexEntry {
  id: string;
  createdAt: string;
  productId: string;
  productSku: string;
  productName: string;
  type: KardexMovementType;
  reference: string;
  qtyIn: number;
  qtyOut: number;
  previousStock: number;
  newStock: number;
  unitCost: number;
  note: string;
}

export type TaxRegime =
  | 'GENERAL'
  | 'RIMPE_EMPRENDEDOR'
  | 'RIMPE_NEGOCIO_POPULAR'
  | 'SIMPLIFICADO_EPS'
  | 'AGROPECUARIO'
  | 'BANANERO'
  | 'ARTESANO_CALIFICADO'
  | 'TRANSPORTE'
  | 'CONSTRUCCION'
  | 'ZEDE_ZONA_FRANCA'
  | 'SECTOR_PUBLICO'
  | 'SIN_FINES_DE_LUCRO'
  | 'MICROEMPRESAS'
  | 'OTRO';

export type SriDocumentCode = '01' | '02' | '03' | '04' | '05' | '06' | '07';

export interface CompanyConfig {
  ruc: string;
  legalName: string;
  commercialName: string;
  branchName: string;
  address: string;
  branchAddress?: string;
  phone: string;
  email: string;
  accountingRequired: boolean;
  taxRegime: TaxRegime;
  taxRegimeOther?: string;
  artesanoCalificado?: boolean;
  agenteRetencion?: string;
  contribuyenteEspecial?: string;
  logoUrl?: string;
}

export interface ElectronicSignatureConfig {
  fileName: string;
  ownerName: string;
  issuerName?: string;
  validFrom?: string;
  validUntil: string;
  environment: 'pruebas' | 'produccion';
  status: 'vigente' | 'por_vencer' | 'vencida' | 'sin_cargar';
  passwordSet: boolean;
  fileSizeBytes?: number;
  uploadedAt?: string;
  encryptedPayload?: string;
}

export interface EmissionPoint {
  id: string;
  establishment: string;
  emissionPoint: string;
  description: string;
  nextInvoiceSeq: number;
  nextCreditNoteSeq: number;
  /** Last emitted counter per SRI document type ('01'..'07') */
  sequentials?: Partial<Record<SriDocumentCode, number>>;
  active: boolean;
}

export interface TaxRate {
  id: string;
  name: string;
  sriCode: string;
  rate: number;
  isDefault: boolean;
  active: boolean;
}

export interface RegisterConfig {
  registerName: string;
  emissionPointId: string;
  defaultOpeningFloat: number;
  allowNegativeStock: boolean;
  autoPrintReceipt: boolean;
  cashReminderEnabled?: boolean;
  cashReminderHour?: string;
}

export interface PaymentMethodConfig {
  id: string;
  key: PaymentMethod;
  name: string;
  sriCode: string;
  active: boolean;
}

export interface AppUser {
  id: string;
  name: string;
  username: string;
  email: string;
  role: 'Administrador' | 'Cajero' | 'Cocina' | 'Bodega';
  active: boolean;
}

export interface PrintFormatConfig {
  paperSize: '80mm' | '58mm' | 'A4';
  headerNote: string;
  footerNote: string;
  showSriAccessKey: boolean;
  showCustomerRuc: boolean;
  copies: number;
}

export interface SmtpConfig {
  enabled: boolean;
  host: string;
  port: number;
  secure: boolean;
  user: string;
  passwordSet: boolean;
  fromName: string;
  fromEmail: string;
}

export interface AdminConfig {
  kitchenPrefix: string;
  nextComandaSeq?: number;
  comandaSeqUpdatedAt?: string;
  globalMinStockAlert: number;
  autoSendSri: boolean;
  pricesIncludeTax: boolean;
  activeUserId: string;
  smtp?: SmtpConfig;
}

export interface SystemConfig {
  company: CompanyConfig;
  signature: ElectronicSignatureConfig;
  emissionPoints: EmissionPoint[];
  taxes: TaxRate[];
  register: RegisterConfig;
  paymentMethods: PaymentMethodConfig[];
  users: AppUser[];
  printFormat: PrintFormatConfig;
  admin: AdminConfig;
}

export interface CreditNote {
  id: string;
  creditNoteNumber: string;
  accessKey: string;
  authorizationNumber?: string;
  authorizationDate?: string;
  sriStatus: SriStatus;
  sriErrorMessage?: string;
  sriMessages?: string[];
  createdAt: string;
  affectedOrderId: string;
  affectedInvoiceNumber: string;
  affectedInvoiceDate: string;
  customerIdentification: string;
  customerName: string;
  customerEmail?: string;
  reason: string;
  items: CartItem[];
  subtotalBeforeTax: number;
  taxRate: number;
  taxAmount: number;
  total: number;
  signedXml?: string;
  authorizedXml?: string;
  /** Lo pone el servidor cuando omite el XML (pedirlo con GET /api/credit-notes/:id). */
  xmlAvailable?: boolean;
}

export interface RestaurantTable {
  id: string;
  number: number;
  name: string;
  capacity?: number;
  status: 'libre' | 'ocupada';
  occupiedAt?: string;
  note?: string;
}

export type ActiveTab =
  | 'dashboard'
  // 1. Ventas
  | 'caja'
  | 'mesas'
  | 'historial'
  | 'notas_credito'
  | 'devueltas_sri'
  | 'clientes'
  | 'caja_turnos'
  // 2. Compras
  | 'compras_registrar'
  | 'compras_historial'
  | 'proveedores'
  // 3. Inventario
  | 'menu'
  | 'categorias'
  | 'promociones'
  | 'ajuste_stock'
  | 'kardex'
  // 4. Configuración
  | 'config_empresa'
  | 'config_firma'
  | 'config_emision'
  | 'config_impuestos'
  | 'config_caja'
  | 'config_pagos'
  | 'config_usuarios'
  | 'config_impresion'
  | 'config_admin'
  | 'config_sqlite';

export interface PosState {
  version: number;
  products: Product[];
  categories: CategoryItem[];
  orders: Order[];
  creditNotes: CreditNote[];
  heldTickets: HeldTicket[];
  tables?: RestaurantTable[];
  customers: Customer[];
  suppliers: Supplier[];
  purchases: Purchase[];
  promotions: Promotion[];
  kardex: KardexEntry[];
  nextFolio: number;
  nextComandaSeq?: number;
  ovenAvailable: number;
  ovenCookedToday: number;
  ovenBatches: OvenBatch[];
  registerOpen: boolean;
  registerOpenedAt: string;
  openingFloat: number;
  currentShift?: CashShift;
  nextShiftSeq?: number;
  cashMovements: CashMovement[];
  shiftClosures: ShiftClosure[];
  config: SystemConfig;
}
