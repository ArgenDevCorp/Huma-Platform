/**
 * Per-organization keys in `public.org_keys` (docs/B10-ENCRYPTION.md §4.2). Users have no
 * access to the table: it is read with the secret key, and callers must have checked the
 * permission (or the public token) first. Unwrapped keys live only in this isolate's memory,
 * as non-extractable CryptoKeys, for five minutes.
 */
import type { SupabaseClient } from "@supabase/supabase-js";
import { serverEnv } from "../env";
import { EncryptionUnavailableError } from "./errors";
import {
  KEY_BYTES,
  keyAad,
  masterWrappersFrom,
  wrapperFor,
  type KeyPurpose,
  type MasterKeyConfig,
  type MasterWrappers,
} from "./keys";

export type OrgKeyRow = {
  purpose: KeyPurpose;
  version: number;
  kek_id: string;
  wrapped_key: string;
  status: "active" | "retired";
};

export type OrgKeyring = {
  organizationId: string;
  /** Active DEK: every new envelope uses it. */
  data: { version: number; key: CryptoKey };
  /** Active IK (blind index). */
  index: { version: number; key: CryptoKey };
  /** DEK of any version present in org_keys (active or retired), or null. */
  dataKey(version: number): Promise<CryptoKey | null>;
};

export const KEY_CACHE_TTL_MS = 5 * 60_000;

// ---------------------------------------------------------------------------
// Master key from the Worker secrets
// ---------------------------------------------------------------------------

let wrappersCache: { config: string; wrappers: Promise<MasterWrappers> } | null = null;

function envMasterConfig(): MasterKeyConfig {
  return {
    key: serverEnv.dataMasterKey,
    keyId: serverEnv.dataMasterKeyId,
    previousKey: serverEnv.dataMasterKeyPrevious,
    previousKeyId: serverEnv.dataMasterKeyPreviousId,
  };
}

/** Wrappers built from DATA_MASTER_KEY[_ID] (+ _PREVIOUS). Rejects with EncryptionUnavailableError. */
export function serverMasterWrappers(): Promise<MasterWrappers> {
  const config = envMasterConfig();
  if (!config.key) return Promise.reject(new EncryptionUnavailableError());
  const fingerprint = JSON.stringify(config);
  if (wrappersCache?.config !== fingerprint) {
    const wrappers = masterWrappersFrom(config);
    // A rejected build is not cached.
    wrappers.catch(() => {
      if (wrappersCache?.wrappers === wrappers) wrappersCache = null;
    });
    wrappersCache = { config: fingerprint, wrappers };
  }
  return wrappersCache.wrappers;
}

/** `ok` when a well-formed master key is configured (for /api/health; reveals nothing else). */
export async function encryptionStatus(): Promise<"ok" | "missing"> {
  try {
    await serverMasterWrappers();
    return "ok";
  } catch {
    return "missing";
  }
}

// ---------------------------------------------------------------------------
// Keyring
// ---------------------------------------------------------------------------

type CacheEntry = { expires: number; ring: Promise<OrgKeyring | null> };
const ringCache = new Map<string, CacheEntry>();

/** Clears the in-memory key cache (tests, rotation scripts). */
export function clearKeyCache(): void {
  ringCache.clear();
  wrappersCache = null;
}

async function readRows(db: SupabaseClient, organizationId: string): Promise<OrgKeyRow[]> {
  const { data, error } = await db
    .from("org_keys")
    .select("purpose, version, kek_id, wrapped_key, status")
    .eq("organization_id", organizationId)
    .returns<OrgKeyRow[]>();
  if (error) {
    console.error("crypto: org_keys read failed", error.code);
    throw new EncryptionUnavailableError();
  }
  return data ?? [];
}

