import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Link } from "@tanstack/react-router";
import { Copy, KeyRound, Plus } from "lucide-react";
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
import { Checkbox } from "@/components/ui/checkbox";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { useT } from "@/lib/i18n";
import { recruitingApiVisible } from "@/lib/recruiting/api-visibility";
import { recruitingApiQueryOptions } from "@/lib/recruiting/settings-queries";
import {
  issueRecruitingApiCredentialFn,
  revokeRecruitingApiCredentialFn,
  RECRUITING_API_EXPIRY_DAYS,
  RECRUITING_API_SCOPES,
  setRecruitingApiEnabledFn,
  type RecruitingApiCredential,
  type RecruitingApiError,
  type RecruitingApiScope,
} from "@/lib/recruiting-api.functions";

const scopeKey = (scope: RecruitingApiScope) => scope.replace(":", "_");

function credentialStatus(credential: RecruitingApiCredential, now: number) {
  if (credential.revokedAt) return "revoked" as const;
  if (Date.parse(credential.expiresAt) <= now) return "expired" as const;
  return "active" as const;
}

/**
 * ATS API v1 for owners and admins: the company switch and its credentials. Turning the API on
 * and creating credentials need an aal2 session (the RPCs check it again); turning it off and
 * revoking do not, so an admin without MFA can still stop a leak.
 */
