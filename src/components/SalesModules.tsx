import {
  AlertCircle,
  CheckCircle2,
  Lock,
  Plus,
  RefreshCw,
  Search,
  Trash2,
  Unlock,
  UserCheck,
} from 'lucide-react';
import { useMemo, useState } from 'react';
import { CashMovement, Customer, Order, ShiftClosure } from '../types/pos';
import {
  calculateCashDiscrepancy,
  calculateShiftSummary,
  formatCurrency,
} from '../utils/posLogic';
import { validateEcuadorianId } from '../utils/sriConfigLogic';

/* ==================== 1. DEVUELTAS SRI ==================== */
interface DevueltasSriViewProps {
  orders: Order[];
  onRetrySri: (
    orderId: string,
    updates: { customerIdentification: string; customerName: string; customerEmail: string }
  ) => void;
  onViewReceipt: (order: Order) => void;
}

export function DevueltasSriView({
  orders,
  onRetrySri,
  onViewReceipt,
}: DevueltasSriViewProps) {
  const returnedOrders = useMemo(
    () => orders.filter((o) => o.sriStatus === 'devuelta'),
    [orders]
  );

  const [editingId, setEditingId] = useState<string | null>(null);
  const [editIdent, setEditIdent] = useState('');
  const [editName, setEditName] = useState('');
  const [editEmail, setEditEmail] = useState('');
  const [validationError, setValidationError] = useState('');

  const startFix = (order: Order) => {
    setEditingId(order.id);
    setEditIdent(order.customerIdentification ?? '');
    setEditName(order.customerName);
    setEditEmail(order.customerEmail ?? '');
    setValidationError('');
  };

  const handleResend = (orderId: string) => {
    const cleanId = editIdent.trim().replace(/\D/g, '');
    const idCheck = validateEcuadorianId(cleanId);
    if (!idCheck.valid) {
      setValidationError(
        idCheck.error ||
          'La identificación debe ser una Cédula (10 dígitos) o RUC (13 dígitos) válido.'
      );
      return;
    }
    if (!editName.trim()) {
      setValidationError('Ingresa el nombre o razón social del cliente.');
      return;
    }
    setValidationError('');
    onRetrySri(orderId, {
      customerIdentification: cleanId,
      customerName: editName.trim(),
      customerEmail: editEmail.trim(),
    });
    setEditingId(null);
  };

  return (
    <main className="max-w-[1440px] mx-auto px-4 sm:px-6 py-6 space-y-6">
      <div>
        <h1 className="font-display text-2xl font-bold tracking-tight text-[#18181B]">
          Facturas devueltas SRI
        </h1>
        <p className="text-sm text-[#6B7280] mt-1">
          Revisa los motivos de rechazo del SRI, corrige la identificación o correo del cliente y reenvía el comprobante electrónico.
        </p>
      </div>

      {returnedOrders.length === 0 ? (
        <div className="bg-white border border-[#E5E7EB] rounded-2xl p-10 text-center space-y-2">
          <div className="w-12 h-12 rounded-xl bg-[#F0FDF4] text-[#15803D] flex items-center justify-center mx-auto">
            <CheckCircle2 className="w-6 h-6" aria-hidden="true" />
          </div>
          <p className="text-base font-bold text-[#18181B]">
            Sin comprobantes devueltos por el SRI
          </p>
          <p className="text-xs text-[#6B7280] max-w-md mx-auto">
            Todas las facturas electrónicas emitidas en este turno se encuentran autorizadas correctamente.
          </p>
        </div>
      ) : (
        <div className="space-y-4">
          {returnedOrders.map((order) => {
            const isEditing = editingId === order.id;
            return (
              <article
                key={order.id}
                className="bg-white border border-[#FECACA] rounded-2xl p-5 space-y-4"
              >
                <div className="flex flex-col md:flex-row md:items-start justify-between gap-4">
                  <div className="space-y-1">
                    <div className="flex items-center gap-2">
                      <AlertCircle className="w-4 h-4 text-[#B91C1C]" aria-hidden="true" />
                      <span className="font-mono text-sm font-bold text-[#18181B]">
                        {order.invoiceNumber}
                      </span>
                      <span className="text-xs font-semibold text-[#B91C1C] bg-[#FEF2F2] px-2 py-0.5 rounded-md">
                        DEVUELTA SRI
                      </span>
                    </div>
                    <p className="text-xs text-[#4B5563]">
                      Cliente: <span className="font-semibold text-[#18181B]">{order.customerName}</span> · ID:{' '}
                      <span className="font-mono">{order.customerIdentification || 'Sin registro'}</span> · Total:{' '}
                      <span className="font-mono font-bold text-[#18181B]">{formatCurrency(order.total)}</span>
                    </p>
                    <p className="text-xs text-[#991B1B] bg-[#FEF2F2] border border-[#FECACA] rounded-lg px-3 py-2 mt-2">
                      {order.sriErrorMessage || 'Error de validación en esquema XML SRI.'}
                    </p>
                  </div>

                  <div className="flex items-center gap-2 shrink-0">
                    <button
                      type="button"
                      onClick={() => onViewReceipt(order)}
                      className="px-3 py-2 text-xs font-semibold text-[#374151] bg-[#F3F4F6] hover:bg-[#E5E7EB] rounded-lg cursor-pointer"
                    >
                      Ver factura
                    </button>
                    {!isEditing && (
                      <button
                        type="button"
                        onClick={() => startFix(order)}
                        className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-white bg-[#F26B21] hover:bg-[#EA580C] rounded-lg cursor-pointer"
                      >
                        <RefreshCw className="w-3.5 h-3.5" aria-hidden="true" />
                        <span>Corregir y reenviar</span>
                      </button>
                    )}
                  </div>
                </div>

                {isEditing && (
                  <div className="pt-4 border-t border-[#F3F4F6] space-y-3">
                    <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
                      <div>
                        <label
                          htmlFor={`sri-id-${order.id}`}
                          className="block text-xs font-semibold text-[#4B5563] mb-1"
                        >
                          Cédula / RUC (10 o 13 dígitos)
                        </label>
                        <input
                          id={`sri-id-${order.id}`}
                          type="text"
                          value={editIdent}
                          onChange={(e) => setEditIdent(e.target.value)}
                          placeholder="1722901843"
                          className="w-full px-3 py-2 text-sm font-mono bg-white border border-[#D1D5DB] rounded-lg focus:outline-none focus:border-[#F26B21]"
                        />
                      </div>
                      <div>
                        <label
                          htmlFor={`sri-name-${order.id}`}
                          className="block text-xs font-semibold text-[#4B5563] mb-1"
                        >
                          Nombre / Razón social
                        </label>
                        <input
                          id={`sri-name-${order.id}`}
                          type="text"
                          value={editName}
                          onChange={(e) => setEditName(e.target.value)}
                          className="w-full px-3 py-2 text-sm bg-white border border-[#D1D5DB] rounded-lg focus:outline-none focus:border-[#F26B21]"
                        />
                      </div>
                      <div>
                        <label
                          htmlFor={`sri-email-${order.id}`}
                          className="block text-xs font-semibold text-[#4B5563] mb-1"
                        >
                          Correo electrónico
                        </label>
                        <input
                          id={`sri-email-${order.id}`}
                          type="email"
                          value={editEmail}
                          onChange={(e) => setEditEmail(e.target.value)}
                          className="w-full px-3 py-2 text-sm bg-white border border-[#D1D5DB] rounded-lg focus:outline-none focus:border-[#F26B21]"
                        />
                      </div>
                    </div>

                    {validationError && (
                      <p role="alert" className="text-xs font-medium text-[#B91C1C]">
                        {validationError}
                      </p>
                    )}

                    <div className="flex justify-end gap-2">
                      <button
                        type="button"
                        onClick={() => setEditingId(null)}
                        className="px-3.5 py-2 text-xs font-semibold text-[#4B5563] bg-[#F3F4F6] rounded-lg cursor-pointer"
                      >
                        Cancelar
                      </button>
                      <button
                        type="button"
                        onClick={() => handleResend(order.id)}
                        className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-white bg-[#15803D] hover:bg-[#166534] rounded-lg cursor-pointer"
                      >
                        <RefreshCw className="w-3.5 h-3.5" aria-hidden="true" />
                        <span>Reenviar y autorizar SRI</span>
                      </button>
                    </div>
                  </div>
                )}
              </article>
            );
          })}
        </div>
      )}
    </main>
  );
}

/* ==================== 2. CLIENTES ==================== */
interface ClientesViewProps {
  customers: Customer[];
  onAddCustomer: (c: Omit<Customer, 'id' | 'createdAt'>) => void;
  onDeleteCustomer: (id: string) => void;
  onSelectForPos: (customer: Customer) => void;
}

export function ClientesView({
  customers,
  onAddCustomer,
  onDeleteCustomer,
  onSelectForPos,
}: ClientesViewProps) {
  const [search, setSearch] = useState('');
  const [idType, setIdType] = useState<Customer['idType']>('cedula');
  const [identification, setIdentification] = useState('');
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [phone, setPhone] = useState('');
  const [address, setAddress] = useState('');
  const [error, setError] = useState('');

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) return customers;
    return customers.filter(
      (c) =>
        c.name.toLowerCase().includes(q) ||
        c.identification.toLowerCase().includes(q) ||
        c.email.toLowerCase().includes(q)
    );
  }, [customers, search]);

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!identification.trim() || !name.trim()) {
      setError('Ingresa identificación (Cédula/RUC) y nombre completo del cliente.');
      return;
    }
    setError('');
    onAddCustomer({
      idType,
      identification: identification.trim(),
      name: name.trim(),
      email: email.trim(),
      phone: phone.trim(),
      address: address.trim(),
    });
    setIdentification('');
    setName('');
    setEmail('');
    setPhone('');
    setAddress('');
  };

  return (
    <main className="max-w-[1440px] mx-auto px-4 sm:px-6 py-6 space-y-6">
      <div>
        <h1 className="font-display text-2xl font-bold tracking-tight text-[#18181B]">
          Clientes
        </h1>
        <p className="text-sm text-[#6B7280] mt-1">
          Directorio para facturación electrónica SRI y pedidos rápidos en caja.
        </p>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        <form
          onSubmit={handleSubmit}
          className="lg:col-span-4 bg-white border border-[#E5E7EB] rounded-2xl p-5 space-y-3.5"
        >
          <h2 className="text-base font-bold text-[#18181B]">Nuevo cliente</h2>

          <div className="grid grid-cols-2 gap-3">
            <div>
              <label htmlFor="cli-type" className="block text-xs font-semibold text-[#4B5563] mb-1">
                Tipo ID
              </label>
              <select
                id="cli-type"
                value={idType}
                onChange={(e) => setIdType(e.target.value as Customer['idType'])}
                className="w-full px-3 py-2 text-sm bg-white border border-[#D1D5DB] rounded-lg focus:outline-none focus:border-[#F26B21]"
              >
                <option value="cedula">Cédula</option>
                <option value="ruc">RUC</option>
                <option value="pasaporte">Pasaporte</option>
              </select>
            </div>
            <div>
              <label htmlFor="cli-ident" className="block text-xs font-semibold text-[#4B5563] mb-1">
                Identificación *
              </label>
              <input
                id="cli-ident"
                type="text"
                value={identification}
                onChange={(e) => setIdentification(e.target.value)}
                placeholder="1718452391"
                className="w-full px-3 py-2 text-sm font-mono bg-white border border-[#D1D5DB] rounded-lg focus:outline-none focus:border-[#F26B21]"
              />
            </div>
          </div>

          <div>
            <label htmlFor="cli-name" className="block text-xs font-semibold text-[#4B5563] mb-1">
              Nombre / Razón social *
            </label>
            <input
              id="cli-name"
              type="text"
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder="Ej. María Fernanda Torres"
              className="w-full px-3 py-2 text-sm bg-white border border-[#D1D5DB] rounded-lg focus:outline-none focus:border-[#F26B21]"
            />
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div>
              <label htmlFor="cli-phone" className="block text-xs font-semibold text-[#4B5563] mb-1">
                Teléfono
              </label>
              <input
                id="cli-phone"
                type="tel"
                value={phone}
                onChange={(e) => setPhone(e.target.value)}
                placeholder="099-123-4567"
                className="w-full px-3 py-2 text-sm bg-white border border-[#D1D5DB] rounded-lg focus:outline-none focus:border-[#F26B21]"
              />
            </div>
            <div>
              <label htmlFor="cli-email" className="block text-xs font-semibold text-[#4B5563] mb-1">
                Correo factura
              </label>
              <input
                id="cli-email"
                type="email"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="cliente@correo.ec"
                className="w-full px-3 py-2 text-sm bg-white border border-[#D1D5DB] rounded-lg focus:outline-none focus:border-[#F26B21]"
              />
            </div>
          </div>

          <div>
            <label htmlFor="cli-address" className="block text-xs font-semibold text-[#4B5563] mb-1">
              Dirección
            </label>
            <input
              id="cli-address"
              type="text"
              value={address}
              onChange={(e) => setAddress(e.target.value)}
              placeholder="Av. Principal y Calle 2da"
              className="w-full px-3 py-2 text-sm bg-white border border-[#D1D5DB] rounded-lg focus:outline-none focus:border-[#F26B21]"
            />
          </div>

          {error && (
            <p role="alert" className="text-xs font-medium text-[#B91C1C]">
              {error}
            </p>
          )}

          <button
            type="submit"
            className="w-full inline-flex items-center justify-center gap-1.5 py-2.5 px-4 text-sm font-semibold text-white bg-[#F26B21] hover:bg-[#EA580C] rounded-xl cursor-pointer"
          >
            <Plus className="w-4 h-4" aria-hidden="true" />
            <span>Guardar cliente</span>
          </button>
        </form>

        <section className="lg:col-span-8 bg-white border border-[#E5E7EB] rounded-2xl overflow-hidden">
          <div className="p-4 border-b border-[#E5E7EB] flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <h2 className="text-base font-bold text-[#18181B]">
              Clientes registrados ({filtered.length})
            </h2>
            <div className="relative w-full sm:w-64">
              <Search className="w-4 h-4 text-[#9CA3AF] absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="search"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Buscar RUC, cédula o nombre..."
                className="w-full pl-9 pr-3 py-1.5 text-sm bg-[#F9FAFB] border border-[#E5E7EB] rounded-lg focus:outline-none focus:border-[#F26B21]"
              />
            </div>
          </div>

          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse text-sm">
              <thead>
                <tr className="bg-[#F9FAFB] border-b border-[#E5E7EB] text-xs font-semibold text-[#6B7280]">
                  <th className="py-3 px-4">Identificación</th>
                  <th className="py-3 px-4">Cliente</th>
                  <th className="py-3 px-4">Contacto</th>
                  <th className="py-3 px-4 text-right">Acciones</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#F3F4F6]">
                {filtered.map((c) => (
                  <tr key={c.id} className="hover:bg-[#F9FAFB]">
                    <td className="py-3 px-4 font-mono text-xs font-semibold text-[#18181B]">
                      {c.identification}
                      <span className="block text-[10px] uppercase text-[#6B7280] font-sans">
                        {c.idType.replace('_', ' ')}
                      </span>
                    </td>
                    <td className="py-3 px-4">
                      <p className="font-semibold text-[#18181B]">{c.name}</p>
                      <p className="text-xs text-[#6B7280]">{c.address || 'Sin dirección'}</p>
                    </td>
                    <td className="py-3 px-4 text-xs text-[#4B5563]">
                      <p>{c.phone || '—'}</p>
                      <p className="text-[#6B7280]">{c.email || '—'}</p>
                    </td>
                    <td className="py-3 px-4 text-right whitespace-nowrap space-x-2">
                      <button
                        type="button"
                        onClick={() => onSelectForPos(c)}
                        className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-semibold text-[#C2410C] bg-[#FFF3EC] hover:bg-[#FFEDD5] rounded-lg cursor-pointer"
                      >
                        <UserCheck className="w-3.5 h-3.5" aria-hidden="true" />
                        <span>Usar en POS</span>
                      </button>
                      {c.id !== 'cust-cf' && (
                        <button
                          type="button"
                          onClick={() => onDeleteCustomer(c.id)}
                          aria-label={`Eliminar cliente ${c.name}`}
                          className="p-1.5 text-[#9CA3AF] hover:text-[#B91C1C] rounded-lg hover:bg-[#FEF2F2] cursor-pointer"
                        >
                          <Trash2 className="w-4 h-4" />
                        </button>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>
      </div>
    </main>
  );
}

/* ==================== 3. CAJA (APERTURA Y CIERRE) ==================== */
interface CajaTurnosViewProps {
  registerOpen: boolean;
  registerName: string;
  openingFloat: number;
  orders: Order[];
  cashMovements: CashMovement[];
  shiftClosures: ShiftClosure[];
  onOpenRegister: (openingAmount: number, note: string) => void;
  onAddCashMovement: (type: 'ingreso' | 'egreso', amount: number, reason: string) => void;
  onCloseRegister: (countedCash: number) => void;
}

export function CajaTurnosView({
  registerOpen,
  registerName,
  openingFloat,
  orders,
  cashMovements,
  shiftClosures,
  onOpenRegister,
  onAddCashMovement,
  onCloseRegister,
}: CajaTurnosViewProps) {
  const [openFloatInput, setOpenFloatInput] = useState(String(openingFloat));
  const [openNote, setOpenNote] = useState('Apertura de turno');
  const [movType, setMovType] = useState<'ingreso' | 'egreso'>('egreso');
  const [movAmount, setMovAmount] = useState('');
  const [movReason, setMovReason] = useState('');
  const [countedCashInput, setCountedCashInput] = useState('');

  const summary = useMemo(
    () => calculateShiftSummary(orders, openingFloat),
    [orders, openingFloat]
  );

  const manualDelta = useMemo(
    () =>
      cashMovements.reduce((acc, m) => {
        if (m.type === 'ingreso') return acc + m.amount;
        if (m.type === 'egreso') return acc - m.amount;
        return acc;
      }, 0),
    [cashMovements]
  );

  const expectedCash = Math.max(0, summary.expectedCash + manualDelta);
  const countedNum = parseFloat(countedCashInput);
  const discrepancy = Number.isFinite(countedNum)
    ? calculateCashDiscrepancy(expectedCash, countedNum)
    : null;

  const handleMovementSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const amt = parseFloat(movAmount);
    if (!Number.isFinite(amt) || amt <= 0 || !movReason.trim()) return;
    onAddCashMovement(movType, amt, movReason.trim());
    setMovAmount('');
    setMovReason('');
  };

  return (
    <main className="max-w-[1440px] mx-auto px-4 sm:px-6 py-6 space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h1 className="font-display text-2xl font-bold tracking-tight text-[#18181B]">
            Caja (Apertura y Cierre)
          </h1>
          <p className="text-sm text-[#6B7280] mt-1">
            Control de turno, movimientos de caja chica y arqueo de efectivo para {registerName}.
          </p>
        </div>
        <span
          className={`inline-flex items-center gap-1.5 px-3.5 py-1.5 text-xs font-bold rounded-full self-start sm:self-auto ${
            registerOpen
              ? 'bg-[#DCFCE7] text-[#15803D]'
              : 'bg-[#FEE2E2] text-[#B91C1C]'
          }`}
        >
          {registerOpen ? <Unlock className="w-3.5 h-3.5" /> : <Lock className="w-3.5 h-3.5" />}
          <span>{registerOpen ? 'CAJA ABIERTA' : 'CAJA CERRADA'}</span>
        </span>
      </div>

      {/* Top Grid */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        {/* Left: Open or Close Register */}
        <section className="lg:col-span-6 bg-white border border-[#E5E7EB] rounded-2xl p-5 space-y-4">
          {!registerOpen ? (
            <form
              onSubmit={(e) => {
                e.preventDefault();
                const val = parseFloat(openFloatInput);
                if (!Number.isFinite(val) || val < 0) return;
                onOpenRegister(val, openNote.trim() || 'Apertura de caja');
              }}
              className="space-y-4"
            >
              <h2 className="text-base font-bold text-[#18181B]">Abrir caja</h2>
              <div>
                <label htmlFor="open-float" className="block text-xs font-semibold text-[#4B5563] mb-1">
                  Fondo inicial en efectivo (USD)
                </label>
                <input
                  id="open-float"
                  type="number"
                  step="0.01"
                  min="0"
                  value={openFloatInput}
                  onChange={(e) => setOpenFloatInput(e.target.value)}
                  className="w-full px-3 py-2 text-base font-mono font-bold bg-white border border-[#D1D5DB] rounded-lg focus:outline-none focus:border-[#F26B21]"
                />
              </div>
              <div>
                <label htmlFor="open-note" className="block text-xs font-semibold text-[#4B5563] mb-1">
                  Observación de apertura
                </label>
                <input
                  id="open-note"
                  type="text"
                  value={openNote}
                  onChange={(e) => setOpenNote(e.target.value)}
                  className="w-full px-3 py-2 text-sm bg-white border border-[#D1D5DB] rounded-lg focus:outline-none focus:border-[#F26B21]"
                />
              </div>
              <button
                type="submit"
                className="w-full py-2.5 px-4 text-sm font-semibold text-white bg-[#15803D] hover:bg-[#166534] rounded-xl cursor-pointer"
              >
                Abrir turno de caja
              </button>
            </form>
          ) : (
            <div className="space-y-4">
              <h2 className="text-base font-bold text-[#18181B]">Arqueo y cierre de caja</h2>
              <div className="grid grid-cols-2 gap-3 text-xs">
                <div className="bg-[#F9FAFB] border border-[#E5E7EB] rounded-xl p-3">
                  <span className="text-[#6B7280]">Fondo apertura</span>
                  <p className="font-mono text-base font-bold text-[#18181B] mt-0.5">
                    {formatCurrency(openingFloat)}
                  </p>
                </div>
                <div className="bg-[#F9FAFB] border border-[#E5E7EB] rounded-xl p-3">
                  <span className="text-[#6B7280]">Ventas en efectivo</span>
                  <p className="font-mono text-base font-bold text-[#15803D] mt-0.5">
                    +{formatCurrency(summary.cashSales)}
                  </p>
                </div>
                <div className="bg-[#F9FAFB] border border-[#E5E7EB] rounded-xl p-3">
                  <span className="text-[#6B7280]">Ingresos / Egresos</span>
                  <p className="font-mono text-base font-bold text-[#374151] mt-0.5">
                    {manualDelta >= 0 ? '+' : ''}
                    {formatCurrency(manualDelta)}
                  </p>
                </div>
                <div className="bg-[#FFF3EC] border border-[#FDBA74] rounded-xl p-3">
                  <span className="text-[#9A3412] font-semibold">Efectivo esperado</span>
                  <p className="font-mono text-base font-bold text-[#C2410C] mt-0.5">
                    {formatCurrency(expectedCash)}
                  </p>
                </div>
              </div>

              <div className="space-y-2">
                <label htmlFor="close-counted" className="block text-xs font-semibold text-[#4B5563]">
                  Efectivo contado físicamente en gaveta
                </label>
                <input
                  id="close-counted"
                  type="number"
                  step="0.01"
                  min="0"
                  value={countedCashInput}
                  onChange={(e) => setCountedCashInput(e.target.value)}
                  placeholder={expectedCash.toFixed(2)}
                  className="w-full px-3 py-2 text-base font-mono font-bold bg-white border border-[#D1D5DB] rounded-lg focus:outline-none focus:border-[#F26B21]"
                />
                {discrepancy && (
                  <p
                    className={`text-xs font-semibold ${
                      discrepancy.status === 'cuadrado'
                        ? 'text-[#15803D]'
                        : discrepancy.status === 'sobrante'
                        ? 'text-[#2563EB]'
                        : 'text-[#B91C1C]'
                    }`}
                  >
                    Resultado: {discrepancy.status.toUpperCase()} ({formatCurrency(discrepancy.difference)})
                  </p>
                )}
              </div>

              <button
                type="button"
                onClick={() => {
                  const val = Number.isFinite(countedNum) ? countedNum : expectedCash;
                  onCloseRegister(val);
                  setCountedCashInput('');
                }}
                className="w-full py-2.5 px-4 text-sm font-semibold text-white bg-[#1C1917] hover:bg-[#292524] rounded-xl cursor-pointer"
              >
                Cerrar caja y registrar corte
              </button>
            </div>
          )}
        </section>

        {/* Right: Cash In / Out Movements */}
        <section className="lg:col-span-6 bg-white border border-[#E5E7EB] rounded-2xl p-5 space-y-4">
          <h2 className="text-base font-bold text-[#18181B]">
            Movimientos de caja chica
          </h2>
          <form onSubmit={handleMovementSubmit} className="grid grid-cols-1 sm:grid-cols-12 gap-2.5">
            <select
              aria-label="Tipo de movimiento"
              value={movType}
              onChange={(e) => setMovType(e.target.value as 'ingreso' | 'egreso')}
              className="sm:col-span-3 px-2.5 py-2 text-xs font-semibold bg-white border border-[#D1D5DB] rounded-lg"
            >
              <option value="egreso">Egreso (-)</option>
              <option value="ingreso">Ingreso (+)</option>
            </select>
            <input
              aria-label="Monto del movimiento"
              type="number"
              step="0.01"
              min="0.01"
              value={movAmount}
              onChange={(e) => setMovAmount(e.target.value)}
              placeholder="Monto $"
              className="sm:col-span-3 px-3 py-2 text-sm font-mono bg-white border border-[#D1D5DB] rounded-lg"
            />
            <input
              aria-label="Motivo del movimiento"
              type="text"
              value={movReason}
              onChange={(e) => setMovReason(e.target.value)}
              placeholder="Motivo (ej. Compra carbón)"
              className="sm:col-span-4 px-3 py-2 text-sm bg-white border border-[#D1D5DB] rounded-lg"
            />
            <button
              type="submit"
              disabled={!registerOpen}
              className="sm:col-span-2 py-2 px-3 text-xs font-semibold text-white bg-[#F26B21] hover:bg-[#EA580C] disabled:opacity-50 rounded-lg cursor-pointer"
            >
              Anotar
            </button>
          </form>

          <ul className="divide-y divide-[#F3F4F6] text-xs max-h-60 overflow-y-auto">
            {cashMovements.map((m) => (
              <li key={m.id} className="py-2.5 flex items-center justify-between gap-3">
                <div>
                  <p className="font-semibold text-[#18181B]">{m.reason}</p>
                  <p className="text-[#6B7280]">
                    {m.type.toUpperCase()} · {m.userName}
                  </p>
                </div>
                <span
                  className={`font-mono font-bold ${
                    m.type === 'egreso' ? 'text-[#B91C1C]' : 'text-[#15803D]'
                  }`}
                >
                  {m.type === 'egreso' ? '-' : '+'}
                  {formatCurrency(m.amount)}
                </span>
              </li>
            ))}
          </ul>
        </section>
      </div>

      {/* Closure History */}
      <section className="bg-white border border-[#E5E7EB] rounded-2xl overflow-hidden">
        <div className="px-5 py-4 border-b border-[#E5E7EB]">
          <h2 className="text-base font-bold text-[#18181B]">
            Historial de cierres de caja ({shiftClosures.length})
          </h2>
        </div>
        {shiftClosures.length === 0 ? (
          <p className="p-6 text-xs text-[#6B7280]">
            Aún no se han registrado cierres en esta sesión.
          </p>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse text-xs">
              <thead>
                <tr className="bg-[#F9FAFB] border-b border-[#E5E7EB] text-[#6B7280]">
                  <th className="py-2.5 px-4">Fecha cierre</th>
                  <th className="py-2.5 px-4 text-right">Ventas totales</th>
                  <th className="py-2.5 px-4 text-right">Esperado</th>
                  <th className="py-2.5 px-4 text-right">Contado</th>
                  <th className="py-2.5 px-4 text-right">Diferencia</th>
                  <th className="py-2.5 px-4">Estado</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#F3F4F6]">
                {shiftClosures.map((sc) => (
                  <tr key={sc.id}>
                    <td className="py-2.5 px-4 font-mono">
                      {new Intl.DateTimeFormat('es-EC', {
                        dateStyle: 'short',
                        timeStyle: 'short',
                      }).format(new Date(sc.closedAt))}
                    </td>
                    <td className="py-2.5 px-4 text-right font-mono font-semibold">
                      {formatCurrency(sc.totalSales)}
                    </td>
                    <td className="py-2.5 px-4 text-right font-mono">
                      {formatCurrency(sc.expectedCash)}
                    </td>
                    <td className="py-2.5 px-4 text-right font-mono">
                      {formatCurrency(sc.countedCash)}
                    </td>
                    <td className="py-2.5 px-4 text-right font-mono font-bold">
                      {formatCurrency(sc.difference)}
                    </td>
                    <td className="py-2.5 px-4 uppercase font-bold text-[#374151]">
                      {sc.status}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>
    </main>
  );
}
