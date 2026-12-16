import { afterAll, beforeEach, describe, expect, it, vi } from "vitest";
import { createMockCookieJar, resetTestState } from "./helpers/test-env";

const cookieJar = createMockCookieJar();

vi.mock("next/headers", () => ({
  cookies: async () => cookieJar,
}));

import { closeDb } from "@/db";
import { verifyCsrf } from "@/lib/auth/csrf";
import {
  createSessionRecord,
  getSessionCookieOptions,
  getSessionFromToken,
  SESSION_COOKIE_NAME,
} from "@/lib/auth/session";
import { getCurrentUser } from "@/lib/auth/rbac";
import { closeRedis, redis, sessionRedisKey } from "@/lib/redis";
import { loginUser, logoutUser, registerUser } from "@/lib/services/auth.service";
import { hashSessionToken } from "@/lib/auth/session";
import { POST as registerRoute } from "@/app/api/auth/register/route";
import { POST as loginRoute } from "@/app/api/auth/login/route";
import { POST as logoutRoute } from "@/app/api/auth/logout/route";

describe("Authentication, Sessions, Cookies & CSRF", () => {
  beforeEach(async () => {
    cookieJar.clear();
    await resetTestState();
  });

  afterAll(async () => {
    await closeRedis();
    await closeDb();
  });

  it("registers a new user with normalized email, MEMBER role, and sets HTTPOnly session cookie", async () => {
    const req = new Request("http://localhost:3000/api/auth/register", {
      method: "POST",
      headers: {
        "content-type": "application/json",
        origin: "http://localhost:3000",
        host: "localhost:3000",
      },
      body: JSON.stringify({
        email: "  NewUser@Example.COM ",
        password: "SuperSecretPassword123",
        name: "New User",
      }),
    });

    const res = await registerRoute(req);
    expect(res.status).toBe(201);
    const body = await res.json();
    expect(body.user.email).toBe("newuser@example.com");
    expect(body.user.role).toBe("MEMBER");
    expect(body.user.passwordHash).toBeUndefined();

    const sessionCookie = cookieJar.get(SESSION_COOKIE_NAME);
    expect(sessionCookie?.value).toBeTruthy();

    const setCookieEntry = cookieJar.setHistory.find(
      (c) => c.name === SESSION_COOKIE_NAME,
    );
    expect(setCookieEntry?.options).toMatchObject({
      httpOnly: true,
      sameSite: "lax",
      path: "/",
    });
  });

  it("rejects duplicate email registration (case-insensitive)", async () => {
    await registerUser({
      email: "dup@example.com",
      password: "Password123!",
      name: "First",
    });

    await expect(
      registerUser({
        email: "DUP@example.com",
        password: "Password123!",
        name: "Second",
      }),
    ).rejects.toThrow("An account with this email already exists");
  });

  it("logs in with valid credentials, rotates session, and rejects invalid credentials generically", async () => {
    await registerUser({
      email: "login@example.com",
      password: "CorrectPassword123",
      name: "Login User",
    });
    const firstToken = cookieJar.get(SESSION_COOKIE_NAME)?.value;
    expect(firstToken).toBeTruthy();

    const res = await loginRoute(
      new Request("http://localhost:3000/api/auth/login", {
        method: "POST",
        headers: {
          "content-type": "application/json",
          origin: "http://localhost:3000",
          host: "localhost:3000",
        },
        body: JSON.stringify({
          email: "LOGIN@example.com",
          password: "CorrectPassword123",
        }),
      }),
    );
    expect(res.status).toBe(200);
    const rotatedToken = cookieJar.get(SESSION_COOKIE_NAME)?.value;
    expect(rotatedToken).toBeTruthy();
    expect(rotatedToken).not.toBe(firstToken);

    // Old session should be revoked in Redis
    expect(await getSessionFromToken(firstToken)).toBeNull();

    // Invalid password returns generic error
    await expect(
      loginUser({ email: "login@example.com", password: "WrongPassword" }),
    ).rejects.toThrow("Invalid email or password");

    // Non-existent email returns identical generic error
    await expect(
      loginUser({ email: "nobody@example.com", password: "WrongPassword" }),
    ).rejects.toThrow("Invalid email or password");
  });

  it("rejects expired sessions", async () => {
    const user = await registerUser({
      email: "expire@example.com",
      password: "Password123!",
      name: "Expire User",
    });

    const { token } = await createSessionRecord(user.id, user.role, 60);
    const key = sessionRedisKey(hashSessionToken(token));
    await redis.set(
      key,
      JSON.stringify({
        userId: user.id,
        role: user.role,
        createdAt: Date.now() - 10_000,
        expiresAt: Date.now() - 1_000,
      }),
    );

    expect(await getSessionFromToken(token)).toBeNull();
  });

  it("revokes Redis session and clears cookie on logout", async () => {
    await registerUser({
      email: "logout@example.com",
      password: "Password123!",
      name: "Logout User",
    });
    const token = cookieJar.get(SESSION_COOKIE_NAME)?.value;
    expect(token).toBeTruthy();
    expect(await getCurrentUser()).not.toBeNull();

    const res = await logoutRoute(
      new Request("http://localhost:3000/api/auth/logout", {
        method: "POST",
        headers: {
          origin: "http://localhost:3000",
          host: "localhost:3000",
        },
      }),
    );
    expect(res.status).toBe(200);
    expect(cookieJar.get(SESSION_COOKIE_NAME)).toBeUndefined();
    expect(await getSessionFromToken(token)).toBeNull();
    expect(await getCurrentUser()).toBeNull();

    await logoutUser();
  });

  it("sets Secure cookie attribute in production", () => {
    vi.stubEnv("NODE_ENV", "production");
    const opts = getSessionCookieOptions();
    expect(opts.secure).toBe(true);
    expect(opts.httpOnly).toBe(true);
    expect(opts.sameSite).toBe("lax");
    vi.unstubAllEnvs();
  });

  it("blocks cross-origin state-changing requests via CSRF protection", () => {
    const crossOriginReq = new Request("http://localhost:3000/api/bookings", {
      method: "POST",
      headers: {
        origin: "https://evil.example.com",
        host: "localhost:3000",
      },
    });
    expect(() => verifyCsrf(crossOriginReq)).toThrow(
      "Cross-origin request rejected",
    );

    const crossSiteFetchReq = new Request("http://localhost:3000/api/bookings", {
      method: "POST",
      headers: {
        "sec-fetch-site": "cross-site",
        host: "localhost:3000",
      },
    });
    expect(() => verifyCsrf(crossSiteFetchReq)).toThrow(
      "Cross-site request rejected",
    );
  });
});
