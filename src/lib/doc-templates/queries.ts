/** Query keys and options of document templates (B16). Scoped by organization. */
import { queryOptions } from "@tanstack/react-query";
import {
  getDocTemplateFn,
  getGenerationJobFn,
  listDocTemplatesFn,
  listGeneratedDocumentsFn,
  listOpenGenerationJobsFn,
  listTemplateBlocksFn,
} from "@/lib/doc-templates.functions";
import type { DocLocale } from "./types";

export const docTemplatesKeys = {
  all: (orgId: string) => ["doc-templates", orgId] as const,
  list: (orgId: string, locale: DocLocale) => ["doc-templates", orgId, "list", locale] as const,
  detail: (orgId: string, id: string) => ["doc-templates", orgId, "detail", id] as const,
  blocks: (orgId: string) => ["doc-templates", orgId, "blocks"] as const,
  generated: (orgId: string, filter: string) =>
    ["doc-templates", orgId, "generated", filter] as const,
  job: (orgId: string, id: string) => ["doc-templates", orgId, "job", id] as const,
  openJobs: (orgId: string) => ["doc-templates", orgId, "open-jobs"] as const,
};

export const docTemplatesQueryOptions = (orgId: string, locale: DocLocale) =>
  queryOptions({
    queryKey: docTemplatesKeys.list(orgId, locale),
    queryFn: () => listDocTemplatesFn({ data: { locale } }),
  });

export const docTemplateQueryOptions = (orgId: string, templateId: string) =>
  queryOptions({
    queryKey: docTemplatesKeys.detail(orgId, templateId),
    queryFn: () => getDocTemplateFn({ data: { templateId } }),
  });

export const templateBlocksQueryOptions = (orgId: string) =>
  queryOptions({
    queryKey: docTemplatesKeys.blocks(orgId),
    queryFn: () => listTemplateBlocksFn(),
  });

export type GeneratedFilter = { templateId?: string; employeeId?: string; jobId?: string };

export const generatedDocumentsQueryOptions = (orgId: string, filter: GeneratedFilter) =>
  queryOptions({
    queryKey: docTemplatesKeys.generated(orgId, JSON.stringify(filter)),
    queryFn: () => listGeneratedDocumentsFn({ data: filter }),
  });

export const generationJobQueryOptions = (orgId: string, jobId: string) =>
  queryOptions({
    queryKey: docTemplatesKeys.job(orgId, jobId),
    queryFn: () => getGenerationJobFn({ data: { jobId } }),
  });

export const openGenerationJobsQueryOptions = (orgId: string) =>
  queryOptions({
    queryKey: docTemplatesKeys.openJobs(orgId),
    queryFn: () => listOpenGenerationJobsFn(),
  });
