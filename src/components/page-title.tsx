import type { Ref } from "react";
import { HandUnderline } from "@/components/brand";
import { useT } from "@/lib/i18n";

/** Screen title (callers pass already-translated text), in Bricolage ExtraBold and sentence case. */
export function PageTitle({
  children,
  id,
  headingRef,
  focusable = false,
  size = "lg",
  preserveCase = false,
}: {
  children: string;
  id?: string;
  /** Screens that move focus to the title after an action (e.g. a pipeline move). */
  headingRef?: Ref<HTMLHeadingElement>;
  focusable?: boolean;
  /** "md" for record titles that can be long (a vacancy, a candidate). */
  size?: "lg" | "md";
  /** User data (a vacancy title, a person's name): never re-case it ("QA SENIOR", "CFO"). */
  preserveCase?: boolean;
}) {
  const { lang } = useT();
  const text = children;
  // Titles arrive in uppercase ("NÓMINA"); the brief uses sentence case ("Nómina").
  const label =
    !preserveCase && text === text.toUpperCase()
      ? text.charAt(0) + text.slice(1).toLocaleLowerCase(lang)
      : text;
  return (
    <h1
      id={id}
      ref={headingRef}
      tabIndex={focusable ? -1 : undefined}
      className={`${size === "md" ? "text-3xl sm:text-4xl" : "text-4xl sm:text-5xl"} tracking-tight outline-none`}
    >
      <span className="relative inline-block break-words">
        {label}
        <HandUnderline
          className="absolute -bottom-2 -left-2 h-3 w-[calc(100%+1rem)] text-rosa"
          width={2.2}
        />
      </span>
    </h1>
  );
}
