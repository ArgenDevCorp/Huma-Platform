import { createFileRoute } from "@tanstack/react-router";
import { RecruitingJobEditorPage } from "@/components/recruiting/jobs/job-editor-page";

export const Route = createFileRoute("/dashboard/recruiting/jobs/$jobId/edit")({
  component: EditJobPage,
});

function EditJobPage() {
  const { session } = Route.useRouteContext();
  const { jobId } = Route.useParams();
  return (
    <RecruitingJobEditorPage
      key={`${session.activeOrganizationId}:${jobId}`}
      session={session}
      jobId={jobId}
    />
  );
}
