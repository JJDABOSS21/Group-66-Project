import { DomainError } from '../domain/errors.js';

export const OFFER_HOLD_MS = 15 * 60 * 1000;

export function createSeatService({ repository, now = () => new Date(), offerHoldMs = OFFER_HOLD_MS }) {
  async function offerNext(tierId, quantity = 1) {
    const tier = await repository.findTier(tierId);
    if (!tier || tier.capacity - tier.sold < quantity) return undefined;

    const entries = await repository.listWaitlistEntries(tierId);
    if (entries.length === 0) return undefined;
    const entry = entries[0];
    if (!(await repository.reserveSeats(tierId, quantity))) return undefined;

    await repository.removeWaitlistEntry(tierId, entry.userId);
    const created = now();
    const offer = {
      id: `offer_${Math.random().toString(36).slice(2)}${Date.now().toString(36)}`,
      tierId,
      userId: entry.userId,
      quantity,
      status: 'offered',
      createdAt: created.toISOString(),
      expiresAt: new Date(created.getTime() + offerHoldMs).toISOString(),
    };
    return repository.insertWaitlistOffer(offer);
  }

  async function expireOffer(offer) {
    if (offer.status !== 'offered') return undefined;
    if (new Date(offer.expiresAt).getTime() > now().getTime()) return offer;

    const expired = await repository.updateWaitlistOffer({ ...offer, status: 'expired' });
    await repository.releaseSeats(offer.tierId, offer.quantity);
    return { expired, next: await offerNext(offer.tierId, offer.quantity) };
  }

  async function expireOffersForTier(tierId) {
    const tierEntries = await repository.listWaitlistEntries(tierId);
    void tierEntries;
  }

  return { offerNext, expireOffer, expireOffersForTier };
}
