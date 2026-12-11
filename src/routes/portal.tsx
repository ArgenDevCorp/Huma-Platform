import {
  createFileRoute,
  Link,
  Outlet,
  redirect,
  useNavigate,
  useRouteContext,
  useRouter,
  useRouterState,
} from "@tanstack/react-router";
import { useQueryClient } from "@tanstack/react-query";
import { useEffect, useRef, useState } from "react";
import { LogOut } from "lucide-react";
import { HumaLogo } from "@/components/huma-logo";
import { LanguageSwitcher } from "@/components/language-switcher";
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

  const onLogout = async () => {
    setLoggingOut(true);
    try {
      await logoutFn();
    } finally {
      queryClient.removeQueries({ queryKey: portalKeys.all });
      await navigate({ to: "/login", replace: true });
    }
  };

  const onSwitch = async (orgId: string) => {
    await switchOrg.mutateAsync(orgId);
    await router.invalidate();
  };

  return (
    <div className="flex min-h-dvh flex-col bg-background">
      <header className="sticky top-0 z-20 border-b border-border bg-background/90 backdrop-blur">
        <div className="mx-auto flex h-16 max-w-3xl items-center justify-between gap-2 px-4">
          <Link to="/portal" className="flex min-w-0 items-center gap-2">
            <HumaLogo size="sm" />
            {account ? (
              <span className="truncate text-sm text-muted-foreground">
                {account.organizationName}
              </span>
            ) : null}
          </Link>
          <div className="flex items-center gap-1">
            <LanguageSwitcher />
            {session.memberships.length > 0 ? (
              <Link
                to="/dashboard"
                className="rounded-md px-2 py-1.5 text-sm text-muted-foreground hover:bg-muted hover:text-foreground"
              >
                {t("portal.shell.dashboard")}
              </Link>
            ) : null}
            <button
              type="button"
              onClick={onLogout}
              disabled={loggingOut}
              aria-label={t("portal.shell.logOut")}
              className="grid h-9 w-9 place-items-center rounded-md text-muted-foreground hover:bg-muted hover:text-foreground disabled:opacity-60"
            >
              <LogOut className="h-4 w-4" />
            </button>
          </div>
        </div>
        {session.employeeAccounts.length > 1 ? (
          <div className="mx-auto max-w-3xl px-4 pb-2">
            <label className="flex items-center gap-2 text-xs text-muted-foreground">
              {t("portal.shell.company")}
              <select
                className="min-w-0 flex-1 rounded-md border border-border bg-background px-2 py-1 text-sm text-foreground"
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
          </div>
        ) : null}
        {!noAccount && portalOrgId ? <PortalNav orgId={portalOrgId} /> : null}
      </header>
      <main className="mx-auto w-full max-w-3xl flex-1 px-4 py-6">
        {noAccount ? (
          <div className="rounded-md border border-border bg-card p-6 text-center">
            <h1 className="text-xl">{t("portal.noAccount.title")}</h1>
            <p className="mt-2 text-sm text-muted-foreground">{t("portal.noAccount.body")}</p>
            {session.memberships.length > 0 ? (
              <Button asChild className="mt-4">
                <Link to="/dashboard">{t("portal.shell.dashboard")}</Link>
              </Button>
            ) : null}
          </div>
        ) : (
          <Outlet />
        )}
      </main>
    </div>
  );
}

/**
 * B14 part B: portal sections; "Mi equipo" only with reports, approvals or a delegation;
 * "Mis pendientes" only with onboarding tasks to do (the page itself is always reachable).
 * Directorio and Calendario from the hire date (not for upcoming hires); Mi perfil always.
 */
function PortalNav({ orgId }: { orgId: string }) {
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
  const cls =
    "shrink-0 rounded-md px-3 py-1.5 text-sm text-muted-foreground hover:bg-muted hover:text-foreground";
  const active = { className: `${cls} bg-muted font-semibold text-foreground` };
  const row = useRef<HTMLElement>(null);
  const pathname = useRouterState({ select: (st) => st.location.pathname });
  // Narrow screens: keep the active section in view in the scrollable row.
  useEffect(() => {
    const el = row.current;
    const current = el?.querySelector<HTMLElement>('[aria-current="page"]');
    if (!el || !current || el.scrollWidth <= el.clientWidth) return;
    el.scrollLeft = Math.max(0, current.offsetLeft - el.offsetLeft - 16);
  }, [pathname, showTeam, taskCount, listed]);
  return (
    <nav ref={row} className="mx-auto flex max-w-3xl gap-1 overflow-x-auto px-4 pb-2">
      <Link to="/portal" activeOptions={{ exact: true }} className={cls} activeProps={active}>
        {t("absenceRequests.nav.home")}
      </Link>
      <Link to="/portal/requests" className={cls} activeProps={active}>
        {t("absenceRequests.nav.requests")}
      </Link>
      {taskCount > 0 ? (
        <Link to="/portal/tasks" className={cls} activeProps={active}>
          {t("portal.tasks.nav")}
          <span className="ml-1.5 rounded-full bg-primary px-1.5 py-0.5 text-xs text-primary-foreground">
            {taskCount}
          </span>
        </Link>
      ) : null}
      {showTeam ? (
        <Link to="/portal/team" className={cls} activeProps={active}>
          {t("absenceRequests.nav.team")}
          {pending > 0 ? (
            <span className="ml-1.5 rounded-full bg-primary px-1.5 py-0.5 text-xs text-primary-foreground">
              {pending}
            </span>
          ) : null}
        </Link>
      ) : null}
      {listed ? (
        <>
          <Link to="/portal/directory" className={cls} activeProps={active}>
            {t("directory.nav.directory")}
          </Link>
          <Link to="/portal/calendar" className={cls} activeProps={active}>
            {t("directory.nav.calendar")}
          </Link>
        </>
      ) : null}
      <Link to="/portal/profile" className={cls} activeProps={active}>
        {t("directory.nav.profile")}
      </Link>
    </nav>
  );
}
