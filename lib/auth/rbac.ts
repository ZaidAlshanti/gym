import "server-only";
import { eq } from "drizzle-orm";
import { db } from "@/db";
import { users, type PublicUser, type UserRole } from "@/db/schema";
import {
  getSession,
  revokeAllUserSessions,
  revokeCurrentSession,
} from "@/lib/auth/session";
import { ForbiddenError, UnauthorizedError } from "@/lib/errors";

export type AuthenticatedUser = PublicUser;

export async function getCurrentUser(): Promise<AuthenticatedUser | null> {
  const session = await getSession();
  if (!session) {
    return null;
  }

  const [user] = await db
    .select({
      id: users.id,
      email: users.email,
      name: users.name,
      role: users.role,
      isActive: users.isActive,
      createdAt: users.createdAt,
      updatedAt: users.updatedAt,
    })
    .from(users)
    .where(eq(users.id, session.userId))
    .limit(1);

  if (!user || !user.isActive) {
    await revokeCurrentSession();
    if (user && !user.isActive) {
      await revokeAllUserSessions(user.id);
    }
    return null;
  }

  return user;
}

export async function requireAuthenticatedUser(): Promise<AuthenticatedUser> {
  const user = await getCurrentUser();
  if (!user) {
    throw new UnauthorizedError("Authentication required");
  }
  return user;
}

export async function requireRole(
  ...allowedRoles: UserRole[]
): Promise<AuthenticatedUser> {
  const user = await requireAuthenticatedUser();
  if (!allowedRoles.includes(user.role)) {
    throw new ForbiddenError("Insufficient permissions");
  }
  return user;
}

export function assertRole(
  user: AuthenticatedUser,
  ...allowedRoles: UserRole[]
): void {
  if (!allowedRoles.includes(user.role)) {
    throw new ForbiddenError("Insufficient permissions");
  }
}

export function requireOwnership(
  user: AuthenticatedUser,
  resourceOwnerId: string,
  options: { allowAdmin?: boolean } = {},
): void {
  const allowAdmin = options.allowAdmin ?? true;
  if (allowAdmin && user.role === "ADMIN") {
    return;
  }
  if (user.id !== resourceOwnerId) {
    throw new ForbiddenError("You do not have access to this resource");
  }
}

// Explicit Permission Matrix Enforcement
export function canViewUser(
  actor: AuthenticatedUser,
  targetUserId: string,
): boolean {
  if (actor.role === "ADMIN") return true;
  if (actor.role === "MEMBER") return actor.id === targetUserId;
  // TRAINER: Restricted (own profile; roster/member details only via assigned class roster)
  return actor.id === targetUserId;
}

export function canManageMemberships(actor: AuthenticatedUser): boolean {
  return actor.role === "ADMIN";
}

export function canViewMembership(
  actor: AuthenticatedUser,
  membershipUserId: string,
): boolean {
  if (actor.role === "ADMIN") return true;
  if (actor.role === "MEMBER") return actor.id === membershipUserId;
  return false;
}

export function canCreateGymClass(actor: AuthenticatedUser): boolean {
  return actor.role === "ADMIN" || actor.role === "TRAINER";
}

export function canManageGymClass(
  actor: AuthenticatedUser,
  classTrainerId: string,
): boolean {
  if (actor.role === "ADMIN") return true;
  if (actor.role === "TRAINER") return actor.id === classTrainerId;
  return false;
}

export function canViewClassRoster(
  actor: AuthenticatedUser,
  classTrainerId: string,
): boolean {
  if (actor.role === "ADMIN") return true;
  if (actor.role === "TRAINER") return actor.id === classTrainerId;
  return false;
}

export function canBookClass(actor: AuthenticatedUser): boolean {
  return (
    actor.role === "MEMBER" ||
    actor.role === "ADMIN" ||
    actor.role === "TRAINER"
  );
}

export function canViewBooking(
  actor: AuthenticatedUser,
  bookingMemberId: string,
  classTrainerId: string,
): boolean {
  if (actor.role === "ADMIN") return true;
  if (actor.role === "TRAINER") return actor.id === classTrainerId;
  if (actor.role === "MEMBER") return actor.id === bookingMemberId;
  return false;
}
