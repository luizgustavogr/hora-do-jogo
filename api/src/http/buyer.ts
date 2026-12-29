import { createHash, randomBytes } from 'node:crypto';
import type { RequestHandler } from 'express';

const COOKIE = 'buyer';
const ONE_YEAR = 365 * 24 * 60 * 60 * 1000;

declare global {
  namespace Express {
    interface Request {
      buyerHash: string;
    }
  }
}

/**
 * There is no login. Each browser gets a random secret in an httpOnly cookie, and bookings are
 * tied to its hash, so knowing a booking id is not enough to read the booking.
 */
export function identifyBuyer(secure: boolean): RequestHandler {
  return (req, res, next) => {
    let secret: unknown = req.cookies?.[COOKIE];
    if (typeof secret !== 'string' || !/^[\w-]{43}$/.test(secret)) {
      secret = randomBytes(32).toString('base64url');
      res.cookie(COOKIE, secret, { httpOnly: true, sameSite: 'lax', secure, maxAge: ONE_YEAR, path: '/api' });
    }
    req.buyerHash = createHash('sha256').update(secret as string).digest('hex');
    next();
  };
}
