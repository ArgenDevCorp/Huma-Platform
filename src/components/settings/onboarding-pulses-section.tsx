/**
 * "Check-ins de onboarding" (B20 T6): turn the identified pulses on/off, days per audience (at
 * most one per stage), send hour, reminder, window, overdue escalation and the HR digest.
 * Visible with onboarding:view (read only), editable with onboarding:edit; the server function
 * and the RPC check again. Shows the honest limits of decision 5 and the coexistence warning
 * with the anonymous first-month survey (decision 9).
 */
import { useEffect, useMemo, useState } from "react";
import { Link } from "@tanstack/react-router";
import { toast } from "sonner";
import { Card } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";
import { useT } from "@/lib/i18n";
import { useModuleAccess } from "@/lib/people/hooks";
import { peopleErrorCode } from "@/lib/people/types";
import { pulseStage } from "@/lib/onboarding-pulses/catalog";
import { usePulseMutations, usePulseSettings } from "@/lib/onboarding-pulses/hooks";
import type { PulseSettings } from "@/lib/onboarding-pulses/types";
import { settingsGroupPath } from "@/lib/settings/groups";
import { useSaveSurveySettings, useSurveySettings } from "@/lib/surveys/hooks";

type Draft = Omit<PulseSettings, "exists" | "enabledAt" | "updatedAt">;
type OffsetKey = "newHireOffsets" | "buddyOffsets" | "managerOffsets";

const HOURS = Array.from({ length: 24 }, (_, h) => h);

/** "7, 30, 90" → [7, 30, 90]; null when a value is not an integer. */
export function parseOffsets(text: string): number[] | null {
  const parts = text
    .split(/[\s,;]+/)
    .map((p) => p.trim())
    .filter(Boolean);
  const out: number[] = [];
  for (const p of parts) {
    if (!/^\d{1,3}$/.test(p)) return null;
    out.push(Number(p));
  }
  return out;
}

/** Same rules as `private.pulse_offsets_valid` (the database is the authority). */
export function offsetsValid(offsets: number[], windowDays: number, min: number): boolean {
  if (offsets.length > 3) return false;
  let prev = 0;
  const stages = new Set<string>();
  for (const v of offsets) {
    if (v < min || v > 180 || v > windowDays || v <= prev) return false;
    const stage = pulseStage(v);
    if (stages.has(stage)) return false;
    stages.add(stage);
    prev = v;
  }
  return true;
}

function toDraft(s: PulseSettings): Draft {
  const { exists: _e, enabledAt: _a, updatedAt: _u, ...rest } = s;
  return rest;
}

