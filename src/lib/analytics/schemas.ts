import { z } from "zod";

const isoDate = z
  .string()
  .regex(/^\d{4}-\d{2}-\d{2}$/)
  .refine((v) => !Number.isNaN(Date.parse(v)) && v >= "1900-01-01" && v <= "2999-12-31");

/** Period and area of the analytics page (`area` is "all" or a department name). */
export const analyticsPeopleInput = z.object({
  from: isoDate,
  to: isoDate,
  area: z.string().trim().min(1).max(200).default("all"),
});
export type AnalyticsPeopleInput = z.input<typeof analyticsPeopleInput>;
