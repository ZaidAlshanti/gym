import "server-only";
import { eq } from "drizzle-orm";
import { db } from "@/db";
import { users, type PublicUser } from "@/db/schema";
import {
  assertRole,
  canViewUser,
  type AuthenticatedUser,
} from "@/lib/auth/rbac";
import { revokeAllUserSessions } from "@/lib/auth/session";
import { NotFoundError } from "@/lib/errors";
import { redis, userProfileCacheKey } from "@/lib/redis";

const PROFILE_CACHE_TTL_SECONDS = 60;

const publicUserColumns = {
  id: users.id,
  email: users.email,
  name: users.name,
  role: users.role,
  isActive: users.isActive,
  createdAt: users.createdAt,
  updatedAt: users.updatedAt,
};

export async function getUserProfile(
  actor: AuthenticatedUser,
  targetUserId: string,
): Promise<PublicUser> {
  if (!canViewUser(actor, targetUserId)) {
    throw new NotFoundError("User not found");
  }

  const cacheKey = userProfileCacheKey(targetUserId);
  const cached = await redis.get(cacheKey);
  if (cached) {
    try {
      const parsed = JSON.parse(cached) as PublicUser;
      if (parsed.id === targetUserId) {
        return {
          ...parsed,
          createdAt: new Date(parsed.createdAt),
          updatedAt: new Date(parsed.updatedAt),
        };
      }
    } catch {
      await redis.del(cacheKey);
    }
  }

  const [user] = await db
    .select(publicUserColumns)
    .from(users)
    .where(eq(users.id, targetUserId))
    .limit(1);

  if (!user) {
    throw new NotFoundError("User not found");
  }

  await redis.set(
    cacheKey,
    JSON.stringify(user),
    "EX",
    PROFILE_CACHE_TTL_SECONDS,
  );
  return user;
}

export async function listUsers(
  actor: AuthenticatedUser,
): Promise<PublicUser[]> {
  assertRole(actor, "ADMIN");
  return db.select(publicUserColumns).from(users);
}

export async function deactivateUser(
  actor: AuthenticatedUser,
  targetUserId: string,
): Promise<PublicUser> {
  assertRole(actor, "ADMIN");

  const [updated] = await db
    .update(users)
    .set({ isActive: false })
    .where(eq(users.id, targetUserId))
    .returning(publicUserColumns);

  if (!updated) {
    throw new NotFoundError("User not found");
  }

  await redis.del(userProfileCacheKey(targetUserId));
  await revokeAllUserSessions(targetUserId);
  return updated;
}
