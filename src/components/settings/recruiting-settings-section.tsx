import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { ArrowDown, ArrowUp, Ellipsis, Plus, Trash2 } from "lucide-react";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { toast } from "sonner";
import { useId, useState, type ReactNode } from "react";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";
import { Textarea } from "@/components/ui/textarea";
import { useT } from "@/lib/i18n";
import { PublicLinkField } from "@/components/recruiting/public-link";
import { RecruitingApiSection } from "@/components/settings/recruiting-api-section";
import { PortalSettingsSection } from "@/components/settings/recruiting-portal-settings";
import { SaveBar, SectionError } from "@/components/recruiting/recruiting-ui";
import { careersPath } from "@/lib/recruiting/public-links";
import {
  listRejectionReasonsFn,
  saveRejectionReasonsFn,
} from "@/lib/recruiting-applications.functions";
import {
  deleteRecruitingSubjectFn,
  exportRecruitingSubjectFn,
  getDefaultPrivacyNoticeFn,
  resumePublicApplyFn,
  saveDefaultPrivacyNoticeFn,
  saveRecruitingSettingsFn,
  type RecruitingSettings,
} from "@/lib/recruiting-settings.functions";
import { removableReason } from "@/lib/recruiting/rejection-reasons";
import { defaultNoticeValid, PRIVACY_NOTICE_MAX } from "@/lib/recruiting/privacy-notice";
import { recruitingApplicationKeys } from "@/lib/recruiting/application-queries";
import { recruitingApiVisible } from "@/lib/recruiting/api-visibility";
import {
  recruitingApiQueryOptions,
  recruitingSettingsQueryOptions,
} from "@/lib/recruiting/settings-queries";
import type { RejectionReason } from "@/lib/recruiting/application-schemas";
import atsApplicationEn from "@/locales/en/atsApplication";
import atsApplicationEs from "@/locales/es/atsApplication";

type Props = {
  orgId: string;
  userId: string;
  /** Section frame (title and description), rendered only when there is something to show. */
  frame: (children: ReactNode) => ReactNode;
};

const anchorClass = "scroll-mt-24";

/**
 * Selección settings for owners and admins. The pilot switch itself is managed by HUMA during
 * the pilot. With the pilot off only the data requests stay, and only while the company still
 * has Selección data (it is kept until the retention purge). The pause banner goes first: it is
 * where the "postulaciones pausadas" notice and mail land.
 */
export function RecruitingSettingsSection({ orgId, userId, frame }: Props) {
  const { t } = useT();
  const settings = useQuery(recruitingSettingsQueryOptions(orgId, userId));
  const api = useQuery(recruitingApiQueryOptions(orgId));
  // The API block (and its #api anchor) only where it renders; its own error stays visible.
  const showApi = api.isError || recruitingApiVisible(api.data);
  // ATS-10: hidden only while loading or when the server says null (no permission). A failed
  // load shows an error with a retry; a failed refetch keeps the data already on screen.
  if (settings.isPending) return null;
  if (!settings.data) {
    if (!settings.isError) return null;
    return frame(
      <SectionError
        message={t("atsUi.settings.loadError")}
        retrying={settings.isFetching}
        onRetry={() => void settings.refetch()}
      />,
    );
  }
  const data = settings.data;
  if (!data.enabled) {
    if (!data.hasData) return null;
    return frame(
      <div className="space-y-4">
        <p className="max-w-2xl text-sm text-muted-foreground">{t("ats.settings.pilotOff")}</p>
        <div id="data-requests" className={anchorClass}>
          <DataRequests orgId={orgId} />
        </div>
      </div>,
    );
  }
  return frame(
    <div className="space-y-8">
      {data.publicApplyPausedUntil && (
        <PublicApplyPause
          orgId={orgId}
          until={data.publicApplyPausedUntil}
          dailyCap={data.publicApplyPauseReason === "daily_cap"}
          timeZone={data.timezone}
        />
      )}
      <div id="general" className={anchorClass}>
        <GeneralSettings key={formKey(data)} orgId={orgId} initial={data} />
      </div>
      <div id="privacy-notice" className={anchorClass}>
        <DefaultPrivacyNotice orgId={orgId} />
      </div>
      <div id="portal" className={anchorClass}>
        <PortalSettingsSection orgId={orgId} />
      </div>
      <div id="reasons" className={anchorClass}>
        <RejectionReasonsEditor orgId={orgId} />
      </div>
      {showApi && (
        <div id="api" className={anchorClass}>
          <RecruitingApiSection orgId={orgId} />
        </div>
      )}
      <div id="data-requests" className={anchorClass}>
        <DataRequests orgId={orgId} />
      </div>
    </div>,
  );
}

