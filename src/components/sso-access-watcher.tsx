/**
 * B21 decision 29: when the SSO proof expires (sso_session_max_hours) or is revoked in the middle
 * of the work, the server functions start answering 403. While the active organization requires
 * SSO (owners are exempt), the dashboard asks for the access step again when the window regains
 * focus and every 5 minutes, and sends a session whose step is no longer `ok` to
 * `/login?redirect=<current route>`. The database gate is the enforcement; this is only UX.
 */
import { useQuery } from "@tanstack/react-query";
import { useEffect } from "react";
import { getMfaStatusFn } from "@/lib/auth.functions";

const FIVE_MINUTES = 5 * 60 * 1000;

export function SsoAccessWatcher(props: {
  userId: string;
  organizationId: string | null;
  requiredAt: string | null;
  role: string | undefined;
}) {
  const enabled = !!props.requiredAt && props.role !== "owner";
  const { data } = useQuery({
    queryKey: ["auth", "access-watch", props.userId, props.organizationId],
    queryFn: () => getMfaStatusFn(),
    enabled,
    refetchInterval: FIVE_MINUTES,
    refetchOnWindowFocus: "always",
    staleTime: 0,
  });
  const lost = enabled && !!data && (!data.signedIn || data.step !== "ok");
  useEffect(() => {
    if (!lost) return;
    const here = `${window.location.pathname}${window.location.search}`;
    window.location.assign(`/login?redirect=${encodeURIComponent(here)}`);
  }, [lost]);
  return null;
}
