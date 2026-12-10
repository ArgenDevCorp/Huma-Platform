# B19. Legajo 360 con línea de tiempo y vista a una fecha

> **Estado (2026-12-06):** implementado T0 a T8 y T10 con los valores por defecto (sueldos sí, cifrados, `payroll:edit`). Fuentes de B14 parte B y B20 sumadas en un segundo PR. T9 pendiente (revisión aparte). Diferencias con este plan: [`docs/B19-DESIGN.md`](../B19-DESIGN.md).

**Objetivo:** que cada persona tenga una **historia visual** de su relación con la empresa y que
RR.HH. pueda **ver el legajo como estaba en una fecha**. Son cuatro piezas:

- **(A) Historia laboral con fecha efectiva.** Una tabla nueva `employee_job_history` guarda
  cada cambio de puesto, área, sede, líder, modalidad, tipo de contrato y jornada, con la fecha
  en que **rige**, que no siempre es la fecha en que se cargó. Esta parte también corrige la
  privacidad de los cambios de nombre y género (Ley 26.743).
- **(B) Compensación.** Historial de sueldo con fecha efectiva, monto cifrado y visible solo con
  `payroll:edit`. Hoy HUMA no guarda sueldos: esta parte depende de una decisión tuya (ver
  "Decisiones tuyas").
- **(C) Línea de tiempo.** Arma la historia desde las tablas de cada dominio: ingreso, etapas,
  cambios laborales, sueldo, buddy, preboarding, ausencias, documentos enviados y firmados,
  archivos, invitaciones a encuestas (sin romper el anonimato) e hitos. Cada fuente se muestra
  solo si quien mira tiene el permiso de esa fuente, y nunca viaja un dato sensible en claro.
- **(D) Vista a una fecha.** Una tarjeta "Así estaba el <fecha>" con la situación laboral, el
  puesto y el equipo, el sueldo (con permiso), si estaba ausente ese día y la antigüedad a esa
  fecha.

La línea de tiempo y la vista a una fecha van en la pestaña **`history`** de la ficha de persona
de B22 (`/dashboard/people/$employeeId?tab=history`, id que B22 deja reservado). La compensación
suma una pestaña `compensation`. Si B22 todavía no se mergeó, la línea de tiempo se monta como
una sección más del detalle del legajo, igual que hoy `RecordAbsences`. La compensación espera
a B22, porque su público (`payroll:edit` sin `records:view`) no llega a Legajos (ver T7).

**Depende de:** B2 (personas y `employment_lifecycle_events`), B3 (archivos y documentos), B5
(encuestas y su modelo de anonimato), B6 (firma), B10 parte B (cifrado de aplicación, para la
parte B) y B13 (ausencias, buddy, alertas al líder, período de prueba). Conviene que **B22 vaya
antes** (lo recomienda B22), y para la UI de la parte B es **requisito** (ver T7). Coordina con
B17 (convenio y categoría: viven en `employee_labor_agreements`, con su propia vigencia; son una
fuente más de la línea de tiempo, no campos de la historia laboral) y con B14, B15 y B16 (fuentes
nuevas).
**Rama:** `feat/b19-timeline`. Las partes A y C se pueden mergear sin la B si todavía no
decidiste lo del sueldo.
**Migraciones:** prefijo asignado `20270106000000`–`20270106099999`.

## Estado actual (relevado el 2026-12-05 sobre `develop`)

- **No hay ninguna pantalla de historia.** `getEmployeeDetail`
  (`src/server/people/service.ts`) ya trae hasta 200 filas de `employment_lifecycle_events`
  (`EVENTS_LIMIT`), las mapea con `toEvent` (`src/server/people/roster.ts`) y las devuelve en
  `EmployeeDetail.events` (`src/lib/people/types.ts`). **Ningún componente las usa.** El detalle
  del legajo (`RecordDetailPanel` en `src/routes/dashboard.records.tsx`) muestra datos,
  carpetas, `RecordProbation` y `RecordAbsences`. Nómina (`src/routes/dashboard.payroll.tsx`) es
  un padrón con pestañas `current | upcoming | exits | history` y no tiene detalle por persona.
- **`employment_lifecycle_events`** (`20261205000000_people.sql`): es append-only (trigger
  `private.lifecycle_events_immutable`; el `delete` solo pasa durante el borrado de la empresa).
  Las columnas son `event_type`, `effective_date`, `from_stage`, `to_stage`, `changes jsonb` y
  `actor_user_id`. Lo escribe `private.add_lifecycle_event`. La RLS de `select` es
  `records:view` **o** `payroll:view` sobre la fila entera. Tipos: `hired`,
  `onboarding_started`, `onboarding_completed`, `offboarding_started`, `exit_cancelled`,
  `exit_completed`, `reactivated`, `position_changed`, `department_changed`,
  `location_changed`, `manager_changed`, `profile_updated`, `sensitive_updated` y
  `buddy_changed` (B13, `20261222000000_buddy_enums.sql`). Problemas para reconstruir la
  historia:
  - `effective_date` es **siempre la fecha de carga** (`private.org_today`) en
    `update_employee`. No se puede cargar un ascenso con fecha pasada ni historia previa.
  - `hired` (en `hire_employee`, última definición en `20261214000000_encryption.sql`) guarda
    solo `{"to": {"stage": ...}}`, sin foto inicial de puesto, área o líder.
  - El área se guarda **por nombre** (`department_changed`), la sede como `country/city` y el
    líder **por id** (`managerId`). Modalidad, contrato y jornada van mezclados en
    `profile_updated`.
  - **Privacidad:** `profile_updated` guarda `from`/`to` **con valores** de `first_name`,
    `last_name`, `work_email`, `gender`, `gender_other` y `birth_date`. Cualquiera con
    `records:view` o `payroll:view` lee el nombre o el género anteriores (por RLS directa y por
    `EmployeeDetail.events`). Eso choca con la Ley 26.743, art. 9 (ver Fuentes).
    `update_employee_personal` y `update_employee_sensitive` ya guardan **solo nombres de
    campo**.
  - Hay escrituras que no dejan evento: las fusiones de áreas y sedes de
    `20261210000000_admin_settings.sql` (`update public.employees set department_id = ...`; son
    sentencias **únicas de esa migración**, ya aplicadas, no una función que corra hoy: las áreas
    y sedes se archivan, no se borran ni se fusionan),
    `set_employee_probation_end` (B13, `20261222100000_leader_alerts.sql`) y `seed-demo`, que
    inserta empleados y eventos directo con la clave secreta (`scripts/seed-demo.ts`, paso 6, y
    `update({ manager_id })` en el paso 7). Los tests pgTAP también insertan empleados directo.
- **`audit_log`** (`20261204000100_auth_tenancy.sql`): sin FKs, append-only, índice
  `(organization_id, created_at desc)` y **sin índice por persona**. La RLS de `select` es
  **solo owner/admin**. La `metadata` lleva nombres de campo e ids, **nunca valores antes y
  después**: `employee.updated` → `{fields}`, `employee_sensitive.updated` → `{fields}`,
  `absence.*` → tipo, fechas y `hasProof` (con `target_type = 'absence'`, no `employee`),
  `document.*` → ids. No hay campos cifrados en la auditoría. **Conclusión: `audit_log` no
  sirve como fuente de la línea de tiempo** (no lo ve RR.HH. sin rol admin, no tiene antes y
  después y no está indexado por persona). Sigue siendo el registro forense.
- **Sueldo: no existe.** No hay ninguna columna ni tabla de sueldo en las migraciones. Lo único
  relacionado es la carpeta de archivos `compensation` / `payslips` (`employee_files.category`,
  `documents.category`) y el texto "Historial salarial y promociones" de
  `src/locales/es/records.ts`. `docs/ANALISIS-Y-PLAN.md` dice que Nómina "no liquida sueldos".
- **Cifrado (B10):** el Worker cifra con AES-256-GCM (`src/server/crypto/*`), con un sobre
  `v1.<versión>.<iv>.<cifrado>` y AAD `huma:v1:<org>:<tabla>.<columna>:<clave de fila>`
  (`valueAad`, con `EnvelopeTable = "employee_sensitive" | "employee_drafts"` en
  `src/server/crypto/envelope.ts`). El mantenimiento cubre solo esas dos tablas:
  `reseal_sensitive_row`, `reseal_draft` y `delete_retired_org_key` (que revisa versiones en
  `employee_sensitive` y en los borradores), en `20261214100000_encryption_maintenance.sql`. Los
  scripts `scripts/rotate-org-key.ts`, `scripts/export-org.ts` y `scripts/sensitive-io.ts`
  también conocen solo esas tablas.
- **Otras fuentes por persona que ya existen:**
  - `exit_details` (tipo, motivo, notas; RLS `payroll | offboarding | analytics | records` view).
  - `onboarding_buddies` (RLS `onboarding:view`) y el evento `buddy_changed` con
    `{"buddyEmployeeId": {"from", "to"}}`.
  - `preboarding_submissions` (`submitted_at`, `fields_submitted`, `files_submitted`; RLS
    `onboarding:view` o `records:view`).
  - `absences` (B13: `start_on`, `end_on`, `type_id`, `notes`, `proof_file_id`, `cancelled_at`;
    RLS `absences:view`).
  - `document_recipients` + `documents` (`sent_on`, `signed_on`, `status` con `declined` y
    `signed_offline`; RLS `documents:view`).
  - `employee_files` (`name`, `category`, `source`, `created_at`; RLS `records:view`; los
    comprobantes de ausencia usan `source = 'absence'`).
  - `leader_alert_log` (B13; RLS solo owner/admin).
  - `employees.probation_end_on` y `organizations.probation_months` (B13).
  - El checklist de onboarding (`employee_checklists.state`) **no guarda fechas por paso** ni
    escribe eventos ni auditoría.
- **Encuestas (B5, `docs/B5-DESIGN.md` §1):** `survey_invitations` (con `responded`,
  `reminders_sent`, `last_reminded_at`) y `survey_responses` **no tienen política de `select`**:
  ni el owner las lee. `scripts/org-lifecycle.ts` excluye `survey_invitations` del export porque
  "vincula personas con campañas". Los recordatorios en `email_outbox` revelan quién no había
  respondido (límite (b) documentado en B5).
- **Permisos:** `can_view_people` deja leer `employees` con casi cualquier módulo. Los datos
  sensibles (`employee_sensitive`) se leen solo con `records:edit`: **un dato delicado exige el
  nivel `edit` del módulo**, y este bloque usa el mismo criterio para el sueldo. Cada lectura
  descifrada de sensibles escribe `employee_sensitive.viewed` en `audit_log`
  (`getEmployeeDetail`). Los guards de server functions usan
  `withPeople(session, modules, level, run)`, un helper **privado** de
  `src/lib/people.functions.ts` (cada `<dominio>.functions.ts` nuevo arma su propio wrapper,
  como `withAbsences` en `absences.functions.ts`), que llama a
  `requireModule`, y `meets(ctx.access, modules, level)` (los dos en
  `src/server/people/context.ts`). `getMyAccessFn` devuelve solo `{ access }`, sin el rol.
- **Errores en el cliente:** `mapDbError` (`src/server/people/errors.ts`) solo mira el mensaje
  con `P0001` (`stale_version`, `invalid_transition`, etc.) y con `23505` (por nombre de
  constraint). Todo `22xxx` termina en `invalid` sin mirar el mensaje. `isFinalPeopleError` trata
  como definitivos solo 400, 401, 403, 404 y 409, y `src/router.tsx` lo usa como predicado de
  `retry`: otro status (por ejemplo 422) hace que React Query reintente una vez.
- **Caché de React Query:** las claves de personas cuelgan de `["people", orgId, ...]`, y
  `USER_SCOPED_QUERY_ROOTS` (`src/lib/people/cache-scope.ts`) borra esas raíces cuando cambia el
  usuario. B13 usa `["people", orgId, "absences"]` y `["people", orgId, "buddy"]` por eso. Una
  raíz nueva fuera de esa lista sobrevive a un cambio de usuario en el mismo navegador.
- **Analytics** (`public.analytics_people`, `20261220100000_analytics_people.sql`) usa el área
  **actual** de cada persona para cualquier período: no hay historia de áreas. Su "activo en D" es
  `hire_date <= D and (exit_date is null or exit_date > D)` con las fechas **actuales**: no
  modela bajas pasadas de alguien recontratado (`reactivate_employee` pone `exit_date = null` y
  deja `hire_date` como estaba).
- **B17 ya tiene borrador** (`B17-feriados-convenios.md`, prefijo `20270104`): el convenio y la
  categoría **no** van en `employees`, viven en `employee_labor_agreements` (con
  `effective_from`, RLS `absences | payroll | records` view) y sus cambios se auditan como
  `labor_agreement.assigned`. B17 no escribe eventos de ciclo de vida.
- **B15** (recibos) exige `payslips:view` para ver sus envíos en la línea de tiempo (su decisión
  33): con `documents:view` solo, los recibos no aparecen.
- **Export y tests de plataforma:**
  - `scripts/org-lifecycle.test.ts` exige que toda tabla `public` nueva esté en `EXPORT_TABLES`
    o en `EXCLUDED_TABLES`.
  - `supabase/tests/database/00_security_lint.test.sql` exige RLS forzada, nada de políticas de
    escritura y que toda función `public` con `p_org` llame a `can_access`, `has_role` o
    `require_access`. Las excepciones van en `sec_porg_exceptions` y son solo para funciones
    exclusivas de `service_role`.

## Decisiones (vinculantes para el contrato)

### A. Historia laboral con fecha efectiva

1. **Tabla nueva `employee_job_history`, no solo eventos ni `audit_log`.** Motivos: los eventos
   no tienen fecha efectiva elegible ni foto inicial, mezclan tipos y guardan el área por
   nombre, y `audit_log` no tiene antes y después. Además, el sueldo no puede ir en una tabla
   que lee `records:view`. `employment_lifecycle_events` **sigue igual** como relato (las
   etapas, el buddy y los cambios de datos se siguen escribiendo; los tests de B2 no cambian).
2. **Modelo delta con foto base.** Cada fila trae `changed_fields text[]` y valores tipados solo
   para esos campos. La fila `baseline` (una por persona) trae los 7 campos y rige desde
   `hire_date`. Campos: `position`, `department_id`, `location_id`, `manager_id`, `modality`,
   `contract_type`, `work_schedule`. El estado a una fecha D se arma tomando, para cada campo, la
   última fila no anulada con `effective_from <= D` que incluye ese campo (orden
   `effective_from`, después `seq`). Se calcula en TypeScript con una función pura y testeada
   (`src/lib/job-history/fold.ts`). No hay gemela en SQL; pgTAP verifica la invariante con
   consultas inline.