/**
 * ATS-13: the company default privacy notice, prefilled into the form of every new vacancy.
 * Its own query and form (not part of the general settings, so saving it never remounts them).
 */
function DefaultPrivacyNotice({ orgId }: { orgId: string }) {
  const { t } = useT();
  const prefix = useId();
  const queryClient = useQueryClient();
  const notice = useQuery({
    queryKey: ["recruiting-default-privacy", orgId],
    queryFn: () => getDefaultPrivacyNoticeFn({ data: { orgId } }),
    retry: false,
  });
  const [draft, setDraft] = useState<string>();
  const saved = notice.data ?? "";
  const value = draft ?? saved;
  const dirty = draft !== undefined && draft.trim() !== saved;
  const valid = defaultNoticeValid(value);
  const save = useMutation({
    mutationFn: () => saveDefaultPrivacyNoticeFn({ data: { orgId, notice: value } }),
    onSuccess: async () => {
      toast.success(t("atsUi.settings.privacySaved"));
      setDraft(undefined);
      await queryClient.invalidateQueries({ queryKey: ["recruiting-default-privacy", orgId] });
    },
  });
  return (
    <section aria-labelledby={`${prefix}-title`} className="space-y-4 rounded-lg border p-5">
      <div className="space-y-1">
        <h3 id={`${prefix}-title`} className="text-lg font-semibold">
          {t("atsUi.settings.privacyTitle")}
        </h3>
        <p className="text-sm text-muted-foreground">{t("atsUi.settings.privacyDescription")}</p>
      </div>
      {notice.isPending ? (
        <p role="status">{t("ats.common.loading")}</p>
      ) : notice.isError ? (
        <SectionError
          message={t("atsUi.settings.loadError")}
          retrying={notice.isFetching}
          onRetry={() => void notice.refetch()}
        />
      ) : (
        <form
          className="space-y-4"
          onSubmit={(event) => {
            event.preventDefault();
            if (valid && !save.isPending) save.mutate();
          }}
        >
          <div className="grid gap-1.5">
            <Label htmlFor={`${prefix}-text`}>{t("atsUi.settings.privacyLabel")}</Label>
            <Textarea
              id={`${prefix}-text`}
              rows={6}
              maxLength={PRIVACY_NOTICE_MAX}
              aria-describedby={`${prefix}-hint`}
              aria-invalid={!valid}
              value={value}
              onChange={(event) => setDraft(event.target.value)}
            />
            <p id={`${prefix}-hint`} className="text-xs text-muted-foreground">
              {t("atsUi.settings.privacyHint")}
            </p>
          </div>
          {!valid && (
            <p role="alert" className="text-sm text-destructive">
              {t("atsUi.settings.privacyTooLong")}
            </p>
          )}
          {save.isError && (
            <p role="alert" className="text-sm text-destructive">
              {t("ats.settings.saveError")}
            </p>
          )}
          <SaveBar
            dirty={dirty}
            pending={save.isPending}
            disabled={!valid}
            label={save.isPending ? t("atsUi.common.saving") : t("atsUi.common.saveChanges")}
            hint={dirty ? t("atsUi.common.unsaved") : undefined}
            extra={
              dirty && (
                <Button type="button" variant="ghost" onClick={() => setDraft(undefined)}>
                  {t("atsUi.settings.discardChanges")}
                </Button>
              )
            }
          />
        </form>
      )}
    </section>
  );
}

