import { expect, test, vi } from 'vitest';
import { sweepOnDemand } from '../src/payments/sweep-on-demand.js';

const options = { everyMs: 60_000, maxWaitMs: 20, keepAlive: vi.fn(), onError: vi.fn() };

test('requests close together share one sweep', async () => {
  const sweep = vi.fn(async () => {});
  const run = sweepOnDemand(sweep, options);
  await run();
  await run();
  expect(sweep).toHaveBeenCalledTimes(1);
});

test('sweeps again after the interval', async () => {
  const sweep = vi.fn(async () => {});
  const run = sweepOnDemand(sweep, { ...options, everyMs: 0 });
  await run();
  await run();
  expect(sweep).toHaveBeenCalledTimes(2);
});

test('a slow sweep does not hold the request, but is kept alive', async () => {
  let finish = () => {};
  const keepAlive = vi.fn();
  const run = sweepOnDemand(() => new Promise<void>((resolve) => (finish = resolve)), { ...options, keepAlive });
  await run();
  expect(keepAlive).toHaveBeenCalledTimes(1);
  finish();
  await keepAlive.mock.calls[0]![0];
});

test('a failed sweep is reported and does not break the request', async () => {
  const onError = vi.fn();
  const error = new Error('gateway down');
  await sweepOnDemand(() => Promise.reject(error), { ...options, onError })();
  expect(onError).toHaveBeenCalledWith(error);
});