3. **Invariante:** para cada campo, la última fila vigente que lo incluye tiene el mismo valor
   que `employees` hoy. `employees` sigue siendo la fuente del estado actual, que es lo que leen
   todos los módulos, y la historia nunca lo contradice.
4. **Cómo se escribe (cubre a todos los que escriben):**
   - **Trigger `after insert` en `employees`:** crea la fila `baseline`. El `source` es `hire`
     para usuarios y `seed` para quien llama con permisos de confianza
     (`private.is_trusted_caller()`). Cubre `hire_employee`, `seed-demo` y los inserts de los
     tests.
   - **Trigger `after update of` los 7 campos y `hire_date` en `employees`:** inserta una fila
     `change` con los campos que cambiaron. La fecha efectiva sale del GUC de transacción
     `huma.job_effective_on` (lo setea `update_employee`) o, si no está, de
     `private.org_today(org)`. Si cambia `hire_date`, mueve el `effective_from` de la
     `baseline`. **Se corrige la `baseline` en lugar de agregar un cambio** en dos casos (la
     persona todavía no tiene filas que no sean `baseline`):
     - **Ingreso futuro:** mientras `org_today < hire_date` (todavía no empezó), lo que se edita
       es la foto de ingreso, no un cambio. Sin esto, el rango de la decisión 5 quedaría vacío
       para un `upcoming_hire` y toda edición daría error.
     - **Arreglo del seed:** quien llama es de confianza, así el `update({ manager_id })` de
       `seed-demo` no deja un "cambio de líder" fechado hoy.

     Si quien llama es de confianza y la persona **ya tiene** filas que no son `baseline`, el
     trigger agrega una fila `change` con `source = 'seed'` y fecha de hoy (la invariante se
     mantiene). Los cambios desde Editar no llevan motivo en v1 (`reason` nulo).

   - **Detalles para T1:** las dos funciones de trigger son `security definer` con
     `set search_path = ''` (las dispara también `service_role` desde `seed-demo`, que no tiene
     `insert` directo garantizado); comparan cada campo con `is distinct from` y no hacen nada si
     ninguno cambió (`update_employee` pone las 14 columnas en el `set`, así que el trigger
     `after update of` se dispara aunque solo cambie el nombre). El GUC se considera **no
     seteado** si `current_setting('huma.job_effective_on', true)` es nulo **o** `''` (en una
     conexión reusada, un GUC ya usado vuelve como `''`, no como nulo). Para corregir la
     `baseline`, la función de trigger pone el flag de transacción
     `huma.job_history_internal = 'on'` (y lo vuelve a `''` después), que es lo único que
     habilita esa escritura en la guarda (decisión 7).
   - **Backfill en la migración:** una `baseline` por empleado existente, con los valores
     actuales, `source = 'backfill'` y `effective_from = hire_date`. **No se reconstruye la
     historia anterior a B19 desde los eventos:** todavía no hay clientes y son datos de demo.
     Para fechas anteriores al backfill, la vista a una fecha lo avisa (decisión 22).

5. **Fecha efectiva en la edición.** `update_employee` acepta la clave nueva `effectiveOn`
   (`YYYY-MM-DD`; también `effective_on`, como `departmentName` / `department_name`) en
   `p_patch`. Por defecto es hoy en la zona de la empresa. Rango que valida la base:
   - `>= hire_date` y `<= hoy`. Formato inválido, fecha futura o anterior al ingreso: `22023`
     (→ `invalid`).
   - `>=` la fecha efectiva de la última fila vigente que incluye alguno de los campos que
     cambian. Si no: `P0001` `effective_before_last_change` (con `P0001` y no `22023`, porque
     `mapDbError` solo lee el mensaje con `P0001`).
   - **Ingreso futuro** (`org_today < hire_date`): no se aplica ni el valor por defecto ni el
     rango. Si viene `effectiveOn`, se ignora y se corrige la `baseline` (decisión 4).

   Para una persona dada de baja, la **pantalla** propone `least(hoy, exit_date)` como valor por
   defecto y tope, pero la base no lo exige: `start_offboarding` acepta una fecha de baja pasada,
   y si la base topeara en `exit_date`, una baja retrofechada antes del último cambio
   registrado haría fallar toda edición posterior con `effective_before_last_change`.

   Así, lo que se edita siempre pasa a ser el estado actual. La misma fecha va a
   `effective_date` de los eventos `position_changed`, `department_changed`, `location_changed`
   y `manager_changed` de esa llamada. `profile_updated` usa **siempre** `org_today`, para no
   retrofechar cambios de identidad. Si la llamada no cambia ninguno de los 7 campos,
   `effectiveOn` se ignora. Excepción: un ingreso futuro corrige la `baseline` (decisión 4) y la
   fecha no se pide. **Sin cambios con fecha futura en v1** (pedirían un cron que aplique el
   cambio el día que rige).

6. **Cargar historia previa.** RPC nueva `add_job_history_entry` para registrar cambios pasados
   sin tocar el estado actual. Sirve para empresas que llegan a HUMA con años de historia.
   - **Validaciones:** exige un motivo y `hire_date <= effective_from < hoy` (la pantalla topea
     además en la fecha de baja, como en la decisión 5). Una fila del mismo día que la `baseline` le gana por `seq`,
     y así se corrige la foto de ingreso. Toma `private.lock_employee(p_org, p_employee)` antes
     de insertar, para serializarse con `update_employee` (que bloquea la misma fila) y que la
     verificación de la invariante no corra en paralelo con una edición.
   - **El motivo es texto libre** (1 a 200): la pantalla avisa "no escribas datos de salud ni
     datos personales" (lo lee cualquiera con `records:view` o `payroll:view`).
   - **Regla única: la invariante se mantiene.** La RPC inserta y después verifica, para cada
     campo de la fila, que el valor vigente hoy siga siendo igual al de `employees`. Si no,
     `P0001` `affects_current` y la transacción vuelve atrás. En la práctica se acepta un campo
     si (a) hay una fila vigente posterior que lo incluye o (b) su valor es igual al actual. La
     pantalla avisa "esto cambia el dato actual: usá Editar con fecha efectiva".
   - **Cómo se carga, de lo más nuevo a lo más viejo.** Ejemplo: Ana entró en 2021 como
     Analista, fue Analista Sr desde marzo de 2023 y es Líder desde junio de 2024. Después del
     backfill su `baseline` dice "Líder" desde 2021. Se carga:
     1. "Líder desde 2024-06" (igual al actual: (b));
     2. "Analista Sr desde 2023-03" (hay fila posterior de `position`: (a));
     3. "Analista desde la fecha de ingreso" (le gana a la `baseline` por `seq`; hay filas
        posteriores: (a)).

     La UI lo explica y ordena el formulario así.

7. **Anular, no borrar.** `void_job_history_entry` pone `voided_at`, `voided_by` y
   `void_reason`. No se puede anular la `baseline`. Para cualquier otra fila vale la misma regla
   única: toma `private.lock_employee`, anula y verifica que el valor vigente de cada campo de la
   fila siga igual al de `employees` (si no, `affects_current`). La tabla es append-only (trigger
   de guarda `private.job_history_guard`). Solo deja pasar:
   - `voided_at`, `voided_by` y `void_reason` de nulo a valor, en filas que no son `baseline`;
   - el `effective_from` y los valores de la `baseline` en los casos de la decisión 4, solo con
     el flag `huma.job_history_internal = 'on'`;
   - el `delete` en cascada al borrar la empresa (estado: la organización ya no existe, como
     `lifecycle_events_immutable`).

   `recorded_by` y `voided_by` **no tienen FK** a `auth.users` (como `actor_user_id` de los
   eventos y `audit_log`): un `on delete set null` haría un `update` que la guarda rechaza, y
   `admin:delete-org --delete-orphan-users` borra usuarios.

8. **Nombres a mostrar:** la tabla guarda ids. La línea de tiempo y la vista a una fecha muestran
   el nombre **actual** del área, la sede y el líder (las áreas se archivan, no se borran). Si un
   área se renombró, se ve el nombre nuevo. Es aceptable y se documenta.
9. **Privacidad de identidad (Ley 26.743, art. 9).** Desde B19, `update_employee` escribe en
   `profile_updated`:
   - valores `from`/`to` **solo** de `modality`, `contract_type`, `work_schedule` y `hire_date`;
   - para `first_name`, `last_name`, `work_email`, `gender`, `gender_other` y `birth_date`, ni
     valores **ni el nombre del campo**: `changes.fields` lleva una sola vez el marcador
     `"identity"`. Los eventos se leen por RLS directa con `records:view` o `payroll:view` (un
     líder puede tenerlo), así que un `fields: ["gender"]` junto al género actual ya delataría el
     cambio aunque la línea de tiempo lo esconda. Los nombres exactos quedan solo en
     `audit_log` (`employee.updated` → `{fields}`, que lee owner/admin). El mail laboral entra
     en este grupo porque suele contener el nombre anterior.

   Una migración aparte **redacta los eventos viejos** con la misma regla: saca esas claves de
   `from` y de `to` y suma `"identity"` a `fields`. Es **irreversible** (los backups de Supabase
   conservan los valores viejos hasta que vencen; verificar la retención del plan). Deja una
   fila de auditoría **por empresa** con la cantidad (con `organization_id` nulo, la política de
   `audit_log` no se la muestra a nadie). La línea de tiempo muestra esos cambios como "Datos de
   identidad actualizados", sin valores y sin decir qué campo.

### B. Compensación (sujeta a tu decisión)

10. **Tabla propia `employee_compensations`**, nunca en eventos ni en la historia laboral. Una
    fila por cambio, con `effective_from`, monto, moneda (`ARS` por defecto, ISO 4217), período
    (`monthly`, `hourly` o `annual`) y motivo (`hire`, `raise`, `promotion`, `adjustment`,
    `correction` u `other`). Sin texto libre en v1. Se permite **fecha futura** de hasta 366
    días (un aumento acordado), porque no hay columna "sueldo actual" que mantener: el sueldo
    vigente es la última fila no anulada con `effective_from <= hoy`. Como mucho una fila vigente
    por persona y fecha. Con `exit_date`, la fecha tiene que ser `<= exit_date`. Si después se
    mueve `hire_date` (solo se puede en `upcoming_hire` u `onboarding`) y queda una fila anterior
    al ingreso, no se bloquea: el panel la marca "anterior al ingreso" y se anula a mano.
11. **Permiso: `payroll:edit`** para ver y para cargar. Owner y admin lo tienen siempre por
    `can_access`. Sigue el precedente de `employee_sensitive` (dato delicado = nivel `edit`) y
    deja afuera a quien solo tiene `payroll:view`, que hoy puede ser un líder o un analista. Se
    centraliza en `private.can_view_compensation(org)` en SQL y en
    `src/lib/timeline/permissions.ts` en TS, así que si B22 cambia los módulos se ajusta en un
    solo lugar.
12. **Monto cifrado** con el sobre `v1` de B10. La AAD es
    `huma:v1:<org>:employee_compensations.amount:<id de la fila>`, y el Worker genera el `id`
    antes de insertar, como hace `hire_employee` con el id del empleado. El texto plano es el
    decimal normalizado y **de ancho fijo**: 12 dígitos enteros con ceros a la izquierda, punto
    y 2 decimales (`"000001500000.00"`, siempre 15 caracteres). AES-GCM no oculta el largo: con
    `"1500000.00"` el largo del sobre delataría el orden de magnitud del sueldo a quien lea la
    columna (backups, export, un `select` con la clave secreta). La base no ve montos, así que no
    hay sumas ni promedios en SQL (está fuera de alcance igual). El mantenimiento de B10 se
    extiende a la tabla: `reseal_compensation_row`, `delete_retired_org_key`, rotación y export
    descifrado.
13. **Auditoría sin montos:** `employee_compensation.recorded` y `.voided` con `employeeId`,
    `compensationId`, `effectiveFrom`, `currency`, `period` y `reason`. **Nunca** el monto ni el
    porcentaje. **Las lecturas también se auditan**, como `employee_sensitive.viewed`: cada
    respuesta de `listCompensationsFn`, `getEmployeeTimelineFn` o `getEmployeeSnapshotFn` que
    **contiene** montos descifrados escribe `employee_compensation.viewed` (`targetType`
    `employee`, `targetId` el empleado, metadata `{ via: "panel" | "timeline" | "snapshot" }`),
    con `writeAudit` de `src/server/auth/audit.ts`. Sin montos no se escribe nada.
14. **Es informativo, no el libro legal.** El registro oficial de remuneraciones es el libro
    especial del art. 52 de la LCT o el libro de sueldos digital de ARCA (verificar con tu
    contador). La pantalla lo aclara en una línea.

### C. Línea de tiempo

15. **Lectura por fuente con el cliente RLS, armada en el servidor de la app** (patrón de
    `getEmployeeDetail`): cada fuente se consulta solo si `meets(ctx.access, ...)` da el
    permiso, y la RLS vuelve a filtrar. Hay una sola lectura `security definer` nueva:
    `employee_survey_invitations`, porque las invitaciones no tienen política. El sueldo se lee
    por RLS con `payroll:edit` y se descifra en el Worker. **Sin paginación en
    v1:** el volumen por persona es chico. Cada fuente trae hasta 500 filas (`SOURCE_CAP`) y, si
    se llega al tope, la respuesta lo marca (`truncated: [fuente]`). El filtrado por tipo y por
    año es del lado del cliente.
    - **Factibilidad en Workers (verificar):** una llamada hace unas 15 a 20 subrequests a
      Supabase (una por fuente, más keyring, `profiles`, catálogo y organización). Con el plan
      Free de Workers el tope es 50 subrequests y 10 ms de CPU por request. 10 ms puede no
      alcanzar para mapear y ordenar 13 fuentes × 500 filas y descifrar hasta 500 sobres. Con
      Paid, el CPU por defecto es mucho mayor. B10 todavía tiene "Workers Paid: verificar".
      Límites: <https://developers.cloudflare.com/workers/platform/limits/>. PostgREST corta en
      `max_rows = 1000` (`supabase/config.jsonc`), por arriba de `SOURCE_CAP + 1`. T8 mide el CPU
      de la llamada con un legajo de demo grande (observability o `wrangler tail`) y, si hace
      falta, baja `SOURCE_CAP`.
    - **Si una fuente falla** (error de base), la llamada entera falla (`failed`, sin datos
      parciales). La única excepción es el sueldo sin llave: la fuente se omite y la respuesta
      la lista en `unavailable`.
