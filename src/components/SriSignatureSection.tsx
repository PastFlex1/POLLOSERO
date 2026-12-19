import {
  AlertCircle,
  CheckCircle2,
  Eye,
  EyeOff,
  FileCheck,
  Lock,
  RefreshCw,
  ShieldCheck,
  Trash2,
  UploadCloud,
  Wifi,
} from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import { SystemConfig } from '../types/pos';
import {
  deleteServerSriCertificate,
  getServerSriCertificate,
  testSriServerConnection,
  uploadServerSriCertificate,
} from '../utils/sriApiClient';
import {
  computeSignatureStatus,
  processAndSealPkcs12,
  runSriReadinessCheck,
  SriReadinessReport,
} from '../utils/sriConfigLogic';
import { CustomDatePicker } from './ui/CustomDatePicker';
import { CustomSelect } from './ui/CustomSelect';

interface SriSignatureSectionProps {
  config: SystemConfig;
  onUpdateConfig: (updater: (prev: SystemConfig) => SystemConfig, toast?: string) => void;
}

export function SriSignatureSection({ config, onUpdateConfig }: SriSignatureSectionProps) {
  const { signature, company } = config;
  const [selectedFile, setSelectedFile] = useState<File | null>(null);
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [validUntilOverride, setValidUntilOverride] = useState(signature.validUntil || '');
  const [isDragging, setIsDragging] = useState(false);
  const [isProcessing, setIsProcessing] = useState(false);
  const [errorMsg, setErrorMsg] = useState('');
  const [successMsg, setSuccessMsg] = useState('');
  const [confirmRemove, setConfirmRemove] = useState(false);
  const [readiness, setReadiness] = useState<SriReadinessReport | null>(null);
  const [serverVaultLoaded, setServerVaultLoaded] = useState<boolean | null>(null);
  const [testingConn, setTestingConn] = useState(false);
  const [connResult, setConnResult] = useState<{ ok: boolean; message: string } | null>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    getServerSriCertificate().then((meta) => {
      setServerVaultLoaded(Boolean(meta));
    });
  }, []);

  const liveStatus = computeSignatureStatus(signature.validUntil, signature.passwordSet);
  const hasCert = liveStatus !== 'sin_cargar' && Boolean(signature.fileName);

  const pickFile = (file: File) => {
    setErrorMsg('');
    setSuccessMsg('');
    const ext = file.name.split('.').pop()?.toLowerCase();
    if (ext !== 'p12' && ext !== 'pfx') {
      setErrorMsg(
        `Formato no soportado (.${ext ?? ''}). La firma electrónica debe ser un archivo .P12 o .PFX (PKCS#12).`
      );
      return;
    }
    setSelectedFile(file);
  };

  const handleUploadAndValidate = async () => {
    if (!selectedFile) return;
    setErrorMsg('');
    setSuccessMsg('');
    setIsProcessing(true);
    try {
      const sealed = await processAndSealPkcs12({
        file: selectedFile,
        password,
        companyNameFallback: company.legalName || company.commercialName,
        environment: signature.environment,
        validUntilOverride: validUntilOverride || undefined,
      });

      const buffer = await selectedFile.arrayBuffer();
      const bytes = new Uint8Array(buffer);
      let binary = '';
      for (let i = 0; i < bytes.length; i++) {
        binary += String.fromCharCode(bytes[i]);
      }
      const p12Base64 = btoa(binary);

      const serverRes = await uploadServerSriCertificate({
        fileName: selectedFile.name,
        p12Base64,
        password,
      });

      if (!serverRes.ok || !serverRes.certificate) {
        throw new Error(
          serverRes.error || 'El servidor no pudo abrir el certificado .p12 con esa contraseña.'
        );
      }

      const certMeta = serverRes.certificate;
      const validFrom = certMeta.validFrom.slice(0, 10);
      const validUntil = validUntilOverride || certMeta.validTo.slice(0, 10);
      const finalSig = {
        ...sealed,
        ownerName: certMeta.commonName || sealed.ownerName,
        issuerName: certMeta.issuer || sealed.issuerName,
        validFrom,
        validUntil,
        status: computeSignatureStatus(validUntil, true),
      };

      onUpdateConfig(
        (prev) => ({
          ...prev,
          signature: finalSig,
        }),
        `Firma "${finalSig.fileName}" validada y guardada en servidor.`
      );
      setServerVaultLoaded(true);
      setSelectedFile(null);
      setPassword('');
      setValidUntilOverride(validUntil);
      setSuccessMsg(
        `Certificado real de ${finalSig.ownerName} (${finalSig.issuerName}) verificado y cifrado en el servidor (vigente hasta ${validUntil}).`
      );
    } catch (err) {
      setErrorMsg((err as Error).message || 'Error al procesar el archivo .p12.');
    } finally {
      setIsProcessing(false);
    }
  };

  const handleRemove = async () => {
    await deleteServerSriCertificate().catch(() => false);
    setServerVaultLoaded(false);
    onUpdateConfig(
      (prev) => ({
        ...prev,
        signature: {
          ...prev.signature,
          fileName: '',
          ownerName: '',
          issuerName: '',
          validFrom: undefined,
          validUntil: '',
          status: 'sin_cargar',
          passwordSet: false,
          fileSizeBytes: undefined,
          uploadedAt: undefined,
          encryptedPayload: undefined,
        },
      }),
      'Firma electrónica eliminada.'
    );
    setConfirmRemove(false);
    setSuccessMsg('Certificado eliminado de la configuración y del servidor.');
  };

  const handleTestSri = async () => {
    setTestingConn(true);
    setConnResult(null);
    const localReport = runSriReadinessCheck(config);
    const envCode = signature.environment === 'produccion' ? '2' : '1';
    try {
      const vaultMeta = await getServerSriCertificate();
      const loaded = Boolean(vaultMeta);
      setServerVaultLoaded(loaded);
      const soapConn = await testSriServerConnection(envCode);
      setConnResult(soapConn);
      setReadiness({
        ok: localReport.ok && loaded && soapConn.ok,
        checks: [
          ...localReport.checks,
          {
            label: 'Certificado XAdES-BES en Servidor',
            passed: loaded,
            detail: loaded
              ? `Cargado en bóveda del servidor (${vaultMeta?.commonName})`
              : 'No cargado en servidor. Sube nuevamente tu archivo .p12 con su clave.',
          },
          {
            label: 'Conectividad Web Service SRI',
            passed: soapConn.ok,
            detail: soapConn.message,
          },
        ],
      });
    } catch (err) {
      setReadiness(localReport);
      setConnResult({
        ok: false,
        message: (err as Error).message || 'Error de conexión con servidor local.',
      });
    } finally {
      setTestingConn(false);
    }
  };

  return (
    <div className="space-y-5">
      <div>
        <h2 className="text-lg font-bold text-[#18181B]">Firma Electrónica (.P12 / .PFX)</h2>
        <p className="text-xs text-[#6B7280]">
          Certificado digital XAdES-BES para firmar facturas, notas de crédito, retenciones y guías de remisión ante el SRI.
        </p>
      </div>

      {successMsg && (
        <div className="p-3 bg-[#F0FDF4] border border-[#BBF7D0] text-[#15803D] text-xs rounded-xl flex items-center gap-2">
          <CheckCircle2 className="w-4 h-4 shrink-0" />
          <span className="font-semibold">{successMsg}</span>
        </div>
      )}

      {errorMsg && (
        <div role="alert" className="p-3 bg-[#FEF2F2] border border-[#FECACA] text-[#B91C1C] text-xs rounded-xl flex items-center gap-2">
          <AlertCircle className="w-4 h-4 shrink-0" />
          <span className="font-semibold">{errorMsg}</span>
        </div>
      )}

      {/* Active Certificate Card */}
      {hasCert && (
        <div
          className={`rounded-2xl border p-4 space-y-3 ${
            liveStatus === 'vencida'
              ? 'bg-[#FEF2F2] border-[#FECACA]'
              : liveStatus === 'por_vencer'
              ? 'bg-[#FFFBEB] border-[#FDE68A]'
              : 'bg-[#F0FDF4] border-[#BBF7D0]'
          }`}
        >
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div className="flex items-center gap-3 min-w-0">
              <div className="w-10 h-10 rounded-xl bg-white border border-[#E5E7EB] text-[#15803D] flex items-center justify-center shrink-0">
                <FileCheck className="w-5 h-5" aria-hidden="true" />
              </div>
              <div className="min-w-0">
                <div className="flex items-center gap-2 flex-wrap">
                  <span className="font-bold text-sm text-[#18181B] break-words">
                    {signature.ownerName || signature.fileName}
                  </span>
                  <span
                    className={`px-2 py-0.5 text-[10px] font-bold rounded-md ${
                      liveStatus === 'vencida'
                        ? 'bg-[#FEE2E2] text-[#B91C1C]'
                        : liveStatus === 'por_vencer'
                        ? 'bg-[#FEF3C7] text-[#B45309]'
                        : 'bg-[#DCFCE7] text-[#15803D]'
                    }`}
                  >
                    {liveStatus === 'vencida'
                      ? 'VENCIDA'
                      : liveStatus === 'por_vencer'
                      ? 'POR VENCER'
                      : 'VIGENTE'}
                  </span>
                </div>
                <p className="text-[11px] text-[#4B5563] mt-0.5 break-words">
                  Emisor: {signature.issuerName || 'ARCOTEL'} · Vigente hasta{' '}
                  <span className="font-mono font-semibold">{signature.validUntil}</span> ·{' '}
                  <span className="font-mono">{signature.fileName}</span>
                </p>
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-2 shrink-0">
              <button
                type="button"
                onClick={handleTestSri}
                disabled={testingConn}
                className="px-3 py-1.5 bg-white hover:bg-[#F9FAFB] text-[#18181B] border border-[#D1D5DB] text-xs font-bold rounded-xl inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-60"
              >
                <Wifi className={`w-3.5 h-3.5 ${testingConn ? 'animate-pulse text-[#F26B21]' : ''}`} aria-hidden="true" />
                <span>{testingConn ? 'Probando SRI...' : 'Probar con el SRI'}</span>
              </button>

              {confirmRemove ? (
                <button
                  type="button"
                  onClick={handleRemove}
                  className="px-3 py-1.5 bg-[#B91C1C] hover:bg-[#991B1B] text-white text-xs font-bold rounded-xl inline-flex items-center gap-1.5 cursor-pointer"
                >
                  <span>Confirmar eliminación</span>
                </button>
              ) : (
                <button
                  type="button"
                  onClick={() => setConfirmRemove(true)}
                  className="px-3 py-1.5 bg-[#FEF2F2] hover:bg-[#FEE2E2] text-[#B91C1C] border border-[#FECACA] text-xs font-bold rounded-xl inline-flex items-center gap-1.5 cursor-pointer"
                >
                  <Trash2 className="w-3.5 h-3.5" aria-hidden="true" />
                  <span>Eliminar</span>
                </button>
              )}
            </div>
          </div>

          <p className="text-[11px] text-[#4B5563] flex items-center gap-1.5 flex-wrap">
            <Lock className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
            <span>
              {serverVaultLoaded
                ? 'Certificado validado y listo en la bóveda cifrada del servidor para firma XAdES-BES automática.'
                : 'Aún no cargado en la bóveda activa del servidor: vuelve a seleccionar tu .p12 e ingresa tu clave para habilitar la firma automática SRI.'}
            </span>
          </p>
          {connResult && !readiness && (
            <p className={`text-[11px] font-semibold ${connResult.ok ? 'text-[#15803D]' : 'text-[#B91C1C]'}`}>
              {connResult.message}
            </p>
          )}
        </div>
      )}

      {/* SRI Readiness Report */}
      {readiness && (
        <div className="bg-white border border-[#E5E7EB] rounded-2xl p-4 space-y-2.5">
          <div className="flex items-center justify-between gap-2">
            <p className="text-xs font-bold text-[#18181B]">
              Diagnóstico de emisión electrónica SRI
            </p>
            <span
              className={`text-[11px] font-bold px-2 py-0.5 rounded ${
                readiness.ok
                  ? 'bg-[#DCFCE7] text-[#15803D]'
                  : 'bg-[#FEF3C7] text-[#B45309]'
              }`}
            >
              {readiness.ok ? 'Listo para emitir' : 'Requiere atención'}
            </span>
          </div>
          <ul className="divide-y divide-[#F3F4F6] text-xs">
            {readiness.checks.map((c) => (
              <li key={c.label} className="py-2 flex items-start justify-between gap-3">
                <div className="min-w-0">
                  <p className="font-semibold text-[#18181B]">{c.label}</p>
                  <p className="text-[11px] text-[#6B7280]">{c.detail}</p>
                </div>
                <span
                  className={`font-mono text-[11px] font-bold shrink-0 ${
                    c.passed ? 'text-[#15803D]' : 'text-[#B91C1C]'
                  }`}
                >
                  {c.passed ? 'OK' : 'REVISAR'}
                </span>
              </li>
            ))}
          </ul>
        </div>
      )}

      {/* Environment & Expiration Controls */}
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
        <div>
          <label htmlFor="sig-env" className="block text-xs font-semibold text-[#4B5563] mb-1">
            Ambiente SRI
          </label>
          <CustomSelect
            id="sig-env"
            value={signature.environment}
            onChange={(val) =>
              onUpdateConfig(
                (prev) => ({
                  ...prev,
                  signature: {
                    ...prev.signature,
                    environment: val as 'pruebas' | 'produccion',
                  },
                }),
                'Ambiente SRI actualizado.'
              )
            }
            options={[
              {
                value: 'produccion',
                label: '2 - Producción',
                badge: 'Oficial',
                sublabel: 'Comprobantes con validez tributaria',
              },
              {
                value: 'pruebas',
                label: '1 - Pruebas / Certificación',
                badge: 'Pruebas',
                sublabel: 'Ambiente de certificación SRI',
              },
            ]}
          />
        </div>

        <div>
          <label htmlFor="sig-exp" className="block text-xs font-semibold text-[#4B5563] mb-1">
            Fecha de vencimiento del certificado
          </label>
          <CustomDatePicker
            id="sig-exp"
            value={validUntilOverride || signature.validUntil}
            onChange={(val) => {
              setValidUntilOverride(val);
              if (hasCert) {
                onUpdateConfig((prev) => ({
                  ...prev,
                  signature: {
                    ...prev.signature,
                    validUntil: val,
                    status: computeSignatureStatus(val, prev.signature.passwordSet),
                  },
                }));
              }
            }}
          />
        </div>
      </div>

      {/* Drag & Drop PKCS#12 Uploader */}
      <div className="space-y-3">
        <div
          onDragOver={(e) => {
            e.preventDefault();
            setIsDragging(true);
          }}
          onDragLeave={() => setIsDragging(false)}
          onDrop={(e) => {
            e.preventDefault();
            setIsDragging(false);
            const dropped = e.dataTransfer.files?.[0];
            if (dropped) pickFile(dropped);
          }}
          onClick={() => fileInputRef.current?.click()}
          role="button"
          tabIndex={0}
          onKeyDown={(e) => {
            if (e.key === 'Enter' || e.key === ' ') {
              e.preventDefault();
              fileInputRef.current?.click();
            }
          }}
          className={`border-2 border-dashed rounded-2xl p-5 text-center cursor-pointer flex flex-col items-center justify-center gap-2 transition-colors ${
            isDragging
              ? 'border-[#F26B21] bg-[#FFF3EC]'
              : 'border-[#D1D5DB] hover:border-[#F26B21] bg-[#F9FAFB]'
          }`}
        >
          <input
            ref={fileInputRef}
            type="file"
            accept=".p12,.pfx,application/x-pkcs12,application/pkcs12"
            onChange={(e) => {
              const picked = e.target.files?.[0];
              if (picked) pickFile(picked);
              e.target.value = '';
            }}
            className="hidden"
          />
          <UploadCloud className="w-6 h-6 text-[#F26B21]" aria-hidden="true" />
          <p className="text-sm font-bold text-[#18181B]">
            {selectedFile
              ? selectedFile.name
              : hasCert
              ? 'Reemplazar firma: selecciona o arrastra otro .p12 / .pfx'
              : 'Selecciona o arrastra tu archivo .p12 o .pfx'}
          </p>
          <p className="text-xs text-[#6B7280]">
            Se valida la estructura PKCS#12 y se sella localmente con AES-256-GCM.
          </p>
        </div>

        {selectedFile && (
          <div className="flex flex-col sm:flex-row gap-2.5 sm:items-end bg-[#F9FAFB] border border-[#E5E7EB] rounded-xl p-3.5">
            <div className="flex-1">
              <label
                htmlFor="sig-p12-pass"
                className="text-xs font-bold text-[#374151] flex items-center gap-1.5 mb-1"
              >
                <Lock className="w-3.5 h-3.5 text-[#F26B21]" aria-hidden="true" />
                <span>Contraseña del archivo .p12</span>
              </label>
              <div className="relative">
                <input
                  id="sig-p12-pass"
                  type={showPassword ? 'text' : 'password'}
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  autoComplete="off"
                  placeholder="Ingresa la contraseña de tu firma"
                  className="w-full pl-3 pr-10 py-2 bg-white rounded-lg border border-[#D1D5DB] font-mono text-xs focus:outline-none focus:border-[#F26B21]"
                />
                <button
                  type="button"
                  onClick={() => setShowPassword((prev) => !prev)}
                  aria-label={showPassword ? 'Ocultar contraseña' : 'Mostrar contraseña'}
                  className="absolute right-2 top-1/2 -translate-y-1/2 text-[#6B7280] hover:text-[#18181B] p-1 cursor-pointer"
                >
                  {showPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                </button>
              </div>
            </div>
            <button
              type="button"
              onClick={handleUploadAndValidate}
              disabled={isProcessing}
              className="px-4 py-2 bg-[#F26B21] hover:bg-[#EA580C] text-white text-xs font-bold rounded-lg inline-flex items-center justify-center gap-1.5 cursor-pointer disabled:opacity-60 whitespace-nowrap"
            >
              {isProcessing ? (
                <RefreshCw className="w-3.5 h-3.5 animate-spin" />
              ) : (
                <ShieldCheck className="w-3.5 h-3.5" />
              )}
              <span>Validar y guardar firma</span>
            </button>
          </div>
        )}
      </div>
    </div>
  );
}
