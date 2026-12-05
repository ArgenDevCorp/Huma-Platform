/**
 * Records files hooks (design 4.1). Must be used under the `/dashboard` route (org id and
 * module access come from its loader). Uploaded files are never rendered on the app origin:
 * `download` sends the browser to a 60-second signed URL on the Supabase origin.
 */
import { useQuery, useQueryClient, type QueryClient } from "@tanstack/react-query";
import { useMemo } from "react";
import type { DocCategorySlug } from "@/lib/doc-categories";
import {
  createEmployeeFolderFn,
  getFileDownloadUrlFn,
  uploadEmployeeFileFn,
} from "@/lib/files.functions";
import { useActiveOrg, useModuleAccess } from "@/lib/people/hooks";
import { toFormData } from "./to-form-data";
import { employeeFilesQueryOptions, filesKeys } from "./queries";
import {
  fileErrorCode,
  type EmployeeFileRow,
  type EmployeeFolderRow,
  type FileErrorCode,
} from "./types";

export class FileActionError extends Error {
  constructor(
    public readonly code: FileErrorCode,
    options?: { cause?: unknown },
  ) {
    super(code, options);
    this.name = "FileActionError";
  }
}

/** Runs a server call and rethrows failures as `FileActionError` (message = code). */
export async function runFileAction<T>(call: () => Promise<T>): Promise<T> {
  try {
    return await call();
  } catch (error) {
    throw new FileActionError(fileErrorCode(error), { cause: error });
  }
}

const EMPTY: { files: EmployeeFileRow[]; folders: EmployeeFolderRow[] } = {
  files: [],
  folders: [],
};

/** Files and custom folders of one employee. Disabled without records:view or an id. */
export function useEmployeeFiles(employeeId: string | null | undefined) {
  const { orgId } = useActiveOrg();
  const access = useModuleAccess();
  const enabled = Boolean(employeeId) && access.records !== "none";
  const q = useQuery({ ...employeeFilesQueryOptions(orgId, employeeId ?? ""), enabled });
  const data = q.data ?? EMPTY;
  return {
    files: data.files,
    folders: data.folders,
    isLoading: enabled && q.isLoading,
    error: q.error,
  };
}

/** One-off read (e.g. the record sheet), through the query cache. */
export function fetchEmployeeFiles(queryClient: QueryClient, orgId: string, employeeId: string) {
  return runFileAction(() => queryClient.fetchQuery(employeeFilesQueryOptions(orgId, employeeId)));
}

export type UploadEmployeeFileInput = {
  employeeId: string;
  name: string;
  /** Default folder slug, or `folderId` of a custom folder (exactly one). */
  category?: DocCategorySlug;
  folderId?: string;
  file: File;
};

export type DownloadKind =
  | "employee_file"
  | "document_recipient"
  | "signature_evidence"
  | "signature_offline";

/** Asks the server for a signed URL and navigates to it (never cached, never stored). */
export async function downloadStoredFile(kind: DownloadKind, id: string): Promise<void> {
  const { url } = await runFileAction(() => getFileDownloadUrlFn({ data: { kind, id } }));
  window.location.assign(url);
}

export function useFileActions() {
  const { orgId } = useActiveOrg();
  const queryClient = useQueryClient();

  return useMemo(() => {
    const invalidate = (employeeId: string) =>
      queryClient.invalidateQueries({ queryKey: filesKeys.employee(orgId, employeeId) });

    return {
      uploadEmployeeFile: async (input: UploadEmployeeFileInput) => {
        const form = toFormData(
          {
            employeeId: input.employeeId,
            name: input.name,
            category: input.category,
            folderId: input.folderId,
          },
          input.file,
        );
        const result = await runFileAction(() => uploadEmployeeFileFn({ data: form }));
        await invalidate(input.employeeId);
        return result.file;
      },
      createFolder: async (employeeId: string, name: string) => {
        const result = await runFileAction(() =>
          createEmployeeFolderFn({ data: { employeeId, name } }),
        );
        await invalidate(employeeId);
        return result.folder;
      },
      download: downloadStoredFile,
    };
  }, [orgId, queryClient]);
}

export type FileActions = ReturnType<typeof useFileActions>;
