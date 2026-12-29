import { setTimeout as delay } from 'node:timers/promises';

interface Options {
  everyMs: number;
  /** How long a request may wait. Past this, the sweep goes on in the background. */
  maxWaitMs: number;
  /** Keeps the function alive until the promise settles, even after the response. */
  keepAlive: (work: Promise<void>) => void;
  onError: (error: unknown) => void;
}

/** Replaces the timer where no process stays running: requests trigger the sweep. */
export function sweepOnDemand(sweep: () => Promise<void>, options: Options): () => Promise<void> {
  let lastRun = -Infinity;
  return async () => {
    if (Date.now() - lastRun < options.everyMs) return;
    lastRun = Date.now();
    const work = sweep().catch(options.onError);
    options.keepAlive(work);
    await Promise.race([work, delay(options.maxWaitMs, undefined, { ref: false })]);
  };
}
