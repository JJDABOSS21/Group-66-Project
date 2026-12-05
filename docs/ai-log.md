# AI log

Every time you give an AI tool a significant prompt, add an entry. Three lines each.
"Nothing was wrong" is allowed, but it is rarely true. Your instructor will read this.

## Build 2

### Prompt 1: Build 2 prompt (docs/build-2.md)
- **What I asked:** Implement Build 2 event search, sorting, publishing, tests, and the `npm test` script.
- **What came back:** The existing code already had merge sort, event summaries, search/filter/sort, the requested tests, and an `npm test` script. I added `unpublishEvent` and a test for its public-list behavior.
- **What was wrong (or "nothing"):** S04 described publishing and unpublishing, but there was no unpublish operation. Its Given/When/Then criteria are malformed, so the test interprets them as published events being visible and unpublished events being removed from public search.



## Build 3

### Prompt 1: Build 3 prompt (docs/build-3.md)
- **What I asked:** Add the architecture diagrams, booking state machine, Node HTTP router/server, configuration, startup script, and tests.
- **What came back:** A layered architecture document, explicit booking transitions, static-file HTTP server, `/health` route, startup configuration, and `node:test` coverage.
- **What was wrong (or "nothing"):** The first server draft relied on an implicit response/request property for HEAD handling and had redundant error-status logic; both were simplified. Added a regression test proving static requests cannot escape `public/`.

- # Build 4

### Prompt 1: Build 4 prompt (docs/build-4.md)
- **What I asked:** The Build 4 prompt: an in-memory repository, event and booking services, a mock payment gateway, the API routes, `docs/api-examples.md` and API tests that start the real server.
- **What came back:** `src/repositories/memory.js` 
`src/services/eventService.js` and `src/services/bookingService.js` 
`src/lib/mockPaymentGateway.js`
`src/http/routes.js`
`src/compose.js`
`docs/api-examples.md`
- **What was wrong (or "nothing"):** In the Build 3 code, every DomainError came back as 400, so `SOLD_OUT` and `NOT_FOUND` would have had the wrong status; added one code-to-status map in `app.js`. The validation helpers lived privately inside `inventory.js`, so reusing them meant moving them to `src/domain/validation.js` rather than copying. 
- **Rules I was unsure about:** Unpublish has no route. S04 says "publish and unpublish", but your route list has only publish, so I didn't add one.
Who owns an event. x-user-id was made the organizer instead.
Someone else's booking returns FORBIDDEN (403), not NOT_FOUND. 
Cancelling a paid booking returns `INVALID_STATE`. so  A second cancel also returns `INVALID_STATE`, matching inventory.js.

