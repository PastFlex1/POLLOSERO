import {
  Building2,
  CreditCard,
  Database,
  Download,
  FileKey2,
  Percent,
  Plus,
  Printer,
  RotateCcw,
  Save,
  Settings2,
  ShieldCheck,
  Store,
  Upload,
  Users,
} from 'lucide-react';
import { useState } from 'react';
import {
  ActiveTab,
  AppUser,
  EmissionPoint,
  PosState,
  SystemConfig,
} from '../types/pos';
import { generateSqliteDump } from '../utils/posLogic';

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
  onResetDatabase: () => void;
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

export function SettingsModules({
  activeTab,
  state,
  onSelectTab,
  onUpdateConfig,
  onImportBackup,
  onResetDatabase,
}: SettingsModulesProps) {
  const { config } = state;

  // Local form states for adding emission point / user / import errors
  const [newEst, setNewEst] = useState('001');
  const [newPto, setNewPto] = useState('003');
  const [newEpDesc, setNewEpDesc] = useState('');

  const [newUserName, setNewUserName] = useState('');
  const [newUserHandle, setNewUserHandle] = useState('');
  const [newUserEmail, setNewUserEmail] = useState('');
  const [newUserRole, setNewUserRole] = useState<AppUser['role']>('Cajero');

  const [sigPassInput, setSigPassInput] = useState('');
  const [dbMessage, setDbMessage] = useState('');
  const [confirmReset, setConfirmReset] = useState(false);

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

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        {/* Left Sub-Nav */}
        <aside className="lg:col-span-3 bg-white border border-[#E5E7EB] rounded-2xl p-2.5 space-y-1">
          {CONFIG_NAV.map((item) => {
            const Icon = item.icon;
            const active = activeTab === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => onSelectTab(item.id)}
                className={`w-full text-left px-3 py-2.5 rounded-xl flex items-center gap-2.5 text-xs font-semibold transition-colors cursor-pointer ${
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
        <section className="lg:col-span-9 bg-white border border-[#E5E7EB] rounded-2xl p-6 space-y-5">
          {/* 1. EMPRESA */}
          {activeTab === 'config_empresa' && (
            <div className="space-y-4">
              <div>
                <h2 className="text-lg font-bold text-[#18181B]">Datos de la empresa</h2>
                <p className="text-xs text-[#6B7280]">
                  Se utilizan en el encabezado del POS, facturas electrónicas SRI y comprobantes impresos.
                </p>
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label htmlFor="cfg-ruc" className="block text-xs font-semibold text-[#4B5563] mb-1">
                    RUC
                  </label>
                  <input
                    id="cfg-ruc"
                    type="text"
                    value={config.company.ruc}
                    onChange={(e) =>
                      onUpdateConfig((prev) => ({
                        ...prev,
                        company: { ...prev.company, ruc: e.target.value },
                      }))
                    }
                    className="w-full px-3 py-2 text-sm font-mono bg-white border border-[#D1D5DB] rounded-lg"
                  />
                </div>
                <div>
                  <label htmlFor="cfg-comm" className="block text-xs font-semibold text-[#4B5563] mb-1">
                    Nombre comercial (visible en barra superior)
                  </label>
                  <input
                    id="cfg-comm"
                    type="text"
                    value={config.company.commercialName}
                    onChange={(e) =>
                      onUpdateConfig((prev) => ({
                        ...prev,
                        company: { ...prev.company, commercialName: e.target.value },
                      }))
                    }
                    className="w-full px-3 py-2 text-sm bg-white border border-[#D1D5DB] rounded-lg"
                  />
                </div>
                <div className="sm:col-span-2">
                  <label htmlFor="cfg-legal" className="block text-xs font-semibold text-[#4B5563] mb-1">
                    Razón social
                  </label>
                  <input
                    id="cfg-legal"
                    type="text"
                    value={config.company.legalName}
                    onChange={(e) =>
                      onUpdateConfig((prev) => ({
                        ...prev,
                        company: { ...prev.company, legalName: e.target.value },
                      }))
                    }
                    className="w-full px-3 py-2 text-sm bg-white border border-[#D1D5DB] rounded-lg"
                  />
                </div>
                <div>
                  <label htmlFor="cfg-branch" className="block text-xs font-semibold text-[#4B5563] mb-1">
                    Sucursal / Establecimiento
                  </label>
                  <input
                    id="cfg-branch"
                    type="text"
                    value={config.company.branchName}
                    onChange={(e) =>
                      onUpdateConfig((prev) => ({
                        ...prev,
                        company: { ...prev.company, branchName: e.target.value },
                      }))
                    }
                    className="w-full px-3 py-2 text-sm bg-white border border-[#D1D5DB] rounded-lg"
                  />
                </div>
                <div>
                  <label htmlFor="cfg-regime" className="block text-xs font-semibold text-[#4B5563] mb-1">
                    Régimen tributario SRI
                  </label>
                  <select
                    id="cfg-regime"
                    value={config.company.taxRegime}
                    onChange={(e) =>
                      onUpdateConfig((prev) => ({
                        ...prev,
                        company: {
                          ...prev.company,
                          taxRegime: e.target.value as SystemConfig['company']['taxRegime'],
                        },
                      }))
                    }
                    className="w-full px-3 py-2 text-sm bg-white border border-[#D1D5DB] rounded-lg"
                  >
                    <option value="RIMPE Emprendedor">RIMPE Emprendedor</option>
                    <option value="RIMPE Negocio Popular">RIMPE Negocio Popular</option>
                    <option value="Régimen General">Régimen General</option>
                  </select>
                </div>
                <div className="sm:col-span-2">
                  <label htmlFor="cfg-addr" className="block text-xs font-semibold text-[#4B5563] mb-1">
                    Dirección matriz
                  </label>
                  <input
                    id="cfg-addr"
                    type="text"
                    value={config.company.address}
                    onChange={(e) =>
                      onUpdateConfig((prev) => ({
                        ...prev,
                        company: { ...prev.company, address: e.target.value },
                      }))
                    }
                    className="w-full px-3 py-2 text-sm bg-white border border-[#D1D5DB] rounded-lg"
                  />
                </div>
                <div>
                  <label htmlFor="cfg-phone" className="block text-xs font-semibold text-[#4B5563] mb-1">
                    Teléfono
                  </label>
                  <input
                    id="cfg-phone"
                    type="text"
                    value={config.company.phone}
                    onChange={(e) =>
                      onUpdateConfig((prev) => ({
                        ...prev,
                        company: { ...prev.company, phone: e.target.value },
                      }))
                    }
                    className="w-full px-3 py-2 text-sm bg-white border border-[#D1D5DB] rounded-lg"
                  />
                </div>
                <div>
                  <label htmlFor="cfg-email" className="block text-xs font-semibold text-[#4B5563] mb-1">
                    Correo electrónico
                  </label>
                  <input
                    id="cfg-email"
                    type="email"
                    value={config.company.email}
                    onChange={(e) =>
                      onUpdateConfig((prev) => ({
                        ...prev,
                        company: { ...prev.company, email: e.target.value },
                      }))
                    }
                    className="w-full px-3 py-2 text-sm bg-white border border-[#D1D5DB] rounded-lg"
                  />
                </div>
              </div>
              <label className="inline-flex items-center gap-2 text-xs font-semibold text-[#374151] cursor-pointer">
                <input
                  type="checkbox"
                  checked={config.company.accountingRequired}
                  onChange={(e) =>
                    onUpdateConfig((prev) => ({
                      ...prev,
                      company: { ...prev.company, accountingRequired: e.target.checked },
                    }))
                  }
                />
                <span>Obligado a llevar contabilidad</span>
              </label>
              <div className="pt-2">
                <button
                  type="button"
                  onClick={() => onUpdateConfig((prev) => prev, 'Datos de empresa guardados.')}
                  className="inline-flex items-center gap-2 px-4 py-2 text-xs font-semibold text-white bg-[#F26B21] hover:bg-[#EA580C] rounded-xl cursor-pointer"
                >
                  <Save className="w-4 h-4" />
                  <span>Guardar cambios</span>
                </button>
              </div>
            </div>
          )}

          {/* 2. FIRMA ELECTRÓNICA */}
          {activeTab === 'config_firma' && (
            <div className="space-y-4">
              <div>
                <h2 className="text-lg font-bold text-[#18181B]">Firma electrónica (.p12)</h2>
                <p className="text-xs text-[#6B7280]">
                  Certificado digital para firmar comprobantes electrónicos antes de enviar al SRI.
                </p>
              </div>

              <div className="bg-[#F0FDF4] border border-[#BBF7D0] rounded-xl p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                <div>
                  <p className="text-xs font-bold text-[#15803D]">
                    Certificado {config.signature.status.toUpperCase()} · {config.signature.fileName}
                  </p>
                  <p className="text-xs text-[#374151] mt-0.5">
                    Titular: {config.signature.ownerName} · Vigente hasta: {config.signature.validUntil}
                  </p>
                </div>
                <span className="font-mono text-xs font-bold px-2.5 py-1 rounded-md bg-white text-[#15803D] border border-[#BBF7D0] self-start sm:self-auto">
                  Ambiente: {config.signature.environment.toUpperCase()}
                </span>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label htmlFor="sig-file" className="block text-xs font-semibold text-[#4B5563] mb-1">
                    Cargar nuevo archivo .p12 / .pfx
                  </label>
                  <input
                    id="sig-file"
                    type="file"
                    accept=".p12,.pfx"
                    onChange={(e) => {
                      const f = e.target.files?.[0];
                      if (!f) return;
                      onUpdateConfig(
                        (prev) => ({
                          ...prev,
                          signature: {
                            ...prev.signature,
                            fileName: f.name,
                            status: 'vigente',
                          },
                        }),
                        `Certificado "${f.name}" cargado.`
                      );
                    }}
                    className="w-full text-xs text-[#4B5563] file:mr-3 file:py-2 file:px-3 file:rounded-lg file:border-0 file:text-xs file:font-semibold file:bg-[#FFF3EC] file:text-[#C2410C] cursor-pointer"
                  />
                </div>
                <div>
                  <label htmlFor="sig-env" className="block text-xs font-semibold text-[#4B5563] mb-1">
                    Ambiente SRI
                  </label>
                  <select
                    id="sig-env"
                    value={config.signature.environment}
                    onChange={(e) =>
                      onUpdateConfig(
                        (prev) => ({
                          ...prev,
                          signature: {
                            ...prev.signature,
                            environment: e.target.value as 'pruebas' | 'produccion',
                          },
                        }),
                        'Ambiente SRI actualizado.'
                      )
                    }
                    className="w-full px-3 py-2 text-sm bg-white border border-[#D1D5DB] rounded-lg"
                  >
                    <option value="produccion">Producción (2)</option>
                    <option value="pruebas">Pruebas / Certificación (1)</option>
                  </select>
                </div>
                <div>
                  <label htmlFor="sig-pass" className="block text-xs font-semibold text-[#4B5563] mb-1">
                    Clave de certificado (.p12)
                  </label>
                  <input
                    id="sig-pass"
                    type="password"
                    value={sigPassInput}
                    onChange={(e) => setSigPassInput(e.target.value)}
                    placeholder="••••••••••••"
                    className="w-full px-3 py-2 text-sm bg-white border border-[#D1D5DB] rounded-lg"
                  />
                </div>
                <div>
                  <label htmlFor="sig-exp" className="block text-xs font-semibold text-[#4B5563] mb-1">
                    Fecha de vencimiento
                  </label>
                  <input
                    id="sig-exp"
                    type="date"
                    value={config.signature.validUntil}
                    onChange={(e) =>
                      onUpdateConfig((prev) => ({
                        ...prev,
                        signature: { ...prev.signature, validUntil: e.target.value },
                      }))
                    }
                    className="w-full px-3 py-2 text-sm font-mono bg-white border border-[#D1D5DB] rounded-lg"
                  />
                </div>
              </div>

              <button
                type="button"
                onClick={() => {
                  onUpdateConfig(
                    (prev) => ({
                      ...prev,
                      signature: { ...prev.signature, passwordSet: true, status: 'vigente' },
                    }),
                    'Firma electrónica validada correctamente.'
                  );
                  setSigPassInput('');
                }}
                className="inline-flex items-center gap-2 px-4 py-2 text-xs font-semibold text-white bg-[#F26B21] hover:bg-[#EA580C] rounded-xl cursor-pointer"
              >
                <Save className="w-4 h-4" />
                <span>Guardar y validar certificado</span>
              </button>
            </div>
          )}

          {/* 3. PUNTO DE EMISIÓN */}
          {activeTab === 'config_emision' && (
            <div className="space-y-5">
              <div>
                <h2 className="text-lg font-bold text-[#18181B]">Puntos de emisión SRI</h2>
                <p className="text-xs text-[#6B7280]">
                  Define establecimientos, puntos de emisión y secuenciales automáticos de facturación.
                </p>
              </div>

              <div className="space-y-2.5">
                {config.emissionPoints.map((ep) => (
                  <div
                    key={ep.id}
                    className="border border-[#E5E7EB] rounded-xl p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
                  >
                    <div>
                      <p className="font-mono text-sm font-bold text-[#18181B]">
                        {ep.establishment}-{ep.emissionPoint}{' '}
                        <span className="font-sans font-semibold text-[#4B5563]">
                          · {ep.description}
                        </span>
                      </p>
                      <p className="text-xs text-[#6B7280] font-mono mt-0.5">
                        Próxima Factura: #{String(ep.nextInvoiceSeq).padStart(9, '0')} · Nota Crédito: #
                        {String(ep.nextCreditNoteSeq).padStart(9, '0')}
                      </p>
                    </div>
                    <button
                      type="button"
                      onClick={() =>
                        onUpdateConfig(
                          (prev) => ({
                            ...prev,
                            emissionPoints: prev.emissionPoints.map((x) => ({
                              ...x,
                              active: x.id === ep.id,
                            })),
                            register: { ...prev.register, emissionPointId: ep.id },
                          }),
                          `Punto de emisión ${ep.establishment}-${ep.emissionPoint} activado.`
                        )
                      }
                      className={`px-3 py-1.5 text-xs font-semibold rounded-lg cursor-pointer self-start sm:self-auto ${
                        ep.active
                          ? 'bg-[#DCFCE7] text-[#15803D]'
                          : 'bg-[#F3F4F6] text-[#4B5563] hover:bg-[#E5E7EB]'
                      }`}
                    >
                      {ep.active ? 'Activo en caja' : 'Activar'}
                    </button>
                  </div>
                ))}
              </div>

              <form
                onSubmit={(e) => {
                  e.preventDefault();
                  if (!newEpDesc.trim()) return;
                  const ep: EmissionPoint = {
                    id: `ep-${Date.now()}`,
                    establishment: newEst.padStart(3, '0').slice(0, 3),
                    emissionPoint: newPto.padStart(3, '0').slice(0, 3),
                    description: newEpDesc.trim(),
                    nextInvoiceSeq: 1,
                    nextCreditNoteSeq: 1,
                    active: false,
                  };
                  onUpdateConfig(
                    (prev) => ({ ...prev, emissionPoints: [...prev.emissionPoints, ep] }),
                    `Punto ${ep.establishment}-${ep.emissionPoint} creado.`
                  );
                  setNewEpDesc('');
                }}
                className="pt-4 border-t border-[#F3F4F6] grid grid-cols-1 sm:grid-cols-12 gap-2.5 items-end"
              >
                <div className="sm:col-span-2">
                  <label className="block text-xs font-semibold text-[#4B5563] mb-1">Estab.</label>
                  <input
                    type="text"
                    maxLength={3}
                    value={newEst}
                    onChange={(e) => setNewEst(e.target.value)}
                    className="w-full px-3 py-2 text-sm font-mono border border-[#D1D5DB] rounded-lg"
                  />
                </div>
                <div className="sm:col-span-2">
                  <label className="block text-xs font-semibold text-[#4B5563] mb-1">Pto. Emis.</label>
                  <input
                    type="text"
                    maxLength={3}
                    value={newPto}
                    onChange={(e) => setNewPto(e.target.value)}
                    className="w-full px-3 py-2 text-sm font-mono border border-[#D1D5DB] rounded-lg"
                  />
                </div>
                <div className="sm:col-span-5">
                  <label className="block text-xs font-semibold text-[#4B5563] mb-1">Descripción</label>
                  <input
                    type="text"
                    value={newEpDesc}
                    onChange={(e) => setNewEpDesc(e.target.value)}
                    placeholder="Ej. Caja Terraza"
                    className="w-full px-3 py-2 text-sm border border-[#D1D5DB] rounded-lg"
                  />
                </div>
                <div className="sm:col-span-3">
                  <button
                    type="submit"
                    className="w-full py-2 px-3 text-xs font-semibold text-white bg-[#1C1917] hover:bg-[#292524] rounded-lg cursor-pointer"
                  >
                    + Agregar punto
                  </button>
                </div>
              </form>
            </div>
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
                    Los precios del menú ya incluyen IVA
                  </span>
                  <span className="text-xs text-[#6B7280]">
                    Si se desactiva, el IVA se sumará sobre el subtotal al facturar.
                  </span>
                </div>
                <input
                  type="checkbox"
                  checked={config.admin.pricesIncludeTax}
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
                  return (
                    <div
                      key={u.id}
                      className="px-4 py-3 flex flex-col sm:flex-row sm:items-center justify-between gap-3 bg-white"
                    >
                      <div>
                        <p className="text-sm font-bold text-[#18181B]">
                          {u.name}{' '}
                          <span className="font-mono text-xs font-normal text-[#6B7280]">
                            (@{u.username})
                          </span>
                        </p>
                        <p className="text-xs text-[#6B7280]">
                          Rol: <strong className="text-[#374151]">{u.role}</strong> · {u.email}
                        </p>
                      </div>
                      <div className="flex items-center gap-2">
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
                          className={`px-3 py-1.5 text-xs font-semibold rounded-lg cursor-pointer ${
                            isCurrent
                              ? 'bg-[#FFF3EC] text-[#C2410C] border border-[#F26B21]'
                              : 'bg-[#F3F4F6] text-[#374151]'
                          }`}
                        >
                          {isCurrent ? 'En turno' : 'Usar turno'}
                        </button>
                      </div>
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
                <div className="sm:col-span-4">
                  <label className="block text-xs font-semibold text-[#4B5563] mb-1">Nombre *</label>
                  <input
                    type="text"
                    value={newUserName}
                    onChange={(e) => setNewUserName(e.target.value)}
                    placeholder="Ej. Sofía Delgado"
                    className="w-full px-3 py-2 text-sm border border-[#D1D5DB] rounded-lg"
                  />
                </div>
                <div className="sm:col-span-3">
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
                  <label className="block text-xs font-semibold text-[#4B5563] mb-1">Rol</label>
                  <select
                    value={newUserRole}
                    onChange={(e) => setNewUserRole(e.target.value as AppUser['role'])}
                    className="w-full px-3 py-2 text-sm bg-white border border-[#D1D5DB] rounded-lg"
                  >
                    <option value="Cajero">Cajero</option>
                    <option value="Administrador">Administrador</option>
                    <option value="Cocina">Cocina</option>
                    <option value="Bodega">Bodega</option>
                  </select>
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
                  <label className="block text-xs font-semibold text-[#4B5563] mb-1">
                    Ancho de papel
                  </label>
                  <select
                    value={config.printFormat.paperSize}
                    onChange={(e) =>
                      onUpdateConfig((prev) => ({
                        ...prev,
                        printFormat: {
                          ...prev.printFormat,
                          paperSize: e.target.value as SystemConfig['printFormat']['paperSize'],
                        },
                      }))
                    }
                    className="w-full px-3 py-2 text-sm bg-white border border-[#D1D5DB] rounded-lg"
                  >
                    <option value="80mm">Impresora Térmica 80 mm</option>
                    <option value="58mm">Impresora Térmica 58 mm</option>
                    <option value="A4">Factura Completa A4 (RIDE)</option>
                  </select>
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

              <div className="grid grid-cols-2 sm:grid-cols-3 gap-3">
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

                {confirmReset ? (
                  <button
                    type="button"
                    onClick={() => {
                      onResetDatabase();
                      setConfirmReset(false);
                      setDbMessage('Base de datos local restablecida a valores iniciales.');
                    }}
                    className="inline-flex items-center gap-1.5 px-4 py-2.5 text-xs font-bold text-white bg-[#B91C1C] hover:bg-[#991B1B] rounded-xl cursor-pointer"
                  >
                    <RotateCcw className="w-4 h-4" />
                    <span>Confirmar restablecimiento</span>
                  </button>
                ) : (
                  <button
                    type="button"
                    onClick={() => setConfirmReset(true)}
                    className="inline-flex items-center gap-1.5 px-4 py-2.5 text-xs font-semibold text-[#B91C1C] bg-[#FEF2F2] hover:bg-[#FEE2E2] rounded-xl cursor-pointer"
                  >
                    <RotateCcw className="w-4 h-4" />
                    <span>Restablecer BD</span>
                  </button>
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
