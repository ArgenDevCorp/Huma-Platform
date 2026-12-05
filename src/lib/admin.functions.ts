/**
 * Administration server functions (B9). Guards run first (`requireOrgAdminRole` for
 * owner/admin, `requireModule` for the catalog); server modules load inside handlers so
 * nothing under src/server reaches the client bundle.
 */
import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { authMiddleware } from "@/lib/auth.functions";
import {
  archiveInput,
  departmentInput,
  locationInput,
  organizationSettingsPatch,
  setMemberPermissionsInput,
} from "@/lib/admin/schemas";
import { formDataValidator } from "@/lib/files/form-data";
import type { AppModule } from "@/lib/people/types";
import type { AdminCtx } from "@/server/admin/context";
import type { Session } from "@/server/auth/session";

type Service = typeof import("@/server/admin/service");

/** zod validation that answers 400 `invalid`. */
function validate<S extends z.ZodTypeAny>(schema: S) {
  return async (input: z.input<S>): Promise<z.output<S>> => {
    const parsed = schema.safeParse(input);
    if (parsed.success) return parsed.data;
    const { AdminError } = await import("@/server/admin/errors");
    throw new AdminError("invalid");
  };
}

async function withOrgAdmin<T>(
  session: Session,
  run: (s: Service, ctx: AdminCtx) => Promise<T>,
): Promise<T> {
  const [{ requireOrgAdminRole }, service] = await Promise.all([
    import("@/server/admin/context"),
    import("@/server/admin/service"),
  ]);
  return run(service, await requireOrgAdminRole(session));
}

async function withModule<T>(
  session: Session,
  modules: readonly AppModule[] | "member",
  level: "view" | "edit",
  run: (s: Service, ctx: AdminCtx) => Promise<T>,
): Promise<T> {
  const [{ requireAdminModule }, service] = await Promise.all([
    import("@/server/admin/context"),
    import("@/server/admin/service"),
  ]);
  return run(service, await requireAdminModule(session, modules, level));
}

/** Who sees the catalog: anyone who sees people. Who edits it: payroll:edit (decision 8). */
const CATALOG_VIEW = ["payroll", "records", "onboarding", "offboarding"] as const;
const CATALOG_EDIT = ["payroll"] as const;

// ---------------------------------------------------------------------------
// Members and permissions (owner/admin)
// ---------------------------------------------------------------------------

export const listOrgMembersFn = createServerFn({ method: "GET" })
  .middleware([authMiddleware])
  .handler(({ context }) => withOrgAdmin(context.session, (s, c) => s.listOrgMembers(c)));

export const setMemberPermissionsFn = createServerFn({ method: "POST" })
  .middleware([authMiddleware])
  .inputValidator(validate(setMemberPermissionsInput))
  .handler(({ data, context }) =>
    withOrgAdmin(context.session, (s, c) => s.setMemberPermissions(c, data)),
  );

// ---------------------------------------------------------------------------
// Organization settings
// ---------------------------------------------------------------------------

/** Any member: display name, logo URL, timezone, locale. Fiscal data only for owner/admin. */
export const getOrganizationSettingsFn = createServerFn({ method: "GET" })
  .middleware([authMiddleware])
  .handler(({ context }) =>
    withModule(context.session, "member", "view", (s, c) => s.getOrganizationSettings(c)),
  );

export const updateOrganizationSettingsFn = createServerFn({ method: "POST" })
  .middleware([authMiddleware])
  .inputValidator(validate(organizationSettingsPatch))
  .handler(({ data, context }) =>
    withOrgAdmin(context.session, (s, c) => s.updateOrganizationSettings(c, data)),
  );

/** FormData with the image under `file` (PNG, JPEG or WEBP, max 512 KB). */
export const uploadOrganizationLogoFn = createServerFn({ method: "POST" })
  .middleware([authMiddleware])
  .inputValidator(formDataValidator(z.object({}), "required"))
  .handler(({ data, context }) =>
    withOrgAdmin(context.session, (s, c) => s.uploadOrganizationLogo(c, data.file)),
  );

// ---------------------------------------------------------------------------
// Departments and locations
// ---------------------------------------------------------------------------

export const listCatalogFn = createServerFn({ method: "GET" })
  .middleware([authMiddleware])
  .handler(({ context }) =>
    withModule(context.session, CATALOG_VIEW, "view", (s, c) => s.listCatalog(c)),
  );

export const upsertDepartmentFn = createServerFn({ method: "POST" })
  .middleware([authMiddleware])
  .inputValidator(validate(departmentInput))
  .handler(({ data, context }) =>
    withModule(context.session, CATALOG_EDIT, "edit", (s, c) => s.upsertDepartment(c, data)),
  );

export const setDepartmentArchivedFn = createServerFn({ method: "POST" })
  .middleware([authMiddleware])
  .inputValidator(validate(archiveInput))
  .handler(({ data, context }) =>
    withModule(context.session, CATALOG_EDIT, "edit", (s, c) =>
      s.setCatalogArchived(c, "department", data),
    ),
  );

export const upsertLocationFn = createServerFn({ method: "POST" })
  .middleware([authMiddleware])
  .inputValidator(validate(locationInput))
  .handler(({ data, context }) =>
    withModule(context.session, CATALOG_EDIT, "edit", (s, c) => s.upsertLocation(c, data)),
  );

export const setLocationArchivedFn = createServerFn({ method: "POST" })
  .middleware([authMiddleware])
  .inputValidator(validate(archiveInput))
  .handler(({ data, context }) =>
    withModule(context.session, CATALOG_EDIT, "edit", (s, c) =>
      s.setCatalogArchived(c, "location", data),
    ),
  );

export type {
  AdminCatalog,
  OrgMemberRow,
  OrganizationSettings,
  FullPermissionMatrix,
  PermissionMatrix,
} from "@/lib/admin/types";
