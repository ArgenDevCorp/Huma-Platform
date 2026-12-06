# B21 — Contrato (T0) y estado de la implementación

Contrato de `docs/plan/B21-passkeys-sso.md`, escrito contra `develop` del 2026-12-06 (con B13 a
B20 y B22 parte 1 ya mergeados). Si algo de acá contradice el plan, gana este archivo.

## Estado

| Parte                                         | Estado                                         | PR / rama       |
| --------------------------------------------- | ---------------------------------------------- | --------------- |
| T1a (pruebas locales P1, P6 parcial)          | Hecha (resultados abajo)                       | —               |
| T2 base común                                 | Hecha                                          | `feat/b21-impl` |
| T4 / T5 passkeys                              | Hechas (falta la ceremonia completa a mano)    | `feat/b21-impl` |
| 21 bis: "olvidé mi contraseña" borra passkeys | Hecha (por defecto "sí")                       | `feat/b21-impl` |
| T2b avisos de seguridad por mail              | **Postergada**                                 | —               |
| T3 sesiones propias                           | **Postergada**                                 | —               |
| T1b, T6, T7 (Google y Microsoft)              | **Postergadas** (necesitan U1 a U4 y P3/P4/P5) | —               |
| T8 a T10 (política SSO por empresa)           | **Postergadas** (dependen de B)                | —               |
| T13 código por mail                           | **Postergada** (opcional, queda apagada)       | —               |
| D / T12 SAML                                  | Solo diseño (como dice el plan)                | —               |
| T16 revisión de seguridad                     | La hace otro revisor                           | —               |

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
