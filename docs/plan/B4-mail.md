# B4. Mail transaccional, cola de envíos y tareas programadas

**Objetivo:** que la app mande mails de verdad desde un dominio propio: invitaciones, "olvidé mi
contraseña", recordatorios de documentos, aviso a RR.HH. cuando llega un preboarding,
plantillas enviadas desde la app y saludos automáticos. Que cada envío quede registrado, se
reintente si falla y respete rebotes y quejas. Y tener un cron confiable para todo lo
programado (B5 en adelante lo usa).

**Depende de:** B3 mergeado. B9 recomendado: el nombre visible y el logo de la empresa salen de
ahí.
**Rama:** `feat/b4-mail`.

## Estado actual (relevado el 2026-12-05 sobre `main`)

- **No sale ningún mail desde el código de HUMA.** Lo que parece un envío abre la ventana de
  redacción de Gmail en otra pestaña:
  - plantillas (`src/components/use-template-dialog.tsx`, "Abrir en Gmail");
  - acciones de mail del calendario (`src/routes/dashboard.calendar.tsx`, con el destinatario
    vacío);
  - recordatorio de firma (`src/routes/dashboard.documents.tsx`: abre Gmail y después registra
    el recordatorio en la base; el toast dice "Recordatorio enviado");
  - "hablar con ventas" y ayuda en Administración (`src/routes/dashboard.admin.tsx`), hacia
    `opsbyhuma@gmail.com`.
- **Invitaciones:** el admin copia el link y lo manda por su cuenta
  (`src/server/invitations/`; el token se genera en `tokens.ts`).
- **"Olvidé mi contraseña":** usa `resetPasswordForEmail` de Supabase Auth con redirect a
  `/auth/reset-password`. Sin SMTP propio, Supabase usa su servidor de mail por defecto, que
  tiene límites muy bajos (ver "Proveedor"): en la práctica no sirve para clientes.
- **Formulario de contacto de la landing** (`src/lib/contact.functions.ts`): server function
  pública sin captcha ni rate limit. Envía a través del gateway de conectores de Lovable
  (variables `LOVABLE_API_KEY`, `GOOGLE_MAIL_API_KEY`, `GOOGLE_SHEETS_API_KEY`): agrega una fila
  a una planilla de Google fija y manda un Gmail a `opsbyhuma@gmail.com`. No tiene casilla de
  consentimiento. "Agendar demo" solo cambia el estado local (el día elegido nunca se envía),
  pero el texto dice "¡Reunión confirmada!" y "Te enviamos la invitación por mail".
- **Plantillas de mail:** 14 plantillas y 3 "modelos HUMA" en `localStorage`
  (`huma-email-templates`, sin separar por empresa), con 13 variables en español (`{{nombre}}`,
  `{{empresa}}`, `{{enlace_encuesta}}`, …). `{{empresa}}` sale del `huma-company-name` del
  navegador, no de la organización. La plantilla de cumpleaños dice "Saludo de cumpleaños
  automático", pero no hay nada automático.
- **Notificaciones:** B3 agregó `org_notifications` (solo el tipo `preboarding_submitted`), que
  se ven en la campana. No hay mails.
- **Tareas programadas:** no existen. Nada vence ni se recuerda solo.
- **Deploy:** el paso de secrets de `.github/workflows/deploy.yml` arma a mano un JSON con los 3
  secrets de Supabase y corre `wrangler secret bulk`. Hay que generalizarlo para los secrets
  nuevos.
- **Local:** `supabase/config.jsonc` tiene `site_url` `http://127.0.0.1:3000` y un límite de 2
  mails de Auth por hora.

## Proveedor y costos

