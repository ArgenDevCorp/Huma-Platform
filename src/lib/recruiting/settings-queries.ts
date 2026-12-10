import { queryOptions } from "@tanstack/react-query";
import { getRecruitingApiFn } from "@/lib/recruiting-api.functions";
import { getRecruitingSettingsFn } from "@/lib/recruiting-settings.functions";

/**
 * Selección settings (owners and admins; null for everyone else). Shared by the settings hub nav,
 * the Selección settings page and the "Configurar" button of the jobs list: same key, one fetch.
 */
export const recruitingSettingsQueryOptions = (orgId: string, userId: string) =>
  queryOptions({
    queryKey: ["recruiting-settings", orgId, userId],
    queryFn: () => getRecruitingSettingsFn({ data: { orgId } }),
    retry: false,
  });

/**
 * ATS API overview (owners and admins). Shared by the API block and the Selección settings page,
 * which lists the "API" link only when the block shows (`recruitingApiVisible`).
 */
export const recruitingApiQueryOptions = (orgId: string) =>
  queryOptions({
    queryKey: ["recruiting-api", orgId],
    queryFn: () => getRecruitingApiFn({ data: { orgId } }),
    retry: false,
  });
