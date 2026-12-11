/** Query keys (always scoped by organization) and queryOptions factories (design 3.1). */
import { queryOptions } from "@tanstack/react-query";
import {
  getEmployeeDetailFn,
  getEmployeeOverviewFn,
  getMyAccessFn,
  getChecklistTemplateFn,
  getOrgCatalogFn,
  listChecklistsFn,
  listDraftsFn,
  listPeoplePageFn,
  listRosterFn,
  previewNextFileNumberFn,
} from "@/lib/people.functions";
import type { PeoplePageInput } from "./schemas";
import type { ChecklistKind } from "./types";

export const peopleKeys = {
  all: (orgId: string) => ["people", orgId] as const,
  roster: (orgId: string) => ["people", orgId, "roster"] as const,
  peoplePage: (orgId: string, input: PeoplePageInput) =>
    ["people", orgId, "people-page", input] as const,
  employeeOverview: (orgId: string, employeeId: string) =>
    ["people", orgId, "employee-overview", employeeId] as const,
  employeeSensitive: (orgId: string, employeeId: string) =>
    ["people", orgId, "employee-sensitive", employeeId] as const,
  catalog: (orgId: string) => ["people", orgId, "catalog"] as const,
  access: (orgId: string) => ["people", orgId, "access"] as const,
  employee: (orgId: string, employeeId: string) =>
    ["people", orgId, "employee", employeeId] as const,
  drafts: (orgId: string) => ["people", orgId, "drafts"] as const,
  nextFileNumber: (orgId: string) => ["people", orgId, "next-file-number"] as const,
  checklists: (orgId: string, kind: ChecklistKind) =>
    ["people", orgId, "checklists", kind] as const,
  checklist: (orgId: string, kind: ChecklistKind, employeeId: string) =>
    ["people", orgId, "checklist", kind, employeeId] as const,
  checklistTemplate: (orgId: string, kind: ChecklistKind) =>
    ["people", orgId, "checklist-template", kind] as const,
};

export const rosterQueryOptions = (orgId: string) =>
  queryOptions({ queryKey: peopleKeys.roster(orgId), queryFn: () => listRosterFn() });

export const accessQueryOptions = (orgId: string) =>
  queryOptions({ queryKey: peopleKeys.access(orgId), queryFn: () => getMyAccessFn() });

export const peoplePageQueryOptions = (orgId: string, input: PeoplePageInput) =>
  queryOptions({
    queryKey: peopleKeys.peoplePage(orgId, input),
    queryFn: () => listPeoplePageFn({ data: input }),
  });

export const employeeOverviewQueryOptions = (orgId: string, employeeId: string) =>
  queryOptions({
    queryKey: peopleKeys.employeeOverview(orgId, employeeId),
    queryFn: () => getEmployeeOverviewFn({ data: { employeeId } }),
  });

export const catalogQueryOptions = (orgId: string) =>
  queryOptions({ queryKey: peopleKeys.catalog(orgId), queryFn: () => getOrgCatalogFn() });

export const employeeQueryOptions = (orgId: string, employeeId: string) =>
  queryOptions({
    queryKey: peopleKeys.employee(orgId, employeeId),
    queryFn: () => getEmployeeDetailFn({ data: { employeeId } }),
  });

export const draftsQueryOptions = (orgId: string) =>
  queryOptions({ queryKey: peopleKeys.drafts(orgId), queryFn: () => listDraftsFn() });

export const nextFileNumberQueryOptions = (orgId: string) =>
  queryOptions({
    queryKey: peopleKeys.nextFileNumber(orgId),
    queryFn: () => previewNextFileNumberFn(),
  });

export const checklistsQueryOptions = (orgId: string, kind: ChecklistKind) =>
  queryOptions({
    queryKey: peopleKeys.checklists(orgId, kind),
    queryFn: () => listChecklistsFn({ data: { kind } }),
  });

/** PL-07: the company template of a kind (or the built-in default in the company language). */
export const checklistTemplateQueryOptions = (orgId: string, kind: ChecklistKind) =>
  queryOptions({
    queryKey: peopleKeys.checklistTemplate(orgId, kind),
    queryFn: () => getChecklistTemplateFn({ data: { kind } }),
  });
