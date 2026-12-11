/**
 * Latest company news on the portal home (pinned first): a flat list (title, excerpt, age); posts
 * are always from the company, so no per-post author mark.
 */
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
import { daysBetween, orgDay, relativeDays } from "@/lib/portal/home";

export function NewsWidget({
  orgId,
  today,
  timeZone,
}: {
  orgId: string;
  today: string;
  timeZone: string;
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
        <ul className="-mx-2 divide-y divide-border">
          {list.slice(0, 3).map((p) => {
            const age = p.publishedAt ? daysBetween(orgDay(p.publishedAt, timeZone), today) : null;
            return (
              <li key={p.id}>
                <Link
                  to="/portal/news"
                  hash={`post-${p.id}`}
                  className="block rounded-lg px-2 py-3 transition-colors hover:bg-muted/50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring motion-reduce:transition-none"
                >
                  <div className="flex items-start gap-3">
                    <h3 className="min-w-0 flex-1 text-base font-semibold [overflow-wrap:anywhere]">
                      {p.title}
                    </h3>
                    {p.pinned && (
                      <span className="inline-flex shrink-0 items-center gap-1 rounded-full bg-secondary px-2 py-0.5 text-xs font-medium text-secondary-foreground">
                        <Pin aria-hidden className="h-3 w-3" />
                        {t("directory.news.pinned")}
                      </span>
                    )}
                  </div>
                  <p className="mt-1 line-clamp-2 text-sm text-muted-foreground">
                    {markdownExcerpt(p.body, 220)}
                  </p>
                  {age !== null && (
                    <time
                      dateTime={p.publishedAt ?? undefined}
                      title={formatPostDate(p.publishedAt, lang)}
                      className="mt-1.5 block text-xs text-muted-foreground"
                    >
                      {relativeDays(-Math.max(0, age), lang)}
                    </time>
                  )}
                </Link>
              </li>
            );
          })}
        </ul>
      )}
    </PortalCard>
  );
}
