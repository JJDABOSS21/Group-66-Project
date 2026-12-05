// Fake data for Build 6. Only api.js imports this file.
// It has the same fields as the real database rows from Build 5 (see
// scripts/seed.js): money is whole cents, dates are ISO strings, and a tier's
// seatsLeft is capacity - sold.

export const MOCK_DELAY_MS = 150; // pretend the network takes a moment

// A function, so tests (and a reset) can get a fresh copy.
export function createMockData() {
  return {
    events: [
      {
        id: 'evt-lagos-tech',
        organizerId: 'org-1',
        title: 'Lagos Tech Meetup',
        city: 'Lagos',
        venue: 'Landmark Centre',
        startsAt: '2026-12-12T17:00:00.000Z',
        status: 'published',
      },
      {
        id: 'evt-afrobeats',
        organizerId: 'org-1',
        title: 'Afrobeats Night',
        city: 'Lagos',
        venue: 'Eko Hotel',
        startsAt: '2026-12-19T20:00:00.000Z',
        status: 'published',
      },
      {
        id: 'evt-abuja-design',
        organizerId: 'org-1',
        title: 'Abuja Design Summit',
        city: 'Abuja',
        venue: 'Transcorp Hilton',
        startsAt: '2027-01-16T09:00:00.000Z',
        status: 'published',
      },
      {
        id: 'evt-ibadan-books',
        organizerId: 'org-1',
        title: 'Ibadan Book Fair',
        city: 'Ibadan',
        venue: 'University of Ibadan',
        startsAt: '2027-02-06T10:00:00.000Z',
        status: 'published',
      },
      {
        id: 'evt-jazz-sold-out',
        organizerId: 'org-1',
        title: 'Abuja Jazz Night',
        city: 'Abuja',
        venue: 'Jabi Lake Park',
        startsAt: '2026-12-26T19:00:00.000Z',
        status: 'published',
      },
      {
        id: 'evt-draft',
        organizerId: 'org-1',
        title: 'Unannounced Festival',
        city: 'Lagos',
        venue: 'To be confirmed',
        startsAt: '2027-03-20T12:00:00.000Z',
        status: 'draft',
      },
    ],
    tiers: [
      { id: 'tier-lagos-general', eventId: 'evt-lagos-tech', name: 'General', priceCents: 500000, capacity: 100, sold: 40 },
      { id: 'tier-lagos-vip', eventId: 'evt-lagos-tech', name: 'VIP', priceCents: 1500000, capacity: 20, sold: 18 },
      { id: 'tier-afro-regular', eventId: 'evt-afrobeats', name: 'Regular', priceCents: 800000, capacity: 300, sold: 120 },
      // A sold-out tier on an event that still has other seats.
      { id: 'tier-afro-table', eventId: 'evt-afrobeats', name: 'Table for 4', priceCents: 6000000, capacity: 1, sold: 1 },
      { id: 'tier-abuja-standard', eventId: 'evt-abuja-design', name: 'Standard', priceCents: 1000000, capacity: 150, sold: 10 },
      { id: 'tier-abuja-student', eventId: 'evt-abuja-design', name: 'Student', priceCents: 250000, capacity: 30, sold: 29 },
      { id: 'tier-ibadan-free', eventId: 'evt-ibadan-books', name: 'Free entry', priceCents: 0, capacity: 500, sold: 0 },
      // A whole event that is sold out.
      { id: 'tier-jazz-general', eventId: 'evt-jazz-sold-out', name: 'General', priceCents: 350000, capacity: 80, sold: 80 },
      { id: 'tier-draft-general', eventId: 'evt-draft', name: 'General', priceCents: 400000, capacity: 50, sold: 0 },
    ],
    bookings: [],
  };
}
