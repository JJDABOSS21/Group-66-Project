import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { calculateRefund } from '../src/domain/refundPolicy.js';
import { createClock } from '../src/lib/clock.js';
import { createMockPaymentGateway } from '../src/lib/mockPaymentGateway.js';
import { createMemoryRepository } from '../src/repositories/memory.js';
import { createSqliteRepository } from '../src/repositories/sqlite.js';
import { createBookingService } from '../src/services/bookingService.js';
import { createEventService } from '../src/services/eventService.js';
import { createSeatService } from '../src/services/seatService.js';
import { createWaitlistService } from '../src/services/waitlistService.js';
import { runMaintenance } from '../src/jobs/maintenance.js';

const DAY = 24 * 60 * 60 * 1000;

describe('refund policy', () => {
  const now = new Date('2026-01-01T12:00:00Z');
  it('uses 100% at exactly 7 days and 50% at 6 days 23 hours', () => {
    assert.equal(calculateRefund({ amountCents: 10001, startsAt: new Date(now.getTime() + 7 * DAY), now }), 10001);
    assert.equal(calculateRefund({ amountCents: 10001, startsAt: new Date(now.getTime() + 7 * DAY - 1), now }), 5000);
  });
  it('uses 50% at exactly 2 days and 0% at 1 day 23 hours', () => {
    assert.equal(calculateRefund({ amountCents: 10001, startsAt: new Date(now.getTime() + 2 * DAY), now }), 5000);
    assert.equal(calculateRefund({ amountCents: 10001, startsAt: new Date(now.getTime() + 2 * DAY - 1), now }), 0);
  });
  it('rejects an event that has started', () => {
    assert.throws(
      () => calculateRefund({ amountCents: 100, startsAt: new Date(now.getTime()), now }),
      (error) => error.code === 'EVENT_STARTED',
    );
  });
});

