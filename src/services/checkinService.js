import { DomainError } from '../domain/errors.js';
import { requireText } from '../domain/validation.js';
import { verifyTicketToken } from '../lib/ticketToken.js';

export function createCheckinService({ repository, ticketSecret, now = () => new Date() }) {
  return {
    async checkin(eventId, input) {
      const code = requireText(input?.code, 'code');
      let claims;
      try {
        claims = verifyTicketToken(code, ticketSecret);
      } catch {
        throw new DomainError('INVALID', 'This ticket code is invalid');
      }
      const result = await repository.checkinBooking(claims.reference, requireText(eventId, 'eventId'), now().toISOString());
      if (result.outcome === 'duplicate') {
        throw new DomainError('DUPLICATE', `This ticket was already used at ${result.checkedAt}`);
      }
      if (result.outcome === 'wrong-event') {
        throw new DomainError('WRONG_EVENT', 'This ticket is for a different event');
      }
      if (result.outcome === 'invalid-state' || result.outcome === 'not-found') {
        throw new DomainError('INVALID', 'This ticket code is invalid or belongs to a cancelled/refunded booking');
      }
      return {
        status: 'checked_in',
        reference: result.booking.reference,
        checkedAt: result.booking.checkedAt,
        eventId,
      };
    },
  };
}
