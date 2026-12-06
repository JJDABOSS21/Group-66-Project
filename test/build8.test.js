import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { calculateRefund } from '../src/domain/refundPolicy.js';
import { DomainError } from '../src/domain/errors.js';
import { createMockPaymentGateway } from '../src/lib/mockPaymentGateway.js';
import { createMemoryRepository } from '../src/repositories/memory.js';
import { createEventService } from '../src/services/eventService.js';
import { createBookingService } from '../src/services/bookingService.js';
import { createSeatService } from '../src/services/seatService.js';
import { createWaitlistService } from '../src/services/waitlistService.js';
import { createMaintenanceJob } from '../src/jobs/maintenance.js';

describe('refund policy', () => {
  const now = new Date('2026-01-01T00:00:00Z');
  it('uses exact seven-day and two-day boundaries', () => {
    assert.equal(calculateRefund({ amountCents: 10001, startsAt: new Date(now.getTime() + 7 * 86400000), now }), 10001);
    assert.equal(calculateRefund({ amountCents: 10001, startsAt: new Date(now.getTime() + 6 * 86400000 + 23 * 3600000), now }), 5000);
    assert.equal(calculateRefund({ amountCents: 10001, startsAt: new Date(now.getTime() + 2 * 86400000), now }), 5000);
    assert.equal(calculateRefund({ amountCents: 10001, startsAt: new Date(now.getTime() + 1 * 86400000 + 23 * 3600000), now }), 0);
  });
  it('rejects an event that has started', () => {
    assert.throws(
      () => calculateRefund({ amountCents: 100, startsAt: now, now }),
      (error) => error instanceof DomainError && error.code === 'EVENT_STARTED',
    );
  });
});

describe('paid cancellation and maintenance', () => {
  async function setup(now) {
    const repository = createMemoryRepository();
    const gateway = createMockPaymentGateway();
    const events = createEventService({ repository });
    const seatClock = { now: () => new Date(now) };
    const seats = createSeatService({ repository, clock: seatClock });
    const waitlist = createWaitlistService({ repository, clock: seatClock, seatService: seats, offerDurationMs: 1000 });
    seats.setWaitlistService(waitlist);
    const bookings = createBookingService({ repository, paymentGateway: gateway, now: seatClock.now, seatService: seats });
    const event = await events.createEvent('org', { title: 'T', city: 'Lagos', startsAt: '2026-12-01T00:00:00Z' });
    const tier = await events.addTier('org', event.id, { name: 'General', priceCents: 10000, capacity: 2 });
    await events.publishEvent('org', event.id);
    return { repository, gateway, bookings, seats, waitlist, event, tier };
  }

  it('cancels a paid booking once, refunds once, and releases seats once', async () => {
    const now = new Date('2026-01-01T00:00:00Z');
    const state = await setup(now);
    const booking = await state.bookings.book('ada', { tierId: state.tier.id, quantity: 1 });
    await state.bookings.pay('ada', booking.reference, { paymentToken: 'tok_success' });
    const first = await state.bookings.cancel('ada', booking.reference);
    assert.equal(first.status, 'refunded');
    assert.equal(state.gateway.refundCount, 1);
    assert.equal((await state.repository.findTier(state.tier.id)).sold, 0);
    await assert.rejects(state.bookings.cancel('ada', booking.reference), { code: 'INVALID_TRANSITION' });
    assert.equal(state.gateway.refundCount, 1);
    assert.equal((await state.repository.findTier(state.tier.id)).sold, 0);
  });

  it('expires an unpaid hold exactly at the hold time and releases the seats', async () => {
    let now = new Date('2026-01-01T00:00:00Z');
    const repository = createMemoryRepository();
    const gateway = createMockPaymentGateway();
    const seats = createSeatService({ repository, clock: { now: () => now } });
    const waitlist = createWaitlistService({ repository, clock: { now: () => now }, seatService: seats });
    seats.setWaitlistService(waitlist);
    const bookings = createBookingService({ repository, paymentGateway: gateway, now: () => now, seatService: seats });
    const event = await createEventService({ repository }).createEvent('org', { title: 'T', city: 'Lagos', startsAt: '2027-01-01T00:00:00Z' });
    const tier = await createEventService({ repository }).addTier('org', event.id, { name: 'G', priceCents: 100, capacity: 1 });
    await createEventService({ repository }).publishEvent('org', event.id);
    const booking = await bookings.book('ada', { tierId: tier.id, quantity: 1 });
    now = new Date(now.getTime() + 10 * 60 * 1000);
    const maintenance = createMaintenanceJob({ repository, seatService: seats, waitlistService: waitlist, clock: { now: () => now } });
    const cancelled = await maintenance();
    assert.equal(cancelled.length, 1);
    assert.equal(cancelled[0].status, 'cancelled');
    assert.equal((await repository.findTier(tier.id)).sold, 0);
    await assert.rejects(bookings.pay('ada', booking.reference, { paymentToken: 'tok_success' }), { code: 'BOOKING_EXPIRED' });
  });
});

describe('waitlist offers', () => {
  it('offers in order and passes an expired offer to the next person', async () => {
    const repository = createMemoryRepository();
    let now = new Date('2026-01-01T00:00:00Z');
    const clock = { now: () => now };
    const seats = createSeatService({ repository, clock });
    const waitlist = createWaitlistService({ repository, clock, seatService: seats, offerDurationMs: 1000 });
    seats.setWaitlistService(waitlist);

    await repository.insertTier({ id: 'tier', eventId: 'event', name: 'General', priceCents: 100, capacity: 1, sold: 1 });
    await waitlist.join('a', { tierId: 'tier' });
    await waitlist.join('b', { tierId: 'tier' });
    await waitlist.join('c', { tierId: 'tier' });

    await seats.releaseSeats('tier', 1);
    const first = (await repository.listWaitlistOffers()).find((offer) => offer.status === 'offered');
    assert.equal(first.userId, 'a');
    assert.equal((await repository.findTier('tier')).sold, 1);

    now = new Date(now.getTime() + 1000);
    await waitlist.expireOffers();
    const offers = await repository.listWaitlistOffers();
    const active = offers.find((offer) => offer.status === 'offered');
    assert.equal(active.userId, 'b');
    await assert.rejects(waitlist.accept('a', first.id), { code: 'OFFER_EXPIRED' });
  });
});
