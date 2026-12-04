// Run with: npm run demo

import { DomainError } from '../src/domain/errors.js';
import {
  createStore,
  createEvent,
  addTier,
  bookTickets,
  cancelBooking,
  findBookingByReference,
  joinWaitlist,
  nextOnWaitlist,
  seatsLeft,
} from '../src/domain/inventory.js';

const store = createStore();

const event = createEvent(store, {
  title: 'Lagos Tech Meetup',
  city: 'Lagos',
  venue: 'Yaba Hub',
  startsAt: '2027-03-06T17:00:00Z',
  organizerId: 'organizer-1',
});
const tier = addTier(store, event.id, { name: 'General', priceCents: 500_000, capacity: 3 });
console.log(`Created "${event.title}" with ${tier.capacity} seats in ${tier.name}.\n`);

// Prints the outcome. Only expected (domain) failures are caught; bugs still crash.
function attempt(label, action) {
  try {
    const result = action();
    console.log(`OK    ${label}`);
    return result;
  } catch (error) {
    if (!(error instanceof DomainError)) throw error;
    console.log(`FAIL  ${label} -> ${error.code}: ${error.message}`);
    return undefined;
  }
}

const ada = attempt('Ada books 2 tickets', () => bookTickets(store, tier.id, 'Ada', 2));
attempt('Bayo books 2 tickets', () => bookTickets(store, tier.id, 'Bayo', 2));
attempt('Bayo books 1 ticket', () => bookTickets(store, tier.id, 'Bayo', 1));
console.log(`Seats left: ${seatsLeft(tier)}. The event is sold out.\n`);

attempt('Efe books 1 ticket', () => bookTickets(store, tier.id, 'Efe', 1));
attempt('Chidi joins the waitlist for 2 seats', () => joinWaitlist(store, tier.id, 'Chidi', 2));
attempt('Dayo joins the waitlist for 1 seat', () => joinWaitlist(store, tier.id, 'Dayo', 1));

const found = findBookingByReference(store, ada.reference);
console.log(`\nReference ${found.reference}: ${found.userId}, ${found.quantity} ticket(s), ${found.amountCents} cents\n`);

attempt('Ada cancels', () => cancelBooking(store, ada.reference));
attempt('Ada cancels again', () => cancelBooking(store, ada.reference));
console.log(`Seats left: ${seatsLeft(tier)}`);

const next = nextOnWaitlist(store, tier.id);
console.log(`Next in line: ${next.userId}, waiting for ${next.quantity} seat(s).`);
