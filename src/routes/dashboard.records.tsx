import { createFileRoute } from "@tanstack/react-router";
import { toCsv } from "@/lib/csv";
import { humaHead } from "@/lib/page-head";
import { PageTitle } from "@/components/page-title";
import { useEffect, useMemo, useState, Fragment } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { Card } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Tooltip, TooltipContent, TooltipProvider, TooltipTrigger } from "@/components/ui/tooltip";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import {
  Search,
  Paperclip,
  Eye,
  Download,
  FolderOpen,
  ArrowUp,
  ArrowDown,
  ArrowUpDown,
  Plus,
  ChevronDown,
  ChevronUp,
  ChevronLeft,
  ChevronRight,
  FileText,
  Upload,
  FolderPlus,
  HelpCircle,
  Folder,
  UploadCloud,
  Pencil,
} from "lucide-react";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogFooter,
  DialogDescription,
} from "@/components/ui/dialog";
import {
  Select as UiSelect,
  SelectContent as UiSelectContent,
  SelectItem as UiSelectItem,
  SelectTrigger as UiSelectTrigger,
  SelectValue as UiSelectValue,
} from "@/components/ui/select";
import { NewHireWizard, PendingDrafts } from "@/components/new-hire-wizard";
import { EmployeeEditDialog } from "@/components/employee-edit-dialog";
import type { PayrollPerson } from "@/lib/people/model";
import {
  useActiveOrg,
  useEmployeeDetail,
  useModuleAccess,
  usePayrollModel,
} from "@/lib/people/hooks";
import {
  EMERGENCY_RELATION_LABEL,
  LANGUAGE_LABEL,
  WIZARD_GENDER_LABEL,
  parseFileNumber,
} from "@/lib/people/mapping";
import { peopleErrorCode, type EmployeeDetail } from "@/lib/people/types";
import { cn } from "@/lib/utils";
import {
  DOC_CATEGORY_SLUGS,
  docCategoryLabelBySlug,
  isDocCategorySlug,
  type DocCategorySlug,
} from "@/lib/doc-categories";
import { translate, useT } from "@/lib/i18n";
import { downloadBlob } from "@/lib/file-store";
import {
  ALLOWED_FILE_TYPES,
  FILE_TYPES,
  RECORD_FILE_TYPES,
  acceptAttr,
  precheckFile,
} from "@/lib/files/limits";
import { fetchEmployeeFiles, useEmployeeFiles, useFileActions } from "@/lib/files/hooks";
import { fileErrorCode, type EmployeeFileRow, type FileErrorCode } from "@/lib/files/types";
import { toast } from "sonner";

import { RecordAbsences } from "@/components/absences/record-absences";
import { RecordProbation } from "@/components/leader-alerts/record-probation";
export const Route = createFileRoute("/dashboard/records")({
  head: () => humaHead(translate("records.meta.title"), translate("records.meta.description")),
  component: RecordsPage,
  validateSearch: (search: Record<string, unknown>) => ({
    person: typeof search.person === "string" ? search.person : undefined,
  }),
});

type EnrichedRecord = {
  /** Employee uuid. */
  id: string;
  /** "LG-0001" */
  fileNumber: string;
  name: string;
  area: string;
  country: string;
  role: string;
  joinedYear: number | null;
  joinedIso: string;
  lifecycle?: PayrollPerson["lifecycle"];
};

type SortKey = "fileNumber" | "name" | "area" | "country" | "role";
type SortDir = "asc" | "desc";

function SortHeader({
  label,
  active,
  dir,
  onClick,
}: {
  label: string;
  active: boolean;
  dir: SortDir;
  onClick: () => void;
}) {
  const Icon = !active ? ArrowUpDown : dir === "asc" ? ArrowUp : ArrowDown;
  return (
    <button
      type="button"
      onClick={onClick}
      className={cn(
        "inline-flex items-center gap-1 text-left font-semibold transition-colors",
        active ? "text-foreground" : "text-muted-foreground hover:text-foreground",
      )}
    >
      {label}
      <Icon className="h-3.5 w-3.5" />
    </button>
  );
}

const DASH = "—";

