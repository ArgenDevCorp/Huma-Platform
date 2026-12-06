/**
 * Object removal after deleting payslip file rows (decision 48). The RPC already queued every
 * path in `private.payslip_object_trash`; here we try to remove them now and clear the ones
 * that went away. What fails stays queued for `payslips.purge_drafts`.
 */
import type { SupabaseClient } from "@supabase/supabase-js";
import { ORG_FILES_BUCKET } from "../files/storage";
import { createAdminClient } from "../supabase";

const PATH = /^[0-9a-f-]{36}\/payslips\/[0-9a-f-]{36}$/;

export async function removePayslipObjects(paths: readonly string[]): Promise<number> {
  const valid = [...new Set(paths.filter((p) => PATH.test(p)))];
  if (valid.length === 0) return 0;
  const admin = createAdminClient() as unknown as SupabaseClient;
  const done: string[] = [];
  for (let i = 0; i < valid.length; i += 100) {
    const chunk = valid.slice(i, i + 100);
    try {
      const { error } = await admin.storage.from(ORG_FILES_BUCKET).remove(chunk);
      if (error) {
        console.warn("payslips.object_remove_failed", chunk.length);
        continue;
      }
      done.push(...chunk);
    } catch {
      console.warn("payslips.object_remove_failed", chunk.length);
    }
  }
  if (done.length > 0) {
    const { error } = await admin.rpc("payslip_trash_done", { p_paths: done });
    if (error) console.warn("payslips.trash_done_failed", error.code ?? "error");
  }
  return done.length;
}
