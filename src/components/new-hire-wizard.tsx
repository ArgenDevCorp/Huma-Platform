// Formulario de alta compartido: Nómina ("Agregar nuevo colaborador") y
// Legajos ("Crear nuevo legajo") abren exactamente este wizard.
import { useMemo, useState } from "react";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogFooter, DialogDescription } from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Badge } from "@/components/ui/badge";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Switch } from "@/components/ui/switch";
import { UploadCloud, X, Plus, Pencil } from "lucide-react";
import { employees, upcomingHires } from "@/lib/sample-data";
import { DOC_CATEGORIES } from "@/lib/doc-categories";
import { addLegajoDoc } from "@/lib/legajo-store";
import { peopleStore, usePeopleStore, type AddedPerson } from "@/lib/people-store";
import { toast } from "sonner";
import { useNavigate } from "@tanstack/react-router";
import { cn } from "@/lib/utils";

const STEPS = ["Datos laborales", "Datos personales", "Contacto de emergencia", "Documentación", "Revisión"] as const;

const MODALIDADES = ["Presencial", "Híbrido", "Remoto"];
const CONTRATOS = ["Relación de dependencia", "Monotributo – Contractor", "Plazo fijo", "Pasantía", "Otro"];
const JORNADAS = ["Full time", "Part time"];
const DOC_TYPES = ["DNI", "Pasaporte", "Otro"];
const PAISES = ["Argentina", "Chile", "México", "Colombia", "Perú", "Ecuador", "Uruguay", "España", "Portugal", "Brasil", "Otro"];
const GENEROS = ["Femenino", "Masculino", "No binario", "Prefiero no decirlo", "Otro"];
const PARENTESCOS = ["Madre", "Padre", "Pareja", "Hermano/a", "Hijo/a", "Amigo/a", "Otro"];
const IDIOMAS = ["Español", "Inglés", "Portugués", "Francés", "Alemán", "Italiano"];
const PHONE_CODES = ["+54", "+56", "+52", "+57", "+51", "+593", "+598", "+34", "+351", "+55"];

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

type Emergency = { name: string; relation: string; phone: string };
type DocFile = { name: string; category: string };

export type Draft = AddedPerson;

type Form = {
  role: string; dept: string; lead: string; modality: string; joined: string;
  contractType: string; jornada: string; email: string;
  firstName: string; lastName: string; docType: string; docNumber: string; cuil: string;
  birthday: string; nationality: string; country: string; gender: string; genderOther: string;
  phoneCode: string; phone: string; personalEmail: string;
  hasChildren: boolean; childrenCount: string;
  nativeLanguage: string; secondaryLanguages: string[];
  hasUniversity: boolean; career: string;
  selfComplete: boolean;
  emergency: Emergency[];
  docs: DocFile[];
  startOnboarding: boolean;
};

const emptyForm = (today: string): Form => ({
  role: "", dept: "", lead: "", modality: "", joined: today,
  contractType: "", jornada: "Full time", email: "",
  firstName: "", lastName: "", docType: "DNI", docNumber: "", cuil: "",
  birthday: "", nationality: "", country: "", gender: "", genderOther: "",
  phoneCode: "+54", phone: "", personalEmail: "",
  hasChildren: false, childrenCount: "",
  nativeLanguage: "Español", secondaryLanguages: [],
  hasUniversity: false, career: "",
  selfComplete: false,
  emergency: [],
  docs: [],
  startOnboarding: false,
});

function Field({ label, required, error, children }: { label: string; required?: boolean; error?: string; children: React.ReactNode }) {
  return (
    <div className="space-y-1.5">
      <span className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">
        {label} {required && <span className="text-rose-600">*</span>}
      </span>
      {children}
      {error && <p className="text-xs text-rose-600">{error}</p>}
    </div>
  );
}