/**
 * Remounts the form only when a saved (editable) value changes: the pause fields come and go
 * on their own (resume, end of the pause, refetch on focus) and must not drop unsaved edits.
 */
function formKey({
  publicApplyPausedUntil: _until,
  publicApplyPauseReason: _reason,
  ...editable
}: RecruitingSettings) {
  return JSON.stringify(editable);
}

function GeneralSettings({ orgId, initial }: { orgId: string; initial: RecruitingSettings }) {
  const { t } = useT();
  const prefix = useId();
  const queryClient = useQueryClient();
  const saved = {
    publicCareersEnabled: initial.publicCareersEnabled,
    publicApplyEnabled: initial.publicApplyEnabled,
    rejectionMailEnabled: initial.rejectionMailEnabled,
    interviewMailEnabled: initial.interviewMailEnabled,
    retentionDays: initial.retentionDays === null ? "" : String(initial.retentionDays),
  };
  const [value, setValue] = useState(saved);
  const dirty = JSON.stringify(value) !== JSON.stringify(saved);
  const days = value.retentionDays.trim() === "" ? null : Number(value.retentionDays);
  const daysValid = days === null || (Number.isInteger(days) && days >= 30 && days <= 3650);
  const save = useMutation({
    mutationFn: () =>
      saveRecruitingSettingsFn({
        data: {
          orgId,
          publicCareersEnabled: value.publicCareersEnabled,
          publicApplyEnabled: value.publicCareersEnabled && value.publicApplyEnabled,
          rejectionMailEnabled: value.rejectionMailEnabled,
          interviewMailEnabled: value.interviewMailEnabled,
          retentionDays: days,
        },
      }),
    onSuccess: async () => {
      toast.success(t("atsUi.common.saved"));
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: ["recruiting-settings", orgId] }),
        // The jobs list and the posting editor read whether the portal is on from here.
        queryClient.invalidateQueries({ queryKey: ["recruiting-public-links", orgId] }),
        // The portal section shows the sitemap only while the portal is on.
        queryClient.invalidateQueries({ queryKey: ["recruiting-portal-settings", orgId] }),
      ]);
    },
  });
  const toggle = (
    key:
      | "publicCareersEnabled"
      | "publicApplyEnabled"
      | "rejectionMailEnabled"
      | "interviewMailEnabled",
  ) =>
    function onChange(checked: boolean) {
      setValue((current) => ({ ...current, [key]: checked }));
    };

  return (
    <form
      className="grid gap-5 rounded-lg border p-5"
      onSubmit={(event) => {
        event.preventDefault();
        if (daysValid && !save.isPending) save.mutate();
      }}
    >
      <h3 className="text-lg font-semibold">{t("ats.settings.generalTitle")}</h3>
      <SwitchRow
        id={`${prefix}-careers`}
        label={t("ats.settings.careers")}
        hint={t("ats.settings.careersHint", { url: `/careers/${initial.orgSlug}` })}
        checked={value.publicCareersEnabled}
        onChange={toggle("publicCareersEnabled")}
      />
      {initial.publicCareersEnabled ? (
        <div className="grid gap-1.5">
          <PublicLinkField label={t("ats.links.careersUrl")} path={careersPath(initial.orgSlug)} />
          <p className="text-xs text-muted-foreground">{t("ats.links.careersEmptyHint")}</p>
        </div>
      ) : (
        <p className="-mt-2 text-xs text-muted-foreground">{t("ats.links.careersEnableHint")}</p>
      )}
      <SwitchRow
        id={`${prefix}-apply`}
        indent
        label={t("ats.settings.apply")}
        hint={
          value.publicCareersEnabled
            ? t("atsUi.settings.applyHint")
            : t("atsUi.settings.dependsOnPortal")
        }
        checked={value.publicCareersEnabled && value.publicApplyEnabled}
        disabled={!value.publicCareersEnabled}
        onChange={toggle("publicApplyEnabled")}
      />
      <SwitchRow
        id={`${prefix}-mail`}
        label={t("ats.settings.rejectionMail")}
        hint={t("ats.settings.rejectionMailHint")}
        checked={value.rejectionMailEnabled}
        onChange={toggle("rejectionMailEnabled")}
      />
      <SwitchRow
        id={`${prefix}-interview-mail`}
        label={t("ats.settings.interviewMail")}
        hint={t("ats.settings.interviewMailHint")}
        checked={value.interviewMailEnabled}
        onChange={toggle("interviewMailEnabled")}
      />
      {value.interviewMailEnabled && initial.interviewMailStale && (
        <p role="status" className="-mt-2 text-xs text-amber-700">
          {t("ats.settings.interviewMailStale")}
        </p>
      )}
      {value.interviewMailEnabled && initial.emailSandbox && (
        <p className="-mt-2 text-xs text-muted-foreground">
          {t("ats.settings.interviewMailSandbox")}
        </p>
      )}
      <div className="grid gap-1.5">
        <Label htmlFor={`${prefix}-retention`}>{t("ats.settings.retention")}</Label>
        <Input
          id={`${prefix}-retention`}
          inputMode="numeric"
          className="max-w-40"
          placeholder={String(initial.defaultRetentionDays)}
          aria-describedby={`${prefix}-retention-hint`}
          aria-invalid={!daysValid}
          value={value.retentionDays}
          onChange={(event) =>
            setValue((current) => ({ ...current, retentionDays: event.target.value }))
          }
        />
        <p id={`${prefix}-retention-hint`} className="text-xs text-muted-foreground">
          {t("ats.settings.retentionHint", { days: String(initial.defaultRetentionDays) })}
        </p>
      </div>
      {!daysValid && (
        <p role="alert" className="text-sm text-destructive">
          {t("ats.settings.retentionInvalid")}
        </p>
      )}
      {save.isError && (
        <p role="alert" className="text-sm text-destructive">
          {t("ats.settings.saveError")}
        </p>
      )}
      <SaveBar
        dirty={dirty}
        pending={save.isPending}
        disabled={!daysValid}
        label={save.isPending ? t("atsUi.common.saving") : t("atsUi.common.saveChanges")}
        hint={dirty ? t("atsUi.common.unsaved") : undefined}
      />
    </form>
  );
}

