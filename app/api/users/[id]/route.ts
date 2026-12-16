import { NextResponse } from "next/server";
import { verifyCsrf } from "@/lib/auth/csrf";
import { requireAuthenticatedUser } from "@/lib/auth/rbac";
import { handleApiError, parseUuidParam } from "@/lib/http";
import { deactivateUser, getUserProfile } from "@/lib/services/user.service";

export async function GET(
  _request: Request,
  context: { params: Promise<{ id: string }> },
): Promise<NextResponse> {
  try {
    const actor = await requireAuthenticatedUser();
    const { id } = await context.params;
    const targetId = parseUuidParam(id);
    const user = await getUserProfile(actor, targetId);
    return NextResponse.json({ user }, { status: 200 });
  } catch (error) {
    return handleApiError(error);
  }
}

export async function DELETE(
  request: Request,
  context: { params: Promise<{ id: string }> },
): Promise<NextResponse> {
  try {
    verifyCsrf(request);
    const actor = await requireAuthenticatedUser();
    const { id } = await context.params;
    const targetId = parseUuidParam(id);
    const user = await deactivateUser(actor, targetId);
    return NextResponse.json({ user }, { status: 200 });
  } catch (error) {
    return handleApiError(error);
  }
}
