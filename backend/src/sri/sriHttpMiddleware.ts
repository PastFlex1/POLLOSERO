import type { IncomingMessage, ServerResponse } from 'http';
import type { DatabaseSync } from 'node:sqlite';
import { authenticate } from '../auth/middleware.ts';
import type { Role } from '../auth/sessions.ts';
import {
  checkSriAuthorization,
  deleteCertificateFromVault,
  emitFacturaSriBackend,
  emitNotaCreditoSriBackend,
  getCertificateMetaFromVault,
  saveCertificateToVault,
  testSriSoapConnection,
  type SriCreditNotePayload,
  type SriEnvCode,
  type SriInvoicePayload,
} from './sriElectronicService';
import {
  consultarIdentificacionSriBackend,
  consultarRucSriBackend,
} from './sriLookupService';

type NextFn = (err?: unknown) => void;

function sendJson(res: ServerResponse, statusCode: number, body: unknown): void {
  res.statusCode = statusCode;
  res.setHeader('Content-Type', 'application/json; charset=utf-8');
  res.end(JSON.stringify(body));
}

class HttpError extends Error {
  constructor(public statusCode: number, message: string) {
    super(message);
  }
}

const MAX_BODY_BYTES = 5 * 1024 * 1024; // 5 MB (un .p12 en Base64 pesa mucho menos)

async function readJsonBody<T = Record<string, unknown>>(
  req: IncomingMessage & { body?: unknown }
): Promise<T> {
  if (req.body && typeof req.body === 'object') {
    return req.body as T;
  }
  const chunks: Buffer[] = [];
  let total = 0;
  for await (const chunk of req) {
    const buf = typeof chunk === 'string' ? Buffer.from(chunk) : (chunk as Buffer);
    total += buf.length;
    if (total > MAX_BODY_BYTES) {
      throw new HttpError(413, 'El cuerpo de la solicitud excede el tamaño máximo permitido.');
    }
    chunks.push(buf);
  }
  const raw = Buffer.concat(chunks).toString('utf8').trim();
  if (!raw) return {} as T;
  try {
    return JSON.parse(raw) as T;
  } catch {
    throw new HttpError(400, 'JSON inválido.');
  }
}

function isRecord(v: unknown): v is Record<string, unknown> {
  return typeof v === 'object' && v !== null && !Array.isArray(v);
}

const isNum = (v: unknown): v is number => typeof v === 'number' && Number.isFinite(v);

