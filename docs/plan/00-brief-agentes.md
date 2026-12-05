# Brief común para agentes

Antes de empezar una tarea de los archivos `Bx-*.md`, el agente lee **este brief y el archivo
completo del bloque** (las tareas citan decisiones y el contrato del mismo archivo). La tarea
dice qué hacer; este documento dice cómo trabajar en el repo sin romper nada. Si algo de una
tarea contradice este brief, gana el brief, salvo que la tarea lo diga de forma explícita.

## 1. Arquitectura vigente (gana sobre cualquier documento viejo)

`docs/ANALISIS-Y-PLAN.md` describe el proyecto **antes** de tener backend (archivos viejos,
Stripe, Hyperdrive): es histórico. Lo que vale es esto:

| Capa           | Cómo está hecho hoy                                                                                                                                                                                                                                                                                       |
| -------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| App            | TanStack Start 1.168 (React 19, SSR, `createServerFn`, `createMiddleware`), Vite 7, Nitro 3 (beta) con preset `cloudflare-module`. Entry propio en `src/server.ts`; middlewares globales en `src/start.ts` (CSRF, límite de subida, `Cache-Control: no-store`, página de error).                          |
| Deploy         | Cloudflare Workers: `huma-web` → `huma.sekai.com.ar` (producción) y `huma-web-staging` → `huma-staging.sekai.com.ar`. Los dos están detrás de Cloudflare Access (solo admins, PIN por mail).                                                                                                              |
| Base de datos  | Supabase Postgres (São Paulo). RLS **habilitado y forzado** en todas las tablas. Helpers en el schema `private`: `can_access(org, module, level)`, `is_member`, `has_role`, `write_audit`, `org_today`, `rate_limit_hit` / `rate_limit_peek` (desde B3).                                                  |
| Escrituras     | Los usuarios solo tienen `select`. Toda escritura pasa por una función `security definer` (`set search_path = ''`) que verifica el permiso, cambia filas, escribe el evento de historial y `audit_log` **en la misma transacción**.                                                                       |
| Acceso a datos | `supabase-js` con el token del usuario (RLS aplica). La clave secreta (service role) solo se usa para: invitaciones, preboarding público después de validar el token, auditoría y los scripts `admin:*`. **No** se usa Hyperdrive ni Drizzle.                                                             |
| Auth           | Supabase Auth, email + contraseña, solo por invitación. Sesión en cookies `HttpOnly` (`huma-at`, `huma-rt`, `huma-org`). `authMiddleware` inyecta la sesión en las server functions. Roles: `owner`, `admin`, `leader`, `member`; permisos por módulo en `module_permissions` (`none` / `view` / `edit`). |
| Archivos (B3)  | Bucket privado `org-files` en Supabase Storage. Subida validada en el servidor (tamaño, tipo, magic bytes). Descarga solo con URL firmada de 60 s, como adjunto, desde el dominio de Supabase. Antivirus: interfaz sin implementar (`not_scanned`).                                                       |
| Cliente        | React Query con el `QueryClient` del router e hidratación SSR (`@tanstack/react-router-ssr-query`). Patrón por dominio: `src/lib/<dominio>.functions.ts` (server functions con zod), `src/server/<dominio>/` (servicios), `src/lib/<dominio>/` (tipos, hooks, mapeos, tests).                             |
| i18n           | `src/locales/{es,en}/<namespace>.ts`, `useT()` en React y `translate()` fuera. Claves **solo se agregan**, nunca se editan ni se borran; un test exige paridad es/en.                                                                                                                                     |
| Tests          | vitest (módulos puros y helpers de servidor) y pgTAP (`supabase/tests/database/`). No hay E2E todavía.                                                                                                                                                                                                    |
| CI / CD        | `.github/workflows/ci.yml`: dos checks obligatorios ("Typecheck, lint, tests y build" y "Database tests"). `deploy.yml`: cada merge a `main` despliega staging (migraciones con `supabase db push` + `wrangler deploy` + secrets); producción solo con `workflow_dispatch` `target=production`.           |

Lecturas obligatorias según el área: `docs/AUTH.md` (sesiones, roles, invitaciones),
`docs/DATA.md` (qué vive en la base), `docs/B2-DESIGN.md` (personas: patrón completo de tablas,
RPCs y hooks) y `docs/B3-DESIGN.md` (archivos, documentos, preboarding).

## 2. Reglas de trabajo

**Git**

