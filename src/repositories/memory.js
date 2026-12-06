// Build 4: a repository that keeps everything in memory.
// It only reads and writes. Every rule lives in the services.
// Build 5 adds src/repositories/sqlite.js with the same async methods. The
// server uses SQLite; this one stays for fast tests and comparison.
//
// Records are copied in and out, so a caller can never change stored data by
// editing an object it was handed. That is how a real database behaves too.

const copy = (record) => (record === undefined ? undefined : structuredClone(record));

export function createMemoryRepository() {
  const events = new Map(); // eventId -> event
  const tiers = new Map(); // tierId -> tier
  const bookings = new Map(); // reference -> booking  (O(1) lookup by reference)
<<<<<<< HEAD

  return {
=======
  const users = new Map(); // userId -> user
  const waitlistEntries = new Map(); // `${tierId}:${userId}` -> entry
  const waitlistOffers = new Map(); // offerId -> offer
  const pendingBookings = new Map(); // reference -> booking

  return {
    // false if the email is already registered. No await between check and save.
    async insertUser(user) {
      if ([...users.values()].some((other) => other.email === user.email)) return false;
      users.set(user.id, copy(user));
      return true;
    },
    async findUserByEmail(email) {
      return copy([...users.values()].find((user) => user.email === email));
    },
    async findUserById(id) {
      return copy(users.get(id));
    },

>>>>>>> build-7
    async insertEvent(event) {
      events.set(event.id, copy(event));
      return copy(event);
    },
    async findEvent(id) {
      return copy(events.get(id));
    },
    async updateEvent(event) {
      events.set(event.id, copy(event));
      return copy(event);
    },
    async listEvents() {
      return [...events.values()].map(copy);
    },

    async insertTier(tier) {
      tiers.set(tier.id, copy(tier));
      return copy(tier);
    },
    async findTier(id) {
      return copy(tiers.get(id));
    },
    async updateTier(tier) {
      tiers.set(tier.id, copy(tier));
      return copy(tier);
    },
    async listTiersForEvent(eventId) {
      return [...tiers.values()].filter((tier) => tier.eventId === eventId).map(copy);
    },

    // The same contract as sqlite.js: check and take the seats in one step.
    // There is no `await` between the check and the change, and JavaScript
    // runs one piece of code at a time, so no other request can get in between.
    async reserveSeats(tierId, quantity) {
      const tier = tiers.get(tierId);
      if (!tier || tier.sold + quantity > tier.capacity) return false;
      tier.sold += quantity;
      return true;
    },
    async releaseSeats(tierId, quantity) {
      const tier = tiers.get(tierId);
      if (!tier || tier.sold < quantity) return false;
      tier.sold -= quantity;
      return true;
    },

    async insertBooking(booking) {
      bookings.set(booking.reference, copy(booking));
      return copy(booking);
    },
    async findBookingByReference(reference) {
      return copy(bookings.get(reference));
    },
<<<<<<< HEAD
=======
    async listBookingsForUser(userId) {
      return [...bookings.values()].filter((booking) => booking.userId === userId).map(copy);
    },
>>>>>>> build-7
    async updateBooking(booking) {
      bookings.set(booking.reference, copy(booking));
      return copy(booking);
    },
    async compareAndSwapBookingStatus(reference, expectedStatus, update) {
      const current = bookings.get(reference);
      if (!current || current.status !== expectedStatus) return undefined;
      const next = { ...current, ...update };
      bookings.set(reference, copy(next));
      return copy(next);
    },
    async listPendingBookings() {
      return [...bookings.values()].filter((booking) => booking.status === 'pending').map(copy);
    },
    async insertWaitlistEntry(entry) {
      const key = `${entry.tierId}:${entry.userId}`;
      if (waitlistEntries.has(key)) return undefined;
      waitlistEntries.set(key, copy(entry));
      return copy(entry);
    },
    async findWaitlistEntry(tierId, userId) {
      return copy(waitlistEntries.get(`${tierId}:${userId}`));
    },
    async listWaitlistEntries(tierId) {
      return [...waitlistEntries.values()]
        .filter((entry) => entry.tierId === tierId)
        .map(copy);
    },
    async removeWaitlistEntry(tierId, userId) {
      return waitlistEntries.delete(`${tierId}:${userId}`);
    },
    async insertWaitlistOffer(offer) {
      waitlistOffers.set(offer.id, copy(offer));
      return copy(offer);
    },
    async findWaitlistOffer(id) {
      return copy(waitlistOffers.get(id));
    },
    async updateWaitlistOffer(offer) {
      waitlistOffers.set(offer.id, copy(offer));
      return copy(offer);
    },
    async listWaitlistOffers(tierId, userId) {
      return [...waitlistOffers.values()]
        .filter((offer) => (!tierId || offer.tierId === tierId) && (!userId || offer.userId === userId))
        .map(copy);
    },
    async listOfferedWaitlistOffers() {
      return [...waitlistOffers.values()].filter((offer) => offer.status === 'offered').map(copy);
    },

    close() {},
  };
}
