import { createFileRoute } from "@tanstack/react-router";
import { PageTitle } from "@/components/page-title";
import { Card } from "@/components/ui/card";
import { PeriodsPanel } from "@/components/payslips/dashboard/periods-panel";
import { translate, useT } from "@/lib/i18n";
import { humaHead } from "@/lib/page-head";
import { useModuleAccess } from "@/lib/people/hooks";
import { accessQueryOptions } from "@/lib/people/queries";
import { payslipPeriodsQueryOptions } from "@/lib/payslips/queries";

export const Route = createFileRoute("/dashboard/payslips/")({
  head: () => humaHead(translate("payslips.meta.title"), translate("payslips.meta.description")),
  // Batches and counters dehydrated after SSR (skipped without payslips access).
  loader: async ({ context }) => {
    const orgId = context.session.activeOrganizationId;
    if (!orgId) return;
    const { access } = await context.queryClient.ensureQueryData(accessQueryOptions(orgId));
    if (access.payslips !== "none")
      await context.queryClient.prefetchQuery(payslipPeriodsQueryOptions(orgId));
  },
  component: PayslipsPage,
});

function PayslipsPage() {
  const { t } = useT();
  const access = useModuleAccess();
  return (
    <div className="space-y-6">
      <PageTitle>{t("payslips.title")}</PageTitle>
      {access.payslips === "none" ? (
        <Card className="p-8 text-center text-muted-foreground">
          {t("shell.noModuleAccess", { module: t("shell.nav.payslips") })}
        </Card>
      ) : (
        <PeriodsPanel />
      )}
    </div>
  );
}
