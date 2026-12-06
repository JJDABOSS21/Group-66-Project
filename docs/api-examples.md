<<<<<<< HEAD
# API examples (Build 4)

Every call the API supports, with `curl`, in the order you would use them:
create, publish, book, pay. Start the server first:

```bash
=======
# API examples

Every call the API supports, with `curl`, in the order you would use them:
sign up, create, publish, book, pay. Start the server first:

```bash
export TOKEN_SECRET=$(node -p "require('node:crypto').randomBytes(32).toString('hex')")
>>>>>>> build-7
npm start          # listens on http://localhost:3000
```

The full reference, where you can also try each call, is at http://localhost:3000/docs.

Since Build 5 the data is stored in SQLite (`data/ticketing.db`), so it survives
a restart. Run `npm run seed` once for a few sample events, or delete the
`data/` folder to start empty. Ids and booking references are new for every
event and booking: copy them from each response into the variables below.

<<<<<<< HEAD
Until Build 7 adds login, the caller says who they are with the `x-user-id`
header. Calls that change data need it.
=======
Private calls need `Authorization: Bearer <token>`. A token comes from signup or
login and lasts 2 hours.

## 0. Accounts

Choose your own password (8 characters or more). `read -s` keeps it off the screen.

```bash
read -s -p 'Password: ' PW; echo

curl -s -X POST http://localhost:3000/api/auth/signup -H 'content-type: application/json' \
  -d "{\"email\":\"organizer@example.com\",\"password\":\"$PW\",\"role\":\"organizer\"}"
curl -s -X POST http://localhost:3000/api/auth/signup -H 'content-type: application/json' \
  -d "{\"email\":\"ada@example.com\",\"password\":\"$PW\",\"role\":\"attendee\"}"
```

`201` with `{"token":"...","user":{"id","email","role"}}`. `role` is `attendee`
(the default), `organizer` or `staff`. A repeated email gets `409 EMAIL_TAKEN`.
Copy each token:

```bash
ORG_TOKEN=paste-the-organizer-token
ADA_TOKEN=paste-the-attendee-token
```

Later, log in with `POST /api/auth/login` (same `email` and `password`; a wrong
password or unknown email gets `401 INVALID_CREDENTIALS`), and check a token with:

```bash
curl -s http://localhost:3000/api/auth/me -H "authorization: Bearer $ADA_TOKEN"
```
>>>>>>> build-7

## Errors

Every error has the same shape:

```json
{ "error": { "code": "SOLD_OUT", "message": "Only 1 ticket(s) left in General" } }
```

| Code | Status | When |
|---|---|---|
| `VALIDATION`, `INVALID_JSON` | 400 | The input is missing or wrong |
<<<<<<< HEAD
| `UNAUTHENTICATED` | 401 | No `x-user-id` header |
| `PAYMENT_DECLINED` | 402 | The mock card was declined. The booking stays pending |
| `FORBIDDEN` | 403 | Not your event or not your booking |
| `NOT_FOUND` | 404 | No such event, tier, booking or route |
=======
| `UNAUTHENTICATED` | 401 | The token is missing, invalid or expired |
| `INVALID_CREDENTIALS` | 401 | Wrong password or unknown email |
| `PAYMENT_DECLINED` | 402 | The mock card was declined. The booking stays pending |
| `FORBIDDEN` | 403 | Your role may not do this, or the event is not yours |
| `NOT_FOUND` | 404 | No such event, tier, booking or route, or the booking is someone else's |
| `EMAIL_TAKEN` | 409 | The email is already registered |
>>>>>>> build-7
| `SOLD_OUT`, `INVALID_STATE`, `INVALID_TRANSITION` | 409 | The request clashes with the current state |

## 1. Create an event (organizer)

```bash
curl -s -X POST http://localhost:3000/api/events \
<<<<<<< HEAD
  -H 'content-type: application/json' -H 'x-user-id: org-1' \
=======
  -H 'content-type: application/json' -H "authorization: Bearer $ORG_TOKEN" \
>>>>>>> build-7
  -d '{"title":"Lagos Tech Meetup","city":"Lagos","venue":"Landmark Centre","startsAt":"2026-12-05T17:00:00Z"}'
```

`201` with the new draft event. Copy its id:

```bash
EVENT_ID=paste-the-id-here
```

## 2. Add a ticket tier (organizer)

`priceCents` is whole cents (or kobo): 500000 is 5,000.00.

```bash
curl -s -X POST http://localhost:3000/api/events/$EVENT_ID/tiers \
<<<<<<< HEAD
  -H 'content-type: application/json' -H 'x-user-id: org-1' \
