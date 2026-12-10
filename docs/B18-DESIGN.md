# B18. Cobertura del equipo: contrato (T0)

Contrato de `docs/plan/B18-cobertura-equipo.md`, verificado el 2026-12-06 contra `develop`
(`90b5767`, con B13 D, B17 parte 1, B22 PR1 y PR2 y B14 parte A mergeados). Cada firma del plan
aparece acá confirmada o corregida, con el motivo.

## Estado de los bloques de los que depende

| Bloque      | Qué hay en `develop`                                                                                                                                                                                                                                                                                                                                                                                                                                                                                   | Consecuencia para B18                                                                                                                                                                                                                                                                                                   |
| ----------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| B13 D       | `absences`, `absence_types`, `absences_in_range`, `AbsenceDialog`, fuente de ausencias del Calendario. Sin cambios desde el relevamiento del plan.                                                                                                                                                                                                                                                                                                                                                     | Confirmado. B18 solo reusa `private.absences_same_org()`, `private.require_access`, `private.can_access`, `private.write_audit`, `private.json_date` y `private.is_uuid`.                                                                                                                                               |
| B17 parte 1 | `20270104000000_holidays.sql` y `20270104001000_labor_agreements.sql`: `private.org_days_off(p_org, p_from, p_to, p_location)`, `private.employee_days_off(p_org, p_employee, p_from, p_to)` (las dos `returns table (on_date date, kind holiday_kind, scope text)`, `scope` en `national`, `subdivision`, `company`, `agreement`), `private.employee_agreement(p_org, p_employee, p_on) returns uuid`, `labor_agreements.business_weekdays smallint[]`. **No** hay variante por conjunto de personas. | La T7 corre **en este mismo PR** (B17 ya está). Ver "T7: optimización" abajo.                                                                                                                                                                                                                                           |
| B14 parte A | Portal (`employee_accounts`, `private.current_employee`, `portal_*`). El chequeo 6 de `00_security_lint` ya acepta `private.current_employee`.                                                                                                                                                                                                                                                                                                                                                         |                                                                                                                                                                                                                                                                                                                         |
| B14 parte B | **No está**: no existen `absence_requests`, `absence_request_assignments`, `submit_absence_request`, `update_absence_request`, `portal.team.tsx`, `portal.requests.tsx` ni `hr-requests-tab.tsx`.                                                                                                                                                                                                                                                                                                      | La **T6 queda como seguimiento** (`feat/b18-coverage-b14`) hasta que B14 parte B esté mergeado. `pending` vale 0. B14 conecta `private.coverage_blocking_blackouts` en su T4 (ya existe). Cuando se haga la T6, `coverage_request_notice` no necesita excepción en el lint (el chequeo 6 ya acepta `current_employee`). |
| B22         | `dashboard.people.$employeeId.tsx` y `PATH_MODULES.people` existen.                                                                                                                                                                                                                                                                                                                                                                                                                                    | "Abrir legajo" del detalle usa la ficha nueva `/dashboard/people/$employeeId` con `canFollowLink(access, "/dashboard/people")` (decisión 21, rama "B22 mergeado").                                                                                                                                                      |

## Cambios respecto del plan

1. **Tope de celdas: 6.000, no 15.000** (decisión 7, "provisorio"). La medición de la T2 en
   vitest (Node, en frío) dio 9,4 ms para 15.000 celdas (parse + validación + stringify, 600 KB) y
   ~5,8 ms para 8.000; el plan pide bajar el tope si pasa de 5 ms (Workers Free: 10 ms de CPU).
   Con 6.000 entran 190 áreas por mes. La constante vive en `coverage_by_day` y en
   `COVERAGE_MAX_CELLS` (`src/lib/coverage/schemas.ts`); con Workers Paid se puede volver a subir.
2. **T7 con un llamado a B17 por (área, sede)**, no por persona. `employee_days_off` depende solo
   del área, la sede y las asignaciones de convenio propias de la persona. Las personas sin
   asignación propia comparten un llamado por (área, sede); las que tienen asignación, uno propio.
   El resultado es idéntico al de llamar por persona. Con 2.000 personas por persona tardaba
   ~1,1 s; agrupado, ~14 ms.
3. **`coverage_absence_impact` no usa tabla temporal** (una función `stable` no puede escribir):
   los días propios viajan como `jsonb` dentro de la función.
4. **`rule` del impacto suma `enabled`** (la UI distingue "sin mínimo" de "regla deshabilitada").
5. **Detalle del día**: el texto de la acción es "Abrir ficha" (B22 renombró Legajos a Personas).
6. `check_absence_coverage` valida además que `p_type` y `p_exclude_absence` sean de la empresa
   (`22023` / `P0002`), después del permiso.

## Nombres y firmas finales

Migraciones: `20270105000000_coverage.sql` (T1) y `20270105000200_coverage_holidays.sql` (T7).
`20270105000100_coverage_requests.sql` es la T6a (hecha después de mergear B14 parte B).

