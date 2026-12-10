import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useId, useState } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { useT } from "@/lib/i18n";
import {
  getRecruitingPostingFn,
  saveRecruitingPostingFn,
} from "@/lib/recruiting-posting.functions";
import { getRecruitingPublicLinksFn } from "@/lib/recruiting-links.functions";
import { CareersPortalNotice, PublicLinkField } from "@/components/recruiting/public-link";
import { postingPath, postingVisibility } from "@/lib/recruiting/public-links";

type Props = {
  orgId: string;
  jobId: string;
  userId: string;
  /** Organization slug, for the link to the public posting. */
  orgSlug?: string;
  defaultTitle: string;
  canPublish: boolean;
  /** Vacancy status: a posting is public only while the vacancy is open. */
  jobStatus: string;
  /** Owners and admins: may change the careers portal setting. */
  canConfigure: boolean;
};
type Fields = { slug: string; title: string; description: string; version: number };

export function PostingEditor({
  orgId,
  jobId,
  userId,
  orgSlug,
  defaultTitle,
  canPublish,
  jobStatus,
  canConfigure,
}: Props) {
  const { t } = useT();
  const prefix = useId();
  const [draft, setDraft] = useState<Fields>();
  const [problem, setProblem] = useState<"conflict" | "slug_taken">();
  const queryClient = useQueryClient();
  const data = { orgId, jobId };
  const query = useQuery({
    queryKey: ["recruiting-posting", orgId, jobId, userId],
    queryFn: () => getRecruitingPostingFn({ data }),
    retry: false,
    gcTime: 0,
  });
  const fields = draft ??
    query.data ?? { slug: "", title: defaultTitle, description: "", version: 0 };
  const save = useMutation({
    mutationFn: (published: boolean) =>
      saveRecruitingPostingFn({
        data: {
          ...data,
          slug: fields.slug,
          title: fields.title,
          description: fields.description,
          expectedVersion: fields.version,
          published,
        },
      }),
    onSuccess: async (result) => {
      if (result.kind === "ok") {
        setDraft(result.posting);
        setProblem(undefined);
      } else setProblem(result.kind);
      // The jobs list reads its "public posting" column from this cache.
      await Promise.all([
        query.refetch(),
        queryClient.invalidateQueries({ queryKey: ["recruiting-posting-links", orgId] }),
      ]);
    },
  });
  const links = useQuery({
    queryKey: ["recruiting-public-links", orgId, userId],
    queryFn: () => getRecruitingPublicLinksFn({ data: { orgId } }),
    retry: false,
  });
  const published = query.data?.published === true;
  const visibility = postingVisibility(
    links.data,
    query.data ? { published: query.data.published, closesAt: query.data.closes_at } : undefined,
    jobStatus,
  );
  const slug = links.data?.orgSlug ?? orgSlug;
  const publicPath =
    visibility === "public" && slug && query.data ? postingPath(slug, query.data.slug) : undefined;

  return (
    <section
      aria-labelledby={`${prefix}-title`}
      className="mx-auto mt-6 grid max-w-4xl gap-4 rounded-lg border p-5"
    >
      <h2 id={`${prefix}-title`} className="text-lg font-semibold">
        {t("ats.posting.title")}
      </h2>
      {query.isPending ? (
        <p role="status">{t("ats.common.loading")}</p>
      ) : query.isError ? (
        <p role="alert">{t("ats.posting.loadError")}</p>
      ) : (
        <form
          className="grid gap-3"
          onSubmit={(event) => {
            event.preventDefault();
            const action = (event.nativeEvent as SubmitEvent).submitter?.getAttribute("value");
            if (problem !== "conflict" && !save.isPending) save.mutate(action === "publish");
          }}
        >
          <p className="text-sm text-muted-foreground" role="status">
            {published ? t("ats.posting.published") : t("ats.posting.draft")}
            {!canPublish && !published && ` · ${t("ats.posting.openFirst")}`}
          </p>
          {publicPath && (
            <div className="rounded-lg border bg-muted/20 p-3">
              <PublicLinkField label={t("ats.links.jobUrl")} path={publicPath} />
            </div>
          )}
          {links.data && !links.data.publicCareersEnabled && (
            <CareersPortalNotice links={links.data} canConfigure={canConfigure} />
          )}
          {published && links.isPending && (
            <p role="status" className="text-sm text-muted-foreground">
              {t("ats.common.loading")}
            </p>
          )}
          {published && links.isError && (
            <div role="alert" className="flex flex-wrap items-center gap-2 text-sm">
              <span>{t("ats.links.loadError")}</span>
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={() => void links.refetch()}
              >
                {t("ats.links.retry")}
              </Button>
            </div>
          )}
          {links.data && published && visibility === "expired" && (
            <p className="text-sm text-muted-foreground">{t("ats.links.jobExpired")}</p>
          )}
          {links.data && published && visibility === "not_open" && (
            <p className="text-sm text-muted-foreground">{t("ats.links.jobNotOpen")}</p>
          )}
          {links.data && !published && (
            <p className="text-sm text-muted-foreground">{t("ats.links.jobNotPublished")}</p>
          )}
          <div className="grid gap-1.5">
            <Label htmlFor={`${prefix}-slug`}>{t("ats.posting.slug")}</Label>
            <Input
              id={`${prefix}-slug`}
              required
              maxLength={120}
              pattern="[a-z0-9]+(-[a-z0-9]+)*"
              aria-describedby={`${prefix}-slug-hint`}
              value={fields.slug}
              onChange={(event) => setDraft({ ...fields, slug: event.target.value })}
            />
            <p id={`${prefix}-slug-hint`} className="text-xs text-muted-foreground">
              {t("ats.posting.slugHint")}
            </p>
          </div>
          <div className="grid gap-1.5">
            <Label htmlFor={`${prefix}-public-title`}>{t("ats.posting.publicTitle")}</Label>
            <Input
              id={`${prefix}-public-title`}
              required
              maxLength={120}
              value={fields.title}
              onChange={(event) => setDraft({ ...fields, title: event.target.value })}
            />
          </div>
          <div className="grid gap-1.5">
            <Label htmlFor={`${prefix}-description`}>{t("ats.posting.publicDescription")}</Label>
            <Textarea
              id={`${prefix}-description`}
              required
              maxLength={20000}
              value={fields.description}
              onChange={(event) => setDraft({ ...fields, description: event.target.value })}
            />
          </div>
          {problem === "conflict" && (
            <div role="alert" className="space-y-2 text-sm">
              <p>{t("ats.posting.conflict")}</p>
              <Button
                type="button"
                variant="outline"
                onClick={() => {
                  setDraft(undefined);
                  setProblem(undefined);
                }}
              >
                {t("ats.posting.reload")}
              </Button>
            </div>
          )}
          {problem === "slug_taken" && (
            <p role="alert" className="text-sm text-destructive">
              {t("ats.posting.slugTaken")}
            </p>
          )}
          {save.isError && (
            <p role="alert" className="text-sm text-destructive">
              {t("ats.posting.saveError")}
            </p>
          )}
          <div className="flex flex-wrap gap-2">
            <Button
              type="submit"
              value="draft"
              variant="outline"
              disabled={problem === "conflict" || save.isPending}
            >
              {published ? t("ats.posting.unpublish") : t("ats.posting.saveDraft")}
            </Button>
            <Button
              type="submit"
              value="publish"
              disabled={problem === "conflict" || save.isPending || !canPublish}
            >
              {t("ats.posting.publish")}
            </Button>
          </div>
        </form>
      )}
    </section>
  );
}
