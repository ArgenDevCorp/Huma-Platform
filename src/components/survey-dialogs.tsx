import { useEffect, useState } from "react";
import { Plus, Trash2 } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Badge } from "@/components/ui/badge";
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
import {
  QUESTION_TYPES,
  type Question,
  type QuestionType,
  type SurveyCategory,
  type SurveyTemplate,
} from "@/lib/survey-model";

/** Ver (solo lectura), editar o crear una plantilla de encuesta. */
export function SurveyTemplateDialog({
  mode,
  template,
  categoryId,
  categories,
  onClose,
  onSave,
}: {
  mode: "view" | "edit" | "create" | null;
  template?: SurveyTemplate;
  categoryId?: string;
  categories: SurveyCategory[];
  onClose: () => void;
  onSave: (categoryId: string, t: SurveyTemplate) => void;
}) {
  const [name, setName] = useState("");
  const [desc, setDesc] = useState("");
  const [cat, setCat] = useState("");
  const [questions, setQuestions] = useState<Question[]>([]);

  useEffect(() => {
    if (!mode) return;
    setName(template?.name ?? "");
    setDesc(template?.desc ?? "");
    setCat(categoryId ?? categories[0]?.id ?? "");
    setQuestions(
      template?.questions.map((q) => ({ ...q })) ?? [
        { id: `q-${Date.now()}`, text: "", type: "escala" },
      ],
    );
  }, [mode, template, categoryId, categories]);

  const readOnly = mode === "view";
  const setQ = (i: number, patch: Partial<Question>) =>
    setQuestions((qs) => qs.map((q, j) => (j === i ? { ...q, ...patch } : q)));

  const save = () => {
    const clean = questions
      .filter((q) => q.text.trim())
      .map((q) => ({ ...q, text: q.text.trim() }));
    if (!name.trim()) {
      toast.error("Poné un nombre a la encuesta.");
      return;
    }
    if (!clean.length) {
      toast.error("Agregá al menos una pregunta.");
      return;
    }
    onSave(cat, {
      id: template?.id ?? `custom-${Date.now()}`,
      name: name.trim(),
      desc: desc.trim(),
      questions: clean,
      custom: template?.custom ?? mode === "create",
    });
  };

  return (
    <Dialog open={!!mode} onOpenChange={(v) => !v && onClose()}>
      <DialogContent className="max-h-[90vh] max-w-2xl overflow-y-auto">
        <DialogHeader>
          <DialogTitle>
            {mode === "create"
              ? "Crear nueva encuesta"
              : mode === "edit"
                ? `Editar · ${template?.name}`
                : template?.name}
          </DialogTitle>
          <DialogDescription>
            {readOnly
              ? `${template?.desc} · ${template?.questions.length} preguntas`
              : "Definí el nombre y las preguntas. Se guarda como plantilla para usarla cuando quieras."}
          </DialogDescription>
        </DialogHeader>

        {readOnly ? (
          <ol className="space-y-2">
            {template?.questions.map((q, i) => (
              <li
                key={q.id}
                className="flex items-start justify-between gap-3 rounded-xl border border-border p-3"
              >
                <span className="text-sm">
                  <span className="mr-2 font-semibold">{i + 1}.</span>
                  {q.text}
                </span>
                <span className="flex shrink-0 flex-wrap justify-end gap-1">
                  {q.dimension && <Badge variant="outline">{q.dimension}</Badge>}
                  <Badge variant="secondary">{QUESTION_TYPES[q.type]}</Badge>
                </span>
              </li>
            ))}
          </ol>
        ) : (
          <div className="space-y-4">
            <div className="grid gap-3 sm:grid-cols-2">
              <div>
                <Label htmlFor="sv-name">Nombre</Label>
                <Input
                  id="sv-name"
                  className="mt-1"
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  placeholder="Ej. Pulso Q4"
                />
              </div>
              <div>
                <Label htmlFor="sv-cat">Categoría</Label>
                <Select value={cat} onValueChange={setCat}>
                  <SelectTrigger id="sv-cat" className="mt-1">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    {categories.map((c) => (
                      <SelectItem key={c.id} value={c.id}>
                        {c.label}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
            </div>
            <div>
              <Label htmlFor="sv-desc">Descripción</Label>
              <Input
                id="sv-desc"
                className="mt-1"
                value={desc}
                onChange={(e) => setDesc(e.target.value)}
                placeholder="Ej. Pulso trimestral · Octubre–Diciembre"
              />
            </div>
            <div className="space-y-2">
              <Label>Preguntas</Label>
              {questions.map((q, i) => (
                <div key={q.id} className="flex flex-wrap items-center gap-2">
                  <span className="w-5 text-sm font-semibold">{i + 1}.</span>
                  <Input
                    className="min-w-48 flex-1"
                    value={q.text}
                    onChange={(e) => setQ(i, { text: e.target.value })}
                    placeholder="Escribí la pregunta"
                    aria-label={`Pregunta ${i + 1}`}
                  />
                  <Select
                    value={q.type}
                    onValueChange={(v) => setQ(i, { type: v as QuestionType })}
                  >
                    <SelectTrigger className="w-40" aria-label={`Tipo de la pregunta ${i + 1}`}>
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      {Object.entries(QUESTION_TYPES).map(([k, l]) => (
                        <SelectItem key={k} value={k}>
                          {l}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                  {/* El tema agrupa preguntas en los resultados (por ejemplo, Liderazgo). */}
                  {q.type !== "texto" && (
                    <Input
                      className="w-32"
                      value={q.dimension ?? ""}
                      onChange={(e) => setQ(i, { dimension: e.target.value || undefined })}
                      placeholder="Tema"
                      aria-label={`Tema de la pregunta ${i + 1}`}
                    />
                  )}
                  <Button
                    type="button"
                    variant="ghost"
                    size="icon"
                    aria-label={`Quitar pregunta ${i + 1}`}
                    disabled={questions.length === 1}
                    onClick={() => setQuestions((qs) => qs.filter((_, j) => j !== i))}
                  >
                    <Trash2 className="h-4 w-4" />
                  </Button>
                </div>
              ))}
              <Button
                type="button"
                variant="outline"
                size="sm"
                className="gap-1.5"
                onClick={() =>
                  setQuestions((qs) => [...qs, { id: `q-${Date.now()}`, text: "", type: "escala" }])
                }
              >
                <Plus className="h-3.5 w-3.5" /> Agregar pregunta
              </Button>
            </div>
          </div>
        )}

        <DialogFooter>
          <Button variant="outline" onClick={onClose}>
            {readOnly ? "Cerrar" : "Cancelar"}
          </Button>
          {!readOnly && (
            <Button onClick={save}>
              {mode === "create" ? "Crear encuesta" : "Guardar cambios"}
            </Button>
          )}
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

/** Lanzar una plantilla: a quién va y hasta cuándo se puede responder. */
export function LaunchSurveyDialog({
  template,
  areas,
  countFor,
  onClose,
  onLaunch,
}: {
  template: SurveyTemplate | null;
  areas: string[];
  countFor: (area: string) => number;
  onClose: () => void;
  onLaunch: (area: string, closesAt: string, name: string) => void;
}) {
  const inTwoWeeks = () => new Date(Date.now() + 14 * 86400000).toLocaleDateString("sv-SE");
  const [area, setArea] = useState("Toda la empresa");
  const [closesAt, setClosesAt] = useState(inTwoWeeks());
  const [name, setName] = useState("");
  useEffect(() => {
    if (!template) return;
    setArea("Toda la empresa");
    setClosesAt(inTwoWeeks());
    setName(`${template.name} ${new Date().getFullYear()}`);
  }, [template]);
  const today = new Date().toLocaleDateString("sv-SE");
  const n = countFor(area);
  return (
    <Dialog open={!!template} onOpenChange={(v) => !v && onClose()}>
      <DialogContent className="max-w-md">
        <DialogHeader>
          <DialogTitle>Lanzar encuesta</DialogTitle>
          <DialogDescription>
            {template?.name} · {template?.questions.length} preguntas
          </DialogDescription>
        </DialogHeader>
        <form
          className="space-y-4"
          onSubmit={(e) => {
            e.preventDefault();
            if (!name.trim()) {
              toast.error("Poné un nombre a la encuesta.");
              return;
            }
            if (closesAt <= today) {
              toast.error("La fecha de cierre tiene que ser posterior a hoy.");
              return;
            }
            onLaunch(area, closesAt, name.trim());
          }}
        >
          <div>
            <Label htmlFor="ls-name">Nombre de esta edición</Label>
            <Input
              id="ls-name"
              className="mt-1"
              value={name}
              onChange={(e) => setName(e.target.value)}
            />
          </div>
          <div>
            <Label htmlFor="ls-area">Destinatarios</Label>
            <Select value={area} onValueChange={setArea}>
              <SelectTrigger id="ls-area" className="mt-1">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="Toda la empresa">Toda la empresa</SelectItem>
                {areas.map((a) => (
                  <SelectItem key={a} value={a}>
                    {a}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
            <p className="mt-1 text-xs text-muted-foreground">
              {n} {n === 1 ? "persona la recibirá" : "personas la recibirán"}.
            </p>
          </div>
          <div>
            <Label htmlFor="ls-close">Fecha de cierre</Label>
            <Input
              id="ls-close"
              className="mt-1"
              type="date"
              min={today}
              value={closesAt}
              onChange={(e) => setClosesAt(e.target.value)}
            />
          </div>
          <DialogFooter>
            <Button type="button" variant="outline" onClick={onClose}>
              Cancelar
            </Button>
            <Button type="submit" disabled={n === 0}>
              Lanzar encuesta
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
