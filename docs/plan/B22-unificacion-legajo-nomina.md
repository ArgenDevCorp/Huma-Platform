# B22. Unificación de Legajos y Nómina en una pantalla "Personas"

**Objetivo:** reemplazar las dos pantallas que hoy muestran a las mismas personas, "Nómina"
(`/dashboard/payroll`) y "Legajos" (`/dashboard/records`), por **una sola entrada "Personas"**:
una lista con las vistas de Nómina (actuales, próximos ingresos, bajas, historial, todos) y una
**ficha de persona** como página propia, con pestañas que se muestran según el permiso de quien
mira (Resumen, Datos personales, Documentos, Ausencias, Onboarding y, cuando llegue B19,
Historial). Sin perder ninguna función de las dos pantallas (salvo la búsqueda sin acentos de
Legajos, ver "Decisiones tuyas"), sin darle a nadie acceso a datos que hoy no puede leer por el
servidor, y con los links viejos funcionando por redirección. Algunos perfiles **sí** ven en
pantalla campos que hoy solo podían leer por API (tabla "Nuevo en pantalla por perfil"): es una
decisión tuya.

**Depende de:** B2 (personas), B3 (archivos del legajo), B9 (permisos por módulo y perfiles), B13
(ausencias, período de prueba y organigrama, que ya viven en estas pantallas).
**Rama:** `feat/b22-people`. Se puede mergear en dos PRs: **PR 1** (T0 a T4 más la revisión de
seguridad T4R: extracción, servidor y base) y **PR 2** (T5 a T12: pantallas nuevas, menú,
redirecciones y etiquetas de permisos). El PR 1 **no es invisible**: oculta la pestaña
"Personales" del diálogo de edición a `payroll:edit` sin `records:view` (decisión 12), recorta
datos de baja y personales en el servidor y, si entra T4, cambia la RLS. Como llega a `main` y a
staging antes que la T11, lleva su propia revisión de seguridad (T4R) antes de abrirlo (brief,
sección 5).
**Migraciones:** rango asignado `20270109000000` a `20270109099999`. B22 usa **una sola**
(`20270109000000_people_visibility.sql`, tarea T4) y solo si aceptás la decisión 13. Si no, el
bloque queda **sin migraciones**.

Como B13, este bloque arranca con una tarea de **contrato** (T0): el código de estas dos
pantallas lo pueden tocar B14 a B20 antes de que arranque B22, así que la T0 confirma archivos,
nombres y firmas contra el código del momento. Las decisiones, la matriz de visibilidad y el
contrato de pestañas de abajo son los que la T0 tiene que respetar.

## Estado actual (relevado el 2026-12-05 sobre `develop`)

### Las dos pantallas, campo por campo

| Aspecto            | Legajos (`src/routes/dashboard.records.tsx`, 1486 líneas)                                                                                                                                                                                                                                                                             | Nómina (`src/routes/dashboard.payroll.tsx`, 923 líneas)                                                                                                                                                                                                                               |
| ------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Entrada            | Menú "Legajos" (`shell.nav.records`), visible si `records` ≠ `none`                                                                                                                                                                                                                                                                   | Menú "Nómina" (`shell.nav.payroll`), visible si `payroll` ≠ `none`                                                                                                                                                                                                                    |
| Sin permiso        | Tarjeta `shell.noModuleAccess` si `records = none`                                                                                                                                                                                                                                                                                    | Tarjeta `shell.noModuleAccess` si `payroll = none`                                                                                                                                                                                                                                    |
| Fuente de la lista | `usePayrollModel()`: el roster **completo** en el cliente (`listRosterFn`, que precarga el loader de `/dashboard`); filtro, orden y paginado en memoria                                                                                                                                                                               | `usePayrollPage()`: **paginado en el servidor** (`listPayrollPageFn`, `payroll:view`) con búsqueda, filtros y orden sobre `employee_roster`; precarga SSR de la primera página                                                                                                        |
| Pestañas o vistas  | Ninguna: todas las personas (incluye próximos ingresos y bajas)                                                                                                                                                                                                                                                                       | `current`, `upcoming` (sin `stage = onboarding`), `exits`, `history`                                                                                                                                                                                                                  |
| Columnas           | N° legajo, nombre, área, país, puesto, estado                                                                                                                                                                                                                                                                                         | Nombre (link al legajo), puesto, área; país y modalidad (actuales/próximos); ingreso; cumpleaños y líder (actuales/próximos); fecha de baja y antigüedad (bajas/historial); mail laboral (menos bajas); mail personal (bajas/historial); tipo, motivo y recontratable (bajas); estado |
| Búsqueda           | Texto sin acentos sobre N° legajo, nombre, puesto, área, país                                                                                                                                                                                                                                                                         | `search_text` de la vista (nombre, puesto, área, país, ciudad, mail laboral, número), con 300 ms de espera; **distingue acentos** (`ilike` sobre `lower(...)`: "Gomez" no encuentra "Gómez")                                                                                          |
| Filtros            | Área, año de ingreso, país                                                                                                                                                                                                                                                                                                            | Área, puesto; país y modalidad (actuales/próximos) o estado (bajas/historial); tipo y motivo (bajas). Las opciones de cada filtro salen del roster en memoria (`usePayrollModel`), no del servidor                                                                                    |
| Orden              | N° legajo (por defecto), nombre, área, país, puesto (en memoria, `Intl.Collator`)                                                                                                                                                                                                                                                     | Las claves de `serverSort` (servidor; antigüedad y cumpleaños en memoria del servidor). El esquema `payrollQuery` ya acepta `fileNumber`, pero la pantalla no lo ofrece                                                                                                               |
| Paginado           | 25 por página (cliente)                                                                                                                                                                                                                                                                                                               | 10 por página (servidor)                                                                                                                                                                                                                                                              |
| KPIs               | Badge "N legajos"                                                                                                                                                                                                                                                                                                                     | Actuales, bajas, históricos y variación contra hace un mes (`buildPayrollModel`)                                                                                                                                                                                                      |
| CSV                | En el cliente con `toCsv` (`src/lib/csv.ts`): 6 columnas fijas                                                                                                                                                                                                                                                                        | Filas desde el servidor (`exportPayrollFn`, `payroll:view`, hasta 10.000); el archivo se arma en el cliente con las columnas de la pestaña, BOM y un `csvSafe` propio (duplica `neutralizeCsv`)                                                                                       |
| Alta               | `NewHireWizard` + `PendingDrafts` si `records:edit` o `payroll:edit`                                                                                                                                                                                                                                                                  | Lo mismo, con el mismo criterio                                                                                                                                                                                                                                                       |
| Acciones por fila  | Editar y "Cargar archivo" (`records:edit` o `payroll:edit`), Ver (expande el detalle), Descargar ficha (HTML imprimible con datos y lista de documentos)                                                                                                                                                                              | Editar (`records:edit` o `payroll:edit`) y **una** acción de ciclo de vida: iniciar onboarding (`payroll:edit` u `onboarding:edit`), iniciar baja y cancelar baja (`payroll:edit` u `offboarding:edit`), reactivar (`payroll:edit`)                                                   |
| Diálogos           | `EmployeeEditDialog`, `UploadWizard` (3 pasos), "Crear carpeta", vista previa de archivo                                                                                                                                                                                                                                              | `EmployeeEditDialog`, confirmación de ciclo de vida (baja en 2 pasos con fecha, tipo, motivo, mail personal y recontratable; reactivar con "iniciar onboarding" o "pasar a actuales")                                                                                                 |
| Detalle            | Fila expandible (`RecordDetailPanel`): datos de `getEmployeeDetailFn` (nombre, documento, nacionalidad, género, hijos, residencia, ingreso, nacimiento, teléfono, mail personal, idiomas, estudios, contacto de emergencia), gestor documental (10 carpetas estándar + propias), `RecordProbation` (B13 C) y `RecordAbsences` (B13 D) | No tiene: el nombre lleva a `/dashboard/records?person=<id>`                                                                                                                                                                                                                          |
| Link profundo      | `?person=` acepta uuid, número de legajo o nombre (links viejos) y expande esa fila                                                                                                                                                                                                                                                   | Sin parámetros de búsqueda                                                                                                                                                                                                                                                            |

### De dónde salen los datos

| Dato                      | Fuente en la base                                                                                                                     | Server function (guard)                                                                                                                                                                                                           | Query key                                  |
| ------------------------- | ------------------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------ |
| Roster completo           | `employee_roster` (vista `security_invoker`, `20261205000000_people.sql`)                                                             | `listRosterFn` (`"member"`: cualquier miembro; RLS filtra con `private.can_view_people`)                                                                                                                                          | `["people", orgId, "roster"]`              |
| Página de Nómina y export | `employee_roster`                                                                                                                     | `listPayrollPageFn`, `exportPayrollFn` (`payroll:view`)                                                                                                                                                                           | `["people", orgId, "payroll-page", input]` |
| Detalle                   | `employee_roster`, `employee_personal`, `employee_sensitive` (descifrado con el keyring de la empresa), `employment_lifecycle_events` | `getEmployeeDetailFn` (`records:view` o `payroll:view`; sensibles solo con `records:edit`, y cada lectura escribe `employee_sensitive.viewed` en `audit_log`)                                                                     | `["people", orgId, "employee", id]`        |
| Archivos y carpetas       | `employee_files`, `employee_folders`, `stored_files`                                                                                  | `listEmployeeFilesFn` (`records:view`), `uploadEmployeeFileFn` (`records:edit` o `payroll:edit`), `createEmployeeFolderFn` (`records:edit`), `getFileDownloadUrlFn` (miembro; la RPC `authorize_file_download` vuelve a chequear) | raíz `files`                               |
| Ausencias del legajo      | `absences`, `absence_types`, saldos                                                                                                   | `listAbsencesFn`, `getVacationBalancesFn` (`absences:view`; carga `absences`/`records`/`payroll` edit; ajuste de saldo `absences`/`payroll` edit)                                                                                 | `["people", orgId, "absences", ...]`       |
| Período de prueba         | `employees.probation_end_on`                                                                                                          | `src/lib/leader-alerts.functions.ts` (`records` o `payroll` view/edit)                                                                                                                                                            | —                                          |
| Permisos del usuario      | `module_permissions` (owner/admin = todo `edit`)                                                                                      | `getMyAccessFn`                                                                                                                                                                                                                   | `["people", orgId, "access"]`              |

Todas las claves de personas (incluidas las de ausencias, `absenceKeys` en
`src/lib/absences/queries.ts`) cuelgan de `["people", orgId]`: `usePeopleActions` invalida esa
raíz después de cada acción (y React Query **vuelve a pedir** las queries activas, sin importar
`staleTime`) y `src/lib/people/cache-scope.ts` la borra al cambiar de usuario. Los archivos
cuelgan de `["files", orgId]`, también borrada al cambiar de usuario. Defaults del `QueryClient`
(`src/router.tsx`): `staleTime` 30 s y `refetchOnWindowFocus: true`.

### Quién puede leer qué hoy (base, servidor y pantalla)

