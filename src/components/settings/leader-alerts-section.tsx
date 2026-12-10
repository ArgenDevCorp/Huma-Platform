/**
 * "Alertas al líder" (B13 part C): per-milestone switch, days in advance, send hour and
 * message (HUMA suggested text, an editable copy or any company template), the company
 * probation months, how many people have no leader with a work email, and the recent sends.
 * Owner/admin only; the server functions and the RPCs check the role again.
 */
import { useState } from "react";
import { toast } from "sonner";
import { Card } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";
import { useT } from "@/lib/i18n";
import { useLeaderAlertMutations, useLeaderAlerts } from "@/lib/leader-alerts/hooks";
import {
  LEADER_EVENT_MILESTONES,
  LEADER_MILESTONES,
  LEADER_CATALOG_KEY,
  MAX_LEAD_DAYS,
  MAX_PROBATION_MONTHS,
  formatSentAt,
  type LeaderAlertSetting,
  type LeaderAlertTemplateOption,
  type LeaderAlertsView,
} from "@/lib/leader-alerts/model";

const selectClass =
  "h-9 w-full rounded-md border border-input bg-background px-2 text-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring disabled:opacity-50";

const HOURS = Array.from({ length: 24 }, (_, h) => h);
const SUGGESTED = "suggested";

function optionValue(o: LeaderAlertTemplateOption): string {
  return o.templateId ? `id:${o.templateId}` : `key:${o.sourceKey ?? ""}`;
}

/** Catalog entries (not copied yet) are named in the UI language; company templates by name. */
function optionLabel(o: LeaderAlertTemplateOption, t: ReturnType<typeof useT>["t"]): string {
  if (o.templateId) return o.name;
  const m = LEADER_MILESTONES.find((x) => LEADER_CATALOG_KEY[x] === o.sourceKey);
  return m ? `${t("leaderAlerts.title")}: ${t(`leaderAlerts.milestones.${m}`)}` : o.name;
}

function MilestoneRow({
  setting,
  templates,
}: {
  setting: LeaderAlertSetting;
  templates: LeaderAlertTemplateOption[];
}) {
  const { t } = useT();
  const { save } = useLeaderAlertMutations();
  const busy = save.isPending;
  const id = `leader-${setting.milestone}`;
  const [days, setDays] = useState(String(setting.leadDays));
  const selected = setting.templateId ? `id:${setting.templateId}` : SUGGESTED;

  const commitDays = () => {
    const n = Number(days);
    if (!Number.isInteger(n) || n < 0 || n > MAX_LEAD_DAYS) {
      setDays(String(setting.leadDays));
      toast.error(t("leaderAlerts.invalidLeadDays", { max: MAX_LEAD_DAYS }));
      return;
    }
    if (n !== setting.leadDays) save.mutate({ milestone: setting.milestone, leadDays: n });
  };

  return (
    <div className="grid gap-3 border-b py-4 last:border-b-0 sm:grid-cols-[1fr_auto]">
      <div>
        <Label htmlFor={`${id}-enabled`} className="font-semibold">
          {t(`leaderAlerts.milestones.${setting.milestone}`)}
        </Label>
        <p className="text-xs text-muted-foreground">
          {t(`leaderAlerts.milestoneHints.${setting.milestone}`)}
        </p>
      </div>
      <div className="flex items-center gap-2 sm:justify-end">
        <span className="text-xs text-muted-foreground">{t("leaderAlerts.fields.enabled")}</span>
        <Switch
          id={`${id}-enabled`}
          checked={setting.enabled}
          disabled={busy}
          onCheckedChange={(enabled) => save.mutate({ milestone: setting.milestone, enabled })}
        />
      </div>
      <div className="grid gap-3 sm:col-span-2 sm:grid-cols-[8rem_8rem_1fr]">
        {/* B20: event milestones (onboarding check-in) have no days in advance. */}
        {LEADER_EVENT_MILESTONES.includes(setting.milestone) ? (
          <div aria-hidden="true" />
        ) : (
          <div className="space-y-1">
            <Label htmlFor={`${id}-days`} className="text-xs">
              {t("leaderAlerts.fields.leadDays")}
            </Label>
            <Input
              id={`${id}-days`}
              type="number"
              min={0}
              max={MAX_LEAD_DAYS}
              value={days}
              disabled={busy}
              onChange={(e) => setDays(e.target.value)}
              onBlur={commitDays}
              onKeyDown={(e) => {
                if (e.key === "Enter") e.currentTarget.blur();
              }}
            />
          </div>
        )}
        <div className="space-y-1">
          <Label htmlFor={`${id}-hour`} className="text-xs">
            {t("leaderAlerts.fields.sendHour")}
          </Label>
          <select
            id={`${id}-hour`}
            className={selectClass}
            value={setting.sendHourLocal}
            disabled={busy}
            onChange={(e) =>
              save.mutate({ milestone: setting.milestone, sendHourLocal: Number(e.target.value) })
            }
          >
            {HOURS.map((h) => (
              <option key={h} value={h}>
                {`${String(h).padStart(2, "0")}:00`}
              </option>
            ))}
          </select>
        </div>
        <div className="space-y-1">
          <Label htmlFor={`${id}-template`} className="text-xs">
            {t("leaderAlerts.fields.template")}
          </Label>
          <select
            id={`${id}-template`}
            className={selectClass}
            value={selected}
            disabled={busy}
            onChange={(e) => {
              const v = e.target.value;
              const template =
                v === SUGGESTED
                  ? null
                  : v.startsWith("id:")
                    ? { templateId: v.slice(3) }
                    : { sourceKey: v.slice(4) };
              save.mutate({ milestone: setting.milestone, template });
            }}
          >
            <option value={SUGGESTED}>{t("leaderAlerts.suggestedTemplate")}</option>
            {templates.map((o) => (
              <option key={optionValue(o)} value={optionValue(o)}>
                {optionLabel(o, t)}
              </option>
            ))}
          </select>
        </div>
      </div>
    </div>
  );
}

