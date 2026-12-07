// Booking rules for the API: book, pay (mock), cancel.
//
// Overselling (Build 5): in Build 4 we read the tier, checked for room, and then
// saved `sold + quantity`. With an `await` between the read and the save, fifty
// requests could all read "1 seat left" and all succeed. Now the repository
// checks and takes the seats in one atomic step (`reserveSeats`), and the
// number of rows it changed tells us whether we won the seat.

import { assertTransition } from '../domain/bookingStateMachine.js';
import { DomainError } from '../domain/errors.js';
import { newId, referenceCode } from '../domain/ids.js';
import { requireQuantity, requireText, soldOutError } from '../domain/validation.js';
import { requireActor } from './eventService.js';
import { calculateRefund } from '../domain/refundPolicy.js';
import { HOLD_TIME_MS } from '../jobs/maintenance.js';
import { signTicketToken } from '../lib/ticketToken.js';

function toPublicBooking(booking) {
  const { id, userId, chargeId, ...visible } = booking;
  return visible;
}

export function createBookingService({ repository, paymentGateway, now = () => new Date(), holdTimeMs = HOLD_TIME_MS, seatService, ticketSecret }) {
  const withTicket = (booking) =>
    booking.status === 'paid' && ticketSecret
      ? { ...toPublicBooking(booking), ticketCode: signTicketToken({ reference: booking.reference }, ticketSecret, { now }) }
      : toPublicBooking(booking);
  async function getOwnBooking(actorId, reference) {
    const booking = await repository.findBookingByReference(String(reference).toUpperCase());
    // Someone else's booking looks exactly like one that does not exist.
    if (!booking || booking.userId !== actorId) throw new DomainError('NOT_FOUND', 'Booking not found');
    return booking;
  }

  async function uniqueReference() {
    let reference;
    do {
      reference = referenceCode();
    } while (await repository.findBookingByReference(reference));
    return reference;
  }

  return {
    async book(actorId, input) {
      const userId = requireActor(actorId);
      if (input === null || typeof input !== 'object' || Array.isArray(input)) {
        throw new DomainError('VALIDATION', 'Request body must be a JSON object');
      }
      const { tierId, quantity } = input;
      requireText(tierId, 'tierId');
      requireQuantity(quantity);

      const tier = await repository.findTier(tierId);
      if (!tier) throw new DomainError('NOT_FOUND', 'Ticket tier not found');
      const event = await repository.findEvent(tier.eventId);
      if (!event || event.status !== 'published') {
        throw new DomainError('INVALID_STATE', 'This event is not open for booking');
      }

      // One atomic step decides who gets the seats. No check before it: a check
      // here would read a number that may already be out of date.
      if (!(await repository.reserveSeats(tierId, quantity))) {
        // Read again only to say how many seats are left in the message.
        throw soldOutError((await repository.findTier(tierId)) ?? tier);
      }

      const booking = {
        id: newId(),
        reference: await uniqueReference(),
        userId,
        eventId: event.id,
        tierId,
        quantity,
        amountCents: tier.priceCents * quantity,
        status: 'pending',
        createdAt: now().toISOString(),
      };
      try {
        return toPublicBooking(await repository.insertBooking(booking));
      } catch (error) {
        // The seats are ours but the booking was not saved: give them back.
        await repository.releaseSeats(tierId, quantity);
        throw error;
      }
    },

    // Newest first, with the names a person needs to recognise each ticket.
    async listOwnBookings(actorId) {
      const bookings = await repository.listBookingsForUser(requireActor(actorId));
      return Promise.all(
        bookings.reverse().map(async (booking) => {
          const event = await repository.findEvent(booking.eventId);
          const tier = await repository.findTier(booking.tierId);
          return {
            ...withTicket(booking),
            eventTitle: event?.title,
            eventStartsAt: event?.startsAt,
            tierName: tier?.name,
          };
        }),
      );
    },

    async getBooking(actorId, reference) {
      return withTicket(await getOwnBooking(requireActor(actorId), reference));
    },

    async pay(actorId, reference, input) {
      const booking = await getOwnBooking(requireActor(actorId), reference);
      if (
        booking.status === 'cancelled'
        && !booking.paidAt
        && new Date(booking.createdAt).getTime() + holdTimeMs <= now().getTime()
      ) {
        throw new DomainError('BOOKING_EXPIRED', 'This booking hold has expired');
      }
      if (
        booking.status === 'pending'
        && new Date(booking.createdAt).getTime() + holdTimeMs <= now().getTime()
      ) {
        const cancelled = await repository.compareAndSetBookingStatus(
          booking.reference,
          'pending',
          { status: 'cancelled', cancelledAt: now().toISOString() },
        );
        if (cancelled) {
          await repository.releaseSeats(cancelled.tierId, cancelled.quantity);
          if (seatService) await seatService.offerNext(cancelled.tierId, cancelled.quantity);
        }
        throw new DomainError('BOOKING_EXPIRED', 'This booking hold has expired');
      }
      // Paying a paid or cancelled booking is refused before any money moves.
      assertTransition(booking.status, 'paid');
      const paymentToken = requireText(input?.paymentToken, 'paymentToken');

      // The booking reference is the idempotency key: even if two pay requests
      // race past the check above, the gateway charges only once.
      const charge = await paymentGateway.charge({
        amountCents: booking.amountCents,
        paymentToken,
        idempotencyKey: booking.reference,
      });
      if (charge.status !== 'succeeded') {
        // The booking stays pending, so the attendee can try again.
        throw new DomainError('PAYMENT_DECLINED', 'The card was declined. Try another card.');
      }

      const paid = { ...booking, status: 'paid', chargeId: charge.chargeId, paidAt: now().toISOString() };
      return withTicket(await repository.updateBooking(paid));
    },

    async cancel(actorId, reference) {
      const booking = await getOwnBooking(requireActor(actorId), reference);
      assertTransition(booking.status, 'cancelled');
      if (booking.status === 'pending') {
        const cancelled = await repository.compareAndSetBookingStatus(
          booking.reference,
          'pending',
          { status: 'cancelled', cancelledAt: now().toISOString() },
        );
        if (!cancelled) throw new DomainError('INVALID_TRANSITION', 'The booking changed while it was being cancelled');
        await repository.releaseSeats(cancelled.tierId, cancelled.quantity);
        if (seatService) await seatService.offerNext(cancelled.tierId, cancelled.quantity);
        return toPublicBooking(cancelled);
      }

      if (booking.status !== 'paid') {
        throw new DomainError('INVALID_STATE', 'Only pending or paid bookings can be cancelled');
      }
      const event = await repository.findEvent(booking.eventId);
      const refundCents = calculateRefund({
        amountCents: booking.amountCents,
        startsAt: event?.startsAt,
        now: now(),
      });
      const refunded = await repository.compareAndSetBookingStatus(
        booking.reference,
        'paid',
        { status: 'refunded', paidAt: booking.paidAt, cancelledAt: now().toISOString() },
      );
      if (!refunded) throw new DomainError('INVALID_TRANSITION', 'The booking changed while it was being cancelled');

      try {
        if (paymentGateway?.refund) {
          await paymentGateway.refund({
            chargeId: booking.chargeId,
            amountCents: refundCents,
            idempotencyKey: booking.reference,
          });
        }
        await repository.releaseSeats(refunded.tierId, refunded.quantity);
        if (seatService) await seatService.offerNext(refunded.tierId, refunded.quantity);
        return { ...toPublicBooking(refunded), refundCents };
      } catch (error) {
        await repository.compareAndSetBookingStatus(refunded.reference, 'refunded', {
          status: 'paid',
          paidAt: refunded.paidAt,
          cancelledAt: undefined,
        });
        throw error;
      }
    },

    async getCancellationPreview(actorId, reference) {
      const booking = await getOwnBooking(requireActor(actorId), reference);
      if (booking.status === 'pending') return { status: booking.status, refundCents: 0 };
      if (booking.status !== 'paid') {
        throw new DomainError('INVALID_TRANSITION', `Cannot cancel booking from ${booking.status}`);
      }
      const event = await repository.findEvent(booking.eventId);
      return {
        status: booking.status,
        refundCents: calculateRefund({
          amountCents: booking.amountCents,
          startsAt: event?.startsAt,
          now: now(),
        }),
      };
    },
  };
}
