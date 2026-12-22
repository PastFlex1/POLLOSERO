import {
  AlertCircle,
  Bell,
  Boxes,
  Building2,
  Calculator,
  ClipboardList,
  CreditCard,
  Database,
  FileKey2,
  FileMinus2,
  FolderTree,
  History,
  LayoutDashboard,
  Lock,
  LogOut,
  Menu,
  Percent,
  Printer,
  ReceiptText,
  Settings2,
  ShieldCheck,
  ShoppingBag,
  SlidersHorizontal,
  Store,
  Tag,
  Truck,
  Users,
  UtensilsCrossed,
  X,
} from 'lucide-react';
import { APP_LOGO_URL, APP_NAME, APP_TAGLINE } from '../brand';
import { useEffect, useState } from 'react';
import { ActiveTab, ServiceType } from '../types/pos';

interface TopBarProps {
  activeTab: ActiveTab;
  onTabChange: (tab: ActiveTab) => void;
  sriReturnedCount: number;
  occupiedTablesCount?: number;
  serviceType?: ServiceType;
  tableNumber?: number;
  onSelectTakeaway?: () => void;
  registerOpen?: boolean;
  closeReminderActive?: boolean;
  openedBy?: string;
  ovenAvailable?: number;
  companyName: string;
  branchName: string;
  registerName: string;
  onOpenShiftClose: () => void;
  userName?: string;
  userRole?: string;
  onLogout?: () => void;
}

interface NavGroup {
  heading: string;
  items: {
    id: ActiveTab;
    label: string;
    icon: typeof Store;
    badge?: number;
    badgeTone?: 'orange' | 'red';
  }[];
}

