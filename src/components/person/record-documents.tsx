import { useMemo, useState } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Badge } from "@/components/ui/badge";
import { Tooltip, TooltipContent, TooltipProvider, TooltipTrigger } from "@/components/ui/tooltip";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogFooter,
  DialogDescription,
} from "@/components/ui/dialog";
import {
  Eye,
  Download,
  ChevronDown,
  ChevronUp,
  FileText,
  Upload,
  FolderPlus,
  HelpCircle,
  Folder,
} from "lucide-react";
import { useT } from "@/lib/i18n";
import { useEmployeeFiles, useFileActions } from "@/lib/files/hooks";
import { fileErrorCode, type EmployeeFileRow } from "@/lib/files/types";
import { formatBytes, fileTypeLabel } from "@/lib/person/file-format";
import { DASH } from "./record-fields";
import { UploadWizard } from "./upload-wizard";

export type DocFolder = {
  /** Default folders: the category slug. Custom folders: the folder uuid. */
  id: string;
  /** i18n key for default folders; custom folders use `name` as typed. */
  nameKey?: string;
  name: string;
  tooltipKey: string;
  files: EmployeeFileRow[];
  custom?: boolean;
};

/** Message for a failed files call (codes of `files.errors`). */
export function fileErrorMessage(error: unknown, t: (key: string) => string): string {
  return t(`files.errors.${fileErrorCode(error)}`);
}

/** Default folders, one per category slug (the folder id is the slug). */
export const DEFAULT_FOLDERS: Omit<DocFolder, "files">[] = [
  {
    id: "personal",
    nameKey: "records.folders.personal.name",
    name: "Documentación Personal",
    tooltipKey: "records.folders.personal.tooltip",
  },
  {
    id: "employment",
    nameKey: "records.folders.employment.name",
    name: "Documentación Laboral",
    tooltipKey: "records.folders.employment.tooltip",
  },
  {
    id: "compensation",
    nameKey: "records.folders.compensation.name",
    name: "Compensaciones",
    tooltipKey: "records.folders.compensation.tooltip",
  },
  {
    id: "payslips",
    nameKey: "records.folders.payslips.name",
    name: "Recibos de sueldo",
    tooltipKey: "records.folders.payslips.tooltip",
  },
  {
    id: "leave",
    nameKey: "records.folders.leave.name",
    name: "Licencias y ausencias",
    tooltipKey: "records.folders.leave.tooltip",
  },
  {
    id: "training",
    nameKey: "records.folders.training.name",
    name: "Formación y desarrollo",
    tooltipKey: "records.folders.training.tooltip",
  },
  {
    id: "evaluations",
    nameKey: "records.folders.performance.name",
    name: "Evaluaciones de desempeño",
    tooltipKey: "records.folders.performance.tooltip",
  },
  {
    id: "benefits",
    nameKey: "records.folders.benefits.name",
    name: "Beneficios",
    tooltipKey: "records.folders.benefits.tooltip",
  },
  {
    id: "offboarding",
    nameKey: "records.folders.offboarding.name",
    name: "Offboarding",
    tooltipKey: "records.folders.offboarding.tooltip",
  },
  {
    id: "other",
    nameKey: "records.folders.other.name",
    name: "Otros",
    tooltipKey: "records.folders.other.tooltip",
  },
];

/** Custom folder values in the wizard's select carry a prefix, so they never collide with a slug. */
export const CUSTOM_FOLDER_PREFIX = "folder:";

