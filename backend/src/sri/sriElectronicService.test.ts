import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import test from 'node:test';
import forge from 'node-forge';
import {
  buildSriAccessKey,
  generateFacturaXml,
  generateNotaCreditoXml,
  parseAutorizacionSoapResponse,
  parsePkcs12Certificate,
  parseRecepcionSoapResponse,
  signSriXmlWithP12,
} from './sriElectronicService';
import { buildSriLineItems } from '../../../src/utils/sriApiClient';

function createTestPkcs12Base64(password: string) {
  const keys = forge.pki.rsa.generateKeyPair(2048);
  const cert = forge.pki.createCertificate();
  cert.publicKey = keys.publicKey;
  cert.serialNumber = '0123456789ABCDEF';
  cert.validity.notBefore = new Date(Date.now() - 86_400_000);
  cert.validity.notAfter = new Date(Date.now() + 365 * 86_400_000);

  const attrs = [
    { name: 'commonName', value: 'JUAN CARLOS FLORES PRUEBA' },
    { name: 'organizationName', value: 'BRASA REAL S.A.S.' },
    { name: 'countryName', value: 'EC' },
  ];
  cert.setSubject(attrs);
  cert.setIssuer(attrs);
  cert.sign(keys.privateKey, forge.md.sha256.create());

  const p12Asn1 = forge.pkcs12.toPkcs12Asn1(keys.privateKey, [cert], password, {
    algorithm: '3des',
  });
  const p12Der = forge.asn1.toDer(p12Asn1).getBytes();
  return {
    p12Base64: forge.util.encode64(p12Der),
    cert,
  };
}

test('generateFacturaXml creates valid SRI 1.1.0 Factura XML with 49-digit access key', () => {
  const lines = buildSriLineItems({
    items: [
      {
        cartItemId: 'ci-1',
        productId: 'prod-101',
        name: 'POLLO ENTERO A LA LEÑA',
        unitPrice: 16.5,
        quantity: 2,
        chickenUnits: 1,
        note: '',
      },
    ],
    discountPercent: 0,
    taxRate: 15,
    pricesIncludeTax: true,
    taxSriCode: '4',
    targetTotal: 33.0,
  });

  assert.equal(lines.importeTotal, 33.0);

  const { xml, claveAcceso, fechaEmision } = generateFacturaXml({
    ambiente: '1',
    estab: '001',
    ptoEmi: '001',
    secuencial: 1005,
    fechaEmision: '2026-12-18T13:00:00Z',
    company: {
      ruc: '1792485631001',
      razonSocial: 'FUENTE DE SODA RICO POLLO BROASTER & BRASA REAL S.A.S.',
      nombreComercial: 'BRASA REAL',
      dirMatriz: 'Av. Amazonas N34-120',
      dirEstablecimiento: 'Av. Amazonas N34-120',
      obligadoContabilidad: 'SI',
      regimenTributario: 'RIMPE_EMPRENDEDOR',
    },
    buyer: {
      identificacion: '1792485631001',
      razonSocial: 'EMPRESA CLIENTE S.A.',
      email: 'cliente@empresa.ec',
    },
    totalSinImpuestos: lines.totalSinImpuestos,
    totalDescuento: lines.totalDescuento,
    importeTotal: lines.importeTotal,
    formaPagoSri: '01',
    items: lines.items,
  });

  assert.equal(fechaEmision, '18/12/2026');
  assert.match(claveAcceso, /^181220260117924856310011001001000001005\d{8}1\d$/);
  assert.equal(claveAcceso.length, 49);
  assert.match(xml, /<factura id="comprobante" version="1\.1\.0">/);
  assert.match(xml, /<codDoc>01<\/codDoc>/);
  assert.match(xml, /<contribuyenteRimpe>CONTRIBUYENTE RÉGIMEN RIMPE<\/contribuyenteRimpe>/);
  assert.match(xml, /<tipoIdentificacionComprador>04<\/tipoIdentificacionComprador>/);
  assert.match(xml, /<codigoPorcentaje>4<\/codigoPorcentaje>/);
  assert.match(xml, /<importeTotal>33\.00<\/importeTotal>/);
});