16. **Lista blanca por tipo, nunca `changes` crudo.** Cada fila se convierte en un
    `TimelineItem` con campos fijos (tabla de abajo) en `src/server/timeline/sanitize.ts`. Lo que
    no está en la lista no sale del servidor.
17. **Fuentes, permiso y qué se muestra:**

| Tipo (`kind`)                                                                                            | Fuente                                                                                                                                                                     | Permiso extra (además de `records:view` o `payroll:view`)                                                                                                 | Se muestra                                                                                                                                                                                                                                                                                    | Nunca                                                                      |
| -------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------- |
| `hired`, `onboarding_started`, `onboarding_completed`, `exit_cancelled`, `exit_completed`, `reactivated` | `employment_lifecycle_events`                                                                                                                                              | —                                                                                                                                                         | etapa desde/hacia, fecha efectiva, quién                                                                                                                                                                                                                                                      | —                                                                          |
| `offboarding_started`                                                                                    | evento + la fila de `exit_details` con `exit_date = effective_date` del evento y el `created_at` más cercano anterior o igual al del evento (sin fila: sin tipo ni motivo) | tipo y motivo solo con `payroll`, `offboarding` o `analytics` view (B22, decisión 13; B19 lo aplica en la app aunque la decisión 13 de B22 no se apruebe) | fecha de baja (si es futura, "programada"); tipo de baja y motivo con el permiso                                                                                                                                                                                                              | `exit_details.notes`, `rehire_eligible`                                    |
| `job_changed`                                                                                            | `employee_job_history` (`kind <> 'baseline'`, no anuladas) + eventos viejos `position/department/location/manager_changed` (ver 18)                                        | —                                                                                                                                                         | por campo: antes → después (nombres actuales), motivo si hay, quién                                                                                                                                                                                                                           | —                                                                          |
| `profile_updated`                                                                                        | evento                                                                                                                                                                     | —                                                                                                                                                         | etiquetas de campos no identitarios, **sin** `modality`, `contract_type` ni `work_schedule` (van como `job_changed`, decisión 18); los identitarios (o el marcador `identity`) como un único "datos de identidad"; si no queda nada, el ítem no se muestra                                    | valores de nombre, mail, género, nacimiento; qué campo de identidad cambió |
| `sensitive_updated`                                                                                      | evento                                                                                                                                                                     | etiquetas de campo solo con `records:edit`                                                                                                                | "Datos sensibles actualizados" (+ etiquetas con `records:edit`)                                                                                                                                                                                                                               | valores                                                                    |
| `buddy_changed`                                                                                          | evento                                                                                                                                                                     | —                                                                                                                                                         | buddy anterior y nuevo (nombre)                                                                                                                                                                                                                                                               | —                                                                          |
| `preboarding_submitted`                                                                                  | `preboarding_submissions` (`submitted_at` no nulo)                                                                                                                         | `onboarding:view` o `records:view`                                                                                                                        | cantidad de campos y archivos enviados                                                                                                                                                                                                                                                        | nombres de campo sensibles, valores, IP, user agent                        |
| `compensation_changed`                                                                                   | `employee_compensations` (no anuladas)                                                                                                                                     | `payroll:edit`                                                                                                                                            | monto, moneda, período, % contra la anterior (misma moneda y período), motivo, "programado" si futura                                                                                                                                                                                         | — (sin el permiso, la fuente no existe para quien mira)                    |
| `absence`                                                                                                | `absences` (`cancelled_at is null`)                                                                                                                                        | `absences:view`                                                                                                                                           | tipo (nombre o clave i18n), desde, hasta, días corridos, "con comprobante"                                                                                                                                                                                                                    | notas, archivo del comprobante                                             |
| `document_sent`, `document_signed`, `document_declined`                                                  | `document_recipients` + `documents` (sin `status = 'cancelled'`: un envío anulado no se muestra)                                                                           | `documents:view`; los lotes de recibos de B15, solo con `payslips:view` (si B15 está en `main`)                                                           | nombre y categoría del documento, fecha de envío (`sent_on`), firma (`signed_on`, también para `signed_offline`) o rechazo (`declined_at` en la zona de la empresa), "firmado en papel"                                                                                                       | evidencia, IP, OTP, links, `decline_reason`, `documents.message`           |
| `file_added`                                                                                             | `employee_files` con `source in ('record', 'preboarding')`                                                                                                                 | `records:view`                                                                                                                                            | nombre, categoría o carpeta, quién                                                                                                                                                                                                                                                            | el archivo (se descarga desde Documentos, capa B3)                         |
| `survey_invited`                                                                                         | RPC `employee_survey_invitations`                                                                                                                                          | `surveys:view` (la RPC exige además `records` o `payroll` view)                                                                                           | nombre de la campaña, tipo (`one_off`, ingreso, salida), fecha de invitación, estado de la campaña                                                                                                                                                                                            | `responded`, recordatorios, revocación, respuestas                         |
| `leader_alert_sent`                                                                                      | `leader_alert_log`                                                                                                                                                         | owner/admin (rol)                                                                                                                                         | hito, fecha del hito, "marcado hecho" si `done_at` tiene valor (B13 v1 no lo completa)                                                                                                                                                                                                        | mail del líder                                                             |
| `probation_end`, `work_anniversary`                                                                      | derivados en TS de `employees` y `organizations.probation_months`                                                                                                          | —                                                                                                                                                         | fecha de fin de prueba = `coalesce(employees.probation_end_on, hire_date + probation_months meses)`, la misma regla que `private.leader_milestone_on` (solo `contract_type = 'employee'` o nulo; con `probation_months = 0` y sin `probation_end_on`, no hay hito); cada aniversario cumplido | —                                                                          |

18. **Sin duplicados con los eventos viejos:** los eventos `position_changed`,
    `department_changed`, `location_changed` y `manager_changed`, y las claves `modality`,
    `contract_type` y `work_schedule` de `profile_updated`, se muestran como `job_changed`
    **solo si** su `created_at` es anterior al `recorded_at` de la `baseline` de esa persona
    (es decir, son de antes de B19). Desde ahí, la historia laboral es la única fuente de
    `job_changed`. Para un ingreso nuevo, la `baseline` es del alta y todo evento es posterior:
    no se duplica nada. Es una función pura testeada.
    - Las claves `modality`, `contract_type` y `work_schedule` se sacan **siempre** del ítem
      `profile_updated` (antes de B19 pasan a `job_changed`; después, ya están en la historia
      laboral). Si el ítem queda sin campos, no se muestra.
    - Las correcciones de la foto de un ingreso futuro (decisión 4) no dejan fila nueva: no
      aparecen como cambio. El evento `position_changed` (u otro) que escribe esa edición es
      posterior a la `baseline` y por esta regla tampoco se muestra.
    - Los cambios hechos por las fusiones de áreas y sedes de `20261210000000_admin_settings.sql`
      no dejaron evento: no aparecen (es aceptable, son datos de demo).
19. **Nada de `email_outbox` ni de `audit_log` en la línea de tiempo.** El outbox revela quién
    no respondió una encuesta (límite (b) de B5). La auditoría queda para el forense de
    owner/admin.
20. **Quién hizo el cambio:** nombre desde `profiles` (RLS `shares_org`) para `actor_user_id`,
    `recorded_by` o `created_by`. Si el id es nulo (seed, cron, migración), se ve "Sistema". Si
    hay id pero el perfil no se puede leer (alguien que ya no es miembro), se ve "Usuario
    anterior", no "Sistema".
21. **Onboarding:** los hitos son `onboarding_started`, `onboarding_completed`, `buddy_changed`
    y `preboarding_submitted`. Los pasos del checklist no tienen fecha: quedan fuera hasta que
    B20 los registre.

### D. Vista a una fecha

22. **Server function `getEmployeeSnapshotFn({ employeeId, on })`** con el mismo guard que la
    línea de tiempo. Devuelve:
    - **Situación** `not_hired | employed | exited` (decisión 23) y la antigüedad a esa fecha.
    - **Los 7 campos laborales** (fold de la decisión 2) con nombres.
    - **Sueldo vigente** a esa fecha, solo con `payroll:edit`. Sin el permiso, la clave no
      viene.
    - **Ausencia de ese día**, solo con `absences:view`: tipo, sin notas.
    - **Conteos** de documentos firmados (`documents:view`) y de archivos del legajo
      (`records:view`) hasta esa fecha.
    - **`approximate: true` y `cutoverOn`** cuando la fecha es anterior a `cutoverOn`, que es
      el `recorded_at` de una `baseline` con `source = 'backfill'` pasado a fecha en la zona de
      la empresa. La pantalla dice: "La historia con fecha efectiva empieza el <cutoverOn>.
      Para fechas anteriores se muestran los datos de ese corte; los cambios previos están en la
      línea de tiempo".
    - **Fuentes no disponibles:** `unavailable: ["compensation"]` si no hay llave de cifrado
      (como en la línea de tiempo); la tarjeta muestra "sueldo no disponible" en lugar del
      monto.
    - **Datos personales y sensibles: no tienen historia, por diseño** (Ley 25.326, art. 4: datos
      exactos y no excesivos). La tarjeta lo dice y no los muestra.
23. **Situación a una fecha** (función pura `src/lib/timeline/status-at.ts`): `not_hired` si
    D < `hire_date`; `exited` si hay un evento `reactivated` con `changes.from.exitDate = X`,
    fecha efectiva R y X ≤ D < R (recontrataciones); `exited` si `exit_date` no es nulo y
    D ≥ `exit_date`; si no, `employed`. **Extiende** el "activo en D" de `analytics_people`
    (`hire_date <= D` y `exit_date` nulo o `> D`, con las fechas actuales) con las bajas pasadas
    de los recontratados, que `analytics_people` no ve. Los dos coinciden para quien nunca fue
    recontratado. La antigüedad a D es `D − hire_date` sin descontar el período de baja de un
    recontratado (el cómputo legal de antigüedad tras un reingreso, LCT art. 18, es consulta
    para tu contador: verificar); la tarjeta lo aclara cuando hubo una recontratación. Si al
    recontratar (por `start_onboarding`, que deja la etapa en `onboarding`) se movió `hire_date`
    a la fecha de reingreso, el período anterior se ve como `not_hired`: limitación de v1,
    documentada en la tarjeta.
24. **Rango de fechas:** desde `hire_date` (o antes, para mostrar `not_hired`) hasta hoy. Una
    fecha futura se rechaza (`invalid`).

## Modelo de datos (borrador para la T0)

Migraciones (todas dentro de `20270106000000`–`20270106099999`):

| Archivo                                                             | Tarea | Contenido                                                                                                                                                                                              |
| ------------------------------------------------------------------- | ----- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `supabase/migrations/20270106000000_job_history.sql`                | T1    | tipos, `employee_job_history`, triggers en `employees`, guarda, backfill, RLS, `update_employee` redefinida, `add_job_history_entry`, `void_job_history_entry`, `private.can_view_job_history`, grants |
| `supabase/migrations/20270106000010_lifecycle_identity_privacy.sql` | T1    | redacción única de `profile_updated` viejos (decisión 9)                                                                                                                                               |
| `supabase/migrations/20270106000100_compensation.sql`               | T2    | tipos, `employee_compensations`, RLS, `record_compensation`, `void_compensation`, `reseal_compensation_row`, `delete_retired_org_key` redefinida                                                       |
| `supabase/migrations/20270106000200_timeline_reads.sql`             | T6    | `employee_survey_invitations`                                                                                                                                                                          |

Si alguna tarea tiene que agregar **valores** a un enum existente, va en un archivo propio
anterior al que los usa (`20270106000005_*_enums.sql` o `20270106000095_*_enums.sql`), como en
B13. Con este borrador no hace falta: solo se **crean** tipos nuevos.

```text
-- A (T1)
create type public.job_history_kind as enum ('baseline', 'change', 'historical');
create type public.job_history_source as enum ('hire', 'backfill', 'seed', 'edit', 'manual');

employee_job_history
  id uuid pk default gen_random_uuid()
  seq bigint generated always as identity unique            -- desempate en la misma fecha
  organization_id uuid not null → organizations on delete cascade
  employee_id uuid not null; FK (organization_id, employee_id) → employees on delete cascade
  kind public.job_history_kind not null
  source public.job_history_source not null
    check ((kind = 'baseline' and source in ('hire', 'backfill', 'seed'))
        or (kind = 'change' and source in ('edit', 'seed'))
        or (kind = 'historical' and source in ('manual', 'seed')))
  effective_from date not null
  changed_fields text[] not null
    check (cardinality(changed_fields) >= 1 and changed_fields <@ array['position','department_id',
      'location_id','manager_id','modality','contract_type','work_schedule'])
    check (kind <> 'baseline' or changed_fields @> array[<los 7>])
  position text check (length(position) <= 120)
  department_id uuid;  FK (organization_id, department_id) → departments
  location_id uuid;    FK (organization_id, location_id) → locations
  manager_id uuid;     FK (organization_id, manager_id) → employees (sin acción, como
                       employees.manager_id: un "set null" haría un update que la guarda bloquea
                       durante el borrado en cascada de la empresa)
  modality public.work_modality
  contract_type public.contract_type
  work_schedule public.work_schedule
  check (manager_id is null or manager_id <> employee_id)
  check (not ('department_id' = any(changed_fields)) or department_id is not null)  -- área obligatoria
  reason text check (reason is null or length(trim(reason)) between 1 and 200)
  check (kind <> 'historical' or reason is not null)
  recorded_by uuid                            -- sin FK (decisión 7); null = sistema/seed
  recorded_at timestamptz not null default now()
  voided_at timestamptz, voided_by uuid (sin FK),
  void_reason text check (void_reason is null or length(trim(void_reason)) between 1 and 200)
  check ((voided_at is null) = (void_reason is null))
  check (voided_at is not null or voided_by is null)
  check (kind <> 'baseline' or voided_at is null)
  unique index employee_job_history_one_baseline on (employee_id) where kind = 'baseline'
  index (organization_id, employee_id, effective_from, seq)
  índices de FK: (organization_id, department_id), (organization_id, location_id),
                 (organization_id, manager_id)
  triggers: forbid_org_change (B2), private.job_history_guard (before update/delete, por fila,
            y before truncate, por sentencia; flag huma.job_history_internal, decisión 7)
  RLS: enable + force; select: private.can_view_job_history(organization_id)
       (= can_access(records, view) or can_access(payroll, view))
  grants: revoke all from public, anon, authenticated; grant select to authenticated;
          grant select, insert to service_role (T8 inserta historia de demo directo, como
          employment_lifecycle_events); revoke de la secuencia de seq igual que en B2

-- B (T2)
create type public.compensation_period as enum ('monthly', 'hourly', 'annual');
create type public.compensation_reason as enum ('hire', 'raise', 'promotion', 'adjustment',
  'correction', 'other');

employee_compensations
  id uuid pk                                  -- lo genera el Worker (AAD)
  organization_id uuid not null → organizations on delete cascade
  employee_id uuid not null; FK (organization_id, employee_id) → employees on delete cascade
  effective_from date not null
  amount text not null check (amount ~ '<ENVELOPE_PATTERN_SOURCE de src/server/crypto/envelope.ts>'
    and length(amount) <= 512)
  currency text not null default 'ARS' check (currency ~ '^[A-Z]{3}$')
  period public.compensation_period not null default 'monthly'
  reason public.compensation_reason not null
  recorded_by, recorded_at, voided_at, voided_by, void_reason (como arriba: sin FK a
    auth.users, con los mismos checks)
  unique index employee_compensations_one_per_day on (employee_id, effective_from)
    where voided_at is null
  index (organization_id, employee_id, effective_from desc)
  triggers: forbid_org_change; guarda: solo se pueden poner voided_* (de null a valor) y `amount`
    desde reseal_compensation_row (flag de transacción `huma.compensation_reseal = on`); delete
    solo en cascada de la empresa (estado, como lifecycle_events_immutable); truncate nunca
  RLS: enable + force; select: private.can_view_compensation(organization_id)
       (= can_access(payroll, edit))
  grants: grant select to authenticated; grant select, insert to service_role (export,
          rotación y sueldos de demo de T8)
```

