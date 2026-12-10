import { DomainError } from './errors.js';

const DAY_MS = 24 * 60 * 60 * 1000;

export function calculateRefund({ amountCents, startsAt, now }) {
  if (!Number.isInteger(amountCents) || amountCents < 0) {
    throw new DomainError('VALIDATION', 'amountCents must be a non-negative whole number');
  }
  const start = startsAt instanceof Date ? startsAt : new Date(startsAt);
  const current = now instanceof Date ? now : new Date(now);
  if (!Number.isFinite(start.getTime()) || !Number.isFinite(current.getTime())) {
    throw new DomainError('VALIDATION', 'A valid event start and current time are required');
  }
  if (start.getTime() <= current.getTime()) {
    throw new DomainError('EVENT_STARTED', 'Refunds are not available after the event has started');
  }

  const untilStart = start.getTime() - current.getTime();
  let fraction = 0;
  if (untilStart >= 7 * DAY_MS) fraction = 1;
  else if (untilStart >= 2 * DAY_MS) fraction = 0.5;
  return Math.floor(amountCents * fraction);
}