- Trabajá solo en la rama que te indique la tarea. No hagas commit, push ni cambies de rama
  salvo que la tarea lo pida: el coordinador junta y commitea.
- Tocá solo los archivos que la tarea te asigna. Si necesitás cambiar otro, no lo hagas:
  describilo en tu reporte.
- `src/routeTree.gen.ts` está versionado y se regenera solo: si tu tarea agrega o saca una
  ruta, ese archivo es parte de tus cambios. Dos tareas en paralelo no pueden agregar rutas.

**Variables de entorno (crítico)**

- El `.dev.vars` de la raíz del repo **puede tener credenciales de STAGING**. No lo leas, no
  lo edites, no lo borres y no dependas de él. Tampoco toques `.dev.vars.example` salvo que la
  tarea lo pida.
- Exportá siempre los valores **locales** en la shell (los de la shell ganan sobre `.dev.vars`
  tanto en `vite dev` como en los scripts `admin:*`). Con tu stack privado (ver abajo):

  ```bash
  eval "$(bun run stack -- env --name <nombre> 2>/dev/null)"
  export APP_URL="http://<tu-host>.localhost:<puerto>"
  echo "$SUPABASE_URL"   # tiene que ser http://127.0.0.1:<prefijo>21
  ```

  Si `echo` muestra un dominio `*.supabase.co`, **pará**: estás apuntando a staging.

- Nunca corras scripts contra staging o producción salvo que la tarea lo pida de forma
  explícita. Los scripts `admin:*` imprimen al arrancar a qué host apuntan (`target: ...`) y
  rechazan una `SUPABASE_URL` no local sin `--remote`. Para staging, las credenciales van en un
  archivo **fuera del repo** y se pasan con `--env-file <ruta>` (no desde `.dev.vars`).

**Supabase local**

- El stack compartido usa los puertos 443xx (`supabase/config.jsonc`; Windows reserva los
  5432x). Requiere Docker.
- Para tareas que cambian la base o necesitan `db reset`, usá un **stack privado** con
  `bun run stack -- <comando> --name <nombre> [--prefix 446]`:
  - `start`: copia `supabase/` a `.stacks/<nombre>/supabase` (ignorado por git), cambia
    `project_id` a `huma-<nombre>`, los puertos `443xx` a `<prefijo>xx` e `inspector_port`, y
    levanta el stack. El prefijo por defecto sale del nombre (444–459); si un puerto está
    ocupado o reservado por Windows falla con un mensaje claro: pasá otro `--prefix`.
  - `reset`: vuelve a copiar `migrations/` y `tests/` y corre `db reset`.
  - `test` / `lint`: `test db` / `db lint --schema public,private` (copian los tests antes).
  - `env`: imprime los `export SUPABASE_URL=...` y las dos claves del stack.
  - `stop`: `supabase stop --no-backup`. Hacelo siempre al terminar.
- En el stack compartido: no hagas `db reset` ni `supabase stop` si no lo levantaste vos.
  Para probar, creá tu propia organización de prueba (`bun run admin:bootstrap` +
  `bun run admin:seed-demo`) y borrala al final.
- Los tests pgTAP asumen una base vacía: corrélos después de un `reset` en tu stack.

**Servidor de desarrollo y navegador**

- `bunx --bun vite dev --port <puerto libre>` (con Node 20, supabase-js falla por WebSocket).
- Las cookies de `localhost` se comparten entre puertos: usá un hostname `*.localhost`
  distinto por usuario de prueba (por ejemplo `owner-b9.localhost`, `viewer-b9.localhost`).
- Probá en el navegador integrado como **owner**, como **miembro con solo `view`** del módulo y
  como **miembro sin acceso**. Las llamadas directas a server functions sin permiso tienen que
  dar 403.
- Contraseñas de prueba: generalas vos, guardalas en tu scratchpad y borralas al final. No las
  pongas en el reporte.

**Seguridad (no negociable)**

- Toda tabla nueva lleva `organization_id` (FK a `organizations` con `on delete cascade`),
  claves foráneas compuestas con la organización cuando apuntan a otra tabla del tenant,
  `enable` + `force row level security`, y solo políticas de `select`.
- Escrituras solo por RPC `security definer` con `set search_path = ''`: primero
  `private.can_access(...)` (o `has_role`), después leer la fila **dentro de esa organización**,
  después escribir, después `audit_log`. `revoke execute ... from public, anon`.
