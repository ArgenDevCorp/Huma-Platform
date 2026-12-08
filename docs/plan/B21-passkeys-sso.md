# B21. Ingreso sin contraseña (passkeys) y SSO con Google Workspace y Microsoft 365

**Objetivo:** que una empresa mediana pueda entrar a HUMA sin contraseñas y con la identidad
que ya administra. Son cuatro piezas que se mergean por separado:

- **(A) Passkeys:** cada persona registra una o más passkeys (huella, cara, PIN del equipo o
  llave física) desde "Mi cuenta" y después entra con un toque, sin escribir el mail.
- **(B) Google y Microsoft:** botones "Continuar con Google" y "Continuar con Microsoft" en el
  login y al aceptar una invitación, sin contraseña.
- **(C) Política por empresa:** el owner conecta el Google Workspace (dominio `hd`) o el tenant
  de Entra ID (`tid`) de su empresa y puede **exigir** ese ingreso a sus miembros. La exigencia
  se aplica en la pantalla, en el servidor y en la base, igual que el MFA de B10. Las sesiones
  SSO tienen edad máxima, porque Supabase no tiene logout único (SLO).
- **(D) SAML** (Okta, OneLogin, ADFS, Entra por SAML): queda **diseñado pero fuera de v1**.
  Requiere Supabase Pro y lo configura soporte de HUMA.

**Magic link:** **no**. Los escáneres de mail corporativos (por ejemplo, Safe Links de
Microsoft) abren los links y los consumen, y HUMA verifica todo en el servidor. En su lugar hay
una parte **(E) opcional, "código por mail"**: un código de 6 dígitos, sin link, apagado por
flag hasta que lo prendas.

**Depende de:** B1 (auth y sesiones en cookies), B4 (SMTP de Supabase con Resend y la cola de
mails, ya en `main`), B9 (pantalla de Administración) y B10 A3/A4 (límites, Turnstile y MFA,
ya en `main`). Para probar la parte B en staging hacen falta tus pasos U1 y U2 (apps de Google
y Microsoft).

**Ramas:** una por parte. `feat/b21a-passkeys` lleva T2, T2b y T3 a T5; después siguen
`feat/b21b-oauth` (T6, T7), `feat/b21c-sso-policy` (T8 a T10) y `feat/b21e-email-code` (T13).
D se hace solo cuando un cliente lo pida.

**Migraciones de este bloque:** timestamps entre `20270108000000` y `20270108099999` (ver la
lista en "Modelo de datos").

Como en B13, el bloque arranca con un **contrato** (T0). Además hay una tarea de **pruebas de
concepto sí/no** (T1, partida en T1a local, antes del contrato, y T1b en staging), porque los
passkeys de Supabase están en beta y varias conductas de Supabase Auth no están documentadas. Las decisiones de abajo son vinculantes para el contrato,
salvo donde una prueba de concepto diga que no se puede. En ese caso se aplica el plan B que
figura en cada prueba.

> **Actualización 2026-12-06 (T0):** el contrato y las diferencias con el código están en
> `docs/B21-DESIGN.md`. Resumen: `guardAttempt`/`failAttempt` ya estaban exportados (B14),
> `finishSignIn` conserva el acceso de usuarios solo de portal, y las migraciones de la parte C
> que redefinen compuertas van después de `20270109000000_people_visibility.sql` (B22).

## Estado actual (relevado el 2026-12-05 sobre `develop`, en el código)

`docs/AUTH.md` está desactualizado: todavía dice "sin MFA". Lo que sigue sale del código.

- **Login:** email y contraseña desde el Worker. `login()` en `src/server/auth/actions.ts` llama
  a `signInWithPassword`, escribe las cookies `HttpOnly` `huma-at` y `huma-rt`
  (`src/server/auth/cookies.ts`, 30 días, `SameSite=Lax`), y cierra la sesión con `no_access` si
  el usuario no tiene membresías activas. Audita `auth.login` sin método. El navegador nunca ve
  tokens. `getSession()` (`src/server/auth/session.ts`) valida el token con `auth.getUser` en
  cada request, lo renueva con el refresh token y deja el resultado en memoria por request.
- **Límites y Turnstile (B10 A3):** `src/server/security/auth-limits.ts`, con los scopes
  `login`, `forgot`, `reset` y `accept`. Cuenta con contadores en la base por hash de IP y de
  mail: `consume_rate_limit` (`20261211000000_email.sql`) y `peek_rate_limit`
  (`20261212000000_auth_limits.sql`), ejecutables solo por `service_role`.
  Turnstile aparece desde el tercer fallo (siempre en "olvidé mi contraseña") y el binding
  `AUTH_RATE_LIMITER` de Cloudflare frena ráfagas. La guarda común es `guardAttempt()` en
  `actions.ts`.
- **MFA TOTP (B10 A4):** está en `src/server/auth/mfa.ts`. Llama a la API REST de factores de
  Supabase con el bearer del usuario (`authFetch`) y escribe los tokens `aal2` que devuelve
  `verify`. `authMiddleware` (`src/lib/auth.functions.ts`) responde 403 si el paso de MFA no
  está hecho, y `requireSessionFn` manda de vuelta a `/login`, que muestra el desafío o el alta.
  En la base, la migración `20261213000000_mfa.sql` agrega `organizations.mfa_enforced_at`,
  `private.session_aal()`, `private.mfa_satisfied(org)` y las RPC `mfa_requirement` y
  `set_mfa_enforcement` (solo owner con `aal2`, 7 días de gracia). También redefine
  `private.has_role`, `private.can_access` y `private.can_view_people` para que un owner o
  admin sin `aal2` no tenga acceso. **La versión vigente de `can_view_people` está en
  `20261221100100_absences.sql`** (suma `absences`), no en la de MFA. La exigencia se prende
  desde "Mi cuenta" (`src/routes/dashboard.account.tsx`, sección del owner).
- **Invitaciones:** desde B4 el token **no es aleatorio**: se deriva con HMAC de
  `invitations.token_nonce` y la base guarda el nonce y el hash (`invitations.email` es
  `citext`). **Quien invita ve el link**: `createInvitation` lo devuelve y `getInvitationLink`
  lo vuelve a armar ("Copiar link" en `dashboard.admin.tsx`), así que un owner o admin puede
  aceptar él mismo una invitación a un mail ajeno (ver decisión 21 bis). `acceptInvitation()`
  en `actions.ts` hace lo siguiente:
  - rechaza con `email_mismatch` si ya hay una sesión de otro mail;
  - reclama la invitación con un update condicional;
  - crea el usuario con `admin.createUser({ email_confirm: true, password })`;
  - si el mail ya existe (`email_exists`), **exige la contraseña de esa cuenta**
    (`existing_account_password`);
  - crea la membresía y los permisos iniciales y revierte todo si algo falla.

  No hay forma de aceptar sin contraseña. La guarda de límites (`guardAttempt`, `failAttempt`)
  es **privada** de `actions.ts`, y `captchaRequired()` (`auth-limits.ts`) tiene `forgot`
  escrito a mano como el único scope con Turnstile siempre: T2 los generaliza (los usan T4, T6
  y T13).

- **Sesión y cookies:** `getSession(fresh)` no es de solo lectura: si el token no valida
  intenta un refresh (y escribe cookies), si falla llama a `clearAuthCookies()`, y si la empresa
  activa cambia llama a `writeActiveOrg()`. `baseOptions()` de `cookies.ts` (`Secure` salvo en
  `localhost`) no se exporta. `authFetch` de `mfa.ts` es privado y solo acepta `POST` y
  `DELETE`. `getMfaState()` tiene un atajo: una sesión `aal2` devuelve `ok` **sin consultar
  nada más** (T9 tiene que sumar el chequeo de SSO antes de ese atajo).

- **Configuración local de Auth** (`supabase/config.jsonc`): `enable_signup: true` (en staging
  está apagado desde el panel, según `docs/AUTH.md`), `enable_manual_linking: false`, TOTP
  habilitado, `jwt_expiry` 3600 y refresh con rotación. Los bloques `passkey`, `webauthn` y
  `mfa.web_authn` están comentados. En `external` solo está el bloque de ejemplo `apple`, en
  `enabled: false`: no hay bloques `google` ni `azure`. Plantillas: `recovery` y la
  notificación `password_changed`.
- **supabase-js 2.120.0** (`package.json`, `@supabase/auth-js` instalado) **ya trae passkeys
  nativos**: `auth.signInWithPasskey()`, `auth.registerPasskey()` y el espacio
  `auth.passkey.*`, con los pasos sueltos `POST /auth/v1/passkeys/registration/{options,verify}`
  y `POST /auth/v1/passkeys/authentication/{options,verify}`, más `GET /passkeys`,
  `PATCH|DELETE /passkeys/{id}` y los de admin `GET|DELETE /admin/users/{id}/passkeys[/{id}]`.
  El flag `experimental.passkey` ya no hace falta. Los helpers de JSON de WebAuthn
  (`serializeCredentialRequestResponse`, etc.) **no** se exportan desde la raíz del paquete.
- **Sin tablas de sesiones propias.** El cierre de sesión usa
  `admin.auth.admin.signOut(token, "local" | "others")` (logout y reset de contraseña). No hay
  lista de sesiones ni forma de cerrar una sesión en particular.
- **Headers (B10 A2, `src/security-headers.ts`):** CSP con `connect-src 'self'` y
  `form-action 'self'`, y `Referrer-Policy: no-referrer` en `/auth/*`. `Permissions-Policy` no
  restringe `publickey-credentials-*`, así que WebAuthn anda en el origen propio.
- **CSRF (`src/csrf.ts`):** solo filtra server functions. Las rutas de servidor (patrón
  `src/routes/api.webhooks.email.ts`) quedan fuera, igual que tiene que quedar el callback de
  OAuth.
- **Cloudflare Access** está delante de `huma-staging.sekai.com.ar` y `huma.sekai.com.ar`
  (`00-brief-agentes.md`, tabla de arquitectura; los hosts están en `wrangler.jsonc`). El
  dominio `sekai.com.ar` es **temporal** hasta el lanzamiento.
- **Permisos:** B21 **no suma valores a `app_module`**. Todo lo nuevo se decide por rol (owner
  o admin con `has_role`) o por identidad (el propio usuario con `auth.uid()`).
- **Búsquedas por mail:** las únicas que dependen del mail son la rama `email_exists` de
  `acceptInvitation` y el vínculo automático de identidades que hace Supabase. Los demás usos
  leen el mail por `user_id`: `20261211000000_email.sql` (envío de plantillas a miembros), el
  listado de miembros (RPC `list_org_members` de `20261210000000_admin_settings.sql`, que
  llama `src/server/invitations/service.ts`) y `scripts/export-org.ts` / `delete-org.ts`.
- **Lecturas que no pasan por `has_role` / `can_access` / `can_view_people`** (usan
  `is_member` o `auth.uid()`): `organizations_select`, `memberships_select`,
  `module_permissions_select`, `profiles_select` (con `private.shares_org`: nombres de los
  compañeros), `org_notification_states_select` (filas propias),
  `email_member_subscriptions_select` (filas propias) y las RPC `mfa_requirement` y
  `mark_org_notifications` (esta última filtra después con `can_access`). La compuerta de SSO
  no las cubre sola (decisión 29).
- **Tablas nuevas y exportación:** `scripts/org-lifecycle.test.ts` falla si una
  `create table public.*` de cualquier migración no está en `EXPORT_TABLES` o en
  `EXCLUDED_TABLES` de `scripts/org-lifecycle.ts`. Toda tarea que cree una tabla pública toca
  ese archivo.
- **Lint de seguridad de la base** (`supabase/tests/database/00_security_lint.test.sql`): toda
  función pública con `p_org` tiene que llamar a `can_access` / `has_role` / `require_access`
  y, llamada por el owner de **otra** empresa con el resto de los argumentos en null, fallar con
  `42501`. Por eso las RPC nuevas verifican el permiso **antes** de validar argumentos.

## Qué ofrece Supabase hoy (investigado el 2026-12-05; ver "Fuentes")

| Tema                                 | Situación                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                               |
| ------------------------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Passkeys como primer factor          | **Nativos, en beta desde el 28/05/2026** y marcados "experimental". Se activan en Authentication → Passkeys, con la CLI (`[auth.passkey]` + `[auth.webauthn]`) o con la Management API. Usan credenciales descubribles (no piden mail). Para registrar hace falta un usuario confirmado y no anónimo. Los usuarios SAML no pueden registrar. `userVerification` está fijo en `preferred`. El plan necesario no está documentado (verificar). Hay un bug reportado en proyectos Free donde el toggle no se aplicaba (verificar en staging, que es Free). |
| Nivel de la sesión con passkey       | **aal1** con `amr: passkey`, según pruebas de la comunidad (sin confirmación oficial: **verificar**). Si el usuario tiene TOTP, igual le falta el segundo paso.                                                                                                                                                                                                                                                                                                                                                                                         |
| WebAuthn como factor MFA             | Anda en local y self-hosted. En proyectos hosted la Management API responde "not currently supported" (422). **No se usa en v1.**                                                                                                                                                                                                                                                                                                                                                                                                                       |
| RP ID                                | Dominio sin esquema ni puerto. Cada origen tiene que ser ese dominio o un subdominio. Cambiar el RP ID **invalida todas las passkeys**. Máximo de orígenes: la doc dice 10 y el anuncio dice 5 (**verificar**).                                                                                                                                                                                                                                                                                                                                         |
| Google y Microsoft (OAuth)           | En todos los planes, dentro de los MAU normales. **Un solo client por proyecto de Supabase**, no uno por empresa. Azure usa por defecto el tenant `common` (entran cuentas personales) y acepta una URL de tenant. Hay que pedir el scope `email`. Para Azure se recomienda el claim opcional `xms_edov`: sin ese claim, el código de Supabase da el mail por verificado si viene (`IsEmailVerified`).                                                                                                                                                  |
| Claims del proveedor                 | Google: `hd` va a `custom_claims` solo si existe. Azure: el ID token completo, sin los claims estándar, va a `custom_claims` (incluye `tid`, `oid`, `xms_edov`). Quedan en `identity_data` de `auth.identities` (verificar las claves exactas).                                                                                                                                                                                                                                                                                                         |
| Vínculo de identidades               | **Automático por mail verificado.** Si un Google con el mismo mail ya existe como usuario, entra al mismo `user_id`. Los usuarios SAML **nunca** se vinculan, ni automática ni manualmente.                                                                                                                                                                                                                                                                                                                                                             |
| Registro apagado (`enable_signup`)   | Solo pueden entrar usuarios existentes. Una identidad nueva que se vincula a un usuario existente sí entra; una identidad sin usuario falla con `signup_disabled` (fuente secundaria: **verificar**). Con SAML no está documentado.                                                                                                                                                                                                                                                                                                                     |
| SAML                                 | **Desde Pro**, con 50 MAU de SSO incluidos y USD 0,015 por MAU adicional. Se configura con `supabase sso add --type saml ... --domains ...`, con permiso de escritura en el proyecto (o con la Management API). El JWT trae `amr[].method = 'sso/saml'` y el `provider` (id del proveedor). Sin SLO. El flujo iniciado por el IdP no es compatible con PKCE. **No hay SCIM.**                                                                                                                                                                           |
| Hook "Before User Created"           | En Free y Pro (`fuentes-externas.md`). Puede rechazar altas. No está documentado si corre con `admin.createUser`, con SAML o con el registro apagado (verificar antes de usarlo).                                                                                                                                                                                                                                                                                                                                                                       |
| Duración de sesiones                 | Time-box, timeout por inactividad y una sola sesión por usuario: todo por proyecto. Posiblemente de Pro (**verificar**). No se terminan en el momento: la sesión dura lo configurado más la vida del JWT.                                                                                                                                                                                                                                                                                                                                               |
| Pantalla de consentimiento de Google | Muestra `<ref>.supabase.co` salvo que se pague el add-on de dominio propio (USD 10 por mes y por proyecto, en Pro).                                                                                                                                                                                                                                                                                                                                                                                                                                     |

Notas que la tabla no dice y que cambian el diseño:

- **Supabase Auth es una API pública.** Con la clave publicable (que no es secreta) cualquiera
  puede hacer el OAuth, el ingreso con passkey o con contraseña **directo** contra
  `<ref>.supabase.co`, con su propio PKCE, y usar el JWT contra la Data API. Además puede poner
  esos tokens en las cookies `huma-at` / `huma-rt` de su propio navegador y HUMA los acepta
  (`getSession` solo valida el token). Consecuencia: los chequeos del callback de HUMA (mail
  verificado, `xms_edov`, `hd`, `email_mismatch`) y la variable `AUTH_METHODS` **no son una
  barrera de seguridad**; son UX. Las barreras reales son la configuración del proveedor en
  Supabase y en Entra/Google (pasos U1, U2, U4) y la base (RLS, compuertas de MFA y SSO, y el
  registro de sesiones SSO que solo escribe `service_role`).
