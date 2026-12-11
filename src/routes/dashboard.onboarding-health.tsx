import { createFileRoute, Link } from "@tanstack/react-router";
import { ArrowLeft } from "lucide-react";
import { PageTitle } from "@/components/page-title";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { HealthPanel } from "@/components/onboarding-health/health-panel";
import { humaHead } from "@/lib/page-head";
import { translate, useT } from "@/lib/i18n";
import { useModuleAccess } from "@/lib/people/hooks";
import { accessQueryOptions } from "@/lib/people/queries";
import { onboardingHealthQueryOptions } from "@/lib/onboarding-health/queries";
import { ModuleSettingsButton } from "@/components/settings/module-settings-button";

export const Route = createFileRoute("/dashboard/onboarding-health")({
  head: () =>
    humaHead(
      translate("onboardingHealth.meta.title"),
      translate("onboardingHealth.meta.description"),
    ),
  // B20 T7: the panel is computed on the server and dehydrated after SSR (like the home page).
  loader: async ({ context }) => {
    if (typeof window !== "undefined") return;
    const orgId = context.session.activeOrganizationId;
    if (!orgId) return;
    const { access } = await context.queryClient.ensureQueryData(accessQueryOptions(orgId));
    if (access.onboarding === "none") return;
    await context.queryClient.prefetchQuery(onboardingHealthQueryOptions(orgId));
  },
  component: OnboardingHealthPage,
});

function OnboardingHealthPage() {
  const { t } = useT();
  const access = useModuleAccess();
  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <PageTitle>{t("onboardingHealth.pageTitle")}</PageTitle>
        <div className="flex flex-wrap items-center gap-2">
          <ModuleSettingsButton group="onboarding" hash="pulses" section="pulses" />
          <Button asChild variant="ghost">
            <Link to="/dashboard/onboarding">
              <ArrowLeft className="mr-2 h-4 w-4" aria-hidden="true" />
              {t("onboardingHealth.back")}
            </Link>
          </Button>
        </div>
      </div>
      {access.onboarding === "none" ? (
        <Card className="p-6 text-sm text-muted-foreground">
          {t("shell.noModuleAccess", { module: t("shell.nav.onboarding") })}
        </Card>
      ) : (
        <HealthPanel canEdit={access.onboarding === "edit"} />
      )}
    </div>
  );
}
