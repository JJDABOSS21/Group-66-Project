# Build 9 security checklist

- **Passwords:** Stored as salted scrypt hashes; plaintext passwords are never logged or returned.
- **Login tokens:** Signed with `TOKEN_SECRET`, verified with HS256 rules, and expire after two hours.
- **Ticket tokens:** Signed with a separate `TICKET_SECRET`; QR payloads contain only the booking reference and issued time.
- **Authorization:** Every staff, attendee, and organizer route uses the server-side bearer-token role check.
- **Check-in:** The database changes `paid` to `checked_in` in one atomic status update.
- **Web security:** Responses use CSP, `X-Content-Type-Options: nosniff`, and `Referrer-Policy: no-referrer`.
- **Rate limits:** Login and check-in attempts are limited per IP in fixed time windows.
- **Secrets:** Real secrets live in environment variables; `.env.example` contains placeholders only.