## T6 (hecha con B14 parte B en `develop`)

- **T6a:** redefine `private.coverage_grid` (CTE `pq` con los pedidos `pending`, mismo peso de
  medio día; `eff` sin cambios) y `private.coverage_absence_impact` (`pending` resta el pedido
  propio del empleado); `coverage_by_day` y `check_absence_coverage` ocultan `pending` sin
  `absences:view` (helper `private.coverage_hide_pending`). Crea `coverage_for_request` (aprobador
  vigente, `absences:view` o escritores; `42501` antes de leer el pedido; `P0002` solo para staff;
  no pendiente → `22023`) y `coverage_request_notice` (`volatile`, empleado de
  `private.current_employee`, rate limit `cov:notice:<uid>` 60/600 s, tipos de autoservicio sin
  archivar, rango de hasta 62 días e inicio entre hoy + `min_notice_days` del tipo y hoy + 366:
  la T9 (#102) cerró el oráculo de `belowMinimum` sobre fechas pasadas). El caso 3 no aplica: B14 ya llama a `private.coverage_blocking_blackouts` en
  `private.absence_request_validate` (pedido y edición), así que `submit_absence_request` y
  `update_absence_request` no se redefinen. Sin excepción en `00_security_lint` (el chequeo 6 ya
  acepta `current_employee`).
- **T6b:** `getRequestCoverageFn` (portal), `hrGetRequestCoverageFn` (`absences:view`) y
  `getRequestCoverageNoticeFn` (portal). El mapeo de `blackout_blocked` y `rate_limited` ya lo
  había sumado B14 en `src/server/people/errors.ts`. Inserciones: panel compacto y confirmación al
  aprobar en `portal.team.tsx` y `hr-requests-tab.tsx`; aviso genérico en
  `src/components/portal/request-dialog.tsx` (el formulario de `/portal/requests` vive ahí), con
  debounce de 600 ms por el rate limit. Si el chequeo falla, se decide igual.

Tablas `coverage_rules`, `coverage_blackouts`, `coverage_blackout_departments` y enums
`coverage_blackout_mode`, `coverage_group_kind`: como el modelo del plan, sin cambios.

Privadas (sin `grant`, sin chequeo de permisos):

- `private.coverage_off_days(p_org, p_from, p_to, p_employees uuid[] default null) returns table (employee_id, day, reason)`
- `private.coverage_grid(p_org, p_from, p_to, p_kind default 'department', p_department, p_location, p_manager, p_exclude_absence) returns table (group_id, group_name, day, planned, scheduled, holiday_off, not_started, absent, pending, available, pct, non_working, rule_id, rule_applies, breached)`
- `private.coverage_absence_impact(p_org, p_employee, p_start, p_end, p_half_day, p_type, p_exclude_absence) returns jsonb`
- `private.coverage_blocking_blackouts(p_org, p_employee, p_type, p_start, p_end) returns uuid[]`

Públicas (`authenticated`, permiso en la primera línea):

- `upsert_coverage_rule(p_org, p_department, p_rule jsonb, p_ip) returns uuid` — `absences:edit`
- `delete_coverage_rule(p_org, p_department, p_ip)` — `absences:edit`
- `upsert_coverage_blackout(p_org, p_id, p_blackout jsonb, p_ip) returns uuid` — `absences:edit`
- `delete_coverage_blackout(p_org, p_id, p_ip)` — `absences:edit`
- `coverage_by_day(p_org, p_from, p_to, p_kind, p_department, p_location) returns jsonb` — `calendar|absences:view`
- `coverage_day_detail(p_org, p_day, p_kind, p_group) returns table (...)` — `calendar|absences:view`
- `check_absence_coverage(p_org, p_employee, p_start, p_end, p_half_day, p_type, p_exclude_absence) returns jsonb` — escritores o lectores

Forma del `jsonb` de `coverage_by_day` (tupla de 11 posiciones) y de `coverage_absence_impact`:
las del plan, más `rule.enabled`. Las valida `src/lib/coverage/schemas.ts`.

## Archivos por tarea

- T1: la migración base y `b18_coverage_{rls,math}.test.sql`.
- T2: `src/lib/coverage/*`, `src/lib/coverage.functions.ts`, `src/server/coverage/*`; además
  `scripts/org-lifecycle.ts` (export de la empresa: las tres tablas nuevas).
- T3: `src/components/settings/coverage-section.tsx`, un bloque de `dashboard.settings.tsx`,
  `coverageSettings.ts` (es/en).
- T4: `src/components/coverage/coverage-{heatmap,legend,day-dialog}.tsx`,
  `dashboard.calendar.tsx`, `dashboard.absences.tsx`, `coverage.ts` (es/en).
- T5: `src/components/coverage/coverage-impact.tsx`, `absence-dialog.tsx`, `coverageCheck.ts`.
- T7: `20270105000200_coverage_holidays.sql`, `b18_coverage_holidays.test.sql`.
