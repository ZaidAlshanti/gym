import { NextResponse } from "next/server";
import { verifyCsrf } from "@/lib/auth/csrf";
import { handleApiError, parseJsonBody } from "@/lib/http";
import { loginUser } from "@/lib/services/auth.service";

export async function POST(request: Request): Promise<NextResponse> {
  try {
    verifyCsrf(request);
    const body = await parseJsonBody(request);
    const user = await loginUser(body);
    return NextResponse.json({ user }, { status: 200 });
  } catch (error) {
    return handleApiError(error);
  }
}
