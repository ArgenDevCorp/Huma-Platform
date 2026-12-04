import { createFileRoute } from "@tanstack/react-router";
import { humaHead } from "@/lib/page-head";
import { PageTitle } from "@/components/page-title";
import type React from "react";
import { useEffect, useMemo, useState } from "react";
import { Card } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { Checkbox } from "@/components/ui/checkbox";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogFooter,
  DialogDescription,
} from "@/components/ui/dialog";
import {
  FileText,
  Plus,
  Upload,
  FileSignature,
  Send,
  Eye,
  Download,
  Bell,
  X,
  Clock,
  CheckCircle2,
  AlertTriangle,
  Search,
  ArrowLeft,
  ArrowRight,
} from "lucide-react";
import { employees } from "@/lib/sample-data";
import { DOC_CATEGORIES } from "@/lib/doc-categories";
import { peopleStore, usePeopleStore } from "@/lib/people-store";
import { payrollModel } from "@/lib/payroll-model";
import { addLegajoDoc } from "@/lib/legajo-store";
import { downloadFile, saveFile, viewFile } from "@/lib/file-store";
import { toast } from "sonner";

export const Route = createFileRoute("/dashboard/documents")({
  head: () => humaHead("Documentos", "Envío de documentos para firma y seguimiento de su estado."),
  component: DocumentsPage,
});

type DocStatus = "pending" | "signed" | "expired" | "cancelled";
type SignDoc = {
  id: string;
  name: string;
  type: string;
  recipient: string;
  sentAt: string; // ISO date
  dueDate?: string; // ISO date
  signedAt?: string;
  status: DocStatus;
  message?: string;
  /** Archivo PDF real (file-store); lo comparten todos los destinatarios del mismo envío. */
  fileId?: string;
  /** Último recordatorio de firma enviado (ISO). */
  remindedAt?: string;
};

const STORAGE_KEY = "huma-documents";

const DEMO: SignDoc[] = [
  {
    id: "D-1001",
    name: "Contrato de trabajo.pdf",
    type: "Contrato",
    recipient: "Mateo Rivera",
    sentAt: "2026-08-12",
    dueDate: "2026-08-20",
    status: "pending",
  },
  {
    id: "D-1002",
    name: "Acuerdo de confidencialidad.pdf",
    type: "NDA",
    recipient: "Sofía Almeida",
    sentAt: "2026-08-10",
    dueDate: "2026-08-18",
    status: "pending",
  },
  {
    id: "D-1003",
    name: "Descripción de puesto.pdf",
    type: "Puesto",
    recipient: "Noah Becker",
    sentAt: "2026-07-28",
    dueDate: "2026-08-05",
    status: "expired",
  },
  {
    id: "D-1004",
    name: "Contrato de trabajo.pdf",
    type: "Contrato",
    recipient: "Yuki Tanaka",
    sentAt: "2026-06-15",
    signedAt: "2026-06-18",
    status: "signed",
  },
  {
    id: "D-1005",
    name: "Política de datos.pdf",
    type: "Política",
    recipient: "Liam Carter",
    sentAt: "2026-05-02",
    signedAt: "2026-05-04",
    status: "signed",
  },
];

function readDocs(): SignDoc[] {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (raw) return JSON.parse(raw) as SignDoc[];
  } catch {}
  return DEMO;
}
function writeDocs(list: SignDoc[]) {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(list));
  } catch {}
}
/** Archiva el documento firmado en el legajo del destinatario (con su archivo, si lo hay). */
function pushSignedToRecords(d: SignDoc) {
  const person = employees.find((e) => e.name === d.recipient);
  addLegajoDoc({
    personId: person?.id ?? d.recipient,
    personName: d.recipient,
    name: d.name.replace(/.pdf$/i, ""),
    category: d.type,
    source: "firma",
    fileName: d.name,
    fileId: d.fileId,
  });
}

const STATUS_LABEL: Record<DocStatus, string> = {
  pending: "Pendiente de firma",
  signed: "Firmado",
  expired: "Vencido",
  cancelled: "Cancelado",
};

