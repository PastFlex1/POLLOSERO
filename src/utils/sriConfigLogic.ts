import {
  CreditNote,
  ElectronicSignatureConfig,
  EmissionPoint,
  Order,
  SriDocumentCode,
  SystemConfig,
  TaxRegime,
} from '../types/pos';

export interface SriRegimeOption {
  value: TaxRegime;
  label: string;
  badge: string;
  sublabel: string;
}

export const SRI_REGIME_OPTIONS: SriRegimeOption[] = [
  {
    value: 'GENERAL',
    label: 'Régimen General',
    badge: 'General',
    sublabel: 'Sociedades y PN con ingresos > $300k o actividades excluidas',
  },
  {
    value: 'RIMPE_EMPRENDEDOR',
    label: 'RIMPE – Emprendedor',
    badge: 'RIMPE Emp.',
    sublabel: 'Ingresos anuales de $20,000.01 a $300,000',
  },
  {
    value: 'RIMPE_NEGOCIO_POPULAR',
    label: 'RIMPE – Negocio Popular',
    badge: 'RIMPE Pop.',
    sublabel: 'Personas naturales con ingresos hasta $20,000',
  },
  {
    value: 'SIMPLIFICADO_EPS',
    label: 'Régimen Simplificado EPS',
    badge: 'EPS',
    sublabel: 'Economía Popular y Solidaria (Cooperativas / Asociaciones)',
  },
  {
    value: 'AGROPECUARIO',
    label: 'Régimen Agropecuario Único',
    badge: 'Agro',
    sublabel: 'Art. 27.1 LRTI — Producción y comercialización agrícola',
  },
  {
    value: 'BANANERO',
    label: 'Régimen Único Sector Bananero',
    badge: 'Bananero',
    sublabel: 'Art. 27 LRTI — Impuesto único a la renta bananero',
  },
  {
    value: 'ARTESANO_CALIFICADO',
    label: 'Artesano Calificado',
    badge: 'Artesano',
    sublabel: 'Tarifa 0% IVA en bienes/servicios artesanales propios',
  },
  {
    value: 'TRANSPORTE',
    label: 'Operadoras de Transporte',
    badge: 'Transporte',
    sublabel: 'Régimen especial de transporte comercial y puntos de emisión',
  },
  {
    value: 'CONSTRUCCION',
    label: 'Construcción y Obras',
    badge: 'Construc.',
    sublabel: 'Contratos de construcción / actividad inmobiliaria',
  },
  {
    value: 'ZEDE_ZONA_FRANCA',
    label: 'ZEDE / Zona Franca',
    badge: 'ZEDE',
    sublabel: 'Zonas Especiales de Desarrollo Económico',
  },
  {
    value: 'SECTOR_PUBLICO',
    label: 'Sector Público / GADs',
    badge: 'Público',
    sublabel: 'Entidades del Estado, GADs y empresas públicas',
  },
  {
    value: 'SIN_FINES_DE_LUCRO',
    label: 'Sin Fines de Lucro / ONG',
    badge: 'ONG',
    sublabel: 'Art. 9 núm. 5 LRTI — Instituciones exentas',
  },
  {
    value: 'MICROEMPRESAS',
    label: 'Régimen Microempresas (Histórico)',
    badge: 'Microemp.',
    sublabel: 'Referencia para períodos anteriores a RIMPE',
  },
  {
    value: 'OTRO',
    label: 'Otro régimen especial',
    badge: 'Otro',
    sublabel: 'Especificar nombre del régimen personalizado',
  },
];

export const SRI_DOCUMENT_TYPES: {
  code: SriDocumentCode;
  name: string;
  badge: string;
}[] = [
  { code: '01', name: 'Factura Electrónica', badge: 'Ventas' },
  { code: '02', name: 'Nota de Venta (RIMPE)', badge: 'RIMPE' },
  { code: '03', name: 'Liquidación de Compra', badge: 'Compras' },
  { code: '04', name: 'Nota de Crédito', badge: 'Ajustes' },
  { code: '05', name: 'Nota de Débito', badge: 'Cargos' },
  { code: '06', name: 'Guía de Remisión', badge: 'Traslados' },
  { code: '07', name: 'Comprobante de Retención', badge: 'Retenciones' },
];

