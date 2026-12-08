/**
 * Document generation (B16 T5, decisions 11, 14 to 17, 23 and 25 to 32): precheck, sample /
 * real-data PDF preview, one document (dialog) and chunks of a job (batch, driven by the
 * browser). Always in the user's session: the RPCs check the permissions again.
 *
 * Order per document: permissions (before reading data) → data → precheck → render → upload
 * (`storeThenCommit`, the object is removed if the RPC fails) → RPC. Logs carry only
 * `doctemplates.<code>` and ids; values never leave the PDF.
 */
import { orgToday } from "@/lib/org-today";
import { translate } from "@/lib/i18n";
import {
  buildVariableValues,
  findMissing,
  findUnsupported,
  formatCuil,
  type FillLabels,
} from "@/lib/doc-templates/fill";
import { validateFieldValues, type FieldValues } from "@/lib/doc-templates/schemas";
import { sampleValues } from "@/lib/doc-templates/sample";
import type {
  DocDraft,
  DocLocale,
  DocVersion,
  GenerationMode,
  PrecheckRow,
} from "@/lib/doc-templates/types";
import { BLOCK_VARIABLES, variableClass, variablesIn } from "@/lib/doc-templates/variables";
import { sendSoon as defaultSendSoon } from "../email/send-now";
import { serverEnv } from "../env";
import { sanitizeFileName } from "../files/sanitize";
import {
  documentObjectPath,
  employeeObjectPath,
  removeObject,
  uploadObject,
} from "../files/storage";
import { rpcFile, sha256Hex, type ValidatedUpload } from "../files/upload";
import { newDerivedLink } from "../links";
import { meets, type PeopleContext } from "../people/context";
import { consumeRateLimit } from "../security/rate-limit";
import { createAdminClient } from "../supabase";
import { PdfError, renderTemplatePdf, type RenderedPdf } from "../pdf";
import type { TemplatePdfInput } from "../pdf";
import { fillTitle } from "../pdf/fill-ast";
import { normalizeDocText, unsupportedChars } from "../pdf/winansi";
import {
  loadEmployees,
  loadLogo,
  loadOrg,
  type EmployeeRecord,
  type LogoResult,
  type OrgRecord,
  type SensitiveMode,
} from "./data";
import { writeAudit } from "../auth/audit";
import { DocTemplateError, failDoc, resetDocResponseStatus } from "./errors";
import { cleanBody, getDocTemplateVersion, liveBlocks, getGenerationJob } from "./service";

/** Items per chunk request (decision 27; T0 kept 5). */
export const GENERATION_CHUNK = 5;
/** Time budget of a chunk: stop starting new items after this (the rest stay pending). */
export const CHUNK_BUDGET_MS = 20_000;
export const MAX_PREVIEW_BYTES = 2 * 1024 * 1024;

export type SignOptions = {
  expiresInDays: number;
  dueDate?: string | null;
  message?: string | null;
};

// ---------------------------------------------------------------------------
// Dependencies (replaced in the tests)
// ---------------------------------------------------------------------------
export type GenDeps = {
  render: (input: TemplatePdfInput) => Promise<RenderedPdf>;
  upload: (path: string, bytes: Uint8Array, mime: string) => Promise<void>;
  remove: (path: string) => Promise<void>;
  sendSoon: (outboxId: string | null | undefined) => Promise<void>;
  newLink: () => Promise<{ nonce: string; tokenHash: string }>;
  loadEmployees: typeof loadEmployees;
  loadOrg: (ctx: PeopleContext) => Promise<OrgRecord>;
  loadLogo: (path: string | null) => Promise<LogoResult>;
  blocks: (ctx: PeopleContext) => Promise<Record<string, string>>;
  rateLimit: (scope: string, subject: string, max: number) => Promise<boolean>;
  /** Decision 11: a decryption that did not reach `document.generated` is still audited. */
  auditDecrypt: (
    ctx: PeopleContext,
    employeeId: string,
    meta: { versionId: string; mode: GenerationMode; outcome: string },
  ) => Promise<void>;
};

function linkSecret(): string {
  try {
    return serverEnv.linkSigningSecret;
  } catch {
    console.error("doctemplates.link_secret_missing");
    throw new DocTemplateError("link_secret_missing");
  }
}

