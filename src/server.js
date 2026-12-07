import { pathToFileURL } from 'node:url';
import { createAppServer } from './http/app.js';
import { Router } from './http/router.js';
import { createGuards } from './http/guards.js';
import { registerApiRoutes } from './http/routes.js';
import { createMockPaymentGateway } from './lib/mockPaymentGateway.js';
import { createSqliteRepository } from './repositories/sqlite.js';
import { createAuthService } from './services/authService.js';
import { createBookingService } from './services/bookingService.js';
import { createEventService } from './services/eventService.js';
import { DATABASE_PATH, PORT, TOKEN_SECRET } from './config.js';
import { requireSecret } from './lib/token.js';
import { createSeatService } from './services/seatService.js';
import { createWaitlistService } from './services/waitlistService.js';
import { runMaintenance } from './jobs/maintenance.js';
import { createCheckinService } from './services/checkinService.js';
import { requireTicketSecret } from './lib/ticketToken.js';
import { TICKET_SECRET } from './config.js';

// The one place where the layers are wired together. Tests call this too, and
// can pass in their own repository or payment gateway. With no repository, it
// uses an empty SQLite database in memory.
export function createTicketingServer({
  repository = createSqliteRepository(),
  paymentGateway = createMockPaymentGateway(),
  tokenSecret = TOKEN_SECRET,
  now,
  holdTimeMs,
  ticketSecret = TICKET_SECRET,
} = {}) {
  const authService = createAuthService({ repository, tokenSecret, now });
  const guards = createGuards({ authService });
  const eventService = createEventService({ repository });
  const seatService = createSeatService({ repository, now: now ?? (() => new Date()) });
  const waitlistService = createWaitlistService({ repository, now: now ?? (() => new Date()), seatService });
  const bookingService = createBookingService({
    repository,
    paymentGateway,
    now,
    holdTimeMs,
    seatService,
    ticketSecret,
  });
  const checkinService = ticketSecret ? createCheckinService({ repository, ticketSecret, now }) : undefined;
  const router = registerApiRoutes(new Router(), { eventService, bookingService, waitlistService, checkinService, authService, guards });
  return createAppServer({ router });
}

// The real server keeps its data in a SQLite file, so it survives a restart.
export function startServer(port = PORT, databasePath = DATABASE_PATH) {
  requireSecret(TOKEN_SECRET); // fail before touching the database
  requireTicketSecret(TICKET_SECRET);
  const repository = createSqliteRepository({ path: databasePath });
  const server = createTicketingServer({ repository, ticketSecret: TICKET_SECRET });
  const seatService = createSeatService({ repository });
  const maintenance = setInterval(() => {
    runMaintenance({ repository, seatService }).catch(() => {});
  }, 60 * 1000);
  maintenance.unref();
  server.on('close', () => {
    clearInterval(maintenance);
    repository.close();
  });
  server.listen(port, () => {
    console.log(`Event ticketing server listening on port ${port}`);
    console.log(`Data is stored in ${databasePath}`);
  });

  const shutDown = () => server.close(() => process.exit(0));
  process.once('SIGINT', shutDown);
  process.once('SIGTERM', shutDown);
  return server;
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  startServer();
}
