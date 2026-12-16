import { NextResponse } from "next/server";
import { verifyCsrf } from "@/lib/auth/csrf";
import { requireAuthenticatedUser } from "@/lib/auth/rbac";
import { handleApiError, parseUuidParam } from "@/lib/http";
import { cancelBooking, getBookingById } from "@/lib/services/booking.service";

export async function GET(
  _request: Request,
  context: { params: Promise<{ id: string }> },
): Promise<NextResponse> {
  try {
    const actor = await requireAuthenticatedUser();
    const { id } = await context.params;
    const bookingId = parseUuidParam(id);
    const booking = await getBookingById(actor, bookingId);
    return NextResponse.json({ booking }, { status: 200 });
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
    const bookingId = parseUuidParam(id);
    const booking = await cancelBooking(actor, bookingId);
    return NextResponse.json({ booking }, { status: 200 });
  } catch (error) {
    return handleApiError(error);
  }
}
