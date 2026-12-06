import { DomainError } from '../domain/errors.js';
import { newId } from '../domain/ids.js';
import { requireQuantity } from '../domain/validation.js';
import { requireActor } from './eventService.js';

export const DEFAULT_WAITLIST_OFFER_MS = 10 * 60 * 1000;

export function createWaitlistService({
  repository,
  clock = { now: () => new Date() },
  seatService,
  offerDurationMs = DEFAULT_WAITLIST_OFFER_MS,
  offerTimeMs,
} = {}) {
  offerDurationMs = offerTimeMs ?? offerDurationMs;
  let seats = seatService;

  async function expireOffer(offer, nowMs) {
    if (offer.status !== 'offered') return offer;
    const expired = await repository.updateWaitlistOffer({ ...offer, status: 'expired' });
    if (await repository.releaseSeats(offer.tierId, offer.quantity)) {
      await offerNext(offer.tierId);
    }
    return expired;
  }

  async function offerNext(tierId) {
    if (!(await repository.findTier(tierId))) return undefined;
    const entries = await repository.listWaitlistEntries(tierId);
    if (entries.length === 0) return undefined;

    for (const entry of entries) {
      if (!await repository.reserveSeats(tierId, entry.quantity)) continue;
      await repository.removeWaitlistEntry(tierId, entry.userId);
      const now = clock.now();
      const offer = {
        id: newId(),
        tierId,
        userId: entry.userId,
        quantity: entry.quantity,
        status: 'offered',
        offeredAt: now.toISOString(),
        expiresAt: new Date(now.getTime() + offerDurationMs).toISOString(),
      };
      return repository.insertWaitlistOffer(offer);
    }
    return undefined;
  }

  return {
    setSeatService(service) {
      seats = service;
    },
    async join(actorId, input) {
      const userId = requireActor(actorId);
      if (input === null || typeof input !== 'object' || Array.isArray(input)) {
        throw new DomainError('VALIDATION', 'Request body must be a JSON object');
      }
      const tierId = String(input.tierId ?? '').trim();
      if (!tierId) throw new DomainError('VALIDATION', 'tierId is required');
      const quantity = input.quantity === undefined ? 1 : requireQuantity(input.quantity);
      const tier = await repository.findTier(tierId);
      if (!tier) throw new DomainError('NOT_FOUND', 'Ticket tier not found');
      if (tier.sold < tier.capacity) {
        throw new DomainError('NOT_SOLD_OUT', 'Seats are available, so book them instead');
      }
      if (await repository.findWaitlistEntry(tierId, userId)) {
        throw new DomainError('ALREADY_ON_WAITLIST', 'You are already on this waitlist');
      }
      const entry = {
        id: newId(),
        tierId,
        userId,
        quantity,
        joinedAt: clock.now().toISOString(),
      };
      const inserted = await repository.insertWaitlistEntry(entry);
      if (!inserted) throw new DomainError('ALREADY_ON_WAITLIST', 'You are already on this waitlist');
      return inserted;
    },
    async accept(actorId, offerId) {
      const userId = requireActor(actorId);
      const offer = await repository.findWaitlistOffer(offerId);
      if (!offer || offer.userId !== userId) throw new DomainError('NOT_FOUND', 'Waitlist offer not found');
      if (offer.status === 'expired' || Date.parse(offer.expiresAt) <= clock.now().getTime()) {
        await expireOffer(offer, clock.now().getTime());
        throw new DomainError('OFFER_EXPIRED', 'This waitlist offer has expired');
      }
      if (offer.status !== 'offered') throw new DomainError('INVALID_STATE', `This offer is ${offer.status}`);
      return repository.updateWaitlistOffer({ ...offer, status: 'accepted' });
    },
    async expireOffers() {
      const offers = await repository.listOfferedWaitlistOffers();
      const nowMs = clock.now().getTime();
      const expired = [];
      for (const offer of offers) {
        if (Date.parse(offer.expiresAt) <= nowMs) expired.push(await expireOffer(offer, nowMs));
      }
      return expired;
    },
    async getOffer(actorId, offerId) {
      const userId = requireActor(actorId);
      const offer = await repository.findWaitlistOffer(offerId);
      if (!offer || offer.userId !== userId) throw new DomainError('NOT_FOUND', 'Waitlist offer not found');
      if (offer.status === 'offered' && Date.parse(offer.expiresAt) <= clock.now().getTime()) {
        await expireOffer(offer, clock.now().getTime());
        return repository.findWaitlistOffer(offerId);
      }
      return offer;
    },
    async listOffers(actorId) {
      const userId = requireActor(actorId);
      await this.expireOffers();
      return repository.listWaitlistOffers(null, userId);
    },
    offerNext,
  };
}
