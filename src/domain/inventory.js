// The Build 1 domain core: booking rules over in-memory Maps. No I/O.
// Every function checks everything that can fail BEFORE it changes anything.

import { DomainError } from './errors.js';
import { newId, newReference } from './ids.js';
import { Queue } from './waitlistQueue.js';

export const MAX_TICKETS_PER_BOOKING = 10;

// ISO 8601 with a time zone, so a date means the same moment on every computer.
const ISO_DATE_TIME = /^(\d{4}-\d{2}-\d{2})T([01]\d|2[0-3]):[0-5]\d(:[0-5]\d(\.\d{1,3})?)?(Z|[+-]([01]\d|2[0-3]):[0-5]\d)$/;

export function createStore() {
  return {
    events: new Map(), // eventId -> event
    tiers: new Map(), // tierId -> tier
    bookings: new Map(), // bookingId -> booking
    bookingsByReference: new Map(), // reference -> booking (O(1) lookup)
    waitlists: new Map(), // tierId -> Queue
  };
}

function invalid(message) {
  return new DomainError('VALIDATION', message);
}

function requireStore(store) {
  if (!(store?.bookingsByReference instanceof Map)) throw invalid('A store from createStore() is required');
}

function requireObject(value, field) {
  if (value === null || typeof value !== 'object') throw invalid(`${field} must be an object`);
  return value;
}

function requireText(value, field) {
  if (typeof value !== 'string' || value.trim() === '') throw invalid(`${field} is required`);
  return value.trim();
}

function requireWholeNumber(value, field, min, max = Number.MAX_SAFE_INTEGER) {
  if (!Number.isSafeInteger(value) || value < min || value > max) {
    throw invalid(`${field} must be a whole number from ${min} to ${max}`);
  }
  return value;
}

function requireDateTime(value, field) {
  const match = typeof value === 'string' ? ISO_DATE_TIME.exec(value) : null;
  // Date silently rolls 30 February over into March, so check the day survives a round trip.
  const day = match ? new Date(`${match[1]}T00:00:00Z`) : null;
  if (!day || Number.isNaN(day.getTime()) || !day.toISOString().startsWith(match[1])) {
    throw invalid(`${field} must be a real date and time such as 2027-03-06T17:00:00Z`);
  }
  return new Date(value).toISOString();
}

function getTier(store, tierId) {
  requireStore(store);
  const tier = store.tiers.get(requireText(tierId, 'tierId'));
  if (!tier) throw new DomainError('NOT_FOUND', 'Ticket tier not found');
  return tier;
}

export function seatsLeft(tier) {
  return tier.capacity - tier.sold;
}

export function createEvent(store, input) {
  requireStore(store);
  const { title, city, venue, startsAt, organizerId } = requireObject(input, 'Event details');
  const event = {
    id: newId(),
    organizerId: requireText(organizerId, 'organizerId'),
    title: requireText(title, 'Title'),
    city: requireText(city, 'City'),
    venue: requireText(venue, 'Venue'),
    startsAt: requireDateTime(startsAt, 'startsAt'),
    status: 'draft',
    tierIds: [],
  };
  store.events.set(event.id, event);
  return event;
}

export function addTier(store, eventId, input) {
  requireStore(store);
  const event = store.events.get(requireText(eventId, 'eventId'));
  if (!event) throw new DomainError('NOT_FOUND', 'Event not found');
  const { name, priceCents, capacity } = requireObject(input, 'Tier details');

  // The price limit keeps price x 10 tickets an exact integer.
  const maxPrice = Math.floor(Number.MAX_SAFE_INTEGER / MAX_TICKETS_PER_BOOKING);
  const tier = {
    id: newId(),
    eventId: event.id,
    name: requireText(name, 'Tier name'),
    priceCents: requireWholeNumber(priceCents, 'priceCents', 0, maxPrice),
    capacity: requireWholeNumber(capacity, 'capacity', 1),
    sold: 0,
  };
  store.tiers.set(tier.id, tier);
  store.waitlists.set(tier.id, new Queue());
  event.tierIds.push(tier.id);
  return tier;
}

export function bookTickets(store, tierId, userId, quantity) {
  const tier = getTier(store, tierId);
  const buyer = requireText(userId, 'userId');
  requireWholeNumber(quantity, 'quantity', 1, MAX_TICKETS_PER_BOOKING);

  const left = seatsLeft(tier);
  if (quantity > left) {
    const message = left === 0 ? `${tier.name} is sold out` : `Only ${left} ticket(s) left in ${tier.name}`;
    throw new DomainError('SOLD_OUT', message, { seatsLeft: left });
  }

  let reference;
  do {
    reference = newReference();
  } while (store.bookingsByReference.has(reference));

  const booking = {
    id: newId(),
    reference,
    userId: buyer,
    tierId: tier.id,
    quantity,
    amountCents: tier.priceCents * quantity,
    status: 'pending',
    createdAt: new Date().toISOString(),
  };
  tier.sold += quantity;
  store.bookings.set(booking.id, booking);
  store.bookingsByReference.set(reference, booking);
  return booking;
}

// Accepts lower case and surrounding spaces, since people type what they hear.
export function findBookingByReference(store, reference) {
  requireStore(store);
  const key = requireText(reference, 'reference').toUpperCase();
  const booking = store.bookingsByReference.get(key);
  if (!booking) throw new DomainError('NOT_FOUND', 'Booking not found');
  return booking;
}

export function cancelBooking(store, reference) {
  const booking = findBookingByReference(store, reference);
  if (booking.status === 'cancelled') {
    throw new DomainError('ALREADY_CANCELLED', 'This booking is already cancelled');
  }
  const tier = getTier(store, booking.tierId);
  tier.sold -= booking.quantity;
  booking.status = 'cancelled';
  return booking;
}

export function joinWaitlist(store, tierId, userId, quantity) {
  const tier = getTier(store, tierId);
  const waiting = requireText(userId, 'userId');
  // Asking for more than the tier holds could never be met and would block the line.
  requireWholeNumber(quantity, 'quantity', 1, Math.min(MAX_TICKETS_PER_BOOKING, tier.capacity));
  if (seatsLeft(tier) >= quantity) {
    throw new DomainError('NOT_SOLD_OUT', 'Seats are available, so book them instead');
  }
  const queue = store.waitlists.get(tier.id);
  queue.enqueue({ userId: waiting, quantity });
  return { position: queue.size };
}

// Who is at the head of the line? Looks only: nobody is removed or offered seats.
export function nextOnWaitlist(store, tierId) {
  const tier = getTier(store, tierId);
  return store.waitlists.get(tier.id).peek();
}
