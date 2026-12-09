import { createFileRoute } from "@tanstack/react-router";

export const Route = createFileRoute("/api/v1/jobs/$jobId/stages")({
  server: {
    handlers: {
      GET: async ({ request, params }) => {
        const { handleRecruitingJobsApi } = await import("@/server/recruiting/api-jobs");
        return handleRecruitingJobsApi(request, params.jobId);
      },
    },
  },
});
