/**
 * Document-template hooks (B16). Must be used under `/dashboard`. Permission helpers mirror the
 * server checks (the server and the RPCs decide; these only hide or disable controls).
 */
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useMemo } from "react";
import {
  archiveDocTemplateFn,
  archiveTemplateBlockFn,
  copyDocTemplateFn,
  createDocTemplateFn,
  discardDocTemplateDraftFn,
  publishDocTemplateFn,
  restoreDocTemplateVersionFn,
  saveDocTemplateDraftFn,
  saveTemplateBlockFn,
  updateDocTemplateFn,
} from "@/lib/doc-templates.functions";
import { useActiveOrg, useModuleAccess } from "@/lib/people/hooks";
import type { ModuleAccess } from "@/lib/people/types";
import {
  docTemplateQueryOptions,
  docTemplatesKeys,
  docTemplatesQueryOptions,
  generatedDocumentsQueryOptions,
  templateBlocksQueryOptions,
  type GeneratedFilter,
} from "./queries";
import type { DocCategorySlug } from "@/lib/doc-categories";
import type { DocDraft, DocLocale, TemplateBlockKind } from "./types";

const RANK = { none: 0, view: 1, edit: 2 } as const;
const has = (a: ModuleAccess, m: keyof ModuleAccess, l: "view" | "edit") => RANK[a[m]] >= RANK[l];

export type DocPermissions = {
  viewTemplates: boolean;
  editTemplates: boolean;
  /** documents:edit + records:view (decision 2). */
  generate: boolean;
  /** Save mode: records:edit or payroll:edit. */
  saveToRecord: boolean;
  /** Sensitive templates: records:edit. */
  sensitive: boolean;
  viewGenerated: boolean;
};

export function docPermissions(a: ModuleAccess): DocPermissions {
  const generate = has(a, "documents", "edit") && has(a, "records", "view");
  return {
    viewTemplates: has(a, "templates", "view"),
    editTemplates: has(a, "templates", "edit"),
    generate,
    saveToRecord: generate && (has(a, "records", "edit") || has(a, "payroll", "edit")),
    sensitive: generate && has(a, "records", "edit"),
    viewGenerated: has(a, "documents", "view") || has(a, "records", "view"),
  };
}

export function useDocPermissions(): DocPermissions {
  return docPermissions(useModuleAccess());
}

export function useDocTemplates(locale: DocLocale) {
  const { orgId } = useActiveOrg();
  const p = useDocPermissions();
  const enabled = Boolean(orgId) && (p.viewTemplates || p.generate);
  return useQuery({ ...docTemplatesQueryOptions(orgId, locale), enabled });
}

export function useDocTemplate(templateId: string) {
  const { orgId } = useActiveOrg();
  return useQuery({ ...docTemplateQueryOptions(orgId, templateId), enabled: Boolean(orgId) });
}

export function useTemplateBlocks(enabled = true) {
  const { orgId } = useActiveOrg();
  return useQuery({ ...templateBlocksQueryOptions(orgId), enabled: enabled && Boolean(orgId) });
}

export function useGeneratedDocuments(filter: GeneratedFilter, enabled = true) {
  const { orgId } = useActiveOrg();
  return useQuery({
    ...generatedDocumentsQueryOptions(orgId, filter),
    enabled: enabled && Boolean(orgId),
  });
}

export function useDocTemplateActions() {
  const { orgId } = useActiveOrg();
  const queryClient = useQueryClient();
  return useMemo(() => {
    const after = async <T>(call: Promise<T>): Promise<T> => {
      try {
        return await call;
      } finally {
        await queryClient.invalidateQueries({ queryKey: docTemplatesKeys.all(orgId) });
      }
    };
    return {
      create: (data: {
        name: string;
        description?: string;
        category: DocCategorySlug;
        defaultLocale: DocLocale;
      }) => after(createDocTemplateFn({ data })),
      copy: (sourceKey: string, locale: DocLocale) =>
        after(copyDocTemplateFn({ data: { sourceKey, locale } })),
      update: (
        templateId: string,
        fields: Partial<{
          name: string;
          description: string;
          category: DocCategorySlug;
          defaultLocale: DocLocale;
        }>,
      ) => after(updateDocTemplateFn({ data: { templateId, fields } })),
      saveDraft: (templateId: string, draft: DocDraft, expectedRevision: number | null) =>
        after(saveDocTemplateDraftFn({ data: { templateId, draft, expectedRevision } })),
      publish: (templateId: string, expectedRevision: number) =>
        after(publishDocTemplateFn({ data: { templateId, expectedRevision } })),
      discard: (templateId: string) => after(discardDocTemplateDraftFn({ data: { templateId } })),
      restore: (templateId: string, versionId: string, expectedRevision: number | null) =>
        after(restoreDocTemplateVersionFn({ data: { templateId, versionId, expectedRevision } })),
      archive: (templateId: string, archived: boolean) =>
        after(archiveDocTemplateFn({ data: { templateId, archived } })),
      saveBlock: (
        id: string | null,
        payload: { key: string; kind: TemplateBlockKind; name: string; body: string },
      ) => after(saveTemplateBlockFn({ data: { id, payload } })),
      archiveBlock: (id: string, archived: boolean) =>
        after(archiveTemplateBlockFn({ data: { id, archived } })),
    };
  }, [orgId, queryClient]);
}

/** Browser download of a base64 PDF as an attachment (never opened in an iframe). */
export function downloadBase64Pdf(fileName: string, base64: string) {
  const bin = atob(base64);
  const bytes = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
  const url = URL.createObjectURL(new Blob([bytes], { type: "application/pdf" }));
  const a = document.createElement("a");
  a.href = url;
  a.download = fileName;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 10_000);
}
