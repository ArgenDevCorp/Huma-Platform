# Datos externos con fuente (investigación del 2026-12-05)

Datos de proveedores, precios y normas que usan los bloques. Salen de documentación oficial
salvo donde dice "(fuente secundaria)". **Los precios y límites cambian: verificarlos en el link
antes de decidir o construir.** Lo legal es orientativo: lo decidís con tu abogado o contador.

Supuestos que la investigación corrigió:

- El PITR de Supabase **no** exige un add-on de compute.
- La Res. 1455/2011 de recibos digitales está **derogada** (Res. 346/2019). El cambio reciente
  vino por la **Ley 27.802**.
- **Lemon Squeezy** está cerrando: descartado.
- **Nager.Date** se mudó a `nagerholidays.com`.

## Mail (B4)

| Tema                 | Resend                                                                                                                                                                                                                                | Postmark                                                                                                                                                                                                     |
| -------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| Precio               | Free: 3.000/mes con tope de 100/día. Pro: USD 20/mes por 50k (USD 35 por 100k), sin tope diario; excedente USD 0,90 c/1.000. [Precios](https://resend.com/pricing)                                                                    | Free: 100/mes. 10k: USD 15 a 18 según plan. 50k: USD 55 a 66. Excedente USD 1,20 a 1,80 c/1.000. [Precios](https://postmarkapp.com/pricing.txt)                                                              |
| Webhooks             | **Firmados** (Svix: `svix-id`, `svix-timestamp`, `svix-signature`, sobre el body crudo). [Doc](https://resend.com/docs/dashboard/webhooks/verify-webhooks-requests)                                                                   | **Sin firma.** Se protegen con basic auth en la URL y lista de IPs; deduplicar por `MessageID`. Reintenta solo ante 5xx, 408, 429 o red. [Doc](https://postmarkapp.com/developer/webhooks/webhooks-overview) |
| Idempotencia         | Header `Idempotency-Key` (24 h; otro payload con la misma clave da 409). [Doc](https://resend.com/docs/dashboard/emails/idempotency-keys)                                                                                             | No tiene: hay que hacerla de nuestro lado. [Doc](https://postmarkapp.com/support/article/what-is-an-idempotency-key)                                                                                         |
| Lotes                | `POST /emails/batch`: hasta 100 mails, sin adjuntos. [Doc](https://resend.com/docs/api-reference/emails/send-batch-emails)                                                                                                            | `/email/batch`: hasta 500 mensajes y 50 MB. [Doc](https://postmarkapp.com/developer/api/email-api)                                                                                                           |
| SMTP (Supabase Auth) | `smtp.resend.com`, 465 o 587, usuario `resend`, contraseña = API key. [Doc](https://resend.com/docs/send-with-smtp)                                                                                                                   | `smtp.postmarkapp.com`, 587, token del servidor. [Doc](https://postmarkapp.com/developer/user-guide/send-email-with-smtp)                                                                                    |
| DNS                  | Cargar **exactamente** lo que muestre el panel (los dominios nuevos reciben CNAME `send.` y `rsend.`). DMARC `p=none` → `quarantine` → `reject`. [Doc](https://www.resend.com/docs/knowledge-base/what-if-my-domain-is-not-verifying) | DKIM TXT del panel + CNAME de return path `pm-bounces` → `pm.mtasv.net` (copiar el hostname literal del panel). [Doc](https://postmarkapp.com/support/article/1046-how-do-i-verify-a-domain)                 |
| Región               | Envía también desde São Paulo, pero los datos de la cuenta y los logs quedan en EE.UU. [Doc](https://resend.com/docs/dashboard/domains/regions)                                                                                       | Solo EE.UU. [Doc](https://postmarkapp.com/support/article/1218-gdpr-faq)                                                                                                                                     |

## Supabase (B4, B10)

- **SMTP de Auth:** el integrado manda 2 mails por hora. Con SMTP propio, el límite inicial es
  30 por hora y se puede subir en Auth → Rate Limits. Se configura en el panel o con
  `PATCH /v1/projects/{ref}/config/auth`. [Doc](https://supabase.com/docs/guides/auth/auth-smtp)
- **Otros límites de Auth:** OTP 1 cada 60 s por usuario; MFA challenge/verify 15 por minuto
  por IP (fijo). [Doc](https://supabase.com/docs/guides/auth/rate-limits)
- **MFA TOTP:** gratis en todos los planes. APIs `mfa.enroll`, `mfa.challenge`, `mfa.verify`,
  `getAuthenticatorAssuranceLevel`. El JWT trae `aal` (`aal1`/`aal2`). Para exigirlo en RLS, la
  política tiene que ser `as restrictive`. Dispositivo perdido: `auth.admin.mfa.deleteFactor`
  (cierra las sesiones del usuario). [TOTP](https://supabase.com/docs/guides/auth/auth-mfa/totp) ·
  [MFA](https://supabase.com/docs/guides/auth/auth-mfa) ·
  [deleteFactor](https://supabase.com/docs/reference/javascript/auth-admin-mfa-deletefactor)
- **Plan Pro:** desde USD 25/mes con USD 10 de compute incluidos (1 Micro). Incluye 100k MAU,
  8 GB de disco, 250 GB de egress y 100 GB de storage. [Precios](https://supabase.com/pricing)
- **PITR:** en Pro o superior, con cualquier compute. 7 días cuestan unos USD 100/mes, 14 días
  unos USD 200 y 28 días unos USD 400. Al activarlo se dejan de tomar los backups diarios. RPO
  de unos 2 minutos, y restaurar deja el proyecto sin servicio.
  **Los backups no incluyen los archivos de Storage**, solo su metadata.
  [Backups](https://supabase.com/docs/guides/platform/backups) ·
  [PITR](https://supabase.com/docs/guides/platform/manage-your-usage/point-in-time-recovery)
- **SAML:** desde Pro, con 50 MAU de SSO incluidos. **SCIM no está disponible.**
  [SAML](https://supabase.com/docs/guides/auth/enterprise-sso/auth-sso-saml)
- **Auth hooks:** Custom Access Token, Send Email y Before User Created están en Free y Pro. Los
  hooks HTTP vienen firmados con Standard Webhooks. [Doc](https://supabase.com/docs/guides/auth/auth-hooks)
- **API S3 de Storage:** `https://<ref>.storage.supabase.co/storage/v1/s3`. Sus claves saltean
  RLS: solo en el servidor. [Doc](https://supabase.com/docs/guides/storage/s3/authentication)

## Cloudflare (B4, B10)

- **Cron Triggers:** 5 por cuenta en Free y 1.000 en Paid. CPU de 10 ms en Free; en Paid,
  hasta 5 min para intervalos menores a 1 h. Corren en UTC: las 06:00 de Argentina son
  `0 9 * * *`. Un cambio tarda hasta 15 min. Prueba local en `/cdn-cgi/local/scheduled`.
  [Límites](https://developers.cloudflare.com/workers/platform/limits/) ·
  [Cron](https://developers.cloudflare.com/workers/configuration/cron-triggers/)
- **Entornos de wrangler:** `triggers` se hereda en cada `env.<nombre>` salvo que lo redefina.
  No se heredan vars, KV, R2, queues, services ni secrets. Declarar `ratelimits` en cada
  entorno. [Doc](https://developers.cloudflare.com/workers/wrangler/configuration/)
- **Queues:** en Paid, 1M de operaciones/mes y después USD 0,40 por millón; mensajes de hasta
  128 KB. [Precios](https://developers.cloudflare.com/queues/platform/pricing/) ·
  [Límites](https://developers.cloudflare.com/queues/platform/limits/)
- **Binding de rate limiting:** GA desde 09/2025. `ratelimits` con `period` de 10 o 60 s;
  `env.X.limit({ key })`. Es **aproximado**: cuenta por ubicación y con consistencia eventual.
  Para límites estrictos, usar Durable Objects (o nuestra tabla `private.rate_limit_hit`).
  [Doc](https://developers.cloudflare.com/workers/runtime-apis/bindings/rate-limit/)
- **Turnstile:** gratis, con 20 widgets y verificaciones ilimitadas. Verificación en
  `POST https://challenges.cloudflare.com/turnstile/v0/siteverify`; el token dura 300 s y sirve
  una sola vez. [Planes](https://developers.cloudflare.com/turnstile/plans/) ·
  [Validación](https://developers.cloudflare.com/turnstile/get-started/server-side-validation/)
- **R2:** USD 0,015/GB-mes, egress gratis; 10 GB gratis por mes.
  [Precios](https://developers.cloudflare.com/r2/pricing/). **Bucket locks** impiden borrar o
  sobrescribir por antigüedad o sin plazo.
  [Doc](https://developers.cloudflare.com/r2/buckets/bucket-locks/). No hay réplica continua
  oficial desde Supabase (Super Slurper copia una vez; Sippy copia a demanda): hace falta un
  job propio por cron.
- **Logpush:** solo en Workers Paid; 10M requests/mes incluidos.
  [Doc](https://developers.cloudflare.com/workers/observability/logs/logpush/)

## Pagos y facturación (B7)

- **Stripe** no opera con empresas argentinas (en LatAm solo Brasil y México).
  [Doc](https://stripe.com/global). Stripe Atlas arma una empresa en Delaware por USD 500.
  [Doc](https://docs.stripe.com/atlas)
- **Mercado Pago Suscripciones:**
  - `POST /preapproval_plan` y `POST /preapproval` (con `payer_email` obligatorio).
  - `PUT /preapproval/{id}` permite cambiar el monto: sirve para cobrar por asiento. No
    documenta restricciones.
  - Disponible en AR, BR, CL, CO, MX, PE y UY. Después de 3 cuotas rechazadas se da de baja.
  - Webhooks con firma `x-signature` (HMAC-SHA256 sobre
    `id:<data.id>;request-id:<x-request-id>;ts:<ts>;`). Hay que responder en menos de 22 s.
  - Los ejemplos solo usan ARS.
  - [Planes](https://www.mercadopago.com.ar/developers/es/reference/subscriptions/_preapproval_plan/post) ·
    [Suscripción](https://www.mercadopago.com.ar/developers/es/reference/subscriptions/_preapproval/post) ·
    [Cambio de monto](https://www.mercadopago.com.ar/developers/es/reference/subscriptions/_preapproval_id/put) ·
    [Webhooks](https://www.mercadopago.com.ar/developers/es/docs/subscriptions/additional-content/your-integrations/notifications/webhooks)
- **Cobrar en USD a clientes de afuera:**
  - **Paddle** acepta vendedores de Argentina; los medios de pago al vendedor no están
    confirmados. [Doc](https://www.paddle.com/help/legal/sanctions/which-countries-are-supported-by-paddle)
  - **Polar** (merchant of record) incluye Argentina como país de cobro.
    [Doc](https://polar.sh/docs/merchant-of-record/supported-countries)
  - **dLocal Go** liquida en moneda local. [Doc](https://dlocalgo.com/en/coverage)
  - **Lemon Squeezy** cierra: deja de procesar pagos el 31/03/2027.
    [Doc](https://www.lemonsqueezy.com/blog/saying-goodbye-to-lemon-squeezy)
- **ARCA:**
  - Factura electrónica por WSFEv1 (A, B, C, M), WSFEXv1 (E, exportación) o WSMTXCA (con
    ítems). [Doc](https://www.afip.gob.ar/ws/documentacion/ws-factura-electronica.asp)
  - Manual v4.8:
    - `CondicionIVAReceptorId` es obligatorio (RG 5616).
    - Los puntos CAEA quedan solo para contingencia: usar CAE en línea.
    - Si se cobra en moneda extranjera, `MonCotiz` tiene que ser la cotización ARCA del día
      hábil anterior (`FEParamGetCotizacion`).
    - [Manual](https://www.afip.gob.ar/ws/documentacion/manuales/manual-desarrollador-ARCA-COMPG.pdf)
  - Intermediarios con API REST:
    - Afip SDK: Free con 1 CUIT y 10 comprobantes; Pro USD 25 con 10 CUITs y 100 comprobantes.
      [Precios](https://afipsdk.com/pricing/)
    - TusFacturas.app (en ARS). [Precios](https://www.tusfacturas.app/precios.html)
- **Tipo de cambio:**
  - API pública del BCRA (`/estadisticascambiarias/v1.0/Cotizaciones`).
    [Doc](https://www.bcra.gob.ar/archivos/Catalogo/Content/files/pdf/estadisticascambiarias-v1.pdf)
  - DolarApi. [Doc](https://dolarapi.com/docs/argentina/operations/get-dolar-oficial.html)
  - Para facturar vale la de ARCA.

## Firma electrónica (B6)

- **Ley 25.506:** la firma digital requiere un certificador licenciado y se presume auténtica.
  Si se desconoce una firma electrónica, quien la invoca tiene que probarla.
  [Texto](https://www.argentina.gob.ar/normativa/nacional/ley-25506-70749/texto). El Decreto
  743/2024 habilita la validación de identidad a través de Autoridades de Registro (base de la
  firma remota). [BO](https://www.boletinoficial.gob.ar/detalleAviso/primera/312489/20240820)
- **Recibos de sueldo:**
  - La **Res. 346/2019** derogó la 1455/2011. Permite el recibo digital firmado digitalmente
    por empleador y trabajador, que puede firmar en disconformidad.
    [BO](https://www.boletinoficial.gob.ar/detalleAviso/primera/207708/20190517)
  - La **Ley 27.802** (BO 06/03/2026):
    - Art. 38: constancia de entrega en papel o con firma "digital o electrónica".
    - Art. 40: los recibos digitalizados tienen la misma validez y se conservan 2 años
      (laboral) y 10 años (previsional).
    - [BO](https://www.boletinoficial.gob.ar/detalleAviso/primera/339128/20260306)
  - El **Decreto 407/2026** fija un modelo único de recibo; su anexo no se leyó.
    [BO](https://www.boletinoficial.gob.ar/detalleAviso/primera/342620/20260601)
  - **Sin confirmar:** cómo conviven la Res. 346/2019 y la Ley 27.802, y si sigue siendo
    obligatoria la firma del trabajador. Es una pregunta para tu abogado.
- **Proveedores:**

  | Proveedor    | Webhooks                                    | Precio                                                                                                    |
  | ------------ | ------------------------------------------- | --------------------------------------------------------------------------------------------------------- |
  | DocuSign     | **HMAC-SHA256** en `X-DocuSign-Signature-*` | Planes API desde USD 50/mes (40 sobres). [Precios](https://ecom.docusign.com/plans-and-pricing/developer) |
  | Dropbox Sign | **HMAC** (`event_hash`)                     | Verificar. [Precios](https://sign.dropbox.com/products/dropbox-sign-api/pricing)                          |
  | ZapSign      | Sin firma; permite headers propios          | Por documento. [Precios](https://zapsign.co/es/pricing)                                                   |
  | Signaturit   | Sin firma; solo filtro por IP               | Sandbox gratis. [Doc](https://docs.signaturit.com/api/latest)                                             |
  | Adobe Sign   | Sin HMAC; valida el client id en un header  | Verificar. [Doc](https://helpx.adobe.com/sign/web/developers/webhooks/overview.html)                      |

- **Certificadores licenciados** (firma digital): ONTI, Modernización-PFDR (gratis, solo
  personas y PDF), Encode, Lakaut, Box Custodia y Digilogix.
  [Lista](https://www.argentina.gob.ar/certificadores-licenciados). La licencia de ONTI figuraba
  hasta el 12/11/2026: verificar. No se encontró una API pública de firma remota documentada en
  ninguno.

## Integraciones (B8)

- **Google Workspace:** suspender con `PUT .../admin/directory/v1/users/{userKey}` y
  `{"suspended": true}`; cerrar sesiones con `POST .../users/{userKey}/signOut`. Requiere una
  cuenta de servicio con domain-wide delegation, que habilita un super admin del cliente (puede
  tardar hasta 24 h).
  [Users](https://developers.google.com/workspace/admin/directory/reference/rest/v1/users) ·
  [Delegación](https://developers.google.com/workspace/admin/directory/v1/guides/delegation)
- **Microsoft Graph:** `PATCH /users/{id}` con `{"accountEnabled": false}`
  (User.EnableDisableAccount.All) y `POST /users/{id}/revokeSignInSessions`. Consentimiento de
  admin por tenant. **Sin publisher verification no se pueden consentir apps multi-tenant
  nuevas.** [Update](https://learn.microsoft.com/en-us/graph/api/user-update?view=graph-rest-1.0) ·
  [Revoke](https://learn.microsoft.com/en-us/graph/api/user-revokesigninsessions?view=graph-rest-1.0) ·
  [Publisher](https://learn.microsoft.com/en-us/entra/identity-platform/publisher-verification-overview)
- **Feeds ICS:** Google los refresca cada unas 12 h y Outlook cada 3 a 4 h, con casos de hasta
  24 h; no se puede forzar (fuentes secundarias).
- **Feriados:**
  - ArgentinaDatos (`/v1/feriados/{año}`) **cubre solo 2016 a 2026**.
    [Doc](https://argentinadatos.com/docs/operations/get-feriados.html)
  - Nager, ahora en `nagerholidays.com` (`/api/v4/Holidays/{CC}/{Year}`, "sin rate limits"),
    cubre AR y 9 países más de LatAm. [Doc](https://nagerholidays.com/api)
  - **Uso en B17:** la fuente de verdad es `supabase/holidays/AR.json`, cargado a mano con fuente
    oficial. ArgentinaDatos solo sirve para controlar (`bun run holidays:check`). Nager no se
    usa en v1: no trae las fechas provinciales ni los no laborables.
- **Verificación OAuth de Google:**
  - Scopes sensibles: unos 3 a 5 días hábiles, con video demo y política de privacidad en un
    dominio verificado.
  - Sin verificar, la app tiene un tope de 100 usuarios.
  - [Doc](https://developers.google.com/identity/protocols/oauth2/production-readiness/sensitive-scope-verification)

## Observabilidad y headers (B10)

- **Sentry:**
  - La guía oficial de TanStack Start + Cloudflare usa `@cloudflare/vite-plugin` y
    `@tanstack/react-start` ≥ 1.169.0. HUMA usa Nitro `cloudflare-module` y 1.168.
    [Guía](https://docs.sentry.io/platforms/javascript/guides/tanstackstart-react/manual-setup/cloudflare/)
  - Con Nitro hay que usar `@sentry/cloudflare` a mano.
    [Issue #20038](https://github.com/getsentry/sentry-javascript/issues/20038)
  - Plan gratis: 5k errores por mes. [Precios](https://sentry.io/pricing/)
- **CSP con nonce:** el router acepta `ssr.nonce` y `HeadContent`/`Scripts` lo aplican
  ([PR #5287](https://github.com/TanStack/router/pull/5287)). El nonce también está expuesto en
  `headers()` ([PR #6359](https://github.com/TanStack/router/pull/6359)). Verificar que la
  versión instalada incluye los dos.

## Sin confirmar (no construir encima sin verificar)

- **Mercado Pago:** cobro en USD desde cuentas argentinas, restricciones al cambiar el monto,
  `notification_url` en preapproval, idempotencia en `/preapproval`.
- **Cloudflare:** precio del binding de rate limiting y si se hereda entre entornos.
- **Medios de cobro para vendedores argentinos:** Paddle y Payoneer.
- **Recibos:** convivencia entre la Res. 346/2019 y la Ley 27.802; anexos del Decreto 407/2026;
  requisitos de CABA y las provincias.
- **Firma remota:** APIs de los certificadores licenciados.
- **ICS:** los intervalos de refresco (vienen de fuentes secundarias).
- **Sentry:** funcionamiento con Nitro `cloudflare-module`.
