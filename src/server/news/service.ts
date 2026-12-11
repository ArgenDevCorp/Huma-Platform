/** Company news management (owner/admin or Inicio edit; the RPCs check and audit). */
import { toCompanyPost, toCompanyPosts, type CompanyPost } from "@/lib/news/types";
import { failDb, type PeopleContext } from "../people/context";

async function rpc(
  ctx: PeopleContext,
  fn: string,
  args: Record<string, unknown>,
): Promise<unknown> {
  const { data, error } = await ctx.db.rpc(fn, args);
  if (error) failDb(error, fn);
  return data;
}

export async function listPosts(ctx: PeopleContext): Promise<CompanyPost[]> {
  return toCompanyPosts(await rpc(ctx, "list_company_posts", { p_org: ctx.orgId }));
}

export async function savePost(
  ctx: PeopleContext,
  id: string | null,
  post: { title: string; body: string; pinned?: boolean },
): Promise<CompanyPost> {
  return toCompanyPost(
    await rpc(ctx, "save_company_post", { p_org: ctx.orgId, p_id: id, p_post: post, p_ip: ctx.ip }),
  );
}

export async function setPublished(
  ctx: PeopleContext,
  id: string,
  published: boolean,
): Promise<CompanyPost> {
  return toCompanyPost(
    await rpc(ctx, "set_company_post_published", {
      p_org: ctx.orgId,
      p_id: id,
      p_published: published,
      p_ip: ctx.ip,
    }),
  );
}

export async function deletePost(ctx: PeopleContext, id: string): Promise<{ ok: true }> {
  await rpc(ctx, "delete_company_post", { p_org: ctx.orgId, p_id: id, p_ip: ctx.ip });
  return { ok: true };
}
