# B13. Gestión de personas: organigrama, buddy, alertas al líder y ausencias

**Objetivo:** sumar cuatro piezas de gestión del día a día sobre lo que ya está en la base:
(A) un **organigrama** navegable armado con `employees.manager_id`; (B) un **responsable de
onboarding ("buddy")** por ingreso, que recibe por mail los datos del ingreso, sus tareas y un
kit de recursos, con recordatorios; (C) **alertas por mail al líder** en hitos de su equipo
(primer mes, 3 meses, aniversarios, cumpleaños, fin del período de prueba) con un mensaje de
feedback sugerido; y (D) **ausencias** con tipos configurables por empresa, saldo de vacaciones
por antigüedad (LCT art. 150), eventos en el Calendario y un panel "Ausentes hoy / esta semana"
en Inicio.

**Depende de:** B2 (personas), B3 (archivos del legajo), B4 (cola de mails, cron y
automatizaciones), B9 (áreas, sedes y pantalla de permisos por módulo), B8 parte A (calendario
en la base: `company_events` y la noticia semanal de Inicio en el servidor).
**Rama:** `feat/b13-people` (una rama; las partes A a D se pueden mergear por separado si el
coordinador lo prefiere, en el orden A → D → B → C).

Como B5 a B8, este bloque arranca con una tarea de **contrato** (T0) que fija archivos, nombres
y firmas exactas contra el código del momento. Las decisiones y el modelo de datos de abajo son
los que la T0 tiene que respetar.

## Estado actual (relevado el 2026-12-05 sobre `develop`)

- **Jerarquía:** `employees.manager_id` existe desde B2 (`20261205000000_people.sql`), con FK
  compuesta `(organization_id, manager_id)`, `check (manager_id <> id)`, índice
  `employees_org_manager_idx` y `private.check_manager` (valida que el jefe sea de la empresa y
  evita ciclos) en `create_employee` / `update_employee`. El cambio de jefe ya escribe un evento
  de ciclo de vida (`managerId` from/to). La vista `employee_roster` trae el nombre del jefe.
  **No hay ninguna pantalla de organigrama**: el jefe solo se ve en el legajo
  (`dashboard.records.tsx`) y en nómina (`dashboard.payroll.tsx`).
- **Onboarding:** el checklist por empleado vive en `employee_checklists.state` (jsonb con
  `phases`, `hiddenStepIds`, `hiddenPhaseIds`; RPC `save_employee_checklist` con versión
  optimista). Las tareas tienen `owner`/`area` como **texto libre** ("RRHH", "Líder de área",
  "IT / Operaciones", ver `src/lib/sample-data.ts` y `src/lib/onboarding-model.ts`): no hay
  responsable con identidad ni nadie a quien avisar. No existe el concepto de buddy.
- **Mails automáticos (B4):** `email_automations` (una fila por empresa y tipo; sin fila =
  apagada) con tipos `birthday`, `anniversary`, `first_month`, `document_reminder`,
  `preboarding_submitted_hr`. `public.email_run_automations(p_now)` corre desde el cron
  (`src/server/email/automations/job.ts`, registrado en `src/server/cron/jobs.ts` antes de
  `email.drain`), respeta `organizations.timezone` y `send_hour_local`, y es idempotente con
  `email_outbox.idempotency_key` (`auto:<tipo>:<empleado>:<día>`). Hoy **todos esos mails van
  al propio empleado** (`private.employee_mail(org, id, false)`, mail laboral). No hay mails al
  líder. Plantillas: `email_templates` + catálogo en `src/server/email/templates/catalog.ts`;
  modelo de pantalla en `src/lib/email-automations/model.ts`.
- **Calendario:** `company_events` (`20261220000000_company_events.sql`) guarda los eventos de
  empresa; cumpleaños, aniversarios, ingresos y salidas se **derivan** de `employees` en
  `src/server/calendar/service.ts`. `getHomeNewsFn` (en `src/lib/calendar.functions.ts`, con
  `home:view`) arma la noticia semanal de Inicio en el servidor con la zona horaria de la
  empresa; `dashboard.index.tsx` la precarga en SSR (`homeNewsQueryOptions`) y la hidrata. No
  hay ausencias en ningún lado.