export const defaultGenDeps: GenDeps = {
  render: (input) => renderTemplatePdf(input),
  upload: uploadObject,
  remove: removeObject,
  sendSoon: defaultSendSoon,
  newLink: async () => {
    const link = await newDerivedLink("signature", linkSecret());
    return { nonce: link.nonce, tokenHash: link.tokenHash };
  },
  loadEmployees,
  loadOrg,
  loadLogo,
  blocks: liveBlocks,
  rateLimit: (scope, subject, max) =>
    consumeRateLimit(createAdminClient(), scope, subject, [{ max, windowSeconds: 3600 }]),
  auditDecrypt: (ctx, employeeId, meta) =>
    writeAudit({
      organizationId: ctx.orgId,
      actorUserId: ctx.userId,
      action: "employee_sensitive.viewed",
      targetType: "employee",
      targetId: employeeId,
      metadata: { source: "document_generation", ...meta },
    }),
};

// ---------------------------------------------------------------------------
// Permissions (decision 2): "A and B" with meets; the RPCs check again.
// ---------------------------------------------------------------------------
export function requireGeneratePerms(
  ctx: PeopleContext,
  mode: GenerationMode | null,
  usesSensitive: boolean,
): void {
  const ok =
    meets(ctx.access, ["documents"], "edit") &&
    meets(ctx.access, ["records"], "view") &&
    (mode !== "save" || meets(ctx.access, ["records", "payroll"], "edit")) &&
    (!usesSensitive || meets(ctx.access, ["records"], "edit"));
  if (!ok) throw new DocTemplateError("forbidden");
}

async function limit(deps: GenDeps, ctx: PeopleContext, scope: string, max: number) {
  if (!(await deps.rateLimit(scope, ctx.userId, max))) throw new DocTemplateError("rate_limited");
}

// ---------------------------------------------------------------------------
// Values
// ---------------------------------------------------------------------------
const ENUMS = {
  modality: ["on_site", "hybrid", "remote"],
  contractType: ["employee", "contractor", "fixed_term", "internship", "other"],
  workSchedule: ["full_time", "part_time"],
  documentType: ["dni", "passport", "other"],
} as const;

export function fillLabels(locale: DocLocale): FillLabels {
  const label = (k: string) => translate(`docTemplates.${k}`, undefined, locale);
  const values = Object.fromEntries(
    Object.entries(ENUMS).map(([group, list]) => [
      group,
      Object.fromEntries(list.map((v) => [v, label(`values.${group}.${v}`)])),
    ]),
  ) as FillLabels["values"];
  return {
    values,
    seniority: {
      yearOne: translate("docTemplates.values.seniority.yearOne", undefined, locale),
      yearOther: translate("docTemplates.values.seniority.yearOther", undefined, locale),
      monthOne: translate("docTemplates.values.seniority.monthOne", undefined, locale),
      monthOther: translate("docTemplates.values.seniority.monthOther", undefined, locale),
    },
  };
}

/** Keys used by a content (title + body + company variables of the used blocks). */
export function usedKeys(
  content: { title: string; body: string },
  blocks: Readonly<Record<string, string>>,
): string[] {
  const keys = new Set([...variablesIn(content.title), ...variablesIn(content.body)]);
  const company = new Set<string>(BLOCK_VARIABLES);
  for (const b of Object.values(blocks))
    for (const k of variablesIn(b)) if (company.has(k)) keys.add(k);
  return [...keys].sort();
}

function contentFor(version: DocVersion, locale: DocLocale) {
  const c = version.contents.find((x) => x.locale === locale);
  if (!c || !c.body.trim()) throw new DocTemplateError("invalid");
  return c;
}

function employeeValues(
  rec: EmployeeRecord,
  org: OrgRecord,
  version: DocVersion,
  locale: DocLocale,
  used: readonly string[],
  today: string,
  fieldValues: FieldValues | undefined,
): Record<string, string> {
  const raw = buildVariableValues(rec.data, org, {
    locale,
    today,
    labels: fillLabels(locale),
    includePersonal: used.some((k) => variableClass(k) === "personal"),
    includeSensitive: version.usesSensitive,
    fields: version.customFields,
    fieldValues,
  });
  return Object.fromEntries(Object.entries(raw).map(([k, v]) => [k, normalizeDocText(v)]));
}

