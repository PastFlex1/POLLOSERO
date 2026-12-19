import { randomBytes, scryptSync, timingSafeEqual } from 'node:crypto';

const KEY_LEN = 32;
const SCRYPT_OPTS = { N: 16384, r: 8, p: 1 } as const;

/** Hash de PIN con scrypt y sal aleatoria por PIN. Formato: `scrypt$<salHex>$<hashHex>`. */
export function hashPin(pin: string): string {
  const salt = randomBytes(16);
  const hash = scryptSync(pin, salt, KEY_LEN, SCRYPT_OPTS);
  return `scrypt$${salt.toString('hex')}$${hash.toString('hex')}`;
}

/** Compara en tiempo constante; cualquier hash con formato inválido devuelve false. */
export function verifyPin(pin: string, stored: string): boolean {
  const parts = typeof stored === 'string' ? stored.split('$') : [];
  if (parts.length !== 3 || parts[0] !== 'scrypt') return false;
  const salt = Buffer.from(parts[1], 'hex');
  const expected = Buffer.from(parts[2], 'hex');
  if (salt.length !== 16 || expected.length !== KEY_LEN) return false;
  const actual = scryptSync(pin, salt, KEY_LEN, SCRYPT_OPTS);
  return timingSafeEqual(actual, expected);
}

/** Hash fijo para igualar el tiempo de respuesta cuando el usuario no existe o no tiene PIN. */
export const DUMMY_PIN_HASH = hashPin('000000');

export function isValidPinFormat(pin: unknown): pin is string {
  return typeof pin === 'string' && /^\d{4,8}$/.test(pin);
}
