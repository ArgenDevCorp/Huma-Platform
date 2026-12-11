/** One published company post as employees see it (portal home). */
import { useState } from "react";
import { Pin } from "lucide-react";
import { SafeMarkdown } from "@/components/news/safe-markdown";
import { Badge } from "@/components/ui/badge";
import { useT } from "@/lib/i18n";
import { formatPostDate, type CompanyPost } from "@/lib/news/types";

const LONG = 600;

export function PostCard({ post }: { post: CompanyPost }) {
  const { t, lang } = useT();
  const long = post.body.length > LONG;
  const [open, setOpen] = useState(false);
  return (
    <article className="space-y-2 rounded-xl border border-border bg-card p-5 shadow-[0_1px_2px_rgb(58_23_71/0.06)] sm:p-6">
      <header className="flex flex-wrap items-start justify-between gap-2">
        <h3 className="min-w-0 text-base font-semibold [overflow-wrap:anywhere]">{post.title}</h3>
        {post.pinned && (
          <Badge variant="secondary" className="gap-1">
            <Pin aria-hidden className="h-3 w-3" />
            {t("directory.news.pinned")}
          </Badge>
        )}
      </header>
      {post.publishedAt && (
        <p className="text-xs text-muted-foreground">
          {t("directory.news.publishedOn", { date: formatPostDate(post.publishedAt, lang) })}
        </p>
      )}
      <div className={long && !open ? "relative max-h-48 overflow-hidden" : undefined}>
        <SafeMarkdown source={post.body} />
        {long && !open && (
          <div className="pointer-events-none absolute inset-x-0 bottom-0 h-12 bg-gradient-to-t from-card" />
        )}
      </div>
      {long && (
        <button
          type="button"
          className="text-sm font-semibold text-primary hover:underline"
          aria-expanded={open}
          onClick={() => setOpen((v) => !v)}
        >
          {open ? t("directory.news.readLess") : t("directory.news.readMore")}
        </button>
      )}
    </article>
  );
}
