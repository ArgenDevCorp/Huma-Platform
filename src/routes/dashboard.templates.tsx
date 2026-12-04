import { createFileRoute } from "@tanstack/react-router";
import { humaHead } from "@/lib/page-head";
import { PageTitle } from "@/components/page-title";
import { useEffect, useMemo, useState } from "react";
import { UseTemplateDialog } from "@/components/use-template-dialog";
import { Card } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogFooter,
  DialogDescription,
} from "@/components/ui/dialog";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import {
  Plus,
  Eye,
  Pencil,
  Rocket,
  Save,
  Copy,
  X,
  FileText,
  Mail,
  Trash2,
  Sparkles,
  History,
  LayoutTemplate,
  ChevronRight,
} from "lucide-react";
import { toast } from "sonner";
import { translate, useT } from "@/lib/i18n";

export const Route = createFileRoute("/dashboard/templates")({
  head: () => humaHead(translate("templates.head.title"), translate("templates.head.description")),
  component: Templates,
});

const VIOLET = "#3A1747";
const TEMPLATES_KEY = "huma-email-templates";

type Template = {
  id: string;
  name: string;
  desc: string;
  subject: string;
  body: string;
  kind: "original" | "copy" | "huma";
};

const VARIABLES = [
  "nombre",
  "apellido",
  "empresa",
  "puesto",
  "area",
  "fecha",
  "hora",
  "ubicacion",
  "nombre_evento",
  "enlace_encuesta",
  "enlace_evento",
  "logo_empresa",
  "firma_rrhh",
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
  {
    id: "doc-request",
    name: "MAIL DE DOCUMENTACIÓN",
    desc: "Pedido de documentación personal",
    subject: "Necesitamos tu documentación para completar tu legajo, {{nombre}}",
    body: "Hola {{nombre}},\n\nPara completar tu legajo en {{empresa}} necesitamos que nos envíes la siguiente documentación:\n\n- DNI (frente y dorso)\n- CUIL\n- Foto tipo carnet\n- Título / constancia de estudios (si aplica)\n- CBU para acreditación de haberes\n\nPodés cargar los archivos respondiendo este correo o a través del portal de {{empresa}}.\n\nAgradecemos que puedas enviarlos a la brevedad para no demorar el proceso.\n\nAnte cualquier duda, quedamos a disposición.\n\n{{firma_rrhh}}",
    kind: "original",
  },
  {
    id: "welcome",
    name: "Mail de bienvenida",
    desc: "Da la bienvenida a un nuevo colaborador.",
    subject: "¡Bienvenido/a a {{empresa}}, {{nombre}}!",
    body: "Hola {{nombre}},\n\nTe damos la bienvenida a {{empresa}}. Nos alegra que te sumes al equipo de {{area}} como {{puesto}}.\n\nTu primer día será el {{fecha}} a las {{hora}} en {{ubicacion}}.\n\n{{firma_rrhh}}",
    kind: "original",
  },
  {
    id: "offboarding",
    name: "Offboarding",
    desc: "Comunicación de baja de colaborador.",
    subject: "Despedida de {{nombre}} {{apellido}}",
    body: "Hola equipo,\n\nQueremos comunicarles que el {{fecha}} será el último día de {{nombre}} {{apellido}} en {{empresa}}.\n\nAgradecemos el compromiso y les deseamos lo mejor en esta nueva etapa.\n\n{{firma_rrhh}}",
    kind: "original",
  },
  {
    id: "birthday",
    name: "Cumpleaños",
    desc: "Saludo de cumpleaños automático.",
    subject: "¡Feliz cumple, {{nombre}}!",
    body: "Hola {{nombre}},\n\nTodo el equipo de {{empresa}} te desea un muy feliz cumpleaños. ¡Que tengas un gran día!\n\n{{firma_rrhh}}",
    kind: "original",
  },
  {
    id: "anniversary",
    name: "Aniversario",
    desc: "Aniversario laboral del colaborador.",
    subject: "¡Feliz aniversario en {{empresa}}!",
    body: "Hola {{nombre}},\n\nHoy celebramos un año más de tu recorrido en {{empresa}}. Gracias por tu compromiso con el equipo de {{area}}.\n\n{{firma_rrhh}}",
    kind: "original",
  },
  {
    id: "first-month",
    name: "Primer mes",
    desc: "Feedback y check-in del primer mes.",
    subject: "¿Cómo fue tu primer mes en {{empresa}}?",
    body: "Hola {{nombre}},\n\nSe cumplió tu primer mes en {{empresa}}. Nos encantaría conocer tu experiencia: {{enlace_encuesta}}\n\n{{firma_rrhh}}",
    kind: "original",
  },
  {
    id: "event",
    name: "Aviso de evento",
    desc: "Invitación a evento de la empresa.",
    subject: "Te invitamos: {{nombre_evento}}",
    body: "Hola {{nombre}},\n\nTe invitamos a {{nombre_evento}} el {{fecha}} a las {{hora}} en {{ubicacion}}.\n\nSumate acá: {{enlace_evento}}\n\n{{firma_rrhh}}",
    kind: "original",
  },
  {
    id: "doc-reminder",
    name: "Recordatorio documentación",
    desc: "Recuerda cargar documentación pendiente.",
    subject: "Documentación pendiente",
    body: "Hola {{nombre}},\n\nAún tenemos pendientes algunos documentos para completar tu legajo en {{empresa}}. ¿Podrías cargarlos en los próximos días?\n\n{{firma_rrhh}}",
    kind: "original",
  },
  {
    id: "onb-confirm",
    name: "Confirmación onboarding",
    desc: "Confirma el inicio del proceso de onboarding.",
    subject: "Confirmación de onboarding · {{empresa}}",
    body: "Hola {{nombre}},\n\nConfirmamos el inicio de tu proceso de onboarding en {{empresa}} el {{fecha}}.\n\n{{firma_rrhh}}",
    kind: "original",
  },
  {
    id: "survey-reminder",
    name: "Recordatorio encuesta",
    desc: "Invita a responder una encuesta activa.",
    subject: "Tu opinión importa",
    body: "Hola {{nombre}},\n\nTe recordamos que la encuesta de {{empresa}} sigue abierta. Podés responderla acá: {{enlace_encuesta}}\n\n{{firma_rrhh}}",
    kind: "original",
  },
  {
    id: "promo",
    name: "Felicitación ascenso",
    desc: "Anuncia un ascenso o promoción.",
    subject: "¡Felicitaciones, {{nombre}}!",
    body: "Hola {{nombre}},\n\nQueremos felicitarte por tu nuevo rol como {{puesto}} en {{empresa}}. Éxitos en esta nueva etapa.\n\n{{firma_rrhh}}",
    kind: "original",
  },
  {
    id: "training",
    name: "Capacitación obligatoria",
    desc: "Aviso de capacitación mandatoria.",
    subject: "Capacitación obligatoria: {{nombre_evento}}",
    body: "Hola {{nombre}},\n\nTe recordamos que la capacitación {{nombre_evento}} es obligatoria y se realizará el {{fecha}} a las {{hora}}.\n\n{{firma_rrhh}}",
    kind: "original",
  },
  {
    id: "perf-eval",
    name: "Evaluación de desempeño",
    desc: "Convocatoria a evaluación de desempeño.",
    subject: "Evaluación de desempeño · {{empresa}}",
    body: "Hola {{nombre}},\n\nSe abrió el ciclo de evaluación de desempeño. Podés completarla hasta el {{fecha}}.\n\n{{firma_rrhh}}",
    kind: "original",
  },
  {
    id: "benefits",
    name: "Comunicación de beneficios",
    desc: "Informa nuevos beneficios corporativos.",
    subject: "Nuevos beneficios en {{empresa}}",
    body: "Hola {{nombre}},\n\nQueremos contarte sobre los nuevos beneficios disponibles para el equipo de {{area}} en {{empresa}}.\n\n{{firma_rrhh}}",
    kind: "original",
  },
];

