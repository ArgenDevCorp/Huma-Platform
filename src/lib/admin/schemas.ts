/** Zod inputs of the admin server functions (shared by server validation and client types). */
import { z } from "zod";
import { ACCESS_LEVELS, MATRIX_MODULES, ORG_LOCALES, type PermissionMatrix } from "./types";

export const uuid = z.string().uuid();

const level = z.enum(ACCESS_LEVELS);

/** Partial matrix; any other key (including `admin` / `settings`) is rejected. */
export const permissionMatrix: z.ZodType<PermissionMatrix> = z
  .object(Object.fromEntries(MATRIX_MODULES.map((m) => [m, level.optional()])))
  .strict();

export const setMemberPermissionsInput = z.object({
  membershipId: uuid,
  permissions: permissionMatrix,
});

/** Empty strings clear the column (null); an omitted key is left untouched. */
const clean = (normalize: (s: string) => string) => (v: unknown) => {
  if (typeof v !== "string") return v;
  const s = normalize(v.trim());
  return s === "" ? null : s;
};
/** CUIT/CUIL check digit (weights 5432765432; 11 → 0, 10 is never valid). */
export function validCuit(value: string): boolean {
  if (!/^\d{11}$/.test(value)) return false;
  const weights = [5, 4, 3, 2, 7, 6, 5, 4, 3, 2];
  const sum = weights.reduce((acc, w, i) => acc + w * Number(value[i]), 0);
  const check = 11 - (sum % 11);
  const digit = check === 11 ? 0 : check;
  return digit !== 10 && digit === Number(value[10]);
}

const nullable = <T extends z.ZodTypeAny>(s: T) => z.union([s, z.null()]).optional();

export const organizationSettingsPatch = z
  .object({
    displayName: z.preprocess(
      clean((s) => s),
      nullable(z.string().min(1).max(80)),
    ),
    legalName: z.preprocess(
      clean((s) => s),
      nullable(z.string().min(1).max(150)),
    ),
    taxId: z.preprocess(
      clean((s) => s.replace(/[\s.-]/g, "")),
      nullable(z.string().refine(validCuit, "invalid CUIT")),
    ),
    countryCode: z.preprocess(
      clean((s) => s.toUpperCase()),
      nullable(z.string().regex(/^[A-Z]{2}$/)),
    ),
    timezone: z.string().trim().min(1).max(64).optional(),
    defaultLocale: z.enum(ORG_LOCALES).optional(),
    replyToEmail: z.preprocess(
      clean((s) => s.toLowerCase()),
      nullable(
        z
          .string()
          .max(255)
          .regex(/^[^@\s]+@[^@\s]+\.[^@\s]+$/),
      ),
    ),
  })
  .strict()
  .refine((p) => Object.values(p).some((v) => v !== undefined), "empty patch");
export type OrganizationSettingsPatch = z.infer<typeof organizationSettingsPatch>;

export const departmentInput = z.object({
  id: uuid.nullable().optional(),
  name: z.string().trim().min(1).max(80),
});

export const locationInput = z.object({
  id: uuid.nullable().optional(),
  country: z.string().trim().min(1).max(80),
  city: z.string().trim().min(1).max(80),
});

export const archiveInput = z.object({ id: uuid, archived: z.boolean() });

/** Logo limits (B9, decision 7), mirrored by the `org-branding` bucket. */
export const MAX_LOGO_BYTES = 512 * 1024;
export const LOGO_FILE_TYPES = ["png", "jpeg", "webp"] as const;
