import { useQuery } from "@tanstack/react-query";
import { useRouteContext } from "@tanstack/react-router";
import { isMenuItemShown } from "@/lib/nav-visibility";
import { usePayslipsAvailable } from "@/lib/payslips/hooks";
import { useModuleAccess } from "@/lib/people/hooks";
import { recruitingPilotQuery } from "@/lib/recruiting/pilot-query";

/** Same answer as the sidebar for each menu item id (same queries, so no extra fetch). */
export function useMenuItemShown(): (id: string) => boolean {
  const { session } = useRouteContext({ from: "/dashboard" });
  const activeOrg =
    session.memberships.find((m) => m.organizationId === session.activeOrganizationId) ??
    session.memberships[0];
  const isOrgAdmin = activeOrg?.role === "owner" || activeOrg?.role === "admin";
  const access = useModuleAccess();
  const payslipsOn = usePayslipsAvailable().enabled;
  const pilot = useQuery(
    recruitingPilotQuery(session.user.id, session.activeOrganizationId ?? null, access.recruiting),
  );
  const recruitingOn = pilot.isSuccess && pilot.data === true;
  return (id) => isMenuItemShown(id, { access, isOrgAdmin, payslipsOn, recruitingOn });
}