Detalle y links en [`fuentes-externas.md`](./fuentes-externas.md#mail-b4). Resumen:

| Criterio               | Resend                                                           | Postmark                                       |
| ---------------------- | ---------------------------------------------------------------- | ---------------------------------------------- |
| Precio para empezar    | Gratis hasta 3.000/mes (tope de 100/día); Pro USD 20/mes por 50k | Gratis hasta 100/mes; 10k desde USD 15/mes     |
| Webhooks               | Firmados (Svix)                                                  | Sin firma: basic auth en la URL y lista de IPs |
| Idempotencia           | Nativa (`Idempotency-Key`)                                       | Hay que hacerla nosotros                       |
| SMTP para Supabase     | Sí                                                               | Sí                                             |
| Dónde quedan los datos | EE.UU. (envía también desde São Paulo)                           | EE.UU.                                         |

**Recomendación: Resend.** Firma los webhooks, que es lo que pide la regla del brief
(verificar la firma antes de parsear). Trae idempotencia nativa. El plan gratis alcanza para
staging y el Pro cuesta menos a 50k mails. Con Postmark también se puede: el webhook se protege
con basic auth y, antes de cambiar nada, se consulta el estado por su API.

Otros datos que condicionan el diseño:

- **Supabase Auth:** con su SMTP integrado manda solo 2 mails por hora. Con SMTP propio
  arranca en 30 por hora y se puede subir.
- **Cloudflare:** el plan gratis de Workers da 5 Cron Triggers por cuenta y 10 ms de CPU por
  invocación. Para el cron y la cola conviene Workers Paid (verificar el precio).
- **Costo estimado del piloto** (pocas empresas): USD 0 en mail con el plan gratis, más el plan
  de Workers.

## Decisiones (vinculantes para las tareas)

1. **Subdominio propio para mails transaccionales** (por ejemplo `mail.<dominio>`), con SPF,
   DKIM y DMARC (empezar con `p=none` y reportes, pasar a `quarantine` después de dos semanas
   limpias). El remitente es `"<Nombre visible de la empresa> vía HUMA" <no-reply@mail.<dominio>>`
   y el `Reply-To` es el mail de RR.HH. que configure la empresa (B9 suma ese campo; si no hay,
   sin `Reply-To`).
2. **Cola de envíos en la base** (`email_outbox`). Toda funcionalidad encola en la **misma
   transacción** que su cambio de negocio (dentro de la RPC), y un proceso aparte envía. Después
   de encolar, la server function intenta enviar en el momento (`waitUntil`) para que los mails
   urgentes, como una invitación o un reset, no esperen al cron. El cron reintenta con espera
   creciente (1, 5, 30 min, 2 h, 12 h) y marca `failed` después de 5 intentos.
3. **Ningún token en claro en la base, ni siquiera en la cola.** Los links con token que viajan
   por mail se **derivan** al momento de enviar:
   `token = base64url(HMAC-SHA256(LINK_SIGNING_SECRET, "<propósito>:<id de fila>:<nonce>"))`.
   La fila guarda el `nonce` (16 bytes aleatorios) y `token_hash = sha256(token)` para buscarla
   cuando llega el link. Rotar el link es cambiar el nonce. Sin el secret del Worker, quien lea
   la base o un backup no puede armar un link válido. Se aplica a invitaciones, preboarding,
   encuestas (B5) y firma (B6). Los flujos que hoy muestran el link para copiar lo siguen
   pudiendo mostrar, porque se recalcula.
4. **Auth de Supabase con SMTP propio:** "olvidé mi contraseña" (y cualquier mail de Auth) sale
   por el SMTP del proveedor con plantillas en español. `site_url` y las URLs de redirect quedan
   configuradas por ambiente (local, staging, producción). Las **invitaciones** las sigue
   generando HUMA, con sus tokens y su flujo, y se envían por la cola, no por el "invite" de
   Supabase.
5. **Staging nunca manda mails a gente real:** en staging solo se envía a una lista de
   permitidos (`EMAIL_ALLOWLIST`, por ejemplo `*@sekai.com.ar` y tus direcciones). El resto
   queda como `suppressed_env`. En **todos** los ambientes se descartan los dominios reservados
   (`example.com`, `.test`, `.invalid`, `.example`, `.localhost`) y los mails de las personas de
   demo, porque rebotarían y dañarían la reputación del dominio.
6. **Solo se manda a destinatarios de la empresa:** las plantillas y automatizaciones solo
   pueden mandar a empleados o miembros de la organización (por id, nunca a una dirección
   escrita a mano). Así la app no puede usarse para mandar spam a terceros.
7. **Rebotes y quejas:** el webhook del proveedor alimenta una lista de supresión por dirección.
   A una dirección suprimida no se le vuelve a enviar, y la pantalla lo muestra.
8. **Límites:** tope diario de envíos por empresa (configurable por plan en B7) y por
   destinatario, para cuidar la reputación del dominio.
9. **Webhooks en una ruta propia** (`/api/webhooks/email`), no en una server function: verifica
   la firma antes de parsear (Svix en Resend; si fuera Postmark, basic auth en la URL),
   rechaza timestamps viejos y guarda el id del evento con `unique`.
   Esa ruta, y solo esa, queda fuera de Cloudflare Access (con una aplicación de Access de tipo
   bypass para ese path). No sirve abrir `/_serverFn/`, porque lo comparten todas las server
   functions.
10. **Cron:** primero una prueba de concepto con resultado sí/no (T0): `scheduledTasks` de
    Nitro (o el hook `cloudflare:scheduled`) desplegado con `--env staging`. Según la
    documentación de wrangler, `triggers` se hereda en cada entorno salvo que se redefina, pero
    el `wrangler.json` lo genera Nitro, así que hay que probarlo. Los crons corren en UTC. Si falla, la
    alternativa es un Worker chico aparte (`huma-cron`) con Cron Trigger, que llama a un
    endpoint interno de la app autenticado con un secret compartido. Una sola entrada de cron
    por minuto despacha las tareas: vaciar la cola, recordatorios, cierres de B5, saludos,
    barrido de archivos huérfanos (B3) y purgas de retención.
11. **Plantillas en la base por empresa.** Las variables en español (`{{nombre}}`, …) se
    mantienen como sintaxis visible para el usuario. Se renderizan con escape HTML (nunca HTML
    crudo del usuario) y en un layout simple con el logo de la empresa (URL pública de B9).
12. **El formulario de contacto sale de Lovable:** los leads se guardan en una tabla interna de
    HUMA y se avisa a tu casilla por la cola. Tiene Turnstile, rate limit, un campo trampa y una
    casilla de consentimiento con link a privacidad. La confirmación al que escribe es un texto
    fijo, sin nada de lo que escribió. "Agendar demo" manda el día y la franja elegidos dentro
    del lead, y el texto deja de decir "confirmada".
13. **Retención:** el cuerpo renderizado de un mail no se guarda. La fila de la cola guarda la
    plantilla, los ids y el resultado, y la dirección de destino se borra a los 90 días.

## Contrato de datos (borrador; la T1 lo cierra)

```text
email_outbox        id, organization_id (null para mails de sistema), kind (invitation |
                    password_reset_notice | document_reminder | preboarding_submitted |
                    template | automation | survey_* | lead_notification | ...),
                    template_key, recipient_type (employee | member | system),
                    recipient_id, to_address, params jsonb (ids, nunca tokens ni datos
                    sensibles), link_ref (tabla, id, propósito, para derivar el token),
                    status (queued | sending | sent | failed | suppressed | suppressed_env),
                    attempts, next_attempt_at, provider_message_id, last_error_code,
                    idempotency_key unique, created_at, sent_at
                    sin select para authenticated; RPC de lectura para owner/admin
                    (historial de envíos de su empresa, sin cuerpo)
email_events        id, provider_event_id unique, outbox_id, type (delivered | bounced |
                    complained | opened...), payload mínimo, received_at
email_suppressions  address (normalizada), reason, source_event, created_at
email_templates     id, organization_id, key, name, subject, body, kind (original | copy |
                    huma), archived_at, created_by, updated_at; select: templates:view
email_automations   organization_id, type (birthday | anniversary | first_month |
                    document_reminder | preboarding_submitted_hr), enabled, template_id,
                    send_hour_local, options jsonb
public_leads        id, form, nombre, mail, empresa, país, teléfono, plan, extras jsonb,
                    consent_at, ip_hash, created_at (sin organización; solo service role)
```

Helpers de servidor nuevos: `src/server/email/` (transporte del proveedor, transporte de
desarrollo, render, cola, cron, webhook) y `src/server/links/` (`deriveLinkToken`,
`hashLinkToken`, con tests de vectores fijos).

## Tareas

### T0. Pruebas de concepto — esfuerzo medio, con pasos tuyos

1. **Cron en staging (sí/no):** una tarea de Nitro que escribe una fila en una tabla de
   prueba cada minuto, desplegada en staging. Resultado: si corre, con evidencia de 5 minutos de
   filas; si no, el error y la prueba de la alternativa (`huma-cron`).
2. **Webhook detrás de Access:** crear la aplicación de bypass solo para `/api/webhooks/email`
   en staging (lo hacés vos en Cloudflare Zero Trust, con los pasos que prepara el agente) y
   comprobar que el resto del dominio sigue protegido.
3. **Dominio y proveedor:** el agente prepara la lista de registros DNS (SPF, DKIM, DMARC,
   retorno) y vos los cargás en Cloudflare DNS y verificás el dominio en el proveedor.

### T1. Migración y pgTAP — en paralelo con T2, esfuerzo alto (no bajar)

Tablas del contrato. RPCs para encolar desde las funciones existentes (`issue_invitation`,
`remind_document`, `preboarding_submit`, …) en la misma transacción. Tests: aislamiento, nadie
lee la cola directo, idempotencia, supresión, que una plantilla solo se pueda mandar a ids de la
propia empresa, purga a los 90 días.

### T2. Núcleo de mail — en paralelo con T1, esfuerzo alto

Transporte del proveedor y transporte `dev` (no envía: deja el mail renderizado en una página
solo de desarrollo, o en el Mailpit del stack local si su API lo permite); render con escape;
derivación de links; envío inmediato con `waitUntil` y reintentos por cron; webhook con
verificación de firma; lista de supresión; allowlist de staging; topes por empresa y
destinatario. Tests unitarios de todo lo puro, y una prueba contra el modo de pruebas del
proveedor.

### T3. Auth e invitaciones por mail — después de T1 y T2, esfuerzo alto

1. Invitar manda el mail (con opción "copiar link" como hoy). Reenviar invitación.
2. SMTP propio en Supabase Auth: en local con `config.jsonc`; en staging y producción lo cargás
   vos en el panel de Supabase (o por la Management API con el access token del repo). Plantillas
   de Auth en español. `site_url` y redirects por ambiente.
3. Probar "olvidé mi contraseña" de punta a punta en staging con tu cuenta.

### T4. Plantillas y envíos desde la app — después de T2, esfuerzo medio

Plantillas desde la base (migrar las 14 + 3 de HUMA como catálogo y copiar a la empresa al
usarlas); "Enviar" por la cola desde el diálogo de plantillas, con "Copiar" como alternativa;
mails del calendario por la cola a destinatarios elegidos de la empresa; recordatorio de firma
real; historial de envíos visible para owner/admin. Sumar `huma-email-templates` a la limpieza
legacy.

### T5. Automatizaciones — después de T2, esfuerzo medio

Cumpleaños, aniversarios y primer mes en la zona horaria de la empresa y a la hora elegida;
aviso por mail a RR.HH. cuando llega un preboarding (miembros con `onboarding:view` que lo
activen); recordatorio automático de firma a los N días. Pantalla de configuración para
owner/admin (desactivadas por defecto).

### T6. Formulario de contacto — esfuerzo alto (endpoint público)

Tabla de leads, Turnstile (verificado en el servidor), rate limit por IP, campo trampa,
consentimiento, aviso a tu casilla por la cola. Borrar el gateway de Lovable y sus tres
variables. Corregir "Agendar demo" (claves nuevas de texto).

### T7. Limpieza — esfuerzo bajo

Reemplazar los links de Gmail que quedan y `opsbyhuma@gmail.com` por direcciones del dominio
propio (cuando existan, B10). Ajustar los textos que ahora son verdad o dejaron de serlo.

### T8. Secrets en el deploy — coordinador, esfuerzo medio

Generalizar el paso de `deploy.yml` para que tome una lista de secrets por ambiente
(`EMAIL_API_KEY`, `EMAIL_WEBHOOK_SECRET`, `LINK_SIGNING_SECRET`, `TURNSTILE_SECRET_KEY`,
`EMAIL_ALLOWLIST`, …) y avise cuáles faltan. Los valores los cargás vos con
`gh secret set --env staging` (nunca por el chat).

### T9. Prueba de punta a punta — esfuerzo medio

En staging, con la allowlist: invitar a una cuenta tuya con alias, aceptar; "olvidé mi
contraseña"; mandar una plantilla a un empleado de prueba con mail permitido; forzar un rebote
(dirección de prueba de rebote del proveedor) y ver la supresión; revisar en "mostrar original"
de Gmail que SPF, DKIM y DMARC den `pass`.

### T10. Revisión de seguridad — dos agentes en paralelo, esfuerzo alto (no bajar)

- **Enfoque 1, abuso del envío:** uso de la app como relay de spam, inyección de headers, HTML
  o links en plantillas y variables, derivación y vencimiento de los links, webhook falsificado
  o repetido, allowlist de staging, formulario de contacto (bots, relleno, Turnstile).
- **Enfoque 2, datos y operación:** qué queda guardado y cuánto tiempo (PII en la cola y los
  eventos), autenticación del cron y de los endpoints internos, alcance del bypass de Access,
  topes, qué pasa si el proveedor cae, secretos en logs.

### T11. Cierre — coordinador

PR, CI, merge, staging. Actualizar `docs/DATA.md` y `docs/AUTH.md` (invitaciones y reset por
mail).

## Decisiones tuyas

| Decisión                                                                                                  | Para                 |
| --------------------------------------------------------------------------------------------------------- | -------------------- |
| Proveedor de mail (ver "Proveedor y costos")                                                              | Antes de T0          |
| Dominio: comprar uno de marca para HUMA o usar `sekai.com.ar` (cambiarlo después cuesta reputación y DNS) | Antes de T0          |
| Casillas propias para ventas, soporte y legales (reemplazan `opsbyhuma@gmail.com`)                        | Antes de T7          |
| ¿Saludos automáticos activados por defecto en empresas nuevas?                                            | T5 (por defecto, no) |
