import { createFileRoute, useRouteContext } from "@tanstack/react-router";
import { useState } from "react";
import { toast } from "sonner";
import { Pencil, Pin, Plus, Trash2 } from "lucide-react";
import { SafeMarkdown } from "@/components/news/safe-markdown";
import { PageTitle } from "@/components/page-title";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Checkbox } from "@/components/ui/checkbox";
import {
  Dialog,
  DialogContent,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import {
  useCompanyPosts,
  useDeleteCompanyPost,
  useSaveCompanyPost,
  useSetCompanyPostPublished,
} from "@/lib/directory/hooks";
import { translate, useT } from "@/lib/i18n";
import {
  canManageNews,
  formatPostDate,
  POST_BODY_MAX,
  POST_TITLE_MAX,
  type CompanyPost,
} from "@/lib/news/types";
import { humaHead } from "@/lib/page-head";
import { useModuleAccess } from "@/lib/people/hooks";

export const Route = createFileRoute("/dashboard/news")({
  head: () => humaHead(translate("directory.meta.news"), translate("directory.admin.subtitle")),
  component: NewsPage,
});

function NewsPage() {
  const { t } = useT();
  const { session } = useRouteContext({ from: "/dashboard" });
  const role = session.memberships.find(
    (m) => m.organizationId === session.activeOrganizationId,
  )?.role;
  const access = useModuleAccess();
  const allowed = canManageNews(role === "owner" || role === "admin", access.home);
  const posts = useCompanyPosts(allowed);
  const [editing, setEditing] = useState<CompanyPost | "new" | null>(null);
  const [deleting, setDeleting] = useState<CompanyPost | null>(null);
  const publish = useSetCompanyPostPublished();
  const remove = useDeleteCompanyPost();
  const onError = () => toast.error(t("directory.errors.save"));

  if (!allowed) {
    return (
      <div className="space-y-6">
        <PageTitle>{t("directory.admin.title")}</PageTitle>
        <Card className="p-6 text-center text-sm text-muted-foreground">
          {t("directory.admin.forbidden")}
        </Card>
      </div>
    );
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div className="space-y-1">
          <PageTitle>{t("directory.admin.title")}</PageTitle>
          <p className="text-sm text-muted-foreground">{t("directory.admin.subtitle")}</p>
        </div>
        <Button onClick={() => setEditing("new")}>
          <Plus className="mr-1 h-4 w-4" />
          {t("directory.admin.new")}
        </Button>
      </div>

      {posts.isPending ? (
        <p className="text-sm text-muted-foreground">…</p>
      ) : posts.isError || !posts.data ? (
        <Card className="p-6 text-center text-sm">
          <p>{t("directory.errors.load")}</p>
          <Button variant="outline" className="mt-3" onClick={() => void posts.refetch()}>
            {t("directory.errors.retry")}
          </Button>
        </Card>
      ) : posts.data.length === 0 ? (
        <Card className="p-6 text-center text-sm text-muted-foreground">
          {t("directory.admin.empty")}
        </Card>
      ) : (
        <ul className="space-y-3">
          {posts.data.map((p) => (
            <li key={p.id}>
              <Card className="space-y-3 p-4">
                <div className="flex flex-wrap items-start justify-between gap-2">
                  <div className="min-w-0 space-y-1">
                    <h2 className="text-base font-semibold [overflow-wrap:anywhere]">{p.title}</h2>
                    <div className="flex flex-wrap items-center gap-2 text-xs text-muted-foreground">
                      <Badge variant={p.publishedAt ? "default" : "outline"}>
                        {p.publishedAt
                          ? t("directory.admin.published")
                          : t("directory.admin.draft")}
                      </Badge>
                      {p.pinned && (
                        <Badge variant="secondary" className="gap-1">
                          <Pin aria-hidden className="h-3 w-3" />
                          {t("directory.admin.pinned")}
                        </Badge>
                      )}
                      <PostDate post={p} />
                    </div>
                  </div>
                  <div className="flex flex-wrap gap-2">
                    <Button
                      size="sm"
                      variant={p.publishedAt ? "outline" : "default"}
                      disabled={publish.isPending}
                      onClick={() =>
                        publish.mutate(
                          { id: p.id, published: !p.publishedAt },
                          {
                            onSuccess: () =>
                              toast.success(
                                t(
                                  p.publishedAt
                                    ? "directory.admin.unpublishedToast"
                                    : "directory.admin.publishedToast",
                                ),
                              ),
                            onError,
                          },
                        )
                      }
                    >
                      {p.publishedAt
                        ? t("directory.admin.unpublish")
                        : t("directory.admin.publish")}
                    </Button>
                    <Button
                      size="sm"
                      variant="ghost"
                      aria-label={`${t("directory.admin.edit")}: ${p.title}`}
                      onClick={() => setEditing(p)}
                    >
                      <Pencil className="h-4 w-4" />
                    </Button>
                    <Button
                      size="sm"
                      variant="ghost"
                      aria-label={`${t("directory.admin.delete")}: ${p.title}`}
                      onClick={() => setDeleting(p)}
                    >
                      <Trash2 className="h-4 w-4" />
                    </Button>
                  </div>
                </div>
                <div className="max-h-40 overflow-hidden">
                  <SafeMarkdown source={p.body} />
                </div>
              </Card>
            </li>
          ))}
        </ul>
      )}

      {editing && (
        <PostDialog post={editing === "new" ? null : editing} onClose={() => setEditing(null)} />
      )}

      <AlertDialog open={!!deleting} onOpenChange={(o) => !o && setDeleting(null)}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>{t("directory.admin.deleteTitle")}</AlertDialogTitle>
            <AlertDialogDescription>{t("directory.admin.deleteBody")}</AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>{t("directory.admin.cancel")}</AlertDialogCancel>
            <AlertDialogAction
              onClick={() => {
                if (!deleting) return;
                remove.mutate(deleting.id, {
                  onSuccess: () => toast.success(t("directory.admin.deletedToast")),
                  onError,
                });
                setDeleting(null);
              }}
            >
              {t("directory.admin.delete")}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  );
}

function PostDate({ post }: { post: CompanyPost }) {
  const { t, lang } = useT();
  if (post.publishedAt) {
    return (
      <span>
        {t("directory.news.publishedOn", { date: formatPostDate(post.publishedAt, lang) })}
      </span>
    );
  }
  if (post.updatedAt) {
    return (
      <span>{t("directory.admin.updated", { date: formatPostDate(post.updatedAt, lang) })}</span>
    );
  }
  return null;
}

function PostDialog({ post, onClose }: { post: CompanyPost | null; onClose: () => void }) {
  const { t } = useT();
  const save = useSaveCompanyPost();
  const [title, setTitle] = useState(post?.title ?? "");
  const [body, setBody] = useState(post?.body ?? "");
  const [pinned, setPinned] = useState(post?.pinned ?? false);
  const valid = title.trim().length > 0 && body.trim().length > 0 && !/[\r\n]/.test(title);
  return (
    <Dialog open onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="max-h-[90dvh] overflow-y-auto sm:max-w-2xl">
        <DialogHeader>
          <DialogTitle>{post ? t("directory.admin.edit") : t("directory.admin.new")}</DialogTitle>
        </DialogHeader>
        <form
          id="post-form"
          className="space-y-4"
          onSubmit={(e) => {
            e.preventDefault();
            if (!valid) return;
            save.mutate(
              { id: post?.id ?? null, title: title.trim(), body, pinned },
              {
                onSuccess: () => {
                  toast.success(t("directory.admin.savedToast"));
                  onClose();
                },
                onError: () => toast.error(t("directory.errors.save")),
              },
            );
          }}
        >
          <div className="space-y-1">
            <Label htmlFor="post-title">{t("directory.admin.titleLabel")}</Label>
            <Input
              id="post-title"
              value={title}
              maxLength={POST_TITLE_MAX}
              onChange={(e) => setTitle(e.target.value.replace(/[\r\n]/g, " "))}
              required
            />
          </div>
          <div className="space-y-1">
            <Label htmlFor="post-body">{t("directory.admin.bodyLabel")}</Label>
            <Textarea
              id="post-body"
              value={body}
              rows={8}
              maxLength={POST_BODY_MAX}
              onChange={(e) => setBody(e.target.value)}
              aria-describedby="post-body-hint"
              required
            />
            <p id="post-body-hint" className="text-xs text-muted-foreground">
              {t("directory.admin.bodyHint")}
            </p>
          </div>
          <div className="flex items-center gap-2">
            <Checkbox
              id="post-pinned"
              checked={pinned}
              onCheckedChange={(v) => setPinned(v === true)}
            />
            <Label htmlFor="post-pinned" className="text-sm font-normal">
              {t("directory.admin.pin")}
            </Label>
          </div>
          {body.trim() && (
            <div className="space-y-1">
              <p className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">
                {t("directory.admin.preview")}
              </p>
              <div className="rounded-md border border-dashed border-border p-3">
                <SafeMarkdown source={body} />
              </div>
            </div>
          )}
        </form>
        <DialogFooter>
          <Button type="button" variant="ghost" onClick={onClose}>
            {t("directory.admin.cancel")}
          </Button>
          <Button type="submit" form="post-form" disabled={!valid || save.isPending}>
            {t("directory.admin.save")}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
