/**
 * Document templates and company blocks (B16 T5): reads through RLS with the user's client and
 * writes through the security-definer RPCs of `20270103000100_doc_templates.sql`. Bodies are
 * rebuilt from the sanitizer allowlist before they reach the database; the database recomputes
 * `uses_sensitive` and validates variables on every save and publish.
 */
import { sanitizeTemplateHtml, htmlToText } from "@/lib/email-templates/rich-text";
import type { DocCategorySlug } from "@/lib/doc-categories";
import {
  DEFAULT_PAGE_SETTINGS,
  type CustomField,
  type DocContent,
  type DocDraft,
  type DocLocale,
  type DocTemplateDetail,
  type DocTemplateRow,
  type DocVersion,
  type DocVersionSummary,
  type GeneratedDocumentRow,
  type GenerationJob,
  type PageSettings,
  type TemplateBlockKind,
  type TemplateBlockRow,
} from "@/lib/doc-templates/types";
import type { PeopleContext } from "../people/context";
import { normalizeDocText, unsupportedChars } from "../pdf/winansi";
import { DOC_TEMPLATE_CATALOG, catalogEntry } from "./catalog";
import { DocTemplateError, failDoc } from "./errors";

type Raw = Record<string, unknown>;

const TEMPLATE_COLUMNS =
  "id, source_key, name, description, category, default_locale, current_version_id, archived_at, updated_at";
const VERSION_COLUMNS =
  "id, template_id, version_no, revision, settings, custom_fields, uses_sensitive, published_at, published_by";
const CONTENT_COLUMNS = "version_id, locale, title, body";
const BLOCK_COLUMNS = "id, key, kind, name, body, archived_at, updated_at";

const s = (v: unknown) => (v === null || v === undefined ? null : String(v));

/** A stored body, sanitized again and NFC-normalized (decision 16). */
export function cleanBody(body: string): string {
  return sanitizeTemplateHtml(normalizeDocText(body));
}

function cleanContents(contents: readonly DocContent[]): DocContent[] {
  return contents.map((c) => ({
    locale: c.locale,
    title: normalizeDocText(c.title).trim(),
    body: cleanBody(c.body),
  }));
}

function toVersion(v: Raw, contents: Raw[]): DocVersion {
  return {
    id: String(v.id),
    versionNo: (v.version_no as number | null) ?? null,
    revision: Number(v.revision ?? 1),
    settings: { ...DEFAULT_PAGE_SETTINGS, ...((v.settings as Partial<PageSettings>) ?? {}) },
    customFields: (v.custom_fields as CustomField[]) ?? [],
    usesSensitive: Boolean(v.uses_sensitive),
    publishedAt: s(v.published_at),
    contents: contents
      .filter((c) => c.version_id === v.id)
      .map((c) => ({
        locale: c.locale as DocLocale,
        title: String(c.title ?? ""),
        body: String(c.body ?? ""),
      }))
      .sort((a, b) => a.locale.localeCompare(b.locale)),
  };
}

async function rows<T = Raw>(
  q: PromiseLike<{ data: unknown; error: { code?: string; message?: string } | null }>,
  where: string,
): Promise<T[]> {
  const { data, error } = await q;
  if (error) failDoc(error, where);
  return (data as T[] | null) ?? [];
}

// ---------------------------------------------------------------------------
// Reads
// ---------------------------------------------------------------------------

export type DocTemplateList = {
  templates: DocTemplateRow[];
  /** HUMA models not adopted yet (decision 8). */
  catalog: { key: string; name: string; description: string; category: DocCategorySlug }[];
};

