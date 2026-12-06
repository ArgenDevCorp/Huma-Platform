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
- Inicio: categoría "Feriados" en las novedades de la semana.

## Desvíos respecto del plan

- T5b (`20270104002000_b14_holidays_balance.sql`) queda para B14 parte B, que no está en develop.
- Las claves i18n de regiones van en `holidays.regions.*`, no en `settings.ts`. Las claves solo
  se agregan; no se edita ninguna existente.
- Para la categoría de Inicio se tocó `dashboard.index.tsx`.
- No se agregaron rutas: `routeTree.gen.ts` no cambió.

## Prueba de punta a punta (T11)

Relevada el 2026-12-06 en el stack privado con `seed-demo` y tres perfiles: owner, solo lectura
(`view` en todos los módulos salvo admin y settings) y sin módulos.

- **Owner:**
  - Se creó Comercio desde la plantilla, con la banda "a revisar" y las fuentes.
  - Se editó y se guardó sin cambios (control de versión).
  - Se confirmaron los días del gremio propuestos.
  - Se asignó Comercio en bloque a "Ventas": los conteos pasaron a 45 y 245.
  - La tarjeta de régimen muestra el origen "Asignado a la persona", la región "Argentina" y el
    historial.
  - El Calendario muestra el 8/12, Navidad y los no laborables.
- **Bancarios** (persona en Buenos Aires):
  - Del 30/11 al 11/12/2026 dan **8 días hábiles**. Al 7/12 lo da libre el convenio aunque la
    empresa tenga apagado "dar libres los no laborables", y el 8/12 es feriado.
  - Una persona en CDMX da 10: México no tiene catálogo.
- **Interruptor de la empresa:** con un convenio no Bancarios, el 7/12 cuenta 0 días con el
  interruptor encendido y 1 apagado.
- **Solo lectura:**
  - Ve convenios y feriados con el aviso "Solo lectura".
  - Las llamadas directas a crear, archivar, predeterminado y ajustes dan **403**.
- **Sin módulos:**
  - No ve las secciones.
  - Las llamadas directas a convenios, régimen, catálogo, feriados del calendario, saldos y
    vista previa dan **403**.
- **375 px:**
  - Las secciones nuevas no desbordan. Se corrigió el corte de las URLs de fuentes largas.
  - Siguen dos desbordes que no son de B17: la cabecera ("Salir") y las pestañas de Ausencias.
- **No verificado:**
  - Inicio con feriados: la semana actual no tenía. Lo cubren los tests de `home-news`.
  - Una persona con 16 años en Bancarios: el seed no tiene a nadie con esa antigüedad. Lo cubre
    el test de `period-balance` (25 → 17 días hábiles).
  - Owner con MFA aal2.

## Fechas provisionales

Los puentes 2026 (Res. JGM 164/2025), la visita papal (DNU 1103/2026) y todo 2027–2028 están
como `provisional`. Las fechas se calcularon por regla y no se verificaron en el Boletín Oficial.
