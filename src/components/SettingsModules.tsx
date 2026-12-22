import {
  Building2,
  CheckCircle2,
  CreditCard,
  Database,
  Download,
  KeyRound,
  FileKey2,
  Pencil,
  Percent,
  Plus,
  Printer,
  RotateCcw,
  Save,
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

function SectionSaveFooter({
  label,
  savedMessage,
  dirty = false,
}: {
  label: string;
  savedMessage: string | null;
  dirty?: boolean;
}) {
  return (
    <div className="pt-4 border-t border-[#E5E7EB] flex flex-wrap items-center justify-between gap-3">
      <div className="min-h-[24px] flex items-center">
        {savedMessage ? (
          <span
            role="status"
            className="inline-flex items-center gap-1.5 text-xs font-bold text-[#15803D] bg-[#F0FDF4] border border-[#BBF7D0] px-3 py-1 rounded-lg"
          >
            <CheckCircle2 className="w-3.5 h-3.5 shrink-0" />
            {savedMessage}
          </span>
        ) : dirty ? (
          <span className="text-xs font-semibold text-[#B45309]">
            Hay cambios pendientes por guardar.
          </span>
        ) : null}
      </div>
      <button
        type="submit"
        className="inline-flex items-center gap-2 px-5 py-2.5 text-xs font-bold text-white bg-[#F26B21] hover:bg-[#EA580C] rounded-xl cursor-pointer shadow-xs"
      >
        <Save className="w-4 h-4" />
        <span>{label}</span>
      </button>
    </div>
  );
}

function TaxesConfigPanel({
  config,
  onUpdateConfig,
}: {
  config: SystemConfig;
  onUpdateConfig: SettingsModulesProps['onUpdateConfig'];
}) {
  const savedPricesIncludeTax = config.admin.pricesIncludeTax !== false;
  const savedDefaultTaxId = config.taxes.find((t) => t.isDefault)?.id ?? config.taxes[0]?.id ?? '';

  const [pricesIncludeTax, setPricesIncludeTax] = useState(savedPricesIncludeTax);
  const [defaultTaxId, setDefaultTaxId] = useState(savedDefaultTaxId);
  const [savedMsg, setSavedMsg] = useState<string | null>(null);

  useEffect(() => {
    setPricesIncludeTax(savedPricesIncludeTax);
  }, [savedPricesIncludeTax]);

  useEffect(() => {
    setDefaultTaxId(savedDefaultTaxId);
  }, [savedDefaultTaxId]);

  const dirty =
    pricesIncludeTax !== savedPricesIncludeTax || defaultTaxId !== savedDefaultTaxId;

  const handleSave = (e: React.FormEvent) => {
    e.preventDefault();
    const chosenTax = config.taxes.find((t) => t.id === defaultTaxId);
    onUpdateConfig(
      (prev) => ({
        ...prev,
        admin: { ...prev.admin, pricesIncludeTax },
        taxes: prev.taxes.map((t) => ({
          ...t,
          isDefault: t.id === defaultTaxId,
        })),
      }),
      chosenTax
        ? `Impuestos guardados (tarifa por defecto: ${chosenTax.name}).`
        : 'Configuración de impuestos guardada.'
    );
    setSavedMsg('Configuración de impuestos guardada.');
    setTimeout(() => setSavedMsg(null), 3500);
  };

  return (
    <form onSubmit={handleSave} className="space-y-4">
      <div>
        <h2 className="text-lg font-bold text-[#18181B]">Impuestos (IVA SRI)</h2>
        <p className="text-xs text-[#6B7280]">
          Configura las tarifas vigentes de IVA y si los precios del menú ya incluyen impuesto.
        </p>
      </div>

      <label className="flex items-center justify-between gap-4 p-4 bg-[#F9FAFB] border border-[#E5E7EB] rounded-xl cursor-pointer">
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
          checked={pricesIncludeTax}
          onChange={(e) => {
            setPricesIncludeTax(e.target.checked);
            setSavedMsg(null);
          }}
        />
      </label>

      <div className="divide-y divide-[#F3F4F6] border border-[#E5E7EB] rounded-xl overflow-hidden">
        {config.taxes.map((tax) => {
          const isSelected = tax.id === defaultTaxId;
          return (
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
                onClick={() => {
                  setDefaultTaxId(tax.id);
                  setSavedMsg(null);
                }}
                className={`px-3 py-1.5 text-xs font-semibold rounded-lg cursor-pointer ${
                  isSelected
                    ? 'bg-[#FFF3EC] text-[#C2410C] border border-[#F26B21]'
                    : 'bg-[#F3F4F6] text-[#4B5563]'
                }`}
              >
                {isSelected ? 'Predeterminado' : 'Usar por defecto'}
              </button>
            </div>
          );
        })}
      </div>

      <SectionSaveFooter
        label="Guardar Configuración de Impuestos"
        savedMessage={savedMsg}
        dirty={dirty}
      />
    </form>
  );
}

function CashConfigPanel({
  config,
  onUpdateConfig,
}: {
  config: SystemConfig;
  onUpdateConfig: SettingsModulesProps['onUpdateConfig'];
}) {
  const [form, setForm] = useState(() => ({ ...config.register }));
  const [savedMsg, setSavedMsg] = useState<string | null>(null);

  useEffect(() => {
    setForm({ ...config.register });
  }, [config.register]);

  const formReminderEnabled = form.cashReminderEnabled !== false;
  const savedReminderEnabled = config.register.cashReminderEnabled !== false;
  const formReminderHour = form.cashReminderHour || '21:00';
  const savedReminderHour = config.register.cashReminderHour || '21:00';

  const dirty =
    form.registerName !== config.register.registerName ||
    form.defaultOpeningFloat !== config.register.defaultOpeningFloat ||
    form.allowNegativeStock !== config.register.allowNegativeStock ||
    form.autoPrintReceipt !== config.register.autoPrintReceipt ||
    formReminderEnabled !== savedReminderEnabled ||
    formReminderHour !== savedReminderHour;

  const handleSave = (e: React.FormEvent) => {
    e.preventDefault();
    const cleanedName = form.registerName.trim() || 'CAJA 1';
    const cleanedFloat = Math.max(0, Number(form.defaultOpeningFloat) || 0);
    onUpdateConfig(
      (prev) => ({
        ...prev,
        register: {
          ...prev.register,
          registerName: cleanedName,
          defaultOpeningFloat: cleanedFloat,
          allowNegativeStock: form.allowNegativeStock,
          autoPrintReceipt: form.autoPrintReceipt,
          cashReminderEnabled: formReminderEnabled,
          cashReminderHour: formReminderHour,
        },
      }),
      'Configuración de caja guardada.'
    );
    setSavedMsg('Configuración de caja guardada.');
    setTimeout(() => setSavedMsg(null), 3500);
  };

  return (
    <form onSubmit={handleSave} className="space-y-4">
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
            value={form.registerName}
            onChange={(e) => {
              setForm((prev) => ({ ...prev, registerName: e.target.value }));
              setSavedMsg(null);
            }}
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
            min="0"
            value={form.defaultOpeningFloat}
            onChange={(e) => {
              setForm((prev) => ({
                ...prev,
                defaultOpeningFloat: Number(e.target.value) || 0,
              }));
              setSavedMsg(null);
            }}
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
            checked={form.allowNegativeStock}
            onChange={(e) => {
              setForm((prev) => ({ ...prev, allowNegativeStock: e.target.checked }));
              setSavedMsg(null);
            }}
          />
        </label>
        <label className="flex items-center justify-between p-3.5 bg-[#F9FAFB] border border-[#E5E7EB] rounded-xl cursor-pointer">
          <span className="text-xs font-semibold text-[#18181B]">
            Abrir comprobante automáticamente después de cobrar
          </span>
          <input
            type="checkbox"
            checked={form.autoPrintReceipt}
            onChange={(e) => {
              setForm((prev) => ({ ...prev, autoPrintReceipt: e.target.checked }));
              setSavedMsg(null);
            }}
          />
        </label>

        <div className="p-3.5 bg-[#F9FAFB] border border-[#E5E7EB] rounded-xl flex flex-wrap items-center justify-between gap-3">
          <label className="flex items-center gap-2.5 text-xs font-semibold text-[#18181B] cursor-pointer">
            <input
              type="checkbox"
              checked={formReminderEnabled}
              onChange={(e) => {
                setForm((prev) => ({
                  ...prev,
                  cashReminderEnabled: e.target.checked,
                }));
                setSavedMsg(null);
              }}
            />
            <span>Recordatorio automático para cerrar caja al final del día</span>
          </label>
          <div className="flex items-center gap-2">
            <label htmlFor="rcfg-reminder-hour" className="text-xs text-[#6B7280] font-medium">
              Hora aviso:
            </label>
            <input
              id="rcfg-reminder-hour"
              type="time"
              disabled={!formReminderEnabled}
              value={formReminderHour}
              onChange={(e) => {
                setForm((prev) => ({ ...prev, cashReminderHour: e.target.value }));
                setSavedMsg(null);
              }}
              className="px-2.5 py-1 text-xs font-mono font-bold bg-white border border-[#D1D5DB] rounded-lg disabled:opacity-50"
            />
          </div>
        </div>
      </div>

      <SectionSaveFooter
        label="Guardar Configuración de Caja"
        savedMessage={savedMsg}
        dirty={dirty}
      />
    </form>
  );
}

function PaymentsConfigPanel({
  config,
  onUpdateConfig,
}: {
  config: SystemConfig;
  onUpdateConfig: SettingsModulesProps['onUpdateConfig'];
}) {
  const [methods, setMethods] = useState(() => config.paymentMethods.map((m) => ({ ...m })));
  const [savedMsg, setSavedMsg] = useState<string | null>(null);

  useEffect(() => {
    setMethods(config.paymentMethods.map((m) => ({ ...m })));
  }, [config.paymentMethods]);

  const dirty = methods.some((m, i) => config.paymentMethods[i]?.active !== m.active);

  const handleSave = (e: React.FormEvent) => {
    e.preventDefault();
    onUpdateConfig(
      (prev) => ({
        ...prev,
        paymentMethods: methods.map((m) => ({ ...m })),
      }),
      'Formas de pago guardadas.'
    );
    setSavedMsg('Formas de pago guardadas.');
    setTimeout(() => setSavedMsg(null), 3500);
  };

  return (
    <form onSubmit={handleSave} className="space-y-4">
      <div>
        <h2 className="text-lg font-bold text-[#18181B]">Formas de pago (Códigos SRI)</h2>
        <p className="text-xs text-[#6B7280]">
          Activa o desactiva los métodos disponibles en la pantalla de cobro.
        </p>
      </div>
      <div className="divide-y divide-[#F3F4F6] border border-[#E5E7EB] rounded-xl overflow-hidden">
        {methods.map((pm) => (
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
              onClick={() => {
                setMethods((prev) =>
                  prev.map((x) => (x.id === pm.id ? { ...x, active: !x.active } : x))
                );
                setSavedMsg(null);
              }}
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

      <SectionSaveFooter
        label="Guardar Formas de Pago"
        savedMessage={savedMsg}
        dirty={dirty}
      />
    </form>
  );
}

function PrintConfigPanel({
  config,
  onUpdateConfig,
}: {
  config: SystemConfig;
  onUpdateConfig: SettingsModulesProps['onUpdateConfig'];
}) {
  const [form, setForm] = useState(() => ({ ...config.printFormat }));
  const [savedMsg, setSavedMsg] = useState<string | null>(null);

  useEffect(() => {
    setForm({ ...config.printFormat });
  }, [config.printFormat]);

  const dirty =
    form.paperSize !== config.printFormat.paperSize ||
    form.headerNote !== config.printFormat.headerNote ||
    form.footerNote !== config.printFormat.footerNote ||
    form.showSriAccessKey !== config.printFormat.showSriAccessKey;

  const handleSave = (e: React.FormEvent) => {
    e.preventDefault();
    onUpdateConfig(
      (prev) => ({
        ...prev,
        printFormat: { ...form },
      }),
      'Formato de impresión guardado.'
    );
    setSavedMsg('Formato de impresión guardado.');
    setTimeout(() => setSavedMsg(null), 3500);
  };

  return (
    <form onSubmit={handleSave} className="space-y-4">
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
              value={form.paperSize}
              onChange={(val) => {
                setForm((prev) => ({
                  ...prev,
                  paperSize: val as SystemConfig['printFormat']['paperSize'],
                }));
                setSavedMsg(null);
              }}
              options={[
                { value: '80mm', label: 'Impresora Térmica 80 mm', badge: '80mm' },
                { value: '58mm', label: 'Impresora Térmica 58 mm', badge: '58mm' },
                { value: 'A4', label: 'Factura Completa A4 (RIDE)', badge: 'A4' },
              ]}
            />
          </div>
          <div>
            <label htmlFor="cfg-print-header" className="block text-xs font-semibold text-[#4B5563] mb-1">
              Mensaje de encabezado
            </label>
            <input
              id="cfg-print-header"
              type="text"
              value={form.headerNote}
              onChange={(e) => {
                setForm((prev) => ({ ...prev, headerNote: e.target.value }));
                setSavedMsg(null);
              }}
              className="w-full px-3 py-2 text-sm border border-[#D1D5DB] rounded-lg"
            />
          </div>
          <div>
            <label htmlFor="cfg-print-footer" className="block text-xs font-semibold text-[#4B5563] mb-1">
              Mensaje de pie de ticket
            </label>
            <input
              id="cfg-print-footer"
              type="text"
              value={form.footerNote}
              onChange={(e) => {
                setForm((prev) => ({ ...prev, footerNote: e.target.value }));
                setSavedMsg(null);
              }}
              className="w-full px-3 py-2 text-sm border border-[#D1D5DB] rounded-lg"
            />
          </div>
          <label className="flex items-center gap-2 text-xs font-semibold text-[#374151] cursor-pointer">
            <input
              type="checkbox"
              checked={form.showSriAccessKey}
              onChange={(e) => {
                setForm((prev) => ({ ...prev, showSriAccessKey: e.target.checked }));
                setSavedMsg(null);
              }}
            />
            <span>Incluir clave de acceso SRI (49 dígitos)</span>
          </label>
        </div>

        {/* Live Ticket Preview */}
        <div className="md:col-span-5 bg-[#F9FAFB] border border-[#E5E7EB] rounded-xl p-4 flex flex-col items-center">
          <span className="text-[11px] font-semibold text-[#6B7280] mb-2">
            Vista previa ({form.paperSize})
          </span>
          <div className="w-full max-w-[260px] bg-white border border-dashed border-[#D1D5DB] rounded-lg p-4 font-mono text-[11px] text-[#18181B] space-y-2 shadow-2xs">
            <div className="text-center border-b border-dashed border-[#D1D5DB] pb-2">
              <p className="font-bold text-xs">{config.company.commercialName}</p>
              <p className="text-[10px] text-[#6B7280]">RUC {config.company.ruc}</p>
              <p className="text-[10px] text-[#6B7280]">{form.headerNote}</p>
            </div>
            <div className="flex justify-between">
              <span>1x Pollo Entero</span>
              <span>$16.50</span>
            </div>
            <div className="flex justify-between font-bold border-t border-dashed border-[#D1D5DB] pt-1.5">
              <span>TOTAL</span>
              <span>$16.50</span>
            </div>
            {form.showSriAccessKey && (
              <p className="text-[9px] text-[#6B7280] break-all">
                CLAVE SRI: 1612202601179248563100120010010000010051234567814
              </p>
            )}
            <p className="text-center text-[10px] text-[#6B7280] pt-1">
              {form.footerNote}
            </p>
          </div>
        </div>
      </div>

      <SectionSaveFooter
        label="Guardar Formato de Impresión"
        savedMessage={savedMsg}
        dirty={dirty}
      />
    </form>
  );
}

function AdminConfigPanel({
  config,
  currentComandaSeq,
  onUpdateConfig,
}: {
  config: SystemConfig;
  currentComandaSeq: number;
  onUpdateConfig: SettingsModulesProps['onUpdateConfig'];
}) {
  const [kitchenPrefix, setKitchenPrefix] = useState(config.admin.kitchenPrefix);
  const [comandaSeqDraft, setComandaSeqDraft] = useState(() => String(Math.max(1, currentComandaSeq)));
  const [globalMinStockAlert, setGlobalMinStockAlert] = useState(config.admin.globalMinStockAlert);
  const [autoSendSri, setAutoSendSri] = useState(config.admin.autoSendSri);
  const [savedMsg, setSavedMsg] = useState<string | null>(null);

  useEffect(() => {
    setKitchenPrefix(config.admin.kitchenPrefix);
    setGlobalMinStockAlert(config.admin.globalMinStockAlert);
    setAutoSendSri(config.admin.autoSendSri);
  }, [config.admin.kitchenPrefix, config.admin.globalMinStockAlert, config.admin.autoSendSri]);

  useEffect(() => {
    setComandaSeqDraft(String(Math.max(1, currentComandaSeq)));
  }, [currentComandaSeq]);

  const parsedSeq = Math.max(1, Math.floor(Number(comandaSeqDraft) || 1));
  const seqDirty = parsedSeq !== Math.max(1, currentComandaSeq);
  const dirty =
    kitchenPrefix !== config.admin.kitchenPrefix ||
    globalMinStockAlert !== config.admin.globalMinStockAlert ||
    autoSendSri !== config.admin.autoSendSri ||
    seqDirty;

  const handleSave = (e: React.FormEvent) => {
    e.preventDefault();
    const cleanPrefix = (kitchenPrefix.trim() || 'CMD').toUpperCase();
    const cleanMinStock = Math.max(1, Math.floor(Number(globalMinStockAlert) || 5));
    const stamp = `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;

    setKitchenPrefix(cleanPrefix);
    setGlobalMinStockAlert(cleanMinStock);
    setComandaSeqDraft(String(parsedSeq));

    onUpdateConfig(
      (prev) => ({
        ...prev,
        admin: {
          ...prev.admin,
          kitchenPrefix: cleanPrefix,
          globalMinStockAlert: cleanMinStock,
          autoSendSri,
          ...(seqDirty ? { nextComandaSeq: parsedSeq, comandaSeqUpdatedAt: stamp } : {}),
        },
      }),
      'Configuración de administración guardada.'
    );
    setSavedMsg('Configuración de administración guardada.');
    setTimeout(() => setSavedMsg(null), 3500);
  };

  return (
    <form onSubmit={handleSave} className="space-y-4">
      <div>
        <h2 className="text-lg font-bold text-[#18181B]">Administración general</h2>
        <p className="text-xs text-[#6B7280]">
          Reglas operativas para cocina, alertas de inventario y facturación electrónica.
        </p>
      </div>
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
        <div>
          <label htmlFor="admin-kitchen-prefix" className="block text-xs font-semibold text-[#4B5563] mb-1">
            Prefijo de comanda de cocina
          </label>
          <input
            id="admin-kitchen-prefix"
            type="text"
            value={kitchenPrefix}
            onChange={(e) => {
              setKitchenPrefix(e.target.value.toUpperCase());
              setSavedMsg(null);
            }}
            className="w-full px-3 py-2 text-sm font-mono border border-[#D1D5DB] rounded-lg"
          />
        </div>
        <div>
          <label htmlFor="admin-comanda-seq" className="block text-xs font-semibold text-[#4B5563] mb-1">
            Próximo secuencial de comanda ({kitchenPrefix || 'CMD'}-
            {Math.max(1, currentComandaSeq)})
          </label>
          <div className="flex items-center gap-2">
            <input
              id="admin-comanda-seq"
              type="number"
              min={1}
              max={999999999}
              value={comandaSeqDraft}
              onChange={(e) => {
                setComandaSeqDraft(e.target.value);
                setSavedMsg(null);
              }}
              className="w-full px-3 py-2 text-sm font-mono font-bold border border-[#D1D5DB] rounded-lg"
            />
            <button
              type="button"
              onClick={() => {
                const stamp = `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
                setComandaSeqDraft(String(parsedSeq));
                onUpdateConfig(
                  (prev) => ({
                    ...prev,
                    admin: {
                      ...prev.admin,
                      nextComandaSeq: parsedSeq,
                      comandaSeqUpdatedAt: stamp,
                    },
                  }),
                  `Próxima comanda actualizada a ${kitchenPrefix || 'CMD'}-${parsedSeq}.`
                );
                setSavedMsg(`Secuencial de comanda actualizado a ${kitchenPrefix || 'CMD'}-${parsedSeq}.`);
                setTimeout(() => setSavedMsg(null), 3500);
              }}
              className="shrink-0 px-3.5 py-2 text-xs font-bold text-[#374151] bg-[#F3F4F6] hover:bg-[#E5E7EB] border border-[#D1D5DB] rounded-lg cursor-pointer"
            >
              Aplicar
            </button>
          </div>
        </div>
        <div>
          <label htmlFor="admin-min-stock" className="block text-xs font-semibold text-[#4B5563] mb-1">
            Alerta global de stock mínimo
          </label>
          <input
            id="admin-min-stock"
            type="number"
            min="1"
            value={globalMinStockAlert}
            onChange={(e) => {
              setGlobalMinStockAlert(Number(e.target.value) || 5);
              setSavedMsg(null);
            }}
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
          checked={autoSendSri}
          onChange={(e) => {
            setAutoSendSri(e.target.checked);
            setSavedMsg(null);
          }}
        />
      </label>

      <SectionSaveFooter
        label="Guardar Administración"
        savedMessage={savedMsg}
        dirty={dirty}
      />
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
            <TaxesConfigPanel config={config} onUpdateConfig={onUpdateConfig} />
          )}

          {/* 5. CAJA */}
          {activeTab === 'config_caja' && (
            <CashConfigPanel config={config} onUpdateConfig={onUpdateConfig} />
          )}

          {/* 6. FORMAS DE PAGO */}
          {activeTab === 'config_pagos' && (
            <PaymentsConfigPanel config={config} onUpdateConfig={onUpdateConfig} />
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
            <PrintConfigPanel config={config} onUpdateConfig={onUpdateConfig} />
          )}

          {/* 9. ADMINISTRACIÓN */}
          {activeTab === 'config_admin' && (
            <AdminConfigPanel
              config={config}
              currentComandaSeq={state.nextComandaSeq ?? state.nextFolio}
              onUpdateConfig={onUpdateConfig}
            />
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