function checkFieldValues(
  version: DocVersion,
  values: Readonly<Record<string, unknown>> | undefined,
  allowBlank: boolean,
): FieldValues {
  const res = validateFieldValues(version.customFields, values ?? {});
  if (res.ok) return res.values;
  const errors = res.errors.filter((e) => !(allowBlank && e.reason === "missing"));
  if (errors.length) {
    throw new DocTemplateError(
      "invalid",
      errors.map((e) => `${e.key}:${e.reason}`),
    );
  }
  // Only missing optional/required fields remain: keep the valid ones.
  const partial: FieldValues = {};
  for (const f of version.customFields) {
    const one = validateFieldValues([{ ...f, required: false }], { [f.key]: values?.[f.key] });
    if (one.ok && f.key in one.values) partial[f.key] = one.values[f.key];
  }
  return partial;
}

// ---------------------------------------------------------------------------
// Version context
// ---------------------------------------------------------------------------
export type GenContext = {
  version: DocVersion & { templateId: string };
  template: { id: string; name: string; archived: boolean; currentVersionId: string | null };
  org: OrgRecord;
  logo: LogoResult;
  blocks: Record<string, string>;
  today: string;
};

async function loadTemplateMeta(ctx: PeopleContext, templateId: string) {
  const { data, error } = await ctx.db
    .from("document_templates")
    .select("id, name, archived_at, current_version_id")
    .eq("organization_id", ctx.orgId)
    .eq("id", templateId)
    .maybeSingle<Record<string, unknown>>();
  if (error) failDoc(error, "document_templates");
  if (!data) throw new DocTemplateError("not_found");
  return {
    id: String(data.id),
    name: String(data.name),
    archived: Boolean(data.archived_at),
    currentVersionId: (data.current_version_id as string | null) ?? null,
  };
}

async function genContext(
  ctx: PeopleContext,
  versionId: string,
  deps: GenDeps,
  opts: { logo: boolean },
): Promise<GenContext> {
  const version = await getDocTemplateVersion(ctx, versionId);
  const [template, org, blocks] = await Promise.all([
    loadTemplateMeta(ctx, version.templateId),
    deps.loadOrg(ctx),
    deps.blocks(ctx),
  ]);
  const logo =
    opts.logo && version.settings.header.logo
      ? await deps.loadLogo(org.logoPath)
      : { logo: null, warning: null };
  return { version, template, org, logo, blocks, today: orgToday(ctx.timezone) };
}

function sensitiveMode(version: DocVersion, decrypt: boolean): SensitiveMode {
  if (!version.usesSensitive) return "none";
  return decrypt ? "decrypt" : "presence";
}

function needsPersonal(version: DocVersion, blocks: Record<string, string>) {
  return version.contents.some((c) =>
    usedKeys(c, blocks).some((k) => variableClass(k) === "personal"),
  );
}

function renderInput(
  g: GenContext,
  locale: DocLocale,
  docId: string,
  title: string,
  values: Record<string, string>,
  blank: ReadonlySet<string>,
  mode: GenerationMode | null,
): TemplatePdfInput {
  const content = contentFor(g.version, locale);
  const s = g.version.settings;
  const versionLabel = g.version.versionNo ? ` v${g.version.versionNo}` : "";
  return {
    body: content.body,
    settings: s,
    blocks: g.blocks,
    values,
    blank,
    logo: g.logo.logo,
    meta: {
      title,
      subject: `${g.template.name}${versionLabel}`,
      lang: locale,
      createdAt: new Date(),
    },
    labels: { page: translate("docTemplates.pdf.page", undefined, locale) },
    reference: s.footer.reference
      ? `${translate("docTemplates.pdf.reference", undefined, locale)} ${docId.slice(0, 8)} · ${g.template.name}${versionLabel}`
      : null,
    notice:
      mode === "sign" && s.acknowledgementNotice
        ? translate("docTemplates.pdf.notice", undefined, locale)
        : null,
  };
}

/** `storeThenCommit` of B3 with injectable storage: the object is removed if the RPC fails. */
async function storeThenCommit<T>(
  deps: GenDeps,
  upload: ValidatedUpload,
  path: string,
  commit: () => Promise<T>,
): Promise<T> {
  await deps.upload(path, upload.bytes, upload.mime);
  try {
    return await commit();
  } catch (error) {
    await deps.remove(path);
    throw error;
  }
}

async function render(deps: GenDeps, input: TemplatePdfInput): Promise<RenderedPdf> {
  try {
    return await deps.render(input);
  } catch (error) {
    if (error instanceof PdfError) throw new DocTemplateError(error.code, error.detail);
    console.error("doctemplates.render_failed");
    throw new DocTemplateError("layout_failed");
  }
}

