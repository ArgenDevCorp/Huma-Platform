/**
 * "Mails automáticos" (B4 T6): birthday, anniversary and first-month greetings, automatic
 * signature reminder and the HR notice when a preboarding arrives (owner/admin), plus the own
 * opt-in to that notice (members with onboarding:view). Everything starts disabled. The
 * server functions and the RPCs check the role/permission again.
 */
import { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { Card } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";
import { useT } from "@/lib/i18n";
import { useActiveOrg } from "@/lib/people/hooks";
import { peopleErrorCode } from "@/lib/people/types";
import {
  getEmailAutomationsFn,
  saveEmailAutomationFn,
  setEmailSubscriptionFn,
} from "@/lib/email-automations.functions";
import {
  DATE_AUTOMATIONS,
  ONBOARDING_SECTION_AUTOMATIONS,
  MAX_REMINDER_DAYS,
  MIN_REMINDER_DAYS,
  SUGGESTED_CATALOG_KEY,
  type AutomationSetting,
  type AutomationTemplateOption,
  type DateAutomationType,
  type EmailAutomationsView,
} from "@/lib/email-automations/model";

type SaveInput = Parameters<typeof saveEmailAutomationFn>[0]["data"];

const selectClass =
  "h-9 w-full rounded-md border border-input bg-background px-2 text-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring disabled:opacity-50";

const HOURS = Array.from({ length: 24 }, (_, h) => h);

const keys = { all: (orgId: string | null) => ["email-automations", orgId] as const };

function isDateType(type: string): type is DateAutomationType {
  return (DATE_AUTOMATIONS as readonly string[]).includes(type);
}

function optionValue(o: AutomationTemplateOption): string {
  return o.templateId ? `id:${o.templateId}` : `key:${o.sourceKey ?? ""}`;
}

function useEmailAutomations() {
  const { orgId } = useActiveOrg();
  return useQuery({
    queryKey: keys.all(orgId),
    queryFn: () => getEmailAutomationsFn(),
    enabled: Boolean(orgId),
  });
}

function useSaveAutomation() {
  const { orgId } = useActiveOrg();
  const qc = useQueryClient();
  const { t } = useT();
  return useMutation({
    mutationFn: (data: SaveInput) => saveEmailAutomationFn({ data }),
    onSuccess: (view) => {
      qc.setQueryData(keys.all(orgId), view);
      toast.success(t("settings.automations.saved"));
    },
    onError: (err) => toast.error(t(`settings.automations.errors.${peopleErrorCode(err)}`)),
  });
}

function HourSelect({
  id,
  value,
  disabled,
  onChange,
}: {
  id: string;
  value: number;
  disabled: boolean;
  onChange: (hour: number) => void;
}) {
  return (
    <select
      id={id}
      className={selectClass}
      value={value}
      disabled={disabled}
      onChange={(e) => onChange(Number(e.target.value))}
    >
      {HOURS.map((h) => (
        <option key={h} value={h}>
          {`${String(h).padStart(2, "0")}:00`}
        </option>
      ))}
    </select>
  );
}

function AutomationRow({
  setting,
  templates,
  timezone,
}: {
  setting: AutomationSetting;
  templates: AutomationTemplateOption[];
  timezone: string;
}) {
  const { t } = useT();
  const save = useSaveAutomation();
  const busy = save.isPending;
  const id = `automation-${setting.type}`;
  const [days, setDays] = useState(String(setting.reminderDays));
  const needsTemplate = isDateType(setting.type);

  const selected = setting.templateId
    ? `id:${setting.templateId}`
    : needsTemplate
      ? (() => {
          const suggested = templates.find(
            (o) => o.sourceKey === SUGGESTED_CATALOG_KEY[setting.type as DateAutomationType],
          );
          return suggested ? optionValue(suggested) : "";
        })()
      : "";

  const templateChoice = (value: string): SaveInput["template"] => {
    if (value.startsWith("id:")) return { templateId: value.slice(3) };
    if (value.startsWith("key:")) return { sourceKey: value.slice(4) };
    return null;
  };

  const onToggle = (enabled: boolean) => {
    if (enabled && needsTemplate && !setting.templateId) {
      // First activation: adopt the suggested (or chosen) template in the same save.
      if (!selected) {
        toast.error(t("settings.automations.templateRequired"));
        return;
      }
      save.mutate({ type: setting.type, enabled, template: templateChoice(selected) });
      return;
    }
    save.mutate({ type: setting.type, enabled });
  };

  const commitDays = () => {
    const n = Number(days);
    if (!Number.isInteger(n) || n < MIN_REMINDER_DAYS || n > MAX_REMINDER_DAYS) {
      toast.error(
        t("settings.automations.daysInvalid", { min: MIN_REMINDER_DAYS, max: MAX_REMINDER_DAYS }),
      );
      setDays(String(setting.reminderDays));
      return;
    }
    if (n !== setting.reminderDays) save.mutate({ type: setting.type, reminderDays: n });
  };

  return (
    <div className="space-y-3 border-b border-border py-4 last:border-b-0">
      <div className="flex items-start justify-between gap-4">
        <div>
          <Label htmlFor={id} className="text-sm font-semibold">
            {t(`settings.automations.types.${setting.type}.title`)}
          </Label>
          <p className="mt-0.5 text-xs text-muted-foreground">
            {t(`settings.automations.types.${setting.type}.description`)}
          </p>
        </div>
        <Switch id={id} checked={setting.enabled} disabled={busy} onCheckedChange={onToggle} />
      </div>

      {setting.type !== "preboarding_submitted_hr" && (
        <div className="grid gap-3 sm:grid-cols-2">
          {needsTemplate && (
            <div className="space-y-1">
              <Label htmlFor={`${id}-template`} className="text-xs">
                {t("settings.automations.template")}
              </Label>
              <select
                id={`${id}-template`}
                className={selectClass}
                value={selected}
                disabled={busy}
                onChange={(e) =>
                  save.mutate({ type: setting.type, template: templateChoice(e.target.value) })
                }
              >
                {!selected && <option value="">{t("settings.automations.templateNone")}</option>}
                {templates.map((o) => (
                  <option key={optionValue(o)} value={optionValue(o)}>
                    {o.templateId
                      ? o.name
                      : t("settings.automations.catalogOption", { name: o.name })}
                  </option>
                ))}
              </select>
            </div>
          )}
          {(setting.type === "document_reminder" ||
            setting.type === "onboarding_buddy_reminder") && (
            <div className="space-y-1">
              <Label htmlFor={`${id}-days`} className="text-xs">
                {setting.type === "onboarding_buddy_reminder"
                  ? t("settings.automations.daysAhead")
                  : t("settings.automations.days")}
              </Label>
              <Input
                id={`${id}-days`}
                type="number"
                inputMode="numeric"
                min={MIN_REMINDER_DAYS}
                max={MAX_REMINDER_DAYS}
                className="h-9"
                value={days}
                disabled={busy}
                onChange={(e) => setDays(e.target.value)}
                onBlur={commitDays}
              />
            </div>
          )}
          <div className="space-y-1">
            <Label htmlFor={`${id}-hour`} className="text-xs">
              {t("settings.automations.hour", { timezone })}
            </Label>
            <HourSelect
              id={`${id}-hour`}
              value={setting.sendHourLocal}
              disabled={busy}
              onChange={(h) => save.mutate({ type: setting.type, sendHourLocal: h })}
            />
          </div>
        </div>
      )}
    </div>
  );
}

function SubscriptionCard({ enabled }: { enabled: boolean }) {
  const { t } = useT();
  const { orgId } = useActiveOrg();
  const qc = useQueryClient();
  const mutation = useMutation({
    mutationFn: (value: boolean) => setEmailSubscriptionFn({ data: { enabled: value } }),
    onSuccess: (result) => {
      qc.setQueryData<EmailAutomationsView>(keys.all(orgId), (view) =>
        view ? { ...view, subscription: result } : view,
      );
      toast.success(t("settings.automations.saved"));
    },
    onError: (err) => toast.error(t(`settings.automations.errors.${peopleErrorCode(err)}`)),
  });
  return (
    <Card className="p-5">
      <div className="flex items-start justify-between gap-4">
        <div>
          <Label htmlFor="subscription-preboarding" className="text-sm font-semibold">
            {t("settings.automations.subscription.title")}
          </Label>
          <p className="mt-0.5 text-xs text-muted-foreground">
            {t("settings.automations.subscription.description")}
          </p>
        </div>
        <Switch
          id="subscription-preboarding"
          checked={enabled}
          disabled={mutation.isPending}
          onCheckedChange={(v) => mutation.mutate(v)}
        />
      </div>
    </Card>
  );
}

export function EmailAutomationsSection() {
  const { t } = useT();
  const query = useEmailAutomations();
  if (query.isPending) {
    return <p className="text-sm text-muted-foreground">{t("settings.automations.loading")}</p>;
  }
  if (query.isError || !query.data) {
    return <p className="text-sm text-destructive">{t("settings.automations.loadError")}</p>;
  }
  const { automations, templates, subscription, timezone } = query.data;
  return (
    <div className="space-y-4">
      {automations && (
        <Card className="px-5 py-1">
          {automations
            .filter((s) => !ONBOARDING_SECTION_AUTOMATIONS.includes(s.type))
            .map((s) => (
              <AutomationRow
                key={`${s.type}:${s.reminderDays}`}
                setting={s}
                templates={templates ?? []}
                timezone={timezone}
              />
            ))}
        </Card>
      )}
      {subscription && <SubscriptionCard enabled={subscription.enabled} />}
    </div>
  );
}

/**
 * Ajustes → Onboarding: mail to the person responsible of an onboarding task when it is
 * assigned to them (automation `onboarding_task_assigned`, off by default). Only owner/admin
 * see and change it (the RPC checks again); the rest only see who can change it, since the
 * automations are not readable without that role.
 */
export function OnboardingTaskMailSetting() {
  const { t } = useT();
  const query = useEmailAutomations();
  const save = useSaveAutomation();
  if (query.isPending) {
    return <p className="text-sm text-muted-foreground">{t("settings.automations.loading")}</p>;
  }
  if (query.isError || !query.data) {
    return <p className="text-sm text-destructive">{t("settings.automations.loadError")}</p>;
  }
  const setting = query.data.automations?.find((a) => a.type === "onboarding_task_assigned");
  const id = "automation-onboarding_task_assigned";
  return (
    <Card className="p-5">
      <div className="flex items-start justify-between gap-4">
        <div>
          <Label htmlFor={id} className="text-sm font-semibold">
            {t("settings.automations.types.onboarding_task_assigned.title")}
          </Label>
          <p className="mt-0.5 text-xs text-muted-foreground">
            {t("settings.automations.types.onboarding_task_assigned.description")}
          </p>
          {!setting && (
            <p className="mt-2 text-xs text-muted-foreground">
              {t("settings.automations.onlyAdmins")}
            </p>
          )}
        </div>
        {setting && (
          <Switch
            id={id}
            checked={setting.enabled}
            disabled={save.isPending}
            onCheckedChange={(enabled) =>
              save.mutate({ type: "onboarding_task_assigned", enabled })
            }
          />
        )}
      </div>
    </Card>
  );
}
