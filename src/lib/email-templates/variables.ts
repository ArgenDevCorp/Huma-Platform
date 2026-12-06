/**
 * Template variables (B4 decision 11). Pure: used by the templates screen, the send dialog
 * and their tests.
 *
 * The queue renders a template on the server (`email_render_context` + `renderEmail`), and
 * the server only knows the variables in `SERVER_VARIABLES` (the recipient's data and the
 * company name). The rest (`{{fecha}}`, `{{hora}}`, links, …) render empty when queued, so a
 * template that uses them cannot be sent by the queue: the dialog offers "Copy" with those
 * values filled by hand instead.
 */

/** Variables shown to the user (the 13 of the pre-B4 screen, same order). */
export const TEMPLATE_VARIABLES = [
  "nombre",
  "apellido",
  "empresa",
  "puesto",
  "area",
  "fecha",
  "hora",
  "ubicacion",
  "nombre_evento",
  "enlace_encuesta",
  "enlace_evento",
  "logo_empresa",
  "firma_rrhh",
  // B16: company data (email_template_render_extras).
  "razon_social",
  "cuit_empresa",
] as const;

/** Filled by `email_render_context` for an employee recipient (members: name only). */
export const SERVER_VARIABLES = [
  "nombre",
  "apellido",
  "empresa",
  "puesto",
  "area",
  "ubicacion",
  "fecha_ingreso",
  "razon_social",
  "cuit_empresa",
] as const;

const SERVER_SET = new Set<string>(SERVER_VARIABLES);

const VAR_RE = /\{\{\s*([a-z_]+)\s*\}\}/g;

/** Variable names used in a text, in order of first appearance. */
export function usedVariables(...texts: string[]): string[] {
  const seen = new Set<string>();
  for (const text of texts) for (const m of text.matchAll(VAR_RE)) seen.add(m[1]);
  return [...seen];
}

/** Variables the queue cannot fill: a template that uses any of them is not sent by mail. */
export function unsendableVariables(subject: string, body: string): string[] {
  return usedVariables(subject, body).filter((v) => !SERVER_SET.has(v));
}

/** Replaces `{{var}}` with `values[var]`; missing values keep the placeholder visible. */
export function fillVariables(text: string, values: Record<string, string>): string {
  return text.replace(VAR_RE, (all, k: string) => values[k] || all);
}