/** Record detail as shown on screen. `null` booleans mean "no data" and render as "—". */
type RecordDetail = {
  idNumber: string;
  nationality: string;
  gender: string;
  hasChildren: boolean | null;
  childrenCount: number | null;
  residenceCountry: string;
  joinedDate: string;
  birthDate: string;
  phone: string;
  emergencyName: string;
  emergencyRelation: string;
  emergencyPhone: string;
  personalEmail: string;
  hasUniversity: boolean | null;
  career: string | null;
  nativeLanguage: string;
  secondaryLanguages: string[];
};

/**
 * Server detail → display values. Sensitive data (document, emergency contact) only comes
 * back for records editors; otherwise it shows "—".
 */
function toRecordDetail({ employee, personal, sensitive }: EmployeeDetail): RecordDetail {
  const contact = sensitive?.emergencyContacts[0];
  const gender = employee.gender
    ? employee.gender === "other" && employee.genderOther
      ? employee.genderOther
      : WIZARD_GENDER_LABEL[employee.gender]
    : DASH;
  return {
    idNumber: sensitive?.documentNumber || DASH,
    nationality: personal?.nationality || DASH,
    gender,
    hasChildren: personal ? personal.hasChildren : null,
    childrenCount: personal?.childrenCount ?? null,
    residenceCountry: personal?.residenceCountry || employee.country || DASH,
    joinedDate: employee.hireDate,
    birthDate: employee.birthDate || DASH,
    phone: personal?.phone || DASH,
    emergencyName: contact?.name || DASH,
    emergencyRelation: contact ? EMERGENCY_RELATION_LABEL[contact.relation] : DASH,
    emergencyPhone: contact?.phone || DASH,
    personalEmail: personal?.personalEmail || DASH,
    hasUniversity: personal ? personal.hasUniversity : null,
    career: personal?.career ?? null,
    nativeLanguage: personal?.nativeLanguage ? LANGUAGE_LABEL[personal.nativeLanguage] : DASH,
    secondaryLanguages: (personal?.secondaryLanguages ?? []).map((l) => LANGUAGE_LABEL[l]),
  };
}

const LIFECYCLE_KEY: Record<PayrollPerson["lifecycle"], string> = {
  Activo: "records.lifecycle.active",
  "En proceso de baja": "records.lifecycle.offboarding",
  Baja: "records.lifecycle.terminated",
  "Próximo ingreso": "records.lifecycle.upcoming",
};

function DetailField({ label, value }: { label: string; value: React.ReactNode }) {
  return (
    <div className="space-y-0.5">
      <p className="text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">
        {label}
      </p>
      <p className="text-sm">{value}</p>
    </div>
  );
}

