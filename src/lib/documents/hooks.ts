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
  issueSignatureLinkFn,
  listSignatureEventsFn,
  markDocumentSignedOfflineFn,
  previewSignatureRecipientsFn,
  remindDocumentFn,
  sendDocumentForSignatureFn,
} from "@/lib/documents.functions";
import { toFormData } from "@/lib/files/to-form-data";
import { downloadStoredFile, runFileAction } from "@/lib/files/hooks";
import { documentsKeys, documentsQueryOptions, filesKeys } from "@/lib/files/queries";
import type { DocumentRow } from "@/lib/files/types";
import { useActiveOrg, useModuleAccess, useOrgToday } from "@/lib/people/hooks";
import type { SignatureEventRow } from "@/lib/signatures/types";
import { runDocumentAction } from "./errors";
import { deriveDocumentStatus } from "./status";

export { deriveDocumentStatus } from "./status";
export { DocumentActionError, documentErrorKey } from "./errors";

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

export type SendForSignatureInput = {
  name: string;
  category: DocCategorySlug;
  message?: string;
  dueDate?: string;
  /** Employee uuids (only those with a mail: see `preview`). */
  recipientIds: string[];
  /** Link validity (1..90 days). */
  expiresInDays: number;
  /** PDF, required: its SHA-256 is what the employee acknowledges. */
  file: File;
};

const eventsKey = (orgId: string, recipientId: string) =>
  [...documentsKeys.all(orgId), "events", recipientId] as const;

/** Signature timeline of one recipient (IP and user agent only with documents:edit). */
export function useSignatureEvents(recipientId: string | null) {
  const { orgId } = useActiveOrg();
  const access = useModuleAccess();
  const q = useQuery({
    queryKey: eventsKey(orgId, recipientId ?? ""),
    queryFn: async (): Promise<SignatureEventRow[]> =>
      (
        await runDocumentAction(() =>
          listSignatureEventsFn({ data: { recipientId: recipientId ?? "" } }),
        )
      ).events,
    enabled: !!recipientId && access.documents !== "none",
  });
  return { events: q.data ?? [], isLoading: q.isLoading && !!recipientId, error: q.error };
}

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
        const result = await runDocumentAction(() => remindDocumentFn({ data: { recipientId } }));
        await invalidate();
        return result;
      },
      cancel: async (recipientId: string) => {
        const result = await runDocumentAction(() => cancelDocumentFn({ data: { recipientId } }));
        await invalidate();
        return result;
      },
      /** Who of the chosen employees has no mail (excluded) or receives at the personal one. */
      preview: async (employeeIds: string[]) =>
        (
          await runDocumentAction(() =>
            previewSignatureRecipientsFn({ data: { employeeIds: employeeIds.slice(0, 200) } }),
          )
        ).rows,
      sendForSignature: async (input: SendForSignatureInput) => {
        const form = toFormData(
          {
            name: input.name,
            category: input.category,
            message: input.message || undefined,
            dueDate: input.dueDate || undefined,
            recipientIds: JSON.stringify(input.recipientIds),
            expiresInDays: String(input.expiresInDays),
          },
          input.file,
        );
        const result = await runDocumentAction(() => sendDocumentForSignatureFn({ data: form }));
        await invalidate();
        return result;
      },
      /** New personal link (old one revoked) and request mail. */
      reissueLink: async (recipientId: string, expiresInDays = 30) => {
        const result = await runDocumentAction(() =>
          issueSignatureLinkFn({ data: { recipientId, expiresInDays } }),
        );
        await invalidate();
        return result;
      },
      /** Signed on paper: the scan (PDF or image) is mandatory and goes to the record. */
      markSignedOffline: async (recipientId: string, file: File) => {
        const form = toFormData({ recipientId }, file);
        const result = await runDocumentAction(() => markDocumentSignedOfflineFn({ data: form }));
        await invalidate();
        return result;
      },
      download: (recipientId: string) => downloadStoredFile("document_recipient", recipientId),
      downloadEvidence: (recipientId: string) =>
        downloadStoredFile("signature_evidence", recipientId),
      downloadOfflineScan: (recipientId: string) =>
        downloadStoredFile("signature_offline", recipientId),
    };
  }, [orgId, queryClient]);
}

export type DocumentActions = ReturnType<typeof useDocumentActions>;
