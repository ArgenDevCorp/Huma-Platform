import { useQuery } from "@tanstack/react-query";
import { createFileRoute, Navigate, useRouteContext } from "@tanstack/react-router";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";
import { RecruitingSettingsSection } from "@/components/settings/recruiting-settings-section";
import { SettingsPage, SettingsSection } from "@/components/settings/settings-page";
import { settingsGroupHead } from "@/lib/settings/head";
import { useT } from "@/lib/i18n";
import { useActiveOrg } from "@/lib/people/hooks";
import { recruitingApiVisible } from "@/lib/recruiting/api-visibility";
import { recruitingApiQueryOptions } from "@/lib/recruiting/settings-queries";
import { useSettingsGroups } from "@/lib/settings/hooks";

export const Route = createFileRoute("/dashboard/settings/recruiting")({
  head: () => settingsGroupHead("recruiting"),
  component: RecruitingSettings,
});

/**
 * B12, owners and admins. Its visibility depends on data (pilot on, or data still kept), so a
 * direct visit waits for it: skeleton while loading, an error card with retry, and a notice
 * (no redirect, to avoid loops) when the pilot is off and there is nothing left.
 */
function RecruitingSettings() {
  const { t } = useT();
  const { session } = useRouteContext({ from: "/dashboard" });
  const { orgId } = useActiveOrg();
  const { byId, isOrgAdmin, recruitingQuery } = useSettingsGroups();
  // Same query as the API block: "API" is listed only where that block renders.
  const api = useQuery({
    ...recruitingApiQueryOptions(orgId ?? ""),
    enabled: !!orgId && byId.recruiting.edit,
  });
  if (!isOrgAdmin || !orgId) return <Navigate to="/dashboard/settings" replace />;
  if (recruitingQuery.isPending) {
    return (
      <div className="space-y-4" aria-busy="true">
        <Skeleton className="h-8 w-48" />
        <Skeleton className="h-64 w-full max-w-2xl" />
      </div>
    );
  }
  if (recruitingQuery.isError) {
    return (
      <Card role="alert" className="max-w-2xl space-y-3 p-6 text-sm">
        <p>{t("settings.groups.recruiting.loadError")}</p>
        <Button
          variant="outline"
          size="sm"
          onClick={() => void recruitingQuery.refetch()}
          disabled={recruitingQuery.isFetching}
        >
          {t("settings.retry")}
        </Button>
      </Card>
    );
  }
  if (!byId.recruiting.see) {
    return (
      <SettingsPage group="recruiting">
        <Card className="max-w-2xl p-6 text-sm text-muted-foreground">
          {t("settings.groups.recruiting.inactive")}
        </Card>
      </SettingsPage>
    );
  }
  const enabled = byId.recruiting.edit;
  const anchors = enabled
    ? [
        { id: "general", label: t("ats.settings.generalTitle") },
        { id: "privacy-notice", label: t("atsUi.settings.privacyTitle") },
        { id: "portal", label: t("careersPortal.settings.title") },
        { id: "reasons", label: t("ats.settings.reasonsTitle") },
        ...(recruitingApiVisible(api.data) ? [{ id: "api", label: t("atsApi.title") }] : []),
        { id: "data-requests", label: t("ats.dataRequests.title") },
      ]
    : [];
  return (
    <SettingsPage group="recruiting" anchors={anchors}>
      <RecruitingSettingsSection
        orgId={orgId}
        userId={session.user.id}
        frame={(children) => <SettingsSection id="recruiting">{children}</SettingsSection>}
      />
    </SettingsPage>
  );
}