| Dato o acción                                                                                       | RLS / RPC                                                                                                                                                                                                        | Server function                                                    | Pantalla Legajos       | Pantalla Nómina                                                                                                                 |
| --------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------ | ---------------------- | ------------------------------------------------------------------------------------------------------------------------------- |
| Filas de `employees` (nombre, puesto, área, sede, jefe, modalidad, fechas, **nacimiento y género**) | `can_view_people`: owner/admin con MFA o `view` en cualquiera de `home, payroll, records, onboarding, offboarding, calendar, analytics, surveys, documents, templates, absences` (`20261221100100_absences.sql`) | `listRosterFn` para cualquier miembro                              | Sí                     | Sí                                                                                                                              |
| `employee_personal` (mail personal, teléfono, nacionalidad, hijos, idiomas, estudios)               | `records`, `payroll`, `onboarding` u `offboarding` view                                                                                                                                                          | `getEmployeeDetailFn` con `records` **o `payroll`** view           | Sí (detalle)           | Solo el mail personal (bajas/historial); el diálogo de edición muestra la pestaña "Personales" en solo lectura a `payroll:edit` |
| `employee_sensitive` (documento, CUIL, CUIT, banco, CBU, alias, contactos de emergencia)            | `records:edit`                                                                                                                                                                                                   | `getEmployeeDetailFn`, descifra y audita                           | Sí, con `records:edit` | No                                                                                                                              |
| `exit_details` (tipo, motivo, recontratable)                                                        | `payroll`, `offboarding`, `analytics` **o `records`** view                                                                                                                                                       | En el roster para todos los que pasan la RLS                       | No se muestra          | Sí (bajas)                                                                                                                      |
| `employment_lifecycle_events`                                                                       | `records` o `payroll` view. **Ojo:** `start_offboarding` guarda `exitType` en `changes.to` del evento `offboarding_started` (`20261205000000_people.sql`)                                                        | `getEmployeeDetailFn` los devuelve (hasta `EVENTS_LIMIT`)          | **No se muestran**     | No                                                                                                                              |
| Archivos del legajo                                                                                 | `records:view`                                                                                                                                                                                                   | `records:view` (listar); subir con `records:edit` o `payroll:edit` | Sí                     | No                                                                                                                              |
| Acciones de ciclo de vida                                                                           | RPCs de B2 (ver tabla de B2-DESIGN 2.2)                                                                                                                                                                          | Mismos guards que las RPCs                                         | No                     | Sí                                                                                                                              |

Notas sobre la tabla:

- El loader de `/dashboard` precarga `listRosterFn` para **cualquier miembro**, así que lo que la
  RLS deja ver del roster (incluidos `personal_email` y los datos de baja) viaja en el estado SSR
  deshidratado de **todas** las páginas del dashboard, no solo "por API".
- La RLS de `employee_personal` admite también `onboarding:view` y `offboarding:view`; esos
  perfiles leen por API los datos personales de toda la empresa (no es nuevo, B22 no lo cambia).
- Owner y admin reciben `edit` en todo en el servidor (`requireModule`), pero la RLS les exige MFA
  si la empresa la tiene en vigor (`private.mfa_satisfied`): el servidor nunca muestra más que la
  base.

### Links y lugares que apuntan a las dos pantallas

| Lugar                   | Archivo                                                                                                                | Destino hoy                                                                                                                                                                              |
| ----------------------- | ---------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Menú lateral            | `src/components/dashboard-shell.tsx` (`NAV_DEFAULT`, `isNavVisible`)                                                   | `payroll` y `records` como ítems separados                                                                                                                                               |
| Orden del menú guardado | `src/components/settings/account-section.tsx` (`DEFAULT_ORDER`, `MENU_LABEL_KEYS`) y `localStorage["huma-menu-order"]` | ids `payroll` y `records`                                                                                                                                                                |
| Organigrama             | `src/routes/dashboard.org-chart.tsx` (`open`, `canOpen = canFollowLink(access, "/dashboard/records")`)                 | `/dashboard/records?person=<id>`                                                                                                                                                         |
| Alta terminada          | `src/components/new-hire-wizard.tsx` (acción del toast `newHire.toasts.viewRecord`)                                    | `/dashboard/records?person=<id>`                                                                                                                                                         |
| Nombre en Nómina        | `src/routes/dashboard.payroll.tsx`                                                                                     | `/dashboard/records?person=<id>`                                                                                                                                                         |
| Noticias de Inicio      | `src/lib/weekly-news.ts` (`NewsLink`)                                                                                  | El tipo admite `/dashboard/records` pero ningún ítem lo usa hoy                                                                                                                          |
| Humi                    | `src/lib/humi.ts` (guías `payroll` y `records`, `smallTalk.goToPayroll`)                                               | Las dos rutas                                                                                                                                                                            |
| Visibilidad de links    | `src/lib/module-links.ts` (`PATH_MODULES`, `moduleForPath`, `canFollowLink`)                                           | `org-chart` ya usa la regla "payroll o records"                                                                                                                                          |
| Administración          | `src/routes/dashboard.admin.tsx` (`MODULE_LABEL_KEYS`), `src/locales/*/admin.ts`                                       | Etiquetas "Nómina" y "Legajos"                                                                                                                                                           |
| Mails                   | `src/server/email/render.ts`, `src/server/email/worker.ts`                                                             | **Ningún mail** linkea a estas pantallas (solo `/dashboard`, `/dashboard/onboarding` y páginas públicas con token). Tampoco hay links en `supabase/`, `scripts/` ni plantillas sembradas |

### i18n y tests

- Namespaces: `records` (210 líneas), `payroll` (144), `people` (errores, cargando y vacío),
  `employeeEdit`, `files`, `newHire`, `shell`, `settings`, `admin`, `humi`. Los catálogos se
  descubren solos (`src/locales/index.ts`) y `src/locales/catalogs.test.ts` exige paridad es/en y
  que toda clave literal usada exista. Las claves solo se agregan.
- Tests que tocan estas pantallas: `src/lib/module-links.test.ts`, `src/lib/humi.test.ts`
  (`taskReply("payroll", ...)`, intent `records/folder`), `src/lib/people/model.test.ts`,
  `src/lib/people/edit-form.test.ts`, `src/server/people/sort.test.ts`,
  `src/server/auth/redirect.test.ts` (usa `/dashboard/payroll` solo como texto) y pgTAP
  `07_people_rls.test.sql`, `08_people_rpcs.test.sql`, `12_files_rls.test.sql`. No hay tests de
  las rutas en sí.

### Hallazgos

1. **Misma fuente, dos caminos de lectura.** Las dos pantallas leen `employee_roster`; Legajos con
   el roster entero en memoria y Nómina paginado en el servidor. Duplican el alta, los borradores,
   la edición, el CSV (dos implementaciones) y las etiquetas de estado (`records.lifecycle.*` y
   `payroll.lifecycle.*`).
2. **"Nómina" no tiene sueldos.** En HUMA, `payroll` es la lista de personas con su ciclo de vida
   (altas, bajas, reactivaciones). No existe ninguna columna de sueldo ni compensación en la base;
   los recibos son archivos del legajo (`employee_files.category = 'payslips'`), visibles solo con
   `records:view`. Hoy un **analista de liquidación** con `payroll` y sin `records` no ve los
   recibos (lo retoma B15).
3. **La separación de permisos es de pantalla, no de datos.** Con la API, quien tiene solo
   `records:view` lee tipo y motivo de baja (RLS de `exit_details`) y quien tiene solo
   `payroll:view`, por ejemplo el **perfil "Líder"** de B9 (`home`, `calendar` y `payroll` en
   `view`, `src/lib/admin/permission-presets.ts`), lee teléfono, nacionalidad e hijos de toda la
   empresa (`getEmployeeDetailFn` y RLS de `employee_personal`). Además, quien tiene solo
   `records:view` lee el **tipo** de baja en los eventos de ciclo de vida (`offboarding_started`
   guarda `exitType` en `changes`), que `getEmployeeDetailFn` devuelve. Unificar sin cuidado
   **ensancharía** lo que cada uno ve en pantalla.
4. **Los sensibles se descifran al abrir.** Cada vez que alguien con `records:edit` expande una
   fila, `getEmployeeDetail` descifra y escribe `employee_sensitive.viewed`. Con los defaults del
   router (`refetchOnWindowFocus: true`, `staleTime` 30 s), una fila abierta o el diálogo de
   edición abierto **vuelven a descifrar y auditar** cada vez que la ventana recupera el foco
   pasados 30 s. En una ficha con pestañas eso pasaría en cada visita aunque nadie mire los
   sensibles.
5. **El historial ya se lee y no se muestra.** `getEmployeeDetail` trae los eventos de ciclo de
   vida y ninguna pantalla los usa (solo el fixture de `edit-form.test.ts`): B19 trae los suyos con
   su propia server function y espera que B22 los saque del detalle (plan de B19, T4).
6. **`payroll:edit` puede subir archivos al legajo pero no verlos.** Sube desde el alta
   (`NewHireWizard` llama a `uploadEmployeeFileFn` con los adjuntos del ingreso), por eso el guard
   acepta `payroll:edit`; pero sin `records:view` no puede listar ni descargar lo que subió, y la
   acción "Cargar archivo" de Legajos no la ve (esa pantalla exige `records` ≠ `none`).
7. **El líder ve a toda la empresa.** No hay vínculo usuario–empleado en `memberships`, así que
   no se puede limitar al equipo (queda fuera de B22).
8. **Búsqueda por documento sin pantalla.** `findEmployeesByDocumentFn`
   (`src/lib/people-document.functions.ts`, B10, `records:edit`, auditada) existe y ninguna
   pantalla la usa. B22 no la suma (fuera de alcance), pero la lista nueva es el lugar natural.

## Qué necesita cada perfil

| Perfil                    | Permisos típicos (presets de B9)                                                                                       | Qué hace                                    | Qué ve en "Personas" (con las decisiones de abajo)                                                                             |
| ------------------------- | ---------------------------------------------------------------------------------------------------------------------- | ------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------ |
| Dueño o admin             | owner/admin (todo `edit`, con MFA)                                                                                     | Todo                                        | Todo; sensibles a pedido                                                                                                       |
| RRHH                      | Preset "RRHH": `edit` en onboarding, payroll, records, documents, offboarding, calendar y absences; `view` en el resto | Altas, bajas, legajo, documentos, ausencias | Todo; sensibles a pedido                                                                                                       |
| Analista de liquidación   | Personalizado; lo típico es `payroll:edit`, con o sin `records:view`                                                   | Exportar, revisar altas y bajas, recibos    | Lista, KPIs, CSV, datos de baja y acciones de ciclo de vida; Documentos solo si tiene `records:view`; recibos con firma en B15 |
| Líder                     | Preset "Líder": `home`, `calendar` y `payroll` en `view`                                                               | Consultar a la gente                        | Lista de toda la empresa y la pestaña Resumen, sin datos personales ni documentos                                              |
| Solo lectura              | Preset "Solo lectura": `view` en todo                                                                                  | Consultar                                   | Todas las pestañas en lectura, sin sensibles (no tiene `records:edit`) y sin botones de acción                                 |
| Administrativo de legajos | Personalizado: `records:view` o `records:edit` sin `payroll`                                                           | Cargar y ordenar documentación              | Lista (todas las vistas), Datos personales y Documentos; sin tipo ni motivo de baja                                            |

### Nuevo en pantalla por perfil (con la opción A y las decisiones de abajo)

Todo lo de esta tabla ya es legible hoy por el servidor o por la RLS para ese perfil; lo que cambia
es que pasa a verse en pantalla (o deja de verse). Aprobarlo es una decisión tuya.

| Perfil                                              | Pasa a ver en pantalla                                                                                                                                                                                                                                                                      | Deja de ver                                                                  |
| --------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------- |
| Administrativo de legajos (`records` sin `payroll`) | Líder, mail laboral, modalidad, fecha de baja y antigüedad (columnas básicas) y las vistas de Nómina; en Resumen, tipo de contrato, jornada, ciudad y etapa (el detalle de Legajos, `RecordDetailFields`, no los muestra). Si rechazás la decisión 13, también tipo, motivo y recontratable | Nada                                                                         |
| Líder (`payroll:view`)                              | N° de legajo; en Resumen: tipo de contrato, jornada, ciudad y período de prueba (`RecordProbation` ya admite `payroll:view`)                                                                                                                                                                | Nada (no veía datos personales en pantalla)                                  |
| `payroll:edit` sin `records`                        | Resumen y período de prueba                                                                                                                                                                                                                                                                 | La pestaña "Personales" en solo lectura del diálogo de edición (decisión 12) |
| Solo lectura, RRHH, owner/admin                     | N° de legajo y vista `all` en la lista unificada                                                                                                                                                                                                                                            | Nada                                                                         |

