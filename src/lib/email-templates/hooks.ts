/**
 * Templates hooks (B4 T5). Must be used under `/dashboard` (active organization from its
 * context). Query keys are scoped by organization.
 */
import { queryOptions, useQuery, useQueryClient } from "@tanstack/react-query";
import { useMemo } from "react";
import {
  archiveEmailTemplateFn,
  createEmailTemplateFn,
  listEmailHistoryFn,
  listEmailTemplatesFn,
  sendEmailTemplateFn,
  updateEmailTemplateFn,
} from "@/lib/email-templates.functions";
import { useActiveOrg, useModuleAccess } from "@/lib/people/hooks";
import type { EmailRecipient, EmailTemplatesList, TemplateRef } from "./types";

export const emailTemplatesKeys = {
  all: (orgId: string) => ["email-templates", orgId] as const,
  list: (orgId: string) => ["email-templates", orgId, "list"] as const,
  history: (orgId: string) => ["email-templates", orgId, "history"] as const,
};

export const emailTemplatesQueryOptions = (orgId: string) =>
  queryOptions({
    queryKey: emailTemplatesKeys.list(orgId),
    queryFn: () => listEmailTemplatesFn(),
  });

export const emailHistoryQueryOptions = (orgId: string) =>
  queryOptions({
    queryKey: emailTemplatesKeys.history(orgId),
    queryFn: () => listEmailHistoryFn({ data: {} }),
    refetchOnWindowFocus: true,
  });

const EMPTY: EmailTemplatesList = { templates: [], catalog: [] };

/** Templates of the company plus the catalog entries not copied yet. Needs templates:view. */
export function useEmailTemplates() {
  const { orgId } = useActiveOrg();
  const enabled = useModuleAccess().templates !== "none" && Boolean(orgId);
  const q = useQuery({ ...emailTemplatesQueryOptions(orgId), enabled });
  return {
    data: q.data ?? EMPTY,
    isLoading: enabled && q.isLoading,
    error: q.error,
    refetch: q.refetch,
  };
}

/** Send history (owner/admin; pass `enabled = false` for anyone else). */
export function useEmailHistory(enabled: boolean) {
  const { orgId } = useActiveOrg();
  return useQuery({ ...emailHistoryQueryOptions(orgId), enabled: enabled && Boolean(orgId) });
}

export type TemplateFieldsInput = { name: string; subject: string; body: string };

export function useEmailTemplateActions() {
  const { orgId } = useActiveOrg();
  const queryClient = useQueryClient();

  return useMemo(() => {
    const invalidate = () =>
      queryClient.invalidateQueries({ queryKey: emailTemplatesKeys.all(orgId) });
    const after = async <T>(call: Promise<T>): Promise<T> => {
      try {
        return await call;
      } finally {
        await invalidate();
      }
    };
    return {
      create: (fields: TemplateFieldsInput) => after(createEmailTemplateFn({ data: fields })),
      update: (ref: TemplateRef, fields: TemplateFieldsInput) =>
        after(updateEmailTemplateFn({ data: { ref, fields } })),
      archive: (ref: TemplateRef) => after(archiveEmailTemplateFn({ data: { ref } })),
      send: (
        ref: TemplateRef,
        recipients: EmailRecipient[],
        params?: { eventDate?: string; eventTitle?: string },
      ) => after(sendEmailTemplateFn({ data: { ref, recipients, params } })),
    };
  }, [orgId, queryClient]);
}
