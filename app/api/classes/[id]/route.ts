import { NextResponse } from "next/server";
import { verifyCsrf } from "@/lib/auth/csrf";
import { requireAuthenticatedUser } from "@/lib/auth/rbac";
import { handleApiError, parseJsonBody, parseUuidParam } from "@/lib/http";
import {
  deleteGymClass,
  updateGymClass,
} from "@/lib/services/gym-class.service";

export async function PATCH(
  request: Request,
  context: { params: Promise<{ id: string }> },
): Promise<NextResponse> {
  try {
    verifyCsrf(request);
    const actor = await requireAuthenticatedUser();
    const { id } = await context.params;
    const classId = parseUuidParam(id);
    const body = await parseJsonBody(request);
    const gymClass = await updateGymClass(actor, classId, body);
    return NextResponse.json({ gymClass }, { status: 200 });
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
    const classId = parseUuidParam(id);
    await deleteGymClass(actor, classId);
    return NextResponse.json({ success: true }, { status: 200 });
  } catch (error) {
    return handleApiError(error);
  }
}
