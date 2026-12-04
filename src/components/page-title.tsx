import { HandUnderline } from "@/components/brand";
import { useT } from "@/lib/i18n";

/** Screen title (callers pass already-translated text), in Bricolage ExtraBold and sentence case. */
export function PageTitle({ children }: { children: string }) {
  const { lang } = useT();
  const text = children;
  // Titles arrive in uppercase ("NÓMINA"); the brief uses sentence case ("Nómina").
  const label =
    text === text.toUpperCase() ? text.charAt(0) + text.slice(1).toLocaleLowerCase(lang) : text;
  return (
    <h1 className="text-4xl tracking-tight sm:text-5xl">
      <span className="relative inline-block">
        {label}
        <HandUnderline
          className="absolute -bottom-2 -left-2 h-3 w-[calc(100%+1rem)] text-rosa"
          width={2.2}
        />
      </span>
    </h1>
  );
}
