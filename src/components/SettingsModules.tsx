import {
  Building2,
  CreditCard,
  Database,
  Download,
  KeyRound,
  FileKey2,
  Mail,
  Pencil,
  Percent,
  Plus,
  Printer,
  RotateCcw,
  Settings2,
  ShieldCheck,
  Store,
  Trash2,
  Upload,
  Users,
  X,
} from 'lucide-react';
import { useEffect, useState } from 'react';
import { apiFetch } from '../api/client';
import {
  ActiveTab,
  AppUser,
  PosState,
  SystemConfig,
} from '../types/pos';
import { generateSqliteDump } from '../utils/posLogic';
import { SriCompanySection } from './SriCompanySection';
import { SriSecuencialesSection } from './SriSecuencialesSection';
import { SriSignatureSection } from './SriSignatureSection';
import { CustomSelect } from './ui/CustomSelect';

type ConfigTab = Extract<
  ActiveTab,
  | 'config_empresa'
  | 'config_firma'
  | 'config_emision'
  | 'config_impuestos'
  | 'config_caja'
  | 'config_pagos'
  | 'config_usuarios'
  | 'config_impresion'
  | 'config_admin'
  | 'config_sqlite'
>;

interface SettingsModulesProps {
  activeTab: ConfigTab;
  state: PosState;
  onSelectTab: (tab: ActiveTab) => void;
  onUpdateConfig: (updater: (prev: SystemConfig) => SystemConfig, toast?: string) => void;
  onImportBackup: (imported: PosState) => void;
  /** Solo el Administrador puede asignar PIN y gestionar usuarios. */
  canAssignPin?: boolean;
  currentUserId?: string;
  onUpdateUser?: (
    userId: string,
    updates: {
      name: string;
      username: string;
      email: string;
      role: AppUser['role'];
      active: boolean;
    }
  ) => Promise<void>;
  onDeleteUser?: (userId: string) => Promise<void>;
  /** Limpia el sistema en el servidor (solo Administrador): 'all' vacía todo, 'operations' conserva menú/clientes/proveedores. */
  onResetDatabase?: (scope: 'all' | 'operations') => Promise<void> | void;
}

const CONFIG_NAV: { id: ConfigTab; label: string; icon: typeof Building2 }[] = [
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
];

/** Panel para que el Administrador asigne o cambie el PIN (4 a 8 dígitos) de un usuario. */
function PinAssigner({ user, onClose }: { user: AppUser; onClose: () => void }) {
  const [pin, setPin] = useState('');
  const [confirm, setConfirm] = useState('');
  const [message, setMessage] = useState<{ ok: boolean; text: string } | null>(null);
  const [busy, setBusy] = useState(false);

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!/^\d{4,8}$/.test(pin)) {
      setMessage({ ok: false, text: 'El PIN debe tener entre 4 y 8 dígitos numéricos.' });
      return;
    }
    if (pin !== confirm) {
      setMessage({ ok: false, text: 'La confirmación no coincide con el PIN.' });
      return;
    }
    setBusy(true);
    try {
      const res = await apiFetch(`/api/users/${encodeURIComponent(user.id)}/pin`, {
        method: 'POST',
        body: JSON.stringify({ pin }),
      });
      if (res.ok) {
        setMessage({ ok: true, text: `PIN de ${user.name} actualizado.` });
        setPin('');
        setConfirm('');
      } else if (res.status === 400) {
        setMessage({ ok: false, text: 'PIN no válido: use entre 4 y 8 dígitos.' });
      } else if (res.status === 403) {
        setMessage({ ok: false, text: 'Solo el Administrador puede asignar PIN.' });
      } else if (res.status === 404) {
        setMessage({ ok: false, text: 'Este usuario no está registrado en el servidor. Guarde la configuración de usuarios y vuelva a intentarlo.' });
      } else if (res.status !== 401) {
        setMessage({ ok: false, text: 'No se pudo asignar el PIN. Intente de nuevo.' });
      }
    } catch {
      setMessage({ ok: false, text: 'No se pudo conectar con el servidor.' });
    } finally {
      setBusy(false);
    }
  };

  return (
    <form onSubmit={submit} className="w-full sm:basis-full bg-[#F9FAFB] border border-[#E5E7EB] rounded-lg p-3 grid grid-cols-1 sm:grid-cols-12 gap-2.5 items-end">
      <div className="sm:col-span-4">
        <label className="block text-xs font-semibold text-[#4B5563] mb-1">PIN (4 a 8 dígitos)</label>
        <input
          type="password"
          inputMode="numeric"
          autoComplete="new-password"
          maxLength={8}
          value={pin}
          onChange={(e) => setPin(e.target.value.replace(/\D/g, ''))}
          className="w-full px-3 py-2 text-sm border border-[#D1D5DB] rounded-lg"
        />
      </div>
      <div className="sm:col-span-4">
        <label className="block text-xs font-semibold text-[#4B5563] mb-1">Confirmar PIN</label>
        <input
          type="password"
          inputMode="numeric"
          autoComplete="new-password"
          maxLength={8}
          value={confirm}
          onChange={(e) => setConfirm(e.target.value.replace(/\D/g, ''))}
          className="w-full px-3 py-2 text-sm border border-[#D1D5DB] rounded-lg"
        />
      </div>
      <div className="sm:col-span-4 flex gap-2">
        <button
          type="submit"
          disabled={busy}
          className="flex-1 py-2 px-3 text-xs font-semibold text-white bg-[#F26B21] hover:bg-[#EA580C] disabled:opacity-60 rounded-lg cursor-pointer"
        >
          Guardar PIN
        </button>
        <button type="button" onClick={onClose} className="py-2 px-3 text-xs font-semibold text-[#374151] bg-[#F3F4F6] rounded-lg cursor-pointer">
          Cerrar
        </button>
      </div>
      {message && (
        <p role="status" className={`sm:col-span-12 text-xs font-semibold ${message.ok ? 'text-[#15803D]' : 'text-[#B91C1C]'}`}>
          {message.text}
        </p>
      )}
    </form>
  );
}

