import { createFileRoute } from "@tanstack/react-router";
import { humaHead } from "@/lib/page-head";
import { PageTitle } from "@/components/page-title";
import { useEffect, useState } from "react";
import { Card } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  Dialog, DialogContent, DialogHeader, DialogTitle, DialogDescription, DialogFooter,
} from "@/components/ui/dialog";
import {
  Plus, ShieldCheck, Pencil, Trash2, Mail, Sparkles, Settings2, UserPlus,
} from "lucide-react";
import { cn } from "@/lib/utils";
import { toast } from "sonner";
import { PLANS, planLimits, readPlanId, writePlanId, type Plan } from "@/lib/plans";

export const Route = createFileRoute("/dashboard/admin")({ head: () => humaHead("Administración", "Configuración de secciones, usuarios y permisos del espacio de trabajo."), component: Admin });

const VIOLET = "#3A1747";
const TURQ = "#3A1747";

/** Módulos de la plataforma sobre los que se definen permisos. */
const MODULES = [
  "Resumen", "Onboarding", "Nómina", "Legajos", "Documentos", "Offboarding",
  "Calendarios", "Analytics", "Encuestas", "Plantillas", "Administración", "Ajustes",
] as const;

type PermLevel = "Ver" | "Editar" | "Sin acceso";
const PERM_LEVELS: PermLevel[] = ["Ver", "Editar", "Sin acceso"];
type PermMap = Record<string, PermLevel>;

const allPerms = (level: PermLevel): PermMap =>
  Object.fromEntries(MODULES.map((m) => [m, level])) as PermMap;

type Person = {
  id: string;
  name: string;
  email: string;
  role: string;
  initials: string;
  kind: "admin" | "collab";
  external?: boolean;
  perms: PermMap;
};

const initialPeople: Person[] = [
  { id: "a1", name: "Sofía Almeida", email: "sofia@huma.app", role: "Admin de RRHH", initials: "SA", kind: "admin", perms: allPerms("Editar") },
  { id: "a2", name: "Florencia Méndez", email: "flor@huma.app", role: "People Lead", initials: "FM", kind: "admin", perms: allPerms("Editar") },
  { id: "c1", name: "Mateo Rivera", email: "mateo@huma.app", role: "Product Designer", initials: "MR", kind: "collab", perms: { ...allPerms("Ver"), Administración: "Sin acceso", Ajustes: "Sin acceso" } },
  { id: "c2", name: "Camila Torres", email: "camila@huma.app", role: "People Analyst", initials: "CT", kind: "collab", perms: { ...allPerms("Ver"), Nómina: "Editar", Administración: "Sin acceso" } },
  { id: "c3", name: "Noah Becker", email: "noah@huma.app", role: "DevOps", initials: "NB", kind: "collab", perms: { ...allPerms("Sin acceso"), Resumen: "Ver", Calendarios: "Ver" } },
];

const PEOPLE_KEY = "huma-admin-people";

const initialsOf = (name: string) =>
  name.trim().split(/\s+/).slice(0, 2).map((w) => w[0]?.toUpperCase() ?? "").join("") || "?";

function PersonCard({
  p, manageMode, onEdit, onDelete,
}: { p: Person; manageMode: boolean; onEdit: () => void; onDelete: () => void }) {
  return (
    <Card className="flex items-center gap-4 p-4">
      <div className="grid h-12 w-12 shrink-0 place-items-center rounded-full text-sm font-bold text-white" style={{ background: p.kind === "admin" ? VIOLET : TURQ }}>
        {p.initials}
      </div>
      <div className="min-w-0 flex-1">
        <p className="truncate text-sm font-semibold">{p.name}</p>
        <p className="truncate text-xs text-primary">{p.email}</p>
        <p className="truncate text-xs text-muted-foreground">{p.role}</p>
      </div>
      <div className="flex shrink-0 flex-col items-end gap-1.5">
        {p.kind === "admin" ? (
          <Badge className="gap-1 text-[11px]" style={{ background: "#CBB7FF", color: VIOLET }}>
            <ShieldCheck className="h-3 w-3" /> Acceso completo
          </Badge>
        ) : (
          <Badge className="text-[11px]" style={{ background: "#A9C9EE", color: TURQ }}>
            Permisos personalizados
          </Badge>
        )}
        {p.external && <Badge variant="outline" className="text-[10px]">Externo</Badge>}
        {manageMode && (
          <div className="flex gap-1">
            <Button variant="outline" size="sm" className="h-7 gap-1 text-[11px]" onClick={onEdit}>
              <Pencil className="h-3 w-3" /> Permisos
            </Button>
            <Button variant="outline" size="sm" className="h-7 gap-1 text-[11px] text-destructive" onClick={onDelete}>
              <Trash2 className="h-3 w-3" /> Eliminar
            </Button>
          </div>
        )}
      </div>
    </Card>
  );
}

