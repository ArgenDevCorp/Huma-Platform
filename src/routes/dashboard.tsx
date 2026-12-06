import { createFileRoute, redirect } from "@tanstack/react-router";
import { DashboardShell } from "@/components/dashboard-shell";
import { requireSessionFn } from "@/lib/auth.functions";
import { scopePeopleCacheToUser } from "@/lib/people/cache-scope";
import { accessQueryOptions, rosterQueryOptions } from "@/lib/people/queries";
import { organizationSettingsQueryOptions } from "@/lib/admin/queries";

export const Route = createFileRoute("/dashboard")({
  // Runs on the server for the first load and as an RPC on client navigations;
  // the session itself is read from HttpOnly cookies on the server.
  beforeLoad: async ({ location }) => {
    const {
      session,
      redirect: back,
      portal,
    } = await requireSessionFn({
      data: { path: location.href },
    });
    if (!session) throw redirect({ to: "/login", search: { redirect: back ?? undefined } });
    // B14: a user with portal accounts only (no membership) belongs in the portal.
    if (portal) throw redirect({ to: "/portal" });
    return { session };
  },
  // People data used by every module; dehydrated into the client cache after SSR.
  loader: async ({ context }) => {
    // Another user in the same tab (logout + login, expired session) must not read the
    // previous user's cached people data.
    scopePeopleCacheToUser(context.queryClient, context.session.user.id);
    const orgId = context.session.activeOrganizationId;
    if (!orgId) return;
    await Promise.all([
      context.queryClient.ensureQueryData(rosterQueryOptions(orgId)),
      context.queryClient.ensureQueryData(accessQueryOptions(orgId)),
      // Display name and logo for the menu (B9). Not fatal: the shell falls back to the
      // session's organization name.
      context.queryClient.prefetchQuery(organizationSettingsQueryOptions(orgId)),
    ]);
  },
  component: DashboardShell,
});
