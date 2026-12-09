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
  auditoría, los scripts de bootstrap y seed y, desde B3, subir los archivos ya validados
  (después de verificar el permiso; la función de la base que los registra lo vuelve a
  verificar), firmar URLs de descarga (después de que una función de la base autorizó y
  auditó la descarga), borrar el objeto de una subida fallida y las funciones del
  preboarding público (ver abajo). Desde B10 también lee y crea las claves envueltas de
  `org_keys` (`src/server/crypto/org-keys.ts`), siempre **después** de verificar
  `records:edit` (o de que la base devolvió la fila sensible por RLS) o, en el preboarding,
  después de que la base validó el token (`docs/B10-ENCRYPTION.md` §4.2).

### Personas (B22)

La pantalla "Personas" (`/dashboard/people` y la ficha `/dashboard/people/<id>`) reemplaza a
Nómina y Legajos (las rutas viejas redirigen con 307). Se entra con `payroll:view` o
`records:view`. La matriz la aplica el servidor (`src/server/people/visibility.ts`):

- Tipo, motivo y recontratable de una baja: `payroll`, `offboarding` o `analytics` view (también
  en la RLS de `exit_details`). Filtrar u ordenar por esos campos sin permiso da 403.
- Datos personales (`employee_personal`) y documentos: `records:view`. Sensibles: `records:edit`,
  solo a pedido ("Mostrar datos sensibles") y auditados (`employee_sensitive.viewed`).
- El CSV escribe `people.exported` en `audit_log` (vista, cantidad de filas y nombres de los
  filtros; nunca valores ni datos personales). Es una señal de intención del botón, no un control
  contra la extracción masiva: las mismas filas redactadas se pueden leer sin ese registro por
  `listRosterFn` (que cualquier miembro usa para el roster) y por `listPeoplePageFn` página por
  página. Quien las lee ya tiene permiso para verlas.
- Los registros que acompañan datos devueltos (`employee_sensitive.viewed`, `people.exported`,
  `employee_draft.viewed`) fallan cerrado: si no se puede escribir en `audit_log`, el servidor
  responde `failed` y no devuelve los datos (`writeAuditOrFail`). El resto de los eventos sigue
  siendo tolerante (`writeAudit`).
- Borradores del alta: la lista de pendientes trae solo nombre y puesto, sin abrir sobres.
  "Continuar" pide el borrador entero (`getDraftFn`, POST, `payroll` o `records` edit); los
  sensibles se descifran solo con `records:edit` y cada apertura escribe `employee_draft.viewed`
  (nombres de campo, nunca valores).
- Historia del legajo (B19): pestaña con `records:view` o `payroll:view`; cada fuente se filtra
  en el servidor con el permiso de su módulo. Sueldos y su pestaña: solo `payroll:edit`. Alta
  y anulación de cambios históricos: `records:edit` o `payroll:edit`.
- Riesgo residual conocido: la RLS de `employee_personal` sigue admitiendo `payroll`,
  `onboarding` y `offboarding` view (la vista `employee_roster` la usa para el mail personal). El
  `exitType` ya no está en los eventos `offboarding_started` (arreglos de seguridad de B19: un
  trigger lo quita al insertar y la migración lo borró de los eventos guardados).

### Feriados y convenios (B17)

La UI solo oculta; cada server function y cada RPC vuelve a chequear el permiso.

- Regiones, ajustes de la empresa y provincia de las sedes: cualquier miembro puede leerlos.
  Para cambiar la provincia de una sede hace falta `payroll:edit` o `absences:edit`.
- Catálogo de feriados en Ajustes: `calendar:view` o `absences:view`. Feriados del Calendario e
  Inicio: además `home:view`.
- Días propios, excepciones y ajustes de la empresa: `calendar:edit` o `absences:edit`.
  `ledger_start_year` solo con `absences:edit`.
- Convenios: leer con `absences`, `payroll` o `records` view. Crear, editar, archivar, días del
  gremio y predeterminados con `absences:edit`. Asignar a personas con `absences`, `records` o
  `payroll` edit.
- Saldos de vacaciones: `absences:view`. La vista previa de días (`previewAbsenceDaysFn`) pide
  `absences:view` o la edición de quien carga; el saldo solo vuelve con `absences:view`.
