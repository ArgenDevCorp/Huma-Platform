import { createFileRoute, redirect } from "@tanstack/react-router";

export const Route = createFileRoute("/dashboard/recruiting/")({
  beforeLoad: () => {
    throw redirect({ to: "/dashboard/recruiting/jobs", search: { status: undefined } });
  },
});
