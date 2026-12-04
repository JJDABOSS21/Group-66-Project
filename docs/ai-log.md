# AI log

Every time you give an AI tool a significant prompt, add an entry. Three lines each.
"Nothing was wrong" is allowed, but it is rarely true. Your instructor will read this.

## Build 1

### Prompt 1: Build 1 prompt (docs/build-1.md)
- **What I asked:** The Build 1 prompt: domain errors, ids, a linked-list queue, booking rules, a demo and a benchmark. docs/build-1.md was not in the project at the time.
- **What came back:** Rewrites of the six existing files, with `nextOnWaitlist` added to name the next person. The demo and benchmark ran (Map.get about 480 to 510 times faster).
- **What was wrong (or "nothing"):** Draft events can be booked, new buyers can take freed seats ahead of the waitlist, and returned objects can be edited directly, bypassing the rules. Not changed yet.