export function OnboardingPulsesSection() {
  const { t } = useT();
  const access = useModuleAccess();
  const canEdit = access.onboarding === "edit";
  const settings = usePulseSettings(access.onboarding !== "none");
  const { save } = usePulseMutations();
  const surveys = useSurveySettings(access.surveys !== "none");
  const saveSurveys = useSaveSurveySettings();

  const [draft, setDraft] = useState<Draft | null>(null);
  const [offsetText, setOffsetText] = useState<Record<OffsetKey, string>>({
    newHireOffsets: "",
    buddyOffsets: "",
    managerOffsets: "",
  });

  useEffect(() => {
    if (!settings.data) return;
    setDraft(toDraft(settings.data));
    setOffsetText({
      newHireOffsets: settings.data.newHireOffsets.join(", "),
      buddyOffsets: settings.data.buddyOffsets.join(", "),
      managerOffsets: settings.data.managerOffsets.join(", "),
    });
  }, [settings.data]);

  const parsed = useMemo(() => {
    const out: Partial<Record<OffsetKey, number[] | null>> = {};
    for (const k of Object.keys(offsetText) as OffsetKey[]) out[k] = parseOffsets(offsetText[k]);
    return out as Record<OffsetKey, number[] | null>;
  }, [offsetText]);

  if (settings.isError) {
    return (
      <Card className="space-y-3 p-5 text-sm">
        <p className="text-muted-foreground">{t("onboardingPulses.settings.loadError")}</p>
        <Button variant="outline" size="sm" onClick={() => settings.refetch()}>
          {t("onboardingPulses.settings.retry")}
        </Button>
      </Card>
    );
  }
  if (!settings.data || !draft) {
    return (
      <Card className="p-5 text-sm text-muted-foreground">
        {t("onboardingPulses.settings.loading")}
      </Card>
    );
  }

  const windowDays = draft.windowDays;
  const offsetError = (k: OffsetKey): boolean => {
    const v = parsed[k];
    return v === null || !offsetsValid(v, windowDays, k === "managerOffsets" ? 15 : 1);
  };
  const invalid = (Object.keys(parsed) as OffsetKey[]).some(offsetError);

  const newHire = parsed.newHireOffsets ?? [];
  const overlapsSurvey =
    surveys.data?.lifecycleOnboardingEnabled === true &&
    draft.enabled &&
    newHire.some((d) => d >= 25 && d <= 35);

  const set = <K extends keyof Draft>(key: K, value: Draft[K]) =>
    setDraft((d) => (d ? { ...d, [key]: value } : d));

  const submit = () => {
    if (invalid) {
      toast.error(t("onboardingPulses.settings.invalidOffsets"));
      return;
    }
    save.mutate(
      {
        ...draft,
        newHireOffsets: parsed.newHireOffsets ?? [],
        buddyOffsets: parsed.buddyOffsets ?? [],
        managerOffsets: parsed.managerOffsets ?? [],
      },
      {
        onSuccess: () => toast.success(t("onboardingPulses.settings.saved")),
        onError: (e) => {
          const code = peopleErrorCode(e);
          toast.error(
            t(
              `onboardingPulses.errors.${code === "forbidden" || code === "invalid" ? code : "failed"}`,
            ),
          );
        },
      },
    );
  };

  const numberField = (
    key: "reminderAfterDays" | "windowDays" | "overdueEscalationDays",
    min: number,
    max: number,
  ) => (
    <div className="space-y-1">
      <Label htmlFor={`pulse-${key}`} className="text-xs">
        {t(`onboardingPulses.settings.fields.${key}`)}
      </Label>
      <Input
        id={`pulse-${key}`}
        type="number"
        min={min}
        max={max}
        value={draft[key]}
        disabled={!canEdit}
        onChange={(e) => {
          const n = Math.trunc(Number(e.target.value));
          if (Number.isFinite(n)) set(key, Math.min(max, Math.max(min, n)));
        }}
      />
    </div>
  );

  const hourField = (key: "sendHourLocal" | "digestHourLocal") => (
    <div className="space-y-1">
      <Label htmlFor={`pulse-${key}`} className="text-xs">
        {t(`onboardingPulses.settings.fields.${key}`)}
      </Label>
      <select
        id={`pulse-${key}`}
        className="h-9 w-full rounded-md border bg-background px-2 text-sm"
        value={draft[key]}
        disabled={!canEdit}
        onChange={(e) => set(key, Number(e.target.value))}
      >
        {HOURS.map((h) => (
          <option key={h} value={h}>
            {String(h).padStart(2, "0")}:00
          </option>
        ))}
      </select>
    </div>
  );

  return (
    <Card className="space-y-5 p-5 text-sm">
      <div className="space-y-2 rounded-lg border border-amber-500/40 bg-amber-500/5 p-3">
        <p className="font-semibold">{t("onboardingPulses.settings.identifiedTitle")}</p>
        <p className="text-muted-foreground">{t("onboardingPulses.settings.identifiedBody")}</p>
        <p className="text-muted-foreground">{t("onboardingPulses.settings.editLimit")}</p>
        <p className="text-muted-foreground">{t("onboardingPulses.settings.helpByMail")}</p>
      </div>

      {/* OPS-11: the anonymous first-month survey is configured in Ajustes → Encuestas. */}
      {access.surveys !== "none" && (
        <p className="text-muted-foreground">
          {t("onboardingPulses.settings.surveyLinkHint")}{" "}
          <Link
            to={settingsGroupPath("surveys")}
            className="font-medium text-primary underline underline-offset-2"
          >
            {t("onboardingPulses.settings.surveyLink")}
          </Link>
        </p>
      )}

      <div className="flex items-center justify-between gap-4">
        <div>
          <Label htmlFor="pulse-enabled" className="font-medium">
            {t("onboardingPulses.settings.fields.enabled")}
          </Label>
          <p className="text-xs text-muted-foreground">
            {t("onboardingPulses.settings.enabledHint")}
          </p>
        </div>
        <Switch
          id="pulse-enabled"
          checked={draft.enabled}
          disabled={!canEdit}
          onCheckedChange={(v) => set("enabled", v)}
        />
      </div>

      <div className="grid gap-3 sm:grid-cols-3">
        {(["newHireOffsets", "buddyOffsets", "managerOffsets"] as const).map((k) => (
          <div key={k} className="space-y-1">
            <Label htmlFor={`pulse-${k}`} className="text-xs">
              {t(`onboardingPulses.settings.fields.${k}`)}
            </Label>
            <Input
              id={`pulse-${k}`}
              value={offsetText[k]}
              disabled={!canEdit}
              aria-invalid={offsetError(k) || undefined}
              placeholder={t("onboardingPulses.settings.offsetsPlaceholder")}
              onChange={(e) => setOffsetText((o) => ({ ...o, [k]: e.target.value }))}
            />
          </div>
        ))}
      </div>
      <p className="text-xs text-muted-foreground">{t("onboardingPulses.settings.offsetsHint")}</p>

      <div className="grid gap-3 sm:grid-cols-4">
        {hourField("sendHourLocal")}
        {numberField("reminderAfterDays", 0, 7)}
        {numberField("windowDays", 30, 180)}
        {numberField("overdueEscalationDays", 0, 30)}
      </div>

      <div className="flex flex-wrap items-end justify-between gap-4 border-t pt-4">
        <div className="flex items-center gap-3">
          <Switch
            id="pulse-digest"
            checked={draft.digestEnabled}
            disabled={!canEdit}
            onCheckedChange={(v) => set("digestEnabled", v)}
          />
          <Label htmlFor="pulse-digest">
            {t("onboardingPulses.settings.fields.digestEnabled")}
          </Label>
        </div>
        <div className="w-40">{hourField("digestHourLocal")}</div>
      </div>

      {overlapsSurvey && (
        <div className="space-y-2 rounded-lg border p-3" role="status">
          <p>{t("onboardingPulses.settings.surveyOverlap")}</p>
          <p className="text-xs text-muted-foreground">
            {t("onboardingPulses.settings.surveyRecommendation")}
          </p>
          {access.surveys === "edit" ? (
            <Button
              variant="outline"
              size="sm"
              disabled={saveSurveys.isPending}
              onClick={() =>
                saveSurveys.mutate(
                  { lifecycleOnboardingEnabled: false },
                  { onSuccess: () => toast.success(t("onboardingPulses.settings.surveyOff")) },
                )
              }
            >
              {t("onboardingPulses.settings.turnOffSurvey")}
            </Button>
          ) : (
            <p className="text-xs text-muted-foreground">
              {t("onboardingPulses.settings.surveyNoPermission")}
            </p>
          )}
        </div>
      )}

      <p className="text-xs text-muted-foreground">{t("onboardingPulses.settings.quotaNote")}</p>

      {/* Read-only viewers get the page notice (Ajustes → Onboarding). */}
      {canEdit && (
        <div className="flex justify-end">
          <Button onClick={submit} disabled={save.isPending || invalid}>
            {save.isPending
              ? t("onboardingPulses.settings.saving")
              : t("onboardingPulses.settings.save")}
          </Button>
        </div>
      )}
    </Card>
  );
}
