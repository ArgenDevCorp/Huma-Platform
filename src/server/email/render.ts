/**
 * Mail rendering (design §8). User content is never HTML: subjects are plain text without
 * CR/LF, bodies are text with line breaks turned into <p>/<br> (or, for rich template bodies,
 * HTML rebuilt from an allowlist by `sanitizeTemplateHtml`), every value is HTML-escaped,
 * and the only links are the ones the server builds (derived link, APP_URL).
 */
import enEmail from "@/locales/en/email";
import esEmail from "@/locales/es/email";
import { joinList, parseIdentity, parseMinGroup } from "@/lib/surveys/identity";
import type { RenderContext } from "./context";
import { leaderAlertParts } from "./leader-alert-render";
import {
  expandBlocks,
  fillHtmlVariables,
  htmlToText,
  isHtmlBody,
  sanitizeTemplateHtml,
} from "@/lib/email-templates/rich-text";

export type RenderedEmail = { subject: string; html: string; text: string };

export type RenderOptions = {
  /** Base of the app (APP_URL or request origin), used for the CTA of non-link mails. */
  appUrl: string;
  /** Full URL with the derived token, for invitation / preboarding mails. */
  linkUrl?: string | null;
  /** Public logo URL (B9 org-branding bucket). */
  logoUrl?: string | null;
  /** B6: 6-digit signing code, derived by the worker (signature_otp only). */
  otpCode?: string | null;
};

export type RenderErrorCode =
  | "render_missing_code"
  | "render_unknown_kind"
  | "render_missing_link"
  | "render_missing_template"
  /** B15: an escalation whose reports already answered; the worker suppresses it. */
  | "nothing_pending";

export class RenderError extends Error {
  constructor(public code: RenderErrorCode) {
    super(code);
  }
}

type Catalog = typeof esEmail;
const CATALOGS: Record<"es" | "en", Catalog> = { es: esEmail, en: enEmail };

export function escapeHtml(value: string): string {
  return value
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

/** Plain-text header value: no CR/LF or other control characters, collapsed spaces. */
export function headerSafe(value: string, max = 200): string {
  return (
    value
      // eslint-disable-next-line no-control-regex
      .replace(/[\u0000-\u001f\u007f]+/g, " ")
      .replace(/\s+/g, " ")
      .trim()
      .slice(0, max)
  );
}

export function interpolate(text: string, vars: Record<string, string>): string {
  return text.replace(/\{(\w+)\}/g, (_, k: string) => vars[k] ?? "");
}

/** Template variables (`{{nombre}}`); unknown ones render empty. */
export function fillTemplate(text: string, vars: Record<string, string>): string {
  return text.replace(/\{\{\s*([a-z_]+)\s*\}\}/g, (_, k: string) => vars[k] ?? "");
}

function isAppUrl(url: string, appUrl: string): boolean {
  try {
    const u = new URL(url);
    return (
      (u.protocol === "https:" || u.protocol === "http:") && u.origin === new URL(appUrl).origin
    );
  } catch {
    return false;
  }
}

function pickLang(ctx: RenderContext): "es" | "en" {
  const raw = (ctx.recipient?.locale ?? ctx.org?.locale ?? "es").toLowerCase();
  return raw.startsWith("en") ? "en" : "es";
}

function formatDate(iso: string | null, lang: "es" | "en", timeZone: string | null): string {
  if (!iso) return "";
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return "";
  try {
    return new Intl.DateTimeFormat(lang === "en" ? "en-US" : "es-AR", {
      dateStyle: "long",
      timeZone: timeZone ?? "America/Argentina/Buenos_Aires",
    }).format(date);
  } catch {
    return date.toISOString().slice(0, 10);
  }
}

/** Date and time with the zone named: the abuse pause lasts hours, not days. */
function formatDateTime(iso: string | null, lang: "es" | "en", timeZone: string | null): string {
  if (!iso) return "";
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return "";
  const options: Intl.DateTimeFormatOptions = {
    dateStyle: "long",
    timeStyle: "short",
    ...(lang === "es" ? { hourCycle: "h23" as const } : {}),
    timeZone: timeZone ?? "America/Argentina/Buenos_Aires",
  };
  try {
    const formatted = new Intl.DateTimeFormat(lang === "en" ? "en-US" : "es-AR", options).format(
      date,
    );
    const zone = new Intl.DateTimeFormat("en-US", {
      timeZone: options.timeZone,
      timeZoneName: "short",
    })
      .formatToParts(date)
      .find((part) => part.type === "timeZoneName")?.value;
    return zone ? `${formatted} (${zone})` : formatted;
  } catch {
    return `${date.toISOString().slice(0, 16).replace("T", " ")} UTC`;
  }
}

function textToHtml(text: string): string {
  return text
    .replace(/\r\n?/g, "\n")
    .split(/\n{2,}/)
    .map((p) => `<p style="margin:0 0 16px">${escapeHtml(p).replace(/\n/g, "<br>")}</p>`)
    .join("");
}

function str(value: unknown): string {
  return typeof value === "string" || typeof value === "number" ? String(value) : "";
}

/** A calendar day (yyyy-mm-dd) in long form, without timezone shifts. */
function formatDay(ymd: string, lang: "es" | "en"): string {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(ymd)) return "";
  const date = new Date(`${ymd}T12:00:00Z`);
  if (Number.isNaN(date.getTime())) return "";
  return new Intl.DateTimeFormat(lang === "en" ? "en-US" : "es-AR", {
    dateStyle: "long",
    timeZone: "UTC",
  }).format(date);
}

