import { createHmac, timingSafeEqual } from 'node:crypto';
import { DomainError } from '../domain/errors.js';

export const MIN_TICKET_SECRET_LENGTH = 32;

export function requireTicketSecret(secret) {
  if (typeof secret !== 'string' || secret.length < MIN_TICKET_SECRET_LENGTH) {
    throw new Error(`TICKET_SECRET must be set to at least ${MIN_TICKET_SECRET_LENGTH} characters`);
  }
  return secret;
}

const encode = (value) => Buffer.from(JSON.stringify(value)).toString('base64url');
const invalid = () => new DomainError('INVALID', 'This ticket code is invalid');

export function signTicketToken({ reference }, secret, { now = () => new Date() } = {}) {
  requireTicketSecret(secret);
  if (typeof reference !== 'string' || !reference.trim()) throw invalid();
  const payload = encode({ ref: reference.trim().toUpperCase(), iat: Math.floor(now().getTime() / 1000) });
  const body = `v1.${payload}`;
  const signature = createHmac('sha256', secret).update(body).digest('base64url');
  return `${body}.${signature}`;
}

export function verifyTicketToken(token, secret) {
  requireTicketSecret(secret);
  if (typeof token !== 'string') throw invalid();
  const parts = token.split('.');
  if (parts.length !== 3 || parts[0] !== 'v1') throw invalid();
  const [, payload, given] = parts;
  if (!/^[A-Za-z0-9_-]+$/.test(payload) || !/^[A-Za-z0-9_-]+$/.test(given)) throw invalid();
  const body = `v1.${payload}`;
  const expected = Buffer.from(createHmac('sha256', secret).update(body).digest('base64url'), 'base64url');
  const actual = Buffer.from(given, 'base64url');
  if (actual.length !== expected.length || !timingSafeEqual(actual, expected)) throw invalid();
  try {
    const claims = JSON.parse(Buffer.from(payload, 'base64url').toString('utf8'));
    if (typeof claims?.ref !== 'string' || !Number.isSafeInteger(claims.iat)) throw invalid();
    return { reference: claims.ref };
  } catch (error) {
    if (error instanceof DomainError) throw error;
    throw invalid();
  }
}
