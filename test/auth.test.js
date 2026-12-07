// Build 7: accounts, tokens, roles and ownership (S01 and S13).

import { afterEach, beforeEach, describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { createHmac } from 'node:crypto';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { hashPassword, verifyPassword } from '../src/lib/password.js';
import { signToken, TOKEN_LIFETIME_SECONDS, verifyToken } from '../src/lib/token.js';
import { createMemoryRepository } from '../src/repositories/memory.js';
import { createSqliteRepository } from '../src/repositories/sqlite.js';
import { createTicketingServer } from '../src/server.js';

const SECRET = 'test-only-secret-that-is-long-enough-000';
const PASSWORD = 'correct horse battery';
const encode = (value) => Buffer.from(JSON.stringify(value)).toString('base64url');

// A token with any header and claims, correctly signed with our secret.
function forge(header, claims, { secret = SECRET, hash = 'sha256' } = {}) {
  const body = `${encode(header)}.${encode(claims)}`;
  return `${body}.${createHmac(hash, secret).update(body).digest('base64url')}`;
}

describe('password hashing', () => {
  it('salts every password and verifies only the right one', async () => {
    const first = await hashPassword(PASSWORD);
    const second = await hashPassword(PASSWORD);
    assert.notEqual(first, second);
    assert.equal(first.includes(PASSWORD), false);
    assert.equal(await verifyPassword(PASSWORD, first), true);
    assert.equal(await verifyPassword('wrong password', first), false);
    assert.equal(await verifyPassword(PASSWORD, 'not-a-hash'), false);
    assert.equal(await verifyPassword(PASSWORD, undefined), false);
  });

  it('returns false instead of throwing for malformed stored hashes', async () => {
    for (const malformed of [
      'scrypt$abc$8$1$YWJj$YWJj',
      'scrypt$0$8$1$YWJj$YWJj',
      'scrypt$16384$8$1$!bad!$YWJj',
      'scrypt$16384$8$1$AAAAAAAAAAAAAAAAAAAAAA$!bad!',
    ]) {
      assert.equal(await verifyPassword(PASSWORD, malformed), false);
    }
  });
});

describe('tokens', () => {
  const unauthenticated = { code: 'UNAUTHENTICATED' };
  const claims = { sub: 'u1', exp: 4102444800 };

  it('round-trips, and expires exactly at its expiry time', () => {
    const start = new Date('2026-01-01T00:00:00Z');
    const token = signToken({ sub: 'u1' }, SECRET, { now: () => start });
    const at = (seconds) => ({ now: () => new Date(start.getTime() + seconds * 1000) });
    assert.equal(verifyToken(token, SECRET, at(TOKEN_LIFETIME_SECONDS - 1)).sub, 'u1');
    assert.throws(() => verifyToken(token, SECRET, at(TOKEN_LIFETIME_SECONDS)), unauthenticated);
  });

  it('rejects every alg but HS256, even with a valid signature', () => {
    for (const alg of ['none', 'HS512', 'RS256', 'hs256', undefined]) {
      assert.throws(() => verifyToken(forge({ alg }, claims), SECRET), unauthenticated, String(alg));
    }
    assert.throws(() => verifyToken(`${encode({ alg: 'none' })}.${encode(claims)}.`, SECRET), unauthenticated);
  });

  it('rejects an edited payload, another secret, a missing expiry and junk', () => {
    const [header, , signature] = signToken({ sub: 'u1' }, SECRET).split('.');
    for (const bad of [
      `${header}.${encode({ ...claims, sub: 'someone-else' })}.${signature}`,
      forge({ alg: 'HS256' }, claims, { secret: 'x'.repeat(40) }),
      forge({ alg: 'HS256' }, { sub: 'u1' }),
      'a.b.c',
      '',
      undefined,
    ]) {
      assert.throws(() => verifyToken(bad, SECRET), unauthenticated, String(bad));
    }
  });

  it('refuses a missing or short secret', () => {
    assert.throws(() => signToken({}, undefined), /TOKEN_SECRET/);
    assert.throws(() => createTicketingServer({ tokenSecret: 'short' }), /TOKEN_SECRET/);
  });
});

for (const [name, makeRepository] of Object.entries({ memory: createMemoryRepository, sqlite: createSqliteRepository })) {
  describe(`auth API (${name} repository)`, () => {
    let server;
    let baseUrl;
    let repository;
    let clock;

    beforeEach(async () => {
      clock = new Date('2026-06-01T12:00:00Z');
      repository = makeRepository();
      server = createTicketingServer({ repository, tokenSecret: SECRET, now: () => clock });
      await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
      baseUrl = `http://127.0.0.1:${server.address().port}`;
    });

    afterEach(() => new Promise((resolve) => server.close(resolve)));

    async function call(method, path, { token, body, headers = {} } = {}) {
      const response = await fetch(`${baseUrl}${path}`, {
        method,
        headers: {
          ...(token && { authorization: `Bearer ${token}` }),
          ...(body && { 'content-type': 'application/json' }),
          ...headers,
        },
        body: body && JSON.stringify(body),
      });
      return { status: response.status, body: await response.json() };
    }

    const signup = (email, role, password = PASSWORD) =>
      call('POST', '/api/auth/signup', { body: { email, password, role } });
    const login = (email, password) => call('POST', '/api/auth/login', { body: { email, password } });
    const account = async (email, role) => (await signup(email, role)).body.token;
    const assertError = (result, status, code) => assert.deepEqual([result.status, result.body.error?.code], [status, code]);

    async function publishedTier(organizer) {
      const event = (await call('POST', '/api/events', { token: organizer, body: { title: 'T', city: 'Lagos', startsAt: '2027-01-01' } })).body;
      const tier = (await call('POST', `/api/events/${event.id}/tiers`, { token: organizer, body: { name: 'G', priceCents: 100, capacity: 5 } })).body;
      await call('POST', `/api/events/${event.id}/publish`, { token: organizer });
      return { event, tier };
    }

    it('signs up, stores only a hash and never returns the password', async () => {
      const result = await signup(' Ada@Example.com ');
      assert.equal(result.status, 201);
      assert.deepEqual(Object.keys(result.body.user), ['id', 'email', 'role']);
      assert.equal(result.body.user.email, 'ada@example.com');
      assert.equal(result.body.user.role, 'attendee');
      const stored = await repository.findUserByEmail('ada@example.com');
      assert.match(stored.passwordHash, /^scrypt\$/);
      assert.equal(JSON.stringify(stored).includes(PASSWORD), false);
      assert.equal(JSON.stringify(result.body).includes('scrypt'), false);

      const me = await call('GET', '/api/auth/me', { token: result.body.token });
      assert.deepEqual(me.body, { user: result.body.user });
    });

    it('rejects a short password, a bad email and an unknown role', async () => {
      assertError(await signup('a@example.com', 'attendee', '1234567'), 400, 'VALIDATION');
      assertError(await signup('not-an-email', 'attendee'), 400, 'VALIDATION');
      assertError(await signup('a@example.com', 'admin'), 400, 'VALIDATION');
      assert.equal((await signup('a@example.com', 'staff', '12345678')).status, 201);
    });

    it('gives EMAIL_TAKEN for a repeat, including two at the same moment', async () => {
      const results = await Promise.all([signup('a@example.com'), signup('A@EXAMPLE.COM')]);
      assert.deepEqual(results.map((r) => r.status).sort(), [201, 409]);
      assertError(await signup('a@example.com', 'organizer'), 409, 'EMAIL_TAKEN');
    });

    it('logs in, and answers a wrong password and an unknown email identically', async () => {
      await signup('a@example.com');
      const good = await login('A@example.com', PASSWORD);
      assert.equal(good.status, 200);
      assert.ok(good.body.token);
      const wrong = await login('a@example.com', 'wrong password');
      const unknown = await login('nobody@example.com', PASSWORD);
      assertError(wrong, 401, 'INVALID_CREDENTIALS');
      assert.deepEqual(unknown, wrong);
    });

    it('rejects a missing, edited or expired token, and the old x-user-id header', async () => {
      const token = await account('a@example.com');
      const protectedCall = (options) => call('GET', '/api/bookings', options);
      assertError(await protectedCall(), 401, 'UNAUTHENTICATED');
      assertError(await protectedCall({ token: `${token}x` }), 401, 'UNAUTHENTICATED');
      assertError(await protectedCall({ headers: { 'x-user-id': 'ada' } }), 401, 'UNAUTHENTICATED');
      assert.equal((await protectedCall({ token })).status, 200);

      clock = new Date(clock.getTime() + TOKEN_LIFETIME_SECONDS * 1000);
      assertError(await protectedCall({ token }), 401, 'UNAUTHENTICATED');
      assertError(await call('GET', '/api/auth/me', { token }), 401, 'UNAUTHENTICATED');
      // A public page still works with an old token.
      assert.equal((await call('GET', '/api/events', { token })).status, 200);
    });

    it('checks the role on the server for every private route', async () => {
      const organizer = await account('org@example.com', 'organizer');
      const attendee = await account('ada@example.com', 'attendee');
      const staff = await account('staff@example.com', 'staff');
      const organizerRoutes = [
        ['GET', '/api/organizer/events'],
        ['POST', '/api/events'],
        ['POST', '/api/events/x/tiers'],
        ['POST', '/api/events/x/publish'],
        ['POST', '/api/events/x/unpublish'],
      ];
      const attendeeRoutes = [
        ['GET', '/api/bookings'],
        ['POST', '/api/bookings'],
        ['GET', '/api/bookings/x'],
        ['POST', '/api/bookings/x/pay'],
        ['POST', '/api/bookings/x/cancel'],
      ];
      for (const [routes, wrong] of [[organizerRoutes, [attendee, staff]], [attendeeRoutes, [organizer, staff]]]) {
        for (const [method, path] of routes) {
          assertError(await call(method, path), 401, 'UNAUTHENTICATED');
          for (const token of wrong) assertError(await call(method, path, { token }), 403, 'FORBIDDEN');
        }
      }
    });

    it('takes the role from the database, not from the token', async () => {
      const { user } = (await signup('ada@example.com', 'attendee')).body;
      const token = signToken({ sub: user.id, role: 'organizer' }, SECRET, { now: () => clock });
      assertError(await call('GET', '/api/organizer/events', { token }), 403, 'FORBIDDEN');
    });

    it("one attendee cannot read, pay, cancel or list another's booking", async () => {
      const { tier } = await publishedTier(await account('org@example.com', 'organizer'));
      const ada = await account('ada@example.com');
      const bayo = await account('bayo@example.com');
      const { reference } = (await call('POST', '/api/bookings', { token: ada, body: { tierId: tier.id, quantity: 1 } })).body;

      const missing = await call('GET', '/api/bookings/NOPE2345', { token: bayo });
      assert.deepEqual(await call('GET', `/api/bookings/${reference}`, { token: bayo }), missing);
      assertError(await call('POST', `/api/bookings/${reference}/pay`, { token: bayo, body: { paymentToken: 'tok_success' } }), 404, 'NOT_FOUND');
      assertError(await call('POST', `/api/bookings/${reference}/cancel`, { token: bayo }), 404, 'NOT_FOUND');
      assert.deepEqual((await call('GET', '/api/bookings', { token: bayo })).body, { bookings: [] });

      assert.equal((await call('GET', `/api/bookings/${reference}`, { token: ada })).body.status, 'pending');
      assert.equal((await call('GET', '/api/bookings', { token: ada })).body.bookings.length, 1);
    });

    it("one organizer cannot change another's event", async () => {
      const first = await account('one@example.com', 'organizer');
      const second = await account('two@example.com', 'organizer');
      const { event } = await publishedTier(first);
      for (const action of ['tiers', 'publish', 'unpublish']) {
        const body = action === 'tiers' ? { name: 'X', priceCents: 1, capacity: 1 } : undefined;
        assertError(await call('POST', `/api/events/${event.id}/${action}`, { token: second, body }), 403, 'FORBIDDEN');
      }
      assert.deepEqual((await call('GET', '/api/organizer/events', { token: second })).body, { events: [] });
      const after = (await call('GET', `/api/events/${event.id}`)).body;
      assert.deepEqual([after.status, after.tiers.length], ['published', 1]);
    });
  });
}

describe('a database made before Build 7', () => {
  it('gains the password column and keeps its rows', async () => {
    const directory = mkdtempSync(join(tmpdir(), 'ticketing-'));
    const path = join(directory, 'old.db');
    try {
      const old = new DatabaseSync(path);
      old.exec(`CREATE TABLE users (id TEXT PRIMARY KEY, name TEXT, email TEXT UNIQUE,
        role TEXT CHECK (role IN ('organizer', 'attendee', 'staff')), created_at TEXT NOT NULL DEFAULT '');
        INSERT INTO users (id) VALUES ('org-1');`);
      old.close();

      const repository = createSqliteRepository({ path });
      assert.equal(await repository.insertUser({ id: 'u1', email: 'a@example.com', role: 'attendee', passwordHash: 'h' }), true);
      assert.equal(await repository.findUserById('org-1'), undefined);
      repository.close();
      createSqliteRepository({ path }).close(); // opening again changes nothing
    } finally {
      rmSync(directory, { recursive: true, force: true });
    }
  });
});
