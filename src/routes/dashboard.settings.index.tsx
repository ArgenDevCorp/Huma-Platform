import { createFileRoute, Navigate, useLocation } from "@tanstack/react-router";
import { Skeleton } from "@/components/ui/skeleton";
import { settingsIndexTarget } from "@/lib/settings/groups";
import { useSettingsGroups } from "@/lib/settings/hooks";

/**
 * `/dashboard/settings`: goes to the first group the caller sees (Preferencias always), or to the
 * group a legacy anchor names (`#recruiting` in links and mails sent before the split). Client
 * side on purpose: the fragment never reaches the server, and a server redirect would keep it.
 */
export const Route = createFileRoute("/dashboard/settings/")({
  component: SettingsIndex,
});

function SettingsIndex() {
  const hash = useLocation({ select: (l) => l.hash });
  const { groups } = useSettingsGroups({ withRecruiting: false });
  const target = settingsIndexTarget(hash, groups);
  return (
    <>
      <div className="space-y-3" aria-hidden="true">
        <Skeleton className="h-8 w-56" />
        <Skeleton className="h-40 w-full" />
      </div>
      <Navigate to={target.to} hash={target.hash} replace />
    </>
  );
}
