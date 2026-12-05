# B9. Administración y ajustes en la base

**Objetivo:** que un owner o admin pueda administrar su empresa sin que nadie edite la base a
mano: permisos por módulo de cada miembro, áreas y sedes, datos e imagen de la empresa. Y que
la navegación respete esos permisos. Al terminar, Administración y Ajustes no guardan nada de la
empresa en el navegador (salvo el plan y la facturación, que son de B7).

**Depende de:** B3 (hecho, #10; usa la capa de archivos y su validador de magic bytes).
**Rama:** `feat/b9-admin-settings`.

## Estado actual (relevado el 2026-12-05 sobre `main`)

**Administración (`src/routes/dashboard.admin.tsx`, una sola página larga):**

- Solo el bloque **"Usuarios e invitaciones"** usa el servidor (`src/lib/invitations.functions.ts`:
  `listMembers`, `listInvitations`, `createInvitation`, `revokeInvitation`, `changeMemberRole`,
  `suspendMember`; servicio en `src/server/invitations/service.ts`; la guarda `requireOrgAdmin`
  está en `src/server/invitations/context.ts`).
- "Administradores actuales", "Personas con permisos", la **matriz de permisos** y el diálogo
  "Agregar administrador / colaborador" usan una lista local (`localStorage`
  `huma-admin-people`, con 5 personas de demo) que **nunca se cruza con los miembros reales**.
  "Invitar" ahí solo agrega a esa lista y muestra un toast de "invitación enviada".
- El límite de admins por plan (Esencial 2, Pro 5, HUMA+ 10) se controla solo en el navegador,
  contra la lista local.
- La tarjeta "Administradores externos" es un texto fijo sobre el equipo de HUMA.

**Permisos (`module_permissions`):**

- Los lee el servidor para el usuario actual (`requireModule` en `src/server/people/context.ts`,
  `getMyAccessFn`, hook `useModuleAccess`). Owner y admin tienen `edit` implícito en todo.
- **No hay server function ni RPC para escribirlos.** La tabla tiene `grant insert, update,
delete` para `authenticated` con política "solo owner/admin": un admin puede escribir directo
  por PostgREST, sin auditoría y sin validar a quién.
- Aceptar una invitación crea la membresía **sin filas de permisos**: todo leader o member nuevo
  queda con `none` en todos los módulos.
- El menú lateral no filtra por permisos (solo por el orden guardado en el navegador) y
  `/dashboard/admin` no tiene guarda de ruta (las server functions sí validan el rol).
- Nombres en la UI vs la base: Inicio=`home`, Onboarding=`onboarding`, Nómina=`payroll`,
  Legajos=`records`, Documentos=`documents`, Offboarding=`offboarding`, Calendarios=`calendar`,
  Analytics=`analytics`, Encuestas=`surveys`, Plantillas=`templates`, Administración=`admin`,
  Ajustes=`settings`. Niveles: Editar=`edit`, Ver=`view`, Sin acceso=`none`.

**Miembros:** el listado pide el email de cada miembro a la API admin de Supabase Auth, uno por
uno (`src/server/invitations/service.ts`).

**Organización:** `organizations` tiene `grant update` para `authenticated` con política
owner/admin: hoy un admin puede cambiar cualquier columna directo (incluido `slug`).

**Áreas y sedes:** las tablas `departments` y `locations` (B2) solo se crean como efecto del
alta o la edición de un empleado (`resolve_department`, `resolve_location`). No hay forma de
crearlas, renombrarlas ni archivarlas.

**Ajustes (`src/routes/dashboard.settings.tsx`):** tema (`huma-theme`), orden del menú
(`huma-menu-order`), logo del workspace (`huma-workspace-logo`, imagen de hasta 1 MB guardada
como texto), logo institucional (no lo lee nadie, aunque el texto promete usarlo en documentos y
PDFs) y nombre de la empresa (`huma-company-name`, que pisa al nombre de la organización en el
menú y que también lee `use-template-dialog.tsx`). Todo en el navegador y sin separar por
empresa. El idioma se guarda en `huma-lang` (`src/lib/i18n.tsx`); la base ya tiene
`profiles.locale` y la sesión lo carga, pero nada lo aplica ni lo escribe.

## Decisiones (vinculantes para las tareas)

1. **Permisos por RPC, nunca por escritura directa.** Se revoca `insert/update/delete` de
   `module_permissions` para `authenticated`. Una sola RPC escribe la matriz completa de un
   miembro y deja auditoría con el antes y el después.
2. **La matriz tiene 10 módulos:** todos menos `admin` y `settings`. Administrar la empresa
   depende **solo del rol** (owner/admin); la RPC rechaza esos dos módulos. Los owners y admins
   no tienen matriz (acceso total); la RPC rechaza tocarlos.
3. **Inicio siempre visible.** Si `home` es `none`, Inicio muestra solo el saludo, sin novedades.
4. **Invitaciones con permisos iniciales:** la invitación guarda la matriz elegida
   (`invitations.module_permissions`) y se aplica al aceptarla, en el mismo flujo con
   compensación que ya existe. El diálogo ofrece presets ("Solo lectura", "RR.HH.", "Líder",
   "Personalizado") que llenan la matriz.
5. **Listado de miembros en una sola llamada:** RPC `list_org_members` (security definer, solo
   owner/admin) que devuelve rol, estado, nombres, **email** (leído de `auth.users`) y la matriz.
   Reemplaza las N llamadas a la API admin.
6. **Datos de la empresa por RPC:** se revoca `update` directo sobre `organizations`. Columnas
   nuevas: `display_name`, `legal_name`, `tax_id` (CUIT, 11 dígitos), `country_code`,
   `default_locale`, `logo_path` y `reply_to_email` (el mail de RR.HH. que B4 usa como
   `Reply-To`). `slug` y `name` no se editan desde la app.
7. **Logo en un bucket público aparte** (`org-branding`): solo PNG, JPEG o WEBP, máximo 512 KB,
   ruta `{organization_id}/logo-{uuid}.{ext}`, escritura solo desde el servidor después de
   validar magic bytes. Es público porque los mails (B4) y las facturas (B7) necesitan una URL
   estable; un logo no es un dato sensible. SVG prohibido.
8. **Áreas y sedes:** se pueden crear, renombrar y archivar (no borrar: hay empleados que las
   referencian). Permiso: `payroll:edit` (owner/admin pasan siempre). Las archivadas no aparecen
   en los selectores; si el alta usa el nombre de una archivada, se reutiliza esa fila y se
   desarchiva (con auditoría), nunca se duplica.
9. **Ajustes se divide en dos:** "Mi cuenta" (tema, idioma, orden del menú; puede seguir en el
   navegador) y "Empresa" (owner/admin: nombre visible, logo, zona horaria, datos fiscales,
   áreas y sedes).
10. El plan, la facturación y el límite de admins por plan siguen locales hasta **B7**. La
    tarjeta del plan queda como está.

## Contrato de datos

Migración nueva `supabase/migrations/20261210000000_admin_settings.sql` (timestamp posterior a
la de B3). Convenciones de error iguales a B2/B3: `42501` sin permiso, `P0002` no encontrado,
`22023` entrada inválida.

```sql
-- Validador reutilizable (immutable): objeto jsonb cuyas claves están en los 10 módulos de la
-- matriz y cuyos valores son 'none' | 'view' | 'edit'.
create function private.valid_permission_matrix(p jsonb) returns boolean;

alter table public.invitations
  add column module_permissions jsonb not null default '{}'::jsonb
  check (private.valid_permission_matrix(module_permissions));

revoke insert, update, delete on public.module_permissions from authenticated;
revoke update on public.organizations from authenticated;

alter table public.organizations
  add column display_name text check (display_name is null or length(trim(display_name)) between 1 and 80),
  add column legal_name text check (legal_name is null or length(trim(legal_name)) between 1 and 150),
  add column tax_id text check (tax_id is null or tax_id ~ '^\d{11}$'),
  add column country_code text check (country_code is null or country_code ~ '^[A-Z]{2}$'),
  add column default_locale text not null default 'es' check (default_locale in ('es', 'en')),
  add column logo_path text,
  add column reply_to_email text check (reply_to_email is null or (length(reply_to_email) <= 255
    and reply_to_email ~ '^[^@\s]+@[^@\s]+\.[^@\s]+$'));

alter table public.departments add column archived_at timestamptz;
alter table public.locations add column archived_at timestamptz;

-- RPCs (security definer, search_path = '', revoke from public/anon, audit en la misma tx):
public.list_org_members(p_org uuid)
  -- owner/admin. Filas: membership_id, user_id, role, status, first_name, last_name, email,
  -- permissions jsonb (la matriz; {} para owner/admin).
public.set_member_permissions(p_org uuid, p_membership uuid, p_permissions jsonb, p_ip inet default null)
  returns jsonb
  -- owner/admin; el miembro es de p_org y tiene rol leader/member; p_permissions válido;
  -- upsert de cada módulo, 'none' borra la fila; audit 'membership.permissions_changed'
  -- con {before, after}. Devuelve la matriz resultante.
public.update_organization_settings(p_org uuid, p_patch jsonb, p_ip inet default null) returns void
  -- owner/admin; claves permitidas: displayName, legalName, taxId, countryCode, timezone,
  -- defaultLocale, replyToEmail (camelCase o snake_case como en B2); clave desconocida = 22023;
  -- audit 'organization.settings_updated' con la lista de claves cambiadas.
public.set_organization_logo(p_org uuid, p_object_path text, p_ip inet default null) returns text
  -- owner/admin; el objeto existe en org-branding bajo el prefijo de p_org, con mime y tamaño
  -- permitidos; guarda logo_path y devuelve el path anterior (el servidor lo borra).
public.upsert_department(p_org uuid, p_id uuid, p_name text, p_ip inet default null) returns uuid
public.set_department_archived(p_org uuid, p_id uuid, p_archived boolean, p_ip inet default null) returns void
public.upsert_location(p_org uuid, p_id uuid, p_country text, p_city text, p_ip inet default null) returns uuid
public.set_location_archived(p_org uuid, p_id uuid, p_archived boolean, p_ip inet default null) returns void
  -- payroll:edit; nombre único por organización sin distinguir mayúsculas; audit.
```

Bucket `org-branding`: `public = true`, `file_size_limit = 524288`,
`allowed_mime_types = {image/png, image/jpeg, image/webp}`. **Sin políticas de
`storage.objects`** para `authenticated` ni `anon`, igual que `org-files` desde B3: si un owner
pudiera subir directo por la API de Storage, se saltearía la validación (es el agujero que
encontró la revisión de seguridad de B3). Sube y borra solo el servidor, con la clave secreta,
después de validar.

Aceptación de invitaciones (`src/server/auth/actions.ts`, `acceptInvitation`): después de crear
la membresía, insertar las filas de `module_permissions` desde `invitation.module_permissions`
(solo si el rol es leader/member), dentro del mismo bloque de compensación: si falla, se revierte
todo como hoy.

Server functions nuevas (zod, `authMiddleware`, errores tipados como B2):

| Función                                                                                      | Quién             | Qué hace                                                                                                                         |
| -------------------------------------------------------------------------------------------- | ----------------- | -------------------------------------------------------------------------------------------------------------------------------- |
| `listOrgMembersFn`                                                                           | owner/admin       | Llama `list_org_members`. Reemplaza a `listMembers` (que queda delegando).                                                       |
| `setMemberPermissionsFn`                                                                     | owner/admin       | `set_member_permissions`.                                                                                                        |
| `createInvitation` (cambia)                                                                  | owner/admin       | Acepta `permissions` opcional (solo para leader/member).                                                                         |
| `getOrganizationSettingsFn`                                                                  | miembro           | Nombre visible, logo (URL pública), zona horaria, idioma; datos fiscales solo a owner/admin.                                     |
| `updateOrganizationSettingsFn`                                                               | owner/admin       | `update_organization_settings`.                                                                                                  |
| `uploadOrganizationLogoFn`                                                                   | owner/admin       | Valida (reusar el validador de B3 con tipos de imagen), sube a `org-branding`, llama `set_organization_logo`, borra el anterior. |
| `listCatalogFn` (o extender `getOrgCatalogFn`)                                               | quien ve personas | Áreas y sedes con `archived`.                                                                                                    |
| `upsertDepartmentFn`, `setDepartmentArchivedFn`, `upsertLocationFn`, `setLocationArchivedFn` | payroll:edit      | Las RPCs de catálogo.                                                                                                            |

## Tareas

### T1. Migración y pgTAP — en paralelo con T2, esfuerzo alto (no bajar)

**Archivos exclusivos:** la migración nueva y `supabase/tests/database/18_admin_permissions.test.sql`,
`19_org_settings.test.sql`, `20_catalog.test.sql`.

Implementar el contrato de arriba. Tests mínimos:

- `module_permissions`: `authenticated` ya no puede insertar, actualizar ni borrar directo;
  `set_member_permissions` niega a leader/member, a owner/admin de otra organización, con un
  `p_membership` de otra organización, sobre un owner o admin, con módulos `admin`/`settings`,
  con niveles inválidos; escribe exactamente una fila de auditoría con before/after; `none`
  borra la fila; un miembro suspendido sigue sin acceso aunque tenga filas.
- `invitations.module_permissions`: la constraint rechaza claves y valores inválidos.
- `list_org_members`: solo owner/admin; nunca devuelve miembros de otra organización; devuelve
  el email.
- `organizations`: `authenticated` ya no puede hacer `update` directo; la RPC valida claves,
  CUIT, país, zona horaria (el trigger de B2 sigue), idioma; auditoría.
- `org-branding`: ningún usuario autenticado, ni siquiera un owner, puede subir, actualizar ni
  borrar directo en `storage.objects` (mismo patrón que `14_storage_policies.test.sql`);
  `set_organization_logo` rechaza objetos inexistentes, de otro prefijo o de otro tipo.
- Catálogo: permisos, unicidad sin mayúsculas, archivar/desarchivar, el alta con el nombre de
  un área archivada la reutiliza.
- Todos los tests anteriores siguen en verde.

### T2. Servidor y hooks — en paralelo con T1, esfuerzo alto

**Archivos exclusivos:** `src/server/admin/**` (nuevo), `src/lib/admin.functions.ts` (nuevo),
`src/lib/admin/**` (nuevo: tipos, presets de permisos, hooks, tests), `src/lib/invitations.functions.ts`,
`src/server/invitations/**`, `src/server/auth/actions.ts` (solo la aplicación de permisos al
aceptar), `src/locales/{es,en}/admin.ts` (solo claves nuevas de errores).

1. Server functions de la tabla de arriba, con tests unitarios de los mapeos y presets.
2. Presets en `src/lib/admin/permission-presets.ts`: "Solo lectura" (`view` en los 10), "RR.HH."
   (`edit` en onboarding, payroll, records, documents, offboarding, calendar; `view` en el
   resto), "Líder" (`view` en home, calendar, payroll), "Personalizado".
3. Hooks: `useOrgMembers`, `useMemberPermissionsMutation`, `useOrganizationSettings`,
   `useCatalog` con invalidación de `getMyAccessFn` cuando cambia el acceso propio.
4. `acceptInvitation` aplica los permisos de la invitación; agregar un caso al test existente
   `src/server/auth/accept-invitation.test.ts`.
5. Probar cada función contra un stack local como owner, admin, leader, member y owner de otra
   organización.

### T3. Pantalla de Administración — después de T1 y T2, esfuerzo medio

**Archivos exclusivos:** `src/routes/dashboard.admin.tsx`, `src/locales/{es,en}/admin.ts`.

1. Borrar la lista local `huma-admin-people` y las secciones "Administradores actuales" y
   "Personas con permisos", el diálogo local de agregar y el "invitar" falso.
2. Una sola tabla de miembros reales (`useOrgMembers`): rol, estado, email y, para leader/member,
   un botón "Permisos" que abre la matriz existente (reusar el diseño actual del diálogo)
   guardando con `setMemberPermissionsFn`. Owners y admins muestran "Acceso total".
3. El diálogo de invitar suma el selector de preset y la matriz (solo para leader/member).
4. La tarjeta del plan sigue local (B7). Agregar la clave legacy `huma-admin-people` a la
   limpieza de `src/lib/legacy-storage.ts` (pedírselo a T5, que es dueño de ese archivo).
5. Probar: invitar a un member con preset "Solo lectura", aceptar la invitación en otro
   hostname, ver que entra con esos permisos; cambiar su matriz y ver que el cambio aplica al
   recargar.

### T4. Pantalla de Ajustes — en paralelo con T3 y T5, esfuerzo medio

**Archivos exclusivos:** `src/routes/dashboard.settings.tsx`, `src/locales/{es,en}/settings.ts`,
componentes nuevos en `src/components/settings/**`.

1. Sección "Mi cuenta": tema, idioma y orden del menú (siguen en el navegador).
2. Sección "Empresa", solo owner/admin: nombre visible, logo (subida con precheck de tipo y
   tamaño, vista previa desde la URL pública), zona horaria (selector de zonas IANA), idioma por
   defecto, razón social, CUIT, país y mail de RR.HH. para respuestas (lo usa B4).
3. Sección "Estructura": áreas y sedes con crear, renombrar y archivar (`payroll:edit`).
4. Quitar el "logo institucional" que no se usa en ningún lado.

### T5. Menú, guardas y datos de la empresa en la app — en paralelo con T3 y T4, esfuerzo medio

**Archivos exclusivos:** `src/components/dashboard-shell.tsx`, `src/components/organization-switcher.tsx`,
`src/components/use-template-dialog.tsx`, `src/lib/legacy-storage.ts`, `src/routes/dashboard.tsx`,
`src/routes/dashboard.index.tsx`, `src/locales/{es,en}/shell.ts`.

1. El menú oculta los módulos con acceso `none`; Administración solo para owner/admin; Ajustes
   siempre (Mi cuenta), con la sección Empresa solo para owner/admin.
2. `/dashboard/admin` muestra "sin acceso" a quien no es owner/admin (sin pedir datos).
3. Inicio con `home = none`: solo el saludo.
4. Nombre visible y logo de la empresa desde `getOrganizationSettingsFn` (cargado en el loader
   de `/dashboard`). Borrar la lectura de `huma-company-name` y `huma-workspace-logo`; sumar
   esas claves, `huma-institutional-logo` y `huma-admin-people` a la limpieza legacy.
5. `use-template-dialog.tsx` toma el nombre de la empresa de la organización activa.

### T6. Prueba de punta a punta — después de T3, T4 y T5, esfuerzo medio

Owner de A, member de A y owner de B en hostnames distintos:

1. Owner A invita a un member con preset "RR.HH."; el member acepta y ve exactamente esos
   módulos; el owner le baja Legajos a `none` y el member deja de ver Legajos al recargar (y
   las llamadas directas dan 403).
2. Owner A cambia nombre visible, logo y zona horaria: se ven en el menú; el logo se sirve
   desde la URL pública del bucket.
3. Owner A crea un área, la archiva (desaparece del asistente de alta), da de alta a alguien con
   ese nombre y el área vuelve sin duplicarse.
4. Owner B no ve miembros, permisos, logo path ni áreas de A, ni por la UI ni llamando a las
   funciones con ids de A.
5. Un member intenta escribir `module_permissions` y `organizations` directo por PostgREST con
   su token: falla.

### T7. Revisión de seguridad — dos agentes en paralelo, esfuerzo alto (no bajar)

- **Enfoque 1, escalada de permisos:** auto-asignarse permisos, tocar owners/admins, ids de otra
  organización, permisos inyectados en invitaciones (incluida la aceptación por un usuario que
  ya existe en otra empresa), escrituras directas por PostgREST que hayan quedado, auditoría
  completa.
- **Enfoque 2, datos de la empresa y bucket público:** listado del bucket público, sobrescritura
  de logos ajenos, tipos y tamaños, SVG/HTML disfrazados, CUIT y textos (inyección en mails
  futuros), qué ve un member de los datos fiscales, fugas en el HTML del SSR.

### T8. Cierre — coordinador

Checks, PR, CI, merge, deploy de staging. Smoke test en staging: en HUMA Test invitar a una
cuenta tuya con alias (por ejemplo `tu+viewer@…`) con preset "Solo lectura", entrar con ella y
comprobar el menú y los 403. Actualizar `docs/AUTH.md` (borrar la limitación "no hay pantalla
para administrar module_permissions") y `docs/DATA.md`.

## Opcionales del bloque (se pueden hacer después, cada uno es una tarea)

| Tarea                                                                                                                                                                                                                  | Esfuerzo |
| ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | -------- |
| **Notificaciones del servidor:** que las RPCs de alta, baja, firma y preboarding inserten en `org_notifications` (B3) y dejar de empujar notificaciones desde el navegador (`src/lib/notification-store.ts`).          | alto     |
| **Gestión de archivos:** borrar (borrado lógico + objeto eliminado por el barrido de B4), renombrar carpetas y mover archivos entre carpetas, con `records:edit` y auditoría.                                          | alto     |
| **Filtros País y Oficina en Analytics** (pedidos en el README original), ahora que las sedes existen.                                                                                                                  | medio    |
| **Preferencias por usuario en la base:** el idioma se guarda en `profiles.locale` (ya existe) y el tema y el orden del menú en una columna nueva `profiles.preferences`, para que sigan al usuario entre dispositivos. | medio    |

## Fuera de alcance

- Plan, facturación y límites por plan aplicados en el servidor: B7.
- SSO, SCIM y MFA: B10 (MFA) y a pedido de clientes (SSO/SCIM).
- Acceso de soporte del equipo de HUMA ("break-glass" auditado): B10.
