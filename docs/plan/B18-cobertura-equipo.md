# B18. Mapa de cobertura del equipo

**Objetivo:** que RRHH y los líderes vean, **antes** de cargar o aprobar una ausencia, qué
porcentaje de cada área o equipo queda disponible cada día. La cuenta considera ausencias,
feriados e ingresos que todavía no empezaron. El bloque suma cuatro piezas:

- **(A)** un **mapa de calor** de cobertura, como tercera vista del Calendario y como pestaña de
  Ausencias;
- **(B)** **cobertura mínima por área**, configurable, con avisos cuando una ausencia la rompe;
- **(C)** **fechas clave** (cierres, lanzamientos, temporada alta) que configura RRHH y que avisan,
  o bloquean pedidos de autoservicio;
- **(D)** el **aviso de cobertura** dentro del diálogo de carga de ausencias (B13) y en la
  pantalla de aprobación de B14.

La cuenta se hace en la base (una función SQL para un rango de fechas). Nunca expone el tipo de
ausencia más allá de las reglas de B13: fuera del módulo, una ausencia es "Ausente".

**Depende de:**

- **B13 parte D** (hecha: ausencias, tipos, `absences_in_range`, diálogo de carga, fuente de
  ausencias del Calendario);
- **B9** (áreas y sedes);
- **B17** (feriados y convenios), por una costura que funciona sin él (T7);
- **B14** (autoservicio y aprobación): la integración (T6) corre cuando B14 está en `main` (ver
  "Costuras").

**Rama:** `feat/b18-coverage`. Si la T6 o la T7 quedan para después, van como seguimiento en
`feat/b18-coverage-b14` y `feat/b18-coverage-b17`.

**Migraciones:** prefijo **`20270105000000` a `20270105099999`**, y no se usa otro.

Como B13, el bloque arranca con una tarea de **contrato** (T0). La T0 confirma nombres y firmas
contra el código del momento, sobre todo contra lo que B14 y B17 hayan mergeado. Las decisiones,
la cuenta y el modelo de abajo son los que la T0 tiene que respetar.

## Estado actual (relevado el 2026-12-05 sobre `develop`, commit `64da1d7`)