## Opciones

### A. Una sola pantalla "Personas": lista + ficha con pestañas por permiso

Ruta `/dashboard/people` (lista) y `/dashboard/people/$employeeId` (ficha), con pestañas
Resumen, Datos personales, Documentos, Ausencias, Onboarding e Historial (B19), cada una con su
permiso. Las rutas viejas redirigen.

- **A favor:** una sola entrada en el menú y un solo lugar para buscar a alguien, que es lo que
  hacen los HRIS conocidos (directorio + perfil con pestañas y permisos por pestaña, como
  BambooHR). Una ficha con URL propia se comparte, se abre en otra pestaña y funciona con "atrás".
  Deja lugar para lo que viene: historial (B19), ausencias con aprobación (B14), recibos (B15),
  generar documentos (B16), onboarding (B20). Elimina la duplicación del hallazgo 1.
- **En contra:** es el cambio más grande (dos rutas nuevas, menú, links, Humi). Cambian URLs y
  hábitos. Los bloques B14 a B20 que toquen las pantallas viejas en paralelo generan conflictos si
  no se ordena.
- **Riesgo de migración:** sin migración de datos en la base (solo el orden del menú guardado en
  `localStorage`, decisión 23). El riesgo es de UX y de permisos: que una pestaña o columna nueva
  le muestre a alguien algo que hoy no ve (lo aceptado está en "Nuevo en pantalla por perfil"). Se
  controla con la matriz de la decisión 11, aplicada **en el servidor** (no solo ocultando en
  pantalla) y probada con pgTAP y vitest.
- **Permisos:** se mantienen los dos módulos. Cada pestaña, columna y acción tiene su regla.

### B. Dos pantallas que comparten la lista y un panel de detalle

Se mantienen "Nómina" y "Legajos" en el menú, pero las dos usan el mismo componente de lista y el
mismo panel lateral (drawer) de detalle.

- **A favor:** el cambio más chico; no cambian URLs ni menú; menos riesgo de UX.
- **En contra:** sigue habiendo dos entradas con la misma gente, que es justamente lo que confunde.
  El panel lateral queda chico para documentos, ausencias e historial. Los permisos siguen siendo
  "de pantalla" y cada pantalla tiene que repetir la matriz.
- **Riesgo de migración:** bajo.
- **Permisos:** igual que hoy.

### C. Lista única en la ruta de Nómina con detalle en panel lateral

`/dashboard/payroll` pasa a ser "Personas" con un drawer de detalle con pestañas;
`/dashboard/records` redirige.

- **A favor:** una sola entrada sin rutas nuevas para la lista.
- **En contra:** la URL `payroll` queda con un nombre que no dice lo que es; el detalle en drawer no
  tiene URL propia (o la tiene como parámetro) y queda chico para B19, B14 y B15; mezcla el módulo
  de permiso `payroll` con la pantalla de todos.
- **Riesgo de migración:** medio, parecido a A sin sus ventajas.

### Comparación

| Criterio                              | A                                                                         | B             | C             |
| ------------------------------------- | ------------------------------------------------------------------------- | ------------- | ------------- |
| Termina con la duplicación del menú   | Sí                                                                        | No            | Sí            |
| Espacio para B14, B15, B16, B19 y B20 | Bueno (página)                                                            | Malo (drawer) | Malo (drawer) |
| Ficha compartible por URL             | Sí                                                                        | Parcial       | Parcial       |
| Riesgo de mostrar de más              | Medio, controlado por la matriz en el servidor                            | Bajo          | Medio         |
| Esfuerzo                              | Alto (T0 a T12 más T4R)                                                   | Bajo (4)      | Medio (7)     |
| Reversible                            | Sí: las redirecciones son temporales y las rutas viejas quedan como stubs | Sí            | Sí            |

### Recomendación: A, construida por fases

La opción B no compite con A: es su **primer paso**. Las tareas T1 y T2 extraen los componentes
compartidos sin cambiar nada visible (eso es B), T3 y T4 cierran la visibilidad en el servidor y
la base, y recién después T5 a T7 arman la pantalla nueva y cambian el menú. Si en el medio hay que
frenar, lo hecho igual sirve.

## Decisiones (vinculantes para el contrato)

### A. Pantalla y rutas

1. **Una sola entrada de menú "Personas"** (`/dashboard/people`, clave `shell.nav.people`, ícono
   `Users`) reemplaza "Nómina" y "Legajos". Visible con `payroll:view` **o** `records:view`
   (misma regla que el organigrama, por `PATH_MODULES` en `src/lib/module-links.ts`).
2. **Ficha como página propia** `/dashboard/people/$employeeId`, con la pestaña en la URL
   (`?tab=<id>`). Una pestaña que no existe o que el usuario no puede ver cae en `summary`. No se
   usa drawer.
3. **Pestañas de la v1** (permisos en la decisión 11): `summary` (Resumen: datos laborales,
   estado, período de prueba, datos de baja y acciones de ciclo de vida), `personal` (Datos
   personales, con los sensibles a pedido), `documents` (Documentos y ficha descargable),
   `absences` (Ausencias: envuelve `RecordAbsences`) y `onboarding` (Onboarding/Offboarding:
   etapa, avance del checklist y links a esas pantallas). `history` queda **reservada para B19**.
