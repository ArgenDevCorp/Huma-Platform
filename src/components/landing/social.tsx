import { toast } from "sonner";
import { cn } from "@/lib/utils";
import { useT } from "@/lib/i18n";

/** HUMA's social networks. Once they have a link, the icons open them; meanwhile they say "coming soon". */
export const SOCIAL = { linkedin: "", instagram: "" };

function LinkedinGlyph() {
  return (
    <svg viewBox="0 0 24 24" className="h-6 w-6" aria-hidden fill="currentColor">
      <path d="M5.2 8.6h3v10.2h-3V8.6Zm1.5-4.6a1.75 1.75 0 1 1 0 3.5 1.75 1.75 0 0 1 0-3.5Zm3.6 4.6h2.9v1.4h.04c.4-.76 1.38-1.55 2.85-1.55 3.05 0 3.6 2 3.6 4.6v5.75h-3v-5.1c0-1.22-.02-2.78-1.7-2.78-1.7 0-1.95 1.32-1.95 2.7v5.18h-3V8.6Z" />
    </svg>
  );
}

function InstagramGlyph() {
  return (
    <svg
      viewBox="0 0 24 24"
      className="h-6 w-6"
      aria-hidden
      fill="none"
      stroke="currentColor"
      strokeWidth="1.8"
    >
      <rect x="3.5" y="3.5" width="17" height="17" rx="5" />
      <circle cx="12" cy="12" r="4" />
      <circle cx="17.2" cy="6.8" r="1" fill="currentColor" stroke="none" />
    </svg>
  );
}

const NETWORKS = [
  {
    key: "linkedin" as const,
    label: "LinkedIn",
    Icon: LinkedinGlyph,
    tilt: "-rotate-[4deg]",
    bg: "bg-rosa",
  },
  {
    key: "instagram" as const,
    label: "Instagram",
    Icon: InstagramGlyph,
    tilt: "rotate-[4deg]",
    bg: "bg-lima",
  },
];

/** "Follow us": two stickers with the LinkedIn and Instagram logos. */
export function SocialStickers({ className }: { className?: string }) {
  const { t } = useT();
  return (
    <div className={cn("flex flex-wrap items-center justify-center gap-4", className)}>
      <p className="font-display text-xl">{t("landing.social.title")}</p>
      <div className="flex items-center gap-3">
        {NETWORKS.map(({ key, label, Icon, tilt, bg }) => {
          const href = SOCIAL[key];
          const cls = cn(
            "grid h-12 w-12 place-items-center text-ciruela transition-transform duration-200 hover:rotate-0 hover:-translate-y-0.5",
            tilt,
            bg,
          );
          return href ? (
            <a
              key={key}
              href={href}
              target="_blank"
              rel="noreferrer"
              aria-label={t("landing.social.networkAria", { network: label })}
              className={cls}
            >
              <Icon />
            </a>
          ) : (
            <button
              key={key}
              type="button"
              aria-label={t("landing.social.networkSoonAria", { network: label })}
              title={t("landing.social.soon")}
              className={cls}
              onClick={() => toast(t("landing.social.soonToast", { network: label }))}
            >
              <Icon />
            </button>
          );
        })}
      </div>
    </div>
  );
}
