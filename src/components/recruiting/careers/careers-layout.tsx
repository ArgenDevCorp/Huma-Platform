import type { ReactNode } from "react";
import { Link } from "@tanstack/react-router";
import { SearchX } from "lucide-react";
import { Button } from "@/components/ui/button";
import { useT } from "@/lib/i18n";
import { parsePostingDescription } from "@/lib/recruiting/posting-format";

/** Public careers frame: company line on top, "Con tecnología de HUMA" at the bottom. */
export function CareersShell({ company, children }: { company?: string; children: ReactNode }) {
  const { t } = useT();
  return (
    <div className="flex min-h-dvh flex-col bg-background">
      {company && (
        <header className="border-b bg-card">
          <div className="mx-auto flex w-full max-w-3xl items-center gap-3 px-5 py-4 sm:px-8">
            <span
              aria-hidden="true"
              className="grid h-9 w-9 shrink-0 place-items-center rounded-lg bg-primary text-sm font-bold text-primary-foreground"
            >
              {company.trim().charAt(0).toUpperCase()}
            </span>
            <p className="truncate font-semibold">{company}</p>
          </div>
        </header>
      )}
      <main className="mx-auto w-full max-w-3xl flex-1 px-5 py-10 sm:px-8 sm:py-12">
        {children}
      </main>
      <footer className="py-6 text-center text-xs text-muted-foreground">
        {t("atsUi.careers.poweredBy")}
      </footer>
    </div>
  );
}

export function CareersNotFound({ orgSlug }: { orgSlug?: string }) {
  const { t } = useT();
  return (
    <CareersShell>
      <div className="mx-auto max-w-md space-y-4 py-16 text-center">
        <SearchX className="mx-auto h-10 w-10 text-muted-foreground" aria-hidden="true" />
        <h1 className="text-2xl font-semibold">{t("atsUi.careers.notFoundTitle")}</h1>
        <p className="text-muted-foreground">{t("atsUi.careers.notFoundBody")}</p>
        {orgSlug && (
          <Button asChild variant="outline">
            <Link to="/careers/$orgSlug" params={{ orgSlug }}>
              {t("atsUi.careers.toPortal")}
            </Link>
          </Button>
        )}
      </div>
    </CareersShell>
  );
}

export function PostingDescription({ text }: { text: string | null }) {
  return (
    <div className="space-y-4 leading-relaxed wrap-anywhere">
      {parsePostingDescription(text).map((block, index) =>
        block.type === "heading" ? (
          <h2 key={index} className="pt-2 text-lg font-semibold">
            {block.text}
          </h2>
        ) : block.type === "list" ? (
          <ul key={index} className="list-disc space-y-1 pl-5">
            {block.items.map((item, at) => (
              <li key={at}>{item}</li>
            ))}
          </ul>
        ) : (
          <p key={index} className="whitespace-pre-line">
            {block.text}
          </p>
        ),
      )}
    </div>
  );
}
