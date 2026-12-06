/** Absences tab (absences:view): wraps the B13 component. */
import { RecordAbsences } from "@/components/absences/record-absences";
import type { EmployeeOverview } from "@/lib/people/types";

export function AbsencesTab({ overview }: { overview: EmployeeOverview }) {
  return <RecordAbsences employeeId={overview.employee.id} name={overview.employee.fullName} />;
}
