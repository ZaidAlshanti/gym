import "server-only";
import { and, count, desc, eq } from "drizzle-orm";
import { db } from "@/db";
import { bookings, gymClasses, type Booking } from "@/db/schema";
import { canBookClass, type AuthenticatedUser } from "@/lib/auth/rbac";
import {
  ConflictError,
  ForbiddenError,
  NotFoundError,
  ValidationError,
} from "@/lib/errors";
import { createBookingSchema } from "@/lib/validators/booking";

export async function bookClass(
  actor: AuthenticatedUser,
  rawInput: unknown,
): Promise<Booking> {
  if (!canBookClass(actor)) {
    throw new ForbiddenError("You are not permitted to book classes");
  }

  const parsed = createBookingSchema.safeParse(rawInput);
  if (!parsed.success) {
    throw new ValidationError(
      parsed.error.issues[0]?.message ?? "Invalid booking payload",
    );
  }

  const { classId } = parsed.data;

  return db.transaction(async (tx) => {
    // Lock the class row to serialize concurrent capacity checks.
    const [gymClass] = await tx
      .select()
      .from(gymClasses)
      .where(eq(gymClasses.id, classId))
      .for("update");

    if (!gymClass) {
      throw new NotFoundError("Gym class not found");
    }

    const [existing] = await tx
      .select()
      .from(bookings)
      .where(
        and(eq(bookings.memberId, actor.id), eq(bookings.classId, classId)),
      )
      .limit(1);

    if (existing && existing.status === "CONFIRMED") {
      throw new ConflictError("You have already booked this class");
    }

    const [{ confirmedCount }] = await tx
      .select({ confirmedCount: count() })
      .from(bookings)
      .where(
        and(eq(bookings.classId, classId), eq(bookings.status, "CONFIRMED")),
      );

    if (Number(confirmedCount) >= gymClass.capacity) {
      throw new ConflictError("Class has reached maximum capacity");
    }

    if (existing && existing.status === "CANCELLED") {
      const [rebooked] = await tx
        .update(bookings)
        .set({ status: "CONFIRMED" })
        .where(eq(bookings.id, existing.id))
        .returning();
      return rebooked;
    }

    const [created] = await tx
      .insert(bookings)
      .values({
        memberId: actor.id,
        classId,
        status: "CONFIRMED",
      })
      .returning();

    return created;
  });
}

export async function getBookingById(
  actor: AuthenticatedUser,
  bookingId: string,
): Promise<Booking> {
  if (actor.role === "ADMIN") {
    const [booking] = await db
      .select()
      .from(bookings)
      .where(eq(bookings.id, bookingId))
      .limit(1);
    if (!booking) throw new NotFoundError("Booking not found");
    return booking;
  }

  if (actor.role === "TRAINER") {
    const [row] = await db
      .select({ booking: bookings })
      .from(bookings)
      .innerJoin(gymClasses, eq(bookings.classId, gymClasses.id))
      .where(
        and(eq(bookings.id, bookingId), eq(gymClasses.trainerId, actor.id)),
      )
      .limit(1);
    if (!row) throw new NotFoundError("Booking not found");
    return row.booking;
  }

  const [booking] = await db
    .select()
    .from(bookings)
    .where(and(eq(bookings.id, bookingId), eq(bookings.memberId, actor.id)))
    .limit(1);

  if (!booking) {
    throw new NotFoundError("Booking not found");
  }
  return booking;
}

export async function listBookings(actor: AuthenticatedUser): Promise<Booking[]> {
  if (actor.role === "ADMIN") {
    return db.select().from(bookings).orderBy(desc(bookings.createdAt));
  }

  if (actor.role === "TRAINER") {
    const rows = await db
      .select({ booking: bookings })
      .from(bookings)
      .innerJoin(gymClasses, eq(bookings.classId, gymClasses.id))
      .where(eq(gymClasses.trainerId, actor.id))
      .orderBy(desc(bookings.createdAt));
    return rows.map((r) => r.booking);
  }

  return db
    .select()
    .from(bookings)
    .where(eq(bookings.memberId, actor.id))
    .orderBy(desc(bookings.createdAt));
}

export async function cancelBooking(
  actor: AuthenticatedUser,
  bookingId: string,
): Promise<Booking> {
  const whereClause =
    actor.role === "ADMIN"
      ? eq(bookings.id, bookingId)
      : and(eq(bookings.id, bookingId), eq(bookings.memberId, actor.id));

  const [updated] = await db
    .update(bookings)
    .set({ status: "CANCELLED" })
    .where(whereClause)
    .returning();

  if (!updated) {
    throw new NotFoundError("Booking not found");
  }

  return updated;
}
