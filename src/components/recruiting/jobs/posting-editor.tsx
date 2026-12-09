import { useMutation, useQuery } from "@tanstack/react-query";
import { useId, useState } from "react";
import { ExternalLink } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { useT } from "@/lib/i18n";
import {
  getRecruitingPostingFn,
  saveRecruitingPostingFn,
} from "@/lib/recruiting-posting.functions";

type Props = {
  orgId: string;
  jobId: string;
  userId: string;
  /** Organization slug, for the link to the public posting. */
  orgSlug?: string;
  defaultTitle: string;
  canPublish: boolean;
};
type Fields = { slug: string; title: string; description: string; version: number };

export function PostingEditor({ orgId, jobId, userId, orgSlug, defaultTitle, canPublish }: Props) {
  const { t } = useT();
  const prefix = useId();
  const [draft, setDraft] = useState<Fields>();
  const [problem, setProblem] = useState<"conflict" | "slug_taken">();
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
      await query.refetch();
    },
  });
  const published = query.data?.published === true;
  const publicPath =
    published && orgSlug && query.data ? `/careers/${orgSlug}/${query.data.slug}` : undefined;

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
            <a
              className="inline-flex items-center gap-1 text-sm font-medium text-primary underline-offset-4 hover:underline"
              href={publicPath}
              target="_blank"
              rel="noreferrer"
            >
              {t("ats.posting.viewPublic")}
              <ExternalLink aria-hidden="true" className="size-3.5" />
            </a>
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