export function FolderAccordion({ f }: { f: DocFolder }) {
  const { t, lang } = useT();
  const actions = useFileActions();
  const folderName = f.nameKey ? t(f.nameKey) : f.name;
  const [open, setOpen] = useState(false);
  const [preview, setPreview] = useState<EmployeeFileRow | null>(null);
  const [downloading, setDownloading] = useState<string | null>(null);

  const download = async (row: EmployeeFileRow) => {
    if (!row.hasFile || downloading) return;
    setDownloading(row.id);
    try {
      // Navigates to a 60-second signed URL on the Supabase origin (attachment).
      await actions.download("employee_file", row.id);
    } catch (error) {
      toast.error(fileErrorMessage(error, t));
    } finally {
      setDownloading(null);
    }
  };

  return (
    <div className="rounded-lg border border-border bg-card">
      <button
        type="button"
        onClick={() => setOpen((v) => !v)}
        className="flex w-full items-center gap-3 px-3 py-2.5 text-left transition-colors hover:bg-muted/40"
      >
        <Folder className="h-4 w-4 text-primary" />
        <span className="text-sm font-semibold flex-1">{folderName}</span>
        <TooltipProvider>
          <Tooltip>
            <TooltipTrigger asChild>
              <span className="inline-flex" onClick={(e) => e.stopPropagation()}>
                <HelpCircle className="h-3.5 w-3.5 text-muted-foreground" />
              </span>
            </TooltipTrigger>
            <TooltipContent className="max-w-xs text-xs">{t(f.tooltipKey)}</TooltipContent>
          </Tooltip>
        </TooltipProvider>
        <Badge variant="secondary" className="text-[10px]">
          {f.files.length}
        </Badge>
        {open ? <ChevronUp className="h-4 w-4" /> : <ChevronDown className="h-4 w-4" />}
      </button>
      {open && (
        <ul className="space-y-1.5 border-t border-border p-3">
          {f.files.length === 0 && (
            <li className="text-xs text-muted-foreground px-2 py-1">{t("records.folder.empty")}</li>
          )}
          {f.files.map((doc) => (
            <li
              key={doc.id}
              className="flex items-center gap-3 rounded-md border border-border bg-background p-2.5"
            >
              <FileText className="h-4 w-4 text-primary" />
              <div className="min-w-0 flex-1">
                <p className="truncate text-sm font-medium">{doc.name}</p>
                <p className="truncate text-[11px] text-muted-foreground">
                  {doc.fileName
                    ? t("records.folders.uploadedWithFile", { fileName: doc.fileName })
                    : t("records.folders.uploaded")}
                </p>
              </div>
              <Button variant="ghost" size="sm" className="gap-1.5" onClick={() => setPreview(doc)}>
                <Eye className="h-3.5 w-3.5" /> {t("records.folder.view")}
              </Button>
              <Button
                variant="ghost"
                size="sm"
                className="gap-1.5"
                disabled={!doc.hasFile || downloading !== null}
                aria-busy={downloading === doc.id}
                title={doc.hasFile ? undefined : t("files.download.noFile")}
                onClick={() => download(doc)}
              >
                <Download className="h-3.5 w-3.5" />{" "}
                {downloading === doc.id
                  ? t("files.download.downloading")
                  : t("records.folder.download")}
              </Button>
            </li>
          ))}
        </ul>
      )}
      <Dialog open={!!preview} onOpenChange={(v) => !v && setPreview(null)}>
        <DialogContent className="max-w-md">
          <DialogHeader>
            <DialogTitle className="break-words">{preview?.name}</DialogTitle>
            <DialogDescription>
              {preview?.hasFile ? t("files.download.notScanned") : t("files.download.noFile")}
            </DialogDescription>
          </DialogHeader>
          <dl className="grid grid-cols-[auto_1fr] gap-x-4 gap-y-2 text-sm">
            <dt className="text-muted-foreground">{t("records.folder.folder")}</dt>
            <dd>{folderName}</dd>
            {preview?.hasFile && (
              <>
                <dt className="text-muted-foreground">{t("files.download.fileName")}</dt>
                <dd className="break-all">{preview.fileName ?? DASH}</dd>
                <dt className="text-muted-foreground">{t("files.download.size")}</dt>
                <dd>{formatBytes(preview.sizeBytes, lang)}</dd>
                <dt className="text-muted-foreground">{t("files.download.type")}</dt>
                <dd>{fileTypeLabel(preview.mimeType)}</dd>
              </>
            )}
            {preview?.uploadedAt && (
              <>
                <dt className="text-muted-foreground">{t("files.download.uploadedAt")}</dt>
                <dd>
                  {new Date(preview.uploadedAt).toLocaleDateString(
                    lang === "en" ? "en-US" : "es-AR",
                  )}
                </dd>
              </>
            )}
            {preview && (
              <>
                <dt className="text-muted-foreground">{t("records.folder.source")}</dt>
                <dd>
                  {preview.source === "generated"
                    ? t("records.folder.sourceGenerated")
                    : preview.source === "preboarding"
                      ? t("records.folder.sourcePreboarding")
                      : preview.source === "signature"
                        ? t("records.folder.sourceSignature")
                        : t("records.folder.sourceManual")}
                </dd>
              </>
            )}
          </dl>
          {preview?.scanStatus === "infected" && (
            <p role="alert" className="text-sm text-destructive">
              {t("files.errors.file_blocked")}
            </p>
          )}
          {preview?.scanStatus === "pending" && (
            <p role="status" className="text-sm text-muted-foreground">
              {t("files.errors.file_pending_scan")}
            </p>
          )}
          <DialogFooter className="gap-2">
            <Button variant="outline" onClick={() => setPreview(null)}>
              {t("records.folder.close")}
            </Button>
            {preview?.hasFile && (
              <Button
                className="gap-1.5"
                disabled={
                  downloading !== null ||
                  preview.scanStatus === "infected" ||
                  preview.scanStatus === "pending"
                }
                aria-busy={downloading === preview.id}
                onClick={() => download(preview)}
              >
                <Download className="h-3.5 w-3.5" />{" "}
                {downloading === preview.id
                  ? t("files.download.downloading")
                  : t("files.download.button")}
              </Button>
            )}
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}

/** Builds the default + custom folders and places each file in its folder. */
function useMergedFolders(employeeId: string) {
  const files = useEmployeeFiles(employeeId);
  const merged = useMemo<DocFolder[]>(() => {
    const customIds = new Set(files.folders.map((c) => c.id));
    const folders: DocFolder[] = [
      ...DEFAULT_FOLDERS.map((f) => ({ ...f, files: [] as EmployeeFileRow[] })),
      ...files.folders.map((c) => ({
        id: c.id,
        name: c.name,
        tooltipKey: "records.folders.customTooltip",
        files: [] as EmployeeFileRow[],
        custom: true,
      })),
    ];
    const byId = new Map(folders.map((f) => [f.id, f]));
    for (const row of files.files) {
      // Default folder by slug, custom folder by uuid; anything else lands in "Otros".
      const key = row.folderId && customIds.has(row.folderId) ? row.folderId : row.category;
      (byId.get(key ?? "other") ?? byId.get("other"))!.files.push(row);
    }
    return folders;
  }, [files.files, files.folders]);
  return { files, merged };
}

/** Document manager of one record: folders, upload wizard and "Create folder" dialog. */
export function RecordDocuments({
  employeeId,
  personName,
  canUpload,
  canCreateFolder,
}: {
  employeeId: string;
  personName: string;
  canUpload: boolean;
  canCreateFolder: boolean;
}) {
  const { t } = useT();
  const { files, merged } = useMergedFolders(employeeId);
  const actions = useFileActions();
  const [docsOpen, setDocsOpen] = useState(true);
  const [newFolder, setNewFolder] = useState<string | null>(null);
  const [creatingFolder, setCreatingFolder] = useState(false);
  const [uploadOpen, setUploadOpen] = useState(false);
  const createFolder = async () => {
    const name = newFolder?.trim();
    if (!name || creatingFolder) return;
    const taken = merged.some(
      (f) => (f.nameKey ? t(f.nameKey) : f.name).toLowerCase() === name.toLowerCase(),
    );
    if (taken) {
      toast.error(t("records.newFolder.duplicate"));
      return;
    }
    setCreatingFolder(true);
    try {
      await actions.createFolder(employeeId, name);
      setNewFolder(null);
      toast.success(t("records.newFolder.created", { name }));
    } catch (error) {
      toast.error(fileErrorMessage(error, t));
    } finally {
      setCreatingFolder(false);
    }
  };
  return (
    <div>
      <div className="flex flex-wrap items-center justify-between gap-2">
        <button
          type="button"
          onClick={() => setDocsOpen((v) => !v)}
          aria-expanded={docsOpen}
          className="flex items-center gap-2 text-left"
        >
          <span className="text-sm font-bold uppercase tracking-wider">
            {t("records.detail.documentManager")}
          </span>
          {docsOpen ? <ChevronUp className="h-4 w-4" /> : <ChevronDown className="h-4 w-4" />}
        </button>
        {(canCreateFolder || canUpload) && (
          <div className="flex gap-2">
            {canCreateFolder && (
              <Button
                variant="outline"
                size="sm"
                className="gap-1.5"
                onClick={() => setNewFolder("")}
              >
                <FolderPlus className="h-3.5 w-3.5" /> {t("records.detail.createFolder")}
              </Button>
            )}
            {canUpload && (
              <Button size="sm" className="gap-1.5" onClick={() => setUploadOpen(true)}>
                <Upload className="h-3.5 w-3.5" /> {t("records.detail.uploadFile")}
              </Button>
            )}
          </div>
        )}
      </div>
      {docsOpen &&
        (files.error ? (
          <p role="alert" className="mt-3 text-sm text-destructive">
            {fileErrorMessage(files.error, t)}
          </p>
        ) : files.isLoading ? (
          <p className="mt-3 text-sm text-muted-foreground" aria-busy="true">
            {t("records.files.loading")}
          </p>
        ) : (
          <div className="mt-3 space-y-2">
            {merged.map((f) => (
              <FolderAccordion key={f.id} f={f} />
            ))}
          </div>
        ))}
      {canUpload && (
        <UploadWizard
          open={uploadOpen}
          onOpenChange={setUploadOpen}
          personId={employeeId}
          personName={personName}
        />
      )}
      <Dialog
        open={newFolder !== null}
        onOpenChange={(v) => !v && !creatingFolder && setNewFolder(null)}
      >
        <DialogContent className="max-w-sm">
          <DialogHeader>
            <DialogTitle>{t("records.newFolder.title")}</DialogTitle>
            <DialogDescription>
              {t("records.newFolder.description", { name: personName })}
            </DialogDescription>
          </DialogHeader>
          <form
            onSubmit={(e) => {
              e.preventDefault();
              void createFolder();
            }}
            className="space-y-4"
          >
            <Input
              autoFocus
              value={newFolder ?? ""}
              maxLength={60}
              onChange={(e) => setNewFolder(e.target.value)}
              placeholder={t("records.newFolder.placeholder")}
              aria-label={t("records.newFolder.ariaLabel")}
            />
            <DialogFooter>
              <Button
                type="button"
                variant="ghost"
                disabled={creatingFolder}
                onClick={() => setNewFolder(null)}
              >
                {t("records.newFolder.cancel")}
              </Button>
              <Button
                type="submit"
                disabled={!newFolder?.trim() || creatingFolder}
                aria-busy={creatingFolder}
              >
                {t("records.newFolder.submit")}
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>
    </div>
  );
}
