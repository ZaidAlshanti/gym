import "server-only";
import { and, asc, eq } from "drizzle-orm";
import { db } from "@/db";
import { bookings, gymClasses, users, type GymClass } from "@/db/schema";
import {
  assertRole,
  canCreateGymClass,
  type AuthenticatedUser,
} from "@/lib/auth/rbac";
import { ForbiddenError, NotFoundError, ValidationError } from "@/lib/errors";
import {
  createGymClassSchema,
  updateGymClassSchema,
} from "@/lib/validators/gym-class";

export interface ClassRosterEntry {
  bookingId: string;
  status: string;
  bookedAt: Date;
  member: {
    id: string;
    name: string;
    email: string;
  };
}

export async function createGymClass(
  actor: AuthenticatedUser,
  rawInput: unknown,
): Promise<GymClass> {
  if (!canCreateGymClass(actor)) {
    throw new ForbiddenError("Only admins and trainers can create gym classes");
  }

  const parsed = createGymClassSchema.safeParse(rawInput);
  if (!parsed.success) {
    throw new ValidationError(
      parsed.error.issues[0]?.message ?? "Invalid gym class payload",
    );
  }

  let resolvedTrainerId = actor.id;
  if (actor.role === "TRAINER") {
    if (parsed.data.trainerId && parsed.data.trainerId !== actor.id) {
      throw new ForbiddenError(
        "Trainers can only create classes assigned to themselves",
      );
    }
  } else if (actor.role === "ADMIN" && parsed.data.trainerId) {
    resolvedTrainerId = parsed.data.trainerId;
  }

  const [trainer] = await db
    .select({ id: users.id, role: users.role, isActive: users.isActive })
    .from(users)
    .where(eq(users.id, resolvedTrainerId))
    .limit(1);

  if (
    !trainer ||
    !trainer.isActive ||
    (trainer.role !== "TRAINER" && trainer.role !== "ADMIN")
  ) {
    throw new ValidationError("Assigned trainer must be an active trainer or admin");
  }

  const [created] = await db
    .insert(gymClasses)
    .values({
      name: parsed.data.name,
      description: parsed.data.description ?? null,
      trainerId: resolvedTrainerId,
      capacity: parsed.data.capacity,
      startsAt: parsed.data.startsAt,
      endsAt: parsed.data.endsAt,
    })
    .returning();

  return created;
}

export async function listGymClasses(): Promise<GymClass[]> {
  return db.select().from(gymClasses).orderBy(asc(gymClasses.startsAt));
}

export async function updateGymClass(
  actor: AuthenticatedUser,
  classId: string,
  rawInput: unknown,
): Promise<GymClass> {
  assertRole(actor, "ADMIN", "TRAINER");

  const parsed = updateGymClassSchema.safeParse(rawInput);
  if (!parsed.success) {
    throw new ValidationError(
      parsed.error.issues[0]?.message ?? "Invalid class update payload",
    );
  }

  if (
    actor.role === "TRAINER" &&
    parsed.data.trainerId &&
    parsed.data.trainerId !== actor.id
  ) {
    throw new ForbiddenError("Trainers cannot reassign class ownership");
  }

  const whereClause =
    actor.role === "ADMIN"
      ? eq(gymClasses.id, classId)
      : and(eq(gymClasses.id, classId), eq(gymClasses.trainerId, actor.id));

  const [existing] = await db
    .select()
    .from(gymClasses)
    .where(whereClause)
    .limit(1);

  if (!existing) {
    throw new NotFoundError("Gym class not found");
  }

  const nextStartsAt = parsed.data.startsAt ?? existing.startsAt;
  const nextEndsAt = parsed.data.endsAt ?? existing.endsAt;
  if (nextEndsAt <= nextStartsAt) {
    throw new ValidationError("endsAt must be after startsAt");
  }

  const nextTrainerId =
    actor.role === "ADMIN" && parsed.data.trainerId
      ? parsed.data.trainerId
      : existing.trainerId;

  if (actor.role === "ADMIN" && parsed.data.trainerId) {
    const [trainer] = await db
      .select({ id: users.id, role: users.role, isActive: users.isActive })
      .from(users)
      .where(eq(users.id, nextTrainerId))
      .limit(1);

    if (
      !trainer ||
      !trainer.isActive ||
      (trainer.role !== "TRAINER" && trainer.role !== "ADMIN")
    ) {
      throw new ValidationError(
        "Assigned trainer must be an active trainer or admin",
      );
    }
  }

  const [updated] = await db
    .update(gymClasses)
    .set({
      name: parsed.data.name ?? existing.name,
      description:
        parsed.data.description !== undefined
          ? parsed.data.description
          : existing.description,
      trainerId: nextTrainerId,
      capacity: parsed.data.capacity ?? existing.capacity,
      startsAt: nextStartsAt,
      endsAt: nextEndsAt,
    })
    .where(whereClause)
    .returning();

  return updated;
}

export async function deleteGymClass(
  actor: AuthenticatedUser,
  classId: string,
): Promise<void> {
  assertRole(actor, "ADMIN", "TRAINER");

  const whereClause =
    actor.role === "ADMIN"
      ? eq(gymClasses.id, classId)
      : and(eq(gymClasses.id, classId), eq(gymClasses.trainerId, actor.id));

  const [deleted] = await db
    .delete(gymClasses)
    .where(whereClause)
    .returning({ id: gymClasses.id });

  if (!deleted) {
    throw new NotFoundError("Gym class not found");
  }
}

export async function getClassRoster(
  actor: AuthenticatedUser,
  classId: string,
): Promise<ClassRosterEntry[]> {
  assertRole(actor, "ADMIN", "TRAINER");

  const classWhere =
    actor.role === "ADMIN"
      ? eq(gymClasses.id, classId)
      : and(eq(gymClasses.id, classId), eq(gymClasses.trainerId, actor.id));

  const [gymClass] = await db
    .select({ id: gymClasses.id })
    .from(gymClasses)
    .where(classWhere)
    .limit(1);

  if (!gymClass) {
    throw new NotFoundError("Gym class not found");
  }

  const rows = await db
    .select({
      bookingId: bookings.id,
      status: bookings.status,
      bookedAt: bookings.createdAt,
      memberId: users.id,
      memberName: users.name,
      memberEmail: users.email,
    })
    .from(bookings)
    .innerJoin(users, eq(bookings.memberId, users.id))
    .where(
      and(eq(bookings.classId, classId), eq(bookings.status, "CONFIRMED")),
    )
    .orderBy(asc(bookings.createdAt));

  return rows.map((row) => ({
    bookingId: row.bookingId,
    status: row.status,
    bookedAt: row.bookedAt,
    member: {
      id: row.memberId,
      name: row.memberName,
      email: row.memberEmail,
    },
  }));
}
