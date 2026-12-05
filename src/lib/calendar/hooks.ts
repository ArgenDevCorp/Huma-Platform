/** Calendar and Inicio hooks. Must be used under the `/dashboard` route. */
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useT } from "@/lib/i18n";
import { useActiveOrg, useOrgToday } from "@/lib/people/hooks";
import {
  createCompanyEventFn,
  deleteCompanyEventFn,
  importCompanyEventsFn,
  updateCompanyEventFn,
} from "@/lib/calendar.functions";
import { calendarKeys, companyEventsQueryOptions, homeNewsQueryOptions } from "./queries";
import type { CompanyEventInput } from "./schemas";

export function useCompanyEvents(enabled = true) {
  const { orgId } = useActiveOrg();
  return useQuery({ ...companyEventsQueryOptions(orgId), enabled: enabled && !!orgId });
}

export function useHomeNews(enabled = true) {
  const { orgId } = useActiveOrg();
  const { lang } = useT();
  const today = useOrgToday();
  return useQuery({ ...homeNewsQueryOptions(orgId, lang, today), enabled: enabled && !!orgId });
}

/** Events and Inicio's news of the organization are stale after any write. */
function useInvalidateCalendar() {
  const { orgId } = useActiveOrg();
  const qc = useQueryClient();
  return () =>
    Promise.all([
      qc.invalidateQueries({ queryKey: calendarKeys.all(orgId) }),
      qc.invalidateQueries({ queryKey: calendarKeys.homeNewsAll(orgId) }),
    ]);
}

export function useCompanyEventMutations() {
  const invalidate = useInvalidateCalendar();
  const create = useMutation({
    mutationFn: (event: CompanyEventInput) => createCompanyEventFn({ data: { event } }),
    onSuccess: invalidate,
  });
  const update = useMutation({
    mutationFn: (input: { id: string; event: CompanyEventInput }) =>
      updateCompanyEventFn({ data: input }),
    onSuccess: invalidate,
  });
  const remove = useMutation({
    mutationFn: (id: string) => deleteCompanyEventFn({ data: { id } }),
    onSuccess: invalidate,
  });
  const importLegacy = useMutation({
    mutationFn: (events: CompanyEventInput[]) => importCompanyEventsFn({ data: { events } }),
    onSuccess: invalidate,
  });
  return { create, update, remove, importLegacy };
}
