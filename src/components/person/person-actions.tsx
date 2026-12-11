/**
 * Header actions of the profile (B22 decision 27): Edit, Download sheet and the lifecycle action.
 * B16 adds "Generate document" and B14 the portal invitation here. Below `sm` they collapse
 * into a "⋯" menu (decision 29).
 */
import { useState } from "react";
import {
  Ban,
  Download,
  FilePlus2,
  MoreHorizontal,
  Pencil,
  RotateCcw,
  Rocket,
  Undo,
  Undo2,
  UserX,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { EmployeeEditDialog } from "@/components/employee-edit-dialog";
import {
  LifecycleActionDialog,
  type LifecycleTarget,
} from "@/components/person/lifecycle-action-dialog";
import { GenerateDocumentDialog } from "@/components/doc-templates/generate/generate-document-dialog";
import { docPermissions } from "@/lib/doc-templates/hooks";
import { useRecordSheet } from "@/components/person/use-record-sheet";
import { useT } from "@/lib/i18n";
import { useModuleAccess, useOrgToday } from "@/lib/people/hooks";
import {
  canCancelHire,
  canReopenHire,
  lifecycleActionFor,
  type LifecycleAction,
} from "@/lib/people/lifecycle-actions";
import { CancelHireDialog, type CancelHireTarget } from "@/components/person/cancel-hire-dialog";
import { ReopenHireDialog, type ReopenHireTarget } from "@/components/person/reopen-hire-dialog";
import { deriveLifecycle } from "@/lib/people/model";
import { peopleVisibility } from "@/lib/people/visibility";
import type { RosterRow } from "@/lib/people/types";

export const LIFECYCLE_ACTION_UI: Record<
  LifecycleAction,
  { labelKey: string; icon: typeof Rocket }
> = {
  onb: { labelKey: "payroll.rowActions.startOnboarding", icon: Rocket },
  cancel: { labelKey: "payroll.rowActions.cancelExit", icon: Undo2 },
  react: { labelKey: "payroll.rowActions.reactivate", icon: RotateCcw },
  off: { labelKey: "payroll.rowActions.offboard", icon: UserX },
};

export function PersonActions({ employee }: { employee: RosterRow }) {
  const { t } = useT();
  const access = useModuleAccess();
  const today = useOrgToday();
  const v = peopleVisibility(access);
  const canEdit = access.records === "edit" || access.payroll === "edit";
  const action = lifecycleActionFor(
    {
      lifecycle: deriveLifecycle(employee, today),
      stage: employee.stage,
      hireCancelled: employee.hireCancelled,
    },
    access,
  );
  const sheet = useRecordSheet(today);
  const [editOpen, setEditOpen] = useState(false);
  const [target, setTarget] = useState<LifecycleTarget | null>(null);
  const [genOpen, setGenOpen] = useState(false);
  const [cancelHireFor, setCancelHireFor] = useState<CancelHireTarget | null>(null);
  const [reopenFor, setReopenFor] = useState<ReopenHireTarget | null>(null);
  // Exited people only block sign mode (decision 27): a certificate saved to the record is normal.
  const docPerms = docPermissions(access);
  const canGenerate = docPerms.generate && (employee.stage !== "exited" || docPerms.saveToRecord);
  const openAction = () =>
    action &&
    setTarget({
      kind: action,
      person: {
        id: employee.id,
        name: employee.fullName,
        joined: employee.hireDate,
        personalEmail: employee.personalEmail ?? "",
      },
    });
  const items = [
    canEdit && {
      key: "edit",
      label: t("employeeEdit.action"),
      icon: Pencil,
      run: () => setEditOpen(true),
    },
    v.files && {
      key: "sheet",
      label: t("peopleList.rowActions.sheet"),
      icon: Download,
      run: () => void sheet.download(employee),
    },
    canGenerate && {
      key: "generate",
      label: t("docGeneration.action"),
      icon: FilePlus2,
      run: () => setGenOpen(true),
    },
    action && {
      key: "lifecycle",
      label: t(LIFECYCLE_ACTION_UI[action].labelKey),
      icon: LIFECYCLE_ACTION_UI[action].icon,
      run: openAction,
    },
    canCancelHire(employee, today, access) && {
      key: "cancelHire",
      label: t("people.cancelHire.action"),
      icon: Ban,
      run: () =>
        setCancelHireFor({ id: employee.id, name: employee.fullName, hireDate: employee.hireDate }),
    },
    canReopenHire(employee, access) && {
      key: "reopenHire",
      label: t("people.reopenHire.action"),
      icon: Undo,
      run: () =>
        setReopenFor({ id: employee.id, name: employee.fullName, hireDate: employee.hireDate }),
    },
  ].filter(Boolean) as { key: string; label: string; icon: typeof Rocket; run: () => void }[];
  if (items.length === 0) return null;
  return (
    <>
      <div className="hidden flex-wrap gap-2 sm:flex">
        {items.map(({ key, label, icon: Icon, run }) => (
          <Button
            key={key}
            variant="outline"
            size="sm"
            className="gap-1.5"
            onClick={run}
            disabled={key === "sheet" && sheet.busyId !== null}
          >
            <Icon className="h-3.5 w-3.5" /> {label}
          </Button>
        ))}
      </div>
      <div className="sm:hidden">
        <DropdownMenu>
          <DropdownMenuTrigger asChild>
            <Button variant="outline" size="icon" aria-label={t("personPage.actionsMenu")}>
              <MoreHorizontal className="h-4 w-4" />
            </Button>
          </DropdownMenuTrigger>
          <DropdownMenuContent align="end">
            {items.map(({ key, label, icon: Icon, run }) => (
              <DropdownMenuItem key={key} onSelect={run}>
                <Icon className="h-3.5 w-3.5" /> {label}
              </DropdownMenuItem>
            ))}
          </DropdownMenuContent>
        </DropdownMenu>
      </div>
      {canEdit && editOpen && (
        <EmployeeEditDialog employeeId={employee.id} open={editOpen} onOpenChange={setEditOpen} />
      )}
      {canGenerate && genOpen && (
        <GenerateDocumentDialog
          open={genOpen}
          onOpenChange={setGenOpen}
          employee={{ id: employee.id, name: employee.fullName }}
        />
      )}
      <LifecycleActionDialog target={target} onClose={() => setTarget(null)} />
      <CancelHireDialog target={cancelHireFor} onClose={() => setCancelHireFor(null)} />
      <ReopenHireDialog target={reopenFor} onClose={() => setReopenFor(null)} />
    </>
  );
}
