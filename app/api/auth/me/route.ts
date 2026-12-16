import { NextResponse } from "next/server";
import { requireAuthenticatedUser } from "@/lib/auth/rbac";
import { handleApiError } from "@/lib/http";

export async function GET(): Promise<NextResponse> {
  try {
    const user = await requireAuthenticatedUser();
    return NextResponse.json({ user }, { status: 200 });
  } catch (error) {
    return handleApiError(error);
  }
}