export async function listDocTemplates(
  ctx: PeopleContext,
  locale: DocLocale = "es",
): Promise<DocTemplateList> {
  const templates = await rows(
    ctx.db
      .from("document_templates")
      .select(TEMPLATE_COLUMNS)
      .eq("organization_id", ctx.orgId)
      .order("name")
      .limit(500),
    "document_templates",
  );
  const ids = templates.map((t) => String(t.id));
  const [versions, contents, generated] = await Promise.all([
    ids.length
      ? rows(
          ctx.db
            .from("document_template_versions")
            .select("id, template_id, version_no, uses_sensitive, published_at")
            .eq("organization_id", ctx.orgId)
            .in("template_id", ids),
          "document_template_versions",
        )
      : Promise.resolve([] as Raw[]),
    ids.length
      ? rows(
          ctx.db
            .from("document_template_contents")
            .select("version_id, locale")
            .eq("organization_id", ctx.orgId),
          "document_template_contents",
        )
      : Promise.resolve([] as Raw[]),
    ids.length
      ? rows(
          ctx.db
            .from("generated_documents")
            .select("template_id")
            .eq("organization_id", ctx.orgId)
            .limit(10000),
          "generated_documents",
        )
      : Promise.resolve([] as Raw[]),
  ]);
  const counts = new Map<string, number>();
  for (const g of generated) {
    const k = String(g.template_id);
    counts.set(k, (counts.get(k) ?? 0) + 1);
  }
  const adopted = new Set(templates.map((t) => s(t.source_key)).filter(Boolean));
  return {
    templates: templates.map((t): DocTemplateRow => {
      const cur = versions.find((v) => v.id === t.current_version_id);
      const hasDraft = versions.some((v) => v.template_id === t.id && !v.published_at);
      return {
        id: String(t.id),
        sourceKey: s(t.source_key),
        name: String(t.name),
        description: s(t.description),
        category: t.category as DocCategorySlug,
        defaultLocale: t.default_locale as DocLocale,
        currentVersionId: s(t.current_version_id),
        currentVersionNo: (cur?.version_no as number | undefined) ?? null,
        currentLocales: cur
          ? contents
              .filter((c) => c.version_id === cur.id)
              .map((c) => c.locale as DocLocale)
              .sort()
          : [],
        currentUsesSensitive: Boolean(cur?.uses_sensitive),
        hasDraft,
        archived: Boolean(t.archived_at),
        generatedCount: counts.get(String(t.id)) ?? 0,
        updatedAt: String(t.updated_at),
      };
    }),
    catalog: DOC_TEMPLATE_CATALOG.filter((e) => !adopted.has(e.key)).map((e) => ({
      key: e.key,
      name: e.locales[locale].name,
      description: e.locales[locale].description,
      category: e.category,
    })),
  };
}

export async function getDocTemplate(
  ctx: PeopleContext,
  templateId: string,
): Promise<DocTemplateDetail> {
  const list = await rows(
    ctx.db
      .from("document_templates")
      .select(TEMPLATE_COLUMNS)
      .eq("organization_id", ctx.orgId)
      .eq("id", templateId)
      .limit(1),
    "document_templates",
  );
  const t = list[0];
  if (!t) throw new DocTemplateError("not_found");
  const versions = await rows(
    ctx.db
      .from("document_template_versions")
      .select(VERSION_COLUMNS)
      .eq("organization_id", ctx.orgId)
      .eq("template_id", templateId)
      .order("version_no", { ascending: false, nullsFirst: true }),
    "document_template_versions",
  );
  const draftRow = versions.find((v) => !v.published_at) ?? null;
  const currentRow = versions.find((v) => v.id === t.current_version_id) ?? null;
  const contentIds = [draftRow, currentRow].filter(Boolean).map((v) => String(v!.id));
  const [contents, generated, profiles] = await Promise.all([
    contentIds.length
      ? rows(
          ctx.db
            .from("document_template_contents")
            .select(CONTENT_COLUMNS)
            .eq("organization_id", ctx.orgId)
            .in("version_id", contentIds),
          "document_template_contents",
        )
      : Promise.resolve([] as Raw[]),
    rows(
      ctx.db
        .from("generated_documents")
        .select("id")
        .eq("organization_id", ctx.orgId)
        .eq("template_id", templateId)
        .limit(10000),
      "generated_documents",
    ),
    publisherNames(
      ctx,
      versions.map((v) => s(v.published_by)),
    ),
  ]);
  const published = versions.filter((v) => v.published_at);
  return {
    template: {
      id: String(t.id),
      sourceKey: s(t.source_key),
      name: String(t.name),
      description: s(t.description),
      category: t.category as DocCategorySlug,
      defaultLocale: t.default_locale as DocLocale,
      currentVersionId: s(t.current_version_id),
      currentVersionNo: (currentRow?.version_no as number | undefined) ?? null,
      currentLocales: currentRow
        ? contents
            .filter((c) => c.version_id === currentRow.id)
            .map((c) => c.locale as DocLocale)
            .sort()
        : [],
      currentUsesSensitive: Boolean(currentRow?.uses_sensitive),
      hasDraft: Boolean(draftRow),
      archived: Boolean(t.archived_at),
      generatedCount: generated.length,
      updatedAt: String(t.updated_at),
    },
    draft: draftRow ? toVersion(draftRow, contents) : null,
    current: currentRow ? toVersion(currentRow, contents) : null,
    versions: published.map(
      (v): DocVersionSummary => ({
        id: String(v.id),
        versionNo: Number(v.version_no),
        publishedAt: String(v.published_at),
        publishedByName: profiles.get(String(v.published_by)) ?? null,
        usesSensitive: Boolean(v.uses_sensitive),
      }),
    ),
  };
}

