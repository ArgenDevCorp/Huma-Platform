/**
 * HR view of a person's directory contact (records view; editing the WhatsApp needs records
 * edit). The opt-ins are the person's own choice: HR sees them but never changes them.
 */
import { useEffect, useState } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { useDirectoryContact, useUpdateDirectoryContact } from "@/lib/directory/hooks";
import { isValidWhatsapp } from "@/lib/directory/logic";
import { useT } from "@/lib/i18n";
import { useModuleAccess } from "@/lib/people/hooks";

const OPT_INS = [
  ["showBirthday", "birthday"],
  ["showNationality", "nationality"],
  ["showLanguages", "languages"],
  ["showWhatsapp", "whatsapp"],
] as const;

export function DirectoryContactCard({ employeeId }: { employeeId: string }) {
  const { t } = useT();
  const access = useModuleAccess();
  const canView = access.records !== "none";
  const canEdit = access.records === "edit";
  const contact = useDirectoryContact(employeeId, canView);
  const update = useUpdateDirectoryContact(employeeId);
  const [value, setValue] = useState("");
  useEffect(() => setValue(contact.data?.whatsapp ?? ""), [contact.data?.whatsapp]);

  if (!canView || contact.isPending) return null;
  if (contact.isError || !contact.data) {
    return <p className="text-sm text-muted-foreground">{t("directory.errors.load")}</p>;
  }
  const trimmed = value.trim();
  const invalid = trimmed !== "" && !isValidWhatsapp(trimmed);
  const dirty = trimmed !== (contact.data.whatsapp ?? "");
  const data = contact.data;

  return (
    <section
      className="space-y-3 rounded-md border border-border p-4"
      aria-labelledby="dir-contact"
    >
      <h3 id="dir-contact" className="text-sm font-semibold">
        {t("directory.contact.title")}
      </h3>
      <form
        className="flex flex-col gap-2 sm:flex-row sm:items-end"
        onSubmit={(e) => {
          e.preventDefault();
          if (!canEdit || invalid || !dirty) return;
          update.mutate(trimmed === "" ? null : trimmed, {
            onSuccess: () => toast.success(t("directory.contact.saved")),
            onError: () => toast.error(t("directory.errors.save")),
          });
        }}
      >
        <div className="flex-1 space-y-1">
          <Label htmlFor={`dir-wa-${employeeId}`}>{t("directory.contact.whatsapp")}</Label>
          <Input
            id={`dir-wa-${employeeId}`}
            type="tel"
            inputMode="tel"
            value={value}
            maxLength={24}
            readOnly={!canEdit}
            onChange={(e) => setValue(e.target.value)}
            aria-invalid={invalid}
            aria-describedby={`dir-wa-hint-${employeeId}`}
          />
        </div>
        {canEdit && (
          <Button type="submit" disabled={!dirty || invalid || update.isPending}>
            {t("directory.contact.save")}
          </Button>
        )}
      </form>
      <p
        id={`dir-wa-hint-${employeeId}`}
        className={invalid ? "text-xs text-destructive" : "text-xs text-muted-foreground"}
      >
        {invalid ? t("directory.contact.invalid") : t("directory.contact.whatsappHint")}
      </p>
      <div className="space-y-1 text-sm">
        <p className="text-xs font-semibold text-muted-foreground">
          {t("directory.contact.optIns")}
        </p>
        <ul className="grid gap-x-4 gap-y-0.5 sm:grid-cols-2">
          {OPT_INS.map(([k, field]) => (
            <li key={k} className="flex justify-between gap-2">
              <span>{t(`directory.fields.${field}`)}</span>
              <span className="text-muted-foreground">
                {data[k] ? t("directory.contact.on") : t("directory.contact.off")}
              </span>
            </li>
          ))}
        </ul>
      </div>
    </section>
  );
}
