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
import { useT } from "@/lib/i18n";

type RangeKey = TaskBucket | "all";

const GROUPS: { key: TaskBucket; labelKey: string; dot: string; ring: string; hintKey: string }[] =
  [
    {
      key: "today",
      labelKey: "shell.tasks.today",
      dot: "bg-rose-500",
      ring: "ring-rose-500/30",
      hintKey: "shell.tasks.hintToday",
    },
    {
      key: "tomorrow",
      labelKey: "shell.tasks.tomorrow",
      dot: "bg-orange-400",
      ring: "ring-orange-400/30",
      hintKey: "shell.tasks.hintTomorrow",
    },
    {
      key: "week",
      labelKey: "shell.tasks.next7Days",
      dot: "bg-muted-foreground/50",
      ring: "ring-border",
      hintKey: "shell.tasks.hintWeek",
    },
  ];

const RANGES: { key: RangeKey; labelKey: string }[] = [
  { key: "today", labelKey: "shell.tasks.today" },
  { key: "tomorrow", labelKey: "shell.tasks.tomorrow" },
  { key: "all", labelKey: "shell.tasks.next7Days" },
];

function TaskRow({
  task,
  done,
  onComplete,
  accent,
  readOnly,
}: {
  task: Next7Task;
  done: boolean;
  onComplete: () => void;
  accent: string;
  readOnly: boolean;
}) {
  const { t } = useT();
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
          {task.person} · {task.when} · {t("shell.tasks.owner", { name: task.owner })}
        </p>
      </div>
      <Button
        size="sm"
        variant="outline"
        disabled={done || readOnly}
        onClick={onComplete}
        title={done || readOnly ? undefined : t("shell.tasks.completeTask")}
        className={cn(
          "gap-1.5 rounded-full text-[11px] font-bold uppercase tracking-wider",
          done
            ? "border-emerald-500/40 bg-emerald-500/10 text-emerald-700 dark:text-emerald-300"
            : "border-rose-500/40 text-rose-600 hover:bg-rose-500/10 dark:text-rose-300",
        )}
      >
        {done ? (
          <>
            <CheckCircle2 className="h-3.5 w-3.5" /> {t("shell.tasks.completed")}
          </>
        ) : (
          <>
            <Circle className="h-3 w-3 fill-rose-500 text-rose-500" /> {t("shell.tasks.pending")}
          </>
        )}
      </Button>
    </li>
  );
}

/** Chronological block of pending tasks with a Today / Tomorrow / Next 7 days selector. */
export function PendingTasks({
  title,
  tasks,
  accent = "bg-primary/10 text-primary",
  doneIds: doneIdsProp,
  onComplete: onCompleteProp,
  readOnly = false,
}: {
  title: string;
  tasks: Next7Task[];
  accent?: string;
  /** ids completed from outside (e.g. the checklist above) */
  doneIds?: number[];
  onComplete?: (id: number) => void;
  /** view-only users see the tasks but cannot complete them */
  readOnly?: boolean;
}) {
  const { t } = useT();
  const [localDone, setLocalDone] = useState<number[]>([]);
  const [range, setRange] = useState<RangeKey>("today");

  const doneIds = doneIdsProp ?? localDone;
  const complete = (task: Next7Task) => {
    if (readOnly) return;
    if (onCompleteProp) onCompleteProp(task.id);
    else setLocalDone((d) => [...d, task.id]);
    toast.success(t("shell.tasks.completedToast"), {
      description: `${task.title} · ${task.person}`,
    });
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
            {t(RANGES.find((r) => r.key === range)?.labelKey ?? "shell.tasks.today")} ·{" "}
            {t("shell.tasks.sortedChronologically")}
          </p>
        </div>
        <Select value={range} onValueChange={(v) => setRange(v as RangeKey)}>
          <SelectTrigger className="w-[190px]">
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            {RANGES.map((r) => (
              <SelectItem key={r.key} value={r.key}>
                {t(r.labelKey)}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
      </div>

      <div className="mt-5 space-y-6">
        {groups.map((g) => {
          const rows = tasks.filter((task) => task.bucket === g.key);
          return (
            <section key={g.key}>
              <div className="flex flex-wrap items-center gap-2">
                <span className={cn("h-2.5 w-2.5 rounded-full ring-4", g.dot, g.ring)} />
                <h4 className="text-sm font-bold uppercase tracking-wider">{t(g.labelKey)}</h4>
                <Badge variant="secondary" className="text-[10px]">
                  {rows.length}
                </Badge>
                <span className="text-[11px] text-muted-foreground">{t(g.hintKey)}</span>
              </div>
              <ul className="mt-3 space-y-2">
                {rows.map((task) => (
                  <TaskRow
                    key={`${g.key}-${task.id}`}
                    task={task}
                    accent={accent}
                    done={doneIds.includes(task.id)}
                    readOnly={readOnly}
                    onComplete={() => complete(task)}
                  />
                ))}
                {rows.length === 0 && (
                  <li className="rounded-xl border border-dashed border-border p-4 text-center text-xs text-muted-foreground">
                    {t("shell.tasks.empty")}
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
