import { createFileRoute } from "@tanstack/react-router";

export const Route = createFileRoute("/api/v1/jobs")({
  server: {
    handlers: {
      GET: async ({ request }) => {
        const { handleRecruitingJobsApi } = await import("@/server/recruiting/api-jobs");
        return handleRecruitingJobsApi(request);
      },
    },
  },
});
