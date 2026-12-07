import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { signTicketToken, verifyTicketToken } from '../src/lib/ticketToken.js';
import { createMemoryRepository } from '../src/repositories/memory.js';
import { createSqliteRepository } from '../src/repositories/sqlite.js';
import { createTicketingServer } from '../src/server.js';

const LOGIN_SECRET = 'test-login-secret-that-is-at-least-32-chars';
const TICKET_SECRET = 'test-ticket-secret-that-is-at-least-32chars';

async function setup(makeRepository) {
  const repository = makeRepository();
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
        ...(body !== undefined && { 'content-type': 'application/json' }),
      },
      body: body === undefined ? undefined : JSON.stringify(body),
    });
    return { status: response.status, body: await response.json(), headers: response.headers };
  }
  const signup = async (email, role) => (await call('POST', '/api/auth/signup', {
    body: { email, password: 'correct horse', role },
  })).body;
  const organizer = await signup('org@example.com', 'organizer');
  const attendee = await signup('ada@example.com', 'attendee');
  const staff = await signup('staff@example.com', 'staff');
  const event = (await call('POST', '/api/events', {
    token: organizer.token,
    body: { title: 'T', city: 'Lagos', startsAt: '2027-12-01T12:00:00Z' },
  })).body;
  const tier = (await call('POST', `/api/events/${event.id}/tiers`, {
    token: organizer.token,
    body: { name: 'General', priceCents: 1000, capacity: 10 },
  })).body;
  await call('POST', `/api/events/${event.id}/publish`, { token: organizer.token });
  const booking = (await call('POST', '/api/bookings', {
    token: attendee.token,
    body: { tierId: tier.id, quantity: 1 },
  })).body;
  const paid = (await call('POST', `/api/bookings/${booking.reference}/pay`, {
    token: attendee.token,
    body: { paymentToken: 'tok_success' },
  })).body;
  return { server, baseUrl, call, organizer, attendee, staff, event, booking, paid, repository };
}

describe('ticket tokens', () => {
  it('signs only a reference and issued-at time and rejects edits', () => {
    const code = signTicketToken({ reference: 'a4wmmbbt' }, TICKET_SECRET);
    assert.equal(verifyTicketToken(code, TICKET_SECRET).reference, 'A4WMMBBT');
    assert.throws(() => verifyTicketToken(`${code}x`, TICKET_SECRET), (error) => error.code === 'INVALID');
  });
});

for (const [name, makeRepository] of Object.entries({ memory: createMemoryRepository, sqlite: createSqliteRepository })) {
  describe(`Build 9 check-in (${name})`, () => {
    it('rejects forged codes, wrong roles, cancelled codes, duplicates, and wrong events', async () => {
      const context = await setup(makeRepository);
      try {
        const forged = await context.call('POST', '/api/checkin', {
          token: context.staff.token,
          body: { eventId: context.event.id, code: 'forged.code' },
        });
        assert.equal(forged.status, 400);
        assert.equal(forged.body.error.code, 'INVALID');

        const attendeeScan = await context.call('POST', '/api/checkin', {
          token: context.attendee.token,
          body: { eventId: context.event.id, code: context.paid.ticketCode },
        });
        assert.equal(attendeeScan.status, 403);
        assert.equal(attendeeScan.body.error.code, 'FORBIDDEN');

        const first = await context.call('POST', '/api/checkin', {
          token: context.staff.token,
          body: { eventId: context.event.id, code: context.paid.ticketCode },
        });
        assert.equal(first.status, 200);
        assert.ok(first.body.checkedAt);

        const duplicate = await context.call('POST', '/api/checkin', {
          token: context.staff.token,
          body: { eventId: context.event.id, code: context.paid.ticketCode },
        });
        assert.equal(duplicate.status, 409);
        assert.equal(duplicate.body.error.code, 'DUPLICATE');
        assert.match(duplicate.body.error.message, /already used at/);

        const wrongEvent = await context.call('POST', '/api/checkin', {
          token: context.staff.token,
          body: { eventId: 'different-event', code: context.paid.ticketCode },
        });
        assert.equal(wrongEvent.status, 409);
        assert.equal(wrongEvent.body.error.code, 'WRONG_EVENT');
      } finally {
        await new Promise((resolve) => context.server.close(resolve));
        context.repository.close();
      }
    });

    it('allows exactly one simultaneous scan', async () => {
      const context = await setup(makeRepository);
      try {
        const requests = await Promise.all([context.staff.token, context.staff.token].map((token) =>
          context.call('POST', '/api/checkin', {
            token,
            body: { eventId: context.event.id, code: context.paid.ticketCode },
          }),
        ));
        assert.equal(requests.filter((result) => result.status === 200).length, 1);
        assert.equal(requests.filter((result) => result.body.error?.code === 'DUPLICATE').length, 1);
      } finally {
        await new Promise((resolve) => context.server.close(resolve));
        context.repository.close();
      }
    });

    it('rejects a cancelled booking code', async () => {
      const context = await setup(makeRepository);
      try {
        const pending = (await context.call('POST', '/api/bookings', {
          token: context.attendee.token,
          body: { tierId: (await context.call('GET', `/api/events/${context.event.id}`)).body.tiers[0].id, quantity: 1 },
        })).body;
        await context.call('POST', `/api/bookings/${pending.reference}/cancel`, { token: context.attendee.token });
        const code = signTicketToken({ reference: pending.reference }, TICKET_SECRET);
        const result = await context.call('POST', '/api/checkin', {
          token: context.staff.token,
          body: { eventId: context.event.id, code },
        });
        assert.equal(result.status, 400);
        assert.equal(result.body.error.code, 'INVALID');
      } finally {
        await new Promise((resolve) => context.server.close(resolve));
        context.repository.close();
      }
    });
  });
}