export function TopBar({
  activeTab,
  onTabChange,
  sriReturnedCount,
  occupiedTablesCount = 0,
  serviceType = 'local',
  tableNumber,
  onSelectTakeaway,
  registerOpen = true,
  closeReminderActive = false,
  openedBy,
  companyName,
  branchName,
  registerName,
  onOpenShiftClose,
  userName,
  userRole,
  onLogout,
}: TopBarProps) {
  const [drawerOpen, setDrawerOpen] = useState(false);

  useEffect(() => {
    if (!drawerOpen) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setDrawerOpen(false);
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [drawerOpen]);

  const handleSelectTab = (tab: ActiveTab) => {
    onTabChange(tab);
    setDrawerOpen(false);
  };

  const navGroups: NavGroup[] = [
    {
      heading: 'GENERAL',
      items: [
        { id: 'dashboard', label: 'Dashboard', icon: LayoutDashboard },
      ],
    },
    {
      heading: '1. VENTAS',
      items: [
        { id: 'caja', label: 'POS Táctil (Por Comandos)', icon: Store },
        {
          id: 'mesas',
          label: 'Mesas',
          icon: UtensilsCrossed,
          badge: occupiedTablesCount,
          badgeTone: 'orange',
        },
        { id: 'historial', label: 'Historial de Facturas', icon: ReceiptText },
        { id: 'notas_credito', label: 'Notas de Crédito', icon: FileMinus2 },
        {
          id: 'devueltas_sri',
          label: 'Devueltas SRI',
          icon: AlertCircle,
          badge: sriReturnedCount,
          badgeTone: 'red',
        },
        { id: 'clientes', label: 'Clientes', icon: Users },
        { id: 'caja_turnos', label: 'Caja (Apertura y Cierre)', icon: Calculator },
      ],
    },
    {
      heading: '2. COMPRAS',
      items: [
        { id: 'compras_registrar', label: 'Registrar Compras', icon: ShoppingBag },
        { id: 'compras_historial', label: 'Historial de Compras', icon: History },
        { id: 'proveedores', label: 'Proveedores', icon: Truck },
      ],
    },
    {
      heading: '3. INVENTARIO',
      items: [
        { id: 'menu', label: 'Inventario', icon: Boxes },
        { id: 'categorias', label: 'Categorías', icon: FolderTree },
        { id: 'promociones', label: 'Promociones', icon: Tag },
        { id: 'ajuste_stock', label: 'Ajuste de Stock', icon: SlidersHorizontal },
        { id: 'kardex', label: 'Kardex', icon: ClipboardList },
      ],
    },
    {
      heading: '4. CONFIGURACIÓN',
      items: [
        { id: 'config_empresa', label: 'Empresa', icon: Building2 },
        { id: 'config_firma', label: 'Firma Electrónica', icon: FileKey2 },
        { id: 'config_emision', label: 'Punto de Emisión', icon: Store },
        { id: 'config_impuestos', label: 'Impuestos', icon: Percent },
        { id: 'config_caja', label: 'Caja', icon: Settings2 },
        { id: 'config_pagos', label: 'Formas de Pago', icon: CreditCard },
        { id: 'config_usuarios', label: 'Usuarios', icon: Users },
        { id: 'config_impresion', label: 'Formato de Impresión', icon: Printer },
        { id: 'config_admin', label: 'Administración', icon: ShieldCheck },
        { id: 'config_sqlite', label: 'Base de Datos (SQLite3)', icon: Database },
      ],
    },
  ];

  return (
    <>
      <header className="sticky top-0 z-30 bg-[#F26B21] text-white shadow-xs">
        <div className="w-full px-2.5 sm:px-5 h-14 flex items-center justify-between gap-2 sm:gap-4">
          {/* Left: Menu Drawer Toggle + Brand & Branch Subtitle */}
          <div className="flex items-center gap-2 sm:gap-3 min-w-0 flex-1">
            <button
              type="button"
              onClick={() => setDrawerOpen(true)}
              aria-label="Abrir menú de navegación"
              aria-expanded={drawerOpen}
              className="w-9 h-9 rounded-lg bg-white/15 hover:bg-white/25 flex items-center justify-center transition-colors shrink-0 cursor-pointer focus-visible:outline-2 focus-visible:outline-white"
            >
              <Menu className="w-5 h-5" aria-hidden="true" />
            </button>

            <button
              type="button"
              onClick={() => handleSelectTab('caja')}
              className="flex items-center gap-2 text-left min-w-0 cursor-pointer focus-visible:outline-2 focus-visible:outline-white rounded"
            >
              <img
                src={APP_LOGO_URL}
                alt=""
                className="w-9 h-9 rounded-full shrink-0 ring-2 ring-white/70 bg-white"
              />
              <span className="min-w-0">
                <span className="block font-display text-xs sm:text-sm md:text-base font-bold tracking-tight leading-tight whitespace-nowrap truncate">
                  {APP_NAME}
                  <span className="hidden sm:inline font-semibold"> · {APP_TAGLINE}</span>
                </span>
                <span className="block text-[10px] sm:text-[11px] text-white/85 leading-tight whitespace-nowrap truncate">
                  {companyName ? `${companyName} · ` : ''}
                  {branchName} · {registerName}
                  {registerOpen && openedBy ? ` · Abierta por: ${openedBy}` : ''}
                </span>
              </span>
            </button>
          </div>

          {/* Right: Para llevar + Mesas + Dashboard + User Logout */}
          <div className="flex items-center gap-1.5 sm:gap-2 shrink-0">
            <button
              type="button"
              onClick={() => {
                setDrawerOpen(false);
                if (onSelectTakeaway) {
                  onSelectTakeaway();
                } else {
                  handleSelectTab('caja');
                }
              }}
              className={`inline-flex items-center gap-1.5 px-2.5 sm:px-3 py-1.5 text-xs font-semibold rounded-full transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                activeTab === 'caja' && serviceType === 'para_llevar'
                  ? 'bg-white text-[#C2410C]'
                  : 'text-white bg-white/15 hover:bg-white/25'
              }`}
            >
              <ShoppingBag className="w-3.5 h-3.5" aria-hidden="true" />
              <span>Para llevar</span>
            </button>

            <button
              type="button"
              onClick={() => handleSelectTab(activeTab === 'mesas' ? 'caja' : 'mesas')}
              className={`inline-flex items-center gap-1.5 px-2.5 sm:px-3 py-1.5 text-xs font-semibold rounded-full transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                activeTab === 'mesas' || (activeTab === 'caja' && serviceType === 'mesa')
                  ? 'bg-white text-[#C2410C]'
                  : 'text-white bg-white/15 hover:bg-white/25'
              }`}
            >
              <UtensilsCrossed className="w-3.5 h-3.5" aria-hidden="true" />
              <span>
                {activeTab === 'caja' && serviceType === 'mesa' && tableNumber
                  ? `Mesa ${tableNumber}`
                  : 'Mesas'}
              </span>
              {occupiedTablesCount > 0 && (
                <span
                  className={`font-mono text-[10px] font-bold px-1.5 py-0.2 rounded-full ${
                    activeTab === 'mesas' || (activeTab === 'caja' && serviceType === 'mesa')
                      ? 'bg-[#FFF3EC] text-[#C2410C]'
                      : 'bg-white text-[#C2410C]'
                  }`}
                >
                  {occupiedTablesCount}
                </span>
              )}
            </button>

            <button
              type="button"
              onClick={onOpenShiftClose}
              title={
                !registerOpen
                  ? 'La caja está cerrada. Haz clic para abrir turno.'
                  : closeReminderActive
                  ? `Recordatorio de cierre de caja${openedBy ? ` (Abierta por ${openedBy})` : ''}`
                  : `Caja abierta${openedBy ? ` por ${openedBy}` : ''}`
              }
              className={`inline-flex items-center gap-1.5 px-2.5 sm:px-3 py-1.5 text-xs font-bold rounded-full transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                !registerOpen
                  ? 'bg-[#FEF2F2] text-[#B91C1C] hover:bg-white'
                  : closeReminderActive
                  ? 'bg-[#FEF3C7] text-[#92400E] hover:bg-white'
                  : 'text-white bg-white/15 hover:bg-white/25'
              }`}
            >
              {!registerOpen ? (
                <>
                  <Lock className="w-3.5 h-3.5" aria-hidden="true" />
                  <span>Abrir Caja</span>
                </>
              ) : closeReminderActive ? (
                <>
                  <Bell className="w-3.5 h-3.5 animate-pulse" aria-hidden="true" />
                  <span className="max-w-[140px] truncate">
                    Cerrar{openedBy ? ` · ${openedBy}` : ' Caja'}
                  </span>
                </>
              ) : (
                <>
                  <span className="w-2 h-2 rounded-full bg-[#4ADE80] shrink-0" aria-hidden="true" />
                  <span className="hidden sm:inline max-w-[150px] truncate">
                    {openedBy ? `Caja · ${openedBy}` : 'Caja'}
                  </span>
                </>
              )}
            </button>

            <button
              type="button"
              onClick={() => handleSelectTab('dashboard')}
              className="hidden md:inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-white bg-white/15 hover:bg-white/25 rounded-full transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              <LayoutDashboard className="w-3.5 h-3.5" aria-hidden="true" />
              <span>Dashboard</span>
            </button>

            {onLogout && (
              <button
                type="button"
                onClick={onLogout}
                title={userName ? `Cerrar sesión de ${userName}${userRole ? ` (${userRole})` : ''}` : 'Cerrar sesión'}
                aria-label="Cerrar sesión"
                className="inline-flex items-center gap-1.5 px-2 sm:px-3 py-1.5 text-[11px] sm:text-xs font-semibold text-white bg-white/15 hover:bg-white/25 rounded-full transition-colors whitespace-nowrap shrink-0 cursor-pointer"
              >
                <LogOut className="w-3.5 h-3.5" aria-hidden="true" />
                <span className="hidden lg:inline max-w-[10rem] truncate">{userName ?? 'Salir'}</span>
              </button>
            )}
          </div>
        </div>
      </header>

      {/* Slide-out Full ERP + POS Navigation Drawer */}
      {drawerOpen && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label="Menú principal del punto de venta"
          className="fixed inset-0 z-50 flex"
        >
          <button
            type="button"
            aria-label="Cerrar menú lateral"
            onClick={() => setDrawerOpen(false)}
            className="fixed inset-0 bg-[#18181B]/45 cursor-default"
          />
          <aside className="relative z-10 w-80 max-w-[88vw] bg-white h-full shadow-2xl flex flex-col">
            <div className="bg-[#F26B21] text-white px-5 py-4 flex items-center justify-between shrink-0">
              <div className="min-w-0 flex items-center gap-2.5">
                <img src={APP_LOGO_URL} alt="" className="w-10 h-10 rounded-full shrink-0 ring-2 ring-white/70 bg-white" />
                <div className="min-w-0">
                <p className="font-display text-sm font-bold leading-tight truncate">
                  {APP_NAME} · {APP_TAGLINE}
                </p>
                <p className="text-[11px] text-white/85 truncate">
                  {branchName} · {registerName}
                </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setDrawerOpen(false)}
                aria-label="Cerrar menú de navegación"
                className="p-1.5 rounded-lg bg-white/15 hover:bg-white/25 transition-colors cursor-pointer shrink-0"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <nav
              aria-label="Secciones del sistema"
              className="p-3 flex-1 overflow-y-auto space-y-4"
            >
              {navGroups.map((group) => (
                <div key={group.heading} className="space-y-1">
                  <p className="px-3 text-[10px] font-bold tracking-wider uppercase text-[#9CA3AF]">
                    {group.heading}
                  </p>
                  {group.items.map((item) => {
                    const Icon = item.icon;
                    const isActive = activeTab === item.id;
                    return (
                      <button
                        key={item.id}
                        type="button"
                        onClick={() => handleSelectTab(item.id)}
                        aria-current={isActive ? 'page' : undefined}
                        className={`w-full text-left px-3 py-2 rounded-xl flex items-center justify-between gap-2.5 transition-colors cursor-pointer ${
                          isActive
                            ? 'bg-[#FFF3EC] text-[#C2410C] font-bold'
                            : 'text-[#374151] hover:bg-[#F3F4F6] font-medium'
                        }`}
                      >
                        <span className="flex items-center gap-2.5 min-w-0">
                          <Icon
                            className={`w-4 h-4 shrink-0 ${
                              isActive ? 'text-[#F26B21]' : 'text-[#6B7280]'
                            }`}
                            aria-hidden="true"
                          />
                          <span className="text-xs truncate">{item.label}</span>
                        </span>
                        {item.badge !== undefined && item.badge > 0 && (
                          <span
                            className={`font-mono text-[10px] font-bold px-1.5 py-0.5 rounded-md shrink-0 ${
                              item.badgeTone === 'red'
                                ? 'bg-[#FEE2E2] text-[#B91C1C]'
                                : 'bg-[#FFF3EC] text-[#C2410C]'
                            }`}
                          >
                            {item.badge}
                          </span>
                        )}
                      </button>
                    );
                  })}
                </div>
              ))}
            </nav>

            <div className="p-3.5 border-t border-[#E5E7EB] shrink-0 bg-[#F9FAFB]">
              <button
                type="button"
                onClick={() => {
                  setDrawerOpen(false);
                  onOpenShiftClose();
                }}
                className="w-full inline-flex items-center justify-center gap-2 py-2.5 px-4 text-xs font-bold text-white bg-[#1C1917] hover:bg-[#292524] rounded-xl transition-colors cursor-pointer"
              >
                <Calculator className="w-4 h-4" aria-hidden="true" />
                <span>Arqueo / Corte de Caja</span>
              </button>
              {onLogout && (
                <button
                  type="button"
                  onClick={() => {
                    setDrawerOpen(false);
                    onLogout();
                  }}
                  className="mt-2 w-full inline-flex items-center justify-center gap-2 py-2.5 px-4 text-xs font-bold text-[#374151] bg-white border border-[#D1D5DB] hover:bg-[#F3F4F6] rounded-xl transition-colors cursor-pointer"
                >
                  <LogOut className="w-4 h-4" aria-hidden="true" />
                  <span>Cerrar sesión{userName ? ` · ${userName}` : ''}</span>
                </button>
              )}
            </div>
          </aside>
        </div>
      )}
    </>
  );
}
