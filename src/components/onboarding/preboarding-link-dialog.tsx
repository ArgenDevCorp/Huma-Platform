import { useEffect, useRef, useState } from "react";
import { toast } from "sonner";

import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { useT } from "@/lib/i18n";
import { PeopleActionError, usePeopleActions } from "@/lib/people/actions";
import { peopleErrorCode } from "@/lib/people/types";

type PreboardingStatus = Awaited<
  ReturnType<ReturnType<typeof usePeopleActions>["preboardingLinkStatus"]>
>;
type PreboardingMail = Awaited<
  ReturnType<ReturnType<typeof usePeopleActions>["sendPreboardingLink"]>
>["mail"];

const MAIL_TOAST: Record<Exclude<PreboardingMail, "queued" | "not_requested">, string> = {
  no_personal_email: "onboarding.checklist.preboardingDialog.mailNoPersonalEmail",
  rate_limited: "onboarding.checklist.preboardingDialog.mailRateLimited",
  link_invalid: "onboarding.checklist.preboardingDialog.mailLinkInvalid",
  unavailable: "onboarding.checklist.preboardingDialog.mailUnavailableToast",
};

/**
 * Preboarding link of one new hire (B4 T4): copy the live link again (it is rebuilt from its
 * nonce), issue a new one or mail it to the personal address,
 * with a confirmation. Without a personal address it can only be copied.
 */
export function PreboardingLinkDialog({
  employeeId,
  onClose,
  separateDelivery = false,
}: {
  employeeId: string;
  onClose: () => void;
  separateDelivery?: boolean;
}) {
  const { t, lang } = useT();
  const actions = usePeopleActions();
  const [status, setStatus] = useState<PreboardingStatus | null>(null);
  const [loadFailed, setLoadFailed] = useState(false);
  const [busy, setBusy] = useState(false);
  const inFlight = useRef(false);
  const [issuedUrl, setIssuedUrl] = useState<string>();
  const [confirmSend, setConfirmSend] = useState(false);
  const k = (key: string) => `onboarding.checklist.preboardingDialog.${key}`;

  const load = async () => {
    setLoadFailed(false);
    try {
      setStatus(await actions.preboardingLinkStatus({ id: employeeId }));
    } catch {
      setLoadFailed(true);
    }
  };

  useEffect(() => {
    void load();
    // Load once per employee; `actions` is memoised per org.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [employeeId]);

  const copy = (url: string, message: string) => {
    if (separateDelivery) {
      setIssuedUrl(url);
      void navigator.clipboard
        ?.writeText(url)
        .then(() => toast.success(message))
        .catch(() => {});
      return;
    }
    if (navigator.clipboard?.writeText) navigator.clipboard.writeText(url).catch(() => {});
    toast.success(message, { description: url });
  };

  const showError = (error: unknown) => {
    const code = error instanceof PeopleActionError ? error.code : peopleErrorCode(error);
    toast.error(t(`people.errors.${code}`));
  };

  const mailToast = (mail: PreboardingMail) => {
    if (mail === "queued")
      toast.success(t(k(separateDelivery ? "mailQueuedPending" : "mailQueued")));
    else if (mail !== "not_requested") toast.error(t(MAIL_TOAST[mail]));
  };

  const generate = async () => {
    if (inFlight.current) return;
    inFlight.current = true;
    setBusy(true);
    try {
      const r = await actions.preboardingLink({ id: employeeId }, { send: false });
      copy(r.url, t(k(separateDelivery ? "copied" : "generated")));
      await load();
    } catch (error) {
      showError(error);
      if (separateDelivery) await load();
    } finally {
      inFlight.current = false;
      setBusy(false);
    }
  };

  const send = async () => {
    if (separateDelivery && !status?.link) return;
    setConfirmSend(false);
    if (inFlight.current) return;
    inFlight.current = true;
    setBusy(true);
    try {
      // A live derived link is mailed again; otherwise a new one is issued and mailed.
      const mail = status?.link
        ? (await actions.sendPreboardingLink({ id: employeeId })).mail
        : (await actions.preboardingLink({ id: employeeId }, { send: true })).mail;
      mailToast(mail);
      await load();
    } catch (error) {
      showError(error);
      if (separateDelivery) await load();
    } finally {
      inFlight.current = false;
      setBusy(false);
    }
  };

  const expires = status?.link
    ? new Date(status.link.expiresAt).toLocaleDateString(lang === "en" ? "en-US" : "es-AR")
    : "";
  const canMail = Boolean(
    status?.mailAvailable && status.hasPersonalEmail && (!separateDelivery || status.link),
  );

  return (
    <Dialog open onOpenChange={(v) => !v && onClose()}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>{t(k("title"))}</DialogTitle>
          <DialogDescription>{t(k("description"))}</DialogDescription>
        </DialogHeader>
        {!status && !loadFailed && (
          <p className="text-sm text-muted-foreground">{t(k("loading"))}</p>
        )}
        {loadFailed && (
          <div className="flex items-center gap-2 text-sm text-destructive">
            {t(k("loadError"))}
            <Button variant="outline" size="sm" onClick={() => void load()}>
              {t("onboarding.checklist.retry")}
            </Button>
          </div>
        )}
        {status && confirmSend && (
          <div className="space-y-3">
            <p className="text-sm font-medium">{t(k("confirmSendTitle"))}</p>
            <p className="text-sm text-muted-foreground">
              {t(k(separateDelivery ? "confirmExistingBody" : "confirmSendBody"))}
            </p>
            <div className="flex justify-end gap-2">
              <Button variant="outline" onClick={() => setConfirmSend(false)}>
                {t(k("cancel"))}
              </Button>
              <Button disabled={busy} onClick={() => void send()}>
                {t(k("confirmSend"))}
              </Button>
            </div>
          </div>
        )}
        {status && !confirmSend && (
          <div className="space-y-3 text-sm">
            {status.link ? (
              <p>{t(k("current"), { date: expires })}</p>
            ) : (
              <p className="text-muted-foreground">
                {status.liveButNotReusable ? t(k("notReusable")) : t(k("none"))}
              </p>
            )}
            {!status.mailAvailable ? (
              <p className="text-muted-foreground">{t(k("mailUnavailable"))}</p>
            ) : !status.hasPersonalEmail ? (
              <p className="text-muted-foreground">{t(k("noPersonalEmail"))}</p>
            ) : (
              <p className="text-muted-foreground">{t(k("sendTo"))}</p>
            )}
            {status.link && !separateDelivery && (
              <p className="text-xs text-muted-foreground">{t(k("regenerateWarning"))}</p>
            )}
          </div>
        )}
        {separateDelivery && issuedUrl && !confirmSend && (
          <Input aria-label={t(k("currentLink"))} value={issuedUrl} readOnly />
        )}
        {status && !confirmSend && (
          <DialogFooter className="flex-wrap gap-2">
            {(!separateDelivery || (!status.link && !issuedUrl)) && (
              <Button variant="outline" disabled={busy} onClick={() => void generate()}>
                {status.link || status.liveButNotReusable ? t(k("regenerate")) : t(k("generate"))}
              </Button>
            )}
            {status.link && (
              <Button
                variant="outline"
                disabled={busy}
                onClick={() => status.link && copy(status.link.url, t(k("copied")))}
              >
                {t(k("copy"))}
              </Button>
            )}
            {canMail && (
              <Button disabled={busy} onClick={() => setConfirmSend(true)}>
                {t(k("sendMail"))}
              </Button>
            )}
          </DialogFooter>
        )}
      </DialogContent>
    </Dialog>
  );
}
