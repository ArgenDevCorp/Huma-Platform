# Pendientes del usuario

Actualizado el 2026-12-11 sobre `origin/develop` y `origin/main` (último merge a `main`: #136).
Staging está en `dev.humateams.com` y producción en `humateams.com`; las secciones de más abajo
se escribieron cuando el dominio era `sekai.com.ar` y ya se pasaron al dominio actual.

Cómo leer los estados:

- **Hecho:** se ve en el código, en la configuración del repo o en un PR mergeado.
- **Verificar:** depende de un panel o de un secret que el código no deja ver (Cloudflare,
  Supabase, Resend, GitHub). Si ya lo hiciste, tachalo; si no, es un pendiente.
- Sin marca: pendiente.

## Resumen por prioridad (leer primero)

Las secciones de más abajo tienen el detalle paso a paso de cada bloque. Este resumen las
ordena por urgencia. Nada de esto lo puede hacer un agente: necesita cuentas, pagos, DNS,
secrets o firma legal.

**P0: secrets del Worker (staging ya recibe cada merge a `main`; producción es manual)**

1. **Ojo: `deploy.yml` hoy solo sube al Worker los tres secrets de Supabase** (`SUPABASE_URL`,
   `SUPABASE_PUBLISHABLE_KEY`, `SUPABASE_SECRET_KEY`). Sigue siendo así. Los demás
   (`LINK_SIGNING_SECRET`, `APP_ENV`, `APP_URL`, `EMAIL_*`, `TURNSTILE_*`, `DATA_MASTER_KEY*`,
   `AV_*`, backups) no los carga nadie: o los ponés directo en el Worker con
   `bunx wrangler secret put <NOMBRE> --name huma-web-staging` (sobreviven a los deploys; el
   `wrangler.jsonc` tiene `keep_vars`), o se pide una tarea para que `deploy.yml` los sincronice
   desde el environment de GitHub (los `gh secret set ... --env staging` de la sección B4 solo
   sirven si se hace eso).
2. En el Worker de staging, **verificar** que estén cargados: `LINK_SIGNING_SECRET`
   (`openssl rand -base64 48`, distinto por ambiente; sin él no se pueden crear invitaciones ni
   lanzar encuestas ni firmar), `APP_ENV=staging` (sin él el Worker se trata como `local` y
   aceptaría las claves de prueba de Turnstile) y `APP_URL=https://dev.humateams.com`. Para
   producción, lo mismo con `APP_ENV=production` (valor aceptado por `parseAppEnv`) y `APP_URL=https://humateams.com`.
3. ~~Revisar el PR de integración `develop` → `main` y mergearlo~~ **Hecho:** los PRs de
   integración se mergean uno por bloque (el último, #136) y cada merge despliega staging y
   aplica las migraciones con `supabase db push`. Queda el smoke test en staging de los
   bloques nuevos (B14 a B22 y B12): **verificar** cuáles ya probaste.

**P1: para que staging funcione completo (mail, captcha, cifrado)**

4. Clave maestra de cifrado por ambiente (`DATA_MASTER_KEY` / `DATA_MASTER_KEY_ID` con
   `wrangler secret put`), con copia en tu gestor de contraseñas. Después, migrar los datos
   existentes con `admin:encrypt-sensitive` (secciones B10 B1, B2 y B3). **Verificar:**
   `GET https://dev.humateams.com/api/health` tiene que decir `"encryption": "ok"`.
5. Resend: cuenta gratis, dominio de envío (en las secciones de abajo figura
   `mail.humateams.com`; **verificar** cuál dominio quedó), DNS en Cloudflare, API key, webhook,
   secrets `EMAIL_*`, bypass de Access para `/api/webhooks/email` y SMTP de Supabase Auth
   (sección B4, pasos 1 a 6). Plantillas de Auth en español y URLs de redirect (B4 T3).
   **Verificar** todo el bloque: el código no deja ver si ya está.
6. Turnstile (gratis): widget y `TURNSTILE_SITE_KEY` / `TURNSTILE_SECRET_KEY` (B4 T7, B10 A3).
   Sin ellas el formulario de contacto responde "no disponible", el login no pide captcha y,
   nuevo, **la postulación pública del portal de empleos de Selección da 404**. **Verificar.**
7. Verificar el cron en staging con `wrangler tail` (B4, paso 8) y la prueba de punta a punta
   de mails (B4 T10). **Verificar.**
8. Activar TOTP en Supabase (staging y producción) y probar MFA con tu cuenta antes de exigirlo
   (B10 A4). **Verificar.** Además es requisito para entrar a `/dashboard/platform` (ver P5).

**P2: antes del primer cliente**

9. Revisión legal (abogado): plazos de borrado frente a backups (B10 B4), plazos de aviso de
   incidentes (B10 C5) y la frase de la ayuda del portal de empleos "HUMA no decide la
   contratación" (`careersPortal.help.platform`, es/en, marcada `DRAFT_LEGAL`, B12 P1.9). Sigue
   pendiente (`security.tsx` y `terms.tsx` no se tocan hasta que responda).
   ~~Textos de anonimato de encuestas (B5) y retención de invitaciones~~ **Resuelto por decisión
   del dueño el 2026-12-11, sin revisión de abogado:** `privacy.tsx` ya tiene el texto final de
   encuestas anónimas e identificadas y el mínimo de 3 (ver "Portal y encuestas").
10. Monitor externo gratis de `/healthz` con bypass de Access para esa ruta (B10 C2).
    **Verificar.**
11. CSP: ~~agregar `frame-src https://challenges.cloudflare.com`~~ **hecho** (#30, #35; está en
    `src/security-headers.ts`). Sigue sin pasarse `CSP_ENFORCE` a `true` (hoy la CSP es solo de
    reporte): revisar los reportes en staging y pedir el cambio (B10 A2).
12. Ensayos en staging: export/borrado de empresa (B10 B4) y restauración en un proyecto
    temporal (B10 C5).
13. Casillas propias de soporte y ventas (B4 T8; `src/lib/humi.ts` sigue apuntando a
    `opsbyhuma@gmail.com`) y responsable de seguridad (B10 C5).
14. Pentest externo antes de abrir a clientes el portal público de empleos (`/careers`) y la
    postulación pública de Selección (B12, B10 D). Ver P5.

**P3: decisiones con costo (opcionales, no hay constancia de que se haya contratado algo)**

15. Workers Paid (USD 5/mes, verificar): necesario si el cron excede la CPU del plan gratis, para
    la copia de Storage a R2 (B4 paso 7, B10 C4) y casi seguro para PDFs y recibos (B15, B16).
    **Verificar** si ya está contratado.
16. **Decidido:** antivirus ClamAV. No se instala hasta el primer cliente; entonces, un
    Cloudflare Container que duerme solo (unos USD 6 por mes). Estimación y pasos en la sección
    B10 C3. Mientras tanto, la subida de CV del portal público queda cerrada.
17. Copia de Storage a R2 con bucket lock (B10 C4).
18. Plan pago de Resend si querés campañas de encuestas de más de ~90 personas por día (B5), y
    Resend Pro antes de invitar en masa al portal (B14), mandar recibos (B15) o lotes de firma
    (B16).
19. Dependabot: **hecho** en el repo (`.github/dependabot.yml`, mensual a `develop`, sin majors,
    #124 a #126; las actualizaciones de #110 a #116 ya están aplicadas). **Verificar** en GitHub
    → Settings → Code security que Dependabot alerts y security updates estén activos. Ver B10
    A5 para lo que queda.

**P4: mejoras grandes B14 a B22 (detalle en la sección del final)**

20. ~~Confirmar el orden recomendado de `docs/plan/README.md`~~ **Ya se ejecutó:** B13 a B22
    están en `main` (#46 a #89) con revisión de seguridad (#98 a #109). Las decisiones de
    producto se implementaron con los valores por defecto de cada plan: **confirmalas** (tabla
    "Decisiones tuyas" de cada plan y de `README.md`).
    migración.
21. Abogado: Ley 27.802 (vigencia y cautelar), comunicación del art. 154 y comprobantes médicos
    (B14), conformidad electrónica de recibos (B15, bloquea ofrecerlos), textos modelo (B16),
    pulsos identificados (B20), redacción de eventos de identidad y sueldos (B19), textos
    legales del ingreso con Google, Microsoft y passkeys (B21).
22. Contador: modelo de vacaciones por período y plantillas de convenios (B17).
23. B21: pasos U1 a U5 (apps de Google y Microsoft, cuentas de prueba, passkeys en Supabase,
    `AUTH_METHODS`) y el dominio definitivo (U6): el dominio ya es `humateams.com`, falta
    registrarlo donde corresponda (RP ID de las passkeys, redirects de Google y Microsoft).
24. Smoke test en staging de B3 (T6), B16 (medir CPU de generar un PDF), B18, B20 (E2E T11) y
    B22 (T12). Ya pasaron en local el 2026-12-10; los pasos exactos para staging están en
    [`CIERRES-2026-12-10.md`](./CIERRES-2026-12-10.md), sección 4.

**P5: Selección (B12), piloto en `main`**

25. **Primer administrador de plataforma:** el alta en `private.platform_admins` (por SQL con el
    rol de servicio; el primero no se puede agregar desde la app) figura como hecha según lo
    informado, pero no se ve desde el repo. Lo que sigue abierto: activar MFA en tu cuenta (Mi
    cuenta) y ser miembro activo de alguna empresa; sin eso `/dashboard/platform` muestra un
    estado vacío.
26. **Prender Selección por empresa** desde `/dashboard/platform` (switch con confirmación,
    queda en `audit_log`). Ya no se hace por SQL. Después, owners y admins de esa empresa
    activan el portal de empleos y la postulación pública en Configuración → Selección.
27. **Activar el mail de entrevistas por empresa:** owners y admins lo prenden en Configuración
    → Selección (usa `no-reply@` del dominio de envío, así que necesita el mail de B4
    funcionando; el dominio cambia por ambiente, por eso no se prende por migración).
28. **Pentest antes de abrir el portal público de empleos** (`/careers/*` y la postulación
    pública) a clientes.
29. Con el abogado: aviso de privacidad modelo del formulario público, plazo de retención por
    defecto (365 días) y texto del correo de rechazo.
30. Antivirus para los CV: ver punto 16. Sin ClamAV la subida anónima de CV queda cerrada.
31. API v1 y credenciales: en `develop` (#141), apagada. Antes de habilitarla para un cliente:
    (a) pentest de `/api/v1/*`; (b) una regla de bypass de Cloudflare Access solo para
    `/api/v1/*` (hoy Access la bloquea); (c) pasar `RECRUITING_API_ENABLED` a `"true"` en `vars`
    de `wrangler.jsonc` del entorno (hoy fijada en `"false"` en staging y producción). La PDA
    sigue en la rama `feat/b12-api-pda`; la integración real queda aparte y sus migraciones se
    renumeran al retomar.

**P6: portal y encuestas (lote "portal-encuestas", sección propia más abajo)**

32. ~~**Abogado: texto de encuestas y encuestas identificadas.**~~ **Resuelto por decisión del
    dueño (2026-12-11), sin revisión de abogado:** flag `survey_privacy_v2` prendido (migración
    `20270207000000`), mínimo de 3 y encuestas identificadas disponibles, política de privacidad
    actualizada. Quedan dos cosas: `/security` y `/terms` siguen diciendo "grupos de 5" (ver
    "Portal y encuestas", punto 3) y la foto y el LinkedIn de Maximiliano en la landing (punto 33).
33. **Landing, "Quiénes somos": foto y LinkedIn de Maximiliano Sincovich.** La tarjeta
    (Cofundador y CTO) muestra un avatar neutro con sus iniciales ("MS") y no tiene link a
    LinkedIn. Pasá la foto (cuadrada, mínimo 400 px) y la URL de LinkedIn para reemplazarlos
    (`src/components/landing/about-section.tsx`). Revisá también los textos que se agregaron
    sin tu redacción: las etiquetas "Tecnología", "Producto" y "Software de RR.HH." (en inglés
    "Technology", "Product", "HR software") y la bio en inglés. El subtítulo ("Somos Tati y
    Ailu") y el cierre ("Juntas creamos HUMA") no se tocaron: decidí si suman a Maximiliano.
34. **Confirmar los valores por defecto del directorio del portal** (qué campos ve todo el
    mundo y si el calendario muestra quién está ausente). Cada empresa los cambia en Ajustes →
    Portal de empleados. Confirmá también dos reglas: el calendario muestra ausencias solo desde
    el mes pasado hasta un año adelante, y los próximos ingresos con cuenta del portal no ven
    directorio, calendario ni novedades hasta su fecha de ingreso.

**Resuelto en la integración nocturna:** el bug del login local (`PGRST201`, "más de una
relación entre `memberships` y `organizations`", reportado en B10 A4 punto 5 y B5 T8) se
corrigió en `src/server/auth/session.ts` con
`organizations!memberships_organization_id_fkey(...)`. Afectaba a cualquier base con la
migración de B4, así que staging también lo habría tenido al mergear.

## B10 A5 — Cadena de suministro

- En GitHub → Settings → Code security del repo: activar **Dependabot alerts** y **Dependabot
  security updates** (gratis). **Verificar** que estén activos. `.github/dependabot.yml` ya
  configura (hecho, #124) las actualizaciones **mensuales** de `bun` y `github-actions` hacia
  `develop`, agrupadas en minor y patch, sin majors (los majors se hacen a mano, un PR cada uno).
- Opcional: agregar el check "Secret scanning (gitleaks)" a los checks obligatorios de `main`.
- `bun audit` (bun 1.4.5) reportaba el 2026-12-05 79 vulnerabilidades (dato viejo: después se
  aplicaron #110 a #116 con eslint 10, zod 4 y otras; volver a correrlo). En aquel momento: 1
  critical (`cross-spawn` vía eslint, solo Windows/dev) y 40 high (p. ej. `ws` vía miniflare y
  `zod` < 4.6.6). No se corrió
  `bun audit fix` (cambia el lockfile; se deja para una tarea propia o para los PRs de Dependabot).

## B4 — Mail transaccional

Contrato: [`docs/B4-DESIGN.md`](../B4-DESIGN.md). Ojo con el dominio de envío: `mail.humateams.com`
es la propuesta al pasar del dominio viejo; el código no dice cuál quedó (**verificar**). Mientras no hagas estos pasos, la app usa el
transporte de desarrollo (no sale ningún mail real) y todo lo demás funciona.

1. **Cuenta de Resend** (plan gratis: 3.000/mes, 100/día). Crear la cuenta, agregar el dominio
   **`mail.humateams.com`**, región São Paulo (`sa-east-1`) si la ofrece.
2. **DNS en Cloudflare** (zona `humateams.com`), con los valores **exactos** que muestre Resend
   (no hay valores inventados acá):
   - `TXT` DKIM: nombre tipo `resend._domainkey.mail` → la clave pública que da Resend.
   - `MX` del subdominio de retorno (tipo `send.mail`) → `feedback-smtp.<región>.amazonses.com`,
     prioridad 10 (lo muestra Resend).
   - `TXT` SPF en ese mismo subdominio de retorno → `v=spf1 include:amazonses.com ~all`.
   - `TXT` DMARC: `_dmarc.mail` → `v=DMARC1; p=none; rua=mailto:<tu casilla>; fo=1`. Después de
     dos semanas limpias, pasar a `p=quarantine`.
   - Todos en **DNS only** (nube gris), no proxied. Luego "Verify" en Resend.
3. **API key** en Resend con permiso _Sending access_ limitado a ese dominio, y un **webhook**
   a `https://dev.humateams.com/api/webhooks/email` (y otro para producción) con los
   eventos `email.sent`, `email.delivered`, `email.delivery_delayed`, `email.bounced`,
   `email.complained`, `email.failed`. Copiar su _signing secret_ (`whsec_...`).
4. **Secrets del environment** (nunca por el chat), para `staging` y después `production`:

   ```bash
   gh secret set LINK_SIGNING_SECRET --env staging   # pegar: openssl rand -base64 48
   gh secret set EMAIL_API_KEY --env staging          # re_...
   gh secret set EMAIL_WEBHOOK_SECRET --env staging   # whsec_...
   gh secret set EMAIL_FROM_DOMAIN --env staging      # mail.humateams.com
   gh secret set EMAIL_ALLOWLIST --env staging        # p. ej. *@humateams.com,tu@gmail.com
   gh secret set LEADS_NOTIFY_EMAIL --env staging     # casilla que recibe los leads
   gh secret set TURNSTILE_SECRET_KEY --env staging   # de Cloudflare Turnstile (gratis)
   gh secret set TURNSTILE_SITE_KEY --env staging
   ```

   `LINK_SIGNING_SECRET` tiene que ser distinto en cada ambiente. En producción **no** cargues
   `EMAIL_ALLOWLIST` (fuera de producción, sin allowlist no se manda nada).

5. **Bypass de Access solo para el webhook** (Cloudflare Zero Trust → Access → Applications →
   Add → Self-hosted): dominio `dev.humateams.com`, path `api/webhooks/email`, política
   con acción **Bypass** e include **Everyone**. Repetir para `humateams.com`. Verificar:
   `curl -i -X POST https://dev.humateams.com/api/webhooks/email` tiene que responder
   la app (401/503/404, no la pantalla de Access) y `curl -i https://dev.humateams.com/dashboard`
   tiene que seguir redirigiendo a Access. No abras `/_serverFn/`.
6. **SMTP de Supabase Auth** ("olvidé mi contraseña") en staging y producción: panel de Supabase →
   Authentication → SMTP Settings: host `smtp.resend.com`, puerto 465, usuario `resend`,
   contraseña = una API key de Resend, remitente `no-reply@mail.humateams.com`, nombre "HUMA".
   Subir el rate limit de mails a 30/h o más. _Site URL_ y _Redirect URLs_ por ambiente
   (`https://dev.humateams.com/auth/reset-password`, ídem producción).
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
  `https://dev.humateams.com` (producción `https://humateams.com`) y en _Redirect
  URLs_ `https://dev.humateams.com/auth/reset-password` (ídem producción). La app arma
  el redirect con `APP_URL`, que pone el deploy.
- Después del merge: probar "olvidé mi contraseña" de punta a punta en staging con tu cuenta
  (necesita el SMTP del paso 6 y que tu dirección esté en `EMAIL_ALLOWLIST` solo para los mails
  de HUMA; los de Auth no pasan por la allowlist).

## B4 T7 — Formulario de contacto (Turnstile y leads)

Sin estos pasos el formulario de la landing en staging/producción responde "no está disponible"
(`captcha_unavailable`); en local funciona con las claves de prueba oficiales de Turnstile.

1. **Crear el widget de Turnstile** (gratis): Cloudflare → Turnstile → Add widget, modo
   "Managed", hostnames `dev.humateams.com` y `humateams.com` (o un widget por
   ambiente). Cargar `TURNSTILE_SITE_KEY` y `TURNSTILE_SECRET_KEY` como secrets del environment
   (ver el paso 4 de B4). Hacen falta **las dos**: con una sola el formulario sigue rechazando.
2. **`LEADS_NOTIFY_EMAIL`**: la casilla que recibe los avisos. En staging tiene que estar en
   `EMAIL_ALLOWLIST`, si no el aviso queda `suppressed_env`. Sin esta variable los leads se
   guardan igual (tabla `public_leads`), pero no llega ningún aviso.
3. **Que el deploy ponga `APP_ENV`** (T9) en staging y producción: un Worker sin `APP_ENV` se
   considera `local` y aceptaría las claves de prueba de Turnstile (que siempre pasan).
4. **CSP antes de pasar `CSP_ENFORCE` a `true`** (B10): el `frame-src` de
   `https://challenges.cloudflare.com` ya está en `src/security-headers.ts` (**hecho**, #30 y
   #35). Falta pasar `CSP_ENFORCE` a `true`, que hoy es `false` (CSP solo de reporte), después
   de revisar los reportes en staging.
5. Los leads viejos de la planilla de Google y la casilla `opsbyhuma@gmail.com` quedan fuera de
   HUMA: el formulario ya no los usa. Podés borrar los secrets `LOVABLE_API_KEY`,
   `GOOGLE_MAIL_API_KEY` y `GOOGLE_SHEETS_API_KEY` de Cloudflare cuando quieras.

### B4 T8: casillas propias de soporte y ventas

La app ya no abre la ventana de redacción de Gmail: "Hablar con ventas", "¿Tenés alguna duda?"
(Administración) y el chat de Humi usan links `mailto:` (el cliente de mail de quien hace clic).
Las direcciones viven en un solo lugar, `src/lib/humi.ts` (`SUPPORT_EMAIL` y `SALES_EMAIL`), y
hoy siguen apuntando a `opsbyhuma@gmail.com` porque las casillas propias todavía no existen.

1. Decidir y crear las casillas (por ejemplo `soporte@humateams.com` y `ventas@humateams.com`, o
   en el dominio de marca si comprás uno). Pueden ser reenvíos gratis con Cloudflare Email
   Routing hacia tu casilla. Tienen que **recibir** mail: no usar el subdominio de envío
   (`mail.humateams.com`), que es solo para `no-reply`.
2. Cuando existan, pedir el cambio de esos dos valores (un commit de dos líneas). La dirección
   de los textos legales (`LEGAL_CONTACT` en `src/components/legal-page.tsx`) se cambia aparte en
   B10 parte D.

### B4 T10 — Prueba de punta a punta en staging (pendiente, depende de tus pasos)

B4 ya está en `main` y desplegado en staging (#16). Sigue sin correrse (verificar): necesita los
pasos 1–6 de B4 hechos (cuenta y dominio de Resend verificados, `EMAIL_API_KEY`, `EMAIL_WEBHOOK_SECRET`,
`LINK_SIGNING_SECRET`, `EMAIL_ALLOWLIST`, bypass de Access del webhook y SMTP de Auth). Sin
`EMAIL_API_KEY` el Worker usa el transporte de desarrollo y no sale ningún mail real, así que
la prueba no tendría sentido antes. Cuando esté todo, en
`https://dev.humateams.com`, con una dirección tuya con alias (por ejemplo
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
   (alineados con `mail.humateams.com`).

Al terminar: borrar los empleados/ingresantes de prueba y sacar `bounced@resend.dev` de la
allowlist. Si algún paso falla, anotar el paso y el mensaje: se corrige antes de producción.

## B10 A3 — Límites propios y Turnstile en login, recuperación e invitaciones

Sin claves de Turnstile, staging y producción **no piden captcha** en login, "olvidé mi
contraseña" ni aceptar invitación (se loguea `auth.captcha_unavailable`); siguen aplicando los
contadores estrictos de la base. En local se usan las claves de prueba oficiales (siempre pasan).

1. **Claves de Turnstile:** las mismas del formulario de contacto (sección B4 T7). Agregar en el
   widget los hostnames `dev.humateams.com` y `humateams.com` (y el dominio propio
   cuando exista). Con `TURNSTILE_SITE_KEY` y `TURNSTILE_SECRET_KEY` cargados, el login pide el
   widget desde el tercer intento después de 2 fallos (por mail o por IP, 15 minutos), y
   "olvidé mi contraseña" lo pide siempre.
2. **CSP:** el `frame-src` de `https://challenges.cloudflare.com` ya está en
   `src/security-headers.ts` (**hecho**, #30 y #35), así que el widget sigue funcionando cuando
   se pase `CSP_ENFORCE` a `true` (hoy `false`, solo reporte).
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
5. **Bug encontrado y ya corregido** (ver "Resuelto en la integración nocturna" arriba; el texto de abajo es el reporte original): desde
   la migración de B4 (`email_member_subscriptions` tiene FK a `memberships` y a
   `organizations`), PostgREST ve dos relaciones entre `memberships` y `organizations` y la
   consulta de `src/server/auth/session.ts` (`organizations(name, slug, timezone)`) falla con
   "Could not embed because more than one relationship was found": el login responde "Tu cuenta
   no tiene acceso a ninguna empresa activa". Arreglo de una línea en `session.ts`:
   `organizations!memberships_organization_id_fkey(name, slug, timezone)`.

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

## B10 C2. `/healthz` y monitor externo

Hecho por el agente: ruta `GET/HEAD /healthz` (en `src/server.ts`, antes de TanStack). Hace una
consulta real y mínima a la base (`organizations?select=id&limit=1` con la clave secreta, timeout
5 s) y responde solo `ok` (200) o `unavailable` (503), con `cache-control: no-store`. No devuelve
detalles; el chequeo detallado sigue en `/api/health`. Otros métodos: 405.

Pasos tuyos:

1. **Elegir el servicio de monitoreo** (decisión tuya, plan gratis, verificá sus condiciones
   actuales). Requisitos: chequeo cada 1 minuto (o 5 si el gratis no da más), aviso por mail,
   alerta solo con fallas consecutivas (2 o más) para evitar falsos positivos. Opciones
   habituales con plan gratis: UptimeRobot, Better Stack, Healthchecks/Cronitor (verificar).
2. **Cloudflare Access:** mientras producción y staging estén detrás de Access, el monitor recibe
   la pantalla de login (302/403). Agregá en Access una aplicación/política **Bypass** solo para
   la ruta `humateams.com/healthz` (y `dev.humateams.com/healthz` si querés
   monitorear staging). No expone datos: la respuesta es solo `ok`/`unavailable`.
3. **Crear el monitor:** HTTP(S) a `https://humateams.com/healthz`, método GET (o HEAD),
   esperar código 200 (opcionalmente la palabra clave `ok`), alertas a tu mail.
4. Probar la alerta una vez (por ejemplo pausando y reanudando, o con un monitor temporal contra
   una URL que dé 503) y anotar el servicio elegido en `docs/RUNBOOKS.md` (C5).

## B10 C3. Antivirus (ClamAV)

Hecho por el agente (todo apagado hasta que cargues la configuración):

- **App:** `src/server/files/scanner.ts` tiene un adaptador HTTP hacia un endpoint interno propio.
  Si existen los secrets `AV_SCANNER_URL` (https, o loopback en local) y `AV_SCANNER_TOKEN`
  (32+ caracteres), cada archivo subido se escanea al subirlo: `clean` o `infected` (rechazado con
  `file_infected`). Si el escáner no responde (timeout 8 s, configurable con
  `AV_SCANNER_TIMEOUT_MS`), el archivo queda **`pending`** y nadie puede descargarlo
  (`file_pending_scan`, con mensaje en la ficha) hasta que el cron `files.scan_pending` (cada
  5 minutos, `src/server/files/scan-job.ts`) lo reescanee y lo marque `clean`. Una configuración a
  medias o inválida falla cerrada: los archivos quedan `pending`. Sin ninguno de los dos secrets
  todo sigue como en B3 (`not_scanned`, descargable).
- **Base:** migración `20261217000000_antivirus.sql`: `authorize_file_download` bloquea `pending`
  además de `infected`, y `record_file_scan` (solo service role, auditado como
  `file.scan_clean` / `file.scan_infected`, solo saca archivos de `pending`).
- **Prueba de concepto del escáner:** `ops/clamav-scanner/` (clamd oficial + un servidor Bun
  chico que habla INSTREAM, con token Bearer). No se descargó ni se corrió la imagen de ClamAV en
  esta sesión; el protocolo tiene tests unitarios y el flujo app → escáner → base se ensayó en un
  stack local con un escáner falso.

**Decisión (2026-12): no hay antivirus hasta el primer cliente.** Cuando llegue, ClamAV corre en
un Cloudflare Container que se duerme solo cuando no hay archivos para escanear y arranca con el
primer escaneo. Estimación: unos **USD 6 por mes**. Es una estimación, no un precio: **verificar contra la página de precios de
Cloudflare** antes de contratar, porque depende de las horas que el contenedor esté despierto y
de la instancia que alcance para la base de firmas (~1-2 GB de RAM). El arranque en frío puede
tardar más que el timeout de 8 s del adaptador: no rompe nada, el archivo queda `pending` y el
cron `files.scan_pending` (cada 5 minutos) lo reescanea. Hasta entonces, **la subida anónima de
CV del portal de empleos de Selección queda cerrada** y los archivos subidos por personas
autenticadas siguen como en B3 (`not_scanned`, descargables).

Pasos tuyos (decisión con costo, por eso no lo hizo el agente):

1. **Dónde corre ClamAV** (necesita ~1-2 GB de RAM por la base de firmas):
   - Cloudflare Containers (la opción elegida; ver la decisión de arriba): requiere Workers Paid y
     verificar precio/límites actuales; o
   - una VM chica propia (cualquier proveedor), con `docker compose -f ops/clamav-scanner/compose.yml up -d`.
     Nunca uses un servicio que comparta los archivos con terceros (por ejemplo la API pública de
     VirusTotal).
2. **Exponerlo solo a la app:** el puerto del escáner (8080 en el contenedor) detrás de HTTPS y
   no público, por ejemplo con Cloudflare Tunnel + una política de Access de tipo service token,
   o firewall a las IPs de Cloudflare. Nunca exponer el 3310 de clamd.
3. **Secrets:** generar un token (`openssl rand -hex 32`), ponerlo en la VM como
   `AV_SCANNER_TOKEN` y cargar `AV_SCANNER_URL` (`https://.../scan`) y `AV_SCANNER_TOKEN` como
   secrets del Worker de staging (y de producción después). Si `deploy.yml` sube secrets desde
   GitHub, hay que agregar esos dos nombres ahí (no lo toqué: no era archivo de esta tarea).
4. **Prueba en staging:** subir un PDF normal (tiene que quedar `clean`) y el archivo de prueba
   EICAR renombrado según el tipo permitido (tiene que rechazarse o quedar `infected`); apagar el
   escáner, subir un archivo (queda `pending`, sin descarga) y prenderlo: en ≤5 min queda `clean`.
5. **Textos legales:** si se activa, se puede decir que los archivos se escanean; si no, no
   prometerlo.

## B10 C4. Copia de los archivos de Storage a R2

Hecho por el agente: job `backup.files` en el cron (04:00–04:25 UTC, una pasada cada 5 minutos,
reanudable) y script `bun run admin:backup-files` (pasada completa + verificación, y
`-- --restore <clave> [--out <archivo>]` para recuperar un archivo). Lee el bucket `org-files`
por la **API S3 de Supabase** y escribe en R2 por su API S3, bajo el prefijo `org-files/`. Nunca
sobrescribe (el lock lo impide); guarda el SHA-256 de cada copia, verifica conteos y bytes al
terminar y borra las copias de archivos ya eliminados recién después de 35 días
(`FILES_BACKUP_RETENTION_DAYS`, se acepta entre 31 y 89: tiene que superar el lock de 30 días y
quedar por debajo de los 90 días de borrado del texto legal). **Sin estos secrets el job no
hace nada.** Ensayado solo en local (stack privado, con otro bucket de Supabase haciendo de R2).

Pasos tuyos (para producción; repetí con otro bucket si querés copia de staging):

1. **Workers Paid** (necesario para el cron y para el tiempo de CPU de copiar archivos de hasta
   50 MiB). Verificá que el cron `* * * * *` esté activo en el Worker.
2. **Crear el bucket R2** (por ejemplo `huma-files-backup`, ubicación cercana a São Paulo o
   automática): `bunx wrangler r2 bucket create huma-files-backup`.
3. **Bucket lock de 30 días** sobre todo el bucket:
   `bunx wrangler r2 bucket lock add huma-files-backup --name lock-30d --retention-days 30`
   (o desde el dashboard: R2 → bucket → Settings → Bucket lock rules). No agregues reglas de
   lifecycle que borren antes de 30 días.
4. **Token de R2** (R2 → Manage API tokens): permiso _Object Read & Write_ **solo** sobre ese
   bucket. Anotá el Access Key ID, el Secret Access Key y el endpoint
   `https://<account_id>.r2.cloudflarestorage.com`.
5. **Claves S3 de Supabase** del proyecto (Dashboard → Storage → S3 Connection → New access
   key) y la región que muestra esa pantalla (São Paulo: `sa-east-1`).
6. **Cargar los secrets del Worker** (`wrangler secret put ... --env staging` o en
   producción): `SUPABASE_S3_ACCESS_KEY_ID`, `SUPABASE_S3_SECRET_ACCESS_KEY`,
   `SUPABASE_S3_REGION`, `FILES_BACKUP_S3_ENDPOINT`, `FILES_BACKUP_BUCKET`,
   `FILES_BACKUP_ACCESS_KEY_ID`, `FILES_BACKUP_SECRET_ACCESS_KEY` (opcionales:
   `FILES_BACKUP_S3_REGION`, por defecto `auto`; `FILES_BACKUP_RETENTION_DAYS`, por defecto 35).
   Ojo: `.github/workflows/deploy.yml` hoy solo sincroniza los tres secrets de Supabase; si
   querés que el deploy los cargue, hay que sumarlos ahí y en el environment de GitHub (no lo
   toqué).
7. **Primer ensayo real** con un archivo de prueba: correr una pasada desde tu máquina con las
   credenciales en un archivo fuera del repo,
   `bun run admin:backup-files -- --env-file <ruta> --remote`, confirmar `verified: true`, y
   recuperar un archivo con `-- --restore <org>/documents/<id> --out ./prueba.bin --env-file
<ruta> --remote`. Comprobar en R2 que intentar borrar la copia falla por el lock.
8. Al otro día, buscar en los logs del Worker la línea `backup.files {...}` con
   `"verified":true` (un `cron.tick` con `"backup.files":"error"` indica faltantes o tamaños
   distintos).

## B10 C5. Runbooks y ensayo de restauración

Hecho: `docs/RUNBOOKS.md` suma incidente de seguridad, restauración (PITR y dump lógico),
rotación de claves y secrets, acceso de soporte y baja de un cliente. La restauración se ensayó
**solo en local** (stack privado → otro stack vacío): dump ~10 s, restauración ~1,2 s, conteos
idénticos en 72 tablas. No se tocó staging.

Pasos tuyos:

1. **Ensayo en un proyecto hospedado:** crear un proyecto de Supabase nuevo y temporal (Free
   alcanza; borralo al terminar), seguir "Restauración de la base → Opción B" de
   `docs/RUNBOOKS.md` con staging como origen, cronometrar dump, restauración y controles, y
   sumar una fila a la tabla "Ensayo". Cuando producción tenga PITR, repetir con la Opción A
   cada trimestre.
2. **Datos de contacto del runbook de incidentes:** definir quién es el responsable de
   seguridad y su reemplazo, y la casilla de seguridad del dominio propio (Parte D, paso 5).
3. **Revisión del abogado:** el plazo de aviso a clientes (72 h por defecto en el runbook) y
   el criterio de aviso a la AAIP tienen que coincidir con el DPA.
4. **Registro de operaciones:** elegir dónde vive (documento privado) para anotar
   rotaciones, accesos de soporte, bajas e incidentes.

## B5 — Encuestas

Contrato: [`docs/B5-DESIGN.md`](../B5-DESIGN.md). Nada de esto bloquea el desarrollo; sí
bloquea **ofrecer encuestas a clientes**.

1. ~~**Texto legal de anonimato (con tu abogado).**~~ **Resuelto por decisión del dueño
   (2026-12-11), sin abogado:** `/privacy` muestra el texto final (sección 4 "Encuestas
   anónimas e identificadas"); los avisos de la página pública, el mail y la pantalla de
   Encuestas ya no dicen "borrador". `/security` y `/terms` siguen con su texto (ver "Portal y
   encuestas", punto 3). Texto original del pendiente: Los agentes dejan claves i18n nuevas con un
   texto **BORRADOR** marcado `// DRAFT_LEGAL` (lista exacta en `docs/B5-DESIGN.md` §10:
   privacidad, nueva sección "Encuestas y anonimato", seguridad, aviso de la página pública y
   del mail, términos). Hay que aprobar o reemplazar ese texto, incluido el límite: HUMA no
   guarda quién respondió qué, pero no garantiza anonimato frente a un análisis forense de la
   base, y la empresa sabe a quién invitó y a quién le llegaron recordatorios.
2. ~~**Retención de invitaciones**~~ **Resuelto por decisión del dueño (2026-12-11):** queda el
   default, y la política de privacidad lo dice. Texto original: por defecto se conservan mientras la
   empresa sea cliente; se puede pedir una purga N días después de cerrar cada campaña.
3. **Plan de Resend:** el plan gratis manda 100 mails por día. Una campaña de más de ~90
   personas tarda más de un día en salir (reintenta sola). Si querés campañas grandes en un
   día, hace falta un plan pago de Resend (decisión tuya; no se contrató nada).
4. **Decisiones tomadas por defecto** (cambiables): sin "IA" en textos ("resumen automático");
   encuestas de primer mes y salida automáticas pero desactivables por empresa; nunca al mail
   personal; sin encuestas no anónimas (cambiado el 2026-12-11: las identificadas están
   disponibles, avisadas antes de responder); los resultados se ven recién al cerrar la campaña
   (mientras está abierta solo la participación).

### B5 T2 — Servidor, mails y cron de encuestas

1. **Texto del mail de invitación y recordatorio (borrador legal).** Las claves nuevas
   `email.surveyInvitation.*` y `email.surveyReminder.*` (`src/locales/{es,en}/email.ts`)
   llevan el comentario `DRAFT_LEGAL`: el aviso "Tus respuestas son anónimas: no guardamos
   quién respondió qué. <Empresa> solo ve resultados de grupos de 5 personas o más" es un
   **borrador pendiente de revisión legal**. Cuando tu abogado apruebe el texto final, se
   agrega como clave nueva (no se editan las existentes) y se cambia la referencia en
   `src/server/email/render.ts`.
2. **Nada que configurar.** No hay variables nuevas: usa `LINK_SIGNING_SECRET`, `APP_URL` y el
   mail de B4. Sin `LINK_SIGNING_SECRET` válido, lanzar una encuesta responde
   `link_secret_missing` y no crea nada; el cron no emite invitaciones del ciclo de vida hasta
   que exista (reintenta solo).
3. **Cron:** la tarea `surveys.tick` corre a los minutos 5, 20, 35 y 50 de cada hora (cierra
   campañas vencidas, encola recordatorios e invitaciones del ciclo de vida). Usa el cron por
   minuto que ya existe; no hay que crear nada en Cloudflare.

### B5 T3 — Página pública de encuesta (`/s/$token`)

- **Aviso de anonimato en borrador.** La página muestra arriba del formulario el texto de
  `surveyPublic.anonymity.*` (`src/locales/{es,en}/surveyPublic.ts`, marcado
  `// DRAFT_LEGAL`), con la leyenda visible "Texto en revisión legal". Dice qué se guarda (día,
  área, sede, banda de antigüedad), que la empresa ve solo grupos de 5 o más, que sabe a quién
  invitó y si respondió, y el límite frente a un análisis forense de la base. **Revisarlo con tu
  abogado** junto con los textos de §10 de `docs/B5-DESIGN.md`; cuando esté aprobado, se
  agregan claves nuevas con el texto final y se saca la leyenda `anonymity.draft`. Bloquea el
  lanzamiento a clientes, no el desarrollo.

### B5 T4 — Pantalla de Encuestas

- **Aviso de anonimato en borrador también en la pantalla de Encuestas:** la clave
  `surveyReport.screen.anonymityNotice` (es/en, marcada `// DRAFT_LEGAL`) se muestra en el
  diálogo de lanzar y al pie de cada informe, con el prefijo "BORRADOR — pendiente de revisión
  legal". Dice: respuestas anónimas, no se guarda quién respondió qué, la empresa ve solo grupos
  de 5 o más, un corte por vez y recién al cerrar, comentarios sin autor. Tiene que quedar igual
  al texto corto que apruebe tu abogado para la página pública y el mail (§10.5 de
  `docs/B5-DESIGN.md`); cuando esté aprobado se agrega una clave nueva con el texto final.
- **Aviso de envío lento:** la pantalla de lanzar avisa cuando hay más de 90 invitaciones (plan
  gratis de Resend, 100 mails/día). Si contratás un plan mayor, avisá para subir el umbral.

### B5 T7 — Textos (legal en borrador, "IA", avisos)

- **Textos legales de encuestas en borrador, visibles solo en desarrollo.** Claves nuevas
  marcadas `// DRAFT_LEGAL` en `src/locales/{es,en}/legal.ts`:
  `privacy.dataWeProcess.surveysTextDraft`, la sección nueva `privacy.surveysAnonymityDraft.*`
  ("Encuestas y anonimato": qué ve la empresa, qué no, el límite forense, responsable/encargado
  según Ley 25.326, retención), `security.access.surveysDraft` y
  `terms.acceptableUse.noReidentificationDraft` (prohibición de re-identificar). Las páginas
  `/privacy`, `/security` y `/terms` las muestran **solo en builds de desarrollo**
  (`SHOW_SURVEY_LEGAL_DRAFT = import.meta.env.DEV` en cada ruta); staging y producción siguen
  mostrando el texto legal vigente. Qué te toca: revisarlas con tu abogado (junto con §10 de
  `docs/B5-DESIGN.md`); cuando el texto esté aprobado, se agregan claves nuevas con el texto
  final (sin "BORRADOR") y se reemplaza la constante por `true` (o se borra la condición). Para
  verlas: `bunx --bun vite dev` y abrir `/privacy`.
- **Pendiente sin decidir (va en el texto):** retención de invitaciones; el borrador dice que se
  conservan para no reinvitar (default del plan).
- **"IA" → "resumen automático"** (default del plan, aplicado): landing
  (`landing.modules.surveys.solutionAuto/highlightAuto`), precios
  (`pricing.*.surveysAuto`) e informe (`surveyReport.header.eyebrowAuto`). Si más adelante se
  implementa un resumen con IA (B8), se vuelven a cambiar con claves nuevas.
- **Fuera del alcance de T7 (queda para otra tarea):** la notificación de demo "Encuesta
  pendiente" (`payroll.notifications.demoSurvey*`, usada en `src/lib/notification-store.ts`) y
  el link de ejemplo `https://huma.app/e/clima-q3` en la vista previa de plantillas
  (`src/routes/dashboard.templates.tsx`) no son archivos de T7.

### B5 T8 — Prueba de punta a punta de encuestas

- **Texto de anonimato en borrador (sin cambios en T8):** la página pública `/s/$token` y el mail
  de invitación muestran el texto de anonimato con la leyenda "Texto en revisión legal". Es el
  borrador de T3/T4/T7: revisalo con tu abogado junto con §10 de `docs/B5-DESIGN.md` (ver las
  secciones B5 T4 y B5 T7 de arriba). Bloquea el lanzamiento a clientes, no el desarrollo.
- **El bug del login local bloqueó la prueba de la pantalla de Encuestas en el navegador (ya
  corregido, ver "Resuelto en la integración nocturna"):** el mismo de la sección B10 (MFA), punto 5 (`PGRST201` en
  `src/server/auth/session.ts` por `email_member_subscriptions`). Con la base actual el owner no
  puede entrar al dashboard en local, así que T8 verificó el informe, la participación y el CSV
  llamando a los servicios que usan las server functions (`src/server/surveys/service.ts`) con el
  token del owner, y la página pública sí en el navegador. Qué hacer: con el arreglo ya aplicado,
  antes del lanzamiento repetir en el navegador
  lanzar → informe → CSV como owner, como miembro con `surveys: view` y como miembro sin acceso.

### B6 — Firma electrónica propia

- **Revisión legal del texto de consentimiento y de la constancia:** revisá con tu abogado el
  texto que acepta el empleado en `/sign/$token`, los mails (pedido, recordatorio, código,
  comprobante) y el contenido de la constancia PDF (ver `docs/B6-DESIGN.md`). Bloquea el
  lanzamiento a clientes, no el desarrollo.
- **Secreto `LINK_SIGNING_SECRET`:** la firma lo usa para derivar el código de 6 dígitos. Si no
  está cargado en el Worker de staging/producción, la firma responde "firma por link no
  configurada". Cargalo vos (nunca por chat) si todavía no existe.
- **CPU de la constancia:** medir en staging que generar la constancia con pdf-lib no supere el
  límite de CPU de Workers Free (10 ms); si lo supera, el cron la reintenta pero conviene pasar
  a plan pago o mover la generación.
- **Cloudflare Access:** agregar `/sign/*` a la política de Access hasta el lanzamiento, igual que
  `/s` y `/preboarding`. Lo mismo para las rutas de los bloques nuevos, que ya están en `main`:
  `/portal/*` y `/r/*` (B14) y `/p/*` (B20), y también `/careers/*` (Selección); al sacar Access (B10 D, paso 7) se suman a la lista pública.
- **Riesgo residual a conocer:** alguien de RRHH con permiso de edición en legajos puede cambiar el
  mail del empleado y reemitir el link; queda auditado y el mail figura en la constancia.

### B13 D — Vacaciones y licencias

- **Confirmar las decisiones de contrato tomadas sin T0** (no existe `docs/B13-DESIGN.md`): medio
  día, comprobante al legajo (carpeta Licencias, descarga con `records:view`), panel "Ausentes"
  con `home:view` + (`absences:view` o `calendar:view`), alcance de empresa completa para líderes
  en v1. Detalle en el PR "B13 D: vacaciones y licencias".
- **Antigüedad justa de 5/10/20 años:** se aplica el tramo superior como pediste; la letra del
  art. 150 LCT daría el tramo inferior. Confirmalo con tu contador o abogado.
- **Feriados:** **resuelto en B17.** El art. 151 ya descuenta feriados (ver la sección B17).

### B13 C — Alertas para líderes

- **Probar las pantallas en el navegador** (cuando se escribió no se había hecho; después hubo
  rondas de QA, #52 a #58: **verificar**): Configuración → "Alertas al líder" y la
  fecha de fin de período de prueba en el legajo.
- **Cargar el mail laboral de los líderes:** la alerta solo va al mail laboral del líder; el
  contador "personas sin líder con mail laboral" muestra a quién no le llegará.
- **Revisar los meses de período de prueba** de la empresa (por defecto 6; 0 desactiva la alerta).

### B13 B — Responsable de onboarding (buddy)

- **Probar las pantallas en el navegador** (cuando se escribió no se había hecho; después hubo
  rondas de QA, #52 a #58: **verificar**): panel de buddy en Onboarding, marca
  "tarea del buddy" en cada paso, editor del kit en Configuración y la página pública `/k/<token>`.
- **Cargar el mail laboral de quienes vayan a ser buddy:** sin mail laboral no se puede asignar.
- **Confirmar los desvíos del plan:** mails de sistema con textos es/en (no plantillas editables),
  un link por asignación a una página con el kit, y RR.HH. sin descarga de archivos del kit dentro
  de la app.

## Portal y encuestas (lote "portal-encuestas", 2027-02)

Detalle técnico: [`docs/modules/encuestas.md`](../modules/encuestas.md) y
[`docs/modules/portal.md`](../modules/portal.md).

### Encuestas: flag prendido por decisión del dueño (2026-12-11)

**Resuelto sin revisión de abogado, por decisión del dueño.** La migración
`20270207000000_survey_privacy_flag_on.sql` prende `survey_privacy_v2` en todos los ambientes
al aplicarse (staging con el merge a `main`, producción cuando la apliques). `/privacy`
(actualizada el 11/12/2026) adapta el texto propuesto a los dos tipos de encuesta: "nunca de
manera individual" vale solo para las anónimas, y las identificadas dicen qué datos se
comparten y que se avisa antes de responder (opción (a) de abajo). Lo que sigue es el historial.

1. **Texto propuesto por tu socio**, para revisar con el abogado (textual):

   > "Respuestas a encuestas, que se muestran siempre de forma agrupada y nunca de manera
   > individual. Cuando un grupo tiene menos de 3 respuestas, sus resultados no se muestran por
   > separado y se suman al total de la empresa."

2. **Contradicción a resolver:** ese texto dice "nunca de manera individual", pero las encuestas
   identificadas muestran las respuestas de cada persona con su nombre, puesto o equipo. Las dos
   cosas no pueden quedar así en el texto legal. Opciones: (a) el texto aclara que vale para las
   encuestas anónimas y que las identificadas lo avisan antes de responder (es lo que hace la
   app); (b) no ofrecer encuestas identificadas. **Se eligió (a)** (2026-12-11).
3. **Textos que hay que actualizar al prender el flag.** **Hechos** (2026-12-11): `/privacy`, los
   avisos de encuestas, el mail, la pantalla de Encuestas, las encuestas del ciclo de vida,
   Analytics y la ayuda. `audience_too_small` ya hablaba del "grupo mínimo vigente".
   **Pendiente:** `/security` (`legal.security.access.surveys`: "grupos de menos de 5") y
   `/terms` no se tocaron (siguen esperando al abogado por otros temas); hoy contradicen el
   mínimo de 3. Texto original:
   los textos legales de `src/locales/{es,en}/legal.ts` que muestran `/privacy`, `/security` y
   los términos (hoy hablan de grupos de 5 y de encuestas solo anónimas), el texto de `audience_too_small` y los textos de las encuestas del
   ciclo de vida que dicen "mínimo de 5".
4. **Encuestas automáticas del ciclo de vida:** las campañas que ya están abiertas conservan
   el mínimo de 5 (son continuas: no se cierran solas). Las que se abran con el flag prendido
   toman 3, igual que las encuestas puntuales. **Decidido (2026-12-11):** la de salida sigue la
   regla general (3), sin un 5 especial. Las de ingreso y salida que ya estaban abiertas en
   cada empresa siguen en 5 hasta que se cierren (no se tocan respuestas dadas con la promesa
   de 5).
5. **Cómo cambiar el flag (solo operador, nunca desde la app).** Ya lo prende la migración;
   para apagarlo en un ambiente, en el SQL editor de Supabase (usuario `postgres`; la tabla no
   tiene permisos para ningún rol de la API), lo mismo con `false`:

   ```sql
   update private.platform_flags
   set enabled = true, updated_at = now()
   where key = 'survey_privacy_v2';
   ```

   Para apagarlo, lo mismo con `false`. Las campañas ya lanzadas conservan sus condiciones
   (mínimo y modo) aunque cambie el flag.

### Portal: directorio, calendario y novedades

6. **Valores por defecto (confirmalos):** el directorio muestra nombre, puesto, líder, área,
   oficina y email laboral. Cumpleaños, nacionalidad, idiomas y WhatsApp necesitan además que
   cada persona los active (apagados por defecto). El calendario muestra quién está ausente
   (solo nombre y fechas), desde el mes pasado hasta un año adelante: no se puede ver el
   historial de ausencias de nadie. Las novedades las publican owners, admins y quien tenga
   Inicio: edición, y las ven los empleados desde su fecha de ingreso (un próximo ingreso con
   cuenta del portal todavía no las ve; si querés publicar mensajes de bienvenida para quienes
   todavía no entraron, avisá y lo abrimos).
7. **Aviso de privacidad (abogado):** el directorio y el calendario muestran datos de
   compañeros a todos los empleados de la empresa. Conviene que el aviso de privacidad lo
   mencione (cumpleaños sin año y solo con consentimiento de la persona; ausencias sin motivo).

## Planes B14 a B22 — decisiones y pasos tuyos

Planes escritos y revisados el 2026-12-05. Nada de esto bloquea el desarrollo salvo donde se
indica; los valores por defecto están en "Decisiones tuyas" de cada plan. Las marcadas
**(revisión)** las cambió el revisor del plan respecto del borrador: confirmalas.

### B12 — Piloto de Selección (ATS)

Piloto en `main` (#128, #130, #132, #135). Documentación del módulo:
[`docs/modules/ats.md`](../modules/ats.md). Resumen de tus pasos en la sección P5 del resumen
de arriba; el detalle:

1. **Antivirus (decidido):** sin ClamAV hasta el primer cliente y después, un Cloudflare
   Container que duerme solo (unos USD 6 por mes; estimación en la sección B10 C3). Hasta
   configurar el escáner (`AV_SCANNER_URL` / `AV_SCANNER_TOKEN`) la subida anónima de CV desde
   el portal queda cerrada.
2. **Primer administrador de plataforma:** el alta en `private.platform_admins` figura como hecha
   (informado; no se ve desde el repo). Falta activar MFA en tu cuenta y ser miembro activo de
   alguna empresa.
3. **Activar el piloto por empresa:** lo hace HUMA (no la empresa) con el switch de
   `/dashboard/platform`, que exige MFA y deja registro en `audit_log`. Después, owners y
   admins configuran el resto en Configuración → Selección (portal de empleos, postulación
   pública, retención, mail de rechazo).
4. **Mail de entrevistas, por empresa:** owners y admins lo prenden en Configuración →
   Selección; usa `no-reply@` del dominio de envío de B4, así que antes tiene que estar el mail
   funcionando (P1, punto 5).
5. **Postulación pública:** necesita Turnstile configurado en el ambiente (sin las claves
   responde 404).
6. **Pentest antes de abrir el portal público** de empleos a clientes (B10 D, B12).
7. **Con el abogado (B10):** el aviso de privacidad modelo del formulario público, el plazo de
   retención por defecto (365 días) y el texto del correo de rechazo.
8. **API v1 y credenciales:** en `develop` (#141), apagada. Faltan el pentest, el bypass de
   Access para `/api/v1/*` y `RECRUITING_API_ENABLED` en `"true"` en `wrangler.jsonc` (punto 31
   de arriba). **PDA:** sigue en la rama `feat/b12-api-pda`, sin mergear.

### B22 — Personas (unificación de Legajos y Nómina)

Implementado en `main` con los valores por defecto (#65, #66, #76). Confirmá o cambiá:

- ¿Aprobás una sola pantalla "Personas" con ficha por pestañas (opción A) y ese nombre?
- ¿Siguen dos permisos (Nómina y Legajos) con las etiquetas nuevas "Personas: lista y ciclo de
  vida" y "Personas: legajo y documentos"?
- ¿Quien tiene solo Nómina (perfil Líder) deja de recibir datos personales, y se le oculta la
  pestaña Personales del diálogo de edición a `payroll:edit` sin Legajos?
- ¿Aplicamos la migración que impide a quien tiene solo Legajos leer tipo y motivo de baja (T4)?
  Si no, B22 queda sin migraciones.
- ¿Aceptás lo que cada perfil pasa a ver en pantalla (tabla "Nuevo en pantalla por perfil") y
  perder la búsqueda sin acentos en la v1?
- Vista por defecto "Actuales", CSV con columnas nuevas y auditado, redirecciones temporales.

### B17 — Feriados y convenios

- Con tu contador: período 1/10 a 30/4, vencimiento al 31/5 del año siguiente y arrastre
  automático de hasta 1/3 (el art. 164 pide acuerdo de partes); **(revisión)** el arrastre se
  imputa desde el 1/1 y `ledger_start_year` = 2026 fijo para las empresas existentes; redondeo
  del tope a medio día.
- Con tu contador: plantillas de Comercio 130/75, Bancarios 18/75 y UOM 260/75 ("a revisar").
- Qué feriados provinciales cargar (solo con fuente oficial); verificar el DNU 1103/2026 y las
  fechas provisorias de 2027 en el Boletín Oficial.
- ¿Workflow semanal que abre un issue cuando cambian los feriados (septiembre a marzo)?
- **(revisión)** No guardar afiliación sindical (dato sensible); contratistas y pasantes con el
  saldo de hoy y la marca "revisar".
- ¿Asignar convenio con `records:edit` (cambia saldo y nómina) o solo con `payroll:edit`?
  **Por defecto:** con `absences`, `records` o `payroll` edit.
- **(B17, a revisar)** Las plantillas tienen datos sin verificar y la app las marca "A revisar".
  Ejemplo: el Día del Empleado de Comercio 2026 se propone el 26/9, y una fuente dice que se
  pasó al lunes 28/9. Corregilo en "Días del gremio" o confirmalo con tu contador.
- **(B17, pendiente)** Medir `getVacationBalancesFn` y `previewAbsenceDaysFn` en el Worker con
  una empresa de unas 2.000 personas. Si no entran en Workers Free (50 subrequests, 10 ms de
  CPU), hay que pasar a **Workers Paid**. Los saldos ya se piden de a 50 personas por página.

### B14 — Autoservicio de ausencias y portal del colaborador

- ¿Cuenta de portal sin membresía en lugar de un rol nuevo de miembro?
- ¿Aprobar desde el mail sin iniciar sesión (link de un solo uso, 7 días, apagable por empresa)?
- Escalación: ¿3 días hábiles, después el jefe del jefe y después RRHH?
- ¿El colaborador puede cancelar vacaciones aprobadas que no empezaron? ¿Puede pedir más días que
  su saldo?
- ¿Casilla única de RRHH para la cola o solo aviso en la app? ¿MFA obligatorio para el portal?
- **(revisión)** Invitación solo a un mail cargado en el legajo; `/r/$token` sin notas ni equipo
  completo; aviso sin link al mail de la cuenta del aprobador sin mail laboral; pendiente que
  pasa a "anulada" por RRHH o el sistema; borrar usuarios solo de portal a los 90 días; reserva
  de 100 mails al invitar en masa.
- Con tu abogado: ¿la aprobación en HUMA sirve como la comunicación escrita del art. 154 (30
  días)? Texto sobre certificados médicos con diagnóstico (habilita subir comprobantes).
- Uso real: el portal, `/auth/accept-portal` y `/r/*` necesitan la salida de Access (B10 D).

- **(implementación)** `/portal`, `/auth/accept-portal` y `/r/*` quedan detrás de Access hasta
  B10 D, sin bypass de `/_serverFn/`.
- **(implementación)** Invitar al portal a una empresa de más de ~80 personas necesita el plan
  pago de Resend, y el sweep del cron (avisos, recordatorios, escalación) cuenta con Workers
  Paid: verificar los dos.
- **(implementación)** Riesgo residual de `records:edit` (decisión 21): quien edita legajos puede
  cambiar el líder y con eso el aprobador de los pedidos.
- **(implementación)** Subir comprobantes desde el portal queda apagado (`portal_proofs`) hasta
  el texto sobre certificados médicos con tu abogado.
- **(implementación)** La T10 (revisión de seguridad de la parte B) está hecha. Quedan riesgos
  residuales aceptados en v1 (`docs/B14-DESIGN.md`, "Revisión de seguridad (T10)"): un antivirus
  de mail que abre el link y aprieta "Aprobar", el token de `/r/` en la query del GET de
  `/_serverFn/` (confirmar que Workers Logs / Logpush no guarden la URL completa), una
  invitación al portal reenviada a otra casilla, el MFA de owner/admin vinculados al aprobar
  desde el portal y `records:edit`.

### B18 — Cobertura del equipo

- ¿Los ingresos que todavía no empezaron bajan el porcentaje de cobertura (por defecto sí)?
- ¿Una fecha clave puede bloquear pedidos de autoservicio (solo tipos que descuentan saldo)? Con
  tu abogado (arts. 154 y 157).
- ¿Qué ve el empleado al pedir (nombre de la fecha clave y aviso genérico; `belowMinimum` con
  rate limit)? ¿Quién configura reglas y fechas clave (`absences:edit` u owner/admin)?
- ¿Auditar que alguien cargó o aprobó rompiendo la cobertura (por defecto no en v1)?
- ¿Mostrar la cobertura en la página de aprobación por mail `/r/$token` (por defecto no en v1;
  exige redefinir una RPC pública de B14)?
- **(implementación)** Tope del mapa en 6.000 celdas por pedido (el plan decía 15.000) por los
  10 ms de CPU de Workers Free; con Workers Paid se puede volver a subir.
- **(implementación)** El texto legal de "bloquear pedidos" en el formulario de fecha clave es
  provisorio: revisarlo con tu abogado.
- **(implementación)** ~~La T6 (aviso en la aprobación de B14) queda para cuando B14 parte B esté
  mergeado.~~ **Hecho** (#78, #79); la revisión de seguridad de B18 está en #102.

### B16 — Plantillas de documentos con PDF y firma

- Workers Paid: casi seguro necesario incluso para generar de a uno (la PoC y la T13 lo miden).
- ¿Fuente Unicode embebida (dependencia nueva) o solo WinAnsi con bloqueo de caracteres?
- Variables DNI y CUIL en el cuerpo (el PDF queda con esos datos en Storage), solo con
  `records:edit`.
- ¿Quién firma por la empresa un contrato? ¿Firma escaneada? Textos de los modelos HUMA y aviso
  de conformidad, con tu abogado (`DRAFT_LEGAL`).
- **(revisión)** Tope de 300 firmas por día (era 1.000); bloques solo con datos de empresa; sin
  vista previa HTML con datos reales; título solo con variables básicas; sin `sendSoon` en el
  lote; el lote vence a los 7 días y fija la versión; vencimiento mínimo de 2 días.
- Documentos generados por error: no se pueden anular en v1 (B3 no deja borrar del legajo).
- **(implementado, falta tu paso)** Medir CPU de generar un PDF en staging y activar Workers
  Paid; Resend Pro antes de lotes grandes a conformidad; smoke en staging tras el merge. La
  revisión de seguridad (T12) está hecha (#100). B15 y B17 ya están en `main`: **verificar** si
  ya se agruparon los lotes con B15 y las variables de convenio de B17.
- **(revisión de seguridad)** Un documento con DNI/CUIL enviado para conformidad ahora se
  descarga desde Documentos solo con `records:view` además de `documents:view` (alcance del
  legajo, como el guardado). Confirmalo o pedí `records:edit`.
- **(revisión de seguridad, a decidir)** El título de un documento generado suele llevar nombre y
  apellido (`{{nombre}} {{apellido}}`) y queda fijo en `generated_documents.title` (inmutable),
  `documents.name`, `employee_files.name`, el nombre del archivo y el mail ya enviado. Tras un
  cambio de identidad (B19, decisión 9, Ley 26.743) el nombre anterior sigue legible con
  `records:view`. Opciones: guardar en la base un título sin variables de identidad, o una
  redacción definer como `private.redact_identity_events`. Por ahora se mantiene.

### B15 — Recibos con firma masiva

- Con tu abogado: ¿la conformidad electrónica de HUMA alcanza para recibos (Res. 346/2019 frente
  a Ley 27.802, art. 38)? **Bloquea ofrecer recibos**: `PAYSLIPS_ENABLED` queda apagado en
  producción. Texto de consentimiento y pie de la constancia; firma en disconformidad (parte D).
- Carpeta Recibos del legajo: ¿`records:view` **y** `payslips:view` (por defecto) o alcanza con
  `records:view`? Ojo: sin backfill, quien tenga solo `records:view` deja de ver los recibos.
- ¿Quién anula un recibo firmado por la persona equivocada (`payslips:edit` + `records:edit` u
  owner/admin)?
- Conseguir 2 o 3 recibos reales anonimizados y saber qué sistema de liquidación usan los
  pilotos (Tango, Bejerman, Holistor, SAP); ¿el legajo de HUMA coincide con el de liquidación?
- Resend Pro (USD 20/mes) y Workers Paid antes de ofrecer recibos a empresas de más de ~50
  personas.

### B19 — Legajo 360 con línea de tiempo

- ¿HUMA guarda sueldos? Si no, se elimina la parte B. Si sí: ¿alcanza `payroll:edit` para
  verlos? ¿Monto cifrado (recomendado)?
- ¿Redactar los eventos de identidad viejos de `employment_lifecycle_events` (irreversible,
  rompe la inmutabilidad de esa tabla; Ley 26.743)?
- ¿Mostrar las invitaciones a encuestas por persona en el legajo (cambia la postura de B5)?
- ¿Cambios laborales con fecha futura en v1? ¿Reconstruir la historia previa o baseline con
  aviso de vista aproximada?
- **(revisión)** Cambios de nombre y género sin nombres de campo en la historia (marcador
  "identity"); `profile_updated` nunca retrofechado; lecturas de sueldo auditadas; la pestaña de
  sueldo necesita B22.
- Con tu abogado y contador: retención después de la baja, supresión a pedido (Ley 25.326, art.
  16), art. 80 y libro del art. 52 LCT.

### B20 — Pulsos de onboarding y buddy

- Con tu abogado: pulsos **identificados** como excepción a "sin encuestas no anónimas" de B5
  (los textos `DRAFT_LEGAL` frenan activarlos en clientes); retención de 24 meses; art. 92 bis
  LCT vigente.
- ¿Alerta al líder "check-in con temas para conversar" (por defecto apagada)? ¿Pulso al líder?
- ¿Mantener la encuesta anónima del primer mes junto al pulso del día 30?
- ¿Cifrar los comentarios? ¿Bloquear que un miembro con rol `leader` lea respuestas?
- ¿Asignación automática de buddy sin confirmación de RRHH (por defecto no)?
- Parte 2 implementada con esos valores por defecto. Falta de tu lado: aprobar los textos
  `DRAFT_LEGAL` (mails y aviso de la página `/p/`); sumar los pulsos a las secciones de
  privacidad y seguridad de las páginas legales; confirmar la cuota de Resend (un mail por pulso
  y recordatorio); medir el CPU del tick `onboarding.tick` en staging (si pasa el límite hace
  falta Workers Paid); smoke en staging (E2E T11) abriendo el link del pulso desde un navegador
  que ya pasó Access (PIN), sin excepción de Access para `/p/*` ni `/_serverFn/*` hasta B10 D.

### B21 — Passkeys y SSO

- Pasos U1 a U9 de `B21-passkeys-sso.md` ("Pasos tuyos"). Los primeros que bloquean: U1 (app de
  Google), U2 (app de Microsoft Entra con publisher verification, compartido con B8 parte B), U3
  (Workspace y tenant de prueba) y U4 (passkeys en Supabase staging); U5 (`AUTH_METHODS`) al
  mergear cada parte; U6 (dominio definitivo) antes de prender passkeys en producción.
- ¿Una passkey o un ingreso con Google/Microsoft cuentan como segundo factor para owner y admin?
  Por defecto no.
- ¿Cuentas personales de Microsoft? ¿Código por mail (parte E)? ¿Add-on de dominio propio de
  Supabase (USD 10/mes)? ¿12 h de edad máxima y 7 días de gracia para el SSO obligatorio?
- Seguridad (21 bis): ¿al vincular Google o Microsoft por primera vez a una cuenta existente se
  invalidan contraseña y passkeys? ¿"Olvidé mi contraseña" borra las passkeys? Por defecto sí.
- JIT y SAML esperan a que un cliente los pida (SAML necesita Supabase Pro).

### Calendario y onboarding (tanda calendario-onboarding, 2027-02)

- Tareas de un área: hoy las ve y completa **cualquier persona del área** (las áreas no tienen
  responsable en HUMA). ¿Agregamos un responsable por área para restringirlas a esa persona y
  mandarle el mail? Mientras tanto las tareas de área no se avisan por mail.
- El mail al responsable de una tarea (`onboarding_task_assigned`) está apagado por defecto en
  cada empresa: prenderlo en Ajustes → Onboarding → "Seguimiento de tareas" cuando quieras.
- Tareas viejas con el responsable escrito a mano (sin elegirlo de la lista) no aparecen en
  "Mis pendientes" de nadie (tampoco del área): RR.HH. tiene que volver a elegir la persona en la
  tarea. El editor lo avisa.
- Las tareas solo llegan a «Mis pendientes» cuando el checklist del ingreso está **guardado**.
  Hoy se guarda al editarlo o con "Guardar checklist" en Onboarding. ¿Lo creamos solo al dar de
  alta el ingreso? Necesita llevar la plantilla por defecto a la base (hoy vive en el código).
- Las tareas de la plantilla por defecto con responsable "IT / RRHH" o "RRHH" solo le llegan a
  alguien si la empresa tiene un área con ese nombre exacto.
- ~~¿Mandamos las de "Líder de área" al líder de la persona que ingresa?~~ **Resuelto
  (2026-12-11): van al jefe directo** de quien ingresa (portal, completar y mail). Si no tiene
  jefe directo cargado no le llegan a nadie hasta cargarlo; el editor de Onboarding lo avisa.
- El mail de tarea asignada y «Mis pendientes» son solo para personas con acceso al portal. A
  quien no tiene portal hay que invitarlo desde Legajos para que vea sus tareas.

### Landing y Personas — tanda de notas "personas-landing" (2026-12-11)

- **"Quiénes somos": decisión tuya, sin cambios en el código.** Hoy la sección nombra a "Tati y
  Ailu" (solo apodos, sin apellido, rol ni foto). Recomendación: **mantener nombres**, porque en
  un SaaS B2B chico los fundadores visibles generan confianza y encajan con "hecha por
  personas"; lo que resta seriedad son los apodos sueltos, no los nombres. Si se dejan, pasar a
  nombre y apellido, rol (por ejemplo "Cofundadora · People") y, si querés, foto profesional y
  link a LinkedIn, con el mismo formato para todas las personas (también para vos, si te sumás).
  Si preferís una marca impersonal, la alternativa es "El equipo de HUMA" con la historia en
  primera persona del plural y sin nombres. Para cualquiera de las dos: pasame los datos reales
  (nombres, roles, fotos, links) y el consentimiento de cada persona; no se inventa nada.
- **Footer y pie del login:** ahora dicen "© 2026 HUMA Teams". Confirmá si el titular del
  copyright debe ser la razón social (por ejemplo "HUMA Teams S.A.S.") cuando exista.
- **KPI "Variación" de Personas:** muestra las dos comparaciones (contra hace un mes y contra el
  mismo día del año anterior; "Sin datos del año anterior" si nadie había ingresado todavía).
  Si preferís otro período (trimestre, mes calendario cerrado), avisá.
- **Vista "Historial" de Personas:** se fusionó en "Todos" (incluye además los próximos ingresos;
  se filtran con Estado). Los links viejos `?view=history` abren "Todos".
