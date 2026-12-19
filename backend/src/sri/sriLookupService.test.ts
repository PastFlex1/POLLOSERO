import assert from 'node:assert/strict';
import test from 'node:test';
import {
  consultarIdentificacionSriBackend,
  consultarRucSriBackend,
} from './sriLookupService';
import { mapSriRegimeString } from '../../../src/utils/sriLookupClient';

test('mapSriRegimeString maps SRI text values to TaxRegime enum', () => {
  assert.equal(mapSriRegimeString('RIMPE - NEGOCIO POPULAR'), 'RIMPE_NEGOCIO_POPULAR');
  assert.equal(mapSriRegimeString('RIMPE - EMPRENDEDOR'), 'RIMPE_EMPRENDEDOR');
  assert.equal(mapSriRegimeString('GENERAL'), 'GENERAL');
  assert.equal(mapSriRegimeString('ARTESANO CALIFICADO'), 'ARTESANO_CALIFICADO');
});

test('consultarIdentificacionSriBackend handles empty ID and multi-tier SRI/SECAP fallback', async () => {
  const emptyRes = await consultarIdentificacionSriBackend('  ');
  assert.equal(emptyRes.success, false);
  assert.equal(emptyRes.found, false);

  const originalFetch = globalThis.fetch;
  try {
    // Tier 1 (SRI Persona) returns 404; Tier 2 (SRI Catastro) returns RUC data
    globalThis.fetch = (async (url: string | URL | Request) => {
      const u = String(url);
      if (u.includes('Persona/obtenerPorTipoIdentificacion')) {
        return new Response('', { status: 404 });
      }
      if (u.includes('ConsolidadoContribuyente/obtenerPorNumerosRuc')) {
        return new Response(
          JSON.stringify([
            {
              numeroRuc: '1791251237001',
              razonSocial: 'COMERCIAL ANDINA S.A.',
              nombreComercial: 'ANDINA',
              estadoContribuyenteRuc: 'ACTIVO',
              regimen: 'RIMPE - EMPRENDEDOR',
              obligadoLlevarContabilidad: 'SI',
              agenteRetencion: 'NO',
              contribuyenteEspecial: 'NO',
            },
          ]),
          { status: 200, headers: { 'Content-Type': 'application/json' } }
        );
      }
      return new Response('', { status: 404 });
    }) as typeof fetch;

    const catastroRes = await consultarIdentificacionSriBackend('1791251237001');
    assert.equal(catastroRes.success, true);
    assert.equal(catastroRes.found, true);
    assert.equal(catastroRes.razonSocial, 'COMERCIAL ANDINA S.A.');
    assert.equal(catastroRes.source, 'SRI_CATASTRO');
    assert.equal(catastroRes.tipoIdentificacion, 'RUC');

    // Tier 4 fallback (SECAP Registro Civil for 10-digit Cedula)
    globalThis.fetch = (async (url: string | URL | Request) => {
      const u = String(url);
      if (u.includes('busca_persona_registro_civil.php')) {
        return new Response(
          JSON.stringify({ apellidos: 'PEREZ GOMEZ', nombres: 'JUAN CARLOS' }),
          { status: 200, headers: { 'Content-Type': 'application/json' } }
        );
      }
      return new Response('', { status: 404 });
    }) as typeof fetch;

    const secapRes = await consultarIdentificacionSriBackend('1710034065');
    assert.equal(secapRes.success, true);
    assert.equal(secapRes.found, true);
    assert.equal(secapRes.nombreCompleto, 'PEREZ GOMEZ JUAN CARLOS');
    assert.equal(secapRes.source, 'REGISTRO_CIVIL');
    assert.equal(secapRes.tipoIdentificacion, 'CEDULA');
  } finally {
    globalThis.fetch = originalFetch;
  }
});

test('consultarRucSriBackend expands 10-digit cedula to 13-digit RUC and rejects invalid length', async () => {
  const shortRes = await consultarRucSriBackend('12345');
  assert.equal(shortRes.success, false);
  assert.equal(shortRes.found, false);

  const originalFetch = globalThis.fetch;
  try {
    let requestedUrl = '';
    globalThis.fetch = (async (url: string | URL | Request) => {
      requestedUrl = String(url);
      return new Response(
        JSON.stringify([
          {
            numeroRuc: '1710034065001',
            razonSocial: 'JUAN CARLOS PEREZ',
            nombreComercial: 'JUAN CARLOS PEREZ',
            estadoContribuyenteRuc: 'ACTIVO',
            regimen: 'RIMPE - NEGOCIO POPULAR',
            obligadoLlevarContabilidad: 'NO',
          },
        ]),
        { status: 200, headers: { 'Content-Type': 'application/json' } }
      );
    }) as typeof fetch;

    const res = await consultarRucSriBackend('1710034065');
    assert.match(requestedUrl, /ruc=1710034065001/);
    assert.equal(res.success, true);
    assert.equal(res.identificacion, '1710034065001');
    assert.equal(res.nombreComercial, ''); // stripped when identical to razonSocial
    assert.equal(res.regimen, 'RIMPE - NEGOCIO POPULAR');
  } finally {
    globalThis.fetch = originalFetch;
  }
});
