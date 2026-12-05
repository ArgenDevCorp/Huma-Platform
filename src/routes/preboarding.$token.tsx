import { createFileRoute, useRouter } from "@tanstack/react-router";
import { useState, type DragEvent } from "react";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { CheckCircle2, FileText, Upload, X } from "lucide-react";
import { toast } from "sonner";
import { HumaLogo } from "@/components/huma-logo";
import { DOC_CATEGORIES } from "@/lib/doc-categories";
import { addPreboardingUploads } from "@/lib/record-store";
import { resolvePreboardingTokenFn } from "@/lib/people.functions";
import { translate, useT } from "@/lib/i18n";

type ResolvedLink =
  | { status: "ok"; person: { id: string; firstName: string; name: string } }
  | { status: "invalid" }
  | { status: "error" };

// Same bounds the server validates; anything outside them can never be a real token.
const TOKEN_MIN = 20;
const TOKEN_MAX = 100;

export const Route = createFileRoute("/preboarding/$token")({
  // Public route: the token is resolved server-side (SSR on first load) to the employee id and
  // name only. Invalid, revoked or expired links resolve to null.
  loader: async ({ params }): Promise<ResolvedLink> => {
    const { token } = params;
    if (token.length < TOKEN_MIN || token.length > TOKEN_MAX) return { status: "invalid" };
    try {
      const resolved = await resolvePreboardingTokenFn({ data: { token } });
      if (!resolved) return { status: "invalid" };
      return {
        status: "ok",
        person: {
          id: resolved.employeeId,
          firstName: resolved.firstName,
          name: resolved.fullName,
        },
      };
    } catch {
      return { status: "error" };
    }
  },
  component: PreboardingUpload,
  head: () => ({
    meta: [
      { title: translate("preboarding.meta.title") },
      {
        name: "description",
        content: translate("preboarding.meta.description"),
      },
    ],
  }),
});

type PendingFile = {
  id: string;
  file: File;
  name: string;
  category: string;
};