async function createRows(
  db: SupabaseClient,
  wrappers: MasterWrappers,
  organizationId: string,
): Promise<OrgKeyRow[]> {
  const dek = crypto.getRandomValues(new Uint8Array(KEY_BYTES));
  const ik = crypto.getRandomValues(new Uint8Array(KEY_BYTES));
  try {
    const [dataWrapped, indexWrapped] = await Promise.all([
      wrappers.current.wrap(dek, keyAad(organizationId, "data", 1)),
      wrappers.current.wrap(ik, keyAad(organizationId, "index", 1)),
    ]);
    const { data, error } = await db.rpc("create_org_keys", {
      p_org: organizationId,
      p_data_wrapped: dataWrapped,
      p_index_wrapped: indexWrapped,
      p_kek_id: wrappers.current.id,
    });
    if (error) {
      console.error("crypto: create_org_keys failed", error.code);
      throw new EncryptionUnavailableError();
    }
    // Whatever the database kept: if another Worker won the race, its keys (never ours).
    return (data as OrgKeyRow[] | null) ?? [];
  } finally {
    dek.fill(0);
    ik.fill(0);
  }
}

/**
 * Builds the keyring from the rows. Rows exist but cannot be unwrapped (wrong or rotated KEK,
 * tampered row) → EncryptionUnavailableError: never treated as "no keys".
 */
export async function keyringFromRows(
  wrappers: MasterWrappers,
  organizationId: string,
  rows: OrgKeyRow[],
): Promise<OrgKeyring | null> {
  const activeData = rows.find((r) => r.purpose === "data" && r.status === "active");
  const activeIndex = rows.find((r) => r.purpose === "index" && r.status === "active");
  if (!activeData || !activeIndex) return null;
  const unwrap = (r: OrgKeyRow) =>
    wrapperFor(wrappers, r.kek_id).unwrap(
      r.wrapped_key,
      keyAad(organizationId, r.purpose, r.version),
      r.purpose,
    );
  const [dataKey, indexKey] = await Promise.all([unwrap(activeData), unwrap(activeIndex)]);
  const dataKeys = new Map<number, Promise<CryptoKey>>([
    [activeData.version, Promise.resolve(dataKey)],
  ]);
  return {
    organizationId,
    data: { version: activeData.version, key: dataKey },
    index: { version: activeIndex.version, key: indexKey },
    async dataKey(version) {
      let key = dataKeys.get(version);
      if (!key) {
        const row = rows.find((r) => r.purpose === "data" && r.version === version);
        if (!row) return null;
        key = unwrap(row);
        dataKeys.set(version, key);
      }
      return key;
    },
  };
}

async function loadKeyring(
  db: SupabaseClient,
  wrappers: MasterWrappers,
  organizationId: string,
  create: boolean,
): Promise<OrgKeyring | null> {
  let rows = await readRows(db, organizationId);
  const hasActive =
    rows.some((r) => r.purpose === "data" && r.status === "active") &&
    rows.some((r) => r.purpose === "index" && r.status === "active");
  if (!hasActive) {
    if (!create) return null;
    rows = await createRows(db, wrappers, organizationId);
  }
  const ring = await keyringFromRows(wrappers, organizationId, rows);
  if (!ring && create) throw new EncryptionUnavailableError();
  return ring;
}

export type KeyringOptions = {
  /** Create the org's keys when it has none (first sensitive write). */
  create?: boolean;
  /** Skip the cache (e.g. an envelope names a version the cached ring does not know). */
  fresh?: boolean;
  /** Master key wrappers; defaults to the Worker secrets. Scripts pass their own (no cache). */
  wrappers?: MasterWrappers;
};

/**
 * Keys of an organization. `db` must use the secret key (service role). Returns null when the
 * org has no keys yet and `create` is false. Throws EncryptionUnavailableError without a usable
 * master key.
 */
export async function getOrgKeyring(
  db: SupabaseClient,
  organizationId: string,
  options: KeyringOptions = {},
): Promise<OrgKeyring | null> {
  const wrappers = options.wrappers ?? (await serverMasterWrappers());
  const now = Date.now();
  const cached = options.wrappers || options.fresh ? undefined : ringCache.get(organizationId);
  if (cached && cached.expires > now) {
    const ring = await cached.ring;
    if (ring || !options.create) return ring;
  }
  const ring = loadKeyring(db, wrappers, organizationId, options.create === true);
  if (!options.wrappers) {
    const entry = { expires: now + KEY_CACHE_TTL_MS, ring };
    ringCache.set(organizationId, entry);
    // Neither failures nor "no keys yet" are cached: another isolate may create them.
    const drop = () => {
      if (ringCache.get(organizationId) === entry) ringCache.delete(organizationId);
    };
    ring.then((r) => (r ? undefined : drop()), drop);
  }
  return ring;
}