/**
 * Public applications paused by the abuse protection. An unusual volume can be resumed by owners
 * and admins; the daily mail cap cannot (it refuses until 00:00 UTC anyway), so it only says when
 * it reopens.
 */
function PublicApplyPause({
  orgId,
  until,
  dailyCap,
  timeZone,
}: {
  orgId: string;
  until: string;
  dailyCap: boolean;
  timeZone: string | null;
}) {
  const { t, lang } = useT();
  const queryClient = useQueryClient();
  const resume = useMutation({
    mutationFn: () => resumePublicApplyFn({ data: { orgId } }),
    onSuccess: async () => {
      toast.success(t("ats.settings.applyResumed"));
      await queryClient.invalidateQueries({ queryKey: ["recruiting-settings", orgId] });
    },
    onError: () => toast.error(t("ats.settings.saveError")),
  });
  const date = formatPauseEnd(until, lang, timeZone);
  return (
    <div
      role="status"
      className="flex flex-col items-start gap-3 rounded-lg border border-amber-300 sm:flex-row sm:items-center bg-amber-50 p-3 text-sm text-amber-900 dark:border-amber-800 dark:bg-amber-950 dark:text-amber-100"
    >
      <p className="min-w-0 sm:flex-1">
        {t(dailyCap ? "ats.settings.applyPausedDailyCap" : "ats.settings.applyPaused", { date })}
      </p>
      {!dailyCap && (
        <Button
          type="button"
          size="sm"
          variant="outline"
          disabled={resume.isPending}
          onClick={() => resume.mutate()}
        >
          {t("ats.settings.applyResume")}
        </Button>
      )}
    </div>
  );
}

