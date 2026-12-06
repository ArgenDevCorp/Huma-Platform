/** Holidays hooks (B17 T6). Must be used under the `/dashboard` route. */
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import type { z } from "zod";
import { useT } from "@/lib/i18n";
import type { orgHolidayInput, timeOffSettingsInput } from "./schemas";
import { useActiveOrg, useModuleAccess } from "@/lib/people/hooks";
import { absenceKeys } from "@/lib/absences/queries";
import { adminKeys } from "@/lib/admin/queries";
import {
  deleteOrgHolidayFn,
  saveTimeOffSettingsFn,
  setHolidayOverrideFn,
  setLocationRegionFn,
  upsertOrgHolidayFn,
} from "@/lib/holidays.functions";
import {
  calendarHolidaysQueryOptions,
  holidayCatalogQueryOptions,
  holidayKeys,
  holidayRegionsQueryOptions,
  locationRegionsQueryOptions,
  timeOffSettingsQueryOptions,
} from "./queries";

/** What the caller may do with holidays (UI gating only; the server checks again). */
export function useHolidayAccess() {
  const access = useModuleAccess();
  return {
    canView: access.calendar !== "none" || access.absences !== "none",
    canEdit: access.calendar === "edit" || access.absences === "edit",
    canEditRegion: access.payroll === "edit" || access.absences === "edit",
    canEditLedgerStart: access.absences === "edit",
  };
}

export function useHolidayRegions(enabled = true) {
  const { orgId } = useActiveOrg();
  return useQuery({ ...holidayRegionsQueryOptions(orgId), enabled: enabled && !!orgId });
}

export function useTimeOffSettings(enabled = true) {
  const { orgId } = useActiveOrg();
  return useQuery({ ...timeOffSettingsQueryOptions(orgId), enabled: enabled && !!orgId });
}

export function useLocationRegions(enabled = true) {
  const { orgId } = useActiveOrg();
  return useQuery({ ...locationRegionsQueryOptions(orgId), enabled: enabled && !!orgId });
}

export function useHolidayCatalog(
  year: number,
  locationId: string | null,
  subdivisionCode: string | null,
  enabled = true,
) {
  const { orgId } = useActiveOrg();
  const { lang } = useT();
  return useQuery({
    ...holidayCatalogQueryOptions(orgId, year, locationId, subdivisionCode, lang),
    enabled: enabled && !!orgId,
  });
}

export function useCalendarHolidays(from: string, to: string, enabled = true) {
  const { orgId } = useActiveOrg();
  const { lang } = useT();
  return useQuery({
    ...calendarHolidaysQueryOptions(orgId, from, to, lang),
    enabled: enabled && !!orgId,
  });
}

/** Holiday writes change days off, so balances and previews are refreshed too. */
export function useHolidayMutations() {
  const { orgId } = useActiveOrg();
  const qc = useQueryClient();
  const invalidate = () =>
    Promise.all([
      qc.invalidateQueries({ queryKey: holidayKeys.all(orgId) }),
      qc.invalidateQueries({ queryKey: absenceKeys.all(orgId) }),
      qc.invalidateQueries({ queryKey: ["people", orgId, "laborAgreements"] }),
      qc.invalidateQueries({ queryKey: adminKeys.catalog(orgId) }),
    ]);
  const saveSettings = useMutation({
    mutationFn: (patch: z.input<typeof timeOffSettingsInput>) =>
      saveTimeOffSettingsFn({ data: patch }),
    onSuccess: invalidate,
  });
  const upsertDay = useMutation({
    mutationFn: (input: z.input<typeof orgHolidayInput>) => upsertOrgHolidayFn({ data: input }),
    onSuccess: invalidate,
  });
  const deleteDay = useMutation({
    mutationFn: (id: string) => deleteOrgHolidayFn({ data: { id } }),
    onSuccess: invalidate,
  });
  const setOverride = useMutation({
    mutationFn: (input: { holidayId: string; observed: boolean | null }) =>
      setHolidayOverrideFn({ data: input }),
    onSuccess: invalidate,
  });
  const setRegion = useMutation({
    mutationFn: (input: {
      locationId: string;
      countryCode: string | null;
      subdivisionCode: string | null;
    }) => setLocationRegionFn({ data: input }),
    onSuccess: invalidate,
  });
  return { saveSettings, upsertDay, deleteDay, setOverride, setRegion };
}