/** Today (yyyy-mm-dd) in the company timezone. */
function todayIn(timeZone: string | null): string {
  try {
    return new Intl.DateTimeFormat("en-CA", {
      timeZone: timeZone ?? "America/Argentina/Buenos_Aires",
    }).format(new Date());
  } catch {
    return new Date().toISOString().slice(0, 10);
  }
}

function obj(value: unknown): Record<string, unknown> {
  return value && typeof value === "object" && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : {};
}

type BuddyTask = { title: string; due: string };

/** B13: steps assigned to the buddy, as the render context reads them (max 30). */
function buddyTasks(value: unknown): BuddyTask[] {
  if (!Array.isArray(value)) return [];
  return value.slice(0, 30).flatMap((t) => {
    const o = obj(t);
    const title = headerSafe(str(o.title), 200);
    return title ? [{ title, due: /^\d{4}-\d{2}-\d{2}$/.test(str(o.due)) ? str(o.due) : "" }] : [];
  });
}

type Parts = {
  subject: string;
  greeting?: boolean;
  paragraphs: string[];
  /** Rich template body: sanitized mail HTML (paragraphs then hold its plain-text version). */
  html?: string;
  cta?: { label: string; url: string };
  note?: string;
};

function systemParts(
  ctx: RenderContext,
  lang: "es" | "en",
  company: string,
  opts: RenderOptions,
): Parts {
  const c = CATALOGS[lang];
  const vars = ctx.variables;
  const tz = ctx.org?.timezone ?? null;
  const expires = formatDate(ctx.link?.expiresAt ?? null, lang, tz);
  switch (ctx.kind) {
    case "recruiting_apply_verification": {
      if (!opts.linkUrl) throw new RenderError("render_missing_link");
      // Review: the mail names the company and the vacancy (it read "HUMA vía HUMA" before).
      const job = headerSafe(str(ctx.params.jobTitle), 120);
      return {
        subject: interpolate(c.recruitingApplyVerification.subject, { company }),
        paragraphs: [
          job
            ? interpolate(c.recruitingApplyVerification.body, { company, job })
            : c.recruitingApplyVerification.bodyNoJob,
        ],
        cta: { label: c.recruitingApplyVerification.cta, url: opts.linkUrl },
        note: c.recruitingApplyVerification.note,
      };
    }
    case "recruiting_apply_paused": {
      // Owners/admins: public applications paused by the abuse protection. No thresholds.
      const until = formatDateTime(str(ctx.params.pausedUntil) || null, lang, tz);
      return {
        subject: interpolate(c.recruitingApplyPaused.subject, { company }),
        greeting: true,
        paragraphs: [
          until
            ? interpolate(c.recruitingApplyPaused.body, { date: until })
            : c.recruitingApplyPaused.bodyNoDate,
          str(ctx.params.reason) === "daily_cap"
            ? c.recruitingApplyPaused.nextDailyCap
            : c.recruitingApplyPaused.next,
        ],
        cta: {
          label: c.recruitingApplyPaused.cta,
          url: new URL("/dashboard/settings/recruiting", opts.appUrl).toString(),
        },
      };
    }
    case "recruiting_rejection": {
      // Optional per company. Never states the reason or the internal note (B12 decision 2).
      const job = headerSafe(str(ctx.params.jobTitle), 120);
      return {
        subject: interpolate(c.recruitingRejection.subject, { company }),
        paragraphs: [
          job
            ? interpolate(c.recruitingRejection.body, { company, job })
            : interpolate(c.recruitingRejection.bodyNoJob, { company }),
          c.recruitingRejection.closing,
        ],
      };
    }
    case "invitation":
      if (!opts.linkUrl) throw new RenderError("render_missing_link");
      return {
        subject: interpolate(c.invitation.subject, { company }),
        greeting: true,
        paragraphs: [interpolate(c.invitation.body, { company })],
        cta: { label: c.invitation.cta, url: opts.linkUrl },
        note: interpolate(c.invitation.expires, { date: expires }),
      };
    case "portal_invitation":
      if (!opts.linkUrl) throw new RenderError("render_missing_link");
      return {
        subject: interpolate(c.portalInvitation.subject, { company }),
        greeting: true,
        paragraphs: [interpolate(c.portalInvitation.body, { company })],
        cta: { label: c.portalInvitation.cta, url: opts.linkUrl },
        note: interpolate(c.portalInvitation.expires, { date: expires }),
      };
    case "preboarding_link":
      if (!opts.linkUrl) throw new RenderError("render_missing_link");
      return {
        subject: interpolate(c.preboardingLink.subject, { company }),
        greeting: true,
        paragraphs: [interpolate(c.preboardingLink.body, { company })],
        cta: { label: c.preboardingLink.cta, url: opts.linkUrl },
        note: interpolate(c.preboardingLink.expires, { date: expires }),
      };
    case "survey_invitation":
    case "survey_reminder": {
      if (!opts.linkUrl) throw new RenderError("render_missing_link");
      const campaign = headerSafe(str(ctx.params.campaignName), 120);
      // Lifecycle campaigns have no closing date: the personal link still expires (21 days).
      const closesAt = formatDate(
        str(ctx.params.closesAt) || ctx.link?.expiresAt || null,
        lang,
        tz,
      );
      // Identified campaigns (platform flag) never get the anonymity promise.
      const identity = parseIdentity(
        Array.isArray(ctx.params.identityFields) ? "identified" : "anonymous",
        ctx.params.identityFields,
      );
      const anonymity =
        identity.mode === "identified"
          ? interpolate(c.surveyInvitation.identified, {
              company,
              fields: joinList(
                identity.fields.map((f) => c.surveyInvitation.identifiedFields[f]),
                lang,
              ),
            })
          : interpolate(c.surveyInvitation.anonymity, {
              company,
              min: String(parseMinGroup(ctx.params.minGroup)),
            });
      if (ctx.kind === "survey_reminder") {
        return {
          subject: interpolate(c.surveyReminder.subject, { company, campaign }),
          greeting: true,
          paragraphs: [interpolate(c.surveyReminder.body, { company, campaign }), anonymity],
          cta: { label: c.surveyReminder.cta, url: opts.linkUrl },
          note: closesAt
            ? interpolate(c.surveyInvitation.closes, { date: closesAt })
            : c.surveyInvitation.noClose,
        };
      }
      return {
        subject: interpolate(c.surveyInvitation.subject, { company, campaign }),
        greeting: true,
        paragraphs: [interpolate(c.surveyInvitation.body, { company, campaign }), anonymity],
        cta: { label: c.surveyInvitation.cta, url: opts.linkUrl },
        note: closesAt
          ? interpolate(c.surveyInvitation.closes, { date: closesAt })
          : c.surveyInvitation.noClose,
      };
    }
    case "signature_request":
    case "signature_reminder": {
      if (!opts.linkUrl) throw new RenderError("render_missing_link");
      const document = headerSafe(str(ctx.params.documentName), 200);
      const expiresAt = formatDate(
        str(ctx.params.expiresAt) || ctx.link?.expiresAt || null,
        lang,
        tz,
      );
      const note = expiresAt
        ? interpolate(c.signatureRequest.expires, { date: expiresAt })
        : undefined;
      // B15: payslips have their own texts (constancia de recepción).
      const payslip = ctx.params.payslip === true;
      if (payslip) {
        const t = ctx.kind === "signature_reminder" ? c.payslipReminder : c.payslipRequest;
        return {
          subject: interpolate(t.subject, { company, document }),
          greeting: true,
          paragraphs: [interpolate(t.body, { company, document })],
          cta: { label: t.cta, url: opts.linkUrl },
          note,
        };
      }
      if (ctx.kind === "signature_reminder") {
        return {
          subject: interpolate(c.signatureReminder.subject, { company, document }),
          greeting: true,
          paragraphs: [interpolate(c.signatureReminder.body, { company, document })],
          cta: { label: c.signatureReminder.cta, url: opts.linkUrl },
          note,
        };
      }
      const message = str(ctx.params.message).slice(0, 2000).trim();
      return {
        subject: interpolate(c.signatureRequest.subject, { company, document }),
        greeting: true,
        paragraphs: [
          interpolate(c.signatureRequest.body, { company, document }),
          ...(message
            ? [
                `${interpolate(c.signatureRequest.message, { company })}
${message}`,
              ]
            : []),
        ],
        cta: { label: c.signatureRequest.cta, url: opts.linkUrl },
        note,
      };
    }
    case "signature_otp": {
      if (!opts.otpCode || !/^[0-9]{6}$/.test(opts.otpCode)) {
        throw new RenderError("render_missing_code");
      }
      return {
        // The code never goes in the subject (lock-screen notifications).
        subject: interpolate(c.signatureOtp.subject, { company }),
        greeting: true,
        paragraphs: [
          interpolate(c.signatureOtp.body, { code: opts.otpCode }),
          c.signatureOtp.ignore,
        ],
      };
    }
    case "signature_receipt": {
      if (!opts.linkUrl) throw new RenderError("render_missing_link");
      const document = headerSafe(str(ctx.params.documentName), 200);
      const sha = /^[0-9a-f]{64}$/.test(str(ctx.params.documentSha256))
        ? str(ctx.params.documentSha256)
        : "";
      const signedAt = str(ctx.params.signedAt);
      let date = "";
      if (signedAt && !Number.isNaN(new Date(signedAt).getTime())) {
        try {
          date = new Intl.DateTimeFormat(lang === "en" ? "en-US" : "es-AR", {
            dateStyle: "long",
            timeStyle: "short",
            timeZone: tz ?? "America/Argentina/Buenos_Aires",
          }).format(new Date(signedAt));
        } catch {
          date = new Date(signedAt).toISOString();
        }
      }
      return {
        subject: interpolate(c.signatureReceipt.subject, { company, document }),
        greeting: true,
        paragraphs: [
          interpolate(c.signatureReceipt.body, { date, sha }),
          c.signatureReceipt.download,
        ],
        cta: { label: c.signatureReceipt.cta, url: opts.linkUrl },
      };
    }
    case "buddy_assigned":
    case "buddy_reminder": {
      const hire = obj(ctx.params.newHire);
      const newHire =
        headerSafe([str(hire.firstName), str(hire.lastName)].join(" "), 160) ||
        c.buddy.newHireFallback;
      const tasks = buddyTasks(ctx.params.tasks);
      const today = todayIn(tz);
      const taskLine = (t: BuddyTask) => {
        if (!t.due) return `- ${t.title}`;
        const date = formatDay(t.due, lang);
        return `- ${t.title} (${interpolate(t.due < today ? c.buddy.overdue : c.buddy.due, { date })})`;
      };
      if (ctx.kind === "buddy_reminder") {
        return {
          subject: interpolate(c.buddyReminder.subject, { company, newHire }),
          greeting: true,
          paragraphs: [
            interpolate(c.buddyReminder.body, { company, newHire }),
            tasks.map(taskLine).join("\n") || c.buddy.noTasks,
          ],
        };
      }
      if (!opts.linkUrl) throw new RenderError("render_missing_link");
      const position = headerSafe(str(hire.position), 120);
      const area = headerSafe(str(hire.area), 120);
      const start = formatDay(str(hire.hireDate), lang);
      const leader = headerSafe(str(ctx.params.leader), 160);
      const kit = obj(ctx.params.kit);
      const kitTitle = headerSafe(str(kit.title), 120);
      const kitBody = str(kit.body).slice(0, 2000).trim();
      const details = [
        start ? interpolate(c.buddyAssigned.start, { date: start }) : "",
        position ? interpolate(c.buddyAssigned.position, { position }) : "",
        area ? interpolate(c.buddyAssigned.area, { area }) : "",
        leader ? interpolate(c.buddyAssigned.leader, { leader }) : "",
      ].filter(Boolean);
      return {
        subject: interpolate(c.buddyAssigned.subject, { company, newHire }),
        greeting: true,
        paragraphs: [
          interpolate(c.buddyAssigned.body, { company, newHire }),
          ...(details.length ? [details.join("\n")] : []),
          tasks.length
            ? `${c.buddyAssigned.tasks}\n${tasks.map(taskLine).join("\n")}`
            : c.buddy.noTasks,
          ...(kitTitle || kitBody ? [[kitTitle, kitBody].filter(Boolean).join("\n")] : []),
          c.buddyAssigned.kit,
        ],
        cta: { label: c.buddyAssigned.cta, url: opts.linkUrl },
        note: expires ? interpolate(c.buddyAssigned.expires, { date: expires }) : undefined,
      };
    }
    case "onboarding_task_assigned": {
      // Tasks read at render time (still pending and still the recipient's); none: suppressed.
      const hire = obj(ctx.params.newHire);
      const newHire =
        headerSafe([str(hire.firstName), str(hire.lastName)].join(" "), 160) ||
        c.buddy.newHireFallback;
      const tasks = buddyTasks(ctx.params.tasks);
      if (tasks.length === 0) throw new RenderError("nothing_pending");
      const today = todayIn(tz);
      const line = (t: BuddyTask) =>
        t.due
          ? `- ${t.title} (${interpolate(t.due < today ? c.buddy.overdue : c.buddy.due, { date: formatDay(t.due, lang) })})`
          : `- ${t.title}`;
      const t = c.onboardingTaskAssigned;
      return {
        subject: interpolate(t.subject, { newHire }),
        greeting: true,
        paragraphs: [
          interpolate(t.body, { company, newHire }),
          tasks.map(line).join("\n"),
          t.portal,
        ],
        cta: { label: t.cta, url: new URL("/portal/tasks", opts.appUrl).toString() },
      };
    }
    case "payslip_escalation": {
      // B15: names of the leader's pending direct reports (merged by the queue). Names only.
      const names = Array.isArray(ctx.params.names)
        ? ctx.params.names.slice(0, 30).flatMap((n) => {
            const name = headerSafe(str(n), 200);
            return name ? [name] : [];
          })
        : [];
      if (names.length === 0) throw new RenderError("nothing_pending");
      const document = headerSafe(str(ctx.params.documentName), 200);
      const label = headerSafe(str(ctx.params.label), 80);
      const more = Number(ctx.params.more) > 0 ? Math.floor(Number(ctx.params.more)) : 0;
      return {
        subject: interpolate(c.payslipEscalation.subject, { company, label }),
        greeting: true,
        paragraphs: [
          interpolate(c.payslipEscalation.body, { company, document }),
          names.map((n) => `• ${n}`).join("\n"),
          ...(more ? [interpolate(c.payslipEscalation.more, { count: String(more) })] : []),
          interpolate(c.payslipEscalation.note, { company }),
        ],
      };
    }
    case "absence_request_pending":
    case "absence_request_reminder":
    case "absence_request_decided":
    case "absence_notice":
    case "absence_cancelled": {
      // B14 part B: variables merged by the queue (absence_request_render_vars). Never notes,
      // and never the type of a notice (it may be a sick leave).
      const t = c.absenceRequest;
      const p = ctx.params;
      const requester = headerSafe(str(p.requesterName), 160);
      const from = formatDay(str(p.startOn), lang);
      const to = formatDay(str(p.endOn), lang);
      const range =
        from && to && from !== to
          ? interpolate(t.range, { from, to })
          : interpolate(t.oneDay, { from: from || to });
      const isNotice = p.requestKind === "notice" || ctx.kind === "absence_notice";
      const type = (!isNotice && headerSafe(str(p.typeName), 60)) || t.absenceFallback;
      const vars = { requester, type, range, company };
      const halfNote = p.halfDay && p.halfDay !== "none" ? [t.halfDay] : [];
      const onBehalf = headerSafe(str(p.onBehalfOfName), 160);
      const portal = { label: t.portalCta, url: new URL("/portal", opts.appUrl).toString() };
      if (ctx.kind === "absence_request_pending" || ctx.kind === "absence_request_reminder") {
        const reminder = ctx.kind === "absence_request_reminder";
        return {
          subject: interpolate(reminder ? t.reminderSubject : t.pendingSubject, vars),
          greeting: true,
          paragraphs: [
            interpolate(reminder ? t.reminderBody : t.pendingBody, vars),
            ...halfNote,
            ...(onBehalf ? [interpolate(t.onBehalf, { name: onBehalf })] : []),
            ...(opts.linkUrl || p.hrQueue === true ? [] : [t.pendingNoLink]),
          ],
          cta: opts.linkUrl
            ? { label: t.pendingCta, url: opts.linkUrl }
            : p.hrQueue === true
              ? { label: t.pendingCta, url: new URL("/dashboard/absences", opts.appUrl).toString() }
              : { ...portal, url: new URL("/portal/team", opts.appUrl).toString() },
          note: opts.linkUrl && expires ? interpolate(t.linkExpires, { date: expires }) : undefined,
        };
      }
      if (ctx.kind === "absence_request_decided") {
        const decider = headerSafe(str(p.deciderName), 160) || t.deciderFallback;
        const comment = str(p.decisionComment).slice(0, 500).trim();
        const status = str(p.status);
        const [subject, body] =
          status === "approved"
            ? [t.approvedSubject, t.approvedBody]
            : status === "rejected"
              ? [t.rejectedSubject, t.rejectedBody]
              : [t.cancelledByHrSubject, t.cancelledByHrBody];
        return {
          subject: interpolate(subject, vars),
          greeting: true,
          paragraphs: [
            interpolate(body, { ...vars, decider }),
            ...(comment ? [interpolate(t.comment, { comment })] : []),
          ],
          cta: { ...portal, url: new URL("/portal/requests", opts.appUrl).toString() },
        };
      }
      if (ctx.kind === "absence_notice") {
        return {
          subject: interpolate(t.noticeSubject, vars),
          greeting: true,
          paragraphs: [interpolate(t.noticeBody, vars), ...halfNote],
          cta: { ...portal, url: new URL("/portal/team", opts.appUrl).toString() },
        };
      }
      return {
        subject: interpolate(t.cancelledSubject, vars),
        greeting: true,
        paragraphs: [interpolate(t.cancelledBody, vars)],
        cta: { ...portal, url: new URL("/portal/team", opts.appUrl).toString() },
      };
    }
    case "onboarding_pulse":
    case "onboarding_pulse_reminder": {
      // B20: identified check-in. Never answers; names were cleaned by the database and are
      // escaped by the layout (subjects go through headerSafe).
      if (!opts.linkUrl) throw new RenderError("render_missing_link");
      const t = c.onboardingPulse;
      const p = ctx.params;
      const stageKey = str(p.stage) as keyof typeof t.stages;
      const stage = t.stages[stageKey] ?? t.stages.first_week;
      const about = str(p.audience) !== "new_hire";
      const name = headerSafe(str(p.subjectFirstName), 60) || t.nameFallback;
      const vars = { company, stage, name };
      const pulseExpires = formatDate(str(p.expiresAt) || ctx.link?.expiresAt || null, lang, tz);
      const reminder = ctx.kind === "onboarding_pulse_reminder";
      const r = c.onboardingPulseReminder;
      return {
        subject: interpolate(
          reminder
            ? about
              ? r.subjectAbout
              : r.subjectNewHire
            : about
              ? t.subjectAbout
              : t.subjectNewHire,
          vars,
        ),
        greeting: true,
        paragraphs: [
          ...(reminder ? [r.body] : []),
          interpolate(about ? t.bodyAbout : t.bodyNewHire, vars),
          interpolate(about ? t.noticeAbout : t.noticeNewHire, vars),
        ],
        cta: { label: t.cta, url: opts.linkUrl },
        note: pulseExpires ? interpolate(t.expires, { date: pulseExpires }) : undefined,
      };
    }
    case "onboarding_help_requested": {
      // B20: names only (never answers, reasons or comments).
      const t = c.onboardingHelp;
      const name = headerSafe(
        [str(ctx.params.employeeFirstName), str(ctx.params.employeeLastName)].join(" "),
        160,
      );
      return {
        subject: name ? interpolate(t.subject, { name }) : t.bodyNoName,
        greeting: true,
        paragraphs: [name ? interpolate(t.body, { name }) : t.bodyNoName],
        cta: { label: t.cta, url: new URL("/dashboard/onboarding-health", opts.appUrl).toString() },
        note: interpolate(t.note, { company }),
      };
    }
    case "onboarding_digest": {
      // B20: counts and up to 10 names with the escalation reason in words.
      const t = c.onboardingDigest;
      const counts = obj(ctx.params.counts);
      const num = (v: unknown) => String(Math.max(0, Math.floor(Number(v) || 0)));
      const items = Array.isArray(ctx.params.items)
        ? ctx.params.items.slice(0, 10).flatMap((i) => {
            const o = obj(i);
            const name = headerSafe(str(o.name), 160);
            const reason = t.reasons[str(o.reason) as keyof typeof t.reasons];
            return name && reason ? [`• ${name}: ${reason}`] : [];
          })
        : [];
      return {
        subject: interpolate(t.subject, { company }),
        greeting: true,
        paragraphs: [
          interpolate(t.intro, { company }),
          [
            interpolate(t.countCheckIn, { count: num(counts.checkIn) }),
            interpolate(t.countOverdue, { count: num(counts.overdue) }),
            interpolate(t.countNoBuddy, { count: num(counts.noBuddy) }),
          ].join("\n"),
          ...(items.length ? [[t.itemsTitle, ...items].join("\n")] : []),
        ],
        cta: { label: t.cta, url: new URL("/dashboard/onboarding-health", opts.appUrl).toString() },
        note: t.note,
      };
    }
    case "document_reminder": {
      const document = headerSafe(str(vars.documento ?? ctx.params.documentTitle), 200);
      return {
        subject: interpolate(c.documentReminder.subject, { company }),
        greeting: true,
        paragraphs: [
          document
            ? interpolate(c.documentReminder.body, { document })
            : c.documentReminder.bodyNoTitle,
        ],
        cta: { label: c.documentReminder.cta, url: new URL("/dashboard", opts.appUrl).toString() },
      };
    }
    case "preboarding_submitted": {
      const employee = headerSafe(
        [str(vars.nombre_ingresante ?? vars.empleado), str(vars.apellido_ingresante)].join(" "),
        160,
      );
      return {
        subject: interpolate(c.preboardingSubmitted.subject, { company }),
        greeting: true,
        paragraphs: [
          employee
            ? interpolate(c.preboardingSubmitted.body, { employee })
            : c.preboardingSubmitted.bodyNoName,
        ],
        cta: {
          label: c.preboardingSubmitted.cta,
          url: new URL("/dashboard/onboarding", opts.appUrl).toString(),
        },
      };
    }
    case "security_passkey_added": {
      // B21 T2b: the passkey name is user text; the layout escapes every paragraph.
      const name = headerSafe(str(ctx.params.passkeyName), 120);
      return {
        subject: c.securityPasskeyAdded.subject,
        greeting: true,
        paragraphs: [
          name
            ? interpolate(c.securityPasskeyAdded.body, { name })
            : c.securityPasskeyAdded.bodyNoName,
          c.securityPasskeyAdded.warning,
        ],
        cta: {
          label: c.securityPasskeyAdded.cta,
          url: new URL("/dashboard/account", opts.appUrl).toString(),
        },
      };
    }
    case "lead_notification": {
      const lead = ctx.lead ?? {};
      const extra = (lead.extra && typeof lead.extra === "object" ? lead.extra : {}) as Record<
        string,
        unknown
      >;
      const form =
        str(lead.form) === "demo" ? c.leadNotification.formDemo : c.leadNotification.formContact;
      const f = c.leadNotification.fields;
      const name = [str(lead.first_name ?? lead.firstName), str(lead.last_name ?? lead.lastName)]
        .join(" ")
        .trim();
      const rows: [string, string][] = [
        [f.name, name],
        [f.email, str(lead.email)],
        [f.company, str(lead.company)],
        [f.country, str(lead.country)],
        [f.phone, str(lead.phone)],
        [f.plan, str(lead.plan)],
        [f.employees, str(lead.employees)],
        [f.day, str(extra.day)],
        [f.slot, str(extra.slot)],
        [f.message, str(lead.message)],
      ];
      return {
        subject: interpolate(c.leadNotification.subject, { form }),
        paragraphs: [
          c.leadNotification.body,
          rows
            .filter(([, v]) => v)
            .map(([k, v]) => `${k}: ${v}`)
            .join("\n"),
        ],
      };
    }
    default:
      throw new RenderError("render_unknown_kind");
  }
}

