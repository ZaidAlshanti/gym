import { afterAll, beforeEach, describe, expect, it } from "vitest";
import { eq } from "drizzle-orm";
import { closeDb, db } from "@/db";
import { bookings, gymClasses, memberships, users } from "@/db/schema";
import { hashPassword } from "@/lib/auth/password";
import { closeRedis } from "@/lib/redis";
import { bookClass } from "@/lib/services/booking.service";
import { createTestUser, resetTestState } from "./helpers/test-env";

describe("Database Architecture & Integrity", () => {
  beforeEach(async () => {
    await resetTestState();
  });

  afterAll(async () => {
    await closeRedis();
    await closeDb();
  });

  it("creates users and enforces case-insensitive unique email constraint", async () => {
    const hash = await hashPassword("StrongPass123!");
    const [created] = await db
      .insert(users)
      .values({
        email: "alice@example.com",
        passwordHash: hash,
        name: "Alice",
        role: "MEMBER",
      })
      .returning();

    expect(created.id).toBeDefined();
    expect(created.passwordHash).not.toBe("StrongPass123!");

    await expect(
      db.insert(users).values({
        email: "ALICE@EXAMPLE.COM",
        passwordHash: hash,
        name: "Alice Duplicate",
        role: "MEMBER",
      }),
    ).rejects.toThrow();
  });

  it("enforces membership foreign key and valid date range check constraint", async () => {
    const member = await createTestUser({ email: "member@example.com" });
    const start = new Date("2026-01-01T00:00:00Z");
    const end = new Date("2026-02-01T00:00:00Z");

    const [membership] = await db
      .insert(memberships)
      .values({
        userId: member.id,
        planName: "Pro Monthly",
        status: "ACTIVE",
        startDate: start,
        endDate: end,
      })
      .returning();

    expect(membership.userId).toBe(member.id);

    // Invalid date range: endDate <= startDate
    await expect(
      db.insert(memberships).values({
        userId: member.id,
        planName: "Invalid Plan",
        status: "ACTIVE",
        startDate: end,
        endDate: start,
      }),
    ).rejects.toThrow();
  });

  it("enforces gym_classes trainer FK, positive capacity, and valid time range", async () => {
    const trainer = await createTestUser({
      email: "trainer@example.com",
      role: "TRAINER",
    });
    const startsAt = new Date("2026-03-01T10:00:00Z");
    const endsAt = new Date("2026-03-01T11:00:00Z");

    const [gymClass] = await db
      .insert(gymClasses)
      .values({
        name: "HIIT",
        trainerId: trainer.id,
        capacity: 10,
        startsAt,
        endsAt,
      })
      .returning();

    expect(gymClass.trainerId).toBe(trainer.id);

    // Zero capacity rejected
    await expect(
      db.insert(gymClasses).values({
        name: "Bad Capacity",
        trainerId: trainer.id,
        capacity: 0,
        startsAt,
        endsAt,
      }),
    ).rejects.toThrow();

    // Invalid time range rejected
    await expect(
      db.insert(gymClasses).values({
        name: "Bad Time",
        trainerId: trainer.id,
        capacity: 5,
        startsAt: endsAt,
        endsAt: startsAt,
      }),
    ).rejects.toThrow();
  });

  it("prevents duplicate bookings for the same member and class", async () => {
    const trainer = await createTestUser({
      email: "trainer@example.com",
      role: "TRAINER",
    });
    const member = await createTestUser({ email: "member@example.com" });

    const [gymClass] = await db
      .insert(gymClasses)
      .values({
        name: "Yoga",
        trainerId: trainer.id,
        capacity: 5,
        startsAt: new Date("2026-03-02T10:00:00Z"),
        endsAt: new Date("2026-03-02T11:00:00Z"),
      })
      .returning();

    await db.insert(bookings).values({
      memberId: member.id,
      classId: gymClass.id,
      status: "CONFIRMED",
    });

    await expect(
      db.insert(bookings).values({
        memberId: member.id,
        classId: gymClass.id,
        status: "CONFIRMED",
      }),
    ).rejects.toThrow();
  });

  it("enforces class capacity under concurrent booking requests", async () => {
    const trainer = await createTestUser({
      email: "trainer@example.com",
      role: "TRAINER",
    });
    const [gymClass] = await db
      .insert(gymClasses)
      .values({
        name: "Spinning",
        trainerId: trainer.id,
        capacity: 2,
        startsAt: new Date("2026-03-03T10:00:00Z"),
        endsAt: new Date("2026-03-03T11:00:00Z"),
      })
      .returning();

    const members = await Promise.all([
      createTestUser({ email: "m1@example.com" }),
      createTestUser({ email: "m2@example.com" }),
      createTestUser({ email: "m3@example.com" }),
      createTestUser({ email: "m4@example.com" }),
      createTestUser({ email: "m5@example.com" }),
    ]);

    const results = await Promise.allSettled(
      members.map((m) => bookClass(m, { classId: gymClass.id })),
    );

    const fulfilled = results.filter((r) => r.status === "fulfilled");
    const rejected = results.filter((r) => r.status === "rejected");

    expect(fulfilled).toHaveLength(2);
    expect(rejected).toHaveLength(3);

    const dbBookings = await db
      .select()
      .from(bookings)
      .where(eq(bookings.classId, gymClass.id));
    expect(dbBookings).toHaveLength(2);
  });
});
