import "server-only";
import { sql } from "drizzle-orm";
import { db } from "@/db";
import { users, type PublicUser } from "@/db/schema";
import {
  hashPassword,
  normalizeEmail,
  verifyPassword,
} from "@/lib/auth/password";
import { revokeCurrentSession, rotateSession } from "@/lib/auth/session";
import { ConflictError, UnauthorizedError, ValidationError } from "@/lib/errors";
import { loginSchema, registerSchema } from "@/lib/validators/auth";

// Precomputed Argon2id hash used when an email is not found to equalize timing.
const DUMMY_PASSWORD_HASH =
  "$argon2id$v=19$m=19456,t=2,p=1$AAAAAAAAAAAAAAAAAAAAAA$AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA";

function toPublicUser(user: {
  id: string;
  email: string;
  name: string;
  role: PublicUser["role"];
  isActive: boolean;
  createdAt: Date;
  updatedAt: Date;
}): PublicUser {
  return {
    id: user.id,
    email: user.email,
    name: user.name,
    role: user.role,
    isActive: user.isActive,
    createdAt: user.createdAt,
    updatedAt: user.updatedAt,
  };
}

function isPgUniqueViolation(error: unknown): boolean {
  if (typeof error !== "object" || error === null) return false;
  const err = error as { code?: string; cause?: { code?: string } };
  return err.code === "23505" || err.cause?.code === "23505";
}

export async function registerUser(rawInput: unknown): Promise<PublicUser> {
  const parsed = registerSchema.safeParse(rawInput);
  if (!parsed.success) {
    throw new ValidationError(
      parsed.error.issues[0]?.message ?? "Invalid registration input",
    );
  }

  const normalizedEmail = normalizeEmail(parsed.data.email);
  const passwordHash = await hashPassword(parsed.data.password);

  try {
    const [created] = await db
      .insert(users)
      .values({
        email: normalizedEmail,
        passwordHash,
        name: parsed.data.name,
        role: "MEMBER",
        isActive: true,
      })
      .returning({
        id: users.id,
        email: users.email,
        name: users.name,
        role: users.role,
        isActive: users.isActive,
        createdAt: users.createdAt,
        updatedAt: users.updatedAt,
      });

    await rotateSession(created.id, created.role);
    return toPublicUser(created);
  } catch (error) {
    if (isPgUniqueViolation(error)) {
      throw new ConflictError("An account with this email already exists");
    }
    throw error;
  }
}

export async function loginUser(rawInput: unknown): Promise<PublicUser> {
  const parsed = loginSchema.safeParse(rawInput);
  if (!parsed.success) {
    throw new ValidationError(
      parsed.error.issues[0]?.message ?? "Invalid login input",
    );
  }

  const normalizedEmail = normalizeEmail(parsed.data.email);

  const [user] = await db
    .select()
    .from(users)
    .where(sql`lower(${users.email}) = ${normalizedEmail}`)
    .limit(1);

  if (!user) {
    await verifyPassword(DUMMY_PASSWORD_HASH, parsed.data.password);
    throw new UnauthorizedError("Invalid email or password");
  }

  const valid = await verifyPassword(user.passwordHash, parsed.data.password);
  if (!valid || !user.isActive) {
    throw new UnauthorizedError("Invalid email or password");
  }

  await rotateSession(user.id, user.role);
  return toPublicUser(user);
}

export async function logoutUser(): Promise<void> {
  await revokeCurrentSession();
}
