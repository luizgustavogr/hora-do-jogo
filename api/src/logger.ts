import { pino } from 'pino';

export const createLogger = (level: string) =>
  pino({
    level,
    redact: ['req.headers.cookie', 'req.headers.authorization', 'res.headers["set-cookie"]'],
  });
