/**
 * Ajustes > Portal: "Enlaces útiles" shown on every employee's portal home (owner/admin).
 * A short ordered list (max 12) of https links; saving replaces the whole list.
 */
import { useEffect, useState } from "react";
import { ArrowDown, ArrowUp, Plus, Trash2 } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { useT } from "@/lib/i18n";
import { useActiveOrg } from "@/lib/people/hooks";
import { useCompanyLinks, useSaveCompanyLinks } from "@/lib/portal/hooks";
import {
  LINK_LABEL_MAX,
  LINK_URL_MAX,
  LINKS_MAX,
  isValidLinkUrl,
  type CompanyLink,
} from "@/lib/portal/links";

export function PortalLinksSection({ canEdit }: { canEdit: boolean }) {
  const { t } = useT();
  const { orgId } = useActiveOrg();
  const links = useCompanyLinks(orgId, canEdit);
  const save = useSaveCompanyLinks(orgId);
  const [rows, setRows] = useState<CompanyLink[]>([]);
  const saved = JSON.stringify(links.data ?? null);
  useEffect(() => {
    if (links.data) setRows(links.data);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [saved]);

  if (links.isPending) return <p className="text-sm text-muted-foreground">…</p>;
  if (links.isError || !links.data) {
    return (
      <p className="text-sm text-destructive">
        {t("directory.errors.load")}{" "}
        <button
          type="button"
          className="font-semibold underline"
          onClick={() => void links.refetch()}
        >
          {t("directory.errors.retry")}
        </button>
      </p>
    );
  }
  const trimmed = rows.map((r) => ({ label: r.label.trim(), url: r.url.trim() }));
  const invalid = trimmed.some((r) => !r.label || !isValidLinkUrl(r.url));
  const dirty = JSON.stringify(trimmed) !== JSON.stringify(links.data);
  const set = (i: number, patch: Partial<CompanyLink>) =>
    setRows((prev) => prev.map((r, j) => (j === i ? { ...r, ...patch } : r)));
  const move = (i: number, d: -1 | 1) =>
    setRows((prev) => {
      const next = [...prev];
      [next[i], next[i + d]] = [next[i + d], next[i]];
      return next;
    });

  return (
    <div className="space-y-3">
      {rows.length === 0 ? (
        <p className="text-sm text-muted-foreground">{t("portalUx.links.adminEmpty")}</p>
      ) : (
        <ol className="space-y-3">
          {rows.map((r, i) => {
            const urlBad = r.url.trim() !== "" && !isValidLinkUrl(r.url.trim());
            return (
              <li
                key={i}
                className="grid gap-2 rounded-md border border-border p-3 sm:grid-cols-[1fr_1.5fr_auto] sm:items-end"
              >
                <div className="space-y-1">
                  <Label htmlFor={`link-label-${i}`} className="text-xs">
                    {t("portalUx.links.label")}
                  </Label>
                  <Input
                    id={`link-label-${i}`}
                    value={r.label}
                    maxLength={LINK_LABEL_MAX}
                    disabled={!canEdit || save.isPending}
                    onChange={(e) => set(i, { label: e.target.value })}
                  />
                </div>
                <div className="space-y-1">
                  <Label htmlFor={`link-url-${i}`} className="text-xs">
                    {t("portalUx.links.url")}
                  </Label>
                  <Input
                    id={`link-url-${i}`}
                    value={r.url}
                    type="url"
                    inputMode="url"
                    placeholder="https://"
                    maxLength={LINK_URL_MAX}
                    aria-invalid={urlBad || undefined}
                    aria-describedby={urlBad ? `link-url-${i}-err` : undefined}
                    disabled={!canEdit || save.isPending}
                    onChange={(e) => set(i, { url: e.target.value })}
                  />
                  {urlBad && (
                    <p id={`link-url-${i}-err`} className="text-xs text-destructive">
                      {t("portalUx.links.httpsOnly")}
                    </p>
                  )}
                </div>
                {canEdit && (
                  <div className="flex gap-1">
                    <Button
                      type="button"
                      variant="ghost"
                      size="icon"
                      aria-label={t("portalUx.links.up")}
                      disabled={i === 0}
                      onClick={() => move(i, -1)}
                    >
                      <ArrowUp className="h-4 w-4" />
                    </Button>
                    <Button
                      type="button"
                      variant="ghost"
                      size="icon"
                      aria-label={t("portalUx.links.down")}
                      disabled={i === rows.length - 1}
                      onClick={() => move(i, 1)}
                    >
                      <ArrowDown className="h-4 w-4" />
                    </Button>
                    <Button
                      type="button"
                      variant="ghost"
                      size="icon"
                      aria-label={t("portalUx.links.remove")}
                      onClick={() => setRows((prev) => prev.filter((_, j) => j !== i))}
                    >
                      <Trash2 className="h-4 w-4" />
                    </Button>
                  </div>
                )}
              </li>
            );
          })}
        </ol>
      )}
      {canEdit && (
        <div className="flex flex-wrap gap-2">
          <Button
            type="button"
            variant="outline"
            disabled={rows.length >= LINKS_MAX || save.isPending}
            onClick={() => setRows((prev) => [...prev, { label: "", url: "" }])}
          >
            <Plus className="h-4 w-4" />
            {t("portalUx.links.add")}
          </Button>
          <Button
            type="button"
            disabled={!dirty || invalid || save.isPending}
            onClick={() =>
              save.mutate(trimmed, {
                onSuccess: () => toast.success(t("directory.settings.saved")),
                onError: () => toast.error(t("directory.errors.save")),
              })
            }
          >
            {t("directory.admin.save")}
          </Button>
          {dirty && (
            <Button type="button" variant="ghost" onClick={() => setRows(links.data)}>
              {t("directory.admin.cancel")}
            </Button>
          )}
          <p className="w-full text-xs text-muted-foreground">
            {t("portalUx.links.max", { max: LINKS_MAX })}
          </p>
        </div>
      )}
    </div>
  );
}
