/**
 * Onboarding buddy (B13 part B). Reads are onboarding:view RPCs; writes are security definer
 * RPCs that check onboarding:edit again and write audit_log in the same transaction. The kit
 * link token is derived here with LINK_SIGNING_SECRET (B4 decision 3): only its nonce and
 * sha256 reach the database.
 */
import type {
  BuddyKit,
  BuddyKitFile,
  BuddyKitLink,
  BuddyOverview,
  BuddySuggestion,
  OnboardingBuddy,
} from "@/lib/buddy/types";
import { BUDDY_SUGGESTION_REASONS, type BuddySuggestionReason } from "@/lib/buddy/types";
import type { SaveKitInput } from "@/lib/buddy/schemas";
import { FILE_TYPES } from "@/lib/files/limits";
import { failDb, type PeopleContext } from "../people/context";
import { failFileDb } from "../files/errors";
import { storeThenCommit } from "../files/service";
import { orgResourceObjectPath, removeObject, uploadObject } from "../files/storage";
import { rpcFile, validateUpload } from "../files/upload";
import { newDerivedLink } from "../links";
import { sendSoon } from "../email/send-now";

type Ctx = Pick<PeopleContext, "db" | "orgId" | "ip">;
type Raw = Record<string, unknown>;

const text = (v: unknown) => (typeof v === "string" ? v : "");
const textOrNull = (v: unknown) => (typeof v === "string" ? v : null);
const list = (v: unknown): Raw[] =>
  Array.isArray(v) ? (v.filter((x) => x && typeof x === "object") as Raw[]) : [];

async function rpc<T>(ctx: Ctx, fn: string, args: Record<string, unknown>): Promise<T> {
  const { data, error } = await ctx.db.rpc(fn, { p_org: ctx.orgId, ...args });
  if (error) failDb(error, fn);
  return data as T;
}

export function toOverview(raw: unknown): BuddyOverview {
  const r = (raw ?? {}) as Raw;
  return {
    buddies: list(r.buddies).map(
      (b): OnboardingBuddy => ({
        id: text(b.id),
        employeeId: text(b.employeeId),
        buddyEmployeeId: text(b.buddyEmployeeId),
        buddyName: text(b.buddyName),
        assignedAt: text(b.assignedAt),
        notifiedAt: textOrNull(b.notifiedAt),
      }),
    ),
    candidates: list(r.candidates).map((c) => ({
      id: text(c.id),
      name: text(c.name),
      position: textOrNull(c.position),
      hasWorkEmail: c.hasWorkEmail === true,
    })),
  };
}

export function toKitFile(f: Raw): BuddyKitFile {
  return {
    id: text(f.id),
    name: text(f.name),
    mimeType: text(f.mimeType),
    sizeBytes: typeof f.sizeBytes === "number" ? f.sizeBytes : 0,
    ...(typeof f.scanStatus === "string" ? { scanStatus: f.scanStatus } : {}),
  };
}

/** Kit links as stored; anything that is not https is dropped (defense in depth). */
export function toKitLinks(v: unknown): BuddyKitLink[] {
  return list(v)
    .map((l) => ({ label: text(l.label), url: text(l.url) }))
    .filter((l) => l.label && l.url.startsWith("https://"));
}

export function toKit(raw: unknown): BuddyKit {
  const r = (raw ?? {}) as Raw;
  const kit = (r.kit ?? {}) as Raw;
  return {
    title: text(kit.title),
    body: text(kit.body),
    links: toKitLinks(kit.links),
    files: list(r.files).map(toKitFile),
    updatedAt: textOrNull(kit.updatedAt),
  };
}

const REASONS = new Set<string>(BUDDY_SUGGESTION_REASONS);

