/** Company links: portal read (employees) and the owner/admin list editor. Rules live in the RPCs. */
import { toCompanyLinks, type CompanyLink } from "@/lib/portal/links";
import { failDb, type PeopleContext } from "../people/context";
import type { PortalContext } from "./context";

type Ctx = Pick<PortalContext, "db" | "orgId" | "ip"> | Pick<PeopleContext, "db" | "orgId" | "ip">;

async function rpc(ctx: Ctx, fn: string, args: Record<string, unknown>): Promise<unknown> {
  const { data, error } = await ctx.db.rpc(fn, args);
  if (error) failDb(error, fn);
  return data;
}

export async function getPortalLinks(ctx: PortalContext): Promise<CompanyLink[]> {
  return toCompanyLinks(await rpc(ctx, "portal_company_links", { p_org: ctx.orgId }));
}

export async function getCompanyLinks(ctx: PeopleContext): Promise<CompanyLink[]> {
  return toCompanyLinks(await rpc(ctx, "admin_company_links", { p_org: ctx.orgId }));
}

export async function saveCompanyLinks(
  ctx: PeopleContext,
  links: CompanyLink[],
): Promise<CompanyLink[]> {
  return toCompanyLinks(
    await rpc(ctx, "admin_save_company_links", {
      p_org: ctx.orgId,
      p_links: links,
      p_ip: ctx.ip,
    }),
  );
}
