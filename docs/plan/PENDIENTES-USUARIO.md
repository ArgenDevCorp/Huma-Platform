# Pendientes del usuario

## B10 A5 — Cadena de suministro

- En GitHub → Settings → Code security del repo: activar **Dependabot alerts** y **Dependabot
  security updates** (gratis). `.github/dependabot.yml` ya configura las actualizaciones
  semanales de `bun` y `github-actions`.
- Opcional: agregar el check "Secret scanning (gitleaks)" a los checks obligatorios de `main`.
- `bun audit` (bun 1.4.5) hoy reporta 79 vulnerabilidades (1 critical: `cross-spawn` vía
  eslint, solo Windows/dev; 40 high, p. ej. `ws` vía miniflare y `zod` < 4.6.6). No se corrió
  `bun audit fix` (cambia el lockfile; se deja para una tarea propia o para los PRs de Dependabot).

## B4 — Mail transaccional

Contrato: [`docs/B4-DESIGN.md`](../B4-DESIGN.md). Mientras no hagas estos pasos, la app usa el
transporte de desarrollo (no sale ningún mail real) y todo lo demás funciona.

1. **Cuenta de Resend** (plan gratis: 3.000/mes, 100/día). Crear la cuenta, agregar el dominio
   **`mail.sekai.com.ar`**, región São Paulo (`sa-east-1`) si la ofrece.
2. **DNS en Cloudflare** (zona `sekai.com.ar`), con los valores **exactos** que muestre Resend
   (no hay valores inventados acá):
   - `TXT` DKIM: nombre tipo `resend._domainkey.mail` → la clave pública que da Resend.
   - `MX` del subdominio de retorno (tipo `send.mail`) → `feedback-smtp.<región>.amazonses.com`,
     prioridad 10 (lo muestra Resend).
   - `TXT` SPF en ese mismo subdominio de retorno → `v=spf1 include:amazonses.com ~all`.
   - `TXT` DMARC: `_dmarc.mail` → `v=DMARC1; p=none; rua=mailto:<tu casilla>; fo=1`. Después de
     dos semanas limpias, pasar a `p=quarantine`.
   - Todos en **DNS only** (nube gris), no proxied. Luego "Verify" en Resend.
3. **API key** en Resend con permiso _Sending access_ limitado a ese dominio, y un **webhook**
   a `https://huma-staging.sekai.com.ar/api/webhooks/email` (y otro para producción) con los
   eventos `email.sent`, `email.delivered`, `email.delivery_delayed`, `email.bounced`,
   `email.complained`, `email.failed`. Copiar su _signing secret_ (`whsec_...`).
4. **Secrets del environment** (nunca por el chat), para `staging` y después `production`:

   ```bash
   gh secret set LINK_SIGNING_SECRET --env staging   # pegar: openssl rand -base64 48
   gh secret set EMAIL_API_KEY --env staging          # re_...
   gh secret set EMAIL_WEBHOOK_SECRET --env staging   # whsec_...
   gh secret set EMAIL_FROM_DOMAIN --env staging      # mail.sekai.com.ar
   gh secret set EMAIL_ALLOWLIST --env staging        # p. ej. *@sekai.com.ar,tu@gmail.com
   gh secret set LEADS_NOTIFY_EMAIL --env staging     # casilla que recibe los leads
   gh secret set TURNSTILE_SECRET_KEY --env staging   # de Cloudflare Turnstile (gratis)
   gh secret set TURNSTILE_SITE_KEY --env staging
   ```

   `LINK_SIGNING_SECRET` tiene que ser distinto en cada ambiente. En producción **no** cargues
   `EMAIL_ALLOWLIST` (fuera de producción, sin allowlist no se manda nada).

5. **Bypass de Access solo para el webhook** (Cloudflare Zero Trust → Access → Applications →
   Add → Self-hosted): dominio `huma-staging.sekai.com.ar`, path `api/webhooks/email`, política
   con acción **Bypass** e include **Everyone**. Repetir para `huma.sekai.com.ar`. Verificar:
   `curl -i -X POST https://huma-staging.sekai.com.ar/api/webhooks/email` tiene que responder
   la app (401/503/404, no la pantalla de Access) y `curl -i https://huma-staging.sekai.com.ar/dashboard`
   tiene que seguir redirigiendo a Access. No abras `/_serverFn/`.