export function RecruitingApiSection({ orgId }: { orgId: string }) {
  const { t, lang } = useT();
  const prefix = useId();
  const queryClient = useQueryClient();
  const apiQuery = recruitingApiQueryOptions(orgId);
  const queryKey = apiQuery.queryKey;
  const api = useQuery(apiQuery);
  const [confirmOn, setConfirmOn] = useState(false);
  const [creating, setCreating] = useState(false);
  const [revoking, setRevoking] = useState<RecruitingApiCredential | null>(null);
  const [token, setToken] = useState<{ token: string; expiresAt: string } | null>(null);

  const fail = (error: RecruitingApiError) => toast.error(t(`atsApi.errors.${error}`));
  const refresh = () => queryClient.invalidateQueries({ queryKey });

  const toggle = useMutation({
    mutationFn: (enabled: boolean) => setRecruitingApiEnabledFn({ data: { orgId, enabled } }),
    onSuccess: async (result) => {
      setConfirmOn(false);
      if (!result.ok) return fail(result.error);
      toast.success(t("atsApi.saved"));
      await refresh();
    },
    onError: () => fail("failed"),
  });
  const revoke = useMutation({
    mutationFn: (credentialId: string) =>
      revokeRecruitingApiCredentialFn({ data: { orgId, credentialId } }),
    onSuccess: async (result) => {
      setRevoking(null);
      if (!result.ok) return fail(result.error);
      toast.success(t("atsApi.revoked"));
      await refresh();
    },
    onError: () => fail("failed"),
  });

  if (api.isPending) return null;
  if (api.isError)
    return (
      <p role="alert" className="text-sm text-destructive">
        {t("atsApi.loadError")}
      </p>
    );
  // Where the deployment does not serve /api/v1 (staging and production until the pentest) no
  // credentials are minted that would go live when the flag flips. Unrevoked ones left from
  // when it was served (a rollback) are still listed so they can be revoked.
  if (!api.data || !recruitingApiVisible(api.data)) return null;
  const { apiEnabled, mfa, credentials, deployed } = api.data;
  const now = Date.now();
  const date = (iso: string) =>
    new Intl.DateTimeFormat(lang === "es" ? "es-AR" : "en", { dateStyle: "medium" }).format(
      new Date(iso),
    );
  const busy = toggle.isPending || revoke.isPending;

  return (
    <section aria-labelledby={`${prefix}-title`} className="space-y-5 rounded-lg border p-5">
      <div className="space-y-1">
        <h3 id={`${prefix}-title`} className="text-lg font-semibold">
          {t("atsApi.title")}
        </h3>
        <p className="max-w-2xl text-sm text-muted-foreground">{t("atsApi.description")}</p>
      </div>
      {!deployed && (
        <p className="max-w-2xl rounded-md border border-amber-300 bg-amber-50 p-3 text-sm text-amber-900">
          {t("atsApi.notDeployed")}
        </p>
      )}
      {deployed && !mfa && (
        <div className="flex max-w-2xl flex-wrap items-center gap-3 rounded-md border border-amber-300 bg-amber-50 p-3 text-sm text-amber-900">
          <p className="flex-1">{t("atsApi.mfaRequired")}</p>
          <Button asChild size="sm" variant="outline">
            <Link to="/dashboard/account">{t("atsApi.goToAccount")}</Link>
          </Button>
        </div>
      )}
      {deployed && (
        <div className="flex max-w-2xl items-start justify-between gap-4">
          <div className="space-y-1">
            <Label htmlFor={`${prefix}-enabled`}>{t("atsApi.enabled")}</Label>
            <p id={`${prefix}-enabled-hint`} className="text-xs text-muted-foreground">
              {t("atsApi.enabledHint")}
            </p>
          </div>
          <Switch
            id={`${prefix}-enabled`}
            aria-describedby={`${prefix}-enabled-hint`}
            checked={apiEnabled}
            // Turning it off never needs MFA (emergency stop); turning it on does.
            disabled={(!apiEnabled && !mfa) || busy}
            onCheckedChange={(checked) => (checked ? setConfirmOn(true) : toggle.mutate(false))}
          />
        </div>
      )}

      <div className="space-y-3">
        <div className="flex flex-wrap items-end justify-between gap-3">
          <div className="space-y-1">
            <h4 className="font-medium">{t("atsApi.credentials")}</h4>
            <p className="text-xs text-muted-foreground">{t("atsApi.credentialsHint")}</p>
          </div>
          {deployed && (
            <Button
              type="button"
              size="sm"
              disabled={!mfa || !apiEnabled || busy}
              title={!apiEnabled ? t("atsApi.createDisabled") : undefined}
              onClick={() => setCreating(true)}
            >
              <Plus className="mr-1 h-4 w-4" aria-hidden />
              {t("atsApi.create")}
            </Button>
          )}
        </div>
        {credentials.length === 0 ? (
          <p className="text-sm text-muted-foreground">{t("atsApi.empty")}</p>
        ) : (
          <div className="overflow-x-auto">
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>{t("atsApi.columns.name")}</TableHead>
                  <TableHead>{t("atsApi.columns.scopes")}</TableHead>
                  <TableHead>{t("atsApi.columns.created")}</TableHead>
                  <TableHead>{t("atsApi.columns.expires")}</TableHead>
                  <TableHead>{t("atsApi.columns.lastUsed")}</TableHead>
                  <TableHead>{t("atsApi.columns.status")}</TableHead>
                  <TableHead className="sr-only">{t("atsApi.columns.actions")}</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {credentials.map((credential) => {
                  const status = credentialStatus(credential, now);
                  return (
                    <TableRow key={credential.id}>
                      <TableCell className="font-medium">{credential.label}</TableCell>
                      <TableCell>
                        <ul className="space-y-0.5 text-xs">
                          {credential.scopes.map((scope) => (
                            <li key={scope}>{t(`atsApi.scopes.${scopeKey(scope)}`)}</li>
                          ))}
                        </ul>
                      </TableCell>
                      <TableCell className="text-xs">
                        {date(credential.createdAt)}
                        {credential.createdBy && (
                          <span className="block text-muted-foreground">
                            {t("atsApi.createdBy", { name: credential.createdBy })}
                          </span>
                        )}
                        {status === "active" && !credential.creatorActive && (
                          <span className="mt-1 block text-amber-700">
                            {t("atsApi.creatorInactive")}
                          </span>
                        )}
                      </TableCell>
                      <TableCell className="text-xs">{date(credential.expiresAt)}</TableCell>
                      <TableCell className="text-xs">
                        {credential.lastUsedAt ? date(credential.lastUsedAt) : t("atsApi.never")}
                      </TableCell>
                      <TableCell>
                        <Badge variant={status === "active" ? "default" : "secondary"}>
                          {t(`atsApi.status.${status}`)}
                        </Badge>
                      </TableCell>
                      <TableCell className="text-right">
                        {status !== "revoked" && (
                          <Button
                            type="button"
                            size="sm"
                            variant="outline"
                            disabled={busy}
                            onClick={() => setRevoking(credential)}
                          >
                            {t("atsApi.revoke")}
                          </Button>
                        )}
                      </TableCell>
                    </TableRow>
                  );
                })}
              </TableBody>
            </Table>
          </div>
        )}
        <p className="text-xs text-muted-foreground">{t("atsApi.docs")}</p>
      </div>

      <AlertDialog open={confirmOn} onOpenChange={setConfirmOn}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>{t("atsApi.confirmOnTitle")}</AlertDialogTitle>
            <AlertDialogDescription>{t("atsApi.confirmOnBody")}</AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel disabled={toggle.isPending}>{t("atsApi.cancel")}</AlertDialogCancel>
            <AlertDialogAction
              disabled={toggle.isPending}
              onClick={(event) => {
                event.preventDefault();
                toggle.mutate(true);
              }}
            >
              {t("atsApi.confirmOn")}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>

      <AlertDialog open={revoking !== null} onOpenChange={(open) => !open && setRevoking(null)}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>
              {t("atsApi.revokeTitle", { name: revoking?.label ?? "" })}
            </AlertDialogTitle>
            <AlertDialogDescription>{t("atsApi.revokeBody")}</AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel disabled={revoke.isPending}>{t("atsApi.cancel")}</AlertDialogCancel>
            <AlertDialogAction
              disabled={revoke.isPending}
              onClick={(event) => {
                event.preventDefault();
                if (revoking) revoke.mutate(revoking.id);
              }}
            >
              {t("atsApi.revoke")}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>

      {creating && (
        <CreateCredentialDialog
          orgId={orgId}
          onClose={() => setCreating(false)}
          onCreated={async (value) => {
            setCreating(false);
            setToken(value);
            await refresh();
          }}
          onError={fail}
        />
      )}
      {token && (
        <TokenDialog
          token={token.token}
          expires={date(token.expiresAt)}
          onClose={() => setToken(null)}
        />
      )}
    </section>
  );
}

