import { z } from "zod";

export const membershipStatusSchema = z.enum([
  "ACTIVE",
  "EXPIRED",
  "CANCELLED",
  "PAUSED",
]);

export const createMembershipSchema = z
  .object({
    userId: z.string().uuid("Valid userId is required"),
    planName: z.string().trim().min(1, "Plan name is required").max(120),
    status: membershipStatusSchema.optional().default("ACTIVE"),
    startDate: z.coerce.date(),
    endDate: z.coerce.date(),
  })
  .strict()
  .refine((data) => data.endDate > data.startDate, {
    message: "endDate must be after startDate",
    path: ["endDate"],
  });

export const updateMembershipSchema = z
  .object({
    planName: z.string().trim().min(1).max(120).optional(),
    status: membershipStatusSchema.optional(),
    startDate: z.coerce.date().optional(),
    endDate: z.coerce.date().optional(),
  })
  .strict()
  .refine(
    (data) => {
      if (data.startDate && data.endDate) {
        return data.endDate > data.startDate;
      }
      return true;
    },
    {
      message: "endDate must be after startDate",
      path: ["endDate"],
    },
  );

export type CreateMembershipInput = z.infer<typeof createMembershipSchema>;
export type UpdateMembershipInput = z.infer<typeof updateMembershipSchema>;
