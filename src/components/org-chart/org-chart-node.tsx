import { ChevronDown, ChevronUp } from "lucide-react";
import { useT } from "@/lib/i18n";
import type { LaidOutNode } from "@/lib/org-chart/tree";
import { cn } from "@/lib/utils";

export const NODE_WIDTH = 224;
export const NODE_HEIGHT = 96;

type Props = {
  item: LaidOutNode;
  dimmed: boolean;
  highlighted: boolean;
  canOpen: boolean;
  onOpen: (id: string) => void;
  onToggle: (id: string) => void;
};

/** One person box: name, position, area and location, initials and direct reports. */
export function OrgChartNode({ item, dimmed, highlighted, canOpen, onOpen, onToggle }: Props) {
  const { t } = useT();
  const { person, reports } = item.node;
  const words = person.fullName.split(/\s+/).filter(Boolean);
  const initials =
    `${words[0]?.[0] ?? ""}${words.length > 1 ? words[words.length - 1][0] : ""}`.toUpperCase();
  const expanded = item.shownChildren > 0;
  const subtitle = [person.departmentName, person.location].filter(Boolean).join(" · ");

  const body = (
    <>
      <span
        aria-hidden
        className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-lima text-xs font-semibold text-ciruela"
      >
        {initials}
      </span>
      <span className="min-w-0 flex-1">
        <span className="block truncate text-sm font-semibold" title={person.fullName}>
          {person.fullName}
        </span>
        <span
          className="block truncate text-xs text-muted-foreground"
          title={person.position || undefined}
        >
          {person.position || t("orgChart.node.noPosition")}
        </span>
        <span
          className="block truncate text-[11px] text-muted-foreground"
          title={subtitle || undefined}
        >
          {subtitle}
        </span>
      </span>
    </>
  );

  return (
    <div
      data-org-node={person.id}
      className={cn(
        "absolute flex flex-col rounded-md border bg-card shadow-sm transition-opacity",
        highlighted ? "border-primary ring-2 ring-primary" : "border-border",
        dimmed && "opacity-45",
      )}
      style={{ left: item.x, top: item.y, width: NODE_WIDTH, height: NODE_HEIGHT }}
    >
      {canOpen ? (
        <button
          type="button"
          onClick={() => onOpen(person.id)}
          aria-label={t("orgChart.node.open", { name: person.fullName })}
          className="flex min-h-0 flex-1 items-center gap-2.5 rounded-t-md px-3 pt-2 text-left hover:bg-muted/60 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary"
        >
          {body}
        </button>
      ) : (
        <div className="flex min-h-0 flex-1 items-center gap-2.5 px-3 pt-2">{body}</div>
      )}
      <div className="flex h-7 items-center justify-between border-t border-border/60 px-3 text-[11px] text-muted-foreground">
        <span>{reports > 0 ? t("orgChart.node.reports", { count: reports }) : ""}</span>
        {reports > 0 && (
          <button
            type="button"
            onClick={() => onToggle(person.id)}
            aria-expanded={expanded}
            aria-label={t(expanded ? "orgChart.node.collapse" : "orgChart.node.expand", {
              name: person.fullName,
            })}
            className="rounded p-0.5 hover:bg-muted focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary"
          >
            {expanded ? <ChevronUp className="h-4 w-4" /> : <ChevronDown className="h-4 w-4" />}
          </button>
        )}
      </div>
    </div>
  );
}