6. **SMTP de Supabase Auth** ("olvidé mi contraseña") en staging y producción: panel de Supabase →
   Authentication → SMTP Settings: host `smtp.resend.com`, puerto 465, usuario `resend`,
   contraseña = una API key de Resend, remitente `no-reply@mail.sekai.com.ar`, nombre "HUMA".
   Subir el rate limit de mails a 30/h o más. _Site URL_ y _Redirect URLs_ por ambiente
   (`https://huma-staging.sekai.com.ar/auth/reset-password`, ídem producción).
7. **Workers Paid** (USD 5/mes, verificar precio): el cron corre cada minuto en staging y en
   producción (2 de los 5 Cron Triggers gratis de la cuenta) y el plan gratis da 10 ms de CPU
   por invocación. Para el piloto alcanza el gratis; si `wrangler tail` muestra `exceededCpu`
   en el cron, hay que pasar a Paid. Decisión tuya.
8. **Verificar el cron en staging** (después del primer merge a `main` con B4):
   `bunx wrangler tail huma-web-staging --format pretty` durante 5 minutos tiene que mostrar 5
   eventos `scheduled` con la línea `cron.tick`. Si no aparece, avisá: hay plan B
   (`docs/B4-DESIGN.md` §7.5).
9. Casillas propias para ventas, soporte y legales (reemplazan `opsbyhuma@gmail.com`, T8):
   mientras no existan, T8 deja los links actuales.

### B4 T3 — Invitaciones y "olvidé mi contraseña"

- **Sin `LINK_SIGNING_SECRET` no se pueden crear invitaciones** (ni copiar/reenviar): desde T3
  el link se deriva con ese secret. Cargalo en staging (paso de arriba) **antes** de mergear B4
  a `main`, o "Enviar invitación" en Administración responde error.
- **Plantillas de Auth en español** (staging y producción; local ya las toma de
  `supabase/config.jsonc`): panel de Supabase → Authentication → Email Templates.
  - _Reset Password_: asunto `Restablecé tu contraseña de HUMA`, cuerpo = contenido de
    `supabase/templates/recovery.html`. Importante: el link usa
    `{{ .RedirectTo }}?token_hash={{ .TokenHash }}&type=recovery` (la app lo verifica en el
    servidor); no lo cambies por `{{ .ConfirmationURL }}`.
  - _Password changed_ (Notifications, activarla): asunto `Tu contraseña de HUMA cambió`, cuerpo
    = `supabase/templates/password_changed_notification.html`.
- **URLs de Auth por ambiente** (Authentication → URL Configuration): _Site URL_
  `https://huma-staging.sekai.com.ar` (producción `https://huma.sekai.com.ar`) y en _Redirect
  URLs_ `https://huma-staging.sekai.com.ar/auth/reset-password` (ídem producción). La app arma
  el redirect con `APP_URL`, que pone el deploy.
- Después del merge: probar "olvidé mi contraseña" de punta a punta en staging con tu cuenta
  (necesita el SMTP del paso 6 y que tu dirección esté en `EMAIL_ALLOWLIST` solo para los mails
  de HUMA; los de Auth no pasan por la allowlist).

## B4 T7 — Formulario de contacto (Turnstile y leads)

Sin estos pasos el formulario de la landing en staging/producción responde "no está disponible"
(`captcha_unavailable`); en local funciona con las claves de prueba oficiales de Turnstile.

1. **Crear el widget de Turnstile** (gratis): Cloudflare → Turnstile → Add widget, modo
   "Managed", hostnames `huma-staging.sekai.com.ar` y `huma.sekai.com.ar` (o un widget por
   ambiente). Cargar `TURNSTILE_SITE_KEY` y `TURNSTILE_SECRET_KEY` como secrets del environment
   (ver el paso 4 de B4). Hacen falta **las dos**: con una sola el formulario sigue rechazando.
2. **`LEADS_NOTIFY_EMAIL`**: la casilla que recibe los avisos. En staging tiene que estar en
   `EMAIL_ALLOWLIST`, si no el aviso queda `suppressed_env`. Sin esta variable los leads se
   guardan igual (tabla `public_leads`), pero no llega ningún aviso.
