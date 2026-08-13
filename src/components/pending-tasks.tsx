import { useState } from "react";
import { Card } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { CheckCircle2, ListChecks } from "lucide-react";
import type { Next7Task, TaskBucket } from "@/lib/sample-data";
import { cn } from "@/lib/utils";

const GROUPS: { key: TaskBucket; label: string; dot: string; ring: string; hint: string }[] = [
  { key: "today",    label: "Hoy",             dot: "bg-rose-500",   ring: "ring-rose-500/30",   hint: "Tareas que deben realizarse hoy" },
  { key: "tomorrow", label: "Mañana",          dot: "bg-orange-400", ring: "ring-orange-400/30", hint: "Tareas programadas para mañana" },
  { key: "week",     label: "Próximos 7 días", dot: "bg-muted-foreground/50", ring: "ring-border", hint: "Tareas futuras" },
];

function TaskRow({
  task, done, onComplete, accent,
}: { task: Next7Task; done: boolean; onComplete: () => void; accent: string }) {
  const isPend = task.status === "Pendiente";
  return (
    <li className={cn(
      "flex flex-wrap items-center gap-3 rounded-xl border border-border bg-card p-3 transition-shadow hover:shadow-sm",
      done && "opacity-55",
    )}>
      <div className={cn("grid h-10 w-10 shrink-0 place-items-center rounded-lg", accent)}>
        <CheckCircle2 className="h-4 w-4" />
      </div>
      <div className="min-w-0 flex-1">
        <p className={cn("truncate text-sm font-medium", done && "line-through")}>{task.title}</p>
        <p className="truncate text-xs text-muted-foreground">
          {task.person} · {task.when} · Responsable: {task.owner}
        </p>
      </div>
      <Badge
        variant="secondary"
        className={cn("gap-1 text-[11px]", isPend
          ? "bg-rose-500/15 text-rose-700 dark:text-rose-300"
          : "bg-emerald-500/15 text-emerald-700 dark:text-emerald-300")}
      >
        <span className={cn("h-1.5 w-1.5 rounded-full", isPend ? "bg-rose-500" : "bg-emerald-500")} />
        {isPend ? "Pendiente" : "Programado"}
      </Badge>
      <Button size="sm" className="gap-1.5" disabled={done} onClick={onComplete}>
        <CheckCircle2 className="h-3.5 w-3.5" /> {done ? "Completada" : "Completar tarea"}
      </Button>
    </li>
  );
}

/** Bloque cronológico de tareas pendientes: Hoy / Mañana / Próximos 7 días. */
export function PendingTasks({
  title, tasks, accent = "bg-primary/10 text-primary",
}: { title: string; tasks: Next7Task[]; accent?: string }) {
  const [doneIds, setDoneIds] = useState<number[]>([]);

  return (
    <Card className="p-6">
      <div className="flex items-center gap-2">
        <ListChecks className="h-4 w-4 text-primary" />
        <h3 className="text-lg font-semibold">{title}</h3>
      </div>
      <p className="mt-1 text-xs text-muted-foreground">Vista cronológica por urgencia</p>

      <div className="mt-5 space-y-6">
        {GROUPS.map((g) => {
          const rows = tasks.filter((t) => t.bucket === g.key);
          return (
            <section key={g.key}>
              <div className="flex flex-wrap items-center gap-2">
                <span className={cn("h-2.5 w-2.5 rounded-full ring-4", g.dot, g.ring)} />
                <h4 className="text-sm font-bold uppercase tracking-wider">{g.label}</h4>
                <Badge variant="secondary" className="text-[10px]">{rows.length}</Badge>
                <span className="text-[11px] text-muted-foreground">{g.hint}</span>
              </div>
              <ul className="mt-3 space-y-2">
                {rows.map((t) => (
                  <TaskRow
                    key={`${g.key}-${t.id}`}
                    task={t}
                    accent={accent}
                    done={doneIds.includes(t.id)}
                    onComplete={() => setDoneIds((d) => [...d, t.id])}
                  />
                ))}
                {rows.length === 0 && (
                  <li className="rounded-xl border border-dashed border-border p-4 text-center text-xs text-muted-foreground">
                    Sin tareas para este período.
                  </li>
                )}
              </ul>
            </section>
          );
        })}
      </div>
    </Card>
  );
}