Funciones (security definer, `set search_path = ''`, `revoke execute ... from public, anon` y,
salvo las de `service_role`, `grant ... to authenticated`; orden: permiso → fila dentro de la
empresa → escritura → `audit_log` en la misma transacción):

```text
-- A (T1)
private.can_view_job_history(org uuid) returns boolean                      helper de RLS
private.job_history_on_employee_insert()  trigger after insert on employees  → baseline
    -- security definer, set search_path = ''.
private.job_history_on_employee_update()  trigger after update of position, department_id,
    location_id, manager_id, modality, contract_type, work_schedule, hire_date on employees
    -- security definer, set search_path = ''. No hace nada si ninguno de los 7 campos ni
    -- hire_date cambió (is distinct from). Lee current_setting('huma.job_effective_on', true)
    -- (nulo o '' = no seteado → org_today). Valida el rango de la decisión 5
    -- (P0001 effective_before_last_change; 22023 job_history_before_hire si hire_date queda
    -- después de una fila vigente que no es baseline). Corrige la baseline (sin fila nueva) si
    -- org_today < old.hire_date o < new.hire_date (si cualquiera de las dos es futura), o si
    -- quien llama es de confianza, siempre que no haya filas que no sean baseline (decisión 4),
    -- con el flag huma.job_history_internal; mueve el effective_from de la baseline si cambia
    -- hire_date.
private.job_history_guard()               trigger before update/delete/truncate on employee_job_history
private.job_history_backfill() returns integer                               solo la migración y pgTAP
    -- una baseline source 'backfill' por empleado sin baseline; idempotente.
update_employee(p_org, p_employee, p_patch, p_ip)                           (existente) records|payroll:edit
    -- + clave effectiveOn / effective_on (se saca del patch antes de patch_to_columns, que
    -- rechaza claves desconocidas), set_config local del GUC, effective_date de los 4 eventos
    -- *_changed = effectiveOn (profile_updated con org_today), privacidad de identidad
    -- (decisión 9). Misma firma: create or replace, sin tocar grants.
add_job_history_entry(p_org uuid, p_employee uuid, p_entry jsonb, p_ip inet default null)
    returns uuid                                                            records|payroll:edit
    -- p_entry = {effectiveOn, reason, position?, departmentId?, locationId?, managerId?,
    --   modality?, contractType?, workSchedule?}; claves desconocidas → 22023;
    --   private.lock_employee; hire_date <= effectiveOn < org_today; inserta
    --   y después verifica la invariante campo por campo (P0001 affects_current si falla);
    --   manager de la empresa y distinto del empleado (sin chequeo de ciclos a fecha pasada);
    --   audit employee_job_history.added {employeeId, entryId, effectiveOn, fields} (sin
    --   valores ni motivo).
void_job_history_entry(p_org uuid, p_entry_id uuid, p_reason text, p_ip inet default null)
                                                                            records|payroll:edit
    -- fila de la empresa (si no, P0002); private.lock_employee del empleado de la fila;
    -- baseline → P0001 affects_current; anula y verifica la invariante como arriba;
    -- ya anulada → P0001 already_voided; audit employee_job_history.voided {employeeId, entryId, fields}.
private.redact_identity_events() returns integer                            solo la migración y pgTAP
    -- (T1, archivo 000010) deshabilita employment_lifecycle_events_no_update, reescribe,
    -- vuelve a habilitarlo y escribe una fila de audit_log por empresa con la cantidad.
    -- private.job_history_backfill y private.redact_identity_events: revoke all from public,
    -- anon, authenticated, service_role (nadie las llama por la API).

-- B (T2)
private.can_view_compensation(org uuid) returns boolean                     can_access(payroll, edit)
record_compensation(p_org uuid, p_employee uuid, p_id uuid, p_entry jsonb, p_ip inet default null)
    returns uuid                                                            payroll:edit
    -- p_entry = {effectiveOn, amount (sobre v1), currency, period, reason}; claves desconocidas
    --   → 22023; private.lock_employee; effectiveOn entre hire_date y org_today + 366 (y
    --   <= exit_date); 23505 si ya hay una fila vigente ese día (constraint
    --   employee_compensations_one_per_day → compensation_duplicate_day) o si p_id ya existe;
    --   audit sin monto (decisión 13).
void_compensation(p_org uuid, p_id uuid, p_reason text, p_ip inet default null)  payroll:edit
    -- fila de la empresa (si no, P0002); ya anulada → P0001 already_voided.
reseal_compensation_row(p_org uuid, p_id uuid, p_expected text, p_amount text, p_reason text)
    returns boolean                                                         solo service_role
    -- compare-and-swap como reseal_sensitive_row; audit employee_compensation.<p_reason>.
delete_retired_org_key(...)                                                 (existente, redefinida)
    -- suma: exists (select 1 from employee_compensations c where c.organization_id = p_org
    --   and starts_with(c.amount, v_prefix)) → key_in_use.

-- C (T6)
employee_survey_invitations(p_org uuid, p_employee uuid)
    returns table (campaign_id uuid, campaign_name text, kind public.survey_kind,
                   campaign_status public.survey_status, invited_on date)
                                              surveys:view Y (records:view o payroll:view)
    -- language plpgsql stable. Primero los dos require_access (si no, 42501), después el
    -- empleado de la empresa (si no, P0002). Exige también records|payroll view porque la RPC
    -- se puede llamar directo por PostgREST: con solo surveys:view alguien sin acceso al legajo
    -- listaría a qué encuestas invitaron a cada persona (los ids de empleado los ve casi
    -- cualquier módulo por can_view_people). invited_on = created_at en la zona de la empresa;
    -- orden fijo (invited_on desc, campaign_id); incluye invitaciones revocadas sin decirlo;
    -- NUNCA responded, reminders_sent, last_reminded_at ni revoked_at. Solo lectura: sin
    -- audit_log (como las otras lecturas). Las campañas canceladas no aparecen (B5 borra sus
    -- invitaciones).
```

Server functions y módulos (patrón B2/B13: `src/lib/<dominio>.functions.ts` +
`src/server/<dominio>/` + `src/lib/<dominio>/{types,schemas,queries,hooks}.ts`):

| Server function         | Archivo                             | Guard                                                  |
| ----------------------- | ----------------------------------- | ------------------------------------------------------ |
| `listJobHistoryFn`      | `src/lib/job-history.functions.ts`  | `records` o `payroll` view                             |
| `addJobHistoryEntryFn`  | ídem                                | `records` o `payroll` edit                             |
| `voidJobHistoryEntryFn` | ídem                                | ídem                                                   |
| `updateEmployeeFn`      | existente (`people.functions.ts`)   | sin cambios; el schema suma `effectiveOn`              |
| `listCompensationsFn`   | `src/lib/compensation.functions.ts` | `payroll` edit                                         |
| `recordCompensationFn`  | ídem                                | `payroll` edit                                         |
| `voidCompensationFn`    | ídem                                | `payroll` edit                                         |
| `getEmployeeTimelineFn` | `src/lib/timeline.functions.ts`     | `records` o `payroll` view; cada fuente con su permiso |
| `getEmployeeSnapshotFn` | ídem                                | ídem                                                   |

Claves de React Query (todas bajo la raíz `people`, que ya está en `USER_SCOPED_QUERY_ROOTS` y
que `usePeopleActions` invalida entera con `peopleKeys.all(orgId)`; así un cambio de usuario
borra los sueldos en caché y una edición del legajo refresca la historia sin tocar
`src/lib/people/actions.ts`):

- `["people", orgId, "job-history", employeeId]` (T4);
- `["people", orgId, "compensation", employeeId]` (T5);
- `["people", orgId, "timeline", employeeId]` y
  `["people", orgId, "timeline", employeeId, "snapshot", on]` (T6).

Los hooks de mutación de T4 y T5 invalidan `["people", orgId]`, como `usePeopleActions`.

i18n (claves solo se agregan): namespaces nuevos `jobHistory`, `compensation` y `timeline`
(`src/locales/{es,en}/<ns>.ts`, se descubren solos por `import.meta.glob` en
`src/locales/index.ts`), y claves nuevas en `employeeEdit` (campo de fecha efectiva). Las fechas
`YYYY-MM-DD` se formatean como fecha de calendario (sin `new Date("YYYY-MM-DD")` en hora local,
que en UTC−3 muestra el día anterior), y los montos con `Intl.NumberFormat` del idioma.

## Tareas

Parte A: T1, T4. Parte B: T2, T3, T5. Partes C y D: T6, T7. Después: T8 a T10.

| Tarea | Esfuerzo              | Depende de                                                                  | En paralelo con |
| ----- | --------------------- | --------------------------------------------------------------------------- | --------------- |
| T0    | alto                  | —                                                                           | —               |
| T1    | **alto (no bajar)**   | T0                                                                          | T2, T3          |
| T2    | **alto (no bajar)**   | T0                                                                          | T1, T3          |
| T3    | **alto (no bajar)**   | T0 (usa los nombres de T2); su aceptación de punta a punta, también T2      | T1, T2          |
| T4    | medio                 | T1                                                                          | T2, T3          |
| T5    | medio                 | T2, T3 y T4 (usa los códigos de error que agrega T4)                        | T6              |
| T6    | **alto (no bajar)**   | T1, T2, T3 y T4 (usa `fold.ts` y los tipos de `src/lib/job-history/`)       | T5              |
| T7    | medio                 | T4, T5, T6 (y B22 en `main` para la pestaña de compensación, ver "Montaje") | —               |
| T8    | medio                 | T7                                                                          | —               |
| T9    | **alto, dos agentes** | T8                                                                          | —               |
| T10   | coordinador           | T9                                                                          | —               |

Orden resultante: T0 → (T1, T2, T3) → T4 → (T5, T6) → T7 → T8 → T9 → T10. T4 puede arrancar
apenas termina T1, aunque T2 y T3 sigan.

Si decidís **no** guardar sueldos, se saltean T2, T3 y T5. T6 no arma la fuente
`compensation_changed`, la vista a una fecha no trae sueldo, T1 no registra
`employee_compensations` en el export y T4 no agrega `compensation_duplicate_day`.

### T0. Contrato — esfuerzo alto

Verificar este documento contra el código del momento, porque B14, B17 o B22 pueden haber
cambiado `employees`, `update_employee`, `hire_employee` o las pantallas antes. Revisar:

- La **última** definición de `update_employee` y de `hire_employee`:
  `grep -n "function public.update_employee(" supabase/migrations/*.sql` (hoy solo en
  `20261205000000_people.sql`). Si otro bloque la redefinió, B19 copia **esa** versión.
- Si B17 está en `main`: `employee_labor_agreements` es una fuente más de la línea de tiempo
  (ver Dependencias), **no** un campo de la historia laboral. Si algún bloque agregó columnas
  laborales a `employees`, anotar si suman a la historia (decisión 2).
- Si B22 ya mergeó la ficha unificada (dónde se monta T7), si aplicó su decisión 13
  (`exit_details`) o si cambió los módulos (decisión 11).
- Si B14, B15, B16 o B20 están en `main` (fuentes condicionales de T6, ver Dependencias) y, para
  B15, el nombre exacto del permiso `payslips` y cómo se identifica un lote de recibos en
  `documents`.
- Que los prefijos de migración sigan libres.
- La **decisión tuya sobre sueldos** (parte B sí o no): define si T1 registra
  `employee_compensations` en el export y si corren T2, T3 y T5.

Escribir `docs/B19-DESIGN.md` **solo con los desvíos** respecto de este archivo (nombres,
firmas, archivos por tarea). Si no hay desvíos, el archivo dice "sin desvíos" y la fecha. Sin
código.

### Parte A. Historia laboral

**T1. Migración de historia laboral, privacidad de identidad y pgTAP — esfuerzo alto (no
bajar)** (en paralelo con T2 y T3)

Archivos exclusivos:

- `supabase/migrations/20270106000000_job_history.sql`
- `supabase/migrations/20270106000010_lifecycle_identity_privacy.sql`
- `supabase/tests/database/b19_job_history.test.sql`
- `supabase/tests/database/b19_identity_privacy.test.sql`
- `scripts/org-lifecycle.ts` (**solo T1 lo toca**, así T1 y T2 no chocan): después de
  `employment_lifecycle_events`, `{ table: "employee_job_history", scope: "org", orderBy: ["seq"] }`
  y, **si la parte B está aprobada** (lo dice la T0),
  `{ table: "employee_compensations", scope: "org", orderBy: ["id"] }` (el export lo descifra
  T3). `org-lifecycle.test.ts` solo exige que toda tabla de las migraciones esté listada, así
  que listar una tabla que T2 todavía no creó no rompe el test.

