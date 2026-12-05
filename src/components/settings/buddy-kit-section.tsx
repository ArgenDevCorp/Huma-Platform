/**
 * Buddy kit of the company (B13 decision 9): title, short text, up to 20 https links and up to
 * 10 files (B3 layer, company area). Edited with onboarding:edit; viewers see it read-only. The
 * buddy reaches it from the assignment mail through a personal link that expires in 30 days.
 */
import { useEffect, useRef, useState } from "react";
import { FileText, Plus, Trash2, Upload } from "lucide-react";
import { toast } from "sonner";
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
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { useBuddyKit, useBuddyKitMutations } from "@/lib/buddy/hooks";
import { isKitUrl } from "@/lib/buddy/schemas";
import {
  MAX_KIT_BODY,
  MAX_KIT_FILES,
  MAX_KIT_LINKS,
  MAX_KIT_TITLE,
  type BuddyKitLink,
} from "@/lib/buddy/types";
import { fileErrorCode } from "@/lib/files/types";
import { useT } from "@/lib/i18n";
import { buddyErrorKey } from "@/lib/buddy/errors";

function formatSize(bytes: number): string {
  if (bytes >= 1024 * 1024) return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
  return `${Math.max(1, Math.round(bytes / 1024))} KB`;
}

export function BuddyKitSection({ canEdit }: { canEdit: boolean }) {
  const { t } = useT();
  const kit = useBuddyKit();
  const { save, upload, remove } = useBuddyKitMutations();
  const [title, setTitle] = useState("");
  const [body, setBody] = useState("");
  const [links, setLinks] = useState<BuddyKitLink[]>([]);
  const [removing, setRemoving] = useState<{ id: string; name: string } | null>(null);
  const loaded = useRef(false);
  const fileInput = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    if (!kit.data || loaded.current) return;
    loaded.current = true;
    setTitle(kit.data.title);
    setBody(kit.data.body);
    setLinks(kit.data.links);
  }, [kit.data]);

  if (kit.isError) {
    return (
      <Card className="p-5 text-sm text-muted-foreground">
        {t("onboarding.buddyKit.loadError")}
      </Card>
    );
  }
  if (!kit.data) {
    return (
      <Card className="p-5 text-sm text-muted-foreground">{t("onboarding.buddyKit.loading")}</Card>
    );
  }
  const files = kit.data.files;
  const dirty =
    title.trim() !== kit.data.title ||
    body !== kit.data.body ||
    JSON.stringify(links) !== JSON.stringify(kit.data.links);

  const setLink = (i: number, patch: Partial<BuddyKitLink>) =>
    setLinks((ls) => ls.map((l, j) => (j === i ? { ...l, ...patch } : l)));

  const submit = () => {
    const clean = links
      .map((l) => ({ label: l.label.trim(), url: l.url.trim() }))
      .filter((l) => l.label || l.url);
    if (clean.some((l) => !l.label || !isKitUrl(l.url))) {
      toast.error(t("onboarding.buddyKit.invalidLink"));
      return;
    }
    save.mutate(
      { title: title.trim(), body, links: clean },
      {
        onSuccess: () => {
          setLinks(clean);
          toast.success(t("onboarding.buddyKit.saved"));
        },
        onError: (e) => toast.error(t(buddyErrorKey(e))),
      },
    );
  };

  const onPick = (file: File | undefined) => {
    if (!file) return;
    upload.mutate(file, {
      onSuccess: () => toast.success(t("onboarding.buddyKit.fileAdded")),
      onError: (e) => toast.error(t(`files.errors.${fileErrorCode(e)}`)),
    });
  };

  return (
    <Card className="space-y-5 p-5">
      <div className="space-y-1">
        <Label htmlFor="buddy-kit-title">{t("onboarding.buddyKit.titleLabel")}</Label>
        <Input
          id="buddy-kit-title"
          value={title}
          maxLength={MAX_KIT_TITLE}
          disabled={!canEdit}
          placeholder={t("onboarding.buddyKit.titlePlaceholder")}
          onChange={(e) => setTitle(e.target.value.replace(/[\r\n]/g, " "))}
        />
      </div>
      <div className="space-y-1">
        <Label htmlFor="buddy-kit-body">{t("onboarding.buddyKit.bodyLabel")}</Label>
        <Textarea
          id="buddy-kit-body"
          value={body}
          maxLength={MAX_KIT_BODY}
          rows={4}
          disabled={!canEdit}
          placeholder={t("onboarding.buddyKit.bodyPlaceholder")}
          onChange={(e) => setBody(e.target.value)}
        />
      </div>

      <div className="space-y-2">
        <div className="flex items-center justify-between gap-2">
          <p className="text-sm font-semibold">
            {t("onboarding.buddyKit.links", { count: links.length, max: MAX_KIT_LINKS })}
          </p>
          {canEdit && (
            <Button
              variant="outline"
              size="sm"
              disabled={links.length >= MAX_KIT_LINKS}
              onClick={() => setLinks((ls) => [...ls, { label: "", url: "https://" }])}
            >
              <Plus />
              {t("onboarding.buddyKit.addLink")}
            </Button>
          )}
        </div>
        {links.length === 0 && (
          <p className="text-xs text-muted-foreground">{t("onboarding.buddyKit.noLinks")}</p>
        )}
        {links.map((l, i) => (
          <div key={i} className="grid gap-2 sm:grid-cols-[1fr_2fr_auto]">
            <Input
              aria-label={t("onboarding.buddyKit.linkLabel")}
              placeholder={t("onboarding.buddyKit.linkLabel")}
              value={l.label}
              maxLength={120}
              disabled={!canEdit}
              onChange={(e) => setLink(i, { label: e.target.value })}
            />
            <Input
              aria-label={t("onboarding.buddyKit.linkUrl")}
              placeholder="https://"
              value={l.url}
              maxLength={2000}
              disabled={!canEdit}
              aria-invalid={l.url.trim() !== "" && !isKitUrl(l.url.trim())}
              onChange={(e) => setLink(i, { url: e.target.value })}
            />
            {canEdit && (
              <Button
                variant="ghost"
                size="icon"
                aria-label={t("onboarding.buddyKit.removeLink")}
                onClick={() => setLinks((ls) => ls.filter((_, j) => j !== i))}
              >
                <Trash2 />
              </Button>
            )}
          </div>
        ))}
        <p className="text-xs text-muted-foreground">{t("onboarding.buddyKit.httpsOnly")}</p>
      </div>

      {canEdit && (
        <div className="flex flex-wrap items-center justify-end gap-3">
          {dirty && (
            <span className="text-xs text-muted-foreground" role="status">
              {t("onboarding.buddyKit.unsaved")}
            </span>
          )}
          <Button disabled={save.isPending || !dirty} onClick={submit}>
            {t("onboarding.buddyKit.save")}
          </Button>
        </div>
      )}

      <div className="space-y-2 border-t border-border pt-4">
        <div className="flex items-center justify-between gap-2">
          <p className="text-sm font-semibold">
            {t("onboarding.buddyKit.files", { count: files.length, max: MAX_KIT_FILES })}
          </p>
          {canEdit && (
            <>
              <input
                ref={fileInput}
                type="file"
                className="hidden"
                accept=".pdf,.png,.jpg,.jpeg,.webp,.docx,.xlsx"
                onChange={(e) => {
                  onPick(e.target.files?.[0]);
                  e.target.value = "";
                }}
              />
              <Button
                variant="outline"
                size="sm"
                disabled={files.length >= MAX_KIT_FILES || upload.isPending}
                onClick={() => fileInput.current?.click()}
              >
                <Upload />
                {upload.isPending
                  ? t("onboarding.buddyKit.uploading")
                  : t("onboarding.buddyKit.addFile")}
              </Button>
            </>
          )}
        </div>
        {files.length === 0 && (
          <p className="text-xs text-muted-foreground">{t("onboarding.buddyKit.noFiles")}</p>
        )}
        <ul className="space-y-1">
          {files.map((f) => (
            <li
              key={f.id}
              className="flex items-center justify-between gap-2 rounded-md border border-border px-3 py-2 text-sm"
            >
              <span className="flex min-w-0 items-center gap-2">
                <FileText className="h-4 w-4 shrink-0 text-muted-foreground" />
                <span className="truncate">{f.name}</span>
                <span className="shrink-0 text-xs text-muted-foreground">
                  {formatSize(f.sizeBytes)}
                </span>
              </span>
              {canEdit && (
                <Button
                  variant="ghost"
                  size="icon"
                  aria-label={t("onboarding.buddyKit.removeFile", { name: f.name })}
                  disabled={remove.isPending}
                  onClick={() => setRemoving({ id: f.id, name: f.name })}
                >
                  <Trash2 />
                </Button>
              )}
            </li>
          ))}
        </ul>
      </div>
      <AlertDialog open={removing !== null} onOpenChange={(o) => !o && setRemoving(null)}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>{t("onboarding.buddyKit.removeFileConfirmTitle")}</AlertDialogTitle>
            <AlertDialogDescription className="break-words">
              {t("onboarding.buddyKit.removeFileConfirmBody", { name: removing?.name ?? "" })}
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>{t("common.cancel")}</AlertDialogCancel>
            <AlertDialogAction
              disabled={remove.isPending}
              onClick={() => {
                if (!removing) return;
                remove.mutate(removing.id, {
                  onSuccess: () => toast.success(t("onboarding.buddyKit.fileRemoved")),
                  onError: (e) => toast.error(t(`files.errors.${fileErrorCode(e)}`)),
                });
              }}
            >
              {t("common.delete")}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </Card>
  );
}
