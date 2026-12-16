import { NextResponse } from "next/server";
import { verifyCsrf } from "@/lib/auth/csrf";
import { requireAuthenticatedUser } from "@/lib/auth/rbac";
import { handleApiError, parseJsonBody, parseUuidParam } from "@/lib/http";
import {
  createMembership,
  listMemberships,
} from "@/lib/services/membership.service";

export async function GET(request: Request): Promise<NextResponse> {
  try {
    const actor = await requireAuthenticatedUser();
    const url = new URL(request.url);
    const userIdParam = url.searchParams.get("userId");
    const requestedUserId = userIdParam
      ? parseUuidParam(userIdParam)
      : undefined;
    const memberships = await listMemberships(actor, requestedUserId);
    return NextResponse.json({ memberships }, { status: 200 });
  } catch (error) {
    return handleApiError(error);
  }
}

export async function POST(request: Request): Promise<NextResponse> {
  try {
    verifyCsrf(request);
    const actor = await requireAuthenticatedUser();
    const body = await parseJsonBody(request);
    const membership = await createMembership(actor, body);
    return NextResponse.json({ membership }, { status: 201 });
  } catch (error) {
    return handleApiError(error);
  }
}
