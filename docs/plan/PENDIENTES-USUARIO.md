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

## B10 B1 — Clave maestra del cifrado de datos sensibles

Decisión tomada con la recomendación del plan: la clave maestra es un **secret del Worker**
(sin costo). Contrato completo en `docs/B10-ENCRYPTION.md`. No se generó ninguna clave real.
Mientras falte, el deploy y la app funcionan; solo fallan (con aviso) leer o escribir datos
sensibles (documento, CUIL, CBU, alias, contactos de emergencia).

1. **Generar una clave distinta por ambiente** (staging y producción), en tu máquina:
   `openssl rand -base64 32`. Elegí también un id corto por clave (p. ej. `k2026a`).
2. **Guardar una copia fuera de Cloudflare** (tu gestor de contraseñas) **antes** de cargar
   datos reales: si se pierde la de producción, los datos sensibles son irrecuperables.
3. **Cargarla directo en el Worker** (no hace falta pasarla por GitHub; los secrets del Worker
   sobreviven a los deploys):

   ```bash
   bunx wrangler secret put DATA_MASTER_KEY --name huma-web-staging      # pegar la clave
   bunx wrangler secret put DATA_MASTER_KEY_ID --name huma-web-staging   # p. ej. k2026a
   # producción, con otra clave, antes del primer cliente:
   bunx wrangler secret put DATA_MASTER_KEY --name huma-web
   bunx wrangler secret put DATA_MASTER_KEY_ID --name huma-web
   ```

   Si preferís que viaje por GitHub como los demás secrets, la tarea B2 tiene que sumarla a
   `deploy.yml` (solo si existe); avisá al coordinador.

4. **Cuándo:** después de que B2 esté en `main` y antes de correr la migración de datos de B3 en
   staging. Verificación: `/api/health` (o el chequeo que deje B2) informa `encryption: ok`.
5. **Rotación anual** (o ya, si sospechás filtración): procedimiento en
   `docs/B10-ENCRYPTION.md`, sección 4.3 (no toca los datos).
6. **Texto legal:** borrar una empresa no destruye de inmediato sus datos en los backups (vencen
   según el plan de Supabase). Revisarlo con tu abogado al corregir los textos (parte D).

### B10 B2 (implementación del cifrado): qué quedó y qué te toca

- El código ya lee `DATA_MASTER_KEY` / `DATA_MASTER_KEY_ID` (y `_PREVIOUS` / `_PREVIOUS_ID`
  solo durante una rotación) como **secrets del Worker**. `deploy.yml` **no** se tocó: los
  cargás vos con `wrangler secret put` como dice el punto 3 de arriba, y el deploy no falla si
  faltan.
- Sin la clave, `GET /api/health` responde igual `200` y agrega `"encryption": "missing"`; con
  la clave bien cargada, `"encryption": "ok"`. Es el chequeo para después de cargarla.
- Sin la clave: la ficha abre sin la sección sensible (con un aviso), contratar sin datos
  sensibles funciona, contratar/editar con datos sensibles da "datos sensibles no
  disponibles", los borradores se guardan sin documento/CUIL/contactos y los links de
  preboarding salen **sin** pedir datos sensibles.
- La clave debe ser exactamente `openssl rand -base64 32` (32 bytes); otro valor (una frase,
  una clave más corta) se ignora como si faltara.
- Para desarrollar en local: `export DATA_MASTER_KEY=$(openssl rand -base64 32)` en tu shell
  (nunca la de staging o producción).
- `DATA_MASTER_KEY_ID`: solo minúsculas, dígitos y guiones, hasta 32 caracteres (p. ej.
  `k2026a`). Un id con mayúsculas u otros caracteres hace que la clave cuente como faltante
  (`"encryption": "missing"`).

## B10 B3 — Migrar los datos sensibles existentes a cifrado

