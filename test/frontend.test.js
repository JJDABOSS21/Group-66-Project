// Tests for the browser code that does not need a browser: money formatting,
// the quantity rules, and the mock API (api.js). ui.js only touches the DOM
// inside el() and clear(), so its pure helpers can be imported in Node.

import { beforeEach, describe, it } from 'node:test';
import assert from 'node:assert/strict';
import {
  clampQuantity,
  formatCountdown,
  formatPrice,
  maxQuantity,
} from '../public/js/ui.js';
import {
  ApiError,
  createBooking,
  getEvent,
  listEvents,
  pay,
  resetMockData,
  tokenizeCard,
} from '../public/js/api.js';

const rejectsWith = (promise, code) =>
  assert.rejects(promise, (error) => error instanceof ApiError && error.code === code);

describe('formatPrice', () => {
  it('shows whole cents as naira', () => {
    assert.equal(formatPrice(250000), '₦2,500');
    assert.equal(formatPrice(500000), '₦5,000');
    assert.equal(formatPrice(6000000), '₦60,000');
    assert.equal(formatPrice(123456789), '₦1,234,567.89');
  });

  it('shows kobo only when there are some', () => {
    assert.equal(formatPrice(250050), '₦2,500.50');
    assert.equal(formatPrice(5), '₦0.05');
  });

  it('shows 0 as Free', () => {
    assert.equal(formatPrice(0), 'Free');
  });

  it('refuses anything that is not whole, non-negative cents', () => {
    for (const bad of [-1, 1.5, '2500', NaN, undefined]) {
      assert.throws(() => formatPrice(bad), RangeError);
    }
  });
});

describe('quantity rules', () => {
  it('never allows more than 10 or more than the seats left', () => {
    assert.equal(maxQuantity(100), 10);
    assert.equal(maxQuantity(10), 10);
    assert.equal(maxQuantity(3), 3);
    assert.equal(maxQuantity(1), 1);
  });

  it('allows nothing when sold out', () => {
    assert.equal(maxQuantity(0), 0);
    assert.equal(maxQuantity(-2), 0);
  });

  it('clamps a typed quantity into 1..max', () => {
    assert.equal(clampQuantity('15', 10), 10);
    assert.equal(clampQuantity('5', 3), 3);
    assert.equal(clampQuantity('0', 10), 1);
    assert.equal(clampQuantity('-4', 10), 1);
    assert.equal(clampQuantity('', 10), 1);
    assert.equal(clampQuantity('abc', 10), 1);
    assert.equal(clampQuantity('7', 10), 7);
  });
});

describe('formatCountdown', () => {
  it('shows minutes and seconds and never goes below zero', () => {
    assert.equal(formatCountdown(600), '10:00');
    assert.equal(formatCountdown(605), '10:05');
    assert.equal(formatCountdown(59.2), '1:00');
    assert.equal(formatCountdown(0), '0:00');
    assert.equal(formatCountdown(-5), '0:00');
  });
});

