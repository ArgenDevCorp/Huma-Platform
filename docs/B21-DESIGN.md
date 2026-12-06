# B21 — Contrato (T0) y estado de la implementación

Contrato de `docs/plan/B21-passkeys-sso.md`, escrito contra `develop` del 2026-12-06 (con B13 a
B20 y B22 parte 1 ya mergeados). Si algo de acá contradice el plan, gana este archivo.

## Estado

| Parte                                         | Estado                                          | PR / rama                   |
| --------------------------------------------- | ----------------------------------------------- | --------------------------- |
| T1a (pruebas locales P1, P6 parcial)          | Hecha (resultados abajo)                        | —                           |
| T2 base común                                 | Hecha                                           | `feat/b21-impl`             |
| T4 / T5 passkeys                              | Hechas (falta la ceremonia completa a mano)     | `feat/b21-impl`             |
| 21 bis: "olvidé mi contraseña" borra passkeys | Hecha (por defecto "sí")                        | `feat/b21-impl`             |
| T2b avisos de seguridad por mail              | Hecha (passkey por la cola; resto por Supabase) | `feat/b21-rest`             |
| T3 sesiones propias                           | Hecha (sin `auth_session_meta`, ver P6)         | `feat/b21-rest`             |
| T6, T7 (Google y Microsoft)                   | Hechas con mocks; claves de claims provisorias  | `feat/b21-oauth`            |
| T1b (pruebas en staging P3, P4, P5, P6b)      | **Pendiente** (necesita U1 a U4)                | —                           |
| T8 a T10 (política SSO por empresa)           | Hechas; sin probar con IdPs reales              | `feat/b21-sso-policy` (#86) |
| T13 código por mail                           | Hecha, apagada por `AUTH_METHODS`               | `feat/b21-email-code` (#87) |
| T14 runbooks y `admin:auth-support`           | Hecha                                           | `feat/b21-support`          |
| T11 SAML / T15 prueba de punta a punta        | **Pendiente** (T15 necesita U1 a U5)            | —                           |
| D / T12 SAML                                  | Solo diseño (como dice el plan)                 | —                           |
| T16 revisión de seguridad                     | La hace otro revisor                            | —                           |

## Resultados de T1a (stack local, CLI de `package.json`)

- **P1 (local): sí.** Con `auth.passkey.enabled` y `auth.webauthn` (`rp_id: localhost`),
  `POST /auth/v1/passkeys/authentication/options` sin bearer devuelve
  `{challenge_id, options: {challenge, timeout: 300000, rpId, userVerification: "preferred"}, expires_at}`.
  `POST /passkeys/registration/options` con el bearer del usuario devuelve opciones de creación
  con `rp: {id: "localhost", name: "HUMA"}` y `user.name` = mail. Probado desde el Worker
  (dev server) con el navegador integrado en `http://owner.localhost:8080`.
- **Códigos de error vistos:** una aserción falsa en `/authentication/verify` da
  `webauthn_verification_failed`. Los demás códigos del mapeo de T4 siguen sin verificar.
- **Ceremonia completa:** el navegador integrado no expone un autenticador virtual (CDP
  `WebAuthn.addVirtualAuthenticator`), así que **el alta y el ingreso reales con una passkey no
  se probaron**: queda como prueba manual del coordinador (P8).
- **P6 (columnas):** `auth.sessions` local tiene `id, user_id, created_at, updated_at,
factor_id, aal, not_after, refreshed_at, user_agent, ip, tag, oauth_client_id,
refresh_token_hmac_key, refresh_token_counter, scopes`. Qué IP/UA guarda cuando llama el
  Worker: sin verificar (T3 postergada).
- **P2, P7, P8 orígenes:** sin verificar.

## Diferencias con el plan (la realidad del código)

- `guardAttempt` y `failAttempt` **ya estaban exportados** de `actions.ts` (los usa
  `portal-accept.ts` de B14). T2 los movió a `src/server/auth/guard.ts` y `actions.ts` los
  reexporta, para no tocar `portal-accept.ts` ni su test.
- `login()` deja entrar también a usuarios **solo de portal** (B14: `employeeAccounts`), con
  `homeFor` y `auditOrgFor`. `finishSignIn` conserva esa conducta: `no_access` solo si no hay
  membresías **ni** cuentas de portal. `homeFor` y `auditOrgFor` se mudaron a `sign-in.ts`
  (reexportados desde `actions.ts`).
- B22 ya mergeó `20270109000000_people_visibility.sql`, posterior al rango de B21. Las
  migraciones de la parte C que redefinan `has_role` / `can_access` / `can_view_people` /
  `shares_org` tienen que ir **después de todas las de `main`** que las tocan (regla de
  "Migraciones entre bloques"): el coordinador asigna un timestamp posterior a `20270109…`.
- `enable_signup: false` en `config.jsonc`: nada del repo usa `signUp` (verificado con grep).

## API fijada (lo que ya existe)

- `src/server/auth/login-methods.ts`: `parseAuthMethods(raw)`, `isMethodEnabled`. Sin variable
  → `["password"]`; `password` siempre; desconocidos se ignoran. Getter `serverEnv.authMethods`.
  Server function pública `getLoginMethodsFn()` → `{ methods }`.
- `src/server/security/auth-limits.ts`: scopes `passkey`, `oauth_start`, `oauth_callback`,
  `email_code_send`, `email_code_verify` con los límites de la decisión 6, y
  `CAPTCHA_POLICY: Record<AuthScope, "never" | "after_failures" | "always">`.
- `src/server/auth/guard.ts`: `guardAttempt(scope, email, captchaToken)`,
  `failAttempt(scope, subjects)`, `hashKey()`, `authTurnstileConfig()`, `authCaptchaSiteKey()`.
- `src/server/auth/auth-rest.ts`: `authRest<T>(method, path, { bearer?, body?, headers? })` →
  `{ ok: true, status, data } | { ok: false, status, code }` (`code` = `error_code` / `code` /
  `error` de Supabase, o `network_error`).
- `src/server/auth/cookies.ts`: `baseOptions()` exportado; `signCookieValue` /
  `verifyCookieValue` / `writeSignedCookie(name, purpose, data, { ttlSeconds, key, path? })` /
  `readSignedCookie(name, purpose, key)` / `clearCookie(name, path?)`. Formato:
  `base64url(JSON {d, exp}).base64url(HMAC-SHA256(key, purpose + payload))`, firmado, no cifrado.
- `src/server/auth/session.ts`: `loadSessionReadOnly({ accessToken })`: sin refresh, sin
  escribir ni borrar cookies, sin `writeActiveOrg`.
- `src/server/auth/sign-in.ts`: `finishSignIn(tokens, { method })` →
  `{ ok: true, home, session } | { ok: false, error: "no_access" }`. Audita `auth.login` con
  `metadata.method`.
- Cookie `huma-pk`: prefijo `passkey-challenge:v1:`, 5 min, `Path=/`, contenido
  `{ challengeId, kind: "login" | "register", userId? }`; se borra en cada verify.
- `src/lib/passkeys.functions.ts`: `passkeyLoginOptionsFn`, `passkeyLoginVerifyFn`,
  `passkeyRegisterOptionsFn`, `passkeyRegisterVerifyFn` (con `friendlyName` opcional: Supabase
  no lo acepta en el verify, se aplica con un `PATCH` después), `listPasskeysFn`,
  `renamePasskeyFn`, `deletePasskeyFn`. Las opciones viajan como
  `{ ok, options, challengeId }`.
- `src/server/auth/passkeys.ts`: `clearUserPasskeys(userId)` (clave secreta,
  `auth.admin.passkey.*`), que usa `resetPassword` (decisión 21 bis) y auditoría
  `auth.passkeys_cleared`.

## Pendientes (para el usuario o para bloques siguientes)

- **U4 / U5 / U6:** prender passkeys en el panel de Supabase de staging (RP ID
  `huma-staging.sekai.com.ar`) y `AUTH_METHODS=password,passkey` en el Worker de staging.
  **Producción sigue apagada** hasta fijar el dominio definitivo. Sin la variable, la app se
  comporta igual que antes (solo contraseña).
- Prueba manual de la ceremonia completa (alta, ingreso, ingreso con TOTP) en Chrome.
- T2b: el aviso por mail de passkey nueva necesita redefinir el `check` de
  `email_outbox` (hoy solo `lead_notification` puede no tener empresa) y el
  `email_render_context`, que redefinen varios bloques: va en su propia migración posterior a
  las de `main`. Sumaría tráfico de mail; postergado.
- T3, parte B, parte C y parte E: ver la tabla de arriba.

## Resto del bloque (rama `feat/b21-rest` y siguientes, 2026-12-06)

### Pruebas de concepto locales hechas antes de T2b/T3

- **P6 (local): sí, sin tabla propia.** `auth.sessions` guarda el `User-Agent` y el
  `X-Forwarded-For` de la llamada que crea la sesión. `src/server/auth/clients.ts`
  (`sessionOriginHeaders`) reenvía el navegador y la IP confiable (`cf-connecting-ip` o socket)
  en `createAuthClient` y en el verify de passkeys. Borrar la fila mata en el acto `getUser`
  (`session_not_found`) y el refresh (`refresh_token_not_found`). **P6b (hosted) sigue sin
  verificar**: si el proxy de Supabase reescribe la IP, la lista muestra la del Worker.
- **P2 (contraseña y refresh):** el `session_id` no cambia con el refresh; `auth.mfa_amr_claims`
  tiene `authentication_method = password` para el `session_id`. Con OAuth: sin verificar (T1b).
- **P7: sí.** La CLI 3.5 acepta `auth.email.notification.identity_linked` y
  `mfa_factor_enrolled` (prendidas en `config.jsonc` con plantillas en español). No hay aviso de
  passkeys: `security_passkey_added` va por la cola de B4. `security_identity_linked` se descarta.

### Migraciones (desvío de numeración)

`develop` ya tiene `20270109…` y `20270110000000_b14_outbox_checks.sql`, posteriores al rango de
B21. Todas las migraciones nuevas de B21 van en `20270111…` (después de todo `develop`), en orden
de merge: `000000_auth_mail_enums`, `000010_auth_mail` (renombra el check sin nombre
`email_outbox_check2` a `email_outbox_org_required_check`, que deja sin empresa a
`lead_notification` y `security_passkey_added`), `000100_auth_sessions`.

### API agregada

- `public.auth_enqueue_security_mail(kind, user_id, params, idempotency_key)` (solo
  `service_role`; solo `security_passkey_added`; `recipient_type = 'member'`, sin empresa; params
  solo `passkeyName`). Helper `enqueuePasskeyAdded(userId, passkeyId, name)` en
  `src/server/auth/security-mail.ts`, llamado al final de `registerVerify`.
- `public.list_my_sessions()` y `public.revoke_my_session(p_session_id, p_ip)` (con TOTP
  verificado exigen `aal2`; auditan `auth.session_revoked` sin empresa).
  `src/lib/sessions.functions.ts`: `listMySessionsFn`, `revokeMySessionFn`,
  `revokeOtherSessionsFn` (`signOut(token, "others")`, audita `auth.sessions_revoked_others`).

### Parte B (rama `feat/b21-oauth`)

- **Migración** `20270111000200_auth_placeholders.sql`: `auth_stale_placeholders(p_limit)` y
  `auth_placeholder_for_email(p_email citext)`, solo `service_role`; excluyen usuarios con
  membresía (en cualquier estado) **o** cuenta de portal (cruce con B14).
- **Cookie `huma-oauth`**: prefijo `oauth-state:v1:`, `Path=/auth/callback`, 10 min, contenido
  `OAuthState` (`src/server/auth/oauth-state.ts`): `verifier`, `provider`, `intent`
  (`login | accept | accept_portal | test`), `invitationId` (accept), `portalTokenHash`
  (accept_portal: el hash, nunca el token; es lo que reciben las RPC de B14),
  `placeholderUserId`, `redirect` saneado, `initiatorUserId`, `startedAt` (ms).
- **Authorize**: `${SUPABASE_URL}/auth/v1/authorize?provider=google|azure&redirect_to=<origen>/auth/callback&scopes=openid email profile&code_challenge=<S256>&code_challenge_method=s256` (+ `prompt=select_account` en Google). Canje: `POST /auth/v1/token?grant_type=pkce` con `{auth_code, code_verifier}`.
- **T0 pendiente, confirmado:** `setCookie` dentro de `server.handlers.GET` sale en la `Response`
  303 armada a mano (visto con curl: `Set-Cookie: huma-oauth=; Max-Age=0; Path=/auth/callback`).
- **Callback** (`src/server/auth/oauth.ts`, `handleOAuthCallback(url, deps)`): límites, cookie
  de un uso, canje, lectura sin efectos, claims con `getUserById` (`identity-claims.ts`), intents,
  21 bis, `finishSignIn` y paso de acceso. Los ganchos de la parte C (`recordSso`, `accessStep`,
  `ssoAllowsInvitation`) se cablean en `src/server/auth/oauth-deps.ts`.
- **PROVISORIO hasta T1b (P3d, P4, P5):** las claves `identity_data.custom_claims.hd|tid|oid|xms_edov`
  y la condición de 21 bis (`identity.created_at >= startedAt - 1 s` y `user.created_at <
startedAt`). Todo falla cerrado (sin `tid`/`oid`/`xms_edov` no entra).
- **Aviso de 21 bis:** la notificación `identity_linked` de Supabase (P7), con texto que explica
  "Olvidé mi contraseña". "Mi cuenta" muestra el aviso con "Crear contraseña"
  (`sendOwnPasswordSetupFn`: mail de recuperación al propio usuario, 3 por hora).
- **Aceptar con contraseña sobre un precreado** (decisión 20 b): sólo en la invitación de
  miembros; la de portal (B14) sigue pidiendo la contraseña de la cuenta existente (pendiente).
- Cron `auth.placeholders` (minuto 20 de cada hora, de a 50).

### Parte C (rama `feat/b21-sso-policy`, #86)

- **Migraciones** `20270111010000_sso_policy_enums.sql` y `20270111010100_sso_policy.sql`:
  - Columnas nuevas en `organizations`: `sso_required_at` y `sso_session_max_hours`.
  - Tablas `org_sso_connections` (lectura owner/admin), `user_sso_identities` y `auth_session_sso` (sin políticas: solo RPC).
  - Gate `private.sso_satisfied` en `has_role`, `can_access`, `can_view_people`, `shares_org` y `current_employee`. Los owners quedan exentos.
  - RPCs `sso_requirement`, `save_sso_connection`, `disable_sso_connection`, `set_sso_enforcement`, `reset_sso_identity`, `sso_readiness`, `sso_record_login` (solo `service_role`, sesión OAuth de menos de 10 minutos) y `sso_purge_stale`.
  - `set_mfa_enforcement` falla con `sso_enforced` mientras se exige SSO.
- **Servidor:**
  - `sso-policy.ts`: paso `ok | challenge | enroll | sso`, memorizado por request; registro de la prueba en el callback.
  - `sso-connections.ts`, `entra-tenant.ts` y `oauth-deps.ts`.
  - Invitaciones: `previewInvitation.ssoProviders`; `acceptInvitation` devuelve `sso_required`.
  - Cron `sso.purge`.
- **Para portal-only**, el paso consulta `sso_requirement` en cada guard (una RPC); los miembros solo cuando su empresa tiene fecha.

### Parte E (rama `feat/b21-email-code`, #87) y T14 (rama `feat/b21-support`)

- `email-code.ts`: OTP de Supabase con `create_user: false`, sin esperar la respuesta (`waitUntil`). La plantilla `magic_link.html` muestra solo el código.
- `scripts/auth-support.ts` (`admin:auth-support`): `--list-identities`, `--revoke-sessions` (RPC `auth_support_revoke_sessions`, migración `20270111020000_auth_support.sql`) y `--delete-passkeys`.

## Revisión de seguridad y correctitud (T16, 2026-12-06)

Revisión sobre #84 a #88 con stack privado, `seed-demo` y navegador (owner con TOTP y miembro
con solo lectura; la prueba SSO se cargó por SQL porque los proveedores no están en local).
Arreglos hechos en cada rama (y mergeados hacia arriba):

- **Pre-toma por precreado con identidad** (#85): `auth_placeholder_for_email` solo devuelve
  precreados sin ingreso (`last_sign_in_at` nulo) y sin identidad que no sea `email`. Antes, si el
  dueño del mail completaba Google y el callback fallaba antes de reclamar
  (`sso_tenant_mismatch`, invitación vencida), quien tenía el link podía aceptar con contraseña y
  dejarle una contraseña propia a una cuenta con la identidad de Google del otro (21 bis no se
  disparaba después). `dropPlaceholder` vuelve a mirar la marca antes de borrar. pgTAP: dos casos.
- **21 bis falla cerrado** (#85): el reset corre antes de escribir cookies. Marca
  `app_metadata.huma_credentials_reset_pending`, cierra las otras sesiones, cambia la contraseña,
  borra las passkeys (`clearUserPasskeysChecked`) y recién ahí audita y saca la marca. Si algo
  falla, revoca la sesión nueva (`sso_failed`) y el próximo callback de ese usuario repite el reset
  (en el reintento la identidad ya no es "creada en este flujo").
- **Paso SSO antes que MFA** (#86, decisión 29): antes un admin de una empresa con SSO
  obligatorio hacía el TOTP dos veces (sobre la sesión de contraseña y sobre la SSO).
- **`resolveEntraTenantFn`** (#86, decisión 23): suma `aal2` y 20 por hora por usuario.
- **Re-chequeo de acceso en el dashboard** (#86, decisión 29): `SsoAccessWatcher`, al recuperar el
  foco y cada 5 minutos, solo si la empresa activa tiene fecha de SSO y el rol no es owner. El caso
  "ante un 403" queda cubierto por el siguiente foco o intervalo.
- **Hidratación** (#84): `<div>` en vez de `<p>` alrededor del badge de "Esta sesión".

Visibles sin SSO además de la lista de la decisión 29 (aceptado, sin datos personales): las
políticas `is_member` de `org_time_off_settings`, `org_holidays`, `org_holiday_overrides` y
`labor_agreement_days` (configuración de calendario de la empresa, de B17) y la RPC
`portal_accounts()` (las cuentas de portal propias, como las membresías). Si se quieren cerrar,
va una migración posterior a todas las de `develop` que las redefina con la compuerta.

Riesgos que quedan:

- Nada probado con Google ni Microsoft reales: claves de claims y condición de 21 bis
  provisorias hasta T1b (P3d, P4, P5).
- El aviso de passkey nueva solo cubre altas hechas desde HUMA (decisión 7).
- `sso_satisfied` se apoya en `auth.sessions`: si Supabase alojado cambia ese esquema, la compuerta
  falla cerrada (nadie no owner entra a una empresa con SSO exigido).
- Aceptar el portal (B14) con contraseña sobre un precreado sigue pidiendo la contraseña de la
  cuenta existente (pendiente de la parte B).
