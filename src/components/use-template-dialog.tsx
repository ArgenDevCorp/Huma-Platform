import { useEffect, useMemo, useState } from "react";
import { Copy, Mail } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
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
import { usePayrollModel } from "@/lib/people/hooks";
import { useRouteContext } from "@tanstack/react-router";
import { useOrganizationSettings } from "@/lib/admin/hooks";
import { useT } from "@/lib/i18n";

type MailTemplate = { name: string; subject: string; body: string };

// Variables that do not come from the employee's data and must be filled in by hand.
const MANUAL_VARS = {
  nombre_evento: "templates.useDialog.manualVars.eventName",
  hora: "templates.useDialog.manualVars.time",
  ubicacion: "templates.useDialog.manualVars.location",
  enlace_encuesta: "templates.useDialog.manualVars.surveyLink",
  enlace_evento: "templates.useDialog.manualVars.eventLink",
} as const satisfies Record<string, string>;
type ManualVar = keyof typeof MANUAL_VARS;

/** "Use" a template: pick an employee, fill in variables and open the email in Gmail. */
export function UseTemplateDialog({
  template,
  onClose,
}: {
  template: MailTemplate | null;
  onClose: () => void;
}) {
  const { t, lang } = useT();
  const { active, today } = usePayrollModel();
  const people = useMemo(() => active.filter((p) => p.email), [active]);
  const [personId, setPersonId] = useState("");
  const [manual, setManual] = useState<Record<string, string>>({});
  const [date, setDate] = useState("");

  useEffect(() => {
    if (!template) return;
    setPersonId(people[0]?.id ?? "");
    setManual({});
    // "today" is the organization's date (YYYY-MM-DD), shown in the user's locale.
    setDate(
      new Date(`${today}T12:00:00Z`).toLocaleDateString(lang === "en" ? "en-US" : "es-AR", {
        timeZone: "UTC",
      }),
    );
  }, [template]);

  const text = `${template?.subject ?? ""}\n${template?.body ?? ""}`;
  const used = new Set(Array.from(text.matchAll(/\{\{(\w+)\}\}/g), (m) => m[1]));
  const manualVars = (Object.keys(MANUAL_VARS) as ManualVar[]).filter((k) => used.has(k));
  const person = people.find((p) => p.id === personId);
  // Active organization's display name (B9); the session name covers a failed settings read.
  const { session } = useRouteContext({ from: "/dashboard" });
  const { data: orgSettings } = useOrganizationSettings();
  const company =
    orgSettings?.displayName ||
    session.memberships.find((m) => m.organizationId === session.activeOrganizationId)
      ?.organizationName ||
    "HUMA";
  const values: Record<string, string> = {
    nombre: person?.name.split(" ")[0] ?? "",
    apellido: person?.name.split(" ").slice(1).join(" ") ?? "",
    empresa: company,
    puesto: person?.role ?? "",
    area: person?.dept ?? "",
    fecha: date,
    logo_empresa: company,
    firma_rrhh: t("templates.useDialog.hrSignature", { company }),
    ...manual,
  };
  const fill = (s: string) => s.replace(/\{\{(\w+)\}\}/g, (all, k) => values[k] || all);
  const subject = fill(template?.subject ?? "");
  const body = fill(template?.body ?? "");
  const missing = manualVars.filter((k) => !manual[k]?.trim());

  const openGmail = () => {
    if (!person) return;
    if (missing.length) {
      toast.error(
        t("templates.useDialog.toast.missing", {
          fields: missing.map((k) => t(MANUAL_VARS[k])).join(", "),
        }),
      );
      return;
    }
    const url = `https://mail.google.com/mail/?view=cm&fs=1&to=${encodeURIComponent(person.email)}&su=${encodeURIComponent(subject)}&body=${encodeURIComponent(body)}`;
    window.open(url, "_blank", "noopener");
    toast.success(t("templates.useDialog.toast.ready", { name: person.name }));
    onClose();
  };
  const copy = async () => {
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
          <DialogTitle>
            {t("templates.useDialog.title", { name: template?.name ?? "" })}
          </DialogTitle>
          <DialogDescription>{t("templates.useDialog.description")}</DialogDescription>
        </DialogHeader>
        <div className="grid gap-3 sm:grid-cols-2">
          <div>
            <Label htmlFor="ut-person">{t("templates.useDialog.employee")}</Label>
            <Select value={personId} onValueChange={setPersonId}>
              <SelectTrigger id="ut-person" className="mt-1">
                <SelectValue placeholder={t("templates.useDialog.employeePlaceholder")} />
              </SelectTrigger>
              <SelectContent>
                {people.map((p) => (
                  <SelectItem key={p.id} value={p.id}>
                    {p.name} · {p.role}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
            {person && <p className="mt-1 text-xs text-muted-foreground">{person.email}</p>}
            {people.length === 0 && (
              <p className="mt-1 text-xs text-muted-foreground">
                {t("templates.useDialog.noPeople")}
              </p>
            )}
          </div>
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
              <Label htmlFor={`ut-${k}`}>{t(MANUAL_VARS[k])}</Label>
              <Input
                id={`ut-${k}`}
                className="mt-1"
                value={manual[k] ?? ""}
                onChange={(e) => setManual({ ...manual, [k]: e.target.value })}
              />
            </div>
          ))}
        </div>
        <div className="space-y-2 rounded-xl border border-border bg-muted/30 p-4">
          <p className="text-sm">
            <span className="text-muted-foreground">{t("templates.useDialog.subjectLabel")}</span>{" "}
            <strong>{subject}</strong>
          </p>
          <pre className="whitespace-pre-wrap font-sans text-sm leading-relaxed">{body}</pre>
        </div>
        <DialogFooter className="gap-2">
          <Button variant="outline" className="gap-1.5" onClick={copy}>
            <Copy className="h-4 w-4" /> {t("templates.useDialog.copyText")}
          </Button>
          <Button className="gap-1.5" disabled={!person} onClick={openGmail}>
            <Mail className="h-4 w-4" /> {t("templates.useDialog.openGmail")}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