function CreateCredentialDialog(props: {
  orgId: string;
  onClose: () => void;
  onCreated: (value: { token: string; expiresAt: string }) => void | Promise<void>;
  onError: (error: RecruitingApiError) => void;
}) {
  const { t } = useT();
  const prefix = useId();
  const [label, setLabel] = useState("");
  const [scopes, setScopes] = useState<RecruitingApiScope[]>(["jobs:read", "applications:read"]);
  const [days, setDays] = useState<number>(90);
  const issue = useMutation({
    // Not cached anywhere: the token only travels to the next dialog through state.
    gcTime: 0,
    mutationFn: () =>
      issueRecruitingApiCredentialFn({
        data: { orgId: props.orgId, label: label.trim(), scopes, expiresInDays: days },
      }),
    onSuccess: async (result) => {
      if (!result.ok) return props.onError(result.error);
      await props.onCreated({ token: result.value.token, expiresAt: result.value.expiresAt });
    },
    onError: () => props.onError("failed"),
  });
  const valid = label.trim().length >= 1 && label.trim().length <= 60 && scopes.length > 0;

  return (
    <Dialog open onOpenChange={(open) => !open && !issue.isPending && props.onClose()}>
      <DialogContent>
        <form
          className="space-y-4"
          onSubmit={(event) => {
            event.preventDefault();
            if (valid && !issue.isPending) issue.mutate();
          }}
        >
          <DialogHeader>
            <DialogTitle>{t("atsApi.form.title")}</DialogTitle>
            <DialogDescription>{t("atsApi.form.description")}</DialogDescription>
          </DialogHeader>
          <div className="grid gap-1.5">
            <Label htmlFor={`${prefix}-label`} required>
              {t("atsApi.form.name")}
            </Label>
            <Input
              id={`${prefix}-label`}
              maxLength={60}
              autoComplete="off"
              aria-describedby={`${prefix}-label-hint`}
              value={label}
              onChange={(event) => setLabel(event.target.value)}
            />
            <p id={`${prefix}-label-hint`} className="text-xs text-muted-foreground">
              {t("atsApi.form.nameHint")}
            </p>
          </div>
          <fieldset className="space-y-2">
            <legend className="text-sm font-medium">{t("atsApi.form.scopes")}</legend>
            {RECRUITING_API_SCOPES.map((scope) => {
              const id = `${prefix}-${scopeKey(scope)}`;
              return (
                <div key={scope} className="flex items-start gap-2">
                  <Checkbox
                    id={id}
                    aria-describedby={`${id}-hint`}
                    checked={scopes.includes(scope)}
                    onCheckedChange={(checked) =>
                      setScopes((current) =>
                        checked === true
                          ? RECRUITING_API_SCOPES.filter((s) => s === scope || current.includes(s))
                          : current.filter((s) => s !== scope),
                      )
                    }
                  />
                  <div className="space-y-0.5">
                    <Label htmlFor={id}>{t(`atsApi.scopes.${scopeKey(scope)}`)}</Label>
                    <p id={`${id}-hint`} className="text-xs text-muted-foreground">
                      {t(`atsApi.scopeHints.${scopeKey(scope)}`)}
                    </p>
                  </div>
                </div>
              );
            })}
          </fieldset>
          <div className="grid gap-1.5">
            <Label htmlFor={`${prefix}-days`}>{t("atsApi.form.expiry")}</Label>
            <select
              id={`${prefix}-days`}
              className="h-9 max-w-40 rounded-md border bg-background px-2 text-sm"
              value={days}
              onChange={(event) => setDays(Number(event.target.value))}
            >
              {RECRUITING_API_EXPIRY_DAYS.map((value) => (
                <option key={value} value={value}>
                  {t("atsApi.form.days", { days: String(value) })}
                </option>
              ))}
            </select>
          </div>
          <DialogFooter>
            <Button
              type="button"
              variant="outline"
              disabled={issue.isPending}
              onClick={props.onClose}
            >
              {t("atsApi.cancel")}
            </Button>
            <Button type="submit" disabled={!valid || issue.isPending}>
              {issue.isPending ? t("atsApi.form.creating") : t("atsApi.form.submit")}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}

function TokenDialog(props: { token: string; expires: string; onClose: () => void }) {
  const { t } = useT();
  const prefix = useId();
  const copy = async () => {
    try {
      await navigator.clipboard.writeText(props.token);
      toast.success(t("atsApi.token.copied"));
    } catch {
      toast.error(t("atsApi.token.copyError"));
    }
  };
  return (
    // Not closed by Escape or a click outside: the token is gone afterwards.
    <Dialog open onOpenChange={(open) => !open && props.onClose()}>
      <DialogContent
        onEscapeKeyDown={(event) => event.preventDefault()}
        onInteractOutside={(event) => event.preventDefault()}
      >
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2">
            <KeyRound className="h-5 w-5" aria-hidden />
            {t("atsApi.token.title")}
          </DialogTitle>
          <DialogDescription>{t("atsApi.token.body")}</DialogDescription>
        </DialogHeader>
        <div className="grid gap-1.5">
          <Label htmlFor={`${prefix}-token`}>{t("atsApi.token.label")}</Label>
          <div className="flex gap-2">
            <Input
              id={`${prefix}-token`}
              readOnly
              autoComplete="off"
              spellCheck={false}
              className="font-mono text-xs"
              value={props.token}
              onFocus={(event) => event.target.select()}
            />
            <Button type="button" variant="outline" onClick={() => void copy()}>
              <Copy className="mr-1 h-4 w-4" aria-hidden />
              {t("atsApi.token.copy")}
            </Button>
          </div>
          <p className="text-xs text-muted-foreground">
            {t("atsApi.token.expires", { date: props.expires })}
          </p>
        </div>
        <DialogFooter>
          <Button type="button" onClick={props.onClose}>
            {t("atsApi.token.done")}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