- **Ausencias (B13 D, mergeado en #48, con arreglos en #54 y #58):**
  - `20261221100000_absences_enums.sql` suma `app_module` `absences` y `employee_file_source`
    `absence`.
  - `20261221100100_absences.sql` crea `absence_types`, `absences` y
    `absence_balance_adjustments`, con RLS forzado y solo `select` con `absences:view`.
  - `absences` tiene `start_on`, `end_on`, `half_day` (enum `absence_half_day` con `none`,
    `start`, `end` y `both`), `notes`, `proof_file_id`, `version` y `cancelled_at`.
  - **No tiene estado de aprobación**: una ausencia existe o está anulada.
  - El constraint de exclusión `absences_no_overlap` (GiST sobre `organization_id`,
    `employee_id`, `daterange(start_on, end_on, '[]')`, `where cancelled_at is null`) impide dos
    ausencias vigentes superpuestas del mismo empleado.
  - Índices: `absences_org_start_idx (organization_id, start_on)` y
    `absences_org_employee_idx`.
- **Escrituras de ausencias:**
  - `create_absence`, `update_absence` (versión optimista), `cancel_absence` y
    `attach_absence_proof`.
  - Las cuatro exigen `absences`, `records` o `payroll` en `edit`
    (`private.require_access(org, modules[], 'edit')`).
  - Validan con `private.absence_from_json` y auditan con `private.absence_audit` (ids y fechas,
    nunca notas).
  - `private.absences_same_org()` es el trigger genérico de "no cambiar de organización".
- **Lectura de visibilidad mínima:**
  - `public.absences_in_range(p_org, p_from, p_to, p_department)` es `security definer` y exige
    `calendar` o `absences` en `view`.
  - Devuelve el tipo solo con `absences:view` y nunca notas ni comprobante.
  - Excluye `stage = 'exited'`, admite como mucho 400 días por llamada y devuelve como mucho
    5000 filas en SQL. **Ojo:** PostgREST corta toda respuesta de tabla, vista o función que
    devuelve filas en `max_rows` = **1000** (`supabase/config.jsonc`; lo mismo dicen
    `docs/B2-DESIGN.md` y `docs/B3-DESIGN.md`). Eso ya afecta a `absences_in_range`: un rango con
    más de 1000 ausencias pierde las de más en el Calendario sin avisar. Es un defecto de B13 que
    B18 no toca. Por eso la grilla de B18 **no** puede ser una función que devuelve filas
    (decisión 7).
  - La usan `listCalendarAbsencesFn` y `getAbsentPanelFn` en `src/lib/absences.functions.ts`,
    con el servicio en `src/server/absences/service.ts`.
- **UI de ausencias:**
  - `src/routes/dashboard.absences.tsx` tiene pestañas `list` y `balances` (componente `Tabs`) y
    filtros de área, tipo y búsqueda.
  - `src/components/absences/absence-dialog.tsx` ya tiene un panel de saldo y un `AlertDialog`
    de confirmación cuando la ausencia supera el saldo (#54, `checkAgainstBalance`). Es el patrón
    a copiar para el aviso de cobertura.
  - Las query keys viven bajo `["people", orgId, "absences", ...]` (`src/lib/absences/queries.ts`)
    y `useAbsenceMutations` invalida `absenceKeys.all(orgId)` después de cada escritura.
- **Calendario:**
  - `src/routes/dashboard.calendar.tsx` (1205 líneas) tiene vistas `month | week` (estado local
    `view`), chips de categorías con `TYPE_META` (incluye `absence`), `validateSearch` solo con
    `date` y loader SSR que precarga `companyEventsQueryOptions`.
  - Los eventos de empresa viven en `company_events` (`20261220000000_company_events.sql`), no en
    `calendar_events` como decía B8.
  - Los automáticos (cumpleaños, ingresos, etc.) se derivan **en el cliente**:
    `autoEventsFor(people, ...)` con `peopleEvents` (`src/lib/people-events.ts`) sobre el padrón
    de `usePayrollModel()`. `src/server/calendar/service.ts` solo los deriva para las novedades
    de Inicio (`getHomeNews`).
  - El tipo `EventType` alimenta varios `Record<EventType, ...>` y ramas: `TYPE_META`,
    `MAIL_TEMPLATE_BY_TYPE`, `toEventInput` (convierte `absence` en `company`), `eventActions`
    (`absence` devuelve `[]`), el `Set` inicial de `activeTypes` y `EDITABLE_TYPES`. Los eventos
    de ausencias usan `id: "absence-<uuid>"` y `auto: true`, así nunca abren el diálogo de
    edición y `eventEmployeeId` (regex `UUID_IN_ID`, que exige un `-` después del uuid) no los
    confunde con una persona.
  - La página entera exige `calendar` distinto de `none` (`CalendarPage`).
- **Feriados y jornada:**
  - **No hay tabla de feriados** (`PENDIENTES-USUARIO.md`, sección B13 D) **ni concepto de días
    laborables**.
  - `employees.work_schedule` es solo `full_time | part_time`.
  - `locations.country` es **texto libre** (B2), mientras que `organizations.country_code` es
    ISO-2 (`20261210000000_admin_settings.sql`).
  - B17 es quien va a traer feriados por país, provincia o sede y la jornada por convenio. Su
    plan ya existe (`docs/plan/B17-feriados-convenios.md`, migraciones `20270104…`, todavía en
    edición). Según ese plan al 5/12 (la T0 lo confirma contra el código):
    - `private.org_days_off(p_org, p_from, p_to, p_location default null)` y
      `private.employee_days_off(p_org, p_employee, p_from, p_to)`, las dos
      `returns table (on_date date, kind holiday_kind, scope text)`, privadas, `stable`, sin
      `grant`. Devuelven solo días libres observados, una fila por día, con `scope` entre
      `national`, `subdivision`, `company` y `agreement`. `employee_days_off` es **por persona**.
    - `private.employee_agreement(p_org, p_employee, p_on)` devuelve el convenio vigente, y
      `labor_agreements.business_weekdays` (ISO 1 a 7, por defecto lunes a viernes) define los
      días hábiles. No hay jornada por persona.
    - Sin sede o sin código de provincia, B17 usa el país y la provincia por defecto de la empresa
      (`org_time_off_settings`), y si no hay, `AR` sin provincia.
    - B17 dice que no toca `private.coverage_off_days` y que también suma feriados al Calendario
      (`dashboard.calendar.tsx`).
- **Personas:**
  - `employees` tiene `department_id` (obligatorio), `location_id`, `manager_id`, `hire_date`,
    `exit_date` y `stage` (`20261205000000_people.sql`).
  - La analítica (`20261220100000_analytics_people.sql`) define "activo el día D" como
    `hire_date <= D and (exit_date is null or exit_date > D)`. B18 usa el mismo corte de egreso.
  - No hay historial de área por fecha: el área es la actual.
  - **No hay vínculo usuario-empleado** (ni en `memberships` ni en otra tabla). B14 lo planea
    (`employee_accounts` y `private.current_employee(p_org)`) para el autoservicio y el
    aprobador.
- **Permisos:**
  - `app_module` incluye `absences`.
  - `private.matrix_modules()`, `private.valid_permission_matrix()` y
    `private.can_view_people()` fueron redefinidas por B13.
  - `requireModule` y `meets` viven en `src/server/people/context.ts`.
  - Owner y admin tienen `edit` en todo (con MFA según `private.can_access`).
- **Ajustes:** `src/routes/dashboard.settings.tsx` arma secciones con un `Section` local. La de
  tipos de ausencia (`AbsenceTypesSection`) se ve con `absences` distinto de `none` y edita con
  `absences:edit`.
- **Links al legajo:** `canFollowLink(access, "/dashboard/records")` (`src/lib/module-links.ts`)
  y `navigate({ to: "/dashboard/records", search: { person: id } })`, como en el organigrama.
  `canFollowLink` devuelve `true` para cualquier ruta que no sea un módulo ni esté en
  `PATH_MODULES`. Hoy `/dashboard/people` no está, así que hasta que B22 sume
  `PATH_MODULES.people` ese chequeo deja pasar a todos.
- **Catálogo:** `useOrgCatalog()` (`getOrgCatalogFn`, cualquier miembro, con RLS de
  `can_view_people`) devuelve áreas y sedes con `id` y nombre, **sin** `archived_at`.
- **Baja de empresa:** `20261216000000_org_deletion.sql` borra por cascada y verifica que no
  quede nada de la organización. Las tablas nuevas solo necesitan la FK a `organizations` con
  `on delete cascade`.
- **Lint de seguridad** (`supabase/tests/database/00_security_lint.test.sql`), que toda tabla y
  RPC nueva tiene que pasar:
  - **chequeo 6:** toda función `public` con parámetro `p_org` llama **en su propio cuerpo** a
    `private.can_access`, `private.has_role` o `private.require_access`. Si no, va en
    `sec_porg_exceptions` con su justificación.
  - **chequeo 7:** el dueño de **otra** empresa llama a cada RPC con `p_org` de la víctima y
    todos los demás argumentos en `null`, y tiene que recibir `42501`. El permiso va antes de
    validar argumentos o leer filas: un `22023` o un `P0002` en ese caso rompe el test.
- **i18n:** los namespaces se descubren solos (`src/locales/index.ts`, `import.meta.glob`). Un
  archivo nuevo en `src/locales/{es,en}/` no necesita registro.
- **Deploy:** `.github/workflows/deploy.yml` aplica migraciones con
  `supabase db push --include-all`. Una migración con timestamp anterior a otra ya aplicada igual
  corre (después). Por eso las migraciones condicionales de este bloque redefinen **funciones
  distintas** y su orden no importa.

## Decisiones (vinculantes para el contrato)

### A. Qué se mide: la cuenta

1. **Unidad:**
   - **Área** (`departments`) por defecto.
   - **Equipo** como agrupación alternativa: los **reportes directos** de un mismo jefe
     (`employees.manager_id`), con el nombre del jefe como etiqueta. El jefe no cuenta dentro de
     su propio equipo; cuenta en el equipo de su jefe.
   - Filtro opcional por **sede** (`location_id`).
   - Sin tablas nuevas de equipos.
2. **Quién está en el grupo el día D ("dotación", `planned`):** los empleados del grupo con
   `exit_date is null or exit_date > D`, el mismo corte que la analítica. Esto **incluye** a
   quienes todavía no ingresaron (`hire_date > D`), que cuentan como "todavía no ingresó" (no
   disponibles). Es la lectura literal del pedido; la alternativa está en "Decisiones tuyas".
3. **Estado de cada persona el día D.** Se evalúa en este orden y gana el primero que aplica:
   1. `rest`: descanso semanal según la costura de jornada (decisión 29). En v1 es sábado y
      domingo para todos. La persona **no se espera** ese día y no entra en el denominador.
   2. `holiday`: feriado o día no laborable de empresa para su sede (costura de B17). Se
      esperaba pero no está: **resta disponibilidad**.
   3. `not_started`: `hire_date > D`. Resta disponibilidad.
   4. `working`: los demás. Si tiene una ausencia vigente ese día, resta su peso (decisión 4).
4. **Peso de una ausencia:**
   - 1 por día.
   - 0,5 el primer día si `half_day in ('start','both')` y el último día si
     `half_day in ('end','both')`. Una ausencia de un solo día con `start` o `end` pesa 0,5.
   - Una ausencia en un día `rest` u `holiday` de esa persona **no resta** (ya no trabajaba).
   - Cuenta solo una ausencia **vigente**: `cancelled_at is null`. Hay un único lugar que decide
     esto (el CTE `eff` de `private.coverage_grid`). Los pedidos pendientes de B14 viven en otra
     tabla y no son ausencias: se informan aparte como `pending` (decisión 30).
5. **Fórmula por grupo y día:**
   - `scheduled = planned − rest`
   - `holiday_off = personas en holiday`
   - `not_started = personas en not_started`
   - `absent = Σ pesos de ausencias de personas en working`
   - `available = scheduled − holiday_off − not_started − absent` (numérico, con medios días)
   - `pct = 100 × available / scheduled`, redondeado a 1 decimal **solo para mostrar**.
   - **Día no laborable** (`non_working`): `'rest'` si `scheduled = 0`; `'holiday'` si
     `holiday_off > 0` y `holiday_off + not_started = scheduled` (nadie que ya ingresó trabaja
     ese día: un feriado en un área con una sola persona por ingresar no da un 0 % falso ni un
     mínimo roto). En los dos casos `pct = null`, el día no se pinta como 0 % y no evalúa
     reglas.
   - Un grupo sin nadie en el rango no devuelve filas: nunca hay división por cero.
6. **Simulación de una ausencia ("qué pasa si"):**
   - Para `(empleado, desde, hasta, medio día, ausencia a excluir)`, la base es la grilla del
     área del empleado **sin** la ausencia excluida (la que se está editando). En la base esa
     ausencia no existe, así que no se cuenta dos veces.
   - "Después" resta el peso nuevo solo en los días en que el empleado está `working` y sin otra
     ausencia vigente.
   - Por día se informa:
     - `before` y `after` (disponibles), `pctBefore` y `pctAfter`;
     - el estado propio: `working`, `rest`, `holiday`, `not_started`, `not_planned` o
       `already_absent` (se superpone con otra ausencia: la carga va a fallar con
       `absence_overlap`, y la UI ya lo avisa);
     - `breach`, con estos valores:
       - `caused`: sin la ausencia cumplía el mínimo y con ella no;
       - `worsened`: ya estaba por debajo y baja más;
       - `null` en cualquier otro caso.
7. **Límites y forma de la respuesta:**
   - La RPC pública de la grilla devuelve **un solo `jsonb`**, no filas: una función que
     devuelve filas queda cortada en 1000 por PostgREST (`max_rows`, ver "Estado actual"), y con
     31 días eso pasa desde los 33 grupos. Las celdas van **compactas** (una tupla por día, forma
     en el modelo) para que el Worker parsee y serialice poco.
   - Grilla: hasta **62 días** por llamada y hasta **15.000 celdas** (grupos × días). Si se
     pasa, la RPC **no** tira error: devuelve `{"tooLarge": true, "cellCount": N, "groups": []}` y
     la UI pide filtrar por área o sede. Así no hace falta un código de error nuevo en
     `src/lib/people/types.ts` (`mapDbError` convierte cualquier `22xxx` en `invalid` y
     `PeopleError` solo lleva el código).
   - El tope de 15.000 es **provisorio (verificar)**: con Workers Free hay 10 ms de CPU por
     request (dato de `B15-recibos-firma-masiva.md`; el plan pago sigue pendiente en
     `PENDIENTES-USUARIO.md`). La T2 mide el costo del payload máximo y, si no entra, el
     coordinador baja el tope (una constante de la T1 y su test) antes de mergear.
   - Simulación: hasta 367 días (el máximo de una ausencia es `end_on − start_on <= 366`).
8. **Fechas:** son fechas civiles. Solo el mes inicial de la vista usa "hoy" de la empresa
   (`useOrgToday()` y `orgToday`). La función no depende de la zona horaria.

### B. Cobertura mínima por área

9. **Una regla por área** en `coverage_rules` (`unique (organization_id, department_id)`). La
   regla vive en una tabla propia y no como columna de `departments`, para no redefinir las RPCs
   de áreas de B9. Campos:
   - `min_available_pct` (1 a 100, opcional);
   - `min_available_count` (1 a 1000, opcional), con al menos uno de los dos;
   - `weekdays` (días ISO 1 a 7 en que aplica; por defecto lunes a viernes);
   - `enabled`;
   - `note` (hasta 200 caracteres, por ejemplo "Soporte necesita 2 de guardia"). La ve todo el
     que ve la cobertura, así que el formulario avisa "no pongas datos de personas ni de salud"
     (Ley 25.326, minimización).
10. **Cuándo se rompe:**
    - La regla aplica si está habilitada, el día de la semana está en `weekdays` y el día no es
      `non_working`.
    - Se rompe si `available × 100 < min_available_pct × scheduled` (comparación exacta, sin
      redondeo) o si `available < min_available_count`.
    - El mínimo por cantidad no se recorta al tamaño del área. Si el área tiene menos personas
      que el mínimo, la pantalla de configuración lo avisa ("Soporte tiene 2 personas y pediste
      mínimo 3").
11. **Sin reglas para equipos ni sedes en v1.** La vista por equipo muestra porcentajes sin
    mínimo. Ver "Fuera de alcance".
12. **Quién configura:** `absences:edit`, el mismo permiso que los tipos de ausencia. Lo leen
    quienes ven la cobertura (`calendar:view` o `absences:view`). Cada cambio escribe
    `audit_log` (`coverage_rule.saved` o `coverage_rule.deleted`, con área, umbrales, días y
    habilitada).

### C. Fechas clave

13. **`coverage_blackouts`:**
    - Campos: nombre (1 a 120 caracteres), nota opcional (hasta 500), `start_on`, `end_on` y
      `mode`. El nombre lo ven los empleados en el aviso de autoservicio (decisión 23) y la nota
      la ve quien ve la cobertura: el formulario lleva el mismo aviso de "sin datos de personas"
      que las reglas.
    - Cada fecha clave dura como mucho **31 días** (`end_on − start_on <= 30`). Para períodos más
      largos se cargan varias, y la pantalla muestra el aviso legal de la decisión 16.
    - Alcance: **toda la empresa** (`applies_to_all = true`) o una lista de áreas (tabla
      `coverage_blackout_departments`, con FKs compuestas). La RPC exige lista vacía si
      `applies_to_all` y al menos un área si no.
14. **Modo (`coverage_blackout_mode`):**
    - `warn` (por defecto): aviso al cargar (B13), al aprobar (B14) y al pedir (autoservicio de
      B14, solo con el nombre de la fecha clave).
    - `block_requests`: además, **rechaza los pedidos de autoservicio de B14** de tipos con
      `counts_against_balance = true` (vacaciones y tipos propios que descuentan saldo). Los
      demás tipos solo avisan.
    - **RRHH y los líderes nunca quedan bloqueados**: ven el aviso y confirman.
    - Crear una fecha clave **no toca** ausencias ya cargadas. La pantalla muestra cuántas hay en
      el período (solo el número).
15. **Nunca se bloquea una licencia legal.** La enfermedad (LCT art. 208) y las licencias
    especiales (art. 158) no se pueden negar. Como el bloqueo solo alcanza tipos que descuentan
    saldo, los tipos sembrados `sick` y `parental` quedan afuera, salvo que la empresa les
    active "descuenta saldo". Con B14 eso es imposible para los tipos `notice` (aviso sin
    aprobación): su plan les prohíbe `counts_against_balance`. B18 no toca la pantalla de tipos
    de ausencia.
16. **Aviso legal fijo en el formulario de fechas clave:**
    - El texto: "Una fecha clave no puede impedir que cada persona goce sus vacaciones dentro del
      período legal".
    - Contexto que la pantalla resume: art. 154 LCT reformado por la Ley 27.802, del 1/10 al
      30/4 y con al menos una temporada de verano cada tres períodos. Si el empleador no las
      otorga, el trabajador puede tomarlas (art. 157).
    - Termina con "revisalo con tu abogado". Ver "Fuentes": todo eso es **verificar** contra el
      texto oficial.
17. **Calendario:** las fechas clave son una **fuente nueva de solo lectura** en las vistas mes y
    semana, con su chip "Fechas clave". Se ven con `calendar:view`, como evento de varios días
    con el nombre, la marca "bloquea pedidos" si corresponde y las áreas en el detalle. No se
    copian a `company_events`. En el mapa de calor se ven como una banda sobre las columnas de
    esos días, en los grupos alcanzados.
18. **Quién configura:** `absences:edit`. Auditoría `coverage_blackout.created`, `.updated` y
    `.deleted`, con nombre, fechas, modo y áreas (sin la nota). Se borran de verdad: es
    configuración, no un registro de personas.

### D. Dónde se ve

19. **Mapa de calor (`CoverageHeatmap`, un solo componente):**
    - **Dónde está:**
      - tercera vista **"Cobertura"** del Calendario (`?view=coverage` en `validateSearch`, para
        poder linkearla desde B14 o Inicio);
      - pestaña **"Cobertura"** en Ausencias (`dashboard.absences.tsx`), para quien tiene
        `absences:view` y no Calendario.
    - **Datos:** un mes por vez, con anterior, siguiente y "hoy". Se pide recién al abrir la
      vista: sin precarga SSR, para no cargar el loader del Calendario.
    - **Filas y columnas:** una fila por grupo con el mínimo a la derecha del nombre ("mín.
      80 %", "mín. 2 personas") y una columna por día.
    - **Controles:** agrupar por área o equipo; filtros de área y sede.
    - **Celda:** color por tramo de disponibilidad (decisión 20), el porcentaje como texto si
      entra, y **marca de mínimo roto** (borde e ícono, no solo color). Los días no laborables
      van rayados y grises, con "Feriado" o "No laborable" en el detalle.
    - **Accesibilidad:**
      - `role="grid"`, con filas y celdas como botones con tabindex rotativo, flechas para
        moverse y Enter o Espacio para abrir el detalle;
      - `aria-label` con la frase completa ("Soporte, martes 12 de enero: 6 de 8 disponibles,
        75 %, mínimo 80 %, por debajo");
      - primera columna y encabezado fijos (sticky), con scroll horizontal.
20. **Tramos de color** (función pura `bucketFor` en `src/lib/coverage/heatmap.ts`, testeada).
    Se calculan con la razón exacta `available / scheduled`, **no** con el `pct` redondeado
    (2.499,5 de 2.500 redondea a 100,0 y no es "completo"):
    - `off`: no laborable;
    - `full`: `available = scheduled`;
    - `high`: 90 % o más;
    - `mid`: de 75 a 89,9 %;
    - `low`: de 50 a 74,9 %;
    - `critical`: menos de 50 %.

    Es una escala de un solo tono: más oscuro, menos disponibles. El texto pasa a blanco en los
    tramos oscuros, con contraste AA. El rojo se reserva para la marca de mínimo roto. Las clases
    Tailwind por tramo viven en el mismo módulo (`BUCKET_CLASS`), para que el mapa, la tira del
    diálogo y la leyenda usen lo mismo.

21. **Detalle de un día** (`CoverageDayDialog`):
    - Muestra dotación, esperados, disponibles, el mínimo y la lista de **no disponibles** de
      ese grupo y día: Ausente, Ausente medio día, Feriado o "Ingresa el {fecha}".
    - El tipo de ausencia (con su color) aparece **solo con `absences:view`**. Nunca hay notas ni
      comprobante.
    - Ofrece "Abrir legajo" solo si `canFollowLink(access, "/dashboard/records")`, con el mismo
      `navigate` que el organigrama (`/dashboard/records`, `search: { person: id }`). Es la
      opción por defecto: la T7 de B22 migra este link y deja un redirect desde la ruta vieja.
    - Solo si al correr la T4 **ya existen** `src/routes/dashboard.people.$employeeId.tsx` y
      `PATH_MODULES.people` en `src/lib/module-links.ts` (B22 mergeado), usa la ficha nueva con
      `canFollowLink(access, "/dashboard/people")`. Sin `PATH_MODULES.people` ese chequeo da
      `true` para todos y mostraría el link a quien no puede abrirlo.
    - Las personas en descanso no se listan.
22. **Aviso en la carga de ausencias (B13):**
    - **Cuándo se pide:** en `absence-dialog.tsx`, con empleado y rango válidos y cualquier tipo,
      se llama a `checkAbsenceCoverageFn` con debounce de 300 ms.
    - **El panel "Cobertura del área":** va debajo del panel de saldo. Resume los días
      `caused` y `worsened` en rangos ("12–13 y 16 de enero"), las fechas clave que se pisan, una
      **tira** con un cuadrito por día del rango (los mismos tramos y la misma marca) y, si el
      empleado tiene jefe, una línea con el equipo.
    - **Confirmación:** se pide al guardar solo si el tipo **descuenta saldo**, y en ese caso si
      hay días `caused` o `worsened` o alguna fecha clave. Es el mismo `AlertDialog` que el exceso
      de saldo: si aplican las dos, un solo diálogo con las dos razones.
    - **Tipos que no descuentan saldo** (enfermedad, licencias): solo el panel, sin clic extra,
      porque no se pueden negar.
    - **Si el chequeo falla:** el panel dice "No pudimos calcular la cobertura" y **no** bloquea
      guardar.
23. **B14** (nombres de su plan, a confirmar en la T0):
    - **Aprobación:** el mismo panel (`CoverageImpact`, variante compacta) para cada pedido en la
      pantalla de aprobación del portal (`src/routes/portal.team.tsx`) y en la pestaña
      "Solicitudes" de RRHH (`src/components/absence-requests/hr-requests-tab.tsx`).
      - Confirmación al aprobar si hay `caused`, `worsened` o fechas clave.
      - Los datos salen de `coverage_for_request` (decisión 30).
    - **Pedido de autoservicio** (`src/routes/portal.requests.tsx`): un aviso **genérico**, con
      los nombres de las fechas clave y "tu área quedaría por debajo de la cobertura mínima en
      algunos días", sin números ni nombres. Con `block_requests`, el mensaje de rechazo.
      - `belowMinimum` es un oráculo: pidiendo días sueltos, un empleado puede saber qué días su
        área está floja (no quién ni por qué). Se acepta en v1 con **rate limit** en la RPC
        (decisión 30) y queda como caso de la T9.
    - **Link por mail `/r/$token`:** sin cobertura en v1 (decisión 30).
    - Ver la T6.
24. **Inicio:** sin cambios en v1. La tarjeta "cobertura en riesgo esta semana" queda para v2.

### E. Privacidad y permisos

25. **Sin módulo nuevo:** no se toca `app_module`, `matrix_modules`, `valid_permission_matrix`
    ni `can_view_people`, que ya redefinió B13 y que otros bloques pueden volver a tocar.
    - **Leer** la grilla, el detalle, las reglas y las fechas clave: `calendar:view` o
      `absences:view` (la misma audiencia que `absences_in_range`).
    - **Simular una ausencia:** quienes escriben ausencias (`absences`, `records` o `payroll` en
      `edit`) o quienes leen la cobertura. Con B14, también el aprobador del empleado (T6).
    - **Configurar:** `absences:edit`.
26. **Los agregados nunca separan por tipo.** `absent` suma todas las ausencias juntas.
    `holiday_off` y `not_started` salen del calendario y del legajo, no de la ausencia. Así un
    número no deja inferir "enfermedad".
    - El detalle con nombres respeta B13: el tipo solo con `absences:view`, nunca notas ni
      comprobante.
    - El aviso de autoservicio (B14) no devuelve números ni nombres de otras personas.
    - En grupos chicos el porcentaje deja deducir **quién** falta, pero no **por qué**. Es lo
      mismo que hoy muestra el Calendario a esa audiencia, y se acepta.

### F. Rendimiento

27. **Se calcula en la base, por conjuntos:**
    - **Dónde:** una sola función privada `private.coverage_grid` (`security definer`, sin
      `grant`) que expande días × personas con `generate_series` y une ausencias vigentes
      expandidas y días libres.
    - **Índice:** el filtro de ausencias usa
      `daterange(a.start_on, a.end_on, '[]') && daterange(p_from, p_to, '[]')` más
      `a.cancelled_at is null`, para aprovechar el índice GiST del constraint de exclusión.
    - **Objetivo:** menos de 300 ms para 2.000 personas × 31 días en el stack local, y menos de
      500 ms para la simulación del peor caso (ausencia de 367 días en un área de 500 personas,
      que se repite con cada debounce del diálogo).
    - **Medición:** la T1 lo mide sobre datos generados y lo anota en su reporte (cómo, en la
      T1). Solo si no llega, agrega un índice en una migración del mismo rango.
28. **Cliente:**
    - Una consulta por mes visible, con `staleTime` de 60 s.
    - Las keys van **bajo la raíz de ausencias** (empiezan con `people`, `orgId`, `absences`,
      `coverage`; ver "Query keys" en el modelo). Así `useAbsenceMutations`, que invalida
      `absenceKeys.all`, las refresca sin tocar `src/lib/absences/hooks.ts`, y el cambio de
      usuario las descarta junto con el resto de `people`.
    - Las reglas y las fechas clave se invalidan con sus propias mutaciones.

### G. Costuras con B17 y B14 (lo que todavía no existe en el código)

Los dos bloques están **planificados** (B14 en `docs/plan/B14-autoservicio-ausencias.md`, con
migraciones `20270101…`; B17 en `docs/plan/B17-feriados-convenios.md`, con migraciones
`20270104…`), pero no hay nada de ellos en `develop`. Lo que sigue usa los nombres de sus planes
al 5/12, y la T0 los confirma contra el código mergeado.

29. **Jornada y feriados (B17):**
    - **La función:** `private.coverage_off_days` (firma completa en el modelo de datos). Devuelve
      una tabla con `employee_id`, `day` y `reason`, y es de **B18**.
    - **Qué devuelve:** como mucho una fila por persona y día. `reason` es `rest`, `holiday` u
      `org_day_off`. Si coinciden, gana `rest` (un feriado en domingo no cambia nada).
    - **v1 (T1):** solo `rest` para sábado y domingo de todos los empleados.
    - **Con B17 mergeado (T7):** se redefine para **delegar** en las funciones de B17, sin copiar
      sus reglas:
      - `holiday` y `org_day_off` salen de `private.employee_days_off` (`scope = 'company'` →
        `org_day_off`; el resto → `holiday`). La resolución de sede, provincia, país por defecto
        de la empresa, días no laborables observados y días del gremio es de B17.
      - `rest` sale de los días que **no** están en `business_weekdays` del convenio de la
        persona (`private.employee_agreement(p_org, e.id, p_to)` → `labor_agreements`). Se
        resuelve **una vez por persona** (al último día del rango), no por día: si el convenio
        cambia en medio del rango, el rango usa el del final. Se acepta en v1.
    - B17 no redefine esta función (lo dice su plan). Si su contrato cambia, lo ajusta esta T7.
30. **Pedidos y aprobación (B14):**
    - **Funciones privadas, sin `grant` y sin chequeo de permisos**, para que las RPCs de B14
      (`security definer`) las llamen con su propio modelo de permisos:
      - `private.coverage_grid`;
      - `private.coverage_absence_impact`;
      - `private.coverage_blocking_blackouts`.
    - **Pendientes:** según su plan (decisión 7), B14 guarda los pedidos en una **tabla
      propia**, `absence_requests`, con `status` `pending`, `approved`, `rejected`, `withdrawn`
      o `cancelled`. Al aprobar crea la fila en `absences` con `request_id`.
      - El CTE `eff` **no cambia**: un pedido pendiente no es una ausencia.
      - La T6a suma la columna `pending` de la grilla desde `absence_requests` con
        `status = 'pending'` (mismo peso de medio día). Es un dato informativo que nunca entra
        en `available`.
      - `pending` se devuelve solo a quien tiene `absences:view` o es el aprobador vigente;
        para el resto es 0.
    - **Quién conecta el bloqueo:** el rechazo `P0001 'blackout_blocked'` va en
      `submit_absence_request` y en `update_absence_request` (un pedido pendiente que se mueve
      a una fecha clave).
      - Si **B18 se mergea primero**, la T4 de B14 llama a `private.coverage_blocking_blackouts`
        desde esas dos RPCs (su plan ya lo dice, sección "Dependencias", B18).
      - Si **B14 se mergea primero**, la T6a hace la conexión.
    - **Todo lo demás de la integración es siempre de B18 (T6):** `pending`,
      `coverage_for_request`, `coverage_request_notice`, el mapeo de `blackout_blocked` en la UI
      y las inserciones en las pantallas de B14. La T6 corre recién cuando B14 está en `main`:
      si B18 se mergea antes, la T6 queda como **seguimiento de B18** en su propia rama
      (`feat/b18-coverage-b14`) y la T10 lo anota en `docs/plan/README.md`. B14 no la absorbe:
      su plan solo conecta el bloqueo.
    - **Aprobadores sin membresía:** el aprobador de B14 puede ser una **cuenta de portal** (sin
      membresía, con `requirePortal`), así que no pasa por `requireModule`. Para ellos hay una
      RPC **atada al pedido**, `coverage_for_request`. El empleado, las fechas y el tipo salen
      del pedido, no de parámetros, así un líder no puede sondear la cobertura de otras áreas.
      - **La pueden llamar:** el aprobador vigente (el `approver_employee_id` de la asignación
        abierta en `absence_request_assignments` coincide con `private.current_employee`), o
        quien tiene `absences:view` o escribe ausencias.
      - **El aviso de autoservicio:** `coverage_request_notice` toma el empleado de
        `private.current_employee` y nunca de un parámetro. Lleva rate limit por usuario
        (`private.rate_limit_hit('cov:notice:' || auth.uid(), 60, 600)`; por eso es `volatile`)
        y solo acepta tipos de autoservicio vigentes (`self_service <> 'hr_only'`, sin archivar).
      - **Lint (chequeo 6):** `coverage_request_notice` no llama a `can_access`, `has_role` ni
        `require_access` (el empleado de portal no tiene membresía), así que necesita una línea
        en `sec_porg_exceptions` de `00_security_lint.test.sql`, salvo que B14 haya cambiado el
        chequeo para aceptar `private.current_employee`. El plan de B14 lo hace en su T1 (amplía
        el chequeo 6): con el orden recomendado (B14 antes que B18) la línea no hace falta; la T0
        lo confirma. `coverage_for_request` sí llama a `can_access`, pero tiene que dar `42501`
        **antes** de leer el pedido cuando quien llama no tiene vínculo ni permiso (chequeo 7).
    - **Link de aprobación por mail (`/r/$token`):** sin cobertura en v1. Es una página pública
      por token, y sumar agregados del área obligaría a redefinir `absence_action_resolve` de
      B14. La página puede linkear "Ver cobertura en HUMA" (decisión tuya).

## Modelo de datos (borrador para la T0)

Una sola migración base, `20270105000000_coverage.sql`. Los enums son **tipos nuevos** (no
valores agregados a un enum existente), así que pueden ir en la misma migración que los usa.
Todas las tablas llevan:

- `organization_id` (FK con `on delete cascade`) y FKs compuestas;
- `enable` + `force row level security`, con solo políticas de `select`;
- trigger `private.set_updated_at()` (solo las que tienen `updated_at`; la tabla de áreas de una
  fecha clave no lo tiene: se reemplaza borrando e insertando);
- el trigger existente `private.absences_same_org()` para "no cambiar de organización" (se
  **reusa**, no se redefine);
- `revoke all ... from public, anon, authenticated, service_role` y después
  `grant select ... to authenticated, service_role`, como en B13.

**Datos existentes:** no hay nada que migrar. Las tablas nacen vacías y sin reglas el mapa
igual funciona (porcentajes sin mínimo). **Vuelta atrás:** las migraciones no se revierten; si
hubiera que sacar B18, una migración nueva hace `drop` de sus funciones y tablas (solo se pierde
configuración, ningún dato de personas) y la UI se saca en el mismo PR.

```text
create type public.coverage_blackout_mode as enum ('warn', 'block_requests');
create type public.coverage_group_kind as enum ('department', 'manager');

coverage_rules
  id uuid pk default gen_random_uuid(),
  organization_id uuid not null → organizations on delete cascade,
  department_id uuid not null,
  min_available_pct smallint null check (min_available_pct between 1 and 100),
  min_available_count smallint null check (min_available_count between 1 and 1000),
  weekdays smallint[] not null default '{1,2,3,4,5}'
    check (cardinality(weekdays) between 1 and 7 and weekdays <@ '{1,2,3,4,5,6,7}'::smallint[]),
  enabled boolean not null default true,
  note text null check (note is null or length(note) <= 200),
  created_by / updated_by uuid → auth.users on delete set null,
  created_at / updated_at timestamptz not null default now(),
  unique (organization_id, id),
  constraint coverage_rules_org_department unique (organization_id, department_id),
  foreign key (organization_id, department_id) → departments (organization_id, id) on delete cascade,
  check (min_available_pct is not null or min_available_count is not null)
  índices de created_by y updated_by (como en coverage_blackouts); la RPC guarda weekdays sin
  repetidos y ordenado
  select: private.can_access(org, 'absences', 'view') or private.can_access(org, 'calendar', 'view')

coverage_blackouts
  id uuid pk, organization_id (FK cascade),
  name text not null check (length(trim(name)) between 1 and 120),
  note text null check (note is null or length(note) <= 500),
  start_on date not null, end_on date not null,
  mode public.coverage_blackout_mode not null default 'warn',
  applies_to_all boolean not null default true,
  created_by / updated_by, created_at / updated_at,
  unique (organization_id, id),
  constraint coverage_blackouts_range check (end_on >= start_on and end_on - start_on <= 30)
  index (organization_id, start_on); índices de created_by y updated_by (lint de FKs)
  select: ídem coverage_rules

coverage_blackout_departments
  organization_id uuid not null, blackout_id uuid not null, department_id uuid not null,
  primary key (organization_id, blackout_id, department_id),   -- sirve también a la FK de la fecha clave
  foreign key (organization_id, blackout_id) → coverage_blackouts (organization_id, id) on delete cascade,
  foreign key (organization_id, department_id) → departments (organization_id, id) on delete cascade
  index (organization_id, department_id)
  select: ídem
```

**Funciones privadas**: `security definer` con `set search_path = ''`, sin chequeo de permisos
(solo las llaman las RPCs públicas y las de B14) y con
`revoke all ... from public, anon, authenticated, service_role`.

```text
private.coverage_off_days(p_org uuid, p_from date, p_to date, p_employees uuid[] default null)
  returns table (employee_id uuid, day date, reason text)            -- decisión 29; v1: rest sáb/dom

private.coverage_grid(p_org uuid, p_from date, p_to date,
    p_kind public.coverage_group_kind default 'department',
    p_department uuid default null, p_location uuid default null,
    p_manager uuid default null, p_exclude_absence uuid default null)
  returns table (group_id uuid, group_name text, day date,
    planned integer, scheduled integer, holiday_off integer, not_started integer,
    absent numeric(7,1), pending numeric(7,1),         -- pending = 0 hasta la T6
    available numeric(7,1), pct numeric(5,1),           -- pct null si non_working
    non_working text,                                   -- null | 'rest' | 'holiday'
    rule_id uuid, rule_applies boolean, breached boolean)
  -- valida p_to >= p_from y p_to - p_from <= 366 (el límite de 62 días lo pone la RPC pública)
  -- devuelve filas porque solo la llaman otras funciones SQL (PostgREST nunca la expone, así que
  -- max_rows no la afecta); la RPC pública la empaqueta en jsonb

private.coverage_absence_impact(p_org uuid, p_employee uuid, p_start date, p_end date,
    p_half_day public.absence_half_day, p_type uuid default null,
    p_exclude_absence uuid default null)
  returns jsonb                                          -- forma abajo

private.coverage_blocking_blackouts(p_org uuid, p_employee uuid, p_type uuid,
    p_start date, p_end date)
  returns uuid[]   -- fechas clave block_requests que se pisan con el rango, del área del
                   -- empleado (o de toda la empresa), solo si el tipo descuenta saldo; si no, '{}'
```

Esqueleto de `private.coverage_grid`. La T1 lo puede ajustar, pero respeta la cuenta de la
sección A:

```sql
with days as (
  select d::date as day from generate_series(p_from, p_to, interval '1 day') g(d)
),
people as (
  select e.id, e.hire_date, e.exit_date,
         case p_kind when 'department' then e.department_id else e.manager_id end as group_id
  from public.employees e
  where e.organization_id = p_org
    and (e.exit_date is null or e.exit_date > p_from)
    and (p_department is null or e.department_id = p_department)
    and (p_location is null or e.location_id = p_location)
    and (p_manager is null or e.manager_id = p_manager)
    and (p_kind = 'department' or e.manager_id is not null)
),
pd as (
  select p.id, p.group_id, p.hire_date, d.day
  from people p join days d on (p.exit_date is null or p.exit_date > d.day)
),
off as (
  select o.employee_id, o.day, o.reason
  from private.coverage_off_days(p_org, p_from, p_to, array(select id from people)) o
),
eff as (  -- ÚNICO lugar que decide qué ausencia cuenta (decisión 4); los pedidos de B14 no pasan por acá
  select a.employee_id, a.start_on, a.end_on, a.half_day
  from public.absences a
  where a.organization_id = p_org
    and a.cancelled_at is null
    and daterange(a.start_on, a.end_on, '[]') && daterange(p_from, p_to, '[]')
    and (p_exclude_absence is null or a.id <> p_exclude_absence)
),
ad as (
  select x.employee_id, d.day,
         case when (x.half_day in ('start', 'both') and d.day = x.start_on)
                or (x.half_day in ('end', 'both') and d.day = x.end_on) then 0.5 else 1.0 end as w
  from eff x join days d on d.day between x.start_on and x.end_on
),
st as (
  select pd.group_id, pd.day,
         case when o.reason = 'rest' then 'rest'
              when o.reason in ('holiday', 'org_day_off') then 'holiday'
              when pd.hire_date > pd.day then 'not_started'
              else 'working' end as status,
         coalesce(ad.w, 0) as w
  from pd
  left join off o on o.employee_id = pd.id and o.day = pd.day
  left join ad on ad.employee_id = pd.id and ad.day = pd.day
)
-- agg: count(*) planned; count(*) filter (status <> 'rest') scheduled;
--      count(*) filter (status = 'holiday') holiday_off; ... sum(w) filter (status = 'working') absent
-- después: available, non_working, pct, nombre del grupo (departments.name o employees.full_name
-- del jefe) y join con coverage_rules solo si p_kind = 'department' (decisiones 5 y 10).
```

Forma del `jsonb` de `private.coverage_absence_impact`. La T2 la valida con zod al recibirla:

```json
{
  "departmentId": "uuid",
  "departmentName": "Soporte",
  "rule": { "minAvailablePct": 90, "minAvailableCount": null, "weekdays": [1, 2, 3, 4, 5] },
  "days": [
    {
      "day": "2027-03-02",
      "scheduled": 10,
      "before": 9,
      "after": 8,
      "pctBefore": 90.0,
      "pctAfter": 80.0,
      "pending": 0,
      "nonWorking": null,
      "own": "working",
      "ruleApplies": true,
      "breach": "caused"
    }
  ],
  "causedDays": 1,
  "worsenedDays": 0,
  "team": {
    "managerId": "uuid",
    "managerName": "Ana Pérez",
    "days": [{ "day": "2027-03-02", "scheduled": 4, "before": 4, "after": 3 }]
  },
  "blackouts": [
    {
      "id": "uuid",
      "name": "Cierre contable",
      "startOn": "2027-03-01",
      "endOn": "2027-03-03",
      "mode": "warn",
      "blocksThisType": false
    }
  ],
  "blocked": false
}
```

- `rule` y `team` pueden ser `null`.
- `own` es `working | rest | holiday | not_started | not_planned | already_absent`.
- `breach` es `caused | worsened | null`. En el ejemplo, la regla del 90 % se cumple antes
  (9 de 10) y se rompe después (8 de 10).
- `pending` (por día) son los pedidos pendientes de otras personas del área (B14). Vale 0
  hasta la T6a, y siempre 0 para quien no tiene `absences:view` ni es el aprobador vigente
  (`check_absence_coverage` llamado con solo `calendar:view` o solo `records:edit` devuelve 0).
  No entra en `before` ni en `after`.
- `blocked` es verdadero si alguna fecha clave `block_requests` se pisa y el tipo (`p_type`)
  descuenta saldo. Sin `p_type`, es `false`.
- Si el empleado no es de la empresa, error `P0002`.

**RPCs públicas**: `security definer` con `set search_path = ''`,
`revoke ... from public, anon, service_role` y `grant execute ... to authenticated`. El orden es el de siempre: permiso → filas
dentro de la empresa → escritura → `audit_log` en la misma transacción.

- **Primera línea de cada RPC: el permiso**, antes de validar fechas, jsonb o ids. Lo exige el
  chequeo 7 de `00_security_lint.test.sql` (dueño de otra empresa con todo `null` → `42501`).
- Cada RPC con `p_org` llama a `private.can_access`, `private.has_role` o
  `private.require_access` en su propio cuerpo (chequeo 6). Si el permiso se arma con una
  función auxiliar propia, igual hay que llamar a una de esas tres en el cuerpo de la RPC.
- Las de lectura son `stable`, salvo `coverage_request_notice` (`volatile` por el rate limit).

```text
-- configuración (absences:edit)
upsert_coverage_rule(p_org, p_department, p_rule jsonb, p_ip inet default null) returns uuid
  -- p_rule = {minAvailablePct?, minAvailableCount?, weekdays, enabled, note?}; claves desconocidas
  -- → 22023; área de otra empresa → P0002; área archivada solo si la regla ya existía; upsert por
  -- (organization_id, department_id); audit 'coverage_rule.saved' (sin note).
delete_coverage_rule(p_org, p_department, p_ip inet default null)
  -- audit 'coverage_rule.deleted'; inexistente → P0002.
upsert_coverage_blackout(p_org, p_id uuid /* null crea */, p_blackout jsonb, p_ip) returns uuid
  -- p_blackout = {name, note?, startOn, endOn, mode, departmentIds: uuid[]} (vacío = toda la
  -- empresa; hasta 100 áreas, todas de la empresa); reemplaza las áreas; máx. 500 fechas clave
  -- por empresa; audit 'coverage_blackout.created' | '.updated' (nombre, fechas, modo, áreas).
delete_coverage_blackout(p_org, p_id, p_ip inet default null)
  -- audit 'coverage_blackout.deleted' (nombre y fechas).

-- lectura
coverage_by_day(p_org, p_from date, p_to date,
    p_kind public.coverage_group_kind default 'department',
    p_department uuid default null, p_location uuid default null)
  returns jsonb (forma abajo, decisión 7)                        calendar:view | absences:view
  -- 1) permiso; 2) valida 0 <= p_to - p_from <= 61 (62 días) → si no, 22023; 3) cuenta los grupos
  -- (distintos group_id de las personas filtradas) × días ANTES de calcular y si > 15000 devuelve
  -- {"tooLarge": true, "cellCount": N, "groups": []}; 4) si no, arma el jsonb desde
  -- private.coverage_grid. pending = 0 si el que llama no tiene absences:view.
coverage_day_detail(p_org, p_day date, p_kind public.coverage_group_kind, p_group uuid)
  returns table (employee_id uuid, employee_name text,
    status text /* 'absent' | 'half_absent' | 'holiday' | 'not_started' */,
    hire_date date, type_key text, type_name text, type_color text) calendar:view | absences:view
  -- solo las personas NO disponibles de ese grupo y día; tipo solo con absences:view (si no,
  -- null); hire_date solo para not_started; nunca notas ni comprobante; máx. 1000 filas.
check_absence_coverage(p_org, p_employee uuid, p_start date, p_end date,
    p_half_day public.absence_half_day default 'none', p_type uuid default null,
    p_exclude_absence uuid default null) returns jsonb
  -- permiso: require_access(org, {absences, records, payroll}, 'edit') o
  -- can_access(org, calendar|absences, 'view'); devuelve private.coverage_absence_impact.

-- con B14 (T6a; nombres de tablas y helpers según el plan de B14, a confirmar en la T0)
coverage_for_request(p_org, p_request uuid) returns jsonb
  -- empleado, fechas, medio día y tipo salen de absence_requests (status = 'pending');
  -- permiso: aprobador vigente (private.current_employee(p_org) = approver_employee_id de la
  -- asignación con ended_at null), absences:view o escritores; si no, 42501. Devuelve el
  -- impacto, con pending de otros pedidos del área.
  -- orden: v_emp := current_employee(p_org); v_staff := can_access/require_access; si v_emp es
  -- null y no v_staff → 42501 (antes de leer el pedido); pedido inexistente o de otra empresa →
  -- P0002 solo para v_staff, 42501 para el resto (no confirma que el id exista); no pending → 22023.
coverage_request_notice(p_org, p_type uuid, p_start date, p_end date,
    p_half_day public.absence_half_day default 'none') returns jsonb          volatile
  -- empleado = private.current_employee(p_org) (sin vínculo → 42501, primera línea); después el
  -- rate limit (60 por 10 min por usuario; excedido → P0001 'rate_limited', la UI oculta el
  -- aviso); tipo de la empresa, sin archivar y con self_service <> 'hr_only' (si no, 22023);
  -- rango como el de una ausencia (<= 366 días). Devuelve solo
  -- {blackouts: [{name, startOn, endOn, mode}], belowMinimum: boolean, blocked: boolean};
  -- belowMinimum = algún día del impacto con breach 'caused' o 'worsened'; blocked = el de
  -- private.coverage_absence_impact. Necesita la línea en sec_porg_exceptions (decisión 30).
```

Forma del `jsonb` de `coverage_by_day` (compacta, decisión 7; la T0 la fija y la T2 la valida con
zod):

```json
{
  "from": "2027-03-01",
  "to": "2027-03-02",
  "kind": "department",
  "tooLarge": false,
  "cellCount": 2,
  "groups": [
    {
      "id": "uuid",
      "name": "Soporte",
      "ruleId": "uuid",
      "cells": [[10, 10, 0, 0, 1.0, 0, 9.0, 90.0, null, true, false], null]
    }
  ]
}
```

- `groups[].cells` tiene **una entrada por día** desde `from`, en orden (largo = días del
  rango). `null` = ese día el grupo no tiene a nadie en la dotación.
- Cada tupla, en este orden: `planned`, `scheduled`, `holidayOff`, `notStarted`, `absent`,
  `pending`, `available`, `pct` (`null` si no laborable), `nonWorking` (`null`, `"rest"` o
  `"holiday"`), `ruleApplies`, `breached`.
- `ruleId` es `null` sin regla o con `kind = 'manager'`. Los datos de la regla salen de
  `coverage_rules` en el servicio (decisión 9).
- Con `tooLarge: true`, `groups` va vacío y `cellCount` dice cuántas celdas se pidieron.
- Grupos ordenados por nombre y después por id, así la respuesta es estable.

**Server functions** (patrón B13: `src/lib/coverage.functions.ts`, `src/server/coverage/service.ts`
y `src/lib/coverage/{types,schemas,queries,hooks}.ts`):

| Server function            | Guarda en el servidor (antes de la RPC)                                                                                                                       | RPC o tabla                                                                                                                                                                                                                                                                            |
| -------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `getCoverageGridFn`        | `requireModule(session, ["calendar", "absences"], "view")`                                                                                                    | `coverage_by_day` (jsonb compacto, se pasa tal cual: el servidor valida solo la estructura de arriba, no cada celda) + `coverage_rules` + fechas clave del rango (lectura con RLS), en una sola respuesta                                                                              |
| `getCoverageDayDetailFn`   | ídem                                                                                                                                                          | `coverage_day_detail`                                                                                                                                                                                                                                                                  |
| `checkAbsenceCoverageFn`   | `requireModule(session, "member", "view")` y después `meets(WRITERS, "edit") \|\| meets(["calendar", "absences"], "view")`; si no, `PeopleError("forbidden")` | `check_absence_coverage`, con la respuesta validada por zod                                                                                                                                                                                                                            |
| `listCoverageRulesFn`      | `["absences", "calendar"]`, `view`                                                                                                                            | Todas las áreas (`departments` con `archived_at`, RLS) con su regla o `null` y su dotación actual (empleados con `exit_date` nula o posterior a hoy de la empresa, igual que `planned`), para la tabla y el aviso de la decisión 10. `useOrgCatalog()` no sirve: no trae `archived_at` |
| `saveCoverageRuleFn`       | `["absences"]`, `edit`                                                                                                                                        | `upsert_coverage_rule`                                                                                                                                                                                                                                                                 |
| `deleteCoverageRuleFn`     | `["absences"]`, `edit`                                                                                                                                        | `delete_coverage_rule`                                                                                                                                                                                                                                                                 |
| `listCoverageBlackoutsFn`  | `["absences", "calendar"]`, `view`                                                                                                                            | `coverage_blackouts` + `coverage_blackout_departments` (RLS), con filtro opcional `from` / `to` y `fetchAllPages` (`src/server/people/roster.ts`): las áreas pueden pasar de 1000 filas                                                                                                |
| `saveCoverageBlackoutFn`   | `["absences"]`, `edit`                                                                                                                                        | `upsert_coverage_blackout`                                                                                                                                                                                                                                                             |
| `deleteCoverageBlackoutFn` | `["absences"]`, `edit`                                                                                                                                        | `delete_coverage_blackout`                                                                                                                                                                                                                                                             |

`WRITERS = ["absences", "records", "payroll"]`, como en `src/lib/absences.functions.ts`. Los
errores pasan por `failDb` / `PeopleError`, como en B13. "Demasiadas celdas" **no** es un error:
viaja como `tooLarge: true` en la respuesta (decisión 7), así que no se toca
`PEOPLE_ERROR_STATUS` ni `src/server/people/errors.ts`. Toda lectura de tablas con RLS que pueda
pasar de 1000 filas usa `fetchAllPages`.

**Tipos TS** (`src/lib/coverage/types.ts`):

- `CoverageGroupKind = "department" | "manager"`.
- `CoverageCellTuple`: la tupla de 11 posiciones del jsonb (orden en la forma de arriba).
- `CoverageCell`: `day`, `planned`, `scheduled`, `holidayOff`, `notStarted`, `absent`,
  `pending`, `available`, `pct: number | null`, `nonWorking: "rest" | "holiday" | null`,
  `ruleApplies`, `breached`. Se arma **en el cliente** con `expandCell(tuple, day)`
  (`heatmap.ts`), que valida largo y tipos y tira error si no cierran.
- `CoverageRule`: `id`, `departmentId`, `departmentName`, `minAvailablePct`,
  `minAvailableCount`, `weekdays`, `enabled`, `note`, `headcount`.
- `CoverageDepartmentRow` (lo que devuelve `listCoverageRulesFn`): `departmentId`,
  `departmentName`, `archived`, `headcount`, `rule: CoverageRule | null`.
- `CoverageBlackout`: `id`, `name`, `note`, `startOn`, `endOn`, `mode`, `appliesToAll`,
  `departmentIds`.
- `CoverageGrid` (respuesta del servidor): `from`, `to`, `kind`, `tooLarge`, `cellCount`,
  `groups` y `blackouts: CoverageBlackout[]`. Cada grupo es `{ id, name, rule, cells }`, con
  `rule: CoverageRule | null` y `cells: (CoverageCellTuple | null)[]`.
- `CoverageImpact`: la forma del jsonb.
- `CoverageDayPerson`: una fila del detalle.

**Query keys** (`src/lib/coverage/queries.ts`, decisión 28):

```text
coverageKeys.grid(orgId, from, to, kind, departmentId, locationId)
  = ["people", orgId, "absences", "coverage", "grid", from, to, kind, departmentId ?? null, locationId ?? null]
coverageKeys.day(orgId, day, kind, groupId)  = ["people", orgId, "absences", "coverage", "day", ...]
coverageKeys.check(orgId, employeeId, startOn, endOn, halfDay, typeId, excludeId)
                                             = ["people", orgId, "absences", "coverage", "check", ...]
coverageKeys.rules(orgId)                    = ["people", orgId, "absences", "coverage", "rules"]
coverageKeys.blackouts(orgId)                = ["people", orgId, "absences", "coverage", "blackouts"]
```

## Tareas

Las tareas T0, T1, T6a y T7 llevan esfuerzo **alto** porque son migraciones con RLS o un contrato
(regla 3 del README), y la T9 también, porque es la revisión de seguridad. No se bajan.

### T0. Contrato — esfuerzo alto

Escribir `docs/B18-DESIGN.md` contra el código del momento, sin código. Tiene que fijar:

- Nombres finales, firmas, columnas y la forma exacta del jsonb.
- **Estado de B14** (su plan dice: `absence_requests` aparte, `absence_request_assignments`,
  `private.current_employee`, `submit_absence_request`, `update_absence_request`,
  `decide_absence_request`, `portal.team.tsx`, `portal.requests.tsx` y `hr-requests-tab.tsx`).
  Confirmar contra el código mergeado:
  - los nombres reales de esas tablas, RPCs y archivos;
  - cómo se arma el permiso de "aprobador vigente";
  - si sus RPCs de pedido ya llaman a `private.coverage_blocking_blackouts`;
  - cómo valida la sesión de portal (`requirePortal`) para la server function de la T6b;
  - cómo resolvió B14 el chequeo 6 de `00_security_lint` para sus RPCs de portal (excepción por
    función o chequeo que acepta `private.current_employee`), para copiar lo mismo en
    `coverage_request_notice`;
  - cómo mapea B14 los errores `P0001` de sus RPCs en la UI del portal, para sumar
    `blackout_blocked` en la T6b con el mismo patrón.
- **Estado de B17** (su plan ya está: decisión 24 y modelo, ver "Estado actual"): confirmar contra
  el código mergeado las firmas de `private.employee_days_off`, `private.org_days_off` y
  `private.employee_agreement`, los valores de `scope`, la columna `business_weekdays` y si B17
  agregó una variante por conjunto de personas (si existe, la T7 la usa en vez de una llamada por
  persona).
- Si alguna tarea de UI cambió de archivo (B14, B17 y B22 tocan `dashboard.calendar.tsx`,
  `record-absences.tsx` o el legajo).
- La **lista de archivos exclusivos por tarea**, confirmando la de abajo.

**Aceptación:** cada firma de este archivo aparece confirmada o corregida en el documento, con
el motivo.

### T1. Migración base y pgTAP — esfuerzo alto (no bajar)

**Archivos:**

- `supabase/migrations/20270105000000_coverage.sql`
- `supabase/tests/database/b18_coverage_rls.test.sql`
- `supabase/tests/database/b18_coverage_math.test.sql`

**Contenido:** enums, las tres tablas, RLS, triggers, `private.coverage_off_days` (v1),
`private.coverage_grid`, `private.coverage_absence_impact`,
`private.coverage_blocking_blackouts` y las siete RPCs públicas, con sus `revoke` y `grant`. Los
tests siguen el estilo de `b13_absences.test.sql` (`pg_temp.login`, organizaciones y membresías
propias, `test.run`).

**Ojo con el lint:** las siete RPCs entran solas en el chequeo 7 de `00_security_lint.test.sql`
(dueño de otra empresa con todo `null` → `42501`). Ninguna necesita excepción: si alguna falla,
el arreglo es mover el permiso a la primera línea, no tocar el lint.

**`b18_coverage_rls.test.sql`:**

1. Las tres tablas con RLS habilitado y forzado, sin `insert`, `update` ni `delete` para
   `authenticated`.
2. `select` sobre reglas y fechas clave:
   - usuario de la org 1 con `calendar:view` ve las de la org 1 y 0 de la org 2;
   - con solo `home:view` ve 0;
   - con `absences:view` las ve.
3. `upsert_coverage_rule`:
   - funciona con `absences:edit` y con owner;
   - falla con `absences:view`, con `records:edit` y con `payroll:edit` (`42501`);
   - área de otra empresa → `P0002`;
   - los dos umbrales nulos → `22023`;
   - `weekdays` vacío, `{0}` u `{8}` → `22023`;
   - clave desconocida → `22023`;
   - el segundo upsert actualiza la misma fila (sigue habiendo una por área).
4. `upsert_coverage_blackout`:
   - área de otra empresa → `P0002`;
   - `endOn < startOn` → `22023`;
   - 31 días (`end_on − start_on = 30`) se acepta; 32 días → `22023`;
   - modo inválido → `22023`;
   - `departmentIds` vacío deja `applies_to_all = true` y sin filas hijas;
   - editar reemplaza las áreas;
   - `delete_coverage_blackout` borra la fecha clave y sus áreas.
5. Auditoría: `coverage_rule.saved`, `coverage_rule.deleted`, `coverage_blackout.created`,
   `.updated` y `.deleted` con el actor correcto, **sin** la nota.
6. Las funciones `private.coverage_*` no son ejecutables por `authenticated` ni por `anon`
   (`has_function_privilege` falso).
7. `coverage_by_day`:
   - funciona con `calendar:view` y con `absences:view`;
   - falla con solo `home:view` y con solo `records:edit` (`42501`);
   - `anon` no puede ejecutarla;
   - 63 días → `22023`;
   - `p_to < p_from` → `22023`;
   - grilla de más de 15.000 celdas (250 áreas con una persona cada una × 62 días, creadas con
     `generate_series`) → **sin error**, `tooLarge = true`, `cellCount = 15500` y `groups` vacío;
   - con 40 áreas × 31 días (1.240 celdas) devuelve los 40 grupos con 31 entradas cada uno
     (solo forma: pgTAP llama a SQL directo y `max_rows` lo aplica PostgREST, así que el corte se
     prueba en la aceptación de la T2);
   - `pg_get_function_result` es `jsonb`;
   - con todo `null` y un usuario de otra empresa → `42501` (lo mismo que el chequeo 7 del lint).
8. `coverage_day_detail`:
   - con `calendar:view` devuelve `type_key`, `type_name` y `type_color` nulos;
   - con `absences:view` los devuelve;
   - el resultado no tiene columna de notas (`pg_get_function_result` no contiene `notes`).
9. `check_absence_coverage`:
   - funciona con `records:edit` (escritor) y con `calendar:view`;
   - falla con solo `home:view`;
   - empleado de otra empresa → `P0002`;
   - llamada con solo `records:edit` y con solo `calendar:view`: el texto del jsonb no contiene
     claves de tipo (`type`, `typeKey`, `typeName`) ni nombres de empleados, salvo
     `managerName`, y `pending` es 0 en todos los días.
10. Aislamiento: la grilla de la org 1 nunca cuenta empleados ni ausencias de la org 2, aunque
    se pase un área de la org 2 (`groups` vacío).

**`b18_coverage_math.test.sql`:** semana del lunes 1 de marzo de 2027, un área A con 10
personas. La cuenta se prueba llamando a `private.coverage_grid` como `postgres` (sin login); un
caso aparte compara una celda de `coverage_by_day` con la misma fila de la grilla, para fijar el
orden de la tupla.

| Caso                                                                                            | Resultado esperado                                                                                   |
| ----------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------- |
| Día hábil sin ausencias                                                                         | 10/10, `pct` 100                                                                                     |
| Una ausencia de día completo                                                                    | `available` 9, 90,0                                                                                  |
| Medio día (`start`, un solo día)                                                                | `absent` 0,5, 9,5, 95,0                                                                              |
| Lunes a miércoles con `half_day = 'both'`                                                       | 0,5 / 1 / 0,5                                                                                        |
| Sábado 6                                                                                        | `scheduled` 0, `non_working = 'rest'`, `pct` nulo, `breached` falso aunque la regla incluya el día 6 |
| Ausencia de viernes a lunes                                                                     | sábado y domingo sin efecto                                                                          |
| `hire_date` 3 de marzo                                                                          | 1 y 2 de marzo: `not_started` 1, 9/10; desde el 3, disponible                                        |
| `exit_date` 2 de marzo                                                                          | cuenta el 1 y no el 2 (`planned` 9 el día 2)                                                         |
| Ausencia anulada                                                                                | no cuenta                                                                                            |
| `p_exclude_absence`                                                                             | la saca                                                                                              |
| Regla del 90 % con 8,5 disponibles                                                              | rota                                                                                                 |
| Regla del 85 % con 8,5                                                                          | no rota (igualdad exacta)                                                                            |
| `min_available_count` 9 con 8,5                                                                 | rota                                                                                                 |
| `weekdays {1,2,3}`                                                                              | el jueves `rule_applies` falso                                                                       |
| Regla deshabilitada                                                                             | `rule_applies` falso                                                                                 |
| Agrupar por jefe (M con 3 reportes)                                                             | `group_name` es el nombre de M; los que no tienen jefe no aparecen                                   |
| Filtro por sede                                                                                 | solo cuenta esa sede                                                                                 |
| Feriado parcial (redefinir `coverage_off_days` dentro de la transacción: 3 de 10 con `holiday`) | 7/10, 70,0                                                                                           |
| Feriado total                                                                                   | `non_working = 'holiday'`                                                                            |
| Feriado con 9 en `holiday` y 1 `not_started` sin fila en `coverage_off_days` (área de 10)       | `non_working = 'holiday'`, `pct` nulo, sin mínimo roto                                               |
| `coverage_off_days` (v1) sobre 2 personas y 2 semanas                                           | como mucho una fila por persona y día; solo sábados y domingos                                       |

Redefinir `coverage_off_days` dentro del test sirve porque el test corre en `begin ... rollback`.
La redefinición va antes de cualquier `pg_temp.login` (necesita el rol `postgres`), con la misma
firma y con `security definer set search_path = ''`.

**Casos de simulación** (`check_absence_coverage` como escritor, regla del 90 %, otra persona
ausente el martes):

- el martes queda en 9 → 8 con `breach` `caused`;
- un día que ya estaba en 80 % → `worsened`;
- sábado → `own = 'rest'` y sin impacto;
- medio día → resta 0,5;
- con `p_exclude_absence` la ausencia editada no se cuenta dos veces;
- superposición con otra ausencia propia → `own = 'already_absent'`;
- `team` con los reportes del mismo jefe;
- fechas clave: una de toda la empresa aparece; la de otra área no aparece; `block_requests` con
  el tipo `vacation` da `blocked = true` y con `sick` da `blocked = false`;
- `private.coverage_blocking_blackouts` devuelve los mismos ids.

**Rendimiento:** en el stack privado, generar 2.000 empleados (10 áreas, uno de cada 10 con
jefe) y 3.000 ausencias en una empresa de prueba. Después:

- **Tiempo:** con `	iming on` en `psql`, logueado como owner (`set local role authenticated` y
  `request.jwt.claims`), correr `select public.coverage_by_day(...)` para 31 días por área y por
  jefe, y `select public.check_absence_coverage(...)` con una ausencia de 367 días en un área de
  500 personas. Objetivos de la decisión 27.
- **Plan:** `explain` de una función solo muestra "Function Scan". Para ver el plan de adentro,
  `load 'auto_explain'` con `set auto_explain.log_min_duration = 0`,
  `set auto_explain.log_nested_statements = on` y `set auto_explain.log_analyze = on`, y leer el
  log del contenedor (`docker logs` del contenedor de la base del stack), o correr el cuerpo del
  CTE suelto con valores literales.
- Anotar tiempos y planes en el reporte y borrar los datos.

**Aceptación:** `db reset` + `test db` + `db lint --schema public,private` en verde en el stack
privado, con todos los tests anteriores. `00_security_lint.test.sql` también en verde.

### T2. Servidor y capa de datos — esfuerzo medio (después de T1)

**Archivos:**

- `src/lib/coverage/types.ts`, `src/lib/coverage/schemas.ts` (zod de entradas y del jsonb de
  impacto), `src/lib/coverage/queries.ts`, `src/lib/coverage/hooks.ts`
- `src/lib/coverage/heatmap.ts` + `heatmap.test.ts`
- `src/lib/coverage/impact.ts` + `impact.test.ts`
- `src/lib/coverage.functions.ts`
- `src/server/coverage/service.ts` + `service.test.ts`

**Detalle:**

- Las server functions y guardas de la tabla del modelo, con `validate()` igual que
  `absences.functions.ts`, y los servicios cargados dentro del handler.
- Hooks:
  - `useCoverageGrid(from, to, kind, departmentId?, locationId?, enabled)`;
  - `useCoverageDay(...)`;
  - `useCoverageCheck(input | null)`: deshabilitado con `null`, `staleTime` de 30 s;
  - `useCoverageRules()` y `useCoverageBlackouts()`;
  - `useCoverageRuleMutations()` y `useCoverageBlackoutMutations()`: invalidan
    `coverageKeys.rules` / `coverageKeys.blackouts` y el prefijo `grid`.
- **Servicio de la grilla:** pasa el jsonb de `coverage_by_day` casi tal cual. Valida con zod
  solo la estructura de arriba (`from`, `to`, `tooLarge`, `cellCount`, y por grupo `id`, `name`,
  `ruleId`, `cells` como arreglo del largo del rango), **no** cada tupla: así el Worker gasta
  poca CPU. Suma las reglas y las fechas clave del rango (decisión 7).
- **`heatmap.ts`** (puro):
  - `expandCell(tuple, day)`: tupla → `CoverageCell`, con validación de largo y tipos (tira
    error si no cierran; la grilla muestra el estado de error);
  - `bucketFor(cell)` (decisión 20) y `BUCKET_CLASS`;
  - `monthBounds(year, month)`;
  - `buildMatrix(grid)`: expande las tuplas, deja los `null` como celda vacía, ordena los
    grupos con `localeCompare` y mapea las fechas clave a índices de día por grupo (todas las
    áreas o la lista);
  - `cellAriaParts(cell, rule, lang)`: devuelve los valores que interpola la clave i18n, con la
    fecha armada con `Intl.DateTimeFormat(lang)` (es y en).
- **`impact.ts`** (puro):
  - `summarizeImpact(impact)` → `{ causedRanges, worsenedRanges, blackouts, team }`, donde los
    rangos son días consecutivos agrupados;
  - `needsCoverageConfirmation(impact, type)`: verdadero solo si el tipo descuenta saldo **y**
    hay días `caused` o `worsened` o alguna fecha clave (decisión 22).

**Tests vitest:**

- `bucketFor`:
  - 100 → `full`;
  - 90 → `high`; 89,9 → `mid`;
  - 75 → `mid`; 74,9 → `low`;
  - 50 → `low`; 49,9 → `critical`;
  - `nonWorking` → `off`.
- `monthBounds`: febrero de 2028 (bisiesto) y diciembre (cambio de año).
- `buildMatrix`: completa huecos; fecha clave de toda la empresa en todos los grupos y la de un
  área solo en ese grupo.
- `summarizeImpact`: 12, 13 y 16 dan dos rangos; los `worsened` van aparte.
- `needsCoverageConfirmation`:
  - falso para enfermedad con días `caused`;
  - verdadero para vacaciones con fecha clave y sin `caused`;
  - falso sin nada.
- `expandCell`: tupla válida; tupla de 10 posiciones o con un string donde va un número → error.
- `bucketFor` con 2.499,5 de 2.500 disponibles → `high`, no `full` (el `pct` redondeado da 100,0).
- `service.test.ts`: payload compacto válido; `tooLarge: true` con `groups` vacío; estructura
  inválida (falta `groups`, `cells` de otro largo) rechazada por zod → `PeopleError("failed")`;
  el jsonb de impacto inválido también.
- **Medición de CPU (aproximada, en vitest):** armar un payload de 15.000 celdas y medir
  `JSON.parse` + la validación de estructura + `JSON.stringify`. Anotar el tiempo en el reporte;
  si pasa de 5 ms, avisarle al coordinador para bajar el tope (decisión 7). Es una aproximación:
  Node no es workerd, y en Workers el reloj no avanza durante la CPU.

**Aceptación:**

- Checks del brief.
- Desde la consola del navegador o un test de integración local, `getCoverageGridFn` responde
  403 a un miembro con solo `home:view`.
- **Sin cortes por `max_rows`:** en el stack privado, con una empresa de prueba de 40 áreas (una
  persona cada una), `getCoverageGridFn` del mes (vía PostgREST, como en producción) devuelve 40
  grupos con todas sus celdas. Anotar la evidencia en el reporte.

### T3. Ajustes: reglas y fechas clave — esfuerzo medio (después de T2; en paralelo con T4 y T5)

**Archivos:**

- `src/components/settings/coverage-section.tsx` (nuevo; se puede partir en
  `coverage-rules-table.tsx` y `coverage-blackout-dialog.tsx` en la misma carpeta)
- `src/routes/dashboard.settings.tsx`: **solo** el import y un bloque `<Section>` después del de
  tipos de ausencia, con `access.absences !== "none"` y
  `canEdit={access.absences === "edit"}`
- `src/locales/es/coverageSettings.ts`, `src/locales/en/coverageSettings.ts`

**Pantalla:**

- **Tabla de reglas:**
  - columnas: área, dotación actual, mínimo en % y en personas, días (chips L a D), habilitada,
    nota y acciones;
  - los datos salen de `listCoverageRulesFn` (áreas con `archived`, dotación y regla), no de
    `useOrgCatalog()`, que no trae `archived_at`;
  - "Agregar regla" ofrece las áreas sin regla y no archivadas; un área archivada con regla se
    lista con la marca "archivada";
  - aviso inline si el mínimo por cantidad es mayor que la dotación (decisión 10);
  - aviso fijo bajo el campo nota: "No pongas datos de personas ni de salud" (decisiones 9 y 13);
  - estados de carga, vacío y error (con reintentar), y error de guardado con toast;
  - con solo `view`, todo en lectura;
  - en 375 px la tabla scrollea horizontal y los diálogos entran en pantalla.
- **Lista de fechas clave:**
  - próximas primero, con las pasadas colapsadas;
  - diálogo con nombre, nota, desde y hasta (como mucho 31 días; el error se muestra antes de
    enviar), modo con explicación de cada uno, "toda la empresa" o selección de áreas, y el
    **aviso legal** de la decisión 16;
  - confirmación al borrar.
- **Claves i18n** (namespace nuevo `coverageSettings`): `title`, `description`, `rules.*`
  (`add`, `department`, `headcount`, `minPct`, `minCount`, `weekdays`, `enabled`, `note`,
  `aboveHeadcount`, `empty`, `delete`, `deleteConfirm`), `blackouts.*` (`add`, `name`, `note`,
  `from`, `to`, `mode`, `modeWarn`, `modeWarnHelp`, `modeBlock`, `modeBlockHelp`, `scopeAll`,
  `scopeDepartments`, `legalHint`, `tooLong`, `past`, `empty`, `delete`, `deleteConfirm`),
  `weekdayShort.1` a `weekdayShort.7`, `saved`, `notePrivacy`, `archived`, `loadError`,
  `saveError` y `retry`. Todo con paridad es/en.
- `dashboard.settings.tsx` también lo tocan B14 y B17 (sus secciones de ajustes): si corren en
  paralelo, el coordinador resuelve el conflicto, que es solo de imports y bloques `<Section>`.

**Aceptación:** probado como owner, como miembro con `absences:view` (solo lectura) y como
miembro sin acceso (la sección no aparece y las llamadas directas dan 403).

### T4. Mapa de calor en Calendario y Ausencias — esfuerzo medio (después de T2; en paralelo con T3 y T5)

**Archivos:**

- `src/components/coverage/coverage-heatmap.tsx`
- `src/components/coverage/coverage-legend.tsx`
- `src/components/coverage/coverage-day-dialog.tsx`
- `src/routes/dashboard.calendar.tsx`
- `src/routes/dashboard.absences.tsx`
- `src/locales/es/coverage.ts`, `src/locales/en/coverage.ts`

**Detalle:**

- **`CoverageHeatmap`** (props: `departments` y `locations` del `useOrgCatalog()`, más el mes):
  - **mes controlado o no:** con `month` (`{ year, month }`) y `onMonthChange` el mes lo maneja
    quien lo monta y el componente **no** dibuja sus flechas (Calendario); sin esas props usa
    `initialMonth` y dibuja anterior, siguiente y "hoy" (Ausencias);
  - controles de agrupar por y filtros, más la leyenda;
  - grilla accesible (decisión 19);
  - banda de fechas clave;
  - estados: cargando, vacío (sin personas en el filtro), error con reintentar y `tooLarge`
    (texto que pide filtrar por área o sede, sin grilla);
  - el click en una celda abre `CoverageDayDialog`;
  - en 375 px: scroll horizontal con la primera columna fija y el diálogo de detalle a pantalla
    completa.
- **Calendario** (`dashboard.calendar.tsx`; B17 también suma su fuente de feriados en este
  archivo: si corren a la vez, el coordinador las serializa):
  - `view` pasa a `"month" | "week" | "coverage"`, con el tercer botón en el selector existente;
  - `validateSearch` suma `view?: "coverage"` (cualquier otro valor se descarta). El estado
    inicial sale de `search.view`; el botón "Cobertura" hace
    `navigate({ search: (s) => ({ ...s, view: "coverage" }), replace: true })` y "Mes" o
    "Semana" lo sacan;
  - con `view === "coverage"` se renderiza `CoverageHeatmap` controlado por el `year` y `month`
    del Calendario (sus flechas y el selector de año mueven el mapa) y se ocultan los chips de
    categorías, que no aplican;
  - fuente nueva de **fechas clave** con `useCoverageBlackouts()`, copiando el patrón de
    `fromAbsence`: `id: "blackout-<uuid>"` (sin nada después del uuid, para que `UUID_IN_ID` no
    lo tome como persona), `auto: true` (nunca abre el diálogo de edición), `date` y `endDate`,
    título con el nombre y la marca "bloquea pedidos";
  - el tipo nuevo `blackout` se suma en **todos** los lugares de `EventType`: `TYPE_META`,
    `MAIL_TEMPLATE_BY_TYPE` (`null`), `toEventInput` (igual que `absence`), `eventActions`
    (`[]`), el `Set` inicial de `activeTypes` y el filtro de `EDITABLE_TYPES` (excluido, como
    `absence`). `bun run typecheck` marca los `Record` que falten;
  - no se toca el loader: la cobertura no se precarga.
- **Ausencias:** pestaña `coverage` después de `balances`, con el mismo componente sin
  controlar (`initialMonth` = mes de `useOrgToday()`). Radix `Tabs` no monta la pestaña
  inactiva, así que la consulta sale recién al abrirla.
- **Claves i18n** (namespace nuevo `coverage`; no se tocan `calendar.ts` ni `absences.ts`):
  - `view`, `title`, `subtitle`;
  - `groupBy.{label,department,manager}`;
  - `filters.{department,allDepartments,location,allLocations}`;
  - `legend.{title,full,high,mid,low,critical,off,holiday,breach,blackout}`;
  - `cell.{label,labelOff,labelHoliday,min,below,noRule}`;
  - `rule.{pct,count_one,count_other}`;
  - `detail.{title,scheduled,available,absent,halfAbsent,holiday}`;
  - `detail.{notStarted,empty,openRecord,typeHidden}`;
  - `calendar.{viewToggle,blackoutChip,blocksRequests}`;
  - `empty`, `tooLarge`, `error`, `retry`, `loading`, `nav.{prev,next,today}`.

**Aceptación:**

- Como owner, como miembro con `calendar:view` (ve "Ausente" sin tipo en el detalle) y como
  miembro con `absences:view` sin Calendario (usa la pestaña de Ausencias).
- Teclado: flechas, Enter y Escape.
- Sin errores en la consola.
- Cargar una ausencia desde la pestaña Lista actualiza el mapa sin recargar la página
  (decisión 28).
- `/dashboard/calendar?view=coverage` abre directo el mapa; `?view=otra` abre el mes.
- En 375 px (`resize_window` con el preset `mobile`) el mapa scrollea y el detalle se puede
  cerrar.
- En inglés, encabezados, `aria-label` y leyenda salen traducidos.

### T5. Aviso en la carga de ausencias — esfuerzo medio (después de T2; en paralelo con T3 y T4)

**Archivos:**

- `src/components/coverage/coverage-impact.tsx`
- `src/components/absences/absence-dialog.tsx`
- `src/locales/es/coverageCheck.ts`, `src/locales/en/coverageCheck.ts`

**Detalle:**

- **`CoverageImpact`** (props `impact`, `isLoading`, `isError` y `variant`, que es `"full"` o
  `"compact"`): el resumen de `summarizeImpact`, la tira por día con `BUCKET_CLASS` y la marca
  de mínimo roto, las fechas clave y la línea del equipo. Lo reusa la T6b.
- **En `absence-dialog.tsx`:**
  - `useCoverageCheck` con empleado, desde, hasta, medio día, tipo y
    `excludeAbsenceId: absence?.id`, con debounce de 300 ms (no hay hook de debounce en el repo:
    un `useState` + `useEffect` con `setTimeout` local al diálogo alcanza); se pide solo con
    empleado y rango válidos;
  - el panel va debajo del de saldo;
  - el estado `confirmExceed` pasa a una lista de razones (`"balance" | "coverage"`) que arma
    un solo `AlertDialog`;
  - la cobertura se suma solo si `needsCoverageConfirmation`;
  - si el chequeo falla, el texto `coverageCheck.unavailable` y guardar sigue permitido;
  - si se guarda con el chequeo todavía cargando, se decide con el último resultado de esos
    mismos datos y, si no hay, se guarda sin la razón de cobertura. La confirmación es una
    ayuda, no un control de seguridad (RRHH nunca queda bloqueado, decisión 14).
- **Claves i18n** (namespace nuevo `coverageCheck`): `title`, `loading`, `ok`, `caused_one`,
  `caused_other`, `worsened_one`, `worsened_other`, `blackout`, `blackoutBlocks`, `team`,
  `ownOff`, `alreadyAbsent`, `unavailable`, `confirmTitle`, `confirmCoverage`, `confirmBalance`,
  `confirmBack`, `confirmProceed`, `selfNotice`, `selfBelowMinimum`, `selfBlocked`. Las tres
  últimas las usa la T6b.

**Aceptación:**

- Vacaciones que rompen el mínimo piden confirmación.
- Enfermedad en los mismos días muestra el panel y guarda sin confirmación.
- Editar una ausencia no se cuenta dos veces.
- Con la llamada del chequeo bloqueada (DevTools → Network → "Block request URL" sobre la server
  function del chequeo) se ve `unavailable` y se puede guardar igual.
- En el diálogo del legajo (`record-absences.tsx` usa el mismo `AbsenceDialog`) el panel también
  aparece y no rompe nada.

### T6. Integración con B14 — corre cuando B14 está en `main`

Es siempre de B18 (decisión 30). Si B14 ya está mergeado cuando arranca B18, va en esta rama. Si
no, B18 se mergea sin la T6 y la T6 corre después como **seguimiento**, en
`feat/b18-coverage-b14` desde `main` actualizado, cuando B14 esté mergeado. Mismas tareas, mismos
archivos y mismo rango de migraciones.

**T6a. SQL — esfuerzo alto (no bajar).**

**Archivos:**

- `supabase/migrations/20270105000100_coverage_requests.sql`
- `supabase/tests/database/b18_coverage_requests.test.sql`
- `supabase/tests/database/00_security_lint.test.sql`: **una línea** en `sec_porg_exceptions`
  para `coverage_request_notice`, con el comentario "B18: permiso por
  `private.current_employee` (cuenta de portal sin membresía), probado en
  `b18_coverage_requests.test.sql`". No hace falta si B14 ya cambió el chequeo 6 para aceptar
  `private.current_employee` (su T1 lo hace; lo confirma la T0).

**Contenido** (los nombres de B14 salen de su plan; la T0 los confirma):

1. Redefinir `private.coverage_grid` y `private.coverage_absence_impact` (funciones de B18) para
   llenar `pending` desde `absence_requests` con `status = 'pending'`, con el mismo peso de
   medio día. El CTE `eff` no cambia (decisión 30). `public.coverage_by_day` deja `pending` en 0
   para quien no tiene `absences:view`.
2. Crear `public.coverage_for_request(p_org, p_request)` y
   `public.coverage_request_notice(p_org, p_type, p_start, p_end, p_half_day)` con los permisos
   del modelo de datos.
   - El aviso devuelve solo `blackouts` (nombre, fechas, modo), `belowMinimum` y `blocked`.
   - El empleado sale de `private.current_employee(p_org)`, **nunca** de un parámetro.
   - No devuelve números ni nombres de otras personas.
3. **Solo si `submit_absence_request` y `update_absence_request` todavía no llaman a
   `private.coverage_blocking_blackouts`:**
   - `create or replace` de cada una copiando **literal** su definición vigente (de la última
     migración que la define) y sumando el rechazo `P0001 'blackout_blocked'` antes de
     insertar o actualizar, solo para `kind = 'request'`;
   - correr los tests de B14 que tocan esas RPCs, más uno de regresión por RPC.
   - Si en el medio otro bloque redefinió esas RPCs, copiar la última versión, no la del plan.

Esta T6a redefine solo funciones de B18 y, en el caso 3, las dos RPCs de pedido de B14. Nunca
redefine `private.coverage_off_days` (eso es de la T7).

**Tests (`b18_coverage_requests.test.sql`):**

- El aprobador vigente ve `coverage_for_request` de su pedido.
- Un aprobador de una asignación cerrada y otro empleado no lo ven (`42501`).
- `coverage_for_request` con un id inexistente: `42501` para un empleado sin permiso (no
  confirma que exista) y `P0002` para quien tiene `absences:view`. Con todo `null` y un usuario de
  otra empresa, `42501`.
- Una cuenta de portal sin vínculo no puede llamar a `coverage_request_notice`.
- El aviso propio no trae números ni nombres; un tipo `hr_only` o archivado da `22023`.
- Rate limit: la llamada 61 dentro de la misma ventana de 10 minutos da `P0001` `rate_limited`.
- `00_security_lint.test.sql` en verde con la excepción nueva (o sin ella, según la T0).
- `block_requests`:
  - rechaza vacaciones en `submit_absence_request` y al mover un pedido con
    `update_absence_request`;
  - deja pasar un aviso de enfermedad (`notice`);
  - no bloquea a RRHH (`create_absence`).
- Un pedido pendiente no baja `available` y aparece en `pending` solo con `absences:view`.
- En el impacto (`check_absence_coverage` y `coverage_for_request`), `pending` por día cuenta
  los pedidos de otras personas para `absences:view` y para el aprobador vigente, y es 0 con
  solo `calendar:view` o solo `records:edit`.

**T6b. UI — esfuerzo medio** (después de T6a y T5).

- **Archivos:**
  - `src/lib/coverage.functions.ts` y `src/server/coverage/service.ts`: suman
    `getRequestCoverageFn` (guarda de portal de B14 o `requireModule` para RRHH) y
    `getRequestCoverageNoticeFn` (guarda de portal).
  - El mapeo de `P0001 'blackout_blocked'` (y `rate_limited`) a un mensaje, con el mismo patrón
    que use B14 para sus errores de portal (la T0 dice en qué archivo; si es
    `src/server/people/errors.ts` + `src/lib/people/types.ts`, se suman las dos claves y su test
    en `src/server/people/errors.test.ts`). Hasta entonces, P0001 desconocido llega como
    `invalid`.
  - Una sola inserción en cada pantalla de B14:
    - en `src/routes/portal.team.tsx` y en
      `src/components/absence-requests/hr-requests-tab.tsx`, el componente `CoverageImpact`
      (variante `compact`) y la confirmación al aprobar;
    - en el formulario de `src/routes/portal.requests.tsx`, el aviso `selfNotice` y el mensaje
      de `blackout_blocked`.
- **Aceptación:** con B14 en el stack, el aprobador (cuenta de portal) ve el panel compacto en
  `/portal/team`, RRHH lo ve en "Solicitudes", el empleado ve el aviso genérico al pedir y el
  rechazo `blackout_blocked` con un texto claro; sin errores en la consola; probado en 375 px
  (el portal se usa desde el celular).
- **Si B18 se mergea antes que B14:** la T6 queda pendiente como seguimiento (arriba). B14 solo
  conecta `private.coverage_blocking_blackouts` en su T4 (su plan ya lo dice); todo lo demás lo
  hace esta T6 después.

### T7. Feriados y jornada de B17 — corre cuando B17 está en `main`, esfuerzo alto (no bajar)

Igual que la T6: si B17 todavía no está cuando se mergea B18, la T7 corre después como
seguimiento (`feat/b18-coverage-b17`, desde `main` actualizado).

**Archivos:**

- `supabase/migrations/20270105000200_coverage_holidays.sql`
- `supabase/tests/database/b18_coverage_holidays.test.sql`

**Contenido:**

- Redefinir **solo** `private.coverage_off_days`, **delegando** en las funciones de B17
  (decisión 29). No se leen las tablas de feriados ni se copia la regla de sede, provincia o país
  por defecto: eso lo resuelve `private.employee_days_off` (sin sede o sin código, B17 usa el
  país y la provincia por defecto de la empresa y, si no hay, `AR` nacional).
- Contrato que se mantiene: como mucho una fila por persona y día; `rest` gana sobre `holiday`
  y `org_day_off`.
- `rest`: días ISO que no están en `business_weekdays` del convenio de la persona
  (`private.employee_agreement(p_org, e.id, p_to)`), resuelto una vez por persona. Si devuelve
  `null` (persona sin convenio resuelto), `rest` vuelve a sábado y domingo, como en la v1.
- **Rendimiento:** `employee_days_off` es por persona, así que con 2.000 personas son 2.000
  llamadas (`cross join lateral`). Repetir la medición de la T1 (grilla de 31 días y simulación
  de 367) y anotarla. Si no llega a los objetivos de la decisión 27: si B17 tiene una variante
  por conjunto, usarla; si no, llamar a `private.org_days_off` una vez por sede distinta y sumar
  `employee_days_off` solo para las personas con convenio que tenga días propios o
  `non_working_days_off` no nulo, y avisarle al coordinador para pedirle a B17 la variante por
  conjunto.

**Tests:**

- Feriado nacional para todos → `non_working = 'holiday'`.
- Feriado provincial de una sede → baja el porcentaje.
- Feriado en domingo → sigue siendo `rest`.
- Día no laborable de empresa (`org_holidays`) → `org_day_off`, cuenta como feriado.
- Día no laborable nacional con `observe_non_working = false` → no resta (B17 no lo devuelve).
- Empleado sin sede → feriados del país por defecto de la empresa.
- Convenio con `business_weekdays = {1,2,3,4,5,6}`: el sábado tiene `scheduled > 0` para esa
  persona.
- Como mucho una fila por persona y día aunque coincidan feriado y día de la empresa.
- Los tests de `b18_coverage_math.test.sql` siguen en verde.

### T8. Prueba de punta a punta — esfuerzo medio

Con la empresa de demo en el stack privado y los tres perfiles del brief (owner, miembro con
`calendar:view` y miembro sin acceso), más un miembro con `absences:edit`:

1. Crear una regla del 80 % para un área y una fecha clave `block_requests` de una semana.
2. Ver el mapa del mes:
   - celdas, banda de la fecha clave y fines de semana rayados;
   - el detalle de un día muestra "Ausente" sin tipo para el perfil de Calendario y con tipo
     para el de Ausencias.
3. Cargar vacaciones que rompen el mínimo: aparece la confirmación y, al guardar, el mapa se
   actualiza.
4. Cargar enfermedad en esos días: guarda sin confirmación.
5. Editar la ausencia: no se cuenta dos veces.
6. Agrupar por equipo y filtrar por sede.
7. Con B14: pedir vacaciones como empleado en la fecha clave (rechazado) y aprobar un pedido que
   rompe el mínimo (confirmación).
8. Con B17: un feriado se ve como tal.
9. Agrupar por equipo en una empresa de prueba con más de 15.000 celdas posibles: aparece el
   mensaje de "filtrá por área o sede", sin error en la consola.
10. Repetir 2 en inglés y en 375 px.

### T9. Revisión de seguridad — dos agentes en paralelo, esfuerzo alto (no bajar)

- **Enfoque 1, datos y permisos:**
  - fuga del tipo de ausencia o de notas por la grilla, el detalle, la simulación, el aviso de
    autoservicio, `audit_log` o logs;
  - llamadas directas a las RPCs y a las server functions con cada perfil, incluido un
    `records:edit` sin Calendario: la simulación devuelve agregados de su área, no tipos;
  - ejecución de `private.coverage_*` por `authenticated`;
  - escritura cruzada entre empresas en las cuatro RPCs de configuración (áreas de otra empresa
    en `departmentIds`);
  - el empleado de B14 pidiendo el aviso o la simulación de otra persona;
  - `belowMinimum` como oráculo (decisión 23): cuánto se puede deducir con el rate limit
    vigente y si conviene bajarlo;
  - "Abrir legajo" invisible para quien no puede abrir el legajo (incluida la ruta de B22 si ya
    está);
  - que las notas de reglas y fechas clave no lleguen al aviso de autoservicio.
- **Enfoque 2, abuso y robustez:**
  - rangos y celdas al límite (62 días, 15.000 celdas, agrupar por equipo sin filtro en una
    empresa grande): que no haya consultas sin límite ni N+1 en el servicio, que ninguna lectura
    quede cortada en silencio por `max_rows` (1000) y cuánto pesa la respuesta máxima en el
    Worker;
  - el debounce de la simulación (sin tormenta de llamadas);
  - inyección en nombres de fechas clave y de áreas (se renderizan como texto, nunca HTML);
  - `block_requests` imposible de saltear desde el autoservicio (también con llamada directa a
    la RPC de B14);
  - comportamiento cuando falla la simulación (no bloquea a RRHH).

### T10. Cierre — coordinador

> **Estado 2026-12-10:** T9 hecha (#102) y completada con pruebas en
> `closures_review.test.sql`. Smoke en local hecho (carga del mes, 375 px). Falta en staging: CPU
> del mes, y regla, fecha clave y aviso bajo el mínimo (no corridos en local) ([`CIERRES-2026-12-10.md`](./CIERRES-2026-12-10.md), secciones 1, 3 y 4).

- Checks, `db reset` + `test db` + `db lint`.
- Actualizar `docs/DATA.md` (tablas, la cuenta de la sección A y las costuras con B14 y B17).
- Sumar la fila de B18 en `docs/plan/README.md` y, si la T6 o la T7 quedaron como seguimiento,
  anotarlas ahí con su condición (B14 o B17 en `main`).
- Anotar en `PENDIENTES-USUARIO.md` las "Decisiones tuyas" que sigan abiertas.
- PR, merge y smoke test en staging.

## Paralelismo y esfuerzo

| Tarea | Esfuerzo         | Va después de                           | En paralelo con | Archivos exclusivos (resumen)                                                                                                                                                                                  |
| ----- | ---------------- | --------------------------------------- | --------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| T0    | alto             | —                                       | —               | `docs/B18-DESIGN.md`                                                                                                                                                                                           |
| T1    | alto             | T0                                      | —               | `20270105000000_coverage.sql`, `b18_coverage_rls.test.sql`, `b18_coverage_math.test.sql`                                                                                                                       |
| T2    | medio            | T1                                      | —               | `src/lib/coverage/*`, `src/lib/coverage.functions.ts`, `src/server/coverage/*`                                                                                                                                 |
| T3    | medio            | T2                                      | T4, T5          | `src/components/settings/coverage-*.tsx`, un bloque de `dashboard.settings.tsx`, `coverageSettings.ts` (es/en)                                                                                                 |
| T4    | medio            | T2                                      | T3, T5          | `src/components/coverage/coverage-{heatmap,legend,day-dialog}.tsx`, `dashboard.calendar.tsx`, `dashboard.absences.tsx`, `coverage.ts` (es/en)                                                                  |
| T5    | medio            | T2                                      | T3, T4          | `src/components/coverage/coverage-impact.tsx`, `absence-dialog.tsx`, `coverageCheck.ts` (es/en)                                                                                                                |
| T6a   | alto             | T1 + B14 en `main` (si no, seguimiento) | T7              | `20270105000100_coverage_requests.sql`, `b18_coverage_requests.test.sql`, una línea de `00_security_lint.test.sql`                                                                                             |
| T6b   | medio            | T6a + T5                                | —               | dos server functions nuevas en `coverage.functions.ts` y `service.ts`, el mapeo de `blackout_blocked` (archivo según la T0), una inserción en `portal.team.tsx`, `hr-requests-tab.tsx` y `portal.requests.tsx` |
| T7    | alto             | T1 + B17 en `main` (si no, seguimiento) | T6a             | `20270105000200_coverage_holidays.sql`, `b18_coverage_holidays.test.sql`                                                                                                                                       |
| T8    | medio            | T3, T4, T5 (y T6/T7 si corrieron)       | —               | ninguno (solo prueba)                                                                                                                                                                                          |
| T9    | alto (2 agentes) | T8                                      | —               | ninguno (reporte)                                                                                                                                                                                              |
| T10   | coordinador      | T9                                      | —               | `docs/DATA.md`, `docs/plan/README.md`, `PENDIENTES-USUARIO.md`                                                                                                                                                 |

Ninguna tarea agrega rutas, así que `src/routeTree.gen.ts` no cambia. T6a y T7 redefinen
funciones distintas a propósito: su orden de merge no importa (`--include-all`).

## Verificación del bloque

- **Datos:** con 3 áreas, una persona por ingresar, un egreso, ausencias de medio día y un fin de
  semana, el mapa coincide celda por celda con la cuenta hecha a mano (la misma de la tabla de la
  T1).
- **Privacidad:** con el perfil `calendar:view`, ni la UI ni las respuestas de red (pestaña
  Network) contienen `type_key`, `type_name`, `notes` ni ids de comprobante.
- **Rendimiento:** las mediciones de la T1 y la T2 (y la de la T7 si corrió) están en el PR. En
  staging, el mes de la empresa de demo carga en menos de 1 s, sin errores de CPU en los logs del
  Worker.
- **Sin cortes:** con 40 áreas en el stack local, el mapa por área muestra las 40 filas
  completas (más de 1000 celdas).
- **Robustez:** bloquear solo la llamada del chequeo de cobertura no impide guardar la ausencia.

## Dependencias con otros bloques

| Bloque        | Relación                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                         |
| ------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **B13**       | Base hecha: tablas de ausencias, `absences_in_range`, diálogo, Calendario y Ajustes. B18 **no** redefine ninguna función de B13 y solo reusa `private.absences_same_org()`, `private.require_access`, `private.can_access` y `private.write_audit`.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                              |
| **B14**       | Pantalla de aprobación y autoservicio (su plan: `absence_requests` aparte, `private.current_employee`, `submit_absence_request`, `update_absence_request`, `/portal/team`, `/portal/requests`, pestaña "Solicitudes" de RRHH). Si B18 va primero, B14 solo conecta el rechazo `blackout_blocked` en sus dos RPCs de pedido (su T4, ya está en su plan). Todo lo demás es de la T6 de B18, que corre cuando B14 está en `main` (como seguimiento si hace falta): `pending` desde `absence_requests`, `coverage_for_request` y `coverage_request_notice` para cuentas de portal, el mapeo del error y las inserciones de UI. Su plan dice que B18 "suma `coverage_for_request`" al contexto del aprobador: es esta T6, no una tarea de B14. El mapa de B18 puede reemplazar más adelante la lista "quién más falta" y el calendario de `/portal/team` de B14 (v2). |
| **B17**       | Feriados por sede y días hábiles por convenio, por la costura `private.coverage_off_days` (decisión 29, T7), que delega en `private.employee_days_off` y `private.employee_agreement` de B17 (nombres de su plan al 5/12; migraciones `20270104…`). Sin B17, solo el descanso de sábado y domingo. El mínimo por día de la semana (`weekdays`) sigue siendo de la regla aunque el convenio tenga otros días hábiles. B14 también espera feriados de B17 en sus propias funciones (`private.add_business_days`): son costuras distintas, sin choque. B17 también toca `dashboard.calendar.tsx` y `dashboard.settings.tsx`: el coordinador serializa esas tareas con la T3 y la T4. Riesgo: `employee_days_off` es por persona (ver T7).                                                                                                                           |
| **B19**       | B19 planea `employee_job_history` con área, sede y jefe por fecha de vigencia (decisión 2 de su plan, armada en TypeScript, sin gemela SQL). La cobertura de fechas pasadas con el área de ese momento sería v2 y necesitaría esa gemela en SQL. En v1 se usa el área actual de `employees`, que según su invariante coincide con la historia vigente.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                           |
| **B20**       | La asignación automática de buddy puede evitar a quien esté ausente la primera semana del ingreso. **Ojo:** `private.coverage_off_days` devuelve solo días no laborables (descanso, feriado, día no laborable de empresa), **no ausencias**. Para "no disponible" hay que sumarle las ausencias con `cancelled_at is null`, que es lo que ya hace el plan de B20 leyendo `absences` (su plan ya describe bien esta función). Para saltear días no laborables al mandar pulsos, B20 usa directamente `private.employee_days_off` de B17. No hay dependencia dura.                                                                                                                                                                                                                                                                                                 |
| **B22**       | Reemplaza Legajos y Nómina por `/dashboard/people` y la ficha `/dashboard/people/$employeeId`, con redirect desde `/dashboard/records?person=`. "Abrir legajo" del detalle (decisión 21) usa la ruta vieja por defecto (la T7 de B22 la migra) y la ficha nueva solo si B22 ya está mergeado con `PATH_MODULES.people`. Se toca solo `coverage-day-dialog.tsx`. El mapa no depende de esas pantallas. `AbsenceDialog` también se usa en la pestaña de ausencias de la ficha: el panel de cobertura aparece ahí sin cambios.                                                                                                                                                                                                                                                                                                                                      |
| B15, B16, B21 | Sin relación con recibos, plantillas ni passkeys/SSO.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                            |

## Decisiones tuyas

| Decisión                                                                                   | Por defecto si no decidís                                                                                                                                                                                                                                                    |
| ------------------------------------------------------------------------------------------ | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Los ingresos que todavía no empezaron, ¿cuentan en la dotación (bajan el porcentaje) o no? | Sí: cuentan como "todavía no ingresó" (decisión 2). Ojo: un ingreso cargado con 6 meses de anticipación baja el porcentaje del área durante esos 6 meses. La alternativa es sacarlos del denominador hasta su ingreso (cambia una línea de `private.coverage_grid`).         |
| ¿Puede una fecha clave **bloquear** pedidos de autoservicio?                               | Sí, solo en modo `block_requests`, solo para tipos que descuentan saldo y solo en autoservicio (B14). RRHH nunca queda bloqueado. Revisalo con tu abogado (art. 154 y 157 LCT). La alternativa es bloquear todos los tipos "con aprobación" de B14 (estudio, mudanza, otra). |
| ¿Mostrar la cobertura en la página de aprobación por mail (`/r/$token` de B14)?            | No en v1: un link "Ver cobertura en HUMA". Mostrarla exige redefinir una RPC pública de B14.                                                                                                                                                                                 |
| Duración máxima de una fecha clave                                                         | 31 días por fecha clave                                                                                                                                                                                                                                                      |
| ¿Qué ve el empleado al pedir vacaciones?                                                   | Nombre de las fechas clave y un aviso genérico de cobertura, sin números ni nombres                                                                                                                                                                                          |
| ¿El empleado ve si su área quedaría por debajo del mínimo (`belowMinimum`)?                | Sí, sin números ni nombres y con rate limit (60 consultas cada 10 minutos). Probando días sueltos puede saber qué días su área está floja, no quién falta ni por qué. La alternativa es mostrarle solo las fechas clave.                                                     |
| ¿Se pide confirmación para tipos que no descuentan saldo (enfermedad, licencias)?          | No: solo el panel informativo                                                                                                                                                                                                                                                |
| ¿Registrar en auditoría que alguien cargó o aprobó una ausencia que rompe la cobertura?    | No en v1 (la carga ya queda en `audit_log`; el aviso no). Se puede sumar con un trigger en v2.                                                                                                                                                                               |
| Descanso semanal hasta que esté B17                                                        | Sábado y domingo para todos                                                                                                                                                                                                                                                  |
| ¿Quién configura reglas y fechas clave?                                                    | `absences:edit` (la alternativa es solo owner/admin)                                                                                                                                                                                                                         |
| Reglas por equipo o por sede                                                               | v2                                                                                                                                                                                                                                                                           |

## Fuera de alcance

- Reglas de mínimo por equipo, por sede o por habilidad o rol.
- Planificación de turnos y guardias.
- Rechazo automático de ausencias cargadas por RRHH.
- Mails o notificaciones cuando se rompe la cobertura.
- Tarjeta en Inicio.
- Exportar la cobertura a CSV.
- Cobertura histórica con el área vigente en cada fecha (depende de B19).
- Sincronizar fechas clave con Google o Microsoft Calendar (B8).
- Vista móvil propia: se usa scroll horizontal.

## Fuentes

Las fuentes nuevas de este bloque van acá; no se editó `fuentes-externas.md`. Todo lo legal sale
de prensa especializada y es **verificar** contra el texto oficial en Infoleg y con tu abogado.

- **Art. 154 LCT reformado por la Ley 27.802** (B.O. 6/3/2026, según la prensa): el período
  general sigue del 1/10 al 30/4; fuera de él solo por acuerdo; aviso de inicio de 30 días
  (antes 45); fraccionamiento por acuerdo con tramos de al menos 7 días; temporada de verano al
  menos una vez cada tres períodos. **Verificar.**
  - [Infobae, 1/9/2026, "Entre la flexibilidad y el papel firmado"](https://www.infobae.com/opinion/2026/09/01/entre-la-flexibilidad-y-el-papel-firmado/)
  - [iProfesional, reforma laboral y vacaciones](https://www.iprofesional.com/legales/463910-reforma-laboral-vacaciones-que-mantiene-y-que-cambio-plazos-pago)
    (incluye que el art. 157 no cambió: el trabajador puede tomarlas si no se las otorgan, para
    terminar antes del 31 de mayo).
- **Licencias especiales (art. 158) y enfermedad inculpable (art. 208):** no se pueden negar;
  plazos por antigüedad y cargas de familia. **Verificar.**
  - [iProfesional, licencias en Argentina](https://www.iprofesional.com/management/450942-licencias-en-argentina-enfermedad-paternidad-y-casamiento-que-corresponde-en-cada-caso)
- **Texto de la LCT (Ley 20.744, t.o.)**, para verificar: puede no tener consolidada la reforma
  de 2026.
  - [Infoleg](https://servicios.infoleg.gob.ar/infolegInternet/anexos/25000-29999/25552/texact.htm)
- **Texto original de la Ley 27.802** (fuente que cita el plan de B14; según ese plan hubo una
  cautelar que suspendió artículos entre marzo y abril de 2026). No se leyó en este bloque:
  **verificar**.
  - [argentina.gob.ar, norma 423680](https://www.argentina.gob.ar/normativa/nacional/norma-423680/texto)
- **Límites técnicos (verificar antes de fijar el tope de celdas):**
  - **PostgREST `max_rows`:** el comentario de `supabase/config.jsonc` dice que limita filas de
    tablas, vistas y funciones; el repo ya lo trata como límite real (`docs/B2-DESIGN.md`,
    `docs/B3-DESIGN.md`). En el proyecto hosted se configura en la API de Supabase: confirmar que
    staging y producción también tienen 1000.
    - [PostgREST, configuración (`db-max-rows`)](https://docs.postgrest.org/en/stable/references/configuration.html)
  - **CPU de Workers:** 10 ms por request en Free y 30 s por defecto en Paid, según
    `fuentes-externas.md` y el plan de B15. El plan contratado sigue pendiente. **Verificar.**
    - [Cloudflare Workers, límites](https://developers.cloudflare.com/workers/platform/limits/)
- **Referencias de producto (no normativas):**
  - **Timetastic** separa "Maximum absent" (tope de ausentes por departamento, con tipos que se
    pueden excluir) de "Lock dates" (bloqueo de fechas por empresa, departamento o persona, que
    no borra lo ya cargado).
    - [Maximum absent](https://help.timetastic.co.uk/en/articles/13193336-maximum-absent)
    - [Lock dates](https://help.timetastic.co.uk/en/articles/13193337-lock-dates)
  - **Personio:** según su comunidad, no tiene bloqueo nativo de fechas. Se resuelve con un tipo
    de ausencia ficticio y avisos de superposición al aprobador, y el calendario de equipo
    muestra ausencias sin el tipo. **Verificar**: es foro de usuarios.
    - [Blackout dates for annual leave](https://community.personio.com/time-off-attendance-87/blackout-dates-for-annual-leave-request-2434)
    - [Blocking out an entire week](https://community.personio.com/time-off-attendance-87/blocking-out-entire-week-on-calendar-for-all-employees-1856)
