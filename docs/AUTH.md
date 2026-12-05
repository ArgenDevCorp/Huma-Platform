# Autenticación, sesiones y organizaciones

Este documento describe cómo funciona el acceso a HUMA desde la fase B1: Supabase Auth
(email + contraseña, solo por invitación), sesiones del lado del servidor y multi-tenant
por organización con RLS en Postgres. Los datos de personas que viven en la base desde
B2, y cómo sembrar la demo, están en [`DATA.md`](./DATA.md).

## Cómo funcionan las sesiones

- El navegador **nunca** recibe tokens en JavaScript. El login, la aceptación de
  invitaciones y el reseteo de contraseña son _server functions_
  (`src/lib/auth.functions.ts`) que llaman a Supabase Auth desde el Worker.
- Los tokens se guardan en cookies `HttpOnly`, `SameSite=Lax`, `Path=/`, `Secure`
  (salvo en `localhost`), con duración de 30 días:
  - `huma-at`: access token de Supabase.
  - `huma-rt`: refresh token.
  - `huma-org`: organización activa.
- `getSession()` (`src/server/auth/session.ts`) lee las cookies en cada request,
  valida el token contra Supabase Auth y, si venció, lo renueva con el refresh token y
  **rota** ambas cookies. Devuelve `{ user, profile, memberships, activeOrganizationId }`
  o `null`.
- Perfil y membresías se leen con el token **del usuario** (supabase-js sobre la Data
  API), así que RLS siempre aplica. La cookie `huma-org` se revalida contra las
  membresías activas en cada request: si apunta a una organización ajena se ignora y se
  reescribe con una válida.
- `/dashboard` y sus rutas hijas redirigen a `/login?redirect=…` cuando no hay sesión.
  El `redirect` solo acepta rutas relativas del mismo origen.
- Guardas para server functions: `authMiddleware` (inyecta `context.session`),
  `requireSession()` y `requireRole(org, roles)`. Sin sesión responden **401**; sin
  permisos, **403**.
- El logout borra las tres cookies y cierra la sesión en Supabase.
- Login, logout, aceptación de invitaciones, reseteo de contraseña y cambios de
  usuarios/invitaciones quedan en `audit_log` (append-only) con actor e IP.

## Modelo de datos y permisos

- Tablas (schema `public`, RLS habilitado y forzado en todas): `organizations`,
  `profiles`, `memberships`, `module_permissions`, `invitations`, `audit_log`.
  Migración: `supabase/migrations/20261204000100_auth_tenancy.sql`; tests pgTAP en
  `supabase/tests/database/`.
- Roles por organización: `owner`, `admin`, `leader`, `member`. Owners y admins tienen
  edición implícita en todos los módulos.
- Un usuario solo ve datos de las organizaciones donde tiene una membresía activa.
- Solo owner/admin gestionan membresías, permisos e invitaciones. Nadie puede
  promoverse a sí mismo, un admin no puede crear ni tocar owners y toda organización
  conserva al menos un owner activo.
- El rol `anon` no tiene acceso a ninguna tabla. El schema `private` (helpers de RLS)
  no se expone por la Data API.
- La clave secreta (service role) solo se usa para: aceptar invitaciones (validadas en
  el servidor), leer emails de miembros en el panel de administración, escribir
  auditoría y el script de bootstrap.

## Cómo crear la primera organización en staging

El registro público está deshabilitado: la primera persona entra con una invitación de
owner generada por el script de bootstrap. Cargá en la shell los valores del proyecto
Supabase de staging (Dashboard → Project Settings → API) y ejecutá desde la raíz del
repo:

```bash
export SUPABASE_URL="https://<proyecto-staging>.supabase.co"
export SUPABASE_SECRET_KEY="<sb_secret_… de staging>"
export APP_URL="https://huma-staging.sekai.com.ar"

bun run admin:bootstrap -- --org "Nombre de la empresa" --slug nombre-empresa --email persona@empresa.com
```

- Crea la organización si no existe (si el slug ya existe la reutiliza), revoca
  invitaciones pendientes previas para ese email, crea una invitación de **owner**
  válida por 7 días y escribe la auditoría.
- Imprime el enlace `https://huma-staging.sekai.com.ar/auth/accept-invite?token=…`.
  El enlace es la credencial: enviáselo a la persona por un canal privado. El script
  nunca imprime claves.
