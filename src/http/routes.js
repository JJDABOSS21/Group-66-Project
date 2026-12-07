// API routes. Each handler only translates HTTP into a service call and the
// result back into HTTP. No business rules here.

<<<<<<< HEAD
import { openApiDocument } from './openapi.js';

// Until Build 7 adds login, callers say who they are with this header.
const userId = (request) => request.headers['x-user-id'];

=======
import { registerAuthRoutes } from '../routes/auth.js';
import { openApiDocument } from './openapi.js';

>>>>>>> build-7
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

<<<<<<< HEAD
export function registerApiRoutes(router, { eventService, bookingService }) {
  router.get('/openapi.json', () => ({ status: 200, body: openApiDocument }));

  router.post('/api/events', async ({ request, body }) => ({
    status: 201,
    body: await eventService.createEvent(userId(request), body),
=======
export function registerApiRoutes(router, { eventService, bookingService, authService, guards }) {
  // The id of a caller with the right role, taken from their token.
  const organizer = async (request) => (await guards.requireRole(request, 'organizer')).id;
  const attendee = async (request) => (await guards.requireRole(request, 'attendee')).id;

  registerAuthRoutes(router, { authService, guards });
  router.get('/openapi.json', () => ({ status: 200, body: openApiDocument }));

  router.get('/api/organizer/events', async ({ request }) => ({
    status: 200,
    body: { events: await eventService.listOwnEvents(await organizer(request)) },
  }));

  router.post('/api/events', async ({ request, body }) => ({
    status: 201,
    body: await eventService.createEvent(await organizer(request), body),
>>>>>>> build-7
  }));

  router.get('/api/events', async ({ query }) => ({
    status: 200,
    body: { events: await eventService.searchPublishedEvents(searchCriteria(query), query.sort || 'date') },
  }));

  router.get('/api/events/:id', async ({ request, params }) => ({
    status: 200,
<<<<<<< HEAD
    body: await eventService.getEvent(userId(request), params.id),
=======
    body: await eventService.getEvent((await guards.optionalUser(request))?.id, params.id),
>>>>>>> build-7
  }));

  router.post('/api/events/:id/tiers', async ({ request, params, body }) => ({
    status: 201,
<<<<<<< HEAD
    body: await eventService.addTier(userId(request), params.id, body),
=======
    body: await eventService.addTier(await organizer(request), params.id, body),
>>>>>>> build-7
  }));

  router.post('/api/events/:id/publish', async ({ request, params }) => ({
    status: 200,
<<<<<<< HEAD
    body: await eventService.publishEvent(userId(request), params.id),
=======
    body: await eventService.publishEvent(await organizer(request), params.id),
>>>>>>> build-7
  }));

  router.post('/api/events/:id/unpublish', async ({ request, params }) => ({
    status: 200,
<<<<<<< HEAD
    body: await eventService.unpublishEvent(userId(request), params.id),
=======
    body: await eventService.unpublishEvent(await organizer(request), params.id),
>>>>>>> build-7
  }));

  router.post('/api/bookings', async ({ request, body }) => ({
    status: 201,
<<<<<<< HEAD
    body: await bookingService.book(userId(request), body),
=======
    body: await bookingService.book(await attendee(request), body),
  }));

  router.get('/api/bookings', async ({ request }) => ({
    status: 200,
    body: { bookings: await bookingService.listOwnBookings(await attendee(request)) },
>>>>>>> build-7
  }));

  router.get('/api/bookings/:reference', async ({ request, params }) => ({
    status: 200,
<<<<<<< HEAD
    body: await bookingService.getBooking(userId(request), params.reference),
=======
    body: await bookingService.getBooking(await attendee(request), params.reference),
>>>>>>> build-7
  }));

  router.post('/api/bookings/:reference/pay', async ({ request, params, body }) => ({
    status: 200,
<<<<<<< HEAD
    body: await bookingService.pay(userId(request), params.reference, body),
=======
    body: await bookingService.pay(await attendee(request), params.reference, body),
>>>>>>> build-7
  }));

  router.post('/api/bookings/:reference/cancel', async ({ request, params }) => ({
    status: 200,
<<<<<<< HEAD
    body: await bookingService.cancel(userId(request), params.reference),
=======
    body: await bookingService.cancel(await attendee(request), params.reference),
>>>>>>> build-7
  }));

  return router;
}