function StatusBadge({ s }: { s: DocStatus }) {
  const map: Record<DocStatus, { bg: string; fg: string; icon: React.ReactNode; label: string }> = {
    pending: {
      bg: "#E8FD65",
      fg: "#3A1747",
      icon: <Clock className="h-3 w-3" />,
      label: "Pendiente",
    },
    signed: {
      bg: "#A9C9EE",
      fg: "#3A1747",
      icon: <CheckCircle2 className="h-3 w-3" />,
      label: "Firmado",
    },
    expired: {
      bg: "#FF9EC7",
      fg: "#3A1747",
      icon: <AlertTriangle className="h-3 w-3" />,
      label: "Vencido",
    },
    cancelled: {
      bg: "#EFEDE4",
      fg: "#6E5A78",
      icon: <X className="h-3 w-3" />,
      label: "Cancelado",
    },
  };
  const c = map[s];
  return (
    <span
      className="inline-flex items-center gap-1 rounded-sm px-2 py-0.5 text-[11px] font-semibold"
      style={{ background: c.bg, color: c.fg }}
    >
      {c.icon} {c.label}
    </span>
  );
}

function DocumentsPage() {
  const [docs, setDocs] = useState<SignDoc[]>([]);
  const [tab, setTab] = useState<"pending" | "signed">("pending");
  const [openNew, setOpenNew] = useState(false);
  const [query, setQuery] = useState("");
  const [typeFilter, setTypeFilter] = useState("all");

  useEffect(() => {
    setDocs(readDocs());
  }, []);
  useEffect(() => {
    if (docs.length) writeDocs(docs);
  }, [docs]);

  const kpis = useMemo(() => {
    const total = docs.length;
    const pending = docs.filter((d) => d.status === "pending").length;
    const signed = docs.filter((d) => d.status === "signed").length;
    const expired = docs.filter((d) => d.status === "expired").length;
    return { total, pending, signed, expired };
  }, [docs]);

  const matches = (d: SignDoc) => {
    const q = query.trim().toLowerCase();
    const okQ = !q || [d.name, d.recipient, d.type].join(" ").toLowerCase().includes(q);
    const okT = typeFilter === "all" || d.type === typeFilter;
    return okQ && okT;
  };
  const pendingList = docs.filter((d) => d.status !== "signed").filter(matches);
  const signedList = docs.filter((d) => d.status === "signed").filter(matches);

  const [preview, setPreview] = useState<SignDoc | null>(null);
  // El recordatorio se abre en Gmail listo para enviar, como en Plantillas.
  const store = usePeopleStore();
  const emailOf = useMemo(() => {
    const all = payrollModel(store, new Date().toLocaleDateString("sv-SE")).all;
    return (name: string) => all.find((p) => p.name === name)?.email ?? "";
  }, [store]);
  const resend = (d: SignDoc) => {
    const to = emailOf(d.recipient);
    const first = d.recipient.split(" ")[0];
    const due = d.dueDate ? ` antes del ${d.dueDate.split("-").reverse().join("/")}` : "";
    const subject = `Recordatorio: firma pendiente de ${d.name.replace(/\.pdf$/i, "")}`;
    const body = `Hola ${first},\n\nTe recordamos que tenés pendiente la firma de "${d.name}"${due}.\nSi tenés alguna duda, respondé este mail.\n\n¡Gracias!`;
    window.open(
      `https://mail.google.com/mail/?view=cm&fs=1&to=${encodeURIComponent(to)}&su=${encodeURIComponent(subject)}&body=${encodeURIComponent(body)}`,
      "_blank",
      "noopener",
    );
    setDocs((prev) =>
      prev.map((x) => (x.id === d.id ? { ...x, remindedAt: new Date().toISOString() } : x)),
    );
    toast.success(`Recordatorio listo en Gmail para ${d.recipient}`, {
      description: to ? `Para: ${to}` : "No encontramos su mail: completalo en Gmail.",
    });
  };
  // Con archivo guardado se abre el PDF original; si no, se muestra la ficha del documento.
  const view = async (d: SignDoc) => {
    if (d.fileId && (await viewFile(d.fileId))) return;
    setPreview(d);
  };
  const download = async (d: SignDoc) => {
    if (!d.fileId || !(await downloadFile(d.fileId, d.name)))
      toast.error("Este documento no tiene un archivo guardado en este navegador.");
  };
  const cancel = (id: string) =>
    setDocs((prev) => prev.map((d) => (d.id === id ? { ...d, status: "cancelled" } : d)));
  const markSigned = (id: string) => {
    const d = docs.find((x) => x.id === id);
    if (!d) return;
    const signed: SignDoc = {
      ...d,
      status: "signed",
      signedAt: new Date().toISOString().slice(0, 10),
    };
    // Los efectos van fuera del updater: React puede ejecutarlo dos veces y duplicaría legajo y aviso.
    setDocs((prev) => prev.map((x) => (x.id === id ? signed : x)));
    pushSignedToRecords(signed);
    peopleStore.notifySigned(signed.recipient, signed.name);
  };

  const addDoc = (draft: Omit<SignDoc, "id" | "sentAt" | "status" | "fileId">, file?: File) => {
    const created: SignDoc[] = [];
    const fileId = file ? `sign-${Date.now()}` : undefined;
    if (file && fileId) void saveFile(fileId, file);
    // If multiple recipients pass comma-separated in recipient (handled in wizard), split
    const targets = draft.recipient.split("||").filter(Boolean);
    for (const t of targets) {
      created.push({
        id: `D-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
        name: draft.name,
        type: draft.type,
        recipient: t,
        sentAt: new Date().toISOString().slice(0, 10),
        dueDate: draft.dueDate,
        message: draft.message,
        status: "pending",
        fileId,
      });
    }
    setDocs((prev) => [...created, ...prev]);
    toast.success(
      created.length === 1
        ? `Documento enviado a ${created[0].recipient}`
        : `Documento enviado a ${created.length} personas`,
    );
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <PageTitle>DOCUMENTOS</PageTitle>
          <p className="text-sm text-muted-foreground">
            Gestioná, enviá y realizá el seguimiento de los documentos que necesitan firma dentro de
            tu empresa.
          </p>
        </div>
        <Button className="gap-1.5 uppercase font-semibold" onClick={() => setOpenNew(true)}>
          <Plus className="h-4 w-4" /> Nuevo documento
        </Button>
      </div>

      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        <KpiCard
          icon={<FileText className="h-4 w-4" />}
          label="Total de documentos"
          value={kpis.total}
          tint="#3A1747"
          fg="#E8FD65"
        />
        <KpiCard
          icon={<Clock className="h-4 w-4" />}
          label="Pendientes de firma"
          value={kpis.pending}
          tint="#E8FD65"
          fg="#3A1747"
        />
        <KpiCard
          icon={<CheckCircle2 className="h-4 w-4" />}
          label="Firmados"
          value={kpis.signed}
          tint="#A9C9EE"
          fg="#3A1747"
        />
        <KpiCard
          icon={<AlertTriangle className="h-4 w-4" />}
          label="Vencidos"
          value={kpis.expired}
          tint="#FF9EC7"
          fg="#3A1747"
        />
      </div>

      <Card className="flex flex-wrap items-center gap-3 p-3">
        <div className="relative min-w-[16rem] flex-1">
          <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
          <Input
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Buscar por nombre de documento o colaborador…"
            className="pl-9"
          />
        </div>
        <select
          value={typeFilter}
          onChange={(e) => setTypeFilter(e.target.value)}
          aria-label="Filtrar por tipo de documento"
          className="rounded-md border border-border bg-background px-3 py-2 text-sm"
        >
          <option value="all">Todos los tipos</option>
          {DOC_CATEGORIES.map((c) => (
            <option key={c} value={c}>
              {c}
            </option>
          ))}
        </select>
      </Card>

      <div className="flex flex-wrap gap-2">
        <TabPill active={tab === "pending"} onClick={() => setTab("pending")}>
          Pendientes ({pendingList.length})
        </TabPill>
        <TabPill active={tab === "signed"} onClick={() => setTab("signed")}>
          Completados ({signedList.length})
        </TabPill>
      </div>

      {tab === "pending" ? (
        <div className="space-y-3">
          {pendingList.length === 0 && (
            <Card className="p-8 text-center text-sm text-muted-foreground">
              No hay documentos pendientes. Enviá uno nuevo con el botón de arriba.
            </Card>
          )}
          {pendingList.map((d) => (
            <Card key={d.id} className="flex flex-wrap items-start gap-4 p-5">
              <div
                className="grid h-11 w-11 place-items-center rounded-xl"
                style={{ background: "#A9C9EE", color: "#3A1747" }}
              >
                <FileSignature className="h-5 w-5" />
              </div>
              <div className="min-w-0 flex-1">
                <div className="flex flex-wrap items-center gap-2">
                  <p className="font-semibold">{d.name}</p>
                  <StatusBadge s={d.status} />
                </div>
                <p className="mt-0.5 text-sm text-muted-foreground">
                  {d.recipient} · {d.type} · Enviado {d.sentAt}
                  {d.dueDate && <> · Vence {d.dueDate}</>}
                  {d.remindedAt && (
                    <>
                      {" "}
                      · Recordatorio enviado el {new Date(d.remindedAt).toLocaleDateString("es-AR")}
                    </>
                  )}
                </p>
              </div>
              <div className="flex flex-wrap gap-1.5">
                {d.status === "pending" && (
                  <Button size="sm" variant="outline" className="gap-1.5" onClick={() => resend(d)}>
                    <Bell className="h-3.5 w-3.5" /> Reenviar aviso
                  </Button>
                )}
                <Button size="sm" variant="outline" className="gap-1.5" onClick={() => view(d)}>
                  <Eye className="h-3.5 w-3.5" /> Ver documento
                </Button>
                {d.status !== "cancelled" && (
                  <Button
                    size="sm"
                    variant="ghost"
                    className="gap-1.5 text-destructive"
                    onClick={() => cancel(d.id)}
                  >
                    <X className="h-3.5 w-3.5" /> Cancelar
                  </Button>
                )}
                {d.status === "pending" && (
                  <Button size="sm" className="gap-1.5" onClick={() => markSigned(d.id)}>
                    <CheckCircle2 className="h-3.5 w-3.5" /> Marcar firmado
                  </Button>
                )}
              </div>
            </Card>
          ))}
        </div>
      ) : (
        <div className="space-y-3">
          {signedList.length === 0 && (
            <Card className="p-8 text-center text-sm text-muted-foreground">
              Todavía no hay documentos firmados.
            </Card>
          )}
          {signedList.map((d) => (
            <Card key={d.id} className="flex flex-wrap items-start gap-4 p-5">
              <div
                className="grid h-11 w-11 place-items-center rounded-xl"
                style={{ background: "#A9C9EE", color: "#3A1747" }}
              >
                <CheckCircle2 className="h-5 w-5" />
              </div>
              <div className="min-w-0 flex-1">
                <div className="flex flex-wrap items-center gap-2">
                  <p className="font-semibold">{d.name}</p>
                  <StatusBadge s={d.status} />
                </div>
                <p className="mt-0.5 text-sm text-muted-foreground">
                  {d.recipient} · Firmado {d.signedAt} · Archivado en Legajo → {d.type}
                </p>
              </div>
              <div className="flex flex-wrap gap-1.5">
                <Button size="sm" variant="outline" className="gap-1.5" onClick={() => view(d)}>
                  <Eye className="h-3.5 w-3.5" /> Ver
                </Button>
                <Button
                  size="sm"
                  variant="outline"
                  className="gap-1.5"
                  disabled={!d.fileId}
                  title={
                    d.fileId ? undefined : "Documento de ejemplo: no tiene archivo para descargar"
                  }
                  onClick={() => download(d)}
                >
                  <Download className="h-3.5 w-3.5" /> Descargar
                </Button>
              </div>
            </Card>
          ))}
        </div>
      )}

      <NewDocumentDialog open={openNew} onOpenChange={setOpenNew} onCreate={addDoc} />
      <Dialog open={!!preview} onOpenChange={(v) => !v && setPreview(null)}>
        <DialogContent className="max-w-md">
          <DialogHeader>
            <DialogTitle>{preview?.name}</DialogTitle>
            <DialogDescription>
              {preview?.fileId
                ? "El PDF original no está guardado en este navegador."
                : "Documento de ejemplo: no tiene un PDF real asociado."}
            </DialogDescription>
          </DialogHeader>
          {preview && (
            <dl className="grid grid-cols-[auto_1fr] gap-x-4 gap-y-2 text-sm">
              <dt className="text-muted-foreground">Destinatario</dt>
              <dd>{preview.recipient}</dd>
              <dt className="text-muted-foreground">Tipo</dt>
              <dd>{preview.type}</dd>
              <dt className="text-muted-foreground">Estado</dt>
              <dd>{STATUS_LABEL[preview.status]}</dd>
              <dt className="text-muted-foreground">Enviado</dt>
              <dd>{preview.sentAt}</dd>
              {preview.dueDate && (
                <>
                  <dt className="text-muted-foreground">Vence</dt>
                  <dd>{preview.dueDate}</dd>
                </>
              )}
              {preview.signedAt && (
                <>
                  <dt className="text-muted-foreground">Firmado</dt>
                  <dd>{preview.signedAt}</dd>
                </>
              )}
              {preview.message && (
                <>
                  <dt className="text-muted-foreground">Mensaje</dt>
                  <dd>{preview.message}</dd>
                </>
              )}
            </dl>
          )}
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

function KpiCard({
  icon,
  label,
  value,
  tint,
  fg,
}: {
  icon: React.ReactNode;
  label: string;
  value: number;
  tint: string;
  fg: string;
}) {
  return (
    <Card className="flex items-center gap-3 p-4">
      <div
        className="grid h-10 w-10 place-items-center rounded-md"
        style={{ background: tint, color: fg }}
      >
        {icon}
      </div>
      <div>
        <p className="text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">
          {label}
        </p>
        <p className="text-2xl font-bold">{value}</p>
      </div>
    </Card>
  );
}

function TabPill({
  active,
  onClick,
  children,
}: {
  active: boolean;
  onClick: () => void;
  children: React.ReactNode;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      className={`rounded-full px-4 py-1.5 text-sm font-medium transition-colors ${
        active
          ? "bg-primary text-primary-foreground"
          : "bg-muted text-muted-foreground hover:bg-muted/70"
      }`}
    >
      {children}
    </button>
  );
}

function NewDocumentDialog({
  open,
  onOpenChange,
  onCreate,
}: {
  open: boolean;
  onOpenChange: (v: boolean) => void;
  onCreate: (d: Omit<SignDoc, "id" | "sentAt" | "status" | "fileId">, file?: File) => void;
}) {
  const [step, setStep] = useState(1);
  const [fileName, setFileName] = useState("");
  const [file, setFile] = useState<File | undefined>();
  const [docType, setDocType] = useState<string>(DOC_CATEGORIES[1]);
  const [recipients, setRecipients] = useState<string[]>([]);
  const [q, setQ] = useState("");
  const [dueDate, setDueDate] = useState("");
  const [message, setMessage] = useState("");

  useEffect(() => {
    if (open) {
      setStep(1);
      setFileName("");
      setFile(undefined);
      setDocType(DOC_CATEGORIES[1]);
      setRecipients([]);
      setQ("");
      setDueDate("");
      setMessage("");
    }
  }, [open]);

  const filtered = employees.filter((e) => {
    const s = q.trim().toLowerCase();
    if (!s) return true;
    return [e.name, e.dept, e.role].join(" ").toLowerCase().includes(s);
  });

  const toggle = (name: string) =>
    setRecipients((prev) =>
      prev.includes(name) ? prev.filter((n) => n !== name) : [...prev, name],
    );

  const canNext = (step === 1 && !!fileName) || (step === 2 && recipients.length > 0) || step === 3;

  const submit = () => {
    onCreate(
      {
        name: fileName,
        type: docType,
        recipient: recipients.join("||"),
        dueDate: dueDate || undefined,
        message: message || undefined,
      },
      file,
    );
    onOpenChange(false);
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-2xl">
        <DialogHeader>
          <DialogTitle className="uppercase tracking-tight flex items-center gap-2">
            <FileSignature className="h-5 w-5" /> Nuevo documento — Paso {step} de 3
          </DialogTitle>
          <DialogDescription>
            {step === 1 && "Subí un PDF y elegí la categoría del Legajo."}
            {step === 2 && "Seleccioná uno o varios colaboradores."}
            {step === 3 && "Revisá y enviá la solicitud."}
          </DialogDescription>
        </DialogHeader>

        {step === 1 && (
          <div className="space-y-4">
            <div className="space-y-2">
              <label className="text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">
                📤 Subir PDF
              </label>
              <Input
                type="file"
                accept="application/pdf"
                onChange={(e) => {
                  const f = e.target.files?.[0];
                  setFile(f);
                  setFileName(f?.name || "");
                }}
              />
              {fileName && (
                <p className="text-xs text-muted-foreground">Seleccionado: {fileName}</p>
              )}
            </div>
            <div className="grid gap-2 sm:grid-cols-2">
              <div className="space-y-1.5">
                <label className="text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">
                  Nombre del documento
                </label>
                <Input
                  value={fileName}
                  onChange={(e) => setFileName(e.target.value)}
                  placeholder="Contrato de trabajo.pdf"
                />
              </div>
              <div className="space-y-1.5">
                <label className="text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">
                  Categoría del Legajo
                </label>
                <select
                  value={docType}
                  onChange={(e) => setDocType(e.target.value)}
                  className="w-full rounded-md border border-border bg-background px-3 py-2 text-sm"
                >
                  {DOC_CATEGORIES.map((c) => (
                    <option key={c} value={c}>
                      {c}
                    </option>
                  ))}
                </select>
                <p className="text-[11px] text-muted-foreground">
                  Al firmarse, el documento se archiva en esta carpeta del Legajo.
                </p>
              </div>
            </div>
          </div>
        )}

        {step === 2 && (
          <div className="space-y-3">
            <div className="relative">
              <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
              <Input
                value={q}
                onChange={(e) => setQ(e.target.value)}
                placeholder="Buscar por nombre, área o puesto…"
                className="pl-9"
              />
            </div>
            <div className="flex flex-wrap items-center justify-between gap-2">
              <p className="text-xs text-muted-foreground">{recipients.length} seleccionados</p>
              <div className="flex gap-1.5">
                <Button
                  size="sm"
                  variant="outline"
                  onClick={() =>
                    setRecipients(
                      Array.from(new Set([...recipients, ...filtered.map((e) => e.name)])),
                    )
                  }
                >
                  Seleccionar todos
                </Button>
                <Button size="sm" variant="ghost" onClick={() => setRecipients([])}>
                  Limpiar
                </Button>
              </div>
            </div>
            <div className="max-h-72 overflow-y-auto rounded-lg border border-border">
              {filtered.map((e) => {
                const checked = recipients.includes(e.name);
                return (
                  <label
                    key={e.id}
                    className="flex cursor-pointer items-center gap-3 border-b border-border p-3 last:border-b-0 hover:bg-muted/40"
                  >
                    <Checkbox checked={checked} onCheckedChange={() => toggle(e.name)} />
                    <div className="min-w-0 flex-1">
                      <p className="text-sm font-medium">{e.name}</p>
                      <p className="text-xs text-muted-foreground">
                        {e.role} · {e.dept}
                      </p>
                    </div>
                  </label>
                );
              })}
              {filtered.length === 0 && (
                <p className="p-4 text-center text-xs text-muted-foreground">Sin resultados.</p>
              )}
            </div>
            {recipients.length > 0 && (
              <div className="flex flex-wrap gap-1.5">
                {recipients.map((n) => (
                  <Badge key={n} variant="secondary" className="gap-1">
                    {n}
                    <button type="button" onClick={() => toggle(n)}>
                      <X className="h-3 w-3" />
                    </button>
                  </Badge>
                ))}
              </div>
            )}
          </div>
        )}

        {step === 3 && (
          <div className="space-y-3">
            <div className="rounded-lg border border-border bg-muted/30 p-3 text-sm">
              <p>
                <span className="text-muted-foreground">Documento:</span>{" "}
                <strong>{fileName}</strong> ({docType})
              </p>
              <p className="mt-1">
                <span className="text-muted-foreground">Destinatarios:</span>{" "}
                {recipients.join(", ")}
              </p>
            </div>
            <div className="space-y-1.5">
              <label className="text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">
                Fecha de vencimiento (opcional)
              </label>
              <Input type="date" value={dueDate} onChange={(e) => setDueDate(e.target.value)} />
            </div>
            <div className="space-y-1.5">
              <label className="text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">
                Mensaje personalizado (opcional)
              </label>
              <Textarea
                rows={4}
                value={message}
                onChange={(e) => setMessage(e.target.value)}
                placeholder="Hola, adjunto el documento para tu firma. Cualquier duda, avisame."
              />
            </div>
          </div>
        )}

        <DialogFooter className="flex-wrap gap-2">
          {step > 1 && (
            <Button variant="ghost" className="gap-1.5" onClick={() => setStep((s) => s - 1)}>
              <ArrowLeft className="h-4 w-4" /> Atrás
            </Button>
          )}
          <Button variant="ghost" onClick={() => onOpenChange(false)}>
            Cancelar
          </Button>
          {step < 3 ? (
            <Button className="gap-1.5" disabled={!canNext} onClick={() => setStep((s) => s + 1)}>
              Siguiente <ArrowRight className="h-4 w-4" />
            </Button>
          ) : (
            <Button className="gap-1.5 uppercase font-semibold" onClick={submit}>
              <Send className="h-4 w-4" /> Enviar a firmar
            </Button>
          )}
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