Contenido: todo lo de la parte A del modelo.

- **`update_employee`:** se redefine con `create or replace` y la misma firma. Copiar la
  definición vigente y agregar solo:
  - leer `effectiveOn` (o `effective_on`) y quitarlo del patch, como `departmentName`;
  - validar el formato y el rango de la decisión 5 (`22023`, salvo
    `effective_before_last_change`, que lo da el trigger con `P0001`). **Si
    `org_today < hire_date` (vieja o nueva), no se valida ni se setea el GUC**: el trigger
    corrige la `baseline` (decisión 4) y `effectiveOn` se ignora; si no, el test "Ingreso
    futuro" y los de B2 que editan ingresos futuros darían `22023`;
  - `perform set_config('huma.job_effective_on', v_effective::text, true)` antes del `update`
    y resetearlo a `''` después;
  - usar `v_effective` en lugar de `v_today` en los 4 `add_lifecycle_event` de
    `*_changed`; `profile_updated` sigue con `v_today`;
  - la regla de identidad de la decisión 9 en el bucle de `profile_updated`. La forma nueva es
    `{"from": {...}, "to": {...}, "fields": [...]}`: `fields` lista los campos no identitarios
    cambiados del bucle más `"identity"` una sola vez si cambió alguno de los 6 identitarios, y
    `from`/`to` solo los 4 no identitarios. Si solo cambiaron identitarios, `from` y `to` van
    vacíos (`{}`) y el evento se escribe igual. El `audit_log` (`employee.updated`) no cambia:
    sigue con los nombres exactos.
- **Redacción (archivo `000010`):** la lógica va entera en `private.redact_identity_events()`,
  **incluido** deshabilitar y volver a habilitar el trigger (así el test llama exactamente lo
  mismo que la migración; el `alter table` dentro de una función `security definer` funciona
  porque la dueña de la tabla es la misma que la de la función, y si algo falla la transacción
  deshace también el `disable`). La migración solo hace `select private.redact_identity_events();`.

  ```sql
  -- dentro de private.redact_identity_events():
  alter table public.employment_lifecycle_events disable trigger employment_lifecycle_events_no_update;
  -- en profile_updated cuyo changes->'from' o changes->'to' tenga alguna de las 6 claves
  -- identitarias: sacarlas de from y de to, y sumar "identity" a changes->'fields' (sin repetir;
  -- si fields no existía, se crea con las claves no identitarias que queden en from)
  alter table public.employment_lifecycle_events enable trigger employment_lifecycle_events_no_update;
  -- una fila por empresa con eventos reescritos (sin JWT, quien llama es de confianza):
  -- perform private.write_audit(<org>, 'employment_lifecycle_events.identity_redacted',
  --   'organization', <org>::text, jsonb_build_object('rows', <cantidad>), null);
  -- devuelve la cantidad total.
  ```

Tests (`b19_job_history.test.sql`):

- **Tablas y RLS:** RLS forzada. `select` directo sin `records:view` ni `payroll:view` devuelve
  0 filas, con cualquiera de los dos devuelve las filas, y nunca devuelve filas de otra empresa.
- **Inserts:** insertar un empleado (directo y por `hire_employee`) crea exactamente una
  `baseline` con los 7 campos y `effective_from = hire_date`.
- **Ediciones:**
  - `update_employee` con `position` crea una fila `change` con
    `changed_fields = '{position}'` y fecha de hoy.
  - Con `effectiveOn` pasado válido, la fila y el evento `position_changed` usan esa fecha; un
    `profile_updated` de la misma llamada (por ejemplo, `modality`) queda con la fecha de hoy.
  - `effectiveOn` futuro, anterior a `hire_date` o con formato inválido da `22023`; anterior a
    la última fila del campo da `P0001` con `effective_before_last_change` en el mensaje.
  - Una baja retrofechada (`start_offboarding` con `p_exit_date` anterior al último cambio
    registrado) no bloquea las ediciones posteriores con fecha de hoy (el tope en la fecha de
    baja es solo de la pantalla).
  - `effective_on` (snake_case) funciona igual que `effectiveOn`.
  - Editar solo `first_name` no crea fila (el trigger se dispara pero no inserta nada).
  - Con el GUC en `''` (simular con `set_config('huma.job_effective_on', '', true)` antes de un
    `update` directo de confianza o de un `update_employee` sin `effectiveOn`), la fecha es hoy.
  - Cambiar `hire_date` en `upcoming_hire` mueve la `baseline`. Moverla después de una fila
    vigente que no es `baseline` da `22023` (`job_history_before_hire`).
  - **Ingreso futuro:** `update_employee` con `position` (logueado, sin `effectiveOn`) sobre un
    `upcoming_hire` con `hire_date` > hoy funciona, corrige la `baseline` y no agrega filas. Los
    tests de B2 que editan ingresos futuros siguen pasando.
- **Seed:** como quien llama con permisos de confianza, un `update` de `manager_id` sobre un
  empleado sin cambios actualiza la `baseline` y no agrega filas; sobre un empleado que ya tiene
  una fila `historical`, agrega una fila `change` con `source = 'seed'`. Un insert directo como
  `service_role` (`set local role service_role`) también crea la `baseline` (el trigger es
  `security definer`). Los demás casos de este archivo llaman logueados (`pg_temp.login`),
  porque sin JWT quien llama es de confianza.
- **Cargar historia previa (`add_job_history_entry`):**
  - con `view` falla con `42501`;
  - sin motivo falla;
  - un campo sin fila posterior y con valor distinto del actual falla con `affects_current`;
  - un campo sin fila posterior y con valor **igual** al actual funciona;
  - un campo con fila posterior funciona y no cambia `employees`;
  - `effectiveOn = hire_date` funciona y le gana a la `baseline` en el fold (`seq` mayor);
  - el ejemplo de Ana de la decisión 6, cargado de lo más nuevo a lo más viejo, termina con el
    estado esperado en cada fecha;
  - un área de otra empresa falla;
  - un empleado de otra empresa da `P0002`.
- **Anular (`void_job_history_entry`):**
  - sobre la `baseline` da `affects_current`;
  - sobre la única fila vigente de un campo con valor distinto del anterior da
    `affects_current`;
  - sobre una fila histórica funciona;
  - anular dos veces da `already_voided`.
- **Guarda:** `update` y `delete` directos fallan, aun como dueño de la tabla, salvo el borrado
  en cascada de la empresa (`delete from organizations` de una empresa de prueba borra sus filas
  sin error). Un `update` de los valores de la `baseline` sin el flag
  `huma.job_history_internal` falla; anular una fila ya anulada por `update` directo falla.
  `truncate` falla.
- **Permisos de las helpers:** `authenticated` y `service_role` no pueden ejecutar
  `private.job_history_backfill()` ni `private.redact_identity_events()`.
- **Invariante:** después de cada caso anterior, para cada uno de los 7 campos, el valor de la
  última fila vigente que lo incluye es igual al de `employees` (consulta inline con
  `distinct on`).
- **Auditoría:** `employee_job_history.added` y `.voided` sin valores.
- **Backfill:** como el test corre sobre una base reseteada, crear empleados, correr el bloque
  de backfill (extraído a `private.job_history_backfill()` para poder llamarlo) y verificar una
  `baseline` `source = 'backfill'` por empleado, idempotente.

Tests (`b19_identity_privacy.test.sql`):

- `update_employee` con `firstName`, `gender`, `birthDate` y `workEmail` escribe
  `profile_updated` sin esos valores, **sin** esos nombres y con `fields = ["identity"]`; el
  `audit_log` `employee.updated` sí lleva los nombres.
- Con `modality` y `firstName` juntos: `from`/`to` solo con `modality`, `fields` con
  `modality` e `identity`.
- Un evento viejo insertado con valores identitarios (como quien llama con permisos de
  confianza) queda, después de `select private.redact_identity_events()`, sin valores ni
  nombres identitarios y con `identity` en `fields`; un evento sin claves identitarias queda
  igual; correrla dos veces no cambia nada la segunda vez (devuelve 0).
- Escribe una fila `employment_lifecycle_events.identity_redacted` por empresa afectada, con
  `organization_id` de esa empresa.
- La tabla sigue siendo append-only después: el trigger quedó habilitado
  (`pg_trigger.tgenabled = 'O'`) y un `update` directo falla.
- Los tests de B2 (`08_people_rpcs`, `09_people_events`, `11_people_hardening`) siguen en
  verde.

Aceptación: `db reset` + `test db` + `db lint --schema public,private` en verde en el stack
privado, incluido `00_security_lint`.

**T4. Servidor de historia laboral y fecha efectiva en la edición — esfuerzo medio** (después de
T1; en paralelo con T2 y T3; T5 y T6 la esperan)

Archivos exclusivos:

- `src/lib/job-history/fold.ts` + `fold.test.ts`:
  - `jobStateAt(rows, on)` (decisión 2);
  - `jobChanges(rows)`, que devuelve por fila no `baseline` los campos con antes y después,
    calculando el "antes" con las filas anteriores en orden `(effective_from, seq)`;
  - `fieldsWithLaterRow(rows, on, fields)` para avisar en la pantalla antes de llamar a
    `add_job_history_entry`.

  Casos: varias filas el mismo día, filas anuladas ignoradas, campo que nunca cambió, fila
  histórica en el medio, sin filas (fallback a los valores actuales del empleado, para empleados
  insertados a mano).

- `src/lib/job-history/{types,schemas,queries,hooks}.ts`: zod de `p_entry` con fechas
  `YYYY-MM-DD`, motivo de 1 a 200 caracteres, ids uuid y `.strict()`. Usar
  `src/lib/people/schemas.ts` como modelo. Clave de query y de invalidación: ver "Claves de React
  Query" (raíz `people`).
- `src/lib/job-history.functions.ts` (con su propio `withPeople`/`validate`, copiados de
  `people.functions.ts`) y `src/server/job-history/service.ts`:
  - `listJobHistory` lee por RLS ordenado por `effective_from, seq`, con columnas explícitas
    (nunca `select("*")`), y devuelve ids. Los nombres los resuelve el cliente con
    `useOrgCatalog` y el roster.
  - `addJobHistoryEntry` y `voidJobHistoryEntry` llaman a las RPCs con `ctx.ip` y usan
    `failDb` (que ya mapea con `mapDbError`).
- `src/lib/people/types.ts`, `src/server/people/errors.ts` y `src/server/people/errors.test.ts`:
  códigos nuevos en `PeopleErrorCode` / `PEOPLE_ERROR_STATUS`, **todos 409** (con 422 React
  Query reintentaría, ver `isFinalPeopleError`):
  - `affects_current` (`P0001` + `affects_current`);
  - `effective_before_last_change` (`P0001` + `effective_before_last_change`);
  - `compensation_duplicate_day` (`23505` + `employee_compensations_one_per_day`), solo si la
    parte B está aprobada; lo usa T5;
  - `already_voided` se mapea al existente `invalid_transition` (como `not_onboarding`).

  T4 es la **única** tarea que toca estos tres archivos.

- `src/lib/people/schemas.ts`: `employeePatch` suma `effectiveOn: isoDate` opcional (el schema
  es `.strict()`).
- `src/server/people/service.ts`:
  - `updateEmployee` pasa `effectiveOn` en el patch;
  - **quitar `events` de `getEmployeeDetail`** y de `EmployeeDetail`, porque la línea de tiempo
    lo reemplaza y hoy nadie lo usa. B22 ya planea dejar de traer los eventos en la ficha: si
    eso está en `main`, no hay nada que hacer acá. Si algún componente usa `detail.events`, no lo
    quites y anotalo en el reporte.
- `src/lib/people/edit-form.ts` (+ test) y `src/components/employee-edit-dialog.tsx`:
  - Un campo "Desde cuándo rige" (input `date`, por defecto y `max` = `least(hoy, fecha de
baja)` en la zona de la empresa, `min` la fecha de ingreso) aparece solo si cambió alguno de
    los 7 campos laborales **y** la fecha de ingreso ya pasó. Con un ingreso futuro no se
    muestra: el cambio corrige la foto de ingreso (decisión 4). Si solo cambian datos de
    identidad, no se manda `effectiveOn`.
  - Ayuda: "Para cargar un cambio anterior a otro ya registrado, usá 'Agregar cambio histórico'
    en Historia".
  - El error `effective_before_last_change` se muestra junto al campo.
- `src/locales/{es,en}/jobHistory.ts` (namespace nuevo) y claves nuevas en
  `src/locales/{es,en}/employeeEdit.ts`.

Aceptación:

- Se edita un puesto con fecha pasada y la fila y el evento quedan con esa fecha.
- Llamar a `addJobHistoryEntryFn` con solo `view` da 403.
- vitest de `fold.ts` con todos los casos y de `errors.test.ts` con los códigos nuevos (un
  `22023` cualquiera sigue dando `invalid`).
- `grep -rn "\.events" src/` no encuentra lectores de `EmployeeDetail.events` antes de
  quitarlo.

### Parte B. Compensación (si decidís guardar sueldos)

**T2. Migración de compensación y pgTAP — esfuerzo alto (no bajar)** (en paralelo con T1 y T3)

Archivos exclusivos:

- `supabase/migrations/20270106000100_compensation.sql`
- `supabase/tests/database/b19_compensation.test.sql`
- `supabase/tests/database/00_security_lint.test.sql`: **una línea**, agregar
  `('reseal_compensation_row')` a `sec_porg_exceptions` con el comentario "B19: service_role
  only (asserted in b19_compensation.test.sql)". (`delete_retired_org_key` ya está en la lista.)
- La línea de `employee_compensations` en `scripts/org-lifecycle.ts` la agrega **T1** (ver T1),
  no T2.

Contenido: todo lo de la parte B del modelo. `delete_retired_org_key` se redefine copiando la
versión vigente y sumando el `exists` de compensaciones.

Tests:

- **Aislamiento y RLS:** `select` directo con `payroll:view` devuelve 0 filas; con
  `payroll:edit`, las de su empresa; con `records:edit` sin `payroll:edit`, 0 filas.
