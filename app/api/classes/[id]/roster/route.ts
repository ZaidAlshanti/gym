import { NextResponse } from "next/server";
import { requireAuthenticatedUser } from "@/lib/auth/rbac";
import { handleApiError, parseUuidParam } from "@/lib/http";
import { getClassRoster } from "@/lib/services/gym-class.service";

export async function GET(
  _request: Request,
  context: { params: Promise<{ id: string }> },
): Promise<NextResponse> {
  try {
    const actor = await requireAuthenticatedUser();
    const { id } = await context.params;
    const classId = parseUuidParam(id);
    const roster = await getClassRoster(actor, classId);
    return NextResponse.json({ roster }, { status: 200 });
  } catch (error) {
    return handleApiError(error);
  }
}
