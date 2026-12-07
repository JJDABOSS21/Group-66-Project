# Build 8 debugging exercise

## Scenario

Two cancel requests arrive for the same paid booking at the same time. Both
requests read the booking as `paid`, call the refund gateway, and then release
its seats.

## What was wrong

A read followed by a write allowed both requests to pass the same `paid` check.
The gateway could therefore refund twice and the seat release could run twice.

## Fix

The service changed the booking from `paid` to `refunded` with a single
compare-and-set repository operation before the refund and seat release. The
second request sees the status is no longer `paid` and returns
`INVALID_TRANSITION`. A repeat also cannot release seats a second time.

## Verification

`test/build8.test.js` proves paid cancellation refunds once and releases seats
once. `test/api.test.js` proves a second cancellation is rejected.