/** End of the pause in the company time zone, with the zone named (e.g. "10/12/26, 18:00 GMT-3"). */
function formatPauseEnd(iso: string, lang: string, timeZone: string | null) {
  const options: Intl.DateTimeFormatOptions = {
    day: "2-digit",
    month: "2-digit",
    year: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    timeZoneName: "short",
    ...(lang === "en" ? {} : { hourCycle: "h23" as const }),
  };
  const locale = lang === "en" ? "en-US" : "es-AR";
  try {
    return new Intl.DateTimeFormat(locale, { ...options, timeZone: timeZone ?? undefined }).format(
      new Date(iso),
    );
  } catch {
    return new Intl.DateTimeFormat(locale, options).format(new Date(iso));
  }
}

function SwitchRow(props: {
  id: string;
  label: string;
  hint: string;
  checked: boolean;
  disabled?: boolean;
  indent?: boolean;
  onChange: (checked: boolean) => void;
}) {
  return (
    <div
      className={
        props.indent
          ? "ml-4 flex items-start justify-between gap-4 border-l-2 pl-4"
          : "flex items-start justify-between gap-4"
      }
    >
      <div className="space-y-1">
        <Label htmlFor={props.id}>{props.label}</Label>
        <p id={`${props.id}-hint`} className="text-xs text-muted-foreground">
          {props.hint}
        </p>
      </div>
      <Switch
        id={props.id}
        aria-describedby={`${props.id}-hint`}
        checked={props.checked}
        disabled={props.disabled}
        onCheckedChange={props.onChange}
      />
    </div>
  );
}

type DraftReason = { code: string; label: string; active: boolean; builtin: boolean };

