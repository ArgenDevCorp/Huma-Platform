import { useEffect, useState } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { documentErrorKey } from "@/lib/documents/errors";
import { PREBOARDING_FILE_TYPES, acceptAttr, precheckFile } from "@/lib/files/limits";
import type { DocumentRow, FileErrorCode } from "@/lib/files/types";
import { useT } from "@/lib/i18n";

/** Same types the server accepts for the paper scan (`mark_document_signed_offline`). */
const SCAN_TYPES = PREBOARDING_FILE_TYPES;

export function OfflineSignDialog({
  row,
  onOpenChange,
  onSave,
}: {
  row: DocumentRow | null;
  onOpenChange: (open: boolean) => void;
  onSave: (recipientId: string, file: File) => Promise<unknown>;
}) {
  const { t } = useT();
  const [file, setFile] = useState<File | undefined>();
  const [fileError, setFileError] = useState<FileErrorCode | null>(null);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    setFile(undefined);
    setFileError(null);
    setSaving(false);
  }, [row?.id]);

  const save = async () => {
    if (!row || !file || saving) return;
    setSaving(true);
    try {
      await onSave(row.id, file);
      toast.success(t("documents.b6.toast.offlineSaved"));
      onOpenChange(false);
    } catch (err) {
      toast.error(t(documentErrorKey(err)));
      setSaving(false);
    }
  };

  return (
    <Dialog open={!!row} onOpenChange={(v) => !saving && onOpenChange(v)}>
      <DialogContent className="max-w-md">
        <DialogHeader>
          <DialogTitle>{t("documents.b6.offline.title")}</DialogTitle>
          <DialogDescription>
            {t("documents.b6.offline.description", { name: row?.recipient ?? "" })}
          </DialogDescription>
        </DialogHeader>
        <div className="space-y-2">
          <label
            htmlFor="offline-scan"
            className="text-[11px] font-semibold uppercase tracking-wider text-muted-foreground"
          >
            {t("documents.b6.offline.file")}
          </label>
          <Input
            id="offline-scan"
            type="file"
            accept={acceptAttr(SCAN_TYPES)}
            onChange={(e) => {
              const f = e.target.files?.[0];
              const err = f ? precheckFile(f, SCAN_TYPES) : null;
              setFileError(err);
              setFile(f && !err ? f : undefined);
            }}
          />
          <p className="text-[11px] text-muted-foreground">{t("files.hints.maxSize")}</p>
          {fileError && (
            <p className="text-xs text-destructive" role="alert">
              {t(`files.errors.${fileError}`)}
            </p>
          )}
        </div>
        <DialogFooter className="gap-2">
          <Button variant="ghost" disabled={saving} onClick={() => onOpenChange(false)}>
            {t("documents.actions.close")}
          </Button>
          <Button disabled={!file || saving} onClick={() => void save()}>
            {saving ? t("documents.b6.offline.saving") : t("documents.b6.offline.save")}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
