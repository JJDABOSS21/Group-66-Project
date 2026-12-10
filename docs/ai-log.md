# AI log

Every time you give an AI tool a significant prompt, add an entry. Three lines each.
"Nothing was wrong" is allowed, but it is rarely true. Your instructor will read this.
## Build 1
- **What I asked:** A working domain core,events, ticket tiers, bookings with a capacity rule, a first-in-first-out waitlist, and fast lookup of a booking by its reference code.
- **What came back:** npm run demo prints the whole demo data, npm run benchmark maps are faster than Array.find, and are backed by big O terms.
- **What was wrong(or "nothing"):** Demo runs normally but contain only fundamental files needed to start the project and overselling logic hasn't been made.
## Build 2

### Prompt 1: Build 2 prompt (docs/build-2.md)
- **What I asked:** Implement Build 2 event search, sorting, publishing, tests, and the `npm test` script.
- **What came back:** The existing code already had merge sort, event summaries, search/filter/sort, the requested tests, and an `npm test` script.added `unpublishEvent` and a test for its public-list behavior.
- **What was wrong (or "nothing"):** S04 described publishing and unpublishing, but there was no unpublish operation. Its Given/When/Then criteria are malformed, so the test interprets them as published events being visible and unpublished events being removed from public search.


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
- **Rules I was unsure about:** whether `venue` is required (kept optional, as in Build 2); whether a stranger paying someone else's booking should get 403 or 404 (chose 403 `FORBIDDEN`); added `unpublish`, `GET /api/events/:id` and `GET /api/bookings/:reference`, which the prompt did not list but S04 and the curl examples need.

## Build 5

### Prompt 1: move to SQLite and reproduce the problem (docs/build-5.md)
- **What I asked:** `src/db/schema.sql` and `src/db/connection.js` on `node:sqlite`, a SQLite repository with the same methods as `memory.js`, `scripts/seed.js`, and `scripts/oversell-demo.js` firing 50 bookings at the last seat with `Promise.all`.
- **What came back:** The schema (users, events, ticket_tiers, bookings with PRIMARY KEY, FOREIGN KEY, UNIQUE and CHECK, including `CHECK (sold >= 0 AND sold <= capacity)`), `src/repositories/sqlite.js` with prepared `?` statements, the seed and oversell scripts, and `seed`/`oversell` in `package.json`.
- **What was wrong (or "nothing"):** The CHECK on `sold` did **not** catch the bug: every racing request saved `sold = 9 + 1 = 10`, so the column looked right while 50 bookings existed for 1 seat (a lost update). The demo had to count rows in `bookings`, not just read `sold`. SQLite also ignores FOREIGN KEY unless `PRAGMA foreign_keys = ON` is set on every connection. There is no signup yet, so bookings would fail their FOREIGN KEY on `users`; the repository inserts a bare user row the first time an id is seen (`INSERT OR IGNORE`).
- **Rules I was unsure about:** whether `users` should exist before Build 7 (kept it, with name, email and role empty for now).

### Prompt 2: fix it
- **What I asked:** Reserve seats with one atomic UPDATE and use the changed-row count; add `test/oversell.test.js`; show the demo before and after.
- **What came back:** `reserveSeats` and `releaseSeats` in both repositories, `bookingService.book` using `reserveSeats` instead of read-check-write, `cancel` using `releaseSeats`, and the oversell test. Demo before: 50 succeeded, 59 bookings for 10 seats. After: 1 succeeded, 49 `SOLD_OUT`, 10 bookings for 10 seats.

- **What was wrong (or "nothing"):** If saving the booking failed after the seat was taken, the seat stayed taken forever; added a `releaseSeats` in a `catch`. I checked that the test fails without the fix by putting the Build 4 lines back: all 4 oversell tests failed, then passed again with the fix. Known gap for Build 8: two cancel requests at the same moment could both pass the status check (refunds must release seats exactly once).

## Build 6

### Prompt 1: the website on mock data (docs/build-6.md)
- **What I asked:** The Build 6 prompt: `index.html` and `event.html`, `js/ui.js` with `el()`, `js/mockData.js`, `js/api.js` (listEvents, getEvent, createBooking, pay) and the page scripts and CSS, with the rules on cents, quantity, sold-out tiers, the countdown, declined cards and labels.
- **What came back:** The files above, plus `test/frontend.test.js` for money formatting, the quantity rules and the mock API.
- **What was wrong (or "nothing")**:Nothing was wrong, booking performed as it should, the Timer for the booking was 10 Minutes long due to the AI not having specified time limits.

- ## Build 7

### Prompt: password hashing, tokens and authorization
-**What I asked:** Implement login pages, token generation, credentials and clear activities that an attendee,organizer and staff can perform.
- **What came back:** Build 7 logic, storing of emails registered, generation of tokens per session, complete password hashing,replaced mock API.js with one that fetch and sends.
- **What was wrong(or nothing):** No login checks , the application accepts pretty much anything that has @ as email, which is normal as nothing is specified how it should look.

### Prompt 2: Build 7 edge-case review
- **What I asked:** Review and fix the remaining Build 7 implementation against the acceptance criteria and add focused edge-case checks.
- **What came back:** Defensive password verification and strict HS256 token decoding, plus a regression test for malformed stored hashes.
- **What was wrong (or "nothing"):** A malformed scrypt record or malformed token base64 could throw or fail inconsistently instead of returning the normal authentication result. The password service now validates scrypt parameters and encoded lengths, and token verification validates base64url plus the signature in raw bytes. Removed an arbitrary 200-character signup/login limit because the Build 7 rule is only "at least 8 characters."

## Build 8

### Prompt 1: refunds, waitlists and booking expiry
- **What I asked:** Implement the Build 8 refund policy, controllable clock, paid cancellation refunds with compare-and-set, timed waitlist offers, and unpaid hold expiry for the API and website.
- **What came back:** Pure refund boundaries, mock refund support, persistent waitlist entries/offers, seat-hold and maintenance services, API routes, UI controls, and Build 8 tests.
- **What was wrong (or "nothing"):** The first review found the OpenAPI preview route placed inside the cancel route object, so it was corrected as a sibling route. The paid-cancellation integration test also needed a future event date after Build 8 began rejecting started events. Expired pending bookings now return `BOOKING_EXPIRED`, and the maintenance job atomically cancels them before releasing seats.

## Build 9

### Prompt 1: signed tickets and staff check-in
- **What I asked:** Implement ticket signing, paid-booking QR codes, staff-only check-in, forged/duplicate/wrong-event rejection, atomic duplicate prevention, security headers, rate limits, CI, and security documentation.
- **What came back:** HMAC-SHA256 ticket tokens, a dependency-free QR renderer, check-in service and route, checked-at persistence, security middleware, login/check-in rate limits, CI workflow, and a security checklist.
- **What was wrong (or "nothing"):** The repository required a real event-id check before duplicate-state reporting so a ticket presented at the wrong event could not be misclassified. The ticket secret is only accepted from `TICKET_SECRET` for real server startup; test servers pass an explicit secret or omit ticket issuance.

### Prompt 2: demo and readiness review
- **What I asked:** Finish the project for demo readiness, add the missing debugging exercise write-up, startup instructions, a Build 9 demo command, and security/rate-limit regressions.
- **What came back:** A full in-memory Build 9 demo script, Build 9 startup instructions, a debugging exercise document, and HTTP security/rate-limit tests.
- **What was wrong (or "nothing"):** The old README omitted `TICKET_SECRET` and the repository had no Build 8 debugging exercise file. Those are now documented, and `npm run demo:build9` provides a repeatable organizer-to-staff check-in path.



