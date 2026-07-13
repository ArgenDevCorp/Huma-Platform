import { createFileRoute } from "@tanstack/react-router";
import { useMemo, useState } from "react";
import { Card } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import {
  Select, SelectContent, SelectItem, SelectTrigger, SelectValue,
} from "@/components/ui/select";
import {
  Table, TableBody, TableCell, TableHead, TableHeader, TableRow,
} from "@/components/ui/table";
import { Search, Paperclip, Eye, Download, FolderOpen, ArrowUp, ArrowDown, ArrowUpDown } from "lucide-react";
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

function RecordsPage() {
  const [q, setQ] = useState("");
  const [area, setArea] = useState("all");
  const [country, setCountry] = useState("all");
  const [year, setYear] = useState("all");
  const [sortKey, setSortKey] = useState<SortKey>("fileNumber");
  const [sortDir, setSortDir] = useState<SortDir>("asc");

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
        <Badge variant="secondary" className="rounded-full gap-1.5">
          <FolderOpen className="h-3 w-3" /> {personnelRecords.length} legajos
        </Badge>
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
              <TableHead><SortHeader label="N° legajo" active={sortKey === "fileNumber"} dir={sortDir} onClick={() => toggleSort("fileNumber")} /></TableHead>
              <TableHead><SortHeader label="Nombre"     active={sortKey === "name"}       dir={sortDir} onClick={() => toggleSort("name")} /></TableHead>
              <TableHead><SortHeader label="Área"       active={sortKey === "area"}       dir={sortDir} onClick={() => toggleSort("area")} /></TableHead>
              <TableHead><SortHeader label="País"       active={sortKey === "country"}    dir={sortDir} onClick={() => toggleSort("country")} /></TableHead>
              <TableHead><SortHeader label="Puesto"     active={sortKey === "role"}       dir={sortDir} onClick={() => toggleSort("role")} /></TableHead>
              <TableHead className="text-right">Acciones</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {rows.map((r) => (
              <TableRow key={r.fileNumber}>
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
                    <Button variant="outline" size="sm" className="gap-1.5"
                      disabled={!r.hasPdf}
                      onClick={() => notify(`Abriendo legajo ${r.fileNumber}`)}>
                      <Eye className="h-3.5 w-3.5" /> Ver
                    </Button>
                    <Button variant="outline" size="sm" className="gap-1.5"
                      disabled={!r.hasPdf}
                      onClick={() => notify(`Descargando ${r.fileNumber}.pdf`)}>
                      <Download className="h-3.5 w-3.5" /> Descargar
                    </Button>
                  </div>
                </TableCell>
              </TableRow>
            ))}
            {rows.length === 0 && (
              <TableRow>
                <TableCell colSpan={6} className="text-center text-sm text-muted-foreground">Sin resultados</TableCell>
              </TableRow>
            )}
          </TableBody>
        </Table>
      </div>
    </div>
  );
}