function RejectionReasonsEditor({ orgId }: { orgId: string }) {
  const { t, lang } = useT();
  const prefix = useId();
  const queryClient = useQueryClient();
  const builtinLabels = (lang === "es" ? atsApplicationEs : atsApplicationEn).reasons as Record<
    string,
    string
  >;
  const reasons = useQuery({
    queryKey: recruitingApplicationKeys.rejectionReasons(orgId),
    queryFn: () => listRejectionReasonsFn({ data: { orgId } }),
    retry: false,
  });
  const [draft, setDraft] = useState<DraftReason[]>();
  const toDraft = (rows: readonly RejectionReason[]): DraftReason[] =>
    rows.map((row) => ({
      code: row.code,
      label: row.label ?? "",
      active: row.active,
      builtin: row.builtin,
    }));
  const value = draft ?? toDraft(reasons.data ?? []);
  const savedCodes = (reasons.data ?? []).map((row) => row.code);
  const change = (next: DraftReason[]) => setDraft(next);
  const dirty =
    draft !== undefined && JSON.stringify(draft) !== JSON.stringify(toDraft(reasons.data ?? []));
  const move = (index: number, offset: number) => {
    const next = [...value];
    const [row] = next.splice(index, 1);
    next.splice(index + offset, 0, row);
    change(next);
  };
  const valid = value.every((row) => row.builtin || row.label.trim().length > 0);
  const save = useMutation({
    mutationFn: () =>
      saveRejectionReasonsFn({
        data: {
          orgId,
          reasons: value.map((row) => ({
            code: row.code,
            label: row.label.trim() || null,
            active: row.code === "other" ? true : row.active,
          })),
        },
      }),
    onSuccess: async () => {
      toast.success(t("atsUi.common.saved"));
      setDraft(undefined);
      await queryClient.invalidateQueries({
        queryKey: recruitingApplicationKeys.rejectionReasons(orgId),
      });
    },
  });

  return (
    <section aria-labelledby={`${prefix}-title`} className="space-y-4 rounded-lg border p-5">
      <div className="space-y-1">
        <h3 id={`${prefix}-title`} className="text-lg font-semibold">
          {t("ats.settings.reasonsTitle")}
        </h3>
        <p className="text-sm text-muted-foreground">{t("ats.settings.reasonsDescription")}</p>
      </div>
      {reasons.isPending && <p role="status">{t("ats.common.loading")}</p>}
      {reasons.isError && (
        <SectionError
          message={t("ats.settings.reasonsLoadError")}
          retrying={reasons.isFetching}
          onRetry={() => void reasons.refetch()}
        />
      )}
      {reasons.isSuccess && (
        <form
          className="space-y-4"
          onSubmit={(event) => {
            event.preventDefault();
            if (valid && !save.isPending) save.mutate();
          }}
        >
          <ol className="grid gap-2">
            {value.map((row, index) => {
              const id = `${prefix}-${row.code}`;
              return (
                <li
                  key={row.code}
                  className="flex items-center gap-3 rounded-lg border bg-card px-3 py-2"
                >
                  <Input
                    id={`${id}-label`}
                    aria-label={t("atsUi.settings.reasonName")}
                    className="min-w-0 flex-1"
                    maxLength={120}
                    required={!row.builtin}
                    placeholder={
                      row.builtin ? builtinLabels[row.code] : t("ats.settings.customReason")
                    }
                    value={row.label}
                    onChange={(event) =>
                      change(
                        value.map((entry, at) =>
                          at === index ? { ...entry, label: event.target.value } : entry,
                        ),
                      )
                    }
                  />
                  {row.builtin && (
                    <span className="hidden text-xs text-muted-foreground sm:inline">
                      {t("atsUi.settings.builtIn")}
                    </span>
                  )}
                  <Switch
                    id={`${id}-active`}
                    aria-label={t("atsUi.settings.reasonActive", {
                      name:
                        row.label ||
                        (row.builtin ? builtinLabels[row.code] : t("ats.settings.customReason")),
                    })}
                    checked={row.code === "other" || row.active}
                    disabled={row.code === "other"}
                    onCheckedChange={(active) =>
                      change(
                        value.map((entry, at) => (at === index ? { ...entry, active } : entry)),
                      )
                    }
                  />
                  <DropdownMenu>
                    <DropdownMenuTrigger asChild>
                      <Button
                        type="button"
                        variant="ghost"
                        size="icon"
                        aria-label={t("atsUi.settings.reasonActions", {
                          name:
                            row.label ||
                            (row.builtin
                              ? builtinLabels[row.code]
                              : t("ats.settings.customReason")),
                        })}
                      >
                        <Ellipsis aria-hidden="true" />
                      </Button>
                    </DropdownMenuTrigger>
                    <DropdownMenuContent align="end">
                      <DropdownMenuItem disabled={index === 0} onSelect={() => move(index, -1)}>
                        <ArrowUp aria-hidden="true" />
                        {t("atsUi.settings.moveUp")}
                      </DropdownMenuItem>
                      <DropdownMenuItem
                        disabled={index === value.length - 1}
                        onSelect={() => move(index, 1)}
                      >
                        <ArrowDown aria-hidden="true" />
                        {t("atsUi.settings.moveDown")}
                      </DropdownMenuItem>
                      {removableReason(row, savedCodes) && (
                        // ATS-11: a reason added in this edit can be removed before saving.
                        <DropdownMenuItem
                          className="text-red-700 focus:text-red-800"
                          onSelect={() => change(value.filter((_, at) => at !== index))}
                        >
                          <Trash2 aria-hidden="true" />
                          {t("atsUi.settings.removeReason")}
                        </DropdownMenuItem>
                      )}
                    </DropdownMenuContent>
                  </DropdownMenu>
                </li>
              );
            })}
          </ol>
          <Button
            type="button"
            variant="outline"
            disabled={value.length >= 30}
            onClick={() => {
              let index = 1;
              while (value.some((row) => row.code === `custom_${index}`)) index += 1;
              change([
                ...value,
                { code: `custom_${index}`, label: "", active: true, builtin: false },
              ]);
            }}
          >
            <Plus aria-hidden="true" />
            {t("ats.settings.addReason")}
          </Button>
          <p className="text-xs text-muted-foreground">{t("ats.settings.reasonsHint")}</p>
          {save.isError && (
            <p role="alert" className="text-sm text-destructive">
              {t("ats.settings.saveError")}
            </p>
          )}
          <SaveBar
            dirty={dirty}
            pending={save.isPending}
            disabled={!valid}
            label={save.isPending ? t("atsUi.common.saving") : t("atsUi.common.saveChanges")}
            hint={dirty ? t("atsUi.common.unsaved") : undefined}
            extra={
              draft !== undefined && (
                <Button type="button" variant="ghost" onClick={() => setDraft(undefined)}>
                  {t("atsUi.settings.discardChanges")}
                </Button>
              )
            }
          />
        </form>
      )}
    </section>
  );
}

