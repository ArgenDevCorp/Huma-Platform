import { queryOptions } from "@tanstack/react-query";
import { getRecruitingPilotEnabledFn } from "@/lib/recruiting-pilot.functions";
import type { AccessLevel } from "@/lib/people/types";

export function recruitingPilotQuery(userId: string, orgId: string | null, access: AccessLevel) {
  return queryOptions({
    queryKey: ["recruiting-pilot", userId, orgId] as const,
    queryFn: () =>
      orgId ? getRecruitingPilotEnabledFn({ data: { orgId } }) : Promise.resolve(false),
    enabled: orgId !== null && (access === "view" || access === "edit"),
    retry: false,
    gcTime: 0,
  });
}
