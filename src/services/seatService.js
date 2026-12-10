import { MAX_TICKETS_PER_BOOKING } from '../domain/validation.js';

export const OFFER_HOLD_MS = 15 * 60 * 1000;

export function createSeatService({ repository, now = () => new Date(), offerHoldMs = OFFER_HOLD_MS }) {
  async function offerNext(tierId) {
    const tier = await repository.findTier(tierId);
    if (!tier) return [];

    const entries = await repository.listWaitlistEntries(tierId);
    const offers = [];
    let seatsLeft = tier.capacity - tier.sold;

    for (const entry of entries) {
      if (seatsLeft <= 0) break;
      const offeredQuantity = Math.min(entry.quantity, seatsLeft, MAX_TICKETS_PER_BOOKING);
      if (!(await repository.reserveSeats(tierId, offeredQuantity))) break;
      if (!(await repository.removeWaitlistEntry(tierId, entry.userId))) {
        await repository.releaseSeats(tierId, offeredQuantity);
        continue;
      }

      const created = now();
      const offer = {
        id: `offer_${Math.random().toString(36).slice(2)}${Date.now().toString(36)}`,
        tierId,
        userId: entry.userId,
        quantity: offeredQuantity,
        status: 'offered',
        createdAt: created.toISOString(),
        expiresAt: new Date(created.getTime() + offerHoldMs).toISOString(),
      };
      offers.push(await repository.insertWaitlistOffer(offer));
      seatsLeft -= offeredQuantity;
    }

    return offers;
  }

  async function expireOffer(offer) {
    if (offer.status !== 'offered') return undefined;
    if (new Date(offer.expiresAt).getTime() > now().getTime()) return offer;

    const expired = await repository.updateWaitlistOffer({ ...offer, status: 'expired' });
    await repository.releaseSeats(offer.tierId, offer.quantity);
    return { expired, next: await offerNext(offer.tierId) };
  }

  async function expireOffersForTier(tierId) {
    const tierEntries = await repository.listWaitlistEntries(tierId);
    void tierEntries;
  }

  return { offerNext, expireOffer, expireOffersForTier };
}
