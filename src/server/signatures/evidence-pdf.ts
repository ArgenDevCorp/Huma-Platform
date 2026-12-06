/**
 * "Constancia de conformidad" PDF (docs/B6-DESIGN.md §5). Pure: the input is only what
 * `signature_evidence_context` returns (never anything from the browser) plus the labels of
 * the organization's locale. pdf-lib with the standard Helvetica / Courier fonts (WinAnsi):
 * every string is normalized first (control characters → space, characters outside WinAnsi →
 * "?"), so a hostile name or user agent can neither break the layout nor the encoder. No
 * JavaScript, no forms. pdf-lib is imported lazily to keep it out of the rest of the bundle.
 */
import { z } from "zod";
import enPublic from "@/locales/en/signaturePublic";
import esPublic from "@/locales/es/signaturePublic";
import { shaLines, withoutTrailingPeriod } from "@/lib/signatures/status";

const text = z
  .string()
  .nullish()
  .transform((v) => v ?? "");

export const evidenceContextSchema = z.object({
  status: z.literal("ok"),
  recipientId: z.string().uuid(),
  organizationId: z.string().uuid(),
  employeeId: z.string().uuid(),
  evidenceFileId: z.string().uuid().nullish(),
  org: z.object({
    name: text,
    displayName: text,
    legalName: text,
    taxId: text,
    timezone: text,
    locale: text,
  }),
  document: z.object({
    name: text,
    /** B15: `payslip` for payslip batches (signature_evidence_context). */
    kind: z.enum(["payslip", "document"]).nullish(),
    category: text,
    sizeBytes: z.number().nullish(),
    sentAt: text,
    sha256: z.string().regex(/^[0-9a-f]{64}$/),
  }),
  signer: z.object({
    signedName: text,
    registeredName: text,
    fileNumber: z.union([z.number(), z.string()]).nullish(),
    email: text,
  }),
  signature: z.object({ signedAt: z.string(), ip: text, userAgent: text }),
  consent: z.object({ text: z.string(), version: text, locale: text, textSha256: text }),
  events: z.array(z.object({ type: z.string(), occurredAt: z.string(), ip: text })).max(500),
});

export type EvidenceContext = z.infer<typeof evidenceContextSchema>;
export type EvidenceLabels = (typeof esPublic)["evidence"];

export function evidenceLabels(locale: string | null | undefined): {
  lang: "es" | "en";
  t: EvidenceLabels;
} {
  const lang = (locale ?? "").toLowerCase().startsWith("en") ? "en" : "es";
  return { lang, t: (lang === "en" ? enPublic : esPublic).evidence };
}

// Windows-1252 characters outside Latin-1 that the standard fonts can encode.
const CP1252_EXTRA = new Set("€‚ƒ„…†‡ˆ‰Š‹ŒŽ‘’“”•–—˜™š›œžŸ");

/** Control characters → space; anything the WinAnsi fonts cannot encode → "?". */
export function winAnsiSafe(value: string): string {
  let out = "";
  for (const ch of value.normalize("NFC")) {
    const cp = ch.codePointAt(0) ?? 0;
    if (cp < 0x20 || (cp >= 0x7f && cp < 0xa0)) out += " ";
    else if (cp <= 0xff || CP1252_EXTRA.has(ch)) out += ch;
    else out += "?";
  }
  return out;
}

function fmt(template: string, vars: Record<string, string>): string {
  return template.replace(/\{(\w+)\}/g, (_, k: string) => vars[k] ?? "");
}

function formatLocal(iso: string, lang: "es" | "en", timeZone: string): string {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return iso;
  try {
    return new Intl.DateTimeFormat(lang === "en" ? "en-US" : "es-AR", {
      dateStyle: "long",
      timeStyle: "medium",
      timeZone: timeZone || "America/Argentina/Buenos_Aires",
    }).format(date);
  } catch {
    return date.toISOString();
  }
}

function utc(iso: string): string {
  const date = new Date(iso);
  return Number.isNaN(date.getTime())
    ? iso
    : date
        .toISOString()
        .replace("T", " ")
        .replace(/\.\d+Z$/, " UTC");
}

