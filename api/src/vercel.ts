import type { IncomingMessage, ServerResponse } from 'node:http';
import { attachDatabasePool, waitUntil } from '@vercel/functions';
import { bootstrap } from './bootstrap.js';
import { loadEnv } from './env.js';
import { sweepOnDemand } from './payments/sweep-on-demand.js';

// Vercel always serves HTTPS and overwrites X-Forwarded-For with the visitor's address.
const env = loadEnv({ ...process.env, COOKIE_SECURE: 'true', TRUST_PROXY: '1' });
const { app, db, log, payments } = await bootstrap(env);
attachDatabasePool(db);

const sweep = sweepOnDemand(() => payments.sweep(), {
  everyMs: 30_000,
  maxWaitMs: 3_000,
  keepAlive: waitUntil,
  onError: (err) => log.error({ err }, 'payment sweep failed'),
});

export default async function handler(req: IncomingMessage, res: ServerResponse) {
  await sweep();
  app(req, res);
}
