import { useT, type Lang } from "@/lib/i18n";
import { cn } from "@/lib/utils";

const LANGS: Lang[] = ["es", "en"];

/** Compact ES / EN toggle for headers. Persists through the global i18n store. */
export function LanguageSwitcher({ className }: { className?: string }) {
  const { lang, setLanguage, t } = useT();
  return (
    <div
      role="group"
      aria-label={t("common.language")}
      className={cn("flex items-center rounded-md border border-border p-0.5 text-xs", className)}
    >
      {LANGS.map((l) => (
        <button
          key={l}
          type="button"
          onClick={() => setLanguage(l)}
          aria-pressed={lang === l}
          className={cn(
            "rounded px-2 py-1 font-semibold uppercase transition-colors",
            lang === l
              ? "bg-foreground text-background"
              : "text-muted-foreground hover:text-foreground",
          )}
        >
          {l}
        </button>
      ))}
    </div>
  );
}
