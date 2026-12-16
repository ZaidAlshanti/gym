import "server-only";
import crypto from "node:crypto";
import { cookies } from "next/headers";
import type { UserRole } from "@/db/schema";
import { redis, sessionRedisKey, userSessionsRedisKey } from "@/lib/redis";

export const SESSION_COOKIE_NAME = "gym_session";
export const SESSION_TTL_SECONDS = 60 * 60 * 24 * 7; // 7 days

export interface SessionData {
  userId: string;
  role: UserRole;
  createdAt: number;
  expiresAt: number;
}

export function getSessionCookieOptions(maxAge = SESSION_TTL_SECONDS) {
  return {
    httpOnly: true,
    secure: process.env.NODE_ENV === "production",
    sameSite: "lax" as const,
    path: "/",
    maxAge,
  };
}

export function generateSessionToken(): string {
  return crypto.randomBytes(32).toString("base64url");
}

export function hashSessionToken(token: string): string {
  return crypto.createHash("sha256").update(token).digest("hex");
}

export async function createSessionRecord(
  userId: string,
  role: UserRole,
  ttlSeconds = SESSION_TTL_SECONDS,
): Promise<{ token: string; session: SessionData }> {
  const token = generateSessionToken();
  const tokenHash = hashSessionToken(token);
  const now = Date.now();
  const session: SessionData = {
    userId,
    role,
    createdAt: now,
    expiresAt: now + ttlSeconds * 1000,
  };

  const sessionKey = sessionRedisKey(tokenHash);
  const userSetKey = userSessionsRedisKey(userId);

  const pipeline = redis.pipeline();
  pipeline.set(sessionKey, JSON.stringify(session), "EX", ttlSeconds);
  pipeline.sadd(userSetKey, tokenHash);
  pipeline.expire(userSetKey, ttlSeconds);
  await pipeline.exec();

  return { token, session };
}

export async function getSessionFromToken(
  token: string | undefined | null,
): Promise<SessionData | null> {
  if (!token || token.length < 16) {
    return null;
  }

  const tokenHash = hashSessionToken(token);
  const raw = await redis.get(sessionRedisKey(tokenHash));
  if (!raw) {
    return null;
  }

  try {
    const parsed = JSON.parse(raw) as SessionData;
    if (!parsed.userId || !parsed.role || parsed.expiresAt <= Date.now()) {
      await revokeSessionByToken(token);
      return null;
    }
    return parsed;
  } catch {
    await revokeSessionByToken(token);
    return null;
  }
}

export async function revokeSessionByToken(token: string): Promise<void> {
  const tokenHash = hashSessionToken(token);
  const key = sessionRedisKey(tokenHash);
  const raw = await redis.get(key);

  const pipeline = redis.pipeline();
  pipeline.del(key);
  if (raw) {
    try {
      const parsed = JSON.parse(raw) as Partial<SessionData>;
      if (parsed.userId) {
        pipeline.srem(userSessionsRedisKey(parsed.userId), tokenHash);
      }
    } catch {
      // Ignore malformed JSON during cleanup
    }
  }
  await pipeline.exec();
}

export async function revokeAllUserSessions(userId: string): Promise<void> {
  const userSetKey = userSessionsRedisKey(userId);
  const tokenHashes = await redis.smembers(userSetKey);

  const pipeline = redis.pipeline();
  for (const tokenHash of tokenHashes) {
    pipeline.del(sessionRedisKey(tokenHash));
  }
  pipeline.del(userSetKey);
  await pipeline.exec();
}

export async function setSessionCookie(
  token: string,
  maxAge = SESSION_TTL_SECONDS,
): Promise<void> {
  const cookieStore = await cookies();
  cookieStore.set(SESSION_COOKIE_NAME, token, getSessionCookieOptions(maxAge));
}

export async function clearSessionCookie(): Promise<void> {
  const cookieStore = await cookies();
  cookieStore.set(SESSION_COOKIE_NAME, "", getSessionCookieOptions(0));
}

export async function getSession(): Promise<SessionData | null> {
  const cookieStore = await cookies();
  const token = cookieStore.get(SESSION_COOKIE_NAME)?.value;
  return getSessionFromToken(token);
}

export async function createAndSetSession(
  userId: string,
  role: UserRole,
): Promise<SessionData> {
  const { token, session } = await createSessionRecord(userId, role);
  await setSessionCookie(token);
  return session;
}

export async function rotateSession(
  userId: string,
  role: UserRole,
): Promise<SessionData> {
  const cookieStore = await cookies();
  const existingToken = cookieStore.get(SESSION_COOKIE_NAME)?.value;
  if (existingToken) {
    await revokeSessionByToken(existingToken);
  }
  return createAndSetSession(userId, role);
}

export async function revokeCurrentSession(): Promise<void> {
  const cookieStore = await cookies();
  const existingToken = cookieStore.get(SESSION_COOKIE_NAME)?.value;
  if (existingToken) {
    await revokeSessionByToken(existingToken);
  }
  await clearSessionCookie();
}