function Admin() {
  const [people, setPeople] = useState<Person[]>(initialPeople);
  const [planId, setPlanId] = useState<Plan["id"]>("growth");
  // Usuarios, permisos y plan se guardan localmente.
  const [loaded, setLoaded] = useState(false);
  useEffect(() => {
    try { const raw = localStorage.getItem(PEOPLE_KEY); if (raw) setPeople(JSON.parse(raw) as Person[]); } catch { /* datos ilegibles: se usan los de ejemplo */ }
    setPlanId(readPlanId());
    setLoaded(true);
  }, []);
  useEffect(() => {
    if (!loaded) return;
    try { localStorage.setItem(PEOPLE_KEY, JSON.stringify(people)); } catch { /* almacenamiento no disponible */ }
  }, [people, loaded]);
  const plan = PLANS.find((p) => p.id === planId) ?? PLANS[1];
  const choosePlan = (p: Plan) => {
    const adminCount = people.filter((x) => x.kind === "admin").length;
    const collabCount = people.filter((x) => x.kind === "collab").length;
    if (adminCount > p.admins || collabCount > p.collaborators) {
      toast.error(`El plan ${p.name} permite ${p.admins} ${p.admins === 1 ? "administrador" : "administradores"} y ${p.collaborators} personas con permisos. Quitá miembros antes de cambiar.`);
      return;
    }
    setPlanId(p.id);
    writePlanId(p.id);
    setPlanModalOpen(false);
    toast.success(`Plan cambiado a ${p.name} · USD ${p.usd}/mes`);
  };
  const [manageMode, setManageMode] = useState(false);
  const [planModalOpen, setPlanModalOpen] = useState(false);
  const [editing, setEditing] = useState<Person | null>(null);
  const [draftPerms, setDraftPerms] = useState<PermMap>(allPerms("Ver"));
  const [inviteKind, setInviteKind] = useState<"admin" | "collab" | null>(null);
  const [inviteName, setInviteName] = useState("");
  const [inviteEmail, setInviteEmail] = useState("");
  const [inviteRole, setInviteRole] = useState("");

  const admins = people.filter((p) => p.kind === "admin");
  const collabs = people.filter((p) => p.kind === "collab");

  const openEdit = (p: Person) => { setEditing(p); setDraftPerms({ ...p.perms }); };

  const savePerms = () => {
    if (!editing) return;
    setPeople((prev) => prev.map((p) => (p.id === editing.id ? { ...p, perms: draftPerms } : p)));
    toast.success(`Permisos actualizados para ${editing.name}`);
    setEditing(null);
  };

  const submitInvite = () => {
    if (!inviteKind) return;
    if (inviteKind === "admin" && admins.length >= plan.admins) { toast.error(`Tu plan ${plan.name} permite hasta ${plan.admins} ${plan.admins === 1 ? "administrador" : "administradores"}. Cambiá de plan para sumar más.`); return; }
    if (inviteKind === "collab" && collabs.length >= plan.collaborators) { toast.error(`Tu plan ${plan.name} permite hasta ${plan.collaborators} personas con permisos. Cambiá de plan para sumar más.`); return; }
    const email = inviteEmail.trim().toLowerCase();
    if (!inviteName.trim() || !/^\S+@\S+\.\S+$/.test(email)) {
      toast.error("Completá nombre y un correo corporativo válido.");
      return;
    }
    const isExternal = !email.endsWith("@huma.app");
    setPeople((prev) => [
      ...prev,
      {
        id: `p-${Date.now()}`,
        name: inviteName.trim(),
        email,
        role: inviteRole.trim() || (inviteKind === "admin" ? "Administrador" : "Colaborador"),
        initials: initialsOf(inviteName),
        kind: inviteKind,
        external: inviteKind === "admin" && isExternal,
        perms: inviteKind === "admin" ? allPerms("Editar") : allPerms("Ver"),
      },
    ]);
    toast.success(`Invitación enviada a ${email}`);
    setInviteKind(null); setInviteName(""); setInviteEmail(""); setInviteRole("");
  };

  const removePerson = (p: Person) => {
    setPeople((prev) => prev.filter((x) => x.id !== p.id));
    toast.success(`${p.name} ya no tiene acceso`);
  };

  return (
    <div className="space-y-8">
      <div>
        <PageTitle>ADMINISTRACIÓN</PageTitle>
        <p className="text-sm text-muted-foreground">Accesos, permisos por módulo y plan del workspace.</p>
      </div>

      <div className="flex flex-wrap gap-2">
        <Button className="gap-1.5" onClick={() => setInviteKind("admin")}>
          <Plus className="h-4 w-4" /> Agregar administrador
        </Button>
        <Button className="gap-1.5" variant="secondary" onClick={() => setInviteKind("collab")}>
          <UserPlus className="h-4 w-4" /> Agregar colaborador con permisos
        </Button>
        <Button variant={manageMode ? "default" : "outline"} className="gap-1.5" onClick={() => setManageMode((v) => !v)}>
          <Settings2 className="h-4 w-4" /> {manageMode ? "Terminar de administrar" : "Administrar permisos"}
        </Button>
      </div>

      <section className="space-y-3">
        <div className="flex items-center gap-2">
          <div className="h-6 w-1 rounded-full" style={{ background: VIOLET }} />
          <h2 className="text-lg font-bold uppercase tracking-tight">Administradores actuales</h2>
        </div>
        <div className="grid gap-3 md:grid-cols-2 lg:grid-cols-3">
          {admins.map((p) => (
            <PersonCard key={p.id} p={p} manageMode={manageMode} onEdit={() => openEdit(p)} onDelete={() => removePerson(p)} />
          ))}
        </div>

        <Card className="flex flex-wrap items-center justify-between gap-3 border-dashed p-4">
          <div>
            <p className="text-sm">
              Plan <span className="font-bold">{plan.name}</span>: {admins.length} de {plan.admins} {plan.admins === 1 ? "administrador" : "administradores"} · {collabs.length} de {plan.collaborators} personas con permisos.
            </p>
            <p className="text-xs text-muted-foreground">Cambiá de plan para agregar más miembros con acceso completo.</p>
          </div>
          <Button variant="outline" className="gap-1.5" onClick={() => setPlanModalOpen(true)}>
            <Sparkles className="h-4 w-4" /> Cambiar plan
          </Button>
        </Card>
      </section>

      <section className="space-y-3">
        <div className="flex items-center gap-2">
          <div className="h-6 w-1 rounded-full" style={{ background: TURQ }} />
          <h2 className="text-lg font-bold uppercase tracking-tight">Personas con permisos</h2>
        </div>
        <div className="grid gap-3 md:grid-cols-2 lg:grid-cols-3">
          {collabs.map((p) => (
            <PersonCard key={p.id} p={p} manageMode={manageMode} onEdit={() => openEdit(p)} onDelete={() => removePerson(p)} />
          ))}
        </div>
      </section>

      <section className="space-y-3">
        <div className="flex items-center gap-2">
          <div className="h-6 w-1 rounded-full" style={{ background: "#3A1747" }} />
          <h2 className="text-lg font-bold uppercase tracking-tight">Administradores externos</h2>
        </div>
        <Card className="flex flex-wrap items-center justify-between gap-4 p-5">
          <div>
            <p className="font-bold">HUMA</p>
            <p className="text-sm text-muted-foreground">opsbyhuma@gmail.com</p>
            <p className="mt-2 max-w-xl text-xs text-muted-foreground">
              Este usuario corresponde al equipo de HUMA y tiene permiso para acceder a la plataforma.
              Los administradores de la empresa no pueden editar ni modificar sus permisos.
            </p>
          </div>
          <span className="rounded-full px-3 py-1 text-xs font-bold text-white" style={{ background: "#3A1747" }}>
            Acceso completo · Protegido
          </span>
        </Card>
      </section>

      <section>
        <Card className="p-6">
          <div className="flex flex-wrap items-center justify-between gap-4">
            <div>
              <h3 className="text-lg font-bold uppercase tracking-tight">¿Tenés alguna duda?</h3>
              <p className="text-sm text-muted-foreground">Contactate con el equipo de HUMA.</p>
            </div>
            <Button asChild variant="outline" className="gap-1.5">
              <a href="https://mail.google.com/mail/?view=cm&fs=1&to=opsbyhuma@gmail.com" target="_blank" rel="noreferrer">
                <Mail className="h-4 w-4" /> Correo electrónico
              </a>
            </Button>
          </div>
        </Card>
      </section>

      {/* Matriz de permisos por módulo */}
      <Dialog open={!!editing} onOpenChange={(v) => { if (!v) setEditing(null); }}>
        <DialogContent className="max-w-2xl">
          <DialogHeader>
            <DialogTitle className="uppercase tracking-tight">Permisos por módulo</DialogTitle>
            <DialogDescription>{editing?.name} · {editing?.email}</DialogDescription>
          </DialogHeader>
          <div className="max-h-[55vh] space-y-1.5 overflow-y-auto pr-1">
            {MODULES.map((m) => (
              <div key={m} className="flex items-center justify-between gap-3 rounded-lg border border-border p-2.5">
                <span className="text-sm font-medium">{m}</span>
                <div className="flex gap-1">
                  {PERM_LEVELS.map((lvl) => (
                    <button
                      key={lvl}
                      type="button"
                      onClick={() => setDraftPerms((prev) => ({ ...prev, [m]: lvl }))}
                      className={cn(
                        "rounded-full border px-3 py-1 text-xs font-medium transition-colors",
                        draftPerms[m] === lvl
                          ? "border-primary bg-primary text-primary-foreground"
                          : "border-border text-muted-foreground hover:bg-muted",
                      )}
                    >
                      {lvl}
                    </button>
                  ))}
                </div>
              </div>
            ))}
          </div>
          <DialogFooter className="gap-2">
            <Button variant="ghost" onClick={() => setEditing(null)}>Cancelar</Button>
            <Button onClick={savePerms}>Guardar permisos</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Alta de administrador / colaborador */}
      <Dialog open={!!inviteKind} onOpenChange={(v) => { if (!v) setInviteKind(null); }}>
        <DialogContent className="max-w-md">
          <DialogHeader>
            <DialogTitle className="uppercase tracking-tight">
              {inviteKind === "admin" ? "Agregar administrador" : "Agregar colaborador con permisos"}
            </DialogTitle>
            <DialogDescription>
              {inviteKind === "admin"
                ? "Podés sumar administradores internos o externos usando su correo corporativo."
                : "Definí después qué puede ver o editar en cada módulo."}
            </DialogDescription>
          </DialogHeader>
          <div className="space-y-3">
            <div className="space-y-1.5">
              <Label htmlFor="inv-name">Nombre y apellido</Label>
              <Input id="inv-name" value={inviteName} onChange={(e) => setInviteName(e.target.value)} placeholder="Ej. Lucía Fernández" />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="inv-email">Correo corporativo</Label>
              <Input id="inv-email" type="email" value={inviteEmail} onChange={(e) => setInviteEmail(e.target.value)} placeholder="lucia@empresa.com" />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="inv-role">Puesto</Label>
              <Input id="inv-role" value={inviteRole} onChange={(e) => setInviteRole(e.target.value)} placeholder="Ej. HR Business Partner" />
            </div>
          </div>
          <DialogFooter className="gap-2">
            <Button variant="ghost" onClick={() => setInviteKind(null)}>Cancelar</Button>
            <Button onClick={submitInvite}>Enviar invitación</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <Dialog open={planModalOpen} onOpenChange={setPlanModalOpen}>
        <DialogContent className="max-w-3xl">
          <DialogHeader>
            <DialogTitle className="uppercase tracking-tight">Planes disponibles</DialogTitle>
          </DialogHeader>
          <div className="grid gap-3 md:grid-cols-3">
            {PLANS.map((p) => {
              const current = p.id === plan.id;
              return (
                <Card key={p.id} className={`flex flex-col p-4 ${current ? "ring-2 ring-primary" : ""}`}>
                  <p className="text-sm font-bold uppercase tracking-tight">{p.name}</p>
                  <div className="mt-3 flex items-baseline gap-2">
                    <span className="text-2xl font-black">USD {p.usd}</span>
                  </div>
                  <p className="mt-1 text-xs text-muted-foreground">/ mes por workspace</p>
                  <ul className="mt-3 flex-1 space-y-1 text-xs">
                    {planLimits(p).map((l) => <li key={l}>· {l}</li>)}
                  </ul>
                  <Button className="mt-4 w-full" variant={current ? "outline" : "default"} disabled={current} onClick={() => choosePlan(p)}>
                    {current ? "Plan actual" : "Elegir plan"}
                  </Button>
                </Card>
              );
            })}
          </div>
        </DialogContent>
      </Dialog>
    </div>
  );
}
