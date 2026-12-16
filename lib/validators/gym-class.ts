import { z } from "zod";

export const createGymClassSchema = z
  .object({
    name: z.string().trim().min(1, "Class name is required").max(160),
    description: z.string().trim().max(2000).nullable().optional(),
    trainerId: z.string().uuid("Valid trainerId is required").optional(),
    capacity: z.number().int().positive("Capacity must be greater than 0"),
    startsAt: z.coerce.date(),
    endsAt: z.coerce.date(),
  })
  .strict()
  .refine((data) => data.endsAt > data.startsAt, {
    message: "endsAt must be after startsAt",
    path: ["endsAt"],
  });

export const updateGymClassSchema = z
  .object({
    name: z.string().trim().min(1).max(160).optional(),
    description: z.string().trim().max(2000).nullable().optional(),
    trainerId: z.string().uuid().optional(),
    capacity: z.number().int().positive().optional(),
    startsAt: z.coerce.date().optional(),
    endsAt: z.coerce.date().optional(),
  })
  .strict()
  .refine(
    (data) => {
      if (data.startsAt && data.endsAt) {
        return data.endsAt > data.startsAt;
      }
      return true;
    },
    {
      message: "endsAt must be after startsAt",
      path: ["endsAt"],
    },
  );

export type CreateGymClassInput = z.infer<typeof createGymClassSchema>;
export type UpdateGymClassInput = z.infer<typeof updateGymClassSchema>;
