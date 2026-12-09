import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useId, useState, type FormEvent } from "react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { MAX_FILE_BYTES } from "@/lib/files/limits";
import { fileErrorCode } from "@/lib/files/types";
import { useT } from "@/lib/i18n";
import {
  getRecruitingCvDownloadUrlFn,
  getRecruitingCvFn,
  uploadRecruitingCvFn,
} from "@/lib/recruiting-files.functions";
import en from "@/locales/en/atsCv";
import es from "@/locales/es/atsCv";

type ApplicationCvProps = {
  orgId: string;
  jobId: string;
  applicationId: string;
  userId: string;
  canEdit: boolean;
};

const cvQueryKey = (orgId: string, jobId: string, applicationId: string, userId: string) =>
  ["recruiting-applications", orgId, jobId, "detail", applicationId, userId, "cv"] as const;

export function ApplicationCv(props: ApplicationCvProps) {
  const { orgId, jobId, applicationId, userId } = props;
  return <ApplicationCvContent key={`${orgId}:${jobId}:${applicationId}:${userId}`} {...props} />;
}

function ApplicationCvContent({
  orgId,
  jobId,
  applicationId,
  userId,
  canEdit,
}: ApplicationCvProps) {
  const { t, lang } = useT();
  const labels = lang === "es" ? es : en;
  const prefix = useId();
  const queryClient = useQueryClient();
  const [selected, setSelected] = useState(false);
  const [validationError, setValidationError] = useState("");
  const scope = { orgId, jobId, applicationId };
  const queryKey = cvQueryKey(orgId, jobId, applicationId, userId);

  const cv = useQuery({
    queryKey,
    queryFn: () => getRecruitingCvFn({ data: scope }),
    retry: false,
    gcTime: 0,
    refetchInterval: (query) =>
      query.state.status === "success" && query.state.data?.scanStatus === "pending"
        ? 20_000
        : false,
  });
  const upload = useMutation({
    mutationFn: (data: FormData) => uploadRecruitingCvFn({ data }),
  });
  const download = useMutation({
    mutationFn: () => getRecruitingCvDownloadUrlFn({ data: scope }),
    gcTime: 0,
    onError: () => void queryClient.invalidateQueries({ queryKey, exact: true }),
  });

  const submit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (!canEdit || upload.isPending) return;
    const form = event.currentTarget;
    const data = new FormData(form);
    const file = data.get("file");
    if (!(file instanceof File) || file.size === 0) {
      setValidationError(t("files.errors.invalid"));
      return;
    }
    if (file.size > MAX_FILE_BYTES) {
      setValidationError(t("files.errors.too_large"));
      return;
    }
    setValidationError("");
    for (const [key, value] of Object.entries(scope)) data.set(key, value);
    upload.mutate(data, {
      onSuccess: (result) => {
        queryClient.setQueryData(queryKey, result);
        void queryClient.invalidateQueries({ queryKey, exact: true });
        form.reset();
        setSelected(false);
      },
    });
  };

  const handleDownload = () => {
    download.mutate(undefined, {
      onSuccess: ({ url }) => {
        download.reset();
        window.location.assign(url);
      },
    });
  };

  const current = cv.isSuccess ? cv.data : null;
  const uploadError =
    validationError || (upload.error ? t(`files.errors.${fileErrorCode(upload.error)}`) : "");
  const downloadError = download.error
    ? download.error.message === "file_not_ready"
      ? labels.fileNotReady
      : t(`files.errors.${fileErrorCode(download.error)}`)
    : "";

  return (
    <section className="space-y-3 rounded-lg border p-4" aria-labelledby={`${prefix}-title`}>
      <h2 id={`${prefix}-title`} className="text-sm font-semibold">
        {labels.title}
      </h2>
      <div className="flex flex-wrap items-center gap-2">
        <div role="status" className="text-sm text-muted-foreground">
          {cv.isPending && labels.loading}
          {cv.isError && labels.unavailable}
          {cv.isSuccess && !current && labels.empty}
          {current && (
            <Badge variant={current.scanStatus === "infected" ? "destructive" : "outline"}>
              {labels.statuses[current.scanStatus]}
            </Badge>
          )}
        </div>
        {cv.isError && (
          <Button type="button" variant="outline" size="sm" onClick={() => void cv.refetch()}>
            {labels.retry}
          </Button>
        )}
        {current && current.scanStatus !== "pending" && current.scanStatus !== "infected" && (
          <Button
            type="button"
            variant="outline"
            size="sm"
            disabled={download.isPending || upload.isPending}
            onClick={handleDownload}
          >
            {download.isPending ? labels.downloading : labels.download}
          </Button>
        )}
      </div>
      {downloadError && (
        <p role="alert" className="text-sm text-destructive">
          {downloadError}
        </p>
      )}
      {canEdit && cv.isSuccess && (
        <form onSubmit={submit} className="space-y-1.5">
          <Label htmlFor={`${prefix}-file`}>{labels.file}</Label>
          <div className="flex flex-wrap items-center gap-2">
            <Input
              id={`${prefix}-file`}
              name="file"
              type="file"
              accept=".pdf,application/pdf"
              aria-describedby={`${prefix}-hint`}
              disabled={upload.isPending}
              className="max-w-xs"
              onChange={(event) => {
                setSelected(Boolean(event.currentTarget.files?.length));
                setValidationError("");
                upload.reset();
              }}
            />
            <Button type="submit" size="sm" disabled={!selected || upload.isPending}>
              {upload.isPending ? labels.uploading : current ? labels.replace : labels.upload}
            </Button>
          </div>
          <p id={`${prefix}-hint`} className="text-xs text-muted-foreground">
            {labels.fileHint}
          </p>
          {uploadError && (
            <p role="alert" className="text-sm text-destructive">
              {uploadError}
            </p>
          )}
        </form>
      )}
    </section>
  );
}
