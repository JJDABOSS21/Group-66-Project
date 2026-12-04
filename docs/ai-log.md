# AI log

Every time you give an AI tool a significant prompt, add an entry. Three lines each.
"Nothing was wrong" is allowed, but it is rarely true. Your instructor will read this.

## Build 2

### Prompt 1: Build 2 prompt (docs/build-2.md)
- **What I asked:** Implement Build 2 event search, sorting, publishing, tests, and the `npm test` script.
- **What came back:** The existing code already had merge sort, event summaries, search/filter/sort, the requested tests, and an `npm test` script. I added `unpublishEvent` and a test for its public-list behavior.
- **What was wrong (or "nothing"):** S04 described publishing and unpublishing, but there was no unpublish operation. Its Given/When/Then criteria are malformed, so the test interprets them as published events being visible and unpublished events being removed from public search.

<<<<<<< ours

## Build 3

### Prompt 1: Build 3 prompt (docs/build-3.md)
- **What I asked:** Add the architecture diagrams, booking state machine, Node HTTP router/server, configuration, startup script, and tests.
- **What came back:** A layered architecture document, explicit booking transitions, static-file HTTP server, `/health` route, startup configuration, and `node:test` coverage.
- **What was wrong (or "nothing"):** The first server draft relied on an implicit response/request property for HEAD handling and had redundant error-status logic; both were simplified. Added a regression test proving static requests cannot escape `public/`.
=======
### Prompt 2:
- **What I asked:**
- **What came back:**
- **What was wrong (or "nothing"):**
>>>>>>> theirs