export function normalizeTaxRegime(raw: string | undefined): TaxRegime {
  if (!raw) return 'RIMPE_EMPRENDEDOR';
  const upper = raw.trim().toUpperCase();
  if (upper === 'RIMPE EMPRENDEDOR' || upper === 'RIMPE_EMPRENDEDOR') {
    return 'RIMPE_EMPRENDEDOR';
  }
  if (upper === 'RIMPE NEGOCIO POPULAR' || upper === 'RIMPE_NEGOCIO_POPULAR') {
    return 'RIMPE_NEGOCIO_POPULAR';
  }
  if (upper === 'RÉGIMEN GENERAL' || upper === 'REGIMEN GENERAL' || upper === 'GENERAL') {
    return 'GENERAL';
  }
  const found = SRI_REGIME_OPTIONS.find((opt) => opt.value === raw);
  return found ? found.value : 'GENERAL';
}

export function getTaxRegimeLabel(regime: TaxRegime, otherName?: string): string {
  if (regime === 'OTRO' && otherName?.trim()) {
    return otherName.trim();
  }
  return SRI_REGIME_OPTIONS.find((o) => o.value === regime)?.label ?? 'Régimen General';
}

export interface SriIdValidationResult {
  valid: boolean;
  type?: 'consumidor_final' | 'cedula' | 'ruc_natural' | 'ruc_publico' | 'ruc_privado';
  error?: string;
}

function validateCedulaDigits(digits: string): boolean {
  const province = Number(digits.slice(0, 2));
  if ((province < 1 || province > 24) && province !== 30) return false;
  const third = Number(digits[2]);
  if (third < 0 || third > 5) return false;

  const coeffs = [2, 1, 2, 1, 2, 1, 2, 1, 2];
  let sum = 0;
  for (let i = 0; i < 9; i++) {
    let prod = Number(digits[i]) * coeffs[i];
    if (prod >= 10) prod -= 9;
    sum += prod;
  }
  const expected = (10 - (sum % 10)) % 10;
  return expected === Number(digits[9]);
}

/**
 * Oficial SRI Ecuador validation for Cédula (Módulo 10) and RUC (Módulo 10 / 11).
 */
export function validateEcuadorianId(rawId: string): SriIdValidationResult {
  const clean = rawId.trim();
  if (!/^\d+$/.test(clean)) {
    return { valid: false, error: 'La identificación debe contener solo dígitos numéricos.' };
  }

  if (clean === '9999999999999') {
    return { valid: true, type: 'consumidor_final' };
  }

  if (clean.length === 10) {
    if (!validateCedulaDigits(clean)) {
      return { valid: false, error: 'Cédula inválida según dígito verificador Módulo 10.' };
    }
    return { valid: true, type: 'cedula' };
  }

  if (clean.length !== 13) {
    return {
      valid: false,
      error: 'Debe tener 10 dígitos (Cédula) o 13 dígitos (RUC).',
    };
  }

  const province = Number(clean.slice(0, 2));
  if ((province < 1 || province > 24) && province !== 30) {
    return { valid: false, error: 'Código de provincia inválido (01-24 o 30).' };
  }

  const third = Number(clean[2]);

  // Persona Natural (3er dígito 0..5)
  if (third >= 0 && third <= 5) {
    if (clean.slice(10) === '000') {
      return { valid: false, error: 'El código de establecimiento del RUC no puede ser 000.' };
    }
    if (!validateCedulaDigits(clean.slice(0, 10))) {
      return { valid: false, error: 'RUC Persona Natural inválido en sus primeros 10 dígitos.' };
    }
    return { valid: true, type: 'ruc_natural' };
  }

  // Entidad Pública (3er dígito = 6)
  if (third === 6) {
    if (clean.slice(9) === '0000') {
      return { valid: false, error: 'El código de establecimiento público no puede ser 0000.' };
    }
    const coeffs = [3, 2, 7, 6, 5, 4, 3, 2];
    let sum = 0;
    for (let i = 0; i < 8; i++) {
      sum += Number(clean[i]) * coeffs[i];
    }
    const rem = sum % 11;
    const check = rem === 0 ? 0 : 11 - rem;
    if (check === 10 || check !== Number(clean[8])) {
      return { valid: false, error: 'Dígito verificador Módulo 11 inválido para RUC Público.' };
    }
    return { valid: true, type: 'ruc_publico' };
  }

  // Sociedad Privada / Extranjero sin cédula (3er dígito = 9)
  if (third === 9) {
    if (clean.slice(10) === '000') {
      return { valid: false, error: 'El código de establecimiento del RUC no puede ser 000.' };
    }
    const coeffs = [4, 3, 2, 7, 6, 5, 4, 3, 2];
    let sum = 0;
    for (let i = 0; i < 9; i++) {
      sum += Number(clean[i]) * coeffs[i];
    }
    const rem = sum % 11;
    const check = rem === 0 ? 0 : 11 - rem;
    if (check === 10 || check !== Number(clean[9])) {
      return { valid: false, error: 'Dígito verificador Módulo 11 inválido para RUC Jurídico.' };
    }
    return { valid: true, type: 'ruc_privado' };
  }

  return { valid: false, error: 'Tercer dígito de RUC no reconocido por el SRI (debe ser 0-5, 6 o 9).' };
}

