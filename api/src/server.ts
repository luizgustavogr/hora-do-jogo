import { createApp } from './app.js';
import { migrate } from './db/migrate.js';
import { createPool } from './db/pool.js';
import { loadEnv } from './env.js';
import { createLogger } from './logger.js';
import { JuntosSeFazGateway } from './payments/juntos-se-faz.js';
import { PaymentService } from './payments/service.js';

const SWEEP_INTERVAL_MS = 30_000;

const env = loadEnv();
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
const payments = new PaymentService(db, gateway, log, {
  pixTtlMinutes: env.PIX_TTL_MINUTES,
  queryIntervalSeconds: 10,
});

const app = createApp({
  db,
  payments,
  log,
  simulationEnabled: env.PAYMENT_SIMULATION_ENABLED,
  cookieSecure: env.COOKIE_SECURE,
  trustProxy: env.TRUST_PROXY,
});
const server = app.listen(env.PORT, () => log.info({ port: env.PORT }, 'api listening'));

const sweeper = setInterval(() => {
  payments.sweep().catch((err) => log.error({ err }, 'payment sweep failed'));
}, SWEEP_INTERVAL_MS);

for (const signal of ['SIGINT', 'SIGTERM'] as const) {
  process.once(signal, () => {
    clearInterval(sweeper);
    server.close(() => void db.end());
  });
}
