import { createFileRoute } from "@tanstack/react-router";
import { useMemo, useState } from "react";
import { Card } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import {
  Dialog, DialogContent, DialogHeader, DialogTitle, DialogFooter,
} from "@/components/ui/dialog";
import {
  Plus, Eye, Pencil, Rocket, Save, Copy, X, FileText, Mail,
} from "lucide-react";

export const Route = createFileRoute("/dashboard/templates")({ component: Templates });

const VIOLET = "#6e1b87";

type Template = {
  id: string;
  name: string;
  desc: string;
  subject: string;
  body: string;
};

const VARIABLES = [
  "nombre", "apellido", "empresa", "puesto", "area",
  "fecha", "hora", "ubicacion", "nombre_evento",
  "enlace_encuesta", "enlace_evento", "logo_empresa", "firma_rrhh",
];

const SAMPLE = {
  nombre: "Sofía",
  apellido: "Almeida",
  empresa: "HUMA",
  puesto: "Product Designer",
  area: "Diseño",
  fecha: "12/07/2026",
  hora: "10:00",
  ubicacion: "Oficina Palermo",
  nombre_evento: "Kick-off Q3",
  enlace_encuesta: "https://huma.app/e/clima-q3",
  enlace_evento: "https://huma.app/ev/kickoff",
  logo_empresa: "[Logo empresa]",
  firma_rrhh: "Equipo de RRHH · HUMA",
};

const DEFAULT_TEMPLATES: Template[] = [
  { id: "welcome",     name: "Mail de bienvenida",         desc: "Da la bienvenida a un nuevo colaborador.", subject: "¡Bienvenido/a a {{empresa}}, {{nombre}}!", body: "Hola {{nombre}},\n\nTe damos la bienvenida a {{empresa}}. Nos alegra que te sumes al equipo de {{area}} como {{puesto}}.\n\nTu primer día será el {{fecha}} a las {{hora}} en {{ubicacion}}.\n\n{{firma_rrhh}}" },
  { id: "offboarding", name: "Offboarding",                desc: "Comunicación de baja de colaborador.",     subject: "Despedida de {{nombre}} {{apellido}}", body: "Hola equipo,\n\nQueremos comunicarles que el {{fecha}} será el último día de {{nombre}} {{apellido}} en {{empresa}}.\n\nAgradecemos el compromiso y les deseamos lo mejor en esta nueva etapa.\n\n{{firma_rrhh}}" },
  { id: "birthday",    name: "Cumpleaños",                 desc: "Saludo de cumpleaños automático.",         subject: "¡Feliz cumple, {{nombre}}!", body: "Hola {{nombre}},\n\nTodo el equipo de {{empresa}} te desea un muy feliz cumpleaños. ¡Que tengas un gran día!\n\n{{firma_rrhh}}" },
  { id: "anniversary", name: "Aniversario",                desc: "Aniversario laboral del colaborador.",     subject: "¡Feliz aniversario en {{empresa}}!", body: "Hola {{nombre}},\n\nHoy celebramos un año más de tu recorrido en {{empresa}}. Gracias por tu compromiso con el equipo de {{area}}.\n\n{{firma_rrhh}}" },
  { id: "first-month", name: "Primer mes",                 desc: "Feedback y check-in del primer mes.",      subject: "¿Cómo fue tu primer mes en {{empresa}}?", body: "Hola {{nombre}},\n\nSe cumplió tu primer mes en {{empresa}}. Nos encantaría conocer tu experiencia: {{enlace_encuesta}}\n\n{{firma_rrhh}}" },
  { id: "event",       name: "Aviso de evento",            desc: "Invitación a evento de la empresa.",       subject: "Te invitamos: {{nombre_evento}}", body: "Hola {{nombre}},\n\nTe invitamos a {{nombre_evento}} el {{fecha}} a las {{hora}} en {{ubicacion}}.\n\nSumate acá: {{enlace_evento}}\n\n{{firma_rrhh}}" },
  { id: "doc-reminder",name: "Recordatorio documentación", desc: "Recuerda cargar documentación pendiente.", subject: "Documentación pendiente", body: "Hola {{nombre}},\n\nAún tenemos pendientes algunos documentos para completar tu legajo en {{empresa}}. ¿Podrías cargarlos en los próximos días?\n\n{{firma_rrhh}}" },
  { id: "onb-confirm", name: "Confirmación onboarding",    desc: "Confirma el inicio del proceso de onboarding.", subject: "Confirmación de onboarding · {{empresa}}", body: "Hola {{nombre}},\n\nConfirmamos el inicio de tu proceso de onboarding en {{empresa}} el {{fecha}}.\n\n{{firma_rrhh}}" },
  { id: "survey-reminder", name: "Recordatorio encuesta",  desc: "Invita a responder una encuesta activa.",  subject: "Tu opinión importa", body: "Hola {{nombre}},\n\nTe recordamos que la encuesta de {{empresa}} sigue abierta. Podés responderla acá: {{enlace_encuesta}}\n\n{{firma_rrhh}}" },
  { id: "promo",       name: "Felicitación ascenso",       desc: "Anuncia un ascenso o promoción.",          subject: "¡Felicitaciones, {{nombre}}!", body: "Hola {{nombre}},\n\nQueremos felicitarte por tu nuevo rol como {{puesto}} en {{empresa}}. Éxitos en esta nueva etapa.\n\n{{firma_rrhh}}" },
  { id: "training",    name: "Capacitación obligatoria",   desc: "Aviso de capacitación mandatoria.",        subject: "Capacitación obligatoria: {{nombre_evento}}", body: "Hola {{nombre}},\n\nTe recordamos que la capacitación {{nombre_evento}} es obligatoria y se realizará el {{fecha}} a las {{hora}}.\n\n{{firma_rrhh}}" },
  { id: "perf-eval",   name: "Evaluación de desempeño",    desc: "Convocatoria a evaluación de desempeño.",  subject: "Evaluación de desempeño · {{empresa}}", body: "Hola {{nombre}},\n\nSe abrió el ciclo de evaluación de desempeño. Podés completarla hasta el {{fecha}}.\n\n{{firma_rrhh}}" },
  { id: "benefits",    name: "Comunicación de beneficios", desc: "Informa nuevos beneficios corporativos.",  subject: "Nuevos beneficios en {{empresa}}", body: "Hola {{nombre}},\n\nQueremos contarte sobre los nuevos beneficios disponibles para el equipo de {{area}} en {{empresa}}.\n\n{{firma_rrhh}}" },
];

