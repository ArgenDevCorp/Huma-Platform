import { createFileRoute } from "@tanstack/react-router";
import { useState } from "react";
import { Card } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  Dialog, DialogContent, DialogHeader, DialogTitle, DialogDescription, DialogFooter,
} from "@/components/ui/dialog";
import {
  Plus, ShieldCheck, Pencil, Trash2, Mail,
  Sparkles, Settings2, UserPlus,
} from "lucide-react";
import { toast } from "sonner";

/** Módulos de la plataforma sobre los que se definen permisos. */
const MODULES = [
  "Resumen", "Onboarding", "Nómina", "Legajos", "Documentos", "Offboarding",
  "Calendarios", "Analytics", "Encuestas", "Plantillas", "Administración", "Ajustes",
] as const;

type PermLevel = "Ver" | "Editar" | "Sin acceso";
const PERM_LEVELS: PermLevel[] = ["Ver", "Editar", "Sin acceso"];

function defaultPerms(level: PermLevel): Record<string, PermLevel> {
  return Object.fromEntries(MODULES.map((m) => [m, level]));
}

export const Route = createFileRoute("/dashboard/admin")({ component: Admin });

const VIOLET = "#6e1b87";
const TURQ = "#17afb7";

type Person = {
  id: string;
  name: string;
  email: string;
  role: string;
  initials: string;
  photo?: string;
};

type Collab = Person & { permission: "Ver" | "Ver y editar" };

const admins: Person[] = [
  { id: "a1", name: "Sofía Almeida",   email: "sofia@huma.app",   role: "Admin de RRHH", initials: "SA" },
  { id: "a2", name: "Florencia Méndez", email: "flor@huma.app",   role: "People Lead",   initials: "FM" },
];

const collaborators: Collab[] = [
  { id: "c1", name: "Mateo Rivera",  email: "mateo@huma.app",  role: "Product Designer", initials: "MR", permission: "Ver y editar" },
  { id: "c2", name: "Camila Torres", email: "camila@huma.app", role: "People Analyst",   initials: "CT", permission: "Ver" },
  { id: "c3", name: "Noah Becker",   email: "noah@huma.app",   role: "DevOps",           initials: "NB", permission: "Ver" },
];

const plans = [
  { id: "starter", name: "Starter",    price: "USD 149", admins: 1, discount: null },
  { id: "growth",  name: "Growth",     price: "USD 249", oldPrice: "USD 249", admins: 3, discount: null, current: true },
  { id: "pro",     name: "Pro",        price: "USD 224", oldPrice: "USD 249", admins: 5, discount: "10% OFF" },
  { id: "scale",   name: "Scale",      price: "USD 399", admins: 10, discount: null },
];

function PersonCard({
  p, permissionBadge, manageMode,
}: { p: Person; permissionBadge: React.ReactNode; manageMode: boolean }) {
  return (
    <Card className="flex items-center gap-4 p-4">
      <div className="grid h-12 w-12 shrink-0 place-items-center rounded-full text-sm font-bold text-white" style={{ background: VIOLET }}>
        {p.initials}
      </div>
      <div className="min-w-0 flex-1">
        <p className="truncate text-sm font-semibold">{p.name}</p>
        <p className="truncate text-xs text-primary">{p.email}</p>
        <p className="truncate text-xs text-muted-foreground">{p.role}</p>
      </div>
      <div className="flex shrink-0 flex-col items-end gap-1.5">
        {permissionBadge}
        {manageMode && (
          <div className="flex gap-1">
            <Button variant="outline" size="sm" className="h-7 gap-1 text-[11px]">
              <Pencil className="h-3 w-3" /> Editar
            </Button>
            <Button variant="outline" size="sm" className="h-7 gap-1 text-[11px] text-destructive">
              <Trash2 className="h-3 w-3" /> Eliminar
            </Button>
          </div>
        )}
      </div>
    </Card>
  );
}