const TEST_PREFIX = { es: "[Prueba] ", en: "[Test] " } as const;

function variablesUsed(text: string): string[] {
  return [...new Set([...text.matchAll(/\{\{\s*([a-z_]+)\s*\}\}/g)].map((m) => m[1]))];
}

function templateParts(
  ctx: RenderContext,
  lang: "es" | "en",
  company: string,
  opts: RenderOptions,
): Parts {
  // B13 part C: a leader alert without a company template uses the built-in suggested message.
  const leader = leaderAlertParts(ctx, lang);
  const template = ctx.template ?? leader?.template ?? null;
  if (!template) throw new RenderError("render_missing_template");
  const vars: Record<string, string> = {};
  for (const [k, v] of Object.entries({ ...ctx.variables, ...leader?.variables })) {
    if (v === null || v === undefined) continue;
    const value = String(v);
    // Link variables only when the server built them for this app (never user-provided URLs).
    if (k.startsWith("enlace_") && !isAppUrl(value, opts.appUrl)) continue;
    vars[k] = value;
  }
  vars.empresa = company;
  const test = ctx.kind === "template_test";
  if (test) {
    // B16: a test send to the editor shows each variable without data as [variable].
    for (const k of variablesUsed(
      `${template.subject} ${template.body} ${Object.values(ctx.blocks).join(" ")}`,
    )) {
      if (!vars[k]) vars[k] = `[${k}]`;
    }
  }
  const subject = (test ? TEST_PREFIX[lang] : "") + fillTemplate(template.subject, vars);
  if (isHtmlBody(template.body)) {
    // B16: company blocks are expanded first (live content); then sanitized again here: the
    // stored HTML may not have gone through the server function.
    const expanded = expandBlocks(template.body, ctx.blocks);
    const html = fillHtmlVariables(sanitizeTemplateHtml(expanded, { email: true }), vars);
    return { subject, paragraphs: [htmlToText(html)], html };
  }
  return { subject, paragraphs: [fillTemplate(template.body, vars)] };
}

