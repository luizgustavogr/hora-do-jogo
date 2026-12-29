import { readFileSync } from 'node:fs';
import cookieParser from 'cookie-parser';
import express, { type RequestHandler } from 'express';
import { rateLimit } from 'express-rate-limit';
import helmet from 'helmet';
import type { Logger } from 'pino';
import { pinoHttp } from 'pino-http';
import swaggerUi from 'swagger-ui-express';
import { parse } from 'yaml';
import { bookingRoutes } from './bookings/routes.js';
import { courtRoutes } from './courts/routes.js';
import type { Db } from './db/pool.js';
import { AppError } from './errors.js';
import { identifyBuyer } from './http/buyer.js';
import { errorHandler, routeNotFound } from './http/errors.js';
import type { PaymentService } from './payments/service.js';

const OPENAPI_FILE = new URL('../openapi.yaml', import.meta.url);

interface Dependencies {
  db: Db;
  payments: PaymentService;
  log: Logger;
  simulationEnabled: boolean;
  holdMinutes: number;
  cookieSecure?: boolean;
  trustProxy?: number;
  writesPerMinute?: number;
}

function limitWrites(limit: number): RequestHandler {
  return rateLimit({
    windowMs: 60_000,
    limit,
    standardHeaders: 'draft-8',
    legacyHeaders: false,
    skip: (req) => req.method === 'GET',
    handler: (_req, _res, next) =>
      next(new AppError(429, 'too_many_requests', 'Muitas tentativas. Aguarde um minuto.')),
  });
}

export function createApp(deps: Dependencies) {
  const app = express();
  app.set('trust proxy', deps.trustProxy ?? 0);
  app.use(helmet());
  app.use(pinoHttp({ logger: deps.log }));

  app.get('/api/health', async (_req, res) => {
    await deps.db.query('SELECT 1');
    res.json({ status: 'ok' });
  });
  app.use('/api/docs', swaggerUi.serve, swaggerUi.setup(parse(readFileSync(OPENAPI_FILE, 'utf8'))));

  app.use('/api/courts', courtRoutes(deps.db));
  app.use(
    '/api/bookings',
    limitWrites(deps.writesPerMinute ?? 30),
    express.json({ limit: '10kb' }),
    cookieParser(),
    identifyBuyer(deps.cookieSecure ?? false),
    bookingRoutes(deps.db, deps.payments, deps),
  );

  app.use(routeNotFound);
  app.use(errorHandler);
  return app;
}
