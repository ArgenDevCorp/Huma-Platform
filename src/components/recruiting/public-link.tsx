import { useId } from "react";
import { Link } from "@tanstack/react-router";
import { Copy, ExternalLink, Globe } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Tooltip, TooltipContent, TooltipProvider, TooltipTrigger } from "@/components/ui/tooltip";
import { useT } from "@/lib/i18n";
import type { RecruitingPublicLinks } from "@/lib/recruiting-links.functions";
import { absoluteUrl, careersPath } from "@/lib/recruiting/public-links";

async function copy(url: string, t: (key: string) => string) {
  try {
    await navigator.clipboard.writeText(url);
    toast.success(t("ats.links.copied"));
  } catch {
    toast.error(t("ats.links.copyError"));
  }
}

/** Copy and open buttons for a public URL. `compact`: icon buttons only (table rows). */
export function PublicLinkActions({
  path,
  name,
  compact = false,
}: {
  path: string;
  /** What the link is, for the accessible names of the icon buttons. */
  name: string;
  compact?: boolean;
}) {
  const { t } = useT();
  const url = absoluteUrl(path);
  if (compact) {
    return (
      <TooltipProvider>
        <div className="flex items-center gap-1">
          <Tooltip>
            <TooltipTrigger asChild>
              <Button
                type="button"
                variant="ghost"
                size="icon"
                className="size-8"
                aria-label={`${t("ats.links.copy")} — ${name}`}
                onClick={() => void copy(url, t)}
              >
                <Copy aria-hidden="true" />
              </Button>
            </TooltipTrigger>
            <TooltipContent>{t("ats.links.copy")}</TooltipContent>
          </Tooltip>
          <Tooltip>
            <TooltipTrigger asChild>
              <Button asChild variant="ghost" size="icon" className="size-8">
                <a
                  href={path}
                  target="_blank"
                  rel="noreferrer"
                  aria-label={`${t("ats.links.openNewTab")} — ${name}`}
                >
                  <ExternalLink aria-hidden="true" />
                </a>
              </Button>
            </TooltipTrigger>
            <TooltipContent>{t("ats.links.openNewTab")}</TooltipContent>
          </Tooltip>
        </div>
      </TooltipProvider>
    );
  }
  return (
    <div className="flex flex-wrap gap-2">
      <Button type="button" variant="outline" size="sm" onClick={() => void copy(url, t)}>
        <Copy aria-hidden="true" />
        {t("ats.links.copy")}
      </Button>
      <Button asChild variant="outline" size="sm">
        <a href={path} target="_blank" rel="noreferrer">
          <ExternalLink aria-hidden="true" />
          {t("ats.links.open")}
          <span className="sr-only"> — {t("ats.links.openNewTab")}</span>
        </a>
      </Button>
    </div>
  );
}

/** A labelled public URL, selectable as text, with copy and open. */
export function PublicLinkField({ label, path }: { label: string; path: string }) {
  const id = useId();
  const url = absoluteUrl(path);
  return (
    <div className="grid gap-1.5">
      <span id={id} className="text-sm font-medium">
        {label}
      </span>
      <div className="flex flex-wrap items-center gap-2">
        <code
          aria-labelledby={id}
          className="min-w-0 max-w-full select-all break-all rounded-md border bg-muted/40 px-2.5 py-1.5 text-sm"
        >
          {url}
        </code>
        <PublicLinkActions path={path} name={label} />
      </div>
    </div>
  );
}

/**
 * The careers portal address in one compact line (on), or a notice with "Activar portal" for
 * owners and admins (off), who can change the setting.
 */
export function CareersPortalNotice({
  links,
  canConfigure,
}: {
  links: RecruitingPublicLinks;
  canConfigure: boolean;
}) {
  const { t } = useT();
  if (links.publicCareersEnabled) {
    const path = careersPath(links.orgSlug);
    return (
      <div className="flex flex-wrap items-center gap-x-3 gap-y-2 rounded-xl border bg-card px-4 py-2.5 text-sm">
        <Globe className="h-4 w-4 shrink-0 text-muted-foreground" aria-hidden="true" />
        <span className="font-medium">{t("atsUi.jobs.portalOn")}</span>
        <code
          className="min-w-0 flex-1 select-all truncate text-muted-foreground"
          title={t("ats.links.careersEmptyHint")}
        >
          {absoluteUrl(path)}
        </code>
        <PublicLinkActions path={path} name={t("ats.links.careersUrl")} compact />
      </div>
    );
  }
  return (
    <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-dashed bg-card px-4 py-3 text-sm">
      <p className="flex items-center gap-2 text-muted-foreground">
        <Globe className="h-4 w-4 shrink-0" aria-hidden="true" />
        <span>
          {t("atsUi.jobs.portalOff")} {!canConfigure && t("atsUi.jobs.portalOffMember")}
        </span>
      </p>
      {canConfigure && (
        <Button asChild variant="outline" size="sm">
          <Link to="/dashboard/settings/recruiting" hash="general">
            {t("atsUi.jobs.enablePortal")}
          </Link>
        </Button>
      )}
    </div>
  );
}