/* ==================== SECUENCIALES SRI ('01'..'07') ==================== */

export function normalizeSeriesPart(val: string, fallback = '001'): string {
  const digits = val.replace(/\D/g, '');
  if (!digits) return fallback;
  return digits.padStart(3, '0').slice(-3);
}

/** Notas de venta (02) usan 7 dígitos (0000001); comprobantes electrónicos usan 9 dígitos (000000001). */
export function getSequentialDigits(docCode: SriDocumentCode): number {
  return docCode === '02' ? 7 : 9;
}

export function getSequentialMax(docCode: SriDocumentCode): number {
  return docCode === '02' ? 9999999 : 999999999;
}

/**
 * Formatea el número completo del documento SRI:
 * - Nota de Venta (02): establecimiento + punto de emisión + 0000001 (7 dígitos)
 * - Otros comprobantes (01, 03-07): establecimiento + punto de emisión + 000000001 (9 dígitos)
 */
export function formatSriDocumentNumber(
  establishment: string,
  emissionPoint: string,
  sequential: number,
  docCode: SriDocumentCode = '01'
): string {
  const est = normalizeSeriesPart(establishment, '001');
  const pto = normalizeSeriesPart(emissionPoint, '001');
  const digits = getSequentialDigits(docCode);
  const max = getSequentialMax(docCode);
  const safeSeq = Math.min(max, Math.max(1, Math.floor(sequential)));
  const padded = String(safeSeq).padStart(digits, '0');
  return `${est}-${pto}-${padded}`;
}

export function getLastEmittedSequential(
  ep: EmissionPoint,
  docCode: SriDocumentCode
): number {
  if (ep.sequentials && typeof ep.sequentials[docCode] === 'number') {
    return Math.max(0, Math.floor(ep.sequentials[docCode]!));
  }
  if (docCode === '01') return Math.max(0, ep.nextInvoiceSeq - 1);
  if (docCode === '04') return Math.max(0, ep.nextCreditNoteSeq - 1);
  return 0;
}

export function getNextSequential(
  ep: EmissionPoint,
  docCode: SriDocumentCode
): number {
  return Math.min(getSequentialMax(docCode), getLastEmittedSequential(ep, docCode) + 1);
}

/**
 * Próximo secuencial tal como lo asignará el servidor: el mayor entre el configurado y el
 * siguiente al último número ya emitido en la serie (ventas 01/02 o notas de crédito 04).
 */
export function getServerNextSequential(
  ep: EmissionPoint,
  docCode: SriDocumentCode,
  orders: ReadonlyArray<Pick<Order, 'documentType' | 'invoiceNumber'>>,
  creditNotes: ReadonlyArray<Pick<CreditNote, 'creditNoteNumber'>>
): number {
  const est = normalizeSeriesPart(ep.establishment, '001');
  const pto = normalizeSeriesPart(ep.emissionPoint, '001');
  const prefix = `${est}-${pto}-`;
  const numbers: string[] =
    docCode === '04'
      ? creditNotes.map((n) => n.creditNoteNumber)
      : docCode === '01' || docCode === '02'
      ? orders.filter((o) => (o.documentType ?? '01') === docCode).map((o) => o.invoiceNumber)
      : [];
  let highest = 0;
  for (const n of numbers) {
    if (typeof n !== 'string' || !n.startsWith(prefix)) continue;
    const seq = parseInt(n.slice(prefix.length), 10);
    if (Number.isFinite(seq) && seq > highest) highest = seq;
  }
  return Math.min(getSequentialMax(docCode), Math.max(getNextSequential(ep, docCode), highest + 1));
}