- Afiliación sindical: nunca se guarda. La categoría del convenio es texto libre con aviso.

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

1. Un owner o admin abre **Administración → Usuarios e invitaciones e invitaciones**, ingresa email y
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

## Portal del colaborador (B14)

- **Cuenta sin membresía.** Un colaborador entra con una fila en `employee_accounts` (no en
  `memberships`): ve solo `/portal`. RR.HH. lo invita a un mail cargado en el legajo; la
  persona acepta en `/auth/accept-portal` (link derivado `portal_invite`) y elige contraseña.
  Las cuentas que solo tienen portal van a `/portal` al iniciar sesión; los miembros, al
  dashboard. La empresa activa del portal se guarda en la cookie `huma-portal-org`.
- **Permisos.** Las RPC del portal comprueban `auth.uid()` contra la cuenta y la empresa; el
  colaborador ve sus pedidos y su saldo, y el líder (o su delegado) los pedidos que le tocan
  y las ausencias de su equipo, sin notas.
- **Aprobar por mail.** `/r/$token` no usa sesión: el token derivado (7 días, un solo uso) es la
  credencial; solo su hash llega a la base, con rate limit por IP y por link.

## Preboarding público

La persona que ingresa completa `/preboarding/$token` desde su propio dispositivo, sin
cuenta. El contrato técnico está en [`B3-DESIGN.md`](./B3-DESIGN.md) (sección 5).

- **El link es la credencial.** Token aleatorio de 32 bytes; en la base solo se guarda su
  hash. Vence a los 14 días, se puede revocar y se cierra con el envío final (un solo uso:
  después muestra "Ya enviaste tus datos"). Emitir un link nuevo revoca los anteriores.
- **Sin acceso de `anon` a la base.** Las server functions públicas
  (`src/lib/preboarding.functions.ts`) hashean el token y llaman con la clave secreta a
  funciones de la base que solo puede ejecutar `service_role`. Cada función vuelve a validar
  el token con el link bloqueado en la misma transacción, así que un envío o una revocación
  simultáneos no se cuelan.
- **Solo escritura.** La página nunca muestra datos guardados (ni nombre completo, ni lo que
  ya tiene RRHH, ni archivos anteriores): solo el nombre de pila y el de la empresa.
- **Qué puede completar.** Datos personales (mail y teléfono personales, nacionalidad, país
  de residencia, hijos, idiomas, estudios). Tipo y número de documento, CUIL y contactos de
  emergencia solo si el link se emitió con `collect_sensitive` (por defecto, cuando quien lo
  emite tiene `records:edit`). Nunca datos bancarios, de salud, fecha de nacimiento ni
  género. Un campo vacío no borra lo que ya estaba.
- **Consentimiento (Ley 25.326).** Antes del formulario hay que aceptar el texto de
  `src/locales/{es,en}/consent.ts`. Se guarda versión, idioma, hash del texto, nombre de la
  empresa, fecha, IP y user agent en `preboarding_submissions`. Cambiar el texto obliga a
  subir `PREBOARDING_CONSENT_VERSION` (un test lo controla). El texto es un borrador: tiene
  que revisarlo un abogado antes del lanzamiento.
- **Archivos.** PDF, JPG, PNG o WEBP, hasta 10 archivos y 50 MB por link, con la misma
  validación que las subidas internas; quedan en el legajo con origen `preboarding`.
- **Límite de intentos.** No hay rate limiter gratuito en Workers ni en Supabase, así que se
  usan contadores por ventana fija en Postgres (`private.rate_limits`), que valen para todas
  las instancias del Worker:

  | Acción           | Por IP                                              | Por token          |
  | ---------------- | --------------------------------------------------- | ------------------ |
  | Abrir el link    | 60 cada 10 min, y 20 cada 10 min de links inválidos | 120 por hora       |
  | Consentimiento   | 20 por hora                                         | 10 por hora        |
  | Subir un archivo | 40 por hora                                         | 20 por hora + cupo |
  | Envío final      | 20 por hora                                         | 10 por hora        |

  Una IP que probó 20 tokens inválidos queda bloqueada durante la ventana aunque después use
  uno válido. Al superar un límite la página muestra "probá en unos minutos". En IPv6 el
  límite "por IP" se cuenta por red /64 (una conexión suele tener la /64 entera, así que rotar
  direcciones no lo evade). El contador por token solo se crea cuando el token existe: probar
  tokens al azar no agrega filas a `private.rate_limits`.

