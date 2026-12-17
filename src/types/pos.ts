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
  /** Fraction of a whole rotisserie chicken deducted from oven stock (0, 0.25, 0.5, 1, 2) */
  chickenUnits: number;
  available: boolean;
  imageUrl?: string;
  visualVariant?: VisualVariant;
  supportsCutNotes?: boolean;
}

export interface CartItem {
  cartItemId: string;
  productId: string;
  name: string;
  unitPrice: number;
  quantity: number;
  chickenUnits: number;
  note: string;
  supportsCutNotes?: boolean;
}

export type ServiceType = 'para_llevar' | 'mesa' | 'domicilio';

export type PaymentMethod = 'efectivo' | 'tarjeta' | 'transferencia';

export type OrderStatus = 'preparando' | 'listo' | 'entregado' | 'cancelado';

export type SriStatus = 'autorizada' | 'devuelta' | 'pendiente' | 'anulada';

export interface Order {
  id: string;
  folio: number;
  invoiceNumber: string;
  accessKey: string;
  sriStatus: SriStatus;
  sriErrorMessage?: string;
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
  paymentMethod: PaymentMethod;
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
}

export interface OvenBatch {
  id: string;
  createdAt: string;
  quantity: number;
  note: string;
}

export interface ShiftClosure {
  id: string;
  closedAt: string;
  cashierName?: string;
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
  status: 'cuadrado' | 'sobrante' | 'faltante';
}

export interface CashMovement {
  id: string;
  createdAt: string;
  type: 'apertura' | 'ingreso' | 'egreso' | 'cierre';
  amount: number;
  reason: string;
  userName: string;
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
}

export interface Promotion {
  id: string;
  name: string;
  code: string;
  type: 'porcentaje' | 'monto_fijo';
  value: number;
  scope: 'todo' | CategoryId;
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

export type ActiveTab =
  | 'dashboard'
  // 1. Ventas
  | 'caja'
  | 'comandas'
  | 'historial'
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
  heldTickets: HeldTicket[];
  customers: Customer[];
  suppliers: Supplier[];
  purchases: Purchase[];
  promotions: Promotion[];
  kardex: KardexEntry[];
  nextFolio: number;
  ovenAvailable: number;
  ovenCookedToday: number;
  ovenBatches: OvenBatch[];
  registerOpen: boolean;
  registerOpenedAt: string;
  openingFloat: number;
  cashMovements: CashMovement[];
  shiftClosures: ShiftClosure[];
  config: SystemConfig;
}
