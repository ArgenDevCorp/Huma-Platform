/** Absence request query keys (B14 part B). Portal keys live under "portal" (cleared on logout). */
import { queryOptions } from "@tanstack/react-query";
import {
  getAbsenceRequestSettingsFn,
  getApprovalContextFn,
  getPortalAbsenceOverviewFn,
  hrAbsenceRequestContextFn,
  hrListAbsenceRequestsFn,
  hrListDelegationsFn,
  listMyApprovalsFn,
  listMyDelegationsFn,
  myTeamAbsencesFn,
} from "@/lib/absence-requests.functions";
import type { z } from "zod";
import type { hrFiltersInput } from "./schemas";

type HrFilters = z.input<typeof hrFiltersInput>;

export const absenceRequestKeys = {
  portal: (orgId: string) => ["portal", orgId, "absence-requests"] as const,
  overview: (orgId: string, year: number) =>
    ["portal", orgId, "absence-requests", "overview", year] as const,
  approvals: (orgId: string) => ["portal", orgId, "absence-requests", "approvals"] as const,
  context: (orgId: string, id: string) =>
    ["portal", orgId, "absence-requests", "context", id] as const,
  delegations: (orgId: string) => ["portal", orgId, "absence-requests", "delegations"] as const,
  team: (orgId: string, from: string, to: string) =>
    ["portal", orgId, "absence-requests", "team", from, to] as const,
  hr: (orgId: string) => ["absence-requests-hr", orgId] as const,
  hrList: (orgId: string, filters: HrFilters) =>
    ["absence-requests-hr", orgId, "list", filters] as const,
  hrContext: (orgId: string, id: string) => ["absence-requests-hr", orgId, "context", id] as const,
  hrSettings: (orgId: string) => ["absence-requests-hr", orgId, "settings"] as const,
  hrDelegations: (orgId: string) => ["absence-requests-hr", orgId, "delegations"] as const,
};

export const portalOverviewQuery = (orgId: string, year: number) =>
  queryOptions({
    queryKey: absenceRequestKeys.overview(orgId, year),
    queryFn: () => getPortalAbsenceOverviewFn({ data: { year } }),
  });

export const myApprovalsQuery = (orgId: string) =>
  queryOptions({
    queryKey: absenceRequestKeys.approvals(orgId),
    queryFn: () => listMyApprovalsFn(),
  });

export const approvalContextQuery = (orgId: string, id: string) =>
  queryOptions({
    queryKey: absenceRequestKeys.context(orgId, id),
    queryFn: () => getApprovalContextFn({ data: { id } }),
  });

export const myDelegationsQuery = (orgId: string) =>
  queryOptions({
    queryKey: absenceRequestKeys.delegations(orgId),
    queryFn: () => listMyDelegationsFn(),
  });

export const myTeamQuery = (orgId: string, from: string, to: string) =>
  queryOptions({
    queryKey: absenceRequestKeys.team(orgId, from, to),
    queryFn: () => myTeamAbsencesFn({ data: { from, to } }),
  });

export const hrRequestsQuery = (orgId: string, filters: HrFilters) =>
  queryOptions({
    queryKey: absenceRequestKeys.hrList(orgId, filters),
    queryFn: () => hrListAbsenceRequestsFn({ data: filters }),
  });

export const hrContextQuery = (orgId: string, id: string) =>
  queryOptions({
    queryKey: absenceRequestKeys.hrContext(orgId, id),
    queryFn: () => hrAbsenceRequestContextFn({ data: { id } }),
  });

export const hrSettingsQuery = (orgId: string) =>
  queryOptions({
    queryKey: absenceRequestKeys.hrSettings(orgId),
    queryFn: () => getAbsenceRequestSettingsFn(),
  });

export const hrDelegationsQuery = (orgId: string) =>
  queryOptions({
    queryKey: absenceRequestKeys.hrDelegations(orgId),
    queryFn: () => hrListDelegationsFn(),
  });
