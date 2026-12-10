// Tests for the browser code that does not need a browser: money formatting,
// the quantity rules, and api.js against a real server. ui.js only touches the DOM
// inside el() and clear(), so its pure helpers can be imported in Node.

import { after, before, describe, it } from 'node:test';
import assert from 'node:assert/strict';
import {
  clampQuantity,
  dayChipParts,
  eventDays,
  formatCountdown,
  formatPrice,
  lagosDayKey,
  lagosToIso,
  maxQuantity,
  parseNaira,
  POSTER_TONES,
  posterTone,
} from '../public/js/ui.js';
import * as api from '../public/js/api.js';
import { clearSession, getSession, safeNext, saveSession } from '../public/js/session.js';
import { createTicketingServer } from '../src/server.js';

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

describe('organizer input', () => {
  it('turns naira into whole cents, or null', () => {
    assert.equal(parseNaira('5000'), 500000);
    assert.equal(parseNaira('19.99'), 1999);
    assert.equal(parseNaira('0.5'), 50);
    assert.equal(parseNaira('0'), 0);
    for (const bad of ['', '-1', '1.999', '1,000', 'abc']) assert.equal(parseNaira(bad), null);
  });

  it('reads a date and time as Nigerian time', () => {
    assert.equal(new Date(lagosToIso('2026-12-12T18:00')).toISOString(), '2026-12-12T17:00:00.000Z');
    assert.equal(lagosToIso(''), undefined);
  });
});

describe('day chips', () => {
  it('reads the calendar day in Nigerian time, not the viewer\'s', () => {
    assert.equal(lagosDayKey('2026-12-10T10:00:00Z'), '2026-12-10');
    assert.equal(lagosDayKey('2026-12-05T23:30:00Z'), '2026-12-06'); // 00:30 in Lagos
    assert.equal(lagosDayKey('2026-12-05T22:59:00Z'), '2026-12-05'); // 23:59 in Lagos
  });

  it('lists each day with events once, earliest first', () => {
    const events = [
      { startsAt: '2026-12-19T20:00:00Z' },
      { startsAt: '2026-12-05T17:00:00Z' },
      { startsAt: '2026-12-19T09:00:00Z' },
    ];
    assert.deepEqual(eventDays(events), ['2026-12-05', '2026-12-19']);
    assert.deepEqual(eventDays([]), []);
  });

  it('splits a day into the words a chip shows', () => {
    assert.deepEqual(dayChipParts('2026-12-10'), { weekday: 'Thu', day: '10', month: 'Dec' });
    assert.deepEqual(dayChipParts('2027-01-05'), { weekday: 'Tue', day: '5', month: 'Jan' });
  });
});

describe('poster colours', () => {
  it('always gives the same tone to the same event, inside the palette', () => {
    assert.equal(posterTone('abc-123'), posterTone('abc-123'));
    for (const key of ['a', 'b', 'c', '9a183762-6fa0-4a35-bb49-f8e35cd533f3', '', 12345]) {
      const tone = posterTone(key);
      assert.ok(Number.isInteger(tone) && tone >= 0 && tone < POSTER_TONES);
    }
  });
});

describe('where login may send you', () => {
  it('only to our own pages', () => {
    assert.equal(safeNext('event.html?id=abc-123'), 'event.html?id=abc-123');
    for (const bad of ['https://evil.example', '//evil.example', 'javascript:alert(1)', null]) {
      assert.equal(safeNext(bad), null);
    }
  });
});

describe('api.js against the real server', () => {
  const server = createTicketingServer({ tokenSecret: 'test-only-secret-that-is-long-enough-000' });
  const realFetch = globalThis.fetch;
  const sent = []; // the Authorization header of each call

  before(async () => {
    await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
    const base = `http://127.0.0.1:${server.address().port}`;
    // A browser resolves "/api/..." against the page; Node needs the whole URL.
    globalThis.fetch = (path, options) => {
      sent.push(options?.headers?.authorization);
      return realFetch(`${base}${path}`, options);
    };
  });

  after(async () => {
    globalThis.fetch = realFetch;
    clearSession();
    await new Promise((resolve) => server.close(resolve));
  });

  const account = (email, role) => api.signup({ email, role, password: 'correct horse' });

  it('runs the whole path: publish as organizer, then book and pay as attendee', async () => {
    saveSession(await account('org@example.com', 'organizer'));
    const event = await api.createEvent({ title: 'Gala', city: 'Lagos', startsAt: lagosToIso('2027-01-01T18:00') });
    const tier = await api.addTier(event.id, { name: 'General', priceCents: 500000, capacity: 5 });
    await api.publishEvent(event.id);
    assert.equal((await api.listMyEvents()).events.length, 1);

    saveSession(await account('ada@example.com', 'attendee'));
    assert.equal((await api.getMe()).user.role, 'attendee');
    assert.equal((await api.listEvents({ q: 'gala', sort: 'price' })).events.length, 1);
    const booking = await api.createBooking({ tierId: tier.id, quantity: 2 });
    await assert.rejects(api.pay(booking.reference, { paymentToken: 'tok_declined' }), { code: 'PAYMENT_DECLINED', status: 402 });
    await api.pay(booking.reference, { paymentToken: api.tokenizeCard('4242 4242 4242 4242') });

    const [mine] = (await api.listMyBookings()).bookings;
    assert.deepEqual([mine.status, mine.eventTitle, mine.tierName], ['paid', 'Gala', 'General']);
    assert.equal(sent.at(-1), `Bearer ${getSession().token}`);
  });

  it('forgets a token the server refuses', async () => {
    saveSession({ token: 'not.a.token', user: { role: 'attendee' } });
    await assert.rejects(api.listMyBookings(), { code: 'UNAUTHENTICATED', status: 401 });
    assert.equal(getSession(), null);
  });

  it('reports an unreachable server as an ApiError', async () => {
    const working = globalThis.fetch;
    globalThis.fetch = () => Promise.reject(new TypeError('fetch failed'));
    try {
      await assert.rejects(api.listEvents(), (error) => error instanceof api.ApiError && error.code === 'NETWORK');
    } finally {
      globalThis.fetch = working;
    }
  });
});
