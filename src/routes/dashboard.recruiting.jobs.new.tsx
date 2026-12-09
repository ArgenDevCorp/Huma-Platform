import { createFileRoute } from "@tanstack/react-router";
import { RecruitingJobEditorPage } from "@/components/recruiting/jobs/job-editor-page";

export const Route = createFileRoute("/dashboard/recruiting/jobs/new")({
  component: NewJobPage,
});

function NewJobPage() {
  const { session } = Route.useRouteContext();
  return <RecruitingJobEditorPage key={session.activeOrganizationId} session={session} />;
}