function validateEmissionPayload(body: unknown, kind: 'invoice' | 'credit-note'): void {
  if (!isRecord(body)) throw new HttpError(400, 'Payload inválido.');
  if (body.ambiente !== '1' && body.ambiente !== '2') {
    throw new HttpError(400, "El campo 'ambiente' debe ser '1' (pruebas) o '2' (producción).");
  }
  const forced = process.env.SRI_FORCE_AMBIENTE;
  if ((forced === '1' || forced === '2') && body.ambiente !== forced) {
    throw new HttpError(403, `Este servidor solo permite emitir en ambiente ${forced}.`);
  }
  for (const k of ['estab', 'ptoEmi'] as const) {
    if (typeof body[k] !== 'string' || !/^\d{1,3}$/.test(body[k] as string)) {
      throw new HttpError(400, `Campo '${k}' inválido.`);
    }
  }
  if (!(typeof body.secuencial === 'string' || typeof body.secuencial === 'number') ||
      !/^\d{1,9}$/.test(String(body.secuencial))) {
    throw new HttpError(400, "Campo 'secuencial' inválido.");
  }
  const company = body.company;
  if (!isRecord(company) || typeof company.ruc !== 'string' || !/^\d{13}$/.test(company.ruc.replace(/\D/g, '')) ||
      typeof company.razonSocial !== 'string' || typeof company.dirMatriz !== 'string') {
    throw new HttpError(400, 'Datos de la empresa inválidos.');
  }
  const buyer = body.buyer;
  if (!isRecord(buyer) || typeof buyer.identificacion !== 'string' || typeof buyer.razonSocial !== 'string') {
    throw new HttpError(400, 'Datos del comprador inválidos.');
  }
  if (!isNum(body.totalSinImpuestos) || body.totalSinImpuestos < 0) {
    throw new HttpError(400, "Campo 'totalSinImpuestos' inválido.");
  }
  const total = kind === 'invoice' ? body.importeTotal : body.valorModificacion;
  if (!isNum(total) || total < 0) {
    throw new HttpError(400, 'Total del comprobante inválido.');
  }
  if (!Array.isArray(body.items) || body.items.length === 0 || body.items.length > 500) {
    throw new HttpError(400, 'El comprobante debe tener entre 1 y 500 ítems.');
  }
  for (const it of body.items) {
    if (!isRecord(it) || !isNum(it.cantidad) || it.cantidad <= 0 || !isNum(it.precioUnitario) ||
        it.precioUnitario < 0 || typeof it.descripcion !== 'string') {
      throw new HttpError(400, 'Ítem del comprobante inválido.');
    }
  }
  if (kind === 'credit-note') {
    if (typeof body.numDocModificado !== 'string' || typeof body.motivo !== 'string' ||
        typeof body.fechaEmisionDocSustento !== 'string') {
      throw new HttpError(400, 'Datos del documento modificado inválidos.');
    }
  }
}

const ADMIN_ONLY: Role[] = ['Administrador'];
const EMITTERS: Role[] = ['Administrador', 'Cajero'];

/**
 * Autorización por sesión: toda ruta /api/sri/* exige un token Bearer válido.
 * Gestión del certificado (POST/DELETE): solo Administrador. Emisión y consulta de
 * autorización: Administrador o Cajero. Consultas, metadatos del certificado y prueba
 * de conexión: cualquier usuario con sesión.
 */
function requiredRoles(pathname: string, method: string | undefined): Role[] | 'any' {
  if (pathname === '/api/sri/certificate' && (method === 'POST' || method === 'DELETE')) {
    return ADMIN_ONLY;
  }
  if (
    pathname === '/api/sri/emit-invoice' ||
    pathname === '/api/sri/emit-credit-note' ||
    pathname === '/api/sri/check-authorization'
  ) {
    return EMITTERS;
  }
  return 'any';
}