// ---------------------------------------------------------------------------
// Precheck (no decryption, keys only)
// ---------------------------------------------------------------------------
export type PrecheckInput = {
  versionId: string;
  locale: DocLocale;
  mode: GenerationMode;
  employeeIds: string[];
  /** Field values per employee (CSV) or shared; optional. */
  values?: Record<string, FieldValues>;
  shared?: FieldValues;
};

export async function precheckGeneration(
  ctx: PeopleContext,
  input: PrecheckInput,
  deps: GenDeps = defaultGenDeps,
): Promise<{ rows: PrecheckRow[]; warnings: string[]; usesSensitive: boolean }> {
  const version = await getDocTemplateVersion(ctx, input.versionId);
  requireGeneratePerms(ctx, input.mode, version.usesSensitive);
  await limit(deps, ctx, "docgen-precheck", 60);
  const g = await genContext(ctx, input.versionId, deps, { logo: true });
  const content = contentFor(g.version, input.locale);
  const used = usedKeys(content, g.blocks);
  const fieldKeys = new Set(g.version.customFields.map((f) => f.key));
  const records = await deps.loadEmployees(ctx, input.employeeIds, {
    personal: needsPersonal(g.version, g.blocks),
    sensitive: sensitiveMode(g.version, false),
  });
  const rows: PrecheckRow[] = input.employeeIds.map((id) => {
    const rec = records.get(id);
    if (!rec)
      return {
        employeeId: id,
        name: "",
        missing: [],
        unsupported: [],
        noEmail: false,
        exited: false,
      };
    // Same merge as the batch run: per-person (CSV) values over the shared ones.
    const own = input.values?.[id];
    const fv = own ? { ...input.shared, ...own } : input.shared;
    const values = employeeValues(rec, g.org, g.version, input.locale, used, g.today, fv);
    // Without values for the fields, the fields are checked by the form, not here.
    const keys = fv ? used : used.filter((k) => !fieldKeys.has(k));
    return {
      employeeId: id,
      name: rec.data.fullName || `${rec.data.firstName} ${rec.data.lastName}`.trim(),
      missing: findMissing(keys, values),
      unsupported: findUnsupported(keys, values, unsupportedChars),
      noEmail: !rec.hasEmail,
      exited: rec.stage === "exited",
    };
  });
  return {
    rows,
    warnings: g.logo.warning ? [g.logo.warning] : [],
    usesSensitive: g.version.usesSensitive,
  };
}

// ---------------------------------------------------------------------------
// One document
// ---------------------------------------------------------------------------
export type GenerateOneInput = {
  /** Individual: the dialog's requestId (= generated_documents.id). */
  requestId?: string;
  /** Batch: the job item. */
  jobItemId?: string;
  versionId: string;
  locale: DocLocale;
  mode: GenerationMode;
  employeeId: string;
  values?: Readonly<Record<string, unknown>>;
  sign?: SignOptions | null;
  allowBlank?: boolean;
};

export type GenerateOneResult = {
  id: string;
  documentId: string | null;
  alreadyDone: boolean;
  pages: number;
};

/**
 * Generates and registers one document. `g` and `rec` come preloaded in a chunk; `rec` never
 * carries decrypted values (presence only): DNI/CUIL are opened here, per document, after every
 * check that presence data can answer (decision 11), and a decryption that does not end in
 * `document.generated` leaves `employee_sensitive.viewed`.
 */