Lo que hizo el agente: el script `admin:encrypt-sensitive` (más `admin:rotate-org-key` y
`admin:rewrap-org-keys`), las RPCs de servicio que usan (migración
`20261214100000_encryption_maintenance.sql`, se aplica sola con el deploy y no rompe nada sin
clave) y la **fase 2** preparada pero **no aplicada**: `supabase/pending/encryption_phase2.sql`.
Se probó en un stack local privado; **no** se corrió nada contra staging ni producción.

Pasos tuyos, en este orden, para **cada** ambiente (staging primero, después producción):

1. **Clave maestra cargada** (sección B10 B1 de arriba): `openssl rand -base64 32`, copia en tu
   gestor de contraseñas, `bunx wrangler secret put DATA_MASTER_KEY --env staging` (sin `--env`
   para producción) y `DATA_MASTER_KEY_ID` (por ejemplo `k2026a`). `GET /api/health` tiene que
   decir `"encryption": "ok"`. El deploy **no** falla si falta: solo fallan (cerradas) las
   operaciones con datos sensibles.
2. **Archivo de credenciales fuera del repo** (nunca el `.dev.vars`), por ejemplo
   `~/huma-staging.env`, con `SUPABASE_URL`, `SUPABASE_SECRET_KEY`, y **la misma**
   `DATA_MASTER_KEY` / `DATA_MASTER_KEY_ID` que cargaste en el Worker de ese ambiente (si usás
   otra, los datos quedan cifrados con claves que el Worker no puede abrir).
3. **Ensayo:** `bun run admin:encrypt-sensitive -- --remote --env-file ~/huma-staging.env --dry-run`.
   Muestra por empresa cuántas filas y borradores cifraría, y termina con la consulta de
   control. Imprime solo ids y nombres de columna, nunca valores.
4. **Si lista "same document in employees …"**: dos personas de la misma empresa tienen el mismo
   documento normalizado (por ejemplo `12.345.678` y `12345678`). Corregí uno a mano en la app
   (o borralo si es dato de prueba) y repetí el ensayo. Si lista valores "left as is" (contactos
   de emergencia ilegibles, un campo con solo espacios), corregilos o vacialos en la app.
5. **Correrlo de verdad:** el mismo comando sin `--dry-run`. Es idempotente: se puede cortar y
   relanzar. Tiene que terminar con `control: 0 rows/drafts with plaintext sensitive values` y
   código de salida 0.
   - Alternativa permitida por el contrato (§7): si en staging no hay datos sensibles que valga
     la pena conservar, en vez del script podés vaciar esos campos a mano; el resultado de la
     consulta de control tiene que ser 0 igual.
6. **Fase 2 (cuando los dos ambientes dieron 0):** pedile al coordinador que mueva
   `supabase/pending/encryption_phase2.sql` a `supabase/migrations/<fecha>_encryption_phase2.sql`
   y borre la rama de "texto plano heredado" del Worker. La migración tiene una guarda: si
   queda algún valor en claro, falla con un mensaje claro (y con ella el deploy), así que nunca
   la promuevas antes del paso 5 en producción.

Mantenimiento (no hace falta ahora):

- **Rotar la clave maestra (anual):** cargar la vieja como `DATA_MASTER_KEY_PREVIOUS` /
  `DATA_MASTER_KEY_PREVIOUS_ID`, la nueva como `DATA_MASTER_KEY` / `_ID` (en el Worker y en el
  archivo de credenciales) y correr `bun run admin:rewrap-org-keys -- --remote --env-file …`.
  Cuando el control da 0, borrar los secrets `_PREVIOUS`.
- **Rotar la clave de una empresa** (si sospechás filtración):
  `bun run admin:rotate-org-key -- --org <id> [--purpose index] --remote --env-file …`. Espera
  unos 6 minutos (caché de claves de los Workers) antes de borrar la versión vieja; si lo
  cortás, relanzarlo continúa donde quedó.

## B10 B4 — Exportar y borrar una empresa (fin de contrato)