test('generateNotaCreditoXml creates valid SRI 1.1.0 Nota de Crédito XML (codDoc 04)', () => {
  const accessKey = buildSriAccessKey({
    fechaEmisionDdmmyyyy: '18/12/2026',
    codDoc: '04',
    ruc: '1792485631001',
    ambiente: '1',
    estab: '001',
    ptoEmi: '001',
    secuencial: 12,
    codigoNumerico: '12345678',
  });
  assert.equal(accessKey.slice(8, 10), '04');

  const lines = buildSriLineItems({
    items: [
      {
        cartItemId: 'ci-2',
        productId: 'prod-102',
        name: 'MEDIO POLLO ASADO',
        unitPrice: 9.0,
        quantity: 1,
        chickenUnits: 0.5,
        note: '',
      },
    ],
    discountPercent: 0,
    taxRate: 15,
    pricesIncludeTax: true,
    taxSriCode: '4',
    targetTotal: 9.0,
  });

  const { xml, claveAcceso } = generateNotaCreditoXml({
    ambiente: '1',
    estab: '001',
    ptoEmi: '001',
    secuencial: 12,
    fechaEmision: '2026-12-18T14:00:00Z',
    claveAcceso: accessKey,
    company: {
      ruc: '1792485631001',
      razonSocial: 'BRASA REAL S.A.S.',
      dirMatriz: 'Quito',
      dirEstablecimiento: 'Quito',
      obligadoContabilidad: 'SI',
    },
    buyer: {
      identificacion: '1722901843',
      razonSocial: 'MARIA LOPEZ',
    },
    numDocModificado: '001-001-000001005',
    fechaEmisionDocSustento: '2026-12-18T13:00:00Z',
    motivo: 'DEVOLUCIÓN PARCIAL DE PEDIDO',
    totalSinImpuestos: lines.totalSinImpuestos,
    valorModificacion: lines.importeTotal,
    items: lines.items,
  });

  assert.equal(claveAcceso, accessKey);
  assert.match(xml, /<notaCredito id="comprobante" version="1\.1\.0">/);
  assert.match(xml, /<codDoc>04<\/codDoc>/);
  assert.match(xml, /<codDocModificado>01<\/codDocModificado>/);
  assert.match(xml, /<numDocModificado>001-001-000001005<\/numDocModificado>/);
  assert.match(xml, /<valorModificacion>9\.00<\/valorModificacion>/);
  assert.match(xml, /<motivo>DEVOLUCIÓN PARCIAL DE PEDIDO<\/motivo>/);
  assert.match(xml, /<codigoInterno>prod-102<\/codigoInterno>/);
});