=======
  -H 'content-type: application/json' -H "authorization: Bearer $ORG_TOKEN" \
>>>>>>> build-7
  -d '{"name":"General","priceCents":500000,"capacity":100}'
```

`201` with the tier, `sold: 0` and `seatsLeft: 100`. Copy its id:

```bash
TIER_ID=paste-the-id-here
```

## 3. Publish the event (organizer)

```bash
<<<<<<< HEAD
curl -s -X POST http://localhost:3000/api/events/$EVENT_ID/publish -H 'x-user-id: org-1'
=======
curl -s -X POST http://localhost:3000/api/events/$EVENT_ID/publish -H "authorization: Bearer $ORG_TOKEN"
>>>>>>> build-7
```

`200` with `"status":"published"`. An event with no tiers gets `409 INVALID_STATE`.

To take it off the public list again:

```bash
<<<<<<< HEAD
curl -s -X POST http://localhost:3000/api/events/$EVENT_ID/unpublish -H 'x-user-id: org-1'
=======
curl -s -X POST http://localhost:3000/api/events/$EVENT_ID/unpublish -H "authorization: Bearer $ORG_TOKEN"
>>>>>>> build-7
```

(Publish it again before you carry on.)

## 4. Search published events (anyone)

All query parameters are optional: `q` (title or venue), `city`, `from`, `to`
(a date-only `to` includes the whole day), `maxPriceCents`, `onlyAvailable=true`,
and `sort` = `date` (default), `price` or `availability`.

```bash
curl -s 'http://localhost:3000/api/events?city=lagos&maxPriceCents=600000&sort=price'
```

`200` with `{"events":[...]}`. Drafts are never listed.

## 5. View one event (anyone)

```bash
curl -s http://localhost:3000/api/events/$EVENT_ID
```

`200` with the event and its tiers, including `seatsLeft` for each.

## 6. Book tickets (attendee)

```bash
curl -s -X POST http://localhost:3000/api/bookings \
<<<<<<< HEAD
  -H 'content-type: application/json' -H 'x-user-id: ada' \
=======
  -H 'content-type: application/json' -H "authorization: Bearer $ADA_TOKEN" \
>>>>>>> build-7
  -d "{\"tierId\":\"$TIER_ID\",\"quantity\":2}"
```

`201` with a `pending` booking, its `amountCents` and its `reference`. Copy the reference:

```bash
REF=paste-the-reference-here
```

## 7. View a booking (the attendee who made it)

<<<<<<< HEAD
```bash
curl -s http://localhost:3000/api/bookings/$REF -H 'x-user-id: ada'
=======
To list all of your own: `GET /api/bookings`. An organizer lists their own events
with `GET /api/organizer/events`.

```bash
curl -s http://localhost:3000/api/bookings/$REF -H "authorization: Bearer $ADA_TOKEN"
>>>>>>> build-7
```

## 8. Pay for a booking (the attendee who made it)

The mock gateway never sees a card number. It takes a payment token instead:
`tok_success` pays, `tok_declined` is declined.

A declined card (`402 PAYMENT_DECLINED`, the booking stays pending):

```bash
curl -s -X POST http://localhost:3000/api/bookings/$REF/pay \
<<<<<<< HEAD
  -H 'content-type: application/json' -H 'x-user-id: ada' \
=======
  -H 'content-type: application/json' -H "authorization: Bearer $ADA_TOKEN" \
>>>>>>> build-7
  -d '{"paymentToken":"tok_declined"}'
```

A valid card (`200`, `"status":"paid"`):

```bash
curl -s -X POST http://localhost:3000/api/bookings/$REF/pay \
<<<<<<< HEAD
  -H 'content-type: application/json' -H 'x-user-id: ada' \
=======
  -H 'content-type: application/json' -H "authorization: Bearer $ADA_TOKEN" \
>>>>>>> build-7
  -d '{"paymentToken":"tok_success"}'
```

Paying again gets `409 INVALID_TRANSITION`, and the card is not charged a second time.

## 9. Cancel an unpaid booking (the attendee who made it)

Make a second booking (step 6) and cancel it. Its seats go back to the tier.

```bash
<<<<<<< HEAD
curl -s -X POST http://localhost:3000/api/bookings/$REF/cancel -H 'x-user-id: ada'
=======
curl -s -X POST http://localhost:3000/api/bookings/$REF/cancel -H "authorization: Bearer $ADA_TOKEN"
>>>>>>> build-7
```

`200` with `"status":"cancelled"`. A paid booking gets `409 INVALID_STATE`:
cancelling paid bookings means refunds, which arrive in Build 8.

## Health check

```bash
curl -s http://localhost:3000/health
```