4. **Vistas de la lista:** `current` (por defecto), `upcoming`, `exits`, `history` (las de Nómina,
   con las mismas reglas de `payrollFilter` en `src/server/people/service.ts`) y una nueva `all`
   (todas las personas, lo que mostraba Legajos). N° de legajo visible en todas. Columnas, filtros
   y orden por defecto de cada vista (los de Nómina de hoy más el N° de legajo; `*` = solo con
   `exitDetails`, decisión 13):

   | Vista      | Columnas                                                                                                                      | Filtros                                                | Orden por defecto |
   | ---------- | ----------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------ | ----------------- |
   | `current`  | N° legajo, nombre, puesto, área, país, modalidad, ingreso, cumpleaños, líder, mail laboral, estado                            | área, puesto, país, modalidad, año de ingreso          | nombre ↑          |
   | `upcoming` | ídem `current`                                                                                                                | ídem `current`                                         | nombre ↑          |
   | `exits`    | N° legajo, nombre, puesto, área, ingreso, fecha de baja, antigüedad, mail personal, tipo\*, motivo\*, recontratable\*, estado | área, puesto, estado, año de ingreso, tipo\*, motivo\* | nombre ↑          |
   | `history`  | N° legajo, nombre, puesto, área, ingreso, fecha de baja, antigüedad, mail laboral, mail personal, estado                      | área, puesto, estado, año de ingreso                   | nombre ↑          |
   | `all`      | N° legajo, nombre, puesto, área, país, ingreso, estado                                                                        | área, puesto, país, estado, año de ingreso             | N° legajo ↑       |

   > **2026-12-11:** `history` se fusionó en `all` (que tomó sus columnas más el país); ver
   > [Personas](../modules/personas.md#tanda-de-notas-personas-landing-2026-12-11).

   Las opciones de cada filtro salen del roster que ya está en memoria (`usePayrollModel`, como
   hoy en Nómina; el año de ingreso, de `hireDate`). Al cambiar de vista se limpian los filtros que
   no aplican y la página vuelve a 1.

5. **Lectura paginada en el servidor** (patrón de Nómina), 25 por página. Búsqueda, vista,
   filtros, orden y página viven en la URL (search params validados), así el link y el "atrás"
   conservan el estado. Filtros: área, puesto, país, modalidad, año de ingreso (nuevo en el
   servidor: rango sobre `hire_date`), estado (vistas `exits`, `history` y `all`), tipo y motivo
   de baja (vista `exits`, solo con permiso, decisión 13); el detalle por vista está en la tabla
   de la decisión 4. Orden: las claves de `sort.key` del esquema actual (`payrollQuery` en
   `src/lib/people/schemas.ts`, que **ya** incluye `fileNumber`; Nómina no lo exponía).
6. **Acciones por fila en un menú "⋯"**: Ver ficha, Editar, Cargar archivo, Descargar ficha y la
   acción de ciclo de vida que corresponda. El nombre abre la ficha. El alta (`NewHireWizard`) y
   los borradores (`PendingDrafts`) aparecen una sola vez arriba de la lista.
7. **KPIs** de Nómina (actuales, bajas, históricos, variación) arriba de la lista para todos los
   que entran (salen del roster que ya leen).
8. **Nombre:** "Personas" en español, "People" en inglés (decisión tuya; ver tabla al final).

### B. Permisos y visibilidad

9. **No se fusionan los módulos `payroll` y `records`.** Siguen siendo dos permisos con sus nombres
   de base (el enum `app_module` no cambia). Fusionarlos obligaría a darle documentos y datos
   personales a los líderes (que tienen `payroll:view`) o a sacarles la lista, y tocaría el enum,
   `module_permissions`, los presets, la matriz de B9 y todas las políticas.
10. **Etiquetas nuevas en Administración** (claves nuevas, las viejas no se borran):
    `payroll` → "Personas: lista y ciclo de vida"; `records` → "Personas: legajo y documentos",
    con un texto de ayuda que dice qué habilita cada uno.
11. **Matriz de visibilidad** (la aplica el servidor; la pantalla solo la refleja):

    | Elemento                                                                                                                                                            | Requiere                                                                                                        |
    | ------------------------------------------------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------- |
    | Entrar a "Personas" (lista y ficha), KPIs, CSV                                                                                                                      | `payroll:view` o `records:view`                                                                                 |
    | Columnas básicas: N° legajo, nombre, puesto, área, país/sede, modalidad, ingreso, cumpleaños, líder, mail laboral, estado, fecha de baja, antigüedad                | ídem                                                                                                            |
    | Mail personal (columna en bajas e historial)                                                                                                                        | ídem (como hoy en Nómina)                                                                                       |
    | Tipo de baja, motivo, recontratable (columnas, filtros, orden, Resumen, CSV)                                                                                        | `payroll:view`, `offboarding:view` o `analytics:view`                                                           |
    | Pestaña `summary`                                                                                                                                                   | entrada                                                                                                         |
    | Pestaña `personal` (datos de `employee_personal`; muestra también el género, que vive en `employees` y el diálogo de edición sigue mostrando en la sección laboral) | `records:view`                                                                                                  |
    | Sensibles (documento, CUIL, CUIT, banco, CBU, alias, contactos de emergencia)                                                                                       | `records:edit`, a pedido y auditado (decisión 14)                                                               |
    | Pestaña `documents`, descargar archivo, descargar ficha                                                                                                             | `records:view`                                                                                                  |
    | Cargar archivo                                                                                                                                                      | `records:view` y (`records:edit` o `payroll:edit`); el servidor sigue aceptando `records:edit` o `payroll:edit` |
    | Crear carpeta                                                                                                                                                       | `records:edit`                                                                                                  |
    | Pestaña `absences`                                                                                                                                                  | `absences:view` (cargar: `absences`, `records` o `payroll` edit; comprobante: `records:view`, como B13)         |
    | Pestaña `onboarding`                                                                                                                                                | `onboarding:view` u `offboarding:view`                                                                          |
    | Pestaña `history` (B19)                                                                                                                                             | `records:view` o `payroll:view` (la RLS de `employment_lifecycle_events`)                                       |
    | Alta y borradores                                                                                                                                                   | `records:edit` o `payroll:edit`; sensibles en el alta: `records:edit`                                           |
    | Editar datos laborales                                                                                                                                              | `records:edit` o `payroll:edit`                                                                                 |
    | Editar personales y sensibles                                                                                                                                       | `records:edit`                                                                                                  |
    | Iniciar onboarding                                                                                                                                                  | `payroll:edit` u `onboarding:edit`                                                                              |
    | Iniciar baja, cancelar baja                                                                                                                                         | `payroll:edit` u `offboarding:edit`                                                                             |
    | Reactivar                                                                                                                                                           | `payroll:edit`                                                                                                  |
    | Período de prueba                                                                                                                                                   | ver: `records` o `payroll` view; editar: `records` o `payroll` edit                                             |

    Contenido de `summary` (para que la T5 no invente): N° legajo, puesto, área, sede (país y
    ciudad), líder, modalidad, tipo de contrato, jornada, ingreso, cumpleaños, mail laboral,
    etapa y estado, período de prueba, fecha de baja; mail personal solo si la persona tiene baja
    (como la columna de Nómina); tipo, motivo y recontratable solo con `exitDetails`. El género va
    en `personal`. En `absences`, el ajuste de saldo exige `absences` o `payroll` edit
    (`addBalanceAdjustmentFn`, B13). Las ausencias pueden revelar datos de salud (licencia por
    enfermedad), que la Ley 25.326 trata como datos sensibles (art. 2): B22 no cambia el guard de
    B13 (`absences:view`).

12. **Datos personales solo con `records:view`**, en pantalla **y** en el servidor:
    `getEmployeeOverviewFn` y `getEmployeeDetailFn` devuelven `personal = null` sin
    `records:view`. El mail personal sigue llegando por el roster (lo usan la columna de bajas y el
    diálogo de baja). En `EmployeeEditDialog`, la pestaña "Personales" se muestra solo con
    `records:view` (hoy se ve en solo lectura con `payroll:edit`). **Riesgo residual:** la RLS de
    `employee_personal` sigue admitiendo `payroll:view` porque la vista `employee_roster` la usa
    para el mail personal; con su propio token, un usuario con solo `payroll:view` (y también con
    `onboarding:view` u `offboarding:view`) todavía puede leer esas filas por la API de Supabase.
    Cerrarlo es una decisión tuya (tabla al final).
13. **Datos de baja fuera de Legajos:** tipo, motivo y recontratable solo con `payroll:view`,
    `offboarding:view` o `analytics:view`: en pantalla, en las server functions (incluido
    `listRosterFn`) y **en la base** (T4 saca `records:view` de la política `exit_details_select`).
    Filtrar u ordenar por esos campos sin permiso responde 403 (si no, se podrían inferir).
    `getEmployeeDetail` deja de devolver `events` (decisión 17 bis), así que el `exitType` del
    evento `offboarding_started` tampoco sale por el servidor. **Riesgo residual:** por la API de
    Supabase, `records:view` sigue leyendo ese `exitType` en `employment_lifecycle_events.changes`
    (no el motivo). Cerrarlo en la base escondería eventos a la línea de tiempo de B19, que los
    filtra por fuente; queda como decisión tuya.
    **Un solo interruptor:** si rechazás esta decisión, `peopleVisibility().exitDetails` pasa a
    ser `payroll`, `offboarding`, `analytics` **o `records`** view (lo mismo que la RLS de hoy), T4
    no se hace, no hay 403 por filtros u orden de baja para `records:view`, y en T3 se caen los
    tests de esos casos (quedan los de `absences:view` solo y de redacción para quien no tiene
    ninguno de esos módulos). Quien tiene solo Legajos pasa a ver tipo y motivo en pantalla.
14. **Sensibles a pedido:** abrir la ficha nunca descifra. En la pestaña `personal`, quien tiene
    `records:edit` (`overview.canEditSensitive`) ve "Mostrar datos sensibles". Reglas:
    - El hook `useEmployeeSensitiveReveal(id, revealed)` usa **su propia clave**
      `peopleKeys.employeeSensitive(orgId, id)` = `["people", orgId, "employee-sensitive", id]`
      (no la de `employeeQueryOptions`, que comparte el diálogo de edición) y llama a
      `getEmployeeDetailFn`, que descifra y escribe `employee_sensitive.viewed`. Opciones:
      `enabled: revealed`, `staleTime: Infinity`, `gcTime: 0`, `refetchOnWindowFocus: false`,
      `refetchOnReconnect: false`, `retry: false`.
    - La pestaña muestra los sensibles **solo** si el estado local `revealed` es `true` y llegó la
      respuesta; que haya datos en la caché no alcanza.
    - "Ocultar" o salir de la ficha pone `revealed = false` y hace `removeQueries` de esa clave.
    - `usePeopleActions` invalida la raíz `people` después de cada acción: si los sensibles están
      a la vista, se vuelven a pedir y eso descifra y audita **una vez más**. Es correcto (es una
      lectura nueva del servidor); el criterio es "un registro de auditoría por cada descifrado del
      servidor, ninguno por volver a la ventana".
    - Estados: con `sensitiveUnavailable` se muestra `people.errors.encryption_unavailable` y el
      resto de la pestaña sigue; con `sensitiveErrors`, esos campos vacíos y un aviso; error de red,
      mensaje con "Reintentar" (que vuelve a auditar si descifra).
    - La edición sigue en `EmployeeEditDialog`, que ya pide el detalle solo cuando está abierto
      (`useEmployeeDetail(open ? employeeId : null)`): la cabecera lo monta así, nunca abierto de
      entrada. T3 le pone `refetchOnWindowFocus: false` a `useEmployeeDetail`, para que volver a la
      ventana con el diálogo abierto no descifre ni audite de nuevo (hallazgo 4).
    - Los únicos que llaman hoy a `getEmployeeDetailFn` son `dashboard.records.tsx` y
      `EmployeeEditDialog`.
15. **Mismos guards que hoy** para alta, edición, archivos y ciclo de vida: B22 no cambia ninguna
    RPC.
16. **Persona inexistente o de otra empresa:** la ficha muestra "No encontramos a esa persona"
    (`people.errors.not_found`), igual para los dos casos. Sin `payroll:view` ni `records:view`:
    tarjeta "sin acceso" y el loader no pide datos.

### C. Servidor y datos

17. **Server functions nuevas** en `src/lib/people.functions.ts`, todas con guard
    `["payroll", "records"]` en `view`: `listPeoplePageFn`, `exportPeopleFn` y
    `getEmployeeOverviewFn`. `listPayrollPageFn` y `exportPayrollFn` se borran en T9.
    17 bis. **Ficha siempre dentro de la empresa activa y sin eventos:** `getEmployeeOverview`
    filtra `.eq("organization_id", ctx.orgId)` además de la RLS, como `getEmployeeDetail` (un
    usuario que es miembro de dos empresas no puede abrir, con la empresa A activa, una persona de
    la empresa B, donde la RLS sí lo dejaría y los permisos calculados serían los de A).
    `getEmployeeDetail` deja de leer `employment_lifecycle_events` y `EmployeeDetail` pierde
    `events` (nadie los usa; B19 trae los suyos y lo espera así).
18. **Claves de query bajo `["people", orgId, ...]`**: `peoplePage` y `employeeOverview`. Así la
    invalidación de `usePeopleActions` y el borrado por cambio de usuario siguen andando.
19. **SSR:** el loader de la lista precarga la primera página de la vista pedida; el de la ficha
    precarga `employeeOverview`. Documentos, ausencias y onboarding se piden al abrir su pestaña.
20. **CSV único:** `exportPeopleFn` devuelve filas ya recortadas por la matriz; el cliente arma el
    archivo con `toCsv` de `src/lib/csv.ts` más BOM, con las columnas visibles de la vista. Nombre
    `huma-personas-<vista>.csv` / `huma-people-<view>.csv` (clave de i18n). Desaparece `csvSafe`.
    Si aceptás la auditoría del CSV ("Decisiones tuyas", por defecto sí), `exportPeopleFn` escribe
    `people.exported` en `audit_log` con `writeAudit` (metadata: vista, filtros sin texto libre y
    cantidad de filas; sin nombres ni mails), igual que `employee_sensitive.viewed`.

### D. Navegación y compatibilidad

21. **Las rutas viejas quedan como redirecciones** (archivos stub sin pantalla), temporales (no 301,
    para poder volver atrás sin caché del navegador):
    - `/dashboard/payroll` → `/dashboard/people?view=current`.
    - `/dashboard/records` → `/dashboard/people?view=all`.
    - `/dashboard/records?person=<uuid>` → `/dashboard/people/<uuid>`. El uuid **no** se valida
      contra el roster: si no existe o es de otra empresa, la ficha muestra "No encontramos a esa
      persona" (decisión 16).
    - `?person=LG-0007` o un nombre exacto (links viejos) → se resuelve contra el roster (el que
      la RLS deja ver a ese usuario; el stub lo pide con `ensureQueryData(rosterQueryOptions)`,
      que se deduplica con el loader de `/dashboard`) y va a la ficha; si no se encuentra o el
      nombre coincide con **más de una** persona → `/dashboard/people?view=all&q=<valor>`
      (recortado a 100 caracteres). El valor nunca se usa para armar una ruta.
    - El status de la redirección del servidor es el de `redirect()` de TanStack: **307** por
      defecto (temporal, lo que pide esta decisión); ver la nota de "Rutas y parámetros".
22. **Todos los links internos** pasan a las rutas nuevas: organigrama, toast del alta y Humi. El
    organigrama usa `canFollowLink(access, "/dashboard/people")`. La variante
    `{ to: "/dashboard/records"; search: { person } }` de `NewsLink` (`src/lib/weekly-news.ts`) no
    la usa ningún ítem y no se puede reapuntar sin más (la ficha lleva `params` y
    `dashboard.index.tsx` solo pasa `search`): se **borra** del tipo.
23. **Orden del menú guardado:** al leer `huma-menu-order`, `payroll` y `records` se convierten en
    `people` en la posición del primero que aparezca y el segundo se descarta (función pura
    testeada). Si el usuario había ocultado uno de los dos, `people` queda visible; si había
    ocultado los dos, `people` queda oculto (respeta su elección). Si ya hay un `people`, se
    descartan `payroll` y `records` sin moverlo. La migración se aplica en **los dos** lugares que
    leen la clave: `dashboard-shell.tsx` y `account-section.tsx` (si no, la pantalla de Ajustes
    vuelve a guardar los ids viejos). El tipo `MenuItem` pasa a exportarse desde
    `src/lib/menu-order.ts`.
24. **Humi:** las guías `payroll` y `records` (ids sin cambio, por los tests) apuntan a
    `/dashboard/people`, con textos nuevos que hablan de "Personas" (claves nuevas).
25. **i18n:** namespaces nuevos `peopleList` (lista) y `personPage` (ficha). Donde el texto no
    cambia se reusan las claves de `records.*` (carpetas, subida, ficha) y `payroll.*` (diálogos de
    ciclo de vida, etiquetas de valores). Ninguna clave se borra.

### E. Contrato de pestañas (para B14 a B20)

26. **Registro de pestañas** en `src/lib/person/tabs.ts`:
    `PERSON_TABS: { id: PersonTabId; labelKey: string; order: number; visible: (access: ModuleAccess) => boolean }[]`.
    Cada pestaña tiene su componente en `src/components/person/tabs/<id>-tab.tsx`, que solo
    envuelve el componente del dominio (por ejemplo `src/components/absences/record-absences.tsx`
    sigue siendo de ausencias). Un bloque que suma una pestaña agrega una entrada al registro y un
    archivo; dos bloques no editan `tabs.ts` en paralelo (lo serializa el coordinador).
27. **Ids reservados:** `summary`, `personal`, `documents`, `absences`, `onboarding`, `history`
    (B19), `compensation` (B19 parte B, visible con `payroll:edit`, después de `history`, según el
    plan de B19) y `payslips` (B15: visible con `payslips:view`, no con `documents:view` ni
    `payroll:view`; el componente es la T10 de B15 y la entrada en `tabs.ts` la suma B22 o una
    tarea chica después de B22). Las acciones de cabecera de la ficha viven en
    `src/components/person/person-actions.tsx` (ahí B16 suma "Generar documento" y B14 la
    invitación al portal).

### F. Estados vacíos, errores y móvil

28. **Estados:** la lista tiene vacío por vista (`peopleList.empty.<vista>`, distinto de "sin
    resultados para estos filtros", que ofrece "Limpiar filtros"), carga con `aria-busy` y error
    con `people.errors.<código>` y "Reintentar". La ficha: `not_found` (decisión 16), "sin acceso"
    (sin `payroll` ni `records`) y error de red con "Reintentar"; un error dentro de una pestaña
    (archivos, ausencias, checklist) se muestra en esa pestaña y no rompe la ficha. Pedir una
    página más allá de la última (por URL o porque una acción achicó la vista) lleva a la última
    con `replace`.
29. **Móvil (375 px):** la tabla con scroll horizontal (`overflow-x-auto`, como hoy); el menú "⋯"
    reemplaza a los botones por fila; los filtros se
    pliegan en un botón "Filtros"; en la ficha, la barra de pestañas con scroll horizontal y las
    acciones de cabecera en un menú "⋯" debajo de `sm`.

## Contrato (borrador para la T0)

### Base de datos

Sin tablas nuevas, sin RPCs nuevas, sin cambios de enum, sin extensiones nuevas. Una sola
migración, condicionada a la decisión 13 (no hace falta tocar `employee_roster`; el grant por
columna que esconde `exit_details.notes` no depende de la política y sigue igual):

```text
-- supabase/migrations/20270109000000_people_visibility.sql
-- B22, decisión 13: tipo, motivo y recontratable dejan de ser legibles con solo records:view.
drop policy exit_details_select on public.exit_details;
create policy exit_details_select on public.exit_details for select to authenticated
  using (
    (select private.can_access(organization_id, 'payroll', 'view'))
    or (select private.can_access(organization_id, 'offboarding', 'view'))
    or (select private.can_access(organization_id, 'analytics', 'view'))
  );
```

`employee_roster` es `security_invoker`: para quien tiene solo `records:view`, `exit_type`,
`exit_reason`, `rehire_eligible` y `exit_status` quedan `null`; `exit_date` (de `employees`) y
`lifecycle` no cambian. Las RPCs `security definer` no se ven afectadas. Los tests pgTAP que hoy
leen datos de baja lo hacen como owner (`08_people_rpcs`), `payroll:view` (`10_people_drafts_privacy`)
u `onboarding`+`offboarding` edit (`11_people_hardening`): ninguno con solo `records:view`, así que
no cambian.

**Vuelta atrás:** Supabase no tiene migraciones "down". Si hubiera que revertir, se agrega una
migración nueva (dentro del rango que tenga asignado el bloque que lo haga) que vuelve a crear
`exit_details_select` con `records:view`, idéntica a la de `20261205000000_people.sql`. No hay
datos que migrar en ninguno de los dos sentidos.

### Servidor

| Pieza            | Archivo                                                | Contrato                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                               |
| ---------------- | ------------------------------------------------------ | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Visibilidad      | `src/server/people/visibility.ts` (nuevo)              | `peopleVisibility(access: ModuleAccess): { list: boolean; exitDetails: boolean; personal: boolean; files: boolean; sensitive: boolean }` con la matriz de la decisión 11; `redactRosterRow(row: RosterRow, v): RosterRow` (pone en `null` `exitType`, `exitReason`, `rehireEligible`, `exitStatus` si `!v.exitDetails`); `assertPeopleQueryAllowed(input, v)` (lanza `PeopleError("forbidden")` si hay filtro `exitType` o `reason`, o si `sort.key` es `exitType`, `reason` o `rehireable`, sin `v.exitDetails`)                                                                      |
| Esquemas         | `src/lib/people/schemas.ts`                            | `peopleQuery` = el `payrollQuery` actual con `view: z.enum(["current","upcoming","exits","history","all"])` en lugar de `tab`, y `filters.joinedYear: z.number().int().min(1900).max(2100).optional()`; `peoplePageInput` (`page` ≥ 1, `pageSize` 1 a 100, por defecto 25) y `exportPeopleInput`                                                                                                                                                                                                                                                                                       |
| Servicio         | `src/server/people/service.ts`                         | `listPeoplePage(ctx, input)` y `exportPeople(ctx, input)` reusan `payrollFilter` (sumando `all` y `joinedYear`), llaman a `assertPeopleQueryAllowed` y redactan cada fila; `getEmployeeOverview(ctx, id): EmployeeOverview` (roster redactado, filtrado por `organization_id = ctx.orgId` + `personal` solo con `records:view` + `canEditSensitive`; **no** lee `employee_sensitive` ni el keyring y no escribe auditoría; `not_found` si no hay fila); `getEmployeeDetail` pasa a devolver `personal: null` sin `records:view` y deja de leer eventos; `listRoster` redacta las filas |
| Server functions | `src/lib/people.functions.ts`                          | `listPeoplePageFn` (GET), `exportPeopleFn` (GET), `getEmployeeOverviewFn` (GET, `{ employeeId: uuid }`); guard `["payroll","records"]`, `view`                                                                                                                                                                                                                                                                                                                                                                                                                                         |
| Tipos            | `src/lib/people/types.ts`                              | `EmployeeOverview = { employee: RosterRow; personal: EmployeePersonal \| null; canEditSensitive: boolean }`; `EmployeeDetail` sin `events`                                                                                                                                                                                                                                                                                                                                                                                                                                             |
| Queries y hooks  | `src/lib/people/queries.ts`, `src/lib/people/hooks.ts` | `peopleKeys.peoplePage(orgId, input)` = `["people", orgId, "people-page", input]`; `peopleKeys.employeeOverview(orgId, id)` = `["people", orgId, "employee-overview", id]`; `peoplePageQueryOptions`, `employeeOverviewQueryOptions`; `peopleKeys.employeeSensitive(orgId, id)` = `["people", orgId, "employee-sensitive", id]`; `usePeoplePage(input)` (con `keepPreviousData`), `useEmployeeOverview(id)`, `useEmployeeSensitiveReveal(id, revealed)` (decisión 14: clave propia, sin refetch automático); `useEmployeeDetail` con `refetchOnWindowFocus: false`                     |

### Rutas y parámetros

| Ruta                            | Archivo                                       | Search params                                                                                                                                                                                                                                                                         |
| ------------------------------- | --------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `/dashboard/people`             | `src/routes/dashboard.people.index.tsx`       | `view`, `q` (≤ 100), `page` (≥ 1), `sort` (`key` + `asc`), filtros (`dept`, `position`, `country`, `modality`, `joinedYear`, `lifecycle`, `exitType`, `reason`); todo validado con `parsePeopleSearch` de `src/lib/people/list-search.ts` y con valores por defecto si algo no valida |
| `/dashboard/people/$employeeId` | `src/routes/dashboard.people.$employeeId.tsx` | `tab` (id del registro o nada)                                                                                                                                                                                                                                                        |
| `/dashboard/payroll`            | `src/routes/dashboard.payroll.tsx` (stub)     | redirige (decisión 21)                                                                                                                                                                                                                                                                |
| `/dashboard/records`            | `src/routes/dashboard.records.tsx` (stub)     | `person` (≤ 200), redirige (decisión 21) con `resolveLegacyPerson` de `src/lib/people/legacy-redirect.ts`                                                                                                                                                                             |

Las dos rutas nuevas no necesitan archivo de layout (`dashboard.people.tsx`): el generador las
cuelga de `/dashboard` con su ruta completa, como `dashboard.org-chart.tsx` (la T0 lo confirma en
`routeTree.gen.ts`). El loader de la lista declara `loaderDeps: ({ search }) => search` (patrón
de `auth.accept-invite.tsx`) y arma el input de la página con **la misma** función que el
componente (`toPeoplePageInput(search)` de `list-search.ts`), para que la clave que precarga el
SSR sea la que lee el cliente. La T0 confirma cómo redirigir en `beforeLoad` y en `loader` con SSR
(`replace`, conservación de `search`). Status: en el código de `@tanstack/router-core`
(`src/redirect.ts`, versión 1.171.x instalada en otro checkout del repo), `redirect()` usa 307
(temporal) si no se pasa `statusCode` (ni el viejo `code`); la documentación no lo dice
(**verificar** en la versión del `bun.lock` durante la T0).

### Funciones puras con test

| Archivo                               | Firma                                                                                                                                                                                                                                                                                                                                                                                         |
| ------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `src/lib/person/tabs.ts`              | `visiblePersonTabs(access): PersonTabDef[]`, `resolvePersonTab(requested: string \| undefined, access): PersonTabId`                                                                                                                                                                                                                                                                          |
| `src/lib/people/list-columns.ts`      | `peopleColumns(view: PeopleView, v: Visibility): PeopleColumn[]`                                                                                                                                                                                                                                                                                                                              |
| `src/lib/people/list-search.ts`       | `parsePeopleSearch(raw: Record<string, unknown>): PeopleSearch`, `toPeopleQuery(search: PeopleSearch): ExportPeopleInput`, `toPeoplePageInput(search: PeopleSearch): PeoplePageInput` (loader y componente). Sin `sort` en la URL, el orden por defecto depende de la vista (tabla de la decisión 4: `fileNumber` ↑ en `all`, `name` ↑ en las demás); no se usa el default `name` del esquema |
| `src/lib/people/lifecycle-actions.ts` | `lifecycleActionFor(person: { lifecycle: Lifecycle; stage: EmployeeStage }, access: ModuleAccess): "onb" \| "cancel" \| "react" \| "off" \| null`, con `Lifecycle` en inglés (`src/lib/people/types.ts`, sale de `deriveLifecycle`), **no** la etiqueta en español de `PayrollPerson.lifecycle`                                                                                               |
| `src/lib/people/legacy-redirect.ts`   | `resolveLegacyPerson(value: string \| undefined, rows: Pick<RosterRow,"id"\|"fileNumber"\|"fullName">[]): { to: "detail"; id: string } \| { to: "list"; q?: string }` (`fileNumber` es número: el valor `LG-0007` se compara con `parseFileNumber`)                                                                                                                                           |
| `src/lib/menu-order.ts`               | `type MenuItem = { id: string; label: string; enabled?: boolean }`, `migrateMenuOrder(order: MenuItem[]): MenuItem[]`                                                                                                                                                                                                                                                                         |

### Viabilidad en Workers y Supabase

- Sin dependencias, servicios ni costos nuevos: todo sale de la vista `employee_roster` y de las
  tablas que ya existen. Sin extensiones de Postgres (la búsqueda sin acentos queda como decisión
  tuya).
- Página de la lista: una consulta con `count: "exact"` por pedido (patrón de Nómina). El orden
  por antigüedad o cumpleaños (claves que PostgREST no puede ordenar) lee **todo** el conjunto
  filtrado en páginas de 1.000 (`fetchAllPages`, en serie) hasta `EXPORT_CAP` = 10.000 filas y
  ordena en la memoria del Worker; el CSV hace lo mismo y devuelve hasta 10.000 filas en un JSON
  de pocos MB. La vista `all` es el conjunto más grande. Una empresa con más de 10.000 personas
  recibe `failed` en esos dos casos (como hoy en Nómina). B22 **no** sube el tope; antes de
  subirlo, comparar con los límites de memoria por isolate, CPU y subrequests por pedido de
  Workers (**verificar** en <https://developers.cloudflare.com/workers/platform/limits/>).
- El loader de `/dashboard` sigue leyendo el roster completo en cada carga (`HARD_CAP` 20.000 en
  `src/server/people/roster.ts`); sacarlo está fuera de alcance.
- Supabase: sin cambios de plan ni de uso más allá de una consulta por página.

## Tareas

### T0. Contrato y verificación — esfuerzo alto

Escribir `docs/B22-DESIGN.md` contra el código del momento, sin código:

1. Qué bloques (B14 a B20) ya tocaron `dashboard.records.tsx`, `dashboard.payroll.tsx`,
   `employee-edit-dialog.tsx` o `new-hire-wizard.tsx`, y en qué pestaña o acción de cabecera cae
   cada pieza nueva.
2. Prueba de concepto sí/no de las redirecciones con SSR (rama descartable o scratchpad): status
   que devuelve TanStack Start al redirigir desde `beforeLoad` y desde `loader`, que se conserve
   `?person=`, que el "atrás" del navegador no vuelva a la ruta vieja.
3. Firmas finales de las server functions, esquemas, tipos y claves de query de la sección
   "Contrato".
4. `grep` de lectores de `exit_details` y de `exitType`/`exitReason`/`rehireEligible` en `src/`
   y de `exit_details` en `supabase/migrations/` (vistas y funciones `security invoker`) para
   confirmar que la decisión 13 no rompe a nadie. Relevado hoy: `public.analytics_people`
   (`20261220100000_analytics_people.sql`) es `security invoker` y exige `analytics:view`, que
   sigue en la política nueva. Buscar también `exitType` dentro de `changes` de
   `employment_lifecycle_events` (hoy solo `offboarding_started`) y quién lee `detail.events`
   (hoy nadie, salvo el fixture de `edit-form.test.ts`).
5. La lista final de **archivos exclusivos por tarea** (la de abajo es el punto de partida).

### Parte 1. Extracción sin cambio visible (opción B como primer paso)

**T1. Extraer las piezas del legajo — esfuerzo bajo (refactor mecánico)** (en paralelo con T2,
T3 y T4)

- Crear `src/components/person/record-fields.tsx` (`toRecordDetail`, `RecordDetailFields`,
  `DetailField`, tipo `RecordDetail`, constante `DASH`).
- Crear `src/components/person/record-documents.tsx` (`DocFolder`, `DEFAULT_FOLDERS`,
  `CUSTOM_FOLDER_PREFIX`, `fileErrorMessage`, `FolderAccordion` con la vista previa, y un
  componente `RecordDocuments({ employeeId, personName, canUpload, canCreateFolder })` con el
  armado de carpetas que hoy está dentro de `RecordDetailPanel` y el diálogo "Crear carpeta") y
  `src/components/person/upload-wizard.tsx` (`UploadWizard`, que importa `CUSTOM_FOLDER_PREFIX` y
  `fileErrorMessage` de `record-documents.tsx`).
- Crear `src/lib/person/record-sheet.ts` (`downloadRecordSheet(person: RecordSheetPerson, docs)`,
  con `RecordSheetPerson = { fileNumber; name; area; role; country; joinedIso; lifecycle? }`
  definido ahí, y el `LIFECYCLE_KEY` de Legajos) y `src/lib/person/file-format.ts` +
  `file-format.test.ts` (`formatBytes`, `fileTypeLabel`, `fileFolderLabel`). Ningún archivo nuevo
  importa tipos de `src/routes/`: `EnrichedRecord` y `SortHeader` quedan en la ruta.
- Modificar `src/routes/dashboard.records.tsx` para importarlas (`RecordDetailPanel` queda en la
  ruta y usa `RecordDocuments`). Ningún texto ni comportamiento cambia.
- **Aceptación:** la pantalla de Legajos se ve y funciona igual (expandir, subir, crear carpeta,
  descargar, ficha) con owner y con `records:view`; checks del brief en verde.

**T2. Extraer el ciclo de vida y el CSV de Nómina — esfuerzo bajo** (en paralelo con T1, T3 y
T4)

- Crear `src/lib/people/lifecycle-actions.ts` + `lifecycle-actions.test.ts`:
  `lifecycleActionFor` con el `Lifecycle` en inglés que da `deriveLifecycle(row, today)`
  (`src/lib/people/model.ts`), no con la etiqueta en español de `PayrollPerson.lifecycle`
  (`upcoming` con `stage = upcoming_hire` → `onb`; `upcoming` con `stage = onboarding` → `null`;
  `leaving` → `cancel`; `exited` → `react`; `active` → `off`; cada una solo si el acceso lo
  permite, con los guards de la decisión 11). Hoy Nómina decide por pestaña (en `upcoming`
  siempre `onb`); el test cubre que el resultado sea el mismo en las cuatro pestañas.
- Crear `src/components/person/lifecycle-action-dialog.tsx` (el diálogo de confirmación de
  `dashboard.payroll.tsx`, con `usePeopleActions`, misma validación de baja y mismos toasts).
- Crear `src/lib/people/display.ts` + `display.test.ts`: etiquetas de valores (`valueKeys`),
  formato de fecha y antigüedad (hoy dentro de `dashboard.payroll.tsx`).
- Modificar `src/routes/dashboard.payroll.tsx` para usarlos y armar el CSV con `toCsv` + BOM
  (borrar `csvSafe`).
- **Aceptación:** Nómina igual que antes con owner, `payroll:view` y `payroll:edit`; el CSV abre
  bien en Excel con acentos.

### Parte 2. Servidor y base

**T3. Lectura unificada y visibilidad en el servidor — esfuerzo alto (no bajar)** (en paralelo con
T1, T2 y T4)

- Archivos: `src/server/people/visibility.ts` + `visibility.test.ts` (nuevos);
  `src/server/people/service.ts`, `src/lib/people/schemas.ts`, `src/lib/people.functions.ts`,
  `src/lib/people/types.ts`, `src/lib/people/queries.ts`, `src/lib/people/hooks.ts`,
  `src/components/employee-edit-dialog.tsx` (pestaña "Personales" solo con `records:view`; con
  `personal = null`, `toEditForms` ya cae en valores vacíos), `src/lib/people/edit-form.test.ts`
  (el fixture pierde `events`).
- Contrato de la sección "Servidor" y decisiones 12, 13 (con su interruptor), 14, 17, 17 bis, 18,
  19 y 20 (auditoría del CSV solo si la aceptás).
- Tests vitest (`visibility.test.ts` y, siguiendo el patrón de mocks de
  `src/server/people/document-search.test.ts`, `src/server/people/people-page.test.ts`):
  - matriz por perfil: owner, preset RRHH, preset Líder, preset Solo lectura, `records:view`
    solo, `payroll:edit` solo, `absences:view` solo (sin `list`);
  - `redactRosterRow` deja en `null` los campos de baja sin `exitDetails` y no toca nada más;
  - `assertPeopleQueryAllowed` rechaza filtro `reason`/`exitType` y orden
    `exitType`/`reason`/`rehireable` sin permiso, y los acepta con `offboarding:view`;
  - `getEmployeeOverview` no consulta `employee_sensitive`, no pide el keyring y no llama a
    `writeAudit`;
  - `getEmployeeDetail` y `getEmployeeOverview` devuelven `personal = null` con solo
    `payroll:view`;
  - `getEmployeeDetail` ya no consulta `employment_lifecycle_events` y su respuesta no trae
    `events`;
  - `getEmployeeOverview` filtra por `organization_id = ctx.orgId` (el mock verifica el `.eq`) y
    responde `not_found` si no hay fila;
  - `listRoster` redacta los datos de baja sin `exitDetails`;
  - vista `all` sin filtro de lifecycle y `joinedYear` como rango de `hire_date`;
  - si se aceptó la auditoría del CSV: `exportPeople` llama a `writeAudit` con
    `people.exported` y sin datos personales en `metadata`.
- **Aceptación:** las server functions viejas siguen andando (las pantallas no cambian todavía,
  salvo la pestaña "Personales" del diálogo de edición); llamar a `listPeoplePageFn` sin
  `payroll`/`records` da 403; con el diálogo de edición abierto, volver a la ventana no escribe
  otro `employee_sensitive.viewed`.

**T4. Migración: datos de baja fuera de Legajos — esfuerzo alto (no bajar)** (solo si aceptás la
decisión 13; en paralelo con T1, T2 y T3)

- Archivos: `supabase/migrations/20270109000000_people_visibility.sql`,
  `supabase/tests/database/b22_people_visibility.test.sql`.
- Tests pgTAP (en un stack privado, después de `reset`):
  - miembro con solo `records:view`: 0 filas en `exit_details`; en `employee_roster` ve la fila
    con `exit_date` y `lifecycle`, y con `exit_type`, `exit_reason`, `rehire_eligible` y
    `exit_status` en `null`;
  - `payroll:view`, `offboarding:view` y `analytics:view` leen la fila; otra empresa, 0;
  - en una empresa con MFA exigido (`organizations.mfa_enforced_at` en el pasado), un owner con
    sesión aal1 no lee (`private.mfa_satisfied`); sin MFA exigido, sí;
  - regresión: `employee_sensitive` sigue solo con `records:edit`, `employee_files` solo con
    `records:view`, `employee_personal` sin cambios, `exit_details.notes` sigue sin poder leerse
    (ni el owner, como en `10_people_drafts_privacy`);
  - riesgo residual documentado (no se corrige): con solo `records:view`,
    `employment_lifecycle_events` sigue devolviendo el evento `offboarding_started` con
    `changes -> 'to' ->> 'exitType'`; el test lo afirma con un comentario que apunta a la decisión
    13, para que un cambio futuro lo haga visible;
  - `exit_details` tiene una sola política y es de `select`.
- **Aceptación:** `db reset` + `test db` + `db lint --schema public,private` en verde, incluidos
  `07_people_rls`, `08_people_rpcs`, `10_people_drafts_privacy`, `11_people_hardening` y
  `37_analytics_people`.

**T4R. Revisión de seguridad del PR 1 — dos agentes en paralelo, esfuerzo alto (no bajar)**
(después de T1 a T4, antes de abrir el PR 1)

- Mismos dos enfoques que la T11, acotados a lo que entra en el PR 1: cada server function nueva
  o cambiada con cada perfil de la tabla (incluido un usuario miembro de dos empresas), la
  redacción en `listRosterFn` y en el estado SSR de `/dashboard`, la migración de T4, que el
  descifrado solo ocurra en `getEmployeeDetailFn` y que no haya `events` en la respuesta.
- Solo reporta; los arreglos vuelven a la tarea dueña del archivo (T3 o T4).

### Parte 3. Pantallas nuevas

**T5. Ficha de persona — esfuerzo medio** (después de T1, T2 y T3: la cabecera usa
`lifecycle-action-dialog.tsx` de T2)

- Crear `src/routes/dashboard.people.$employeeId.tsx` (y `src/routeTree.gen.ts`): loader con
  `accessQueryOptions` y, si hay acceso, `prefetchQuery(employeeOverviewQueryOptions)`;
  `validateSearch` de `tab`; un `employeeId` que no es uuid muestra "No encontramos a esa
  persona" sin llamar al servidor; `head` con `humaHead(translate("personPage.meta.title"), ...)`
  (título fijo: el nombre de la persona no va al título ni a la URL). **Sin** link "Volver a
  Personas": la ruta de la lista todavía no existe y un `to` tipado no compila; lo agrega la T6.
- Crear `src/lib/person/tabs.ts` + `tabs.test.ts` (decisiones 26 y 27).
- Crear `src/components/person/person-header.tsx` (nombre, puesto, área, N° legajo, estado; Editar,
  Descargar ficha, acción de ciclo de vida con `lifecycle-action-dialog.tsx`),
  `src/components/person/person-actions.tsx` y `src/components/person/sensitive-reveal.tsx`.
- Crear `src/components/person/tabs/summary-tab.tsx` (datos laborales + `RecordProbation` + datos
  de baja si llegan), `personal-tab.tsx` (`RecordDetailFields` + `sensitive-reveal`),
  `documents-tab.tsx` (`record-documents` + `upload-wizard`), `absences-tab.tsx`
  (`RecordAbsences`), `onboarding-tab.tsx` (etapa, avance con `useChecklists`, links a
  `/dashboard/onboarding?person=` y `/dashboard/offboarding?person=`). `listChecklistsFn` exige
  `view` del `kind` pedido y `useChecklists(kind)` no tiene `enabled`: la pestaña monta **un
  subcomponente por cada `kind` que el usuario puede ver** (si no, 403). Ese hook lee los
  checklists de toda la empresa (mismo caché que la pantalla de Onboarding): aceptado en la v1;
  una lectura por persona (`getChecklist` ya existe en el servicio, sin server function) queda
  para B20.
- Modificar `src/lib/module-links.ts` (`PATH_MODULES.people = ["payroll", "records"]`) y
  `src/lib/module-links.test.ts`.
- Crear `src/locales/{es,en}/personPage.ts`.
- Tests: `tabs.test.ts` (pestañas visibles por perfil; `?tab=documents` sin `records:view` →
  `summary`; `?tab=history` antes de B19 → `summary`) y `module-links.test.ts` (`/dashboard/people`
  y `/dashboard/people/<id>` con `payroll` o `records`).
- **Aceptación:** con los perfiles de la tabla, cada uno ve exactamente las pestañas de la matriz;
  abrir la ficha no escribe `employee_sensitive.viewed`; hay un registro por cada descifrado del
  servidor ("Mostrar datos sensibles" escribe uno; cambiar de ventana y volver no escribe otro;
  abrir y cerrar el diálogo de edición no deja los sensibles a la vista en la pestaña); estados de
  la decisión 28 y móvil de la decisión 29 probados a 375 px; textos en es y en.

**T6. Lista "Personas" — esfuerzo medio** (después de T2, T3 y T5; no en paralelo con T5 porque
las dos agregan rutas)

- Crear `src/routes/dashboard.people.index.tsx` (y `src/routeTree.gen.ts`): `validateSearch` con
  `parsePeopleSearch`, `loaderDeps: ({ search }) => search` y loader que precarga
  `peoplePageQueryOptions(orgId, toPeoplePageInput(search))` si hay acceso (la misma función que
  usa el componente). La búsqueda escribe `q` en la URL 300 ms después de la última tecla con
  `navigate({ search, replace: true })` (no llena el historial); una página más allá de la última
  lleva a la última con `replace` (decisión 28).
- Modificar `src/components/person/person-header.tsx` (de T5) para sumar el link "Volver a
  Personas" (`/dashboard/people`, vista por defecto; para volver con los filtros que tenía, el
  "atrás" del navegador alcanza porque el estado de la lista vive en la URL).
- Crear `src/components/people-list/people-table.tsx`, `people-filters.tsx`, `people-kpis.tsx` y
  `row-actions.tsx` (menú "⋯" con `DropdownMenu`).
- Crear `src/lib/people/list-columns.ts` + test y `src/lib/people/list-search.ts` + test.
- Crear `src/locales/{es,en}/peopleList.ts`.
- Tests: columnas por vista y visibilidad (N° legajo siempre; sin columnas de baja para
  `records:view` solo); `parsePeopleSearch` con valores inválidos → defaults, `page` < 1 → 1,
  vista desconocida → `current`, `q` recortado a 100, sin `sort` en la URL → `fileNumber` ↑ en
  `all` y `name` ↑ en las demás vistas; `toPeopleQuery` no manda filtros de baja si
  la vista no es `exits`.
- **Aceptación:** búsqueda, filtros, orden, paginado y CSV funcionan en las cinco vistas, con las
  columnas, filtros y orden por defecto de la tabla de la decisión 4; recargar la página conserva
  el estado y el SSR no repite el pedido de la primera página en el cliente; estados vacíos y de
  error (decisión 28) y móvil a 375 px (decisión 29); textos en es y en; el alta abre el wizard
  (el link "Ver legajo" del toast cambia en T7).

**T7. Menú, redirecciones y links — esfuerzo medio** (después de T5 y T6)

- Reemplazar `src/routes/dashboard.payroll.tsx` y `src/routes/dashboard.records.tsx` por stubs que
  solo redirigen (decisión 21; `src/routeTree.gen.ts` si cambia).
- Crear `src/lib/people/legacy-redirect.ts` + test y `src/lib/menu-order.ts` + test.
- Modificar `src/components/dashboard-shell.tsx` (`NAV_DEFAULT` con `people`; `isNavVisible`
  resuelve `people` con `canFollowLink(access, "/dashboard/people")`, porque `access.people` no
  existe y hoy daría oculto; `migrateMenuOrder` al leer el orden; hoy un id que no está en
  `NAV_DEFAULT` se descarta y uno nuevo se agrega al final),
  `src/components/settings/account-section.tsx` (`DEFAULT_ORDER`, `MENU_LABEL_KEYS` con
  `settings.menuItems.people`, `migrateMenuOrder` también al leer `huma-menu-order` en `useLocal`,
  y el tipo `MenuItem` importado de `src/lib/menu-order.ts`),
  `src/routes/dashboard.org-chart.tsx`, `src/components/new-hire-wizard.tsx`,
  `src/lib/weekly-news.ts`, `src/lib/humi.ts` + `src/lib/humi.test.ts`, y cualquier otro link a
  `/dashboard/records` o `/dashboard/payroll` que hayan sumado otros bloques (`grep` al arrancar;
  por ejemplo "Abrir legajo" de `coverage-day-dialog.tsx` en B18).
- i18n: claves nuevas en `src/locales/{es,en}/shell.ts` (`nav.people`), `settings.ts`
  (`menuItems.people`) y `humi.ts` (textos de las guías que ahora hablan de "Personas").
- Tests: `resolveLegacyPerson` (uuid → ficha aunque no esté en `rows`; `LG-0007` → id por
  `parseFileNumber`; nombre exacto → id; nombre repetido → lista con `q`; desconocido → lista con
  `q`; vacío → lista; `//evil.com`, `javascript:alert(1)` y `../x` → lista con `q`, nunca una
  ruta; valor de 300 caracteres → `q` de 100); `migrateMenuOrder` (`[payroll, records]` →
  `[people]`, `records` antes que `payroll` → `people` en esa posición, ninguno → sin cambios,
  idempotente, uno oculto → visible, los dos ocultos → oculto, `people` ya presente → se
  descartan los viejos); Humi lleva a `/dashboard/people`.
- **Aceptación:** los links viejos (`/dashboard/payroll`, `/dashboard/records?person=<uuid>`,
  `?person=LG-0001`) terminan en la pantalla nueva; el menú muestra una sola entrada "Personas",
  también para quien tenía un orden guardado, y Ajustes → Mi cuenta muestra "Personas" (no
  "Nómina" ni "Legajos") sin volver a guardar los ids viejos; al terminar un alta, "Ver legajo"
  abre la ficha nueva.

**T8. Etiquetas de permisos en Administración — esfuerzo bajo** (después de T7: es un cambio
visible y no tiene sentido antes de que exista "Personas"; en paralelo con T9)

- Archivos: `src/routes/dashboard.admin.tsx` (`MODULE_LABEL_KEYS` apunta a claves nuevas y se
  muestra la ayuda), `src/locales/{es,en}/admin.ts` (claves nuevas `modulesPeople.payroll`,
  `modulesPeople.records`, `moduleHelp.payroll`, `moduleHelp.records`).
- **Aceptación:** la matriz de permisos y la invitación muestran las etiquetas nuevas en es y en;
  los presets no cambian.

**T9. Limpieza y documentación — esfuerzo bajo** (después de T7)

- Borrar `listPayrollPageFn`, `exportPayrollFn`, `usePayrollPage`, `payrollPageQueryOptions` y
  `peopleKeys.payrollPage` si no queda ningún uso (`grep`); el código de las pantallas viejas que
  no se movió.
- Actualizar `docs/DATA.md` (lectores de `employee_roster`, política de `exit_details`),
  `docs/AUTH.md` (qué habilita cada módulo en "Personas", matriz de la decisión 11, riesgos
  residuales de las decisiones 12 y 13) y `docs/plan/README.md` (fila de B22).
- Las claves de i18n viejas **no** se borran.

### Parte 4. Cierre

**T10. Prueba de punta a punta — esfuerzo medio**

En el navegador integrado, con un hostname `*.localhost` por usuario: owner (con MFA), preset
RRHH, preset Líder, preset Solo lectura, personalizado `records:view` solo, personalizado
`payroll:edit` solo, personalizado `absences:view` solo y miembro sin acceso. Por perfil: qué
entrada de menú ve, qué vistas, columnas, filtros y acciones tiene la lista, qué pestañas y botones
tiene la ficha, que el CSV traiga solo las columnas permitidas, que los links viejos redirijan, que
los links del organigrama y del alta abran la ficha, y que una llamada directa a
`listPeoplePageFn`, `exportPeopleFn` y `getEmployeeOverviewFn` sin permiso dé 403. Verificar en
`audit_log` que abrir la ficha no audita sensibles y que "Mostrar" audita uno (y, si se aceptó,
que el CSV escribe `people.exported`). Sumar un usuario miembro de **dos** empresas: con la
empresa A activa, la ficha de una persona de B da "No encontramos a esa persona". Repetir lista y
ficha a 375 px y con el idioma en inglés.

**T11. Revisión de seguridad — dos agentes en paralelo, esfuerzo alto (no bajar)**

- **Enfoque 1, datos y permisos:** la matriz de la decisión 11 aplicada en el servidor y no solo
  en pantalla (cada server function con cada perfil); inferencia de datos ocultos por filtros,
  orden, búsqueda o totales; columnas del CSV; la migración de T4 y lo que devuelve la vista para
  cada módulo; sensibles que se descifran sin pedirlos; datos de un usuario en la caché de otro
  (claves fuera de la raíz `people`); deshidratación SSR con datos para quien no tiene acceso
  (incluido el roster que precarga `/dashboard`); diferencia de respuesta entre "no existe" y "es
  de otra empresa"; filtro por `ctx.orgId` en la ficha con un usuario de dos empresas; que ninguna
  respuesta traiga `events` ni el `exitType` de un evento sin `exitDetails`; que la clave de la
  revelación de sensibles no comparta caché con el diálogo de edición; `metadata` de
  `people.exported` sin datos personales.
- **Enfoque 2, navegación y compatibilidad:** open redirect por `?person=` o por los search params
  de la lista; XSS en la ficha descargable y en nombres (la función `esc` de `record-sheet.ts`);
  `huma-menu-order` manipulado en `localStorage`; links del organigrama, del alta y de Humi para
  usuarios sin acceso; que ninguna ruta vieja quede con datos propios después de T7; que la URL
  de la lista y de la ficha no lleve más datos personales que el texto de búsqueda que tipeó el
  usuario (nunca mail, documento ni el nombre armado por la app).

**T12. Cierre — coordinador**

> **Estado 2026-12-10:** el smoke pasó en local (links viejos, Líder, solo Legajos, CSV). Falta
> repetirlo en staging ([`CIERRES-2026-12-10.md`](./CIERRES-2026-12-10.md), sección 4).

Checks, `db reset` + `test db` + `db lint` (si entró T4), PR, merge y smoke test en staging:
links viejos guardados, un usuario con perfil Líder y otro con solo Legajos, CSV de cada vista.

## Paralelismo y orden

```text
T0 ─┬─ T1 ─┐
    ├─ T2 ─┤
    ├─ T3 ─┼─ T4R ─(PR 1)─ T5 ─ T6 ─ T7 ─┬─ T9 ─┬─ T10 ─ T11 ─ T12
    └─ T4 ─┘                              └─ T8 ─┘
     (T4 solo si D13)                      (PR 2: T5–T12)
```

- T1, T2, T3 y T4 tienen archivos exclusivos y van a la vez. T4R revisa los cuatro antes del
  PR 1.
- T5 necesita T1, T2 y T3. T5, T6 y T7 tocan `src/routeTree.gen.ts`: van en serie. T6 además
  toca `person-header.tsx` de T5 (link "Volver a Personas").
- T8 (cambio visible) y T9 (toca los mismos archivos que T3) van después de T7, en paralelo entre
  sí.

## Dependencias con otros bloques

| Bloque                                       | Relación con B22                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                   | Orden recomendado                                                                                 |
| -------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------- |
| B14 Autoservicio de ausencias con aprobación | La pestaña `absences` solo envuelve `RecordAbsences`; B14 cambia el componente del dominio, no la pestaña. Su plan ya prevé montar la tarjeta de acceso al portal en la pestaña `summary` (y la invitación masiva en la cabecera) si B22 está en `main`, o en el detalle del legajo si no. Su tabla `employee_accounts` (vínculo usuario ↔ legajo) es lo que haría posible, en otro bloque, limitar al líder a su equipo                                                                                                                                                                                                                           | El coordinador serializa la tarea de B14 que toca la ficha con T5 y T7 de B22                     |
| B15 Recibos con firma masiva                 | Los recibos son archivos de categoría `payslips` del legajo. Con la decisión 34 de B15 (por defecto), la carpeta Recibos pide `records:view` **y** `payslips:view`, y B15 suma la pestaña `payslips` (componente de su T10, visible con `payslips:view`), así el analista de liquidación sin Legajos también los ve. La entrada en `tabs.ts` la suma B22 o una tarea chica después de B22, nunca la T10 en paralelo con B22                                                                                                                                                                                                                        | B22 antes                                                                                         |
| B16 Plantillas de documentos con PDF y firma | "Generar documento" va en `person-actions.tsx`                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                     | B22 antes                                                                                         |
| B17 Feriados y convenios colectivos          | El convenio **no** va en `employees`: vive en `employee_labor_agreements` (con historial y categoría). B17 monta su tarjeta de régimen (`employee-regime-card.tsx`) en `summary-tab.tsx` y se edita desde esa tarjeta con fecha de vigencia, no desde `EmployeeEditDialog`. B17 no toca `employee_roster`                                                                                                                                                                                                                                                                                                                                          | B22 antes (orden recomendado): la T9 de B17 monta la tarjeta en la ficha                          |
| B18 Mapa de cobertura del equipo             | Su "Abrir legajo" usa `canFollowLink(access, "/dashboard/records")` y `/dashboard/records?person=`: funciona por la redirección de T7, y T7 lo pasa a `/dashboard/people/<id>`                                                                                                                                                                                                                                                                                                                                                                                                                                                                     | Cualquiera                                                                                        |
| B19 Legajo con línea de tiempo               | Implementa la pestaña reservada `history` (`src/components/person/tabs/history-tab.tsx`) con su propia server function y suma `compensation` (id reservado en la decisión 27); B22 no trae eventos en la ficha y saca `events` de `getEmployeeDetail` (T3), que es lo que el plan de B19 espera. B19 tiene que filtrar el `exitType` de `offboarding_started` sin `exitDetails` (su tabla de fuentes ya lo prevé). Su parte B (sueldo cifrado, visible solo con `payroll:edit`) es compatible con B22: el líder (`payroll:view`) no lo ve; si se aprueba, el sueldo vigente se muestra en `summary` o en la pestaña de B19 solo con `payroll:edit` | B22 antes de B19 (si no, B19 se monta en el detalle del legajo y T0 de B22 lo mueve a la pestaña) |
| B20 Pulsos de onboarding y buddy automático  | Extiende `onboarding-tab.tsx` (buddy, pulsos)                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                      | B22 antes                                                                                         |
| B21 Passkeys y SSO                           | Sin relación                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                       | —                                                                                                 |

El contrato de pestañas (decisiones 26 y 27) se reconcilió con los planes de B14 a B21 el
2026-12-05 (ver `docs/plan/README.md`, orden recomendado): B14 monta en `summary`, `absences` y
la cabecera; B15 en `payslips`; B16 en la cabecera; B17 en `summary`; B19 en `history` y
`compensation`; B20 en `onboarding`. La T0 lo vuelve a confirmar contra el código.

## Revisión de seguridad (resumen de riesgos)

- **Ensanchar la visibilidad al unificar** (hallazgo 3): cerrado en el servidor con la matriz
  (T3) y los tests por perfil; en la base solo se cierran los datos de `exit_details` (T4, si
  aceptás la decisión 13). Lo que sigue abierto por API está en el punto siguiente.
- **Riesgo residual que queda:** `employee_personal` sigue legible por API con `payroll:view`,
  `onboarding:view` u `offboarding:view` (decisión 12); el `exitType` del evento
  `offboarding_started` sigue legible por API con `records:view` (decisión 13); y
  `employees.birth_date` y `employees.gender` son legibles por cualquier módulo de personas
  (`can_view_people`), también en el roster que el loader de `/dashboard` deshidrata en cada
  página. B22 no lo empeora; queda anotado para B10/B11.
- **Sensibles:** descifrado solo a pedido y auditado, con clave de caché propia (decisión 14).
- **Multiempresa:** la ficha filtra por la empresa activa además de la RLS (decisión 17 bis).
- **Redirecciones:** solo a rutas internas fijas; el valor de `?person=` nunca arma una ruta.
- **Datos en la URL y en logs:** el texto de búsqueda queda en la URL de la lista (historial del
  navegador) y, probablemente, en los logs de Workers (`observability` habilitado en
  `wrangler.jsonc`; **verificar** qué campos de la request guarda Workers Logs). Ya pasa hoy: las
  server functions GET mandan su input en la query string (`payload`, ver
  `@tanstack/start-client-core/src/client-rpc/serverFnFetcher.ts`, revisado en otro checkout del
  repo con la misma major). La app no agrega otros datos
  personales a la URL; el `Referrer-Policy` global (`strict-origin-when-cross-origin`,
  `src/security-headers.ts`) evita que la URL completa viaje a otros dominios.
- **Exportación masiva (Ley 25.326, art. 9, seguridad de los datos; verificar el texto):** el CSV
  de hasta 10.000 personas no tiene límite de frecuencia; por defecto se audita (decisión 20) y no
  se le pone rate limit.

## Verificación

1. Checks del brief en cada tarea; `db reset` + `test db` + `db lint` si entra T4.
2. T10 con los ocho perfiles más el usuario de dos empresas, sin errores en la consola, a 375 px y
   en es y en.
3. Staging después del merge: la migración aplicada; links viejos guardados redirigen; el perfil
   Líder no ve Datos personales ni Documentos; si entró la decisión 13, un usuario con solo
   Legajos no ve motivos de baja ni en la lista ni en el CSV.

## Decisiones tuyas

| Decisión                                                                   | Por defecto si no decidís                                                                                                                                                                                                                    |
| -------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| ¿Unificar en una pantalla "Personas" (opción A)?                           | Sí, por fases (B como primer paso)                                                                                                                                                                                                           |
| Nombre de la pantalla                                                      | "Personas" / "People"                                                                                                                                                                                                                        |
| ¿Fusionar los permisos Nómina y Legajos en uno?                            | No: siguen dos, con etiquetas nuevas (decisiones 9 y 10)                                                                                                                                                                                     |
| Etiquetas de los módulos en Administración                                 | "Personas: lista y ciclo de vida" y "Personas: legajo y documentos"                                                                                                                                                                          |
| ¿Quien tiene solo Nómina (perfil Líder) ve datos personales?               | No, ni en pantalla ni en el servidor (decisión 12)                                                                                                                                                                                           |
| ¿Cerrar también en la base que Nómina lea `employee_personal`?             | No en B22 (rompe el mail personal de la lista de bajas); queda como riesgo conocido                                                                                                                                                          |
| ¿Quien tiene solo Legajos ve tipo y motivo de baja?                        | No, incluida la base (decisión 13 y T4)                                                                                                                                                                                                      |
| ¿Cerrar en la base el tipo de baja dentro de los eventos (`records:view`)? | No en B22: escondería eventos a la línea de tiempo de B19, que los filtra por fuente; queda como riesgo conocido                                                                                                                             |
| ¿Aceptás lo que cada perfil pasa a ver en pantalla?                        | Sí (tabla "Nuevo en pantalla por perfil"); todo es legible hoy por servidor o RLS                                                                                                                                                            |
| Búsqueda sin acentos (Legajos la tenía, Nómina no)                         | Se pierde en la v1: la búsqueda del servidor distingue acentos. Recuperarla pide la extensión `unaccent` y redefinir `search_text` de `employee_roster` en una migración (extensión disponible en Supabase: **verificar**); sería otra tarea |
| ¿Auditar la exportación del CSV?                                           | Sí: `people.exported` en `audit_log`, sin datos personales (decisión 20), sin migración                                                                                                                                                      |
| ¿Rate limit a la exportación?                                              | No en B22 (solo usuarios con permiso; queda auditada)                                                                                                                                                                                        |
| Texto de búsqueda en la URL (historial y logs de Workers)                  | Se acepta: ya pasa con las server functions GET; nunca mail ni documento en la URL                                                                                                                                                           |
| ¿El líder sigue viendo a toda la empresa?                                  | Sí: hoy no hay vínculo usuario–empleado (B14 lo agrega); limitar al equipo es otro bloque                                                                                                                                                    |
| Sueldo o compensación en la ficha                                          | Fuera de B22. B19 parte B lo propone con `payroll:edit`; nunca con `payroll:view`, que tiene el líder                                                                                                                                        |
| Recibos para analistas de liquidación sin Legajos                          | Lo resuelve B15 (pestaña `payslips` con su permiso)                                                                                                                                                                                          |
| Vista por defecto de la lista                                              | "Actuales"; quien venga de `/dashboard/records` cae en "Todos"                                                                                                                                                                               |
| ¿Pestaña Onboarding/Offboarding en la v1?                                  | Sí, mínima (etapa, avance, links)                                                                                                                                                                                                            |
| Cuánto tiempo mantener las redirecciones                                   | Al menos hasta el primer bloque después del lanzamiento; temporales, no 301                                                                                                                                                                  |
| Cambio de formato del CSV (columnas distintas a las de Legajos)            | Se acepta; avisar a quien importe el CSV en otra herramienta                                                                                                                                                                                 |

## Fuera de alcance

Sueldos, compensación y novedades de liquidación; limitar al líder a su equipo (requiere vínculo
usuario–empleado); ficha del propio empleado ("mi legajo"); cerrar la RLS de `employee_personal`
para `payroll:view`; edición en línea en la ficha (la edición sigue en `EmployeeEditDialog`);
borrar, renombrar o mover archivos del legajo (pendiente de B9); cambiar los textos de la landing y
de precios que hablan de "Legajos"; sacar el roster completo del loader de `/dashboard`; buscar por
número de documento desde la lista (`findEmployeesByDocumentFn` ya existe, hallazgo 8); búsqueda
sin acentos (salvo que la pidas); una lectura de checklist por persona para la pestaña Onboarding.

## Fuentes

- Ley 25.326 de Protección de los Datos Personales, art. 4 inc. 1 (datos "adecuados, pertinentes y
  no excesivos" en relación con la finalidad), base de la minimización por pestaña:
  <https://www.argentina.gob.ar/normativa/nacional/ley-25326-2000-64790/texto> (**verificar** el
  texto vigente en Infoleg antes de citarlo en textos legales). En la misma ley: art. 2 (definición
  de datos sensibles, entre ellos los de salud) y art. 9 (seguridad de los datos), citados en la
  decisión 11 y en la revisión de seguridad (**verificar**). Los "sensibles" de HUMA (documento,
  CUIL, CBU) no son "datos sensibles" en el sentido del art. 2.
- BambooHR, niveles de acceso con visibilidad por pestaña y por campo en el perfil del empleado
  (patrón de producto de referencia):
  <https://bamboohr.screenstepslive.com/m/53910/l/1975469-custom-access-levels-what-this-access-level-can-see>
  y <https://bamboohr.screenstepslive.com/m/53907/l/587295-the-employee-profile>.
- TanStack Router, `redirect` desde `beforeLoad` y propiedades del tipo `Redirect` (`statusCode`
  opcional, sin valor por defecto documentado; el código de `router-core/src/redirect.ts` usa 307:
  **verificar** en la versión del lock durante la T0):
  <https://tanstack.com/router/v1/docs/api/router/redirectFunction>,
  <https://tanstack.com/router/v1/docs/api/router/RedirectType> y
  <https://tanstack.com/router/latest/docs/framework/react/guide/authenticated-routes>.
