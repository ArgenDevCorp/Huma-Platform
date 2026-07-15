import { createFileRoute } from "@tanstack/react-router";
import { useMemo, useState, Fragment } from "react";
import { Card } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import {
  Tooltip, TooltipContent, TooltipProvider, TooltipTrigger,
} from "@/components/ui/tooltip";
import {
  Select, SelectContent, SelectItem, SelectTrigger, SelectValue,
} from "@/components/ui/select";
import {
  Table, TableBody, TableCell, TableHead, TableHeader, TableRow,
} from "@/components/ui/table";
import {
  Search, Paperclip, Eye, Download, FolderOpen, ArrowUp, ArrowDown, ArrowUpDown,
  Plus, ChevronDown, ChevronUp, FileText, Upload, FolderPlus, HelpCircle, Folder,
} from "lucide-react";
import { personnelRecords, employees } from "@/lib/sample-data";
import { cn } from "@/lib/utils";

const notify = (msg: string) => { if (typeof window !== "undefined") console.log(msg); };

export const Route = createFileRoute("/dashboard/records")({ component: RecordsPage });

type EnrichedRecord = {
  fileNumber: string;
  name: string;
  area: string;
  country: string;
  role: string;
  hasPdf: boolean;
  joinedYear: number | null;
  joinedIso: string;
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

type SortKey = "fileNumber" | "name" | "area" | "country" | "role";
type SortDir = "asc" | "desc";

function SortHeader({
  label, active, dir, onClick,
}: { label: string; active: boolean; dir: SortDir; onClick: () => void }) {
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
  gender: "Femenino" | "Masculino" | "Ninguna de las dos me representa";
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
  const genders: RecordDetail["gender"][] = ["Femenino", "Masculino", "Ninguna de las dos me representa"];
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

const mockDocs = [
  { name: "DNI.pdf", size: "1.2 MB" },
  { name: "Contrato.pdf", size: "480 KB" },
  { name: "CV.pdf", size: "220 KB" },
  { name: "Certificado Médico.pdf", size: "310 KB" },
];

function DetailField({ label, value }: { label: string; value: React.ReactNode }) {
  return (
    <div className="space-y-0.5">
      <p className="text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">{label}</p>
      <p className="text-sm">{value}</p>
    </div>
  );
}

function RecordDetailPanel({ r }: { r: EnrichedRecord }) {
  const d = detailFor(r);
  const [docsOpen, setDocsOpen] = useState(true);
  return (
    <div className="space-y-6 p-6">
      <div>
        <p className="text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">Legajo</p>
        <h3 className="mt-1 text-xl font-bold">{r.name}</h3>
        <p className="text-sm text-muted-foreground">{r.role} · {r.area} · N° {r.fileNumber}</p>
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
        <DetailField label="Mail personal" value={<span className="text-primary">{d.personalEmail}</span>} />
        <DetailField label="Idioma nativo" value={d.nativeLanguage} />
        <DetailField label="Idiomas secundarios" value={d.secondaryLanguages.join(", ")} />
        <DetailField
          label="Estudios universitarios"
          value={d.hasUniversity ? `Sí · ${d.career}` : "No"}
        />
      </div>

      <div className="rounded-xl border border-border bg-muted/30 p-4">
        <p className="text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">Contacto de emergencia</p>
        <div className="mt-2 grid gap-3 sm:grid-cols-3">
          <DetailField label="Nombre" value={d.emergencyName} />
          <DetailField label="Parentesco" value={d.emergencyRelation} />
          <DetailField label="Teléfono" value={d.emergencyPhone} />
        </div>
      </div>

      <div className="h-px bg-border" />

      <div>
        <button
          type="button"
          onClick={() => setDocsOpen((v) => !v)}
          className="flex w-full items-center justify-between rounded-lg px-1 py-1 text-left"
        >
          <span className="text-sm font-bold uppercase tracking-wider">Documentos cargados</span>
          {docsOpen ? <ChevronUp className="h-4 w-4" /> : <ChevronDown className="h-4 w-4" />}
        </button>
        {docsOpen && (
          <ul className="mt-3 space-y-2">
            {mockDocs.map((doc) => (
              <li key={doc.name} className="flex items-center gap-3 rounded-lg border border-border bg-card p-3">
                <FileText className="h-4 w-4 text-primary" />
                <div className="min-w-0 flex-1">
                  <p className="truncate text-sm font-medium">{doc.name}</p>
                  <p className="text-[11px] text-muted-foreground">{doc.size}</p>
                </div>
                <Button variant="ghost" size="sm" className="gap-1.5"
                  onClick={() => notify(`Ver ${doc.name}`)}>
                  <Eye className="h-3.5 w-3.5" /> Ver
                </Button>
                <Button variant="ghost" size="sm" className="gap-1.5"
                  onClick={() => notify(`Descargar ${doc.name}`)}>
                  <Download className="h-3.5 w-3.5" /> Descargar
                </Button>
              </li>
            ))}
          </ul>
        )}
      </div>
    </div>
  );
}

function RecordsPage() {
  const [q, setQ] = useState("");
  const [area, setArea] = useState("all");
  const [country, setCountry] = useState("all");
  const [year, setYear] = useState("all");
  const [sortKey, setSortKey] = useState<SortKey>("fileNumber");
  const [sortDir, setSortDir] = useState<SortDir>("asc");
  const [expanded, setExpanded] = useState<string | null>(null);

  const areas = useMemo(() => Array.from(new Set(enriched.map((r) => r.area))).sort(), []);
  const countries = useMemo(() => Array.from(new Set(enriched.map((r) => r.country))).sort(), []);
  const years = useMemo(
    () => Array.from(new Set(enriched.map((r) => r.joinedYear).filter((y): y is number => y !== null))).sort((a, b) => b - a),
    [],
  );

  const rows = useMemo(() => {
    const needle = q.trim().toLowerCase();
    const filtered = enriched.filter((r) => {
      const okQ = !needle || [r.fileNumber, r.name, r.role, r.area, r.country].join(" ").toLowerCase().includes(needle);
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
  }, [q, area, country, year, sortKey, sortDir]);

  const toggleSort = (k: SortKey) => {
    if (sortKey === k) setSortDir((d) => (d === "asc" ? "desc" : "asc"));
    else { setSortKey(k); setSortDir("asc"); }
  };

  const exportCsv = () => {
    const header = ["N° legajo", "Nombre", "Área", "País", "Puesto", "Año de ingreso"];
    const body = rows.map((r) => [r.fileNumber, r.name, r.area, r.country, r.role, r.joinedYear ?? ""]);
    const csv = [header, ...body].map((r) => r.map((v) => `"${String(v).replace(/"/g, '""')}"`).join(",")).join("\n");
    const blob = new Blob([csv], { type: "text/csv;charset=utf-8" });
    const a = document.createElement("a");
    a.href = URL.createObjectURL(blob);
    a.download = "legajos.csv";
    a.click();
    URL.revokeObjectURL(a.href);
  };

  return (
    <div className="space-y-8">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="text-4xl font-black uppercase tracking-tight">LEGAJOS</h1>
          <p className="text-sm text-muted-foreground">Documentación personal de cada colaborador.</p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <Badge variant="secondary" className="rounded-full gap-1.5">
            <FolderOpen className="h-3 w-3" /> {personnelRecords.length} legajos
          </Badge>
          <Button className="gap-1.5 uppercase font-semibold" onClick={() => notify("Crear nuevo legajo")}>
            <Plus className="h-4 w-4" /> Crear nuevo legajo
          </Button>
        </div>
      </div>

      <Card className="flex flex-wrap items-center gap-3 p-4">
        <div className="relative min-w-[240px] flex-1">
          <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
          <Input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Buscar por nombre, legajo, área…" className="pl-9" />
        </div>
        <Select value={area} onValueChange={setArea}>
          <SelectTrigger className="w-[180px]"><SelectValue placeholder="Área" /></SelectTrigger>
          <SelectContent>
            <SelectItem value="all">Todas las áreas</SelectItem>
            {areas.map((a) => <SelectItem key={a} value={a}>{a}</SelectItem>)}
          </SelectContent>
        </Select>
        <Select value={year} onValueChange={setYear}>
          <SelectTrigger className="w-[170px]"><SelectValue placeholder="Año de ingreso" /></SelectTrigger>
          <SelectContent>
            <SelectItem value="all">Todos los años</SelectItem>
            {years.map((y) => <SelectItem key={y} value={String(y)}>{y}</SelectItem>)}
          </SelectContent>
        </Select>
        <Select value={country} onValueChange={setCountry}>
          <SelectTrigger className="w-[180px]"><SelectValue placeholder="País" /></SelectTrigger>
          <SelectContent>
            <SelectItem value="all">Todos los países</SelectItem>
            {countries.map((c) => <SelectItem key={c} value={c}>{c}</SelectItem>)}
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
              <TableHead><SortHeader label="N° legajo" active={sortKey === "fileNumber"} dir={sortDir} onClick={() => toggleSort("fileNumber")} /></TableHead>
              <TableHead><SortHeader label="Nombre"     active={sortKey === "name"}       dir={sortDir} onClick={() => toggleSort("name")} /></TableHead>
              <TableHead><SortHeader label="Área"       active={sortKey === "area"}       dir={sortDir} onClick={() => toggleSort("area")} /></TableHead>
              <TableHead><SortHeader label="País"       active={sortKey === "country"}    dir={sortDir} onClick={() => toggleSort("country")} /></TableHead>
              <TableHead><SortHeader label="Puesto"     active={sortKey === "role"}       dir={sortDir} onClick={() => toggleSort("role")} /></TableHead>
              <TableHead className="text-right">Acciones</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {rows.map((r) => {
              const isOpen = expanded === r.fileNumber;
              return (
                <Fragment key={r.fileNumber}>
                  <TableRow>
                    <TableCell>
                      <Button variant="ghost" size="icon" className="h-7 w-7"
                        onClick={() => setExpanded(isOpen ? null : r.fileNumber)}
                        aria-label={isOpen ? "Contraer legajo" : "Expandir legajo"}>
                        {isOpen ? <ChevronUp className="h-4 w-4" /> : <ChevronDown className="h-4 w-4" />}
                      </Button>
                    </TableCell>
                    <TableCell className="font-mono text-xs">{r.fileNumber}</TableCell>
                    <TableCell className="font-medium">{r.name}</TableCell>
                    <TableCell>{r.area}</TableCell>
                    <TableCell>{r.country}</TableCell>
                    <TableCell>{r.role}</TableCell>
                    <TableCell>
                      <div className="flex flex-wrap justify-end gap-1.5">
                        <Button variant="outline" size="sm" className="gap-1.5"
                          onClick={() => notify(`PDF adjuntado a ${r.name}`)}>
                          <Paperclip className="h-3.5 w-3.5" /> Adjuntar
                        </Button>
                        <Button variant={isOpen ? "default" : "outline"} size="sm" className="gap-1.5"
                          onClick={() => setExpanded(isOpen ? null : r.fileNumber)}>
                          <Eye className="h-3.5 w-3.5" /> {isOpen ? "Cerrar" : "Ver"}
                        </Button>
                        <Button variant="outline" size="sm" className="gap-1.5"
                          disabled={!r.hasPdf}
                          onClick={() => notify(`Descargando ${r.fileNumber}.pdf`)}>
                          <Download className="h-3.5 w-3.5" /> Descargar
                        </Button>
                      </div>
                    </TableCell>
                  </TableRow>
                  {isOpen && (
                    <TableRow className="hover:bg-transparent">
                      <TableCell colSpan={7} className="bg-muted/20 p-0">
                        <RecordDetailPanel r={r} />
                      </TableCell>
                    </TableRow>
                  )}
                </Fragment>
              );
            })}
            {rows.length === 0 && (
              <TableRow>
                <TableCell colSpan={7} className="text-center text-sm text-muted-foreground">Sin resultados</TableCell>
              </TableRow>
            )}
          </TableBody>
        </Table>
      </div>
    </div>
  );
}
