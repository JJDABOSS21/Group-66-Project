# AI log

Every time you give an AI tool a significant prompt, add an entry. Three lines each.
"Nothing was wrong" is allowed, but it is rarely true. Your instructor will read this.

## Build 2

### Prompt 1: Build 2 prompt (docs/build-2.md)
- **What I asked:**
- **What came back:**
- **What was wrong (or "nothing"):**

### Prompt 2:
- **What I asked:**
- **What came back:**
- **What was wrong (or "nothing"):**

## Build 3

### Prompt 1: Build 3 prompt (docs/build-3.md)
- **What I asked:** Add the architecture diagrams, booking state machine, Node HTTP router/server, configuration, startup script, and tests.
- **What came back:** A layered architecture document, explicit booking transitions, static-file HTTP server, `/health` route, startup configuration, and `node:test` coverage.
- **What was wrong (or "nothing"):** The first server draft relied on an implicit response/request property for HEAD handling and had redundant error-status logic; both were simplified. Added a regression test proving static requests cannot escape `public/`.

## Build 4

### Prompt 1: Build 4 prompt (docs/build-4.md)
- **What I asked:** The Build 4 prompt: an in-memory repository, event and booking services, a mock payment gateway, the API routes, `docs/api-examples.md` and API tests that start the real server.
- **What came back:** `src/repositories/memory.js`, `src/services/eventService.js`, `src/services/bookingService.js`, `src/lib/mockPaymentGateway.js`, `src/http/routes.js`, wiring in `src/server.js`, an error-code-to-status map in `src/http/app.js`, `docs/api-examples.md` and `test/api.test.js`.
- **What was wrong (or "nothing"):** In the Build 3 code, every DomainError came back as 400, so `SOLD_OUT` and `NOT_FOUND` would have had the wrong status; added one code-to-status map in `app.js`. The validation helpers lived privately inside `inventory.js`, so reusing them meant moving them to `src/domain/validation.js` rather than copying. Known gap left on purpose: two bookings at the same moment can both take the last seat (Build 5). *(My own review: add what you find when you read the code.)*


## Build 5

### Prompt 1: move to SQLite and reproduce the problem (docs/build-5.md)
- **What I asked:** `src/db/schema.sql` and `src/db/connection.js` on `node:sqlite`, a SQLite repository with the same methods as `memory.js`, `scripts/seed.js`, and `scripts/oversell-demo.js` firing 50 bookings at the last seat with `Promise.all`.
- **What came back:** The schema (users, events, ticket_tiers, bookings with PRIMARY KEY, FOREIGN KEY, UNIQUE and CHECK, including `CHECK (sold >= 0 AND sold <= capacity)`), `src/repositories/sqlite.js` with prepared `?` statements, the seed and oversell scripts, and `seed`/`oversell` in `package.json`.
- **What was wrong (or "nothing"):** The CHECK on `sold` did **not** catch the bug: every racing request saved `sold = 9 + 1 = 10`, so the column looked right while 50 bookings existed for 1 seat (a lost update). The demo had to count rows in `bookings`, not just read `sold`. SQLite also ignores FOREIGN KEY unless `PRAGMA foreign_keys = ON` is set on every connection. There is no signup yet, so bookings would fail their FOREIGN KEY on `users`; the repository inserts a bare user row the first time an id is seen (`INSERT OR IGNORE`).

### Prompt 2: fix it
- **What I asked:** Reserve seats with one atomic UPDATE and use the changed-row count; add `test/oversell.test.js`; show the demo before and after.
- **What came back:** `reserveSeats` and `releaseSeats` in both repositories, `bookingService.book` using `reserveSeats` instead of read-check-write, `cancel` using `releaseSeats`, and the oversell test. Demo before: 50 succeeded, 59 bookings for 10 seats. After: 1 succeeded, 49 `SOLD_OUT`, 10 bookings for 10 seats.

- **What was wrong (or "nothing"):** If saving the booking failed after the seat was taken, the seat stayed taken forever; added a `releaseSeats` in a `catch`. I checked that the test fails without the fix by putting the Build 4 lines back: all 4 oversell tests failed, then passed again with the fix. Known gap for Build 8: two cancel requests at the same moment could both pass the status check (refunds must release seats exactly once).

## Build 6

### Prompt 1: the website on mock data (docs/build-6.md)
- **What I asked:** The Build 6 prompt: `index.html` and `event.html`, `js/ui.js` with `el()`, `js/mockData.js`, `js/api.js` (listEvents, getEvent, createBooking, pay) and the page scripts and CSS, with the rules on cents, quantity, sold-out tiers, the countdown, declined cards and labels.
- **What came back:** The files above, plus `test/frontend.test.js` for money formatting, the quantity rules and the mock API.
- **What was wrong (or "nothing")**:Nothing was wrong, booking performed as it should, the Timer for the booking was 10 Minutes long due to the AI not having specified time limits.

## Build 7

### Prompt: password hashing, tokens and authorization
-**What I asked:** Implement login pages, token generation, credentials and clear activities that an attendee,organizer and staff can perform.
- **What came back:** Build 7 logic, storing of emails registered, generation of tokens per session, complete password hashing,replaced mock API.js with one that fetch and sends.
- **What was wrong(or nothing):** No login checks , the application accepts pretty much anything that has @ as email, which is normal as nothing is specified how it should look.


## Build 8

### Prompt: refunds, timed waitlists and expiry
- **What I asked:** Implement a controllable clock, refund policy boundaries, compare-and-set cancellation/refunds, seat release and waitlist offers, unpaid hold maintenance, API/UI surfaces, and tests.
- **What came back:** Build 8 modules and services, waitlist and refund persistence support, cancellation preview, timed waitlist routes, maintenance interval wiring, UI controls, and focused tests.
- **What was wrong (or "nothing"):** The first pass had a past-dated paid-cancellation fixture, an unpublished test event, and waitlist entries with equal timestamps that could lose FIFO order in memory. I corrected the fixtures and made memory/SQLite waitlist ordering depend on insertion/row order. The full suite passes.
-

## Build 7

## Prompt 1 : Build 7 prompt 

- **What I asked**: Password hashing, random salt password and a constant time of 2 hours, signing and verifying HS256 tokens,email login/signup, attendee, organizer and staff roles.

- **What came back**: 
Token generators, auth.js , http guards auth.test.js, changed files such as server.js, index.html , sign up pages.

- **What was wrong**: docs.html contains a script that could read a token, login attempts are unlimited, test were significantly slower.
