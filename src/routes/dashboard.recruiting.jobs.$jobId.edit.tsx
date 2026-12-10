import { humaHead } from "@/lib/page-head";
import { translate } from "@/lib/i18n";
import { createFileRoute } from "@tanstack/react-router";
import {
  RecruitingJobEditorPage,
  type EditorTab,
} from "@/components/recruiting/jobs/job-editor-page";

const TABS: readonly EditorTab[] = ["data", "team", "stages", "posting", "form"];

export const Route = createFileRoute("/dashboard/recruiting/jobs/$jobId/edit")({
  head: () => humaHead(translate("ats.titles.editJob"), translate("ats.titles.description")),
  validateSearch: (raw: Record<string, unknown>): { tab?: EditorTab } => ({
    tab: TABS.find((tab) => tab === raw.tab),
  }),
  component: EditJobPage,
});

function EditJobPage() {
  const { session } = Route.useRouteContext();
  const { jobId } = Route.useParams();
  const { tab } = Route.useSearch();
  const navigate = Route.useNavigate();
  return (
    <RecruitingJobEditorPage
      key={`${session.activeOrganizationId}:${jobId}`}
      session={session}
      jobId={jobId}
      tab={tab ?? "data"}
      onTabChange={(next) =>
        void navigate({ search: { tab: next === "data" ? undefined : next }, replace: true })
      }
    />
  );
}
