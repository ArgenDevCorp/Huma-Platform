import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";

const SPREADSHEET_ID = "1w2nHnZtR0_nLDETXVmw7TTJDkKml8rOzv1dawAb1kLU";
const INBOX = "opsbyhuma@gmail.com";

const schema = z.object({
  form: z.enum(["Contratar HUMA", "Convertirte en Partner"]),
  firstName: z.string().trim().min(1).max(100),
  lastName: z.string().trim().min(1).max(100),
  email: z.string().trim().email().max(255),
  company: z.string().trim().max(200).default(""),
  country: z.string().trim().max(100).default(""),
  phone: z.string().trim().max(50).default(""),
  plan: z.string().trim().max(100).default(""),
  employees: z.string().trim().max(50).default(""),
  extra: z.record(z.string(), z.string().max(2000)).default({}),
});

const b64 = (s: string) =>
  btoa(Array.from(new TextEncoder().encode(s), (b) => String.fromCharCode(b)).join(""));
// Only printable ASCII goes unencoded; anything else (including \r\n) is RFC 2047-encoded.
const header = (v: string) => (/^[\x20-\x7E]*$/.test(v) ? v : `=?UTF-8?B?${b64(v)}?=`);

async function gw(url: string, key: string, body: unknown) {
  const res = await fetch(url, {
    method: "POST",
    headers: {
      Authorization: `Bearer ${process.env.LOVABLE_API_KEY}`,
      "X-Connection-Api-Key": key,
      "Content-Type": "application/json",
    },
    body: JSON.stringify(body),
  });
  if (!res.ok) {
    const t = await res.text();
    console.error(`Gateway failed [${res.status}]: ${t}`);
    throw new Error(`Gateway failed [${res.status}]`);
  }
}

export const submitContactForm = createServerFn({ method: "POST" })
  .inputValidator((d) => schema.parse(d))
  .handler(async ({ data }) => {
    const mailKey = process.env.GOOGLE_MAIL_API_KEY;
    const sheetKey = process.env.GOOGLE_SHEETS_API_KEY;
    if (!process.env.LOVABLE_API_KEY || !mailKey || !sheetKey)
      throw new Error("Conexión no configurada");

    const extraText = Object.entries(data.extra)
      .map(([k, v]) => `${k}: ${v}`)
      .join(" | ");
    const receivedAt = new Date().toLocaleString("es-AR", {
      timeZone: "America/Argentina/Buenos_Aires",
    });
    const row = [
      receivedAt,
      data.firstName,
      data.lastName,
      data.email,
      data.company,
      data.country,
      data.phone,
      data.plan,
      data.employees,
      extraText,
    ];
    const sheet = data.form === "Contratar HUMA" ? "Contratar HUMA" : "Partners";

    const lines = [
      `Formulario: ${data.form}`,
      `Nombre: ${data.firstName}`,
      `Apellido: ${data.lastName}`,
      `Email empresarial: ${data.email}`,
      `Empresa: ${data.company || "-"}`,
      `País: ${data.country || "-"}`,
      `Teléfono: ${data.phone || "-"}`,
      `Plan seleccionado: ${data.plan || "-"}`,
      `Cantidad de colaboradores: ${data.employees || "-"}`,
      ...Object.entries(data.extra).map(([k, v]) => `${k}: ${v || "-"}`),
      "",
      `Recibido: ${receivedAt}`,
    ];
    const raw = b64(
      [
        `To: ${INBOX}`,
        `Reply-To: ${data.email}`,
        `Subject: ${header(`Nuevo formulario: ${data.form} — ${data.firstName} ${data.lastName}`)}`,
        "MIME-Version: 1.0",
        'Content-Type: text/plain; charset="UTF-8"',
        "",
        lines.join("\r\n"),
      ].join("\r\n"),
    )
      .replace(/\+/g, "-")
      .replace(/\//g, "_")
      .replace(/=+$/, "");

    await Promise.all([
      gw(
        `https://connector-gateway.lovable.dev/google_sheets/v4/spreadsheets/${SPREADSHEET_ID}/values/'${sheet}'!A:J:append?valueInputOption=RAW&insertDataOption=INSERT_ROWS`,
        sheetKey,
        { values: [row] },
      ),
      gw(
        "https://connector-gateway.lovable.dev/google_mail/gmail/v1/users/me/messages/send",
        mailKey,
        { raw },
      ),
    ]);
    return { ok: true };
  });
