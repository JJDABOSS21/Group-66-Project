// HS256 JSON Web Tokens with node:crypto. A token is signed, not encrypted:
// anyone holding it can read it, so it carries only the user id and two times.

import { createHmac, timingSafeEqual } from 'node:crypto';
import { DomainError } from '../domain/errors.js';

export const TOKEN_LIFETIME_SECONDS = 2 * 60 * 60;
export const MIN_SECRET_LENGTH = 32;

export function requireSecret(secret) {
  if (typeof secret !== 'string' || secret.length < MIN_SECRET_LENGTH) {
    throw new Error(`TOKEN_SECRET must be set to at least ${MIN_SECRET_LENGTH} characters`);
  }
  return secret;
}

const encode = (value) => Buffer.from(JSON.stringify(value)).toString('base64url');
const signature = (text, secret) => createHmac('sha256', secret).update(text).digest('base64url');
const invalid = () => new DomainError('UNAUTHENTICATED', 'Log in again: the token is missing, invalid or expired');

export function signToken(claims, secret, { now = () => new Date(), expiresInSeconds = TOKEN_LIFETIME_SECONDS } = {}) {
  requireSecret(secret);
  const issuedAt = Math.floor(now().getTime() / 1000);
  const body = `${encode({ alg: 'HS256', typ: 'JWT' })}.${encode({ ...claims, iat: issuedAt, exp: issuedAt + expiresInSeconds })}`;
  return `${body}.${signature(body, secret)}`;
}

// Returns the claims, or throws UNAUTHENTICATED.
export function verifyToken(token, secret, { now = () => new Date() } = {}) {
  requireSecret(secret);
  const parts = typeof token === 'string' ? token.split('.') : [];
  if (parts.length !== 3) throw invalid();
  const [header, payload, given] = parts;

  // The signature is always checked with HS256, whatever the header claims.
  const expected = Buffer.from(signature(`${header}.${payload}`, secret));
  const actual = Buffer.from(given);
  if (actual.length !== expected.length || !timingSafeEqual(actual, expected)) throw invalid();

  let head;
  let claims;
  try {
    head = JSON.parse(Buffer.from(header, 'base64url').toString('utf8'));
    claims = JSON.parse(Buffer.from(payload, 'base64url').toString('utf8'));
  } catch {
    throw invalid();
  }
  if (head?.alg !== 'HS256') throw invalid();
  // A token with no expiry time is refused, not treated as everlasting.
  if (!Number.isFinite(claims?.exp) || claims.exp <= now().getTime() / 1000) throw invalid();
  return claims;
}