function UserEditor({
  user,
  onSave,
  onCancel,
}: {
  user: AppUser;
  onSave: (updates: {
    name: string;
    username: string;
    email: string;
    role: AppUser['role'];
    active: boolean;
  }) => Promise<void>;
  onCancel: () => void;
}) {
  const [name, setName] = useState(user.name);
  const [username, setUsername] = useState(user.username);
  const [email, setEmail] = useState(user.email || '');
  const [role, setRole] = useState<AppUser['role']>(user.role);
  const [active, setActive] = useState(user.active !== false);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    const cleanName = name.trim();
    const cleanUsername = username.trim().toLowerCase();
    if (!cleanName) {
      setError('Ingresa el nombre del usuario.');
      return;
    }
    if (!cleanUsername || /\s/.test(cleanUsername)) {
      setError('Ingresa un @usuario válido sin espacios.');
      return;
    }
    setError('');
    setBusy(true);
    try {
      await onSave({
        name: cleanName,
        username: cleanUsername,
        email: email.trim(),
        role,
        active,
      });
      onCancel();
    } catch (err) {
      setError((err as Error)?.message || 'No se pudo actualizar el usuario.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <form
      onSubmit={submit}
      className="w-full sm:basis-full bg-[#FFF7ED]/70 border border-[#FED7AA] rounded-xl p-3.5 grid grid-cols-1 sm:grid-cols-12 gap-2.5 items-end"
    >
      <div className="sm:col-span-3">
        <label className="block text-[11px] font-semibold text-[#4B5563] mb-1">
          Nombre completo *
        </label>
        <input
          type="text"
          value={name}
          onChange={(e) => setName(e.target.value)}
          className="w-full px-3 py-1.5 text-sm bg-white border border-[#D1D5DB] rounded-lg"
        />
      </div>
      <div className="sm:col-span-2">
        <label className="block text-[11px] font-semibold text-[#4B5563] mb-1">
          Usuario *
        </label>
        <input
          type="text"
          value={username}
          onChange={(e) => setUsername(e.target.value.toLowerCase())}
          className="w-full px-3 py-1.5 text-sm font-mono bg-white border border-[#D1D5DB] rounded-lg"
        />
      </div>
      <div className="sm:col-span-3">
        <label className="block text-[11px] font-semibold text-[#4B5563] mb-1">
          Correo
        </label>
        <input
          type="email"
          value={email}
          onChange={(e) => setEmail(e.target.value)}
          placeholder="usuario@local.ec"
          className="w-full px-3 py-1.5 text-sm bg-white border border-[#D1D5DB] rounded-lg"
        />
      </div>
      <div className="sm:col-span-2">
        <label className="block text-[11px] font-semibold text-[#4B5563] mb-1">
          Rol
        </label>
        <CustomSelect
          size="sm"
          value={role}
          onChange={(val) => setRole(val as AppUser['role'])}
          options={[
            { value: 'Cajero', label: 'Cajero' },
            { value: 'Administrador', label: 'Administrador' },
            { value: 'Cocina', label: 'Cocina' },
            { value: 'Bodega', label: 'Bodega' },
          ]}
        />
      </div>
      <div className="sm:col-span-2 flex items-center justify-between gap-2 pb-1">
        <label className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#374151] cursor-pointer">
          <input
            type="checkbox"
            checked={active}
            onChange={(e) => setActive(e.target.checked)}
          />
          <span>Activo</span>
        </label>
      </div>
      <div className="sm:col-span-12 flex flex-wrap items-center justify-between gap-2 pt-1">
        {error ? (
          <p role="alert" className="text-xs font-semibold text-[#B91C1C]">
            {error}
          </p>
        ) : (
          <span />
        )}
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={onCancel}
            className="px-3 py-1.5 text-xs font-semibold text-[#4B5563] bg-white border border-[#D1D5DB] hover:bg-[#F3F4F6] rounded-lg cursor-pointer"
          >
            Cancelar
          </button>
          <button
            type="submit"
            disabled={busy}
            className="px-3.5 py-1.5 text-xs font-bold text-white bg-[#F26B21] hover:bg-[#EA580C] disabled:opacity-60 rounded-lg cursor-pointer"
          >
            {busy ? 'Guardando...' : 'Guardar cambios'}
          </button>
        </div>
      </div>
    </form>
  );
}

export function SettingsModules({
  activeTab,
  state,
  onSelectTab,
  onUpdateConfig,
  onImportBackup,
  onResetDatabase,
  canAssignPin = false,
  currentUserId,
  onUpdateUser,
  onDeleteUser,
}: SettingsModulesProps) {
  const { config } = state;

  const [newUserName, setNewUserName] = useState('');
  const [newUserHandle, setNewUserHandle] = useState('');
  const [newUserEmail, setNewUserEmail] = useState('');
  const [newUserRole, setNewUserRole] = useState<AppUser['role']>('Cajero');
  const [pinUserId, setPinUserId] = useState<string | null>(null);
  const [editingUserId, setEditingUserId] = useState<string | null>(null);
  const [confirmDeleteUserId, setConfirmDeleteUserId] = useState<string | null>(null);

  const [dbMessage, setDbMessage] = useState('');
  const [confirmResetScope, setConfirmResetScope] = useState<'all' | 'operations' | null>(null);
  const [resetBusy, setResetBusy] = useState(false);

  const handleDownloadSqlite = () => {
    const sql = generateSqliteDump(state);
    const blob = new Blob([sql], { type: 'application/sql;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `rico-pollo-pos-sqlite3-${new Date().toISOString().slice(0, 10)}.sql`;
    a.click();
    URL.revokeObjectURL(url);
    setDbMessage('Archivo SQLite3 (.sql) generado y descargado correctamente.');
  };

  const handleDownloadJson = () => {
    const blob = new Blob([JSON.stringify(state, null, 2)], {
      type: 'application/json;charset=utf-8;',
    });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `respaldo-pos-${new Date().toISOString().slice(0, 10)}.json`;
    a.click();
    URL.revokeObjectURL(url);
    setDbMessage('Respaldo completo (.json) descargado.');
  };

  const handleImportJsonFile = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      try {
        const parsed = JSON.parse(String(reader.result)) as PosState;
        if (parsed && Array.isArray(parsed.products) && Array.isArray(parsed.orders)) {
          onImportBackup(parsed);
          setDbMessage(`Respaldo "${file.name}" importado con éxito.`);
        } else {
          setDbMessage('El archivo no contiene una estructura válida del sistema POS.');
        }
      } catch {
        setDbMessage('Error al leer el archivo JSON de respaldo.');
      }
    };
    reader.readAsText(file);
  };

  const tableStats = [
    { name: 'products', label: 'Productos / Menú', rows: state.products.length },
    { name: 'categories', label: 'Categorías', rows: state.categories.length },
    { name: 'orders', label: 'Facturas y Ventas', rows: state.orders.length },
    { name: 'customers', label: 'Clientes', rows: state.customers.length },
    { name: 'suppliers', label: 'Proveedores', rows: state.suppliers.length },
    { name: 'purchases', label: 'Compras', rows: state.purchases.length },
    { name: 'kardex', label: 'Movimientos Kardex', rows: state.kardex.length },
    { name: 'promotions', label: 'Promociones', rows: state.promotions.length },
    { name: 'users', label: 'Usuarios', rows: state.config.users.length },
  ];

  const [comandaSeqDraft, setComandaSeqDraft] = useState<string>(() =>
    String(Math.max(1, state.nextComandaSeq ?? state.nextFolio))
  );
  useEffect(() => {
    setComandaSeqDraft(String(Math.max(1, state.nextComandaSeq ?? state.nextFolio)));
  }, [state.nextComandaSeq, state.nextFolio]);

  return (
    <main className="max-w-[1440px] mx-auto px-4 sm:px-6 py-6">
      <div className="mb-6">
        <h1 className="font-display text-2xl font-bold tracking-tight text-[#18181B]">
          Configuración del sistema
        </h1>
        <p className="text-sm text-[#6B7280] mt-1">
          Parámetros fiscales SRI, empresa, cajas, usuarios, formato de impresión y base de datos SQLite3.
        </p>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 lg:gap-6 items-start">
        {/* Left Sub-Nav (Horizontal scroll strip on mobile/tablet, vertical sidebar on lg+) */}
        <aside className="lg:col-span-3 min-w-0 bg-white border border-[#E5E7EB] rounded-2xl p-2 sm:p-2.5 flex lg:flex-col gap-1 overflow-x-auto no-scrollbar lg:sticky lg:top-20">
          {CONFIG_NAV.map((item) => {
            const Icon = item.icon;
            const active = activeTab === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => onSelectTab(item.id)}
                className={`whitespace-nowrap shrink-0 lg:w-full text-left px-3 py-2 sm:py-2.5 rounded-xl flex items-center gap-2 text-xs font-semibold transition-colors cursor-pointer ${
                  active
                    ? 'bg-[#FFF3EC] text-[#C2410C]'
                    : 'text-[#4B5563] hover:bg-[#F3F4F6] hover:text-[#18181B]'
                }`}
              >
                <Icon
                  className={`w-4 h-4 shrink-0 ${active ? 'text-[#F26B21]' : 'text-[#9CA3AF]'}`}
                  aria-hidden="true"
                />
                <span>{item.label}</span>
              </button>
            );
          })}
        </aside>

        {/* Right Active Panel */}
        <section className="lg:col-span-9 min-w-0 bg-white border border-[#E5E7EB] rounded-2xl p-4 sm:p-6 space-y-5">
          {/* 1. EMPRESA */}
          {activeTab === 'config_empresa' && (
            <SriCompanySection config={config} onUpdateConfig={onUpdateConfig} />
          )}

          {/* 2. FIRMA ELECTRÓNICA */}
          {activeTab === 'config_firma' && (
            <SriSignatureSection config={config} onUpdateConfig={onUpdateConfig} />
          )}

          {/* 3. PUNTO DE EMISIÓN Y SECUENCIALES */}
          {activeTab === 'config_emision' && (
            <SriSecuencialesSection
              config={config}
              onUpdateConfig={onUpdateConfig}
              orders={state.orders}
              creditNotes={state.creditNotes}
              nextComandaSeq={state.nextComandaSeq ?? state.nextFolio}
            />
          )}

          {/* 4. IMPUESTOS */}
          {activeTab === 'config_impuestos' && (
            <div className="space-y-4">
              <div>
                <h2 className="text-lg font-bold text-[#18181B]">Impuestos (IVA SRI)</h2>
                <p className="text-xs text-[#6B7280]">
                  Configura las tarifas vigentes de IVA y si los precios del menú ya incluyen impuesto.
                </p>
              </div>

              <label className="flex items-center justify-between p-4 bg-[#F9FAFB] border border-[#E5E7EB] rounded-xl cursor-pointer">
                <div>
                  <span className="block text-sm font-bold text-[#18181B]">
                    Los precios del menú ya incluyen IVA (desglosar, no aumentar)
                  </span>
                  <span className="text-xs text-[#6B7280]">
                    Al facturar se desglosa el Subtotal sin IVA + IVA 15% dentro del mismo precio final. Si se desactiva, se sumará al subtotal.
                  </span>
                </div>
                <input
                  type="checkbox"
                  checked={config.admin.pricesIncludeTax !== false}
                  onChange={(e) =>
                    onUpdateConfig(
                      (prev) => ({
                        ...prev,
                        admin: { ...prev.admin, pricesIncludeTax: e.target.checked },
                      }),
                      'Cálculo de IVA actualizado.'
                    )
                  }
                />
              </label>

              <div className="divide-y divide-[#F3F4F6] border border-[#E5E7EB] rounded-xl overflow-hidden">
                {config.taxes.map((tax) => (
                  <div
                    key={tax.id}
                    className="px-4 py-3.5 flex items-center justify-between gap-4 bg-white"
                  >
                    <div>
                      <p className="text-sm font-bold text-[#18181B]">
                        {tax.name}{' '}
                        <span className="font-mono text-xs font-normal text-[#6B7280]">
                          (Código SRI: {tax.sriCode})
                        </span>
                      </p>
                      <p className="text-xs text-[#6B7280]">Porcentaje: {tax.rate}%</p>
                    </div>
                    <button
                      type="button"
                      onClick={() =>
                        onUpdateConfig(
                          (prev) => ({
                            ...prev,
                            taxes: prev.taxes.map((t) => ({
                              ...t,
                              isDefault: t.id === tax.id,
                            })),
                          }),
                          `Tarifa por defecto: ${tax.name}.`
                        )
                      }
                      className={`px-3 py-1.5 text-xs font-semibold rounded-lg cursor-pointer ${
                        tax.isDefault
                          ? 'bg-[#FFF3EC] text-[#C2410C] border border-[#F26B21]'
                          : 'bg-[#F3F4F6] text-[#4B5563]'
                      }`}
                    >
                      {tax.isDefault ? 'Predeterminado' : 'Usar por defecto'}
                    </button>
                  </div>
                ))}
              </div>
            </div>
          )}

          {/* 5. CAJA */}
          {activeTab === 'config_caja' && (
            <div className="space-y-4">
              <div>
                <h2 className="text-lg font-bold text-[#18181B]">Configuración de caja</h2>
                <p className="text-xs text-[#6B7280]">
                  Parámetros de operación de la terminal de punto de venta.
                </p>
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label htmlFor="rcfg-name" className="block text-xs font-semibold text-[#4B5563] mb-1">
                    Nombre de caja
                  </label>
                  <input
                    id="rcfg-name"
                    type="text"
                    value={config.register.registerName}
                    onChange={(e) =>
                      onUpdateConfig((prev) => ({
                        ...prev,
                        register: { ...prev.register, registerName: e.target.value },
                      }))
                    }
                    className="w-full px-3 py-2 text-sm bg-white border border-[#D1D5DB] rounded-lg"
                  />
                </div>
                <div>
                  <label htmlFor="rcfg-float" className="block text-xs font-semibold text-[#4B5563] mb-1">
                    Fondo de apertura sugerido ($)
                  </label>
                  <input
                    id="rcfg-float"
                    type="number"
                    step="1"
                    value={config.register.defaultOpeningFloat}
                    onChange={(e) =>
                      onUpdateConfig((prev) => ({
                        ...prev,
                        register: {
                          ...prev.register,
                          defaultOpeningFloat: Number(e.target.value) || 0,
                        },
                      }))
                    }
                    className="w-full px-3 py-2 text-sm font-mono bg-white border border-[#D1D5DB] rounded-lg"
                  />
                </div>
              </div>
              <div className="space-y-2.5">
                <label className="flex items-center justify-between p-3.5 bg-[#F9FAFB] border border-[#E5E7EB] rounded-xl cursor-pointer">
                  <span className="text-xs font-semibold text-[#18181B]">
                    Permitir vender productos con stock en cero
                  </span>
                  <input
                    type="checkbox"
                    checked={config.register.allowNegativeStock}
                    onChange={(e) =>
                      onUpdateConfig((prev) => ({
                        ...prev,
                        register: { ...prev.register, allowNegativeStock: e.target.checked },
                      }))
                    }
                  />
                </label>
                <label className="flex items-center justify-between p-3.5 bg-[#F9FAFB] border border-[#E5E7EB] rounded-xl cursor-pointer">
                  <span className="text-xs font-semibold text-[#18181B]">
                    Abrir comprobante automáticamente después de cobrar
                  </span>
                  <input
                    type="checkbox"
                    checked={config.register.autoPrintReceipt}
                    onChange={(e) =>
                      onUpdateConfig((prev) => ({
                        ...prev,
                        register: { ...prev.register, autoPrintReceipt: e.target.checked },
                      }))
                    }
                  />
                </label>
              </div>
            </div>
          )}

          {/* 6. FORMAS DE PAGO */}
          {activeTab === 'config_pagos' && (
            <div className="space-y-4">
              <div>
                <h2 className="text-lg font-bold text-[#18181B]">Formas de pago (Códigos SRI)</h2>
                <p className="text-xs text-[#6B7280]">
                  Activa o desactiva los métodos disponibles en la pantalla de cobro.
                </p>
              </div>
              <div className="divide-y divide-[#F3F4F6] border border-[#E5E7EB] rounded-xl overflow-hidden">
                {config.paymentMethods.map((pm) => (
                  <div
                    key={pm.id}
                    className="px-4 py-3.5 flex items-center justify-between gap-4 bg-white"
                  >
                    <div>
                      <p className="text-sm font-bold text-[#18181B]">{pm.name}</p>
                      <p className="text-xs font-mono text-[#6B7280]">
                        Código tabla 24 SRI: {pm.sriCode}
                      </p>
                    </div>
                    <button
                      type="button"
                      onClick={() =>
                        onUpdateConfig(
                          (prev) => ({
                            ...prev,
                            paymentMethods: prev.paymentMethods.map((x) =>
                              x.id === pm.id ? { ...x, active: !x.active } : x
                            ),
                          }),
                          `Forma de pago "${pm.name}" actualizada.`
                        )
                      }
                      className={`px-3 py-1.5 text-xs font-semibold rounded-lg cursor-pointer ${
                        pm.active
                          ? 'bg-[#DCFCE7] text-[#15803D]'
                          : 'bg-[#F3F4F6] text-[#6B7280]'
                      }`}
                    >
                      {pm.active ? 'Activa' : 'Desactivada'}
                    </button>
                  </div>
                ))}
              </div>
            </div>
          )}

          {/* 7. USUARIOS */}
          {activeTab === 'config_usuarios' && (
            <div className="space-y-5">
              <div>
                <h2 className="text-lg font-bold text-[#18181B]">Usuarios y roles</h2>
                <p className="text-xs text-[#6B7280]">
                  Administra cajeros, cocineros y administradores con acceso al punto de venta.
                </p>
              </div>

              <div className="divide-y divide-[#F3F4F6] border border-[#E5E7EB] rounded-xl overflow-hidden">
                {config.users.map((u) => {
                  const isCurrent = config.admin.activeUserId === u.id;
                  const isSelf = currentUserId === u.id;
                  const isInactive = u.active === false;
                  const canEditUsers = canAssignPin || Boolean(onUpdateUser);
                  return (
                    <div
                      key={u.id}
                      className="px-4 py-3 flex flex-col sm:flex-row sm:flex-wrap sm:items-center justify-between gap-3 bg-white"
                    >
                      <div className="min-w-0">
                        <div className="flex flex-wrap items-center gap-2">
                          <p className="text-sm font-bold text-[#18181B]">
                            {u.name}{' '}
                            <span className="font-mono text-xs font-normal text-[#6B7280]">
                              (@{u.username})
                            </span>
                          </p>
                          {isInactive && (
                            <span className="px-1.5 py-0.5 text-[10px] font-bold rounded bg-[#FEF2F2] text-[#B91C1C]">
                              Inactivo
                            </span>
                          )}
                        </div>
                        <p className="text-xs text-[#6B7280]">
                          Rol: <strong className="text-[#374151]">{u.role}</strong>
                          {u.email ? ` · ${u.email}` : ''}
                        </p>
                      </div>
                      <div className="flex flex-wrap items-center gap-1.5">
                        {canEditUsers && (
                          <button
                            type="button"
                            onClick={() => {
                              setConfirmDeleteUserId(null);
                              setPinUserId(null);
                              setEditingUserId(editingUserId === u.id ? null : u.id);
                            }}
                            title="Editar usuario"
                            aria-label={`Editar usuario ${u.name}`}
                            className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-semibold rounded-lg cursor-pointer bg-[#F3F4F6] text-[#374151] hover:bg-[#E5E7EB]"
                          >
                            <Pencil className="w-3.5 h-3.5" />
                            <span>Editar</span>
                          </button>
                        )}
                        {canAssignPin && (
                          <button
                            type="button"
                            onClick={() => {
                              setConfirmDeleteUserId(null);
                              setEditingUserId(null);
                              setPinUserId(pinUserId === u.id ? null : u.id);
                            }}
                            className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-semibold rounded-lg cursor-pointer bg-[#F3F4F6] text-[#374151] hover:bg-[#E5E7EB]"
                          >
                            <KeyRound className="w-3.5 h-3.5" />
                            <span>Asignar PIN</span>
                          </button>
                        )}
                        <button
                          type="button"
                          onClick={() =>
                            onUpdateConfig(
                              (prev) => ({
                                ...prev,
                                admin: { ...prev.admin, activeUserId: u.id },
                              }),
                              `Sesión activa cambiada a ${u.name}.`
                            )
                          }
                          className={`px-2.5 py-1.5 text-xs font-semibold rounded-lg cursor-pointer ${
                            isCurrent
                              ? 'bg-[#FFF3EC] text-[#C2410C] border border-[#F26B21]'
                              : 'bg-[#F3F4F6] text-[#374151]'
                          }`}
                        >
                          {isCurrent ? 'En turno' : 'Usar turno'}
                        </button>
                        {onDeleteUser && !isSelf && (
                          confirmDeleteUserId === u.id ? (
                            <>
                              <button
                                type="button"
                                onClick={async () => {
                                  try {
                                    await onDeleteUser(u.id);
                                    setConfirmDeleteUserId(null);
                                  } catch {
                                    setConfirmDeleteUserId(null);
                                  }
                                }}
                                className="px-2.5 py-1.5 text-xs font-semibold text-white bg-[#B91C1C] hover:bg-[#991B1B] rounded-lg cursor-pointer"
                              >
                                Confirmar
                              </button>
                              <button
                                type="button"
                                onClick={() => setConfirmDeleteUserId(null)}
                                aria-label="Cancelar eliminación"
                                className="p-1.5 text-[#57534E] bg-[#F3F4F6] hover:bg-[#E5E7EB] rounded-lg cursor-pointer"
                              >
                                <X className="w-3.5 h-3.5" />
                              </button>
                            </>
                          ) : (
                            <button
                              type="button"
                              onClick={() => {
                                setEditingUserId(null);
                                setPinUserId(null);
                                setConfirmDeleteUserId(u.id);
                              }}
                              title="Eliminar usuario"
                              aria-label={`Eliminar usuario ${u.name}`}
                              className="p-1.5 text-[#B91C1C] bg-[#FEF2F2] hover:bg-[#FEE2E2] rounded-lg cursor-pointer"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
                          )
                        )}
                      </div>
                      {canEditUsers && editingUserId === u.id && (
                        <UserEditor
                          user={u}
                          onSave={async (updates) => {
                            if (onUpdateUser) {
                              await onUpdateUser(u.id, updates);
                            } else {
                              onUpdateConfig(
                                (prev) => ({
                                  ...prev,
                                  users: prev.users.map((x) =>
                                    x.id === u.id ? { ...x, ...updates } : x
                                  ),
                                }),
                                `Usuario "${updates.name}" actualizado.`
                              );
                            }
                          }}
                          onCancel={() => setEditingUserId(null)}
                        />
                      )}
                      {canAssignPin && pinUserId === u.id && (
                        <PinAssigner user={u} onClose={() => setPinUserId(null)} />
                      )}
                    </div>
                  );
                })}
              </div>

              <form
                onSubmit={(e) => {
                  e.preventDefault();
                  if (!newUserName.trim() || !newUserHandle.trim()) return;
                  const created: AppUser = {
                    id: `usr-${Date.now()}`,
                    name: newUserName.trim(),
                    username: newUserHandle.trim().toLowerCase(),
                    email: newUserEmail.trim() || `${newUserHandle.trim().toLowerCase()}@local.ec`,
                    role: newUserRole,
                    active: true,
                  };
                  onUpdateConfig(
                    (prev) => ({ ...prev, users: [...prev.users, created] }),
                    `Usuario "${created.name}" creado.`
                  );
                  setNewUserName('');
                  setNewUserHandle('');
                  setNewUserEmail('');
                }}
                className="pt-4 border-t border-[#F3F4F6] grid grid-cols-1 sm:grid-cols-12 gap-2.5 items-end"
              >
                <div className="sm:col-span-3">
                  <label className="block text-xs font-semibold text-[#4B5563] mb-1">Nombre *</label>
                  <input
                    type="text"
                    value={newUserName}
                    onChange={(e) => setNewUserName(e.target.value)}
                    placeholder="Ej. Sofía Delgado"
                    className="w-full px-3 py-2 text-sm border border-[#D1D5DB] rounded-lg"
                  />
                </div>
                <div className="sm:col-span-2">
                  <label className="block text-xs font-semibold text-[#4B5563] mb-1">Usuario *</label>
                  <input
                    type="text"
                    value={newUserHandle}
                    onChange={(e) => setNewUserHandle(e.target.value)}
                    placeholder="caja2"
                    className="w-full px-3 py-2 text-sm font-mono border border-[#D1D5DB] rounded-lg"
                  />
                </div>
                <div className="sm:col-span-3">
                  <label className="block text-xs font-semibold text-[#4B5563] mb-1">Correo</label>
                  <input
                    type="email"
                    value={newUserEmail}
                    onChange={(e) => setNewUserEmail(e.target.value)}
                    placeholder="caja2@local.ec"
                    className="w-full px-3 py-2 text-sm border border-[#D1D5DB] rounded-lg"
                  />
                </div>
                <div className="sm:col-span-2">
                  <label htmlFor="cfg-user-role" className="block text-xs font-semibold text-[#4B5563] mb-1">Rol</label>
                  <CustomSelect
                    id="cfg-user-role"
                    value={newUserRole}
                    onChange={(val) => setNewUserRole(val as AppUser['role'])}
                    options={[
                      { value: 'Cajero', label: 'Cajero' },
                      { value: 'Administrador', label: 'Administrador' },
                      { value: 'Cocina', label: 'Cocina' },
                      { value: 'Bodega', label: 'Bodega' },
                    ]}
                  />
                </div>
                <div className="sm:col-span-2">
                  <button
                    type="submit"
                    className="w-full inline-flex items-center justify-center gap-1 py-2 px-3 text-xs font-semibold text-white bg-[#F26B21] hover:bg-[#EA580C] rounded-lg cursor-pointer"
                  >
                    <Plus className="w-3.5 h-3.5" />
                    <span>Crear</span>
                  </button>
                </div>
              </form>
            </div>
          )}

          {/* 8. FORMATO DE IMPRESIÓN */}
          {activeTab === 'config_impresion' && (
            <div className="grid grid-cols-1 md:grid-cols-12 gap-6">
              <div className="md:col-span-7 space-y-4">
                <div>
                  <h2 className="text-lg font-bold text-[#18181B]">Formato de impresión</h2>
                  <p className="text-xs text-[#6B7280]">
                    Personaliza el tamaño del papel térmico y los mensajes impresos en cada ticket.
                  </p>
                </div>
                <div>
                  <label htmlFor="cfg-paper-size" className="block text-xs font-semibold text-[#4B5563] mb-1">
                    Ancho de papel
                  </label>
                  <CustomSelect
                    id="cfg-paper-size"
                    value={config.printFormat.paperSize}
                    onChange={(val) =>
                      onUpdateConfig((prev) => ({
                        ...prev,
                        printFormat: {
                          ...prev.printFormat,
                          paperSize: val as SystemConfig['printFormat']['paperSize'],
                        },
                      }))
                    }
                    options={[
                      { value: '80mm', label: 'Impresora Térmica 80 mm', badge: '80mm' },
                      { value: '58mm', label: 'Impresora Térmica 58 mm', badge: '58mm' },
                      { value: 'A4', label: 'Factura Completa A4 (RIDE)', badge: 'A4' },
                    ]}
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-[#4B5563] mb-1">
                    Mensaje de encabezado
                  </label>
                  <input
                    type="text"
                    value={config.printFormat.headerNote}
                    onChange={(e) =>
                      onUpdateConfig((prev) => ({
                        ...prev,
                        printFormat: { ...prev.printFormat, headerNote: e.target.value },
                      }))
                    }
                    className="w-full px-3 py-2 text-sm border border-[#D1D5DB] rounded-lg"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-[#4B5563] mb-1">
                    Mensaje de pie de ticket
                  </label>
                  <input
                    type="text"
                    value={config.printFormat.footerNote}
                    onChange={(e) =>
                      onUpdateConfig((prev) => ({
                        ...prev,
                        printFormat: { ...prev.printFormat, footerNote: e.target.value },
                      }))
                    }
                    className="w-full px-3 py-2 text-sm border border-[#D1D5DB] rounded-lg"
                  />
                </div>
                <label className="flex items-center gap-2 text-xs font-semibold text-[#374151] cursor-pointer">
                  <input
                    type="checkbox"
                    checked={config.printFormat.showSriAccessKey}
                    onChange={(e) =>
                      onUpdateConfig((prev) => ({
                        ...prev,
                        printFormat: { ...prev.printFormat, showSriAccessKey: e.target.checked },
                      }))
                    }
                  />
                  <span>Incluir clave de acceso SRI (49 dígitos)</span>
                </label>
              </div>

              {/* Live Ticket Preview */}
              <div className="md:col-span-5 bg-[#F9FAFB] border border-[#E5E7EB] rounded-xl p-4 flex flex-col items-center">
                <span className="text-[11px] font-semibold text-[#6B7280] mb-2">
                  Vista previa ({config.printFormat.paperSize})
                </span>
                <div className="w-full max-w-[260px] bg-white border border-dashed border-[#D1D5DB] rounded-lg p-4 font-mono text-[11px] text-[#18181B] space-y-2 shadow-2xs">
                  <div className="text-center border-b border-dashed border-[#D1D5DB] pb-2">
                    <p className="font-bold text-xs">{config.company.commercialName}</p>
                    <p className="text-[10px] text-[#6B7280]">RUC {config.company.ruc}</p>
                    <p className="text-[10px] text-[#6B7280]">{config.printFormat.headerNote}</p>
                  </div>
                  <div className="flex justify-between">
                    <span>1x Pollo Entero</span>
                    <span>$16.50</span>
                  </div>
                  <div className="flex justify-between font-bold border-t border-dashed border-[#D1D5DB] pt-1.5">
                    <span>TOTAL</span>
                    <span>$16.50</span>
                  </div>
                  {config.printFormat.showSriAccessKey && (
                    <p className="text-[9px] text-[#6B7280] break-all">
                      CLAVE SRI: 1612202601179248563100120010010000010051234567814
                    </p>
                  )}
                  <p className="text-center text-[10px] text-[#6B7280] pt-1">
                    {config.printFormat.footerNote}
                  </p>
                </div>
              </div>
            </div>
          )}

          {/* 9. ADMINISTRACIÓN */}
          {activeTab === 'config_admin' && (
            <div className="space-y-4">
              <div>
                <h2 className="text-lg font-bold text-[#18181B]">Administración general</h2>
                <p className="text-xs text-[#6B7280]">
                  Reglas operativas para cocina, alertas de inventario y facturación electrónica.
                </p>
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label className="block text-xs font-semibold text-[#4B5563] mb-1">
                    Prefijo de comanda de cocina
                  </label>
                  <input
                    type="text"
                    value={config.admin.kitchenPrefix}
                    onChange={(e) =>
                      onUpdateConfig((prev) => ({
                        ...prev,
                        admin: { ...prev.admin, kitchenPrefix: e.target.value.toUpperCase() },
                      }))
                    }
                    className="w-full px-3 py-2 text-sm font-mono border border-[#D1D5DB] rounded-lg"
                  />
                </div>
                <div>
                  <label htmlFor="admin-comanda-seq" className="block text-xs font-semibold text-[#4B5563] mb-1">
                    Próximo secuencial de comanda ({config.admin.kitchenPrefix || 'CMD'}-
                    {Math.max(1, state.nextComandaSeq ?? state.nextFolio)})
                  </label>
                  <div className="flex items-center gap-2">
                    <input
                      id="admin-comanda-seq"
                      type="number"
                      min={1}
                      max={999999999}
                      value={comandaSeqDraft}
                      onChange={(e) => setComandaSeqDraft(e.target.value)}
                      className="w-full px-3 py-2 text-sm font-mono font-bold border border-[#D1D5DB] rounded-lg"
                    />
                    <button
                      type="button"
                      onClick={() => {
                        const nextNum = Math.max(1, Math.floor(Number(comandaSeqDraft) || 1));
                        const stamp = `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
                        setComandaSeqDraft(String(nextNum));
                        onUpdateConfig(
                          (prev) => ({
                            ...prev,
                            admin: {
                              ...prev.admin,
                              nextComandaSeq: nextNum,
                              comandaSeqUpdatedAt: stamp,
                            },
                          }),
                          `Próxima comanda actualizada a ${config.admin.kitchenPrefix || 'CMD'}-${nextNum}.`
                        );
                      }}
                      className="shrink-0 px-3.5 py-2 text-xs font-bold text-white bg-[#F26B21] hover:bg-[#EA580C] rounded-lg cursor-pointer"
                    >
                      Guardar
                    </button>
                  </div>
                </div>
                <div>
                  <label className="block text-xs font-semibold text-[#4B5563] mb-1">
                    Alerta global de stock mínimo
                  </label>
                  <input
                    type="number"
                    min="1"
                    value={config.admin.globalMinStockAlert}
                    onChange={(e) =>
                      onUpdateConfig((prev) => ({
                        ...prev,
                        admin: {
                          ...prev.admin,
                          globalMinStockAlert: Number(e.target.value) || 5,
                        },
                      }))
                    }
                    className="w-full px-3 py-2 text-sm font-mono border border-[#D1D5DB] rounded-lg"
                  />
                </div>
              </div>
              <label className="flex items-center justify-between p-4 bg-[#F9FAFB] border border-[#E5E7EB] rounded-xl cursor-pointer">
                <div>
                  <span className="block text-sm font-bold text-[#18181B]">
                    Envío automático al SRI al confirmar pago
                  </span>
                  <span className="text-xs text-[#6B7280]">
                    Genera clave de acceso de 49 dígitos y autoriza comprobante en el acto.
                  </span>
                </div>
                <input
                  type="checkbox"
                  checked={config.admin.autoSendSri}
                  onChange={(e) =>
                    onUpdateConfig((prev) => ({
                      ...prev,
                      admin: { ...prev.admin, autoSendSri: e.target.checked },
                    }))
                  }
                />
              </label>

              {/* Correo Personal SMTP para envío RIDE/XML */}
              <div className="pt-4 border-t border-[#E5E7EB] space-y-4">
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-2">
                    <Mail className="w-4 h-4 text-[#F26B21]" aria-hidden="true" />
                    <div>
                      <h3 className="text-sm font-bold text-[#18181B]">
                        Correo electrónico SMTP (Envío de RIDE y XML)
                      </h3>
                      <p className="text-xs text-[#6B7280]">
                        Configura el servidor saliente para enviar comprobantes autorizados al cliente.
                      </p>
                    </div>
                  </div>
                  <input
                    aria-label="Activar envío de correo SMTP"
                    type="checkbox"
                    checked={Boolean(config.admin.smtp?.enabled)}
                    onChange={(e) =>
                      onUpdateConfig(
                        (prev) => ({
                          ...prev,
                          admin: {
                            ...prev.admin,
                            smtp: {
                              host: prev.admin.smtp?.host ?? 'smtp.gmail.com',
                              port: prev.admin.smtp?.port ?? 587,
                              secure: prev.admin.smtp?.secure ?? false,
                              user: prev.admin.smtp?.user ?? prev.company.email,
                              passwordSet: prev.admin.smtp?.passwordSet ?? false,
                              fromName: prev.admin.smtp?.fromName ?? prev.company.commercialName,
                              fromEmail: prev.admin.smtp?.fromEmail ?? prev.company.email,
                              enabled: e.target.checked,
                            },
                          },
                        }),
                        e.target.checked ? 'Envío SMTP activado.' : 'Envío SMTP desactivado.'
                      )
                    }
                  />
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div>
                    <label className="block text-xs font-semibold text-[#4B5563] mb-1">
                      Servidor SMTP
                    </label>
                    <input
                      type="text"
                      value={config.admin.smtp?.host ?? ''}
                      onChange={(e) =>
                        onUpdateConfig((prev) => ({
                          ...prev,
                          admin: {
                            ...prev.admin,
                            smtp: { ...prev.admin.smtp!, host: e.target.value },
                          },
                        }))
                      }
                      placeholder="smtp.gmail.com"
                      className="w-full px-3 py-2 text-sm font-mono border border-[#D1D5DB] rounded-lg"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-semibold text-[#4B5563] mb-1">
                      Puerto SMTP
                    </label>
                    <input
                      type="number"
                      value={config.admin.smtp?.port ?? 587}
                      onChange={(e) =>
                        onUpdateConfig((prev) => ({
                          ...prev,
                          admin: {
                            ...prev.admin,
                            smtp: {
                              ...prev.admin.smtp!,
                              port: Number(e.target.value) || 587,
                            },
                          },
                        }))
                      }
                      className="w-full px-3 py-2 text-sm font-mono border border-[#D1D5DB] rounded-lg"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-semibold text-[#4B5563] mb-1">
                      Usuario / Correo remitente
                    </label>
                    <input
                      type="email"
                      value={config.admin.smtp?.fromEmail ?? ''}
                      onChange={(e) =>
                        onUpdateConfig((prev) => ({
                          ...prev,
                          admin: {
                            ...prev.admin,
                            smtp: {
                              ...prev.admin.smtp!,
                              fromEmail: e.target.value,
                              user: e.target.value,
                            },
                          },
                        }))
                      }
                      className="w-full px-3 py-2 text-sm border border-[#D1D5DB] rounded-lg"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-semibold text-[#4B5563] mb-1">
                      Nombre remitente
                    </label>
                    <input
                      type="text"
                      value={config.admin.smtp?.fromName ?? ''}
                      onChange={(e) =>
                        onUpdateConfig((prev) => ({
                          ...prev,
                          admin: {
                            ...prev.admin,
                            smtp: { ...prev.admin.smtp!, fromName: e.target.value },
                          },
                        }))
                      }
                      className="w-full px-3 py-2 text-sm border border-[#D1D5DB] rounded-lg"
                    />
                  </div>
                </div>
              </div>
            </div>
          )}

          {/* 10. BASE DE DATOS (SQLITE3) */}
          {activeTab === 'config_sqlite' && (
            <div className="space-y-5">
              <div>
                <h2 className="text-lg font-bold text-[#18181B]">Base de Datos (SQLite3)</h2>
                <p className="text-xs text-[#6B7280]">
                  Inspecciona las tablas locales, exporta tu base completa en formato compatible con SQLite3 (.sql) o restaura un respaldo JSON.
                </p>
              </div>

              <div className="grid grid-cols-1 min-[380px]:grid-cols-2 sm:grid-cols-3 gap-3">
                {tableStats.map((t) => (
                  <div
                    key={t.name}
                    className="bg-[#F9FAFB] border border-[#E5E7EB] rounded-xl p-3.5 flex items-center justify-between"
                  >
                    <div>
                      <p className="font-mono text-xs font-bold text-[#18181B]">{t.name}</p>
                      <p className="text-[11px] text-[#6B7280]">{t.label}</p>
                    </div>
                    <span className="font-mono text-base font-bold text-[#F26B21] tabular-nums">
                      {t.rows}
                    </span>
                  </div>
                ))}
              </div>

              <div className="flex flex-wrap items-center gap-3 pt-1">
                <button
                  type="button"
                  onClick={handleDownloadSqlite}
                  className="inline-flex items-center gap-2 px-4 py-2.5 text-xs font-bold text-white bg-[#F26B21] hover:bg-[#EA580C] rounded-xl cursor-pointer"
                >
                  <Download className="w-4 h-4" />
                  <span>Exportar SQLite3 (.sql)</span>
                </button>

                <button
                  type="button"
                  onClick={handleDownloadJson}
                  className="inline-flex items-center gap-2 px-4 py-2.5 text-xs font-semibold text-[#18181B] bg-white border border-[#D1D5DB] hover:bg-[#F3F4F6] rounded-xl cursor-pointer"
                >
                  <Download className="w-4 h-4" />
                  <span>Respaldo JSON</span>
                </button>

                <label className="inline-flex items-center gap-2 px-4 py-2.5 text-xs font-semibold text-[#18181B] bg-white border border-[#D1D5DB] hover:bg-[#F3F4F6] rounded-xl cursor-pointer">
                  <Upload className="w-4 h-4" />
                  <span>Importar JSON</span>
                  <input
                    type="file"
                    accept="application/json,.json"
                    onChange={handleImportJsonFile}
                    className="hidden"
                  />
                </label>
              </div>

              {/* Limpieza total del sistema */}
              <div className="rounded-2xl border border-[#FECACA] bg-[#FEF2F2]/60 p-4 space-y-3">
                <div>
                  <h3 className="text-sm font-bold text-[#991B1B]">
                    Limpiar datos del sistema
                  </h3>
                  <p className="text-xs text-[#7F1D1D] mt-0.5">
                    Elimina datos de prueba o movimientos anteriores y reinicia los secuenciales a 1. Tu configuración de empresa, RUC, logo, firma electrónica (.p12) y usuarios se conservan.
                  </p>
                </div>

                {!onResetDatabase ? (
                  <p className="text-xs font-semibold text-[#6B7280]">
                    Solo un usuario con rol Administrador puede limpiar la base de datos.
                  </p>
                ) : confirmResetScope ? (
                  <div className="bg-white border border-[#FCA5A5] rounded-xl p-3.5 space-y-3">
                    <p className="text-xs font-semibold text-[#991B1B]">
                      {confirmResetScope === 'all'
                        ? '¿Confirmas dejar TODO el sistema en blanco? Se borrarán ventas, notas de crédito, caja/turnos, compras, kardex, horno, promociones, proveedores, clientes (excepto Consumidor Final) y productos.'
                        : '¿Confirmas borrar ventas, notas de crédito, caja/turnos, compras, kardex y horno? Tus productos, clientes y proveedores se conservarán.'}
                    </p>
                    <div className="flex flex-wrap items-center gap-2">
                      <button
                        type="button"
                        disabled={resetBusy}
                        onClick={async () => {
                          const targetScope = confirmResetScope;
                          setResetBusy(true);
                          try {
                            await onResetDatabase(targetScope);
                            setConfirmResetScope(null);
                            setDbMessage(
                              targetScope === 'all'
                                ? 'Sistema limpiado por completo. Listo para operar desde cero.'
                                : 'Movimientos, ventas, caja, compras y kardex eliminados.'
                            );
                          } finally {
                            setResetBusy(false);
                          }
                        }}
                        className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-bold text-white bg-[#B91C1C] hover:bg-[#991B1B] disabled:opacity-60 rounded-xl cursor-pointer"
                      >
                        <RotateCcw className="w-4 h-4" />
                        <span>{resetBusy ? 'Limpiando...' : 'Sí, confirmar limpieza'}</span>
                      </button>
                      <button
                        type="button"
                        disabled={resetBusy}
                        onClick={() => setConfirmResetScope(null)}
                        className="px-4 py-2 text-xs font-semibold text-[#4B5563] bg-[#F3F4F6] hover:bg-[#E5E7EB] rounded-xl cursor-pointer"
                      >
                        Cancelar
                      </button>
                    </div>
                  </div>
                ) : (
                  <div className="flex flex-wrap items-center gap-2.5">
                    <button
                      type="button"
                      onClick={() => setConfirmResetScope('all')}
                      className="inline-flex items-center gap-1.5 px-4 py-2.5 text-xs font-bold text-white bg-[#B91C1C] hover:bg-[#991B1B] rounded-xl cursor-pointer"
                    >
                      <RotateCcw className="w-4 h-4" />
                      <span>Limpiar todo el sistema</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => setConfirmResetScope('operations')}
                      className="inline-flex items-center gap-1.5 px-4 py-2.5 text-xs font-semibold text-[#991B1B] bg-white border border-[#FCA5A5] hover:bg-[#FEE2E2] rounded-xl cursor-pointer"
                    >
                      <RotateCcw className="w-4 h-4" />
                      <span>Solo limpiar ventas, caja y kardex</span>
                    </button>
                  </div>
                )}
              </div>

              {dbMessage && (
                <p role="status" className="text-xs font-semibold text-[#15803D]">
                  {dbMessage}
                </p>
              )}
            </div>
          )}
        </section>
      </div>
    </main>
  );
}