- Nunca confíes en el rol, el plan ni los permisos que manda el cliente.
- Tokens públicos (links de preboarding, encuestas, firma, etc.): 32 bytes (base64url), en la
  base solo el SHA-256, vencimiento, revocación y rate limit con `private.rate_limit_hit`. Los
  links que **viajan por mail** (desde B4) no son aleatorios puros: se derivan con HMAC al
  enviar (B4, decisión 3), y la base guarda el `nonce` y el hash, nunca el token.
- Webhooks entrantes: en una ruta de servidor propia (`/api/webhooks/...`), no en una server
  function (el CSRF de `src/csrf.ts` solo filtra server functions). Verificar la firma sobre el
  body crudo **antes** de parsear, rechazar si el timestamp es viejo, guardar el id del evento
  con `unique` para que sean idempotentes, y si el proveedor no firma, consultar el estado por
  su API antes de cambiar nada ("fetch to verify").
- Nada de PII en logs (`console.*` solo con códigos de error e ids).
- Archivos solo por la capa de B3. Nunca mostrar un archivo subido en el origen de la app.
- CSV exportados: neutralizar celdas que empiezan con `= + - @`, tab o CR.
- No agregues dependencias ni servicios pagos que la tarea no mencione.
- No uses los conectores externos de la sesión (Grafana, `sql-*`, Atlassian, etc.): son de
  otra empresa y no tienen nada que ver con HUMA.

**Código**

- Identificadores, tablas, columnas, enums, funciones y comentarios en inglés.
- Texto de pantalla solo por i18n. Lo que el usuario ve en español no cambia salvo donde cambia
  el comportamiento (en ese caso, claves nuevas).
- Seguí el patrón existente más cercano antes de inventar uno (B2 para datos, B3 para archivos
  y flujos públicos).

## 3. Definición de terminado (toda tarea)

1. `bun run typecheck`, `bun run lint` (0 errores), `bunx vitest run`, `bun run format:check`
   (solo sobre los archivos que tocaste si otros agentes están editando), `bun run build`.
2. Si cambió la base: `db reset` + `test db` + `db lint --schema public,private` en tu stack
   privado, con todos los tests anteriores en verde.
3. Si cambió la UI: probada en el navegador con los tres perfiles de arriba, sin errores en la
   consola.
4. Si vitest falla en `catalogs.test.ts` por claves que sí existen, es caché vieja: corré
   `bunx vitest run --experimental.fsModuleCache=false` (o `bunx vitest --clearCache` si nadie
   más está corriendo tests).
5. Reporte final con: archivos tocados, qué verificaste (con evidencia concreta), qué **no**
   verificaste, desvíos respecto de la tarea, y datos de prueba que quedaron en algún stack.

## 4. Esfuerzo recomendado

Cada tarea trae una sugerencia. Regla general:

| Esfuerzo              | Para qué                                                                                                                                                                           |
| --------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **alto** (no bajarlo) | Migraciones con RLS y RPCs; flujos públicos con tokens; webhooks y cobros; cifrado; contratos de diseño; las revisiones de seguridad (siempre dos agentes con enfoques distintos). |
| **medio**             | Server functions y hooks que copian un patrón existente; migrar la UI de un módulo a la capa de datos; pruebas de punta a punta.                                                   |
| **bajo**              | Textos, i18n, documentación, refactors mecánicos, limpieza de código muerto.                                                                                                       |

En B2 los revisores de seguridad encontraron dos agujeros (datos sensibles en borradores y un
bypass de permisos en `start_onboarding`) **después** de que los constructores pasaran todos
sus checks. Por eso la revisión de seguridad no se saltea ni se baja de esfuerzo.

## 5. Cómo se orquesta un bloque (para el coordinador)

1. Crear la rama `feat/<bloque>` desde `main` actualizado (B4 es la excepción: una rama y un
   PR por tarea, ver su archivo).
2. Correr las tareas en el orden del bloque. Las marcadas "en paralelo" van a la vez, cada una
   con sus archivos exclusivos.
3. Al final: tarea de integración (prueba de punta a punta), revisión de seguridad con dos
   enfoques en paralelo, y verificación del coordinador (todos los checks, `db reset` +
   `test db`).
4. Mergear `main` en la rama, abrir el PR, esperar el CI, mergear.
5. Mirar el deploy de staging (que la migración se aplicó) y hacer el smoke test del bloque en
   staging. El deploy a staging sale de `main` y aplica las migraciones: nunca despliegues a
   staging una rama con migraciones sin mergear.
6. Actualizar `docs/DATA.md` / `docs/AUTH.md` y tachar el bloque en `docs/plan/README.md`.
