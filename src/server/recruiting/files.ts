import { setResponseStatus } from "@tanstack/react-start/server";
import { z } from "zod";
import { FILE_SCAN_STATUSES } from "@/lib/files/types";
import { FileError, mapFileDbError } from "@/server/files/errors";
import { sanitizeFileName } from "@/server/files/sanitize";
import {
  recruitingCvObjectPath,
  removeObject,
  signDownload,
  uploadObject,
} from "@/server/files/storage";
import { rpcFile, validateUpload } from "@/server/files/upload";
import type { PeopleContext } from "@/server/people/context";
import { createAdminClient } from "@/server/supabase";

type ApplicationRef = { jobId: string; applicationId: string };

const cvRowSchema = z.object({
  id: z.string().uuid(),
  scan_status: z.enum(FILE_SCAN_STATUSES),
});

function applicationArgs(context: PeopleContext, input: ApplicationRef) {
  return {
    p_org: context.orgId,
    p_job: input.jobId,
    p_application: input.applicationId,
  };
}

export async function getRecruitingCv(context: PeopleContext, input: ApplicationRef) {
  const { data, error } = await context.db
    .rpc("get_recruiting_cv", applicationArgs(context, input))
    .maybeSingle();
  if (error) throw new FileError(mapFileDbError(error));
  if (!data) return null;
  const { id, scan_status: scanStatus } = cvRowSchema.parse(data);
  return { id, scanStatus };
}

export async function uploadRecruitingCv(
  context: PeopleContext,
  input: ApplicationRef & { file: File },
) {
  const { error: forbidden } = await context.db.rpc(
    "authorize_recruiting_cv_upload",
    applicationArgs(context, input),
  );
  if (forbidden) throw new FileError(mapFileDbError(forbidden));

  const upload = await validateUpload(input.file, ["pdf"]);
  const path = recruitingCvObjectPath(context.orgId, upload.id);
  const admin = createAdminClient();
  await uploadObject(path, upload.bytes, upload.mime);

  const { data, error } = await admin
    .rpc("register_recruiting_cv", {
      p_job: input.jobId,
      p_application: input.applicationId,
      p_actor: context.userId,
      p_file: rpcFile(upload),
    })
    .single()
    .then(
      (result) => result,
      () => ({ data: null, error: { code: "", message: "" } }),
    );
  if (error) {
    if (/^(?:22\w{3}|23\w{3}|40001|42501|P000[12])$/.test(error.code)) {
      // These SQL errors guarantee rollback of this registration.
      await removeObject(path);
    } else {
      // A transport failure can occur after commit. Retention can reconcile the path by file ID.
      console.error("recruiting.cv registration outcome unknown", path, error.code);
    }
    throw new FileError(mapFileDbError(error));
  }
  const result = cvRowSchema.safeParse(data);
  if (!result.success || result.data.id !== upload.id) {
    console.error("recruiting.cv registration result invalid", path);
    throw new FileError("failed");
  }
  return { id: result.data.id, scanStatus: result.data.scan_status };
}

const downloadRowSchema = z.object({
  object_path: z.string(),
  download_name: z.string(),
  mime_type: z.literal("application/pdf"),
});

export async function getRecruitingCvDownloadUrl(context: PeopleContext, input: ApplicationRef) {
  const { data, error } = await context.db
    .rpc("authorize_recruiting_cv_download", {
      ...applicationArgs(context, input),
      p_ip: context.ip,
    })
    .single();
  if (error?.code === "P0001" && error.message === "file_not_ready") {
    setResponseStatus(409);
    throw new Error("file_not_ready");
  }
  if (error) throw new FileError(mapFileDbError(error));
  const row = downloadRowSchema.safeParse(data);
  if (!row.success) throw new FileError("failed");

  const path = recruitingCvObjectPath(context.orgId, row.data.object_path.split("/").at(-1) ?? "");
  if (row.data.object_path !== path) throw new FileError("not_found");
  return signDownload(path, sanitizeFileName(row.data.download_name, "pdf"));
}
