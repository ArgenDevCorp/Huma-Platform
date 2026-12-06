/** Group chips of the timeline (only groups whose sources the server sent). */
import { cn } from "@/lib/utils";
import { useT } from "@/lib/i18n";
import type { TimelineKind, TimelineSource } from "@/lib/timeline/types";

export const TIMELINE_GROUPS = [
  "stages",
  "job",
  "data",
  "salary",
  "absences",
  "documents",
  "surveys",
  "milestones",
] as const;
export type TimelineGroup = (typeof TIMELINE_GROUPS)[number];

export function groupOf(kind: TimelineKind): TimelineGroup {
  switch (kind) {
    case "job_changed":
    case "labor_agreement_changed":
      return "job";
    case "profile_updated":
    case "sensitive_updated":
    case "preboarding_submitted":
      return "data";
    case "compensation_changed":
      return "salary";
    case "absence":
    case "absence_request":
      return "absences";
    case "document_sent":
    case "document_signed":
    case "document_declined":
    case "file_added":
    case "document_generated":
      return "documents";
    case "survey_invited":
    case "onboarding_pulse":
      return "surveys";
    case "probation_end":
    case "work_anniversary":
    case "leader_alert_sent":
    case "buddy_changed":
    case "onboarding_step_done":
      return "milestones";
    default:
      return "stages";
  }
}

const GROUP_SOURCES: Record<TimelineGroup, TimelineSource[]> = {
  stages: ["lifecycle"],
  job: ["job", "labor_agreement"],
  data: ["lifecycle", "preboarding"],
  salary: ["compensation"],
  absences: ["absence", "absence_request"],
  documents: ["document", "file", "generated"],
  surveys: ["survey", "onboarding_pulse"],
  milestones: ["milestone", "leader_alert", "onboarding_step"],
};

export function availableGroups(sources: readonly TimelineSource[]): TimelineGroup[] {
  return TIMELINE_GROUPS.filter((g) => GROUP_SOURCES[g].some((s) => sources.includes(s)));
}

export function TimelineFilters({
  groups,
  active,
  onToggle,
}: {
  groups: TimelineGroup[];
  active: ReadonlySet<TimelineGroup>;
  onToggle: (g: TimelineGroup) => void;
}) {
  const { t } = useT();
  return (
    <div
      role="group"
      aria-label={t("timeline.filters.label")}
      className="-mx-1 flex gap-2 overflow-x-auto px-1 pb-1"
    >
      {groups.map((g) => {
        const on = active.has(g);
        return (
          <button
            key={g}
            type="button"
            aria-pressed={on}
            onClick={() => onToggle(g)}
            className={cn(
              "shrink-0 rounded-full border px-3 py-1 text-xs transition-colors",
              on
                ? "border-primary bg-primary text-primary-foreground"
                : "border-border bg-background text-muted-foreground hover:bg-muted",
            )}
          >
            {t(`timeline.filters.${g}`)}
          </button>
        );
      })}
    </div>
  );
}