Lo que hizo el agente: `bun run admin:export-org` y `bun run admin:delete-org`, la migración
`20261216000000_org_deletion.sql` (funciones solo para la clave secreta; se aplica sola con el
deploy y no cambia nada de lo que ve la app) y sus tests (pgTAP `28_org_deletion` y vitest
`scripts/org-lifecycle.test.ts`). Se probó de punta a punta en un stack local privado. **No** se
corrió nada contra staging ni producción (el ensayo en staging queda para vos, abajo).

**Clave maestra:** la exportación descifra los datos sensibles con la `DATA_MASTER_KEY` del
mismo ambiente (la de la sección B10 B1; los scripts no la leen de Cloudflare, se la pasás vos).
Sin la clave, o con la de otro ambiente, el script **se niega** si la empresa tiene datos
cifrados; con `--without-sensitive` exporta sin esas columnas y lo deja escrito en
`manifest.json`. Borrar **no** necesita la clave. El deploy no depende de nada de esto.

Cómo correrlo contra un ambiente remoto (credenciales en un archivo **fuera del repo**, nunca
en `.dev.vars`; agregá ahí `DATA_MASTER_KEY` y `DATA_MASTER_KEY_ID` de ese ambiente):

```bash
# 1) Exportar (solo lee). El ZIP tiene datos personales en claro: va fuera del repo,
#    se entrega por un canal seguro y después se borra tu copia.
bun run admin:export-org -- --org <uuid> --out ~/exports/acme.zip --remote --env-file ~/huma-prod.env

# 2) Ver qué se va a borrar (filas por tabla, objetos de Storage, usuarios sin otra empresa)
bun run admin:delete-org -- --org <uuid> --dry-run --remote --env-file ~/huma-prod.env

# 3) Borrar (doble confirmación: slug y nombre exactos de la empresa)
bun run admin:delete-org -- --org <uuid> --confirm-slug acme --confirm-name "Acme SA" \
  --operator <tu-alias> --reason contract_end [--delete-orphan-users] --remote --env-file ~/huma-prod.env
```

- El borrado saca los archivos de los buckets `org-files` y `org-branding`, todas las filas de
  la empresa (incluido su `audit_log`) y deja un **registro del borrado** fuera de la empresa: una
  fila de `audit_log` con `organization_id` nulo, `action = 'organization.deleted'`, el id, el
  alias del operador, el motivo y los conteos (sin nombres ni mails).
- `--delete-orphan-users` borra las cuentas que solo pertenecían a esa empresa; las que tienen
  otra empresa quedan. Sin el flag no se borra ninguna cuenta.
- Si se corta a mitad de camino, se vuelve a correr el mismo comando y termina.
- `--operator`: un alias corto (letras, dígitos, `.`, `_`, `-`), **no** un mail.

Pasos tuyos:

1. **Ensayo en staging** (el plan lo pide; el agente no toca staging): crear una empresa de
   prueba (`admin:bootstrap --remote` + `admin:seed-demo --remote`), exportarla, abrir el ZIP
   (CSV + archivos + `manifest.json`), borrarla con `--dry-run` y después de verdad, y volver a
   correr el borrado (tiene que decir "already deleted"). Después de cargar la clave de staging
   (B10 B1), repetir con algún dato sensible para ver que sale descifrado.
2. **Texto legal (con tu abogado, parte D):** el borrado es inmediato en la base y en Storage,
   pero los backups de Supabase (y la copia a R2 de C4, si se hace) conservan los datos hasta que
   vencen. Con la clave maestra se pueden descifrar, así que **no** es "borrado criptográfico":
   el plazo prometido ("90 días") tiene que ser mayor que la retención de los backups.
3. **Procedimiento interno:** quién pide la baja, plazo para exportar, a quién se entrega el ZIP
   y cómo; queda para `docs/RUNBOOKS.md` (C5).