type DocFolder = {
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
function fileErrorMessage(error: unknown, t: (key: string) => string): string {
  return t(`files.errors.${fileErrorCode(error)}`);
}

/** "1.2 MB" / "220 KB": units are the same in both languages. */
function formatBytes(bytes: number | null, lang: string): string {
  if (bytes === null) return DASH;
  const locale = lang === "en" ? "en-US" : "es-AR";
  if (bytes < 1024 * 1024) {
    return `${Math.max(1, Math.round(bytes / 1024)).toLocaleString(locale)} KB`;
  }
  return `${(bytes / (1024 * 1024)).toLocaleString(locale, { maximumFractionDigits: 1 })} MB`;
}

/** Short type label from the stored MIME type ("PDF", "JPG"…). */
function fileTypeLabel(mime: string | null): string {
  if (!mime) return DASH;
  const type = FILE_TYPES.find((ft) => ALLOWED_FILE_TYPES[ft].mime === mime);
  return type ? ALLOWED_FILE_TYPES[type].ext.toUpperCase() : mime;
}

/** Folder label of a file row: default category label or the custom folder name. */
function fileFolderLabel(row: EmployeeFileRow, t: (key: string) => string): string {
  if (row.category) return docCategoryLabelBySlug(row.category, t);
  return row.folderName ?? DASH;
}

/** Downloadable record sheet (printable HTML) with data and document list. */
function downloadRecordSheet(r: EnrichedRecord, docs: EmployeeFileRow[]) {
  const t = (key: string, vars?: Record<string, string | number>) => translate(key, vars);
  const locale = t("records.sheet.lang") === "en" ? "en-US" : "es-AR";
  const esc = (s: string) =>
    s.replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c]!);
  const rows = [
    [t("records.sheet.fileNumber"), r.fileNumber],
    [t("records.sheet.name"), r.name],
    [t("records.sheet.area"), r.area],
    [t("records.sheet.role"), r.role],
    [t("records.sheet.country"), r.country],
    [t("records.sheet.joined"), (r.joinedIso || "").split("-").reverse().join("/")],
    [t("records.sheet.status"), r.lifecycle ? t(LIFECYCLE_KEY[r.lifecycle]) : "—"],
  ];
  const html = `<!doctype html><html lang="${t("records.sheet.lang")}"><head><meta charset="utf-8"><title>${esc(t("records.sheet.docTitle", { fileNumber: r.fileNumber, name: r.name }))}</title>
<style>body{font-family:Inter,system-ui,sans-serif;color:#3A1747;margin:40px;max-width:720px}h1{font-size:28px;margin:0 0 4px}p.sub{color:#6E5A78;margin:0 0 24px}
table{border-collapse:collapse;width:100%;margin-bottom:24px}td{border-bottom:1px solid #E6E1D6;padding:8px 4px;font-size:14px}td:first-child{color:#6E5A78;width:40%}
h2{font-size:16px;margin:24px 0 8px}footer{margin-top:32px;font-size:12px;color:#6E5A78}</style></head><body>
<h1>${esc(t("records.sheet.heading", { name: r.name }))}</h1><p class="sub">${esc(t("records.sheet.generatedOn", { date: new Date().toLocaleDateString(locale) }))}</p>
<table>${rows.map(([k, v]) => `<tr><td>${esc(k)}</td><td>${esc(v || "—")}</td></tr>`).join("")}</table>
<h2>${esc(t("records.sheet.uploadedDocs", { count: docs.length }))}</h2><table>${docs.length ? docs.map((d) => `<tr><td>${esc(fileFolderLabel(d, t))}</td><td>${esc(d.name)}</td></tr>`).join("") : `<tr><td colspan=2>${esc(t("records.sheet.noDocs"))}</td></tr>`}</table>
<footer>${esc(t("records.sheet.printHint"))}</footer></body></html>`;
  downloadBlob(
    new Blob([html], { type: "text/html;charset=utf-8" }),
    t("records.sheet.fileName", { fileNumber: r.fileNumber }),
  );
}