export function NewHireWizard({
  open, onOpenChange, draft,
}: {
  open: boolean;
  onOpenChange: (v: boolean) => void;
  draft?: AddedPerson | null;
}) {
  const today = new Date().toISOString().slice(0, 10);
  const store = usePeopleStore();
  const navigate = useNavigate();
  const [step, setStep] = useState(1);
  const [form, setForm] = useState<Form>(() => (draft ? formFromDraft(draft) : emptyForm(today)));
  const [touched, setTouched] = useState<Record<string, boolean>>({});
  const [discardOpen, setDiscardOpen] = useState(false);
  const [newRole, setNewRole] = useState("");
  const [addingRole, setAddingRole] = useState(false);
  const [extraRoles, setExtraRoles] = useState<string[]>([]);

  const legajo = draft?.id ?? peopleStore.nextLegajo();

  const roles = useMemo(
    () => Array.from(new Set([...employees.map((e) => e.role), ...upcomingHires.map((e) => e.role), ...extraRoles])).sort(),
    [extraRoles],
  );
  const areas = useMemo(() => Array.from(new Set(employees.map((e) => e.dept))).sort(), []);
  const leads = useMemo(() => employees.filter((e) => e.status === "Activo").map((e) => e.name).sort(), []);

  const set = <K extends keyof Form>(k: K, v: Form[K]) => setForm((f) => ({ ...f, [k]: v }));
  const touch = (k: string) => setTouched((t) => ({ ...t, [k]: true }));

  const suggestedEmail = form.firstName && form.lastName
    ? `${form.firstName}.${form.lastName}@huma.app`.toLowerCase().replace(/\s+/g, "")
    : "";

  const existingDocs = useMemo(() => new Set(employees.map((e) => e.email.toLowerCase())), []);
  const existingDocNumbers = useMemo(() => new Set(store.addedPeople.map((p) => p.docNumber).filter(Boolean)), [store.addedPeople]);

  // ---- validaciones por campo ----
  const errors: Record<string, string> = {};
  const corpEmail = form.email || suggestedEmail;
  if (form.email && !EMAIL_RE.test(form.email)) errors.email = "Formato de mail inválido";
  else if (corpEmail && existingDocs.has(corpEmail.toLowerCase())) errors.email = "Ya existe un colaborador con este mail corporativo";
  if (form.docNumber && existingDocNumbers.has(form.docNumber)) errors.docNumber = "Ya existe un colaborador con este documento";
  if (form.personalEmail && !EMAIL_RE.test(form.personalEmail)) errors.personalEmail = "Formato de mail inválido";
  if (form.birthday && form.joined) {
    const age = (new Date(form.joined).getTime() - new Date(form.birthday).getTime()) / (365.25 * 24 * 3600 * 1000);
    if (age < 16) errors.birthday = "Debe tener 16 años o más a la fecha de ingreso";
  }

  const err = (k: string) => (touched[k] ? errors[k] : undefined);

  // ---- obligatorios por paso ----
  const step1Ok = !!(form.role && form.dept && form.lead && form.modality && form.joined && form.contractType) && !errors.email;
  const step2Ok = form.selfComplete
    ? !!(form.firstName && form.lastName && form.personalEmail) && !errors.personalEmail
    : !!(form.firstName && form.lastName && form.docNumber && form.birthday && form.nationality && form.country && form.personalEmail)
      && !errors.docNumber && !errors.birthday && !errors.personalEmail;
  const canNext = step === 1 ? step1Ok : step === 2 ? step2Ok : true;

  const hasData = JSON.stringify(form) !== JSON.stringify(emptyForm(today));

  const reset = () => { setStep(1); setForm(draft ? formFromDraft(draft) : emptyForm(today)); setTouched({}); };

  const requestClose = (v: boolean) => {
    if (!v && hasData) { setDiscardOpen(true); return; }
    if (!v) reset();
    onOpenChange(v);
  };

  const toPerson = (isDraft: boolean): AddedPerson => ({
    id: legajo,
    name: `${form.firstName} ${form.lastName}`.trim() || "Sin nombre",
    firstName: form.firstName, lastName: form.lastName,
    role: form.role, dept: form.dept, lead: form.lead,
    modality: (form.modality || "Remoto") as AddedPerson["modality"],
    joined: form.joined || today,
    contractType: form.contractType, jornada: form.jornada,
    email: corpEmail, docType: form.docType, docNumber: form.docNumber, cuil: form.cuil,
    birthday: form.birthday, nationality: form.nationality, country: form.country,
    gender: form.gender === "Otro" ? form.genderOther : form.gender,
    phone: form.phone ? `${form.phoneCode} ${form.phone}` : "",
    personalEmail: form.personalEmail,
    hasChildren: form.hasChildren, childrenCount: form.hasChildren ? Number(form.childrenCount) || undefined : undefined,
    nativeLanguage: form.nativeLanguage, secondaryLanguages: form.secondaryLanguages,
    hasUniversity: form.hasUniversity, career: form.hasUniversity ? form.career : undefined,
    emergency: form.emergency.filter((e) => e.name),
    selfComplete: form.selfComplete,
    preboardingToken: form.selfComplete ? `pb-${Math.random().toString(36).slice(2, 10)}` : undefined,
    draft: isDraft,
  });

  const saveDraft = () => {
    peopleStore.addPerson(toPerson(true));
    toast.info(`Borrador guardado · ${legajo}`);
    reset();
    onOpenChange(false);
  };

  const confirm = () => {
    const person = toPerson(false);
    peopleStore.addPerson(person);
    for (const d of form.docs) {
      addLegajoDoc({ personId: person.id, personName: person.name, name: d.name, category: d.category });
    }
    if (form.startOnboarding) peopleStore.startOnboarding({ id: person.id, name: person.name });
    toast.success(`Alta de ${person.name} creada · Legajo ${person.id}`, {
      action: { label: "Ver legajo", onClick: () => navigate({ to: "/dashboard/records", search: { person: person.name } }) },
    });
    reset();
    onOpenChange(false);
  };

  const reviewBlocks: { title: string; step: number; rows: [string, string][] }[] = [
    { title: "Datos laborales", step: 1, rows: [
      ["N° de legajo", legajo], ["Puesto", form.role], ["Área", form.dept], ["Líder directo", form.lead],
      ["Modalidad", form.modality], ["Fecha de ingreso", form.joined], ["Tipo de contratación", form.contractType],
      ["Jornada", form.jornada], ["Mail corporativo", corpEmail],
    ] },
    { title: "Datos personales", step: 2, rows: [
      ["Nombre", form.firstName], ["Apellido", form.lastName],
      ["Documento", `${form.docType} ${form.docNumber}`], ["CUIL", form.cuil],
      ["Fecha de nacimiento", form.birthday], ["Nacionalidad", form.nationality], ["País de residencia", form.country],
      ["Género", form.gender === "Otro" ? form.genderOther : form.gender],
      ["Teléfono", form.phone ? `${form.phoneCode} ${form.phone}` : ""], ["Mail personal", form.personalEmail],
      ["Hijos", form.hasChildren ? `Sí (${form.childrenCount || "—"})` : "No"],
      ["Idiomas", [form.nativeLanguage, ...form.secondaryLanguages].filter(Boolean).join(", ")],
      ["Estudios universitarios", form.hasUniversity ? `Sí · ${form.career}` : "No"],
      ...(form.selfComplete ? [["Completa el colaborador", "Sí · se envía link de preboarding"] as [string, string]] : []),
    ] },
    { title: "Contacto de emergencia", step: 3, rows: form.emergency.length
      ? form.emergency.flatMap((e, i) => [[`Contacto ${i + 1}`, `${e.name} · ${e.relation} · ${e.phone}`] as [string, string]])
      : [["Sin contactos", "—"]] },
    { title: "Documentación", step: 4, rows: form.docs.length
      ? form.docs.map((d) => [d.name, d.category] as [string, string])
      : [["Sin archivos", "—"]] },
  ];

  return (
    <>
      <Dialog open={open} onOpenChange={requestClose}>
        <DialogContent className="max-h-[92vh] max-w-2xl overflow-y-auto">
          <DialogHeader>
            <DialogTitle className="uppercase tracking-tight">Alta de colaborador</DialogTitle>
            <DialogDescription>Paso {step} de 5 · {STEPS[step - 1]} · Legajo {legajo}</DialogDescription>
          </DialogHeader>

          {/* barra de progreso */}
          <div className="flex gap-1.5">
            {STEPS.map((s, i) => (
              <div key={s} className="flex-1">
                <div className={cn("h-1.5 rounded-full", i < step ? "bg-primary" : "bg-muted")} />
                <p className={cn("mt-1 text-[10px] leading-tight", i + 1 === step ? "font-semibold text-foreground" : "text-muted-foreground")}>{s}</p>
              </div>
            ))}
          </div>

          {step === 1 && (
            <div className="grid gap-4 sm:grid-cols-2">
              <Field label="N° de legajo">
                <Input value={legajo} disabled className="bg-muted/50" />
              </Field>
              <Field label="Puesto" required>
                {addingRole ? (
                  <div className="flex gap-2">
                    <Input autoFocus value={newRole} onChange={(e) => setNewRole(e.target.value)} placeholder="Nuevo puesto" />
                    <Button size="sm" onClick={() => { if (newRole.trim()) { setExtraRoles((r) => [...r, newRole.trim()]); set("role", newRole.trim()); } setAddingRole(false); setNewRole(""); }}>OK</Button>
                  </div>
                ) : (
                  <Select value={form.role} onValueChange={(v) => v === "__new__" ? setAddingRole(true) : set("role", v)}>
                    <SelectTrigger><SelectValue placeholder="Elegí un puesto" /></SelectTrigger>
                    <SelectContent>
                      {roles.map((r) => <SelectItem key={r} value={r}>{r}</SelectItem>)}
                      <SelectItem value="__new__">+ Agregar nuevo</SelectItem>
                    </SelectContent>
                  </Select>
                )}
              </Field>
              <Field label="Área" required>
                <Select value={form.dept} onValueChange={(v) => set("dept", v)}>
                  <SelectTrigger><SelectValue placeholder="Elegí un área" /></SelectTrigger>
                  <SelectContent>{areas.map((a) => <SelectItem key={a} value={a}>{a}</SelectItem>)}</SelectContent>
                </Select>
              </Field>
              <Field label="Líder directo" required>
                <Select value={form.lead} onValueChange={(v) => set("lead", v)}>
                  <SelectTrigger><SelectValue placeholder="Buscar colaborador activo" /></SelectTrigger>
                  <SelectContent>{leads.map((l) => <SelectItem key={l} value={l}>{l}</SelectItem>)}</SelectContent>
                </Select>
              </Field>
              <Field label="Modalidad" required>
                <Select value={form.modality} onValueChange={(v) => set("modality", v)}>
                  <SelectTrigger><SelectValue placeholder="Elegí modalidad" /></SelectTrigger>
                  <SelectContent>{MODALIDADES.map((m) => <SelectItem key={m} value={m}>{m}</SelectItem>)}</SelectContent>
                </Select>
              </Field>
              <Field label="Fecha de ingreso" required>
                <Input type="date" value={form.joined} onChange={(e) => set("joined", e.target.value)} />
              </Field>
              <Field label="Tipo de contratación" required>
                <Select value={form.contractType} onValueChange={(v) => set("contractType", v)}>
                  <SelectTrigger><SelectValue placeholder="Elegí tipo" /></SelectTrigger>
                  <SelectContent>{CONTRATOS.map((c) => <SelectItem key={c} value={c}>{c}</SelectItem>)}</SelectContent>
                </Select>
              </Field>
              <Field label="Jornada">
                <Select value={form.jornada} onValueChange={(v) => set("jornada", v)}>
                  <SelectTrigger><SelectValue /></SelectTrigger>
                  <SelectContent>{JORNADAS.map((j) => <SelectItem key={j} value={j}>{j}</SelectItem>)}</SelectContent>
                </Select>
              </Field>
              <Field label="Mail corporativo" error={err("email")}>
                <Input
                  value={form.email}
                  onChange={(e) => set("email", e.target.value)}
                  onBlur={() => touch("email")}
                  placeholder={suggestedEmail || "nombre.apellido@huma.app"}
                />
                {!form.email && suggestedEmail && (
                  <p className="text-[11px] text-muted-foreground">Sugerido: {suggestedEmail}</p>
                )}
              </Field>
            </div>
          )}

          {step === 2 && (
            <div className="space-y-4">
              <label className="flex items-center justify-between gap-3 rounded-xl border border-border bg-muted/30 px-4 py-3">
                <span className="text-sm font-medium">Que el colaborador complete sus datos personales</span>
                <Switch checked={form.selfComplete} onCheckedChange={(v) => set("selfComplete", v)} />
              </label>
              {form.selfComplete && (
                <p className="rounded-lg border border-primary/30 bg-primary/5 px-3 py-2 text-xs text-muted-foreground">
                  Al confirmar se envía el link de preboarding para que complete el resto de los datos.
                </p>
              )}
              <div className="grid gap-4 sm:grid-cols-2">
                <Field label="Nombre" required><Input value={form.firstName} onChange={(e) => set("firstName", e.target.value)} /></Field>
                <Field label="Apellido" required><Input value={form.lastName} onChange={(e) => set("lastName", e.target.value)} /></Field>
                <Field label="Mail personal" required error={err("personalEmail")}>
                  <Input value={form.personalEmail} onChange={(e) => set("personalEmail", e.target.value)} onBlur={() => touch("personalEmail")} placeholder="nombre@gmail.com" />
                </Field>
                {!form.selfComplete && (
                  <>
                    <Field label="Tipo de documento" required>
                      <Select value={form.docType} onValueChange={(v) => set("docType", v)}>
                        <SelectTrigger><SelectValue /></SelectTrigger>
                        <SelectContent>{DOC_TYPES.map((d) => <SelectItem key={d} value={d}>{d}</SelectItem>)}</SelectContent>
                      </Select>
                    </Field>
                    <Field label="N° de documento" required error={err("docNumber")}>
                      <Input value={form.docNumber} onChange={(e) => set("docNumber", e.target.value)} onBlur={() => touch("docNumber")} />
                    </Field>
                    <Field label="CUIL / identificación fiscal"><Input value={form.cuil} onChange={(e) => set("cuil", e.target.value)} /></Field>
                    <Field label="Fecha de nacimiento" required error={err("birthday")}>
                      <Input type="date" value={form.birthday} onChange={(e) => set("birthday", e.target.value)} onBlur={() => touch("birthday")} />
                    </Field>
                    <Field label="Nacionalidad" required>
                      <Select value={form.nationality} onValueChange={(v) => set("nationality", v)}>
                        <SelectTrigger><SelectValue placeholder="Elegí país" /></SelectTrigger>
                        <SelectContent>{PAISES.map((p) => <SelectItem key={p} value={p}>{p}</SelectItem>)}</SelectContent>
                      </Select>
                    </Field>
                    <Field label="País de residencia" required>
                      <Select value={form.country} onValueChange={(v) => set("country", v)}>
                        <SelectTrigger><SelectValue placeholder="Elegí país" /></SelectTrigger>
                        <SelectContent>{PAISES.map((p) => <SelectItem key={p} value={p}>{p}</SelectItem>)}</SelectContent>
                      </Select>
                    </Field>
                    <Field label="Género">
                      <Select value={form.gender} onValueChange={(v) => set("gender", v)}>
                        <SelectTrigger><SelectValue placeholder="Opcional" /></SelectTrigger>
                        <SelectContent>{GENEROS.map((g) => <SelectItem key={g} value={g}>{g}</SelectItem>)}</SelectContent>
                      </Select>
                    </Field>
                    {form.gender === "Otro" && (
                      <Field label="¿Cuál?"><Input value={form.genderOther} onChange={(e) => set("genderOther", e.target.value)} /></Field>
                    )}
                    <Field label="Teléfono">
                      <div className="flex gap-2">
                        <Select value={form.phoneCode} onValueChange={(v) => set("phoneCode", v)}>
                          <SelectTrigger className="w-[90px]"><SelectValue /></SelectTrigger>
                          <SelectContent>{PHONE_CODES.map((c) => <SelectItem key={c} value={c}>{c}</SelectItem>)}</SelectContent>
                        </Select>
                        <Input value={form.phone} onChange={(e) => set("phone", e.target.value)} placeholder="9 11 5555-5555" />
                      </div>
                    </Field>
                    <Field label="¿Tiene hijos?">
                      <div className="flex items-center gap-3 pt-2">
                        <Switch checked={form.hasChildren} onCheckedChange={(v) => set("hasChildren", v)} />
                        <span className="text-sm">{form.hasChildren ? "Sí" : "No"}</span>
                        {form.hasChildren && (
                          <Input className="w-24" type="number" min={1} value={form.childrenCount} onChange={(e) => set("childrenCount", e.target.value)} placeholder="Cant." />
                        )}
                      </div>
                    </Field>
                    <Field label="Idioma nativo">
                      <Select value={form.nativeLanguage} onValueChange={(v) => set("nativeLanguage", v)}>
                        <SelectTrigger><SelectValue /></SelectTrigger>
                        <SelectContent>{IDIOMAS.map((i) => <SelectItem key={i} value={i}>{i}</SelectItem>)}</SelectContent>
                      </Select>
                    </Field>
                    <Field label="Idiomas secundarios">
                      <div className="flex flex-wrap gap-1.5 rounded-md border border-border p-2">
                        {IDIOMAS.filter((i) => i !== form.nativeLanguage).map((i) => {
                          const on = form.secondaryLanguages.includes(i);
                          return (
                            <button key={i} type="button"
                              onClick={() => set("secondaryLanguages", on ? form.secondaryLanguages.filter((x) => x !== i) : [...form.secondaryLanguages, i])}
                              className={cn("rounded-full border px-2.5 py-1 text-xs transition-colors", on ? "border-primary bg-primary/10 text-primary" : "border-border text-muted-foreground hover:text-foreground")}>
                              {i}
                            </button>
                          );
                        })}
                      </div>
                    </Field>
                    <Field label="Estudios universitarios">
                      <div className="flex items-center gap-3 pt-2">
                        <Switch checked={form.hasUniversity} onCheckedChange={(v) => set("hasUniversity", v)} />
                        <span className="text-sm">{form.hasUniversity ? "Sí" : "No"}</span>
                      </div>
                    </Field>
                    {form.hasUniversity && (
                      <Field label="Título"><Input value={form.career} onChange={(e) => set("career", e.target.value)} placeholder="Ej. Lic. en Administración" /></Field>
                    )}
                  </>
                )}
              </div>
            </div>
          )}

          {step === 3 && (
            <div className="space-y-4">
              <p className="text-xs text-muted-foreground">Opcional. Podés cargar uno o más contactos.</p>
              {form.emergency.map((c, i) => (
                <div key={i} className="grid gap-3 rounded-xl border border-border p-3 sm:grid-cols-3">
                  <Field label="Nombre"><Input value={c.name} onChange={(e) => set("emergency", form.emergency.map((x, j) => j === i ? { ...x, name: e.target.value } : x))} /></Field>
                  <Field label="Parentesco">
                    <Select value={c.relation} onValueChange={(v) => set("emergency", form.emergency.map((x, j) => j === i ? { ...x, relation: v } : x))}>
                      <SelectTrigger><SelectValue placeholder="Elegí" /></SelectTrigger>
                      <SelectContent>{PARENTESCOS.map((p) => <SelectItem key={p} value={p}>{p}</SelectItem>)}</SelectContent>
                    </Select>
                  </Field>
                  <div className="flex items-end gap-2">
                    <Field label="Teléfono"><Input value={c.phone} onChange={(e) => set("emergency", form.emergency.map((x, j) => j === i ? { ...x, phone: e.target.value } : x))} /></Field>
                    <Button variant="ghost" size="icon" className="mb-0.5" onClick={() => set("emergency", form.emergency.filter((_, j) => j !== i))} aria-label="Quitar contacto">
                      <X className="h-4 w-4" />
                    </Button>
                  </div>
                </div>
              ))}
              <Button variant="outline" size="sm" className="gap-1.5" onClick={() => set("emergency", [...form.emergency, { name: "", relation: "", phone: "" }])}>
                <Plus className="h-3.5 w-3.5" /> Agregar otro contacto
              </Button>
            </div>
          )}

          {step === 4 && (
            <div className="space-y-4">
              <label className="flex cursor-pointer flex-col items-center justify-center gap-2 rounded-xl border border-dashed border-border p-8 text-center hover:bg-muted/40">
                <UploadCloud className="h-6 w-6 text-primary" />
                <span className="text-sm font-medium">Arrastrá archivos o hacé clic</span>
                <span className="text-xs text-muted-foreground">Opcional · se guardan en el legajo</span>
                <input type="file" multiple className="hidden" onChange={(e) => {
                  const files = Array.from(e.target.files ?? []);
                  if (files.length) set("docs", [...form.docs, ...files.map((f) => ({ name: f.name, category: DOC_CATEGORIES[0] as string }))]);
                  e.target.value = "";
                }} />
              </label>
              {form.docs.map((d, i) => (
                <div key={i} className="flex flex-wrap items-center gap-2 rounded-lg border border-border p-2.5">
                  <span className="min-w-0 flex-1 truncate text-sm font-medium">{d.name}</span>
                  <Select value={d.category} onValueChange={(v) => set("docs", form.docs.map((x, j) => j === i ? { ...x, category: v } : x))}>
                    <SelectTrigger className="w-[220px]"><SelectValue /></SelectTrigger>
                    <SelectContent>{DOC_CATEGORIES.map((c) => <SelectItem key={c} value={c}>{c}</SelectItem>)}</SelectContent>
                  </Select>
                  <Button variant="ghost" size="icon" onClick={() => set("docs", form.docs.filter((_, j) => j !== i))} aria-label="Quitar archivo">
                    <X className="h-4 w-4" />
                  </Button>
                </div>
              ))}
            </div>
          )}

          {step === 5 && (
            <div className="space-y-4">
              {reviewBlocks.map((b) => (
                <div key={b.title} className="rounded-xl border border-border p-4">
                  <div className="mb-2 flex items-center justify-between">
                    <p className="text-sm font-bold uppercase tracking-wider">{b.title}</p>
                    <Button variant="ghost" size="sm" className="gap-1.5" onClick={() => setStep(b.step)}>
                      <Pencil className="h-3.5 w-3.5" /> Editar
                    </Button>
                  </div>
                  <dl className="grid gap-x-6 gap-y-1.5 sm:grid-cols-2">
                    {b.rows.filter(([, v]) => v).map(([k, v]) => (
                      <div key={k} className="flex justify-between gap-3 text-sm">
                        <dt className="text-muted-foreground">{k}</dt>
                        <dd className="text-right font-medium">{v}</dd>
                      </div>
                    ))}
                  </dl>
                </div>
              ))}
              <label className="flex items-center justify-between gap-3 rounded-xl border border-border bg-muted/30 px-4 py-3">
                <span className="text-sm font-medium">Iniciar onboarding al guardar</span>
                <Switch checked={form.startOnboarding} onCheckedChange={(v) => set("startOnboarding", v)} />
              </label>
            </div>
          )}

          <DialogFooter className="gap-2 sm:justify-between">
            <div className="flex gap-2">
              <Button variant="ghost" onClick={() => (step === 1 ? requestClose(false) : setStep(step - 1))}>
                {step === 1 ? "Cancelar" : "Atrás"}
              </Button>
              <Button variant="outline" onClick={saveDraft}>Guardar borrador</Button>
            </div>
            {step < 5 ? (
              <Button disabled={!canNext} onClick={() => setStep(step + 1)}>Siguiente</Button>
            ) : (
              <div className="flex gap-2">
                {form.startOnboarding && (
                  <Button variant="outline" onClick={() => { confirm(); navigate({ to: "/dashboard/onboarding" }); }}>
                    Ir a Onboarding
                  </Button>
                )}
                <Button className="bg-emerald-600 text-white hover:bg-emerald-700" onClick={confirm}>
                  Dar de alta colaborador
                </Button>
              </div>
            )}
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Confirmación propia al cerrar con datos cargados */}
      <Dialog open={discardOpen} onOpenChange={setDiscardOpen}>
        <DialogContent className="max-w-sm">
          <DialogHeader>
            <DialogTitle className="uppercase tracking-tight">¿Descartar los cambios?</DialogTitle>
            <DialogDescription>Se perderán los datos cargados del alta. Podés guardar un borrador en su lugar.</DialogDescription>
          </DialogHeader>
          <DialogFooter className="gap-2">
            <Button variant="ghost" onClick={() => setDiscardOpen(false)}>Volver</Button>
            <Button variant="outline" onClick={() => { setDiscardOpen(false); saveDraft(); }}>Guardar borrador</Button>
            <Button className="bg-rose-600 text-white hover:bg-rose-700" onClick={() => { setDiscardOpen(false); reset(); onOpenChange(false); }}>
              Sí, descartar
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </>
  );
}

function formFromDraft(d: AddedPerson): Form {
  return {
    ...emptyForm(d.joined),
    role: d.role, dept: d.dept, lead: d.lead, modality: d.modality, joined: d.joined,
    contractType: d.contractType, jornada: d.jornada, email: d.email,
    firstName: d.firstName, lastName: d.lastName, docType: d.docType, docNumber: d.docNumber,
    cuil: d.cuil, birthday: d.birthday, nationality: d.nationality, country: d.country,
    gender: d.gender, personalEmail: d.personalEmail, hasChildren: d.hasChildren,
    childrenCount: d.childrenCount ? String(d.childrenCount) : "",
    nativeLanguage: d.nativeLanguage, secondaryLanguages: d.secondaryLanguages,
    hasUniversity: d.hasUniversity, career: d.career ?? "",
    selfComplete: d.selfComplete, emergency: d.emergency, docs: [],
  };
}

export function DraftBadge() {
  return <Badge className="bg-amber-100 text-amber-800 text-[10px]">Borrador</Badge>;
}
