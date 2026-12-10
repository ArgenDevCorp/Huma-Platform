/**
 * Shared loader for the Cloudflare Turnstile script (auth screens and landing contact form).
 *
 * Why the nonce: the CSP is `script-src 'self' 'nonce-X' 'strict-dynamic'`. `strict-dynamic`
 * lets our trusted bundle inject `api.js`, but `api.js` then loads its versioned build
 * (`/turnstile/v0/g/<hash>/api.js`) and passes on only its *own* nonce. A script we create
 * without a nonce therefore loads, and the inner one is blocked. Host allowlists do not help:
 * CSP3 browsers ignore them under `strict-dynamic`. Cloudflare's CSP guidance is to give the
 * Turnstile script tag the page nonce, so we copy it from an SSR script tag (the router puts
 * the per-request nonce on every one). Browsers hide the attribute value but keep `.nonce`.
 */

export type TurnstileApi = {
  render: (
    el: HTMLElement,
    options: {
      sitekey: string;
      callback: (token: string) => void;
      "expired-callback": () => void;
      "error-callback": () => void;
      language?: string;
      theme?: "light" | "dark" | "auto";
    },
  ) => string;
  reset: (id: string) => void;
  remove: (id: string) => void;
};

export const TURNSTILE_SCRIPT =
  "https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit";

let loading: Promise<TurnstileApi> | null = null;

/** The page CSP nonce, read from any nonced script tag; empty when there is none. */
export function getPageNonce(doc: Document = document): string {
  const el = doc.querySelector<HTMLScriptElement>("script[nonce]");
  return el?.nonce || el?.getAttribute("nonce") || "";
}

export function loadTurnstile(): Promise<TurnstileApi> {
  const w = window as unknown as { turnstile?: TurnstileApi };
  if (w.turnstile) return Promise.resolve(w.turnstile);
  if (!loading) {
    loading = new Promise((resolve, reject) => {
      const script = document.createElement("script");
      const nonce = getPageNonce();
      if (nonce) script.nonce = nonce;
      script.src = TURNSTILE_SCRIPT;
      script.async = true;
      const fail = () => {
        loading = null;
        reject(new Error("turnstile"));
      };
      script.onload = () => (w.turnstile ? resolve(w.turnstile) : fail());
      script.onerror = fail;
      document.head.appendChild(script);
    });
  }
  return loading;
}

/** Test hook: forget the in-flight load. */
export function resetTurnstileLoaderForTests() {
  loading = null;
}