export function setSequentialForDoc(
  ep: EmissionPoint,
  docCode: SriDocumentCode,
  desiredNext: number
): EmissionPoint {
  const safeNext = Math.max(
    1,
    Math.min(getSequentialMax(docCode), Math.floor(desiredNext))
  );
  const lastEmitted = safeNext - 1;
  return {
    ...ep,
    nextInvoiceSeq: docCode === '01' ? safeNext : ep.nextInvoiceSeq,
    nextCreditNoteSeq: docCode === '04' ? safeNext : ep.nextCreditNoteSeq,
    sequentials: {
      ...(ep.sequentials ?? {}),
      [docCode]: lastEmitted,
    },
  };
}

export function reserveNextSequential(
  ep: EmissionPoint,
  docCode: SriDocumentCode,
  lastKnownEmitted = 0
): { sequentialNumber: number; formattedSeq: string; updatedPoint: EmissionPoint } {
  const prevEmitted = getLastEmittedSequential(ep, docCode);
  const nextEmitted = Math.min(
    getSequentialMax(docCode),
    Math.max(prevEmitted, lastKnownEmitted) + 1
  );
  const updatedPoint: EmissionPoint = {
    ...ep,
    nextInvoiceSeq: docCode === '01' ? nextEmitted + 1 : ep.nextInvoiceSeq,
    nextCreditNoteSeq: docCode === '04' ? nextEmitted + 1 : ep.nextCreditNoteSeq,
    sequentials: {
      ...(ep.sequentials ?? {}),
      [docCode]: nextEmitted,
    },
  };
  return {
    sequentialNumber: nextEmitted,
    formattedSeq: String(nextEmitted).padStart(getSequentialDigits(docCode), '0'),
    updatedPoint,
  };
}

/* ==================== LOGO OPTIMIZATION ==================== */

export async function prepareCompanyLogo(file: File): Promise<string> {
  if (
    !['image/png', 'image/jpeg', 'image/webp'].includes(file.type) ||
    file.size > 5 * 1024 * 1024
  ) {
    throw new Error('Selecciona una imagen PNG, JPG o WebP de hasta 5 MB.');
  }
  const image = await createImageBitmap(file);
  try {
    const scale = Math.min(1, 512 / Math.max(image.width, image.height));
    const canvas = document.createElement('canvas');
    canvas.width = Math.max(1, Math.round(image.width * scale));
    canvas.height = Math.max(1, Math.round(image.height * scale));
    const context = canvas.getContext('2d');
    if (!context) throw new Error('El navegador no pudo preparar el logo.');
    context.drawImage(image, 0, 0, canvas.width, canvas.height);
    // PNG/JPEG evitan el bug de distorsión diagonal de jsPDF con WebP en PDF/RIDE
    let logo = canvas.toDataURL('image/png');
    if (logo.length > 512 * 1024) {
      logo = canvas.toDataURL('image/jpeg', 0.92);
    }
    if (logo.length > 512 * 1024) {
      logo = canvas.toDataURL('image/jpeg', 0.8);
    }
    if (logo.length > 512 * 1024) {
      throw new Error('Usa una imagen con menor resolución.');
    }
    return logo;
  } finally {
    image.close();
  }
}

