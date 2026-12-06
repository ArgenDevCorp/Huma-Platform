/** Org mail sandbox: owner/admin read, owner-only toggle and the copy of a simulated mail. */
import type { PeopleContext } from "../../people/context";
import { EmailTemplateError, failTemplateDb } from "../templates/errors";
import {
  toEmailSandbox,
  type EmailSandbox,
  type EmailSandboxCopy,
} from "@/lib/email-sandbox/model";

export async function getEmailSandbox(ctx: PeopleContext): Promise<EmailSandbox> {
  if (ctx.role !== "owner" && ctx.role !== "admin") throw new EmailTemplateError("forbidden");
  const { data, error } = await ctx.db.rpc("get_email_sandbox", { p_org: ctx.orgId });
  if (error) failTemplateDb(error, "sandbox_get");
  return toEmailSandbox(data);
}

export async function setEmailSandbox(
  ctx: PeopleContext,
  input: EmailSandbox,
): Promise<EmailSandbox> {
  if (ctx.role !== "owner") throw new EmailTemplateError("forbidden");
  const { data, error } = await ctx.db.rpc("set_email_sandbox", {
    p_org: ctx.orgId,
    p_enabled: input.enabled,
    p_allowlist: input.allowlist,
    p_ip: ctx.ip,
  });
  if (error) failTemplateDb(error, "sandbox_set");
  return toEmailSandbox(data);
}

export async function getEmailSandboxCopy(
  ctx: PeopleContext,
  id: string,
): Promise<EmailSandboxCopy> {
  if (ctx.role !== "owner" && ctx.role !== "admin") throw new EmailTemplateError("forbidden");
  const { data, error } = await ctx.db.rpc("get_email_sandbox_copy", {
    p_org: ctx.orgId,
    p_id: id,
  });
  if (error) failTemplateDb(error, "sandbox_copy");
  const r = data as { subject?: unknown; text?: unknown } | null;
  if (!r || typeof r.text !== "string") throw new EmailTemplateError("not_found");
  return { subject: typeof r.subject === "string" ? r.subject : "", text: r.text };
}