/** B20 decision 21: ranked candidates. Unknown reason codes are dropped (never shown raw). */
export function toSuggestions(raw: unknown): BuddySuggestion[] {
  return list(raw).map((r) => ({
    employeeId: text(r.employeeId),
    name: text(r.name),
    position: textOrNull(r.position),
    departmentName: textOrNull(r.departmentName),
    locationName: textOrNull(r.locationName),
    score: typeof r.score === "number" ? r.score : 0,
    load: typeof r.load === "number" ? r.load : 0,
    reasons: (Array.isArray(r.reasons) ? r.reasons : []).filter(
      (x): x is BuddySuggestionReason => typeof x === "string" && REASONS.has(x),
    ),
  }));
}

export async function getBuddySuggestions(
  ctx: Ctx,
  input: { employeeId: string },
): Promise<BuddySuggestion[]> {
  return toSuggestions(
    await rpc<unknown>(ctx, "onboarding_buddy_suggestions", {
      p_employee: input.employeeId,
      p_limit: 5,
    }),
  );
}

export async function getBuddyOverview(ctx: Ctx): Promise<BuddyOverview> {
  return toOverview(await rpc<unknown>(ctx, "onboarding_buddy_overview", {}));
}

export async function assignBuddy(
  ctx: Ctx,
  input: { employeeId: string; buddyEmployeeId: string },
): Promise<{ buddyId: string; unchanged: boolean }> {
  const link = await newDerivedLink("buddy_kit");
  const data = await rpc<Raw | null>(ctx, "assign_onboarding_buddy", {
    p_employee: input.employeeId,
    p_buddy: input.buddyEmployeeId,
    p_token_hash: link.tokenHash,
    p_token_nonce: link.nonce,
    p_ip: ctx.ip,
  });
  // Hand the assignment mail to the worker now, like every other user-triggered mail; the
  // cron only retries. Without this the buddy waited for the next cron run.
  await sendSoon(textOrNull(data?.outboxId));
  return { buddyId: text(data?.buddyId), unchanged: data?.unchanged === true };
}

export async function endBuddy(ctx: Ctx, input: { employeeId: string }): Promise<{ ok: true }> {
  await rpc(ctx, "end_onboarding_buddy", { p_employee: input.employeeId, p_ip: ctx.ip });
  return { ok: true };
}

export async function getBuddyKit(ctx: Ctx): Promise<BuddyKit> {
  return toKit(await rpc<unknown>(ctx, "get_onboarding_buddy_kit", {}));
}

export async function saveBuddyKit(ctx: Ctx, input: SaveKitInput): Promise<{ ok: true }> {
  await rpc(ctx, "save_onboarding_buddy_kit", {
    p_kit: { title: input.title, body: input.body, links: input.links },
    p_ip: ctx.ip,
  });
  return { ok: true };
}

export async function uploadBuddyKitFile(
  ctx: Ctx,
  input: { file: File },
): Promise<{ file: BuddyKitFile }> {
  const upload = await validateUpload(input.file, FILE_TYPES);
  const path = orgResourceObjectPath(ctx.orgId, upload.id);
  const id = await storeThenCommit(
    upload,
    path,
    (p, u) => uploadObject(p, u.bytes, u.mime),
    async () => {
      const { data, error } = await ctx.db.rpc("add_buddy_kit_file", {
        p_org: ctx.orgId,
        p_file: rpcFile(upload),
        p_ip: ctx.ip,
      });
      if (error) failFileDb(error, "add_buddy_kit_file");
      return String(data);
    },
  );
  return {
    file: {
      id,
      name: upload.originalName,
      mimeType: upload.mime,
      sizeBytes: upload.sizeBytes,
      scanStatus: upload.scanStatus,
    },
  };
}

export async function removeBuddyKitFile(
  ctx: Ctx,
  input: { fileId: string },
): Promise<{ ok: true }> {
  const { data, error } = await ctx.db.rpc("remove_buddy_kit_file", {
    p_org: ctx.orgId,
    p_file: input.fileId,
    p_ip: ctx.ip,
  });
  if (error) failFileDb(error, "remove_buddy_kit_file");
  if (typeof data === "string" && data) await removeObject(data);
  return { ok: true };
}