- **Aviso a RRHH.** El envío final crea una notificación en `org_notifications` (módulo
  onboarding) que ven en la campana los miembros con `onboarding:view`, junto a las
  notificaciones locales. No se manda mail (no hay SMTP).

## Check-ins de onboarding públicos (B20)

`/p/<token>` abre un check-in sin sesión con un link derivado (propósito `pulse`, firmado con
`LINK_SIGNING_SECRET`); la base guarda solo hash y nonce, el link vence a los 14 días y se anula
al responder o revocar. La página avisa que la respuesta es identificada. Las respuestas solo
las leen miembros con `onboarding:edit` (auditado); con `onboarding:view` se ve el estado sin
señal ni respuestas.

## Métodos de ingreso, SSO y MFA (B10 A4 y B21)

- **MFA (TOTP):** obligatorio para owners y admins cuando la empresa lo exige (`mfa_enforced_at`). Los demás lo activan desde "Mi cuenta".
- **Passkeys:** dan `aal1`; quien tiene TOTP igual hace el segundo paso.
- **Google y Microsoft:** se usan para ingresar y para aceptar invitaciones sin contraseña. El callback es `/auth/callback` (PKCE con cookie firmada `huma-oauth`).
  - Los claims se leen con la clave secreta desde `identities[]`, nunca desde `user_metadata`.
  - Vincular una cuenta nueva desde el login borra la contraseña y las passkeys anteriores (decisión 21 bis).
- **Código por mail:** OTP de Supabase, nunca crea usuarios.
- **SSO obligatorio por empresa:** el owner configura los dominios de Google o el tenant de Microsoft en Administración.
  - Una conexión se activa con el primer ingreso de un owner o admin.
  - Exigirla necesita el MFA obligatorio; tiene gracia de 7 días o es inmediata.
  - Mientras está en vigor, la base niega datos de esa empresa a sesiones sin prueba SSO reciente (`auth_session_sso`, edad máxima configurable). Owners exentos.
  - Soporte: `docs/RUNBOOKS.md`, "Ingreso y SSO".
- **Usos nuevos de la clave secreta (B21):** leer identidades del proveedor, registrar la prueba SSO (`sso_record_login`), borrar passkeys al recuperar la contraseña o vincular, crear y borrar usuarios placeholder de aceptaciones OAuth y `admin:auth-support`.
- **Apagar un método en caliente:** primero en el panel de Supabase y después en `AUTH_METHODS`. Sacarlo solo de la variable esconde el botón, pero no cierra el endpoint.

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
- Subir y descargar archivos (Legajos, Documentos, preboarding) necesita el servicio de
  Storage: no excluyas `storage-api` en `supabase start`. Los tests pgTAP no lo necesitan
  (CI lo excluye) porque el schema `storage` se crea igual.
- Las variables del shell tienen prioridad sobre `.dev.vars`: para apuntar el dev server al
  stack local sin tocar `.dev.vars`, pasá `SUPABASE_URL`, `SUPABASE_PUBLISHABLE_KEY`,
  `SUPABASE_SECRET_KEY` y `APP_URL` en el shell.

## Limitaciones actuales

- **Sin SMTP propio todavía.** Los enlaces de invitación se copian a mano desde el
  panel o el script. El email de "olvidé mi contraseña" usa el SMTP por defecto de
  Supabase, que solo entrega a miembros del equipo del proyecto y tiene un límite muy
  bajo de envíos: hay que configurar un SMTP propio antes de abrir el acceso.
- **Métodos de ingreso (B21).** Contraseña siempre. Passkeys, Google, Microsoft y código por mail
  solo si están en `AUTH_METHODS` **y** prendidos en el panel de Supabase (ver abajo).