- **Todas las llamadas a Auth salen del Worker.** Los límites por IP de Supabase Auth
  (`sign_in_sign_ups`, `token_verifications`, etc.) y las columnas `ip` / `user_agent` de
  `auth.sessions` probablemente ven la IP de salida de Cloudflare y el user agent del `fetch`
  del Worker, no los del navegador (**verificar** en P6). Si es así, los límites de Supabase
  se comparten entre todos los clientes de HUMA (hay que subirlos en el panel) y la lista de
  sesiones de T3 no puede leer IP y navegador de `auth.sessions`.
- **Códigos de error de passkeys:** el `ErrorCode` de `@supabase/auth-js` 2.120 instalado solo
  trae `webauthn_challenge_expired`. Los demás códigos que usa T4 no están en el paquete
  (**verificar** en P1).

## Decisiones (vinculantes para el contrato)

### Comunes

1. **Los tokens nunca llegan al navegador**, tampoco con los métodos nuevos. No se usan
   `signInWithPasskey()`, `signInWithOAuth()` ni `signInWithSSO()` en el cliente:
   - todo lo hace el Worker contra la API REST de Supabase Auth, con el patrón de `authFetch`
     de `mfa.ts`;
   - el navegador solo hace la ceremonia de WebAuthn (`navigator.credentials`) o navega a la URL
     de autorización.
2. **Un solo final de login para todos los métodos.** `finishSignIn(tokens, { method })` en
   `src/server/auth/sign-in.ts` hace lo mismo que `login()` hoy, después de obtener tokens:
   - lee la sesión con los tokens nuevos (`getSession(fresh)`);
   - sin membresías activas, revoca la sesión (`signOut(..., "local")`) y responde `no_access`;
   - escribe las cookies y audita `auth.login` con `metadata.method` (`password`, `passkey`,
     `google`, `microsoft`, `email_code` y, en v2, `saml`).

   El paso de MFA no cambia para el login con contraseña ni con passkey (la pantalla pregunta
   `getMfaStatusFn` después del `ok`). **El callback de OAuth calcula el paso él mismo**
   (`getMfaState` y, con la parte C, el paso `sso`) antes de redirigir:
   - si el paso es `ok`, va directo al destino saneado (`safeRedirect`);
   - si falta un paso, va a `/login?redirect=<destino>`.

   Además, `login.tsx` gana un caso al montar: "sesión iniciada con paso `ok` → navegar a
   `redirect`". Es para quien vuelve a `/login` con sesión, y hoy cae en el formulario de
   contraseña.

3. **Métodos prendidos por entorno**, con la variable del Worker
   `AUTH_METHODS=password,passkey,google,microsoft,email_code`. **Sin la variable, solo
   `password`.** Así un deploy no prende nada solo. `getLoginMethodsFn` (pública) le dice a la
   pantalla qué mostrar, y cada server function de un método rechaza con `method_disabled` si
   su método no está en la lista.
   - **`password` está siempre**, aunque la variable no lo nombre: es el break-glass del owner
     y la recuperación (decisiones 4 y 25). El parseo lo agrega siempre.
   - **No es un control de seguridad** (ver "Notas" de la tabla de Supabase): lo que habilita
     de verdad un método es prenderlo en Supabase. Apagar un método = apagarlo **en el panel de
     Supabase** y sacarlo de la variable; sacarlo solo de la variable deja la puerta abierta
     para quien llama a Supabase directo.
4. **Las contraseñas no se eliminan en v1.** Passkeys, Google, Microsoft y el código por mail
   se **suman** a la contraseña. "Olvidé mi contraseña" sigue siendo la recuperación. Las cuentas
   "solo passkey" quedan para v2. Quien acepta una invitación con Google o Microsoft queda **sin
   contraseña** (decisión 18); si la quiere (o si un día se apaga el proveedor), la crea con
   "olvidé mi contraseña", que funciona igual para cuentas sin contraseña (verificar en P3).
5. **Ningún método nuevo cuenta como segundo factor.** Passkey, Google y Microsoft dan `aal1`.
   Para owner y admin con MFA exigido sigue haciendo falta el TOTP:
   - la passkey reemplaza la contraseña, no el TOTP (además `userVerification` es `preferred`:
     una llave sin PIN es solo posesión);
   - HUMA no puede comprobar el MFA del IdP.

   Cambiar esto es decisión tuya (ver la tabla del final).

6. **Límites propios nuevos** en `AuthScope` (`auth-limits.ts`):

   | Scope               | Cuenta por | Límites                                                          | Turnstile                            |
   | ------------------- | ---------- | ---------------------------------------------------------------- | ------------------------------------ |
   | `passkey`           | IP         | 120 cada 10 min, 2.000 por día                                   | No (una aserción no se adivina)      |
   | `oauth_start`       | IP         | 120 cada 10 min, 2.000 por día                                   | No                                   |
   | `oauth_callback`    | IP         | 120 cada 10 min, 2.000 por día                                   | No                                   |
   | `email_code_send`   | IP y mail  | IP: 30 cada 10 min y 300 por día; mail: como `forgot` (3/h, 6/d) | Siempre                              |
   | `email_code_verify` | IP y mail  | IP: 30 cada 10 min; mail: 5 cada 15 min                          | Desde el tercer fallo (como `login`) |
   - **Por qué más altos que `login`:** una oficina entra por una sola IP (NAT). Con SSO
     obligatorio y 12 h de edad máxima, toda la empresa pasa por el IdP cada mañana: 200 por
     día por IP dejaría afuera a una empresa mediana. PKCE + cookie firmada y la aserción de
     WebAuthn no se adivinan, así que estos límites solo frenan abuso (escrituras en la base y
     llamadas a Supabase). Cada ingreso con passkey consume dos (opciones y verificación).
   - **La política de Turnstile pasa a ser por scope** (`never | after_failures | always`), en
     vez del `forgot` escrito a mano en `captchaRequired()`.
   - **Qué cuenta como fallo:** solo una verificación rechazada por Supabase o un callback sin
     cookie válida. Cancelar la ceremonia de WebAuthn en el navegador (`NotAllowedError`) no
     llega al servidor y no cuenta.
   - Si los contadores no se pueden leer, se rechaza (como hoy).

7. **Avisos de seguridad al usuario.**
   - Si Supabase tiene las notificaciones `identity_linked` y `mfa_factor_enrolled` (prueba P7),
     se prenden en `config.jsonc` y en el panel, en español.
   - El alta de una passkey se avisa por la cola de B4 como **mail del sistema** (valor nuevo
     `security_passkey_added` de `email_kind`, armado en `src/server/email/render.ts`, con
     `organization_id` null como `lead_notification`), salvo que P7 muestre que Supabase ya
     avisa. **No** va en `src/server/email/templates/catalog.ts`: ese es el catálogo de
     plantillas que cada empresa copia y **edita**, y un aviso de seguridad no puede ser
     editable por una empresa. Lo arma T2b. Ese aviso solo cubre
     las altas hechas **desde HUMA**: una passkey registrada llamando a Supabase directo (con
     un JWT del usuario) no pasa por HUMA. Si P7 dice que Supabase no avisa, queda anotado como
     límite conocido. El nombre de la passkey (texto del usuario) va escapado en el mail.
8. **Cloudflare Access no cambia.** Los flujos andan detrás de Access, porque el navegador ya
   tiene la cookie de Access del host y el callback de Supabase vive en `supabase.co`. Si la
   sesión de Access vence a mitad de un OAuth, la persona reintenta: queda documentado y no se
   resuelve. La salida de Access sigue siendo B10 D7.

8 bis. **Datos personales (Ley 25.326).** B21 trata datos nuevos y los minimiza:

- **Qué se guarda:** identificadores del proveedor (`sub` de Google; `tid` y `oid` de
  Microsoft; el `hd`), la fecha del último ingreso SSO por empresa y, si P6 obliga a la tabla
  `auth_session_meta` (T3), el navegador resumido y la IP de cada sesión. De las passkeys,
  Supabase guarda la clave pública, un nombre y fechas: **la huella o la cara nunca salen del
  dispositivo**.
- **Qué no se guarda:** `provider_token`, `provider_refresh_token`, foto, grupos ni otros claims
  del IdP.
- **Quién lo ve:** la persona ve sus sesiones (con IP) y sus identidades. El owner o admin ve
  en "preparación" si un miembro tiene vínculo y cuándo entró por SSO, **nunca** el `subject`
  (`user_sso_identities` no tiene política de `select`).
- **Retención:** `auth_session_sso` y `auth_session_meta` se borran cuando la sesión deja de
  existir y, como máximo, a los 30 días (`sso_purge_stale`, job diario de T9;
  `purge_session_meta`, job diario de T3, que sale con la parte A). `user_sso_identities` se
  borra con
  la conexión, con la empresa o con "Reiniciar vínculo", y `sso_purge_stale` borra los vínculos
  y las pruebas de quien ya no tiene fila de membresía ni cuenta del portal viva en esa empresa
  (la membresía suspendida los conserva, para no perder el vínculo si se reactiva). `audit_log` sigue la retención de
  siempre, sin IP cruda en `metadata`.
- **Exportación:** las tablas nuevas van a `EXCLUDED_TABLES` (con motivo) o a `EXPORT_TABLES`
  de `scripts/org-lifecycle.ts` (ver cada tarea).
- **Texto legal:** la política de privacidad tiene que nombrar el ingreso con Google, Microsoft
  y passkeys. Eso es de la tarea de legales de B10, no de B21 (queda en "Dependencias").

### A. Passkeys

9. **RP ID = host exacto de cada entorno**, nunca el dominio padre: si fuera `sekai.com.ar`, las
   passkeys servirían para cualquier subdominio de `sekai.com.ar`.
   - Local: `localhost`, con orígenes `http://localhost:<puerto>` y los `*.localhost` de prueba
     (verificar en P8).
   - Staging: `huma-staging.sekai.com.ar`.
   - **Producción: no se prenden passkeys hasta fijar el dominio definitivo** (decisión tuya),
     porque cambiar el RP ID después invalida todas las passkeys. Display name: `HUMA`.
10. **Ceremonia en dos pasos mediada por el Worker:**
    - **Ingreso:** `passkeyLoginOptionsFn` (pública) llama a
      `POST /auth/v1/passkeys/authentication/options`, guarda el `challenge_id` en una cookie
      `HttpOnly` `huma-pk` (5 min, `Path=/`, firmada con HMAC de `LINK_SIGNING_SECRET` con
      prefijo `passkey-challenge:v1:`, con las opciones base de `cookies.ts`) y devuelve las
      opciones. El
      navegador corre `navigator.credentials.get`. `passkeyLoginVerifyFn` exige que el
      `challenge_id` coincida con la cookie, llama a `.../authentication/verify` y termina con
      `finishSignIn(..., { method: "passkey" })`.
    - **Registro:** `passkeyRegisterOptionsFn` y `passkeyRegisterVerifyFn`, con
      `authMiddleware` y el bearer del usuario.
    - **Gestión:** `listPasskeysFn`, `renamePasskeyFn` (1 a 120 caracteres) y
      `deletePasskeyFn`.
11. **Registrar exige una sesión reciente:** el `timestamp` más nuevo de `amr` (que confirma
    P2) tiene menos de 10 minutos **en todos los casos**, y además la sesión es `aal2` si el
    usuario tiene TOTP. Una sesión `aal2` de hace días no alcanza: si no, quien roba una sesión
    abierta deja una passkey propia que sobrevive al cierre de esa sesión. Si no se cumple, el
    error es `reauth_required`: la pantalla cierra la sesión (`logoutFn`) y manda a
    `/login?redirect=/dashboard/account` (sin el mail en la URL); quien tiene TOTP vuelve a
    pasar el segundo paso. Borrar una passkey solo pide `authMiddleware`.
    - Esta regla es **de HUMA**. Si Supabase no exige lo mismo en
      `/passkeys/registration/options` (P1), quien tenga la contraseña puede registrar una
      passkey llamando a Supabase directo; por eso la decisión 21 bis borra las passkeys en una
      recuperación por mail.
12. **Sin dependencias nuevas.** Las opciones se convierten con
    `PublicKeyCredential.parseRequestOptionsFromJSON` / `parseCreationOptionsFromJSON` y la
    respuesta con `credential.toJSON()` cuando el navegador los tiene. Si no los tiene, hay un
    fallback propio de base64url en `src/lib/passkeys/webauthn-json.ts`, con tests. No se suma
    `@simplewebauthn/browser`.
13. **v1 sin autocompletado (Conditional UI):** hay un botón explícito "Ingresar con passkey". El
    autocompletado puede sumarse después; el challenge vence a los 5 minutos y hay que pedirlo
    de nuevo.
14. **Soporte:** sin pantalla de admin sobre las passkeys de otros. El runbook usa
    `auth.admin.passkey.deletePasskey` desde `scripts/auth-support.ts`.

### B. Google y Microsoft (OAuth)

15. **Una app por proveedor y por proyecto de Supabase, de HUMA.**
    - **Google:** un cliente OAuth "Web" con scopes `openid email profile`.
    - **Microsoft:** una app de Entra **multi-tenant solo organizacional**, con URL de tenant
      `https://login.microsoftonline.com/organizations` (verificar en P5). Si Supabase no la
      acepta: `common` y rechazo en HUMA del tenant de cuentas personales
      `9188040d-6c67-4c5b-b112-36a304b66dad`.
    - **Requisito obligatorio de Microsoft:** el claim opcional `xms_edov` en el ID token. Sin
      él, Supabase da por verificado cualquier mail que venga.
    - Cuentas personales de Microsoft: no en v1 (decisión tuya).
16. **PKCE en el servidor.**
    - **Inicio:** la server function POST `startOAuthFn` (con CSRF y límite `oauth_start`)
      recibe `provider`, `intent` y, según el intent, `inviteToken`, `firstName`, `lastName` y
      `redirect`. Hace lo siguiente:
      - genera el `code_verifier` (32 bytes, base64url) y el challenge S256;
      - guarda en la cookie `huma-oauth` (`HttpOnly`, `SameSite=Lax`, `Secure` salvo en
        `localhost` como las demás de `cookies.ts`, `Path=/auth/callback`, 10 min, HMAC con
        `LINK_SIGNING_SECRET` y prefijo `oauth-state:v1:`) el verifier, el proveedor, el intent,
        el id de invitación (nunca el token), el `redirect` saneado, el `initiatorUserId`, la
        hora de inicio (`startedAt`, la usa la decisión 21 bis) y el vencimiento. La cookie va
        firmada, no cifrada: no lleva nada que no pueda ver el propio navegador;
      - devuelve la URL de `${SUPABASE_URL}/auth/v1/authorize` (`provider=google|azure`,
        `redirect_to=<origen>/auth/callback`, `code_challenge`,
        `code_challenge_method=s256`, `scopes`, y `prompt=select_account` en Google). El origen
        es `APP_URL` en staging y producción, y el del pedido en local (como
        `sendPasswordReset`), porque cada usuario de prueba usa otro `*.localhost` y la cookie
        es por host.
      - Un solo OAuth a la vez por navegador: si se abren dos pestañas, la segunda pisa la
        cookie y la primera vuelve con `sso_failed` (documentado, no se resuelve).

      El cliente navega con `window.location.assign(url)`: no es un form, así que
      `form-action 'self'` no lo bloquea. La URL se arma copiando lo que hace
      `_handleProviderSignIn` de `@supabase/auth-js`.

    - **Callback:** la ruta de servidor **GET** `src/routes/auth.callback.ts` (no una server
      function), con límite `oauth_callback`:
      - lee y verifica la cookie, y la borra siempre;
      - intercambia el código con `POST /auth/v1/token?grant_type=pkce` (`auth_code`,
        `code_verifier`);
      - **descarta `provider_token` y `provider_refresh_token`** (nunca se guardan ni se
        loguean);
      - resuelve según el intent y redirige a una ruta relativa;
      - sin `code` ni `error` en la query (por ejemplo, si Supabase mandó el error en el
        fragmento, que el servidor no ve) → `sso_failed`.

      La respuesta se arma con `new Response(null, { status: 303, headers: { Location } })`,
      **no** con `Response.redirect()`: este último deja los headers inmutables y
      `applySecurityHeaders` no puede agregar los suyos. Que las cookies escritas con
      `setCookie` dentro de una ruta de servidor salgan en esa respuesta lo confirma la T0 con
      un test. `/auth/*` ya tiene `Referrer-Policy: no-referrer`, así que el `code` no se
      filtra por Referer. El callback hace unas 15 subrequests (límites, canje, `getUser`,
      perfil y membresías, `getUserById`, `sso_record_login`, auditoría): por debajo del límite
      de 50 de Workers Free (verificar el plan del Worker).

      PKCE más la cookie impiden el "login CSRF": un código ajeno no se canjea sin el verifier
      de esa misma persona.

17. **Los claims se leen con la clave secreta**, de `auth.admin.getUserById(user.id)` →
    `identities[]`, **nunca de `user_metadata`**, que el usuario puede editar con `updateUser`:
    - se toma la identidad del proveedor del intent con el `last_sign_in_at` más nuevo;
    - de ahí salen `sub` y `custom_claims.hd` (Google) o `custom_claims.oid`, `tid` y `xms_edov`
      (Microsoft), y el mail con su estado de verificación;
    - si el mail de la identidad no coincide con el del usuario, o no está verificado (en
      Microsoft: `xms_edov` distinto de verdadero), el callback rechaza y revoca la sesión.

    P4 confirma las claves exactas. Estos rechazos protegen la app, **no** la Data API: quien
    hace el OAuth directo contra Supabase no pasa por el callback (ver "Notas" de la tabla de
    Supabase). Por eso `xms_edov` en la app de Entra (U2) es obligatorio, y P5 prueba que un
    usuario de Entra con mail no verificado **no** queda vinculado a una cuenta existente.
    Para leer el usuario nuevo sin efectos en las cookies, el callback y `finishSignIn` usan la
    lectura de solo lectura de `session.ts` que agrega T2.

