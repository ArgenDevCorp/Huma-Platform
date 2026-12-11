/** "⋯" menu per row (decision 6): view profile, edit, upload, sheet and the lifecycle action. */
import { Link } from "@tanstack/react-router";
import { Ban, Download, Eye, MoreHorizontal, Paperclip, Pencil } from "lucide-react";
import { Button } from "@/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { LIFECYCLE_ACTION_UI } from "@/components/person/person-actions";
import { useT } from "@/lib/i18n";
import type { LifecycleAction } from "@/lib/people/lifecycle-actions";
import type { RosterRow } from "@/lib/people/types";

export function RowActions({
  row,
  canEdit,
  canUpload,
  canSheet,
  action,
  canCancelHire = false,
  onEdit,
  onUpload,
  onSheet,
  onAction,
  onCancelHire,
}: {
  row: RosterRow;
  canEdit: boolean;
  canUpload: boolean;
  canSheet: boolean;
  action: LifecycleAction | null;
  /** PL-04: "Cancelar ingreso" for a hire that has not happened. */
  canCancelHire?: boolean;
  onEdit: () => void;
  onUpload: () => void;
  onSheet: () => void;
  onAction: (kind: LifecycleAction) => void;
  onCancelHire?: () => void;
}) {
  const { t } = useT();
  const Lifecycle = action ? LIFECYCLE_ACTION_UI[action].icon : null;
  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <Button
          variant="ghost"
          size="icon"
          aria-label={t("peopleList.rowActions.menu", { name: row.fullName })}
        >
          <MoreHorizontal className="h-4 w-4" />
        </Button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end">
        <DropdownMenuItem asChild>
          <Link to="/dashboard/people/$employeeId" params={{ employeeId: row.id }}>
            <Eye className="h-3.5 w-3.5" /> {t("peopleList.rowActions.view")}
          </Link>
        </DropdownMenuItem>
        {canEdit && (
          <DropdownMenuItem onSelect={onEdit}>
            <Pencil className="h-3.5 w-3.5" /> {t("peopleList.rowActions.edit")}
          </DropdownMenuItem>
        )}
        {canUpload && (
          <DropdownMenuItem onSelect={onUpload}>
            <Paperclip className="h-3.5 w-3.5" /> {t("peopleList.rowActions.upload")}
          </DropdownMenuItem>
        )}
        {canSheet && (
          <DropdownMenuItem onSelect={onSheet}>
            <Download className="h-3.5 w-3.5" /> {t("peopleList.rowActions.sheet")}
          </DropdownMenuItem>
        )}
        {action && Lifecycle && (
          <DropdownMenuItem onSelect={() => onAction(action)}>
            <Lifecycle className="h-3.5 w-3.5" /> {t(LIFECYCLE_ACTION_UI[action].labelKey)}
          </DropdownMenuItem>
        )}
        {canCancelHire && onCancelHire && (
          <DropdownMenuItem onSelect={onCancelHire} className="text-destructive">
            <Ban className="h-3.5 w-3.5" /> {t("people.cancelHire.action")}
          </DropdownMenuItem>
        )}
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
