/** "Mi info" (position, area, leader, tenure) and "Enlaces de la empresa". */
import { Link } from "@tanstack/react-router";
import { ArrowRight, Briefcase, ExternalLink, IdCard, Link2 } from "lucide-react";
import { PortalCard, WidgetError, WidgetSkeleton } from "@/components/portal/portal-card";
import { useT } from "@/lib/i18n";
import { usePortalCompanyLinks } from "@/lib/portal/hooks";
import { linkHost } from "@/lib/portal/links";
import { formatDay } from "@/components/absence-requests/request-bits";
import { tenure } from "@/lib/portal/home";
import type { PortalMe } from "@/lib/portal/types";

export function MyInfoWidget({
  me,
  today,
  id = "portal-info",
}: {
  me: PortalMe;
  today: string;
  id?: string;
}) {
  const { t, lang } = useT();
  const ten = tenure(me.hireDate, today);
  const tenureText = !ten
    ? t("portalUx.info.startsOn", { date: formatDay(me.hireDate, lang) })
    : ten.years > 0
      ? t("portalUx.info.years", { count: ten.years, org: me.organization.name })
      : ten.months > 0
        ? t("portalUx.info.months", { count: ten.months, org: me.organization.name })
        : t("portalUx.info.new", { org: me.organization.name });
  const rows: [string, string | null][] = [
    [t("portal.home.position"), me.position],
    [t("portal.home.department"), me.department],
    // Always shown (spec: puesto, área, líder, antigüedad), even before a leader is assigned.
    [t("portal.home.manager"), me.managerName || t("portalUx.info.noManager")],
  ];
  return (
    <PortalCard
      id={id}
      icon={IdCard}
      title={t("portalUx.info.title")}
      action={
        <Link
          to="/portal/profile"
          className="inline-flex min-h-11 items-center gap-1 font-semibold text-primary hover:underline"
        >
          {t("directory.nav.profile")}
          <ArrowRight aria-hidden className="h-4 w-4" />
        </Link>
      }
    >
      <dl className="space-y-2.5 text-sm">
        {rows
          .filter(([, v]) => !!v)
          .map(([k, v]) => (
            <div key={k} className="flex justify-between gap-3">
              <dt className="text-muted-foreground">{k}</dt>
              <dd className="truncate text-right font-medium">{v}</dd>
            </div>
          ))}
        <div className="flex items-center gap-2 rounded-lg bg-muted/60 px-3 py-2">
          <dt className="sr-only">{t("portal.home.hireDate")}</dt>
          <dd className="flex items-center gap-2" title={formatDay(me.hireDate, lang)}>
            <Briefcase aria-hidden className="h-4 w-4 shrink-0 text-muted-foreground" />
            {tenureText}
          </dd>
        </div>
      </dl>
    </PortalCard>
  );
}

/** Hidden when the company has no links (and while loading, to avoid a flash). */
export function LinksWidget({ orgId }: { orgId: string }) {
  const { t } = useT();
  const links = usePortalCompanyLinks(orgId);
  if (links.isSuccess && links.data.length === 0) return null;
  return (
    <PortalCard id="portal-links" icon={Link2} title={t("portalUx.links.title")}>
      {links.isPending ? (
        <WidgetSkeleton rows={2} />
      ) : links.isError ? (
        <WidgetError onRetry={() => void links.refetch()} />
      ) : (
        <ul className="-mx-2 space-y-0.5">
          {links.data.map((l, i) => (
            <li key={`${i}-${l.url}`}>
              <a
                href={l.url}
                target="_blank"
                rel="noopener noreferrer"
                className="group flex min-h-11 items-center gap-3 rounded-lg px-2 py-1.5 hover:bg-muted/60 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
              >
                <span className="min-w-0 flex-1">
                  <span className="block truncate text-sm font-medium group-hover:underline">
                    {l.label}
                  </span>
                  <span className="block truncate text-xs text-muted-foreground">
                    {linkHost(l.url)}
                  </span>
                </span>
                <ExternalLink aria-hidden className="h-4 w-4 shrink-0 text-muted-foreground" />
                <span className="sr-only">{t("portalUx.links.newTab")}</span>
              </a>
            </li>
          ))}
        </ul>
      )}
    </PortalCard>
  );
}
