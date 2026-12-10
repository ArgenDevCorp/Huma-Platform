# B11. Calidad, deuda técnica y herramientas para agentes

**Objetivo:** que los agentes puedan trabajar sin pisarse ni tocar staging por error, que los
tests detecten solos las regresiones de seguridad, y pagar la deuda que dejaron B2 y B3. No es
un bloque que se hace de una vez: cada tarea es independiente y se intercala entre los demás.

**Rama:** una por tarea, `chore/b11-<tarea>` (son chicas y no se mezclan).

## Cuándo hacer cada tarea

| Tarea                                        | Cuándo                     | Esfuerzo        |
| -------------------------------------------- | -------------------------- | --------------- |
| T1. Stack privado y guardas de los scripts   | **Antes de B9**            | medio           |
| T2. Test de "seguridad de la base"           | **Antes de B9**            | alto (no bajar) |
| T3. pgTAP sin depender de una base vacía     | Antes de B9 o junto con T2 | medio           |
| T4. Una sola lectura de sesión por request   | Antes de abrir a clientes  | alto (auth)     |
| T5. Errores capturados por request           | Antes de B10 (Sentry)      | medio           |
| T6. Nómina: orden, búsqueda y textos         | Cuando quieras             | medio           |
| T7. Limpieza mecánica                        | Cuando quieras             | bajo            |
| T8. Bugs conocidos (re-verificar y corregir) | Cuando quieras             | medio           |
| T9. Títulos de pestaña en el idioma elegido  | Cuando quieras             | bajo            |
| T10. Prueba de humo en el CI con Playwright  | Antes del primer cliente   | medio           |

## T1. Stack privado de Supabase y guardas de los scripts — esfuerzo medio

**Por qué:** hoy cada agente que necesita `db reset` copia `supabase/` a mano y cambia puertos
(brief, sección 2). Además `admin:bootstrap` no tiene la guarda que sí tiene `admin:seed-demo`:
con el `.dev.vars` apuntando a staging, un agente puede crear organizaciones en staging sin
darse cuenta.

**Archivos exclusivos:** `scripts/private-stack.ts` (nuevo), `scripts/bootstrap-org.ts`,
`scripts/seed-guard.ts` (+ test), `scripts/env.ts`, `package.json` (solo scripts nuevos),
`.gitignore` (sumar `.stacks/`), `docs/plan/00-brief-agentes.md` (actualizar la sección 2 al
final).

1. `bun run stack -- <comando> --name <nombre> [--prefix 446]` con los comandos:
   - `start`: copia `supabase/` a `.stacks/<nombre>/supabase` (ignorado por git), cambia
     `project_id` a `huma-<nombre>`, el prefijo de todos los puertos `443xx` e
     `inspector_port` en `config.jsonc`, y corre `supabase start --workdir`;
   - `reset`: vuelve a copiar `migrations/` y `tests/`, después corre `db reset`;
   - `test` y `lint`: `test db` y `db lint --schema public,private`;
   - `env`: imprime las líneas `export SUPABASE_URL=...` (y las dos claves) del stack;
   - `stop`: `supabase stop --no-backup`.
     El prefijo por defecto se deriva del nombre para que dos agentes no choquen. Si el puerto
     está ocupado, falla con un mensaje claro.
2. `admin:bootstrap` usa la misma guarda que `admin:seed-demo` (`seed-guard.ts`): rechaza una
   `SUPABASE_URL` no local sin `--remote`. Los tres scripts `admin:*` imprimen al arrancar a qué
   host apuntan.
3. Tests de la guarda para el bootstrap.
4. Los scripts `admin:*` aceptan `--env-file <ruta>` (en `scripts/env.ts`), para cargar las
   credenciales de staging desde un archivo **fuera del repo** en lugar de `.dev.vars`.
5. Reescribir la sección "Supabase local" del brief para usar `bun run stack`.

**Para vos, cuando T1 esté mergeada (no es tarea de agente):** mové las credenciales de staging
de tu `.dev.vars` a un archivo fuera de la carpeta del repo (por ejemplo, en tu carpeta de
usuario) y usá `--env-file` para los scripts contra staging. Dejá `.dev.vars` solo con valores
locales. No lo renombres a `.dev.vars.staging`: wrangler carga `.dev.vars.<entorno>`
automáticamente con `--env staging`. El `.gitignore` ya ignora `.dev.vars*` (desde el PR de este
plan).

## T2. Test de "seguridad de la base" — esfuerzo alto (no bajar)

**Por qué:** en B2 los revisores encontraron agujeros que los constructores no vieron, y las
llamadas con el id de otra organización estaban probadas en 8 de las 14 funciones de escritura.
Un test genérico que mire el catálogo de Postgres atrapa los errores de patrón en cualquier
bloque futuro.

