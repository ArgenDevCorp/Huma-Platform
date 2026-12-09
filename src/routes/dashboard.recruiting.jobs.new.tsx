import { humaHead } from "@/lib/page-head";
import { translate } from "@/lib/i18n";
import { createFileRoute } from "@tanstack/react-router";
import { RecruitingJobEditorPage } from "@/components/recruiting/jobs/job-editor-page";

export const Route = createFileRoute("/dashboard/recruiting/jobs/new")({
  head: () => humaHead(translate("ats.titles.newJob"), translate("ats.titles.description")),
  component: NewJobPage,
});

function NewJobPage() {
  const { session } = Route.useRouteContext();
  return <RecruitingJobEditorPage key={session.activeOrganizationId} session={session} />;
}
