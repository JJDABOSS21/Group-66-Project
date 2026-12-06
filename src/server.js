import { pathToFileURL } from 'node:url';
import { createAppServer } from './http/app.js';
import { Router } from './http/router.js';
import { registerApiRoutes } from './http/routes.js';
import { createMockPaymentGateway } from './lib/mockPaymentGateway.js';
import { createSqliteRepository } from './repositories/sqlite.js';
import { createBookingService } from './services/bookingService.js';
import { createEventService } from './services/eventService.js';
import { DATABASE_PATH, PORT } from './config.js';
import { createGuards } from './http/guards.js';
import { registerApiRoutes } from './http/routes.js';
import { createMockPaymentGateway } from './lib/mockPaymentGateway.js';
import { createSqliteRepository } from './repositories/sqlite.js';
import { createAuthService } from './services/authService.js';
import { createBookingService } from './services/bookingService.js';
import { createEventService } from './services/eventService.js';
import { DATABASE_PATH, PORT, TOKEN_SECRET } from './config.js';
import { requireSecret } from './lib/token.js';
import { createClock } from './lib/clock.js';
import { createSeatService } from './services/seatService.js';
import { createWaitlistService } from './services/waitlistService.js';
import { createMaintenanceJob, BOOKING_HOLD_MS } from './jobs/maintenance.js';


// The one place where the layers are wired together. Tests call this too, and
// can pass in their own repository or payment gateway. With no repository, it
// uses an empty SQLite database in memory.
export function createTicketingServer({
  repository = createSqliteRepository(),
  paymentGateway = createMockPaymentGateway(),
} = {}) {
  const eventService = createEventService({ repository });
  const bookingService = createBookingService({ repository, paymentGateway });
  const router = registerApiRoutes(new Router(), { eventService, bookingService });
  tokenSecret = TOKEN_SECRET,
  now,
} = {}) {
  const clock = now && typeof now === 'object' && typeof now.now === 'function'
    ? now
    : createClock({ now: now ?? (() => new Date()) });
  const authService = createAuthService({ repository, tokenSecret, now: clock.now });
  const guards = createGuards({ authService });
  const eventService = createEventService({ repository });
  const seatService = createSeatService({ repository, clock });
  const waitlistService = createWaitlistService({ repository, clock, seatService });
  seatService.setWaitlistService(waitlistService);
  const bookingService = createBookingService({
    repository,
    paymentGateway,
    now: clock.now,
    seatService,
  });
  const maintenance = createMaintenanceJob({
    repository,
    seatService,
    waitlistService,
    clock,
    holdTimeMs: BOOKING_HOLD_MS,
  });
  const router = registerApiRoutes(new Router(), {
    eventService,
    bookingService,
    waitlistService,
    authService,
    guards,
  });
  const app = createAppServer({ router });
  app.ticketing = { repository, paymentGateway, clock, seatService, waitlistService, maintenance };
  return app;
  const bookingService = createBookingService({ repository, paymentGateway });
  const router = registerApiRoutes(new Router(), { eventService, bookingService, authService, guards });
  return createAppServer({ router });

}

// The real server keeps its data in a SQLite file, so it survives a restart.
export function startServer(port = PORT, databasePath = DATABASE_PATH) {
  requireSecret(TOKEN_SECRET); // fail before touching the database
  const repository = createSqliteRepository({ path: databasePath });
  const server = createTicketingServer({ repository });
  const maintenanceTimer = setInterval(() => {
    server.ticketing.maintenance().catch(() => {});
  }, 30 * 1000);
  if (typeof maintenanceTimer.unref === 'function') maintenanceTimer.unref();
  server.on('close', () => repository.close());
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
