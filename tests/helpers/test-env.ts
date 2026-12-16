import "dotenv/config";
import { sql } from "drizzle-orm";
import { db } from "@/db";
import { users, type UserRole } from "@/db/schema";
import { hashPassword } from "@/lib/auth/password";
import { redis } from "@/lib/redis";

export interface CookieEntry {
  name: string;
  value: string;
  options?: Record<string, unknown>;
}

export function createMockCookieJar() {
  const store = new Map<string, CookieEntry>();
  const setHistory: CookieEntry[] = [];

  return {
    store,
    setHistory,
    get(name: string) {
      const entry = store.get(name);
      return entry ? { name: entry.name, value: entry.value } : undefined;
    },
    set(name: string, value: string, options?: Record<string, unknown>) {
      const entry = { name, value, options };
      setHistory.push(entry);
      if (value === "" || options?.maxAge === 0) {
        store.delete(name);
      } else {
        store.set(name, entry);
      }
    },
    clear() {
      store.clear();
      setHistory.length = 0;
    },
  };
}

export async function resetTestState(): Promise<void> {
  await db.execute(
    sql`TRUNCATE TABLE bookings, gym_classes, memberships, users RESTART IDENTITY CASCADE`,
  );
  const keys = await redis.keys("gym:*");
  if (keys.length > 0) {
    await redis.del(...keys);
  }
}

export async function createTestUser(params: {
  email: string;
  password?: string;
  name?: string;
  role?: UserRole;
  isActive?: boolean;
}) {
  const passwordHash = await hashPassword(params.password ?? "Password123!");
  const [user] = await db
    .insert(users)
    .values({
      email: params.email.trim().toLowerCase(),
      passwordHash,
      name: params.name ?? "Test User",
      role: params.role ?? "MEMBER",
      isActive: params.isActive ?? true,
    })
    .returning();
  return user;
}
