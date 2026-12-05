import { createFileRoute, redirect } from "@tanstack/react-router";
import { DashboardShell } from "@/components/dashboard-shell";
import { requireSessionFn } from "@/lib/auth.functions";

export const Route = createFileRoute("/dashboard")({
  // Runs on the server for the first load and as an RPC on client navigations;
  // the session itself is read from HttpOnly cookies on the server.
  beforeLoad: async ({ location }) => {
    const { session, redirect: back } = await requireSessionFn({
      data: { path: location.href },
    });
    if (!session) throw redirect({ to: "/login", search: { redirect: back ?? undefined } });
    return { session };
  },
  component: DashboardShell,
});
