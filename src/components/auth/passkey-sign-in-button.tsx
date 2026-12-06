import { useEffect, useState } from "react";
import { KeyRound } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { useT } from "@/lib/i18n";
import { getLoginMethodsFn } from "@/lib/auth.functions";
import { passkeyLoginOptionsFn, passkeyLoginVerifyFn } from "@/lib/passkeys.functions";
import { getAssertion, isCancellation, webauthnSupported } from "@/lib/passkeys/webauthn-json";

/**
 * "Ingresar con passkey" (B21 T5). Shown only when the environment enables passkeys and the
 * browser supports WebAuthn. Cancelling the browser dialog goes back silently.
 */
export function PasskeySignInButton({
  redirect,
  onSignedIn,
}: {
  redirect?: string;
  onSignedIn: (to: string) => Promise<void> | void;
}) {
  const { t } = useT();
  const [visible, setVisible] = useState(false);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (!webauthnSupported()) return;
    getLoginMethodsFn()
      .then((r) => setVisible(r.methods.includes("passkey")))
      .catch(() => {});
  }, []);

  if (!visible) return null;

  const signIn = async () => {
    setBusy(true);
    try {
      const options = await passkeyLoginOptionsFn();
      if (!options.ok) {
        toast.error(t(`passkeys.errors.${options.error}`));
        return;
      }
      let credential: Record<string, unknown>;
      try {
        credential = await getAssertion(options.options);
      } catch (error) {
        if (!isCancellation(error)) toast.error(t("passkeys.errors.invalid"));
        return;
      }
      const result = await passkeyLoginVerifyFn({
        data: { challengeId: options.challengeId, credential, redirect },
      });
      if (!result.ok) {
        toast.error(t(`passkeys.errors.${result.error}`));
        return;
      }
      await onSignedIn(result.to);
    } catch {
      toast.error(t("passkeys.errors.failed"));
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="space-y-4">
      <div className="flex items-center gap-3 text-xs uppercase text-muted-foreground">
        <span className="h-px flex-1 bg-border" />
        {t("passkeys.or")}
        <span className="h-px flex-1 bg-border" />
      </div>
      <Button type="button" variant="outline" className="w-full" onClick={signIn} disabled={busy}>
        <KeyRound className="mr-2 h-4 w-4" />
        {busy ? t("passkeys.signingIn") : t("passkeys.signIn")}
      </Button>
    </div>
  );
}
