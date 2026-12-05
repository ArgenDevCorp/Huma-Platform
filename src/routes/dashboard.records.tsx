import { createFileRoute } from "@tanstack/react-router";
import { humaHead } from "@/lib/page-head";
import { PageTitle } from "@/components/page-title";
import { useEffect, useMemo, useState, Fragment } from "react";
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
import type { PayrollPerson } from "@/lib/people/model";
import { useEmployeeDetail, useModuleAccess, usePayrollModel } from "@/lib/people/hooks";
import {
  EMERGENCY_RELATION_LABEL,
  LANGUAGE_LABEL,
  WIZARD_GENDER_LABEL,
  parseFileNumber,
} from "@/lib/people/mapping";
import { peopleErrorCode, type EmployeeDetail } from "@/lib/people/types";
import { cn } from "@/lib/utils";
import { DOC_CATEGORIES, DOC_CATEGORY_FOLDER, docCategoryLabel } from "@/lib/doc-categories";
import { translate, useT } from "@/lib/i18n";
import { addRecordDoc, useRecordDocs, type RecordDoc } from "@/lib/record-store";
import { downloadBlob, downloadFile, saveFile, viewFile } from "@/lib/file-store";
import { toast } from "sonner";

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

/**
 * Legacy keys (file number) are only trusted for the ten preset records LG-0001…LG-0010:
 * the same people before and after the seed. Higher numbers now belong to other people.
 */
function legacyKeyFor(r: EnrichedRecord): string | null {
  const n = parseFileNumber(r.fileNumber);
  return n !== null && n <= 10 ? r.fileNumber : null;
}

/** Record docs of this person: keyed by employee uuid, or by preset file number (design 3.5). */
function docBelongsTo(doc: RecordDoc, r: EnrichedRecord): boolean {
  if (doc.personId === r.id) return true;
  const legacy = legacyKeyFor(r);
  return legacy !== null && doc.personId === legacy;
}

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
  id: string;
  /** i18n key for default folders; custom folders use `name` as typed. */
  nameKey?: string;
  name: string;
  tooltipKey: string;
  /** docId: uploaded document (its file lives in file-store). Without docId it is a sample document. */
  files: {
    name: string;
    size: string;
    docId?: string;
    fileName?: string;
    uploadedAt?: string;
    source?: string;
  }[];
  custom?: boolean;
};

// Folders created by hand, per record.
const FOLDERS_KEY = "huma-legajo-folders";
/** Keyed by employee uuid; the legacy file-number key is read only as a fallback. */
function readCustomFolders(
  personId: string,
  legacyKey: string | null,
): { id: string; name: string }[] {
  try {
    const all = JSON.parse(localStorage.getItem(FOLDERS_KEY) || "{}");
    return all[personId] ?? (legacyKey ? all[legacyKey] : undefined) ?? [];
  } catch {
    return [];
  }
}
function writeCustomFolders(personId: string, folders: { id: string; name: string }[]) {
  try {
    const all = JSON.parse(localStorage.getItem(FOLDERS_KEY) || "{}");
    localStorage.setItem(FOLDERS_KEY, JSON.stringify({ ...all, [personId]: folders }));
  } catch {
    /* storage unavailable: the folder lasts until reload */
  }
}