const HUMA_MODELS: Template[] = [
  {
    id: "huma-onboarding-full",
    name: "Onboarding completo HUMA",
    desc: "Modelo de HUMA para dar la bienvenida con checklist inicial.",
    subject: "¡Bienvenido/a a {{empresa}}, {{nombre}}! 🎉",
    body: "Hola {{nombre}},\n\n¡Bienvenido/a a {{empresa}}! Este es tu recorrido de onboarding sugerido por HUMA.\n\n1. Completá tus datos personales\n2. Subí tu documentación\n3. Conocé a tu equipo de {{area}}\n\n{{firma_rrhh}}",
    kind: "huma",
  },
  {
    id: "huma-doc-request",
    name: "Solicitud de documentación HUMA",
    desc: "Modelo estándar de HUMA para pedir documentación.",
    subject: "Documentación necesaria para tu legajo",
    body: "Hola {{nombre}},\n\nDesde {{empresa}} te solicitamos que completes la carga de tu documentación personal para avanzar con tu legajo.\n\nGracias por tu colaboración.\n\n{{firma_rrhh}}",
    kind: "huma",
  },
  {
    id: "huma-exit",
    name: "Encuesta de salida HUMA",
    desc: "Modelo de HUMA para procesos de offboarding.",
    subject: "Tu opinión nos ayuda a mejorar",
    body: "Hola {{nombre}},\n\nAntes de tu salida de {{empresa}}, nos gustaría conocer tu experiencia: {{enlace_encuesta}}\n\nGracias por tu tiempo.\n\n{{firma_rrhh}}",
    kind: "huma",
  },
];

