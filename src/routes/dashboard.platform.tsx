import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { createFileRoute } from "@tanstack/react-router";
import { useId, useState } from "react";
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
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Skeleton } from "@/components/ui/skeleton";
import { Switch } from "@/components/ui/switch";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { translate, useT } from "@/lib/i18n";
import { humaHead } from "@/lib/page-head";
import {
  getPlatformAdminFn,
  listPlatformOrganizationsFn,
  setPlatformRecruitingEnabledFn,
  type PlatformOrganization,
} from "@/lib/platform.functions";

export const Route = createFileRoute("/dashboard/platform")({
  head: () => humaHead(translate("platform.title"), translate("platform.description")),
  component: PlatformPage,
});

const LIST_KEY = ["platform-organizations"] as const;

/** HUMA staff page. Only hides UI: the RPCs check private.platform_admins themselves. */
function PlatformPage() {
  const { session } = Route.useRouteContext();
  const { t } = useT();
  const searchId = useId();
  const queryClient = useQueryClient();
  const [search, setSearch] = useState("");
  const [pending, setPending] = useState<{ org: PlatformOrganization; enabled: boolean }>();
  const admin = useQuery({
    queryKey: ["platform-admin", session.user.id],
    queryFn: () => getPlatformAdminFn(),
    retry: false,
  });
  const orgs = useQuery({
    queryKey: [...LIST_KEY, session.user.id],
    queryFn: () => listPlatformOrganizationsFn(),
    enabled: admin.data === "ok",
    retry: false,
  });
  const toggle = useMutation({
    mutationFn: (input: { orgId: string; enabled: boolean }) =>
      setPlatformRecruitingEnabledFn({ data: input }),
    onSuccess: async () => {
      toast.success(t("platform.saved"));
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: LIST_KEY }),
        // The admin may have toggled their own company: refresh its menu.
        queryClient.invalidateQueries({ queryKey: ["recruiting-pilot"] }),
      ]);
    },
    onError: () => toast.error(t("platform.saveError")),
    onSettled: () => setPending(undefined),
  });

  if (admin.isPending) return <Skeleton className="h-48 w-full max-w-4xl" />;
  if (admin.isError)
    return (
      <div className="space-y-3 rounded-lg border p-5">
        <p role="alert">{t("platform.statusError")}</p>
        <Button variant="outline" onClick={() => void admin.refetch()}>
          {t("platform.retry")}
        </Button>
      </div>
    );
  if (admin.data === "mfa_required")
    return (
      <p role="status" className="rounded-lg border p-5 text-sm">
        {t("platform.mfaRequired")}
      </p>
    );
  if (admin.data !== "ok")
    return (
      <p role="status" className="rounded-lg border p-5 text-sm">
        {t("platform.forbidden")}
      </p>
    );

  const term = search.trim().toLowerCase();
  const rows = (orgs.data ?? []).filter(
    (org) => !term || org.name.toLowerCase().includes(term) || org.slug.includes(term),
  );

  return (
    <section className="max-w-4xl space-y-5">
      <header className="space-y-1">
        <h1 className="text-2xl font-semibold tracking-tight">{t("platform.title")}</h1>
        <p className="text-sm text-muted-foreground">{t("platform.description")}</p>
      </header>
      <p className="max-w-2xl text-sm text-muted-foreground">{t("platform.recruitingHint")}</p>
      <div className="grid max-w-xs gap-1.5">
        <Label htmlFor={searchId}>{t("platform.search")}</Label>
        <Input
          id={searchId}
          type="search"
          value={search}
          maxLength={120}
          onChange={(event) => setSearch(event.target.value)}
        />
      </div>
      {orgs.isPending && <Skeleton className="h-40 w-full" />}
      {orgs.isError && (
        <div className="space-y-3 rounded-lg border p-5">
          <p role="alert">{t("platform.loadError")}</p>
          <Button variant="outline" onClick={() => void orgs.refetch()}>
            {t("platform.retry")}
          </Button>
        </div>
      )}
      {orgs.isSuccess &&
        (rows.length === 0 ? (
          <p role="status" className="rounded-lg border p-5 text-sm">
            {t("platform.empty")}
          </p>
        ) : (
          <div className="rounded-lg border">
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead scope="col">{t("platform.company")}</TableHead>
                  <TableHead scope="col">{t("platform.slug")}</TableHead>
                  <TableHead scope="col" className="w-48">
                    {t("platform.recruiting")}
                  </TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {rows.map((org) => {
                  const switchId = `platform-recruiting-${org.id}`;
                  return (
                    <TableRow key={org.id}>
                      <TableCell className="font-medium">{org.name}</TableCell>
                      <TableCell>
                        <code className="text-xs">{org.slug}</code>
                      </TableCell>
                      <TableCell>
                        <div className="flex items-center gap-3">
                          <Switch
                            id={switchId}
                            aria-label={`${t("platform.recruiting")} — ${org.name}`}
                            checked={org.recruiting_enabled}
                            disabled={toggle.isPending}
                            onCheckedChange={(enabled) => setPending({ org, enabled })}
                          />
                          <Badge variant={org.recruiting_enabled ? "secondary" : "outline"}>
                            {org.recruiting_enabled ? t("platform.on") : t("platform.off")}
                          </Badge>
                        </div>
                      </TableCell>
                    </TableRow>
                  );
                })}
              </TableBody>
            </Table>
          </div>
        ))}
      <AlertDialog
        open={Boolean(pending)}
        onOpenChange={(open) => {
          if (!open && !toggle.isPending) setPending(undefined);
        }}
      >
        <AlertDialogContent>
          {pending && (
            <>
              <AlertDialogHeader>
                <AlertDialogTitle>
                  {t(pending.enabled ? "platform.confirmOnTitle" : "platform.confirmOffTitle", {
                    name: pending.org.name,
                  })}
                </AlertDialogTitle>
                <AlertDialogDescription>
                  {t(pending.enabled ? "platform.confirmOnBody" : "platform.confirmOffBody")}
                </AlertDialogDescription>
              </AlertDialogHeader>
              <AlertDialogFooter>
                <AlertDialogCancel disabled={toggle.isPending}>
                  {t("platform.cancel")}
                </AlertDialogCancel>
                <AlertDialogAction
                  disabled={toggle.isPending}
                  onClick={(event) => {
                    event.preventDefault();
                    toggle.mutate({ orgId: pending.org.id, enabled: pending.enabled });
                  }}
                >
                  {t("platform.confirm")}
                </AlertDialogAction>
              </AlertDialogFooter>
            </>
          )}
        </AlertDialogContent>
      </AlertDialog>
    </section>
  );
}
