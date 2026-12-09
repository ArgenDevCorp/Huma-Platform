import { useMutation, useQuery } from "@tanstack/react-query";
import { useState } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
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
  defaultTitle: string;
  canPublish: boolean;
};
type Fields = { slug: string; title: string; description: string; version: number };

export function PostingEditor({ orgId, jobId, userId, defaultTitle, canPublish }: Props) {
  const { lang } = useT();
  const es = lang === "es";
  const [draft, setDraft] = useState<Fields>();
  const [conflict, setConflict] = useState(false);
  const data = { orgId, jobId };
  const query = useQuery({
    queryKey: ["recruiting-posting", userId, orgId, jobId],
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
      if (result.kind === "ok") setDraft(result.posting);
      else setConflict(true);
      await query.refetch();
    },
  });

  return (
    <section className="mx-auto mt-6 grid max-w-4xl gap-4 rounded-lg border p-5">
      <h2 className="text-lg font-semibold">{es ? "Aviso de carreras" : "Career posting"}</h2>
      {query.isPending ? (
        <p role="status">{es ? "Cargando…" : "Loading…"}</p>
      ) : query.isError ? (
        <p role="alert">{es ? "No se pudo cargar el aviso." : "Could not load the posting."}</p>
      ) : (
        <form
          className="grid gap-3"
          onSubmit={(event) => {
            event.preventDefault();
            const action = (event.nativeEvent as SubmitEvent).submitter?.getAttribute("value");
            if (!conflict && !save.isPending) save.mutate(action === "publish");
          }}
        >
          <p className="text-sm text-muted-foreground">
            {query.data?.published ? (es ? "Publicado" : "Published") : es ? "Borrador" : "Draft"}
          </p>
          <label className="grid gap-1 text-sm">
            {es ? "Identificador en la URL" : "URL slug"}
            <Input
              required
              maxLength={120}
              pattern="[a-z0-9]+(-[a-z0-9]+)*"
              value={fields.slug}
              onChange={(event) => setDraft({ ...fields, slug: event.target.value })}
            />
          </label>
          <label className="grid gap-1 text-sm">
            {es ? "Título público" : "Public title"}
            <Input
              required
              maxLength={120}
              value={fields.title}
              onChange={(event) => setDraft({ ...fields, title: event.target.value })}
            />
          </label>
          <label className="grid gap-1 text-sm">
            {es ? "Descripción pública" : "Public description"}
            <Textarea
              required
              maxLength={20000}
              value={fields.description}
              onChange={(event) => setDraft({ ...fields, description: event.target.value })}
            />
          </label>
          {conflict && (
            <p role="alert">
              {es
                ? "El aviso cambió. Recargá la última versión antes de editar de nuevo."
                : "The posting changed. Reload the latest version before editing again."}{" "}
              <Button
                type="button"
                variant="outline"
                onClick={() => {
                  setDraft(undefined);
                  setConflict(false);
                }}
              >
                {es ? "Cargar última versión" : "Load latest version"}
              </Button>
            </p>
          )}
          {save.isError && (
            <p role="alert">
              {es
                ? "No se pudo guardar el aviso. Revisá los datos."
                : "Could not save the posting. Check your input."}
            </p>
          )}
          <div className="flex flex-wrap gap-2">
            <Button
              type="submit"
              value="draft"
              variant="outline"
              disabled={conflict || save.isPending}
            >
              {query.data?.published
                ? es
                  ? "Retirar aviso"
                  : "Unpublish"
                : es
                  ? "Guardar aviso como borrador"
                  : "Save posting draft"}
            </Button>
            <Button
              type="submit"
              value="publish"
              disabled={conflict || save.isPending || !canPublish}
            >
              {es ? "Publicar aviso" : "Publish posting"}
            </Button>
          </div>
        </form>
      )}
    </section>
  );
}
