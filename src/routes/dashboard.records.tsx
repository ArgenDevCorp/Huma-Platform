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
import { personnelRecords, employees } from "@/lib/sample-data";
import { NewHireWizard, PendingDrafts } from "@/components/new-hire-wizard";
import { payrollModel, type PayrollPerson } from "@/lib/payroll-model";
import { usePeopleStore } from "@/lib/people-store";
import { cn } from "@/lib/utils";
import { DOC_CATEGORIES, DOC_CATEGORY_FOLDER } from "@/lib/doc-categories";
import { addLegajoDoc, useLegajoDocs, type LegajoDoc } from "@/lib/legajo-store";
import { downloadBlob, downloadFile, saveFile, viewFile } from "@/lib/file-store";
import { toast } from "sonner";

export const Route = createFileRoute("/dashboard/records")({
  head: () =>
    humaHead(
      "Legajos",
      "Legajos digitales con datos personales, estado y documentación de cada colaborador.",
    ),
  component: RecordsPage,
  validateSearch: (search: Record<string, unknown>) => ({
    person: typeof search.person === "string" ? search.person : undefined,
  }),
});

type EnrichedRecord = {
  fileNumber: string;
  name: string;
  area: string;
  country: string;
  role: string;
  hasPdf: boolean;
  joinedYear: number | null;
  joinedIso: string;
  lifecycle?: PayrollPerson["lifecycle"];
};

const enriched: EnrichedRecord[] = personnelRecords.map((r) => {
  const emp = employees.find((e) => e.name === r.name);
  const iso = emp?.joined ?? "";
  return {
    ...r,
    joinedIso: iso,
    joinedYear: iso ? Number(iso.slice(0, 4)) : null,
  };
});

const ENRICHED_BY_NAME = new Map(enriched.map((r) => [r.name, r]));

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

// Mock demográfico para el detalle del legajo
type RecordDetail = {
  dni: string;
  nationality: string;
  gender: string;
  hasChildren: boolean;
  childrenCount?: number;
  residenceCountry: string;
  joinedDate: string;
  birthDate: string;
  phone: string;
  emergencyName: string;
  emergencyRelation: string;
  emergencyPhone: string;
  personalEmail: string;
  hasUniversity: boolean;
  career?: string;
  nativeLanguage: string;
  secondaryLanguages: string[];
};

function detailFor(r: EnrichedRecord): RecordDetail {
  const seed = r.fileNumber.length + r.name.length;
  const genders: RecordDetail["gender"][] = [
    "Femenino",
    "Masculino",
    "Ninguna de las dos me representa",
  ];
  return {
    dni: `${30_000_000 + seed * 12345}`,
    nationality: r.country === "Argentina" ? "Argentina" : r.country,
    gender: genders[seed % 3],
    hasChildren: seed % 2 === 0,
    childrenCount: seed % 2 === 0 ? (seed % 3) + 1 : undefined,
    residenceCountry: r.country,
    joinedDate: r.joinedIso || "2023-05-10",
    birthDate: `199${seed % 10}-0${(seed % 8) + 1}-1${seed % 8}`,
    phone: `+54 9 11 5${seed}${seed}${seed}-${1000 + seed}`,
    emergencyName: seed % 2 === 0 ? "María López" : "Carlos Pérez",
    emergencyRelation: seed % 2 === 0 ? "Madre" : "Hermano",
    emergencyPhone: `+54 9 11 4${seed}${seed}${seed}-${2000 + seed}`,
    personalEmail: `${r.name.toLowerCase().split(" ")[0]}@gmail.com`,
    hasUniversity: seed % 3 !== 0,
    career: seed % 3 !== 0 ? "Lic. en Administración" : undefined,
    nativeLanguage: "Español",
    secondaryLanguages: seed % 2 === 0 ? ["Inglés", "Portugués"] : ["Inglés"],
  };
}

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
  name: string;
  tooltip: string;
  /** docId: documento cargado (su archivo vive en file-store). Sin docId es un documento de ejemplo. */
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

// Carpetas creadas a mano, por legajo.
const FOLDERS_KEY = "huma-legajo-folders";
function readCustomFolders(personId: string): { id: string; name: string }[] {
  try {
    return JSON.parse(localStorage.getItem(FOLDERS_KEY) || "{}")[personId] ?? [];
  } catch {
    return [];
  }
}
function writeCustomFolders(personId: string, folders: { id: string; name: string }[]) {
  try {
    const all = JSON.parse(localStorage.getItem(FOLDERS_KEY) || "{}");
    localStorage.setItem(FOLDERS_KEY, JSON.stringify({ ...all, [personId]: folders }));
  } catch {
    /* almacenamiento no disponible: la carpeta dura hasta recargar */
  }
}

