import { useMemo, useState } from "react";
import { Card } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { CheckCircle2, ListChecks, Circle } from "lucide-react";
import { toast } from "sonner";
import type { Next7Task, TaskBucket } from "@/lib/sample-data";
import { cn } from "@/lib/utils";

type RangeKey = TaskBucket | "all";

const GROUPS: { key: TaskBucket; label: string; dot: string; ring: string; hint: string }[] = [
  {
    key: "today",
    label: "Hoy",
    dot: "bg-rose-500",
    ring: "ring-rose-500/30",
    hint: "Tareas que deben realizarse hoy",
  },
  {
    key: "tomorrow",
    label: "Mañana",
    dot: "bg-orange-400",
    ring: "ring-orange-400/30",
    hint: "Tareas programadas para mañana",
  },
  {
    key: "week",
    label: "Próximos 7 días",
    dot: "bg-muted-foreground/50",
    ring: "ring-border",
    hint: "Tareas futuras",
  },
];

const RANGES: { key: RangeKey; label: string }[] = [
  { key: "today", label: "Hoy" },
  { key: "tomorrow", label: "Mañana" },
  { key: "all", label: "Próximos 7 días" },
];

function TaskRow({
  task,
  done,
  onComplete,
  accent,
}: {
  task: Next7Task;
  done: boolean;
  onComplete: () => void;
  accent: string;
}) {
  return (
    <li
      className={cn(
        "flex flex-wrap items-center gap-3 rounded-xl border border-border bg-card p-3 transition-shadow hover:shadow-sm",
        done && "opacity-60",
      )}
    >
      <div className={cn("grid h-10 w-10 shrink-0 place-items-center rounded-lg", accent)}>
        <CheckCircle2 className="h-4 w-4" />
      </div>
      <div className="min-w-0 flex-1">
        <p className={cn("truncate text-sm font-medium", done && "line-through")}>{task.title}</p>
        <p className="truncate text-xs text-muted-foreground">
          {task.person} · {task.when} · Responsable: {task.owner}
        </p>
      </div>
      <Button
        size="sm"
        variant="outline"
        disabled={done}
        onClick={onComplete}
        title={done ? undefined : "Completar tarea"}
        className={cn(
          "gap-1.5 rounded-full text-[11px] font-bold uppercase tracking-wider",
          done
            ? "border-emerald-500/40 bg-emerald-500/10 text-emerald-700 dark:text-emerald-300"
            : "border-rose-500/40 text-rose-600 hover:bg-rose-500/10 dark:text-rose-300",
        )}
      >
        {done ? (
          <>
            <CheckCircle2 className="h-3.5 w-3.5" /> Completado
          </>
        ) : (
          <>
            <Circle className="h-3 w-3 fill-rose-500 text-rose-500" /> Pendiente
          </>
        )}
      </Button>
    </li>
  );
}

/** Bloque cronológico de tareas pendientes con selector Hoy / Mañana / Próximos 7 días. */
export function PendingTasks({
  title,
  tasks,
  accent = "bg-primary/10 text-primary",
  doneIds: doneIdsProp,
  onComplete: onCompleteProp,
}: {
  title: string;
  tasks: Next7Task[];
  accent?: string;
  /** ids completados desde afuera (ej. checklist superior) */
  doneIds?: number[];
  onComplete?: (id: number) => void;
}) {
  const [localDone, setLocalDone] = useState<number[]>([]);
  const [range, setRange] = useState<RangeKey>("today");

  const doneIds = doneIdsProp ?? localDone;
  const complete = (t: Next7Task) => {
    if (onCompleteProp) onCompleteProp(t.id);
    else setLocalDone((d) => [...d, t.id]);
    toast.success("✓ Completado", { description: `${t.title} · ${t.person}` });
  };

  const groups = useMemo(
    () => (range === "all" ? GROUPS : GROUPS.filter((g) => g.key === range)),
    [range],
  );

  return (
    <Card className="p-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <div className="flex items-center gap-2">
            <ListChecks className="h-4 w-4 text-primary" />
            <h3 className="text-lg font-bold uppercase tracking-tight">{title}</h3>
          </div>
          <p className="mt-1 text-xs text-muted-foreground">
            {RANGES.find((r) => r.key === range)?.label} · ordenadas cronológicamente
          </p>
        </div>
        <Select value={range} onValueChange={(v) => setRange(v as RangeKey)}>
          <SelectTrigger className="w-[190px]">
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            {RANGES.map((r) => (
              <SelectItem key={r.key} value={r.key}>
                {r.label}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
      </div>

      <div className="mt-5 space-y-6">
        {groups.map((g) => {
          const rows = tasks.filter((t) => t.bucket === g.key);
          return (
            <section key={g.key}>
              <div className="flex flex-wrap items-center gap-2">
                <span className={cn("h-2.5 w-2.5 rounded-full ring-4", g.dot, g.ring)} />
                <h4 className="text-sm font-bold uppercase tracking-wider">{g.label}</h4>
                <Badge variant="secondary" className="text-[10px]">
                  {rows.length}
                </Badge>
                <span className="text-[11px] text-muted-foreground">{g.hint}</span>
              </div>
              <ul className="mt-3 space-y-2">
                {rows.map((t) => (
                  <TaskRow
                    key={`${g.key}-${t.id}`}
                    task={t}
                    accent={accent}
                    done={doneIds.includes(t.id)}
                    onComplete={() => complete(t)}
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