function ProbationMonths({ view }: { view: LeaderAlertsView }) {
  const { t } = useT();
  const { probation } = useLeaderAlertMutations();
  const [months, setMonths] = useState(String(view.probationMonths));
  const n = Number(months);
  const valid = Number.isInteger(n) && n >= 0 && n <= MAX_PROBATION_MONTHS;
  return (
    <form
      className="flex flex-wrap items-end gap-3"
      onSubmit={(e) => {
        e.preventDefault();
        if (valid) probation.mutate(n);
      }}
    >
      <div className="space-y-1">
        <Label htmlFor="leader-probation-months">{t("leaderAlerts.probation.months")}</Label>
        <Input
          id="leader-probation-months"
          type="number"
          min={0}
          max={MAX_PROBATION_MONTHS}
          className="w-28"
          value={months}
          onChange={(e) => setMonths(e.target.value)}
        />
      </div>
      <Button
        type="submit"
        size="sm"
        disabled={!valid || n === view.probationMonths || probation.isPending}
      >
        {t("leaderAlerts.probation.save")}
      </Button>
      <p className="basis-full text-xs text-muted-foreground">{t("leaderAlerts.probation.hint")}</p>
    </form>
  );
}

function RecentSends({ view }: { view: LeaderAlertsView }) {
  const { t } = useT();
  if (view.recent.length === 0) {
    return <p className="text-sm text-muted-foreground">{t("leaderAlerts.recent.empty")}</p>;
  }
  return (
    <div className="overflow-x-auto">
      <table className="w-full text-sm">
        <thead>
          <tr className="text-left text-xs uppercase text-muted-foreground">
            <th className="py-1 pr-3">{t("leaderAlerts.recent.milestone")}</th>
            <th className="py-1 pr-3">{t("leaderAlerts.recent.employee")}</th>
            <th className="py-1 pr-3">{t("leaderAlerts.recent.leader")}</th>
            <th className="py-1 pr-3">{t("leaderAlerts.recent.date")}</th>
            <th className="py-1">{t("leaderAlerts.recent.sentAt")}</th>
          </tr>
        </thead>
        <tbody>
          {view.recent.map((r) => (
            <tr key={r.id} className="border-t">
              <td className="py-1 pr-3">{t(`leaderAlerts.milestones.${r.milestone}`)}</td>
              <td className="py-1 pr-3">{r.employeeName ?? "—"}</td>
              <td className="py-1 pr-3">{r.managerName ?? "—"}</td>
              <td className="py-1 pr-3">{r.milestoneOn}</td>
              <td className="py-1">{formatSentAt(r.sentAt, view.timezone)}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

export function LeaderAlertsSection() {
  const { t } = useT();
  const query = useLeaderAlerts();
  if (query.isPending) {
    return <p className="text-sm text-muted-foreground">{t("leaderAlerts.loading")}</p>;
  }
  if (query.isError || !query.data) {
    return <p className="text-sm text-destructive">{t("leaderAlerts.error")}</p>;
  }
  const view = query.data;
  return (
    <div className="space-y-4">
      <Card className="p-4">
        <p className="text-xs text-muted-foreground">
          {t("leaderAlerts.timezoneNote", { timezone: view.timezone })}
        </p>
        <p className="mt-1 text-sm">
          {view.withoutLeaderMail > 0
            ? t("leaderAlerts.withoutLeader", { count: view.withoutLeaderMail })
            : t("leaderAlerts.allWithLeader")}
        </p>
        <div className="mt-2">
          {view.settings.map((s) => (
            <MilestoneRow
              key={`${s.milestone}:${s.leadDays}`}
              setting={s}
              templates={view.templates}
            />
          ))}
        </div>
      </Card>
      <Card className="space-y-3 p-4">
        <h4 className="text-sm font-bold uppercase tracking-wider">
          {t("leaderAlerts.probation.title")}
        </h4>
        <ProbationMonths key={view.probationMonths} view={view} />
      </Card>
      <Card className="space-y-3 p-4">
        <h4 className="text-sm font-bold uppercase tracking-wider">
          {t("leaderAlerts.recent.title")}
        </h4>
        <RecentSends view={view} />
      </Card>
    </div>
  );
}