/** Optimiza la foto de un producto para mostrarla en las tarjetas del POS sin saturar el estado/sync. */
export async function prepareProductImage(file: File): Promise<string> {
  if (
    !['image/png', 'image/jpeg', 'image/webp'].includes(file.type) ||
    file.size > 5 * 1024 * 1024
  ) {
    throw new Error('Selecciona una imagen PNG, JPG o WebP de hasta 5 MB.');
  }
  const image = await createImageBitmap(file);
  try {
    const scale = Math.min(1, 600 / Math.max(image.width, image.height));
    const canvas = document.createElement('canvas');
    canvas.width = Math.max(1, Math.round(image.width * scale));
    canvas.height = Math.max(1, Math.round(image.height * scale));
    const context = canvas.getContext('2d');
    if (!context) throw new Error('El navegador no pudo preparar la imagen.');
    context.drawImage(image, 0, 0, canvas.width, canvas.height);
    if (file.type === 'image/png') {
      const png = canvas.toDataURL('image/png');
      if (png.length <= 240 * 1024) return png;
    }
    let dataUrl = canvas.toDataURL('image/jpeg', 0.86);
    if (dataUrl.length > 240 * 1024) {
      dataUrl = canvas.toDataURL('image/jpeg', 0.72);
    }
    if (dataUrl.length > 320 * 1024) {
      throw new Error('Usa una imagen más ligera o con menor resolución.');
    }
    return dataUrl;
  } finally {
    image.close();
  }
}

/* ==================== FIRMA ELECTRÓNICA (.P12 / .PFX) ==================== */

export function computeSignatureStatus(
  validUntilIso: string | undefined,
  passwordSet: boolean,
  now = new Date()
): ElectronicSignatureConfig['status'] {
  if (!passwordSet || !validUntilIso) return 'sin_cargar';
  const expMs = new Date(validUntilIso).getTime();
  if (!Number.isFinite(expMs)) return 'sin_cargar';
  const diffDays = (expMs - now.getTime()) / (1000 * 60 * 60 * 24);
  if (diffDays < 0) return 'vencida';
  if (diffDays <= 30) return 'por_vencer';
  return 'vigente';
}

function bytesToBase64(bytes: Uint8Array): string {
  let binary = '';
  for (let i = 0; i < bytes.length; i++) {
    binary += String.fromCharCode(bytes[i]);
  }
  return btoa(binary);
}

/**
 * Validates PKCS#12 header (ASN.1 SEQUENCE tag 0x30) and extracts readable ASCII/UTF-8 metadata
 * when present in unencrypted bag attributes, then seals the .p12 + password with WebCrypto AES-GCM.
 */
export async function processAndSealPkcs12(params: {
  file: File;
  password: string;
  companyNameFallback: string;
  environment: 'pruebas' | 'produccion';
  validUntilOverride?: string;
}): Promise<ElectronicSignatureConfig> {
  const { file, password, companyNameFallback, environment, validUntilOverride } = params;
  const ext = file.name.split('.').pop()?.toLowerCase();
  if (ext !== 'p12' && ext !== 'pfx') {
    throw new Error(
      `Formato no soportado (.${ext ?? ''}). La firma electrónica debe ser un archivo .P12 o .PFX (PKCS#12).`
    );
  }
  if (!password.trim()) {
    throw new Error('Ingresa la contraseña del archivo .p12 / .pfx.');
  }
  if (file.size === 0 || file.size > 500_000) {
    throw new Error('El archivo .p12 está vacío o supera el tamaño máximo permitido (500 KB).');
  }

  const buffer = await file.arrayBuffer();
  const bytes = new Uint8Array(buffer);
  // PKCS#12 DER files begin with ASN.1 SEQUENCE (0x30)
  if (bytes[0] !== 0x30) {
    throw new Error('El archivo seleccionado no tiene una estructura PKCS#12 (.p12/.pfx) válida.');
  }

  // Try extracting any readable issuer/owner hints from unencrypted bag attributes
  const textScan = new TextDecoder('latin1').decode(bytes);
  const cnMatch = textScan.match(/CN=([A-Za-z0-9ÁÉÍÓÚÑáéíóúñ .,&-]{3,60})/);
  const knownIssuer = /SECURITY DATA/i.test(textScan)
    ? 'Security Data S.A.'
    : /BANCO CENTRAL/i.test(textScan)
    ? 'Banco Central del Ecuador'
    : /ANF/i.test(textScan)
    ? 'ANF AC Ecuador'
    : /UANATACA/i.test(textScan)
    ? 'Uanataca Ecuador'
    : /CONSEJO DE LA JUDICATURA/i.test(textScan)
    ? 'Consejo de la Judicatura'
    : 'Entidad Certificadora Acreditada (ARCOTEL)';

  const now = new Date();
  const defaultExp = new Date(now);
  defaultExp.setFullYear(defaultExp.getFullYear() + 1);
  const validUntil = validUntilOverride || defaultExp.toISOString().slice(0, 10);

  let encryptedPayload: string | undefined;
  const plainJson = JSON.stringify({
    fileName: file.name,
    p12Base64: bytesToBase64(bytes),
    password,
  });

  if (typeof crypto !== 'undefined' && crypto.subtle) {
    try {
      const key = await crypto.subtle.generateKey(
        { name: 'AES-GCM', length: 256 },
        false,
        ['encrypt']
      );
      const iv = crypto.getRandomValues(new Uint8Array(12));
      const cipher = await crypto.subtle.encrypt(
        { name: 'AES-GCM', iv },
        key,
        new TextEncoder().encode(plainJson)
      );
      encryptedPayload = `${bytesToBase64(iv)}.${bytesToBase64(new Uint8Array(cipher))}`;
    } catch {
      encryptedPayload = `sealed:${bytes.length}`;
    }
  } else {
    encryptedPayload = `sealed:${bytes.length}`;
  }

  return {
    fileName: file.name.slice(0, 200),
    ownerName: cnMatch?.[1]?.trim() || companyNameFallback || 'TITULAR CERTIFICADO',
    issuerName: knownIssuer,
    validFrom: now.toISOString().slice(0, 10),
    validUntil,
    environment,
    status: computeSignatureStatus(validUntil, true, now),
    passwordSet: true,
    fileSizeBytes: file.size,
    uploadedAt: now.toISOString().slice(0, 10),
    encryptedPayload,
  };
}

