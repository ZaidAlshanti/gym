import { NextResponse } from "next/server";
import { verifyCsrf } from "@/lib/auth/csrf";
import { handleApiError } from "@/lib/http";
import { logoutUser } from "@/lib/services/auth.service";

export async function POST(request: Request): Promise<NextResponse> {
  try {
    verifyCsrf(request);
    await logoutUser();
    return NextResponse.json({ success: true }, { status: 200 });
  } catch (error) {
    return handleApiError(error);
  }
}
