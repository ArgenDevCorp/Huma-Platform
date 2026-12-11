/**
 * Interactive part of `/sign/$token` (docs/B6-DESIGN.md §8): open the document → request the
 * mailed code → verify it → consent with the typed name, or decline with a reason. Every step
 * is a POST triggered by a click; the step logic lives in `currentStep` (unit tested).
 */
import { useState } from "react";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Checkbox } from "@/components/ui/checkbox";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { useT } from "@/lib/i18n";
import {
  declineDocumentFn,
  requestSignatureOtpFn,
  signDocumentFn,
  verifySignatureOtpFn,
  viewSignatureDocumentFn,
} from "@/lib/signature-public.functions";
import { consentText } from "@/lib/signatures/consent";
import { currentStep, shortSha } from "@/lib/signatures/status";
import type { OpenSignature } from "@/lib/signatures/types";

export type FlowOutcome =
  | { status: "signed"; signedAt: string }
  | { status: "declined" | "signed_offline" | "invalid" | "rate_limited" | "document_changed" };

const TERMINAL = new Set([
  "signed",
  "declined",
  "signed_offline",
  "invalid",
  "rate_limited",
  "document_changed",
]);

export function SigningFlow({
  token,
  signature,
  onOutcome,
}: {
  token: string;
  signature: OpenSignature;
  onOutcome: (o: FlowOutcome) => void;
}) {
  const { t, lang } = useT();
  const [viewed, setViewed] = useState(false);
  const [codeSent, setCodeSent] = useState(false);
  const [verified, setVerified] = useState(false);
  const [busy, setBusy] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [code, setCode] = useState("");
  const [name, setName] = useState("");
  const [accepted, setAccepted] = useState(false);
  const [declining, setDeclining] = useState(false);
  const [reason, setReason] = useState("");
  const step = currentStep(signature, { viewed, codeSent, verified });
  const email = signature.signer.emailMasked;
  const consentLocale = lang === "en" ? "en" : "es";
  const payslip = signature.document.kind === "payslip";
  const consent = consentText(
    consentLocale,
    {
      orgName: signature.org.displayName,
      documentName: signature.document.name,
      sha256: signature.document.sha256,
    },
    signature.document.kind,
  );

  const terminal = (status: string) => {
    if (!TERMINAL.has(status)) return false;
    if (status === "signed") onOutcome({ status: "signed", signedAt: signature.signedAt ?? "" });
    else onOutcome({ status } as FlowOutcome);
    return true;
  };

  const run = async (key: string, fn: () => Promise<void>) => {
    setBusy(key);
    setNotice(null);
    try {
      await fn();
    } catch {
      setNotice(t("signaturePublic.states.error"));
    } finally {
      setBusy(null);
    }
  };

  const openDocument = () => {
    // Open the tab inside the click: a window.open after the await is blocked as a popup
    // (Safari/iOS always, Chrome often). The URL is filled in once the server answers.
    const tab = window.open("", "_blank");
    if (tab) tab.opener = null;
    return run("view", async () => {
      let r: Awaited<ReturnType<typeof viewSignatureDocumentFn>>;
      try {
        r = await viewSignatureDocumentFn({ data: { token } });
      } catch (err) {
        tab?.close();
        throw err;
      }
      if (r.status !== "ok") tab?.close();
      if (r.status === "ok") {
        setViewed(true);
        if (tab) tab.location.href = r.url;
        else window.location.assign(r.url);
      } else if (r.status === "file_unavailable") {
        setNotice(t("signaturePublic.document.unavailable"));
      } else terminal(r.status);
    });
  };

  const requestCode = () =>
    run("otp", async () => {
      const r = await requestSignatureOtpFn({ data: { token } });
      if (r.status === "sent") {
        setCodeSent(true);
        setNotice(t("signaturePublic.otp.sent", { email }));
      } else if (r.status === "view_first") setNotice(t("signaturePublic.otp.viewFirst"));
      else if (r.status === "rate_limited") setNotice(t("signaturePublic.otp.rateLimited"));
      else if (!terminal(r.status)) setNotice(t("signaturePublic.states.error"));
    });

  const verifyCode = () =>
    run("verify", async () => {
      const r = await verifySignatureOtpFn({ data: { token, code } });
      setCode("");
      if (r.status === "verified") {
        setVerified(true);
        setNotice(t("signaturePublic.otp.verified"));
      } else if (r.status === "otp_invalid") {
        setNotice(t("signaturePublic.otp.invalid", { count: r.remaining }));
      } else if (r.status === "otp_locked") setNotice(t("signaturePublic.otp.locked"));
      else if (r.status === "otp_expired") setNotice(t("signaturePublic.otp.expired"));
      else if (r.status === "rate_limited") setNotice(t("signaturePublic.otp.rateLimited"));
      else if (!terminal(r.status)) setNotice(t("signaturePublic.states.error"));
    });

  const sign = () =>
    run("sign", async () => {
      const r = await signDocumentFn({
        data: {
          token,
          documentSha256: signature.document.sha256,
          signedName: name.trim(),
          consentLocale,
          consentText: consent,
          accepted: true,
        },
      });
      if (r.status === "done") onOutcome({ status: "signed", signedAt: r.signedAt });
      else if (r.status === "otp_required") {
        setVerified(false);
        setNotice(t("signaturePublic.otp.expired"));
      } else if (!terminal(r.status)) setNotice(t("signaturePublic.states.error"));
    });

  const decline = () =>
    run("decline", async () => {
      if (!window.confirm(t("signaturePublic.decline.confirm"))) return;
      const r = await declineDocumentFn({ data: { token, reason: reason.trim() } });
      if (r.status === "done") onOutcome({ status: "declined" });
      else if (r.status === "otp_required") {
        setVerified(false);
        setNotice(t("signaturePublic.otp.expired"));
      } else if (!terminal(r.status)) setNotice(t("signaturePublic.states.error"));
    });

  const trimmedName = name.trim();
  const nameOk = trimmedName.length >= 3 && trimmedName.length <= 150;
  const trimmedReason = reason.trim();
  const reasonOk = trimmedReason.length >= 3 && trimmedReason.length <= 1000;

  return (
    <div className="space-y-4">
      <Card className="space-y-3 p-6">
        <h2 className="text-lg font-bold">
          {payslip ? t("signaturePublic.payslipKind") : t("signaturePublic.document.title")}
        </h2>
        <p className="font-semibold">{signature.document.name}</p>
        {signature.document.message && (
          <div className="rounded-md bg-muted/50 p-3 text-sm">
            <p className="font-semibold">{t("signaturePublic.document.message")}</p>
            <p className="whitespace-pre-line">{signature.document.message}</p>
          </div>
        )}
        <p className="font-mono text-xs text-muted-foreground" title={signature.document.sha256}>
          {t("signaturePublic.document.sha", { sha: shortSha(signature.document.sha256) })}
        </p>
        <Button
          onClick={openDocument}
          disabled={busy !== null}
          variant={step === "open_document" ? "default" : "outline"}
        >
          {busy === "view"
            ? t("signaturePublic.document.opening")
            : t("signaturePublic.document.open")}
        </Button>
        <p className="text-xs text-muted-foreground">
          {viewed || signature.viewed
            ? t("signaturePublic.document.opened")
            : t("signaturePublic.document.openHint")}
        </p>
      </Card>

      {(step === "request_code" || step === "verify_code") && (
        <Card className="space-y-3 p-6">
          <h2 className="text-lg font-bold">{t("signaturePublic.otp.title")}</h2>
          <p className="text-sm text-muted-foreground">
            {t("signaturePublic.otp.intro", { email })}
          </p>
          <Button
            onClick={requestCode}
            disabled={busy !== null}
            variant={step === "request_code" ? "default" : "outline"}
          >
            {busy === "otp"
              ? t("signaturePublic.otp.sending")
              : step === "verify_code"
                ? t("signaturePublic.otp.resend")
                : t("signaturePublic.otp.send")}
          </Button>
          {step === "verify_code" && (
            <form
              className="flex flex-wrap items-end gap-2"
              onSubmit={(e) => {
                e.preventDefault();
                if (busy === null && code.length === 6) void verifyCode();
              }}
            >
              <div className="space-y-1">
                <Label htmlFor="sig-code" required>
                  {t("signaturePublic.otp.label")}
                </Label>
                <Input
                  id="sig-code"
                  inputMode="numeric"
                  autoComplete="one-time-code"
                  maxLength={6}
                  value={code}
                  onChange={(e) => setCode(e.target.value.replace(/\D/g, "").slice(0, 6))}
                  className="w-40 font-mono tracking-widest"
                />
              </div>
              <Button type="submit" disabled={busy !== null || code.length !== 6}>
                {busy === "verify"
                  ? t("signaturePublic.otp.verifying")
                  : t("signaturePublic.otp.verify")}
              </Button>
            </form>
          )}
        </Card>
      )}

      {step === "consent" && !declining && (
        <Card className="space-y-4 p-6">
          <p className="rounded-md border p-3 text-sm leading-relaxed">{consent}</p>
          <div className="flex items-start gap-2">
            <Checkbox
              id="sig-accept"
              checked={accepted}
              onCheckedChange={(v) => setAccepted(v === true)}
            />
            <Label htmlFor="sig-accept" className="text-sm font-normal">
              {t("signaturePublic.consent.accept")}
            </Label>
          </div>
          <div className="space-y-1">
            <Label htmlFor="sig-name" required>
              {t("signaturePublic.consent.nameLabel")}
            </Label>
            <Input
              id="sig-name"
              autoComplete="name"
              maxLength={150}
              placeholder={t("signaturePublic.consent.namePlaceholder")}
              value={name}
              onChange={(e) => setName(e.target.value)}
            />
            <p className="text-xs text-muted-foreground">{t("signaturePublic.consent.nameHint")}</p>
          </div>
          <div className="flex flex-wrap gap-2">
            <Button onClick={sign} disabled={busy !== null || !accepted || !nameOk}>
              {busy === "sign"
                ? t("signaturePublic.consent.signing")
                : t("signaturePublic.consent.sign")}
            </Button>
            <Button variant="ghost" onClick={() => setDeclining(true)} disabled={busy !== null}>
              {payslip
                ? t("signaturePublic.decline.openPayslip")
                : t("signaturePublic.decline.open")}
            </Button>
          </div>
        </Card>
      )}

      {step === "consent" && declining && (
        <Card className="space-y-3 p-6">
          <h2 className="text-lg font-bold">{t("signaturePublic.decline.title")}</h2>
          <Label htmlFor="sig-reason" required>
            {t("signaturePublic.decline.reasonLabel")}
          </Label>
          <Textarea
            id="sig-reason"
            maxLength={1000}
            value={reason}
            onChange={(e) => setReason(e.target.value)}
          />
          <p className="text-xs text-muted-foreground">{t("signaturePublic.decline.reasonHint")}</p>
          <div className="flex flex-wrap gap-2">
            <Button variant="destructive" onClick={decline} disabled={busy !== null || !reasonOk}>
              {busy === "decline"
                ? t("signaturePublic.decline.submitting")
                : t("signaturePublic.decline.submit")}
            </Button>
            <Button variant="ghost" onClick={() => setDeclining(false)} disabled={busy !== null}>
              {t("signaturePublic.decline.cancel")}
            </Button>
          </div>
        </Card>
      )}

      {notice && (
        <p role="status" className="text-sm text-muted-foreground">
          {notice}
        </p>
      )}
      <p className="text-xs text-muted-foreground">{t("signaturePublic.privacy")}</p>
    </div>
  );
}