**Archivo exclusivo:** `supabase/tests/database/00_security_lint.test.sql`.

Debe fallar si:

1. Una tabla de `public` no tiene RLS habilitado **y** forzado.
2. Existe una política de `insert`, `update` o `delete` para `authenticated` o `anon` en
   `public` (con una lista explícita de excepciones, vacía al terminar B9).
3. `authenticated` o `anon` tiene `insert`, `update` o `delete` sobre una tabla de `public`
   (misma lista de excepciones).
4. Una función `security definer` de `public` o `private` no fija `search_path` vacío.
5. `anon` o `public` tiene `execute` sobre una función de `public`, salvo una lista explícita
   (las públicas de preboarding se ejecutan con la clave secreta, no con `anon`; confirmarlo).
6. Una función de `public` con parámetro `p_org` no llama a `private.can_access`,
   `private.has_role` o `private.require_access` (chequeo sobre `prosrc`, con lista de
   excepciones justificadas).
7. Además, una prueba dinámica: para cada RPC de escritura con `p_org`, llamarla como owner de
   otra organización con argumentos mínimos y esperar `42501`. Las que no se puedan llamar de
   forma genérica se listan y se cubren a mano.

Todos los bloques siguientes heredan este test: si agregan una excepción, la justifican en el
PR.

## T3. pgTAP sin depender de una base vacía — esfuerzo medio

**Por qué:** los tests asumen una base vacía (slugs y mails fijos), y por eso los agentes tienen
que hacer `db reset` antes de correrlos, lo que rompe el stack compartido.

**Archivos exclusivos:** `supabase/tests/database/*.test.sql` (salvo el de T2).

Cada archivo crea sus datos con ids y mails únicos (`gen_random_uuid()` en el slug y el mail),
corre dentro de `begin` / `rollback` (verificar que todos terminan en `rollback`), y no cuenta
filas globales sino filas de sus propias organizaciones. Verificación: correr `test db` dos veces
seguidas y después de `admin:seed-demo` sobre el mismo stack, siempre en verde.

## T4. Una sola lectura de sesión por request — esfuerzo alto (auth)

> **Estado 2026-12-10:** pasos 1 y 2 hechos (`sessionByRequest` en `session.ts`, test en
> `session.test.ts`). Paso 3 hecho en local: un solo refresh al recargar `/dashboard` y la sesión
> no se pierde. Queda abierta la causa de dos ráfagas de 4 refresh en el mismo instante (¿requests
> en paralelo o un request que lee de nuevo?) ([`CIERRES-2026-12-10.md`](./CIERRES-2026-12-10.md), sección 2).

**Por qué:** cada carga de `/dashboard` lee la sesión 3 veces (la guarda de la ruta y las dos
llamadas del loader; `getSession()` en `src/server/auth/session.ts`). Con el access token
vencido, las tres refrescan con el mismo refresh token. Supabase tolera reusar el refresh token
durante `refresh_token_reuse_interval` (10 s en `supabase/config.jsonc`), pero cada refresh
devuelve tokens distintos y las cookies se escriben tres veces: el último gana, y una
respuesta lenta puede dejar cookies con un par ya rotado.

**Archivos exclusivos:** `src/server/auth/session.ts`, `src/server/auth/cookies.ts`,
`src/server/auth/*.test.ts`.

1. Memoizar la sesión **por request** (contexto del request de TanStack Start o
   `AsyncLocalStorage`, que Workers soporta con `nodejs_compat`), de modo que un request haga
   como mucho un refresh.
2. Test unitario: tres `getSession()` concurrentes en el mismo request hacen una sola llamada
   de refresh.
3. Prueba manual: en tu stack privado bajar `jwt_expiry` a 60 s, entrar, esperar 2 minutos,
   recargar `/dashboard` y ver en los logs de Auth un solo refresh; navegar varios minutos sin
   que se pierda la sesión.

## T5. Errores capturados por request — esfuerzo medio

**Por qué:** `src/lib/error-capture.ts` guarda el último error en una variable global del
módulo, y `src/server.ts` la consume. Con requests concurrentes en el mismo isolate, el error
de un request puede aparecer en otro (y con datos de otra empresa). Hay que resolverlo antes de
conectar Sentry (B10).

**Archivos exclusivos:** `src/lib/error-capture.ts`, `src/server.ts` (+ test).

Pasar a almacenamiento por request (mismo mecanismo que T4) y agregar un test con dos requests
concurrentes que fallan con errores distintos.

## T6. Nómina: orden, búsqueda y textos — esfuerzo medio

**Archivos exclusivos:** `src/routes/dashboard.payroll.tsx`, el servicio de listado de personas
en `src/server/people/` (solo el orden y la búsqueda), `src/locales/{es,en}/payroll.ts`.

