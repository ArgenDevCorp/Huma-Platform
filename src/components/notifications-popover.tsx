import { useState } from "react";
import { FileSignature } from "lucide-react";
import { peopleStore, usePeopleStore } from "@/lib/people-store";
import { Bell, Cake, CalendarPlus, ClipboardCheck, GraduationCap, UserPlus, X } from "lucide-react";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { Button } from "@/components/ui/button";

type Notif = {
  id: string;
  icon: typeof Cake;
  title: string;
  body: string;
  time: string;
  read: boolean;
};

const seed: Notif[] = [
  { id: "n1", icon: Cake, title: "Cumpleaños hoy", body: "Hoy cumple años Raquel Márquez.", time: "Hace 1 h", read: false },
  { id: "n2", icon: GraduationCap, title: "Primer mes en HUMA", body: "Felipe González cumple su primer mes en la empresa.", time: "Hace 3 h", read: false },
  { id: "n3", icon: ClipboardCheck, title: "Encuesta pendiente", body: "Hay una encuesta pendiente para responder.", time: "Hoy, 09:14", read: false },
  { id: "n4", icon: UserPlus, title: "Nuevo ingreso", body: "Nuevo ingreso registrado: Mariana López.", time: "Ayer", read: true },
  { id: "n5", icon: CalendarPlus, title: "Onboarding pendiente", body: "Recordatorio: onboarding pendiente de Noah Becker.", time: "Hace 2 días", read: true },
];

export function NotificationsPopover() {
  const [items, setItems] = useState<Notif[]>(seed);
  const store = usePeopleStore();

  const live: Notif[] = store.notifications.map((n) => ({
    id: n.id,
    icon: n.kind === "sign" ? FileSignature : n.kind === "offboarding" ? X : UserPlus,
    title: n.title,
    body: n.body,
    time: n.time,
    read: n.read,
  }));
  const all = [...live, ...items];
  const unread = all.filter((i) => !i.read).length;

  const markAll = () => { peopleStore.markAllRead(); setItems((xs) => xs.map((x) => ({ ...x, read: true }))); };
  const clearAll = () => { peopleStore.clearNotifications(); setItems([]); };
  const toggle = (id: string) => {
    peopleStore.markRead(id);
    setItems((xs) => xs.map((x) => (x.id === id ? { ...x, read: true } : x)));
  };

  return (
    <Popover>
      <PopoverTrigger asChild>
        <button
          aria-label="Notificaciones"
          className="relative grid h-9 w-9 place-items-center rounded-md text-muted-foreground transition-colors hover:bg-muted hover:text-foreground"
        >
          <Bell className="h-4 w-4" />
          {unread > 0 && (
            <span className="absolute right-1.5 top-1.5 grid h-4 min-w-4 place-items-center rounded-full bg-primary px-1 text-[10px] font-bold text-primary-foreground">
              {unread}
            </span>
          )}
        </button>
      </PopoverTrigger>
      <PopoverContent align="end" className="w-[380px] p-0">
        <div className="flex items-center justify-between border-b border-border px-4 py-3">
          <div>
            <p className="text-sm font-semibold">Notificaciones</p>
            <p className="text-xs text-muted-foreground">
              {unread > 0 ? `${unread} sin leer` : "Estás al día"}
            </p>
          </div>
          <div className="flex items-center gap-1">
            <Button variant="ghost" size="sm" className="h-8 text-xs" onClick={markAll} disabled={unread === 0}>
              Marcar todas
            </Button>
            <Button variant="ghost" size="sm" className="h-8 w-8 p-0" onClick={clearAll} aria-label="Limpiar">
              <X className="h-3.5 w-3.5" />
            </Button>
          </div>
        </div>
        <div className="max-h-[420px] overflow-y-auto">
          {all.length === 0 ? (
            <div className="px-4 py-10 text-center text-sm text-muted-foreground">
              No hay notificaciones.
            </div>
          ) : (
            all.map((n) => {
              const Icon = n.icon;
              return (
                <button
                  key={n.id}
                  onClick={() => toggle(n.id)}
                  className={`flex w-full items-start gap-3 border-b border-border/60 px-4 py-3 text-left transition-colors hover:bg-muted/50 ${
                    n.read ? "opacity-60" : "bg-accent/40"
                  }`}
                >
                  <span
                    className={`mt-0.5 grid h-8 w-8 shrink-0 place-items-center rounded-full ${
                      n.read ? "bg-muted text-muted-foreground" : "bg-primary/15 text-primary"
                    }`}
                  >
                    <Icon className="h-4 w-4" />
                  </span>
                  <div className="min-w-0 flex-1">
                    <div className="flex items-center gap-2">
                      <p className={`truncate text-sm ${n.read ? "font-medium" : "font-semibold"}`}>
                        {n.title}
                      </p>
                      {!n.read && <span className="h-1.5 w-1.5 shrink-0 rounded-full bg-primary" />}
                    </div>
                    <p className="mt-0.5 line-clamp-2 text-xs text-muted-foreground">{n.body}</p>
                    <p className="mt-1 text-[10px] uppercase tracking-wider text-muted-foreground/70">
                      {n.time}
                    </p>
                  </div>
                </button>
              );
            })
          )}
        </div>
        <div className="border-t border-border px-4 py-2.5 text-center">
          <button className="text-xs font-medium text-primary hover:underline">
            Ver todas las notificaciones
          </button>
        </div>
      </PopoverContent>
    </Popover>
  );
}
