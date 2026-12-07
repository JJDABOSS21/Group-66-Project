export const HOLD_TIME_MS = 10 * 60 * 1000;

export async function runMaintenance({
  repository,
  seatService,
  now = () => new Date(),
  holdTimeMs = HOLD_TIME_MS,
} = {}) {
  if (!repository) throw new TypeError('repository is required');

  const current = now();
  const expiredBookings = [];
  for (const booking of await repository.listPendingBookings()) {
    const created = new Date(booking.createdAt);
    if (!Number.isFinite(created.getTime()) || created.getTime() + holdTimeMs > current.getTime()) continue;
    const cancelled = await repository.compareAndSetBookingStatus(
      booking.reference,
      'pending',
      { status: 'cancelled', cancelledAt: current.toISOString() },
    );
    if (cancelled) {
      await repository.releaseSeats(cancelled.tierId, cancelled.quantity);
      expiredBookings.push(cancelled);
      if (seatService) await seatService.offerNext(cancelled.tierId, cancelled.quantity);
    }
  }

  if (seatService) {
    for (const offer of await repository.listWaitlistOffers()) {
      if (offer.status === 'offered') await seatService.expireOffer(offer);
    }
  }

  return { expiredBookings };
}
