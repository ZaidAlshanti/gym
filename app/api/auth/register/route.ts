import { NextResponse } from "next/server";
import { verifyCsrf } from "@/lib/auth/csrf";
import { handleApiError, parseJsonBody } from "@/lib/http";
import { registerUser } from "@/lib/services/auth.service";

export async function POST(request: Request): Promise<NextResponse> {
  try {
    verifyCsrf(request);
    const body = await parseJsonBody(request);
    const user = await registerUser(body);
    return NextResponse.json({ user }, { status: 201 });
  } catch (error) {
    return handleApiError(error);
  }
}