function renderPreview(text: string) {
  return text.replace(
    /\{\{(\w+)\}\}/g,
    (_, k) => (SAMPLE as Record<string, string>)[k] ?? `{{${k}}}`,
  );
}

type NewTemplateStep = "menu" | "from-existing" | "from-huma";

function Templates() {
  const { t: tr } = useT();
  const [items, setItems] = useState<Template[]>(DEFAULT_TEMPLATES);
  const [using, setUsing] = useState<Template | null>(null);
  // Templates (edited, copied or new) are stored locally.
  const [loaded, setLoaded] = useState(false);
  useEffect(() => {
    try {
      const raw = localStorage.getItem(TEMPLATES_KEY);
      if (raw) setItems(JSON.parse(raw) as Template[]);
    } catch {
      /* unreadable data: the sample ones are used */
    }
    setLoaded(true);
  }, []);
  useEffect(() => {
    if (!loaded) return;
    try {
      localStorage.setItem(TEMPLATES_KEY, JSON.stringify(items));
    } catch {
      /* storage unavailable */
    }
  }, [items, loaded]);
  const [openId, setOpenId] = useState<string | null>(null);
  const [mode, setMode] = useState<"view" | "edit">("view");
  const [draft, setDraft] = useState<Template | null>(null);

  const [newOpen, setNewOpen] = useState(false);
  const [newStep, setNewStep] = useState<NewTemplateStep>("menu");

  const [deleteId, setDeleteId] = useState<string | null>(null);

  const openTemplate = (id: string, m: "view" | "edit") => {
    const t = items.find((x) => x.id === id);
    if (!t) return;
    setDraft({ ...t });
    setOpenId(id);
    setMode(m);
  };
  const closeModal = () => {
    setOpenId(null);
    setDraft(null);
  };

  const saveDraft = () => {
    if (!draft) return;
    setItems((prev) => prev.map((t) => (t.id === draft.id ? draft : t)));
    toast.success(tr("templates.toast.saved"));
    closeModal();
  };
  const duplicateDraft = () => {
    if (!draft) return;
    const copy: Template = {
      ...draft,
      id: `${draft.id}-copy-${Date.now()}`,
      name: tr("templates.copyOf", { name: draft.name }),
      kind: "copy",
    };
    setItems((prev) => [copy, ...prev]);
    toast.success(tr("templates.toast.copied"));
    closeModal();
  };

  const openNewMenu = () => {
    setNewStep("menu");
    setNewOpen(true);
  };
  const closeNewMenu = () => {
    setNewOpen(false);
    setNewStep("menu");
  };

  const createFromScratch = () => {
    const t: Template = {
      id: `nueva-${Date.now()}`,
      name: tr("templates.newDefaults.name"),
      desc: tr("templates.newDefaults.desc"),
      subject: tr("templates.newDefaults.subject"),
      body: tr("templates.newDefaults.body"),
      kind: "original",
    };
    setItems((prev) => [t, ...prev]);
    closeNewMenu();
    setDraft(t);
    setOpenId(t.id);
    setMode("edit");
  };

  const createFromExisting = (id: string) => {
    const source = items.find((x) => x.id === id);
    if (!source) return;
    const copy: Template = {
      ...source,
      id: `${source.id}-copy-${Date.now()}`,
      name: tr("templates.copyOf", { name: source.name }),
      kind: "copy",
    };
    setItems((prev) => [copy, ...prev]);
    closeNewMenu();
    setDraft(copy);
    setOpenId(copy.id);
    setMode("edit");
    toast.success(tr("templates.toast.duplicated"));
  };

  const createFromHuma = (id: string) => {
    const source = HUMA_MODELS.find((x) => x.id === id);
    if (!source) return;
    const copy: Template = {
      ...source,
      id: `${source.id}-use-${Date.now()}`,
      name: tr("templates.copyOf", { name: source.name }),
      kind: "copy",
    };
    setItems((prev) => [copy, ...prev]);
    closeNewMenu();
    setDraft(copy);
    setOpenId(copy.id);
    setMode("edit");
    toast.success(tr("templates.toast.humaAdded"));
  };

  const confirmDelete = () => {
    if (!deleteId) return;
    setItems((prev) => prev.filter((t) => t.id !== deleteId));
    toast.success(tr("templates.toast.deleted"));
    setDeleteId(null);
  };

  const previewSubject = useMemo(() => (draft ? renderPreview(draft.subject) : ""), [draft]);
  const previewBody = useMemo(() => (draft ? renderPreview(draft.body) : ""), [draft]);

  return (
    <div className="space-y-6">
      <div>
        <PageTitle>{tr("templates.title")}</PageTitle>
        <p className="text-sm text-muted-foreground">{tr("templates.subtitle")}</p>
      </div>

      {/* Main action first */}
      <button
        type="button"
        onClick={openNewMenu}
        className="flex w-full items-center gap-4 rounded-2xl border-2 border-dashed border-primary/40 bg-primary/5 px-5 py-5 text-left transition-all hover:border-primary hover:bg-primary/10"
      >
        <span className="grid h-11 w-11 shrink-0 place-items-center rounded-xl bg-primary text-primary-foreground">
          <Plus className="h-5 w-5" />
        </span>
        <span>
          <span className="block text-base font-bold uppercase tracking-tight">
            {tr("templates.newTemplateCta")}
          </span>
          <span className="block text-xs text-muted-foreground">
            {tr("templates.newTemplateCtaHint")}
          </span>
        </span>
      </button>

      <Card className="p-4">
        <p className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">
          {tr("templates.availableVariables")}
        </p>
        <div className="mt-2 flex flex-wrap gap-1.5">
          {VARIABLES.map((v) => (
            <code
              key={v}
              className="rounded-md bg-muted px-2 py-0.5 text-[11px]"
            >{`{{${v}}}`}</code>
          ))}
        </div>
      </Card>

      {/* Horizontal list (rows) */}
      <div className="space-y-2">
        {items.map((t) => (
          <Card
            key={t.id}
            className="flex flex-wrap items-center gap-4 p-4 transition-shadow hover:shadow-sm"
          >
            <div
              className="grid h-11 w-11 shrink-0 place-items-center rounded-xl"
              style={{ background: "#A9C9EE", color: VIOLET }}
            >
              <Mail className="h-4 w-4" />
            </div>
            <div className="min-w-[12rem] flex-1">
              <div className="flex flex-wrap items-center gap-2">
                <p className="text-base font-semibold">{t.name}</p>
                {t.kind === "copy" ? (
                  <Badge variant="secondary" className="text-[10px]">
                    {tr("templates.badgeCopy")}
                  </Badge>
                ) : (
                  <Badge variant="outline" className="text-[10px] border-primary/40 text-primary">
                    {tr("templates.badgeMain")}
                  </Badge>
                )}
              </div>
              <p className="mt-0.5 text-xs text-muted-foreground">{t.desc}</p>
            </div>
            <div className="flex flex-wrap gap-1.5">
              <Button
                size="sm"
                variant="outline"
                className="gap-1.5"
                onClick={() => openTemplate(t.id, "view")}
              >
                <Eye className="h-3.5 w-3.5" /> {tr("templates.actions.view")}
              </Button>
              <Button
                size="sm"
                variant="outline"
                className="gap-1.5"
                onClick={() => openTemplate(t.id, "edit")}
              >
                <Pencil className="h-3.5 w-3.5" /> {tr("templates.actions.edit")}
              </Button>
              <Button size="sm" className="gap-1.5" onClick={() => setUsing(t)}>
                <Rocket className="h-3.5 w-3.5" /> {tr("templates.actions.use")}
              </Button>
              <Button
                size="sm"
                variant="outline"
                className="gap-1.5 text-destructive hover:text-destructive"
                onClick={() => setDeleteId(t.id)}
              >
                <Trash2 className="h-3.5 w-3.5" /> {tr("templates.actions.delete")}
              </Button>
            </div>
          </Card>
        ))}
      </div>

      {/* Modal: view/edit template */}
      <Dialog open={openId !== null} onOpenChange={(v) => !v && closeModal()}>
        <DialogContent className="max-w-4xl">
          <DialogHeader>
            <DialogTitle className="uppercase tracking-tight flex items-center gap-2">
              <FileText className="h-5 w-5" />{" "}
              {mode === "edit"
                ? tr("templates.editor.editTitle")
                : tr("templates.editor.viewTitle")}
            </DialogTitle>
          </DialogHeader>
          {draft && (
            <div className="grid gap-4 lg:grid-cols-2">
              <div className="space-y-3">
                <div className="space-y-1.5">
                  <label className="text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">
                    {tr("templates.editor.name")}
                  </label>
                  <Input
                    value={draft.name}
                    disabled={mode === "view"}
                    onChange={(e) => setDraft({ ...draft, name: e.target.value })}
                  />
                </div>
                <div className="space-y-1.5">
                  <label className="text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">
                    {tr("templates.editor.subject")}
                  </label>
                  <Input
                    value={draft.subject}
                    disabled={mode === "view"}
                    onChange={(e) => setDraft({ ...draft, subject: e.target.value })}
                  />
                </div>
                <div className="space-y-1.5">
                  <label className="text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">
                    {tr("templates.editor.body")}
                  </label>
                  <Textarea
                    rows={12}
                    value={draft.body}
                    disabled={mode === "view"}
                    onChange={(e) => setDraft({ ...draft, body: e.target.value })}
                  />
                </div>
                <p className="text-[11px] text-muted-foreground">
                  {tr("templates.editor.variablesHint")} <code>{"{{nombre}}"}</code>.
                </p>
              </div>

              <div className="rounded-xl border border-border bg-muted/20 p-4">
                <p className="text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">
                  {tr("templates.editor.preview")}
                </p>
                <div className="mt-3 rounded-lg border border-border bg-background p-4 shadow-sm">
                  <p className="text-xs text-muted-foreground">{tr("templates.editor.subject")}</p>
                  <p className="font-semibold">{previewSubject}</p>
                  <div className="my-3 h-px bg-border" />
                  <pre className="whitespace-pre-wrap font-sans text-sm leading-relaxed">
                    {previewBody}
                  </pre>
                </div>
              </div>
            </div>
          )}
          <DialogFooter className="flex-wrap gap-2">
            <Button variant="ghost" onClick={closeModal} className="gap-1.5">
              <X className="h-4 w-4" /> {tr("templates.actions.cancel")}
            </Button>
            <Button variant="outline" onClick={duplicateDraft} className="gap-1.5">
              <Copy className="h-4 w-4" /> {tr("templates.actions.duplicate")}
            </Button>
            {mode === "edit" && (
              <Button onClick={saveDraft} className="gap-1.5">
                <Save className="h-4 w-4" /> {tr("templates.actions.saveChanges")}
              </Button>
            )}
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Modal: new template (3 options) */}
      <Dialog open={newOpen} onOpenChange={(v) => !v && closeNewMenu()}>
        <DialogContent className="max-w-lg">
          <DialogHeader>
            <DialogTitle className="uppercase tracking-tight">
              {tr("templates.newMenu.title")}
            </DialogTitle>
            <DialogDescription>{tr("templates.newMenu.description")}</DialogDescription>
          </DialogHeader>

          {newStep === "menu" && (
            <div className="space-y-2">
              <button
                type="button"
                onClick={createFromScratch}
                className="flex w-full items-center gap-3 rounded-xl border border-border p-4 text-left transition-colors hover:border-primary hover:bg-primary/5"
              >
                <span className="grid h-10 w-10 shrink-0 place-items-center rounded-lg bg-primary/10 text-primary">
                  <Sparkles className="h-4.5 w-4.5" />
                </span>
                <span className="flex-1">
                  <span className="block text-sm font-semibold">
                    {tr("templates.newMenu.scratchTitle")}
                  </span>
                  <span className="block text-xs text-muted-foreground">
                    {tr("templates.newMenu.scratchHint")}
                  </span>
                </span>
                <ChevronRight className="h-4 w-4 text-muted-foreground" />
              </button>

              <button
                type="button"
                onClick={() => setNewStep("from-existing")}
                className="flex w-full items-center gap-3 rounded-xl border border-border p-4 text-left transition-colors hover:border-primary hover:bg-primary/5"
              >
                <span className="grid h-10 w-10 shrink-0 place-items-center rounded-lg bg-primary/10 text-primary">
                  <History className="h-4.5 w-4.5" />
                </span>
                <span className="flex-1">
                  <span className="block text-sm font-semibold">
                    {tr("templates.newMenu.existingTitle")}
                  </span>
                  <span className="block text-xs text-muted-foreground">
                    {tr("templates.newMenu.existingHint")}
                  </span>
                </span>
                <ChevronRight className="h-4 w-4 text-muted-foreground" />
              </button>

              <button
                type="button"
                onClick={() => setNewStep("from-huma")}
                className="flex w-full items-center gap-3 rounded-xl border border-border p-4 text-left transition-colors hover:border-primary hover:bg-primary/5"
              >
                <span className="grid h-10 w-10 shrink-0 place-items-center rounded-lg bg-primary/10 text-primary">
                  <LayoutTemplate className="h-4.5 w-4.5" />
                </span>
                <span className="flex-1">
                  <span className="block text-sm font-semibold">
                    {tr("templates.newMenu.humaTitle")}
                  </span>
                  <span className="block text-xs text-muted-foreground">
                    {tr("templates.newMenu.humaHint")}
                  </span>
                </span>
                <ChevronRight className="h-4 w-4 text-muted-foreground" />
              </button>
            </div>
          )}

          {newStep === "from-existing" && (
            <div className="space-y-2">
              <div className="max-h-80 space-y-1.5 overflow-y-auto pr-1">
                {items.map((t) => (
                  <button
                    key={t.id}
                    type="button"
                    onClick={() => createFromExisting(t.id)}
                    className="flex w-full items-center gap-3 rounded-lg border border-border p-3 text-left transition-colors hover:border-primary hover:bg-primary/5"
                  >
                    <Mail className="h-4 w-4 shrink-0 text-primary" />
                    <span className="min-w-0 flex-1">
                      <span className="block truncate text-sm font-medium">{t.name}</span>
                      <span className="block truncate text-xs text-muted-foreground">{t.desc}</span>
                    </span>
                  </button>
                ))}
              </div>
              <Button variant="ghost" size="sm" onClick={() => setNewStep("menu")}>
                {tr("templates.actions.back")}
              </Button>
            </div>
          )}

          {newStep === "from-huma" && (
            <div className="space-y-2">
              <div className="max-h-80 space-y-1.5 overflow-y-auto pr-1">
                {HUMA_MODELS.map((t) => (
                  <button
                    key={t.id}
                    type="button"
                    onClick={() => createFromHuma(t.id)}
                    className="flex w-full items-center gap-3 rounded-lg border border-border p-3 text-left transition-colors hover:border-primary hover:bg-primary/5"
                  >
                    <LayoutTemplate className="h-4 w-4 shrink-0 text-primary" />
                    <span className="min-w-0 flex-1">
                      <span className="block truncate text-sm font-medium">{t.name}</span>
                      <span className="block truncate text-xs text-muted-foreground">{t.desc}</span>
                    </span>
                  </button>
                ))}
              </div>
              <Button variant="ghost" size="sm" onClick={() => setNewStep("menu")}>
                {tr("templates.actions.back")}
              </Button>
            </div>
          )}
        </DialogContent>
      </Dialog>

      {/* Delete confirmation */}
      <UseTemplateDialog template={using} onClose={() => setUsing(null)} />

      <AlertDialog open={deleteId !== null} onOpenChange={(v) => !v && setDeleteId(null)}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>{tr("templates.deleteDialog.title")}</AlertDialogTitle>
            <AlertDialogDescription>
              {tr("templates.deleteDialog.description")}
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>{tr("templates.actions.cancel")}</AlertDialogCancel>
            <AlertDialogAction
              onClick={confirmDelete}
              className="bg-destructive text-destructive-foreground hover:bg-destructive/90"
            >
              {tr("templates.deleteDialog.confirm")}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  );
}
