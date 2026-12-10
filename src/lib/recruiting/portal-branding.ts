/**
 * Per-company branding of the public portal (P1.3), typical response time (P1.7) and the company
 * contact (P1.9). Plain values only: no HTML, no CSS. The limits mirror the checks of migration
 * 20270129000000_careers_p1_portal.sql; the database has the last word on everything except the
 * contrast, which is decided here (on save and again on every public read).
 */

export const WELCOME_MAX = 140;
export const ABOUT_MAX = 1500;
export const PORTAL_URL_MAX = 500;
export const RESPONSE_DAYS_MAX = 90;

/** WCAG 2.x AA for normal text. */
export const AA_CONTRAST = 4.5;

/**
 * Surfaces the accent meets in the light theme: white text on an accent button, and accent text
 * on the cream page, on white cards and on a 10 % accent tint (the "Nuevo" badge). A hovered
 * button is the accent at 90 % (`hover:bg-primary/90`) over the card or the page, with white text.
 * The accent is never applied in the dark theme.
 */
const LIGHT_SURFACES = ["#ffffff", "#fffbf5"] as const;
const TINT = 0.1;
const HOVER = 0.9;

/** `color` at `alpha` over `backdrop`, rounded to whole channels like the browser paints it. */
function over(
  color: [number, number, number],
  alpha: number,
  backdrop: [number, number, number],
): [number, number, number] {
  return color.map((value, at) => Math.round(value * alpha + backdrop[at] * (1 - alpha))) as [
    number,
    number,
    number,
  ];
}

const HEX = /^#[0-9a-f]{6}$/;

export function normalizeHex(raw: string | null | undefined): string | null {
  const value = raw?.trim().toLowerCase() ?? "";
  if (/^#[0-9a-f]{3}$/.test(value))
    return `#${[...value.slice(1)].map((char) => char + char).join("")}`;
  return HEX.test(value) ? value : null;
}

function channels(hex: string): [number, number, number] {
  return [1, 3, 5].map((at) => parseInt(hex.slice(at, at + 2), 16)) as [number, number, number];
}

function luminance([r, g, b]: [number, number, number]): number {
  const linear = (value: number) => {
    const c = value / 255;
    return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
  };
  return 0.2126 * linear(r) + 0.7152 * linear(g) + 0.0722 * linear(b);
}

function ratio(first: [number, number, number], second: [number, number, number]): number {
  const [light, dark] = [luminance(first), luminance(second)].sort((a, b) => b - a);
  return (light + 0.05) / (dark + 0.05);
}

/** Contrast ratio between two hex colours (1 to 21). */
export function contrastRatio(first: string, second: string): number {
  return ratio(channels(first), channels(second));
}

/** The lowest contrast of the accent over every surface it is used on (see LIGHT_SURFACES). */
export function accentContrast(accent: string): number {
  const color = channels(accent);
  const white = channels("#ffffff");
  const tint = over(color, TINT, white);
  return Math.min(
    ...LIGHT_SURFACES.map((surface) => ratio(color, channels(surface))),
    ratio(color, tint),
    ...LIGHT_SURFACES.map((surface) => ratio(over(color, HOVER, channels(surface)), white)),
  );
}

/** Whether a colour may be used as the portal accent (valid hex and AA on every surface). */
export function accentPassesAA(raw: string | null | undefined): boolean {
  const hex = normalizeHex(raw);
  return hex !== null && accentContrast(hex) >= AA_CONTRAST;
}

/** The accent to apply on the public pages, or null for the HUMA primary. */
export function usableAccent(raw: string | null | undefined): string | null {
  const hex = normalizeHex(raw);
  return hex && accentContrast(hex) >= AA_CONTRAST ? hex : null;
}

const WEBSITE = /^https:\/\/[a-zA-Z0-9.-]+\.[a-zA-Z]{2,}(:[0-9]{1,5})?([/?#][^\s<>"]*)?$/;
const LINKEDIN = /^https:\/\/([a-z]{2,3}\.)?linkedin\.com\/[^\s<>"]*$/;

/** https only, a real host, never opened or previewed. */
export function isValidWebsite(raw: string): boolean {
  return raw.length <= PORTAL_URL_MAX && WEBSITE.test(raw);
}
export function isValidLinkedin(raw: string): boolean {
  return raw.length <= PORTAL_URL_MAX && LINKEDIN.test(raw);
}

/** A public link read from the database, or null when it does not pass the same checks. */
export function safeLink(raw: unknown, kind: "website" | "linkedin"): string | null {
  if (typeof raw !== "string") return null;
  return (kind === "website" ? isValidWebsite(raw) : isValidLinkedin(raw)) ? raw : null;
}

/** "unos 14 días" / "unas 2 semanas": whole weeks are said as weeks. */
export function responseTimeParts(days: number): { unit: "days" | "weeks"; count: number } {
  return days % 7 === 0 ? { unit: "weeks", count: days / 7 } : { unit: "days", count: days };
}

export type PortalBranding = {
  coverUrl: string | null;
  /** Hex accent that passed AA, or null (the HUMA primary). */
  accent: string | null;
  welcome: string | null;
  about: string | null;
  websiteUrl: string | null;
  linkedinUrl: string | null;
  responseDays: number | null;
  /** The company's reply-to address, for the candidate help. */
  contactEmail: string | null;
};

export const EMPTY_BRANDING: PortalBranding = {
  coverUrl: null,
  accent: null,
  welcome: null,
  about: null,
  websiteUrl: null,
  linkedinUrl: null,
  responseDays: null,
  contactEmail: null,
};

/** Style for the public shell: the accent as a custom property, read by `.careers-accent`. */
export function accentStyle(accent: string | null): Record<string, string> | undefined {
  return accent ? { "--careers-accent": accent } : undefined;
}