/** Ficha descargable del legajo (HTML imprimible) con datos y lista de documentos. */
function downloadLegajoSheet(r: EnrichedRecord, docs: LegajoDoc[]) {
  const esc = (s: string) =>
    s.replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c]!);
  const rows = [
    ["N° de legajo", r.fileNumber],
    ["Nombre", r.name],
    ["Área", r.area],
    ["Puesto", r.role],
    ["País", r.country],
    ["Ingreso", (r.joinedIso || "").split("-").reverse().join("/")],
    ["Estado", r.lifecycle ?? "—"],
  ];
  const html = `<!doctype html><html lang="es"><head><meta charset="utf-8"><title>Legajo ${esc(r.fileNumber)} · ${esc(r.name)}</title>
<style>body{font-family:Inter,system-ui,sans-serif;color:#3A1747;margin:40px;max-width:720px}h1{font-size:28px;margin:0 0 4px}p.sub{color:#6E5A78;margin:0 0 24px}
table{border-collapse:collapse;width:100%;margin-bottom:24px}td{border-bottom:1px solid #E6E1D6;padding:8px 4px;font-size:14px}td:first-child{color:#6E5A78;width:40%}
h2{font-size:16px;margin:24px 0 8px}footer{margin-top:32px;font-size:12px;color:#6E5A78}</style></head><body>
<h1>Legajo de ${esc(r.name)}</h1><p class="sub">HUMA · Ficha generada el ${new Date().toLocaleDateString("es-AR")}</p>
<table>${rows.map(([k, v]) => `<tr><td>${esc(k)}</td><td>${esc(v || "—")}</td></tr>`).join("")}</table>
<h2>Documentos cargados (${docs.length})</h2><table>${docs.length ? docs.map((d) => `<tr><td>${esc(d.category)}</td><td>${esc(d.name)}</td></tr>`).join("") : "<tr><td colspan=2>Sin documentos cargados.</td></tr>"}</table>
<footer>Para guardarla como PDF, abrila y usá Imprimir → Guardar como PDF.</footer></body></html>`;
  downloadBlob(
    new Blob([html], { type: "text/html;charset=utf-8" }),
    `legajo-${r.fileNumber}.html`,
  );
}

const DEFAULT_FOLDERS: DocFolder[] = [
  {
    id: "personal",
    name: "Documentación Personal",
    tooltip: "Documentos personales necesarios para identificar al colaborador.",
    files: [
      { name: "DNI.pdf", size: "1.2 MB" },
      { name: "CUIL.pdf", size: "220 KB" },
      { name: "Foto carnet.jpg", size: "480 KB" },
    ],
  },
  {
    id: "laboral",
    name: "Documentación Laboral",
    tooltip: "Documentación relacionada con la contratación.",
    files: [
      { name: "Contrato.pdf", size: "480 KB" },
      { name: "Alta AFIP.pdf", size: "310 KB" },
      { name: "Descripción de puesto.pdf", size: "180 KB" },
      { name: "NDA.pdf", size: "260 KB" },
    ],
  },
  {
    id: "compensaciones",
    name: "Compensaciones",
    tooltip: "Historial salarial y promociones.",
    files: [
      { name: "Cambio salarial 2025.pdf", size: "140 KB" },
      { name: "Promoción a Sr.pdf", size: "160 KB" },
    ],
  },
  {
    id: "recibos",
    name: "Recibos de sueldo",
    tooltip: "Recibos mensuales, aguinaldos y liquidación final.",
    files: [
      { name: "Recibo Junio 2026.pdf", size: "210 KB" },
      { name: "Recibo Mayo 2026.pdf", size: "205 KB" },
    ],
  },
  {
    id: "licencias",
    name: "Licencias y ausencias",
    tooltip: "Certificados médicos, licencias, accidentes y justificativos.",
    files: [{ name: "Certificado médico Marzo.pdf", size: "180 KB" }],
  },
  {
    id: "formacion",
    name: "Formación y desarrollo",
    tooltip: "Cursos, capacitaciones, certificados y evaluaciones de formación.",
    files: [{ name: "Certificado Curso UX.pdf", size: "320 KB" }],
  },
  {
    id: "desempeno",
    name: "Evaluaciones de desempeño",
    tooltip: "Evaluaciones, feedback 360°, objetivos (OKRs) y planes de mejora.",
    files: [{ name: "Evaluación Q2 2026.pdf", size: "290 KB" }],
  },
  {
    id: "beneficios",
    name: "Beneficios",
    tooltip: "Prepaga, seguros, beneficios corporativos y reembolsos.",
    files: [{ name: "Prepaga OSDE 210.pdf", size: "140 KB" }],
  },
  {
    id: "offboarding",
    name: "Offboarding",
    tooltip:
      "Carta de renuncia, telegrama, baja AFIP, liquidación, entrevista de salida y devolución de equipos.",
    files: [],
  },
  {
    id: "otros",
    name: "Otros",
    tooltip: "Cualquier documento que no corresponda a otra categoría.",
    files: [],
  },
];

