import { createFileRoute, useNavigate } from "@tanstack/react-router";
import { useEffect } from "react";
import { Skeleton } from "@/components/ui/skeleton";
import { settingsIndexTarget } from "@/lib/settings/groups";
import { useSettingsGroups } from "@/lib/settings/hooks";

/**
 * `/dashboard/settings`: goes to the first group the caller sees (Preferencias always), or to the
 * group a legacy anchor names (`#recruiting` in links and mails sent before the split). Client
 * side on purpose: the fragment never reaches the server (a server redirect would keep it), and
 * after SSR the router location has no hash yet, so it reads `window.location`.
 */
export const Route = createFileRoute("/dashboard/settings/")({
  component: SettingsIndex,
});

function SettingsIndex() {
  const navigate = useNavigate();
  const { groups } = useSettingsGroups({ withRecruiting: false });
  useEffect(() => {
    const target = settingsIndexTarget(window.location.hash, groups);
    void navigate({ to: target.to, hash: target.hash, replace: true });
    // Once per visit: the groups do not change while redirecting.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  return (
    <div className="space-y-3" aria-hidden="true">
      <Skeleton className="h-8 w-56" />
      <Skeleton className="h-40 w-full" />
    </div>
  );
}
