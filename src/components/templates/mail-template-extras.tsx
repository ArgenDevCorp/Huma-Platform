/**
 * B16 T10 additions to the mail template editor: saved versions (restore into the editor) and
 * "Send me a test" (the saved template to the caller's own mail).
 */
import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { History, Send } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { useT } from "@/lib/i18n";
import { useActiveOrg } from "@/lib/people/hooks";
import { emailTemplateErrorCode } from "@/lib/email-templates/types";
import {
  getEmailTemplateVersionFn,
  listEmailTemplateVersionsFn,
  sendEmailTemplateTestFn,
} from "@/lib/email-templates.functions";

export function MailTemplateVersions({
  templateId,
  canRestore,
  onRestore,
}: {
  templateId: string;
  canRestore: boolean;
  onRestore: (v: { name: string; subject: string; body: string }) => void;
}) {
  const { t, lang } = useT();
  const { orgId } = useActiveOrg();
  const [open, setOpen] = useState(false);
  const q = useQuery({
    queryKey: ["email-templates", orgId, "versions", templateId],
    queryFn: () => listEmailTemplateVersionsFn({ data: { templateId } }),
    enabled: open,
  });
  const restore = async (versionId: string) => {
    try {
      const v = await getEmailTemplateVersionFn({ data: { versionId } });
      onRestore(v);
      toast.success(t("templates.versions.restored"));
    } catch (e) {
      toast.error(t(`templates.send.errors.${emailTemplateErrorCode(e)}`));
    }
  };
  return (
    <div className="space-y-2">
      <Button variant="ghost" size="sm" className="gap-1.5" onClick={() => setOpen((v) => !v)}>
        <History className="h-3.5 w-3.5" /> {t("templates.versions.title")}
      </Button>
      {open && (
        <div className="max-h-48 space-y-1 overflow-y-auto rounded-lg border border-border p-2 text-sm">
          {q.error ? (
            <p className="text-muted-foreground">{t("templates.versions.loadError")}</p>
          ) : (q.data?.rows ?? []).length === 0 && !q.isLoading ? (
            <p className="text-muted-foreground">{t("templates.versions.empty")}</p>
          ) : (
            (q.data?.rows ?? []).map((v) => (
              <div key={v.id} className="flex items-center justify-between gap-2">
                <span>
                  {t("templates.versions.version", { n: v.version })} ·{" "}
                  <span className="text-muted-foreground">
                    {new Date(v.createdAt).toLocaleString(lang)}
                  </span>
                </span>
                {canRestore && (
                  <Button size="sm" variant="outline" onClick={() => restore(v.id)}>
                    {t("templates.versions.restore")}
                  </Button>
                )}
              </div>
            ))
          )}
        </div>
      )}
    </div>
  );
}

export function SendTestButton({ templateId, dirty }: { templateId: string; dirty: boolean }) {
  const { t } = useT();
  const [busy, setBusy] = useState(false);
  return (
    <Button
      variant="outline"
      className="gap-1.5"
      disabled={busy || dirty}
      title={dirty ? t("templates.test.needsSave") : undefined}
      onClick={async () => {
        setBusy(true);
        try {
          await sendEmailTemplateTestFn({ data: { templateId } });
          toast.success(t("templates.test.sent"));
        } catch (e) {
          toast.error(t(`templates.send.errors.${emailTemplateErrorCode(e)}`));
        } finally {
          setBusy(false);
        }
      }}
    >
      <Send className="h-4 w-4" /> {t("templates.test.action")}
    </Button>
  );
}
