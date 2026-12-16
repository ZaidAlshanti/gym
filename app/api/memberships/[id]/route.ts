import { NextResponse } from "next/server";
import { verifyCsrf } from "@/lib/auth/csrf";
import { requireAuthenticatedUser } from "@/lib/auth/rbac";
import { handleApiError, parseJsonBody, parseUuidParam } from "@/lib/http";
import {
  getMembershipById,
  updateMembership,
} from "@/lib/services/membership.service";

export async function GET(
  _request: Request,
  context: { params: Promise<{ id: string }> },
): Promise<NextResponse> {
  try {
    const actor = await requireAuthenticatedUser();
    const { id } = await context.params;
    const membershipId = parseUuidParam(id);
    const membership = await getMembershipById(actor, membershipId);
    return NextResponse.json({ membership }, { status: 200 });
  } catch (error) {
    return handleApiError(error);
  }
}

export async function PATCH(
  request: Request,
  context: { params: Promise<{ id: string }> },
): Promise<NextResponse> {
  try {
    verifyCsrf(request);
    const actor = await requireAuthenticatedUser();
    const { id } = await context.params;
    const membershipId = parseUuidParam(id);
    const body = await parseJsonBody(request);
    const membership = await updateMembership(actor, membershipId, body);
    return NextResponse.json({ membership }, { status: 200 });
  } catch (error) {
    return handleApiError(error);
  }
}