export async function generateOne(
  ctx: PeopleContext,
  input: GenerateOneInput,
  deps: GenDeps,
  g: GenContext,
  rec: EmployeeRecord | undefined,
): Promise<GenerateOneResult> {
  if (!rec) throw new DocTemplateError("not_found");
  if (input.mode === "sign" && rec.stage === "exited")
    throw new DocTemplateError("employee_exited");
  if (input.mode === "sign" && !rec.hasEmail) throw new DocTemplateError("recipient_without_email");
  if (rec.decryptErrors.length) {
    console.error("doctemplates.decrypt_failed", { employeeId: rec.id });
    throw new DocTemplateError("decrypt_failed");
  }
  const allowBlank = Boolean(input.allowBlank);
  const fieldValues = checkFieldValues(g.version, input.values, allowBlank);
  const content = contentFor(g.version, input.locale);
  const used = usedKeys(content, g.blocks);
  const checked = (r: EmployeeRecord) => {
    const vals = employeeValues(r, g.org, g.version, input.locale, used, g.today, fieldValues);
    const miss = findMissing(used, vals);
    if (miss.length && !allowBlank) throw new DocTemplateError("missing_values", miss);
    const unsupported = findUnsupported(used, vals, unsupportedChars);
    if (unsupported.length) throw new DocTemplateError("unsupported_characters", unsupported);
    return { values: vals, missing: miss };
  };
  // Presence data first: DNI and CUIL are ASCII, so missing / unsupported answer the same.
  let { values, missing } = checked(rec);

  let full = rec;
  if (g.version.usesSensitive) {
    const opened = await deps.loadEmployees(ctx, [rec.id], {
      personal: needsPersonal(g.version, g.blocks),
      sensitive: "decrypt",
    });
    const decrypted = opened.get(rec.id);
    // Never fall back to the presence record: its placeholders would reach the PDF.
    if (!decrypted) throw new DocTemplateError("not_found");
    full = decrypted;
  }
  let outcome = "failed";
  let committed = false;
  try {
    if (full !== rec) {
      if (full.decryptErrors.length) {
        console.error("doctemplates.decrypt_failed", { employeeId: rec.id });
        throw new DocTemplateError("decrypt_failed");
      }
      ({ values, missing } = checked(full));
    }

    const docId = input.requestId ?? crypto.randomUUID();
    const title = fillTitle(content.title, values).slice(0, 200) || g.template.name;
    const pdf = await render(
      deps,
      renderInput(g, input.locale, docId, title, values, new Set(missing), input.mode),
    );
    const upload: ValidatedUpload = {
      id: crypto.randomUUID(),
      bytes: pdf.bytes,
      type: "pdf",
      mime: "application/pdf",
      ext: "pdf",
      originalName: sanitizeFileName(title, "pdf"),
      sizeBytes: pdf.bytes.length,
      sha256: await sha256Hex(pdf.bytes),
      scanStatus: "skipped",
    };
    const variables = used.filter((k) => variableClass(k) !== "unknown").slice(0, 60);
    const path =
      input.mode === "save"
        ? employeeObjectPath(ctx.orgId, rec.id, upload.id)
        : documentObjectPath(ctx.orgId, upload.id);
    const common = {
      p_org: ctx.orgId,
      p_id: docId,
      p_version: g.version.id,
      p_locale: input.locale,
      p_employee: rec.id,
      p_title: title,
      p_variables: variables,
      p_file: rpcFile(upload),
      p_job_item: input.jobItemId ?? null,
      p_ip: ctx.ip,
    };
    const link = input.mode === "sign" ? await deps.newLink() : null;
    try {
      const result = await storeThenCommit(deps, upload, path, async () => {
        if (input.mode === "save") {
          const { error } = await ctx.db.rpc("register_generated_document", common);
          if (error) failDoc(error, "register_generated_document");
          return { documentId: null as string | null, outboxIds: [] as string[] };
        }
        const { data, error } = await ctx.db.rpc("send_generated_document_for_signature", {
          ...common,
          p_link: { tokenNonce: link!.nonce, tokenHash: link!.tokenHash },
          p_sign: input.jobItemId ? null : (input.sign ?? null),
        });
        if (error) failDoc(error, "send_generated_document_for_signature");
        const out = (data ?? {}) as { documentId?: string; outboxIds?: string[] };
        return { documentId: out.documentId ?? null, outboxIds: out.outboxIds ?? [] };
      });
      // The RPC wrote `document.generated` (with usesSensitive) in the same transaction.
      committed = true;
      // Individual sign: send the mail now. Batches leave it to the cron drain (decision 27).
      if (!input.jobItemId && result.outboxIds[0]) await deps.sendSoon(result.outboxIds[0]);
      return { id: docId, documentId: result.documentId, alreadyDone: false, pages: pdf.pages };
    } catch (error) {
      if (error instanceof DocTemplateError && error.code === "already_done" && input.requestId) {
        outcome = "already_done";
        resetDocResponseStatus();
        return { id: docId, documentId: null, alreadyDone: true, pages: pdf.pages };
      }
      throw error;
    }
  } catch (error) {
    if (error instanceof DocTemplateError) outcome = error.code;
    throw error;
  } finally {
    if (full.decrypted && !committed) {
      await deps.auditDecrypt(ctx, rec.id, { versionId: g.version.id, mode: input.mode, outcome });
    }
  }
}

