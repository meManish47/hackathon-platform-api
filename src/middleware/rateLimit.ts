import { Request, Response, NextFunction } from 'express';
import { redisClient } from '@/config/redis';
import { errorResponse } from '@/utils/apiResponse';

interface RateLimitOptions {
  /** Redis key prefix. Final key = prefix:{identifier} */
  keyPrefix: string;
  /** Max number of requests in the window */
  max: number;
  /** Window duration in seconds */
  windowSec: number;
  /** How to derive the identifier from the request */
  identifier: (req: Request) => string;
}

/**
 * Generic Redis-backed rate limiter using INCR + EXPIRE.
 * On each request:
 *   1. INCR the counter key
 *   2. On first increment (count === 1), set EXPIRE to windowSec
 *   3. If count > max, return 429
 */
const createRateLimiter = (opts: RateLimitOptions) => {
  return async (req: Request, res: Response, next: NextFunction) => {
    try {
      const id = opts.identifier(req);
      const key = `${opts.keyPrefix}:${id}`;

      const count = await redisClient.incr(key);
      if (count === 1) {
        // First request in window — set TTL
        await redisClient.expire(key, opts.windowSec);
      }

      // Expose standard rate-limit headers
      const ttl = await redisClient.ttl(key);
      res.setHeader('X-RateLimit-Limit', opts.max);
      res.setHeader('X-RateLimit-Remaining', Math.max(0, opts.max - count));
      res.setHeader('X-RateLimit-Reset', Math.floor(Date.now() / 1000) + ttl);

      if (count > opts.max) {
        return res.status(429).json(
          errorResponse('Too many requests', 'RATE_LIMITED', 429)
        );
      }

      next();
    } catch (err) {
      // Fail open — if Redis is down, don't block requests
      console.error('[RateLimit] Redis error, failing open:', (err as Error).message);
      next();
    }
  };
};

// ─────────────────────────────────────────────────────────────────────────────
// Exported limiters
// ─────────────────────────────────────────────────────────────────────────────

/**
 * Global per-IP rate limiter: 100 req/min.
 * Applied to ALL routes in app.ts.
 */
export const globalRateLimiter = createRateLimiter({
  keyPrefix: 'rl:ip',
  max: 100,
  windowSec: 60,
  identifier: (req) => {
    const forwarded = req.headers['x-forwarded-for'];
    const ip = Array.isArray(forwarded)
      ? forwarded[0]
      : (forwarded?.split(',')[0] ?? req.socket.remoteAddress ?? 'unknown');
    return ip;
  },
});

/**
 * Per-user registration limiter: 10 attempts/min.
 * Applied specifically to POST /events/:id/register.
 * Falls back to IP if user is not authenticated.
 */
export const registrationRateLimiter = createRateLimiter({
  keyPrefix: 'rl:reg',
  max: 10,
  windowSec: 60,
  identifier: (req) => req.user?.id ?? req.socket.remoteAddress ?? 'unknown',
});

/**
 * Per-event Redis counter for pre-DB registration capacity check.
 * Key: event_reg_count:{event_id}
 * This is NOT a limiter — it is a utility used by the registration controller
 * to do a fast Redis-based capacity pre-check before hitting the DB.
 */
export const getEventRegistrationCount = async (event_id: string): Promise<number> => {
  const key = `event_reg_count:${event_id}`;
  const val = await redisClient.get(key);
  return val ? parseInt(val, 10) : 0;
};

export const incrementEventRegistrationCount = async (event_id: string): Promise<void> => {
  const key = `event_reg_count:${event_id}`;
  await redisClient.incr(key);
  // TTL of 24h — will be refreshed on each update anyway
  await redisClient.expire(key, 86400);
};