18. **Intents del callback:**
    - **`login`:** `finishSignIn(..., { method })`. Con la parte C, antes llama a
      `sso_record_login` (decisión 27).
    - **`accept` (aceptar una invitación sin contraseña):**
      1. **En `startOAuthFn`:** se valida la invitación igual que hoy (límite `accept`, sin
         reclamarla). Si hay una sesión de otro mail, `email_mismatch` (como hoy).
      2. Se intenta **precrear** el usuario con `admin.createUser` (mail,
         `email_confirm: true`, nombre, apellido y `locale` en `user_metadata`, y
         `app_metadata.huma_placeholder = true`), sin contraseña. Si responde `email_exists`, el
         usuario ya existe y se sigue sin precrear (no se busca con `listUsers`). Un reintento
         reusa el precreado anterior (decisión 20).
      3. **En el callback:** si `user.email` (minúsculas) no coincide con `invitation.email`,
         responde `email_mismatch`: se revoca la sesión nueva sin escribir cookies, se borra el
         precreado si sigue sin membresías y se muestra el error. Ante cualquier otro error del
         callback, el precreado queda para el janitor.
      4. Si la empresa tiene la exigencia de SSO prendida (también en la gracia) y el rol no es
         owner, los claims tienen que coincidir con una conexión `active` de esa empresa **antes
         de reclamar**; si no, `sso_tenant_mismatch`: se revoca la sesión y la invitación sigue
         pendiente (decisión 30).
      5. Si todo coincide, se llama al núcleo compartido `claimInvitationForUser` (invitación,
         `userId`, `createdUser` y `method`), refactorizado desde
         `acceptInvitationUnguarded`: reclamar, membresía, permisos, auditoría y reversión. Al
         reclamar se borra la marca `huma_placeholder`. Con la parte C, `sso_record_login` se
         llama **después** de crear la membresía (recorre las membresías activas).

      La cuenta existente de otra empresa entra **sin contraseña**, porque el proveedor ya
      probó que controla ese mail verificado.

    - **`test` (activar la conexión de la parte C):**
      - la sesión que vuelve tiene que ser del mismo `initiatorUserId`;
      - si no lo es, se revoca la sesión nueva y **se conservan las cookies anteriores** (no se
        escriben hasta validar);
      - si lo es, se cierra la sesión anterior (`signOut(viejo, "local")`, para no dejar
        sesiones huérfanas), se escriben las cookies (es la misma persona, ahora con sesión SSO)
        y se vuelve a Administración. La sesión nueva es `aal1`: si el paso no es `ok` (owner o
        admin con TOTP), va a `/login?redirect=/dashboard/admin` y después del TOTP vuelve.