- **`record_compensation`:**
  - con `payroll:view` o `records:edit` falla con `42501`;
  - un empleado de otra empresa da `P0002`;
  - un `amount` en claro (`'1500000'`) lo rechaza el check;
  - `effectiveOn` anterior al ingreso, a más de 366 días o posterior a `exit_date` falla;
  - dos filas vigentes el mismo día dan `23505` con `employee_compensations_one_per_day` en el
    mensaje;
  - después de anular una, se puede volver a cargar ese día.
- **`void_compensation`:** sin motivo falla; anular dos veces da `already_voided`; una fila de
  otra empresa da `P0002`.
- **Guarda:** `update` directo del monto falla; `delete` directo falla salvo el borrado en
  cascada de la empresa; `truncate` falla; `reseal_compensation_row` con `authenticated`
  falla; con `service_role` y un `p_expected` distinto devuelve `false`.
- **Llaves:** `delete_retired_org_key` da `key_in_use` si queda un monto con esa versión.
- **Auditoría:** `employee_compensation.recorded` sin ninguna clave `amount` ni números del
  monto.
- **Eventos:** no se escribe nada en `employment_lifecycle_events`.

**T3. Cifrado del monto en el Worker y mantenimiento — esfuerzo alto (no bajar)** (en paralelo
con T1 y T2 para el código y vitest; usa los nombres fijados arriba. La aceptación de punta a
punta, rotar y exportar, corre cuando T2 terminó, porque necesita su migración)

Archivos exclusivos:

- `src/server/crypto/envelope.ts`: `EnvelopeTable` suma `"employee_compensations"`.
- `src/server/crypto/compensation.ts` + `compensation.test.ts`:
  - `normalizeAmount(input)`: string decimal con hasta 2 decimales, mayor que 0 y hasta
    `999999999999.99`; devuelve el decimal canónico (`"1500000.00"`) para mostrar.
  - `sealAmount(ring, orgId, id, amount)` cifra el texto de **ancho fijo** de la decisión 12
    (`"000001500000.00"`, 15 caracteres) y `openAmount(lookup, orgId, id, envelope)` lo
    descifra y devuelve el canónico; los dos con
    `valueAad(org, "employee_compensations", "amount", id)`.

  Tests:
  - ida y vuelta;
  - cambiar el id o la empresa hace fallar el descifrado;
  - un monto inválido (`0`, negativo, 3 decimales, `1e6`, más de 12 enteros) se rechaza antes
    de cifrar;
  - **todos los sobres miden lo mismo** para `"1.00"` y `"999999999999.99"`;
  - el check de `amount` en `20270106000100_compensation.sql` usa exactamente
    `ENVELOPE_PATTERN_SOURCE` (leer el archivo y contar `~ '<patrón>'`, como el test de
    `crypto.test.ts` con `_encryption.sql`).

- `scripts/sensitive-io.ts`: lector paginado de `employee_compensations` con la clave secreta.
- `scripts/rotate-org-key.ts`: re-cifrar cada monto con la versión nueva por
  `reseal_compensation_row` (compare-and-swap, como `reseal_sensitive_row`).
- `scripts/export-org.ts`: descifrar `amount` al exportar (error de descifrado → lista
  `decryptErrors`, como los sensibles).
- `docs/B10-ENCRYPTION.md`: sección nueva "12. Compensaciones (B19)" con la columna, la AAD, el
  reseal y la rotación.

Aceptación:

- `bun run typecheck` y vitest en verde.
- En el stack privado con `DATA_MASTER_KEY` local, `admin:rotate-org-key` sobre una empresa con
  sueldos deja todos los montos en la versión nueva, y `delete_retired_org_key` borra la vieja.
- `admin:export-org` muestra los montos descifrados.

**T5. Servidor y panel de compensación — esfuerzo medio** (después de T2, T3 y T4; en paralelo
con T6)

Archivos exclusivos:

- `src/lib/compensation/{types,schemas,queries,hooks}.ts` (clave de query bajo la raíz
  `people`, ver "Claves de React Query"); `src/lib/compensation/money.ts` (+ test) con el
  formato por `Intl.NumberFormat` del idioma y `percentChange(prev, next)` entre filas de la
  misma moneda y período (redondeo a 1 decimal; `null` si cambia la moneda o el período). T7 lo
  reusa para la línea de tiempo.
- `src/lib/compensation.functions.ts` (con su propio `withPeople`/`validate`) y
  `src/server/compensation/service.ts`:
  - `listCompensations` (RLS + `openAmount`; sin llave → `encryption_unavailable`, 503; con
    montos, `employee_compensation.viewed`, decisión 13);
  - `recordCompensation` (genera el id con `crypto.randomUUID()`, `normalizeAmount`,
    `sealAmount`, llama a la RPC; `23505` del índice diario → `compensation_duplicate_day`, el
    código que agregó T4);
  - `voidCompensation`.

  Logs solo con códigos e ids: **nunca** el monto. Llamar a `listCompensationsFn` sin
  `payroll:edit` da 403 antes de leer nada. T5 no toca `src/lib/people/types.ts` ni
  `src/server/people/errors.ts` (son de T4).

