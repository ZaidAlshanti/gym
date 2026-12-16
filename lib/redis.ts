import "server-only";
import Redis from "ioredis";

declare global {
  var __gymRedis: Redis | undefined;
}

function createRedisClient(): Redis {
  const redisUrl = process.env.REDIS_URL ?? "redis://127.0.0.1:6379";
  return new Redis(redisUrl, {
    maxRetriesPerRequest: 3,
    enableReadyCheck: true,
    lazyConnect: false,
  });
}

export const redis: Redis = globalThis.__gymRedis ?? createRedisClient();

if (process.env.NODE_ENV !== "production") {
  globalThis.__gymRedis = redis;
}

export function sessionRedisKey(tokenHash: string): string {
  return `gym:session:${tokenHash}`;
}

export function userSessionsRedisKey(userId: string): string {
  return `gym:user_sessions:${userId}`;
}

export function userProfileCacheKey(userId: string): string {
  return `gym:cache:user:${userId}:profile`;
}

export async function closeRedis(): Promise<void> {
  await redis.quit();
  globalThis.__gymRedis = undefined;
}
