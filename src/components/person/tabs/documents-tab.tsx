/** Documents tab (records:view): document manager of the record. */
import { RecordDocuments } from "@/components/person/record-documents";
import { useModuleAccess } from "@/lib/people/hooks";
import type { EmployeeOverview } from "@/lib/people/types";

export function DocumentsTab({ overview }: { overview: EmployeeOverview }) {
  const access = useModuleAccess();
  return (
    <RecordDocuments
      employeeId={overview.employee.id}
      personName={overview.employee.fullName}
      // Decision 11: upload needs records:view (this tab) and records or payroll edit.
      canUpload={access.records === "edit" || access.payroll === "edit"}
      canCreateFolder={access.records === "edit"}
    />
  );
}