/** Default folders, one per category slug (the folder id is the slug). */
const DEFAULT_FOLDERS: Omit<DocFolder, "files">[] = [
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
const CUSTOM_FOLDER_PREFIX = "folder:";

/** 3-step wizard: select file → edit name → choose folder. */
function UploadWizard({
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
            <UiSelect value={target} onValueChange={setTarget} disabled={saving}>
              <UiSelectTrigger>
                <UiSelectValue placeholder={t("records.upload.folderPlaceholder")} />
              </UiSelectTrigger>
              <UiSelectContent>
                {DOC_CATEGORY_SLUGS.map((slug) => (
                  <UiSelectItem key={slug} value={slug}>
                    {docCategoryLabelBySlug(slug, t)}
                  </UiSelectItem>
                ))}
                {folders.map((f) => (
                  <UiSelectItem key={f.id} value={`${CUSTOM_FOLDER_PREFIX}${f.id}`}>
                    {f.name}
                  </UiSelectItem>
                ))}
              </UiSelectContent>
            </UiSelect>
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

function FolderAccordion({ f }: { f: DocFolder }) {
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
                  {preview.source === "preboarding"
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

function RecordDetailFields({ name, d }: { name: string; d: RecordDetail }) {
  const { t } = useT();
  return (
    <>
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
        <DetailField label={t("records.detail.fullName")} value={name} />
        <DetailField label={t("records.detail.idNumber")} value={d.idNumber} />
        <DetailField label={t("records.detail.nationality")} value={d.nationality} />
        <DetailField label={t("records.detail.gender")} value={d.gender} />
        <DetailField
          label={t("records.detail.hasChildren")}
          value={
            d.hasChildren === null
              ? DASH
              : d.hasChildren
                ? d.childrenCount !== null
                  ? t("records.detail.yesCount", { count: String(d.childrenCount) })
                  : t("records.detail.yes")
                : t("records.detail.no")
          }
        />
        <DetailField label={t("records.detail.residenceCountry")} value={d.residenceCountry} />
        <DetailField label={t("records.detail.joinedDate")} value={d.joinedDate} />
        <DetailField label={t("records.detail.birthDate")} value={d.birthDate} />
        <DetailField label={t("records.detail.phone")} value={d.phone} />
        <DetailField
          label={t("records.detail.personalEmail")}
          value={
            d.personalEmail === DASH ? (
              DASH
            ) : (
              <span className="text-primary">{d.personalEmail}</span>
            )
          }
        />
        <DetailField label={t("records.detail.nativeLanguage")} value={d.nativeLanguage} />
        <DetailField
          label={t("records.detail.secondaryLanguages")}
          value={d.secondaryLanguages.length ? d.secondaryLanguages.join(", ") : DASH}
        />
        <DetailField
          label={t("records.detail.university")}
          value={
            d.hasUniversity === null
              ? DASH
              : d.hasUniversity
                ? d.career
                  ? t("records.detail.yesCareer", { career: d.career })
                  : t("records.detail.yes")
                : t("records.detail.no")
          }
        />
      </div>

      <div className="rounded-xl border border-border bg-muted/30 p-4">
        <p className="text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">
          {t("records.detail.emergencyContact")}
        </p>
        <div className="mt-2 grid gap-3 sm:grid-cols-3">
          <DetailField label={t("records.detail.emergencyName")} value={d.emergencyName} />
          <DetailField label={t("records.detail.emergencyRelation")} value={d.emergencyRelation} />
          <DetailField label={t("records.detail.emergencyPhone")} value={d.emergencyPhone} />
        </div>
      </div>
    </>
  );
}

function RecordDetailPanel({
  r,
  canUpload,
  canCreateFolder,
  canEdit,
}: {
  r: EnrichedRecord;
  canUpload: boolean;
  canCreateFolder: boolean;
  canEdit: boolean;
}) {
  const { t } = useT();
  const detail = useEmployeeDetail(r.id);
  const d = useMemo(() => (detail.data ? toRecordDetail(detail.data) : null), [detail.data]);
  const [docsOpen, setDocsOpen] = useState(true);
  const [newFolder, setNewFolder] = useState<string | null>(null);
  const [creatingFolder, setCreatingFolder] = useState(false);
  const [uploadOpen, setUploadOpen] = useState(false);
  const [editOpen, setEditOpen] = useState(false);
  const files = useEmployeeFiles(r.id);
  const actions = useFileActions();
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
      await actions.createFolder(r.id, name);
      setNewFolder(null);
      toast.success(t("records.newFolder.created", { name }));
    } catch (error) {
      toast.error(fileErrorMessage(error, t));
    } finally {
      setCreatingFolder(false);
    }
  };
  return (
    <div className="space-y-6 p-6">
      <div>
        <p className="text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">
          {t("records.detail.eyebrow")}
        </p>
        <div className="mt-1 flex flex-wrap items-center justify-between gap-2">
          <h3 className="text-xl font-bold">{r.name}</h3>
          {canEdit && (
            <Button
              variant="outline"
              size="sm"
              className="gap-1.5"
              onClick={() => setEditOpen(true)}
            >
              <Pencil className="h-3.5 w-3.5" /> {t("employeeEdit.action")}
            </Button>
          )}
        </div>
        <p className="text-sm text-muted-foreground">
          {r.role} · {r.area} · {t("records.detail.fileNumberShort", { fileNumber: r.fileNumber })}
        </p>
        {canEdit && (
          <EmployeeEditDialog employeeId={r.id} open={editOpen} onOpenChange={setEditOpen} />
        )}
      </div>

      {detail.data?.sensitiveUnavailable && (
        <p role="status" className="text-xs text-muted-foreground">
          {t("records.detail.sensitiveUnavailable")}
        </p>
      )}
      {d ? (
        <RecordDetailFields name={r.name} d={d} />
      ) : detail.error ? (
        <p role="alert" className="text-sm text-destructive">
          {t(`people.errors.${peopleErrorCode(detail.error)}`)}
        </p>
      ) : (
        <p className="text-sm text-muted-foreground" aria-busy="true">
          {t("people.loading")}
        </p>
      )}

      <div className="h-px bg-border" />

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
      </div>

      <RecordProbation employeeId={r.id} />

      <RecordAbsences employeeId={r.id} name={r.name} />

      {canUpload && (
        <UploadWizard
          open={uploadOpen}
          onOpenChange={setUploadOpen}
          personId={r.id}
          personName={r.name}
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
              {t("records.newFolder.description", { name: r.name })}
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

const COLLATOR = new Intl.Collator(undefined, { sensitivity: "base", numeric: true });

/** Lowercase without diacritics, so searching "jose" finds "José". */
function foldText(value: string): string {
  return value.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase();
}

/** Records per page: with hundreds of people, showing everything at once made the page very heavy. */
const PAGE_SIZE = 25;

function RecordsPage() {
  const { t } = useT();
  const access = useModuleAccess();
  if (access.records === "none") {
    return (
      <div className="space-y-8">
        <div>
          <PageTitle>{t("records.page.title")}</PageTitle>
          <p className="text-sm text-muted-foreground">{t("records.page.subtitle")}</p>
        </div>
        <Card className="p-6 text-center text-sm text-muted-foreground">
          {t("shell.noModuleAccess", { module: t("shell.nav.records") })}
        </Card>
      </div>
    );
  }
  return (
    <RecordsList
      canEditRecords={access.records === "edit"}
      canHire={access.records === "edit" || access.payroll === "edit"}
      // Same rule as uploadEmployeeFileFn: records:edit or payroll:edit (this page needs records:view).
      canUpload={access.records === "edit" || access.payroll === "edit"}
    />
  );
}

function RecordsList({
  canEditRecords,
  canHire,
  canUpload,
}: {
  canEditRecords: boolean;
  canHire: boolean;
  canUpload: boolean;
}) {
  const { t } = useT();
  const { orgId } = useActiveOrg();
  const queryClient = useQueryClient();
  const [sheetFor, setSheetFor] = useState<string | null>(null);
  const [page, setPage] = useState(0);
  const [q, setQ] = useState("");
  const [area, setArea] = useState("all");
  const [country, setCountry] = useState("all");
  const [year, setYear] = useState("all");
  const [sortKey, setSortKey] = useState<SortKey>("fileNumber");
  const [sortDir, setSortDir] = useState<SortDir>("asc");
  const [expanded, setExpanded] = useState<string | null>(null);
  const [uploadFor, setUploadFor] = useState<EnrichedRecord | null>(null);
  const [editFor, setEditFor] = useState<string | null>(null);
  const [wizardOpen, setWizardOpen] = useState(false);
  const model = usePayrollModel();
  const allRecords = useMemo<EnrichedRecord[]>(
    () =>
      model.all.map((p) => ({
        id: p.id,
        fileNumber: p.fileNumber,
        name: p.name || t("records.table.unnamed"),
        area: p.dept || "—",
        country: p.country || "—",
        role: p.role || "—",
        joinedIso: p.joined ?? "",
        joinedYear: p.joined ? Number(String(p.joined).slice(0, 4)) : null,
        lifecycle: p.lifecycle,
      })),
    [model.all, t],
  );
  // New links pass the employee uuid; old links may still carry a file number or a name.
  const { person: targetPerson } = Route.useSearch();
  useEffect(() => {
    if (!targetPerson) return;
    const person =
      allRecords.find((r) => r.id === targetPerson) ??
      allRecords.find((r) => r.fileNumber === targetPerson) ??
      allRecords.find((r) => r.name === targetPerson);
    if (person) {
      setQ(person.name);
      setArea("all");
      setCountry("all");
      setYear("all");
      setExpanded(person.id);
    }
  }, [targetPerson, allRecords]);

  const areas = useMemo(
    () => Array.from(new Set(allRecords.map((r) => r.area))).sort(COLLATOR.compare),
    [allRecords],
  );
  const countries = useMemo(
    () => Array.from(new Set(allRecords.map((r) => r.country))).sort(COLLATOR.compare),
    [allRecords],
  );
  const years = useMemo(
    () =>
      Array.from(
        new Set(allRecords.map((r) => r.joinedYear).filter((y): y is number => y !== null)),
      ).sort((a, b) => b - a),
    [allRecords],
  );

  const rows = useMemo(() => {
    const needle = foldText(q.trim());
    const filtered = allRecords.filter((r) => {
      const okQ =
        !needle ||
        foldText([r.fileNumber, r.name, r.role, r.area, r.country].join(" ")).includes(needle);
      const okA = area === "all" || r.area === area;
      const okC = country === "all" || r.country === country;
      const okY = year === "all" || String(r.joinedYear) === year;
      return okQ && okA && okC && okY;
    });
    const sorted = [...filtered].sort((a, b) => {
      if (sortKey === "fileNumber") {
        // Numeric, so LG-10000 sorts after LG-9999.
        const diff = (parseFileNumber(a.fileNumber) ?? 0) - (parseFileNumber(b.fileNumber) ?? 0);
        return sortDir === "asc" ? diff : -diff;
      }
      // Locale-aware, so "Álvarez" sorts with the A's instead of after "Zapata".
      const diff = COLLATOR.compare(String(a[sortKey] ?? ""), String(b[sortKey] ?? ""));
      return sortDir === "asc" ? diff : -diff;
    });
    return sorted;
  }, [q, area, country, year, sortKey, sortDir, allRecords]);

  // When the search, filters or sort change, go back to the first page.
  useEffect(() => {
    setPage(0);
  }, [q, area, country, year, sortKey, sortDir]);
  const pageCount = Math.max(1, Math.ceil(rows.length / PAGE_SIZE));
  const safePage = Math.min(page, pageCount - 1);
  const pageRows = rows.slice(safePage * PAGE_SIZE, (safePage + 1) * PAGE_SIZE);

  const toggleSort = (k: SortKey) => {
    if (sortKey === k) setSortDir((d) => (d === "asc" ? "desc" : "asc"));
    else {
      setSortKey(k);
      setSortDir("asc");
    }
  };

  /** Record sheet with the current file list (read on click, through the query cache). */
  const downloadSheet = async (r: EnrichedRecord) => {
    if (sheetFor) return;
    setSheetFor(r.id);
    try {
      const { files } = await fetchEmployeeFiles(queryClient, orgId, r.id);
      downloadRecordSheet(r, files);
    } catch (error) {
      toast.error(fileErrorMessage(error, t));
    } finally {
      setSheetFor(null);
    }
  };

  const exportCsv = () => {
    const header = [
      t("records.csv.fileNumber"),
      t("records.csv.name"),
      t("records.csv.area"),
      t("records.csv.country"),
      t("records.csv.role"),
      t("records.csv.joinedYear"),
    ];
    const body = rows.map((r) => [
      r.fileNumber,
      r.name,
      r.area,
      r.country,
      r.role,
      r.joinedYear ?? "",
    ]);
    // Names and areas are user-entered: toCsv neutralizes spreadsheet formulas.
    const csv = toCsv([header, ...body]);
    const blob = new Blob([csv], { type: "text/csv;charset=utf-8" });
    const a = document.createElement("a");
    a.href = URL.createObjectURL(blob);
    a.download = t("records.csv.fileName");
    a.click();
    URL.revokeObjectURL(a.href);
  };

  return (
    <div className="space-y-8">
      {canHire && <NewHireWizard open={wizardOpen} onOpenChange={setWizardOpen} />}
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <PageTitle>{t("records.page.title")}</PageTitle>
          <p className="text-sm text-muted-foreground">{t("records.page.subtitle")}</p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <Badge variant="secondary" className="rounded-full gap-1.5">
            <FolderOpen className="h-3 w-3" />{" "}
            {t("records.page.count", { count: allRecords.length })}
          </Badge>
          {canHire && (
            <Button className="gap-1.5 uppercase font-semibold" onClick={() => setWizardOpen(true)}>
              <Plus className="h-4 w-4" /> {t("records.page.createRecord")}
            </Button>
          )}
        </div>
      </div>

      {canHire && <PendingDrafts />}

      <Card className="flex flex-wrap items-center gap-3 p-4">
        <div className="relative min-w-[240px] flex-1">
          <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
          <Input
            value={q}
            onChange={(e) => setQ(e.target.value)}
            placeholder={t("records.filters.searchPlaceholder")}
            className="pl-9"
          />
        </div>
        <Select value={area} onValueChange={setArea}>
          <SelectTrigger className="w-[180px]">
            <SelectValue placeholder={t("records.filters.area")} />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="all">{t("records.filters.allAreas")}</SelectItem>
            {areas.map((a) => (
              <SelectItem key={a} value={a}>
                {a}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
        <Select value={year} onValueChange={setYear}>
          <SelectTrigger className="w-[170px]">
            <SelectValue placeholder={t("records.filters.joinedYear")} />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="all">{t("records.filters.allYears")}</SelectItem>
            {years.map((y) => (
              <SelectItem key={y} value={String(y)}>
                {y}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
        <Select value={country} onValueChange={setCountry}>
          <SelectTrigger className="w-[180px]">
            <SelectValue placeholder={t("records.filters.country")} />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="all">{t("records.filters.allCountries")}</SelectItem>
            {countries.map((c) => (
              <SelectItem key={c} value={c}>
                {c}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
        <Button variant="outline" onClick={exportCsv} className="gap-1.5">
          <Download className="h-4 w-4" /> {t("records.filters.downloadCsv")}
        </Button>
      </Card>

      <div className="overflow-x-auto rounded-xl border border-border bg-card">
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead className="w-10"></TableHead>
              <TableHead>
                <SortHeader
                  label={t("records.table.fileNumber")}
                  active={sortKey === "fileNumber"}
                  dir={sortDir}
                  onClick={() => toggleSort("fileNumber")}
                />
              </TableHead>
              <TableHead>
                <SortHeader
                  label={t("records.table.name")}
                  active={sortKey === "name"}
                  dir={sortDir}
                  onClick={() => toggleSort("name")}
                />
              </TableHead>
              <TableHead>
                <SortHeader
                  label={t("records.table.area")}
                  active={sortKey === "area"}
                  dir={sortDir}
                  onClick={() => toggleSort("area")}
                />
              </TableHead>
              <TableHead>
                <SortHeader
                  label={t("records.table.country")}
                  active={sortKey === "country"}
                  dir={sortDir}
                  onClick={() => toggleSort("country")}
                />
              </TableHead>
              <TableHead>
                <SortHeader
                  label={t("records.table.role")}
                  active={sortKey === "role"}
                  dir={sortDir}
                  onClick={() => toggleSort("role")}
                />
              </TableHead>
              <TableHead>{t("records.table.status")}</TableHead>
              <TableHead className="text-right">{t("records.table.actions")}</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {pageRows.map((r) => {
              const isOpen = expanded === r.id;
              return (
                <Fragment key={r.id}>
                  <TableRow>
                    <TableCell>
                      <Button
                        variant="ghost"
                        size="icon"
                        className="h-7 w-7"
                        onClick={() => setExpanded(isOpen ? null : r.id)}
                        aria-expanded={isOpen}
                        aria-label={
                          isOpen ? t("records.table.collapse") : t("records.table.expand")
                        }
                      >
                        {isOpen ? (
                          <ChevronUp className="h-4 w-4" />
                        ) : (
                          <ChevronDown className="h-4 w-4" />
                        )}
                      </Button>
                    </TableCell>
                    <TableCell className="font-mono text-xs">{r.fileNumber}</TableCell>
                    <TableCell className="font-medium">{r.name}</TableCell>
                    <TableCell>{r.area}</TableCell>
                    <TableCell>{r.country}</TableCell>
                    <TableCell>{r.role}</TableCell>
                    <TableCell>
                      {r.lifecycle && (
                        <Badge
                          variant={r.lifecycle === "Activo" ? "secondary" : "outline"}
                          className={cn(
                            "whitespace-nowrap",
                            r.lifecycle === "En proceso de baja" &&
                              "bg-warning/20 text-warning-foreground",
                            r.lifecycle === "Baja" && "text-muted-foreground",
                          )}
                        >
                          {t(LIFECYCLE_KEY[r.lifecycle])}
                        </Badge>
                      )}
                    </TableCell>
                    <TableCell>
                      <div className="flex flex-wrap justify-end gap-1.5">
                        {canUpload && (
                          <Button
                            variant="outline"
                            size="sm"
                            className="gap-1.5"
                            onClick={() => setEditFor(r.id)}
                          >
                            <Pencil className="h-3.5 w-3.5" /> {t("employeeEdit.action")}
                          </Button>
                        )}
                        {canUpload && (
                          <Button
                            variant="outline"
                            size="sm"
                            className="gap-1.5"
                            onClick={() => setUploadFor(r)}
                          >
                            <UploadCloud className="h-3.5 w-3.5" /> {t("records.table.uploadFile")}
                          </Button>
                        )}
                        <Button
                          variant={isOpen ? "default" : "outline"}
                          size="sm"
                          className="gap-1.5"
                          onClick={() => setExpanded(isOpen ? null : r.id)}
                        >
                          <Eye className="h-3.5 w-3.5" />{" "}
                          {isOpen ? t("records.table.close") : t("records.table.view")}
                        </Button>
                        <Button
                          variant="outline"
                          size="sm"
                          className="gap-1.5"
                          title={t("records.table.downloadSheetTitle")}
                          disabled={sheetFor !== null}
                          aria-busy={sheetFor === r.id}
                          onClick={() => downloadSheet(r)}
                        >
                          <Download className="h-3.5 w-3.5" /> {t("records.table.download")}
                        </Button>
                      </div>
                    </TableCell>
                  </TableRow>
                  {isOpen && (
                    <TableRow className="hover:bg-transparent">
                      <TableCell colSpan={8} className="bg-muted/20 p-0">
                        <RecordDetailPanel
                          r={r}
                          canUpload={canUpload}
                          canCreateFolder={canEditRecords}
                          canEdit={canUpload}
                        />
                      </TableCell>
                    </TableRow>
                  )}
                </Fragment>
              );
            })}
            {rows.length === 0 && (
              <TableRow>
                <TableCell colSpan={8} className="text-center text-sm text-muted-foreground">
                  {allRecords.length === 0 ? t("people.empty") : t("records.table.noResults")}
                </TableCell>
              </TableRow>
            )}
          </TableBody>
        </Table>
        {rows.length > PAGE_SIZE && (
          <div className="flex flex-wrap items-center justify-between gap-3 border-t border-border px-4 py-3 text-sm">
            <span className="text-muted-foreground">
              {t("records.table.rangeOf", {
                from: safePage * PAGE_SIZE + 1,
                to: Math.min((safePage + 1) * PAGE_SIZE, rows.length),
                total: rows.length,
              })}
            </span>
            <div className="flex items-center gap-1.5">
              <Button
                variant="outline"
                size="sm"
                className="gap-1"
                disabled={safePage === 0}
                onClick={() => setPage(safePage - 1)}
              >
                <ChevronLeft className="h-4 w-4" /> {t("records.table.previous")}
              </Button>
              <span className="px-2 tabular-nums">
                {t("records.table.pageOf", { page: safePage + 1, pages: pageCount })}
              </span>
              <Button
                variant="outline"
                size="sm"
                className="gap-1"
                disabled={safePage >= pageCount - 1}
                onClick={() => setPage(safePage + 1)}
              >
                {t("records.table.next")} <ChevronRight className="h-4 w-4" />
              </Button>
            </div>
          </div>
        )}
      </div>

      {canUpload && uploadFor && (
        <UploadWizard
          open={!!uploadFor}
          onOpenChange={(v) => {
            if (!v) setUploadFor(null);
          }}
          personId={uploadFor.id}
          personName={uploadFor.name}
        />
      )}
      {canUpload && editFor && (
        <EmployeeEditDialog
          employeeId={editFor}
          open={!!editFor}
          onOpenChange={(v) => {
            if (!v) setEditFor(null);
          }}
        />
      )}
    </div>
  );
}
