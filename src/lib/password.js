// Passwords are stored only as a scrypt hash. Nothing here logs or returns one.
// Stored format: scrypt$N$r$p$salt$hash (salt and hash in base64url), so the
// cost can be raised later without breaking old accounts.

import { randomBytes, scrypt, timingSafeEqual } from 'node:crypto';
import { promisify } from 'node:util';

const scryptAsync = promisify(scrypt);
const COST = { N: 16384, r: 8, p: 5 };
const KEY_LENGTH = 64;
const SALT_LENGTH = 16;

const derive = (password, salt, length, { N, r, p }) =>
  scryptAsync(password.normalize('NFKC'), salt, length, { N, r, p, maxmem: 64 * 1024 * 1024 });

export async function hashPassword(password) {
  const salt = randomBytes(SALT_LENGTH);
  const hash = await derive(password, salt, KEY_LENGTH, COST);
  return ['scrypt', COST.N, COST.r, COST.p, salt.toString('base64url'), hash.toString('base64url')].join('$');
}

// false for a wrong password and for a stored value that is not one of ours.
export async function verifyPassword(password, stored) {
  if (typeof password !== 'string' || typeof stored !== 'string') return false;
  const [scheme, N, r, p, salt, hash, ...rest] = stored.split('$');
  if (scheme !== 'scrypt' || !salt || !hash || rest.length > 0) return false;
  const expected = Buffer.from(hash, 'base64url');
  if (expected.length !== KEY_LENGTH) return false;
  const actual = await derive(password, Buffer.from(salt, 'base64url'), expected.length, {
    N: Number(N),
    r: Number(r),
    p: Number(p),
  });
  return timingSafeEqual(actual, expected);
}