/** Individual generation from the person's record (decision 26). */
export async function generateDocument(
  ctx: PeopleContext,
  input: GenerateOneInput & { requestId: string },
  deps: GenDeps = defaultGenDeps,
): Promise<GenerateOneResult> {
  const version = await getDocTemplateVersion(ctx, input.versionId);
  requireGeneratePerms(ctx, input.mode, version.usesSensitive);
  if (input.mode === "sign" && !input.sign) throw new DocTemplateError("invalid");
  await limit(deps, ctx, "docgen-one", 60);
  const g = await genContext(ctx, input.versionId, deps, { logo: true });
  if (g.template.archived) throw new DocTemplateError("template_archived");
  if (g.template.currentVersionId !== g.version.id) throw new DocTemplateError("not_published");
  // Presence only: generateOne opens DNI/CUIL after the checks (decision 11).
  const records = await deps.loadEmployees(ctx, [input.employeeId], {
    personal: needsPersonal(g.version, g.blocks),
    sensitive: sensitiveMode(g.version, false),
  });
  return generateOne(
    ctx,
    { ...input, jobItemId: undefined },
    deps,
    g,
    records.get(input.employeeId),
  );
}

// ---------------------------------------------------------------------------
// Jobs (batch)
// ---------------------------------------------------------------------------
export async function createGenerationJob(
  ctx: PeopleContext,
  input: {
    versionId: string;
    locale: DocLocale;
    mode: GenerationMode;
    employeeIds: string[];
    sign?: SignOptions | null;
  },
): Promise<{ jobId: string }> {
  const version = await getDocTemplateVersion(ctx, input.versionId);
  requireGeneratePerms(ctx, input.mode, version.usesSensitive);
  const { data, error } = await ctx.db.rpc("create_generation_job", {
    p_org: ctx.orgId,
    p_version: input.versionId,
    p_locale: input.locale,
    p_mode: input.mode,
    p_employees: input.employeeIds,
    p_sign_options: input.mode === "sign" ? (input.sign ?? null) : null,
    p_ip: ctx.ip,
  });
  if (error) failDoc(error, "create_generation_job");
  return { jobId: String(data) };
}

export type ChunkItemInput = { itemId: string; values?: Readonly<Record<string, unknown>> };
export type ChunkItemResult = {
  itemId: string;
  status: "generated" | "sent" | "failed" | "pending" | "skipped";
  errorCode: string | null;
};

/** RPC answers about the item's or job's state, not about this attempt (private.doc_lock_item). */
const STATE_CODES: ReadonlySet<string> = new Set([
  "already_done",
  "item_not_pending",
  "job_closed",
  "job_expired",
]);

