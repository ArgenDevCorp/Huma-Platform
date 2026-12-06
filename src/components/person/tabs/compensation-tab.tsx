/** Compensation tab (B19 part B): payroll:edit only. */
import { CompensationPanel } from "@/components/compensation/compensation-panel";
import type { EmployeeOverview } from "@/lib/people/types";

export function CompensationTab({ overview }: { overview: EmployeeOverview }) {
  return <CompensationPanel employeeId={overview.employee.id} />;
}
