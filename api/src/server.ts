import { bootstrap } from './bootstrap.js';
import { loadEnv } from './env.js';

const SWEEP_INTERVAL_MS = 30_000;

const env = loadEnv();
const { app, db, log, payments } = await bootstrap(env);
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