type Frame = { c: Catalog; company: string; firstName: string; replyTo: boolean };

function greetingLine({ c, firstName }: Frame): string {
  return firstName ? interpolate(c.layout.greeting, { name: firstName }) : c.layout.greetingNoName;
}

function automatedLine({ c, company, replyTo }: Frame): string {
  return interpolate(replyTo ? c.layout.automated : c.layout.automatedNoReply, { company });
}

function layoutHtml(parts: Parts, frame: Frame, logoUrl: string | null): string {
  const { c, company } = frame;
  const header = logoUrl
    ? `<img src="${escapeHtml(logoUrl)}" alt="${escapeHtml(company)}" style="max-height:48px;max-width:200px">`
    : `<strong style="font-size:18px">${escapeHtml(company)}</strong>`;
  const greeting = parts.greeting
    ? `<p style="margin:0 0 16px">${escapeHtml(greetingLine(frame))}</p>`
    : "";
  const body = parts.html ?? parts.paragraphs.map(textToHtml).join("");
  const cta = parts.cta
    ? `<p style="margin:24px 0"><a href="${escapeHtml(parts.cta.url)}" style="background:#111827;color:#ffffff;padding:12px 20px;border-radius:6px;text-decoration:none;display:inline-block">${escapeHtml(parts.cta.label)}</a></p>` +
      `<p style="margin:0 0 16px;font-size:12px;color:#6b7280">${escapeHtml(c.layout.linkFallback)}<br><span style="word-break:break-all">${escapeHtml(parts.cta.url)}</span></p>`
    : "";
  const note = parts.note
    ? `<p style="margin:0 0 16px;font-size:13px;color:#4b5563">${escapeHtml(parts.note)}</p>`
    : "";
  const footer = `${escapeHtml(interpolate(c.layout.footer, { company }))}<br>${escapeHtml(automatedLine(frame))}`;
  return (
    `<!DOCTYPE html><html><head><meta charset="utf-8"><meta name="viewport" content="width=device-width"></head>` +
    `<body style="margin:0;padding:0;background:#f3f4f6;font-family:Arial,Helvetica,sans-serif;color:#111827">` +
    `<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:#f3f4f6;padding:24px 0"><tr><td align="center">` +
    `<table role="presentation" width="600" cellpadding="0" cellspacing="0" style="max-width:600px;width:100%;background:#ffffff;border-radius:8px">` +
    `<tr><td style="padding:24px 32px;border-bottom:1px solid #e5e7eb">${header}</td></tr>` +
    `<tr><td style="padding:24px 32px;font-size:15px;line-height:1.5">${greeting}${body}${cta}${note}</td></tr>` +
    `<tr><td style="padding:16px 32px;border-top:1px solid #e5e7eb;font-size:12px;color:#6b7280">${footer}</td></tr>` +
    `</table></td></tr></table></body></html>`
  );
}

