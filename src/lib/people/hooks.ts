/**
 * People hooks (design 3.2). Must be used under the `/dashboard` route, whose loader puts
 * the roster and the caller's module access in the query cache (SSR-dehydrated).
 */
import {
  keepPreviousData,
  useQuery,
  useQueryClient,
  useSuspenseQuery,
} from "@tanstack/react-query";
import { useRouteContext } from "@tanstack/react-router";
import { useCallback, useEffect, useMemo, useState } from "react";
import { toast } from "sonner";
import { getEmployeeDetailFn, saveChecklistFn } from "@/lib/people.functions";
import { translate } from "@/lib/i18n";
import { DEFAULT_TIMEZONE, msUntilNextOrgDay, orgToday } from "@/lib/org-today";
import { buildPayrollModel } from "./model";
import {
  accessQueryOptions,
  catalogQueryOptions,
  checklistsQueryOptions,
  draftsQueryOptions,
  employeeOverviewQueryOptions,
  employeeQueryOptions,
  nextFileNumberQueryOptions,
  payrollPageQueryOptions,
  peoplePageQueryOptions,
  peopleKeys,
  rosterQueryOptions,
} from "./queries";
import type { PayrollPageInput, PeoplePageInput } from "./schemas";
import {
  peopleErrorCode,
  type ChecklistKind,
  type ChecklistRow,
  type ChecklistState,
  type DraftPayload,
  type ModuleAccess,
  type OrgCatalog,
} from "./types";

export { useNotifications } from "@/lib/notification-store";

/** Active organization id and timezone from the `/dashboard` route context. */
export function useActiveOrg(): { orgId: string; timezone: string } {
  const { session } = useRouteContext({ from: "/dashboard" });
  const orgId = session.activeOrganizationId ?? "";
  const membership = session.memberships.find((m) => m.organizationId === orgId);
  return { orgId, timezone: membership?.organizationTimezone || DEFAULT_TIMEZONE };
}

/** YYYY-MM-DD in the organization's timezone; re-renders when that date changes. */
export function useOrgToday(): string {
  const { timezone } = useActiveOrg();
  const [today, setToday] = useState(() => orgToday(timezone));
  useEffect(() => {
    setToday(orgToday(timezone));
    let timer: ReturnType<typeof setTimeout>;
    const schedule = () => {
      timer = setTimeout(
        () => {
          setToday(orgToday(timezone));
          schedule();
        },
        msUntilNextOrgDay(timezone) + 500,
      );
    };
    schedule();
    return () => clearTimeout(timer);
  }, [timezone]);
  return today;
}

export function usePayrollModel() {
  const { orgId } = useActiveOrg();
  const today = useOrgToday();
  const { data } = useSuspenseQuery(rosterQueryOptions(orgId));
  return useMemo(() => ({ ...buildPayrollModel(data.rows, today), today }), [data.rows, today]);
}

export function usePayrollPage(input: PayrollPageInput) {
  const { orgId } = useActiveOrg();
  return useQuery({ ...payrollPageQueryOptions(orgId, input), placeholderData: keepPreviousData });
}

const EMPTY_CATALOG: OrgCatalog = { departments: [], locations: [], positions: [] };

export function useOrgCatalog(): OrgCatalog {
  const { orgId } = useActiveOrg();
  return useQuery(catalogQueryOptions(orgId)).data ?? EMPTY_CATALOG;
}

export function useEmployeeDetail(employeeId: string | null | undefined) {
  const { orgId } = useActiveOrg();
  const q = useQuery({
    ...employeeQueryOptions(orgId, employeeId ?? ""),
    enabled: Boolean(employeeId),
    // Each fetch decrypts and audits (B22 finding 4): never on window focus.
    refetchOnWindowFocus: false,
  });
  return { data: q.data, isLoading: q.isLoading, error: q.error };
}

/** Wizard drafts: the saved payload plus `id`. `T` is the wizard's form shape. */
export function useEmployeeDrafts<T extends object = DraftPayload>() {
  const { orgId } = useActiveOrg();
  const q = useQuery(draftsQueryOptions(orgId));
  const drafts = useMemo(
    () =>
      (q.data?.drafts ?? []).map(
        (d) =>
          ({ ...d.payload, id: d.id, updatedAt: d.updatedAt }) as T & {
            id: string;
            updatedAt: string;
          },
      ),
    [q.data],
  );
  return { drafts, isLoading: q.isLoading };
}

