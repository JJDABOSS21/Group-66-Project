// One test per acceptance criterion in docs/build-2.md, then the prompt's extra checks.
import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import {
  createStore, createEvent, addTier, publishEvent, unpublishEvent, listEventSummaries,
  bookTickets, cancelBooking, joinWaitlist, seatsLeft,
} from '../src/domain/inventory.js';
import { filterEvents, sortEvents, searchEvents } from '../src/domain/eventSearch.js';
import { DomainError } from '../src/domain/errors.js';

const throwsCode = (fn, code) =>
  assert.throws(fn, (error) => error instanceof DomainError && error.code === code);
const titles = (events) => events.map((event) => event.title);

const details = (over = {}) => ({
  title: 'Meetup', city: 'Lagos', venue: 'Hall', startsAt: '2026-12-05T17:00:00Z', organizerId: 'org', ...over,
});

// A summary as the event list would show it.
const summary = (title, over = {}) => Object.freeze({
  id: title, title, city: 'Lagos', venue: 'Hall', startsAt: '2026-12-05T17:00:00.000Z',
  status: 'published', tierCount: 1, minPriceCents: 1000, seatsLeft: 10, ...over,
});

function setup(capacity = 3) {
  const store = createStore();
  const event = createEvent(store, details());
  const tier = addTier(store, event.id, { name: 'General', priceCents: 500_000, capacity });
  publishEvent(store, event.id);
  return { store, event, tier };
}

describe('S02: create an event', () => {
  it('saves a draft with a new id that is not on the public list', () => {
    const store = createStore();
    const first = createEvent(store, details());
    const second = createEvent(store, details());
    assert.equal(first.status, 'draft');
    assert.notEqual(first.id, second.id);
    assert.equal(store.events.get(first.id), first);
    assert.deepEqual(listEventSummaries(store), []);
  });

  it('rejects a missing title or city, or an unreal date, and saves nothing', () => {
    const store = createStore();
    const bad = [
      { title: undefined }, { city: undefined }, { startsAt: undefined }, { startsAt: null },
      { startsAt: 'soon' }, { startsAt: '2026-02-30' }, { startsAt: '2026-12-05T17:00' },
    ];
    for (const over of bad) throwsCode(() => createEvent(store, details(over)), 'VALIDATION');
    assert.equal(store.events.size, 0);
  });
});

describe('S03: add ticket tiers', () => {
  it('saves a tier on a draft with 0 sold and 100 seats left', () => {
    const store = createStore();
    const event = createEvent(store, details());
    const tier = addTier(store, event.id, { name: 'General', priceCents: 500_000, capacity: 100 });
    assert.equal(store.tiers.get(tier.id), tier);
    assert.equal(tier.sold, 0);
    assert.equal(seatsLeft(tier), 100);
  });

  it('rejects a fractional price or a capacity below 1', () => {
    const { store, event } = setup();
    throwsCode(() => addTier(store, event.id, { name: 'x', priceCents: 10.5, capacity: 5 }), 'VALIDATION');
    throwsCode(() => addTier(store, event.id, { name: 'x', priceCents: 100, capacity: 0 }), 'VALIDATION');
    assert.equal(store.tiers.size, 1);
  });

  it('rejects an unknown event id with NOT_FOUND', () => {
    throwsCode(() => addTier(createStore(), 'missing', { name: 'x', priceCents: 1, capacity: 1 }), 'NOT_FOUND');
  });
});

// S04: docs/build-2.md has no class criteria yet. This covers only the rule in the prompt.
describe('Publishing (rule from the prompt)', () => {
  it('refuses to publish an event with no tiers and leaves it a draft', () => {
    const store = createStore();
    const event = createEvent(store, details());
    throwsCode(() => publishEvent(store, event.id), 'INVALID_STATE');
    assert.equal(event.status, 'draft');
  });

  it('publishes an event to the public list and removes it when unpublished', () => {
    const { store, event } = setup();
    assert.deepEqual(titles(listEventSummaries(store)), ['Meetup']);

    unpublishEvent(store, event.id);
    assert.equal(event.status, 'draft');
    assert.deepEqual(listEventSummaries(store), []);
    assert.deepEqual(titles(listEventSummaries(store, { publishedOnly: false })), ['Meetup']);
  });
});

