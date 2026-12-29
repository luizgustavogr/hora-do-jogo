import { z } from 'zod';

const flag = z.enum(['true', 'false']).transform((value) => value === 'true');

const schema = z.object({
  DATABASE_URL: z.string().min(1),
  PORT: z.coerce.number().int().default(3333),
  LOG_LEVEL: z.string().default('info'),
  COOKIE_SECURE: flag.default(false),
  TRUST_PROXY: z.coerce.number().int().min(0).default(0),
  GATEWAY_BASE_URL: z.url(),
  GATEWAY_TOKEN: z.string().min(1, 'set the staging token in .env'),
  GATEWAY_TIMEOUT_MS: z.coerce.number().int().positive().default(8000),
  PIX_TTL_MINUTES: z.coerce.number().positive().default(15),
  PAYMENT_SIMULATION_ENABLED: flag.default(false),
});

export type Env = z.infer<typeof schema>;

export function loadEnv(source: NodeJS.ProcessEnv = process.env): Env {
  const result = schema.safeParse(source);
  if (!result.success) {
    // Names and reasons only: values may be secrets.
    const problems = result.error.issues.map((i) => `${i.path.join('.')}: ${i.message}`);
    throw new Error(`Invalid environment:\n  ${problems.join('\n  ')}`);
  }
  return result.data;
}
