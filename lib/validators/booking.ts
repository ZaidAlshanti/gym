import { z } from "zod";

export const createBookingSchema = z
  .object({
    classId: z.string().uuid("Valid classId is required"),
  })
  .strict();

export type CreateBookingInput = z.infer<typeof createBookingSchema>;
