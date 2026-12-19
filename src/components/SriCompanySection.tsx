import {
  AlertTriangle,
  Building2,
  CheckCircle2,
  ImagePlus,
  Save,
  ShieldCheck,
} from 'lucide-react';
import { useEffect, useState } from 'react';
import { CompanyConfig, EmissionPoint, SystemConfig, TaxRegime } from '../types/pos';
import {
  normalizeSeriesPart,
  prepareCompanyLogo,
  SRI_REGIME_OPTIONS,
  validateEcuadorianId,
} from '../utils/sriConfigLogic';
import { mapSriRegimeString } from '../utils/sriLookupClient';
import { SriIdLookupButton } from './SriIdLookupButton';
import { CustomSelect } from './ui/CustomSelect';

interface SriCompanySectionProps {
  config: SystemConfig;
  onUpdateConfig: (updater: (prev: SystemConfig) => SystemConfig, toast?: string) => void;
}

export function SriCompanySection({ config, onUpdateConfig }: SriCompanySectionProps) {
  const activeEp =
    config.emissionPoints.find((ep) => ep.active) ?? config.emissionPoints[0];

  const [form, setForm] = useState<CompanyConfig>(config.company);
  const [estCode, setEstCode] = useState(activeEp?.establishment ?? '001');
  const [ptoCode, setPtoCode] = useState(activeEp?.emissionPoint ?? '001');
  const [environment, setEnvironment] = useState<'pruebas' | 'produccion'>(
    config.signature.environment
  );
  const [loadingLogo, setLoadingLogo] = useState(false);
  const [logoError, setLogoError] = useState('');
  const [rucWarningConfirm, setRucWarningConfirm] = useState<string | null>(null);
  const [lookupStatus, setLookupStatus] = useState<{
    type: 'ok' | 'err';
    text: string;
  } | null>(null);
  const [formError, setFormError] = useState('');
  const [savedFlag, setSavedFlag] = useState(false);

  useEffect(() => {
    setForm(config.company);
    setEnvironment(config.signature.environment);
    const ep = config.emissionPoints.find((x) => x.active) ?? config.emissionPoints[0];
    if (ep) {
      setEstCode(ep.establishment);
      setPtoCode(ep.emissionPoint);
    }
  }, [config.company, config.signature.environment, config.emissionPoints]);

  const idValidation = validateEcuadorianId(form.ruc);
  const selectedRegimeMeta = SRI_REGIME_OPTIONS.find((r) => r.value === form.taxRegime);

  const handleLogoUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.currentTarget.files?.[0];
    e.currentTarget.value = '';
    if (!file) return;
    setLogoError('');
    setLoadingLogo(true);
    try {
      const logoUrl = await prepareCompanyLogo(file);
      setForm((prev) => ({ ...prev, logoUrl }));
    } catch (err) {
      setLogoError(
        err instanceof DOMException
          ? 'No se pudo abrir la imagen. Verifica que el archivo sea válido.'
          : (err as Error).message
      );
    } finally {
      setLoadingLogo(false);
    }
  };

  const commitSave = () => {
    const cleanEst = normalizeSeriesPart(estCode, '001');
    const cleanPto = normalizeSeriesPart(ptoCode, '001');
    const cleanForm: CompanyConfig = {
      ...form,
      ruc: form.ruc.trim(),
      legalName: form.legalName.trim().toUpperCase(),
      commercialName: form.commercialName.trim().toUpperCase(),
      taxRegimeOther:
        form.taxRegime === 'OTRO' ? form.taxRegimeOther?.trim() : undefined,
    };

    onUpdateConfig((prev) => {
      const currentActive =
        prev.emissionPoints.find((ep) => ep.active) ?? prev.emissionPoints[0];
      const updatedPoints: EmissionPoint[] = prev.emissionPoints.map((ep) =>
        ep.id === currentActive?.id
          ? { ...ep, establishment: cleanEst, emissionPoint: cleanPto }
          : ep
      );
      return {
        ...prev,
        company: cleanForm,
        signature: { ...prev.signature, environment },
        emissionPoints: updatedPoints,
      };
    }, 'Configuración SRI de la empresa guardada.');

    setEstCode(cleanEst);
    setPtoCode(cleanPto);
    setRucWarningConfirm(null);
    setFormError('');
    setSavedFlag(true);
    window.setTimeout(() => setSavedFlag(false), 3000);
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (loadingLogo) return;
    setFormError('');

    if (form.taxRegime === 'OTRO' && !form.taxRegimeOther?.trim()) {
      setFormError('Ingresa el nombre del régimen tributario especial.');
      return;
    }

    if (!form.legalName.trim()) {
      setFormError('La razón social es obligatoria según el RUC SRI.');
      return;
    }

    const rucCheck = validateEcuadorianId(form.ruc);
    if (!rucCheck.valid || form.ruc.trim().length !== 13) {
      setRucWarningConfirm(
        rucCheck.error ||
          'El RUC no cumple con el dígito verificador Módulo 11 oficial del SRI.'
      );
      return;
    }

    commitSave();
  };

  return (
    <form onSubmit={handleSubmit} className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-b border-[#F3F4F6] pb-3">
        <div>
          <h2 className="text-lg font-bold text-[#18181B]">
            Configuración del Emisor & Parámetros SRI
          </h2>
          <p className="text-xs text-[#6B7280]">
            Identidad legal, establecimiento, régimen tributario y ambiente Off-line v2.1 para facturación electrónica.
          </p>
        </div>
        {savedFlag && (
          <span className="inline-flex items-center gap-1.5 text-xs font-bold text-[#15803D] bg-[#F0FDF4] border border-[#BBF7D0] px-3 py-1.5 rounded-lg self-start sm:self-auto">
            <CheckCircle2 className="w-4 h-4" />
            Guardado
          </span>
        )}
      </div>

      {/* 1. Identidad Legal y Logo */}
      <div className="space-y-4">
        <div className="flex items-center gap-2 border-b border-[#E5E7EB] pb-2">
          <Building2 className="w-4 h-4 text-[#F26B21]" aria-hidden="true" />
          <h3 className="font-bold text-sm text-[#18181B]">
            1. Identificación Legal y Logo
          </h3>
        </div>

        <div className="flex flex-wrap items-center gap-4 rounded-xl border border-[#E5E7EB] bg-[#F9FAFB] p-4">
          <div className="flex h-20 w-24 shrink-0 items-center justify-center rounded-lg border border-[#E5E7EB] bg-white overflow-hidden">
            {form.logoUrl ? (
              <img
                src={form.logoUrl}
                alt="Vista previa del logo"
                className="h-full w-full object-contain p-1.5"
              />
            ) : (
              <ImagePlus className="h-6 w-6 text-[#9CA3AF]" aria-hidden="true" />
            )}
          </div>
          <div className="min-w-0 flex-1 space-y-1.5">
            <label htmlFor="sri-company-logo" className="block text-xs font-bold text-[#18181B]">
              Logo de la empresa (RIDE y tickets)
            </label>
            <input
              id="sri-company-logo"
              type="file"
              accept="image/png,image/jpeg,image/webp"
              onChange={handleLogoUpload}
              disabled={loadingLogo}
              className="block max-w-full text-xs text-[#4B5563] file:mr-2.5 file:rounded-lg file:border file:border-[#D1D5DB] file:bg-white file:px-3 file:py-1.5 file:text-xs file:font-semibold file:text-[#18181B] cursor-pointer"
            />
            <p className="text-[11px] text-[#6B7280]">
              PNG, JPG o WebP de hasta 5 MB (optimizado automáticamente a 512 px).
            </p>
            {loadingLogo && <p className="text-xs text-[#6B7280]">Preparando imagen…</p>}
            {logoError && (
              <p role="alert" className="text-xs font-medium text-[#B91C1C]">
                {logoError}
              </p>
            )}
          </div>
          {form.logoUrl && (
            <button
              type="button"
              disabled={loadingLogo}
              onClick={() => {
                setForm((prev) => ({ ...prev, logoUrl: undefined }));
                setLogoError('');
              }}
              className="rounded-lg border border-[#D1D5DB] bg-white px-3 py-1.5 text-xs font-semibold text-[#374151] hover:bg-[#F3F4F6] cursor-pointer"
            >
              Quitar logo
            </button>
          )}
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <div>
            <div className="flex items-center justify-between gap-2 mb-1">
              <label htmlFor="cfg-ruc" className="text-xs font-semibold text-[#4B5563]">
                R.U.C. del Emisor (13 dígitos) *
              </label>
              <span
                className={`text-[10px] font-bold px-2 py-0.5 rounded ${
                  idValidation.valid && form.ruc.trim().length === 13
                    ? 'bg-[#DCFCE7] text-[#15803D]'
                    : 'bg-[#FEF3C7] text-[#B45309]'
                }`}
              >
                {idValidation.valid && form.ruc.trim().length === 13
                  ? 'Módulo 11 OK'
                  : 'Revisar dígito'}
              </span>
            </div>
            <div className="flex items-center gap-2">
              <input
                id="cfg-ruc"
                type="text"
                maxLength={13}
                required
                value={form.ruc}
                onChange={(e) => {
                  setRucWarningConfirm(null);
                  setLookupStatus(null);
                  setForm((prev) => ({ ...prev, ruc: e.target.value.replace(/\D/g, '') }));
                }}
                className="w-full px-3 py-2 text-sm font-mono font-bold bg-white border border-[#D1D5DB] rounded-lg focus:outline-none focus:border-[#F26B21]"
              />
              <SriIdLookupButton
                identificacion={form.ruc}
                mode="ruc"
                label="SRI"
                onSuccess={(res) => {
                  const mappedRegime = mapSriRegimeString(res.regimen, res.categoria);
                  setRucWarningConfirm(null);
                  setForm((prev) => ({
                    ...prev,
                    ruc: res.identificacion || prev.ruc,
                    legalName: (
                      res.razonSocial ||
                      res.nombreCompleto ||
                      prev.legalName
                    ).toUpperCase(),
                    commercialName: (
                      res.nombreComercial ||
                      prev.commercialName ||
                      ''
                    ).toUpperCase(),
                    accountingRequired:
                      res.obligadoLlevarContabilidad === 'SI'
                        ? true
                        : res.obligadoLlevarContabilidad === 'NO'
                        ? false
                        : prev.accountingRequired,
                    agenteRetencion:
                      res.agenteRetencion && res.agenteRetencion !== 'NO'
                        ? res.agenteRetencion
                        : prev.agenteRetencion,
                    contribuyenteEspecial:
                      res.contribuyenteEspecial && res.contribuyenteEspecial !== 'NO'
                        ? res.contribuyenteEspecial
                        : prev.contribuyenteEspecial,
                    taxRegime: mappedRegime,
                  }));
                  setLookupStatus({
                    type: 'ok',
                    text: `Datos cargados desde ${res.source || 'SRI'} (${res.estado || 'ACTIVO'}).`,
                  });
                }}
                onError={(msg) => setLookupStatus({ type: 'err', text: msg })}
              />
            </div>
            {lookupStatus && (
              <p
                role="status"
                className={`text-[11px] font-medium mt-1 ${
                  lookupStatus.type === 'ok' ? 'text-[#15803D]' : 'text-[#B91C1C]'
                }`}
              >
                {lookupStatus.text}
              </p>
            )}
          </div>

          <div>
            <label htmlFor="cfg-comm" className="block text-xs font-semibold text-[#4B5563] mb-1">
              Nombre comercial (visible en barra POS)
            </label>
            <input
              id="cfg-comm"
              type="text"
              value={form.commercialName}
              onChange={(e) =>
                setForm((prev) => ({ ...prev, commercialName: e.target.value.toUpperCase() }))
              }
              className="w-full px-3 py-2 text-sm bg-white border border-[#D1D5DB] rounded-lg uppercase focus:outline-none focus:border-[#F26B21]"
            />
          </div>

          <div className="sm:col-span-2">
            <label htmlFor="cfg-legal" className="block text-xs font-semibold text-[#4B5563] mb-1">
              Razón social (según RUC SRI) *
            </label>
            <input
              id="cfg-legal"
              type="text"
              required
              value={form.legalName}
              onChange={(e) =>
                setForm((prev) => ({ ...prev, legalName: e.target.value.toUpperCase() }))
              }
              className="w-full px-3 py-2 text-sm bg-white border border-[#D1D5DB] rounded-lg uppercase focus:outline-none focus:border-[#F26B21]"
            />
          </div>

          <div>
            <label htmlFor="cfg-email" className="block text-xs font-semibold text-[#4B5563] mb-1">
              Correo de notificaciones SRI *
            </label>
            <input
              id="cfg-email"
              type="email"
              required
              value={form.email}
              onChange={(e) => setForm((prev) => ({ ...prev, email: e.target.value }))}
              className="w-full px-3 py-2 text-sm bg-white border border-[#D1D5DB] rounded-lg focus:outline-none focus:border-[#F26B21]"
            />
          </div>

          <div>
            <label htmlFor="cfg-phone" className="block text-xs font-semibold text-[#4B5563] mb-1">
              Teléfono
            </label>
            <input
              id="cfg-phone"
              type="text"
              value={form.phone}
              onChange={(e) => setForm((prev) => ({ ...prev, phone: e.target.value }))}
              className="w-full px-3 py-2 text-sm bg-white border border-[#D1D5DB] rounded-lg focus:outline-none focus:border-[#F26B21]"
            />
          </div>
        </div>
      </div>

      {/* 2. Direcciones y Establecimiento */}
      <div className="space-y-4">
        <div className="border-b border-[#E5E7EB] pb-2">
          <h3 className="font-bold text-sm text-[#18181B]">
            2. Direcciones y Establecimiento
          </h3>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <div className="sm:col-span-2">
            <label htmlFor="cfg-addr" className="block text-xs font-semibold text-[#4B5563] mb-1">
              Dirección matriz *
            </label>
            <input
              id="cfg-addr"
              type="text"
              required
              value={form.address}
              onChange={(e) => setForm((prev) => ({ ...prev, address: e.target.value }))}
              className="w-full px-3 py-2 text-sm bg-white border border-[#D1D5DB] rounded-lg focus:outline-none focus:border-[#F26B21]"
            />
          </div>

          <div className="sm:col-span-2">
            <label htmlFor="cfg-branch-addr" className="block text-xs font-semibold text-[#4B5563] mb-1">
              Dirección del establecimiento / sucursal
            </label>
            <input
              id="cfg-branch-addr"
              type="text"
              value={form.branchAddress ?? form.address}
              onChange={(e) =>
                setForm((prev) => ({ ...prev, branchAddress: e.target.value }))
              }
              className="w-full px-3 py-2 text-sm bg-white border border-[#D1D5DB] rounded-lg focus:outline-none focus:border-[#F26B21]"
            />
          </div>

          <div className="sm:col-span-2">
            <label htmlFor="cfg-branch" className="block text-xs font-semibold text-[#4B5563] mb-1">
              Nombre de sucursal / establecimiento
            </label>
            <input
              id="cfg-branch"
              type="text"
              value={form.branchName}
              onChange={(e) => setForm((prev) => ({ ...prev, branchName: e.target.value }))}
              className="w-full px-3 py-2 text-sm bg-white border border-[#D1D5DB] rounded-lg focus:outline-none focus:border-[#F26B21]"
            />
          </div>

          <div>
            <label htmlFor="cfg-est" className="block text-xs font-semibold text-[#4B5563] mb-1">
              Código establecimiento (3 dígitos)
            </label>
            <input
              id="cfg-est"
              type="text"
              maxLength={3}
              value={estCode}
              onChange={(e) => setEstCode(e.target.value.replace(/\D/g, ''))}
              className="w-full px-3 py-2 text-sm font-mono font-bold text-center bg-white border border-[#D1D5DB] rounded-lg focus:outline-none focus:border-[#F26B21]"
            />
          </div>

          <div>
            <label htmlFor="cfg-pto" className="block text-xs font-semibold text-[#4B5563] mb-1">
              Punto de emisión activo (3 dígitos)
            </label>
            <input
              id="cfg-pto"
              type="text"
              maxLength={3}
              value={ptoCode}
              onChange={(e) => setPtoCode(e.target.value.replace(/\D/g, ''))}
              className="w-full px-3 py-2 text-sm font-mono font-bold text-center bg-white border border-[#D1D5DB] rounded-lg focus:outline-none focus:border-[#F26B21]"
            />
          </div>
        </div>
      </div>

      {/* 3. Régimen Tributario SRI y Calificaciones */}
      <div className="space-y-4">
        <div className="flex items-center gap-2 border-b border-[#E5E7EB] pb-2">
          <ShieldCheck className="w-4 h-4 text-[#F26B21]" aria-hidden="true" />
          <h3 className="font-bold text-sm text-[#18181B]">
            3. Régimen Tributario SRI y Calificaciones
          </h3>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <div className="sm:col-span-2 space-y-2">
            <label htmlFor="cfg-regime" className="block text-xs font-semibold text-[#4B5563]">
              Régimen tributario del contribuyente
            </label>
            <CustomSelect
              id="cfg-regime"
              searchable
              searchPlaceholder="Buscar régimen tributario..."
              value={form.taxRegime}
              onChange={(val) =>
                setForm((prev) => ({ ...prev, taxRegime: val as TaxRegime }))
              }
              options={SRI_REGIME_OPTIONS.map((opt) => ({
                value: opt.value,
                label: opt.label,
                badge: opt.badge,
                sublabel: opt.sublabel,
              }))}
            />
            {selectedRegimeMeta && (
              <p className="text-[11px] text-[#6B7280]">{selectedRegimeMeta.sublabel}</p>
            )}
            {form.taxRegime === 'OTRO' && (
              <input
                type="text"
                maxLength={120}
                value={form.taxRegimeOther ?? ''}
                onChange={(e) =>
                  setForm((prev) => ({ ...prev, taxRegimeOther: e.target.value }))
                }
                placeholder="Especifica el nombre del régimen especial"
                className="w-full px-3 py-2 text-sm bg-white border border-[#D1D5DB] rounded-lg focus:outline-none focus:border-[#F26B21]"
              />
            )}
          </div>

          <label className="flex items-center justify-between gap-3 rounded-xl border border-[#E5E7EB] bg-[#F9FAFB] px-3.5 py-2.5 text-xs font-semibold text-[#18181B] cursor-pointer">
            <span>Artesano calificado (tarifa 0% artesanal)</span>
            <input
              type="checkbox"
              checked={Boolean(form.artesanoCalificado)}
              onChange={(e) =>
                setForm((prev) => ({ ...prev, artesanoCalificado: e.target.checked }))
              }
            />
          </label>

          <div>
            <label htmlFor="cfg-accounting" className="block text-xs font-semibold text-[#4B5563] mb-1">
              ¿Obligado a llevar contabilidad?
            </label>
            <CustomSelect
              id="cfg-accounting"
              value={form.accountingRequired ? 'SI' : 'NO'}
              onChange={(val) =>
                setForm((prev) => ({
                  ...prev,
                  accountingRequired: val === 'SI',
                }))
              }
              options={[
                {
                  value: 'SI',
                  label: 'SÍ — Obligado a llevar contabilidad',
                  badge: 'Obligado',
                  sublabel: 'Sociedades y personas con ingresos > $300k',
                },
                {
                  value: 'NO',
                  label: 'NO — No obligado',
                  badge: 'No Obligado',
                  sublabel: 'Personas naturales no obligadas',
                },
              ]}
            />
          </div>

          <div>
            <label htmlFor="cfg-ret" className="block text-xs font-semibold text-[#4B5563] mb-1">
              Resolución Agente de Retención (opcional)
            </label>
            <input
              id="cfg-ret"
              type="text"
              value={form.agenteRetencion ?? ''}
              onChange={(e) =>
                setForm((prev) => ({ ...prev, agenteRetencion: e.target.value }))
              }
              placeholder="Ej. NAC-DNCRASC20-00000001"
              className="w-full px-3 py-2 text-sm font-mono bg-white border border-[#D1D5DB] rounded-lg"
            />
          </div>

          <div>
            <label htmlFor="cfg-esp" className="block text-xs font-semibold text-[#4B5563] mb-1">
              Resolución Contribuyente Especial (opcional)
            </label>
            <input
              id="cfg-esp"
              type="text"
              value={form.contribuyenteEspecial ?? ''}
              onChange={(e) =>
                setForm((prev) => ({ ...prev, contribuyenteEspecial: e.target.value }))
              }
              placeholder="Ej. 155"
              className="w-full px-3 py-2 text-sm font-mono bg-white border border-[#D1D5DB] rounded-lg"
            />
          </div>

          <div>
            <label htmlFor="cfg-env" className="block text-xs font-semibold text-[#4B5563] mb-1">
              Ambiente del SRI
            </label>
            <CustomSelect
              id="cfg-env"
              value={environment}
              onChange={(val) => setEnvironment(val as 'pruebas' | 'produccion')}
              options={[
                {
                  value: 'pruebas',
                  label: '1 - PRUEBAS / CERTIFICACIÓN',
                  badge: 'Pruebas',
                  sublabel: 'Ambiente de pruebas SRI (celcer.sri.gob.ec)',
                },
                {
                  value: 'produccion',
                  label: '2 - PRODUCCIÓN',
                  badge: 'Producción',
                  sublabel: 'Ambiente oficial con validez tributaria',
                },
              ]}
            />
          </div>

          <div>
            <span className="block text-xs font-semibold text-[#4B5563] mb-1">
              Tipo de emisión
            </span>
            <input
              type="text"
              disabled
              value="1 - EMISIÓN NORMAL (Off-line SRI)"
              className="w-full px-3 py-2 text-xs font-bold bg-[#F3F4F6] border border-[#E5E7EB] rounded-lg text-[#6B7280] cursor-not-allowed"
            />
          </div>
        </div>
      </div>

      {formError && (
        <p role="alert" className="text-xs font-semibold text-[#B91C1C]">
          {formError}
        </p>
      )}

      {rucWarningConfirm && (
        <div
          role="alert"
          className="rounded-xl border border-[#FDE68A] bg-[#FFFBEB] p-4 space-y-3"
        >
          <div className="flex items-start gap-2.5">
            <AlertTriangle className="w-4 h-4 text-[#B45309] shrink-0 mt-0.5" />
            <div className="text-xs text-[#92400E] space-y-1">
              <p className="font-bold">Validación de RUC (Módulo 11 SRI)</p>
              <p>{rucWarningConfirm} ¿Deseas guardar el RUC de todas formas?</p>
            </div>
          </div>
          <div className="flex flex-wrap justify-end gap-2">
            <button
              type="button"
              onClick={() => setRucWarningConfirm(null)}
              className="px-3 py-1.5 text-xs font-semibold text-[#374151] bg-white border border-[#D1D5DB] rounded-lg cursor-pointer"
            >
              Corregir RUC
            </button>
            <button
              type="button"
              onClick={commitSave}
              className="px-3 py-1.5 text-xs font-bold text-white bg-[#B45309] hover:bg-[#92400E] rounded-lg cursor-pointer"
            >
              Guardar de todas formas
            </button>
          </div>
        </div>
      )}

      <div className="pt-2 flex justify-end">
        <button
          type="submit"
          disabled={loadingLogo}
          className="inline-flex items-center gap-2 px-5 py-2.5 text-xs font-bold text-white bg-[#F26B21] hover:bg-[#EA580C] disabled:opacity-60 rounded-xl cursor-pointer"
        >
          <Save className="w-4 h-4" />
          <span>Guardar Configuración de la Empresa</span>
        </button>
      </div>
    </form>
  );
}
