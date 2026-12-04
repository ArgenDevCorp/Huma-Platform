import { useEffect, useMemo, useState } from "react";
import { Copy, Mail } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { usePeopleStore } from "@/lib/people-store";
import { payrollModel } from "@/lib/payroll-model";

type MailTemplate = { name: string; subject: string; body: string };

// Variables que no salen de los datos del colaborador y hay que completar a mano.
const MANUAL_VARS: Record<string, string> = {
  nombre_evento: "Nombre del evento",
  hora: "Hora",
  ubicacion: "Ubicación",
  enlace_encuesta: "Link de la encuesta",
  enlace_evento: "Link del evento",
};

const companyName = () => {
  try {
    const raw = localStorage.getItem("huma-company-name");
    return raw ? (JSON.parse(raw) as string) : "HUMA";
  } catch {
    return "HUMA";
  }
};

/** "Utilizar" una plantilla: elegir colaborador, completar variables y abrir el mail en Gmail. */
export function UseTemplateDialog({
  template,
  onClose,
}: {
  template: MailTemplate | null;
  onClose: () => void;
}) {
  const store = usePeopleStore();
  const people = useMemo(
    () => payrollModel(store, new Date().toLocaleDateString("sv-SE")).active.filter((p) => p.email),
    [store],
  );
  const [personId, setPersonId] = useState("");
  const [manual, setManual] = useState<Record<string, string>>({});
  const [fecha, setFecha] = useState("");

  useEffect(() => {
    if (!template) return;
    setPersonId(people[0]?.id ?? "");
    setManual({});
    setFecha(new Date().toLocaleDateString("es-AR"));
  }, [template]);

  const text = `${template?.subject ?? ""}\n${template?.body ?? ""}`;
  const used = new Set(Array.from(text.matchAll(/\{\{(\w+)\}\}/g), (m) => m[1]));
  const manualVars = Object.keys(MANUAL_VARS).filter((k) => used.has(k));
  const person = people.find((p) => p.id === personId);
  const empresa = companyName();
  const values: Record<string, string> = {
    nombre: person?.name.split(" ")[0] ?? "",
    apellido: person?.name.split(" ").slice(1).join(" ") ?? "",
    empresa,
    puesto: person?.role ?? "",
    area: person?.dept ?? "",
    fecha,
    logo_empresa: empresa,
    firma_rrhh: `Equipo de Personas · ${empresa}`,
    ...manual,
  };
  const fill = (s: string) => s.replace(/\{\{(\w+)\}\}/g, (all, k) => values[k] || all);
  const subject = fill(template?.subject ?? "");
  const body = fill(template?.body ?? "");
  const missing = manualVars.filter((k) => !manual[k]?.trim());

  const openGmail = () => {
    if (!person) return;
    if (missing.length) {
      toast.error(`Completá: ${missing.map((k) => MANUAL_VARS[k]).join(", ")}.`);
      return;
    }
    const url = `https://mail.google.com/mail/?view=cm&fs=1&to=${encodeURIComponent(person.email)}&su=${encodeURIComponent(subject)}&body=${encodeURIComponent(body)}`;
    window.open(url, "_blank", "noopener");
    toast.success(`Mail listo para ${person.name} en Gmail`);
    onClose();
  };
  const copy = async () => {
    try {
      await navigator.clipboard.writeText(`Asunto: ${subject}\n\n${body}`);
      toast.success("Asunto y texto copiados");
    } catch {
      toast.error("No se pudo copiar al portapapeles.");
    }
  };

  return (
    <Dialog open={!!template} onOpenChange={(v) => !v && onClose()}>
      <DialogContent className="max-h-[90vh] max-w-2xl overflow-y-auto">
        <DialogHeader>
          <DialogTitle>Utilizar · {template?.name}</DialogTitle>
          <DialogDescription>
            Elegí a quién va. Las variables se completan con sus datos y el mail se abre en Gmail
            listo para enviar.
          </DialogDescription>
        </DialogHeader>
        <div className="grid gap-3 sm:grid-cols-2">
          <div>
            <Label htmlFor="ut-person">Colaborador</Label>
            <Select value={personId} onValueChange={setPersonId}>
              <SelectTrigger id="ut-person" className="mt-1">
                <SelectValue placeholder="Elegí un colaborador" />
              </SelectTrigger>
              <SelectContent>
                {people.map((p) => (
                  <SelectItem key={p.id} value={p.id}>
                    {p.name} · {p.role}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
            {person && <p className="mt-1 text-xs text-muted-foreground">{person.email}</p>}
          </div>
          {used.has("fecha") && (
            <div>
              <Label htmlFor="ut-fecha">Fecha</Label>
              <Input
                id="ut-fecha"
                className="mt-1"
                value={fecha}
                onChange={(e) => setFecha(e.target.value)}
              />
            </div>
          )}
          {manualVars.map((k) => (
            <div key={k}>
              <Label htmlFor={`ut-${k}`}>{MANUAL_VARS[k]}</Label>
              <Input
                id={`ut-${k}`}
                className="mt-1"
                value={manual[k] ?? ""}
                onChange={(e) => setManual({ ...manual, [k]: e.target.value })}
              />
            </div>
          ))}
        </div>
        <div className="space-y-2 rounded-xl border border-border bg-muted/30 p-4">
          <p className="text-sm">
            <span className="text-muted-foreground">Asunto:</span> <strong>{subject}</strong>
          </p>
          <pre className="whitespace-pre-wrap font-sans text-sm leading-relaxed">{body}</pre>
        </div>
        <DialogFooter className="gap-2">
          <Button variant="outline" className="gap-1.5" onClick={copy}>
            <Copy className="h-4 w-4" /> Copiar texto
          </Button>
          <Button className="gap-1.5" disabled={!person} onClick={openGmail}>
            <Mail className="h-4 w-4" /> Abrir en Gmail
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
