/** Latest company news on the portal home (pinned first), with a link to every post. */
import { Link } from "@tanstack/react-router";
import { ArrowRight, Megaphone, Pin } from "lucide-react";
import {
  EmptyState,
  PortalCard,
  WidgetError,
  WidgetSkeleton,
} from "@/components/portal/portal-card";
import { useT } from "@/lib/i18n";
import { usePortalPosts } from "@/lib/directory/hooks";
import { markdownExcerpt } from "@/lib/news/markdown";
import { formatPostDate } from "@/lib/news/types";
import { daysBetween, orgInitials, relativeDays } from "@/lib/portal/home";

export function NewsWidget({
  orgId,
  orgName,
  logoUrl,
  today,
}: {
  orgId: string;
  orgName: string;
  logoUrl: string | null;
  today: string;
}) {
  const { t, lang } = useT();
  const posts = usePortalPosts(orgId);
  const list = posts.data ?? [];
  return (
    <PortalCard
      id="portal-news"
      icon={Megaphone}
      title={t("directory.news.title")}
      action={
        list.length > 0 ? (
          <Link
            to="/portal/news"
            className="inline-flex min-h-11 items-center gap-1 font-semibold text-primary hover:underline"
          >
            {t("portalUx.news.seeAll")}
            <ArrowRight aria-hidden className="h-4 w-4" />
          </Link>
        ) : null
      }
    >
      {posts.isPending ? (
        <WidgetSkeleton rows={2} />
      ) : posts.isError ? (
        <WidgetError onRetry={() => void posts.refetch()} />
      ) : list.length === 0 ? (
        <EmptyState
          compact
          icon={Megaphone}
          title={t("portalUx.news.emptyTitle")}
          body={t("portalUx.news.emptyBody")}
        />
      ) : (
        <ul className="space-y-3">
          {list.slice(0, 3).map((p) => {
            const age = p.publishedAt ? daysBetween(p.publishedAt.slice(0, 10), today) : null;
            return (
              <li key={p.id}>
                <Link
                  to="/portal/news"
                  hash={`post-${p.id}`}
                  className="block rounded-xl border border-border p-4 transition-colors hover:bg-muted/50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring motion-reduce:transition-none"
                >
                  <div className="flex items-center gap-2 text-xs text-muted-foreground">
                    {logoUrl ? (
                      <img
                        src={logoUrl}
                        alt=""
                        className="h-6 w-6 rounded-full bg-white object-contain"
                      />
                    ) : (
                      <span
                        aria-hidden
                        className="grid h-6 w-6 place-items-center rounded-full bg-primary text-[9px] font-bold text-primary-foreground"
                      >
                        {orgInitials(orgName)}
                      </span>
                    )}
                    <span className="font-medium text-foreground">{orgName}</span>
                    {age !== null && (
                      <>
                        <span aria-hidden>·</span>
                        <time
                          dateTime={p.publishedAt ?? undefined}
                          title={formatPostDate(p.publishedAt, lang)}
                        >
                          {relativeDays(-Math.max(0, age), lang)}
                        </time>
                      </>
                    )}
                    {p.pinned && (
                      <span className="ml-auto inline-flex items-center gap-1 rounded-full bg-secondary px-2 py-0.5 font-medium text-secondary-foreground">
                        <Pin aria-hidden className="h-3 w-3" />
                        {t("directory.news.pinned")}
                      </span>
                    )}
                  </div>
                  <h3 className="mt-2 text-base font-semibold [overflow-wrap:anywhere]">
                    {p.title}
                  </h3>
                  <p className="mt-1 line-clamp-2 text-sm text-muted-foreground">
                    {markdownExcerpt(p.body, 220)}
                  </p>
                </Link>
              </li>
            );
          })}
        </ul>
      )}
    </PortalCard>
  );
}