test('parsePkcs12Certificate and signSriXmlWithP12 produce cryptographically valid XAdES-BES signature', () => {
  const { p12Base64, cert } = createTestPkcs12Base64('clave-secreta-123');

  assert.throws(
    () => parsePkcs12Certificate(p12Base64, 'clave-incorrecta'),
    /Contraseña incorrecta/
  );

  const parsed = parsePkcs12Certificate(p12Base64, 'clave-secreta-123', 'test.p12');
  assert.equal(parsed.meta.commonName, 'JUAN CARLOS FLORES PRUEBA');
  assert.equal(parsed.meta.valid, true);

  const { xml: facturaXml } = generateFacturaXml({
    ambiente: '1',
    estab: '001',
    ptoEmi: '001',
    secuencial: 1,
    fechaEmision: '2026-12-18T12:00:00Z',
    company: {
      ruc: '1792485631001',
      razonSocial: 'BRASA REAL S.A.S.',
      dirMatriz: 'Quito',
      dirEstablecimiento: 'Quito',
      obligadoContabilidad: 'SI',
    },
    buyer: {
      identificacion: '9999999999999',
      razonSocial: 'CONSUMIDOR FINAL',
    },
    totalSinImpuestos: 10,
    totalDescuento: 0,
    importeTotal: 11.5,
    items: [
      {
        codigoPrincipal: '101',
        descripcion: 'POLLO',
        cantidad: 1,
        precioUnitario: 10,
        descuento: 0,
        precioTotalSinImpuesto: 10,
        impuestos: [{ codigo: '2', codigoPorcentaje: '4', tarifa: 15, baseImponible: 10, valor: 1.5 }],
      },
    ],
  });

  const { signedXml } = signSriXmlWithP12(facturaXml, p12Base64, 'clave-secreta-123');
  assert.match(signedXml, /<ds:Signature /);
  assert.match(signedXml, /<etsi:SignedProperties /);
  assert.match(signedXml, /<\/ds:Signature><\/factura>$/);

  // Verify RSA-SHA1 signature over canonicalized <ds:SignedInfo>
  const sigMatch = signedXml.match(/<ds:Signature (xmlns:ds="[^"]+" xmlns:etsi="[^"]+")[^>]*>([\s\S]*?)<\/ds:Signature>/);
  assert.ok(sigMatch);
  const nsDecl = sigMatch[1];
  const signedInfoMatch = sigMatch[2].match(/<ds:SignedInfo (Id="[^"]+")>([\s\S]*?)<\/ds:SignedInfo>/);
  const sigValueMatch = sigMatch[2].match(/<ds:SignatureValue[^>]*>([\s\S]*?)<\/ds:SignatureValue>/);
  assert.ok(signedInfoMatch && sigValueMatch);

  const canonicalSignedInfo = `<ds:SignedInfo ${nsDecl} ${signedInfoMatch[1]}>${signedInfoMatch[2]}</ds:SignedInfo>`;
  const sigBytes = forge.util.decode64(sigValueMatch[1].replace(/\s+/g, ''));
  const md = forge.md.sha1.create();
  md.update(canonicalSignedInfo, 'utf8');
  const pubKey = cert.publicKey as forge.pki.rsa.PublicKey;
  assert.equal(pubKey.verify(md.digest().bytes(), sigBytes), true);

  // Verify #comprobante SHA-1 digest after applying enveloped-signature (removing <ds:Signature>)
  const afterEnveloped = signedXml
    .replace(/^<\?xml[^>]*\?>\s*/, '')
    .replace(/<ds:Signature [\s\S]*?<\/ds:Signature>/, '');
  const expectedDocDigest = crypto.createHash('sha1').update(afterEnveloped, 'utf8').digest('base64');
  assert.ok(signedInfoMatch[2].includes(`<ds:DigestValue>${expectedDocDigest}</ds:DigestValue>`));

  // Verify Lazzate / eIDAS OIDs (2.5.4.97 organizationIdentifier, 2.5.4.5 serialNumber) + UTF-8 accents never emit OID= or mojibake
  const keys2 = forge.pki.rsa.generateKeyPair(1024);
  const cert2 = forge.pki.createCertificate();
  cert2.publicKey = keys2.publicKey;
  cert2.serialNumber = '01';
  cert2.validity.notBefore = new Date(Date.now() - 86_400_000);
  cert2.validity.notAfter = new Date(Date.now() + 86_400_000);
  cert2.setSubject([
    { name: 'commonName', value: 'JHON SÁNCHEZ', valueTagClass: forge.asn1.Type.UTF8 as unknown as forge.asn1.Class },
  ]);
  cert2.setIssuer([
    { name: 'commonName', value: 'Lazzate Emisor CA2', valueTagClass: forge.asn1.Type.UTF8 as unknown as forge.asn1.Class },
    { type: '2.5.4.97', value: 'NTREC-12345' },
    { type: '2.5.4.5', value: '998877' },
    { name: 'organizationName', value: 'LAZZATE' },
    { name: 'countryName', value: 'EC' },
  ]);
  cert2.sign(keys2.privateKey, forge.md.sha256.create());
  const p12Der2 = forge.asn1.toDer(forge.pkcs12.toPkcs12Asn1(keys2.privateKey, [cert2], '123')).getBytes();
  const res2 = signSriXmlWithP12(facturaXml, forge.util.encode64(p12Der2), '123');
  assert.equal(res2.meta.commonName, 'JHON SÁNCHEZ');
  assert.doesNotMatch(res2.signedXml, /OID=/);
  assert.match(res2.signedXml, /2\.5\.4\.97=#/);
  assert.match(res2.signedXml, /2\.5\.4\.5=#/);
});

test('parseRecepcionSoapResponse and parseAutorizacionSoapResponse parse SRI SOAP XML', () => {
  const recDevuelta = `<soap:Envelope xmlns:soap="http://schemas.xmlsoap.org/soap/envelope/"><soap:Body><ns2:validarComprobanteResponse xmlns:ns2="http://ec.gob.sri.ws.recepcion"><RespuestaRecepcionComprobante><estado>DEVUELTA</estado><comprobantes><comprobante><mensajes><mensaje><identificador>45</identificador><mensaje>SECUENCIAL REGISTRADO</mensaje><informacionAdicional>El secuencial ya existe</informacionAdicional><tipo>ERROR</tipo></mensaje></mensajes></comprobante></comprobantes></RespuestaRecepcionComprobante></ns2:validarComprobanteResponse></soap:Body></soap:Envelope>`;
  const parsedRec = parseRecepcionSoapResponse(recDevuelta);
  assert.equal(parsedRec.estado, 'DEVUELTA');
  assert.equal(parsedRec.messages[0]?.identificador, '45');
  assert.equal(parsedRec.messages[0]?.mensaje, 'SECUENCIAL REGISTRADO');

  const authOk = `<soap:Envelope xmlns:soap="http://schemas.xmlsoap.org/soap/envelope/"><soap:Body><ns2:autorizacionComprobanteResponse xmlns:ns2="http://ec.gob.sri.ws.autorizacion"><RespuestaAutorizacionComprobante><autorizaciones><autorizacion><estado>AUTORIZADO</estado><numeroAutorizacion>1812202601179248563100110010010000010051234567819</numeroAutorizacion><fechaAutorizacion>2026-12-18T08:15:00-05:00</fechaAutorizacion><comprobante><![CDATA[<factura id="comprobante"/>]]></comprobante></autorizacion></autorizaciones></RespuestaAutorizacionComprobante></ns2:autorizacionComprobanteResponse></soap:Body></soap:Envelope>`;
  const parsedAuth = parseAutorizacionSoapResponse(authOk);
  assert.equal(parsedAuth.estado, 'AUTORIZADO');
  assert.equal(
    parsedAuth.numeroAutorizacion,
    '1812202601179248563100110010010000010051234567819'
  );
  assert.equal(parsedAuth.comprobanteXml, '<factura id="comprobante"/>');
});
