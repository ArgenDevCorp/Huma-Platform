/** Profile header: name, position, area, file number, status and header actions. */
import { Link } from "@tanstack/react-router";
import { useEffect, useState } from "react";
import { ArrowLeft } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { PageTitle } from "@/components/page-title";
import { PersonActions } from "@/components/person/person-actions";
import { useT } from "@/lib/i18n";
import { valueLabel } from "@/lib/people/display";
import { useActiveOrg, useOrgToday } from "@/lib/people/hooks";
import {
  DEFAULT_PEOPLE_SEARCH,
  recallPeopleSearch,
  sessionSearchStorage,
  type PeopleSearch,
} from "@/lib/people/list-search";
import { LIFECYCLE_LABEL, formatFileNumber } from "@/lib/people/mapping";
import { deriveLifecycle } from "@/lib/people/model";
import type { RosterRow } from "@/lib/people/types";

export function PersonHeader({ employee }: { employee: RosterRow }) {
  const { t } = useT();
  const today = useOrgToday();
  const status = valueLabel(LIFECYCLE_LABEL[deriveLifecycle(employee, today)], t);
  const { orgId } = useActiveOrg();
  // PL-12: back to the list as it was left. Read after mount (sessionStorage is client-only,
  // and the server render must match the first client render).
  const [backSearch, setBackSearch] = useState<PeopleSearch>(DEFAULT_PEOPLE_SEARCH);
  useEffect(() => setBackSearch(recallPeopleSearch(sessionSearchStorage(), orgId)), [orgId]);
  return (
    <div className="space-y-3">
      <Link
        to="/dashboard/people"
        search={backSearch}
        className="inline-flex items-center gap-1 text-sm text-muted-foreground hover:text-foreground"
      >
        <ArrowLeft className="h-3.5 w-3.5" /> {t("personPage.back")}
      </Link>
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0">
          <PageTitle preserveCase>{employee.fullName}</PageTitle>
          <p className="text-sm text-muted-foreground">
            {[employee.position, employee.departmentName, formatFileNumber(employee.fileNumber)]
              .filter(Boolean)
              .join(" · ")}
          </p>
          <Badge variant="secondary" className="mt-2">
            {status}
          </Badge>
        </div>
        <PersonActions employee={employee} />
      </div>
    </div>
  );
}
