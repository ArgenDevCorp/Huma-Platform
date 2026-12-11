import { useEffect, useMemo, useState } from "react";
import { AlertTriangle, Copy, Send } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { useModuleAccess, usePayrollModel } from "@/lib/people/hooks";
import { useRouteContext } from "@tanstack/react-router";
import { useOrgMembers, useOrganizationSettings } from "@/lib/admin/hooks";
import { useT } from "@/lib/i18n";
import { bodyToText } from "@/lib/email-templates/rich-text";
import { TemplateBodyPreview } from "@/components/templates/template-body-preview";
import { useEmailTemplateActions, useEmailTemplates } from "@/lib/email-templates/hooks";
import {
  emailTemplateErrorCode,
  type EmailRecipient,
  type TemplateRef,
} from "@/lib/email-templates/types";
import { fillVariables, unsendableVariables } from "@/lib/email-templates/variables";

/** A template the dialog can send: a row of the company or a catalog entry. */
export type MailTemplate = { ref: TemplateRef; name: string; subject: string; body: string };

/** Max recipients per send (same as `send_email_template`). */
const MAX_RECIPIENTS = 50;

// Variables that do not come from the employee's data and must be filled in by hand to copy.
const MANUAL_VARS = {
  nombre_evento: "templates.useDialog.manualVars.eventName",
  hora: "templates.useDialog.manualVars.time",
  ubicacion: "templates.useDialog.manualVars.location",
  enlace_encuesta: "templates.useDialog.manualVars.surveyLink",
  enlace_evento: "templates.useDialog.manualVars.eventLink",
} as const satisfies Record<string, string>;
type ManualVar = keyof typeof MANUAL_VARS;

const refKey = (ref: TemplateRef) =>
  "templateId" in ref ? `t:${ref.templateId}` : `c:${ref.sourceKey}`;

/**
 * "Use" a template: pick people of the company and send it through the mail queue (by id,
 * never by address), or copy the text with the variables filled in. With `pickTemplate` the
 * template can be changed (calendar actions); `initialEmployeeIds` preselects recipients.
 */
