import { createFileRoute, Link } from "@tanstack/react-router";
import { PageTitle } from "@/components/page-title";
import { Card } from "@/components/ui/card";
import { UploadWizard } from "@/components/payslips/wizard/upload-wizard";
import { translate, useT } from "@/lib/i18n";
import { humaHead } from "@/lib/page-head";
import { useModuleAccess } from "@/lib/people/hooks";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export const Route = createFileRoute("/dashboard/payslips/new")({
  validateSearch: (search: Record<string, unknown>): { batch?: string } => ({
    batch: typeof search.batch === "string" && UUID.test(search.batch) ? search.batch : undefined,
  }),
  head: () => humaHead(translate("payslips.wizard.title"), translate("payslips.meta.description")),
  component: NewPayslipsPage,
});

function NewPayslipsPage() {
  const { t } = useT();
  const { batch } = Route.useSearch();
  const access = useModuleAccess();
  return (
    <div className="space-y-6">
      <Link to="/dashboard/payslips" className="text-sm underline-offset-4 hover:underline">
        ← {t("payslips.title")}
      </Link>
      <PageTitle>{t("payslips.wizard.title")}</PageTitle>
      {access.payslips !== "edit" ? (
        <Card className="p-8 text-center text-muted-foreground">
          {t("shell.noModuleAccess", { module: t("shell.nav.payslips") })}
        </Card>
      ) : (
        <UploadWizard key={batch ?? "new"} resumeBatchId={batch} />
      )}
    </div>
  );
}