1. Nueve columnas no se pueden ordenar porque el servidor no tiene orden para ellas: modalidad,
   cumpleaños (por mes y día), líder (por nombre), mail laboral, mail personal, tipo de baja,
   motivo, recontratable y etapa (calculada igual que `src/lib/people/model.ts`). Agregar el
   orden en el servidor y en el mapa `serverSort` de la página.
2. El campo de búsqueda dice "Buscar en todos los campos" pero busca solo en nombre, puesto,
   área, país, ciudad, mail laboral y legajo. Clave nueva con el texto verdadero (o ampliar la
   búsqueda si es barato).
3. "Nómina de ejemplo: {count} personas en el total agregado" ya no es de ejemplo: clave nueva.

## T7. Limpieza mecánica — esfuerzo bajo

Cada punto, solo si sigue siendo verdad cuando se haga:

1. `.inputValidator(` → `.validator(` en las 32 server functions: la versión instalada de
   TanStack Start marca `inputValidator` como deprecado.
2. Borrar `getChecklistFn` (`src/lib/people.functions.ts`) si sigue sin usarse.
3. Borrar `src/components/theme-toggle.tsx` (nadie lo importa).
4. Borrar el export `HUMA_INBOX` de `src/components/landing/contact-section.tsx` si B4 todavía
   no lo reemplazó.
5. `docs/AUTH.md` dice que no hay forma de cambiar de organización activa: hay selector desde #9.
   Revisar el resto de la sección "Limitaciones" contra el código.
6. Buscar identificadores en español que quedaron en código (`grep` de palabras como `escala`,
   `si-no`, `desempeno`, `nueva-`) y listarlos; los que son lógica se renombran en el bloque
   dueño (B5 para encuestas), no acá.

## T8. Bugs conocidos — esfuerzo medio

Detectados en la auditoría del 2026-12-04. Algunos pueden haberse arreglado en B2 o B3:
**re-verificar cada uno antes de tocarlo** y reportar cuáles ya no aplican.

1. `src/components/new-hire-wizard.tsx`: "Ir a Onboarding" navega aunque la confirmación falle.
2. Offboarding: el estado local `cancelledExits` quedó muerto; confirmar que el proceso se cierra
   después de la fecha de salida (`completeOffboardingFn`).
3. Legajos: la carpeta `desempeno` de `dashboard.records.tsx` no coincide con `evaluaciones` de
   `src/lib/doc-categories.ts` (documentos invisibles).
4. Calendario (`src/routes/dashboard.calendar.tsx`): el filtro por mes con `startsWith` y la
   vista semanal pierden eventos en los bordes de mes y los de varios días; el link a Google
   Calendar pone como fin el mismo día, pero Google toma el fin como exclusivo (hay que sumar un
   día). Si B8 ya reemplazó el calendario, saltear.
5. CSV sin neutralizar fórmulas en `src/components/chart-card.tsx` y en Analytics (Nómina y
   Legajos ya neutralizan; el de encuestas lo reemplaza B5). Extraer un helper compartido
   `csvCell()` con test y usarlo en todos.
6. Humi dice que tocando un cumpleaños en la grilla del calendario se manda el saludo, pero ese
   click no hace nada (`src/locales/es/humi.ts`): corregir el texto o el comportamiento.

## T9. Títulos de pestaña en el idioma elegido — esfuerzo bajo

Los `head` de las rutas llaman a `translate()` al definir la ruta, así que el título se calcula
en el servidor con el idioma por defecto y no cambia al elegir inglés. Verificar el
comportamiento y corregirlo (por ejemplo, actualizar `document.title` cuando cambia el idioma, o
leer el idioma de una cookie en el SSR si B9 lo movió a `profiles.locale`).

## T10. Prueba de humo en el CI con Playwright — esfuerzo medio

**Por qué:** no hay pruebas de punta a punta y cada bloque se verifica a mano.

1. Agregar `@playwright/test` como dependencia de desarrollo (gratis, open source).
2. Script de datos de prueba solo local: bootstrap de una organización, un owner y un miembro
   con `view` en Nómina, con contraseñas generadas en el momento (nunca en el repo).
3. Pruebas: entrar como owner y abrir cada módulo sin errores en la consola; el miembro ve
   Nómina y no ve Administración; una llamada directa sin permiso da 403; la página pública de
   preboarding con un token inválido muestra la tarjeta de link inválido.
4. Job nuevo en `ci.yml`, primero **no obligatorio**. Pasa a obligatorio después de 10 corridas
   verdes seguidas.

## Fuera de alcance

Refactors grandes de pantallas (`dashboard.admin.tsx`, `dashboard.analytics.tsx` y
`humi.ts` son archivos muy largos, pero se parten cuando el bloque dueño los toca), cambiar de
framework o de librería de UI.