function renderPreview(text: string) {
  return text.replace(/\{\{(\w+)\}\}/g, (_, k) => (SAMPLE as Record<string, string>)[k] ?? `{{${k}}}`);
}

function Templates() {
  const [items, setItems] = useState<Template[]>(DEFAULT_TEMPLATES);
  const [openId, setOpenId] = useState<string | null>(null);
  const [mode, setMode] = useState<"view" | "edit">("view");
  const [draft, setDraft] = useState<Template | null>(null);

  const openTemplate = (id: string, m: "view" | "edit") => {
    const t = items.find((x) => x.id === id);
    if (!t) return;
    setDraft({ ...t });
    setOpenId(id);
    setMode(m);
  };
  const closeModal = () => { setOpenId(null); setDraft(null); };

  const saveDraft = () => {
    if (!draft) return;
    setItems((prev) => prev.map((t) => (t.id === draft.id ? draft : t)));
    closeModal();
  };
  const duplicateDraft = () => {
    if (!draft) return;
    const copy: Template = { ...draft, id: `${draft.id}-copy-${Date.now()}`, name: `${draft.name} (copia)` };
    setItems((prev) => [copy, ...prev]);
    closeModal();
  };
  const createNew = () => {
    const t: Template = { id: `nueva-${Date.now()}`, name: "Nueva plantilla", desc: "Plantilla personalizada", subject: "Asunto de tu plantilla", body: "Hola {{nombre}},\n\nEscribí tu mensaje acá.\n\n{{firma_rrhh}}" };
    setItems((prev) => [t, ...prev]);
    setDraft(t); setOpenId(t.id); setMode("edit");
  };

  const previewSubject = useMemo(() => (draft ? renderPreview(draft.subject) : ""), [draft]);
  const previewBody = useMemo(() => (draft ? renderPreview(draft.body) : ""), [draft]);

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-4xl font-black uppercase tracking-tight">PLANTILLAS</h1>
        <p className="text-sm text-muted-foreground">Correos y comunicaciones listos para usar, con variables dinámicas.</p>
      </div>

      {/* Acción principal primero */}
      <button
        type="button"
        onClick={createNew}
        className="flex w-full items-center gap-4 rounded-2xl border-2 border-dashed border-primary/40 bg-primary/5 px-5 py-5 text-left transition-all hover:border-primary hover:bg-primary/10"
      >
        <span className="grid h-11 w-11 shrink-0 place-items-center rounded-xl bg-primary text-primary-foreground">
          <Plus className="h-5 w-5" />
        </span>
        <span>
          <span className="block text-base font-bold uppercase tracking-tight">+ Nueva plantilla</span>
          <span className="block text-xs text-muted-foreground">Creá una comunicación desde cero con variables dinámicas.</span>
        </span>
      </button>

      <Card className="p-4">
        <p className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">Variables disponibles</p>
        <div className="mt-2 flex flex-wrap gap-1.5">
          {VARIABLES.map((v) => (
            <code key={v} className="rounded-md bg-muted px-2 py-0.5 text-[11px]">{`{{${v}}}`}</code>
          ))}
        </div>
      </Card>

      {/* Listado horizontal (filas) */}
      <div className="space-y-2">
        {items.map((t) => (
          <Card key={t.id} className="flex flex-wrap items-center gap-4 p-4 transition-shadow hover:shadow-sm">
            <div className="grid h-11 w-11 shrink-0 place-items-center rounded-xl" style={{ background: "#ebdcf5", color: VIOLET }}>
              <Mail className="h-4 w-4" />
            </div>
            <div className="min-w-[12rem] flex-1">
              <div className="flex flex-wrap items-center gap-2">
                <p className="text-base font-semibold">{t.name}</p>
                <Badge variant="secondary" className="text-[10px]">Plantilla</Badge>
              </div>
              <p className="mt-0.5 text-xs text-muted-foreground">{t.desc}</p>
            </div>
            <div className="flex flex-wrap gap-1.5">
              <Button size="sm" variant="outline" className="gap-1.5" onClick={() => openTemplate(t.id, "view")}>
                <Eye className="h-3.5 w-3.5" /> Ver
              </Button>
              <Button size="sm" variant="outline" className="gap-1.5" onClick={() => openTemplate(t.id, "edit")}>
                <Pencil className="h-3.5 w-3.5" /> Editar
              </Button>
              <Button size="sm" className="gap-1.5" onClick={() => alert(`Se utilizará "${t.name}" para enviar un correo.`)}>
                <Rocket className="h-3.5 w-3.5" /> Utilizar
              </Button>
            </div>
          </Card>
        ))}
      </div>


      <Dialog open={openId !== null} onOpenChange={(v) => !v && closeModal()}>
        <DialogContent className="max-w-4xl">
          <DialogHeader>
            <DialogTitle className="uppercase tracking-tight flex items-center gap-2">
              <FileText className="h-5 w-5" /> {mode === "edit" ? "Editar plantilla" : "Ver plantilla"}
            </DialogTitle>
          </DialogHeader>
          {draft && (
            <div className="grid gap-4 lg:grid-cols-2">
              <div className="space-y-3">
                <div className="space-y-1.5">
                  <label className="text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">Nombre</label>
                  <Input value={draft.name} disabled={mode === "view"}
                    onChange={(e) => setDraft({ ...draft, name: e.target.value })} />
                </div>
                <div className="space-y-1.5">
                  <label className="text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">Asunto</label>
                  <Input value={draft.subject} disabled={mode === "view"}
                    onChange={(e) => setDraft({ ...draft, subject: e.target.value })} />
                </div>
                <div className="space-y-1.5">
                  <label className="text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">Cuerpo</label>
                  <Textarea rows={12} value={draft.body} disabled={mode === "view"}
                    onChange={(e) => setDraft({ ...draft, body: e.target.value })} />
                </div>
                <p className="text-[11px] text-muted-foreground">
                  Insertá variables entre llaves dobles, ej. <code>{"{{nombre}}"}</code>.
                </p>
              </div>

              <div className="rounded-xl border border-border bg-muted/20 p-4">
                <p className="text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">Vista previa (con datos de ejemplo)</p>
                <div className="mt-3 rounded-lg border border-border bg-background p-4 shadow-sm">
                  <p className="text-xs text-muted-foreground">Asunto</p>
                  <p className="font-semibold">{previewSubject}</p>
                  <div className="my-3 h-px bg-border" />
                  <pre className="whitespace-pre-wrap font-sans text-sm leading-relaxed">{previewBody}</pre>
                </div>
              </div>
            </div>
          )}
          <DialogFooter className="flex-wrap gap-2">
            <Button variant="ghost" onClick={closeModal} className="gap-1.5">
              <X className="h-4 w-4" /> Cancelar
            </Button>
            <Button variant="outline" onClick={duplicateDraft} className="gap-1.5">
              <Copy className="h-4 w-4" /> Generar copia
            </Button>
            {mode === "edit" && (
              <Button onClick={saveDraft} className="gap-1.5">
                <Save className="h-4 w-4" /> Guardar cambios
              </Button>
            )}
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
