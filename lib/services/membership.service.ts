import "server-only";
import { and, desc, eq } from "drizzle-orm";
import { db } from "@/db";
import { memberships, users, type Membership } from "@/db/schema";
import { assertRole, type AuthenticatedUser } from "@/lib/auth/rbac";
import { ForbiddenError, NotFoundError, ValidationError } from "@/lib/errors";
import {
  createMembershipSchema,
  updateMembershipSchema,
} from "@/lib/validators/membership";

export async function createMembership(
  actor: AuthenticatedUser,
  rawInput: unknown,
): Promise<Membership> {
  assertRole(actor, "ADMIN");

  const parsed = createMembershipSchema.safeParse(rawInput);
  if (!parsed.success) {
    throw new ValidationError(
      parsed.error.issues[0]?.message ?? "Invalid membership payload",
    );
  }

  const [targetUser] = await db
    .select({ id: users.id })
    .from(users)
    .where(eq(users.id, parsed.data.userId))
    .limit(1);

  if (!targetUser) {
    throw new NotFoundError("Target user not found");
  }

  const [created] = await db
    .insert(memberships)
    .values({
      userId: parsed.data.userId,
      planName: parsed.data.planName,
      status: parsed.data.status,
      startDate: parsed.data.startDate,
      endDate: parsed.data.endDate,
    })
    .returning();

  return created;
}

export async function getMembershipById(
  actor: AuthenticatedUser,
  membershipId: string,
): Promise<Membership> {
  assertRole(actor, "ADMIN", "MEMBER");

  const whereClause =
    actor.role === "ADMIN"
      ? eq(memberships.id, membershipId)
      : and(
          eq(memberships.id, membershipId),
          eq(memberships.userId, actor.id),
        );

  const [membership] = await db
    .select()
    .from(memberships)
    .where(whereClause)
    .limit(1);

  if (!membership) {
    throw new NotFoundError("Membership not found");
  }

  return membership;
}

export async function listMemberships(
  actor: AuthenticatedUser,
  requestedUserId?: string,
): Promise<Membership[]> {
  assertRole(actor, "ADMIN", "MEMBER");

  if (actor.role === "MEMBER") {
    if (requestedUserId && requestedUserId !== actor.id) {
      throw new ForbiddenError("Cannot view another member's memberships");
    }
    return db
      .select()
      .from(memberships)
      .where(eq(memberships.userId, actor.id))
      .orderBy(desc(memberships.endDate));
  }

  if (requestedUserId) {
    return db
      .select()
      .from(memberships)
      .where(eq(memberships.userId, requestedUserId))
      .orderBy(desc(memberships.endDate));
  }

  return db.select().from(memberships).orderBy(desc(memberships.endDate));
}

export async function updateMembership(
  actor: AuthenticatedUser,
  membershipId: string,
  rawInput: unknown,
): Promise<Membership> {
  assertRole(actor, "ADMIN");

  const parsed = updateMembershipSchema.safeParse(rawInput);
  if (!parsed.success) {
    throw new ValidationError(
      parsed.error.issues[0]?.message ?? "Invalid membership update payload",
    );
  }

  const [existing] = await db
    .select()
    .from(memberships)
    .where(eq(memberships.id, membershipId))
    .limit(1);

  if (!existing) {
    throw new NotFoundError("Membership not found");
  }

  const nextStart = parsed.data.startDate ?? existing.startDate;
  const nextEnd = parsed.data.endDate ?? existing.endDate;
  if (nextEnd <= nextStart) {
    throw new ValidationError("endDate must be after startDate");
  }

  const [updated] = await db
    .update(memberships)
    .set({
      planName: parsed.data.planName ?? existing.planName,
      status: parsed.data.status ?? existing.status,
      startDate: nextStart,
      endDate: nextEnd,
    })
    .where(eq(memberships.id, membershipId))
    .returning();

  return updated;
}
