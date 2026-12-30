import { randomBytes, scrypt, timingSafeEqual } from 'node:crypto';
import { promisify } from 'node:util';

const scryptAsync = promisify(scrypt);
const KEY_LENGTH = 32;
// Costul: cu cât N este mai mare, cu atât o încercare durează mai mult.
const COST = { N: 2 ** 15, r: 8, p: 3 };

const derive = (password, salt, { N, r, p }) =>
  scryptAsync(password, salt, KEY_LENGTH, { N, r, p, maxmem: 256 * N * r });

// Parametrii se salvează lângă hash, ca să putem crește costul fără să stricăm parolele vechi.
export async function hashPassword(password) {
  const salt = randomBytes(16);
  const key = await derive(password, salt, COST);
  return ['scrypt', COST.N, COST.r, COST.p, salt.toString('base64'), key.toString('base64')].join('$');
}

export async function verifyPassword(password, stored) {
  const [, N, r, p, salt, key] = stored.split('$');
  const expected = Buffer.from(key, 'base64');
  const actual = await derive(password, Buffer.from(salt, 'base64'), { N: +N, r: +r, p: +p });
  return timingSafeEqual(actual, expected);
}
