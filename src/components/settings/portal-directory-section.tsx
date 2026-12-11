/**
 * Employee portal settings (owner/admin): which directory fields every employee sees and whether
 * the portal calendar shows who is out. Personal fields also need each person's opt-in.
 */
import { useEffect, useState } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";
import { useDirectorySettings, useSaveDirectorySettings } from "@/lib/directory/hooks";
import {
  DIRECTORY_FIELDS,
  PERSONAL_DIRECTORY_FIELDS,
  type DirectoryField,
} from "@/lib/directory/types";
import { useT } from "@/lib/i18n";

const isPersonal = (f: DirectoryField) =>
  (PERSONAL_DIRECTORY_FIELDS as readonly string[]).includes(f);

export function PortalDirectorySection({ canEdit }: { canEdit: boolean }) {
  const { t } = useT();
  const settings = useDirectorySettings(canEdit);
  const save = useSaveDirectorySettings();
  const [fields, setFields] = useState<DirectoryField[]>([]);
  // Reset the checkboxes only when the saved fields change (not when saving the absences switch
  // replaces the cached object), so unsaved ticks survive.
  const savedFields = settings.data?.visibleFields.join(",");
  useEffect(() => {
    if (savedFields !== undefined)
      setFields(savedFields ? (savedFields.split(",") as DirectoryField[]) : []);
  }, [savedFields]);

  if (settings.isPending) return <p className="text-sm text-muted-foreground">…</p>;
  if (settings.isError || !settings.data) {
    return (
      <p className="text-sm text-destructive">
        {t("directory.errors.load")}{" "}
        <button
          type="button"
          className="font-semibold underline"
          onClick={() => void settings.refetch()}
        >
          {t("directory.errors.retry")}
        </button>
      </p>
    );
  }
  const saved = settings.data;
  const dirty = fields.join(",") !== saved.visibleFields.join(",");
  const onError = () => toast.error(t("directory.errors.save"));

  return (
    <div className="space-y-6">
      <div className="space-y-3">
        <div>
          <h4 className="text-sm font-semibold">{t("directory.settings.fieldsTitle")}</h4>
          <p className="text-sm text-muted-foreground">{t("directory.settings.fieldsHint")}</p>
        </div>
        <ul className="grid gap-2 sm:grid-cols-2">
          {DIRECTORY_FIELDS.map((f) => {
            const id = `dir-field-${f}`;
            return (
              <li key={f} className="flex items-start gap-2">
                <Checkbox
                  id={id}
                  checked={fields.includes(f)}
                  disabled={save.isPending}
                  onCheckedChange={(v) =>
                    setFields((prev) =>
                      DIRECTORY_FIELDS.filter((x) => (x === f ? v === true : prev.includes(x))),
                    )
                  }
                />
                <Label htmlFor={id} className="space-y-0.5 text-sm font-normal leading-tight">
                  <span className="block">{t(`directory.fields.${f}`)}</span>
                  {isPersonal(f) && (
                    <span className="block text-xs text-muted-foreground">
                      {t("directory.settings.personal")}
                    </span>
                  )}
                </Label>
              </li>
            );
          })}
        </ul>
        <div className="flex gap-2">
          <Button
            type="button"
            disabled={!dirty || save.isPending}
            onClick={() =>
              save.mutate(
                { visibleFields: fields },
                { onSuccess: () => toast.success(t("directory.settings.saved")), onError },
              )
            }
          >
            {t("directory.admin.save")}
          </Button>
          {dirty && (
            <Button type="button" variant="ghost" onClick={() => setFields(saved.visibleFields)}>
              {t("directory.admin.cancel")}
            </Button>
          )}
        </div>
      </div>
      <div className="space-y-2">
        <h4 className="text-sm font-semibold">{t("directory.settings.absencesTitle")}</h4>
        <div className="flex items-center justify-between gap-3">
          <Label htmlFor="dir-show-absences" className="text-sm font-normal">
            {t("directory.settings.showAbsences")}
          </Label>
          <Switch
            id="dir-show-absences"
            checked={saved.showAbsences}
            disabled={save.isPending}
            onCheckedChange={(v) =>
              save.mutate(
                { showAbsences: v },
                { onSuccess: () => toast.success(t("directory.settings.saved")), onError },
              )
            }
          />
        </div>
      </div>
    </div>
  );
}
