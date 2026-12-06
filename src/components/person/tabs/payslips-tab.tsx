/** Payslips tab (B15 T10, reserved by B22): payslips:view, not documents nor payroll. */
import { EmployeePayslipsPanel } from "@/components/payslips/employee-payslips-panel";
import type { EmployeeOverview } from "@/lib/people/types";

export function PayslipsTab({ overview }: { overview: EmployeeOverview }) {
  return <EmployeePayslipsPanel employeeId={overview.employee.id} />;
}