function layoutText(parts: Parts, frame: Frame): string {
  const lines: string[] = [];
  if (parts.greeting) lines.push(greetingLine(frame), "");
  for (const p of parts.paragraphs) lines.push(p.replace(/\r\n?/g, "\n"), "");
  if (parts.cta) lines.push(`${parts.cta.label}: ${parts.cta.url}`, "");
  if (parts.note) lines.push(parts.note, "");
  lines.push("--", interpolate(frame.c.layout.footer, { company: frame.company }));
  lines.push(automatedLine(frame));
  return lines.join("\n");
}

/** Visible company name (display_name or name), header-safe; "HUMA" when missing. */
export function companyName(ctx: RenderContext): string {
  return headerSafe(ctx.org?.displayName ?? "", 120) || "HUMA";
}

export function renderEmail(ctx: RenderContext, opts: RenderOptions): RenderedEmail {
  const lang = pickLang(ctx);
  const company = companyName(ctx);
  const parts =
    ctx.kind === "template" || ctx.kind === "automation" || ctx.kind === "template_test"
      ? templateParts(ctx, lang, company, opts)
      : systemParts(ctx, lang, company, opts);
  const frame: Frame = {
    c: CATALOGS[lang],
    company,
    firstName: headerSafe(ctx.recipient?.firstName ?? "", 80),
    replyTo: Boolean(ctx.org?.replyTo),
  };
  return {
    subject: headerSafe(parts.subject, 200) || company,
    html: layoutHtml(parts, frame, opts.logoUrl ?? null),
    text: layoutText(parts, frame),
  };
}
