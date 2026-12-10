import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useId, useRef, useState, type FormEvent } from "react";
import { FileText, UploadCloud } from "lucide-react";
import { Card } from "@/components/ui/card";
import { cn } from "@/lib/utils";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { MAX_FILE_BYTES } from "@/lib/files/limits";
import { fileErrorCode } from "@/lib/files/types";
import { useT } from "@/lib/i18n";
import {
  getRecruitingCvDownloadUrlFn,
  getRecruitingCvFn,
  uploadRecruitingCvFn,
} from "@/lib/recruiting-files.functions";
import { toast } from "sonner";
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
  const [selected, setSelected] = useState<string>();
  const [dragging, setDragging] = useState(false);
  const input = useRef<HTMLInputElement>(null);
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
        setSelected(undefined);
        toast.success(t("atsUi.cv.uploaded"));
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
    <Card className="space-y-3 p-5" aria-labelledby={`${prefix}-title`} role="region">
      <h2 id={`${prefix}-title`} className="text-sm font-bold uppercase tracking-wider">
        {labels.title}
      </h2>
      <div className="flex flex-wrap items-center gap-3">
        <div
          role="status"
          className="flex min-w-0 items-center gap-2 text-sm text-muted-foreground"
        >
          {current && <FileText className="h-5 w-5 shrink-0 text-ciruela" aria-hidden="true" />}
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
        <form onSubmit={submit} className="space-y-2">
          <label
            htmlFor={`${prefix}-file`}
            onDragOver={(event) => {
              event.preventDefault();
              setDragging(true);
            }}
            onDragLeave={() => setDragging(false)}
            onDrop={(event) => {
              event.preventDefault();
              setDragging(false);
              const file = event.dataTransfer.files[0];
              if (!file || !input.current) return;
              const transfer = new DataTransfer();
              transfer.items.add(file);
              input.current.files = transfer.files;
              setSelected(file.name);
              setValidationError("");
              upload.reset();
            }}
            className={cn(
              "flex cursor-pointer flex-col items-center gap-2 rounded-xl border-2 border-dashed px-4 py-6 text-center text-sm transition-colors focus-within:ring-2 focus-within:ring-ring",
              dragging ? "border-ciruela bg-lima/30" : "hover:bg-muted/50",
            )}
          >
            <UploadCloud className="h-6 w-6 text-muted-foreground" aria-hidden="true" />
            <span className="font-medium">
              {selected ? (
                t("atsUi.cv.selected", { name: selected })
              ) : (
                <>
                  {/* Touch screens cannot drag files: offer only choosing one. */}
                  <span className="hidden sm:inline">{t("atsUi.cv.drop")}</span>
                  <span className="sm:hidden">{t("atsUi.cv.dropMobile")}</span>
                </>
              )}
            </span>
            <span id={`${prefix}-hint`} className="text-xs text-muted-foreground">
              {labels.fileHint}
            </span>
            <input
              ref={input}
              id={`${prefix}-file`}
              name="file"
              type="file"
              accept=".pdf,application/pdf"
              aria-describedby={`${prefix}-hint`}
              disabled={upload.isPending}
              className="sr-only"
              onChange={(event) => {
                setSelected(event.currentTarget.files?.[0]?.name);
                setValidationError("");
                upload.reset();
              }}
            />
          </label>
          {selected && (
            <Button type="submit" size="sm" disabled={upload.isPending}>
              {upload.isPending ? labels.uploading : current ? labels.replace : labels.upload}
            </Button>
          )}
          {uploadError && (
            <p role="alert" className="text-sm text-destructive">
              {uploadError}
            </p>
          )}
        </form>
      )}
    </Card>
  );
}
