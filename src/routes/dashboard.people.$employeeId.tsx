import { createFileRoute, useNavigate } from "@tanstack/react-router";
import { RotateCcw } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { PageTitle } from "@/components/page-title";
import { PersonHeader } from "@/components/person/person-header";
import { HistoryTab } from "@/components/person/tabs/history-tab";
import { CompensationTab } from "@/components/person/tabs/compensation-tab";
import { PayslipsTab } from "@/components/person/tabs/payslips-tab";
import { AbsencesTab } from "@/components/person/tabs/absences-tab";
import { DocumentsTab } from "@/components/person/tabs/documents-tab";
import { OnboardingTab } from "@/components/person/tabs/onboarding-tab";
import { PersonalTab } from "@/components/person/tabs/personal-tab";
import { SummaryTab } from "@/components/person/tabs/summary-tab";
import { translate, useT } from "@/lib/i18n";
import { humaHead } from "@/lib/page-head";
import { resolvePersonTab, visiblePersonTabs, type PersonTabId } from "@/lib/person/tabs";
import { useEmployeeOverview, useModuleAccess } from "@/lib/people/hooks";
import { accessQueryOptions, employeeOverviewQueryOptions } from "@/lib/people/queries";
import { peopleErrorCode, type EmployeeOverview } from "@/lib/people/types";
import { peopleVisibility } from "@/lib/people/visibility";
import { cn } from "@/lib/utils";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export const Route = createFileRoute("/dashboard/people/$employeeId")({
  validateSearch: (search: Record<string, unknown>): { tab?: string } => ({
    tab: typeof search.tab === "string" ? search.tab.slice(0, 40) : undefined,
  }),
  loader: async ({ context, params }) => {
    const orgId = context.session.activeOrganizationId;
    if (!orgId || !UUID.test(params.employeeId)) return;
    const { access } = await context.queryClient.ensureQueryData(accessQueryOptions(orgId));
    if (peopleVisibility(access).list)
      await context.queryClient.prefetchQuery(
        employeeOverviewQueryOptions(orgId, params.employeeId),
      );
  },
  // Fixed title: the person's name never goes to the title or the URL.
  head: () =>
    humaHead(translate("personPage.meta.title"), translate("personPage.meta.description")),
  component: PersonPage,
});

const TAB_COMPONENT: Record<PersonTabId, (p: { overview: EmployeeOverview }) => React.ReactNode> = {
  summary: SummaryTab,
  personal: PersonalTab,
  documents: DocumentsTab,
  absences: AbsencesTab,
  onboarding: OnboardingTab,
  history: HistoryTab,
  compensation: CompensationTab,
  payslips: PayslipsTab,
};

function NotFound() {
  const { t } = useT();
  return (
    <Card role="alert" className="p-8 text-center text-muted-foreground">
      {t("people.errors.not_found")}
    </Card>
  );
}

function PersonPage() {
  const { t } = useT();
  const { employeeId } = Route.useParams();
  const access = useModuleAccess();
  if (!peopleVisibility(access).list) {
    return (
      <div className="space-y-6">
        <PageTitle>{t("peopleList.title")}</PageTitle>
        <Card className="p-8 text-center text-muted-foreground">
          {t("shell.noModuleAccess", { module: t("shell.nav.people") })}
        </Card>
      </div>
    );
  }
  if (!UUID.test(employeeId)) return <NotFound />;
  // Keyed by person: local state (e.g. revealed sensitive data) never carries over to another.
  return <PersonProfile key={employeeId} employeeId={employeeId} />;
}

function PersonProfile({ employeeId }: { employeeId: string }) {
  const { t } = useT();
  const access = useModuleAccess();
  const { tab: requested } = Route.useSearch();
  const navigate = useNavigate({ from: Route.fullPath });
  const q = useEmployeeOverview(employeeId);
  const tabs = visiblePersonTabs(access);
  const tab = resolvePersonTab(requested, access);

  if (q.isError) {
    const code = peopleErrorCode(q.error);
    if (code === "not_found" || code === "invalid") return <NotFound />;
    return (
      <Card className="flex flex-col items-center gap-3 p-8 text-center">
        <p role="alert">{t(`people.errors.${code}`)}</p>
        <Button variant="outline" size="sm" onClick={() => void q.refetch()}>
          <RotateCcw className="h-3.5 w-3.5" /> {t("personPage.errors.retry")}
        </Button>
      </Card>
    );
  }
  if (!q.data) {
    return (
      <p className="text-sm text-muted-foreground" aria-busy="true">
        {t("people.loading")}
      </p>
    );
  }
  const overview = q.data;
  const Body = TAB_COMPONENT[tab];
  return (
    <div className="space-y-6">
      <PersonHeader employee={overview.employee} />
      <div
        role="tablist"
        aria-label={t("personPage.meta.title")}
        className="flex gap-1 overflow-x-auto border-b"
      >
        {tabs.map((def) => (
          <button
            key={def.id}
            type="button"
            role="tab"
            id={`person-tab-${def.id}`}
            aria-selected={def.id === tab}
            aria-controls="person-tabpanel"
            onClick={() =>
              void navigate({
                search: { tab: def.id === "summary" ? undefined : def.id },
                replace: true,
              })
            }
            className={cn(
              "shrink-0 whitespace-nowrap border-b-2 px-3 py-2 text-sm font-medium",
              def.id === tab
                ? "border-primary text-foreground"
                : "border-transparent text-muted-foreground hover:text-foreground",
            )}
          >
            {t(def.labelKey)}
          </button>
        ))}
      </div>
      <div role="tabpanel" id="person-tabpanel" aria-labelledby={`person-tab-${tab}`}>
        <Body overview={overview} />
      </div>
    </div>
  );
}