export async function runGenerationChunk(
  ctx: PeopleContext,
  input: { jobId: string; items: ChunkItemInput[]; allowBlank?: boolean },
  deps: GenDeps = defaultGenDeps,
  now: () => number = Date.now,
): Promise<{ items: ChunkItemResult[] }> {
  const job = await getGenerationJob(ctx, input.jobId);
  if (job.expired) throw new DocTemplateError("job_expired");
  if (job.status !== "open") throw new DocTemplateError("job_closed");
  const version = await getDocTemplateVersion(ctx, job.versionId);
  requireGeneratePerms(ctx, job.mode, version.usesSensitive);
  const byId = new Map(job.items.map((i) => [i.id, i]));
  const chunk = input.items.slice(0, GENERATION_CHUNK);
  const g = await genContext(ctx, job.versionId, deps, { logo: true });
  const pendingIds = chunk
    .map((c) => byId.get(c.itemId))
    .filter((i) => i?.status === "pending")
    .map((i) => i!.employeeId);
  // Presence only: generateOne opens DNI/CUIL per item, so an item left for the next chunk
  // (time budget) is never decrypted (decision 11).
  const records = await deps.loadEmployees(ctx, pendingIds, {
    personal: needsPersonal(g.version, g.blocks),
    sensitive: sensitiveMode(g.version, false),
  });
  // The item's real state after the RPC refused it (another tab or person cancelled the job,
  // marked the item failed or generated it): read once per change, never assumed.
  let fresh: Map<string, (typeof job.items)[number]> | null = null;
  const currentItem = async (id: string) => {
    if (!fresh) {
      const again = await getGenerationJob(ctx, input.jobId);
      fresh = new Map(again.items.map((i) => [i.id, i]));
    }
    return fresh.get(id);
  };
  let closed = false;
  const start = now();
  const out: ChunkItemResult[] = [];
  for (const c of chunk) {
    const item = byId.get(c.itemId);
    if (!item) {
      out.push({ itemId: c.itemId, status: "failed", errorCode: "not_found" });
      continue;
    }
    if (item.status !== "pending") {
      out.push({ itemId: item.id, status: item.status, errorCode: item.errorCode });
      continue;
    }
    if (closed) {
      // The job closed during this chunk: report, do not generate.
      const cur = await currentItem(item.id);
      out.push({
        itemId: item.id,
        status: cur?.status ?? "pending",
        errorCode: cur?.errorCode ?? null,
      });
      continue;
    }
    if (now() - start > CHUNK_BUDGET_MS) {
      out.push({ itemId: item.id, status: "pending", errorCode: null });
      continue;
    }
    try {
      if (g.template.archived) throw new DocTemplateError("template_archived");
      await generateOne(
        ctx,
        {
          jobItemId: item.id,
          versionId: job.versionId,
          locale: job.locale,
          mode: job.mode,
          employeeId: item.employeeId,
          values: c.values,
          allowBlank: input.allowBlank,
        },
        deps,
        g,
        records.get(item.employeeId),
      );
      out.push({
        itemId: item.id,
        status: job.mode === "save" ? "generated" : "sent",
        errorCode: null,
      });
    } catch (error) {
      const code = error instanceof DocTemplateError ? error.code : "failed";
      if (STATE_CODES.has(code)) {
        // Not a failure of this item: the RPC found it already handled or the job closed.
        if (code === "job_closed" || code === "job_expired") closed = true;
        fresh = null;
        const cur = await currentItem(item.id);
        const status = cur?.status ?? "pending";
        out.push({
          itemId: item.id,
          status,
          errorCode: status === "pending" ? code : (cur?.errorCode ?? null),
        });
        continue;
      }
      if (!(error instanceof DocTemplateError))
        console.error("doctemplates.chunk_item_failed", { itemId: item.id });
      const { error: markError } = await ctx.db.rpc("mark_generation_item_failed", {
        p_org: ctx.orgId,
        p_item: item.id,
        p_code: code,
        p_ip: ctx.ip,
      });
      if (markError) {
        console.error("doctemplates.mark_failed_error", { itemId: item.id, code: markError.code });
        // Not marked (job closed meanwhile, or handled elsewhere): report what the job says.
        fresh = null;
        const cur = await currentItem(item.id);
        if (cur && cur.status !== "pending") {
          if (cur.status === "skipped") closed = true;
          out.push({ itemId: item.id, status: cur.status, errorCode: cur.errorCode });
          continue;
        }
      }
      out.push({ itemId: item.id, status: "failed", errorCode: code });
    }
  }
  // Item errors are reported per item: the chunk itself succeeded.
  resetDocResponseStatus();
  return { items: out };
}

export async function cancelGenerationJob(ctx: PeopleContext, jobId: string) {
  const { error } = await ctx.db.rpc("cancel_generation_job", {
    p_org: ctx.orgId,
    p_job: jobId,
    p_ip: ctx.ip,
  });
  if (error) failDoc(error, "cancel_generation_job");
  return { ok: true as const };
}

export async function retryGenerationItems(ctx: PeopleContext, jobId: string) {
  const { data, error } = await ctx.db.rpc("retry_generation_items", {
    p_org: ctx.orgId,
    p_job: jobId,
    p_ip: ctx.ip,
  });
  if (error) failDoc(error, "retry_generation_items");
  return { count: Number(data ?? 0) };
}

// ---------------------------------------------------------------------------
// PDF preview (decision 23): sample data or one employee; never stored.
// ---------------------------------------------------------------------------
export type PreviewInput = {
  locale: DocLocale;
  /** A saved version (draft or published). */
  versionId?: string;
  /** Unsaved editor content (sample data only). */
  draft?: DocDraft;
  templateName?: string;
  employeeId?: string;
  values?: Readonly<Record<string, unknown>>;
  mode?: GenerationMode;
};

function toBase64(bytes: Uint8Array): string {
  let bin = "";
  for (let i = 0; i < bytes.length; i += 0x8000) {
    bin += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  }
  return btoa(bin);
}