/** Access and deletion requests of a candidate, by email (owners and admins). */
function DataRequests({ orgId }: { orgId: string }) {
  const { t } = useT();
  const prefix = useId();
  const [email, setEmail] = useState("");
  const [confirming, setConfirming] = useState(false);
  const [message, setMessage] = useState<string>();
  const address = email.trim().toLowerCase();
  const valid = /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(address);
  const exportData = useMutation({
    mutationFn: () => exportRecruitingSubjectFn({ data: { orgId, email: address } }),
    onSuccess: (json) => {
      const url = URL.createObjectURL(new Blob([json], { type: "application/json" }));
      const link = document.createElement("a");
      link.href = url;
      link.download = `seleccion-datos-${new Date().toISOString().slice(0, 10)}.json`;
      link.click();
      URL.revokeObjectURL(url);
      setMessage(t("ats.dataRequests.exported"));
    },
  });
  const remove = useMutation({
    mutationFn: () => deleteRecruitingSubjectFn({ data: { orgId, email: address } }),
    onSuccess: (result) => {
      setConfirming(false);
      setEmail("");
      setMessage(
        t("ats.dataRequests.deleted", {
          candidates: String(result.candidates),
          files: String(result.files),
        }),
      );
    },
  });
  const busy = exportData.isPending || remove.isPending;

  return (
    <section aria-labelledby={`${prefix}-title`} className="space-y-4 rounded-lg border p-5">
      <div className="space-y-1">
        <h3 id={`${prefix}-title`} className="text-lg font-semibold">
          {t("ats.dataRequests.title")}
        </h3>
        <p className="text-sm text-muted-foreground">{t("ats.dataRequests.description")}</p>
      </div>
      <div className="grid gap-1.5">
        <Label htmlFor={`${prefix}-email`}>{t("ats.dataRequests.email")}</Label>
        <Input
          id={`${prefix}-email`}
          type="email"
          autoComplete="off"
          maxLength={254}
          value={email}
          onChange={(event) => {
            setMessage(undefined);
            setEmail(event.target.value);
          }}
        />
      </div>
      <div className="flex flex-wrap gap-2">
        <Button
          type="button"
          variant="outline"
          disabled={!valid || busy}
          onClick={() => exportData.mutate()}
        >
          {t("ats.dataRequests.export")}
        </Button>
        <Button
          type="button"
          variant="destructive"
          disabled={!valid || busy}
          onClick={() => setConfirming(true)}
        >
          {t("ats.dataRequests.delete")}
        </Button>
      </div>
      {(exportData.isError || remove.isError) && (
        <p role="alert" className="text-sm text-destructive">
          {t("ats.dataRequests.error")}
        </p>
      )}
      {message && (
        <p role="status" className="text-sm text-muted-foreground">
          {message}
        </p>
      )}
      <AlertDialog open={confirming} onOpenChange={setConfirming}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>{t("ats.dataRequests.confirmTitle")}</AlertDialogTitle>
            <AlertDialogDescription>
              {t("ats.dataRequests.confirmBody", { email: address })}
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel disabled={remove.isPending}>
              {t("ats.dataRequests.cancel")}
            </AlertDialogCancel>
            <AlertDialogAction
              disabled={remove.isPending}
              onClick={(event) => {
                event.preventDefault();
                remove.mutate();
              }}
            >
              {t("ats.dataRequests.confirm")}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </section>
  );
}
