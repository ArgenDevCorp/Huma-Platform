# B22. Personas: contrato verificado (T0)

Relevado el 2026-12-06 sobre `develop` (`1dc8cf1`). Plan: `docs/plan/B22-unificacion-legajo-nomina.md`.
Decisiones tomadas con los valores "por defecto si no decidís" (opción A por fases, decisión 13
aceptada con migración, auditoría del CSV sí, sin rate limit, sin búsqueda sin acentos).

## 1. Bloques que ya tocaron las pantallas

Ninguno de B14 a B20 está mergeado: `dashboard.records.tsx`, `dashboard.payroll.tsx`,
`employee-edit-dialog.tsx` y `new-hire-wizard.tsx` solo tienen cambios de B13 y de los PR de QA
(#52, #53). No hay piezas nuevas que mover a pestañas; el contrato de pestañas (decisiones 26 y 27) queda como está. Tampoco existe todavía `coverage-day-dialog.tsx` (B18).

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

## 6. Prueba de punta a punta (T10) sobre `develop` con B14 a B21 mergeados

Relevado el 2026-12-06 (`e42cfd5`), stack privado + `seed-demo` en dos empresas, clave maestra
local y un hostname `*.localhost` por usuario. Llamadas directas a `listPeoplePageFn`,
`exportPeopleFn` y `getEmployeeOverviewFn` con el payload real (GET) desde la sesión de cada perfil.

| Perfil                        | Menú "Personas" | Pestañas de la ficha                                                                             | Cabecera                                                                   | 3 server functions |
| ----------------------------- | --------------- | ------------------------------------------------------------------------------------------------ | -------------------------------------------------------------------------- | ------------------ |
| Owner                         | sí              | Resumen, Datos personales, Documentos, Ausencias, Onboarding, Historia, Sueldo                   | Editar, Descargar ficha, Dar de baja; "Invitar al portal" (B14) en Resumen | 200                |
| Preset Solo lectura           | sí              | Resumen, Datos personales, Documentos, Ausencias, Onboarding, Historia (sin "Mostrar" sensibles) | Descargar ficha                                                            | 200                |
| Preset Líder (`payroll:view`) | sí              | Resumen, Historia                                                                                | —                                                                          | 200                |
| `records:view` solo           | sí              | Resumen, Datos personales, Documentos, Historia                                                  | Descargar ficha                                                            | 200                |
| `payroll:edit` solo           | sí              | Resumen, Historia, Sueldo                                                                        | Editar, Dar de baja                                                        | 200                |
| `absences:view` solo          | no              | "No tenés acceso a Personas"                                                                     | —                                                                          | 403, 403, 403      |
| Usuario de dos empresas       | sí              | con A activa, la ficha de B da "No encontramos a esa persona" y viceversa                        | —                                                                          | —                  |

- Auditoría: abrir la ficha no escribe `employee_sensitive.viewed`; "Mostrar datos sensibles" escribe
  uno; volver a la ventana no escribe otro. El CSV escribe `people.exported` con
  `{rows, sort, view, search: false, filters: []}`, sin datos personales. Guardar el diálogo de
  edición con los sensibles a la vista escribe dos `viewed` (refetch del diálogo y de la revelación,
  cada uno con su descifrado real): coherente con la decisión 14 (un registro por descifrado).
- Redirecciones: `/dashboard/payroll` → lista; `/dashboard/records?person=LG-0001` → ficha.
- 375 px: lista y ficha sin desborde horizontal, acciones de cabecera en el menú "⋯". Inglés: lista
  y ficha traducidas (incluidas las pestañas de B19).
- No verificado: owner con MFA aal2, preset RRHH y miembro sin ningún módulo de personas (mismo
  guard que `absences:view` solo), links del organigrama y del toast del alta (cubiertos en el PR 2).

## 7. Costuras con otros bloques (estado al cierre)

| Pieza                                     | Estado                                                                                                                                                                  |
| ----------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| B14 tarjeta de portal / invitación masiva | Montadas (Resumen y lista).                                                                                                                                             |
| B18 "Abrir legajo"                        | Apunta a `/dashboard/people/$employeeId`.                                                                                                                               |
| B19 `history` y `compensation`            | Montadas en `tabs.ts`.                                                                                                                                                  |
| B15 pestaña `payslips`                    | Pendiente: el panel (T10 de B15) y `listEmployeePayslipsFn` no existen todavía. La entrada en `tabs.ts` (visible con `payslips:view`) se suma junto con ese componente. |
| B16 "Generar documento"                   | Pendiente: B16 parte 1 no trae el diálogo; va en `person-actions.tsx` cuando exista.                                                                                    |
| B17 tarjeta de régimen                    | Pendiente: B17 parte 1 no trae `employee-regime-card.tsx`; va en `summary-tab.tsx` (T9 de B17).                                                                         |
| B20 buddy y pulsos en `onboarding-tab`    | Pendiente de B20 parte 2 (la parte 1 es base de datos).                                                                                                                 |

## 8. Revisión de seguridad (T11)

Hecha el 2026-12-06 sobre `develop` + este PR, con stack privado, `seed-demo` en dos empresas y
llamadas directas a las server functions desde la sesión de cada perfil (owner, `records:view`
solo, Líder con `payroll:view` + `absences:view`, usuario de dos empresas).

- Matriz en el servidor: con `records:view` solo, `listPeoplePageFn` y `exportPeopleFn` dan 403
  con filtro `reason` u orden `exitType`/`rehireable`; las filas, la ficha, `listRosterFn`, el HTML
  SSR de `/dashboard` y `getEmployeeDetailFn` no traen tipo ni motivo de baja ni `events`. El Líder
  recibe `personal = null` en la ficha y en el detalle, y `?tab=personal` cae en Resumen. La
  Historia (B19) no muestra el tipo de baja sin `exitDetails`.
- Base: `exit_details_select` solo en `20261205000000` y `20270109000000` (regla de migraciones
  cumplida); `search_text` de `employee_roster` no incluye datos de baja (sin inferencia por la
  búsqueda). B22 no crea tablas, RPCs ni tokens públicos.
- Multiempresa: con la empresa A activa, la ficha de una persona de B responde "No encontramos a
  esa persona" (igual que un id inexistente).
- Auditoría: `people.exported` con `{rows, sort, view, search, filters}` (solo nombres de filtros).
- Arreglos de la revisión:
  - `migrateMenuOrder` descarta entradas sin `id` de texto: un `huma-menu-order` manipulado
    (`[null, ...]`) tiraba una excepción en el efecto de `dashboard-shell.tsx` y rompía el panel.
  - La ficha monta `PersonProfile` con `key={employeeId}`: el estado local (sensibles revelados)
    nunca pasa a otra persona si la ruta cambia de parámetro sin desmontarse, y así no se descifra
    ni audita a otra persona sin pedirlo (decisión 14).
- Riesgos que siguen (decisiones 12 y 13, sin cambios): `employee_personal` legible por API con
  `payroll`/`onboarding`/`offboarding` view; el `exitType` del evento `offboarding_started` legible
  por API con `records:view`; `birth_date` y `gender` para cualquier módulo de personas; el CSV sin
  rate limit (auditado). El diálogo de edición guarda el detalle descifrado en la caché de React
  Query hasta `gcTime` (5 min) después de cerrarse (anterior a B22, se borra al cambiar de usuario).

### 8.1 Arreglos de la segunda revisión de seguridad (2026-12-08)

- Borradores del alta: la lista Personas descifraba DNI, CUIL y contactos de emergencia de todos
  los borradores al montar (y en cada refetch o invalidación), sin auditar, para mostrar solo
  nombres. Ahora `listDrafts` devuelve solo `firstName`, `lastName` y `role` y no toca claves;
  "Continuar" llama a `getDraftFn` (POST, sin caché), que abre un solo borrador y, si devuelve
  sensibles, escribe `employee_draft.viewed` con los nombres de campo.
- Auditoría que falla cerrado: `employee_sensitive.viewed`, `people.exported` y
  `employee_draft.viewed` usan `writeAuditOrFail`; si el insert falla, la respuesta es `failed`
  y los datos no salen.
- `fetchAllPages` devolvía `failed` con exactamente `cap` filas (10.000 en el CSV); ahora pide como
  mucho una fila más allá del tope y solo falla si existe.
- Aceptado y documentado (sin cambio de código): `people.exported` es una señal de intención del
  botón CSV, no un control contra la extracción. `listRosterFn` (cualquier miembro, usado por el
  loader de `/dashboard` y los KPIs) y `listPeoplePageFn` (hasta 100 filas por página) devuelven las
  mismas filas redactadas sin registro. Convertirlo en control exige sacar la lista Personas de
  `usePayrollModel` y achicar el roster global (fuera del alcance de este arreglo).
