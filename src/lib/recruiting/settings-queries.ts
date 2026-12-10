import { queryOptions } from "@tanstack/react-query";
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
