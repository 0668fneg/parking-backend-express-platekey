import { z } from "zod";

export const RateBlock = z.object({
  mode: z.literal("BLOCK"),
  from_min: z.number().min(0),
  to_min: z.number().min(0),
  price: z.number().nonnegative()
}).refine(
  (data) => data.to_min > data.from_min,
  {
    message: "to_min must be greater than from_min",
    path: ["to_min"]
  }
);


export const RateStep = z.object({
  mode: z.literal("STEP"),
  from_min: z.number().min(0),
  step_min: z.number().gt(0),
  price: z.number().nonnegative()
});

export const TariffSchema = z.object({
  version: z.string(),
  kind: z.enum(["CAR", "MOTORCYCLE"]),
  currency: z.literal("MOP"),
  rounding: z.enum(["UP_30MIN", "UP_6MIN", "NEAREST_30MIN"]),
  free_minutes: z.number().min(0).optional(),
  daily_cap: z.number().min(0).optional(),
  overnight: z.object({
    enabled: z.boolean(),
    start: z.string().regex(/^\d{2}:\d{2}$/),
    end: z.string().regex(/^\d{2}:\d{2}$/),
    cap: z.number().min(0)
  }).optional(),
  rates: z.array(z.union([RateBlock, RateStep])).min(1)
});

export type Tariff = z.infer<typeof TariffSchema>;
