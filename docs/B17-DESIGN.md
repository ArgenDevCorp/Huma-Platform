# B17 — Feriados y convenios: diseño implementado

Contrato de lo que quedó construido (`feat/b17-impl` y `feat/b17-rest`). El plan sigue en
`docs/plan/B17-feriados-convenios.md`. Esta sección dice dónde la realidad difiere del plan.

## Base de datos

- `20270104000000_holidays.sql`: catálogo global `holidays` y `holiday_regions` (24 regiones AR),
  la región de `locations`, `org_time_off_settings`, días de la empresa (`org_holidays`) y
  excepciones (`org_holiday_overrides`). Todo se escribe por RPC security definer
  (permiso, fila, escritura, auditoría).
- `20270104000100_holidays_seed_ar.sql`: la genera `bun run holidays:sql` desde `supabase/holidays/AR.json`.
- `20270104001000_labor_agreements.sql`: convenios, días de convenio, asignaciones y defaults.
  La plantilla LCT se siembra en cada org. `private.employee_days_off` usa el convenio vigente en cada fecha.
- B14 no está en develop, así que T5b no corre acá. B14 conserva `20270104002000`.

## Cambio respecto del plan: `holidays:sql --out`

El plan pedía un timestamp posterior a la última migración. Quedó así: el timestamp tiene que ser
posterior a `20270104000000`, la migración de la tabla. Así se puede regenerar la migración de la
siembra sin renombrarla. `checkOutName` lo valida.

## Paridad SQL / TS

Los casos se prueban dos veces, en pgTAP y en vitest:

- P1–P8 (días libres): `supabase/tests/b17_holidays.test.sql` y `src/lib/holidays/*.test.ts`.
- R1–R6 (reglas de vacaciones) y A1–A3 (asignaciones): `b17_labor_agreements.test.sql` y
  `src/lib/labor-agreements/*.test.ts`.

## Subrequests y paginado

`loadTimeOffContext` hace unas 11 lecturas más las páginas.

- `getVacationBalancesFn` pagina en el servidor: 50 personas por página (`BALANCES_PAGE_SIZE`),
  con filtro por área y búsqueda. La pantalla de Ausencias tiene anterior y siguiente.
- `previewAbsenceDaysFn` calcula una sola persona.

Medición local (stack privado, `vite dev`, 298 personas, no es un Worker):

| Llamada                       | Tiempo | Resultado              |
| ----------------------------- | ------ | ---------------------- |
| `getVacationBalancesFn`, p. 1 | 98 ms  | 50 filas, 298 en total |
| `getVacationBalancesFn`, p. 6 | 90 ms  | 48 filas               |
| `previewAbsenceDaysFn`        | 86 ms  | 5 días con avisos      |

**Falta medir en el Worker** con una empresa de unas 2.000 personas. Está anotado en
`PENDIENTES-USUARIO.md`.

## Dónde se monta cada cosa (T8–T10)

- Ajustes:
  - "Feriados" (`holidays-section.tsx`): se ve con `calendar` o `absences` view.
  - La provincia de cada sede va también en "Estructura".
  - "Convenios y vacaciones" (`labor-agreements-section.tsx`): se ve con `absences`, `payroll`
    o `records` view.
- Persona → Resumen: la tarjeta "Régimen de vacaciones" (`employee-regime-card.tsx`) va debajo de
  `RecordProbation`. Esta es la ficha unificada de B22.
- Ausencias:
  - El saldo se muestra por período.
  - El diálogo de carga usa la vista previa del servidor.
  - Los tipos de ausencia tienen el interruptor "cuenta como trabajado".
- Calendario: feriados como un tipo de solo lectura, con filtro por sede.
- Inicio: categoría "Feriados" en las novedades de la semana (nacionales, provinciales y días de
  la empresa; los días del gremio solo van al Calendario, porque no rigen para toda la empresa).

## Desvíos respecto del plan

- T5b (`20270104002000_b14_holidays_balance.sql`) queda para B14 parte B, que no está en develop.
- Las claves i18n de regiones van en `holidays.regions.*`, no en `settings.ts`. Las claves solo
  se agregan; no se edita ninguna existente.
- Para la categoría de Inicio se tocó `dashboard.index.tsx`.
- No se agregaron rutas: `routeTree.gen.ts` no cambió.

## Prueba de punta a punta (T11)

Relevada el 2026-12-06 en el stack privado con `seed-demo`. Se usaron dos tandas de perfiles:

- owner, solo lectura (`view` en todo salvo admin y settings) y sin módulos;
- owner, solo `calendar:view`, solo `records:edit` y solo `absences:edit`.

Las llamadas directas a server functions se hicieron con el payload real desde la sesión de cada
perfil.

### 1. Feriados

- Sedes y provincias:
  - "Buenos Aires" pasó a CABA desde la sección Feriados.
  - Se creó "Córdoba, Argentina" en Estructura y se le puso la provincia Córdoba.
