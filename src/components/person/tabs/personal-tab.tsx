/** Personal data tab (records:view). Sensitive data only on demand (decision 14). */
import { useMemo } from "react";
import { RecordDetailFields, toRecordDetail } from "@/components/person/record-fields";
import { DirectoryContactCard } from "@/components/person/directory-contact-card";
import { SensitiveReveal } from "@/components/person/sensitive-reveal";
import type { EmployeeOverview } from "@/lib/people/types";

export function PersonalTab({ overview }: { overview: EmployeeOverview }) {
  const d = useMemo(
    () => toRecordDetail({ employee: overview.employee, personal: overview.personal }),
    [overview],
  );
  return (
    <div className="space-y-6">
      <RecordDetailFields name={overview.employee.fullName} d={d} withSensitive={false} />
      <DirectoryContactCard employeeId={overview.employee.id} />
      {overview.canEditSensitive && <SensitiveReveal employeeId={overview.employee.id} />}
    </div>
  );
}