export function createSriApiMiddleware(db: DatabaseSync) {
  return async (
    req: IncomingMessage & { body?: unknown },
    res: ServerResponse,
    next: NextFn
  ) => {
    const rawUrl = req.url || '';
    const parsed = new URL(rawUrl, 'http://localhost');
    const pathname = parsed.pathname;

    if (!pathname.startsWith('/api/sri/')) {
      next();
      return;
    }

    const user = authenticate(db, req);
    if (!user) {
      sendJson(res, 401, { ok: false, success: false, found: false, error: 'No autorizado' });
      return;
    }
    const roles = requiredRoles(pathname, req.method);
    if (roles !== 'any' && !roles.includes(user.role)) {
      sendJson(res, 403, { ok: false, success: false, error: 'Permiso denegado' });
      return;
    }

    try {
      // 1. Consulta RUC / Cédula / Pasaporte
      if (pathname === '/api/sri/consultar' || pathname === '/api/sri/ruc') {
        if (req.method !== 'GET') {
          sendJson(res, 405, {
            success: false,
            found: false,
            error: 'Method not allowed',
          });
          return;
        }
        const idParam =
          parsed.searchParams.get('identificacion') ||
          parsed.searchParams.get('ruc') ||
          parsed.searchParams.get('documento') ||
          '';
        const result =
          pathname === '/api/sri/ruc'
            ? await consultarRucSriBackend(idParam)
            : await consultarIdentificacionSriBackend(idParam);
        sendJson(res, result.success ? 200 : 404, result);
        return;
      }

      // 2. Certificado .P12 / .PFX en bóveda cifrada del servidor
      if (pathname === '/api/sri/certificate') {
        if (req.method === 'GET') {
          const meta = getCertificateMetaFromVault();
          sendJson(res, 200, { ok: true, certificate: meta });
          return;
        }
        if (req.method === 'POST') {
          const body = await readJsonBody<{
            fileName?: string;
            p12Base64?: string;
            password?: string;
          }>(req);
          if (!body.p12Base64 || !body.password) {
            sendJson(res, 400, {
              ok: false,
              error: 'Falta el archivo .p12 (Base64) o la contraseña.',
            });
            return;
          }
          const meta = saveCertificateToVault(
            body.fileName || 'certificado.p12',
            body.p12Base64,
            body.password
          );
          sendJson(res, 200, { ok: true, certificate: meta });
          return;
        }
        if (req.method === 'DELETE') {
          const deleted = deleteCertificateFromVault();
          sendJson(res, 200, { ok: true, deleted });
          return;
        }
        sendJson(res, 405, { ok: false, error: 'Method not allowed' });
        return;
      }

      // 3. Prueba de conectividad SOAP con el SRI
      if (pathname === '/api/sri/test-connection') {
        if (req.method !== 'POST') {
          sendJson(res, 405, { ok: false, error: 'Method not allowed' });
          return;
        }
        const body = await readJsonBody<{ ambiente?: SriEnvCode }>(req);
        const ambiente: SriEnvCode = body.ambiente === '2' ? '2' : '1';
        const result = await testSriSoapConnection(ambiente);
        sendJson(res, result.ok ? 200 : 502, result);
        return;
      }

      // 4. Emisión Factura Electrónica (01)
      if (pathname === '/api/sri/emit-invoice') {
        if (req.method !== 'POST') {
          sendJson(res, 405, { ok: false, error: 'Method not allowed' });
          return;
        }
        const body = await readJsonBody<SriInvoicePayload>(req);
        validateEmissionPayload(body, 'invoice');
        const result = await emitFacturaSriBackend(body);
        sendJson(res, 200, result);
        return;
      }

      // 5. Emisión Nota de Crédito Electrónica (04)
      if (pathname === '/api/sri/emit-credit-note') {
        if (req.method !== 'POST') {
          sendJson(res, 405, { ok: false, error: 'Method not allowed' });
          return;
        }
        const body = await readJsonBody<SriCreditNotePayload>(req);
        validateEmissionPayload(body, 'credit-note');
        const result = await emitNotaCreditoSriBackend(body);
        sendJson(res, 200, result);
        return;
      }

      // 6. Consultar autorización por Clave de Acceso
      if (pathname === '/api/sri/check-authorization') {
        if (req.method !== 'POST') {
          sendJson(res, 405, { ok: false, error: 'Method not allowed' });
          return;
        }
        const body = await readJsonBody<{
          claveAcceso?: string;
          ambiente?: SriEnvCode;
          signedXml?: string;
        }>(req);
        if (!body.claveAcceso || !/^\d{49}$/.test(body.claveAcceso)) {
          sendJson(res, 400, {
            ok: false,
            error: 'La clave de acceso debe tener 49 dígitos.',
          });
          return;
        }
        const result = await checkSriAuthorization({
          claveAcceso: body.claveAcceso,
          ambiente: body.ambiente === '2' ? '2' : '1',
          signedXml: body.signedXml,
        });
        sendJson(res, 200, result);
        return;
      }

      next();
    } catch (err) {
      const status = err instanceof HttpError ? err.statusCode : 500;
      sendJson(res, status, {
        ok: false,
        success: false,
        error:
          status === 500
            ? 'Error interno en el servidor SRI'
            : (err as Error).message,
      });
      if (status === 500) console.error('[SRI]', err);
    }
  };
}