/** Wizard de 3 pasos: seleccionar archivo → editar nombre → elegir carpeta. */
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
  /** Carpetas creadas a mano en este legajo. */
  extraFolders?: string[];
}) {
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
    const doc = addLegajoDoc({
      personId,
      personName,
      name: docName || fileName,
      category,
      fileName,
    });
    if (file) await saveFile(doc.id, file);
    toast.success(`Documento cargado en ${category} · ${personName}`);
    close(false);
  };

  return (
    <Dialog open={open} onOpenChange={close}>
      <DialogContent className="max-w-md">
        <DialogHeader>
          <DialogTitle className="uppercase tracking-tight">Cargar archivo</DialogTitle>
          <DialogDescription>
            Paso {step} de 3 · Legajo de {personName}
          </DialogDescription>
        </DialogHeader>

        {step === 1 && (
          <div className="space-y-3">
            <label className="flex cursor-pointer flex-col items-center justify-center gap-2 rounded-xl border border-dashed border-border p-8 text-center hover:bg-muted/40">
              <UploadCloud className="h-6 w-6 text-primary" />
              <span className="text-sm font-medium">Seleccionar archivo</span>
              <span className="text-xs text-muted-foreground">PDF, imagen o documento</span>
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
            <p className="text-xs text-muted-foreground">Archivo: {fileName}</p>
            <div className="space-y-1.5">
              <span className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">
                Nombre del documento
              </span>
              <Input
                value={docName}
                onChange={(e) => setDocName(e.target.value)}
                placeholder="Ej. Contrato firmado"
              />
            </div>
          </div>
        )}

        {step === 3 && (
          <div className="space-y-3">
            <span className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">
              Carpeta del legajo
            </span>
            <UiSelect value={category} onValueChange={setCategory}>
              <UiSelectTrigger>
                <UiSelectValue placeholder="Elegí una carpeta" />
              </UiSelectTrigger>
              <UiSelectContent>
                {[...DOC_CATEGORIES, ...extraFolders].map((c) => (
                  <UiSelectItem key={c} value={c}>
                    {c}
                  </UiSelectItem>
                ))}
              </UiSelectContent>
            </UiSelect>
          </div>
        )}

        <DialogFooter className="gap-2 sm:justify-between">
          <Button variant="ghost" onClick={() => (step === 1 ? close(false) : setStep(step - 1))}>
            {step === 1 ? "Cancelar" : "Atrás"}
          </Button>
          {step === 2 && (
            <Button disabled={!docName.trim()} onClick={() => setStep(3)}>
              Continuar
            </Button>
          )}
          {step === 3 && <Button onClick={confirm}>Cargar en el legajo</Button>}
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

function FolderAccordion({ f }: { f: DocFolder }) {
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
        <span className="text-sm font-semibold flex-1">{f.name}</span>
        <TooltipProvider>
          <Tooltip>
            <TooltipTrigger asChild>
              <span className="inline-flex" onClick={(e) => e.stopPropagation()}>
                <HelpCircle className="h-3.5 w-3.5 text-muted-foreground" />
              </span>
            </TooltipTrigger>
            <TooltipContent className="max-w-xs text-xs">{f.tooltip}</TooltipContent>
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
            <li className="text-xs text-muted-foreground px-2 py-1">Sin documentos cargados.</li>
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
                  // Con archivo guardado se abre el original; si no, se muestra la ficha del documento.
                  if (doc.docId && (await viewFile(doc.docId))) return;
                  setPreview(doc);
                }}
              >
                <Eye className="h-3.5 w-3.5" /> Ver
              </Button>
              <Button
                variant="ghost"
                size="sm"
                className="gap-1.5"
                disabled={!doc.docId}
                title={
                  doc.docId ? undefined : "Documento de ejemplo: no tiene archivo para descargar"
                }
                onClick={async () => {
                  if (!doc.docId) return;
                  const ok = await downloadFile(doc.docId, doc.fileName ?? doc.name);
                  if (!ok)
                    toast.error("Este documento no tiene un archivo guardado en este navegador.");
                }}
              >
                <Download className="h-3.5 w-3.5" /> Descargar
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
                ? "El archivo original no está guardado en este navegador."
                : "Documento de ejemplo: no tiene un archivo real asociado."}
            </DialogDescription>
          </DialogHeader>
          <dl className="grid grid-cols-[auto_1fr] gap-x-4 gap-y-2 text-sm">
            <dt className="text-muted-foreground">Carpeta</dt>
            <dd>{f.name}</dd>
            <dt className="text-muted-foreground">Archivo</dt>
            <dd>{preview?.fileName ?? preview?.name}</dd>
            <dt className="text-muted-foreground">Tamaño</dt>
            <dd>{preview?.size}</dd>
            {preview?.uploadedAt && (
              <>
                <dt className="text-muted-foreground">Cargado</dt>
                <dd>{new Date(preview.uploadedAt).toLocaleDateString("es-AR")}</dd>
              </>
            )}
            {preview?.source && (
              <>
                <dt className="text-muted-foreground">Origen</dt>
                <dd>
                  {preview.source === "preboarding"
                    ? "Pre-boarding"
                    : preview.source === "firma"
                      ? "Documento firmado"
                      : "Carga manual"}
                </dd>
              </>
            )}
          </dl>
          <DialogFooter>
            <Button variant="outline" onClick={() => setPreview(null)}>
              Cerrar
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}

