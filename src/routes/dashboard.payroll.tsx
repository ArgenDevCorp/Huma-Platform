import { createFileRoute, redirect } from "@tanstack/react-router";

/** B22 decision 21: Nómina moved to "Personas". Temporary redirect (307), no screen. */
export const Route = createFileRoute("/dashboard/payroll")({
  beforeLoad: () => {
    throw redirect({
      to: "/dashboard/people",
      search: { view: "current", q: "", page: 1 },
      replace: true,
    });
  },
});
