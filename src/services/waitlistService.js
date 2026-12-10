import { DomainError } from '../domain/errors.js';
import { newId, referenceCode } from '../domain/ids.js';
import { requireText } from '../domain/validation.js';
import { requireActor } from './eventService.js';

export function createWaitlistService({ repository, now = () => new Date(), seatService }) {
  return {
    async join(actorId, input) {
      const userId = requireActor(actorId);
      if (!input || typeof input !== 'object' || Array.isArray(input)) {
        throw new DomainError('VALIDATION', 'Request body must be a JSON object');
      }
      const tier = await repository.findTier(requireText(input.tierId, 'tierId'));
      if (!tier) throw new DomainError('NOT_FOUND', 'Ticket tier not found');
      if (tier.sold < tier.capacity) throw new DomainError('NOT_SOLD_OUT', 'This tier still has seats available');
      if (await repository.findWaitlistEntry(tier.id, userId)) {
        throw new DomainError('ALREADY_ON_WAITLIST', 'You are already on this waitlist');
      }
      const quantity = input.quantity ?? 1;
      if (!Number.isInteger(quantity) || quantity < 1 || quantity > 10) {
        throw new DomainError('VALIDATION', 'quantity must be a whole number from 1 to 10');
      }
      const entry = {
        id: newId(),
        tierId: tier.id,
        userId,
        quantity,
        joinedAt: now().toISOString(),
      };
      if (!(await repository.addWaitlistEntry(entry))) {
        throw new DomainError('ALREADY_ON_WAITLIST', 'You are already on this waitlist');
      }
      const position = (await repository.listWaitlistEntries(tier.id)).findIndex((item) => item.userId === userId) + 1;
      return { position, tierId: tier.id };
    },

    async accept(actorId, offerId) {
      const userId = requireActor(actorId);
      const offer = await repository.findWaitlistOffer(requireText(offerId, 'offerId'));
      if (!offer || offer.userId !== userId) throw new DomainError('NOT_FOUND', 'Waitlist offer not found');
      if (offer.status === 'expired') throw new DomainError('OFFER_EXPIRED', 'This waitlist offer has expired');
      if (offer.status !== 'offered') throw new DomainError('INVALID_TRANSITION', 'This waitlist offer cannot be accepted');
      if (new Date(offer.expiresAt).getTime() <= now().getTime()) {
        if (seatService) await seatService.expireOffer(offer);
        throw new DomainError('OFFER_EXPIRED', 'This waitlist offer has expired');
      }

      const tier = await repository.findTier(offer.tierId);
      const event = tier ? await repository.findEvent(tier.eventId) : undefined;
      if (!tier || !event) throw new DomainError('NOT_FOUND', 'Ticket tier not found');

      let reference;
      do {
        reference = referenceCode();
      } while (await repository.findBookingByReference(reference));

      const booking = {
        id: newId(),
        reference,
        userId,
        eventId: event.id,
        tierId: tier.id,
        quantity: offer.quantity,
        amountCents: tier.priceCents * offer.quantity,
        status: 'pending',
        createdAt: now().toISOString(),
      };
      const saved = await repository.insertBooking(booking);
      await repository.updateWaitlistOffer({ ...offer, status: 'accepted' });
      return saved;
    },

    async listOffers(actorId) {
      const userId = requireActor(actorId);
      const offers = await repository.listWaitlistOffersForUser(userId);
      return Promise.all(offers.map(async (offer) => {
        if (offer.status === 'offered' && new Date(offer.expiresAt).getTime() <= now().getTime()) {
          if (seatService) await seatService.expireOffer(offer);
          return { ...offer, status: 'expired' };
        }
        return offer;
      }));
    },
  };
}