function RecordDetailPanel({ r }: { r: EnrichedRecord }) {
  const people = usePeopleStore();
  const person = people.addedPeople.find((p) => p.id === r.fileNumber);
  const d: RecordDetail = person
    ? {
        dni: person.docNumber,
        nationality: person.nationality,
        gender: person.gender,
        hasChildren: person.hasChildren,
        childrenCount: person.childrenCount,
        residenceCountry: person.country,
        joinedDate: person.joined,
        birthDate: person.birthday,
        phone: person.phone,
        emergencyName: person.emergency[0]?.name ?? "—",
        emergencyRelation: person.emergency[0]?.relation ?? "—",
        emergencyPhone: person.emergency[0]?.phone ?? "—",
        personalEmail: person.personalEmail,
        hasUniversity: person.hasUniversity,
        career: person.career,
        nativeLanguage: person.nativeLanguage,
        secondaryLanguages: person.secondaryLanguages,
      }
    : detailFor(r);
  const [docsOpen, setDocsOpen] = useState(true);
  const [customFolders, setCustomFolders] = useState<{ id: string; name: string }[]>([]);
  useEffect(() => setCustomFolders(readCustomFolders(r.fileNumber)), [r.fileNumber]);
  const [newFolder, setNewFolder] = useState<string | null>(null);
  const [uploadOpen, setUploadOpen] = useState(false);
  const storeDocs = useLegajoDocs();
  const merged = useMemo(() => {
    const mine = storeDocs.filter(
      (doc) => doc.personId === r.fileNumber || doc.personName === r.name,
    );
    const folders: DocFolder[] = [
      ...DEFAULT_FOLDERS,
      ...customFolders.map((c) => ({
        id: c.id,
        name: c.name,
        tooltip: "Carpeta creada para este legajo.",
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
          size: doc.fileName ? `Cargado · ${doc.fileName}` : "Cargado",
          docId: doc.fileId ?? doc.id,
          fileName: doc.fileName,
          uploadedAt: doc.uploadedAt,
          source: doc.source,
        }));
      return extra.length ? { ...f, files: [...extra, ...f.files] } : f;
    });
  }, [customFolders, storeDocs, r.fileNumber, r.name]);
  const createFolder = () => {
    const name = newFolder?.trim();
    if (!name) return;
    if (merged.some((f) => f.name.toLowerCase() === name.toLowerCase())) {
      toast.error("Ya existe una carpeta con ese nombre.");
      return;
    }
    const next = [...customFolders, { id: `f-${Date.now()}`, name }];
    setCustomFolders(next);
    writeCustomFolders(r.fileNumber, next);
    setNewFolder(null);
    toast.success(`Carpeta "${name}" creada`);
  };
  return (
    <div className="space-y-6 p-6">
      <div>
        <p className="text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">
          Legajo
        </p>
        <h3 className="mt-1 text-xl font-bold">{r.name}</h3>
        <p className="text-sm text-muted-foreground">
          {r.role} · {r.area} · N° {r.fileNumber}
        </p>
      </div>

      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
        <DetailField label="Nombre y apellido" value={r.name} />
        <DetailField label="DNI / Documento" value={d.dni} />
        <DetailField label="Nacionalidad" value={d.nationality} />
        <DetailField label="Género" value={d.gender} />
        <DetailField
          label="¿Tiene hijos?"
          value={d.hasChildren ? `Sí (${d.childrenCount})` : "No"}
        />
        <DetailField label="País de residencia" value={d.residenceCountry} />
        <DetailField label="Fecha de ingreso" value={d.joinedDate} />
        <DetailField label="Fecha de nacimiento" value={d.birthDate} />
        <DetailField label="Teléfono" value={d.phone} />
        <DetailField
          label="Mail personal"
          value={<span className="text-primary">{d.personalEmail}</span>}
        />
        <DetailField label="Idioma nativo" value={d.nativeLanguage} />
        <DetailField label="Idiomas secundarios" value={d.secondaryLanguages.join(", ")} />
        <DetailField
          label="Estudios universitarios"
          value={d.hasUniversity ? `Sí · ${d.career}` : "No"}
        />
      </div>

      <div className="rounded-xl border border-border bg-muted/30 p-4">
        <p className="text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">
          Contacto de emergencia
        </p>
        <div className="mt-2 grid gap-3 sm:grid-cols-3">
          <DetailField label="Nombre" value={d.emergencyName} />
          <DetailField label="Parentesco" value={d.emergencyRelation} />
          <DetailField label="Teléfono" value={d.emergencyPhone} />
        </div>
      </div>

      <div className="h-px bg-border" />

      <div>
        <div className="flex flex-wrap items-center justify-between gap-2">
          <button
            type="button"
            onClick={() => setDocsOpen((v) => !v)}
            className="flex items-center gap-2 text-left"
          >
            <span className="text-sm font-bold uppercase tracking-wider">Gestor documental</span>
            {docsOpen ? <ChevronUp className="h-4 w-4" /> : <ChevronDown className="h-4 w-4" />}
          </button>
          <div className="flex gap-2">
            <Button
              variant="outline"
              size="sm"
              className="gap-1.5"
              onClick={() => setNewFolder("")}
            >
              <FolderPlus className="h-3.5 w-3.5" /> Crear carpeta
            </Button>
            <Button size="sm" className="gap-1.5" onClick={() => setUploadOpen(true)}>
              <Upload className="h-3.5 w-3.5" /> Cargar archivo
            </Button>
          </div>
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
        personId={r.fileNumber}
        personName={r.name}
        extraFolders={customFolders.map((c) => c.name)}
      />
      <Dialog open={newFolder !== null} onOpenChange={(v) => !v && setNewFolder(null)}>
        <DialogContent className="max-w-sm">
          <DialogHeader>
            <DialogTitle>Crear carpeta</DialogTitle>
            <DialogDescription>Nueva carpeta en el legajo de {r.name}.</DialogDescription>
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
              placeholder="Ej. Certificaciones"
              aria-label="Nombre de la carpeta"
            />
            <DialogFooter>
              <Button type="button" variant="ghost" onClick={() => setNewFolder(null)}>
                Cancelar
              </Button>
              <Button type="submit" disabled={!newFolder?.trim()}>
                Crear carpeta
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>
    </div>
  );
}

