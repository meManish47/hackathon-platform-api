import Redis from 'ioredis';
import { env } from '@/config/env';

const redisOptions = {
  lazyConnect: true,
  enableReadyCheck: true,
  maxRetriesPerRequest: 3,
  retryStrategy: (times: number) => Math.min(times * 50, 2000),
};

/**
 * Primary client — used for GET / SET / DEL / INCR operations.
 */
export const redisClient = new Redis(env.REDIS_URL ?? 'redis://localhost:6379', redisOptions);

/**
 * Dedicated PUBLISH client.
 * Redis requires a separate connection for PUB vs SUB.
 */
export const publisherClient = new Redis(env.REDIS_URL ?? 'redis://localhost:6379', redisOptions);

/**
 * Factory — creates a fresh subscriber connection per caller.
 * Used by the SSE leaderboard endpoint (one subscriber per SSE connection).
 */
export const createSubscriber = (): Redis =>
  new Redis(env.REDIS_URL ?? 'redis://localhost:6379', {
    ...redisOptions,
    // Subscriber connections should retry forever
    retryStrategy: (times: number) => Math.min(times * 100, 5000),
  });

redisClient.on('error', (err) => console.error('[Redis] client error:', err.message));
publisherClient.on('error', (err) => console.error('[Redis] publisher error:', err.message));

/** Connect all persistent clients */
export const connectRedis = async () => {
  await redisClient.connect();
  await publisherClient.connect();
  console.log('✅ Connected to Redis (client + publisher)');
};
