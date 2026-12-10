import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useEffect, useId, useState } from "react";
import { AlertTriangle } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { ToneBadge } from "@/components/recruiting/recruiting-ui";
import { getRecruitingPublicFormFn } from "@/lib/recruiting-public-form.functions";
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
  onDirtyChange?: (dirty: boolean) => void;
  onGoToForm?: () => void;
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
  onDirtyChange,
  onGoToForm,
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
    onSuccess: async (result, publish) => {
      if (result.kind === "ok") {
        setDraft(result.posting);
        setProblem(undefined);
        toast.success(
          publish
            ? t(published ? "atsUi.posting.saved" : "atsUi.posting.publishedToast")
            : t(published ? "atsUi.posting.unpublishedToast" : "atsUi.posting.saved"),
        );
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
  const form = useQuery({
    queryKey: ["recruiting-public-form", orgId, jobId, userId],
    queryFn: () => getRecruitingPublicFormFn({ data: { orgId, jobId } }),
    retry: false,
    gcTime: 0,
  });
  const baseline = query.data ?? { slug: "", title: defaultTitle, description: "" };
  const dirty =
    Boolean(draft) &&
    (fields.slug !== baseline.slug ||
      fields.title !== baseline.title ||
      fields.description !== baseline.description);
  useEffect(() => onDirtyChange?.(dirty), [dirty, onDirtyChange]);
  const noForm = form.isSuccess && !form.data;
  const visibility = postingVisibility(
    links.data,
    query.data ? { published: query.data.published, closesAt: query.data.closes_at } : undefined,
    jobStatus,
  );
  const slug = links.data?.orgSlug ?? orgSlug;
  const publicPath =
    visibility === "public" && slug && query.data ? postingPath(slug, query.data.slug) : undefined;

  return (
    <Card aria-labelledby={`${prefix}-title`} role="region" className="grid gap-4 p-5">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 id={`${prefix}-title`} className="text-lg font-semibold">
          {t("ats.posting.title")}
        </h2>
        {query.isSuccess && (
          <ToneBadge tone={published ? "success" : "neutral"}>
            {published ? t("atsUi.posting.published") : t("atsUi.posting.unpublished")}
          </ToneBadge>
        )}
      </div>
      {query.isPending ? (
        <p role="status">{t("ats.common.loading")}</p>
      ) : query.isError ? (
        <p role="alert">{t("ats.posting.loadError")}</p>
      ) : (
        <form
          className="grid gap-4"
          onSubmit={(event) => {
            event.preventDefault();
            const action = (event.nativeEvent as SubmitEvent).submitter?.getAttribute("value");
            if (problem !== "conflict" && !save.isPending) save.mutate(action === "publish");
          }}
        >
          {noForm && (
            <div
              role="status"
              className="flex flex-wrap items-start gap-3 rounded-xl border border-amber-200 bg-amber-50 p-4 text-sm text-amber-900"
            >
              <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
              <p className="min-w-0 flex-1">{t("atsUi.posting.noForm")}</p>
              {onGoToForm && (
                <Button type="button" size="sm" variant="outline" onClick={onGoToForm}>
                  {t("atsUi.posting.goToForm")}
                </Button>
              )}
            </div>
          )}
          {publicPath && (
            <div className="rounded-xl border bg-muted/20 p-3">
              <PublicLinkField label={t("ats.links.jobUrl")} path={publicPath} />
            </div>
          )}
          {links.data && !links.data.publicCareersEnabled && (
            <CareersPortalNotice links={links.data} canConfigure={canConfigure} />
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
          {!canPublish && !published && (
            <p className="text-sm text-muted-foreground">{t("atsUi.posting.openFirst")}</p>
          )}
          <div className="grid gap-4 sm:grid-cols-2">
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
          </div>
          <div className="grid gap-1.5">
            <Label htmlFor={`${prefix}-description`}>{t("ats.posting.publicDescription")}</Label>
            <Textarea
              id={`${prefix}-description`}
              required
              rows={12}
              maxLength={20000}
              aria-describedby={`${prefix}-description-hint`}
              value={fields.description}
              onChange={(event) => setDraft({ ...fields, description: event.target.value })}
            />
            <p id={`${prefix}-description-hint`} className="text-xs text-muted-foreground">
              {t("atsUi.posting.descriptionHint")}
            </p>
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
          <div className="sticky bottom-0 z-10 flex flex-wrap items-center justify-end gap-2 rounded-xl border bg-card/95 px-4 py-3 shadow-sm backdrop-blur">
            {dirty && (
              <p className="mr-auto text-sm text-muted-foreground">{t("atsUi.common.unsaved")}</p>
            )}
            <Button
              type="submit"
              value="draft"
              variant="outline"
              disabled={
                problem === "conflict" ||
                save.isPending ||
                (!published && !dirty && Boolean(query.data))
              }
            >
              {published ? t("atsUi.posting.unpublish") : t("atsUi.posting.saveUnpublished")}
            </Button>
            <Button
              type="submit"
              value="publish"
              disabled={
                problem === "conflict" || save.isPending || !canPublish || (published && !dirty)
              }
            >
              {published ? t("atsUi.posting.saveChanges") : t("atsUi.posting.publish")}
            </Button>
          </div>
        </form>
      )}
    </Card>
  );
}