- El 10/11/2026 (Visita del papa) aparece en el Calendario filtrando por Buenos Aires o Córdoba, y
  no aparece con Madrid.
- Día propio "Aniversario sede Córdoba" (15/12, no laborable) cargado solo para Córdoba.
- Con un convenio que no es Bancarios, el 7/12 cuenta 0 días con "dar libres los no laborables"
  encendido y 1 apagado.
- **Bugs encontrados y corregidos:**
  - `calendarHolidays` descartaba la segunda subdivisión con el mismo día y nombre. Ahora une las
    sedes; hay un test nuevo.
  - Crear o archivar una sede no refrescaba la lista de regiones ni los convenios. `useCatalog`
    ahora invalida esas cachés.

### 2. Convenios

- Comercio se creó desde la plantilla, con la banda "a revisar" y sus fuentes.
- Se editó y se guardó (control de versión).
- Se confirmaron los días del gremio propuestos.
- Asignación en bloque a "Ventas": los conteos pasaron a 45 y 245.
- Bancarios para una persona en Buenos Aires: del 30/11 al 11/12/2026 dan **8 días hábiles**. El
  7/12 es libre por convenio aunque la empresa tenga apagado el interruptor, y el 8/12 es feriado.
  Una persona en CDMX da 10, porque México no tiene catálogo.
- Predeterminado por área: con Comercio en "Personas", el origen en la ficha pasa de
  "organization" a "department · Personas".

### 3. Saldo

- LCT da el mismo derecho que la fórmula anterior en las 229 filas comparadas, todas las que no
  son proporcionales.
- Los casos de la decisión 17, enero de 2027, 1/6/2027, 15/5/2027 y `opening` están en
  `src/lib/absences/period-balance.test.ts`. El plan los pide en el test, no en la UI.

### 4. Permisos

| Perfil          | Qué se comprobó                                                                                                                                                    |
| --------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| Solo lectura    | Ve convenios y feriados con "Solo lectura". Crear, archivar, poner predeterminado y cambiar ajustes dan 403.                                                       |
| `calendar:view` | Ve "Feriados" y no ve "Convenios". Catálogo y feriados del calendario dan 200; convenios y crear día propio dan 403.                                               |
| `records:edit`  | Ve la tarjeta de régimen y asigna LCT desde ahí (historial actualizado). Pestañas: Resumen, Datos personales, Documentos e Historia, sin Ausencias. Saldos da 403. |
| `absences:edit` | Cambia la provincia de Córdoba desde "Feriados" (dos `location.region_set` en la auditoría).                                                                       |
| Sin módulos     | No ve las secciones. Convenios, régimen, catálogo, feriados del calendario, saldos y vista previa dan 403.                                                         |

### 5. Móvil (375 px)

- En las secciones Feriados y Convenios no desborda ningún elemento: se revisaron todos, sin tope.
- La tabla de saldos se desplaza dentro de su propio contenedor.
- El diálogo de ausencia no desborda y muestra "12 días corridos · 8 días hábiles" con el 7 y el
  8/12.
- La única entrada de error en la consola vino de una importación con `?t=` hecha por la prueba
  misma (un id de server function inexistente), no de la app.
- Se corrigió el corte de las URLs largas de las fuentes.
- Siguen dos desbordes que no son de B17: la cabecera ("Salir") y las pestañas de Ausencias.

### No verificado

- Inicio con un feriado en vivo: la semana actual no tenía. Lo cubren los tests de `home-news`.
  (Verificado en la revisión de seguridad con un día propio de la empresa en la semana.)
- Bancarios con 16 años: el seed no tiene a nadie con esa antigüedad. Lo cubre el test de
  `period-balance` (25 → 17 días hábiles).
- Owner con MFA aal2.

## Revisión de seguridad (T12, segundo revisor)

- Matriz de permisos en vivo (owner, `calendar:view`, `calendar:edit`, `records:edit`,
  `absences:edit`, sin módulos): todas las server functions sin permiso dan 403; las tres de
  "miembro" solo devuelven el catálogo global, la configuración y las sedes que deja ver la RLS.
  `ledgerStartYear` con `calendar:edit` da 403 (lo frena la RPC).
- Ids de otra empresa (persona, convenio, sede) en régimen, vista previa, asignación, días del
  gremio, archivo, edición, predeterminado, provincia y día propio: todos `not_found` o `invalid`,
  sin escrituras parciales.
- Corregido: la vista previa aceptaba cualquier año (con 9999 el ledger armaba unos 8.000
  períodos dos veces); ahora 2000–2100. Inicio mostraba los días del gremio como "Toda la
  empresa"; ahora no los lista. El selector de provincia de la sede desbordaba a 360 px.
- Queda: `absenceInput` (alta y edición) acepta cualquier año, como antes de B17. El ledger los
  ignora (lee hasta `year + 1`), así que no rompe los saldos.
