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

import { closeDb } from "@/db";
import { createAndSetSession } from "@/lib/auth/session";
import { closeRedis } from "@/lib/redis";
import { GET as meRoute } from "@/app/api/auth/me/route";
import { POST as createClassRoute } from "@/app/api/classes/route";
import { GET as getClassRosterRoute } from "@/app/api/classes/[id]/roster/route";
import {
  GET as listMembershipsRoute,
  POST as createMembershipRoute,
} from "@/app/api/memberships/route";
import { POST as bookClassRoute } from "@/app/api/bookings/route";
import { GET as listBookingsRoute } from "@/app/api/bookings/route";

describe("Server-Side RBAC Permission Matrix", () => {
  beforeEach(async () => {
    cookieJar.clear();
    await resetTestState();
  });

  afterAll(async () => {
    await closeRedis();
    await closeDb();
  });

  it("rejects unauthenticated requests with 401", async () => {
    const res = await meRoute();
    expect(res.status).toBe(401);

    const bookingRes = await listBookingsRoute();
    expect(bookingRes.status).toBe(401);
  });

  it("enforces ADMIN permissions across memberships, classes, rosters, and bookings", async () => {
    const admin = await createTestUser({
      email: "admin@example.com",
      role: "ADMIN",
    });
    const trainer = await createTestUser({
      email: "trainer@example.com",
      role: "TRAINER",
    });
    const member = await createTestUser({
      email: "member@example.com",
      role: "MEMBER",
    });

    await createAndSetSession(admin.id, admin.role);

    // Admin can create membership for member
    const membershipRes = await createMembershipRoute(
      new Request("http://localhost:3000/api/memberships", {
        method: "POST",
        headers: {
          "content-type": "application/json",
          origin: "http://localhost:3000",
          host: "localhost:3000",
        },
        body: JSON.stringify({
          userId: member.id,
          planName: "Annual Gold",
          startDate: "2026-01-01T00:00:00Z",
          endDate: "2027-01-01T00:00:00Z",
        }),
      }),
    );
    expect(membershipRes.status).toBe(201);

    // Admin can create gym class assigned to trainer
    const classRes = await createClassRoute(
      new Request("http://localhost:3000/api/classes", {
        method: "POST",
        headers: {
          "content-type": "application/json",
          origin: "http://localhost:3000",
          host: "localhost:3000",
        },
        body: JSON.stringify({
          name: "Strength 101",
          trainerId: trainer.id,
          capacity: 15,
          startsAt: "2026-04-01T09:00:00Z",
          endsAt: "2026-04-01T10:00:00Z",
        }),
      }),
    );
    expect(classRes.status).toBe(201);
    const { gymClass } = await classRes.json();

    // Admin can view class roster
    const rosterRes = await getClassRosterRoute(
      new Request(`http://localhost:3000/api/classes/${gymClass.id}/roster`),
      { params: Promise.resolve({ id: gymClass.id }) },
    );
    expect(rosterRes.status).toBe(200);
  });

  it("enforces TRAINER permissions (can create/view own classes, denied membership management)", async () => {
    const trainer = await createTestUser({
      email: "trainer@example.com",
      role: "TRAINER",
    });
    const member = await createTestUser({
      email: "member@example.com",
      role: "MEMBER",
    });

    await createAndSetSession(trainer.id, trainer.role);

    // Trainer cannot manage memberships (403)
    const createMemRes = await createMembershipRoute(
      new Request("http://localhost:3000/api/memberships", {
        method: "POST",
        headers: {
          "content-type": "application/json",
          origin: "http://localhost:3000",
          host: "localhost:3000",
        },
        body: JSON.stringify({
          userId: member.id,
          planName: "Unauthorized",
          startDate: "2026-01-01T00:00:00Z",
          endDate: "2026-02-01T00:00:00Z",
        }),
      }),
    );
    expect(createMemRes.status).toBe(403);

    const listMemRes = await listMembershipsRoute(
      new Request("http://localhost:3000/api/memberships"),
    );
    expect(listMemRes.status).toBe(403);

    // Trainer can create their own class
    const classRes = await createClassRoute(
      new Request("http://localhost:3000/api/classes", {
        method: "POST",
        headers: {
          "content-type": "application/json",
          origin: "http://localhost:3000",
          host: "localhost:3000",
        },
        body: JSON.stringify({
          name: "Boxing",
          capacity: 10,
          startsAt: "2026-04-02T14:00:00Z",
          endsAt: "2026-04-02T15:00:00Z",
        }),
      }),
    );
    expect(classRes.status).toBe(201);
  });

  it("enforces MEMBER permissions (can book classes, denied class creation and rosters)", async () => {
    const trainer = await createTestUser({
      email: "trainer@example.com",
      role: "TRAINER",
    });
    const member = await createTestUser({
      email: "member@example.com",
      role: "MEMBER",
    });

    // Trainer creates a class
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
          name: "Pilates",
          capacity: 8,
          startsAt: "2026-04-03T10:00:00Z",
          endsAt: "2026-04-03T11:00:00Z",
        }),
      }),
    );
    const { gymClass } = await classRes.json();

    // Switch session to Member
    cookieJar.clear();
    await createAndSetSession(member.id, member.role);

    // Member cannot create classes (403)
    const createRes = await createClassRoute(
      new Request("http://localhost:3000/api/classes", {
        method: "POST",
        headers: {
          "content-type": "application/json",
          origin: "http://localhost:3000",
          host: "localhost:3000",
        },
        body: JSON.stringify({
          name: "Member Hack Class",
          capacity: 5,
          startsAt: "2026-04-04T10:00:00Z",
          endsAt: "2026-04-04T11:00:00Z",
        }),
      }),
    );
    expect(createRes.status).toBe(403);

    // Member cannot view class roster (403)
    const rosterRes = await getClassRosterRoute(
      new Request(`http://localhost:3000/api/classes/${gymClass.id}/roster`),
      { params: Promise.resolve({ id: gymClass.id }) },
    );
    expect(rosterRes.status).toBe(403);

    // Member CAN book class (201)
    const bookRes = await bookClassRoute(
      new Request("http://localhost:3000/api/bookings", {
        method: "POST",
        headers: {
          "content-type": "application/json",
          origin: "http://localhost:3000",
          host: "localhost:3000",
        },
        body: JSON.stringify({ classId: gymClass.id }),
      }),
    );
    expect(bookRes.status).toBe(201);
  });
});
