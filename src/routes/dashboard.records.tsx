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
import { Search, Paperclip, Eye, Download, FolderOpen } from "lucide-react";
import { personnelRecords, employees } from "@/lib/sample-data";
const notify = (msg: string) => { if (typeof window !== "undefined") console.log(msg); };

export const Route = createFileRoute("/dashboard/records")({ component: RecordsPage });

const modalityOf = (name: string) =>
  employees.find((e) => e.name === name)?.modality ?? "Remoto";

function RecordsPage() {
  const [q, setQ] = useState("");
  const [area, setArea] = useState("all");
  const [country, setCountry] = useState("all");
  const [modality, setModality] = useState("all");

  const areas = useMemo(() => Array.from(new Set(personnelRecords.map((r) => r.area))).sort(), []);
  const countries = useMemo(() => Array.from(new Set(personnelRecords.map((r) => r.country))).sort(), []);
  const modalities = ["Presencial", "Híbrido", "Remoto"];

  const rows = useMemo(() => {
    const needle = q.trim().toLowerCase();
    return personnelRecords.filter((r) => {
      const mod = modalityOf(r.name);
      const okQ = !needle || [r.fileNumber, r.name, r.role, r.area, r.country].join(" ").toLowerCase().includes(needle);
      const okA = area === "all" || r.area === area;
      const okC = country === "all" || r.country === country;
      const okM = modality === "all" || mod === modality;
      return okQ && okA && okC && okM;
    });
  }, [q, area, country, modality]);

  const exportCsv = () => {
    const header = ["N° legajo", "Nombre", "Área", "País", "Puesto"];
    const body = rows.map((r) => [r.fileNumber, r.name, r.area, r.country, r.role]);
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
        <Select value={country} onValueChange={setCountry}>
          <SelectTrigger className="w-[180px]"><SelectValue placeholder="País" /></SelectTrigger>
          <SelectContent>
            <SelectItem value="all">Todos los países</SelectItem>
            {countries.map((c) => <SelectItem key={c} value={c}>{c}</SelectItem>)}
          </SelectContent>
        </Select>
        <Select value={modality} onValueChange={setModality}>
          <SelectTrigger className="w-[160px]"><SelectValue placeholder="Modalidad" /></SelectTrigger>
          <SelectContent>
            <SelectItem value="all">Todas</SelectItem>
            {modalities.map((m) => <SelectItem key={m} value={m}>{m}</SelectItem>)}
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
              <TableHead>N° legajo</TableHead>
              <TableHead>Nombre</TableHead>
              <TableHead>Área</TableHead>
              <TableHead>País</TableHead>
              <TableHead>Puesto</TableHead>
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
                      onClick={() => toast.success(`PDF adjuntado a ${r.name}`)}>
                      <Paperclip className="h-3.5 w-3.5" /> Adjuntar
                    </Button>
                    <Button variant="outline" size="sm" className="gap-1.5"
                      disabled={!r.hasPdf}
                      onClick={() => toast(`Abriendo legajo ${r.fileNumber}`)}>
                      <Eye className="h-3.5 w-3.5" /> Ver
                    </Button>
                    <Button variant="outline" size="sm" className="gap-1.5"
                      disabled={!r.hasPdf}
                      onClick={() => toast.success(`Descargando ${r.fileNumber}.pdf`)}>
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