- **Personas (B2) y archivos, documentos y preboarding (B3) en la base; el resto sigue en
  el navegador.** Nómina, legajos, onboarding, offboarding, checklists, borradores, links
  de preboarding, archivos y carpetas de legajos, documentos enviados a firmar y
  notificaciones de preboarding viven en Postgres + Storage, aislados por organización (ver
  [`DATA.md`](./DATA.md)). Los miembros, sus permisos por módulo y la
  configuración de la organización (Administración) también están en la base. Siguen en
  `localStorage` hasta B5: encuestas, plantillas de email, eventos propios del calendario,
  metas de Analytics, facturación y las notificaciones locales (por organización).
- **Antivirus: brecha conocida.** Los Workers no pueden correr ClamAV y todavía no hay
  escáner: todos los archivos quedan como `not_scanned`. Mitigaciones: lista cerrada de
  tipos verificada por _magic bytes_ (sin HTML, SVG, XML, scripts ni Office con macros),
  descarga solo como adjunto desde el dominio de Supabase y nunca se muestran dentro de la
  app. El punto de extensión es `FileScanner` en `src/server/files/scanner.ts` (un archivo
  `infected` se rechaza y no se guarda; uno marcado `infected` no se puede descargar).
  Sumar un escáner implica un servicio externo: no se contrata nada pago sin el dueño.
- **Storage fuera de los backups.** Los objetos de Supabase Storage no entran en los
  backups ni en el PITR de la base. Restaurar la base puede dejar metadatos sin archivo o
  archivos sin metadatos. La réplica del bucket a Cloudflare R2 queda pendiente
  (documentada, no construida).
- **Objetos huérfanos.** Borrar una organización o una persona no borra sus objetos en
  Storage (el cascade de la base no llega), y si falla el borrado compensatorio de una subida
  fallida el objeto queda huérfano (se loguea la ruta). La limpieza periódica queda para B4
  (Cron Triggers).
- **`download=` no es un control.** El parámetro que fuerza la descarga va fuera de la firma
  de la URL: quien tiene la URL puede quitarlo y abrir el archivo en el navegador, pero en el
  dominio de Supabase, no en el de la app. Los controles reales son el origen separado, el
  vencimiento de 60 s, el `Content-Type` fijado por el servidor y la lista cerrada de tipos.
- **Solo el servidor toca Storage.** `storage.objects` no tiene ninguna política para
  `anon` ni `authenticated` en el bucket `org-files`: subir, leer y firmar URLs lo hace el
  servidor con la clave secreta, después de validar el archivo y el permiso. Así un miembro
  que copie su access token de la cookie (o inicie sesión directo contra Supabase Auth) no
  puede subir bytes sin validar, listar objetos ni firmar una URL de años que siga andando
  después de suspenderlo y sin pasar por la auditoría (revisión de seguridad de B3; lo
  controla `14_storage_policies`). Lo que sí puede con su token es llamar a las funciones
  de la base que ya le permite su rol, igual que desde la app.
- **Sin cuota por organización.** Solo aplica el límite de almacenamiento del plan de
  Supabase.
- **IP de auditoría y rate limit.** Se toma de `cf-connecting-ip` (la pone Cloudflare);
  detrás de otro proxy puede ser la del proxy, y usuarios detrás del mismo NAT comparten
  límite.
- **Datos sensibles sin cifrar a nivel de columna.** Documento, CUIL, banco y contactos
  de emergencia están protegidos por RLS y requieren `records:edit`, pero no están
  cifrados; queda para una fase posterior.
- Cambiar de organización activa: selector en la barra del panel
  (`src/components/organization-switcher.tsx`, usa `switchOrganizationFn`).
- `module_permissions` se aplica en los módulos de personas (lectura y edición por
  módulo, en la base y en la UI) y se administra desde Administración → Usuarios e invitaciones
  (`setMemberPermissionsFn`).

## Selección (B12, piloto)

- El módulo existe solo si HUMA activó el piloto para la empresa (`recruiting_settings.enabled`).
- Owners y admins ven y editan todas las vacantes. El resto necesita `recruiting` en su matriz
  **y** estar en el equipo de la vacante con `view` o `edit`; solo se suman al equipo miembros con
  Selección habilitada.
- La configuración de Selección, los motivos de rechazo y los pedidos de datos personales son
  solo para owners y admins.
- Lo público (`/careers/...`) no tiene sesión: límite por IP, Turnstile y confirmación por mail.
