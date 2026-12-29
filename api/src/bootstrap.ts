import { createApp } from './app.js';
import { migrate } from './db/migrate.js';
import { createPool } from './db/pool.js';
import type { Env } from './env.js';
import { createLogger } from './logger.js';
import { JuntosSeFazGateway } from './payments/juntos-se-faz.js';
import { PaymentService } from './payments/service.js';

/** Everything both entry points need: the long-running server and the Vercel function. */
export async function bootstrap(env: Env) {
  const log = createLogger(env.LOG_LEVEL);
  const db = createPool(env.DATABASE_URL);
  db.on('error', (err) => log.error({ err }, 'idle database connection failed'));

  const applied = await migrate(db);
  if (applied.length) log.info({ applied }, 'migrations applied');

  const gateway = new JuntosSeFazGateway({
    baseUrl: env.GATEWAY_BASE_URL,
    token: env.GATEWAY_TOKEN,
    timeoutMs: env.GATEWAY_TIMEOUT_MS,
  });
  const payments = new PaymentService(db, gateway, log, { queryIntervalSeconds: 10 });

  const app = createApp({
    db,
    payments,
    log,
    simulationEnabled: env.PAYMENT_SIMULATION_ENABLED,
    holdMinutes: env.HOLD_MINUTES,
    cookieSecure: env.COOKIE_SECURE,
    trustProxy: env.TRUST_PROXY,
  });
  return { app, db, log, payments };
}