function Admin() {
  const [manageMode, setManageMode] = useState(false);
  const [planModalOpen, setPlanModalOpen] = useState(false);

  return (
    <div className="space-y-8">
      <div>
        <h1 className="text-4xl font-black uppercase tracking-tight">ADMINISTRACIÓN</h1>
      </div>

      {/* Top action bar */}
      <div className="flex flex-wrap gap-2">
        <Button className="gap-1.5"><Plus className="h-4 w-4" /> Agregar administrador</Button>
        <Button className="gap-1.5" variant="secondary"><Plus className="h-4 w-4" /> Agregar colaborador con permisos</Button>
        <Button
          variant={manageMode ? "default" : "outline"}
          className="gap-1.5"
          onClick={() => setManageMode((v) => !v)}
        >
          <Settings2 className="h-4 w-4" /> {manageMode ? "Terminar de administrar" : "Administrar permisos"}
        </Button>
      </div>

      {/* Administradores */}
      <section className="space-y-3">
        <div className="flex items-center gap-2">
          <div className="h-6 w-1 rounded-full" style={{ background: VIOLET }} />
          <h2 className="text-lg font-bold uppercase tracking-tight">Administradores actuales</h2>
        </div>
        <div className="grid gap-3 md:grid-cols-2 lg:grid-cols-3">
          {admins.map((p) => (
            <PersonCard
              key={p.id}
              p={p}
              manageMode={manageMode}
              permissionBadge={
                <Badge className="gap-1 text-[11px]" style={{ background: "#ebdcf5", color: VIOLET }}>
                  <ShieldCheck className="h-3 w-3" /> Administrador
                </Badge>
              }
            />
          ))}
        </div>

        {/* Plan limit notice */}
        <Card className="flex flex-wrap items-center justify-between gap-3 border-dashed p-4">
          <div>
            <p className="text-sm">
              Tu plan permite hasta <span className="font-bold">2 administradores</span>.
            </p>
            <p className="text-xs text-muted-foreground">Cambiá de plan para agregar más miembros con permisos completos.</p>
          </div>
          <Button variant="outline" className="gap-1.5" onClick={() => setPlanModalOpen(true)}>
            <Sparkles className="h-4 w-4" /> Cambiar plan
          </Button>
        </Card>
      </section>

      {/* Colaboradores con permisos */}
      <section className="space-y-3">
        <div className="flex items-center gap-2">
          <div className="h-6 w-1 rounded-full" style={{ background: TURQ }} />
          <h2 className="text-lg font-bold uppercase tracking-tight">Personas con permisos</h2>
        </div>
        <div className="grid gap-3 md:grid-cols-2 lg:grid-cols-3">
          {collaborators.map((p) => (
            <PersonCard
              key={p.id}
              p={p}
              manageMode={manageMode}
              permissionBadge={
                <Badge className="text-[11px]" style={{ background: "#e6f6f7", color: TURQ }}>
                  {p.permission}
                </Badge>
              }
            />
          ))}
        </div>
      </section>

      {/* Soporte */}
      <section>
        <Card className="p-6">
          <div className="flex flex-wrap items-center justify-between gap-4">
            <div>
              <h3 className="text-lg font-bold uppercase tracking-tight">¿Tenés alguna duda?</h3>
              <p className="text-sm text-muted-foreground">Contactate con el equipo de HUMA.</p>
            </div>
            <div className="flex flex-wrap gap-2">
              <Button asChild variant="outline" className="gap-1.5">
                <a href="mailto:hola@huma.app">
                  <Mail className="h-4 w-4" /> Correo electrónico
                </a>
              </Button>
            </div>
          </div>
        </Card>
      </section>

      <Dialog open={planModalOpen} onOpenChange={setPlanModalOpen}>
        <DialogContent className="max-w-3xl">
          <DialogHeader>
            <DialogTitle className="uppercase tracking-tight">Planes disponibles</DialogTitle>
          </DialogHeader>
          <div className="grid gap-3 md:grid-cols-2 lg:grid-cols-4">
            {plans.map((p) => (
              <Card key={p.id} className={`p-4 ${p.current ? "ring-2 ring-primary" : ""}`}>
                <div className="flex items-center justify-between">
                  <p className="text-sm font-bold uppercase tracking-tight">{p.name}</p>
                  {p.discount && (
                    <Badge className="text-[10px]" style={{ background: "#fdf3c4", color: "#b78b1b" }}>
                      {p.discount}
                    </Badge>
                  )}
                </div>
                <div className="mt-3 flex items-baseline gap-2">
                  <span className="text-2xl font-black">{p.price}</span>
                  {p.oldPrice && p.oldPrice !== p.price && (
                    <span className="text-xs text-muted-foreground line-through">{p.oldPrice}</span>
                  )}
                </div>
                <p className="mt-1 text-xs text-muted-foreground">/ mes por workspace</p>
                <ul className="mt-3 space-y-1 text-xs">
                  <li>· Hasta {p.admins} administrador{p.admins > 1 ? "es" : ""}</li>
                  <li>· Encuestas ilimitadas</li>
                  <li>· Analytics avanzado</li>
                </ul>
                <Button className="mt-4 w-full" variant={p.current ? "outline" : "default"} disabled={p.current}>
                  {p.current ? "Plan actual" : "Elegir plan"}
                </Button>
              </Card>
            ))}
          </div>
        </DialogContent>
      </Dialog>
    </div>
  );
}
