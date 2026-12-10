// API routes. Each handler only translates HTTP into a service call and the
// result back into HTTP. No business rules here.

import { registerAuthRoutes } from '../routes/auth.js';
import { openApiDocument } from './openapi.js';
import { DomainError } from '../domain/errors.js';

// Query strings are always text. Turn the number and flag fields into real
// types, and let the domain rules decide whether they are valid.
function toNumber(value) {
  return value === undefined || value === '' ? undefined : Number(value);
}

function searchCriteria(query) {
  return {
    q: query.q,
    city: query.city,
    from: query.from,
    to: query.to,
    maxPriceCents: toNumber(query.maxPriceCents),
    onlyAvailable: query.onlyAvailable === 'true' || query.onlyAvailable === '1',
  };
}

export function registerApiRoutes(router, { eventService, bookingService, waitlistService, checkinService, authService, guards }) {
  // The id of a caller with the right role, taken from their token.
  const organizer = async (request) => (await guards.requireRole(request, 'organizer')).id;
  const attendee = async (request) => (await guards.requireRole(request, 'attendee')).id;
  const staffEventId = async (request, body) => {
    await guards.requireRole(request, 'staff');
    return body?.eventId;
  };

  registerAuthRoutes(router, { authService, guards });
  router.get('/openapi.json', () => ({ status: 200, body: openApiDocument }));

  router.get('/api/organizer/events', async ({ request }) => ({
    status: 200,
    body: { events: await eventService.listOwnEvents(await organizer(request)) },
  }));

  router.post('/api/events', async ({ request, body }) => ({
    status: 201,
    body: await eventService.createEvent(await organizer(request), body),
  }));

  router.get('/api/events', async ({ query }) => ({
    status: 200,
    body: { events: await eventService.searchPublishedEvents(searchCriteria(query), query.sort || 'date') },
  }));

  router.get('/api/events/:id', async ({ request, params }) => ({
    status: 200,
    body: await eventService.getEvent((await guards.optionalUser(request))?.id, params.id),
  }));

  router.post('/api/events/:id/tiers', async ({ request, params, body }) => ({
    status: 201,
    body: await eventService.addTier(await organizer(request), params.id, body),
  }));

  router.post('/api/events/:id/publish', async ({ request, params }) => ({
    status: 200,
    body: await eventService.publishEvent(await organizer(request), params.id),
  }));

  router.post('/api/events/:id/unpublish', async ({ request, params }) => ({
    status: 200,
    body: await eventService.unpublishEvent(await organizer(request), params.id),
  }));

  router.post('/api/bookings', async ({ request, body }) => ({
    status: 201,
    body: await bookingService.book(await attendee(request), body),
  }));

  router.get('/api/bookings', async ({ request }) => ({
    status: 200,
    body: { bookings: await bookingService.listOwnBookings(await attendee(request)) },
  }));

  router.get('/api/bookings/:reference', async ({ request, params }) => ({
    status: 200,
    body: await bookingService.getBooking(await attendee(request), params.reference),
  }));

  router.post('/api/bookings/:reference/pay', async ({ request, params, body }) => ({
    status: 200,
    body: await bookingService.pay(await attendee(request), params.reference, body),
  }));

  router.post('/api/bookings/:reference/cancel', async ({ request, params }) => ({
    status: 200,
    body: await bookingService.cancel(await attendee(request), params.reference),
  }));
  router.get('/api/bookings/:reference/cancellation-preview', async ({ request, params }) => ({
    status: 200,
    body: await bookingService.getCancellationPreview(await attendee(request), params.reference),
  }));

  router.post('/api/waitlist', async ({ request, body }) => ({
    status: 201,
    body: await waitlistService.join(await attendee(request), body),
  }));
  router.get('/api/waitlist/offers', async ({ request }) => ({
    status: 200,
    body: { offers: await waitlistService.listOffers(await attendee(request)) },
  }));
  router.post('/api/waitlist/offers/:offerId/accept', async ({ request, params }) => ({
    status: 200,
    body: await waitlistService.accept(await attendee(request), params.offerId),
  }));
  router.post('/api/waitlist/:offerId/accept', async ({ request, params }) => ({
    status: 200,
    body: await waitlistService.accept(await attendee(request), params.offerId),
  }));
  router.post('/api/checkin', async ({ request, body }) => ({
    status: 200,
    body: await (checkinService
      ? checkinService.checkin(await staffEventId(request, body), body)
      : Promise.reject(new DomainError('UNAUTHENTICATED', 'Ticket signing is not configured'))),
  }));

  return router;
}