function size(bytes: number | null | undefined): string {
  if (bytes == null) return "-";
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / 1024 / 1024).toFixed(2)} MB`;
}

type Font = { widthOfTextAtSize(text: string, size: number): number };

/** Greedy word wrap; words longer than the line (hashes, user agents) are cut by width. */
export function wrapText(value: string, font: Font, fontSize: number, maxWidth: number): string[] {
  const lines: string[] = [];
  for (const paragraph of value.split("\n")) {
    let line = "";
    for (const word of paragraph.split(/ +/)) {
      const candidate = line ? `${line} ${word}` : word;
      if (font.widthOfTextAtSize(candidate, fontSize) <= maxWidth) {
        line = candidate;
        continue;
      }
      if (line) lines.push(line);
      let rest = word;
      while (font.widthOfTextAtSize(rest, fontSize) > maxWidth && rest.length > 1) {
        let cut = rest.length - 1;
        while (cut > 1 && font.widthOfTextAtSize(rest.slice(0, cut), fontSize) > maxWidth) cut--;
        lines.push(rest.slice(0, cut));
        rest = rest.slice(cut);
      }
      line = rest;
    }
    lines.push(line);
  }
  return lines;
}

export async function buildEvidencePdf(
  ctx: EvidenceContext,
  options: { generatedAt?: Date } = {},
): Promise<Uint8Array> {
  const { PDFDocument, StandardFonts, rgb } = await import("pdf-lib");
  const { lang, t } = evidenceLabels(ctx.org.locale);
  const tz = ctx.org.timezone || "America/Argentina/Buenos_Aires";
  const signedAt = new Date(ctx.signature.signedAt);
  const generatedAt = options.generatedAt ?? new Date();

  const pdf = await PDFDocument.create();
  const regular = await pdf.embedFont(StandardFonts.Helvetica);
  const bold = await pdf.embedFont(StandardFonts.HelveticaBold);
  const mono = await pdf.embedFont(StandardFonts.Courier);
  const payslip = ctx.document.kind === "payslip";
  const heading = payslip ? t.payslipTitle : t.title;
  const title = winAnsiSafe(`${heading} – ${ctx.document.name}`).slice(0, 250);
  pdf.setTitle(title);
  pdf.setProducer("HUMA");
  pdf.setCreator("HUMA");
  pdf.setLanguage(lang === "en" ? "en" : "es-AR");
  if (!Number.isNaN(signedAt.getTime())) {
    pdf.setCreationDate(signedAt);
    pdf.setModificationDate(signedAt);
  }

  const A4: [number, number] = [595.28, 841.89];
  const margin = 50;
  const width = A4[0] - margin * 2;
  let page = pdf.addPage(A4);
  let y = A4[1] - margin;
  const gray = rgb(0.35, 0.35, 0.35);

  const ensure = (needed: number) => {
    if (y - needed < margin) {
      page = pdf.addPage(A4);
      y = A4[1] - margin;
    }
  };
  const write = (
    value: string,
    opts: {
      font?: typeof regular;
      size?: number;
      color?: ReturnType<typeof rgb>;
      indent?: number;
    } = {},
  ) => {
    const font = opts.font ?? regular;
    const fontSize = opts.size ?? 10;
    const indent = opts.indent ?? 0;
    for (const line of wrapText(winAnsiSafe(value), font, fontSize, width - indent)) {
      ensure(fontSize + 4);
      page.drawText(line, {
        x: margin + indent,
        y: y - fontSize,
        size: fontSize,
        font,
        color: opts.color,
      });
      y -= fontSize + 4;
    }
  };
  const section = (label: string) => {
    y -= 8;
    ensure(30);
    write(label, { font: bold, size: 12 });
    page.drawLine({
      start: { x: margin, y: y + 1 },
      end: { x: margin + width, y: y + 1 },
      thickness: 0.5,
      color: gray,
    });
    y -= 4;
  };
  const field = (label: string, value: string, font = regular) => {
    write(`${label}:`, { font: bold, size: 9, color: gray });
    write(value || "-", { font, size: 10, indent: 10 });
  };

  write(heading, { font: bold, size: 16 });
  write(ctx.org.displayName || ctx.org.name, { font: bold, size: 12 });
  const legal = [ctx.org.legalName, ctx.org.taxId].filter(Boolean).join(" · ");
  if (legal) write(legal, { size: 9, color: gray });

  section(payslip ? t.payslipSection : t.documentSection);
  field(t.documentName, ctx.document.name);
  field(t.category, ctx.document.category);
  field(t.size, size(ctx.document.sizeBytes));
  field(t.sentAt, ctx.document.sentAt ? formatLocal(ctx.document.sentAt, lang, tz) : "-");
  write(`${t.sha}:`, { font: bold, size: 9, color: gray });
  for (const line of shaLines(ctx.document.sha256))
    write(line, { font: mono, size: 10, indent: 10 });

  section(t.signerSection);
  field(t.signedName, ctx.signer.signedName);
  field(t.registeredName, ctx.signer.registeredName);
  field(t.fileNumber, ctx.signer.fileNumber == null ? "-" : String(ctx.signer.fileNumber));
  field(t.email, ctx.signer.email);

  section(t.signatureSection);
  field(fmt(t.signedAtLocal, { tz }), formatLocal(ctx.signature.signedAt, lang, tz));
  field(t.signedAtUtc, utc(ctx.signature.signedAt));
  field(t.ip, ctx.signature.ip);
  field(t.userAgent, ctx.signature.userAgent);

  section(t.consentSection);
  write(ctx.consent.text, { size: 10 });
  write(fmt(t.consentVersion, { version: ctx.consent.version, locale: ctx.consent.locale }), {
    size: 9,
    color: gray,
  });
  write(`${t.consentSha}:`, { font: bold, size: 9, color: gray });
  if (/^[0-9a-f]{64}$/.test(ctx.consent.textSha256)) {
    for (const line of shaLines(ctx.consent.textSha256))
      write(line, { font: mono, size: 10, indent: 10 });
  }

  section(t.eventsSection);
  const events = t.events as Record<string, string>;
  for (const ev of ctx.events) {
    write(
      `${utc(ev.occurredAt)}  ·  ${events[ev.type] ?? ev.type}${ev.ip ? `  ·  ${ev.ip}` : ""}`,
      {
        size: 9,
      },
    );
  }

  y -= 12;
  write(
    fmt(t.footer, {
      date: withoutTrailingPeriod(formatLocal(generatedAt.toISOString(), lang, tz)),
      recipient: ctx.recipientId,
    }),
    { size: 8, color: gray },
  );
  write(t.note, { size: 8, color: gray });

  return pdf.save({ useObjectStreams: false });
}