async function publisherNames(
  ctx: PeopleContext,
  ids: (string | null)[],
): Promise<Map<string, string>> {
  const unique = [...new Set(ids.filter((x): x is string => !!x))];
  if (!unique.length) return new Map();
  const { data, error } = await ctx.db
    .from("profiles")
    .select("user_id, first_name, last_name")
    .in("user_id", unique);
  if (error) return new Map();
  return new Map(
    ((data as Raw[] | null) ?? []).map((p) => [
      String(p.user_id),
      [p.first_name, p.last_name].filter(Boolean).join(" "),
    ]),
  );
}

/** One published (or, with templates:view, draft) version with its contents. */
export async function getDocTemplateVersion(
  ctx: PeopleContext,
  versionId: string,
): Promise<DocVersion & { templateId: string }> {
  const [versions, contents] = await Promise.all([
    rows(
      ctx.db
        .from("document_template_versions")
        .select(VERSION_COLUMNS)
        .eq("organization_id", ctx.orgId)
        .eq("id", versionId)
        .limit(1),
      "document_template_versions",
    ),
    rows(
      ctx.db
        .from("document_template_contents")
        .select(CONTENT_COLUMNS)
        .eq("organization_id", ctx.orgId)
        .eq("version_id", versionId),
      "document_template_contents",
    ),
  ]);
  const v = versions[0];
  if (!v) throw new DocTemplateError("not_found");
  return { ...toVersion(v, contents), templateId: String(v.template_id) };
}

export async function listTemplateBlocks(ctx: PeopleContext): Promise<TemplateBlockRow[]> {
  const list = await rows(
    ctx.db
      .from("template_blocks")
      .select(BLOCK_COLUMNS)
      .eq("organization_id", ctx.orgId)
      .order("name")
      .limit(200),
    "template_blocks",
  );
  return list.map((b) => ({
    id: String(b.id),
    key: String(b.key),
    kind: b.kind as TemplateBlockKind,
    name: String(b.name),
    body: String(b.body),
    archived: Boolean(b.archived_at),
    updatedAt: String(b.updated_at),
  }));
}

/** Live (non-archived) blocks: key → body. */
export async function liveBlocks(ctx: PeopleContext): Promise<Record<string, string>> {
  const list = await rows<{ key: string; body: string }>(
    ctx.db
      .from("template_blocks")
      .select("key, body")
      .eq("organization_id", ctx.orgId)
      .is("archived_at", null)
      .limit(200),
    "template_blocks",
  );
  return Object.fromEntries(list.map((b) => [b.key, b.body]));
}

