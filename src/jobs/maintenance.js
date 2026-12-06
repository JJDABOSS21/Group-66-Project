import { DomainError } from '../domain/errors.js';
import { assertTransition } from '../domain/bookingStateMachine.js';

export const BOOKING_HOLD_MS = 10 * 60 * 1000;

export function createMaintenanceJob({
  repository,
  seatService,
  waitlistService,
  clock = { now: () => new Date() },
  holdTimeMs = BOOKING_HOLD_MS,
  holdMs,
} = {}) {
  holdTimeMs = holdMs ?? holdTimeMs;
  return async function runMaintenance() {
    const nowMs = clock.now().getTime();
    const cancelled = [];
    for (const booking of await repository.listPendingBookings()) {
      const createdMs = Date.parse(booking.createdAt);
      if (!Number.isFinite(createdMs) || nowMs - createdMs < holdTimeMs) continue;
      assertTransition(booking.status, 'cancelled');
      const updated = await repository.compareAndSwapBookingStatus(
        booking.reference,
        'pending',
        { status: 'cancelled', cancelledAt: clock.now().toISOString() },
      );
      if (!updated) continue;
      if (seatService?.releaseSeats) {
        await seatService.releaseSeats(booking.tierId, booking.quantity);
      } else {
        await repository.releaseSeats(booking.tierId, booking.quantity);
        if (waitlistService?.offerNext) await waitlistService.offerNext(booking.tierId);
      }
      cancelled.push(updated);
    }
    if (waitlistService) await waitlistService.expireOffers();
    return cancelled;
  };
}

export async function runMaintenance(options) {
  return createMaintenanceJob(options)();
}
