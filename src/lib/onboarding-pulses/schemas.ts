/** zod schemas of the onboarding pulse server functions (the RPCs re-validate everything). */
import { z } from "zod";
import { MAX_TEXT_ANSWER } from "@/lib/surveys/schemas";

export const PULSE_TOKEN = /^[A-Za-z0-9_-]{43}$/;

const offsets = z.array(z.number().int().min(1).max(180)).max(3);
const hour = z.number().int().min(0).max(23);

export const pulseSettingsPatch = z
  .object({
    enabled: z.boolean(),
    newHireOffsets: offsets,
    buddyOffsets: offsets,
    managerOffsets: offsets,
    sendHourLocal: hour,
    reminderAfterDays: z.number().int().min(0).max(7),
    windowDays: z.number().int().min(30).max(180),
    overdueEscalationDays: z.number().int().min(0).max(30),
    digestEnabled: z.boolean(),
    digestHourLocal: hour,
  })
  .partial()
  .strict()
  .refine((p) => Object.keys(p).length > 0, "empty patch");
export type PulseSettingsPatch = z.infer<typeof pulseSettingsPatch>;

export const pulseStatusInput = z.object({ employeeId: z.string().uuid().optional() });
export const pulseEmployeeInput = z.object({ employeeId: z.string().uuid() });
export const revokePulseInput = z.object({ invitationId: z.string().uuid() });

export const resolvePulseInput = z.object({ token: z.string().max(100) });
export const submitPulseInput = z.object({
  token: z.string().max(100),
  answers: z
    .record(
      z.string().regex(/^[a-z0-9_-]{1,40}$/),
      z.union([z.number().int().min(1).max(5), z.boolean(), z.string().max(MAX_TEXT_ANSWER)]),
    )
    .refine((a) => Object.keys(a).length <= 10, "too many answers"),
});
