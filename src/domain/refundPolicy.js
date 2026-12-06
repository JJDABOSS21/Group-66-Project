import { DomainError } from './errors.js';

export function calculateRefund({ amountCents, startsAt, now }) {
  if (!Number.isFinite(amountCents) || amountCents < 0) {
    throw new TypeError('amountCents must be a non-negative number');
  }
  const start = startsAt instanceof Date ? startsAt : new Date(startsAt);
  const current = now instanceof Date ? now : new Date(now);
  if (Number.isNaN(start.getTime()) || Number.isNaN(current.getTime())) {
    throw new TypeError('startsAt and now must be valid dates');
  }

  const millisecondsUntilStart = start.getTime() - current.getTime();
  if (millisecondsUntilStart <= 0) throw new DomainError('EVENT_STARTED', 'The event has started');

  const cents = Math.floor(amountCents);
  const sevenDays = 7 * 24 * 60 * 60 * 1000;
  const twoDays = 2 * 24 * 60 * 60 * 1000;
  if (millisecondsUntilStart >= sevenDays) return cents;
  if (millisecondsUntilStart >= twoDays) return Math.floor(cents * 0.5);
  return 0;
}
