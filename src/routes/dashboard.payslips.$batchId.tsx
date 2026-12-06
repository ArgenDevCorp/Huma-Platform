import { createFileRoute, Link } from "@tanstack/react-router";
import { PageTitle } from "@/components/page-title";
import { Card } from "@/components/ui/card";
import { BatchDetail } from "@/components/payslips/dashboard/batch-detail";
import { translate, useT } from "@/lib/i18n";
import { humaHead } from "@/lib/page-head";
import { useModuleAccess } from "@/lib/people/hooks";
import { accessQueryOptions } from "@/lib/people/queries";
import { payslipBatchQueryOptions } from "@/lib/payslips/queries";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export const Route = createFileRoute("/dashboard/payslips/$batchId")({
  head: () => humaHead(translate("payslips.meta.title"), translate("payslips.meta.description")),
  loader: async ({ context, params }) => {
    const orgId = context.session.activeOrganizationId;
    if (!orgId || !UUID.test(params.batchId)) return;
    const { access } = await context.queryClient.ensureQueryData(accessQueryOptions(orgId));
    if (access.payslips !== "none")
      await context.queryClient.prefetchQuery(payslipBatchQueryOptions(orgId, params.batchId));
  },
  component: PayslipBatchPage,
});

function PayslipBatchPage() {
  const { t } = useT();
  const { batchId } = Route.useParams();
  const access = useModuleAccess();
  return (
    <div className="space-y-6">
      <Link to="/dashboard/payslips" className="text-sm underline-offset-4 hover:underline">
        ← {t("payslips.title")}
      </Link>
      <PageTitle>{t("payslips.title")}</PageTitle>
      {access.payslips === "none" || !UUID.test(batchId) ? (
        <Card className="p-8 text-center text-muted-foreground">
          {t("shell.noModuleAccess", { module: t("shell.nav.payslips") })}
        </Card>
      ) : (
        <BatchDetail batchId={batchId} />
      )}
    </div>
  );
}
