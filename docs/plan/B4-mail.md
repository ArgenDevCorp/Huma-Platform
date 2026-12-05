# B4. Mail transaccional, cola de envíos y tareas programadas

**Objetivo:** que la app mande mails de verdad desde un dominio propio: invitaciones, "olvidé mi
contraseña", recordatorios de documentos, aviso a RR.HH. cuando llega un preboarding,
plantillas enviadas desde la app y saludos automáticos. Que cada envío quede registrado, se
reintente si falla y respete rebotes y quejas. Y tener un cron confiable para todo lo
programado (B5 en adelante lo usa).

**Depende de:** B3 (hecho, #10). B9 recomendado: el nombre visible y el logo de la empresa salen de
ahí.
**Ramas:** una por tarea, cada una con su PR a `main` (ver "Orden y deploy" en Tareas).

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
   por mail se **derivan**:
   `token = base64url(HMAC-SHA256(LINK_SIGNING_SECRET, "<propósito>:<nonce>"))`.
   - El servidor genera el `nonce` (16 bytes aleatorios), calcula el token y
     `token_hash = sha256(token)`, y la RPC guarda los dos. El id de la fila **no** entra en la
     cuenta: así el hash se calcula antes de que la fila exista. El nonce ya hace único cada
     link y el propósito separa los usos.
   - Al enviar, el proceso de la cola lee el nonce de la fila (`link_ref`) y recalcula el token.
     Cuando llega el link se busca por `token_hash`, igual que hoy.
   - Revocar sigue siendo `revoked_at`, como hoy en invitaciones y preboarding. Un link nuevo
     trae nonce y hash nuevos.
   - Sin el secret del Worker, quien lea la base o un backup no puede armar un link válido.
   - Se aplica a invitaciones, preboarding, encuestas (B5) y firma (B6). Los flujos que hoy
     muestran el link para copiar lo siguen pudiendo mostrar, porque se recalcula.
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

## Contrato de datos (borrador; la T0 lo congela en `docs/B4-DESIGN.md`)

```text
email_outbox        id, organization_id (null para mails de sistema), kind (invitation |
                    preboarding_link | document_reminder | preboarding_submitted | template |
                    automation | survey_* | lead_notification | ...), template_key,
                    recipient_type (employee | member | system), recipient_id, to_address,
                    params jsonb (ids, nunca tokens ni datos sensibles), link_ref (tabla, id y
                    propósito, para derivar el token al enviar), status (queued | sending |
                    sent | failed | suppressed | suppressed_env), attempts, next_attempt_at,
                    provider_message_id, last_error_code, idempotency_key unique, created_at,
                    sent_at
                    sin select para authenticated; RPC de lectura para owner/admin
                    (historial de envíos de su empresa, sin cuerpo)
email_events        id, provider_event_id unique, outbox_id, type (delivered | bounced |
                    complained | ...), payload mínimo, received_at
email_suppressions  address (normalizada), reason, source_event, created_at
email_templates     id, organization_id, key, name, subject, body, kind (original | copy |
                    huma), archived_at, created_by, updated_at; select: templates:view
email_automations   organization_id, type (birthday | anniversary | first_month |
                    document_reminder | preboarding_submitted_hr), enabled, template_id,
                    send_hour_local, options jsonb
public_leads        id, form, first_name, last_name, email, company, country, phone, plan,
                    employees, extra jsonb, consent_at, ip_hash, created_at
                    (sin organización; solo service role)
invitations         + token_nonce (links derivados, decisión 3)
preboarding_links   + token_nonce (links derivados, decisión 3)
```

Helpers de servidor nuevos: `src/server/email/` (transporte del proveedor, transporte de
desarrollo, render, cola, cron, webhook) y `src/server/links/` (`deriveLinkToken`,
`hashLinkToken`, con tests de vectores fijos).

Hoy una invitación se crea con un `insert` con la clave secreta en
`src/server/invitations/service.ts`, no con una RPC. Para encolar el mail en la misma
transacción hace falta una RPC nueva (solo service role) que inserte la invitación y la fila de
la cola juntas.

## Tareas

### Orden y deploy

El deploy a staging sale solo de `main` y además aplica las migraciones (`supabase db push`).
Por eso B4 **no** se prueba desplegando una rama: se mergea por partes, cada tarea con su PR, y
cada merge deja `main` funcionando.

1. **T0** (contrato y pruebas) y **T9** (secrets en el deploy).
2. **T1 y T2** en paralelo. La migración es compatible con el código actual y el núcleo no
   manda nada hasta que alguien lo llama.
3. **T3, T4, T5 y T7** en paralelo; cada una se mergea cuando termina.
4. **T6** (después de T5) y **T8** (al final).
5. **T10** (punta a punta en staging) y **T11** (seguridad), antes de producción. **T12**
   cierra.

Los archivos exclusivos de abajo son la propuesta: T0 los confirma o ajusta contra el código del
momento (B9 cambia antes la pantalla de Administración). Ninguna tarea crea un namespace de
traducción nuevo; si hace falta uno, lo define T0.

### T0. Contrato y pruebas de concepto — esfuerzo alto, con pasos tuyos

Escribir `docs/B4-DESIGN.md`, que congela:

- el nombre de la migración, las columnas y constraints finales;
- las firmas de las RPCs (incluido el cambio de `issue_preboarding_link` para recibir nonce y
  hash);
- los archivos exclusivos de cada tarea.

Pruebas de concepto, cada una con resultado sí/no y evidencia:

1. **Cron en staging:** una tarea de Nitro (`scheduledTasks` o el hook `cloudflare:scheduled`)
   que solo escribe una línea en el log cada minuto, sin tablas ni migraciones.
   - Se despliega la rama de la prueba con
     `gh workflow run deploy.yml --ref <rama> -f target=staging`, si el environment `staging`
     lo permite (verificar en Settings → Environments).
   - Evidencia: 5 minutos de ejecuciones en el panel de Cloudflare (eventos del Cron Trigger de
     `huma-web-staging`) o en `wrangler tail`.
   - Al terminar, volver a desplegar `main` (`--ref main`).
   - Si no corre: el error y la prueba de la alternativa (`huma-cron`).
2. **Ruta de servidor para webhooks bajo Nitro:** una ruta de TanStack Start con handlers (el
   repo todavía no tiene ninguna; con la convención de nombres con puntos, por ejemplo
   `src/routes/api.webhooks.email.ts`) que lea el **body crudo**, que hace falta para verificar
   la firma. Confirmar que `csrfMiddleware` no la bloquea (su filtro es solo `serverFn`) y que
   el límite de subida de B3 la deja pasar.
3. **`waitUntil` desde una server function** con Nitro `cloudflare-module`: cómo se llega al
   contexto de ejecución. Si no se puede, el envío inmediato se hace con un `await` con timeout
   corto y el cron queda de respaldo.
4. **Bypass de Access** solo para `/api/webhooks/email` en staging. Lo creás vos en Cloudflare
   Zero Trust, con los pasos que prepara el agente. No hace falta desplegar nada: con
   `curl -i`, esa ruta tiene que llegar a la app (un 404 de la app, no la pantalla de Access) y
   `/dashboard` tiene que seguir pidiendo Access.
5. **Dominio y proveedor:** el agente prepara la lista de registros DNS (SPF, DKIM, DMARC y
   retorno, los que muestre el panel del proveedor). Vos los cargás en Cloudflare DNS y
   verificás el dominio en el proveedor.

Las pruebas no quedan en `main`: se borran o quedan en una rama aparte.

### T1. Migración y pgTAP — después de T0, en paralelo con T2, esfuerzo alto (no bajar)

**Archivos exclusivos:** `supabase/migrations/<timestamp>_email.sql`,
`supabase/tests/database/<nn>_email_*.test.sql`.

Implementar:

- las tablas del contrato, con RLS habilitado y forzado;
- `token_nonce` en `invitations` y `preboarding_links`, e `issue_preboarding_link` (B3) con un
  parámetro nuevo `p_token_nonce` con default `null`, para que el código actual siga andando
  hasta que se mergee T4. Los links emitidos sin nonce no se pueden volver a copiar y vencen
  solos;
- RPCs que encolan en la misma transacción que el cambio:
  - `remind_document` y `preboarding_submit` (de B3);
  - una nueva, solo para la service role, que crea la invitación y encola su mail;
  - una para mandar una plantilla a ids de empleados o miembros de la propia empresa;
  - `submit_public_lead`, solo para la service role: guarda el lead y encola el aviso;
- RPCs de las pantallas:
  - plantillas: crear, editar, archivar y copiar del catálogo, con `templates:edit`;
  - historial de envíos de la empresa (owner/admin, sin cuerpo);
  - configuración de automatizaciones (owner/admin);
- `consume_rate_limit`, solo para la service role: envoltorio público de
  `private.rate_limit_hit`, porque la API de Supabase no expone el esquema `private`;
- funciones para el proceso de envío, solo para la service role: tomar un lote de la cola con
  `for update skip locked`, marcar enviado o fallido, registrar eventos y supresiones, purgar.

Los tests de B3 que llaman a `issue_preboarding_link` (07, 08, 12 y 16) tienen que pasar sin
cambios: es la prueba de que la migración es compatible.

Tests:

- aislamiento entre empresas;
- nadie lee la cola directo;
- idempotencia;
- supresión;
- una plantilla no se puede mandar a ids de otra empresa ni a direcciones sueltas;
- purga de direcciones a los 90 días.

### T2. Núcleo de mail — después de T0, en paralelo con T1, esfuerzo alto

**Archivos exclusivos:**

- `src/server/email/**` y `src/server/links/**` (nuevos);
- la ruta del webhook que fije T0, y `src/routeTree.gen.ts` regenerado;
- el registro del cron: `vite.config.ts` (solo la configuración de tareas de Nitro) y
  `wrangler.jsonc` (solo `triggers`), según lo que haya probado T0;
- `src/server/env.ts` y `.dev.vars.example` (todas las variables del mail y
  `LINK_SIGNING_SECRET`).

Implementar:

- **Transportes:** el del proveedor, y uno de desarrollo que no envía. Deja el mail renderizado
  en el Mailpit del stack local si su API lo permite (verificar), o en el log.
- **Render:** con escape HTML.
- **Links:** derivación con HMAC y vectores de prueba fijos.
- **Envío:** inmediato (según la prueba 3 de T0) y reintentos por cron.
- **Webhook:** con verificación de firma sobre el body crudo.
- **Protecciones:** lista de supresión, allowlist de staging, dominios reservados, topes por
  empresa y por destinatario.

Tests unitarios de todo lo puro, y del transporte con `fetch` simulado. La prueba contra el
proveedor real es parte de T10.

### T3. Invitaciones y "olvidé mi contraseña" por mail — después de T1 y T2, esfuerzo alto

**Archivos exclusivos:**

- `src/server/invitations/**`, incluido `tokens.ts`, que pasa a links derivados;
- `src/lib/invitations.functions.ts`;
- `src/server/auth/actions.ts` (solo el reset);
- `src/routes/dashboard.admin.tsx` (solo el diálogo de invitar y "reenviar");
- `src/routes/auth.accept-invite.tsx`;
- `supabase/config.jsonc` (solo Auth y SMTP local);
- `src/locales/{es,en}/{admin,auth}.ts`.

Pasos:

1. Invitar manda el mail. "Copiar link" sigue disponible, porque el link se recalcula. Se
   puede reenviar una invitación pendiente.
2. SMTP propio en Supabase Auth:
   - en local, con `config.jsonc`;
   - en staging y producción lo cargás vos en el panel de Supabase, o por la Management API con
     el access token del repo.

   Plantillas de Auth en español. `site_url` y redirects por ambiente.

3. Después del merge, probar "olvidé mi contraseña" de punta a punta en staging con tu
   cuenta.

### T4. Link de preboarding por mail — después de T1 y T2, en paralelo con T3, esfuerzo alto

**Archivos exclusivos:**

- `src/server/people/service.ts` (solo la emisión del link: es quien llama a
  `issue_preboarding_link`) y `src/server/preboarding/**`;
- `issuePreboardingLinkFn` en `src/lib/people.functions.ts` y `preboardingLink` en
  `src/lib/people/actions.ts`;
- las dos pantallas que generan el link: `src/components/new-hire-wizard.tsx` (solo ese paso) y
  `src/routes/dashboard.onboarding.tsx` (solo esa acción);
- `src/locales/{es,en}/{onboarding,preboarding,newHire}.ts`.

Cambios:

- El link de preboarding pasa a ser derivado (nonce + hash).
- "Enviar por mail" al mail personal del ingresante, con confirmación. Si no tiene mail
  personal, solo se puede copiar.
- El link se puede volver a copiar, porque se recalcula.
- Revocar sigue como hoy (`revoked_at`). Un link nuevo trae nonce y hash nuevos.

### T5. Plantillas y envíos desde la app — después de T1 y T2, esfuerzo medio

**Archivos exclusivos:**

- `src/routes/dashboard.templates.tsx` (incluida una pestaña con el historial de envíos) y
  `src/components/use-template-dialog.tsx`;
- `src/lib/email-templates.functions.ts` y `src/server/email/templates/**` (nuevos; T2 ya está
  mergeada y T3, T4 y T7 no tocan esa carpeta);
- `src/routes/dashboard.calendar.tsx` (solo las acciones de mail);
- `src/routes/dashboard.documents.tsx` (solo el recordatorio);
- `src/lib/email-templates/**` (nuevo) y `src/lib/legacy-storage.ts`;
- `src/locales/{es,en}/{templates,calendar,documents}.ts`.

Implementar:

- **Plantillas desde la base:** las 14 + 3 de HUMA quedan como catálogo y se copian a la
  empresa al usarlas.
- **"Enviar" por la cola** desde el diálogo de plantillas, con "Copiar" como alternativa.
- **Mails del calendario** por la cola, a destinatarios elegidos de la empresa.
- **Recordatorio de firma real.**
- **Historial de envíos** para owner/admin.

Sumar `huma-email-templates` a la limpieza legacy.

### T6. Automatizaciones — después de T5, esfuerzo medio

**Archivos exclusivos:** `src/server/email/automations/**` (nuevo) y su registro en el
despachador del cron (T2 ya está mergeada), `src/lib/email-automations.functions.ts` (nuevo),
`src/components/settings/email-automations.tsx`
(nuevo), `src/routes/dashboard.settings.tsx` (solo sumar la sección),
`src/locales/{es,en}/settings.ts`.

Implementar:

- **Fechas:** cumpleaños, aniversarios y primer mes, en la zona horaria de la empresa y a la
  hora elegida.
- **Aviso de preboarding:** mail a RR.HH. cuando llega un preboarding, para los miembros con
  `onboarding:view` que lo activen.
- **Recordatorio de firma** automático a los N días.

Configuración para owner/admin; todo desactivado por defecto.

### T7. Formulario de contacto — después de T1 y T2, en paralelo con T3 a T5, esfuerzo alto (endpoint público)

**Archivos exclusivos:**

- `src/lib/contact.functions.ts` y `src/components/landing/contact-section.tsx`;
- `src/server/security/turnstile.ts` (nuevo);
- `src/server/security/rate-limit.ts` (nuevo): llama a la RPC `consume_rate_limit` de T1, por
  IP;
- `src/server/env.ts` y `.dev.vars.example` (solo las variables de Turnstile; T3 a T5 no tocan
  esos archivos);
- `src/locales/{es,en}/landing.ts`.

Implementar:

- leads en la tabla, con aviso a tu casilla por la cola;
- protecciones: Turnstile verificado en el servidor, rate limit por IP, campo trampa y
  consentimiento;
- borrar el gateway de Lovable y sus tres variables;
- corregir "Agendar demo" con claves nuevas de texto.

B10 A3 reusa los dos helpers de seguridad, así que arranca cuando esta tarea esté en `main`.

### T8. Limpieza — después de T3 a T7, esfuerzo bajo

**Archivos exclusivos:** `src/routes/dashboard.admin.tsx` (solo los links de ventas y ayuda),
`src/components/humi-chat.tsx` y `src/lib/humi.ts` (solo el mail de soporte), y los locales de
esos módulos.

Reemplazar los links de Gmail que quedan y `opsbyhuma@gmail.com` por direcciones del dominio
propio, cuando existan. La dirección de los textos legales (`LEGAL_CONTACT`) se cambia en B10
parte D, junto con los textos.

### T9. Secrets en el deploy — coordinador, junto con T0, esfuerzo medio

**Archivo:** `.github/workflows/deploy.yml`.

Generalizar el paso para que tome una lista de secrets por ambiente y avise cuáles faltan:
`EMAIL_API_KEY`, `EMAIL_WEBHOOK_SECRET`, `LINK_SIGNING_SECRET`, `TURNSTILE_SECRET_KEY`,
`EMAIL_ALLOWLIST`, etc. Los valores los cargás vos con `gh secret set --env staging`, nunca por
el chat. Va en el primer merge, junto con T0, para que los merges siguientes encuentren sus
secrets.

### T10. Prueba de punta a punta — esfuerzo medio

En staging, con la allowlist:

1. Invitar a una cuenta tuya con alias y aceptar.
2. "Olvidé mi contraseña".
3. Mandar un link de preboarding a una dirección permitida.
4. Mandar una plantilla a un empleado de prueba con mail permitido.
5. Forzar un rebote con la dirección de prueba de rebote del proveedor y ver la supresión (es
   la prueba contra el proveedor real).
6. En "mostrar original" de Gmail, revisar que SPF, DKIM y DMARC den `pass`.

### T11. Revisión de seguridad — dos agentes en paralelo, antes de producción, esfuerzo alto (no bajar)

- **Enfoque 1, abuso del envío:**
  - uso de la app como relay de spam;
  - inyección de headers, HTML o links en plantillas y variables;
  - derivación, rotación y vencimiento de los links;
  - webhook falsificado o repetido;
  - allowlist de staging;
  - formulario de contacto: bots, relleno, Turnstile.
- **Enfoque 2, datos y operación:**
  - qué queda guardado y cuánto tiempo (PII en la cola y los eventos);
  - autenticación del cron y de los endpoints internos;
  - alcance del bypass de Access;
  - topes;
  - qué pasa si el proveedor cae;
  - secretos en logs.

### T12. Cierre — coordinador

PR, CI, merge y staging. Actualizar `docs/DATA.md` y `docs/AUTH.md` (invitaciones y reset por
mail).

## Decisiones tuyas

| Decisión                                                                                                  | Para                 |
| --------------------------------------------------------------------------------------------------------- | -------------------- |
| Proveedor de mail (ver "Proveedor y costos")                                                              | Antes de T0          |
| Dominio: comprar uno de marca para HUMA o usar `sekai.com.ar` (cambiarlo después cuesta reputación y DNS) | Antes de T0          |
| Casillas propias para ventas, soporte y legales (reemplazan `opsbyhuma@gmail.com`)                        | Antes de T8          |
| ¿Saludos automáticos activados por defecto en empresas nuevas?                                            | T6 (por defecto, no) |
