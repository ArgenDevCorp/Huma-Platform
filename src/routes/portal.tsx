import {
  createFileRoute,
  Link,
  Outlet,
  redirect,
  useNavigate,
  useRouteContext,
  useRouter,
} from "@tanstack/react-router";
import { useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import { HumaLogo } from "@/components/huma-logo";
import {
  PortalBottomBar,
  PortalMobileHeader,
  PortalSidebar,
  PortalUserMenu,
} from "@/components/portal/portal-shell-nav";
import { portalNavItems } from "@/components/portal/nav-items";
import { Button } from "@/components/ui/button";
import { logoutFn, requirePortalSessionFn } from "@/lib/auth.functions";
import { portalViewerListed } from "@/lib/directory/logic";
import { translate, useT } from "@/lib/i18n";
import { DEFAULT_TIMEZONE, orgToday } from "@/lib/org-today";
import { humaHead } from "@/lib/page-head";
import { usePortalMe, usePortalTasks, useSwitchPortalOrganization } from "@/lib/portal/hooks";
import { portalKeys } from "@/lib/portal/queries";

export const Route = createFileRoute("/portal")({
  head: () => humaHead(translate("portal.meta.title"), translate("portal.meta.title")),
  beforeLoad: async ({ location }) => {
    const res = await requirePortalSessionFn({ data: { path: location.href } });
    if (!res.session) {
      throw redirect({ to: "/login", search: { redirect: res.redirect ?? undefined } });
    }
    return {
      session: res.session,
      noAccount: res.noAccount,
      portalOrgId: res.portalOrganizationId,
    };
  },
  component: PortalShell,
});

function PortalShell() {
  const { t } = useT();
  const { session, noAccount, portalOrgId } = useRouteContext({ from: "/portal" });
  const navigate = useNavigate();
  const router = useRouter();
  const queryClient = useQueryClient();
  const switchOrg = useSwitchPortalOrganization();
  const [loggingOut, setLoggingOut] = useState(false);
  const account = session.employeeAccounts.find((a) => a.organizationId === portalOrgId);
  const orgId = !noAccount && portalOrgId ? portalOrgId : "";

  const onLogout = async () => {
    setLoggingOut(true);
    try {
      await logoutFn();
    } finally {
      queryClient.removeQueries({ queryKey: portalKeys.all });
      await navigate({ to: "/login", replace: true });
    }
  };

  const onSwitch = async (id: string) => {
    await switchOrg.mutateAsync(id);
    await router.invalidate();
  };

  const skip = (
    <a
      href="#portal-main"
      className="sr-only z-50 rounded-md bg-primary px-4 py-2 text-sm font-semibold text-primary-foreground focus:not-sr-only focus:fixed focus:left-4 focus:top-4"
    >
      {t("portalUx.nav.skip")}
    </a>
  );

  if (!orgId) {
    return (
      <div className="flex min-h-dvh flex-col bg-background">
        {skip}
        <header className="flex h-16 items-center justify-between border-b border-border px-4">
          <HumaLogo size="sm" />
          <Button variant="ghost" size="sm" onClick={() => void onLogout()} disabled={loggingOut}>
            {t("portal.shell.logOut")}
          </Button>
        </header>
        <main id="portal-main" className="mx-auto w-full max-w-xl flex-1 px-4 py-10">
          <div className="rounded-xl border border-border bg-card p-8 text-center">
            <h1 className="text-xl font-semibold">{t("portal.noAccount.title")}</h1>
            <p className="mt-2 text-sm text-muted-foreground">{t("portal.noAccount.body")}</p>
            {session.memberships.length > 0 ? (
              <Button asChild className="mt-4">
                <Link to="/dashboard">{t("portal.shell.dashboard")}</Link>
              </Button>
            ) : null}
          </div>
        </main>
      </div>
    );
  }

  const orgName = account?.organizationName ?? "";
  const switcher =
    session.employeeAccounts.length > 1 ? (
      <label className="block space-y-1 text-xs text-muted-foreground">
        {t("portal.shell.company")}
        <select
          className="block min-h-9 w-full rounded-md border border-border bg-background px-2 py-1 text-sm text-foreground"
          value={portalOrgId ?? ""}
          onChange={(e) => void onSwitch(e.target.value)}
          disabled={switchOrg.isPending}
        >
          {session.employeeAccounts.map((a) => (
            <option key={a.organizationId} value={a.organizationId}>
              {a.organizationName}
            </option>
          ))}
        </select>
      </label>
    ) : null;

  return (
    <PortalFrame
      orgId={orgId}
      orgName={orgName}
      switcher={switcher}
      skip={skip}
      showDashboard={session.memberships.length > 0}
      onLogout={() => void onLogout()}
      loggingOut={loggingOut}
    />
  );
}

/**
 * B14 part B visibility: "Mi equipo" only with reports, approvals or a delegation; "Mis
 * pendientes" only with onboarding tasks to do (the page itself is always reachable).
 * Directorio, Calendario and Novedades from the hire date (not for upcoming hires).
 */
function PortalFrame({
  orgId,
  orgName,
  switcher,
  skip,
  showDashboard,
  onLogout,
  loggingOut,
}: {
  orgId: string;
  orgName: string;
  switcher: React.ReactNode;
  skip: React.ReactNode;
  showDashboard: boolean;
  onLogout: () => void;
  loggingOut: boolean;
}) {
  const { t } = useT();
  const me = usePortalMe(orgId);
  const tasks = usePortalTasks(orgId);
  const taskCount = tasks.data?.length ?? 0;
  const pending = me.data?.pendingApprovals ?? 0;
  const showTeam = !!me.data && (me.data.hasReports || pending > 0 || me.data.delegatedToMe);
  const listed = portalViewerListed(
    me.data,
    orgToday(me.data?.organization.timezone || DEFAULT_TIMEZONE),
  );
  const logoUrl = me.data?.organization.logoUrl ?? null;
  const items = portalNavItems({ taskCount, pendingApprovals: pending, showTeam, listed }, t);
  const userProps = {
    firstName: me.data?.firstName ?? "",
    lastName: me.data?.lastName ?? "",
    showDashboard,
    onLogout,
    loggingOut,
  };
  return (
    <div className="flex min-h-dvh bg-background">
      {skip}
      <PortalSidebar
        items={items}
        orgName={orgName}
        logoUrl={logoUrl}
        orgSwitcher={switcher}
        user={<PortalUserMenu {...userProps} />}
      />
      <div className="flex min-w-0 flex-1 flex-col">
        <PortalMobileHeader
          orgName={orgName}
          logoUrl={logoUrl}
          user={<PortalUserMenu {...userProps} compact />}
        />
        {switcher ? (
          <div className="border-b border-border px-4 py-2 md:hidden">{switcher}</div>
        ) : null}
        <main
          id="portal-main"
          tabIndex={-1}
          className="w-full flex-1 px-4 pb-24 pt-6 focus:outline-none sm:px-6 md:pb-10 lg:px-10 lg:pt-8"
        >
          <Outlet />
        </main>
      </div>
      <PortalBottomBar
        items={items}
        showDashboard={showDashboard}
        onLogout={onLogout}
        loggingOut={loggingOut}
      />
    </div>
  );
}