- **Analytics:** `public.analytics_people` (`20261220100000_analytics_people.sql`) calcula
  dotación, altas, bajas y antigüedad en la base; `src/lib/analytics/people.ts` lo arma. El
  ausentismo no existe.
- **Permisos:** `app_module` = `home, onboarding, payroll, records, documents, offboarding,
calendar, analytics, surveys, templates, admin, settings` (`20261204000100_auth_tenancy.sql`;
  lista espejo en `src/lib/people/types.ts`). Helpers `private.can_access` y
  `private.require_access(org, modules[], level)` (alcanza con uno de los módulos). Los valores
  nuevos de un enum van en una migración **separada** de la que los usa (patrón
  `*_surveys_enums.sql`, `*_signatures_enums.sql`).
- **Período de prueba:** no hay ningún campo. La LCT (art. 92 bis) fija 6 meses para el
  contrato por tiempo indeterminado; HUMA no lo guarda.
- **Archivos del legajo (B3):** `employee_files` con `source` (`record`, `signature`,
  `preboarding`) en el bucket `org-files`, con validación y URL firmada de 60 s.

## Decisiones (vinculantes para el contrato)

### A. Organigrama

1. **Sin tablas nuevas.** Se arma desde `employees.manager_id` de los empleados con
   `stage <> 'exited'`. Los que no tienen jefe son raíces (puede haber varias).
2. **Ruta nueva** `/dashboard/org-chart`, visible con `payroll:view` **o** `records:view` (la
   misma lectura de `employee_roster`; no se suma módulo). En el menú, bajo Personas.
3. **Datos del nodo:** nombre, puesto, área, sede, foto si existe (B3) y cantidad de reportes
   directos. Nada sensible (ni sueldo, ni documento, ni fecha de nacimiento).
4. **Interacción:** búsqueda por nombre o puesto (centra y resalta), zoom y desplazamiento
   (rueda, arrastre, botones +/−/encajar, y teclado para accesibilidad), colapsar ramas, filtro
   "enfocar por área" (muestra el área y la cadena de jefes hasta la raíz atenuada), y click en
   un nodo abre el legajo. Sin dependencias nuevas salvo que la T0 justifique una liviana; por
   defecto, layout propio de árbol en SVG/HTML.
5. **Rendimiento:** una sola server function devuelve la lista plana; el árbol se arma en el
   cliente con una función pura testeada (detecta ciclos o jefes fuera de la lista y los trata
   como raíz con aviso, aunque la base ya los impide). Pensado para hasta ~2.000 personas: ramas
   colapsadas por defecto debajo del segundo nivel.

### B. Responsable de onboarding (buddy)

6. **Un buddy por onboarding**, distinto del líder (`manager_id`), elegido entre los empleados
   activos de la empresa (no el propio ingreso). Se guarda en una tabla propia
   (`onboarding_buddies`), no en el jsonb del checklist. Puede ser usuario de la plataforma o
   no: el mail va al **mail laboral del empleado buddy**. Sin mail laboral, no se puede asignar
   (la pantalla lo dice).
7. **Tareas del buddy:** cada paso del checklist puede marcarse como asignado al buddy
   (`assignee: "buddy"` dentro del paso en `employee_checklists.state`; el resto sigue con su
   `owner` de texto). El servidor valida el campo al guardar. No se crea un sistema de tareas
   nuevo.
8. **Mail al asignar:** al asignar (o cambiar) el buddy se encola un mail (B4, plantilla de
   catálogo `onboarding_buddy_assigned`) con: nombre y puesto del ingreso, área, fecha de
   ingreso, nombre del líder, las tareas asignadas al buddy con su fecha, y el **kit de buddy**.
   Idempotencia: `buddy:assigned:<buddy_row_id>`. Cambiar el buddy encola un mail nuevo al
   nuevo buddy (el anterior no recibe nada en v1).
9. **Kit de buddy por empresa:** lo configura RRHH una vez (`onboarding:edit`): título, texto
   corto, hasta 20 links (`https` solamente) y hasta 10 archivos subidos por la capa de B3
   (área nueva del bucket para archivos de empresa, no del legajo). En el mail los archivos van
   como **links a una página de descarga con token HMAC** (patrón B4, decisión 3) que vence a
   los 30 días y redirige a la URL firmada de 60 s; nunca adjuntos ni URLs firmadas largas.
