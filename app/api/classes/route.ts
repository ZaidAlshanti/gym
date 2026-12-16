import { NextResponse } from "next/server";
import { verifyCsrf } from "@/lib/auth/csrf";
import { requireAuthenticatedUser } from "@/lib/auth/rbac";
import { handleApiError, parseJsonBody } from "@/lib/http";
import { createGymClass, listGymClasses } from "@/lib/services/gym-class.service";

export async function GET(): Promise<NextResponse> {
  try {
    await requireAuthenticatedUser();
    const classes = await listGymClasses();
    return NextResponse.json({ classes }, { status: 200 });
  } catch (error) {
    return handleApiError(error);
  }
}

export async function POST(request: Request): Promise<NextResponse> {
  try {
    verifyCsrf(request);
    const actor = await requireAuthenticatedUser();
    const body = await parseJsonBody(request);
    const gymClass = await createGymClass(actor, body);
    return NextResponse.json({ gymClass }, { status: 201 });
  } catch (error) {
    return handleApiError(error);
  }
}
