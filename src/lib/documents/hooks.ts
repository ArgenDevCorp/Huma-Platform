/**
 * Documents-for-signature hooks (design 4.1). Status is re-derived with the organization's
 * today, so overdue rows turn `expired` at midnight without a refetch.
 */
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useMemo } from "react";
import type { DocCategorySlug } from "@/lib/doc-categories";
import {
  cancelDocumentFn,
  createDocumentFn,
  markDocumentSignedFn,
  remindDocumentFn,
} from "@/lib/documents.functions";
import { toFormData } from "@/lib/files/to-form-data";
import { downloadStoredFile, runFileAction } from "@/lib/files/hooks";
import { documentsKeys, documentsQueryOptions, filesKeys } from "@/lib/files/queries";
import type { DocumentRow } from "@/lib/files/types";
import { useActiveOrg, useModuleAccess, useOrgToday } from "@/lib/people/hooks";
import { deriveDocumentStatus } from "./status";

export { deriveDocumentStatus } from "./status";

const EMPTY: DocumentRow[] = [];

function useDocumentsQuery() {
  const { orgId } = useActiveOrg();
  const access = useModuleAccess();
  const enabled = access.documents !== "none";
  return { q: useQuery({ ...documentsQueryOptions(orgId), enabled }), enabled };
}

/**
 * All recipient rows of the organization, newest first (design 4.1: `DocumentRow[]`). Empty
 * while loading and without documents:view.
 */
export function useDocuments(): DocumentRow[] {
  const today = useOrgToday();
  const { q } = useDocumentsQuery();
  const raw = q.data?.rows ?? EMPTY;
  return useMemo(
    () => raw.map((r) => ({ ...r, status: deriveDocumentStatus(r, today) })),
    [raw, today],
  );
}

/** Loading / error state of the same query as `useDocuments` (addition to design 4.1). */
export function useDocumentsState(): { isLoading: boolean; error: unknown } {
  const { q, enabled } = useDocumentsQuery();
  return { isLoading: enabled && q.isLoading, error: q.error };
}

export type CreateDocumentInput = {
  name: string;
  category: DocCategorySlug;
  message?: string;
  dueDate?: string;
  /** Employee uuids. */
  recipientIds: string[];
  /** PDF only; optional (a send can exist without a stored file). */
  file?: File | null;
};

export function useDocumentActions() {
  const { orgId } = useActiveOrg();
  const queryClient = useQueryClient();

  return useMemo(() => {
    const invalidate = () => queryClient.invalidateQueries({ queryKey: documentsKeys.all(orgId) });

    return {
      create: async (input: CreateDocumentInput) => {
        const form = toFormData(
          {
            name: input.name,
            category: input.category,
            message: input.message || undefined,
            dueDate: input.dueDate || undefined,
            recipientIds: JSON.stringify(input.recipientIds),
          },
          input.file,
        );
        const result = await runFileAction(() => createDocumentFn({ data: form }));
        await invalidate();
        return result;
      },
      remind: async (recipientId: string) => {
        const result = await runFileAction(() => remindDocumentFn({ data: { recipientId } }));
        await invalidate();
        return result;
      },
      cancel: async (recipientId: string) => {
        const result = await runFileAction(() => cancelDocumentFn({ data: { recipientId } }));
        await invalidate();
        return result;
      },
      /** Also files the signed document in the employee record (server, same transaction). */
      markSigned: async (recipientId: string) => {
        const result = await runFileAction(() => markDocumentSignedFn({ data: { recipientId } }));
        await invalidate();
        await queryClient.invalidateQueries({ queryKey: filesKeys.all(orgId) });
        return result;
      },
      download: (recipientId: string) => downloadStoredFile("document_recipient", recipientId),
    };
  }, [orgId, queryClient]);
}

export type DocumentActions = ReturnType<typeof useDocumentActions>;
