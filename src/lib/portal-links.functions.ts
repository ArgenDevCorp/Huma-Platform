/** Company links: portal read (portal accounts) and the owner/admin editor in Ajustes > Portal. */
import { createServerFn } from "@tanstack/react-start";
import { authMiddleware } from "@/lib/auth.functions";
import { companyLinksInput } from "@/lib/portal/links";
import type { PeopleContext } from "@/server/people/context";
import type { Session } from "@/server/auth/session";

type Service = typeof import("@/server/portal/links");

async function withOrgAdmin<T>(
  session: Session,
  run: (s: Service, ctx: PeopleContext) => Promise<T>,
) {
  const [{ requireModule, PeopleError }, service] = await Promise.all([
    import("@/server/people/context"),
    import("@/server/portal/links"),
  ]);
  const ctx = await requireModule(session, "member", "view");
  if (ctx.role !== "owner" && ctx.role !== "admin") throw new PeopleError("forbidden");
  return run(service, ctx);
}

export const getPortalLinksFn = createServerFn({ method: "GET" })
  .middleware([authMiddleware])
  .handler(async ({ context }) => {
    const [{ requirePortal }, service] = await Promise.all([
      import("@/server/portal/context"),
      import("@/server/portal/links"),
    ]);
    return service.getPortalLinks(requirePortal(context.session));
  });

export const getCompanyLinksFn = createServerFn({ method: "GET" })
  .middleware([authMiddleware])
  .handler(({ context }) => withOrgAdmin(context.session, (s, ctx) => s.getCompanyLinks(ctx)));

export const saveCompanyLinksFn = createServerFn({ method: "POST" })
  .middleware([authMiddleware])
  .validator(async (input: unknown) => {
    const parsed = companyLinksInput.safeParse(input);
    if (parsed.success) return parsed.data;
    const { PeopleError } = await import("@/server/people/context");
    throw new PeopleError("invalid");
  })
  .handler(({ data, context }) =>
    withOrgAdmin(context.session, (s, ctx) => s.saveCompanyLinks(ctx, data.links)),
  );
