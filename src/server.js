import { pathToFileURL } from 'node:url';
import { createAppServer } from './http/app.js';
import { Router } from './http/router.js';
<<<<<<< HEAD
import { registerApiRoutes } from './http/routes.js';
import { createMockPaymentGateway } from './lib/mockPaymentGateway.js';
import { createSqliteRepository } from './repositories/sqlite.js';
import { createBookingService } from './services/bookingService.js';
import { createEventService } from './services/eventService.js';
import { DATABASE_PATH, PORT } from './config.js';
=======
import { createGuards } from './http/guards.js';
import { registerApiRoutes } from './http/routes.js';
import { createMockPaymentGateway } from './lib/mockPaymentGateway.js';
import { createSqliteRepository } from './repositories/sqlite.js';
import { createAuthService } from './services/authService.js';
import { createBookingService } from './services/bookingService.js';
import { createEventService } from './services/eventService.js';
import { DATABASE_PATH, PORT, TOKEN_SECRET } from './config.js';
import { requireSecret } from './lib/token.js';
>>>>>>> build-7

// The one place where the layers are wired together. Tests call this too, and
// can pass in their own repository or payment gateway. With no repository, it
// uses an empty SQLite database in memory.
export function createTicketingServer({
  repository = createSqliteRepository(),
  paymentGateway = createMockPaymentGateway(),
<<<<<<< HEAD
} = {}) {
  const eventService = createEventService({ repository });
  const bookingService = createBookingService({ repository, paymentGateway });
  const router = registerApiRoutes(new Router(), { eventService, bookingService });
=======
  tokenSecret = TOKEN_SECRET,
  now,
} = {}) {
  const authService = createAuthService({ repository, tokenSecret, now });
  const guards = createGuards({ authService });
  const eventService = createEventService({ repository });
  const bookingService = createBookingService({ repository, paymentGateway });
  const router = registerApiRoutes(new Router(), { eventService, bookingService, authService, guards });
>>>>>>> build-7
  return createAppServer({ router });
}

// The real server keeps its data in a SQLite file, so it survives a restart.
export function startServer(port = PORT, databasePath = DATABASE_PATH) {
<<<<<<< HEAD
=======
  requireSecret(TOKEN_SECRET); // fail before touching the database
>>>>>>> build-7
  const repository = createSqliteRepository({ path: databasePath });
  const server = createTicketingServer({ repository });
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
