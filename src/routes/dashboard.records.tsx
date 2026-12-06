import { createFileRoute, redirect } from "@tanstack/react-router";
import { resolveLegacyPerson } from "@/lib/people/legacy-redirect";
import { rosterQueryOptions } from "@/lib/people/queries";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/**
 * B22 decision 21: Legajos moved to "Personas". `?person=` (uuid, file number or exact name of
 * old links) goes to the profile; anything else to the list. Temporary redirect (307).
 */
export const Route = createFileRoute("/dashboard/records")({
  validateSearch: (search: Record<string, unknown>): { person?: string } => ({
    person: typeof search.person === "string" ? search.person.slice(0, 200) : undefined,
  }),
  beforeLoad: async ({ search, context }) => {
    const value = search.person?.trim();
    let target = resolveLegacyPerson(value, []);
    if (value && !UUID.test(value)) {
      const orgId = context.session.activeOrganizationId;
      const roster = orgId
        ? await context.queryClient.ensureQueryData(rosterQueryOptions(orgId)).catch(() => null)
        : null;
      target = resolveLegacyPerson(value, roster?.rows ?? []);
    }
    if (target.to === "detail") {
      throw redirect({
        to: "/dashboard/people/$employeeId",
        params: { employeeId: target.id },
        replace: true,
      });
    }
    throw redirect({
      to: "/dashboard/people",
      search: { view: "all", q: target.q ?? "", page: 1 },
      replace: true,
    });
  },
});
