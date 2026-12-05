/**
 * Org chart (B13 part A). Read-only: the user's client reads `employee_roster` (RLS applies)
 * with only the non-sensitive columns of decision 3, active employees only.
 */
import type { OrgChartData, OrgChartPerson } from "@/lib/org-chart/types";
import type { PeopleContext } from "../people/context";
import { fetchAllPages } from "../people/roster";

type Ctx = Pick<PeopleContext, "db" | "orgId">;
type Raw = Record<string, unknown>;

const COLUMNS =
  "id, full_name, position, department_id, department_name, country, city, manager_id";

const str = (v: unknown) => (v === null || v === undefined || v === "" ? null : String(v));

export function toOrgChartPerson(r: Raw): OrgChartPerson {
  const location = [str(r.city), str(r.country)].filter(Boolean).join(", ");
  return {
    id: String(r.id),
    fullName: String(r.full_name ?? ""),
    position: str(r.position),
    departmentId: String(r.department_id ?? ""),
    departmentName: String(r.department_name ?? ""),
    location: location || null,
    managerId: str(r.manager_id),
  };
}

export async function getOrgChart(ctx: Ctx): Promise<OrgChartData> {
  const raw = await fetchAllPages<Raw>((from, to) =>
    ctx.db
      .from("employee_roster")
      .select(COLUMNS)
      .eq("organization_id", ctx.orgId)
      .neq("stage", "exited")
      .order("file_number")
      .range(from, to)
      .returns<Raw[]>(),
  );
  return { people: raw.map(toOrgChartPerson) };
}
