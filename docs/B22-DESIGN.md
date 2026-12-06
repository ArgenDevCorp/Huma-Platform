# B22. Personas: contrato verificado (T0)

Relevado el 2026-12-06 sobre `develop` (`1dc8cf1`). Plan: `docs/plan/B22-unificacion-legajo-nomina.md`.
Decisiones tomadas con los valores "por defecto si no decidís" (opción A por fases, decisión 13
aceptada con migración, auditoría del CSV sí, sin rate limit, sin búsqueda sin acentos).

## 1. Bloques que ya tocaron las pantallas

Ninguno de B14 a B20 está mergeado: `dashboard.records.tsx`, `dashboard.payroll.tsx`,
`employee-edit-dialog.tsx` y `new-hire-wizard.tsx` solo tienen cambios de B13 y de los PR de QA
(#52, #53). No hay piezas nuevas que mover a pestañas; el contrato de pestañas (decisiones 26 y
27) queda como está. Tampoco existe todavía `coverage-day-dialog.tsx` (B18).

## 2. Redirecciones con SSR

- `@tanstack/router-core` instalado: **1.171.34**. `redirect()` usa `opts.statusCode || opts.code
  || 307` (`src/redirect.ts`, línea 111): temporal por defecto, como pide la decisión 21.
- Los stubs redirigen en `beforeLoad` (sin pantalla). `?person=` se lee de `search` validado; el
  valor nunca arma una ruta (`resolveLegacyPerson`). Con `replace: true` el "atrás" no vuelve a la
  ruta vieja. Verificado en T10 con `curl -i` (307) y en el navegador.

## 3. Firmas finales (diferencias con el plan)

- `peopleVisibility` vive en `src/lib/people/visibility.ts` (pura, la usan la pantalla y el
  servidor); `src/server/people/visibility.ts` la reexporta y suma `redactRosterRow` y
  `assertPeopleQueryAllowed`. El plan la ponía solo en el servidor; la lista necesita la misma
  matriz para `peopleColumns`.
- `src/lib/people/schemas.ts`: `PEOPLE_VIEWS`, `PeopleView`, `exportPeopleInput`
  (`ExportPeopleInput`, `PeopleQuery`) y `peoplePageInput` (`PeoplePageInput`, `pageSize` por
  defecto 25). `filters.joinedYear` es rango sobre `hire_date`.
- Servicio: `listPeoplePage`, `exportPeople` (escribe `people.exported` con metadata `view`,
  `rows`, `search` (booleano), `sort` y los **nombres** de los filtros usados, nunca sus valores),
  `getEmployeeOverview`. `getEmployeeDetail` no consulta `employee_personal` sin `records:view`
  (no solo lo anula) y ya no lee eventos; `toEvent` se borró de `roster.ts` (el tipo
  `LifecycleEvent` queda para B19).
- Server functions GET con guard `["payroll","records"]` en `view`: `listPeoplePageFn`,
  `exportPeopleFn`, `getEmployeeOverviewFn`.
- Claves: `peopleKeys.peoplePage`, `employeeOverview`, `employeeSensitive`, todas bajo
  `["people", orgId]`. Hooks: `usePeoplePage`, `useEmployeeOverview`,
  `useEmployeeSensitiveReveal` (clave propia, `staleTime: Infinity`, `gcTime: 0`, sin refetch
  automático, `removeQueries` al desmontar). `useEmployeeDetail` con
  `refetchOnWindowFocus: false`.
- `audit_log.action` es texto libre: `people.exported` no necesita migración.

## 4. Lectores de datos de baja

- `exit_details` en migraciones: la vista `employee_roster` (`security_invoker`) y
  `public.analytics_people` (`security invoker`, exige `analytics:view`, que sigue en la política
  nueva). Las RPC `security definer` no cambian.
- En `src/`: `exitType`/`exitReason`/`rehireEligible`/`exitStatus` los leen la Nómina (columnas
  de bajas, solo con `payroll:view`), `model.ts`/`mapping.ts` y la analítica (servidor, con
  `analytics:view`). Nadie más depende de ellos en el roster: la redacción de `listRoster` no
  rompe ninguna pantalla.
- `detail.events`: solo lo usaba el fixture de `edit-form.test.ts` (actualizado).
- `exitType` dentro de `changes` de `employment_lifecycle_events`: solo `offboarding_started`
  (riesgo residual de la decisión 13, afirmado en `b22_people_visibility.test.sql`).

## 5. Archivos por PR

- **PR 1 (T1 a T4)**: `src/components/person/{record-fields,record-documents,upload-wizard,lifecycle-action-dialog}.tsx`,
  `src/lib/person/{file-format,record-sheet}.ts`, `src/lib/people/{display,lifecycle-actions,visibility}.ts`
  (+ tests), `src/server/people/{visibility,service,roster}.ts` (+ tests), `src/lib/people/{schemas,types,queries,hooks}.ts`,
  `src/lib/people.functions.ts`, `src/components/employee-edit-dialog.tsx`, las dos rutas viejas,
  la migración `20270109000000_people_visibility.sql` y `supabase/tests/database/b22_people_visibility.test.sql`.
- **PR 2 (T5 a T9)**: rutas `dashboard.people.index.tsx` y `dashboard.people.$employeeId.tsx`,
  `routeTree.gen.ts`, `src/lib/person/tabs.ts`, `src/components/person/**`, `src/components/people-list/**`,
  `src/lib/people/{list-columns,list-search,legacy-redirect}.ts`, `src/lib/menu-order.ts`,
  stubs de las rutas viejas, menú, ajustes, organigrama, alta, Humi, noticias, administración,
  locales y documentación.