export function UseTemplateDialog({
  template,
  onClose,
  pickTemplate = false,
  initialEmployeeIds,
}: {
  template: MailTemplate | null;
  onClose: () => void;
  pickTemplate?: boolean;
  initialEmployeeIds?: string[];
}) {
  const { t, lang } = useT();
  const { active, today } = usePayrollModel();
  const people = useMemo(() => active.filter((p) => p.email), [active]);
  const { session } = useRouteContext({ from: "/dashboard" });
  const membership = session.memberships.find(
    (m) => m.organizationId === session.activeOrganizationId,
  );
  const isAdmin = membership?.role === "owner" || membership?.role === "admin";
  const { data: memberRows } = useOrgMembers(isAdmin && !!template);
  const members = useMemo(
    () => (memberRows ?? []).filter((m) => m.status === "active" && m.email),
    [memberRows],
  );
  const { data: list } = useEmailTemplates();
  const choices = useMemo<MailTemplate[]>(
    () => [
      ...list.templates.map((x) => ({
        ref: { templateId: x.id },
        name: x.name,
        subject: x.subject,
        body: x.body,
      })),
      ...list.catalog.map((x) => ({
        ref: { sourceKey: x.key },
        name: x.name,
        subject: x.subject,
        body: x.body,
      })),
    ],
    [list],
  );
  const actions = useEmailTemplateActions();
  // Sending needs templates:edit (the server checks it again); copying only needs to see it.
  const canSend = useModuleAccess().templates === "edit";

  const [current, setCurrent] = useState<MailTemplate | null>(template);
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const [filter, setFilter] = useState("");
  const [manual, setManual] = useState<Record<string, string>>({});
  const [date, setDate] = useState("");
  const [sending, setSending] = useState(false);

  useEffect(() => {
    if (!template) return;
    setCurrent(template);
    // Only people that can receive it (active, with a work email) are preselected.
    const valid = new Set(people.map((p) => p.id));
    setSelected(
      new Set(
        (initialEmployeeIds ?? []).filter((id) => valid.has(id)).map((id) => `employee:${id}`),
      ),
    );
    setFilter("");
    setManual({});
    // "today" is the organization's date (YYYY-MM-DD), shown in the user's locale.
    setDate(
      new Date(`${today}T12:00:00Z`).toLocaleDateString(lang === "en" ? "en-US" : "es-AR", {
        timeZone: "UTC",
      }),
    );
  }, [template]);

  const subjectRaw = current?.subject ?? "";
  const bodyRaw = current?.body ?? "";
  const blocked = unsendableVariables(subjectRaw, bodyRaw);
  const used = new Set(
    Array.from(`${subjectRaw}\n${bodyRaw}`.matchAll(/\{\{(\w+)\}\}/g), (m) => m[1]),
  );
  const manualVars = (Object.keys(MANUAL_VARS) as ManualVar[]).filter((k) => used.has(k));

  const recipients: EmailRecipient[] = [...selected].map((key) => {
    const [type, id] = key.split(":");
    return { type: type as EmailRecipient["type"], id };
  });
  const firstEmployee = people.find((p) => selected.has(`employee:${p.id}`)) ?? null;
  const firstMember = firstEmployee
    ? null
    : (members.find((m) => selected.has(`member:${m.userId}`)) ?? null);

  // Active organization's display name (B9); the session name covers a failed settings read.
  const { data: orgSettings } = useOrganizationSettings();
  const company = orgSettings?.displayName || membership?.organizationName || "HUMA";
  const values: Record<string, string> = {
    nombre: firstEmployee?.name.split(" ")[0] ?? firstMember?.firstName ?? "",
    apellido: firstEmployee?.name.split(" ").slice(1).join(" ") ?? firstMember?.lastName ?? "",
    empresa: company,
    puesto: firstEmployee?.role ?? "",
    area: firstEmployee?.dept ?? "",
    fecha: date,
    logo_empresa: company,
    firma_rrhh: t("templates.useDialog.hrSignature", { company }),
    ...manual,
  };
  const subject = fillVariables(subjectRaw, values);
  // Plain-text version for the clipboard (rich bodies are converted).
  const body = fillVariables(bodyToText(bodyRaw), values);
  const missing = manualVars.filter((k) => !manual[k]?.trim());

  const q = filter.trim().toLowerCase();
  const visiblePeople = q
    ? people.filter((p) => `${p.name} ${p.email} ${p.dept}`.toLowerCase().includes(q))
    : people;
  const visibleMembers = q
    ? members.filter((m) =>
        `${m.firstName ?? ""} ${m.lastName ?? ""} ${m.email ?? ""}`.toLowerCase().includes(q),
      )
    : members;

  const toggle = (key: string, on: boolean) =>
    setSelected((prev) => {
      const next = new Set(prev);
      if (on) {
        if (next.size >= MAX_RECIPIENTS) {
          toast.error(t("templates.send.tooMany", { max: MAX_RECIPIENTS }));
          return prev;
        }
        next.add(key);
      } else next.delete(key);
      return next;
    });

  const send = async () => {
    if (!canSend || !current || recipients.length === 0 || blocked.length > 0 || sending) return;
    setSending(true);
    try {
      const { queued } = await actions.send(current.ref, recipients);
      toast.success(t("templates.send.toast.queued", { count: queued }), {
        description: t("templates.send.toast.queuedHint"),
      });
      onClose();
    } catch (err) {
      toast.error(t(`templates.send.errors.${emailTemplateErrorCode(err)}`));
    } finally {
      setSending(false);
    }
  };

  const copy = async () => {
    if (missing.length) {
      toast.error(
        t("templates.useDialog.toast.missing", {
          fields: missing.map((k) => t(MANUAL_VARS[k])).join(", "),
        }),
      );
      return;
    }
    try {
      await navigator.clipboard.writeText(
        `${t("templates.useDialog.clipboardSubject", { subject })}\n\n${body}`,
      );
      toast.success(t("templates.useDialog.toast.copied"));
    } catch {
      toast.error(t("templates.useDialog.toast.copyFailed"));
    }
  };

  return (
    <Dialog open={!!template} onOpenChange={(v) => !v && onClose()}>
      <DialogContent className="max-h-[90vh] max-w-2xl overflow-y-auto">
        <DialogHeader>
          <DialogTitle>{t("templates.useDialog.title", { name: current?.name ?? "" })}</DialogTitle>
          <DialogDescription>{t("templates.send.description")}</DialogDescription>
        </DialogHeader>

        {pickTemplate && (
          <div>
            <Label htmlFor="ut-template" required>
              {t("templates.send.template")}
            </Label>
            <Select
              value={current ? refKey(current.ref) : ""}
              onValueChange={(v) => {
                const next = choices.find((c) => refKey(c.ref) === v);
                if (next) setCurrent(next);
              }}
            >
              <SelectTrigger id="ut-template" className="mt-1">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {current && !choices.some((c) => refKey(c.ref) === refKey(current.ref)) && (
                  <SelectItem value={refKey(current.ref)}>{current.name}</SelectItem>
                )}
                {choices.map((c) => (
                  <SelectItem key={refKey(c.ref)} value={refKey(c.ref)}>
                    {c.name}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
        )}

        <div>
          <div className="flex items-end justify-between gap-2">
            <Label htmlFor="ut-filter">
              {t("templates.send.recipients", { count: selected.size })}
            </Label>
            {selected.size > 0 && (
              <button
                type="button"
                className="text-xs text-muted-foreground underline"
                onClick={() => setSelected(new Set())}
              >
                {t("templates.send.clear")}
              </button>
            )}
          </div>
          <Input
            id="ut-filter"
            className="mt-1"
            placeholder={t("templates.send.search")}
            value={filter}
            onChange={(e) => setFilter(e.target.value)}
          />
          <div className="mt-2 max-h-48 space-y-1 overflow-y-auto rounded-lg border border-border p-2">
            {visiblePeople.length === 0 && visibleMembers.length === 0 && (
              <p className="text-xs text-muted-foreground">{t("templates.useDialog.noPeople")}</p>
            )}
            {visiblePeople.map((p) => {
              const key = `employee:${p.id}`;
              return (
                <label key={key} className="flex cursor-pointer items-center gap-2 text-sm">
                  <Checkbox
                    checked={selected.has(key)}
                    onCheckedChange={(v) => toggle(key, v === true)}
                  />
                  <span className="min-w-0 flex-1 truncate">
                    {p.name} · {p.role}
                  </span>
                </label>
              );
            })}
            {visibleMembers.length > 0 && (
              <p className="pt-2 text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">
                {t("templates.send.members")}
              </p>
            )}
            {visibleMembers.map((m) => {
              const key = `member:${m.userId}`;
              const name = [m.firstName, m.lastName].filter(Boolean).join(" ") || m.email || "";
              return (
                <label key={key} className="flex cursor-pointer items-center gap-2 text-sm">
                  <Checkbox
                    checked={selected.has(key)}
                    onCheckedChange={(v) => toggle(key, v === true)}
                  />
                  <span className="min-w-0 flex-1 truncate">{name}</span>
                </label>
              );
            })}
          </div>
          <p className="mt-1 text-xs text-muted-foreground">
            {t(canSend ? "templates.send.onlyCompany" : "templates.send.viewOnly")}
          </p>
        </div>

        {blocked.length > 0 && (
          <div className="flex gap-2 rounded-lg border border-amber-300 bg-amber-50 p-3 text-xs text-amber-900 dark:border-amber-700 dark:bg-amber-950 dark:text-amber-100">
            <AlertTriangle className="h-4 w-4 shrink-0" />
            <p>
              {t("templates.send.blocked", {
                vars: blocked.map((v) => `{{${v}}}`).join(", "),
              })}
            </p>
          </div>
        )}

        {blocked.length > 0 && (used.has("fecha") || manualVars.length > 0) && (
          <div className="grid gap-3 sm:grid-cols-2">
            {used.has("fecha") && (
              <div>
                <Label htmlFor="ut-date">{t("templates.useDialog.date")}</Label>
                <Input
                  id="ut-date"
                  className="mt-1"
                  value={date}
                  onChange={(e) => setDate(e.target.value)}
                />
              </div>
            )}
            {manualVars.map((k) => (
              <div key={k}>
                <Label htmlFor={`ut-${k}`} required>
                  {t(MANUAL_VARS[k])}
                </Label>
                <Input
                  id={`ut-${k}`}
                  className="mt-1"
                  value={manual[k] ?? ""}
                  onChange={(e) => setManual({ ...manual, [k]: e.target.value })}
                />
              </div>
            ))}
          </div>
        )}

        <div className="space-y-2 rounded-xl border border-border bg-muted/30 p-4">
          <p className="text-sm">
            <span className="text-muted-foreground">{t("templates.useDialog.subjectLabel")}</span>{" "}
            <strong>{subject}</strong>
          </p>
          <TemplateBodyPreview body={bodyRaw} values={values} />
        </div>
        <DialogFooter className="gap-2">
          <Button variant="outline" className="gap-1.5" onClick={copy}>
            <Copy className="h-4 w-4" /> {t("templates.useDialog.copyText")}
          </Button>
          <Button
            className="gap-1.5"
            disabled={
              !canSend || !current || recipients.length === 0 || blocked.length > 0 || sending
            }
            onClick={send}
          >
            <Send className="h-4 w-4" /> {t("templates.send.submit")}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