- `src/components/compensation/compensation-panel.tsx`:
  - sueldo vigente;
  - historial con % de cambio, "programado" para fechas futuras y anuladas ocultas;
  - botón "Registrar cambio";
  - la aclaración de la decisión 14.

  `src/components/compensation/compensation-dialog.tsx`: monto, moneda (`ARS`, `USD` y campo
  libre de 3 letras), período, motivo y fecha efectiva (`min` ingreso, `max` hoy + 366 o la
  fecha de baja).

  Estados: vacío ("Sin sueldos cargados"), carga, error, `encryption_unavailable` ("Los
  sueldos no se pueden mostrar ahora": el resto de la ficha sigue andando) y filas "anterior al
  ingreso" (decisión 10). En mobile, la tabla del historial pasa a lista de tarjetas.

- `src/locales/{es,en}/compensation.ts`.
- Montaje: lo hace T7 (ver "Montaje" en T7), junto con la línea de tiempo, para no tocar dos
  veces el mismo archivo de pantalla.

Aceptación: con `payroll:edit` se carga, se ve y se anula. Con `payroll:view` el panel no
aparece y la server function da 403. El monto nunca aparece en `audit_log` ni en los logs del
Worker. Cada lectura con montos deja una fila `employee_compensation.viewed`. Al cambiar de
usuario en el mismo navegador (logout y login con otro perfil), el sueldo no queda en la caché.

### Partes C y D. Línea de tiempo y vista a una fecha

**T6. Servidor de la línea de tiempo y de la vista a una fecha — esfuerzo alto (no bajar)**
(después de T1, T2, T3 y T4, porque usa `jobStateAt` / `jobChanges` de `fold.ts`; en paralelo
con T5)

Es alto porque es la frontera de permisos de muchas fuentes y descifra sueldos.

Archivos exclusivos:

- `supabase/migrations/20270106000200_timeline_reads.sql` y
  `supabase/tests/database/b19_timeline_reads.test.sql` (`employee_survey_invitations`).

  Tests:
  - sin `surveys:view` da `42501`;
  - con `surveys:view` pero sin `records:view` ni `payroll:view` da `42501`;
  - un empleado de otra empresa da `P0002`;
  - una campaña cancelada no aparece; una invitación revocada por cierre aparece igual que una
    respondida;
  - la función no tiene ninguna columna de respuesta ni de recordatorio (verificarlo contra
    `pg_proc.proallargtypes` / `information_schema.routines`);
  - una invitación respondida y una sin responder devuelven exactamente las mismas columnas y
    valores salvo la campaña;
  - el probe genérico de `00_security_lint` pasa sin excepciones.

- `src/lib/timeline/types.ts`:
  - `TimelineKind` (los de la decisión 17);
  - `TimelineItem`: `id` (`"<fuente>:<id de fila>"`), `kind`, `on` (fecha efectiva ISO), `at`
    (timestamp de carga o `null`), `actorName` (`string | null`) y `data` (unión discriminada
    por `kind` con los campos de la tabla de la decisión 17);
  - `TimelineResponse` =
    `{ items, sources: TimelineSource[], truncated: TimelineSource[], unavailable: TimelineSource[], today, timezone }`.
    `sources` son las fuentes que quien mira puede ver (las calcula el servidor con
    `SOURCE_ACCESS`); la UI arma los filtros con esa lista y no recalcula permisos
    (`getMyAccessFn` no trae el rol, y `leader_alert_sent` depende del rol);
  - `EmployeeSnapshot` (decisión 22), también con `unavailable`.
  - Para `compensation_changed`, `data` lleva `amount` (decimal canónico), `currency`,
    `period`, `reason` y `scheduled`. **El % contra la anterior lo calcula T7** con
    `percentChange` de `src/lib/compensation/money.ts` (T5), así T6 no depende de T5.
- `src/lib/timeline/permissions.ts`: un único mapa `SOURCE_ACCESS`, que por cada
  `TimelineSource` tiene una función `(access, role) => boolean` con las reglas de la decisión 17. Lo usa el servidor.
- `src/lib/timeline/merge.ts` + `merge.test.ts`:
  - orden por `on` desc y después `at` desc; los ítems con `on` posterior a `today` (baja
    programada, aumento programado) se marcan `upcoming` y van arriba;
  - la regla de no duplicar de la decisión 18 (incluido sacar `modality`, `contract_type` y
    `work_schedule` de `profile_updated` y descartar el ítem si queda vacío);
  - los derivados `probation_end` (regla de la tabla de la decisión 17, con
    `probation_end_on`) y `work_anniversary` (con la regla de 29 de febrero de `yearlyDate` en
    `src/lib/people-events.ts`), solo hasta `today`.
- `src/lib/timeline/status-at.ts` + `status-at.test.ts` (decisión 23). Casos: antes del ingreso,
  activo, baja, recontratación, baja futura.
- `src/server/timeline/sources.ts`: una función por fuente que recibe `ctx` y el empleado y
  devuelve filas crudas con columnas explícitas (**nunca `select("*")`**). Pide
  `SOURCE_CAP + 1` filas para detectar el tope. `exit_details.notes`,
  `exit_details.rehire_eligible`, `absences.notes`, `absences.proof_file_id`,
  `preboarding_submissions.submit_ip` / `consent_ip` / `consent_user_agent` /
  `fields_submitted` (solo se cuenta con `cardinality` o se pide la longitud),
  `document_recipients.decline_reason`, `documents.message` y equivalentes **no se piden**.
  Fuentes condicionales (si el bloque está en `main` cuando corre T6; si no, las suma ese
  bloque siguiendo este patrón): `absence_request` (B14), `document_generated` (B16),
  `onboarding_pulse` y `onboarding_step_done` (B20), `labor_agreement_changed` (B17) y el
  filtro de recibos por `payslips:view` (B15). Detalle en "Dependencias".
- `src/server/timeline/sanitize.ts` + `sanitize.test.ts`:
  - mapeo fila → `TimelineItem` por lista blanca;
  - `profile_updated` agrupa los identitarios (nombres viejos o el marcador `identity`) como un
    único `identity`;
  - `sensitive_updated` lleva etiquetas solo con `records:edit`;
  - test con un evento viejo que todavía trae `from.first_name` (por si la redacción no corrió):
    el ítem no lo contiene;
  - test de que ninguna salida contiene claves fuera de la lista.
- `src/server/timeline/service.ts`:
  - `getEmployeeTimeline`: verifica que el empleado sea de la empresa (`not_found` si no), corre
    las fuentes permitidas en paralelo, descifra sueldos con `openAmount` (sin llave → la
    fuente se omite y va a `unavailable`, no falla todo; con montos, escribe
    `employee_compensation.viewed`), resuelve los nombres de actores desde `profiles`
    (decisión 20) y arma con `merge`;
  - `getEmployeeSnapshot`: historia laboral con `jobStateAt`, situación con `statusAt`, sueldo
    vigente a la fecha (con monto, `employee_compensation.viewed`), ausencia de ese día,
    conteos, y `approximate`/`cutoverOn`.
- `src/lib/timeline.functions.ts` (con su propio `withPeople`/`validate`):
  `getEmployeeTimelineFn` (GET, `{ employeeId }`) y `getEmployeeSnapshotFn` (GET,
  `{ employeeId, on }`, `on` no futuro en la zona de la empresa).
- `src/lib/timeline/{schemas,queries,hooks}.ts`: claves de la sección "Claves de React Query"
  (raíz `people`). No hace falta tocar `usePeopleActions`: invalida toda la raíz.

Aceptación (vitest más prueba manual con server functions):

- Un miembro con solo `records:view` no recibe ítems `compensation_changed`, `absence`,
  `document_*`, `survey_invited` ni `leader_alert_sent`, y `sensitive_updated` le llega sin
  etiquetas.
- Con `payroll:edit` recibe montos y queda una fila `employee_compensation.viewed`; sin
  `DATA_MASTER_KEY`, la respuesta llega sin sueldos y con `unavailable: ["compensation"]`.
- Con solo `documents:view` además de `records:view`, un documento con `decline_reason` llega
  sin ese texto (test de `sanitize`).
- Sin `records:view` ni `payroll:view` da 403.
- Un `employeeId` de otra empresa da 404.

**T7. Pantalla de historia — esfuerzo medio** (después de T4, T5 y T6)

Archivos exclusivos:

- `src/components/person-timeline/person-timeline.tsx` (props `employeeId` y `name`, los dos
  `string`):
  - **Encabezado:** filtros por grupo con chips. Solo aparecen los grupos de las fuentes que
    vienen en `response.sources`: Etapas, Puesto y equipo, Datos, Sueldo, Ausencias, Documentos
    y archivos, Encuestas, Hitos. También hay selector de año y el botón "Ver cómo estaba"
    (selector de fecha, `max` = `response.today`).
  - **Cuerpo:** lista vertical agrupada por año y mes, con ícono y color por grupo, fecha
    efectiva, título por i18n, detalle (antes → después) y "por <actor>". Los ítems `upcoming`
    llevan "programado". El % de cambio de sueldo sale de `percentChange` (T5).
  - **Estados y accesibilidad:** vacío ("Todavía no hay historia para esta persona"), carga,
    error (con reintentar), aviso de `truncated` y de `unavailable` ("Los sueldos no se pueden
    mostrar ahora"). Navegable con teclado (lista semántica `ol` y `time datetime`). El color no
    es la única señal del grupo (ícono y texto).
  - **Mobile (< 768 px):** filtros en una fila con scroll horizontal, la tarjeta "Así estaba"
    arriba de la lista y a todo el ancho, diálogos a pantalla completa como los existentes.
  - **i18n:** todo título, etiqueta de campo, motivo (`compensation_reason`), período, tipo de
    encuesta y situación (`not_hired | employed | exited`) por claves es/en; las fechas como
    fecha de calendario (ver i18n arriba).
- `src/components/person-timeline/timeline-item.tsx`,
  `src/components/person-timeline/timeline-filters.tsx`,
  `src/components/person-timeline/snapshot-card.tsx` (tarjeta "Así estaba el <fecha>" con el
  aviso de `approximate` y la línea "los datos personales no guardan historia") y
  `src/components/person-timeline/job-entry-dialog.tsx` ("Agregar cambio histórico", con
  `records:edit` o `payroll:edit`):
  - explica la carga **de lo más nuevo a lo más viejo** con el ejemplo de la decisión 6;
  - el motivo lleva la ayuda "no escribas datos de salud ni datos personales" (decisión 6);
  - avisa antes de enviar cuando un campo no tiene fila posterior y su valor es distinto del
    actual (`fieldsWithLaterRow` más una comparación con el valor actual): el servidor lo va a
    rechazar con `affects_current`;
  - permite anular desde el menú del ítem `job_changed`. Si el servidor responde
    `affects_current`, explica que anular cambiaría el dato actual.
- `src/locales/{es,en}/timeline.ts`.
- **Montaje:** sigue el contrato de pestañas de B22 (`docs/plan/B22-unificacion-legajo-nomina.md`,
  decisiones 26 y 27).
  - **Con B22 en `main` (recomendado):**
    - `src/components/person/tabs/history-tab.tsx` (nuevo) envuelve `<PersonTimeline>`.
    - `src/components/person/tabs/compensation-tab.tsx` (nuevo, solo si hay parte B) envuelve
      `<CompensationPanel>`.
    - En `src/lib/person/tabs.ts` se agregan dos entradas a `PERSON_TABS`:
      - `history`: id reservado por B22, visible con `records:view` o `payroll:view`;
      - `compensation`: id nuevo, visible con `payroll:edit`, ordenado después de `history`.
    - Dos bloques no editan `tabs.ts` en paralelo: lo serializa el coordinador.
  - **Sin B22 (solo partes A, C y D):** en `src/routes/dashboard.records.tsx`,
    `RecordDetailPanel`, agregar `<PersonTimeline employeeId={r.id} name={r.name} />` después
    de `<RecordAbsences ... />` (un import y una línea, como `RecordAbsences`). B22 la mueve a su
    pestaña después. Legajos exige `records:view` (`RecordsPage`) y Nómina no tiene detalle por
    persona: sin B22, quien tiene `payroll:view` sin `records:view` no ve la línea de tiempo
    (limitación documentada hasta B22).
  - **La pestaña de compensación necesita B22:** su público natural (`payroll:edit` sin
    `records:view`) no llega a `RecordDetailPanel`. Si B22 no está en `main`, T7 no monta
    `CompensationPanel`; el coordinador lo monta en la tarea chica posterior a B22 que
    serializa `tabs.ts`. Las partes A, C y D se pueden mergear igual.
  - **Sin rutas nuevas** (no se toca `src/routeTree.gen.ts`).

Aceptación: probada en el navegador (también con el viewport mobile) con owner, con un miembro
con `records:view` solo, con un miembro sin acceso y, si B22 está en `main`, con `payroll:edit`
solo (pestañas `history` y `compensation`). Sin B22, el perfil `payroll:edit` se prueba solo por
server function (`listCompensationsFn` responde y `getEmployeeTimelineFn` trae montos). Sin
errores en la consola. Los filtros que no corresponden no aparecen.

### T8. Demo y prueba de punta a punta — esfuerzo medio

Archivos exclusivos: `scripts/seed-demo.ts`. Sumar 2 o 3 cambios históricos por persona para un
tercio del demo (ascensos, cambio de área, cambio de líder):

- filas `kind = 'historical'`, `source = 'seed'`, `reason` fijo (por ejemplo "Demo"), fechas
  entre el ingreso y ayer (y `<= exit_date`), insertadas directo con la clave secreta (T1 da
  `insert` a `service_role`);
- en un paso **nuevo después del paso 7** (managers), para que el `update({ manager_id })` de
  ese paso corrija la `baseline` (sin filas que no sean `baseline` todavía) y no deje un
  "cambio de líder" de hoy;
- respetando la invariante: para cada campo, la fila más nueva tiene el valor actual de
  `employees` (lo más simple: la fila histórica más nueva de cada campo lleva el valor actual y
  las anteriores, valores inventados);
- idempotente como el resto del script: solo para empleados que todavía no tienen filas
  `historical`.

Sueldos de demo solo si hay `DATA_MASTER_KEY` local (si no, se saltean con un aviso): se cifran
con `sealAmount` de T3 (ancho fijo) y se insertan con la clave secreta, también idempotentes.

Medir el CPU de `getEmployeeTimelineFn` con el legajo de demo más cargado (decisión 15) y
anotarlo en el reporte.

Prueba de punta a punta en el stack privado, con los perfiles del brief más uno con
`payroll:edit`:

- ascenso con fecha pasada desde Editar;
- cargar historia previa con aviso de `affects_current`;
- anular;
- registrar un aumento y uno programado;
- ver la línea de tiempo con cada perfil (qué aparece y qué no);
- vista a una fecha antes del ingreso, en el medio y antes del backfill (aviso de aproximado);
- una persona con cambio de nombre: en la línea de tiempo solo dice "datos de identidad
  actualizados";
- una ausencia por enfermedad: con `absences:view` dice "Enfermedad" y sin notas; sin el
  permiso, no aparece;
- una encuesta respondida y otra no: los dos ítems son idénticos;
- logout y login con otro perfil en el mismo navegador: la línea de tiempo y el sueldo del
  perfil anterior no aparecen (caché bajo la raíz `people`);
- la pantalla en mobile (viewport del navegador integrado).

### T9. Revisión de seguridad — dos agentes en paralelo, esfuerzo alto (no bajar)

- **Enfoque 1, datos y permisos:**
  - montos o porcentajes de sueldo visibles sin `payroll:edit` (en la línea de tiempo, la vista
    a una fecha, `audit_log`, logs del Worker, errores, caché de React Query compartida entre
    perfiles, export);
  - valores identitarios viejos expuestos (eventos crudos por RLS directa, `EmployeeDetail`,
    línea de tiempo);
  - notas o comprobantes de ausencias, notas de baja, IP o user agent de preboarding y firma en
    algún ítem;
  - cualquier forma de saber si una persona respondió una encuesta (columnas de la RPC,
    diferencias de orden o de fechas, outbox) y llamadas directas a
    `employee_survey_invitations` sin `records`/`payroll` view;
  - qué campo de identidad cambió, visible en `employment_lifecycle_events` por RLS directa;
  - `decline_reason`, `documents.message` o recibos de B15 sin `payslips:view` en algún ítem;
  - lecturas de sueldo sin la fila `employee_compensation.viewed`;
  - escritura cruzada entre empresas en `add_job_history_entry`, `void_job_history_entry`,
    `record_compensation` y `void_compensation`;
  - manipulación de los GUC `huma.job_effective_on`, `huma.job_history_internal` y
    `huma.compensation_reseal` desde fuera de las funciones que los setean.
- **Enfoque 2, integridad y cifrado:**
  - la invariante `employees` = última fila por campo bajo carreras (dos ediciones simultáneas,
    edición más carga histórica);
  - la guarda de la tabla (updates o deletes que pasen sin el flag);
  - backfill idempotente;
  - AAD del monto (copiar un sobre a otra fila o a otra empresa tiene que fallar) y largo fijo
    del sobre (no delata el orden de magnitud);
  - `reseal_compensation_row` solo con `service_role`;
  - `delete_retired_org_key` sin perder sobres de sueldo;
  - rotación y export completos;
  - comportamiento sin `DATA_MASTER_KEY` (la línea de tiempo abre sin sueldos, no falla).

### T10. Cierre — coordinador

> **Estado 2026-12-10:** T9 hecha (#103) y completada con pruebas en
> `closures_review.test.sql` (sin `UPDATE`/`DELETE` directo para `authenticated` aunque los GUC
> `huma.*` estén en `on`, y los guards probados con una sesión con permisos). Siguen diferidos `p_ip`
> del llamador y la cuarentena de filas de sueldo corruptas ([`CIERRES-2026-12-10.md`](./CIERRES-2026-12-10.md), sección 1).

- Checks, `db reset` + `test db` + `db lint`.
- Antes de mergear: `grep -n "function public.update_employee(\|function public.delete_retired_org_key(" supabase/migrations/*.sql`
  en la rama ya mergeada con `main`. La última definición por timestamp tiene que ser la de
  B19 (ver "Dueño de `update_employee`" en Dependencias).
- `docs/DATA.md`: tablas nuevas, invariante, privacidad de identidad, sueldo cifrado e
  informativo.
- `docs/AUTH.md`: sueldo con `payroll:edit`; la línea de tiempo filtra por fuente.
- Fila de B19 en `docs/plan/README.md`.
- PR, merge y smoke test en staging (la migración aplicada, la línea de tiempo de una persona de
  demo y la vista a una fecha).

## Pruebas exigidas (resumen)

| Capa   | Archivo                                                                        | Qué cubre                                                                               |
| ------ | ------------------------------------------------------------------------------ | --------------------------------------------------------------------------------------- |
| pgTAP  | `b19_job_history.test.sql`                                                     | RLS, triggers, fecha efectiva, carga histórica, anulación, guarda, invariante, backfill |
| pgTAP  | `b19_identity_privacy.test.sql`                                                | escritor nuevo de `profile_updated`, redacción, append-only intacto                     |
| pgTAP  | `b19_compensation.test.sql`                                                    | RLS `payroll:edit`, RPCs, guarda, reseal, `key_in_use`, auditoría sin montos            |
| pgTAP  | `b19_timeline_reads.test.sql`                                                  | `employee_survey_invitations` sin señales de respuesta                                  |
| pgTAP  | `00_security_lint` (existente)                                                 | todo lo nuevo pasa los 11 checks; única excepción `reseal_compensation_row`             |
| vitest | `src/lib/job-history/fold.test.ts`                                             | estado a una fecha y antes/después por cambio                                           |
| vitest | `src/server/people/errors.test.ts` (existente)                                 | códigos nuevos (`affects_current`, `effective_before_last_change`, etc.), todos 409     |
| vitest | `src/lib/timeline/{merge,status-at}.test.ts`                                   | orden, no duplicar, derivados, situación a una fecha                                    |
| vitest | `src/server/timeline/sanitize.test.ts`                                         | lista blanca y permisos por fuente                                                      |
| vitest | `src/server/crypto/compensation.test.ts`, `src/lib/compensation/money.test.ts` | cifrado del monto, formato, % de cambio                                                 |
| vitest | `scripts/org-lifecycle.test.ts` (existente)                                    | tablas nuevas registradas en el export                                                  |

## Dependencias con otros bloques

- **Orden recomendado (`docs/plan/README.md`):** B19 va después de B22, B17, B14, B18, B16 y
  B15, así que cuando corre la T6 están en `main` todas sus fuentes condicionales menos las de
  B20, que suma B20 (ver su plan). Si el coordinador adelanta B19, rige el "si no" de cada
  bloque de abajo.
- **B22 Unificación de Legajos y Nómina (recomendado: B22 antes de B19, como dice B22):**
  - **Pestañas:** la línea de tiempo implementa la pestaña reservada `history`
    (`src/components/person/tabs/history-tab.tsx`) y la compensación suma la pestaña
    `compensation`. Las dos se registran en `src/lib/person/tabs.ts` (decisiones 26 y 27 de B22).
    B19 no crea rutas: entrega componentes autocontenidos (`PersonTimeline`,
    `CompensationPanel`).
  - **Módulos:** B22 **no** fusiona `records` y `payroll` (su decisión 9), así que las reglas de
    este bloque valen tal cual. El "analista de liquidación" de B22 (`payroll:edit`) es el
    público natural del sueldo. Si algún día cambian los módulos, se ajustan
    `private.can_view_job_history`, `private.can_view_compensation` y
    `src/lib/timeline/permissions.ts`, nada más.
  - **Datos de baja:** B22 saca `records:view` de `exit_details_select` (su decisión 13, sujeta
    a tu aprobación). La línea de tiempo muestra el tipo y el motivo de baja solo con
    `payroll`, `offboarding` o `analytics` view, se apruebe o no esa decisión.
  - **Eventos:** B22 deja de traer eventos en la ficha. T4 solo quita `events` si sigue ahí.
  - **Conflicto posible:** B22 toca `EmployeeEditDialog` (pestaña "Personales" solo con
    `records:view`). T4 agrega ahí el campo de fecha efectiva en la sección laboral; quien
    llegue segundo lo integra.
  - **Orden de migraciones:** B22 usa `20270109`, posterior a `20270106`. Si B22 se mergea antes,
    staging aplica la migración de B19 después igual (`deploy.yml` corre `db push --include-all`);
    como B22 no toca nada de lo que redefine B19, el resultado es el mismo que con `db reset`.
- **Dueño de `update_employee` / `hire_employee`:** B19 redefine `update_employee` con
  `create or replace` (rango `20270106`). Según los borradores relevados el 2026-12-05, nadie
  más la redefine:
  - B14 (`20270101`) es anterior y no la toca;
  - B17 (`20270104`) no la toca (el convenio vive en su propia tabla);
  - B22 (`20270109`) dice que no cambia ninguna RPC (solo la política de `exit_details`);
  - B20 (`20270107`) redefine `save_employee_checklist`, `assign_onboarding_buddy` y
    `private.leader_milestone_on`, no esta;
  - B12 (ATS) contrata con la lógica de `hire_employee`: el trigger crea la `baseline` igual.

  **Cuidado con el orden: no gana el timestamp más alto en todos lados.** En un `db reset` gana
  la última definición **por timestamp**; en staging y producción gana la última **aplicada**,
  porque `db push --include-all` aplica tarde una migración con timestamp viejo. Si un bloque
  con prefijo anterior a `20270106` (por ejemplo B14) redefine `update_employee` y se mergea
  **después** de B19, staging se queda con la versión de B14 (sin fecha efectiva ni regla de
  identidad) y un `db reset` con la de B19: las dos bases divergen sin que falle ningún test
  local. Regla:
  - quien redefina `update_employee` (o `delete_retired_org_key`) después de B19 usa un
    timestamp **posterior** al último que la define y copia la versión vigente completa;
  - los tests `b19_job_history` y `b19_identity_privacy` detectan una copia incompleta;
  - T0 y T10 hacen el `grep` de definiciones (ver T10).

  `hire_employee` no se toca: la `baseline` la crea el trigger.

- **B17 Feriados y convenios colectivos (borrador con prefijo `20270104`):** el convenio y la
  categoría **no** van en `employees`. Viven en `employee_labor_agreements` (`agreement_id`,
  `category`, `effective_from`; RLS `absences | payroll | records` view), con su propia
  vigencia, y B17 no escribe eventos de ciclo de vida (sus cambios quedan en `audit_log` como
  `labor_agreement.assigned`). Por eso **no** se suman a `employee_job_history`: son una fuente
  más de la línea de tiempo, `labor_agreement_changed` ("Convenio: X, categoría Y, desde
  <effective_from>"), leída de `employee_labor_agreements` con el guard base (`records` o
  `payroll` view, que la RLS de B17 ya incluye), nunca de `audit_log`. La vista a una fecha no
  muestra el convenio en v1: el resuelto (persona → área → sede → empresa) sale de
  `private.employee_agreement`, que no se puede llamar desde el Worker. Si B17 está en `main`
  cuando corre T6, la fuente la suma T6; si no, B17 o un ajuste posterior.
  Las dos tocan `dashboard.records.tsx`: el cambio de B19 es una línea.
- **B14 Autoservicio de ausencias con aprobación:** la línea de tiempo muestra las ausencias
  vigentes de `absences`, que es donde B14 crea la ausencia al aprobar (con `request_id`).
  - **Solicitudes:** B14 guarda el flujo en `absence_requests` (estados `pending`, `approved`,
    `rejected`, `withdrawn` y `cancelled`; RLS `absences:view`) y sugiere leer las transiciones
    de `audit_log`. B19 **no** usa `audit_log` (decisión 19, solo owner/admin). Si B14 ya está,
    T6 suma una fuente `absence_request` que lee `absence_requests` con `absences:view` y
    muestra la solicitud, la decisión y las fechas, nunca `notes`, `decision_comment` ni
    comprobantes. Si B14 va
    después, B14 suma la fuente siguiendo este patrón.
  - **Cuentas de portal:** B14 crea `employee_accounts` (vínculo usuario-empleado), que es lo
    que haría falta para una futura línea de tiempo vista por el propio empleado (fuera de
    alcance).
- **B15 Recibos con firma masiva:** sus envíos usan `document_recipients` + `signature_events`
  filtrados por el lote de recibos, y B15 exige **`payslips:view`** para verlos (su decisión
  33). Por eso la fuente `document_*` excluye los documentos de lotes de recibos salvo que quien
  mira tenga `payslips:view` (con `documents:view` solo, no aparecen). La T0 fija cómo se
  reconoce un lote (columna o tabla de B15) y el nombre exacto del permiso. Si B15 está en
  `main` cuando corre T6, lo hace T6; si no, B15 suma el filtro en `sources.ts` y
  `permissions.ts`. **Nunca** el monto del recibo en la línea de tiempo, aunque quien mira tenga
  `payroll:edit` (el recibo es un archivo y B15 no guarda montos).
- **B16 Plantillas de documentos con PDF y firma:** los documentos generados quedan en
  `generated_documents` (RLS por modo: `save` con `records:view`; `sign` con `documents:view` o
  `records:view`) y en `employee_files` con `source = 'generated'`.
  Fuente nueva `document_generated` ("Documento generado: título, plantilla vN") leyendo
  `generated_documents` con `records:view`, nunca `audit_log`. `file_added` suma `generated` a
  sus `source` solo si no se muestra `document_generated` (para no duplicar). Si B16 ya está, lo
  hace T6; si no, B16 o un ajuste posterior.
- **B20 Pulsos de onboarding y asignación automática de buddy:** los pulsos de B20 son
  **identificados** (no anónimos) y viven en tablas propias. B20 ofrece a B19:
  - `onboarding_pulse_status(p_org, p_employee)` (`onboarding:view`) → fuente
    `onboarding_pulse` ("check-in del día N enviado / respondido", sin contenido; nunca la señal
    ni las respuestas);
  - `doneOn` en cada paso de `employee_checklists.state` (RLS `onboarding:view`) → fuente
    `onboarding_step_done` (título del paso y fecha) como hito.

  Si B20 está en `main` cuando corre T6, T6 suma las dos fuentes con esas reglas; si no, las
  suma B20. Los buddies automáticos ya aparecen por `buddy_changed`.

- **B18 Mapa de cobertura del equipo:** sin dependencia directa. Si necesita el líder o el área
  a una fecha pasada, usa `employee_job_history` con la misma regla de fold.
- **B21 Ingreso sin contraseña (passkeys) y SSO:** sin dependencia. Una vista del propio
  empleado sobre su línea de tiempo (autoservicio) queda fuera de alcance y necesitaría el
  vínculo usuario-empleado.
- **B10:** la parte B extiende el mantenimiento de llaves. Cualquier cambio futuro en la
  rotación tiene que cubrir `employee_compensations`.
- **B5:** se respeta el modelo de anonimato. La única lectura nueva sobre `survey_invitations`
  devuelve campaña y fecha, nunca señales de respuesta, y exige `surveys:view` más `records` o
  `payroll` view. **Cambia la postura de B5** ("ni el owner las lee"): hoy nadie ve a quién se
  invitó persona por persona. Combinado con `survey_participation` (invitados y respondidos por
  grupo), en un grupo visible con 100 % de respuesta ya se sabía que todos respondieron. Lo que
  suma B19 es la lista nominal. Es una decisión tuya (ver "Decisiones tuyas").

## Seguridad: resumen de riesgos y cómo se cubren

| Riesgo                                          | Cobertura                                                                                                                        |
| ----------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------- |
| Sueldo visible para quien no corresponde        | Tabla propia con RLS `payroll:edit`, monto cifrado, server function con guard, fuente omitida sin permiso, auditoría sin montos  |
| Sueldo en la caché de otro usuario              | Claves bajo la raíz `people` (`USER_SCOPED_QUERY_ROOTS`): se borran al cambiar de usuario                                        |
| Orden de magnitud del sueldo por el largo       | Texto plano de ancho fijo (15 caracteres) antes de cifrar; test de largo igual                                                   |
| Lecturas de sueldo sin rastro                   | `employee_compensation.viewed` en cada respuesta con montos, como `employee_sensitive.viewed`                                    |
| Nombre o género anterior expuesto (Ley 26.743)  | Escritor nuevo sin valores ni nombres de campo (marcador `identity`), redacción de eventos viejos, lista blanca en `sanitize.ts` |
| Datos de salud (tipo de ausencia, comprobantes) | Fuente de ausencias solo con `absences:view`, sin notas; comprobantes excluidos de `file_added`; ayuda en los motivos libres     |
| Texto libre del empleado o de RR.HH.            | `decline_reason`, `documents.message`, notas de baja y de ausencias no se piden ni se mapean                                     |
| Romper el anonimato de encuestas                | RPC sin columnas de respuesta, con `records`/`payroll` view además de `surveys:view`; nada de `email_outbox`                     |
| Historia que contradice el estado actual        | Invariante probada en pgTAP; triggers sobre `employees` cubren a todos los que escriben; `lock_employee` en las RPCs nuevas      |
| Fecha efectiva inventada para tapar un cambio   | Rango validado en la base, `recorded_at` y `recorded_by` siempre reales, anulación con motivo y auditoría                        |
| Escritura entre empresas                        | FKs compuestas, `require_access` primero y probe de `00_security_lint`                                                           |
| Divergencia staging / `db reset`                | Regla de timestamps para quien redefina `update_employee` y `grep` de definiciones en T0 y T10                                   |

## Despliegue y vuelta atrás

- `deploy.yml` aplica las migraciones **antes** de `wrangler deploy`: durante unos minutos el
  Worker viejo corre contra la base nueva. Es compatible: `update_employee` mantiene la firma y
  `effectiveOn` es opcional, el Worker viejo no lee las tablas nuevas y la forma nueva de
  `profile_updated` no la usa ninguna pantalla.
- **Vuelta atrás del Worker:** `wrangler rollback` (o redeploy del commit anterior). La base
  queda como está y sigue andando con el Worker viejo.
- **Vuelta atrás de la base:** las migraciones son solo hacia adelante. Si los triggers de
  historia fallan en producción, una migración correctiva hace `drop trigger` de los dos
  triggers sobre `employees` (las ediciones vuelven a andar y la historia deja de registrarse
  hasta el arreglo). Las tablas nuevas quedan.
- **La redacción de identidad (`000010`) no tiene vuelta atrás.** Hoy solo hay datos de demo.
- Smoke test en staging (T10): editar un puesto con fecha pasada, ver la línea de tiempo y la
  vista a una fecha de una persona de demo, y comprobar que el `update_employee` vigente en
  staging es el de B19 (`select prosrc from pg_proc where proname = 'update_employee'` contiene
  `huma.job_effective_on`).

## Decisiones tuyas

| Decisión                                                                                                                                           | Por defecto si no decidís                                                                                                               |
| -------------------------------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------- |
| ¿HUMA guarda sueldos? (parte B entera; hoy no liquida ni guarda montos)                                                                            | Sí, informativo, cifrado y solo con `payroll:edit`. Si decís que no, se saltean T2, T3 y T5                                             |
| Quién ve sueldos: `payroll:edit` o un módulo nuevo `compensation` (para alguien que ve sueldos sin editar nómina)                                  | `payroll:edit` (como los datos sensibles, que exigen `records:edit`)                                                                    |
| ¿Cifrar el monto?                                                                                                                                  | Sí (B10). Sin cifrar se simplifica T3, pero el monto queda visible en backups y en el panel                                             |
| ¿Redactar los valores de identidad en eventos ya guardados? (Ley 26.743). Rompe la inmutabilidad de esa tabla una sola vez y no tiene vuelta atrás | Sí, en la migración `000010`. Hoy solo hay datos de demo                                                                                |
| ¿Mostrar a qué encuestas fue invitada la persona? Cambia la postura de B5, donde nadie ve invitaciones por persona                                 | Sí, solo campaña y fecha, nunca si respondió, y solo con `surveys:view` más `records` o `payroll` view                                  |
| Pedido de supresión o rectificación del titular (Ley 25.326, art. 16) sobre la historia laboral o el sueldo                                        | v1 solo anula (la fila queda, marcada). Un borrado real por pedido legal queda para después, por script con la clave secreta y auditado |
| Cambios de puesto o área con fecha futura (programados)                                                                                            | No en v1 (pedirían un cron). El sueldo sí admite fecha futura                                                                           |
| ¿Reconstruir la historia anterior a B19 desde los eventos?                                                                                         | No: `baseline` con los datos actuales y aviso de "aproximado" (no hay clientes todavía)                                                 |
| Cuánto se guarda la historia después de la baja (con tu abogado; LCT art. 256 y Ley 25.326 art. 4)                                                 | Mientras exista el legajo; se borra con la empresa                                                                                      |
| Si el historial de sueldos de HUMA puede usarse para el certificado del art. 80 de la LCT (con tu contador)                                        | No: es informativo; el registro oficial es el libro del art. 52 o el de ARCA                                                            |

## Fuera de alcance

- Liquidación de sueldos, conceptos variables (bonos, comisiones, horas extra), recibos con
  montos y bandas salariales.
- Masa salarial o promedios en analytics. El monto está cifrado, así que necesitaría otro
  diseño.
- Analytics históricos por área usando la historia laboral. Queda habilitado y se puede sumar
  después.
- Cambios programados de puesto o área (con cron).
- Historia de datos personales y sensibles.
- Una vista de auditoría por persona (quién vio los datos sensibles). Se puede sumar para
  owner/admin leyendo `audit_log`.
- Exportar la línea de tiempo a PDF o armar el certificado del art. 80 (B16 podría usarla).
- Línea de tiempo vista por el propio empleado.
- Fechas por paso del checklist de onboarding (B20).
- Sueldo inicial dentro del asistente de alta: se carga desde el panel de compensación después
  del alta.

## Fuentes

Nuevas de este bloque (no están en `fuentes-externas.md`):

- **Ley 26.743 de Identidad de Género**, art. 9 "Confidencialidad" ("No se dará publicidad a la
  rectificación registral de sexo y cambio de nombre de pila en ningún caso") y art. 12 "Trato
  digno": <https://www.argentina.gob.ar/normativa/nacional/197860/texto>. Base de la decisión 9.
  El alcance exacto para registros privados de RR.HH. es una consulta para tu abogado
  (verificar).
- **Ley 25.326 de Protección de Datos Personales**, art. 2 (dato sensible), art. 4 incs. 1 y 7
  (datos ciertos, adecuados, no excesivos; destrucción cuando dejan de ser necesarios) y art. 7:
  <https://www.argentina.gob.ar/normativa/nacional/64790/texto>. Base de no guardar historia de
  datos personales (decisión 22) y de la decisión sobre retención.
- **LCT (Ley 20.744), art. 52, libro especial de sueldos:** obliga a registrar, entre otros
  datos, la remuneración asignada y percibida. Fuentes secundarias:
  <https://www.diariojudicial.com/news-8075-el-juego-de-las-presunciones> y
  <https://studylib.es/doc/173305/libro-especial-del-art%C3%ADculo-52-de-la-ley-de>.
  **Verificar** el texto vigente en InfoLEG y la relación con el libro de sueldos digital de
  ARCA (no consultado). Base de la decisión 14.
- **LCT, art. 80, certificado de trabajo:** según ARCA incluye los datos de la relación laboral,
  la función, las capacitaciones y la constancia de aportes, y se entrega por "Trabajo en
  Blanco" dentro de los 45 días hábiles:
  <https://arca.gob.ar/trabajo-registrado/certificados/certificados.asp>. **Verificar** si exige
  constancia de remuneraciones (la página no lo dice) y la vigencia de la sanción tras la Ley
  27.742 (fuentes contradictorias:
  <https://www.iprofesional.com/legales/411110-nueva-ley-de-bases-adios-a-las-multas-por-no-entregar-certificados-laborales>).
- **LCT, art. 256 (prescripción de 2 años):** citado para la decisión de retención. **Verificar**
  con tu abogado.
- Ya citadas por otros bloques y usadas acá: LCT art. 92 bis (período de prueba, B13) y el
  modelo de anonimato de encuestas (`docs/B5-DESIGN.md` §1).