/** Downloadable record sheet (printable HTML) with data and document list. */
function downloadRecordSheet(r: EnrichedRecord, docs: RecordDoc[]) {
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
<h2>${esc(t("records.sheet.uploadedDocs", { count: docs.length }))}</h2><table>${docs.length ? docs.map((d) => `<tr><td>${esc(docCategoryLabel(d.category, t))}</td><td>${esc(d.name)}</td></tr>`).join("") : `<tr><td colspan=2>${esc(t("records.sheet.noDocs"))}</td></tr>`}</table>
<footer>${esc(t("records.sheet.printHint"))}</footer></body></html>`;
  downloadBlob(
    new Blob([html], { type: "text/html;charset=utf-8" }),
    t("records.sheet.fileName", { fileNumber: r.fileNumber }),
  );
}

const DEFAULT_FOLDERS: DocFolder[] = [
  {
    id: "personal",
    nameKey: "records.folders.personal.name",
    name: "Documentación Personal",
    tooltipKey: "records.folders.personal.tooltip",
    files: [
      { name: "DNI.pdf", size: "1.2 MB" },
      { name: "CUIL.pdf", size: "220 KB" },
      { name: "Foto carnet.jpg", size: "480 KB" },
    ],
  },
  {
    id: "employment",
    nameKey: "records.folders.employment.name",
    name: "Documentación Laboral",
    tooltipKey: "records.folders.employment.tooltip",
    files: [
      { name: "Contrato.pdf", size: "480 KB" },
      { name: "Alta AFIP.pdf", size: "310 KB" },
      { name: "Descripción de puesto.pdf", size: "180 KB" },
      { name: "NDA.pdf", size: "260 KB" },
    ],
  },
  {
    id: "compensation",
    nameKey: "records.folders.compensation.name",
    name: "Compensaciones",
    tooltipKey: "records.folders.compensation.tooltip",
    files: [
      { name: "Cambio salarial 2025.pdf", size: "140 KB" },
      { name: "Promoción a Sr.pdf", size: "160 KB" },
    ],
  },
  {
    id: "payslips",
    nameKey: "records.folders.payslips.name",
    name: "Recibos de sueldo",
    tooltipKey: "records.folders.payslips.tooltip",
    files: [
      { name: "Recibo Junio 2026.pdf", size: "210 KB" },
      { name: "Recibo Mayo 2026.pdf", size: "205 KB" },
    ],
  },
  {
    id: "leave",
    nameKey: "records.folders.leave.name",
    name: "Licencias y ausencias",
    tooltipKey: "records.folders.leave.tooltip",
    files: [{ name: "Certificado médico Marzo.pdf", size: "180 KB" }],
  },
  {
    id: "training",
    nameKey: "records.folders.training.name",
    name: "Formación y desarrollo",
    tooltipKey: "records.folders.training.tooltip",
    files: [{ name: "Certificado Curso UX.pdf", size: "320 KB" }],
  },
  {
    id: "desempeno",
    nameKey: "records.folders.performance.name",
    name: "Evaluaciones de desempeño",
    tooltipKey: "records.folders.performance.tooltip",
    files: [{ name: "Evaluación Q2 2026.pdf", size: "290 KB" }],
  },
  {
    id: "benefits",
    nameKey: "records.folders.benefits.name",
    name: "Beneficios",
    tooltipKey: "records.folders.benefits.tooltip",
    files: [{ name: "Prepaga OSDE 210.pdf", size: "140 KB" }],
  },
  {
    id: "offboarding",
    nameKey: "records.folders.offboarding.name",
    name: "Offboarding",
    tooltipKey: "records.folders.offboarding.tooltip",
    files: [],
  },
  {
    id: "other",
    nameKey: "records.folders.other.name",
    name: "Otros",
    tooltipKey: "records.folders.other.tooltip",
    files: [],
  },
];

/** 3-step wizard: select file → edit name → choose folder. */
function UploadWizard({
  open,
  onOpenChange,
  personId,
  personName,
  defaultCategory,
  extraFolders = [],
}: {
  open: boolean;
  onOpenChange: (v: boolean) => void;
  personId: string;
  personName: string;
  defaultCategory?: string;
  /** Folders created by hand in this record. */
  extraFolders?: string[];
}) {
  const { t } = useT();
  const [step, setStep] = useState(1);
  const [file, setFile] = useState<File | null>(null);
  const fileName = file?.name ?? "";
  const [docName, setDocName] = useState("");
  const [category, setCategory] = useState<string>(defaultCategory ?? DOC_CATEGORIES[0]);

  const reset = () => {
    setStep(1);
    setFile(null);
    setDocName("");
    setCategory(defaultCategory ?? DOC_CATEGORIES[0]);
  };

  const close = (v: boolean) => {
    if (!v) reset();
    onOpenChange(v);
  };

  const confirm = async () => {
    const doc = addRecordDoc({
      personId,
      personName,
      name: docName || fileName,
      category,
      fileName,
    });
    if (file) await saveFile(doc.id, file);
    toast.success(
      t("records.upload.success", { category: docCategoryLabel(category, t), name: personName }),
    );
    close(false);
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
              <span className="text-xs text-muted-foreground">{t("records.upload.fileTypes")}</span>
              <input
                type="file"
                className="hidden"
                onChange={(e) => {
                  const f = e.target.files?.[0];
                  if (!f) return;
                  setFile(f);
                  setDocName(f.name.replace(/\.[^.]+$/, ""));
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
                onChange={(e) => setDocName(e.target.value)}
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
            <UiSelect value={category} onValueChange={setCategory}>
              <UiSelectTrigger>
                <UiSelectValue placeholder={t("records.upload.folderPlaceholder")} />
              </UiSelectTrigger>
              <UiSelectContent>
                {[...DOC_CATEGORIES, ...extraFolders].map((c) => (
                  <UiSelectItem key={c} value={c}>
                    {docCategoryLabel(c, t)}
                  </UiSelectItem>
                ))}
              </UiSelectContent>
            </UiSelect>
          </div>
        )}

        <DialogFooter className="gap-2 sm:justify-between">
          <Button variant="ghost" onClick={() => (step === 1 ? close(false) : setStep(step - 1))}>
            {step === 1 ? t("records.upload.cancel") : t("records.upload.back")}
          </Button>
          {step === 2 && (
            <Button disabled={!docName.trim()} onClick={() => setStep(3)}>
              {t("records.upload.continue")}
            </Button>
          )}
          {step === 3 && <Button onClick={confirm}>{t("records.upload.confirm")}</Button>}
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

function FolderAccordion({ f }: { f: DocFolder }) {
  const { t, lang } = useT();
  const folderName = f.nameKey ? t(f.nameKey) : f.name;
  const [open, setOpen] = useState(false);
  const [preview, setPreview] = useState<DocFolder["files"][number] | null>(null);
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
              key={doc.docId ?? doc.name}
              className="flex items-center gap-3 rounded-md border border-border bg-background p-2.5"
            >
              <FileText className="h-4 w-4 text-primary" />
              <div className="min-w-0 flex-1">
                <p className="truncate text-sm font-medium">{doc.name}</p>
                <p className="text-[11px] text-muted-foreground">{doc.size}</p>
              </div>
              <Button
                variant="ghost"
                size="sm"
                className="gap-1.5"
                onClick={async () => {
                  // With a stored file the original opens; otherwise the document sheet is shown.
                  if (doc.docId && (await viewFile(doc.docId))) return;
                  setPreview(doc);
                }}
              >
                <Eye className="h-3.5 w-3.5" /> {t("records.folder.view")}
              </Button>
              <Button
                variant="ghost"
                size="sm"
                className="gap-1.5"
                disabled={!doc.docId}
                title={doc.docId ? undefined : t("records.folder.sampleNoDownload")}
                onClick={async () => {
                  if (!doc.docId) return;
                  const ok = await downloadFile(doc.docId, doc.fileName ?? doc.name);
                  if (!ok) toast.error(t("records.folder.noStoredFile"));
                }}
              >
                <Download className="h-3.5 w-3.5" /> {t("records.folder.download")}
              </Button>
            </li>
          ))}
        </ul>
      )}
      <Dialog open={!!preview} onOpenChange={(v) => !v && setPreview(null)}>
        <DialogContent className="max-w-md">
          <DialogHeader>
            <DialogTitle>{preview?.name}</DialogTitle>
            <DialogDescription>
              {preview?.docId
                ? t("records.folder.originalNotStored")
                : t("records.folder.sampleNoFile")}
            </DialogDescription>
          </DialogHeader>
          <dl className="grid grid-cols-[auto_1fr] gap-x-4 gap-y-2 text-sm">
            <dt className="text-muted-foreground">{t("records.folder.folder")}</dt>
            <dd>{folderName}</dd>
            <dt className="text-muted-foreground">{t("records.folder.file")}</dt>
            <dd>{preview?.fileName ?? preview?.name}</dd>
            <dt className="text-muted-foreground">{t("records.folder.size")}</dt>
            <dd>{preview?.size}</dd>
            {preview?.uploadedAt && (
              <>
                <dt className="text-muted-foreground">{t("records.folder.uploadedAt")}</dt>
                <dd>
                  {new Date(preview.uploadedAt).toLocaleDateString(
                    lang === "en" ? "en-US" : "es-AR",
                  )}
                </dd>
              </>
            )}
            {preview?.source && (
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
          <DialogFooter>
            <Button variant="outline" onClick={() => setPreview(null)}>
              {t("records.folder.close")}
            </Button>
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

function RecordDetailPanel({ r, canEdit }: { r: EnrichedRecord; canEdit: boolean }) {
  const { t } = useT();
  const detail = useEmployeeDetail(r.id);
  const d = useMemo(() => (detail.data ? toRecordDetail(detail.data) : null), [detail.data]);
  const legacyKey = legacyKeyFor(r);
  const [docsOpen, setDocsOpen] = useState(true);
  const [customFolders, setCustomFolders] = useState<{ id: string; name: string }[]>([]);
  useEffect(() => setCustomFolders(readCustomFolders(r.id, legacyKey)), [r.id, legacyKey]);
  const [newFolder, setNewFolder] = useState<string | null>(null);
  const [uploadOpen, setUploadOpen] = useState(false);
  const storeDocs = useRecordDocs();
  const merged = useMemo(() => {
    const mine = storeDocs.filter((doc) => docBelongsTo(doc, r));
    const folders: DocFolder[] = [
      ...DEFAULT_FOLDERS,
      ...customFolders.map((c) => ({
        id: c.id,
        name: c.name,
        tooltipKey: "records.folders.customTooltip",
        files: [],
        custom: true,
      })),
    ];
    return folders.map((f) => {
      const extra = mine
        .filter((doc) =>
          f.custom ? doc.category === f.name : DOC_CATEGORY_FOLDER[doc.category] === f.id,
        )
        .map((doc) => ({
          name: doc.name,
          size: doc.fileName
            ? t("records.folders.uploadedWithFile", { fileName: doc.fileName })
            : t("records.folders.uploaded"),
          docId: doc.fileId ?? doc.id,
          fileName: doc.fileName,
          uploadedAt: doc.uploadedAt,
          source: doc.source,
        }));
      return extra.length ? { ...f, files: [...extra, ...f.files] } : f;
    });
  }, [customFolders, storeDocs, r, t]);
  const createFolder = () => {
    const name = newFolder?.trim();
    if (!name) return;
    if (merged.some((f) => f.name.toLowerCase() === name.toLowerCase())) {
      toast.error(t("records.newFolder.duplicate"));
      return;
    }
    const next = [...customFolders, { id: `f-${Date.now()}`, name }];
    setCustomFolders(next);
    writeCustomFolders(r.id, next);
    setNewFolder(null);
    toast.success(t("records.newFolder.created", { name }));
  };
  return (
    <div className="space-y-6 p-6">
      <div>
        <p className="text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">
          {t("records.detail.eyebrow")}
        </p>
        <h3 className="mt-1 text-xl font-bold">{r.name}</h3>
        <p className="text-sm text-muted-foreground">
          {r.role} · {r.area} · {t("records.detail.fileNumberShort", { fileNumber: r.fileNumber })}
        </p>
      </div>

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
            className="flex items-center gap-2 text-left"
          >
            <span className="text-sm font-bold uppercase tracking-wider">
              {t("records.detail.documentManager")}
            </span>
            {docsOpen ? <ChevronUp className="h-4 w-4" /> : <ChevronDown className="h-4 w-4" />}
          </button>
          {canEdit && (
            <div className="flex gap-2">
              <Button
                variant="outline"
                size="sm"
                className="gap-1.5"
                onClick={() => setNewFolder("")}
              >
                <FolderPlus className="h-3.5 w-3.5" /> {t("records.detail.createFolder")}
              </Button>
              <Button size="sm" className="gap-1.5" onClick={() => setUploadOpen(true)}>
                <Upload className="h-3.5 w-3.5" /> {t("records.detail.uploadFile")}
              </Button>
            </div>
          )}
        </div>
        {docsOpen && (
          <div className="mt-3 space-y-2">
            {merged.map((f) => (
              <FolderAccordion key={f.id} f={f} />
            ))}
          </div>
        )}
      </div>

      <UploadWizard
        open={uploadOpen}
        onOpenChange={setUploadOpen}
        personId={r.id}
        personName={r.name}
        extraFolders={customFolders.map((c) => c.name)}
      />
      <Dialog open={newFolder !== null} onOpenChange={(v) => !v && setNewFolder(null)}>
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
              createFolder();
            }}
            className="space-y-4"
          >
            <Input
              autoFocus
              value={newFolder ?? ""}
              onChange={(e) => setNewFolder(e.target.value)}
              placeholder={t("records.newFolder.placeholder")}
              aria-label={t("records.newFolder.ariaLabel")}
            />
            <DialogFooter>
              <Button type="button" variant="ghost" onClick={() => setNewFolder(null)}>
                {t("records.newFolder.cancel")}
              </Button>
              <Button type="submit" disabled={!newFolder?.trim()}>
                {t("records.newFolder.submit")}
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>
    </div>
  );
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
          {t("people.noAccess")}
        </Card>
      </div>
    );
  }
  return (
    <RecordsList
      canEditRecords={access.records === "edit"}
      canHire={access.records === "edit" || access.payroll === "edit"}
    />
  );
}

function RecordsList({ canEditRecords, canHire }: { canEditRecords: boolean; canHire: boolean }) {
  const { t } = useT();
  const recordDocs = useRecordDocs();
  const [page, setPage] = useState(0);
  const [q, setQ] = useState("");
  const [area, setArea] = useState("all");
  const [country, setCountry] = useState("all");
  const [year, setYear] = useState("all");
  const [sortKey, setSortKey] = useState<SortKey>("fileNumber");
  const [sortDir, setSortDir] = useState<SortDir>("asc");
  const [expanded, setExpanded] = useState<string | null>(null);
  const [uploadFor, setUploadFor] = useState<EnrichedRecord | null>(null);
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
    () => Array.from(new Set(allRecords.map((r) => r.area))).sort(),
    [allRecords],
  );
  const countries = useMemo(
    () => Array.from(new Set(allRecords.map((r) => r.country))).sort(),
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
    const needle = q.trim().toLowerCase();
    const filtered = allRecords.filter((r) => {
      const okQ =
        !needle ||
        [r.fileNumber, r.name, r.role, r.area, r.country].join(" ").toLowerCase().includes(needle);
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
      const av = String(a[sortKey] ?? "").toLowerCase();
      const bv = String(b[sortKey] ?? "").toLowerCase();
      if (av < bv) return sortDir === "asc" ? -1 : 1;
      if (av > bv) return sortDir === "asc" ? 1 : -1;
      return 0;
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
    // Names and areas are user-entered: neutralize spreadsheet formulas (= + - @).
    const cell = (v: string | number) => {
      const text = String(v);
      return `"${(/^[=+\-@]/.test(text) ? `'${text}` : text).replace(/"/g, '""')}"`;
    };
    const csv = [header, ...body].map((r) => r.map(cell).join(",")).join("\n");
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
                        {canEditRecords && (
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
                          onClick={() =>
                            downloadRecordSheet(
                              r,
                              recordDocs.filter((d) => docBelongsTo(d, r)),
                            )
                          }
                        >
                          <Download className="h-3.5 w-3.5" /> {t("records.table.download")}
                        </Button>
                      </div>
                    </TableCell>
                  </TableRow>
                  {isOpen && (
                    <TableRow className="hover:bg-transparent">
                      <TableCell colSpan={8} className="bg-muted/20 p-0">
                        <RecordDetailPanel r={r} canEdit={canEditRecords} />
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

      {canEditRecords && uploadFor && (
        <UploadWizard
          open={!!uploadFor}
          onOpenChange={(v) => {
            if (!v) setUploadFor(null);
          }}
          personId={uploadFor.id}
          personName={uploadFor.name}
        />
      )}
    </div>
  );
}
