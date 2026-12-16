import { afterAll, beforeEach, describe, expect, it, vi } from "vitest";
import {
  createMockCookieJar,
  createTestUser,
  resetTestState,
} from "./helpers/test-env";

const cookieJar = createMockCookieJar();

vi.mock("next/headers", () => ({
  cookies: async () => cookieJar,
}));

import { closeDb, db } from "@/db";
import { bookings, gymClasses, memberships } from "@/db/schema";
import { createAndSetSession } from "@/lib/auth/session";
import { closeRedis, redis, userProfileCacheKey } from "@/lib/redis";
import { POST as registerRoute } from "@/app/api/auth/register/route";
import { GET as getUserRoute } from "@/app/api/users/[id]/route";
import { GET as getMembershipRoute } from "@/app/api/memberships/[id]/route";
import {
  DELETE as deleteBookingRoute,
  GET as getBookingRoute,
} from "@/app/api/bookings/[id]/route";
import { POST as createBookingRoute } from "@/app/api/bookings/route";
import { POST as createClassRoute } from "@/app/api/classes/route";
import { PATCH as updateClassRoute } from "@/app/api/classes/[id]/route";
import { GET as getClassRosterRoute } from "@/app/api/classes/[id]/roster/route";

describe("Strict IDOR Prevention & Mass Assignment Protection", () => {
  beforeEach(async () => {
    cookieJar.clear();
    await resetTestState();
  });

  afterAll(async () => {
    await closeRedis();
    await closeDb();
  });

  it("prevents Member A from accessing Member B's profile, memberships, and bookings, and prevents cross-user cache leakage", async () => {
    const memberA = await createTestUser({ email: "membera@example.com" });
    const memberB = await createTestUser({ email: "memberb@example.com" });
    const trainer = await createTestUser({
      email: "trainer@example.com",
      role: "TRAINER",
    });

    const [membershipB] = await db
      .insert(memberships)
      .values({
        userId: memberB.id,
        planName: "B Private Plan",
        status: "ACTIVE",
        startDate: new Date("2026-01-01T00:00:00Z"),
        endDate: new Date("2026-12-31T00:00:00Z"),
      })
      .returning();

    const [gymClass] = await db
      .insert(gymClasses)
      .values({
        name: "Kettlebell",
        trainerId: trainer.id,
        capacity: 10,
        startsAt: new Date("2026-05-01T10:00:00Z"),
        endsAt: new Date("2026-05-01T11:00:00Z"),
      })
      .returning();

    const [bookingB] = await db
      .insert(bookings)
      .values({
        memberId: memberB.id,
        classId: gymClass.id,
        status: "CONFIRMED",
      })
      .returning();

    // Populate Member B's Redis profile cache first
    await createAndSetSession(memberB.id, memberB.role);
    const ownProfileB = await getUserRoute(
      new Request(`http://localhost:3000/api/users/${memberB.id}`),
      { params: Promise.resolve({ id: memberB.id }) },
    );
    expect(ownProfileB.status).toBe(200);
    expect(await redis.get(userProfileCacheKey(memberB.id))).not.toBeNull();

    // Now authenticate as Member A
    cookieJar.clear();
    await createAndSetSession(memberA.id, memberA.role);

    // 1. Member A cannot access Member B's profile (even when cached in Redis)
    const profileRes = await getUserRoute(
      new Request(`http://localhost:3000/api/users/${memberB.id}`),
      { params: Promise.resolve({ id: memberB.id }) },
    );
    expect(profileRes.status).toBe(404);

    // 2. Member A cannot access Member B's membership
    const membershipRes = await getMembershipRoute(
      new Request(`http://localhost:3000/api/memberships/${membershipB.id}`),
      { params: Promise.resolve({ id: membershipB.id }) },
    );
    expect(membershipRes.status).toBe(404);

    // 3. Member A cannot view Member B's booking
    const getBookingRes = await getBookingRoute(
      new Request(`http://localhost:3000/api/bookings/${bookingB.id}`),
      { params: Promise.resolve({ id: bookingB.id }) },
    );
    expect(getBookingRes.status).toBe(404);

    // 4. Member A cannot cancel/modify Member B's booking
    const delBookingRes = await deleteBookingRoute(
      new Request(`http://localhost:3000/api/bookings/${bookingB.id}`, {
        method: "DELETE",
        headers: {
          origin: "http://localhost:3000",
          host: "localhost:3000",
        },
      }),
      { params: Promise.resolve({ id: bookingB.id }) },
    );
    expect(delBookingRes.status).toBe(404);
  });

  it("prevents Trainer A from managing or viewing rosters for Trainer B's classes", async () => {
    const trainerA = await createTestUser({
      email: "trainera@example.com",
      role: "TRAINER",
    });
    const trainerB = await createTestUser({
      email: "trainerb@example.com",
      role: "TRAINER",
    });

    const [classB] = await db
      .insert(gymClasses)
      .values({
        name: "Trainer B Private Class",
        trainerId: trainerB.id,
        capacity: 12,
        startsAt: new Date("2026-05-02T10:00:00Z"),
        endsAt: new Date("2026-05-02T11:00:00Z"),
      })
      .returning();

    await createAndSetSession(trainerA.id, trainerA.role);

    const updateRes = await updateClassRoute(
      new Request(`http://localhost:3000/api/classes/${classB.id}`, {
        method: "PATCH",
        headers: {
          "content-type": "application/json",
          origin: "http://localhost:3000",
          host: "localhost:3000",
        },
        body: JSON.stringify({ name: "Hijacked Class" }),
      }),
      { params: Promise.resolve({ id: classB.id }) },
    );
    expect(updateRes.status).toBe(404);

    const rosterRes = await getClassRosterRoute(
      new Request(`http://localhost:3000/api/classes/${classB.id}/roster`),
      { params: Promise.resolve({ id: classB.id }) },
    );
    expect(rosterRes.status).toBe(404);
  });

  it("rejects client payloads attempting role escalation or ownership tampering", async () => {
    // 1. Registration with role: "ADMIN" is rejected
    const regRes = await registerRoute(
      new Request("http://localhost:3000/api/auth/register", {
        method: "POST",
        headers: {
          "content-type": "application/json",
          origin: "http://localhost:3000",
          host: "localhost:3000",
        },
        body: JSON.stringify({
          email: "hacker@example.com",
          password: "Password123!",
          name: "Hacker",
          role: "ADMIN",
        }),
      }),
    );
    expect(regRes.status).toBe(400);

    // 2. Booking with spoofed memberId is rejected
    const memberA = await createTestUser({ email: "a@example.com" });
    const memberB = await createTestUser({ email: "b@example.com" });
    const trainer = await createTestUser({
      email: "t@example.com",
      role: "TRAINER",
    });

    const [gymClass] = await db
      .insert(gymClasses)
      .values({
        name: "Core",
        trainerId: trainer.id,
        capacity: 10,
        startsAt: new Date("2026-05-03T10:00:00Z"),
        endsAt: new Date("2026-05-03T11:00:00Z"),
      })
      .returning();

    await createAndSetSession(memberA.id, memberA.role);
    const bookRes = await createBookingRoute(
      new Request("http://localhost:3000/api/bookings", {
        method: "POST",
        headers: {
          "content-type": "application/json",
          origin: "http://localhost:3000",
          host: "localhost:3000",
        },
        body: JSON.stringify({
          classId: gymClass.id,
          memberId: memberB.id,
        }),
      }),
    );
    expect(bookRes.status).toBe(400);

    // 3. Trainer attempting to create a class assigned to another trainer is rejected
    const trainer2 = await createTestUser({
      email: "t2@example.com",
      role: "TRAINER",
    });
    cookieJar.clear();
    await createAndSetSession(trainer.id, trainer.role);
    const classRes = await createClassRoute(
      new Request("http://localhost:3000/api/classes", {
        method: "POST",
        headers: {
          "content-type": "application/json",
          origin: "http://localhost:3000",
          host: "localhost:3000",
        },
        body: JSON.stringify({
          name: "Spoofed Trainer Class",
          trainerId: trainer2.id,
          capacity: 10,
          startsAt: "2026-05-04T10:00:00Z",
          endsAt: "2026-05-04T11:00:00Z",
        }),
      }),
    );
    expect(classRes.status).toBe(403);
  });
});
