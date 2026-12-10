import { createMemoryRepository } from '../src/repositories/memory.js';
import { createTicketingServer } from '../src/server.js';

const LOGIN_SECRET = 'demo-login-secret-that-is-at-least-32-characters';
const TICKET_SECRET = 'demo-ticket-secret-that-is-at-least-32-characters';

const repository = createMemoryRepository();
const server = createTicketingServer({
  repository,
  tokenSecret: LOGIN_SECRET,
  ticketSecret: TICKET_SECRET,
});

await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
const baseUrl = `http://127.0.0.1:${server.address().port}`;

async function call(method, path, { token, body } = {}) {
  const response = await fetch(`${baseUrl}${path}`, {
    method,
    headers: {
      ...(token && { authorization: `Bearer ${token}` }),
      ...(body && { 'content-type': 'application/json' }),
    },
    body: body ? JSON.stringify(body) : undefined,
  });
  const data = await response.json();
  if (!response.ok) throw new Error(`${data.error.code}: ${data.error.message}`);
  return data;
}

try {
  const organizer = await call('POST', '/api/auth/signup', {
    body: { email: 'organizer@example.com', password: 'demo-password', role: 'organizer' },
  });
  const attendee = await call('POST', '/api/auth/signup', {
    body: { email: 'attendee@example.com', password: 'demo-password', role: 'attendee' },
  });
  const staff = await call('POST', '/api/auth/signup', {
    body: { email: 'staff@example.com', password: 'demo-password', role: 'staff' },
  });
  const event = await call('POST', '/api/events', {
    token: organizer.token,
    body: { title: 'Demo Gala', city: 'Lagos', venue: 'Demo Centre', startsAt: '2027-12-01T18:00:00Z' },
  });
  const tier = await call('POST', `/api/events/${event.id}/tiers`, {
    token: organizer.token,
    body: { name: 'General', priceCents: 500000, capacity: 50 },
  });
  await call('POST', `/api/events/${event.id}/publish`, { token: organizer.token });
  const booking = await call('POST', '/api/bookings', {
    token: attendee.token,
    body: { tierId: tier.id, quantity: 1 },
  });
  const paid = await call('POST', `/api/bookings/${booking.reference}/pay`, {
    token: attendee.token,
    body: { paymentToken: 'tok_success' },
  });

  console.log(`Organizer published: ${event.title} (${event.id})`);
  console.log(`Attendee paid booking: ${paid.reference}`);
  console.log(`Ticket code: ${paid.ticketCode}`);

  const checked = await call('POST', '/api/checkin', {
    token: staff.token,
    body: { eventId: event.id, code: paid.ticketCode },
  });
  console.log(`Staff admitted ticket at: ${checked.checkedAt}`);

  try {
    await call('POST', '/api/checkin', {
      token: staff.token,
      body: { eventId: event.id, code: paid.ticketCode },
    });
  } catch (error) {
    console.log(`Second scan rejected: ${error.message}`);
  }
} finally {
  await new Promise((resolve) => server.close(resolve));
  repository.close();
}
