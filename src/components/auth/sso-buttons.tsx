import { useEffect, useState } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { getLoginMethodsFn } from "@/lib/auth.functions";
import { useT } from "@/lib/i18n";
import { startOAuthFn } from "@/lib/oauth.functions";

type Provider = "google" | "microsoft";
type Intent = "login" | "accept" | "accept_portal" | "test";

/** In-app browsers where Google rejects OAuth (`disallowed_useragent`). */
const IN_APP = /\b(GSA|FBAN|FBAV|Instagram|LinkedInApp|Line\/|MicroMessenger|Outlook-iOS|; wv\))/;

export function isInAppBrowser(ua: string): boolean {
  return IN_APP.test(ua);
}

function GoogleLogo() {
  return (
    <svg aria-hidden="true" viewBox="0 0 48 48" className="h-4 w-4">
      <path
        fill="#FFC107"
        d="M43.6 20.5H42V20H24v8h11.3C33.7 32.7 29.2 36 24 36c-6.6 0-12-5.4-12-12s5.4-12 12-12c3.1 0 5.8 1.2 7.9 3.1l5.7-5.7C34 6.1 29.3 4 24 4 12.9 4 4 12.9 4 24s8.9 20 20 20 20-8.9 20-20c0-1.3-.1-2.4-.4-3.5z"
      />
      <path
        fill="#FF3D00"
        d="M6.3 14.7l6.6 4.8C14.7 15.1 19 12 24 12c3.1 0 5.8 1.2 7.9 3.1l5.7-5.7C34 6.1 29.3 4 24 4 16.3 4 9.7 8.3 6.3 14.7z"
      />
      <path
        fill="#4CAF50"
        d="M24 44c5.2 0 9.9-2 13.4-5.2l-6.2-5.2C29.2 35.1 26.7 36 24 36c-5.2 0-9.6-3.3-11.3-8l-6.5 5C9.5 39.6 16.2 44 24 44z"
      />
      <path
        fill="#1976D2"
        d="M43.6 20.5H42V20H24v8h11.3c-.8 2.2-2.2 4.2-4.1 5.6l6.2 5.2C37 39.2 44 34 44 24c0-1.3-.1-2.4-.4-3.5z"
      />
    </svg>
  );
}

function MicrosoftLogo() {
  return (
    <svg aria-hidden="true" viewBox="0 0 21 21" className="h-4 w-4">
      <rect x="1" y="1" width="9" height="9" fill="#f25022" />
      <rect x="11" y="1" width="9" height="9" fill="#7fba00" />
      <rect x="1" y="11" width="9" height="9" fill="#00a4ef" />
      <rect x="11" y="11" width="9" height="9" fill="#ffb900" />
    </svg>
  );
}

/**
 * "Continuar con Google / Microsoft" (B21 T7). Only the providers enabled by AUTH_METHODS are
 * shown. The server function returns Supabase's authorize URL and the browser navigates there
 * (`location.assign`, not a form). Inside in-app browsers it shows "open in Chrome or Safari".
 */
export function SsoButtons(props: {
  intent: Intent;
  inviteToken?: string;
  redirect?: string;
  /** Acceptance: names typed before redirecting; null = missing (the button warns). */
  names?: () => { firstName: string; lastName: string } | null;
  /** Restrict to these providers (SSO-required organizations). */
  only?: Provider[];
  showDivider?: boolean;
}) {
  const { t } = useT();
  const [providers, setProviders] = useState<Provider[]>([]);
  const [busy, setBusy] = useState<Provider | null>(null);
  const [inApp, setInApp] = useState<Provider | null>(null);

  useEffect(() => {
    getLoginMethodsFn()
      .then((r) =>
        setProviders(
          (["google", "microsoft"] as const).filter(
            (p) => r.methods.includes(p) && (!props.only || props.only.includes(p)),
          ),
        ),
      )
      .catch(() => {});
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  if (providers.length === 0) return null;

  const start = async (provider: Provider) => {
    if (isInAppBrowser(navigator.userAgent)) {
      setInApp(provider);
      return;
    }
    let names: { firstName: string; lastName: string } | null = null;
    if (props.names) {
      names = props.names();
      if (!names) {
        toast.error(t("sso.namesRequired"));
        return;
      }
    }
    setBusy(provider);
    try {
      const result = await startOAuthFn({
        data: {
          provider,
          intent: props.intent,
          inviteToken: props.inviteToken,
          redirect: props.redirect,
          ...(names ?? {}),
        },
      });
      if (!result.ok) {
        toast.error(t(`sso.errors.${result.error}`));
        setBusy(null);
        return;
      }
      window.location.assign(result.url);
    } catch {
      toast.error(t("sso.errors.sso_failed"));
      setBusy(null);
    }
  };

  const copy = async () => {
    try {
      await navigator.clipboard.writeText(window.location.href);
      toast.success(t("sso.copied"));
    } catch {}
  };

  return (
    <div className="space-y-3">
      {props.showDivider ? (
        <div className="flex items-center gap-3 text-xs text-muted-foreground">
          <span className="h-px flex-1 bg-border" />
          {t("sso.or")}
          <span className="h-px flex-1 bg-border" />
        </div>
      ) : null}
      {inApp ? (
        <div className="space-y-2 rounded-md bg-muted p-3 text-sm">
          <p className="font-medium">
            {t("sso.inAppTitle", { provider: inApp === "google" ? "Google" : "Microsoft" })}
          </p>
          <p className="text-muted-foreground">{t("sso.inAppBody")}</p>
          <Button type="button" size="sm" variant="outline" onClick={copy}>
            {t("sso.copyLink")}
          </Button>
        </div>
      ) : null}
      {providers.map((p) => (
        <Button
          key={p}
          type="button"
          variant="outline"
          className="w-full gap-2"
          disabled={busy !== null}
          onClick={() => start(p)}
        >
          {p === "google" ? <GoogleLogo /> : <MicrosoftLogo />}
          {busy === p
            ? t("sso.redirecting")
            : t(p === "google" ? "sso.continueWithGoogle" : "sso.continueWithMicrosoft")}
        </Button>
      ))}
    </div>
  );
}