- El slug debe ser minúsculas, números y guiones.
- Antes de usarlo, aplicá las migraciones al proyecto de staging
  (`bunx supabase db push`) y verificá en el Dashboard de Supabase que
  **Allow new users to sign up** esté desactivado.
- Al terminar, cerrá la shell o hacé `unset SUPABASE_SECRET_KEY`.

## Cómo funcionan las invitaciones

1. Un owner o admin abre **Administración → Usuarios e invitaciones**, ingresa email y
   rol y obtiene un enlace para copiar. Un admin puede invitar cualquier rol excepto
   owner; un owner puede invitar cualquiera.
2. El token es aleatorio (32 bytes, base64url). En la base solo se guarda su hash
   SHA-256; el token en claro solo aparece en el enlace. Vence a los 7 días y se puede
   revocar desde la misma pantalla.
3. La persona abre `/auth/accept-invite?token=…`, completa nombre, apellido y
   contraseña (mínimo 8 caracteres):
   - Si el email no tiene cuenta, se crea con el email ya confirmado.
   - Si ya tiene cuenta (por ejemplo, pertenece a otra organización), tiene que
     ingresar la contraseña actual de esa cuenta para vincularla.
4. El servidor reclama la invitación con un update condicional (un solo uso), crea la
   membresía con el rol invitado, registra la auditoría y deja la sesión iniciada. Si
   un paso falla, se revierte el reclamo y el usuario recién creado.
5. Desde el panel, owner/admin pueden cambiar roles y suspender o reactivar miembros
   (nunca a sí mismos; un admin no puede tocar a un owner). Un miembro suspendido
   pierde acceso de inmediato.

## Desarrollo local

- Requiere Docker. En esta máquina Windows reserva los puertos 54298–54397, así que el
  stack de Supabase por defecto (5432x) no levanta; usá una copia de `supabase/` con
  puertos 443xx y `--workdir`, o cambiá los puertos localmente sin commitear.
- `bunx supabase start`, después `bunx supabase db reset` y `bunx supabase test db`.
- Creá `.dev.vars` (ignorado por git) con `SUPABASE_URL`, `SUPABASE_PUBLISHABLE_KEY` y
  `SUPABASE_SECRET_KEY` de `bunx supabase status`. `vite dev` lo carga en
  `process.env`.
- Con Node 20, supabase-js falla en dev ("native WebSocket not found"): usá
  `bunx --bun vite dev` o Node 22+.

## Limitaciones actuales

- **Sin SMTP propio todavía.** Los enlaces de invitación se copian a mano desde el
  panel o el script. El email de "olvidé mi contraseña" usa el SMTP por defecto de
  Supabase, que solo entrega a miembros del equipo del proyecto y tiene un límite muy
  bajo de envíos: hay que configurar un SMTP propio antes de abrir el acceso.
- **Sin MFA todavía.** El acceso es solo email + contraseña.
- **Personas en la base desde B2; el resto sigue en el navegador.** Nómina, legajos,
  onboarding, offboarding, checklists, borradores y links de preboarding viven en
  Postgres, aislados por organización (ver [`DATA.md`](./DATA.md)). Siguen en
  `localStorage`/IndexedDB hasta B3/B5: archivos y documentos de legajos, archivos del
  preboarding, documentos y firma, encuestas, plantillas de email, eventos propios del
  calendario, metas de Analytics, personas del panel de administración, facturación,
  configuración y notificaciones (estas, por organización).
- **Datos sensibles sin cifrar a nivel de columna.** Documento, CUIL, banco y contactos
  de emergencia están protegidos por RLS y requieren `records:edit`, pero no están
  cifrados; queda para una fase posterior.
- **El preboarding público no tiene rate limit propio.** El token es aleatorio y solo se
  guarda su hash; conviene agregar un límite de intentos antes de abrir el acceso.
- No hay UI para cambiar de organización activa (existe `switchOrganizationFn`).
- `module_permissions` se aplica en los módulos de personas (lectura y edición por
  módulo, en la base y en la UI), pero todavía no hay pantalla para administrarlo: se
  carga a mano en la base.
- El listado de miembros hace un request a Supabase Auth por miembro para obtener el
  email; en organizaciones grandes conviene mover el email a `profiles` o a una vista.