function PreboardingUpload() {
  const { token } = Route.useParams();
  const { t } = useT();
  const router = useRouter();
  // The token is resolved against the links issued in Onboarding or at hire time, so uploads
  // stay keyed by the employee uuid and land in the right person's record.
  const resolved = Route.useLoaderData();
  const person = resolved.status === "ok" ? resolved.person : null;
  const [retrying, setRetrying] = useState(false);
  const retry = async () => {
    setRetrying(true);
    try {
      await router.invalidate();
    } finally {
      setRetrying(false);
    }
  };

  const [files, setFiles] = useState<PendingFile[]>([]);
  const [dragOver, setDragOver] = useState(false);
  const [submitted, setSubmitted] = useState(false);

  const addFiles = (list: FileList | null) => {
    if (!list) return;
    const pdfs = Array.from(list).filter(
      (f) => f.type === "application/pdf" || f.name.toLowerCase().endsWith(".pdf"),
    );
    if (pdfs.length === 0) {
      toast.error(t("preboarding.toast.onlyPdf"));
      return;
    }
    setFiles((prev) => [
      ...prev,
      ...pdfs.map((file) => ({
        id: `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
        file,
        name: file.name.replace(/\.pdf$/i, ""),
        category: DOC_CATEGORIES[0] as string,
      })),
    ]);
  };

  const onDrop = (e: DragEvent<HTMLDivElement>) => {
    e.preventDefault();
    setDragOver(false);
    addFiles(e.dataTransfer.files);
  };

  const updateFile = (id: string, patch: Partial<PendingFile>) =>
    setFiles((prev) => prev.map((f) => (f.id === id ? { ...f, ...patch } : f)));

  const removeFile = (id: string) => setFiles((prev) => prev.filter((f) => f.id !== id));

  const handleSubmit = () => {
    if (files.length === 0) {
      toast.error(t("preboarding.toast.addAtLeastOne"));
      return;
    }
    if (!person) return;
    if (files.some((f) => !f.name.trim())) {
      toast.error(t("preboarding.toast.nameRequired"));
      return;
    }
    try {
      addPreboardingUploads(
        files.map((f) => ({
          token,
          personId: person.id,
          personName: person.name,
          name: f.name.trim(),
          category: f.category,
          size: f.file.size,
          file: f.file,
        })),
      );
      setSubmitted(true);
      toast.success(t("preboarding.toast.submitted"));
    } catch {
      toast.error(t("preboarding.toast.saveError"));
    }
  };

  return (
    <div className="min-h-screen bg-muted/30 px-4 py-10">
      <div className="mx-auto max-w-2xl">
        <div className="mb-8 flex justify-center">
          <HumaLogo />
        </div>

        {resolved.status === "error" ? (
          <Card className="p-10 text-center">
            <h1 className="text-2xl font-black tracking-tight">{t("preboarding.error.title")}</h1>
            <p className="mt-2 text-sm text-muted-foreground">
              {t("preboarding.error.description")}
            </p>
            <Button className="mt-6" onClick={retry} disabled={retrying}>
              {retrying ? t("preboarding.error.retrying") : t("preboarding.error.retry")}
            </Button>
          </Card>
        ) : !person ? (
          <Card className="p-10 text-center">
            <h1 className="text-2xl font-black tracking-tight">{t("preboarding.invalid.title")}</h1>
            <p className="mt-2 text-sm text-muted-foreground">
              {t("preboarding.invalid.description")}
            </p>
          </Card>
        ) : submitted ? (
          <Card className="p-10 text-center">
            <div className="mx-auto grid h-16 w-16 place-items-center rounded-full bg-emerald-500/10 text-emerald-600 dark:text-emerald-300">
              <CheckCircle2 className="h-8 w-8" />
            </div>
            <h1 className="mt-4 text-2xl font-black tracking-tight">
              {t("preboarding.success.title")}
            </h1>
            <p className="mt-2 text-sm text-muted-foreground">
              {t("preboarding.success.description")}
            </p>
          </Card>
        ) : (
          <Card className="p-8">
            <h1 className="text-2xl font-black tracking-tight">
              {t("preboarding.form.welcome", { name: person.firstName })}
            </h1>
            <p className="mt-2 text-sm text-muted-foreground">{t("preboarding.form.intro")}</p>

            <div
              onDragOver={(e) => {
                e.preventDefault();
                setDragOver(true);
              }}
              onDragLeave={() => setDragOver(false)}
              onDrop={onDrop}
              className={`mt-6 flex flex-col items-center justify-center gap-2 rounded-2xl border-2 border-dashed p-10 text-center transition-colors ${
                dragOver ? "border-primary bg-primary/5" : "border-border"
              }`}
            >
              <Upload className="h-8 w-8 text-muted-foreground" />
              <p className="text-sm font-medium">{t("preboarding.form.dropTitle")}</p>
              <p className="text-xs text-muted-foreground">{t("preboarding.form.dropHint")}</p>
              <label>
                <input
                  type="file"
                  accept="application/pdf"
                  multiple
                  className="hidden"
                  onChange={(e) => {
                    addFiles(e.target.files);
                    e.target.value = "";
                  }}
                />
                <span className="mt-2 inline-flex cursor-pointer items-center rounded-md border border-input bg-background px-4 py-2 text-sm font-medium hover:bg-accent">
                  {t("preboarding.form.chooseFiles")}
                </span>
              </label>
            </div>

            {files.length > 0 && (
              <ul className="mt-6 space-y-3">
                {files.map((f) => (
                  <li
                    key={f.id}
                    className="flex flex-wrap items-center gap-3 rounded-xl border border-border p-3"
                  >
                    <div className="grid h-10 w-10 shrink-0 place-items-center rounded-lg bg-primary/10 text-primary">
                      <FileText className="h-4 w-4" />
                    </div>
                    <div className="min-w-0 flex-1 space-y-2">
                      <Input
                        value={f.name}
                        onChange={(e) => updateFile(f.id, { name: e.target.value })}
                        placeholder={t("preboarding.form.docNamePlaceholder")}
                      />
                      <Select
                        value={f.category}
                        onValueChange={(v) => updateFile(f.id, { category: v })}
                      >
                        <SelectTrigger className="w-full">
                          <SelectValue />
                        </SelectTrigger>
                        <SelectContent>
                          {DOC_CATEGORIES.map((c) => (
                            <SelectItem key={c} value={c}>
                              {c}
                            </SelectItem>
                          ))}
                        </SelectContent>
                      </Select>
                    </div>
                    <Button
                      variant="ghost"
                      size="icon"
                      className="h-8 w-8 shrink-0"
                      onClick={() => removeFile(f.id)}
                      aria-label={t("preboarding.form.removeFile")}
                    >
                      <X className="h-4 w-4" />
                    </Button>
                  </li>
                ))}
              </ul>
            )}

            <Button className="mt-6 w-full" size="lg" onClick={handleSubmit}>
              {t("preboarding.form.submit")}
            </Button>
          </Card>
        )}
      </div>
    </div>
  );
}