19. **Errores que manda Supabase en el callback** (`error`, `error_code`): `signup_disabled` se
    muestra como `sso_no_account` ("No hay una cuenta de HUMA para esa cuenta. Pedile una
    invitación a tu empresa"). Cualquier otro error es `sso_failed`. Nunca se muestra
    `error_description` crudo.
20. **Usuarios precreados.** Se marcan **en el propio usuario**, con
    `auth.users.raw_app_meta_data.huma_placeholder = true` (solo la clave secreta escribe
    `app_metadata`; el usuario no puede editarlo). No hay tabla: una tabla con
    `organization_id` e `invitation_id` en cascada perdería la marca al borrar la invitación o
    la empresa, y el janitor ya no encontraría al usuario sin contraseña. La migración de T6
    solo trae dos funciones de `service_role`, que leen `auth.users` como ya lo hace
    `list_org_members`:
    - `auth_stale_placeholders(p_limit int)`: usuarios con la marca, creados hace más de 24 h,
      sin membresías (y, si B14 ya está, sin cuentas de portal);
    - `auth_placeholder_for_email(p_email citext)`: el `user_id` si ese mail es un precreado con
      la marca y sin membresías.

    Sirven para tres cosas:
    - **(a) Limpieza:** el cron `auth.placeholders` (cada hora, de a 50 como máximo) borra con
      `admin.deleteUser` lo que devuelve `auth_stale_placeholders`.
    - **(b) Aceptar con contraseña:** si el mail existe y es un precreado
      (`auth_placeholder_for_email`), se le pone la contraseña con `admin.updateUserById` y se
      le saca la marca, en vez de pedir "la contraseña de tu cuenta". Así nadie bloquea una
      invitación ajena iniciando un OAuth.
    - **(c) Mensaje para cuentas OAuth sin contraseña:** si la cuenta existente no es un
      precreado, el error `existing_account_password` agrega "si entrás con Google o
      Microsoft, usá ese botón".

21. **Equivalencia de riesgo, documentada:** con mail verificado y `xms_edov`, "Continuar con
    Google/Microsoft" vale lo mismo que "olvidé mi contraseña": quien controla el mail controla
    la cuenta. Dos casos quedan explícitos:
    - el admin del Workspace puede crear `x@empresa.com` y entrar como `x`, pero ya podía
      resetear su contraseña;
    - un ex empleado con una cuenta personal de Google registrada con su mail laboral puede
      entrar si su membresía sigue activa, igual que con la contraseña que ya tenía.

    La baja en HUMA es suspender la membresía, y la parte C lo cierra con `hd`/`tid`.

    La equivalencia vale en un sentido (quien controla el mail controla la cuenta), pero **no
    en el otro**: en HUMA alguien puede tener la contraseña de una cuenta cuyo mail no
    controla. Eso lo resuelve la 21 bis.

21 bis. **Pre-toma de cuenta.** Hoy quien invita puede copiar el link y aceptar **él mismo**
una invitación a un mail ajeno, con una contraseña que elige (`admin.createUser` con
`email_confirm: true`). Antes de B21 eso no le daba nada: cuando el dueño real del mail entra a
otra empresa con esa cuenta, tiene que saber la contraseña o restablecerla, y el reset cierra
las otras sesiones. Con el vínculo automático (P3a), el dueño real entra con Google o Microsoft
**a esa misma cuenta**, y quien conoce la contraseña (o registró una passkey) ve las empresas
que se sumen después. Regla por defecto:

- **En el callback (todos los intents):** si la identidad del proveedor **se creó en este
  flujo** (su `created_at` es posterior a `startedAt` de la cookie; P3d y P4) y el usuario
  **existía antes** del flujo (`created_at` del usuario anterior a `startedAt`), se trata como
  una recuperación por mail:
  - `signOut(nuevo, "others")`;
  - contraseña reemplazada por una aleatoria de 32 bytes que nadie conoce
    (`admin.updateUserById`);
  - se borran las passkeys existentes (`admin.passkey.listPasskeys` / `deletePasskey`);
  - auditoría `auth.identity_linked` con `metadata.credentials_reset: true`, y aviso por mail
    (mail del sistema `security_identity_linked` de T2b, o la notificación `identity_linked` de
    Supabase si P7 la confirma) que explica cómo crear una contraseña nueva con "olvidé mi
    contraseña".
  - El TOTP no se borra: solo no da acceso. Si la persona no reconoce el TOTP que le piden, va
    el runbook de T14 ("TOTP desconocido después de vincular").
- **Excepción:** si el flujo lo inició una sesión del **mismo** usuario (`initiatorUserId`,
  como en el intent `test` o en `accept` con sesión abierta), no se toca nada, porque esa
  persona ya probó la cuenta. Así el owner que prueba la conexión no pierde la contraseña del
  break-glass. La T0 puede afinar la condición (por ejemplo, no resetear si la cuenta ya probó
  el mail después del deploy de B21, con una marca en `app_metadata`), sin aflojar el caso de
  arriba.
- **Por la misma razón, `resetPassword` también borra las passkeys** del usuario, además de
  cerrar las otras sesiones como hoy: una passkey registrada por otro no tiene que sobrevivir a
  una recuperación por mail. El mail de contraseña cambiada lo dice.
- Después del reset por vínculo, el callback manda a `/dashboard/account?notice=credentials_reset`
  (en vez del destino; si falta el TOTP, pasa antes por `/login`), donde "Mi cuenta" muestra el
  aviso "Desactivamos la contraseña y las passkeys anteriores" con el botón "Crear contraseña"
  (manda el mail de recuperación al propio usuario).

Cambiar esta regla es decisión tuya (tabla del final).

22. **Por defecto en v1, sin restringir por empresa:** si `AUTH_METHODS` incluye `google`, todos
    los usuarios pueden usar Google. Que una empresa **prohíba** métodos queda fuera de v1, salvo
    el "SSO obligatorio" de la parte C, que en la práctica deja afuera el resto.

### C. Política por empresa

23. **Conexión SSO por empresa** (`org_sso_connections`, una por proveedor), con estado
    `pending | active | disabled`:
    - **Google:** lista de `hd` permitidos (1 a 10 dominios en minúsculas).
    - **Microsoft:** `tenant_id` (uuid). El owner puede pegar el GUID o un dominio del tenant. El
      servidor resuelve el dominio con
      `GET https://login.microsoftonline.com/<dominio>/v2.0/.well-known/openid-configuration`
      y saca el `tid` del `issuer`. `resolveEntraTenantFn` no tiene RPC detrás que verifique
      el permiso, así que lo verifica el servidor: `authMiddleware`, rol **owner** en la
      empresa activa (de `session.memberships`), sesión `aal2`, límite propio de 20 por hora
      por usuario (`consumeRateLimit`), host fijo (solo el dominio va en la ruta, validado con
      regex: sin SSRF) y timeout de 5 s.
    - **Todas las server functions de la parte C** usan `authMiddleware`. Las que escriben
      dejan el permiso a su RPC (`has_role` + `aal2`), y las que leen usan el token del usuario
      (RLS o RPC con `has_role`). Ninguna usa la clave secreta salvo `sso_record_login` y
      `sso_purge_stale`.
    - **La conexión arranca en `pending`** y pasa a `active` sola cuando un **owner o admin** de
      esa empresa completa un ingreso con ese proveedor cuyos claims coinciden (botón "Probar
      conexión", intent `test`). Así no se exige una configuración que deja a todos afuera.
    - Editar los identificadores la devuelve a `pending` y borra los vínculos (decisión 26).
      **No se permite editar mientras el SSO está exigido.**
24. **Verificación de dominio por DNS: no es requisito en v1.** La conexión solo restringe a los
    propios miembros de la empresa, y la activación por ingreso de prueba prueba la
    configuración. Un owner malicioso que pone un `hd` ajeno solo se perjudica a sí mismo.
    - La verificación por DNS (TXT `huma-domain-verification=<token>` en `_huma.<dominio>`,
      consultado por DNS sobre HTTPS desde el Worker) se diseña en T11 y hace falta recién para
      **JIT** y para "captura de dominio".
    - Lista de dominios públicos que nunca se pueden verificar: `gmail.com`, `outlook.com`,
      `hotmail.com`, `live.com`, `yahoo.com`, `icloud.com`, `proton.me`, etc.
25. **SSO obligatorio** (`organizations.sso_required_at`, como `mfa_enforced_at`):
    - lo prende y apaga **solo el owner con sesión `aal2`**, y exige al menos una conexión
      `active`;
    - tiene 7 días de gracia, con opción "aplicar ahora";
    - **los owners quedan exentos (break-glass)**: entran con contraseña y TOTP aunque el IdP
      esté caído, y no se puede incluirlos en v1;
    - **el SSO obligatorio exige el MFA obligatorio**, para que la exención del owner nunca sea
      solo una contraseña:
      - `set_sso_enforcement(..., true)` rechaza con `mfa_enforcement_required` si
        `organizations.mfa_enforced_at` es null;
      - `set_mfa_enforcement(..., false)` (de B10, se redefine en T8) rechaza con
        `sso_enforced` mientras `sso_required_at` no sea null. El orden para apagar es primero
        el SSO y después el MFA;
      - durante los 7 días de gracia del MFA, el owner podría seguir sin TOTP: la pantalla lo
        avisa, y la exigencia de SSO se puede prender igual;
      - pgTAP cubre los dos rechazos;
    - mientras rige, una sesión que no es SSO de esa empresa **no tiene acceso a esa empresa**
      (sí a las otras empresas del mismo usuario). Para un miembro no owner, "olvidé mi
      contraseña", passkey o código por mail no saltean nada: dan sesiones no SSO, que la base
      rechaza en esa empresa;
    - no se puede deshabilitar la última conexión activa mientras rige.
26. **Vínculo por identificador estable, no por mail** (`user_sso_identities`), como piden Google
    (`sub`) y Microsoft (`tid` + `oid`):
    - el primer ingreso SSO válido de un miembro guarda `subject` (Google `sub`, Microsoft
      `oid`) por conexión;
    - si después llega el mismo mail con otro `subject` (cuenta borrada y recreada, dominio
      vencido y recomprado), **se rechaza** con `subject_mismatch` y se audita;
    - un owner o admin puede "Reiniciar vínculo" de un miembro (por ejemplo, si lo recontrataron
      y tiene cuenta nueva). Un `subject` no puede quedar vinculado a dos usuarios en la misma
      conexión.
27. **Registro de sesiones SSO** (`auth_session_sso`, clave `(session_id, organization_id)`):
    - **quién la escribe:** solo `sso_record_login`, ejecutable únicamente por `service_role`,
      que el callback llama después de leer los claims (decisión 17);
    - **qué guarda:** recibe `session_id` (del JWT nuevo), `user_id`, proveedor, `subject`,
      `tenant` (el `hd` o el `tid`), mail y verificación. Calcula **en SQL** contra qué
      conexiones de las empresas del usuario coincide, aplica la decisión 26, activa conexiones
      `pending` si el usuario es owner/admin, y devuelve las empresas satisfechas y los rechazos
      con su motivo;
    - **cómo se lee:** la base compara contra `auth.jwt() ->> 'session_id'`, que es firmado y no
      se puede falsificar. Una sesión con contraseña es otro `session_id` y no tiene fila;
    - **defensa extra en la base:** `sso_record_login` exige que la sesión se haya creado hace
      menos de 10 minutos y, si P2 lo confirma, que `auth.mfa_amr_claims` tenga para ese
      `session_id` el método `oauth`. Así ni un error del servidor registra como SSO una sesión
      de contraseña;
    - **auditoría sin filtrar datos de otras empresas:** `sso.login_rejected` se escribe solo en
      las empresas que tienen una conexión de ese proveedor, con `metadata` = motivo y
      proveedor. **Nunca** el `hd` / `tid` presentado, el `subject` ni el mail: si la persona
      es miembro de A y de B, B no tiene que enterarse de con qué cuenta de A entró;
    - **qué confirma P2:** que el `session_id` no cambia con el TOTP ni con el refresh.
28. **Edad máxima de la sesión SSO** (`organizations.sso_session_max_hours`, 1 a 168, por
    defecto 12): pasado ese tiempo desde `verified_at`, la base deja de aceptar la fila y hay que
    volver a pasar por el IdP. Es la respuesta a la falta de SLO y SCIM: si el IdP da de baja a
    alguien, su acceso a HUMA muere en como mucho N horas. La baja inmediata sigue siendo
    suspender la membresía.
29. **Tres capas, como el MFA:**
    - **Base:** `private.sso_satisfied(org)` se suma a `has_role`, `can_access` y
      `can_view_people` (se parte de la **versión vigente** de cada una), con
      `(m.role = 'owner' or private.sso_satisfied(org))`. `is_member` no se toca, porque el login
      necesita leer las membresías. El orden se fuerza con `case`, para que la búsqueda en el
      registro solo corra si la empresa exige SSO. `sso_satisfied` también exige que la sesión
      siga viva (`exists` en `auth.sessions` con ese `id` y `user_id`), así que revocar corta en
      el acto también por la Data API directa, y que la conexión esté `active`.
      - **También se redefine `private.shares_org`** (lo usa `profiles_select`) con la misma
        compuerta, para que una sesión no SSO no lea los nombres de los compañeros de esa
        empresa.
      - **Lo que sigue visible sin SSO, a propósito** (lo necesita el login, como con el MFA):
        la fila de `organizations`, las membresías de la empresa (ids, roles y estado),
        `module_permissions`, las filas propias de `org_notification_states` y
        `email_member_subscriptions`, y las RPC `mfa_requirement` y `sso_requirement`. pgTAP lo
        afirma de forma explícita (para que nadie lo amplíe sin darse cuenta) y T16 lo revisa.
    - **Servidor:** el paso de acceso pasa a ser `ok | challenge | enroll | sso`, con un tipo
      nuevo `AccessStep` en `sso-policy.ts` (`MfaStep` de `mfa.ts` no cambia). El SSO va
      primero y después el MFA. `authMiddleware` responde 403 con `sso` y `requireSessionFn`
      manda a `/login`.
      - **El chequeo de SSO va antes del atajo `aal2`** de `getMfaState`: una sesión `aal2` de
        contraseña en una empresa con SSO obligatorio no puede quedar en `ok`.
      - **Costo por request:** `getSession` suma `organizations.sso_required_at` a la consulta
        de membresías que ya hace. Si la empresa activa no exige SSO (null o en el futuro), no
        hay ninguna consulta extra; solo las empresas con la exigencia vigente pagan una RPC.
      - **Vencimiento a mitad del trabajo:** cuando pasa la edad máxima, las server functions
        empiezan a dar 403. El layout del dashboard vuelve a preguntar el estado de acceso al
        recuperar el foco y cada 5 minutos, y ante un 403; si el paso no es `ok`, navega a
        `/login?redirect=<ruta actual>`. Lo que se estaba escribiendo en un formulario se
        pierde (documentado; las 12 h por defecto lo hacen raro).
    - **Pantalla:** `/login` muestra "Tu empresa exige ingresar con Google Workspace" con el
      botón, "Usar otra cuenta" y, si tiene otras empresas, "Cambiar de empresa"
      (`switchOrganizationFn` ya usa `sessionMiddleware`).
30. **Invitaciones en empresas con SSO obligatorio** (exigencia prendida, también en la
    gracia):
    - para un rol que no es owner, la pantalla de aceptación muestra solo los botones del
      proveedor;
    - `acceptInvitation` con contraseña responde `sso_required`;
    - aceptar con el proveedor exige que los claims coincidan con una conexión `active` antes
      de reclamar (decisión 18, paso 4): si no, `sso_tenant_mismatch` y la invitación sigue
      pendiente;
    - `previewInvitation` suma `ssoProviders: ("google" | "microsoft")[]`;
    - al invitar, si la empresa tiene conexión de Google y el dominio del mail no está en sus
      `hd`, el diálogo avisa "Esta persona no va a poder entrar con Google Workspace" (aviso,
      no bloqueo; con Microsoft no se puede saber de antemano).
31. **Pantalla de preparación** (owner/admin), antes de exigir: por miembro muestra rol, si el
    dominio del mail coincide con la conexión de Google (con Microsoft no aplica: "—"), si ya
    entró por SSO (`last_verified_at`) y si tiene vínculo (sí/no, nunca el `subject`). Se lee
    con la RPC `sso_readiness`, sin datos de otras empresas. Sin miembros no owner muestra
    "Todavía no hay miembros para preparar".
32. **JIT: no en v1.** El alta sigue siendo solo por invitación. JIT (crear la membresía en el
    primer ingreso SSO de un dominio verificado) queda diseñado en T11 y necesita:
    - verificación DNS;
    - el hook Before User Created, o la precreación desde un "ingresá tu mail laboral";
    - rol `member` sin permisos por módulo;
    - y que P9 confirme el comportamiento del hook.

    La invitación masiva desde la nómina (para autoservicio) es de B14/B22, no de este bloque.

33. **Revocación de sesiones (resumen):**
    - **en la app:** `getSession` llama a `getUser` en cada request, y una sesión borrada falla
      en el acto (verificar en P6: `session_not_found`);
    - **en la base:** hay corte inmediato para empresas con SSO obligatorio (decisión 29); para
      el resto, el JWT vale hasta su vencimiento (1 h);
    - **la persona:** ve sus sesiones y cierra una o "todas las demás" (T3);
    - **el owner/admin:** suspende la membresía, con efecto inmediato en esa empresa. No se ofrece
      "cerrar las sesiones de un miembro", porque las sesiones son del usuario y no de la
      empresa: cortaría también su acceso a otras empresas;
    - **soporte:** `scripts/auth-support.ts --revoke-sessions` para incidentes.

### D. SAML (diseño, fuera de v1)

34. **SAML es la única conexión de verdad por empresa en Supabase**, y la carga soporte de HUMA
    con `supabase sso add --type saml --remote --metadata-url <url> --domains <dominios>` (o con
    la Management API).
    - **No es autoservicio:** hace falta permiso de escritura en el proyecto, y un token personal
      de la Management API en el Worker daría acceso a toda la cuenta.
    - Con Entra por SAML se usa `--dedicated-scope`, porque Entra pide un `EntityID` único por
      app.
35. **Mapeo explícito proveedor → empresa** (`org_saml_providers`: `sso_provider_id` único →
    `organization_id`, más los dominios), escrito solo por soporte con
    `scripts/auth-support.ts`.
36. **Invariante (vale también para B):** una identidad SAML **solo** puede obtener membresía en
    la empresa dueña de su proveedor. **Nunca se busca por mail entre empresas.**
    - Un usuario SAML es otra fila de `auth.users`, con otro `user_id` y sin membresías. Hoy
      `login()` le respondería `no_access`.
    - **Para darle membresía:**
      - **(a)** acepta una invitación de esa empresa cuyo mail coincide;
      - **(b)** opcional, por empresa (decisión tuya): en su primer ingreso, si en **esa**
        empresa hay una membresía activa no owner de otro usuario con el mismo mail, se
        **mueve** a él (el `user_id`, con permisos y auditoría; el trigger
        `guard_membership_change` ya deja hacerlo a `service_role`).
    - **Duplicados por mail:** la rama `email_exists` de `acceptInvitation` puede encontrar el
      usuario con contraseña y no el SAML (o al revés): T12 lo prueba y lo documenta.
37. **Exigencia y edad máxima con SAML:** `sso_satisfied` acepta también un JWT con
    `amr[].method = 'sso/saml'` cuyo `provider` esté mapeado a esa empresa, con el `timestamp`
    de ese `amr` dentro de `sso_session_max_hours`. No necesita filas en el registro. Los
    usuarios SAML no pueden registrar passkeys.
38. **Costos y entorno:** el proyecto de Supabase de producción tiene que ser Pro (ya previsto en
    B10). Staging es Free y **no tiene SAML**: para probarlo hace falta un proyecto de prueba Pro
    o pasar staging a Pro. Cada usuario SAML que entra en el mes suma un MAU de SSO: 50
    incluidos y USD 0,015 cada uno después.

### E. Código por mail (opcional, apagado por flag)

39. "Recibir un código por mail" en el login:
    - **Pedido:** `requestEmailCodeFn` (mail y token de Turnstile; Turnstile siempre, límite
      `email_code_send`) llama a `signInWithOtp` con `shouldCreateUser: false`. La respuesta es
      **siempre la misma**, exista o no la cuenta, **también en el tiempo**: Supabase manda el
      mail dentro del pedido solo si la cuenta existe, así que la llamada va en segundo plano
      (`waitUntil`, como la constancia de B6) y la server function responde enseguida. Si
      `waitUntil` no está disponible, se responde después de un tiempo fijo (la T0 lo decide).
      "Olvidé mi contraseña" tiene hoy el mismo oráculo de tiempo: queda anotado para B10/B11,
      no se toca acá.
    - **Verificación:** `verifyEmailCodeFn` (mail, código y Turnstile si hace falta; límite
      `email_code_verify`) llama a `verifyOtp` con `type: "email"` y termina con
      `finishSignIn(..., { method: "email_code" })`.
    - **Plantilla:** la `magic_link` de Supabase en español, **solo con el código
      `{{ .Token }}`, sin link**. Supabase no tiene plantillas por idioma: las personas con
      `locale = en` reciben el mail en español, igual que el de recuperación de hoy.
    - Vale lo mismo que "olvidé mi contraseña". El TOTP sigue aplicando.
    - `otp_expiry` no se cambia (es compartido con la recuperación).
    - Antes de prenderlo hay que **subir el límite de mails por hora del proyecto** en el panel
      de Supabase: es por proyecto y lo comparten resets y códigos (paso tuyo U7).

## Modelo de datos (borrador para la T0)

Migraciones asignadas (prefijo `20270108…`):

| Archivo                                                    | Tarea | Contenido                                                 |
| ---------------------------------------------------------- | ----- | --------------------------------------------------------- |
| `supabase/migrations/20270108000000_auth_sessions.sql`     | T3    | RPCs de sesiones propias (y `auth_session_meta` según P6) |
| `supabase/migrations/20270108000010_auth_mail_enums.sql`   | T2b   | Valores nuevos de `email_kind` (avisos de seguridad)      |
| `supabase/migrations/20270108000020_auth_mail.sql`         | T2b   | `auth_enqueue_security_mail` (solo `service_role`)        |
| `supabase/migrations/20270108000100_auth_placeholders.sql` | T6    | Funciones de precreados (sin tabla, decisión 20)          |
| `supabase/migrations/20270108010000_sso_policy_enums.sql`  | T8    | Enums (migración aparte, patrón `*_enums.sql`)            |
| `supabase/migrations/20270108010100_sso_policy.sql`        | T8    | Columnas, tablas, helper, compuertas y RPCs de la parte C |
| `supabase/migrations/20270108020000_org_domains.sql`       | T11   | Verificación de dominio y JIT (opcional)                  |
| `supabase/migrations/20270108030000_saml_providers.sql`    | T12   | Mapeo SAML (v2)                                           |

Todas siguen el brief: `organization_id` con FK y `on delete cascade`, FKs compuestas con la
empresa, `enable` + `force row level security`, solo políticas de `select`, escrituras por RPC
`security definer` con `set search_path = ''`, `revoke execute ... from public, anon` y
auditoría en la misma transacción. Las de `service_role` se revocan también de
`authenticated`. Las RPC con `p_org` verifican el permiso **antes** de validar argumentos (lo
exige el probe de `00_security_lint.test.sql`), y los errores de negocio van con
`errcode = 'P0001'` y el código en el mensaje (`sso_enforced`, `mfa_enforcement_required`,
`no_active_connection`, `last_active_connection`, `sso_enforced_locked`), para no mezclarlos con
el `42501` de permiso. Cada tabla pública nueva entra en `scripts/org-lifecycle.ts` (export o
exclusión con motivo) en la misma tarea que la crea.

```text
-- T3: sin tablas, salvo que P6 diga que auth.sessions no tiene IP ni navegador del usuario
list_my_sessions() returns table (id uuid, created_at, refreshed_at, user_agent text,
    ip text, aal text, is_current boolean)
    -- lee auth.sessions where user_id = auth.uid(); user_agent truncado a 200;
    -- is_current = (id = (auth.jwt()->>'session_id')::uuid). Columnas exactas: P6.
    -- Si el usuario tiene un factor TOTP verificado, exige aal2 (con aal1 no se ven IPs).
revoke_my_session(p_session_id uuid, p_ip inet) returns boolean
    -- delete from auth.sessions where id = p and user_id = auth.uid() and no es la actual;
    -- misma regla de aal2 que arriba; audita 'auth.session_revoked' con organization_id
    -- null (evento del usuario, no de una empresa). Que el delete arrastre los refresh
    -- tokens y que postgres pueda leer y borrar auth.sessions en el proyecto hosted: P6.
-- Plan B de P6 (tabla de usuario: sin organization_id, excepción justificada como profiles)
auth_session_meta      session_id uuid pk, user_id (FK auth.users cascade), created_at,
                       user_agent text (≤ 200), ip inet, method text
                       RLS forzado sin políticas; la escribe solo record_session_meta
                       (service_role, desde finishSignIn); la lee list_my_sessions (filas
                       propias); purge_session_meta() (service_role, misma migración de T3)
                       borra las de sesiones que ya no existen o de más de 30 días; la llama
                       el job diario auth.session_meta_purge, que registra la propia T3 (la
                       parte A puede salir sin la C, y sso_purge_stale vive en la rama c, que
                       sale de main sin T3). org-lifecycle: EXCLUDED ("metadatos de sesión del
                       usuario").

-- T6: sin tabla (decisión 20)
auth_stale_placeholders(p_limit int) returns setof uuid             solo service_role
    -- auth.users con raw_app_meta_data->>'huma_placeholder' = 'true', created_at < now() - 24 h,
    -- sin membresías (y sin cuentas de portal de B14 si existen); limit p_limit.
auth_placeholder_for_email(p_email citext) returns uuid             solo service_role
    -- el id si ese mail es un precreado con la marca y sin membresías; si no, null.

-- T8 enums
create type public.sso_provider as enum ('google', 'microsoft');
create type public.sso_connection_status as enum ('pending', 'active', 'disabled');

-- T8
organizations          + sso_required_at timestamptz null
                       + sso_session_max_hours smallint not null default 12
                         check (sso_session_max_hours between 1 and 168)
org_sso_connections    id, organization_id, provider, status default 'pending',
                       google_hosted_domains text[] null   (1..10, ^[a-z0-9-]+(\.[a-z0-9-]+)+$)
                       microsoft_tenant_id uuid null
                       check (google: domains not null and tenant null;
                              microsoft: tenant not null and domains null)
                       created_by, created_at, activated_by, activated_at,
                       disabled_by, disabled_at, updated_at
                       unique (organization_id, provider); unique (organization_id, id)
                       select: has_role(org, owner|admin)
user_sso_identities    id, organization_id, connection_id (FK compuesta → org_sso_connections
                       on delete cascade), user_id (FK auth.users on delete cascade), provider,
                       subject text (1..255), tenant text (1..255),
                       first_verified_at, last_verified_at
                       unique (connection_id, user_id); unique (connection_id, subject)
                       RLS sin políticas (minimización, decisión 8 bis): se lee solo por
                       sso_readiness (vínculo sí/no) y sso_record_login
auth_session_sso       session_id uuid, organization_id, user_id (FK auth.users cascade),
                       connection_id (FK compuesta cascade), verified_at timestamptz
                       primary key (session_id, organization_id); index (user_id)
                       RLS sin políticas: solo lo leen funciones security definer

-- org-lifecycle (T8): org_sso_connections → EXPORT_TABLES (scope org);
-- user_sso_identities → EXCLUDED ("vínculo técnico con el IdP; se rehace en el primer
-- ingreso"); auth_session_sso → EXCLUDED ("registro efímero de sesiones").
```

Helpers y RPCs de T8:

```text
private.sso_satisfied(org uuid) returns boolean        stable security definer
    -- true si la empresa no exige (sso_required_at null o > now()), o si existe una fila de
    -- auth_session_sso para (session_id del JWT, org, auth.uid()) con verified_at dentro de
    -- sso_session_max_hours, conexión 'active' y la sesión viva en auth.sessions.
    -- (T12 suma la rama SAML por amr.)
private.has_role / can_access / can_view_people        redefinidas con la compuerta
    -- partir de la versión vigente al momento de escribir la migración (hoy:
    -- has_role y can_access de 20261213000000_mfa.sql; can_view_people de
    -- 20261221100100_absences.sql) y revisar que ningún otro bloque las haya redefinido después.
private.shares_org(other uuid)                         redefinida con la compuerta
    -- hoy en 20261204000100_auth_tenancy.sql; la membresía propia cuenta solo si
    -- (mine.role = 'owner' or private.sso_satisfied(mine.organization_id)).

sso_requirement(p_organization_id) returns jsonb                    is_member (como mfa_requirement)
    -- { role, required, in_force, required_at, satisfied, providers[], session_max_hours }
save_sso_connection(p_org, p_provider, p_google_domains text[], p_microsoft_tenant uuid, p_ip)
                                                                    owner + aal2
    -- crea o edita; editar identificadores → 'pending' y borra vínculos y registro de esa
    -- conexión; rechaza si sso_required_at no es null.
disable_sso_connection(p_org, p_provider, p_ip)                     owner + aal2
    -- rechaza si es la última 'active' y la exigencia está prendida.
set_sso_enforcement(p_org, p_enabled, p_immediate, p_session_max_hours, p_ip) returns timestamptz
                                                                    owner + aal2
    -- exige ≥ 1 conexión 'active' y organizations.mfa_enforced_at no null
    -- (mfa_enforcement_required); enabled: now() si p_immediate, si no
    -- coalesce(actual, now() + 7 días); disabled: null.
set_mfa_enforcement(p_org, p_enabled)                               (existente, redefinida)
    -- igual que en 20261213000000_mfa.sql, más: p_enabled = false con sso_required_at no null
    -- → 'sso_enforced' (errcode P0001; mfa.ts lo mapea, ver T9). Misma firma: create or
    -- replace, sin drop.
reset_sso_identity(p_org, p_user_id, p_ip)                          owner/admin (has_role)
    -- borra vínculos y filas de registro de ese usuario en esa empresa.
sso_readiness(p_org) returns table (...)                            owner/admin
sso_record_login(p_session_id, p_user_id, p_provider, p_subject, p_tenant, p_email,
                 p_email_verified, p_ip) returns jsonb              solo service_role
    -- verifica que la sesión exista en auth.sessions para ese usuario, creada hace < 10 min
    -- (y con amr 'oauth' en auth.mfa_amr_claims si P2 lo confirma); por cada membresía
    -- activa: conexión del proveedor 'pending' o 'active' cuyo tenant coincide → vínculo
    -- (crear o comparar subject) → fila de registro (on conflict actualiza verified_at) →
    -- activar 'pending' si el rol es owner/admin; audita sso.login / sso.login_rejected
    -- (motivo tenant_mismatch, subject_mismatch o email_unverified, y proveedor; nunca el
    -- tenant, subject ni mail presentados) solo en empresas con conexión de ese proveedor,
    -- y sso.connection_activated.
sso_purge_stale() returns integer                                   solo service_role (cron)
    -- borra filas de registro cuya sesión ya no existe o con más de 30 días.
```

Auditoría nueva (`audit_log.action`):

- `auth.login` con `metadata.method`;
- `passkey.registered`, `passkey.renamed`, `passkey.deleted`, `passkey.login_failed`;
- `auth.session_revoked`, `auth.sessions_revoked_others`;
- `sso.connection_saved`, `sso.connection_activated`, `sso.connection_disabled`;
- `sso.enforcement_enabled`, `sso.enforcement_disabled`;
- `sso.login`, `sso.login_rejected`, `sso.identity_reset`;
- `invitation.accepted` con `metadata.method`;
- `auth.placeholder_created`, `auth.placeholder_purged`;
- `auth.identity_linked` (con `metadata.credentials_reset`) y `auth.passkeys_cleared` (reset
  de contraseña o vínculo nuevo, decisión 21 bis); `auth.passkeys_clear_failed` si el reset de
  contraseña no pudo borrar todas las passkeys (soporte corre `--delete-passkeys`).
- `sso.connection_saved` y `sso.connection_disabled` llevan los dominios o el tenant de antes y
  de después; `sso.connection_activated`, los que quedaron activos.

Nunca se auditan tokens, códigos ni credenciales, ni IP cruda o mail en `metadata` de eventos
sin organización (fallos de passkey, sesiones).

**Usos nuevos de la clave secreta** (a sumar en `docs/AUTH.md` al cierre):

- leer las identidades (`getUserById`) después del callback;
- crear, completar y borrar precreados (`app_metadata.huma_placeholder`);
- invalidar la contraseña y borrar passkeys en la recuperación (decisión 21 bis) y en
  `resetPassword`;
- `sso_record_login` y `sso_purge_stale` (y `record_session_meta` y `purge_session_meta` si P6
  obliga);
- en el script de soporte: borrar passkeys y sesiones de un usuario.

**Server functions** (patrón `src/lib/<dominio>.functions.ts` + `src/server/...`):

- `getLoginMethodsFn`;
- `passkeyLoginOptionsFn`, `passkeyLoginVerifyFn`, `passkeyRegisterOptionsFn`,
  `passkeyRegisterVerifyFn`, `listPasskeysFn`, `renamePasskeyFn`, `deletePasskeyFn`;
- `startOAuthFn`;
- `getAccessStatusFn` (T9; `getMfaStatusFn` queda igual);
- `listMySessionsFn`, `revokeMySessionFn`, `revokeOtherSessionsFn`, `listMyIdentitiesFn`;
- `getSsoSettingsFn`, `saveSsoConnectionFn`, `resolveEntraTenantFn`, `disableSsoConnectionFn`,
  `setSsoEnforcementFn`, `resetSsoIdentityFn`, `getSsoReadinessFn`;
- `requestEmailCodeFn`, `verifyEmailCodeFn`.

**Rutas:** `src/routes/auth.callback.ts` (ruta de servidor GET, nueva).

## Pasos tuyos

| Paso | Qué                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                    | Para    |
| ---- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ | ------- |
| U1   | **Google Cloud:** proyecto "HUMA", pantalla de consentimiento External (nombre, logo, mail de soporte, dominios autorizados), cliente OAuth "Web" con redirect `https://<ref-staging>.supabase.co/auth/v1/callback`. El client id y el secret se cargan **en el panel de Supabase** (Authentication → Providers → Google), nunca por chat. La verificación de marca, para que se vea el logo, es aparte (verificar si hace falta).                                                                     | T1, T6  |
| U2   | **Microsoft Entra:** app registration "Accounts in any organizational directory", redirect web `https://<ref-staging>.supabase.co/auth/v1/callback`, secret con vencimiento anotado en tu calendario (o certificado), claims opcionales `email` y **`xms_edov`** en el ID token. En el panel de Supabase, provider Azure con URL de tenant `https://login.microsoftonline.com/organizations`. **Publisher verification** (requiere ID de Microsoft Cloud Partner Program; es el mismo trámite que B8). | T1, T6  |
| U3   | **Cuentas de prueba:** un Google Workspace de prueba con dominio propio y un tenant de Entra de prueba (verificar costo y disponibilidad del programa de desarrolladores de Microsoft 365), con un usuario owner y uno miembro en cada uno.                                                                                                                                                                                                                                                            | T1, T15 |
| U4   | **Supabase staging:** Authentication → Passkeys → activar, con RP ID `huma-staging.sekai.com.ar`, origen `https://huma-staging.sekai.com.ar` y nombre `HUMA`. Redirect URLs: sumar `https://huma-staging.sekai.com.ar/auth/callback`. Confirmar que "Allow new users to sign up" sigue **apagado**.                                                                                                                                                                                                    | T1      |
| U5   | Variable `AUTH_METHODS` del Worker de staging (`wrangler secret put AUTH_METHODS --env staging`), primero `password,passkey` y después de B `password,passkey,google,microsoft`.                                                                                                                                                                                                                                                                                                                       | Merges  |
| U6   | Decidir el **dominio definitivo** antes de prender passkeys en producción.                                                                                                                                                                                                                                                                                                                                                                                                                             | A prod  |
| U7   | Solo si prendés E: subir en Supabase el límite de mails por hora de Auth y revisar la plantilla `magic_link` en el panel de staging y producción.                                                                                                                                                                                                                                                                                                                                                      | E       |
| U8   | Solo para D: proyecto Pro de prueba (o staging a Pro) y SAML activado.                                                                                                                                                                                                                                                                                                                                                                                                                                 | D       |
| U9   | **Google Workspace de cada cliente:** el admin del cliente puede tener que marcar HUMA como app de confianza en "Controles de API" si su Workspace bloquea apps no configuradas (verificar el comportamiento por defecto). Va a la guía del cliente.                                                                                                                                                                                                                                                   | C       |

Agregados a los pasos de arriba:

- **U1, publicar la app:** una app External en estado "Testing" solo deja entrar a los usuarios
  de prueba cargados (verificar el límite actual). Para clientes, la pantalla de consentimiento
  tiene que estar "In production"; con `openid email profile` no debería pedir revisión
  (verificar).
- **U2, en cada cliente de Microsoft:** si el tenant del cliente restringe el consentimiento de
  usuarios (habitual con apps de editores no verificados), su admin de Entra tiene que dar
  **consentimiento de administrador** a la app de HUMA. Va a la guía del cliente, como U9.
- **U2 y U4 son los que abren la puerta** (no `AUTH_METHODS`): prender un proveedor o las
  passkeys en Supabase los habilita también para quien llama a Supabase directo. Prendelos
  recién cuando la parte correspondiente esté en `main`.
- **"T1" en la columna "Para"** significa T1b (pruebas en staging, ver T1).
- **Límites de Auth de Supabase (P6):** si P6 confirma que Supabase ve la IP del Worker, subí en
  el panel de staging y producción los límites por IP de ingreso y verificación (Auth → Rate
  Limits), porque los comparten todas las empresas.

## Tareas

Antes de cada tarea, el agente lee `00-brief-agentes.md`, este archivo y `docs/B21-DESIGN.md`
(cuando exista). Las tareas que tocan `src/routes/login.tsx`, `src/routes/dashboard.account.tsx`
o `src/server/auth/actions.ts` **no** corren en paralelo entre sí. Las únicas que agregan rutas
son T6 (`auth.callback.ts`) y, eventualmente, T11. Si la T0 o una prueba de concepto cambia un
nombre o una firma, gana `docs/B21-DESIGN.md`.

**Ramas apiladas.** `feat/b21b-oauth` sale de `feat/b21a-passkeys` en cuanto terminan T2 y T2b
(T6 necesita `finishSignIn` y el helper de los avisos), y se mergea después de la a. `feat/b21c-sso-policy` sale de `main`
para T8 (solo SQL y pgTAP, en paralelo desde la fase 2); antes de T9 el coordinador mergea en
ella `main` con a y b ya mergeadas. El orden de merge (a, b, c) coincide con el de los
timestamps de las migraciones.

**Archivos compartidos con otros bloques** (el coordinador resuelve el merge):
`scripts/org-lifecycle.ts`, `src/server/cron/jobs.ts`, `src/server/email/render.ts`,
`supabase/config.jsonc` y `00_security_lint.test.sql`.

**Orden de T0 y T1:** primero **T1a** (pruebas locales), después **T0** (contrato, con esos
resultados), y **T1b** (pruebas en staging) cuando estén U1 a U4. Si T1b cambia algo, el
coordinador corrige `docs/B21-DESIGN.md` antes de T6 y T9. T2 a T5, T2b y T8 no esperan a
T1b.

### T0. Contrato — esfuerzo alto (después de T1a)

Escribir `docs/B21-DESIGN.md` contra el código del momento, **sin código**, con:

- nombres y firmas exactas de RPCs, server functions, cookies (`huma-pk`, `huma-oauth`) y
  formato firmado de la cookie;
- la forma exacta de las URLs de `authorize` y del canje PKCE (copiadas de `@supabase/auth-js`
  instalado);
- el refactor de `actions.ts` (`finishSignIn`, `claimInvitationForUser`);
- cómo se extiende el paso de acceso: **función nueva `getAccessStatusFn`** con
  `step: "ok" | "challenge" | "enroll" | "sso"`; `getMfaStatusFn` y `MfaStep` no cambian de
  tipo, para que T9 no rompa el typecheck de `login.tsx` mientras T7 lo edita (T10 pasa
  `login.tsx` a la función nueva);
- los límites exactos de los scopes nuevos y la política de Turnstile por scope;
- los mails del sistema `security_passkey_added` y `security_identity_linked` (o su descarte
  según P7) y la RPC que los encola;
- la condición exacta de "identidad creada en este flujo" de la decisión 21 bis (provisoria:
  P3d y P4 son de T1b, que corre después; el coordinador la ajusta antes de T6);
- que `setCookie` dentro de una ruta de servidor (`server.handlers.GET`) emite el
  `Set-Cookie` en una `Response` 303 armada a mano (un test de humo en el contrato);
- la API exacta de los helpers que crea T2 (`guard.ts`, `auth-rest.ts`, cookie firmada,
  lectura de sesión sin efectos) para que T4, T6 y T13 los usen sin tocarlos;
- si P6 obliga, la tabla `auth_session_meta` y `record_session_meta`;
- la lista final de archivos exclusivos por tarea.

Incorpora el resultado de T1a.

### T1. Pruebas de concepto (sí/no) — esfuerzo alto

Cada prueba deja su resultado (sí/no + evidencia) en `docs/B21-DESIGN.md`. El código de prueba
no queda en `main`.

- **T1a (local, un agente, antes de T0):** P1, P2 (sin OAuth), P6, P7 y P8, en su stack
  privado y en el navegador integrado.
- **T1b (staging, coordinador, después de U1 a U4):** P1 (solo si el toggle aplica en Free),
  P2 con OAuth, P3, P4, P5 y P6b. **Sin desplegar código:** el `redirect_to` apunta a
  `https://huma-staging.sekai.com.ar/auth/callback` (que todavía da 404, pero la URL trae el
  `?code=`); el coordinador genera el verifier y el challenge a mano, copia el `code` de la
  barra y lo canjea con `curl` contra `/auth/v1/token?grant_type=pkce`. Las filas de
  `auth.sessions`, `auth.identities` y `auth.mfa_amr_claims` se miran con el editor SQL del
  panel. P1 en staging = `curl` a `/auth/v1/passkeys/authentication/options` (opciones o
  `passkey_disabled`). Los usuarios de prueba que cree los borra al final.

| #   | Pregunta                                                                                                                                                                                                                          | Si da que no                                                                                                                                                                                                   |
| --- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| P1  | ¿Passkeys andan en local (CLI de `package.json`) y en staging (Free)? ¿El registro y el ingreso funcionan con los pasos REST llamados **desde el Worker** y la ceremonia en el navegador del origen de HUMA?                      | Se posterga la parte A. El plan B (WebAuthn propio con `@simplewebauthn/server` y emisión de sesión por `generateLink` + `verifyOtp`) **no** se hace sin una decisión tuya y una revisión de seguridad aparte. |
| P2  | Volcar el JWT (`aal`, `amr`, `session_id`) para contraseña, passkey, Google, Microsoft, después del TOTP y después de un refresh. ¿El `session_id` se mantiene con el TOTP y con el refresh?                                      | Si cambia, el registro de la parte C se reescribe en cada `verify` y refresh desde el servidor (T9), en vez de depender del `session_id` original.                                                             |
| P3  | Con `enable_signup` apagado: (a) Google con el mail de un usuario existente → mismo `user_id`; (b) sin usuario → ¿qué `error_code` llega al callback?; (c) usuario precreado con `admin.createUser` sin contraseña → ¿se vincula? | Si (c) falla: registro prendido + hook Before User Created que solo permite mails con invitación pendiente (antes, P9). Si (a) falla, no hay parte B.                                                          |
| P4  | ¿Dónde quedan `hd`, `tid`, `oid`, `sub` y `xms_edov` (`identity_data.custom_claims`)? ¿`updateUser` puede tocar `identity_data`? ¿`last_sign_in_at` de la identidad cambia en cada ingreso?                                       | Si los claims no llegan: la parte C hace su propia validación OIDC (canje de un `id_token` con el client de HUMA) y se replanifica T9.                                                                         |
| P5  | ¿Supabase acepta la URL de tenant `organizations`? ¿Rechaza cuentas personales? ¿`xms_edov` llega?                                                                                                                                | `common` + rechazo del tenant de cuentas personales en el callback.                                                                                                                                            |
| P6  | Columnas reales de `auth.sessions`. ¿Borrar una fila invalida el refresh? ¿`getUser` con el access token viejo falla en el acto?                                                                                                  | Si `getUser` no falla, la revocación en la app tarda hasta el vencimiento del JWT (1 h): se documenta y se baja `jwt_expiry` solo si lo decidís.                                                               |
| P7  | ¿Qué notificaciones de seguridad ofrece Supabase (`identity_linked`, `mfa_factor_enrolled`, algo de passkeys) en el esquema de `config.jsonc` y en el panel?                                                                      | Plantillas propias en la cola de B4.                                                                                                                                                                           |
| P8  | ¿Cuántos orígenes acepta `webauthn.rp_origins`? ¿Anda RP ID `localhost` con orígenes `*.localhost` en Chrome? ¿Se puede probar con un autenticador virtual (CDP `WebAuthn.addVirtualAuthenticator`) en el navegador integrado?    | Lista fija de orígenes locales; si no hay autenticador virtual, la prueba manual la hace el coordinador.                                                                                                       |
| P9  | (Solo para T11/T12) ¿El hook Before User Created corre con `admin.createUser`, OAuth y SAML? ¿El registro apagado bloquea SAML?                                                                                                   | JIT por precreación desde "ingresá tu mail laboral".                                                                                                                                                           |

Preguntas que se suman a las de la tabla:

- **P1, además:** ¿qué códigos de error devuelve Supabase en cada paso de passkeys (los de T4
  no están en `auth-js`)? ¿`/passkeys/registration/options` exige `aal2` si el usuario tiene
  TOTP, o alcanza un `aal1`? (si alcanza, la decisión 11 es solo de la app; ver 21 bis). ¿Apagar
  y volver a prender passkeys en el panel conserva las credenciales registradas?
- **P2, además:** ¿`auth.mfa_amr_claims` tiene el método `oauth` (o `passkey`) para el
  `session_id`, y sirve para que `sso_record_login` lo exija?
- **P3 (d):** cuando Supabase vincula una identidad nueva a un usuario existente, ¿el
  `created_at` de esa identidad es la hora del vínculo? ¿Qué pasa con un usuario creado con
  contraseña por `admin.createUser` (`email_confirm: true`): se vincula igual (el caso de la
  decisión 21 bis)? ¿"Olvidé mi contraseña" funciona para un usuario sin contraseña?
  Si (d) no permite distinguir el vínculo nuevo: plan B = comparar la cantidad de identidades
  del usuario antes (leída en `startOAuthFn` cuando el mail existe) y después.
- **P6, además:** ¿qué `ip` y `user_agent` guarda `auth.sessions` cuando llama el Worker? ¿Cambian
  si el Worker manda el `User-Agent` y un `X-Forwarded-For` con la IP del navegador?
  Plan B: tabla `auth_session_meta` (T3) escrita por `finishSignIn`. ¿Los límites por IP de
  Supabase Auth ven la IP del Worker?
- **P6b (staging):** lo mismo que P6 en el proyecto hosted (su proxy puede tratar
  `X-Forwarded-For` distinto que el local), y que el dueño de las migraciones (`postgres`)
  puede **leer y borrar** `auth.sessions` ahí. Si no puede borrar: `revoke_my_session` se
  reemplaza por cerrar "todas las demás" (`signOut(..., "others")`) y se documenta; si no
  puede leer: la compuerta de SSO no mira `auth.sessions` y la revocación en la base espera al
  vencimiento del JWT (se documenta y se avisa al usuario).

### Base común (rama `feat/b21a-passkeys`)

**T2. Final de login común, métodos por entorno y configuración — esfuerzo alto** (en paralelo
con T3 y T8)

Archivos exclusivos:

- `src/server/auth/sign-in.ts` (+ `sign-in.test.ts`): `finishSignIn`;
- `src/server/auth/actions.ts`: `login()` usa `finishSignIn`, sin cambio de conducta; saca
  `guardAttempt` y `failAttempt` a `guard.ts` y los importa de ahí;
- `src/server/auth/guard.ts` (+ test): `guardAttempt` / `failAttempt` exportados, con la
  política de Turnstile por scope;
- `src/server/auth/auth-rest.ts` (+ test): cliente REST de Supabase Auth con
  `GET | POST | PATCH | DELETE` y bearer opcional (el patrón de `authFetch`; `mfa.ts` no se
  toca);
- `src/server/auth/cookies.ts`: exporta las opciones base y suma `writeSignedCookie` /
  `readSignedCookie` (HMAC con `LINK_SIGNING_SECRET`, prefijo por propósito, vencimiento
  adentro del valor);
- `src/server/auth/session.ts`: una lectura **sin efectos** (`loadSessionReadOnly(tokens)` o
  una opción equivalente que fija la T0): no refresca, no llama a `clearAuthCookies` ni a
  `writeActiveOrg`. La usan `finishSignIn` y el callback;
- `src/server/auth/clients.ts`: solo si P6 dice que sirve, el cliente de Auth reenvía el
  `User-Agent` (y la IP) del navegador en las llamadas que crean sesión;
- `src/server/auth/login-methods.ts` (+ test): parseo de `AUTH_METHODS`; valores desconocidos
  se ignoran; vacío = `["password"]`; `password` siempre está (decisión 3);
- `src/server/env.ts`: getter `authMethods`;
- `src/lib/auth.functions.ts`: solo `getLoginMethodsFn`;
- `src/server/security/auth-limits.ts` (+ test): los scopes de la decisión 6 y
  `CAPTCHA_POLICY` por scope (reemplaza el `forgot` escrito a mano en `captchaRequired`);
- `supabase/config.jsonc`:
  - `enable_signup: false`, igual que staging. Nada del repo usa `signUp`: los usuarios se crean
    solo al aceptar una invitación (`admin.createUser` en `actions.ts`; el bootstrap genera una
    invitación), y así lo que pase en local con OAuth y precreados coincide con lo hosted;
  - `auth.passkey.enabled = true` y `auth.webauthn` local;
  - `additional_redirect_urls` con `http://127.0.0.1:*/auth/callback`,
    `http://localhost:*/auth/callback` y `http://*.localhost:*/auth/callback`;
  - bloques `external.google` y `external.azure` en `enabled: false` con
    `env(SUPABASE_AUTH_EXTERNAL_GOOGLE_SECRET)` y `env(SUPABASE_AUTH_EXTERNAL_AZURE_SECRET)`;
  - notificaciones según P7;
- `.dev.vars.example`: `AUTH_METHODS=password,passkey`.

Tests:

- `finishSignIn` sin membresías revoca y responde `no_access`, sin escribir cookies; con
  membresías escribe cookies y audita con `method`;
- la lectura sin efectos no llama a `setCookie` ni a `deleteCookie` aunque el token no valide;
- `AUTH_METHODS` vacío, con basura o sin `password` → incluye `password`;
- política de Turnstile: `passkey` y `oauth_*` nunca, `email_code_send` y `forgot` siempre,
  `login` y `email_code_verify` desde el tercer fallo;
- cookie firmada: adulterada, vencida, con otro prefijo de propósito → inválida;
- `login()` mantiene sus tests (`actions.test.ts` y `accept-invitation.test.ts`) en verde.

**T3. Sesiones propias en "Mi cuenta" — esfuerzo alto** (en paralelo con T2 y T8)

Archivos exclusivos:

- `supabase/migrations/20270108000000_auth_sessions.sql` y
  `supabase/tests/database/b21_sessions.test.sql`;
- `src/server/auth/sessions.ts` (+ test);
- `src/lib/sessions.functions.ts` (`listMySessionsFn`, `revokeMySessionFn`,
  `revokeOtherSessionsFn` con `admin.signOut(token, "others")`), todas con `authMiddleware`;
- `src/components/account/sessions-section.tsx`;
- `src/routes/dashboard.account.tsx` (solo montar la sección);
- `src/locales/{es,en}/sessions.ts`;
- si P6 obliga a `auth_session_meta`: la tabla, `record_session_meta` y `purge_session_meta`
  van en esta migración, el job diario `auth.session_meta_purge` (03:30 UTC, con el mismo
  patrón que `email.purge`) se registra en `src/server/cron/jobs.ts` (archivo compartido; en la fase 2
  ninguna otra tarea de B21 lo toca), la tabla entra en `EXCLUDED_TABLES` de `scripts/org-lifecycle.ts`, y `finishSignIn` (T2)
  llama a la RPC con la firma que fija la T0 (las dos tareas corren en paralelo contra el
  contrato).

pgTAP: solo se ven las sesiones propias; `is_current` es correcto; cerrar una sesión propia que
no es la actual funciona y se audita; cerrar la actual o una ajena no hace nada (o da
`forbidden`); con un factor TOTP verificado y sesión `aal1`, listar y cerrar dan `forbidden`;
`anon` no ejecuta; si existe `auth_session_meta`, `authenticated` no la lee directo.

UI: lista con navegador (user agent resumido), IP, último uso y "esta sesión"; "Cerrar" y
"Cerrar todas las demás", con confirmación. Las sesiones de antes de B21 (o sin metadatos)
muestran "Dispositivo desconocido". Con una sola sesión, "Cerrar todas las demás" no aparece.
En el teléfono la lista se apila (sin tabla ancha).

**T2b. Avisos de seguridad por mail — esfuerzo alto** (en paralelo con T2, T3 y T8; si P7
confirma que Supabase ya manda `identity_linked` y un aviso de passkeys, la T0 la achica o la
descarta)

Archivos exclusivos:

- `supabase/migrations/20270108000010_auth_mail_enums.sql`: suma a `public.email_kind` los
  valores `security_passkey_added` y `security_identity_linked` con
  `alter type ... add value if not exists` (migración aparte, patrón `*_enums.sql`);
- `supabase/migrations/20270108000020_auth_mail.sql`: RPC `auth_enqueue_security_mail` (tipo,
  `p_user_id`, `p_params jsonb`, clave de idempotencia), solo `service_role`: lee el mail del
  usuario de `auth.users`, encola con `private.email_enqueue` con `organization_id` null y
  `recipient_type = 'system'` (como `lead_notification`), `params` sin tokens ni IP;
- `supabase/tests/database/b21_security_mail.test.sql`: solo `service_role`; un `p_kind` que
  no es de seguridad se rechaza; idempotencia;
- `src/server/email/render.ts` (+ test): los dos casos nuevos en el `switch`, en el idioma de
  `profiles.locale` (es/en), con el nombre de la passkey escapado;
- `src/server/auth/security-mail.ts` (+ test): `enqueuePasskeyAdded(userId, name)` y
  `enqueueIdentityLinked(userId, provider)`, que usan T4 y T6.

Fuera de producción rige `EMAIL_ALLOWLIST` como para el resto de los mails.

### Parte A. Passkeys (rama `feat/b21a-passkeys`)

**T4. Passkeys en el servidor y helpers del navegador — esfuerzo alto** (después de T2 y T2b)

Archivos exclusivos:

- `src/server/auth/passkeys.ts` (+ test);
- `src/lib/passkeys.functions.ts`;
- `src/lib/passkeys/webauthn-json.ts` (+ test) y `src/lib/passkeys/types.ts`.

El aviso de passkey nueva se encola con el helper de T2b (no toca `catalog.ts` ni `render.ts`).

Implementar las decisiones 10 a 12:

- cookie `huma-pk` firmada (helper de T2);
- REST con `auth-rest.ts` y límites con `guard.ts` (de T2; no se tocan);
- zod con tamaños máximos (credencial ≤ 16 KB, `friendlyName` ≤ 120);
- mapeo de errores de Supabase a códigos propios. Solo `webauthn_challenge_expired` está en
  `auth-js`; el resto sale de P1 y se ajusta a lo que devuelva Supabase:
  - `webauthn_challenge_expired` → `expired`;
  - `webauthn_challenge_not_found` y `webauthn_credential_not_found` → `invalid` (verificar);
  - `webauthn_verification_failed` → `invalid` (verificar);
  - `passkey_disabled` → `unavailable` (verificar);
  - `too_many_passkeys` → `limit` (verificar);
  - `webauthn_credential_exists` → `already_registered` (verificar);
  - **cualquier otro código o un 5xx** → `invalid` en el ingreso y `failed` en el registro,
    con `console.error` del código (sin PII);
- límite `passkey`; solo una verificación rechazada cuenta como fallo;
- `reauth_required` (decisión 11: reciente en todos los casos);
- auditoría (`passkey.login_failed` sin organización ni mail).

Tests vitest con `fetch` simulado:

- las opciones de ingreso no mandan bearer;
- el ingreso sin cookie o con otro `challenge_id` da `invalid`;
- el ingreso correcto termina en `finishSignIn` con `method: "passkey"`;
- el registro sin sesión reciente da `reauth_required`, también con una sesión `aal2` cuyo
  último `amr` tiene más de 10 minutos;
- un código de error desconocido de Supabase da `invalid` / `failed`;
- `method_disabled` si `AUTH_METHODS` no incluye `passkey`;
- `webauthn-json`: ida y vuelta de base64url y conversión de opciones (`challenge`,
  `user.id`, `allowCredentials[].id`, `excludeCredentials[].id`) y de credenciales simuladas.

**T5. Pantallas de passkeys — esfuerzo medio** (después de T4)

Archivos exclusivos:

- `src/components/account/passkeys-section.tsx`: lista con nombre, alta, último uso,
  renombrar, borrar con confirmación y aviso si el navegador no soporta;
- `src/components/auth/passkey-sign-in-button.tsx`;
- `src/routes/login.tsx` (el botón y el manejo de `reauth`);
- `src/routes/dashboard.account.tsx` (montar la sección);
- `src/locales/{es,en}/passkeys.ts`.

El botón solo aparece si `getLoginMethodsFn` incluye `passkey` y el navegador soporta WebAuthn
(en los navegadores dentro de apps de mail suele no estar: el botón no se muestra). Si la
persona cancela la ceremonia (`NotAllowedError`), la pantalla vuelve al estado inicial sin
mensaje de error ni llamada al servidor. Sin passkeys, "Mi cuenta" muestra "Todavía no
registraste passkeys" y el botón de alta. `reauth_required` muestra "Por seguridad, volvé a
ingresar para registrar una passkey" con el botón que hace lo de la decisión 11.
Probado en Chrome con autenticador virtual (P8) o, si no se puede, a mano por el coordinador.

### Parte B. Google y Microsoft (rama `feat/b21b-oauth`)

**T6. OAuth en el servidor, callback y aceptar sin contraseña — esfuerzo alto (no bajar)**
(después de T2, T2b y T1b, porque P3 y P4 definen el callback; en paralelo con T4)

Archivos exclusivos:

- `src/server/auth/oauth-state.ts` (+ test): PKCE y cookie firmada;
- `src/server/auth/oauth.ts` (+ test): URL de `authorize`, canje, intents;
- `src/server/auth/identity-claims.ts` (+ test);
- `src/lib/oauth.functions.ts` (`startOAuthFn`, `listMyIdentitiesFn`);
- `src/routes/auth.callback.ts` y `src/routeTree.gen.ts`;
- `src/server/auth/actions.ts` (`claimInvitationForUser`, precreados en la rama con
  contraseña, `existing_account_password` con la pista de la decisión 20, y `resetPassword`
  que también borra las passkeys, decisión 21 bis);
- `src/server/auth/credential-reset.ts` (+ test): la recuperación de la decisión 21 bis
  (cerrar las otras sesiones, contraseña aleatoria, borrar passkeys, auditar, encolar el aviso
  con el helper de T2b); la usan el callback y `resetPassword`;
- `supabase/migrations/20270108000100_auth_placeholders.sql` (las dos funciones de
  `service_role` de la decisión 20; sin tabla) y
  `supabase/tests/database/b21_placeholders.test.sql`;
- `src/server/auth/placeholder-janitor.ts` (+ test) y su registro en `src/server/cron/jobs.ts`
  (al final de la lista, una vez por hora, de a 50; no encola mails, así que no importa si va
  antes o después de `email.drain`).

Tests vitest:

- challenge PKCE con el vector de RFC 7636 (`dBjftJeZ4CVP-mB92K27uhbUJU1p1r_wW1gFWFOEjXk` →
  `E9Melhoa2OwvFrEMTJguCHaoeK1t8URWbuGJSstw-cM`);
- cookie adulterada, vencida o ausente → `sso_failed`, sin canje;
- `redirect` externo saneado con `safeRedirect`;
- `microsoft` → `provider=azure`;
- `signup_disabled` → `sso_no_account`;
- `email_mismatch` revoca la sesión nueva, no escribe cookies y borra el precreado;
- intent `test` con otro usuario conserva las cookies previas (incluida `huma-org`) y no
  llama a `clearAuthCookies`;
- intent `test` con el mismo usuario cierra la sesión anterior y, si falta el TOTP, redirige a
  `/login?redirect=/dashboard/admin`;
- se elige la identidad más reciente del proveedor;
- `provider_token` nunca aparece en logs ni en respuestas;
- sin `code` ni `error` → `sso_failed`; la respuesta es un 303 con `Location` relativo;
- `claimInvitationForUser` revierte igual que hoy;
- **decisión 21 bis:** identidad creada en el flujo sobre un usuario que ya existía → cierra
  las otras sesiones, cambia la contraseña, borra passkeys, audita y encola el aviso, y manda
  a `/dashboard/account?notice=credentials_reset`; con `initiatorUserId` igual al usuario →
  no toca nada; usuario precreado en el mismo flujo → no toca nada;
- `resetPassword` borra las passkeys del usuario;
- precreado: `createUser` con `email_exists` sigue sin precrear; la marca
  `huma_placeholder` se saca al reclamar; aceptar con contraseña sobre un precreado le pone la
  contraseña;
- el janitor solo borra precreados viejos sin membresías, de a 50 como máximo.

pgTAP en `b21_placeholders.test.sql`: las dos funciones solo las ejecuta `service_role` (no
`authenticated` ni `anon`); `auth_stale_placeholders` no devuelve usuarios sin la marca, con
membresías o de menos de 24 h; `auth_placeholder_for_email` devuelve null para un usuario
común.

Todo se prueba con mocks (los agentes no tienen credenciales de Google ni Microsoft). La prueba
real es T15.

**T7. Pantallas de Google y Microsoft — esfuerzo medio** (después de T5 y T6)

Archivos exclusivos:

- `src/components/auth/sso-buttons.tsx`: logos oficiales en SVG local, textos de las guías de
  marca de cada proveedor;
- `src/routes/login.tsx`: botones, errores que vuelven del callback (`?error=`), y el caso
  "sesión iniciada con paso `ok` al montar → navegar a `redirect`" (decisión 2). Se prueba
  entrando a `/login?redirect=/dashboard/calendar` ya logueado: tiene que llegar al calendario
  sin ver el formulario;
- `src/routes/auth.accept-invite.tsx`: botones; nombre y apellido se piden antes de redirigir;
- `src/components/account/identities-section.tsx`: identidades vinculadas, solo lectura en v1,
  y el aviso de `?notice=credentials_reset` con el botón "Crear contraseña" (decisión 21 bis);
- `src/routes/dashboard.account.tsx` (montar la sección);
- `src/locales/{es,en}/sso.ts`.

**Navegadores dentro de apps** (Gmail, Outlook, LinkedIn en el teléfono): Google rechaza el
OAuth en esas vistas (`disallowed_useragent`), y los links de invitación se abren justo ahí.
`sso-buttons.tsx` detecta los casos conocidos por user agent y, en vez de redirigir, muestra
"Abrí este link en Chrome o Safari para continuar con Google" con un botón para copiar el link.
La contraseña sigue visible (salvo en empresas con SSO obligatorio, decisión 30). Cada error
del callback (`sso_failed`, `sso_no_account`, `email_mismatch`, `sso_tenant_mismatch`,
`method_disabled`) tiene su texto en es y en.

### Parte C. Política por empresa (rama `feat/b21c-sso-policy`)

**T8. Migración de la política SSO y pgTAP — esfuerzo alto (no bajar)** (en paralelo con T2 y
T3)

Archivos exclusivos: `20270108010000_sso_policy_enums.sql`, `20270108010100_sso_policy.sql`,
`supabase/tests/database/b21_sso_policy.test.sql`, `scripts/org-lifecycle.ts` (las tres tablas
nuevas, ver "Modelo de datos"; sin eso falla `org-lifecycle.test.ts`) y, solo si el probe
genérico no alcanza para alguna RPC, `supabase/tests/database/00_security_lint.test.sql`
(`sec_probe_cases` o `sec_probe_manual`, con el motivo).

Antes de escribir las redefiniciones, el agente busca en `supabase/migrations/` (en `main` y en
las ramas abiertas que el coordinador le indique) la **última** versión de cada uno de estos
helpers: `has_role`, `can_access`, `can_view_people`, `shares_org` y `set_mfa_enforcement`.
Copia de ahí y agrega la compuerta. Hoy B15 planea sumar `payslips` a `can_view_people` con timestamp
`20270102…`, menor que el de B21 (ver "Dependencias").

pgTAP (con `request.jwt.claims` incluyendo `session_id` y filas de prueba en `auth.sessions`):

- **aislamiento y permisos de las RPCs:**
  - aislamiento entre empresas de conexiones, vínculos y preparación;
  - un no owner no guarda conexiones;
  - un owner `aal1` tampoco (hace falta `aal2`);
  - exigir sin conexión activa falla;
  - editar identificadores con la exigencia prendida falla;
  - no se puede deshabilitar la última conexión activa si rige;
- **`sso_record_login`:**
  - `tenant` distinto → rechazo;
  - el primer ingreso vincula;
  - otro `subject` → `subject_mismatch`;
  - un `subject` de otro usuario en la misma conexión → rechazo;
  - un miembro no activa `pending` y un admin sí;
  - el mail no verificado se rechaza;
  - una sesión creada hace más de 10 minutos, o de otro usuario, se rechaza;
  - `sso.login_rejected` solo aparece en empresas con conexión de ese proveedor y su
    `metadata` no tiene `tenant`, `subject` ni mail;
- **la compuerta, de forma conductual** (`select` de `employees` y llamadas a RPCs reales como
  miembro con `view`):
  - sin fila de registro → 0 filas / `forbidden` con la exigencia vigente;
  - acceso normal en la gracia;
  - el owner siempre exento;
  - una fila de otro `session_id` no sirve;
  - `verified_at` más viejo que `sso_session_max_hours` no sirve;
  - borrar la fila de `auth.sessions` corta el acceso;
  - una conexión `disabled` no sirve;
  - el MFA sigue exigido para el admin (`aal1` sin acceso aunque tenga SSO);
  - sin SSO, `profiles` de los compañeros da 0 filas (`shares_org`);
  - **lo que queda visible a propósito** (decisión 29): sin SSO, el miembro sigue leyendo su
    `organizations`, las `memberships` de la empresa y `mfa_requirement` / `sso_requirement`.
    El test lo afirma para que nadie lo amplíe ni lo cierre sin querer (el login lo
    necesita);
  - una empresa sin exigencia no paga la búsqueda (el `case` corta antes de leer el
    registro; se verifica con un usuario sin filas de registro que igual tiene acceso);
- **`reset_sso_identity`;**
- **MFA y SSO juntos (decisión 25):** `set_sso_enforcement(true)` sin `mfa_enforced_at` →
  `mfa_enforcement_required`; `set_mfa_enforcement(false)` con SSO exigido → `sso_enforced`;
  apagar primero el SSO y después el MFA funciona; `set_mfa_enforcement` conserva su conducta
  de B10 (`25_mfa.test.sql` sigue en verde);
- **funciones de `service_role` no ejecutables por `authenticated`;**
- **`user_sso_identities` y `auth_session_sso` sin `select` para `authenticated`** (ni el
  propio usuario ni el owner leen el `subject`);
- **auditoría;**
- **guarda contra pisadas:** `pg_get_functiondef` de `private.has_role`, `private.can_access` y
  `private.can_view_people` contiene `sso_satisfied` **y** `mfa_satisfied`, y el de
  `private.shares_org` contiene `sso_satisfied`. Así, si otro bloque redefine un helper sin la
  compuerta, el CI falla.
- `00_security_lint.test.sql` sigue en verde (las RPC con `p_org` verifican el permiso antes
  de validar argumentos).

**Vuelta atrás de la compuerta:** no hay migraciones "down". Si la compuerta rompe algo en
staging, el arreglo es una migración nueva (con timestamp posterior, en el rango) que vuelve a
poner las versiones vigentes sin `sso_satisfied`; mientras tanto, como ninguna empresa tiene
`sso_required_at`, `sso_satisfied` devuelve verdadero y la compuerta no cambia nada.

**T9. Servidor de la política SSO — esfuerzo alto (no bajar)** (después de T6 y T8)

Archivos exclusivos:

- `src/server/auth/sso-policy.ts` (+ test): lectura de `sso_requirement` y función pura del paso
  de acceso, con una tabla de casos (aal, factor, MFA vigente, SSO vigente, SSO satisfecho, rol
  owner) → paso;
- `src/server/auth/sso-connections.ts` (+ test);
- `src/server/auth/entra-tenant.ts` (+ test): resuelve dominio → `tid` desde el `issuer`; solo
  dominios válidos; GUID validado; timeout de 5 s;
- `src/lib/sso.functions.ts` (`resolveEntraTenantFn` con la guarda de la decisión 23: owner,
  `aal2`, 20 por hora por usuario);
- `src/lib/sso/{types,schemas,queries,hooks}.ts`;
- `src/lib/auth.functions.ts`: `authMiddleware`, `requireSessionFn` y `getAccessStatusFn`
  (nueva) con el paso `sso`. `getMfaStatusFn` no cambia de tipo (T0);
- `src/server/auth/session.ts`: `SessionMembership.ssoRequiredAt` (de la misma consulta de
  membresías) para el atajo de la decisión 29;
- `src/server/auth/mfa.ts`: solo `setEnforcement`, que mapea el error `sso_enforced`
  (`P0001`) a un error propio en vez de `forbidden`; `MfaStep` y el atajo `aal2` no se tocan
  (el chequeo de SSO se hace antes, en `sso-policy.ts`);
- `src/server/auth/oauth.ts`: llamar a `sso_record_login` en `login`, `accept` (después de
  `claimInvitationForUser`) y `test`; en `accept` con SSO exigido, chequear el tenant antes de
  reclamar (`sso_tenant_mismatch`); el intent `test` vuelve a `/dashboard/admin`; el callback
  incluye el paso `sso` en su cálculo (decisión 2);
- `src/server/auth/actions.ts` (decisión 30, después de T6, que tocó el mismo archivo):
  - `previewInvitation` devuelve `ssoProviders`;
  - `acceptInvitation` con contraseña responde `sso_required` si la empresa exige SSO y el rol
    no es owner;
- el job `sso.purge` (diario) en `src/server/cron/jobs.ts`, que llama a `sso_purge_stale`
  (`auth_session_meta` la purga el job de T3).

Tests vitest:

- tabla de pasos de `sso-policy.ts`, incluida una sesión `aal2` de contraseña en una empresa con
  SSO vigente → `sso` (no `ok`);
- sin `ssoRequiredAt` vigente en la empresa activa, el paso no hace ninguna llamada extra
  (`fetch` simulado sin llamadas a `sso_requirement`);
- `acceptInvitation` con contraseña en una empresa con SSO obligatorio: `sso_required` para
  `member`, `admin` y `leader`; sigue andando para `owner`;
- `accept` por OAuth con un `hd` / `tid` que no coincide → `sso_tenant_mismatch`, invitación
  sin reclamar;
- `previewInvitation` trae `ssoProviders` (vacío sin conexiones activas o sin exigencia);
- un callback `login` cuyo paso es `sso` redirige a `/login`;
- `setEnforcement` con `sso_enforced` devuelve ese error y no `forbidden`;
- `resolveEntraTenantFn` da 403 a un admin no owner y a un owner `aal1`;
- `entra-tenant`: `issuer` válido e inválido, y timeout.

**T10. Pantallas de la política SSO — esfuerzo medio** (después de T7 y T9)

Archivos exclusivos:

- `src/components/admin/sso-section.tsx`: conexiones por proveedor con estado, "Probar
  conexión", exigencia con gracia o "ahora" (con "ahora", la confirmación dice que las sesiones
  abiertas que no son SSO pierden el acceso en el acto), edad máxima de sesión, avisos de
  bloqueo y el link
  a la guía del cliente (U9). El owner edita; el admin ve y reinicia vínculos;
- `src/components/admin/sso-readiness-table.tsx`;
- `src/routes/dashboard.admin.tsx` (montar la sección, y el aviso del diálogo de invitación de
  la decisión 30 para mails fuera de los `hd` de la conexión);
- `src/routes/login.tsx` (el paso `sso`, pasando a `getAccessStatusFn`);
- `src/routes/auth.accept-invite.tsx` (decisión 30): si `ssoProviders` no está vacío y el rol
  invitado no es owner, se ocultan la contraseña y el formulario, y solo quedan los botones del
  proveedor; si el servidor responde `sso_required` o `sso_tenant_mismatch`, se muestra el
  mensaje y los botones;
- `src/components/sso-grace-banner.tsx` y su montaje en `src/routes/dashboard.tsx` (aviso a los
  miembros durante la gracia) más el re-chequeo de acceso de la decisión 29 (al recuperar el
  foco, cada 5 minutos y ante un 403 → `/login?redirect=<ruta actual>`);
- `src/routes/dashboard.account.tsx`: solo el mensaje de `sso_enforced` en el interruptor del
  MFA obligatorio ("Primero apagá el SSO obligatorio en Administración");
- `src/locales/{es,en}/sso.ts` (claves nuevas).

Antes de prender la exigencia, la sección muestra el estado del MFA obligatorio (decisión 25) y
manda a "Mi cuenta" si falta. También le recuerda al owner que su contraseña y su TOTP son el
acceso de emergencia si el IdP se cae. Estados vacíos y errores: sin conexiones, "Conectá
Google Workspace o Microsoft 365 para exigir el ingreso con tu empresa"; un dominio de Entra que
no resuelve, "No encontramos ese tenant de Microsoft"; la vista del admin (sin editar) no
muestra los botones de guardar. Todo en es y en, y usable en el teléfono (la tabla de
preparación pasa a tarjetas).

### Parte C opcional y parte D (no bloquean el bloque)

**T11. Verificación de dominio y JIT (opcional, v1.5) — esfuerzo alto**

Archivos:

- `20270108020000_org_domains.sql` y `supabase/tests/database/b21_org_domains.test.sql`:
  - `org_domains` (`domain citext`, `token`, `status pending | verified | lapsed`,
    `verified_at`, `last_checked_at`);
  - único entre empresas cuando está verificado;
  - RPC `confirm_org_domain` solo para `service_role`, después del chequeo DNS y del rol en el
    servidor;
  - `jit_enabled` en la conexión;
- `src/server/auth/domain-verification.ts` (+ test, DNS sobre HTTPS a
  `https://cloudflare-dns.com/dns-query` con `accept: application/dns-json`);
- `src/lib/sso/public-email-domains.ts`;
- el job de re-chequeo semanal (un dominio que pierde el TXT 7 días pasa a `lapsed`);
- JIT según P9;
- `org_domains` en `EXPORT_TABLES` de `scripts/org-lifecycle.ts` (sin la columna `token`).

Solo después de que un cliente lo pida.

**T12. SAML (v2, cuando un cliente lo pida) — esfuerzo alto**

Archivos:

- `20270108030000_saml_providers.sql` + pgTAP: `org_saml_providers`, rama SAML de
  `sso_satisfied` por `amr` (y su entrada en `scripts/org-lifecycle.ts`);
- inicio con `POST /auth/v1/sso` (`domain` o `provider_id`, PKCE, `skip_http_redirect: true`)
  desde `startOAuthFn`;
- resolución de membresías de la decisión 36;
- `scripts/auth-support.ts --saml-map`;
- runbook de alta del proveedor;
- prueba de duplicados por mail en `acceptInvitation`.

Requiere U8.

### Parte E. Código por mail (rama `feat/b21e-email-code`)

**T13. Código por mail — esfuerzo alto** (después de T10, o de T5 si C se posterga)

Archivos exclusivos:

- `src/server/auth/email-code.ts` (+ test), con `guard.ts` de T2 (no lo toca);
- `src/lib/email-code.functions.ts`;
- `src/components/auth/email-code-form.tsx`;
- `src/routes/login.tsx`;
- `supabase/templates/magic_link.html` y el bloque `template.magic_link` de
  `supabase/config.jsonc`;
- `src/locales/{es,en}/emailCode.ts`.

Tests:

- respuesta igual exista o no la cuenta, **y sin esperar a Supabase** (la llamada va en
  `waitUntil` o con tiempo fijo, decisión 39): con un `fetch` simulado lento, la server
  function responde igual de rápido;
- `shouldCreateUser: false` siempre;
- límites y Turnstile;
- la verificación termina en `finishSignIn` con `email_code`;
- código de formato inválido rechazado sin llamar a Supabase;
- `method_disabled` sin `email_code` en `AUTH_METHODS`.

En local el mail llega a Mailpit. El `rate_limit.email_sent` local de `config.jsonc` es 2 por
hora; si frena las pruebas en el stack privado, se sube **solo en la copia del stack** (no en
el `config.jsonc` del repo) o se documenta (verificar si aplica sin SMTP propio).

### Cierre

**T14. Runbooks y script de soporte — esfuerzo medio** (después de T9)

Archivos:

- `docs/RUNBOOKS.md`, secciones nuevas:
  - passkey perdida o comprometida;
  - persona sin acceso por SSO (IdP caído: el owner apaga la exigencia);
  - owner sin acceso con SSO exigido (perdió contraseña y TOTP): soporte verifica la identidad
    por fuera de HUMA y pone `sso_required_at = null` por SQL con la clave secreta, con
    auditoría manual;
  - TOTP desconocido después de vincular Google o Microsoft (decisión 21 bis): soporte
    verifica la identidad y borra el factor (`auth.admin.mfa.deleteFactor`);
  - reiniciar vínculo;
  - incidente: revocar todas las sesiones de un usuario;
  - rotación de secrets de Google y Microsoft (el de Entra vence: alerta en el calendario);
  - apagar un método en caliente: **primero en el panel de Supabase**, después
    `AUTH_METHODS` (decisión 3);
  - alta de SAML (para T12);
- `scripts/auth-support.ts`:
  - flags `--email`, `--revoke-sessions`, `--delete-passkeys`, `--list-identities`, `--remote`
    y `--env-file`, como los otros `admin:*`;
  - imprime `target:`, pide confirmación y audita;
- el script `admin:auth-support` en `package.json`.

**T15. Prueba de punta a punta — esfuerzo medio** (staging, con U1 a U5)

- passkey: alta en Chrome y en un teléfono, ingreso y borrado;
- Google y Microsoft: login de un usuario existente, aceptar una invitación nueva y una de una
  cuenta de otra empresa sin contraseña, cuenta de Google con otro mail → `email_mismatch`;
- conexión `pending` → "Probar" → `active`;
- exigir con gracia y "ahora";
- un miembro con contraseña queda en el paso `sso`; con Google entra; el owner entra con
  contraseña y TOTP;
- pasada la edad máxima (puesta en 1 h), vuelve a pedir el IdP;
- reiniciar vínculo;
- cerrar otra sesión desde "Mi cuenta" (y ver que la lista muestra el navegador real o
  "Dispositivo desconocido", según P6);
- **decisión 21 bis:** con un usuario de prueba creado aceptando una invitación con
  contraseña, entrar con Google con ese mail → la contraseña vieja deja de andar, las otras
  sesiones se cierran y llega el aviso;
- abrir una invitación desde la app de Gmail en el teléfono → aparece "Abrí este link en
  Chrome o Safari";
- con los tres perfiles del brief y sin errores en la consola.

### T16. Revisión de seguridad — dos agentes en paralelo, esfuerzo alto (no bajar)

- **Enfoque 1, flujos y protocolos:**
  - login CSRF y canje de códigos ajenos;
  - integridad y vencimiento de las cookies `huma-oauth` y `huma-pk`;
  - open redirect (`redirect`, `redirect_to`);
  - cookies escritas antes de validar;
  - el `email_mismatch` deja sesión;
  - abuso de precreados (bloquear invitaciones ajenas, tomar cuentas con contraseña);
  - vínculo automático con Google sin `hd` y con Azure sin `xms_edov`;
  - claims leídos de `user_metadata`;
  - `provider_token` en logs;
  - enumeración de cuentas (código por mail, passkeys, errores del callback), también por
    tiempo de respuesta;
  - límites y Turnstile;
  - tamaño de las credenciales;
  - datos personales en logs y en `audit_log` (incluido `sso.login_rejected` sin datos de
    otras empresas);
  - **pre-toma de cuenta** (decisión 21 bis): cuenta creada por quien invita, después Google
    con ese mail; passkey registrada directo contra Supabase antes de un reset;
  - **los chequeos de la app no son la barrera:** repetir cada ataque con OAuth / passkey /
    contraseña **directo contra Supabase** (clave publicable) y con tokens puestos a mano en
    las cookies `huma-at` / `huma-rt`; lo único que tiene que aguantar es la base y la
    configuración del proveedor;
  - un método sacado de `AUTH_METHODS` pero prendido en Supabase.
- **Enfoque 2, base y política:**
  - la compuerta en **todos** los helpers que dan acceso (buscar en las migraciones cualquier
    función que lea `memberships` para autorizar y no pase por `has_role`, `can_access`,
    `can_view_people` o `shares_org`), y que lo visible sin SSO sea exactamente la lista de la
    decisión 29;
  - el owner exento sin otras puertas;
  - ingreso directo contra Supabase Auth (contraseña o Google sin pasar por HUMA) con un
    miembro de una empresa con SSO obligatorio;
  - el registro solo lo escribe `service_role`;
  - `p_user_id` y `p_session_id` coherentes en `sso_record_login`;
  - la revocación corta en la base;
  - interacción con el MFA;
  - usuario en varias empresas con políticas distintas;
  - imposibilidad de dejar una empresa sin acceso (última conexión, último owner).

### T17. Cierre — coordinador

- checks completos;
- `db reset` + `test db` + `db lint`;
- actualizar `docs/AUTH.md`:
  - métodos de ingreso;
  - sacar "sin MFA" (la limitación de B10 que quedó vieja);
  - usos nuevos de la clave secreta;
  - flujo de invitación sin contraseña;
  - SSO obligatorio;
- actualizar `docs/DATA.md` (tablas nuevas);
- sumar B21 a la tabla de `docs/plan/README.md`;
- PR por parte, merge y smoke test en staging de cada parte.

## Paralelismo y esfuerzo (resumen)

| Fase | Tareas                                | En paralelo                                        | Esfuerzo                           |
| ---- | ------------------------------------- | -------------------------------------------------- | ---------------------------------- |
| 1    | T1a → T0                              | No                                                 | alto, alto                         |
| 1b   | T1b (cuando estén U1 a U4)            | No frena la fase 2 ni T4; T6 y T9 la esperan       | coordinador                        |
| 2    | T2, T2b, T3, T8                       | Sí (archivos exclusivos)                           | alto ×4                            |
| 3    | T4, T6 (después de T1b)               | Sí (T6 es la única que agrega ruta)                | alto, alto                         |
| 4    | T5 → T7; T9 (después de T6, T8 y T1b) | T9 en paralelo con T5 o T7 (no comparten archivos) | medio, medio, alto                 |
| 5    | T10, después T13                      | No (las dos tocan `login.tsx`)                     | medio, alto                        |
| 6    | T14, T15, T16, T17                    | T14 en paralelo con T15; T16 con dos agentes       | medio, medio, alto ×2, coordinador |
| —    | T11, T12                              | Cuando haga falta                                  | alto, alto                         |

## Despliegue y vuelta atrás (resumen)

- **Orden de prendido:** local → staging (U4 y `AUTH_METHODS` de staging) → producción solo
  con el dominio definitivo (RP ID), los pasos de producción hechos, la T16 cerrada y el texto
  legal de B10 publicado. Hasta el lanzamiento, en producción entran solo admins.
- **Apagar un método:** primero en el panel de Supabase y después en `AUTH_METHODS` (decisión
  3 y runbook de T14). Sacarlo solo de `AUTH_METHODS` esconde el botón, pero no cierra la
  puerta: la API pública de Supabase lo sigue aceptando.
- **Quien aceptó sin contraseña** (Google o Microsoft) y se queda sin ese método entra con
  "olvidé mi contraseña" (P3d lo confirma). Si P3d da que no, antes de apagar el método hay
  que resolverlo: el runbook de T14 suma el caso y `admin:auth-support` un flag para mandarle
  el mail de recuperación (o crear la contraseña) desde soporte.
- **Passkeys:** que apagarlas en el panel no borre las credenciales y que al prenderlas vuelvan
  a andar es **verificar** (se suma a P1). **Cambiar el RP ID las invalida todas** (así
  funciona WebAuthn): por eso no se prenden en producción antes del dominio definitivo.
- **SSO obligatorio:** para salir, primero se apaga la exigencia (`sso_required_at` null),
  después se desactiva la conexión (`last_active_connection` lo impide al revés) y, si hace
  falta, el MFA obligatorio (`sso_enforced` lo impide al revés).
- **Migraciones:** todas aditivas, sin "down". La vuelta atrás de la compuerta es una migración
  nueva (ver T8). Las tablas nuevas vacías no cambian nada para las empresas sin SSO.
- **Sesiones abiertas al desplegar la parte C:** no tienen fila en `auth_session_sso`. No
  importa hasta que una empresa exige SSO. Con la gracia de 7 días, la pantalla de preparación
  avisa y la gente vuelve a entrar por SSO a su ritmo; con "ahora", las sesiones abiertas que
  no son SSO pierden el acceso a esa empresa en el acto (la pantalla lo advierte antes de
  confirmar).

## Dependencias con otros bloques

- **B10 (MFA, límites, CSP):** este bloque extiende lo que dejaron A3 y A4, y redefine
  `set_mfa_enforcement` (decisión 25). La salida de Access (B10 D7) no depende de B21.
  - **Legales (B10):** la política de privacidad y los términos tienen que nombrar el ingreso
    con Google, Microsoft y passkeys, qué datos del proveedor se guardan y por cuánto tiempo
    (decisión 8 bis). B21 no redacta texto legal; si B10 ya cerró, se abre una tarea chica
    de legales antes de prender los métodos en producción.
  - **Ya existentes, no los arregla B21:** el límite de `login` (200 por día por IP) también
    choca con oficinas detrás de un NAT, y "olvidé mi contraseña" puede tardar distinto según
    exista o no el mail (`requestPasswordReset` espera a `resetPasswordForEmail`, que solo
    manda el mail si la cuenta existe; verificar). Quedan para B10 o B11.
- **Riesgo de pisada de helpers (B15 y cualquier bloque que toque permisos; regla general en
  `docs/plan/README.md`, "Migraciones entre bloques"):** B21 redefine
  `has_role`, `can_access`, `can_view_people` y `shares_org` (decisión 29). **B15** (rango `20270102…`) planea sumar
  `payslips` a `can_view_people`. Un `db reset` aplica las migraciones **por timestamp, no por
  orden de merge**, y el deploy usa `db push --include-all`, que aplica igual una migración
  vieja que falte. El peligro concreto: si B15 se mergea **después** que B21, su migración
  (más vieja) corre antes en un `reset` y la de B21 le pisa `payslips`; en staging pasa al
  revés. Reglas:
  - quien redefine uno de estos helpers parte de la última versión **por timestamp** y conserva
    `mfa_satisfied` y `sso_satisfied`;
  - **el bloque que se mergea segundo** pone su redefinición en una migración con timestamp
    **posterior** a todas las redefiniciones que ya están en `main`. Si hace falta, suma una
    migración de "re-aplicación" dentro de su rango o pide uno nuevo al coordinador;
  - el test de T8 (las dos compuertas en `pg_get_functiondef`) y los tests conductuales de cada
    bloque hacen fallar el CI si alguien pierde un cambio.
- **T11 y T12 diferidos:** si se hacen cuando ya haya en `main` migraciones con timestamps
  posteriores a `20270108…`, se les asigna un timestamp nuevo en ese momento, por la misma
  razón.

- **B14 Autoservicio de ausencias:** suma empleados como usuarios **sin membresía**: tabla
  `employee_accounts`, invitaciones de portal (`portal_invitations`,
  `portal_invitation_accept` solo para `service_role`), `Session.employeeAccounts`, ruta
  `/portal`, y `login` que acepta membresías **o** cuentas de portal. Con el orden recomendado
  de `docs/plan/README.md` (B14 antes que B21), cada cruce de abajo que dice "la parte que
  entre segunda" lo hace B21. Cruces concretos:
  - **Login:** `finishSignIn` (T2) usa la regla de acceso vigente al implementarse. Si B14 ya
    está en `main`, "sin acceso" es "sin membresías **ni** cuentas de portal", y devuelve el
    destino (`/dashboard` o `/portal`). Si B21 entra antes, B14 aplica su cambio sobre
    `finishSignIn` en vez de sobre `login()`. Las dos tocan `src/server/auth/actions.ts`: no
    corren en paralelo.
  - **Aceptar sin contraseña:** la invitación de portal usa el mismo mecanismo (un intent
    `accept_portal` en `startOAuthFn` y el callback, con el mail del proveedor comparado con
    `portal_invitations.email`). Lo agrega la parte que entre segunda.
  - **SSO obligatorio:** el acceso del portal no pasa por `has_role`, `can_access` ni
    `can_view_people` (sus políticas usan `user_id = auth.uid()`). La parte que entre segunda
    suma `private.sso_satisfied(org)` a la función o las políticas que autorizan el portal, con
    su test conductual. Por defecto, los empleados de una empresa con SSO obligatorio también
    tienen que entrar por SSO, y no hay excepción tipo owner.
  - La invitación masiva desde la nómina es de B14 (o B22). Si B14 crea cuentas de otra forma
    (por ejemplo, JIT), tiene que respetar la invariante de la decisión 36.
  - **Precreados (decisión 20):** `auth_stale_placeholders` y `auth_placeholder_for_email`
    tienen que excluir a quien tenga una cuenta de portal, si no el cron borra empleados del
    portal. La parte que entre segunda lo suma, con su caso en `b21_placeholders.test.sql`.
  - **Pre-toma de cuenta (21 bis):** si B14 deja que RR.HH. copie el link de la invitación de
    portal, la regla del callback (reset al vincular una identidad nueva) aplica igual al intent
    `accept_portal`.
- **B15 Recibos con firma masiva y B16 Plantillas con firma:** la firma propia de B6 va por link
  y OTP, y no cambia. Si deciden exigir sesión para firmar, el ingreso sin contraseña lo hace
  viable para empleados. Tienen que tratar `auth.login` con `method` como evidencia
  complementaria, no como firma.
- **B20 Pulsos de onboarding y buddy:** los ingresantes aceptan su invitación con Google o
  Microsoft desde el primer día. Si B20 manda invitaciones automáticas, usa el mismo flujo de
  invitación.
- **B22 Unificación de Legajos y Nómina:** sin cruce directo. Si cambia `can_view_people` o los
  módulos, aplica la regla de pisada de arriba.
- **B19 Legajo con línea de tiempo:** si muestra accesos del empleado-usuario, lee
  `audit_log.metadata.method`. Sin cambios en B21.
- **B17 y B18:** sin relación.
- **B8 parte B (revocación en Google y Microsoft):** comparte el trámite de **publisher
  verification** de Microsoft (U2). Se recomiendan **apps separadas**: la de ingreso solo con
  `openid email profile` y la de Graph con los permisos de administración, para no pedir
  permisos de más al iniciar sesión. Las dos se complementan: B8 suspende la cuenta del IdP al
  dar de baja, y la decisión 28 garantiza que HUMA lo note en N horas.
- **B4:** el código por mail usa el SMTP de Supabase con Resend (ya configurado). Los avisos de
  seguridad (passkey nueva, identidad vinculada) son **mails del sistema** de la cola de B4:
  valores nuevos de `email_kind` y casos nuevos en `src/server/email/render.ts` (T2b), **no**
  plantillas de `catalog.ts`. `render.ts` y el enum los tocan otros bloques: el coordinador
  resuelve el merge, y quien suma valores a `email_kind` lo hace en una migración `*_enums.sql`
  propia.

## Decisiones tuyas

| Decisión                                                                                                      | Por defecto si no decidís                                                                |
| ------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------- |
| ¿Una passkey o un ingreso con Google/Microsoft cuentan como segundo factor para owner y admin?                | No: siguen necesitando TOTP (decisión 5)                                                 |
| Dominio definitivo de HUMA (es el RP ID de las passkeys de producción)                                        | Passkeys apagadas en producción hasta decidirlo                                          |
| Cuentas personales de Microsoft (outlook.com, hotmail.com)                                                    | No: solo cuentas de trabajo (`organizations`)                                            |
| Owners exentos del SSO obligatorio (break-glass)                                                              | Sí, siempre, en v1                                                                       |
| ¿Exigir SSO obliga a exigir antes el MFA (para que el owner exento tenga TOTP)?                               | Sí (decisión 25)                                                                         |
| Gracia y edad máxima de la sesión SSO                                                                         | 7 días de gracia (con "ahora") y 12 h                                                    |
| JIT por dominio verificado                                                                                    | No en v1; solo invitación                                                                |
| SAML (Okta, OneLogin, ADFS)                                                                                   | Cuando un cliente lo pida; Pro, con 50 MAU de SSO incluidos y USD 0,015 cada uno después |
| Con SAML, ¿mover automáticamente la membresía del usuario con contraseña al usuario SAML (misma empresa)?     | No: solo por invitación, hasta que un cliente lo pida                                    |
| Add-on de dominio propio de Supabase (USD 10 por mes y por proyecto) para que Google no muestre `supabase.co` | No en el piloto                                                                          |
| Publisher verification de Microsoft (compartido con B8)                                                       | Hacerlo antes de ofrecer Microsoft a clientes                                            |
| Código por mail                                                                                               | Se construye y queda apagado por `AUTH_METHODS`                                          |
| Time-box o inactividad de sesiones de Supabase para todos (si es de Pro)                                      | No se toca; HUMA ya limita las sesiones SSO                                              |

Dos decisiones más, de seguridad (decisión 21 bis):

- **¿Al vincular Google o Microsoft por primera vez a una cuenta que ya existía, se invalidan
  la contraseña y las passkeys anteriores?** Por defecto, **sí** (salvo que el flujo lo inicie
  el mismo usuario con sesión abierta). El costo: quien ya usaba HUMA con contraseña y prueba
  Google por primera vez desde `/login` pierde la contraseña y tiene que crear una con "olvidé
  mi contraseña" (el aviso lo explica). La alternativa sin reset deja abierta la pre-toma de
  cuenta.
- **¿"Olvidé mi contraseña" también borra las passkeys?** Por defecto, **sí**. El costo: hay que
  volver a registrarlas después de recuperar la cuenta.

## Fuera de alcance

- cuentas "solo passkey" y eliminación de contraseñas;
- WebAuthn como factor MFA (no anda en proyectos hosted);
- autocompletado de passkeys (Conditional UI) en v1;
- que una empresa prohíba métodos sueltos (más allá del SSO obligatorio);
- SCIM (Supabase no lo tiene);
- logout único (SLO);
- MFA del IdP como segundo factor;
- desvincular identidades desde "Mi cuenta";
- ingreso iniciado por el IdP (incompatible con PKCE: se usa un "bookmark app" que apunta a
  `/login`);
- magic link;
- app nativa;
- cerrar las sesiones de un miembro desde Administración.

## Fuentes

Nuevas de este bloque. Las que ya están en `fuentes-externas.md` no se repiten, salvo SAML. Lo
marcado "verificar" en el texto se confirma en T1.

- Supabase, passkeys: [Guía](https://supabase.com/docs/guides/auth/passkeys) ·
  [Anuncio de la beta (28/05/2026)](https://supabase.com/changelog/46458-passkeys-for-supabase-auth-beta) ·
  [Discusión con pruebas de la comunidad (aal1, `amr: passkey`, WebAuthn MFA hosted)](https://github.com/orgs/supabase/discussions/46458) ·
  [Referencia JS `auth.passkey`](https://supabase.com/docs/reference/javascript/auth-passkey) ·
  [Self-hosted](https://supabase.com/docs/guides/self-hosting/self-hosted-passkeys)
- Supabase, SAML: [Guía](https://supabase.com/docs/guides/auth/enterprise-sso/auth-sso-saml) ·
  [MAU de SSO](https://supabase.com/docs/guides/platform/manage-your-usage/monthly-active-users-sso)
- Supabase, vínculo de identidades:
  [Identity linking](https://supabase.com/docs/guides/auth/auth-identity-linking) ·
  [Identidades](https://supabase.com/docs/guides/auth/identities)
- Supabase, Azure: [Login con Azure](https://supabase.com/docs/guides/auth/social-login/auth-azure)
  · [Código: claims de Google y Azure, `xms_edov`](https://github.com/supabase/auth/blob/master/internal/api/provider/oidc.go)
- Supabase, registro apagado y hooks:
  [Configuración general](https://supabase.com/docs/guides/auth/general-configuration) ·
  [Before User Created](https://supabase.com/docs/guides/auth/auth-hooks/before-user-created-hook)
  · [`signup_disabled` (fuente secundaria)](https://www.guardlayer.io/blog/supabase-signups-not-allowed-for-this-instance)
- Supabase, sesiones: [Sessions](https://supabase.com/docs/guides/auth/sessions)
- Supabase, dominio propio: [Custom domains](https://supabase.com/docs/guides/platform/custom-domains)
  · [Precios](https://supabase.com/pricing)
- Google: [OpenID Connect (`hd`, `sub`, no usar el mail como identificador)](https://developers.google.com/identity/openid-connect/openid-connect)
  · [Control de apps de terceros en Workspace](https://support.google.com/a/answer/60757) ·
  [Pedidos de acceso a apps (2025)](https://workspaceupdates.googleblog.com/2025/08/app-access-control-request-access-approval.html)
- Microsoft: [Dejar de usar el claim de mail para autorizar (`tid` + `oid`, `xms_edov`)](https://learn.microsoft.com/en-nz/entra/identity-platform/migrate-off-email-claim-authorization)
  · [Claims opcionales](https://learn.microsoft.com/entra/identity-platform/optional-claims-reference)
  · [MSRC, junio de 2023](https://www.microsoft.com/en-us/msrc/blog/2023/06/potential-risk-of-privilege-escalation-in-azure-ad-applications/)
- PKCE: [RFC 7636](https://www.rfc-editor.org/rfc/rfc7636) (vector de prueba del apéndice B).
