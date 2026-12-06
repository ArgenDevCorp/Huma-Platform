/**
 * "Modo prueba de mails" (org mail sandbox). Owner only: the server function and the RPC check
 * the role again. Mails of the company are rendered and kept in the send history as "Simulado"
 * instead of being delivered, except to the allowlisted addresses / domains.
 */
import { useEffect, useState } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";
import { Textarea } from "@/components/ui/textarea";
import { useT } from "@/lib/i18n";
import { useEmailSandbox, useSetEmailSandbox } from "@/lib/email-sandbox/hooks";
import { formatAllowlist, parseAllowlist } from "@/lib/email-sandbox/model";

export function EmailSandboxSection() {
  const { t } = useT();
  const q = useEmailSandbox(true);
  const save = useSetEmailSandbox();
  const [text, setText] = useState("");

  useEffect(() => {
    if (q.data) setText(formatAllowlist(q.data.allowlist));
  }, [q.data]);

  if (q.isLoading) return <p className="text-sm text-muted-foreground">…</p>;
  if (q.error || !q.data)
    return <p className="text-sm text-muted-foreground">{t("settings.emailSandbox.loadError")}</p>;
  const current = q.data;

  const submit = (enabled: boolean) => {
    const allowlist = parseAllowlist(text);
    if (!allowlist) {
      toast.error(t("settings.emailSandbox.invalidAllowlist"));
      return;
    }
    save.mutate(
      { enabled, allowlist },
      {
        onSuccess: () => toast.success(t("settings.emailSandbox.saved")),
        onError: () => toast.error(t("settings.emailSandbox.saveError")),
      },
    );
  };

  return (
    <Card className="space-y-4 p-5">
      <div className="flex items-start justify-between gap-4">
        <div>
          <Label htmlFor="email-sandbox-enabled" className="font-semibold">
            {t("settings.emailSandbox.enabled")}
          </Label>
          <p className="text-xs text-muted-foreground">{t("settings.emailSandbox.explanation")}</p>
        </div>
        <Switch
          id="email-sandbox-enabled"
          checked={current.enabled}
          disabled={save.isPending}
          onCheckedChange={(v) => submit(v)}
        />
      </div>
      <div className="space-y-2">
        <Label htmlFor="email-sandbox-allowlist">{t("settings.emailSandbox.allowlist")}</Label>
        <p className="text-xs text-muted-foreground">{t("settings.emailSandbox.allowlistHint")}</p>
        <Textarea
          id="email-sandbox-allowlist"
          rows={3}
          value={text}
          onChange={(e) => setText(e.target.value)}
          placeholder="staging-mail.sekai.com.ar"
        />
        <Button size="sm" disabled={save.isPending} onClick={() => submit(current.enabled)}>
          {t("settings.emailSandbox.saveAllowlist")}
        </Button>
      </div>
    </Card>
  );
}