describe('S05: search, filter and sort', () => {
  it('searching "JAZZ" returns only Abuja Jazz Night', () => {
    const list = [summary('Lagos Tech Meetup'), summary('Abuja Jazz Night')];
    assert.deepEqual(titles(searchEvents(list, { q: 'JAZZ' })), ['Abuja Jazz Night']);
  });

  it('filters by city whatever the capital letters', () => {
    const list = [summary('A'), summary('B', { city: 'Abuja' }), summary('C', { city: 'LAGOS' })];
    assert.deepEqual(titles(filterEvents(list, { city: 'lagos' })), ['A', 'C']);
  });

  it('applies a maximum price, cheapest first, without events that have no tiers', () => {
    const list = [
      summary('Dear', { minPriceCents: 9000 }),
      summary('Mid', { minPriceCents: 3000 }),
      summary('None', { minPriceCents: null, tierCount: 0 }),
      summary('Cheap', { minPriceCents: 100 }),
    ];
    assert.deepEqual(titles(searchEvents(list, { maxPriceCents: 3000 }, 'price')), ['Cheap', 'Mid']);
  });

  it('sorts by date, with equal start times in title order', () => {
    const list = [
      summary('Beta'),
      summary('Alpha'),
      summary('Zulu', { startsAt: '2026-12-04T17:00:00.000Z' }),
    ];
    assert.deepEqual(titles(sortEvents(list, 'date')), ['Zulu', 'Alpha', 'Beta']);
  });

  it('includes a 5 PM event when filtering up to that date', () => {
    assert.equal(filterEvents([summary('A')], { to: '2026-12-05' }).length, 1);
  });

  it('rejects a bad date, a fractional price or an unknown sort', () => {
    const list = [summary('A')];
    for (const criteria of [{ from: 'x' }, { to: '2026-02-30' }, { maxPriceCents: 1.5 }, { q: 5 }, { city: null }]) {
      throwsCode(() => searchEvents(list, criteria), 'VALIDATION');
    }
    throwsCode(() => searchEvents(list, {}, 'popularity'), 'VALIDATION');
  });

  it('leaves the original list unchanged', () => {
    // Frozen, so any attempt to change the list or an event would throw.
    const list = Object.freeze([summary('B'), summary('A')]);
    filterEvents(list, { q: 'a' });
    sortEvents(list, 'date');
    searchEvents(list, {}, 'price');
    assert.deepEqual(titles(list), ['B', 'A']);
  });

  it('handles an empty list', () => {
    assert.deepEqual(filterEvents([], { q: 'a' }), []);
    assert.deepEqual(sortEvents([], 'price'), []);
    assert.deepEqual(searchEvents([]), []);
  });

  it('does not match text that spans the title and the venue', () => {
    assert.deepEqual(filterEvents([summary('Jazz Night')], { q: 'night hall' }), []);
  });
});

describe('S06: book tickets', () => {
  it('creates a pending booking for 2 of 3 seats, priced in whole cents', () => {
    const { store, tier } = setup();
    const booking = bookTickets(store, tier.id, 'ada', 2);
    assert.equal(booking.status, 'pending');
    assert.equal(booking.quantity, 2);
    assert.equal(booking.amountCents, 1_000_000);
    assert.equal(seatsLeft(tier), 1);
  });

  it('rejects 2 when 1 is left with SOLD_OUT and changes nothing', () => {
    const { store, tier } = setup();
    bookTickets(store, tier.id, 'ada', 2);
    const before = structuredClone([tier, [...store.bookings]]);
    throwsCode(() => bookTickets(store, tier.id, 'bayo', 2), 'SOLD_OUT');
    assert.deepEqual([tier, [...store.bookings]], before);
  });

  it('rejects a quantity that is 0, negative, fractional or over 10', () => {
    const { store, tier } = setup(20);
    for (const quantity of [0, -1, 1.5, 11]) {
      throwsCode(() => bookTickets(store, tier.id, 'ada', quantity), 'VALIDATION');
    }
    assert.equal(tier.sold, 0);
  });
});

// VALIDATION, NOT_FOUND, SOLD_OUT and INVALID_STATE are covered above.
describe('remaining error codes', () => {
  it('NOT_SOLD_OUT when joining a waitlist while seats are free', () => {
    const { store, tier } = setup();
    throwsCode(() => joinWaitlist(store, tier.id, 'ada', 1), 'NOT_SOLD_OUT');
  });

  it('NOT_FOUND when cancelling an unknown reference', () => {
    throwsCode(() => cancelBooking(createStore(), 'NOPE'), 'NOT_FOUND');
  });
});
