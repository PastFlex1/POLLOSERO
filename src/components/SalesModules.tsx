import {
  AlertCircle,
  CheckCircle2,
  Plus,
  RefreshCw,
  Search,
  Trash2,
  UserCheck,
} from 'lucide-react';
import { useMemo, useState } from 'react';
import { Customer, Order } from '../types/pos';
import { formatCurrency } from '../utils/posLogic';
import { validateEcuadorianId } from '../utils/sriConfigLogic';
import { SriIdLookupButton } from './SriIdLookupButton';
import { CustomSelect } from './ui/CustomSelect';
import { TablePagination, usePagination } from './ui/TablePagination';

/* ==================== 1. DEVUELTAS SRI ==================== */
interface DevueltasSriViewProps {
  orders: Order[];
  onRetrySri: (
    orderId: string,
    updates: { customerIdentification: string; customerName: string; customerEmail: string }
  ) => Promise<void> | void;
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
  const [retryingId, setRetryingId] = useState<string | null>(null);

  const startFix = (order: Order) => {
    setEditingId(order.id);
    setEditIdent(order.customerIdentification ?? '');
    setEditName(order.customerName);
    setEditEmail(order.customerEmail ?? '');
    setValidationError('');
  };

  const handleResend = async (orderId: string) => {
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
    setRetryingId(orderId);
    try {
      await onRetrySri(orderId, {
        customerIdentification: cleanId,
        customerName: editName.trim(),
        customerEmail: editEmail.trim(),
      });
      setEditingId(null);
    } finally {
      setRetryingId(null);
    }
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
                        <div className="flex items-center gap-1.5">
                          <input
                            id={`sri-id-${order.id}`}
                            type="text"
                            value={editIdent}
                            onChange={(e) => setEditIdent(e.target.value)}
                            placeholder="1722901843"
                            className="w-full px-3 py-2 text-sm font-mono bg-white border border-[#D1D5DB] rounded-lg focus:outline-none focus:border-[#F26B21]"
                          />
                          <SriIdLookupButton
                            identificacion={editIdent}
                            label="SRI"
                            onSuccess={(res) => {
                              setValidationError('');
                              setEditIdent(res.identificacion || editIdent);
                              setEditName(res.nombreCompleto || res.razonSocial || editName);
                            }}
                            onError={(msg) => setValidationError(msg)}
                          />
                        </div>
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
                        disabled={retryingId === order.id}
                        onClick={() => handleResend(order.id)}
                        className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-white bg-[#15803D] hover:bg-[#166534] disabled:opacity-60 rounded-lg cursor-pointer"
                      >
                        <RefreshCw
                          className={`w-3.5 h-3.5 ${retryingId === order.id ? 'animate-spin' : ''}`}
                          aria-hidden="true"
                        />
                        <span>{retryingId === order.id ? 'Enviando al SRI...' : 'Reenviar y autorizar SRI'}</span>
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
  const [lookupHint, setLookupHint] = useState('');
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

  const customersPagination = usePagination(filtered, 10, search);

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

          <div className="grid grid-cols-1 sm:grid-cols-12 gap-3">
            <div className="sm:col-span-5">
              <label htmlFor="cli-type" className="block text-xs font-semibold text-[#4B5563] mb-1">
                Tipo ID
              </label>
              <CustomSelect
                id="cli-type"
                value={idType}
                onChange={(val) => setIdType(val as Customer['idType'])}
                options={[
                  { value: 'cedula', label: 'Cédula', badge: '10d' },
                  { value: 'ruc', label: 'RUC', badge: '13d' },
                  { value: 'pasaporte', label: 'Pasaporte' },
                ]}
              />
            </div>
            <div className="sm:col-span-7">
              <label htmlFor="cli-ident" className="block text-xs font-semibold text-[#4B5563] mb-1">
                Identificación *
              </label>
              <div className="flex items-center gap-1.5">
                <input
                  id="cli-ident"
                  type="text"
                  value={identification}
                  onChange={(e) => {
                    setIdentification(e.target.value);
                    setLookupHint('');
                    setError('');
                  }}
                  placeholder="1718452391"
                  className="w-full px-3 py-2 text-sm font-mono bg-white border border-[#D1D5DB] rounded-lg focus:outline-none focus:border-[#F26B21]"
                />
                <SriIdLookupButton
                  identificacion={identification}
                  label="SRI"
                  onSuccess={(res) => {
                    setError('');
                    const nextId = res.identificacion || identification.trim();
                    setIdentification(nextId);
                    setName(res.nombreCompleto || res.razonSocial || '');
                    if (res.tipoIdentificacion === 'RUC') setIdType('ruc');
                    else if (res.tipoIdentificacion === 'CEDULA') setIdType('cedula');
                    else if (res.tipoIdentificacion === 'PASAPORTE') setIdType('pasaporte');
                    setLookupHint(`Encontrado (${res.source || 'SRI'})`);
                  }}
                  onError={(msg) => {
                    setLookupHint('');
                    setError(msg);
                  }}
                />
              </div>
              {lookupHint && (
                <p className="text-[11px] font-medium text-[#15803D] mt-1">{lookupHint}</p>
              )}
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
                {customersPagination.pageItems.map((c) => (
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
          <TablePagination
            page={customersPagination.page}
            totalPages={customersPagination.totalPages}
            totalItems={customersPagination.totalItems}
            startIndex={customersPagination.startIndex}
            endIndex={customersPagination.endIndex}
            onPageChange={customersPagination.setPage}
            itemLabel="clientes"
          />
        </section>
      </div>
    </main>
  );
}

export { CajaTurnosView } from './CajaTurnosView';