10. **Recordatorios:** nueva automatización `onboarding_buddy_reminder` en `email_automations`
    (apagada por defecto, hora local configurable). El cron manda al buddy un resumen de sus
    tareas pendientes que vencen en los próximos N días o están vencidas (N = 2 por defecto),
    como mucho uno por día: `auto:onboarding_buddy_reminder:<buddy_row_id>:<día>`. Se corta
    cuando el onboarding termina (stage pasa a `active` o el checklist queda completo).

### C. Alertas al líder

11. **Hitos configurables por empresa** en una tabla (`leader_alert_settings`, una fila por
    empresa y hito): `first_month`, `three_months`, `work_anniversary`, `birthday`,
    `probation_end`, cada uno con `enabled`, `lead_days` (0 a 30, días de anticipación) y
    plantilla. Todo apagado por defecto. Edita quien es owner/admin (como las automatizaciones
    de B4).
12. **Destinatario:** el mail laboral del **empleado jefe** (`manager_id`). Sin jefe o sin mail
    laboral, no se manda (se cuenta en la pantalla de configuración: "N personas sin líder con
    mail"). El líder no necesita ser usuario.
13. **Contenido:** nombre del colaborador, hito, fecha y un **mensaje de feedback sugerido**
    (texto de plantilla por hito, editable por la empresa, con variables). Sin datos sensibles.
14. **Período de prueba:** `organizations.probation_months` (por defecto 6, LCT art. 92 bis) y
    `employees.probation_end_on` opcional que lo pisa. Solo aplica a `contract_type =
'employee'` (o nulo). Es una ayuda de recordatorio, no un cálculo legal.
15. **Envío:** lo hace el cron reusando el patrón de `email_run_automations` (zona horaria de la
    empresa, hora local, `lead_days` restados de la fecha del hito). Idempotencia:
    `leader:<hito>:<empleado>:<fecha del hito>` (la fecha del hito, no la del envío, para que
    cambiar `lead_days` no duplique). Cambio de jefe entre el envío y el hito: no se reenvía.
16. **"Hecho" opcional:** una tabla chica `leader_alert_log` (una fila por envío, con
    `done_at`) permite al líder **usuario** marcar el hito como hecho desde la app. Si en la T0
    sale caro (el líder suele no ser usuario), se deja fuera de v1 sin perder nada: el log de
    envíos igual sirve para la pantalla de configuración ("últimos envíos").

### D. Ausencias

17. **Módulo nuevo `absences`** en `app_module` (migración de enum separada). `view`: ve
    ausencias y saldos; `edit`: carga, edita y anula. Además, **`records:edit` o
    `payroll:edit` también pueden cargar** (RRHH ya los tiene). El panel de Inicio y el evento
    del calendario muestran solo nombre, tipo genérico y fechas, con `home:view` /
    `calendar:view` **más** `absences:view` (ver decisión 22).
18. **Líder que carga ausencias de su equipo:** solo si es usuario con membresía y su miembro
    está vinculado a un empleado. En v1 se resuelve con permisos: si se le da `absences:edit`,
    carga para **cualquiera** de la empresa. Restringir al propio equipo (por `manager_id` y
    vínculo usuario-empleado) queda como opción para la T0 si el vínculo ya existe; si no, v2.
    Autoservicio del empleado con aprobación: **v2, fuera de alcance**.
19. **Tipos configurables por empresa** (`absence_types`): clave, nombre, color, `paid`
    (boolean), `counts_against_balance` (boolean; solo vacaciones por defecto),
    `requires_proof` (boolean, solo informativo), `archived_at`. Semilla al crear la empresa y
    para las existentes: vacaciones (pagas, descuentan saldo), enfermedad, estudio, licencia
    parental, mudanza, otra. Las claves de los tipos sembrados son en inglés (`vacation`,
    `sick`, `study`, `parental`, `moving`, `other`) con etiqueta por i18n; los tipos propios
    guardan su nombre.
20. **Carga:** empleado, tipo, `start_on`, `end_on`, medio día opcional (`half_day` en el
    primer o último día: `none | start | end | both`, solo si la T0 lo confirma barato), notas
    (máx. 500 caracteres) y comprobante opcional. **Sin diagnósticos:** el formulario no tiene
    campo de motivo médico y las notas llevan un aviso ("no escribas diagnósticos ni datos de
    salud"). Comprobante: archivo del legajo por la capa de B3 con `source` nuevo `absence`,
    visible solo con `records:view` (el certificado es dato de salud): quien tiene solo
    `absences:view` ve que hay comprobante pero no lo descarga.
21. **Superposición:** no se permiten dos ausencias activas del mismo empleado que se pisen
    (constraint de exclusión con `daterange`). Anular (`cancelled_at`) en vez de borrar; el
    historial queda en `audit_log`.
22. **Visibilidad mínima:** fuera del módulo, una ausencia se muestra como "Ausente" (sin tipo)
    salvo que quien mira tenga `absences:view`. Así el calendario y el panel de Inicio no
    revelan "enfermedad" a toda la empresa. La T0 confirma si alcanza con una vista o RPC de
    lectura que devuelva el tipo solo con permiso.
23. **Saldo de vacaciones (LCT art. 150 y 151), calculado en el servidor** por año calendario:
    - Antigüedad al **31 de diciembre** del año: menos de 5 años → 14 días corridos; 5 a 10 →
      21; 10 a 20 → 28; más de 20 → 35.
    - Requisito del art. 151: si en el año trabajó menos de la mitad de los días hábiles,
      corresponde 1 día de vacaciones cada 20 días trabajados. **Supuesto documentado para
      v1:** se aproxima con días desde el ingreso (o el 1 de enero) hasta el 31 de diciembre,
      contando hábiles lunes a viernes sin feriados, y sin descontar ausencias (el cálculo
      exacto depende del convenio y de qué licencias cuentan como trabajadas: queda para tu
      contador). Así un ingreso de octubre tiene saldo proporcional.
    - Saldo = derecho del año + **ajustes manuales** (`absence_balance_adjustments`: días con
      signo, motivo obligatorio, por año) − días corridos de ausencias de tipos con
      `counts_against_balance` cuyo inicio cae en ese año. Días corridos (no hábiles), como dice
      la ley. Arrastre de saldos de años anteriores: solo por ajuste manual en v1.
    - La función es pura y testeada (vitest con casos borde: ingreso el 31/12, aniversario de 5
      años en el año, bisiesto, menos de 20 días trabajados) y tiene su gemela en SQL solo si el
      contrato decide calcular en la base; por defecto se calcula en el servidor de la app con
      los datos de la base.
24. **Calendario:** las ausencias son una **fuente nueva** de eventos (no se copian a
    `company_events`), con filtro propio y color por tipo para quien tiene `absences:view`.
25. **Inicio:** panel "Ausentes hoy / esta semana" junto a la noticia semanal, con filtro de
    período (hoy, esta semana, próxima semana) y de área. Se calcula en el servidor con la zona
    horaria de la empresa, se precarga en SSR y se hidrata como `homeNewsQueryOptions`. Solo
    aparece con `home:view` + (`absences:view` o `calendar:view`), aplicando la decisión 22.
26. **Analytics (opcional, al final):** días de ausencia por tipo y por área en el período,
    calculados en la base, con `analytics:view` **y** `absences:view`. Si no entra en el
    bloque, queda como pendiente.

## Modelo de datos (borrador para la T0)

Migraciones: `<ts>_people_mgmt_enums.sql` (valores de enum) y `<ts>_people_mgmt.sql`. Todas las
tablas con `organization_id` (FK con `on delete cascade`), FKs compuestas, `enable` + `force row
level security`, solo políticas de `select`, triggers de `updated_at` y de "no cambiar de
organización" como en B2.

```text
-- enums (migración aparte)
alter type public.app_module add value 'absences';
alter type public.email_automation_type add value 'onboarding_buddy_reminder';
alter type public.employee_file_source add value 'absence';
alter type public.file_area add value 'org_resources';         -- archivos del kit de buddy
alter type public.email_kind add value 'buddy_assigned';        -- y 'leader_alert' (o 'automation' + template_key; decidir en T0)
create type public.leader_milestone as enum ('first_month', 'three_months', 'work_anniversary',
  'birthday', 'probation_end');
create type public.absence_half_day as enum ('none', 'start', 'end', 'both');

-- A: sin tablas.

-- B
onboarding_buddies     id, organization_id, employee_id (el ingreso), buddy_employee_id,
                       assigned_by, assigned_at, notified_at, ended_at
                       unique parcial (organization_id, employee_id) where ended_at is null
                       check (buddy_employee_id <> employee_id)
                       FKs compuestas a employees para los dos
                       select: onboarding:view
onboarding_buddy_kits  organization_id (pk), title, body (<= 2000), links jsonb (<= 20, https),
                       file_ids uuid[] (<= 10, archivos de la empresa en org_resources),
                       updated_by, updated_at
                       select: onboarding:view

-- C
organizations          + probation_months smallint not null default 6 check (between 0 and 12)
employees              + probation_end_on date null (pisa el cálculo)
leader_alert_settings  organization_id, milestone, enabled, lead_days smallint (0..30),
                       send_hour_local, template_id (FK compuesta a email_templates), updated_by,
                       updated_at; pk (organization_id, milestone)
                       select: owner/admin (como email_automations)
leader_alert_log       id, organization_id, employee_id, manager_employee_id, milestone,
                       milestone_on date, outbox_id, sent_at, done_at, done_by
                       unique (organization_id, employee_id, milestone, milestone_on)
                       select: owner/admin; el líder usuario ve las suyas (si entra "hecho")

-- D
absence_types          id, organization_id, key (text, null si propio), name, color,
                       paid, counts_against_balance, requires_proof, sort_order, archived_at
                       unique (organization_id, key)
                       select: absences:view, o home:view/calendar:view solo por la RPC de lectura
absences               id, organization_id, employee_id, type_id, start_on, end_on, half_day,
                       notes (<= 500), proof_file_id (FK compuesta a employee_files, null),
                       created_by, updated_by, created_at, updated_at, cancelled_at, cancelled_by
                       check (end_on >= start_on and end_on - start_on <= 366)
                       exclude using gist (organization_id with =, employee_id with =,
                         daterange(start_on, end_on, '[]') with &&) where (cancelled_at is null)
                       select: absences:view
absence_balance_adjustments
                       id, organization_id, employee_id, year smallint, days numeric(5,1),
                       reason (1..200), created_by, created_at
                       select: absences:view
```

RPCs (security definer, `set search_path = ''`, `revoke execute ... from public, anon`;
permiso → fila dentro de la empresa → escritura → `audit_log` en la misma transacción):

```text
-- A
(ninguna: lectura de employee_roster con RLS; server function getOrgChartFn)

-- B
assign_onboarding_buddy(p_org, p_employee, p_buddy, p_ip) returns uuid      onboarding:edit
    -- valida que los dos sean de la empresa, el buddy activo y con mail laboral, el ingreso
    -- en upcoming_hire/onboarding; cierra el buddy anterior (ended_at); evento de ciclo de vida;
    -- encola el mail buddy_assigned con idempotency_key 'buddy:assigned:<id>'.
end_onboarding_buddy(p_org, p_employee, p_ip)                               onboarding:edit
save_onboarding_buddy_kit(p_org, p_payload, p_ip)                           onboarding:edit
save_employee_checklist(...)                                                (existente: validar `assignee`)
email_run_automations(p_now)                                                (existente: sumar el recordatorio del buddy)

-- C
save_leader_alert_setting(p_org, p_milestone, p_patch, p_ip)                owner/admin
set_org_probation_months(p_org, p_months, p_ip)                             owner/admin (o en update de empresa de B9)
run_leader_alerts(p_now) returns integer                                    solo service role (cron)
mark_leader_alert_done(p_org, p_log_id, p_ip)                               líder usuario vinculado (si entra)

-- D
upsert_absence_type(p_org, p_id, p_payload, p_ip)                           absences:edit
archive_absence_type(p_org, p_id, p_ip)                                     absences:edit
create_absence(p_org, p_payload, p_ip) returns uuid                         absences:edit | records:edit | payroll:edit
update_absence(p_org, p_id, p_payload, p_version, p_ip)                     ídem
cancel_absence(p_org, p_id, p_ip)                                           ídem
add_absence_balance_adjustment(p_org, p_employee, p_year, p_days, p_reason, p_ip)
                                                                            absences:edit | payroll:edit
absences_in_range(p_org, p_from, p_to, p_department) returns table          home:view|calendar:view|absences:view
    -- devuelve empleado, área, fechas y el tipo solo si el que llama tiene absences:view
    -- (si no, type = null → "Ausente"); nunca notas ni comprobante.
seed_absence_types(p_org)                                                   privada, al crear la empresa y en la migración
```

Server functions (patrón B2/B8: `src/lib/<dominio>.functions.ts` + `src/server/<dominio>/` +
`src/lib/<dominio>/{types,schemas,queries,hooks}.ts`): `getOrgChartFn`; `assignBuddyFn`,
`endBuddyFn`, `getBuddyKitFn`, `saveBuddyKitFn`; `listLeaderAlertSettingsFn`,
`saveLeaderAlertSettingFn`, `markLeaderAlertDoneFn`; `listAbsenceTypesFn`,
`upsertAbsenceTypeFn`, `archiveAbsenceTypeFn`, `listAbsencesFn`, `createAbsenceFn`,
`updateAbsenceFn`, `cancelAbsenceFn`, `getVacationBalancesFn`, `addBalanceAdjustmentFn`,
`getAbsentPanelFn` (Inicio) y la fuente de ausencias para el calendario.

## Tareas

### T0. Contrato — esfuerzo alto

Escribir `docs/B13-DESIGN.md` contra el código del momento: nombres de migraciones, columnas y
constraints exactos, firmas de RPCs y server functions, cómo se extiende `email_run_automations`
(o si C va en `run_leader_alerts` aparte), plantillas de catálogo nuevas, si `email_kind` suma
valores o se usa `automation` + `template_key`, la página pública de descarga del kit (token
HMAC de B4), el vínculo usuario-empleado para la decisión 18, si entra medio día (decisión 20) y
"hecho" (decisión 16), y la lista de **archivos exclusivos por tarea**. Sin código.

### Parte A. Organigrama

**T1. Organigrama — esfuerzo medio** (en paralelo con T2)

- `src/lib/org-chart/tree.ts` (+ `tree.test.ts`): lista plana → árbol, raíces múltiples, ciclos
  defensivos, búsqueda, recorte por área con la cadena de jefes, conteo de reportes.
- `src/lib/org-chart.functions.ts`, `src/server/org-chart/service.ts`: `getOrgChartFn`
  (`payroll:view` o `records:view`, campos mínimos de la decisión 3).
- `src/lib/org-chart/{queries,hooks}.ts`, `src/components/org-chart/*` (nodo, lienzo con
  zoom/pan, barra de búsqueda y filtro de área).
- `src/routes/dashboard.org-chart.tsx` con loader SSR + hidratación; `src/routeTree.gen.ts`;
  entrada de menú en el layout del dashboard y en `src/lib/module-links.ts`.
- i18n: `src/locales/{es,en}/orgChart.ts` (namespace nuevo) y su registro.

### Parte D. Ausencias

**T2. Migración de ausencias y pgTAP — esfuerzo alto (no bajar)** (en paralelo con T1)

Migración de enums + tablas `absence_types`, `absences`, `absence_balance_adjustments`, RPCs de
D, semilla de tipos para empresas nuevas y existentes, `source = 'absence'` en
`employee_files`. Tests en `supabase/tests/database/b13_absences.test.sql`: aislamiento entre
empresas; `select` directo sin `absences:view` devuelve 0 filas; escribir con `records:edit` y
con `absences:edit` funciona, con `view` falla; superposición rechazada y permitida tras
anular; tipo de otra empresa o archivado rechazado; comprobante de otro empleado o de otra
empresa rechazado; `absences_in_range` oculta el tipo sin `absences:view` y nunca devuelve
notas; auditoría de crear, editar, anular y ajustar.

**T3. Saldo de vacaciones — esfuerzo medio** (después de T2)

`src/lib/absences/vacation-balance.ts` (+ test) con la decisión 23 (supuestos en el
comentario del módulo y en `docs/DATA.md`); `src/server/absences/service.ts` y
`src/lib/absences.functions.ts` con `getVacationBalancesFn` y ajustes. Feriados: si B8 ya los
tiene en la base, usarlos; si no, solo lunes a viernes y anotarlo como desvío.

**T4. Pantallas de ausencias — esfuerzo medio** (después de T2 y T3)

- Ruta `src/routes/dashboard.absences.tsx` (lista con filtros por período, área, tipo y
  empleado; diálogo de carga con el aviso de salud; saldos por empleado y año con ajustes).
- Tipos de ausencia en Ajustes (`dashboard.settings.tsx`, sección nueva) con `absences:edit`.
- Pestaña "Ausencias" en el legajo (`dashboard.records.tsx`): historial y saldo del empleado;
  el comprobante se sube y descarga con la capa de B3.
- Módulo `absences` en la matriz de permisos de Administración (B9) y en
  `src/lib/people/types.ts`.
- i18n: `src/locales/{es,en}/absences.ts`.

**T5. Calendario e Inicio — esfuerzo medio** (después de T2)

- Fuente nueva de eventos en `src/server/calendar/service.ts` (o servicio aparte) y en
  `src/lib/calendar/{types,queries,hooks}.ts`; filtro y colores en
  `src/routes/dashboard.calendar.tsx`.
- `getAbsentPanelFn` (en `src/lib/calendar.functions.ts` o `absences.functions.ts`, decidir en
  T0) + panel en `src/routes/dashboard.index.tsx` con precarga SSR igual que la noticia
  semanal; filtros de período y área; respeta la decisión 22.
- Tests de la armado de rangos con zona horaria (`src/lib/org-today.ts`).

### Parte B. Buddy

**T6. Migración de buddy y pgTAP — esfuerzo alto (no bajar)** (después de T2 si comparten
migración; si no, en paralelo)

Tablas `onboarding_buddies` y `onboarding_buddy_kits`, RPCs de B, validación de `assignee` en
`save_employee_checklist`, recordatorio en `email_run_automations`. Tests
(`b13_buddy.test.sql`): buddy de otra empresa, inactivo, sin mail o igual al ingreso rechazado;
un solo buddy vigente; reasignar cierra el anterior y encola un mail nuevo; el mail de
asignación no se duplica; recordatorio una vez por día y solo con tareas pendientes; se corta al
terminar el onboarding; auditoría.

**T7. Servidor, mails y pantallas del buddy — esfuerzo medio/alto** (después de T6)

- Plantillas de catálogo `onboarding_buddy_assigned` y `onboarding_buddy_reminder` (es/en) en
  `src/server/email/templates/catalog.ts`; render de la lista de tareas y del kit en
  `src/server/email/render.ts`.
- Página pública de descarga del kit (`src/routes/k.$token.tsx` o la que fije T0) con token
  HMAC, rate limit y la misma respuesta para inválido y vencido.
- Selector de buddy y marcado de tareas "del buddy" en `dashboard.onboarding.tsx`; editor del
  kit en Ajustes (sección Onboarding) con subida de archivos B3; automatización del
  recordatorio en la pantalla de mails automáticos (`src/lib/email-automations/model.ts`).
- i18n: claves nuevas en `onboarding` y `emailAutomations`.

### Parte C. Alertas al líder

**T8. Migración, cron y pgTAP — esfuerzo alto (no bajar)** (después de T6)

Columnas de período de prueba, `leader_alert_settings`, `leader_alert_log`,
`run_leader_alerts` y su job en `src/server/cron/jobs.ts` (antes de `email.drain`). Tests
(`b13_leader_alerts.test.sql`): zona horaria de la empresa (dos empresas con husos distintos),
`lead_days`, sin duplicados al correr dos veces ni al cambiar `lead_days`, sin jefe o sin mail
no envía, empleados `exited` no generan alertas, fin de prueba solo para `contract_type =
'employee'` y con `probation_end_on` que pisa, 29 de febrero en cumpleaños y aniversarios
(mismo criterio que `private.email_same_day`).

**T9. Pantalla y plantillas de alertas — esfuerzo medio** (después de T8)

Sección "Alertas al líder" en la pantalla de mails automáticos de Ajustes: hitos, anticipación,
hora, plantilla con mensaje sugerido (catálogo es/en por hito), contador de personas sin líder
con mail y últimos envíos. Campo de período de prueba en los datos de la empresa (B9) y fecha
de fin de prueba opcional en el legajo. "Marcar hecho" solo si T0 lo dejó en v1.

### T10. Analytics de ausentismo (opcional) — esfuerzo medio

Extender `analytics_people` (o una RPC nueva) con días de ausencia por tipo y área; tarjeta en
`dashboard.analytics.tsx` solo con `absences:view`. Si no entra, pasa a pendientes.

### T11. Prueba de punta a punta — esfuerzo medio

Con el mail de B4 en modo prueba y la empresa de demo: organigrama con búsqueda y foco por área;
asignar buddy y ver el mail con tareas y kit (descargar un archivo desde el link); forzar el
cron y recibir un recordatorio y una alerta al líder; cargar una ausencia por enfermedad con
comprobante y verla como "Ausente" en Inicio para un usuario sin `absences:view`; saldo de
vacaciones de un ingreso de este año y de alguien con 6 años. Con los tres perfiles del brief.

### T12. Revisión de seguridad — dos agentes en paralelo, esfuerzo alto (no bajar)

- **Enfoque 1, datos y permisos:** fuga de tipo de ausencia o notas a quien no tiene
  `absences:view` (calendario, Inicio, mails, `audit_log`, logs); comprobantes (datos de salud)
  accesibles sin `records:view`; escritura cruzada entre empresas en todas las RPCs; un líder
  con `absences:edit` cargando fuera de lo permitido; organigrama exponiendo campos de más.
- **Enfoque 2, mails y cron:** destinatarios equivocados (buddy o líder de otra empresa, mail
  personal), duplicados por reintentos o cambios de configuración, inyección en plantillas
  (nombres con HTML, saltos de línea en asuntos), links del kit (token, vencimiento, rate
  limit, URLs no `https`, open redirect), volumen (empresa grande con muchos hitos el mismo día
  dentro del presupuesto del cron).

### T13. Cierre — coordinador

Checks, `db reset` + `test db` + `db lint`, actualizar `docs/DATA.md` (tablas, supuestos del
saldo de vacaciones) y `docs/AUTH.md` (módulo `absences`), PR, merge y smoke test en staging.

## Decisiones tuyas

| Decisión                                                                                       | Por defecto si no decidís                             |
| ---------------------------------------------------------------------------------------------- | ----------------------------------------------------- |
| Supuestos del saldo de vacaciones (días trabajados, licencias que cuentan, convenio, arrastre) | Los de la decisión 23; revisarlos con tu contador     |
| Período de prueba por defecto                                                                  | 6 meses (LCT art. 92 bis), editable por empresa       |
| ¿El líder con `absences:edit` puede cargar solo para su equipo?                                | Para toda la empresa en v1 (decisión 18)              |
| ¿Mostrar el tipo de ausencia a toda la empresa?                                                | No: "Ausente" sin tipo fuera del módulo (decisión 22) |
| Avisar al buddy anterior cuando se lo reemplaza                                                | No en v1                                              |
| "Marcar hecho" en las alertas al líder                                                         | Solo si la T0 lo ve barato                            |
| Texto de privacidad sobre comprobantes médicos (con tu abogado)                                | Bloquea habilitar comprobantes a clientes             |

## Fuera de alcance

Autoservicio del empleado con aprobación de ausencias (v2), integración con liquidación de
sueldos, cálculo de vacaciones por convenio colectivo, sincronización de ausencias con Google o
Microsoft Calendar (B8), mails a buddies o líderes por WhatsApp o Slack, organigrama editable
arrastrando nodos.

> **Nota (2026-12-05):** el autoservicio con aprobación pasó a **B14**; el cálculo por convenio
> y los feriados (supuesto de la decisión 23), a **B17**; el rechazo del líder como buddy
> (decisión 6, que la implementación no aplica), a **B20** (su decisión 24). Pendiente técnico
> detectado al planificar B18: `absences_in_range` admite 5.000 filas en SQL, pero PostgREST
> corta en 1.000 (`max_rows`), así que el Calendario puede perder ausencias en rangos con
> muchas; va como tarea aparte (B11).