describe('mock API (same shapes as docs/api-examples.md)', () => {
  beforeEach(() => resetMockData());

  it('lists only published events, soonest first, with the summary fields', async () => {
    const { events } = await listEvents();
    assert.ok(events.length >= 4);
    assert.equal(events.some((event) => event.status !== 'published'), false);
    assert.deepEqual(events.map((e) => e.startsAt), events.map((e) => e.startsAt).sort());
    assert.deepEqual(Object.keys(events[0]).sort(), [
      'city', 'id', 'minPriceCents', 'seatsLeft', 'startsAt', 'status', 'tierCount', 'title', 'venue',
    ]);
  });

  it('searches title or venue and filters city, ignoring case', async () => {
    assert.deepEqual((await listEvents({ q: 'JAZZ' })).events.map((e) => e.title), ['Abuja Jazz Night']);
    assert.deepEqual((await listEvents({ q: 'eko' })).events.map((e) => e.title), ['Afrobeats Night']);
    const lagos = (await listEvents({ city: 'lagos' })).events;
    assert.ok(lagos.length >= 2 && lagos.every((e) => e.city === 'Lagos'));
  });

  it('filters by the cheapest tier and sorts by price', async () => {
    const { events } = await listEvents({ maxPriceCents: 500000, sort: 'price' });
    assert.ok(events.every((e) => e.minPriceCents <= 500000));
    const prices = events.map((e) => e.minPriceCents);
    assert.deepEqual(prices, [...prices].sort((a, b) => a - b));
  });

  it('sorts by availability, most seats first', async () => {
    const { events } = await listEvents({ sort: 'availability' });
    const seats = events.map((e) => e.seatsLeft);
    assert.deepEqual(seats, [...seats].sort((a, b) => b - a));
  });

  it('rejects a bad sort or price with VALIDATION', async () => {
    await rejectsWith(listEvents({ sort: 'popularity' }), 'VALIDATION');
    await rejectsWith(listEvents({ maxPriceCents: 12.5 }), 'VALIDATION');
  });

  it('returns an event with its tiers and seatsLeft, and hides drafts', async () => {
    const event = await getEvent('evt-lagos-tech');
    assert.equal(event.tiers.length, 2);
    for (const tier of event.tiers) assert.equal(tier.seatsLeft, tier.capacity - tier.sold);
    await rejectsWith(getEvent('evt-draft'), 'NOT_FOUND');
    await rejectsWith(getEvent('nope'), 'NOT_FOUND');
  });

  it('marks a sold-out tier with 0 seats left, and refuses to book it', async () => {
    const event = await getEvent('evt-afrobeats');
    const table = event.tiers.find((t) => t.name === 'Table for 4');
    assert.equal(table.seatsLeft, 0);
    await rejectsWith(createBooking({ tierId: table.id, quantity: 1 }), 'SOLD_OUT');
  });

  it('books: pending booking priced in whole cents, and the seats are taken', async () => {
    const booking = await createBooking({ tierId: 'tier-lagos-general', quantity: 2 });
    assert.equal(booking.status, 'pending');
    assert.equal(booking.amountCents, 1000000);
    assert.match(booking.reference, /^[A-HJ-NP-Z2-9]{8}$/);
    const tier = (await getEvent('evt-lagos-tech')).tiers.find((t) => t.id === 'tier-lagos-general');
    assert.equal(tier.seatsLeft, 58);
  });

  it('refuses more seats than are left, and changes nothing', async () => {
    await rejectsWith(createBooking({ tierId: 'tier-lagos-vip', quantity: 3 }), 'SOLD_OUT');
    const tier = (await getEvent('evt-lagos-tech')).tiers.find((t) => t.id === 'tier-lagos-vip');
    assert.equal(tier.seatsLeft, 2);
  });

  it('refuses a quantity of 0, negative, fractional or above 10', async () => {
    for (const quantity of [0, -1, 1.5, 11, '2']) {
      await rejectsWith(createBooking({ tierId: 'tier-lagos-general', quantity }), 'VALIDATION');
    }
  });

  it('pays with a valid card', async () => {
    const { reference } = await createBooking({ tierId: 'tier-lagos-general', quantity: 1 });
    const paid = await pay(reference, { paymentToken: tokenizeCard('4242 4242 4242 4242') });
    assert.equal(paid.status, 'paid');
    assert.equal(paid.reference, reference);
  });

  it('declines a bad card, keeps the booking pending, and lets the person try again', async () => {
    const { reference } = await createBooking({ tierId: 'tier-lagos-general', quantity: 1 });
    const declined = tokenizeCard('4000 0000 0000 0002');
    await rejectsWith(pay(reference, { paymentToken: declined }), 'PAYMENT_DECLINED');
    const retry = await pay(reference, { paymentToken: tokenizeCard('4242424242424242') });
    assert.equal(retry.status, 'paid');
  });

  it('refuses to pay twice', async () => {
    const { reference } = await createBooking({ tierId: 'tier-lagos-general', quantity: 1 });
    await pay(reference, { paymentToken: 'tok_success' });
    await rejectsWith(pay(reference, { paymentToken: 'tok_success' }), 'INVALID_TRANSITION');
  });

  it('gives an ApiError the same code and status as the real API', async () => {
    await assert.rejects(
      createBooking({ tierId: 'tier-afro-table', quantity: 1 }),
      (error) => error.code === 'SOLD_OUT' && error.status === 409,
    );
    await assert.rejects(pay('NOPE1234', { paymentToken: 'tok_success' }), (error) => error.code === 'NOT_FOUND' && error.status === 404);
  });
});
