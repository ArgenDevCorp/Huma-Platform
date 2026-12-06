/** Downloads the printable record sheet with the current file list (records:view). */
import { useState } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { translate } from "@/lib/i18n";
import { fetchEmployeeFiles } from "@/lib/files/hooks";
import { fileErrorCode } from "@/lib/files/types";
import { downloadRecordSheet } from "@/lib/person/record-sheet";
import { useActiveOrg } from "@/lib/people/hooks";
import { formatFileNumber } from "@/lib/people/mapping";
import { toPayrollPerson } from "@/lib/people/model";
import type { RosterRow } from "@/lib/people/types";

export function useRecordSheet(today: string) {
  const queryClient = useQueryClient();
  const { orgId } = useActiveOrg();
  const [busyId, setBusyId] = useState<string | null>(null);
  const download = async (row: RosterRow) => {
    if (busyId) return;
    setBusyId(row.id);
    try {
      const { files } = await fetchEmployeeFiles(queryClient, orgId, row.id);
      downloadRecordSheet(
        {
          fileNumber: formatFileNumber(row.fileNumber),
          name: row.fullName,
          area: row.departmentName,
          role: row.position ?? "",
          country: row.country ?? "",
          joinedIso: row.hireDate,
          lifecycle: toPayrollPerson(row, today).lifecycle,
        },
        files,
      );
    } catch (error) {
      toast.error(translate(`files.errors.${fileErrorCode(error)}`));
    } finally {
      setBusyId(null);
    }
  };
  return { download, busyId };
}
