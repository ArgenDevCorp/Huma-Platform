/**
 * B21 decision 20 (a): deletes users pre-created for an OAuth acceptance that never finished
 * (mark `huma_placeholder`, older than 24 h, without membership or portal account). Hourly,
 * at most 50 per run. Sends no mail.
 */
import { createAdminClient } from "../supabase";
import { writeAudit } from "./audit";

export type JanitorDeps = {
  stale: (limit: number) => Promise<string[]>;
  deleteUser: (userId: string) => Promise<boolean>;
  audit: (userId: string) => Promise<void>;
};

export const PLACEHOLDER_BATCH = 50;

export function defaultJanitorDeps(): JanitorDeps {
  const admin = createAdminClient();
  return {
    stale: async (limit) => {
      const { data, error } = await admin.rpc("auth_stale_placeholders", { p_limit: limit });
      if (error) throw new Error(`auth_stale_placeholders ${error.code ?? ""}`.trim());
      return ((data ?? []) as unknown[]).filter((v): v is string => typeof v === "string");
    },
    deleteUser: async (userId) => {
      const { error } = await admin.auth.admin.deleteUser(userId);
      if (error) console.error("auth.placeholders.delete_failed", error.code);
      return !error;
    },
    audit: (userId) =>
      writeAudit({ action: "auth.placeholder_purged", targetType: "user", targetId: userId }),
  };
}

export async function purgeStalePlaceholders(deps: JanitorDeps): Promise<number> {
  const ids = (await deps.stale(PLACEHOLDER_BATCH)).slice(0, PLACEHOLDER_BATCH);
  let deleted = 0;
  for (const id of ids) {
    if (await deps.deleteUser(id)) {
      deleted += 1;
      await deps.audit(id);
    }
  }
  return deleted;
}