for (const [name, makeRepository] of Object.entries({ memory: createMemoryRepository, sqlite: createSqliteRepository })) {
  describe(`Build 8 services (${name})`, () => {
    it('refunds a paid cancellation once and releases seats once', async () => {
      const repository = makeRepository();
      const clock = createClock('2026-12-01T12:00:00Z');
      const gateway = createMockPaymentGateway();
      const seatService = createSeatService({ repository, now: () => clock.now() });
      const events = createEventService({ repository });
      const bookings = createBookingService({ repository, paymentGateway: gateway, now: () => clock.now(), seatService });
      const event = await events.createEvent('org', { title: 'T', city: 'Lagos', startsAt: '2026-12-11T12:00:00Z' });
      const tier = await events.addTier('org', event.id, { name: 'G', priceCents: 10001, capacity: 2 });
      await events.publishEvent('org', event.id);
      const booking = await bookings.book('ada', { tierId: tier.id, quantity: 1 });
      await bookings.pay('ada', booking.reference, { paymentToken: 'tok_success' });

      const result = await bookings.cancel('ada', booking.reference);
      assert.equal(result.status, 'refunded');
      assert.equal(result.refundCents, 10001);
      assert.equal((await repository.findTier(tier.id)).sold, 0);
      await assert.rejects(
        bookings.cancel('ada', booking.reference),
        (error) => error.code === 'INVALID_TRANSITION',
      );
      assert.equal((await repository.findTier(tier.id)).sold, 0);
      assert.equal(gateway.refundCount, 1);
      repository.close();
    });

    it('offers waitlist entries in FIFO order, expires the first, and holds seats', async () => {
      const repository = makeRepository();
      const clock = createClock('2026-12-01T12:00:00Z');
      const seatService = createSeatService({ repository, now: () => clock.now(), offerHoldMs: 1000 });
      const waitlist = createWaitlistService({ repository, now: () => clock.now(), seatService });
      const events = createEventService({ repository });
      const bookings = createBookingService({ repository, paymentGateway: createMockPaymentGateway(), now: () => clock.now(), seatService });
      const event = await events.createEvent('org', { title: 'T', city: 'Lagos', startsAt: '2026-12-11T12:00:00Z' });
      const tier = await events.addTier('org', event.id, { name: 'G', priceCents: 100, capacity: 1 });
      await events.publishEvent('org', event.id);
      const sold = await bookings.book('buyer', { tierId: tier.id, quantity: 1 });
      await waitlist.join('a', { tierId: tier.id });
      await waitlist.join('b', { tierId: tier.id });

      await bookings.cancel('buyer', sold.reference);
      const offersA = (await waitlist.listOffers('a'));
      const offersB = (await waitlist.listOffers('b'));
      assert.equal(offersA.find((offer) => offer.status === 'offered')?.userId, 'a');
      assert.equal(offersB.length, 0);
      assert.equal((await repository.findTier(tier.id)).sold, 1);

      clock.advance(1001);
      await waitlist.listOffers('a');
      const offersForB = await waitlist.listOffers('b');
      assert.equal(offersForB.find((offer) => offer.status === 'offered')?.userId, 'b');
      await assert.rejects(
        waitlist.accept('a', offersA[0].id),
        (error) => error.code === 'OFFER_EXPIRED',
      );
      repository.close();
    });

    it('offers each requested quantity in order and leaves unrequested seats available', async () => {
      const repository = makeRepository();
      const clock = createClock('2026-12-01T12:00:00Z');
      const seatService = createSeatService({ repository, now: () => clock.now() });
      const waitlist = createWaitlistService({ repository, now: () => clock.now(), seatService });
      const events = createEventService({ repository });
      const bookings = createBookingService({ repository, paymentGateway: createMockPaymentGateway(), now: () => clock.now(), seatService });
      const event = await events.createEvent('org', { title: 'T', city: 'Lagos', startsAt: '2026-12-11T12:00:00Z' });
      const tier = await events.addTier('org', event.id, { name: 'G', priceCents: 100, capacity: 5 });
      await events.publishEvent('org', event.id);
      const sold = await bookings.book('buyer', { tierId: tier.id, quantity: 5 });
      await bookings.pay('buyer', sold.reference, { paymentToken: 'tok_success' });
      await waitlist.join('a', { tierId: tier.id, quantity: 2 });
      await waitlist.join('b', { tierId: tier.id, quantity: 1 });

      await bookings.cancel('buyer', sold.reference);

      const [offerA] = await waitlist.listOffers('a');
      const [offerB] = await waitlist.listOffers('b');
      assert.equal(offerA.quantity, 2);
      assert.equal(offerB.quantity, 1);
      assert.equal((await events.getEvent(undefined, event.id)).tiers[0].seatsLeft, 2);
      assert.equal((await events.searchPublishedEvents())[0].seatsLeft, 2);
      repository.close();
    });

    it('caps a waitlist offer at the seats left, up to 10 requested tickets', async () => {
      const repository = makeRepository();
      const clock = createClock('2026-12-01T12:00:00Z');
      const seatService = createSeatService({ repository, now: () => clock.now() });
      const waitlist = createWaitlistService({ repository, now: () => clock.now(), seatService });
      const events = createEventService({ repository });
      const bookings = createBookingService({ repository, paymentGateway: createMockPaymentGateway(), now: () => clock.now(), seatService });
      const event = await events.createEvent('org', { title: 'T', city: 'Lagos', startsAt: '2026-12-11T12:00:00Z' });
      const tier = await events.addTier('org', event.id, { name: 'G', priceCents: 100, capacity: 5 });
      await events.publishEvent('org', event.id);
      const sold = await bookings.book('buyer', { tierId: tier.id, quantity: 5 });
      await bookings.pay('buyer', sold.reference, { paymentToken: 'tok_success' });
      await assert.rejects(
        waitlist.join('too-many', { tierId: tier.id, quantity: 11 }),
        (error) => error.code === 'VALIDATION',
      );
      await waitlist.join('a', { tierId: tier.id, quantity: 4 });
      await waitlist.join('b', { tierId: tier.id, quantity: 2 });

      await bookings.cancel('buyer', sold.reference);

      const [offerA] = await waitlist.listOffers('a');
      const [offerB] = await waitlist.listOffers('b');
      assert.equal(offerA.quantity, 4);
      assert.equal(offerB.quantity, 1);
      assert.equal((await events.getEvent(undefined, event.id)).tiers[0].seatsLeft, 0);
      repository.close();
    });

    it('expires an unpaid hold once and then offers its seats', async () => {
      const repository = makeRepository();
      const clock = createClock('2026-12-01T12:00:00Z');
      const seatService = createSeatService({ repository, now: () => clock.now(), offerHoldMs: 1000 });
      const waitlist = createWaitlistService({ repository, now: () => clock.now(), seatService });
      const events = createEventService({ repository });
      const bookings = createBookingService({ repository, paymentGateway: createMockPaymentGateway(), now: () => clock.now(), seatService });
      const event = await events.createEvent('org', { title: 'T', city: 'Lagos', startsAt: '2026-12-11T12:00:00Z' });
      const tier = await events.addTier('org', event.id, { name: 'G', priceCents: 100, capacity: 1 });
      await events.publishEvent('org', event.id);
      const booking = await bookings.book('ada', { tierId: tier.id, quantity: 1 });
      await waitlist.join('bayo', { tierId: tier.id });
      assert.equal((await repository.findTier(tier.id)).sold, 1);

      clock.advance(11 * 60 * 1000);
      const result = await runMaintenance({ repository, seatService, now: () => clock.now() });
      assert.equal(result.expiredBookings.length, 1);
      assert.equal((await repository.findTier(tier.id)).sold, 1);
      await assert.rejects(
        bookings.pay('ada', booking.reference, { paymentToken: 'tok_success' }),
        (error) => error.code === 'BOOKING_EXPIRED',
      );
      repository.close();
    });
  });
}