export async function listGeneratedDocuments(
  ctx: PeopleContext,
  filter: { templateId?: string; employeeId?: string; jobId?: string },
): Promise<GeneratedDocumentRow[]> {
  let q = ctx.db
    .from("generated_documents")
    .select(
      "id, template_id, version_id, employee_id, mode, title, locale, job_id, uses_sensitive, created_at",
    )
    .eq("organization_id", ctx.orgId)
    .order("created_at", { ascending: false })
    .limit(500);
  if (filter.templateId) q = q.eq("template_id", filter.templateId);
  if (filter.employeeId) q = q.eq("employee_id", filter.employeeId);
  if (filter.jobId) q = q.eq("job_id", filter.jobId);
  const list = await rows(q, "generated_documents");
  const templateIds = [...new Set(list.map((g) => String(g.template_id)))];
  const versionIds = [...new Set(list.map((g) => String(g.version_id)))];
  const employeeIds = [...new Set(list.map((g) => String(g.employee_id)))];
  const [tpls, vers, emps] = await Promise.all([
    templateIds.length
      ? rows(
          ctx.db
            .from("document_templates")
            .select("id, name")
            .eq("organization_id", ctx.orgId)
            .in("id", templateIds),
          "document_templates",
        )
      : Promise.resolve([] as Raw[]),
    versionIds.length
      ? rows(
          ctx.db
            .from("document_template_versions")
            .select("id, version_no")
            .eq("organization_id", ctx.orgId)
            .in("id", versionIds),
          "document_template_versions",
        )
      : Promise.resolve([] as Raw[]),
    employeeIds.length
      ? rows(
          ctx.db
            .from("employees")
            .select("id, full_name")
            .eq("organization_id", ctx.orgId)
            .in("id", employeeIds),
          "employees",
        )
      : Promise.resolve([] as Raw[]),
  ]);
  const tName = new Map(tpls.map((t) => [String(t.id), String(t.name)]));
  const vNo = new Map(vers.map((v) => [String(v.id), Number(v.version_no)]));
  const eName = new Map(emps.map((e) => [String(e.id), String(e.full_name)]));
  return list.map((g) => ({
    id: String(g.id),
    templateId: String(g.template_id),
    templateName: tName.get(String(g.template_id)) ?? null,
    versionNo: vNo.get(String(g.version_id)) ?? null,
    employeeId: String(g.employee_id),
    employeeName: eName.get(String(g.employee_id)) ?? null,
    mode: g.mode as "save" | "sign",
    title: String(g.title),
    locale: g.locale as DocLocale,
    jobId: s(g.job_id),
    usesSensitive: Boolean(g.uses_sensitive),
    createdAt: String(g.created_at),
  }));
}

export const JOB_TTL_MS = 7 * 24 * 3600 * 1000;

export async function getGenerationJob(ctx: PeopleContext, jobId: string): Promise<GenerationJob> {
  const jobs = await rows(
    ctx.db
      .from("document_generation_jobs")
      .select("id, template_id, version_id, locale, mode, status, total, created_at")
      .eq("organization_id", ctx.orgId)
      .eq("id", jobId)
      .limit(1),
    "document_generation_jobs",
  );
  const j = jobs[0];
  if (!j) throw new DocTemplateError("not_found");
  const items = await rows(
    ctx.db
      .from("document_generation_items")
      .select("id, employee_id, status, error_code, attempts")
      .eq("organization_id", ctx.orgId)
      .eq("job_id", jobId)
      .order("id")
      .limit(200),
    "document_generation_items",
  );
  const empIds = items.map((i) => String(i.employee_id));
  const emps = empIds.length
    ? await rows(
        ctx.db
          .from("employees")
          .select("id, full_name")
          .eq("organization_id", ctx.orgId)
          .in("id", empIds),
        "employees",
      )
    : [];
  const eName = new Map(emps.map((e) => [String(e.id), String(e.full_name)]));
  return {
    id: String(j.id),
    templateId: String(j.template_id),
    versionId: String(j.version_id),
    locale: j.locale as DocLocale,
    mode: j.mode as "save" | "sign",
    status: j.status as GenerationJob["status"],
    total: Number(j.total),
    createdAt: String(j.created_at),
    expired: Date.parse(String(j.created_at)) < Date.now() - JOB_TTL_MS,
    items: items.map((i) => ({
      id: String(i.id),
      employeeId: String(i.employee_id),
      employeeName: eName.get(String(i.employee_id)) ?? null,
      status: i.status as GenerationJob["items"][number]["status"],
      errorCode: s(i.error_code),
      attempts: Number(i.attempts ?? 0),
    })),
  };
}

/** Open jobs of the company (to resume with "Continuar"), newest first. */
export async function listOpenGenerationJobs(
  ctx: PeopleContext,
): Promise<{ id: string; templateId: string; mode: string; total: number; createdAt: string }[]> {
  const list = await rows(
    ctx.db
      .from("document_generation_jobs")
      .select("id, template_id, mode, total, created_at")
      .eq("organization_id", ctx.orgId)
      .eq("status", "open")
      .order("created_at", { ascending: false })
      .limit(20),
    "document_generation_jobs",
  );
  return list.map((j) => ({
    id: String(j.id),
    templateId: String(j.template_id),
    mode: String(j.mode),
    total: Number(j.total),
    createdAt: String(j.created_at),
  }));
}

// ---------------------------------------------------------------------------
// Writes (templates:edit; the RPCs check it again)
// ---------------------------------------------------------------------------

async function rpc<T>(ctx: PeopleContext, fn: string, args: Record<string, unknown>): Promise<T> {
  const { data, error } = await ctx.db.rpc(fn, { p_org: ctx.orgId, ...args, p_ip: ctx.ip });
  if (error) failDoc(error, fn);
  return data as T;
}