export async function previewPdf(
  ctx: PeopleContext,
  input: PreviewInput,
  deps: GenDeps = defaultGenDeps,
): Promise<{ fileName: string; base64: string; pages: number; warnings: string[] }> {
  const canTemplates = meets(ctx.access, ["templates"], "view");
  let g: GenContext;
  let usesReal = false;
  if (input.employeeId) {
    // Real data: only a saved version, so uses_sensitive comes from the database.
    if (!input.versionId || input.draft) throw new DocTemplateError("invalid");
    const version = await getDocTemplateVersion(ctx, input.versionId);
    requireGeneratePerms(ctx, null, version.usesSensitive);
    if (!version.publishedAt && !meets(ctx.access, ["templates"], "edit")) {
      throw new DocTemplateError("forbidden");
    }
    await limit(deps, ctx, "docpdf-preview", 60);
    const { error } = await ctx.db.rpc("log_document_preview", {
      p_org: ctx.orgId,
      p_version: input.versionId,
      p_employee: input.employeeId,
      p_ip: ctx.ip,
    });
    if (error) failDoc(error, "log_document_preview");
    g = await genContext(ctx, input.versionId, deps, { logo: true });
    usesReal = true;
  } else if (input.draft) {
    if (!canTemplates) throw new DocTemplateError("forbidden");
    await limit(deps, ctx, "docpdf-preview", 60);
    const [org, blocks] = await Promise.all([deps.loadOrg(ctx), deps.blocks(ctx)]);
    const settings = input.draft.settings;
    g = {
      version: {
        id: "draft",
        templateId: "draft",
        versionNo: null,
        revision: 0,
        settings,
        customFields: input.draft.customFields,
        usesSensitive: false,
        publishedAt: null,
        contents: input.draft.contents.map((c) => ({ ...c, body: cleanBody(c.body) })),
      },
      template: {
        id: "draft",
        name: input.templateName?.slice(0, 120) ?? "",
        archived: false,
        currentVersionId: null,
      },
      org,
      logo: settings.header.logo
        ? await deps.loadLogo(org.logoPath)
        : { logo: null, warning: null },
      blocks,
      today: orgToday(ctx.timezone),
    };
  } else if (input.versionId) {
    const version = await getDocTemplateVersion(ctx, input.versionId);
    if (!canTemplates) {
      if (!version.publishedAt) throw new DocTemplateError("forbidden");
      requireGeneratePerms(ctx, null, false);
    }
    await limit(deps, ctx, "docpdf-preview", 60);
    g = await genContext(ctx, input.versionId, deps, { logo: true });
  } else {
    throw new DocTemplateError("invalid");
  }

  const content = contentFor(g.version, input.locale);
  const used = usedKeys(content, g.blocks);
  let values: Record<string, string>;
  if (usesReal) {
    const records = await deps.loadEmployees(ctx, [input.employeeId!], {
      personal: needsPersonal(g.version, g.blocks),
      sensitive: sensitiveMode(g.version, true),
    });
    const rec = records.get(input.employeeId!);
    if (!rec) throw new DocTemplateError("not_found");
    if (rec.decryptErrors.length) throw new DocTemplateError("decrypt_failed");
    const fieldValues = checkFieldValues(g.version, input.values, true);
    values = employeeValues(rec, g.org, g.version, input.locale, used, g.today, fieldValues);
  } else {
    values = sampleValues(
      input.locale,
      {
        displayName: g.org.displayName,
        legalName: g.org.legalName,
        taxIdFormatted: formatCuil(g.org.taxId),
      },
      g.today,
      g.version.customFields,
    );
  }
  const missing = findMissing(used, values);
  const unsupported = findUnsupported(used, values, unsupportedChars);
  if (unsupported.length) throw new DocTemplateError("unsupported_characters", unsupported);
  const id = crypto.randomUUID();
  const title = fillTitle(content.title, values).slice(0, 200) || g.template.name || "documento";
  const pdf = await render(
    deps,
    renderInput(g, input.locale, id, title, values, new Set(missing), input.mode ?? null),
  );
  if (pdf.bytes.length > MAX_PREVIEW_BYTES) throw new DocTemplateError("too_many_pages");
  const warnings = [...pdf.warnings, ...(g.logo.warning ? [g.logo.warning] : [])];
  return {
    fileName: sanitizeFileName(title, "pdf"),
    base64: toBase64(pdf.bytes),
    pages: pdf.pages,
    warnings: [...new Set(warnings)],
  };
}
