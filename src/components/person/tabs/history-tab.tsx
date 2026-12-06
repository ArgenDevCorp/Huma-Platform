/** History tab (B19): records or payroll view; each source is filtered on the server. */
import { PersonTimeline } from "@/components/person-timeline/person-timeline";
import type { EmployeeOverview } from "@/lib/people/types";

export function HistoryTab({ overview }: { overview: EmployeeOverview }) {
  const e = overview.employee;
  return <PersonTimeline employeeId={e.id} hireDate={e.hireDate} exitDate={e.exitDate} />;
}
