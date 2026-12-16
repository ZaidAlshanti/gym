import { NextResponse } from "next/server";
import { verifyCsrf } from "@/lib/auth/csrf";
import { requireAuthenticatedUser } from "@/lib/auth/rbac";
import { handleApiError, parseJsonBody } from "@/lib/http";
import { bookClass, listBookings } from "@/lib/services/booking.service";

export async function GET(): Promise<NextResponse> {
  try {
    const actor = await requireAuthenticatedUser();
    const bookings = await listBookings(actor);
    return NextResponse.json({ bookings }, { status: 200 });
  } catch (error) {
    return handleApiError(error);
  }
}

export async function POST(request: Request): Promise<NextResponse> {
  try {
    verifyCsrf(request);
    const actor = await requireAuthenticatedUser();
    const body = await parseJsonBody(request);
    const booking = await bookClass(actor, body);
    return NextResponse.json({ booking }, { status: 201 });
  } catch (error) {
    return handleApiError(error);
  }
}