3. **Que el deploy ponga `APP_ENV`** (T9) en staging y producción: un Worker sin `APP_ENV` se
   considera `local` y aceptaría las claves de prueba de Turnstile (que siempre pasan).
4. **CSP antes de pasar `CSP_ENFORCE` a `true`** (B10): agregar
   `frame-src https://challenges.cloudflare.com` en `src/security-headers.ts`; hoy el iframe de
   Turnstile solo genera reportes (CSP en modo report-only).
5. Los leads viejos de la planilla de Google y la casilla `opsbyhuma@gmail.com` quedan fuera de
   HUMA: el formulario ya no los usa. Podés borrar los secrets `LOVABLE_API_KEY`,
   `GOOGLE_MAIL_API_KEY` y `GOOGLE_SHEETS_API_KEY` de Cloudflare cuando quieras.

### B4 T8: casillas propias de soporte y ventas

La app ya no abre la ventana de redacción de Gmail: "Hablar con ventas", "¿Tenés alguna duda?"
(Administración) y el chat de Humi usan links `mailto:` (el cliente de mail de quien hace clic).
Las direcciones viven en un solo lugar, `src/lib/humi.ts` (`SUPPORT_EMAIL` y `SALES_EMAIL`), y
hoy siguen apuntando a `opsbyhuma@gmail.com` porque las casillas propias todavía no existen.

1. Decidir y crear las casillas (por ejemplo `soporte@sekai.com.ar` y `ventas@sekai.com.ar`, o
   en el dominio de marca si comprás uno). Pueden ser reenvíos gratis con Cloudflare Email
   Routing hacia tu casilla. Tienen que **recibir** mail: no usar el subdominio de envío
   (`mail.sekai.com.ar`), que es solo para `no-reply`.
2. Cuando existan, pedir el cambio de esos dos valores (un commit de dos líneas). La dirección
   de los textos legales (`LEGAL_CONTACT` en `src/components/legal-page.tsx`) se cambia aparte en
   B10 parte D.

### B4 T10 — Prueba de punta a punta en staging (pendiente, bloqueada)

No se pudo correr: necesita B4 mergeado en `main` y desplegado en staging, y los pasos 1–6 de
B4 hechos (cuenta y dominio de Resend verificados, `EMAIL_API_KEY`, `EMAIL_WEBHOOK_SECRET`,
`LINK_SIGNING_SECRET`, `EMAIL_ALLOWLIST`, bypass de Access del webhook y SMTP de Auth). Sin
`EMAIL_API_KEY` el Worker usa el transporte de desarrollo y no sale ningún mail real, así que
la prueba no tendría sentido antes. Cuando esté todo, en
`https://huma-staging.sekai.com.ar`, con una dirección tuya con alias (por ejemplo
`tu+b4@gmail.com`) incluida en `EMAIL_ALLOWLIST`:

1. Administración → invitar a `tu+invite@...` → llega el mail → aceptar la invitación → entra.
   Probar también "Reenviar" y "Copiar link" sobre una invitación pendiente.
2. Pantalla de login → "Olvidé mi contraseña" con esa cuenta → llega el mail (en español) →
   el link abre `/auth/reset-password` y permite cambiarla; llega el aviso de "contraseña
   cambió".
3. Onboarding → generar el link de preboarding de un ingresante de prueba con mail personal
   permitido → "Enviar por mail" → llega y abre el formulario público.
4. Plantillas → mandar una plantilla a un empleado de prueba con mail permitido → llega, y
   figura en el historial de envíos como enviada/entregada.
5. Rebote: crear un empleado de prueba con mail `bounced@resend.dev` y agregar
   `bounced@resend.dev` a `EMAIL_ALLOWLIST` temporalmente → mandarle una plantilla → en el
   historial queda `bounced` (llega el webhook) y un segundo envío a esa dirección queda
   suprimido. Si el webhook no llega: revisar el bypass de Access (paso 5) y el secret.
6. En Gmail, "Mostrar original" de cualquiera de esos mails: SPF, DKIM y DMARC en `PASS`
   (alineados con `mail.sekai.com.ar`).