/** Display-only preview of the next file number ("LG-0331"). */
export function useNextFileNumber(enabled = true): string | null {
  const { orgId } = useActiveOrg();
  return useQuery({ ...nextFileNumberQueryOptions(orgId), enabled }).data?.fileNumber ?? null;
}

export function useChecklists(
  kind: ChecklistKind,
): Record<string, { state: ChecklistState; version: number }> {
  const { orgId } = useActiveOrg();
  const { data } = useQuery(checklistsQueryOptions(orgId, kind));
  return useMemo(
    () =>
      Object.fromEntries(
        (data?.items ?? []).map((i) => [i.employeeId, { state: i.state, version: i.version }]),
      ),
    [data],
  );
}

/**
 * Saves one checklist with optimistic concurrency. The caller debounces (600 ms). On
 * `stale_version` it refetches, shows the toast and rejects.
 */
export function useChecklistSaver(kind: ChecklistKind) {
  const { orgId } = useActiveOrg();
  const queryClient = useQueryClient();
  return useCallback(
    async (employeeId: string, state: ChecklistState, expectedVersion: number) => {
      try {
        const { version } = await saveChecklistFn({
          data: { employeeId, kind, state, expectedVersion },
        });
        queryClient.setQueryData(
          checklistsQueryOptions(orgId, kind).queryKey,
          (old: { items: ChecklistRow[] } | undefined) => {
            const items = (old?.items ?? []).filter((i) => i.employeeId !== employeeId);
            return { items: [...items, { employeeId, state, version }] };
          },
        );
        queryClient.setQueryData(peopleKeys.checklist(orgId, kind, employeeId), {
          state,
          version,
        });
        return version;
      } catch (error) {
        const code = peopleErrorCode(error);
        if (code === "stale_version") {
          await queryClient.invalidateQueries({ queryKey: peopleKeys.checklists(orgId, kind) });
          await queryClient.invalidateQueries({
            queryKey: peopleKeys.checklist(orgId, kind, employeeId),
          });
        }
        toast.error(translate(`people.errors.${code}`));
        throw error;
      }
    },
    [orgId, kind, queryClient],
  );
}

/** Caller's access per module (same resolution as the server guard). */
export function useModuleAccess(): ModuleAccess {
  const { orgId } = useActiveOrg();
  return useSuspenseQuery(accessQueryOptions(orgId)).data.access;
}

/** B22 "Personas" list page (server paginated, previous page kept while loading). */
export function usePeoplePage(input: PeoplePageInput) {
  const { orgId } = useActiveOrg();
  return useQuery({ ...peoplePageQueryOptions(orgId, input), placeholderData: keepPreviousData });
}

/** B22 profile page: roster row + personal data (never sensitive, never audited). */
export function useEmployeeOverview(employeeId: string) {
  const { orgId } = useActiveOrg();
  return useQuery(employeeOverviewQueryOptions(orgId, employeeId));
}

/**
 * Sensitive data on demand (B22 decision 14): own cache key (not shared with the edit dialog),
 * fetched only while `revealed`, never refetched automatically, dropped from cache on unmount.
 */
export function useEmployeeSensitiveReveal(employeeId: string, revealed: boolean) {
  const { orgId } = useActiveOrg();
  const qc = useQueryClient();
  const key = peopleKeys.employeeSensitive(orgId, employeeId);
  const q = useQuery({
    queryKey: key,
    queryFn: () => getEmployeeDetailFn({ data: { employeeId } }),
    enabled: revealed && Boolean(employeeId),
    staleTime: Infinity,
    gcTime: 0,
    refetchOnWindowFocus: false,
    refetchOnReconnect: false,
    retry: false,
  });
  const hide = useCallback(() => {
    qc.removeQueries({ queryKey: peopleKeys.employeeSensitive(orgId, employeeId) });
  }, [qc, orgId, employeeId]);
  useEffect(() => hide, [hide]);
  return { ...q, data: revealed ? q.data : undefined, hide };
}
