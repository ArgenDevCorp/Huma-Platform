import { useState } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogFooter,
  DialogDescription,
} from "@/components/ui/dialog";
import { UploadCloud } from "lucide-react";
import {
  DOC_CATEGORY_SLUGS,
  docCategoryLabelBySlug,
  isDocCategorySlug,
  type DocCategorySlug,
} from "@/lib/doc-categories";
import { useT } from "@/lib/i18n";
import { RECORD_FILE_TYPES, acceptAttr, precheckFile } from "@/lib/files/limits";
import { useEmployeeFiles, useFileActions } from "@/lib/files/hooks";
import { type FileErrorCode } from "@/lib/files/types";
import { DASH } from "./record-fields";
import { CUSTOM_FOLDER_PREFIX, fileErrorMessage } from "./record-documents";

/** 3-step wizard: select file → edit name → choose folder. */
export function UploadWizard({
  open,
  onOpenChange,
  personId,
  personName,
  defaultCategory,
}: {
  open: boolean;
  onOpenChange: (v: boolean) => void;
  personId: string;
  personName: string;
  defaultCategory?: DocCategorySlug;
}) {
  const { t } = useT();
  const actions = useFileActions();
  // Custom folders of this record (also when the wizard opens from the table row).
  const { folders } = useEmployeeFiles(open ? personId : null);
  const [step, setStep] = useState(1);
  const [file, setFile] = useState<File | null>(null);
  const fileName = file?.name ?? "";
  const [docName, setDocName] = useState("");
  const [target, setTarget] = useState<string>(defaultCategory ?? DOC_CATEGORY_SLUGS[0]);
  const [saving, setSaving] = useState(false);

  const reset = () => {
    setStep(1);
    setFile(null);
    setDocName("");
    setTarget(defaultCategory ?? DOC_CATEGORY_SLUGS[0]);
    setSaving(false);
  };

  const close = (v: boolean) => {
    if (!v && saving) return;
    if (!v) reset();
    onOpenChange(v);
  };

  const targetLabel = (value: string) => {
    if (isDocCategorySlug(value)) return docCategoryLabelBySlug(value, t);
    const id = value.slice(CUSTOM_FOLDER_PREFIX.length);
    return folders.find((f) => f.id === id)?.name ?? DASH;
  };

  const confirm = async () => {
    if (!file || saving) return;
    const label = targetLabel(target);
    setSaving(true);
    try {
      await actions.uploadEmployeeFile({
        employeeId: personId,
        name: (docName.trim() || fileName).slice(0, 200),
        ...(isDocCategorySlug(target)
          ? { category: target }
          : { folderId: target.slice(CUSTOM_FOLDER_PREFIX.length) }),
        file,
      });
      toast.success(t("records.upload.success", { category: label, name: personName }));
      reset();
      onOpenChange(false);
    } catch (error) {
      setSaving(false);
      toast.error(fileErrorMessage(error, t));
    }
  };

  return (
    <Dialog open={open} onOpenChange={close}>
      <DialogContent className="max-w-md">
        <DialogHeader>
          <DialogTitle className="uppercase tracking-tight">
            {t("records.upload.title")}
          </DialogTitle>
          <DialogDescription>
            {t("records.upload.stepOf", { step, name: personName })}
          </DialogDescription>
        </DialogHeader>

        {step === 1 && (
          <div className="space-y-3">
            <label className="flex cursor-pointer flex-col items-center justify-center gap-2 rounded-xl border border-dashed border-border p-8 text-center hover:bg-muted/40">
              <UploadCloud className="h-6 w-6 text-primary" />
              <span className="text-sm font-medium">{t("records.upload.selectFile")}</span>
              <span className="text-xs text-muted-foreground">
                {t("files.hints.recordTypes")} · {t("files.hints.maxSize")}
              </span>
              <input
                type="file"
                className="hidden"
                accept={acceptAttr(RECORD_FILE_TYPES)}
                onChange={(e) => {
                  const input = e.currentTarget;
                  const f = input.files?.[0];
                  if (!f) return;
                  const problem: FileErrorCode | null = precheckFile(f, RECORD_FILE_TYPES);
                  if (problem) {
                    input.value = "";
                    toast.error(t(`files.errors.${problem}`));
                    return;
                  }
                  setFile(f);
                  setDocName(f.name.replace(/\.[^.]+$/, "").slice(0, 200));
                  setStep(2);
                }}
              />
            </label>
          </div>
        )}

        {step === 2 && (
          <div className="space-y-3">
            <p className="text-xs text-muted-foreground">
              {t("records.upload.fileLabel", { fileName })}
            </p>
            <div className="space-y-1.5">
              <span className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">
                {t("records.upload.docName")}
              </span>
              <Input
                value={docName}
                maxLength={200}
                onChange={(e) => setDocName(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === "Enter" && docName.trim()) setStep(3);
                }}
                aria-label={t("records.upload.docName")}
                placeholder={t("records.upload.docNamePlaceholder")}
              />
            </div>
          </div>
        )}

        {step === 3 && (
          <div className="space-y-3">
            <span className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">
              {t("records.upload.folder")}
            </span>
            <Select value={target} onValueChange={setTarget} disabled={saving}>
              <SelectTrigger>
                <SelectValue placeholder={t("records.upload.folderPlaceholder")} />
              </SelectTrigger>
              <SelectContent>
                {DOC_CATEGORY_SLUGS.map((slug) => (
                  <SelectItem key={slug} value={slug}>
                    {docCategoryLabelBySlug(slug, t)}
                  </SelectItem>
                ))}
                {folders.map((f) => (
                  <SelectItem key={f.id} value={`${CUSTOM_FOLDER_PREFIX}${f.id}`}>
                    {f.name}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
        )}

        <DialogFooter className="gap-2 sm:justify-between">
          <Button
            variant="ghost"
            disabled={saving}
            onClick={() => (step === 1 ? close(false) : setStep(step - 1))}
          >
            {step === 1 ? t("records.upload.cancel") : t("records.upload.back")}
          </Button>
          {step === 2 && (
            <Button disabled={!docName.trim()} onClick={() => setStep(3)}>
              {t("records.upload.continue")}
            </Button>
          )}
          {step === 3 && (
            <Button onClick={confirm} disabled={saving} aria-busy={saving}>
              {saving ? t("records.upload.uploading") : t("records.upload.confirm")}
            </Button>
          )}
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
