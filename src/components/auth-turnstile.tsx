/**
 * Turnstile widget for the auth screens (B10 A3). The site key comes from the server
 * (`getAuthCaptchaConfigFn`); null means Turnstile is not configured in this environment and
 * the server does not ask for it. The token is single use: bump `resetKey` after every attempt.
 */
import { useEffect, useRef, useState } from "react";
import { getAuthCaptchaConfigFn } from "@/lib/auth.functions";
import { useT } from "@/lib/i18n";

type TurnstileApi = {
  render: (
    el: HTMLElement,
    options: {
      sitekey: string;
      callback: (token: string) => void;
      "expired-callback": () => void;
      "error-callback": () => void;
      language?: string;
    },
  ) => string;
  reset: (id: string) => void;
  remove: (id: string) => void;
};

const TURNSTILE_SCRIPT = "https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit";
let loading: Promise<TurnstileApi> | null = null;

/** Injected with createElement so the CSP `strict-dynamic` trusts it. */
function loadTurnstile(): Promise<TurnstileApi> {
  const w = window as unknown as { turnstile?: TurnstileApi };
  if (w.turnstile) return Promise.resolve(w.turnstile);
  if (!loading) {
    loading = new Promise((resolve, reject) => {
      const script = document.createElement("script");
      script.src = TURNSTILE_SCRIPT;
      script.async = true;
      script.onload = () => (w.turnstile ? resolve(w.turnstile) : reject(new Error("turnstile")));
      script.onerror = () => {
        loading = null;
        reject(new Error("turnstile"));
      };
      document.head.appendChild(script);
    });
  }
  return loading;
}

/** Site key (undefined = loading, null = not configured). Fetched only when `enabled`. */
export function useAuthCaptchaSiteKey(enabled: boolean): string | null | undefined {
  const [siteKey, setSiteKey] = useState<string | null | undefined>(undefined);
  useEffect(() => {
    if (!enabled || siteKey !== undefined) return;
    let alive = true;
    getAuthCaptchaConfigFn()
      .then((c) => {
        if (alive) setSiteKey(c.siteKey);
      })
      .catch(() => {
        if (alive) setSiteKey(null);
      });
    return () => {
      alive = false;
    };
  }, [enabled, siteKey]);
  return siteKey;
}

export function AuthTurnstile({
  siteKey,
  resetKey,
  onToken,
}: {
  siteKey: string;
  resetKey: number;
  onToken: (token: string) => void;
}) {
  const { lang } = useT();
  const ref = useRef<HTMLDivElement>(null);
  const widgetId = useRef<string | null>(null);
  const apiRef = useRef<TurnstileApi | null>(null);
  const tokenCb = useRef(onToken);
  useEffect(() => {
    tokenCb.current = onToken;
  }, [onToken]);

  useEffect(() => {
    let cancelled = false;
    loadTurnstile()
      .then((api) => {
        if (cancelled || !ref.current) return;
        apiRef.current = api;
        widgetId.current = api.render(ref.current, {
          sitekey: siteKey,
          language: lang === "en" ? "en" : "es",
          callback: (token) => tokenCb.current(token),
          "expired-callback": () => tokenCb.current(""),
          "error-callback": () => tokenCb.current(""),
        });
      })
      .catch(() => tokenCb.current(""));
    return () => {
      cancelled = true;
      if (widgetId.current && apiRef.current) apiRef.current.remove(widgetId.current);
      widgetId.current = null;
      tokenCb.current("");
    };
  }, [siteKey, lang]);

  useEffect(() => {
    if (resetKey === 0 || !widgetId.current || !apiRef.current) return;
    tokenCb.current("");
    apiRef.current.reset(widgetId.current);
  }, [resetKey]);

  return <div ref={ref} className="min-h-[65px]" />;
}
