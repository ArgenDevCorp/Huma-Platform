/**
 * B21 part C (T10): notice during the SSO grace period of the active organization. Owners are
 * exempt; once the date passes the route guard sends the session to the SSO step.
 */
import { useT } from "@/lib/i18n";

export function SsoGraceBanner(props: { requiredAt: string | null; role: string | undefined }) {
  const { t, lang } = useT();
  if (!props.requiredAt || props.role === "owner") return null;
  const at = new Date(props.requiredAt);
  if (Number.isNaN(at.getTime()) || at.getTime() <= Date.now()) return null;
  const date = at.toLocaleDateString(lang === "en" ? "en-US" : "es-AR", {
    day: "numeric",
    month: "long",
  });
  return (
    <div
      role="status"
      className="mb-4 rounded-md border border-amber-300 bg-amber-50 px-4 py-2 text-sm text-amber-900"
    >
      {t("sso.policy.graceBanner", { date })}
    </div>
  );
}
