import { createFileRoute, useRouteContext } from "@tanstack/react-router";
import { useEffect } from "react";
import { Megaphone } from "lucide-react";
import { PostCard } from "@/components/news/post-card";
import {
  EmptyState,
  PortalPageHeader,
  WidgetError,
  WidgetSkeleton,
} from "@/components/portal/portal-card";
import { usePortalPosts } from "@/lib/directory/hooks";
import { translate, useT } from "@/lib/i18n";
import { humaHead } from "@/lib/page-head";

export const Route = createFileRoute("/portal/news")({
  head: () => humaHead(translate("portalUx.news.meta"), translate("portalUx.news.meta")),
  component: PortalNewsPage,
});

/** Every published company post (pinned first), the same read as the home widget. */
function PortalNewsPage() {
  const { t } = useT();
  const { portalOrgId } = useRouteContext({ from: "/portal" });
  const posts = usePortalPosts(portalOrgId ?? "");
  // Arriving from a home card (#post-<id>): bring that post into view once loaded.
  useEffect(() => {
    if (!posts.data || typeof window === "undefined" || !window.location.hash) return;
    document.getElementById(window.location.hash.slice(1))?.scrollIntoView({ block: "start" });
  }, [posts.data]);
  return (
    <div className="mx-auto max-w-3xl space-y-6">
      <PortalPageHeader title={t("directory.news.title")} subtitle={t("portalUx.news.subtitle")} />
      {posts.isPending ? (
        <div className="rounded-xl border border-border bg-card p-6">
          <WidgetSkeleton rows={3} />
        </div>
      ) : posts.isError || !posts.data ? (
        <div className="rounded-xl border border-border bg-card p-6">
          <WidgetError onRetry={() => void posts.refetch()} />
        </div>
      ) : posts.data.length === 0 ? (
        <div className="rounded-xl border border-border bg-card p-6">
          <EmptyState
            icon={Megaphone}
            title={t("portalUx.news.emptyTitle")}
            body={t("portalUx.news.emptyBody")}
          />
        </div>
      ) : (
        <ul className="space-y-4">
          {posts.data.map((p) => (
            <li key={p.id} id={`post-${p.id}`} className="scroll-mt-20">
              <PostCard post={p} />
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