export type DocTemplateMeta = {
  name: string;
  description?: string;
  category: DocCategorySlug;
  defaultLocale: DocLocale;
};

export async function createDocTemplate(ctx: PeopleContext, meta: DocTemplateMeta) {
  const id = await rpc<string>(ctx, "create_document_template", { p_fields: meta });
  return { id: String(id) };
}

export async function copyDocTemplate(ctx: PeopleContext, sourceKey: string, locale: DocLocale) {
  const entry = catalogEntry(sourceKey);
  if (!entry) throw new DocTemplateError("not_found");
  const loc = entry.locales[locale];
  const id = await rpc<string>(ctx, "copy_document_template", {
    p_source_key: entry.key,
    p_payload: {
      name: loc.name,
      description: loc.description,
      category: entry.category,
      defaultLocale: locale,
      draft: {
        settings: entry.settings,
        customFields: entry.customFields,
        contents: cleanContents(
          (["es", "en"] as const).map((l) => ({
            locale: l,
            title: entry.locales[l].title,
            body: entry.locales[l].body,
          })),
        ),
      },
    },
  });
  return { id: String(id) };
}

export async function updateDocTemplate(
  ctx: PeopleContext,
  templateId: string,
  fields: Partial<DocTemplateMeta>,
) {
  await rpc(ctx, "update_document_template", { p_template: templateId, p_fields: fields });
  return { ok: true as const };
}

export async function saveDocTemplateDraft(
  ctx: PeopleContext,
  templateId: string,
  draft: DocDraft,
  expectedRevision: number | null,
) {
  const revision = await rpc<number>(ctx, "save_document_template_draft", {
    p_template: templateId,
    p_draft: { ...draft, contents: cleanContents(draft.contents) },
    p_expected_revision: expectedRevision,
  });
  return { revision: Number(revision) };
}

/** Fixed text the standard fonts cannot draw (decision 16), as "U+XXXX c" codes. */
export function templateUnsupported(contents: readonly DocContent[]): string[] {
  const text = contents
    .map((c) => `${c.title}\n${htmlToText(sanitizeTemplateHtml(c.body))}`)
    .join("\n");
  return unsupportedChars(normalizeDocText(text));
}

export async function publishDocTemplate(
  ctx: PeopleContext,
  templateId: string,
  expectedRevision: number,
) {
  const detail = await getDocTemplate(ctx, templateId);
  if (!detail.draft) throw new DocTemplateError("not_found");
  const bad = templateUnsupported(detail.draft.contents);
  if (bad.length) throw new DocTemplateError("unsupported_characters_in_template", bad);
  const versionNo = await rpc<number>(ctx, "publish_document_template", {
    p_template: templateId,
    p_expected_revision: expectedRevision,
  });
  return { versionNo: Number(versionNo) };
}

export async function discardDocTemplateDraft(ctx: PeopleContext, templateId: string) {
  await rpc(ctx, "discard_document_template_draft", { p_template: templateId });
  return { ok: true as const };
}

export async function restoreDocTemplateVersion(
  ctx: PeopleContext,
  templateId: string,
  versionId: string,
  expectedRevision: number | null,
) {
  const revision = await rpc<number>(ctx, "restore_document_template_version", {
    p_template: templateId,
    p_version: versionId,
    p_expected_revision: expectedRevision,
  });
  return { revision: Number(revision) };
}

export async function archiveDocTemplate(
  ctx: PeopleContext,
  templateId: string,
  archived: boolean,
) {
  await rpc(ctx, "archive_document_template", { p_template: templateId, p_archived: archived });
  return { ok: true as const };
}

export async function saveTemplateBlock(
  ctx: PeopleContext,
  id: string | null,
  payload: { key: string; kind: TemplateBlockKind; name: string; body: string },
) {
  const body = cleanBody(payload.body);
  if (!htmlToText(body).trim()) throw new DocTemplateError("invalid");
  const out = await rpc<string>(ctx, "upsert_template_block", {
    p_id: id,
    p_payload: { ...payload, body },
  });
  return { id: String(out) };
}

export async function archiveTemplateBlock(ctx: PeopleContext, id: string, archived: boolean) {
  await rpc(ctx, "archive_template_block", { p_id: id, p_archived: archived });
  return { ok: true as const };
}