/** Legajos por página: con cientos de personas, mostrar todo junto hacía la página muy pesada. */
const PAGE_SIZE = 25;

function RecordsPage() {
  const legajoDocs = useLegajoDocs();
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
  const store = usePeopleStore();
  const allRecords = useMemo<EnrichedRecord[]>(
    () =>
      payrollModel(store, new Date().toLocaleDateString("sv-SE")).all.map((p) => {
        const seed = ENRICHED_BY_NAME.get(p.name);
        return {
          fileNumber: seed?.fileNumber ?? p.id,
          name: p.name ?? "Sin nombre",
          area: p.dept ?? "—",
          country: p.country ?? "—",
          role: p.role ?? "—",
          hasPdf: seed?.hasPdf ?? false,
          joinedIso: p.joined ?? "",
          joinedYear: p.joined ? Number(String(p.joined).slice(0, 4)) : null,
          lifecycle: p.lifecycle,
        };
      }),
    [store],
  );
  const { person: targetPerson } = Route.useSearch();
  useEffect(() => {
    if (!targetPerson) return;
    const person = allRecords.find((r) => r.name === targetPerson || r.fileNumber === targetPerson);
    if (person) {
      setQ(person.name);
      setArea("all");
      setCountry("all");
      setYear("all");
      setExpanded(person.fileNumber);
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
      const av = String(a[sortKey] ?? "").toLowerCase();
      const bv = String(b[sortKey] ?? "").toLowerCase();
      if (av < bv) return sortDir === "asc" ? -1 : 1;
      if (av > bv) return sortDir === "asc" ? 1 : -1;
      return 0;
    });
    return sorted;
  }, [q, area, country, year, sortKey, sortDir, allRecords]);

  // Al cambiar la búsqueda, los filtros o el orden, se vuelve a la primera página.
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
    const header = ["N° legajo", "Nombre", "Área", "País", "Puesto", "Año de ingreso"];
    const body = rows.map((r) => [
      r.fileNumber,
      r.name,
      r.area,
      r.country,
      r.role,
      r.joinedYear ?? "",
    ]);
    const csv = [header, ...body]
      .map((r) => r.map((v) => `"${String(v).replace(/"/g, '""')}"`).join(","))
      .join("\n");
    const blob = new Blob([csv], { type: "text/csv;charset=utf-8" });
    const a = document.createElement("a");
    a.href = URL.createObjectURL(blob);
    a.download = "legajos.csv";
    a.click();
    URL.revokeObjectURL(a.href);
  };

  return (
    <div className="space-y-8">
      <NewHireWizard open={wizardOpen} onOpenChange={setWizardOpen} />
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <PageTitle>LEGAJOS</PageTitle>
          <p className="text-sm text-muted-foreground">
            Documentación personal de cada colaborador.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <Badge variant="secondary" className="rounded-full gap-1.5">
            <FolderOpen className="h-3 w-3" /> {allRecords.length} legajos
          </Badge>
          <Button className="gap-1.5 uppercase font-semibold" onClick={() => setWizardOpen(true)}>
            <Plus className="h-4 w-4" /> Crear nuevo legajo
          </Button>
        </div>
      </div>

      <PendingDrafts />

      <Card className="flex flex-wrap items-center gap-3 p-4">
        <div className="relative min-w-[240px] flex-1">
          <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
          <Input
            value={q}
            onChange={(e) => setQ(e.target.value)}
            placeholder="Buscar por nombre, legajo, área…"
            className="pl-9"
          />
        </div>
        <Select value={area} onValueChange={setArea}>
          <SelectTrigger className="w-[180px]">
            <SelectValue placeholder="Área" />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="all">Todas las áreas</SelectItem>
            {areas.map((a) => (
              <SelectItem key={a} value={a}>
                {a}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
        <Select value={year} onValueChange={setYear}>
          <SelectTrigger className="w-[170px]">
            <SelectValue placeholder="Año de ingreso" />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="all">Todos los años</SelectItem>
            {years.map((y) => (
              <SelectItem key={y} value={String(y)}>
                {y}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
        <Select value={country} onValueChange={setCountry}>
          <SelectTrigger className="w-[180px]">
            <SelectValue placeholder="País" />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="all">Todos los países</SelectItem>
            {countries.map((c) => (
              <SelectItem key={c} value={c}>
                {c}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
        <Button variant="outline" onClick={exportCsv} className="gap-1.5">
          <Download className="h-4 w-4" /> Descargar CSV
        </Button>
      </Card>

      <div className="overflow-x-auto rounded-xl border border-border bg-card">
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead className="w-10"></TableHead>
              <TableHead>
                <SortHeader
                  label="N° legajo"
                  active={sortKey === "fileNumber"}
                  dir={sortDir}
                  onClick={() => toggleSort("fileNumber")}
                />
              </TableHead>
              <TableHead>
                <SortHeader
                  label="Nombre"
                  active={sortKey === "name"}
                  dir={sortDir}
                  onClick={() => toggleSort("name")}
                />
              </TableHead>
              <TableHead>
                <SortHeader
                  label="Área"
                  active={sortKey === "area"}
                  dir={sortDir}
                  onClick={() => toggleSort("area")}
                />
              </TableHead>
              <TableHead>
                <SortHeader
                  label="País"
                  active={sortKey === "country"}
                  dir={sortDir}
                  onClick={() => toggleSort("country")}
                />
              </TableHead>
              <TableHead>
                <SortHeader
                  label="Puesto"
                  active={sortKey === "role"}
                  dir={sortDir}
                  onClick={() => toggleSort("role")}
                />
              </TableHead>
              <TableHead>Estado</TableHead>
              <TableHead className="text-right">Acciones</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {pageRows.map((r) => {
              const isOpen = expanded === r.fileNumber;
              return (
                <Fragment key={r.fileNumber}>
                  <TableRow>
                    <TableCell>
                      <Button
                        variant="ghost"
                        size="icon"
                        className="h-7 w-7"
                        onClick={() => setExpanded(isOpen ? null : r.fileNumber)}
                        aria-label={isOpen ? "Contraer legajo" : "Expandir legajo"}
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
                          {r.lifecycle}
                        </Badge>
                      )}
                    </TableCell>
                    <TableCell>
                      <div className="flex flex-wrap justify-end gap-1.5">
                        <Button
                          variant="outline"
                          size="sm"
                          className="gap-1.5"
                          onClick={() => setUploadFor(r)}
                        >
                          <UploadCloud className="h-3.5 w-3.5" /> Cargar archivo
                        </Button>
                        <Button
                          variant={isOpen ? "default" : "outline"}
                          size="sm"
                          className="gap-1.5"
                          onClick={() => setExpanded(isOpen ? null : r.fileNumber)}
                        >
                          <Eye className="h-3.5 w-3.5" /> {isOpen ? "Cerrar" : "Ver"}
                        </Button>
                        <Button
                          variant="outline"
                          size="sm"
                          className="gap-1.5"
                          title="Descargar la ficha del legajo con sus datos y documentos"
                          onClick={() =>
                            downloadLegajoSheet(
                              r,
                              legajoDocs.filter(
                                (d) => d.personId === r.fileNumber || d.personName === r.name,
                              ),
                            )
                          }
                        >
                          <Download className="h-3.5 w-3.5" /> Descargar
                        </Button>
                      </div>
                    </TableCell>
                  </TableRow>
                  {isOpen && (
                    <TableRow className="hover:bg-transparent">
                      <TableCell colSpan={8} className="bg-muted/20 p-0">
                        <RecordDetailPanel r={r} />
                      </TableCell>
                    </TableRow>
                  )}
                </Fragment>
              );
            })}
            {rows.length === 0 && (
              <TableRow>
                <TableCell colSpan={8} className="text-center text-sm text-muted-foreground">
                  Sin resultados
                </TableCell>
              </TableRow>
            )}
          </TableBody>
        </Table>
        {rows.length > PAGE_SIZE && (
          <div className="flex flex-wrap items-center justify-between gap-3 border-t border-border px-4 py-3 text-sm">
            <span className="text-muted-foreground">
              {safePage * PAGE_SIZE + 1}–{Math.min((safePage + 1) * PAGE_SIZE, rows.length)} de{" "}
              {rows.length} legajos
            </span>
            <div className="flex items-center gap-1.5">
              <Button
                variant="outline"
                size="sm"
                className="gap-1"
                disabled={safePage === 0}
                onClick={() => setPage(safePage - 1)}
              >
                <ChevronLeft className="h-4 w-4" /> Anterior
              </Button>
              <span className="px-2 tabular-nums">
                Página {safePage + 1} de {pageCount}
              </span>
              <Button
                variant="outline"
                size="sm"
                className="gap-1"
                disabled={safePage >= pageCount - 1}
                onClick={() => setPage(safePage + 1)}
              >
                Siguiente <ChevronRight className="h-4 w-4" />
              </Button>
            </div>
          </div>
        )}
      </div>

      {uploadFor && (
        <UploadWizard
          open={!!uploadFor}
          onOpenChange={(v) => {
            if (!v) setUploadFor(null);
          }}
          personId={uploadFor.fileNumber}
          personName={uploadFor.name}
        />
      )}
    </div>
  );
}