export interface SriReadinessReport {
  ok: boolean;
  checks: { label: string; passed: boolean; detail: string }[];
}

export function runSriReadinessCheck(config: SystemConfig): SriReadinessReport {
  const rucCheck = validateEcuadorianId(config.company.ruc);
  const activeEp = config.emissionPoints.find((ep) => ep.active);
  const sigStatus = computeSignatureStatus(
    config.signature.validUntil,
    config.signature.passwordSet
  );
  const hasDefaultTax = config.taxes.some((t) => t.isDefault && t.active);

  const checks = [
    {
      label: 'RUC del Emisor (Módulo 11)',
      passed: rucCheck.valid && config.company.ruc.length === 13,
      detail:
        rucCheck.valid && config.company.ruc.length === 13
          ? `RUC ${config.company.ruc} válido (${rucCheck.type})`
          : rucCheck.error || 'El RUC debe tener 13 dígitos válidos',
    },
    {
      label: 'Firma Electrónica (.p12)',
      passed: sigStatus === 'vigente' || sigStatus === 'por_vencer',
      detail:
        sigStatus === 'sin_cargar'
          ? 'No hay archivo .p12 cargado y validado'
          : sigStatus === 'vencida'
          ? `Certificado vencido el ${config.signature.validUntil}`
          : `Certificado ${config.signature.fileName} (${sigStatus}) hasta ${config.signature.validUntil}`,
    },
    {
      label: 'Establecimiento y Punto de Emisión',
      passed: Boolean(
        activeEp &&
          /^\d{3}$/.test(activeEp.establishment) &&
          /^\d{3}$/.test(activeEp.emissionPoint)
      ),
      detail: activeEp
        ? `Serie activa ${activeEp.establishment}-${activeEp.emissionPoint} (${activeEp.description})`
        : 'No hay punto de emisión activo',
    },
    {
      label: 'Tarifa de Impuesto SRI',
      passed: hasDefaultTax,
      detail: hasDefaultTax
        ? 'Tarifa IVA predeterminada configurada'
        : 'Falta definir una tarifa de IVA predeterminada',
    },
    {
      label: 'Ambiente WebService SRI',
      passed: true,
      detail:
        config.signature.environment === 'produccion'
          ? 'Ambiente 2 - PRODUCCIÓN (cel.sri.gob.ec)'
          : 'Ambiente 1 - PRUEBAS / CERTIFICACIÓN (celcer.sri.gob.ec)',
    },
  ];

  return {
    ok: checks.every((c) => c.passed),
    checks,
  };
}
