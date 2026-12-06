# B17 — Feriados y convenios: diseño implementado

Contrato de lo que quedó construido en esta rama (`feat/b17-impl`). El plan sigue en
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

## Subrequests

`loadTimeOffContext` hace unas 11 lecturas más las páginas. No se midió en el Worker: queda pendiente.

## Fechas provisionales

Los puentes 2026 (Res. JGM 164/2025), la visita papal (DNU 1103/2026) y todo 2027–2028 están
como `provisional`. Las fechas se calcularon por regla y no se verificaron en el Boletín Oficial.
