import { useId } from "react";
import { Copy, ExternalLink } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import {
  Tooltip,
  TooltipContent,
  TooltipProvider,
  TooltipTrigger,
} from "@/components/ui/tooltip";
import { useT } from "@/lib/i18n";
import type { RecruitingPostingLink, RecruitingPublicLinks } from "@/lib/recruiting-links.functions";

/** Absolute URL of a public path in the current deployment (staging and production differ). */
export function absoluteUrl(path: string): string {
  if (typeof window === "undefined") return path;
  return new URL(path, window.location.origin).toString();
}

export const careersPath = (orgSlug: string) => `/careers/${orgSlug}`;
export const postingPath = (orgSlug: string, jobSlug: string) => `/careers/${orgSlug}/${jobSlug}`;

/** Why a vacancy's posting is (not) public. Mirrors public.recruiting_public_postings. */
export type PostingVisibility = "public" | "portal_off" | "not_published" | "not_open" | "expired";

export function postingVisibility(
  links: Pick<RecruitingPublicLinks, "publicCareersEnabled"> | undefined,
  posting: Pick<RecruitingPostingLink, "published" | "closesAt"> | undefined,
  jobStatus: string,
  now = Date.now(),
): PostingVisibility {
  if (!posting?.published) return "not_published";
  if (jobStatus !== "open") return "not_open";
  if (posting.closesAt && Date.parse(posting.closesAt) <= now) return "expired";
  if (!links?.publicCareersEnabled) return "portal_off";
  return "public";
}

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
 * The careers portal address (on) or how to turn it on (off). `settingsHref` only for owners and
 * admins, who can change the setting.
 */
export function CareersPortalNotice({
  links,
  canConfigure,
  settingsHref = "/dashboard/settings#recruiting",
}: {
  links: RecruitingPublicLinks;
  canConfigure: boolean;
  settingsHref?: string;
}) {
  const { t } = useT();
  if (links.publicCareersEnabled) {
    return (
      <div className="rounded-lg border p-4">
        <PublicLinkField label={t("ats.links.careersUrl")} path={careersPath(links.orgSlug)} />
      </div>
    );
  }
  return (
    <div className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-dashed p-4 text-sm">
      <p className="text-muted-foreground">
        {t("ats.links.careersOff")}{" "}
        {canConfigure ? t("ats.links.careersOffAdmin") : t("ats.links.careersOffMember")}
      </p>
      {canConfigure && (
        <Button asChild variant="outline" size="sm">
          <a href={settingsHref}>{t("ats.links.goToSettings")}</a>
        </Button>
      )}
    </div>
  );
}