Al terminar: borrar los empleados/ingresantes de prueba y sacar `bounced@resend.dev` de la
allowlist. Si algún paso falla, anotar el paso y el mensaje: se corrige antes de producción.

## B10 A3 — Límites propios y Turnstile en login, recuperación e invitaciones

Sin claves de Turnstile, staging y producción **no piden captcha** en login, "olvidé mi
contraseña" ni aceptar invitación (se loguea `auth.captcha_unavailable`); siguen aplicando los
contadores estrictos de la base. En local se usan las claves de prueba oficiales (siempre pasan).

1. **Claves de Turnstile:** las mismas del formulario de contacto (sección B4 T7). Agregar en el
   widget los hostnames `huma-staging.sekai.com.ar` y `huma.sekai.com.ar` (y el dominio propio
   cuando exista). Con `TURNSTILE_SITE_KEY` y `TURNSTILE_SECRET_KEY` cargados, el login pide el
   widget desde el tercer intento después de 2 fallos (por mail o por IP, 15 minutos), y
   "olvidé mi contraseña" lo pide siempre.
2. **CSP:** la CSP report-only no permite el iframe de `https://challenges.cloudflare.com`
   (`frame-src`). Antes de pasar la CSP a modo enforcing hay que agregarlo en
   `src/security-headers.ts` (archivo de A2), si no el widget deja de funcionar (contacto y login).
3. **Binding de rate limiting de Cloudflare (opcional, primera barrera):** el código usa un
   binding `AUTH_RATE_LIMITER` si existe; sin él no hace nada. Para activarlo, agregar en
   `wrangler.jsonc` (raíz y `env.staging`) y verificar que el plan lo permite:

   ```jsonc
   "ratelimits": [
     { "name": "AUTH_RATE_LIMITER", "namespace_id": "1001", "simple": { "limit": 20, "period": 60 } }
   ]
   ```

   Verificar después del deploy que Nitro expone el binding en `globalThis.__env__` (si no, el
   binding queda sin efecto pero nada se rompe).

4. **Límites de Supabase Auth:** siguen activos por debajo de los nuestros (panel → Auth → Rate
   Limits). No hace falta cambiarlos.

## B10 A4 — MFA (TOTP) para owners y admins

Queda todo construido y **apagado por defecto**: ninguna empresa exige MFA hasta que un owner
lo active desde **Mi cuenta** (menú superior), y la activación da 7 días de gracia.

1. **Habilitar TOTP en Supabase (staging y después producción):** panel → Authentication →
   Multi-Factor (o "Sign In / Providers" → MFA) → activar **TOTP (App Authenticator)**: enroll y
   verify. La documentación actual dice que TOTP es gratis en todos los planes (lo pago es MFA
   por teléfono): confirmalo en el panel antes de activarlo. En local ya está activo en
   `supabase/config.jsonc` (`auth.mfa.totp`); `config.jsonc` no se sube a los proyectos remotos,
   por eso hay que hacerlo a mano.
2. **Probarlo en staging con tu cuenta de owner antes de exigirlo:** Mi cuenta → Activar →
   escanear el QR → código. Cerrar sesión y volver a entrar: tiene que pedir el código.
3. **Recién después**, en Mi cuenta → "Exigir" (solo aparece habilitado con la sesión verificada
   con MFA). Owners y admins tienen 7 días para activar su factor.
4. **Procedimiento de dispositivo perdido:** está en `docs/RUNBOOKS.md`. Definí quién del equipo
   puede ejecutarlo y por qué canal se piden las verificaciones.
5. **Bug encontrado (no es de esta tarea, bloquea el login en local con la base actual):** desde
   la migración de B4 (`email_member_subscriptions` tiene FK a `memberships` y a
   `organizations`), PostgREST ve dos relaciones entre `memberships` y `organizations` y la
   consulta de `src/server/auth/session.ts` (`organizations(name, slug, timezone)`) falla con
   "Could not embed because more than one relationship was found": el login responde "Tu cuenta
   no tiene acceso a ninguna empresa activa". Arreglo de una línea en `session.ts`:
   `organizations!memberships_organization_id_fkey(name, slug, timezone)`. Revisar si staging ya
   está afectado.
