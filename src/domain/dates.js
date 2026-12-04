// Strict ISO date parsing, shared by event creation and search. Pure.
import { DomainError } from './errors.js';

// A date (2026-12-05), or a date and time with a time zone (2026-12-05T17:00:00Z).
const ISO = /^(\d{4}-\d{2}-\d{2})(T([01]\d|2[0-3]):[0-5]\d(:[0-5]\d(\.\d{1,3})?)?(Z|[+-]([01]\d|2[0-3]):[0-5]\d))?$/;

// Returns milliseconds since 1970. A date with no time means midnight UTC.
export function parseIsoDate(value, field) {
  const match = typeof value === 'string' ? ISO.exec(value) : null;
  // Date rolls 30 February over into March, so check the day survives a round trip.
  const day = match ? new Date(`${match[1]}T00:00:00Z`) : null;
  if (!day || Number.isNaN(day.getTime()) || !day.toISOString().startsWith(match[1])) {
    throw new DomainError('VALIDATION', `${field} must be a real ISO date`);
  }
  return new Date(value).getTime();
}
