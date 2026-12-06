# B17. Feriados y convenios colectivos: días no laborables por sede y vacaciones por convenio

**Objetivo:** que el saldo de vacaciones de B13 deje de ser "orientativo". Son dos piezas:

- **(A) Feriados y días no laborables**, nacionales y provinciales, por empresa y por sede.
  - Argentina primero; el modelo sirve para LatAm.
  - La empresa puede cargar días propios.
  - Se ven en el Calendario y en Inicio, y se descuentan al contar días hábiles.
- **(B) Convenios colectivos y políticas de vacaciones configurables:**
  - escala por antigüedad en días corridos o hábiles;
  - reglas de inicio, aviso, período de otorgamiento y fraccionamiento;
  - arrastre y vencimiento.

  Se asignan por persona, área o sede. El **saldo por período vacacional**, calculado en el servidor, reemplaza la regla fija 14/21/28/35 de B13.

**Depende de:** B13 parte D (hecha: tipos de ausencia, ausencias y saldo), B9 (sedes y áreas) y
B11 T1 a T3 (stack privado y lint de seguridad de la base). No necesita mails (B4) ni cron.

**Rama:** `feat/b17-holidays`. Es una sola rama. Si el coordinador quiere los feriados antes que
los convenios, T1, T3 y T4 (motor, tablas y datos) pueden ir solos en un PR previo. Las
pantallas (T8 y T10) no: van después de T6, que necesita los convenios (T2 y T5).

**Migraciones:** prefijo asignado `20270104000000` a `20270104099999`. T3, T4 y T5 usan
`…000000`, `…000100` y `…001000`. `20270104002000` es de la T5b (condicional, ver
"Dependencias"), y desde `20270104003000` queda reservado para correcciones del bloque.

Como B13, el bloque arranca con una tarea de **contrato** (T0), que fija nombres y firmas
exactas contra el código del momento. Las decisiones y el modelo de datos de abajo son los que la
T0 tiene que respetar: si cambia algo, deja escrito el motivo.

## Qué absorbe y qué corrige de otros planes

**B8 parte A: B17 reemplaza entera su decisión 3 (feriados) y su tarea "cron de feriados".**

- B8 elegía Nager como fuente. La consulta real del 2026-12-05 a
  `https://nagerholidays.com/api/v4/Holidays/AR/2027` devuelve 16 fechas y le falta casi todo lo
  que importa:
  - no trae puentes turísticos ni el Jueves Santo;
  - deja los trasladables en su fecha original (el 17/6/2027 es jueves y no lo mueve);
  - trae `subdivisionCodes: null` en todas las fechas;
  - en 2026 no aparece el feriado del 9/11 (DNU 1103/2026).

  Para Argentina, Nager no sirve como fuente única.

- B8 parte A se queda con el feed ICS y con la corrección de bugs del calendario.
- El "calendario en la base" ya existe y se llama `company_events` (B8 dice `calendar_events`).
- Cuando se haga el ICS, tiene que sumar los feriados usando el servicio de B17 (T6).

**B13 pasa a B17 cuatro cosas:**

- el "Fuera de alcance" de cálculo de vacaciones por convenio colectivo;
- el supuesto sobre feriados de la decisión 23;
- la nota de T3: "si B8 ya los tiene en la base, usarlos";
- el pendiente "Feriados: decidir si se agrega una tabla" (`PENDIENTES-USUARIO.md`, B13 D).

**Correcciones a supuestos del pedido** (fuentes al final):

- **El aviso previo de vacaciones es de 30 días, no de 45.**
  - La Ley 27.802 (art. 41, BO 06/03/2026) reemplazó el art. 154 de la LCT.
  - El período del 1/10 al 30/4 sigue, pero ahora las partes pueden acordar otro.
  - Las vacaciones se pueden fraccionar en tramos de 7 días como mínimo.
  - Los convenios pueden fijar otro sistema de aviso.
  - Las notas dicen que se levantó la cautelar que suspendía parte de la ley: **verificar**.
- **Los feriados no se descuentan en todos los conteos.**
  - En días corridos (LCT), un feriado que cae dentro de las vacaciones es un día de vacaciones
    más.
  - Para el requisito del art. 151 (haber trabajado la mitad de los días hábiles del año), la
    ley dice que "se computarán como hábiles los días feriados en que el trabajador debiera
    normalmente prestar servicios". El cálculo actual (lunes a viernes, sin restar feriados) es
    correcto y se queda así.
  - Los feriados solo restan al contar **días hábiles**: convenios en hábiles y el conteo
    informativo del diálogo de ausencias.
  - Hay que corregir dos textos que dicen "lunes a viernes sin feriados": el de la pantalla
    (clave `absences.balances.assumptions`) y el de `docs/DATA.md`. El de la pantalla se
    corrige con una **clave i18n nueva**, porque las claves no se editan.
- **ArgentinaDatos:**
  - `fuentes-externas.md` dice que cubre solo hasta 2026; hoy ya responde 2027.
  - Pero en 2027 deja los trasladables sin mover y no trae puentes, así que esos datos son
    provisorios.
  - El coordinador actualiza esa fila en T13.

## Estado actual (relevado el 2026-12-05 sobre `develop`)

**Ausencias (B13 D, ya mergeado en #48, #54 y #58)**

- Tablas en `20261221100100_absences.sql`: `absence_types`, `absences` (exclusión por
  `daterange`, anulación con `cancelled_at`) y `absence_balance_adjustments` (`year`, `days` con
  signo, `reason`).
- RPCs:
  - `upsert_absence_type`: rechaza claves desconocidas, así que sumar una columna obliga a
    reemplazarla.
  - `create_absence`, `update_absence`, `cancel_absence`, `attach_absence_proof`.
  - `add_absence_balance_adjustment(p_org, p_employee, p_year, p_days, p_reason, p_ip)`, con
    `absences:edit` o `payroll:edit`.
  - `absences_in_range`: lectura de visibilidad mínima.
- El placeholder del ajuste dice "Ej.: saldo pendiente del año anterior": **RR.HH. ya carga los
  arrastres a mano como ajuste**.
- RLS: `absence_types`, `absences` y `absence_balance_adjustments` se leen solo con
  `absences:view`. Por eso la UI exige `absences:view` también para cargar
  (`useAbsenceAccess`: `canWrite = canView && …`, "Writers need absences:view to list types") y
  `RecordAbsences` devuelve `null` sin `absences:view`. Quien tiene `records:edit` sin
  `absences:view` puede llamar a las RPCs, pero **no ve el diálogo de carga ni la pestaña**.

**Saldo** (`src/lib/absences/vacation-balance.ts`, puro, con `vacation-balance.test.ts`)

- `tierDays` tiene fijos 14/21/28/35 días corridos.
- Con 5, 10 o 20 años justos aplica el tramo superior. Es una decisión de producto ya tomada,
  anotada en `PENDIENTES-USUARIO.md`.
- El art. 151 se calcula con `weekdaysBetween` (lunes a viernes) desde el ingreso o el 1/1 hasta
  el 31/12 o la baja, sin restar ausencias. Si da menos de la mitad, corresponde
  `floor(trabajados / 20)`.
- Cada ausencia descuenta del **año calendario en que empieza** (`startOn >= yearStart`).
- Medio día = 0,5. El arrastre solo existe como ajuste manual.
- `absenceDays` (corridos con medio día) también lo usa `dayCount` de `shared.tsx`, que muestra
  los días en `absence-list.tsx`: no se puede borrar.

**Dónde se usa el saldo**

- `getVacationBalances` (`src/server/absences/service.ts`) lee roster, tipos, ausencias y ajustes
  con el token del usuario.
- `getVacationBalancesFn` (`src/lib/absences.functions.ts`) pide `absences:view`.
- Pantallas:
  - `src/components/absences/balances.tsx`: tabla y diálogo de ajuste.
  - `absence-dialog.tsx`: calcula el saldo **en el navegador** con `checkAgainstBalance`.
  - `shared.tsx`: muestra días corridos con `absenceDays`.
  - `record-absences.tsx`: pestaña del legajo, montada en `dashboard.records.tsx` debajo de
    `RecordProbation`.
  - `src/routes/dashboard.absences.tsx`: precarga los saldos del año en SSR y filtra
    `balances.data.balances` por área y nombre; si cambia la forma de la respuesta, cambia esta
    ruta.

**Feriados**

- No hay nada en la base ni en el código. "Feriado" solo aparece como palabra clave en
  `src/lib/humi.ts` y en el texto de supuestos.

**Sedes y áreas (B9, `20261210000000_admin_settings.sql`)**

- `locations` (B2, `20261205000000_people.sql`) tiene `country` en texto libre (1 a 100
  caracteres) y `city`; B9 le suma `archived_at` y el índice único
  `(organization_id, lower(country), lower(city))`. Se escribe con `upsert_location`
  (`payroll:edit`) **y además se crea sola**: `create_employee` y `update_employee` llaman a
  `private.resolve_location(org, country, city)`, que inserta la sede si no existe. Cualquier
  backfill hecho en la migración no cubre las sedes que nazcan después.
- La pantalla es `src/components/settings/structure-section.tsx`, con inputs de texto libre. En
  `dashboard.settings.tsx` se ve solo con `payroll`, `records`, `onboarding` u `offboarding` en
  `view` (`CATALOG_VIEW`) y se edita solo con `payroll:edit` (`editsCatalog`): alguien con solo
  `absences:edit` hoy no la ve.
- El asistente de ingreso (`src/components/new-hire-wizard.tsx`) usa nombres en español
  ("Argentina", "México", "Perú", "España", "Brasil", …, con tilde).
- **No hay provincia ni código ISO.** Sí existen `organizations.country_code` (ISO alfa-2,
  opcional) y `organizations.timezone`.
- `employees.location_id` es opcional y `employees.modality` distingue a quien trabaja remoto.
- `RosterRow` (`src/lib/people/types.ts`) trae `locationId`, `departmentId`, `country` y `city`.

**Calendario e Inicio**

- Eventos en `company_events` (`20261220000000_company_events.sql`).
- `src/server/calendar/service.ts`: eventos y `getHomeNews`.
- `src/lib/calendar.functions.ts`.
- `src/routes/dashboard.calendar.tsx` (1.205 líneas): `TYPE_META` y la fuente de ausencias de
  B13 vía `useCalendarAbsences`. `EDITABLE_TYPES` se arma con todas las claves de `TYPE_META`
  menos `absence`: una clave nueva queda editable si no se la excluye.
- Inicio: `src/lib/home-news.ts` (categorías y módulos que las habilitan en
  `NEWS_CATEGORY_MODULES`) y `src/lib/weekly-news.ts` (`NewsCategory`); `getHomeNews` en
  `src/server/calendar/service.ts` lee roster y eventos.

**Cron:** `src/server/cron/jobs.ts`. Ningún job consulta APIs externas de datos. **B17 no agrega
jobs.**

**Permisos y lint de seguridad**

- `app_module` ya incluye `absences` y `calendar`.
- Helpers en `private`: `can_access`, `require_access(org, modules[], level)`, `is_member`,
  `write_audit`, `lock_employee`, `org_today`, `is_uuid`, `set_updated_at`.
- `supabase/tests/database/00_security_lint.test.sql` exige:
  - RLS forzado en toda tabla pública;
  - ninguna política de escritura;
  - `search_path` vacío;
  - chequeo de permiso en toda función con `p_org`, más una sonda dinámica entre empresas. La
    sonda (check 7) llama a cada RPC con `p_org` de otra empresa y **todos los demás argumentos
    en `null`**, y exige `42501`: toda RPC nueva verifica el permiso **antes** de validar el
    payload (si no, da `22023` y el test falla; agregarla a `sec_probe_cases` es una excepción
    nueva).
- Ya hay tablas globales sin `organization_id`: `email_suppressions` y `public_leads`. Pero
  **no tienen ninguna política** (solo las leen RPCs y el service role): `holidays` y
  `holiday_regions` serían las primeras tablas globales legibles por `authenticated`.
- La revocación de privilegios por defecto de `20261204000100_auth_tenancy.sql` cubre solo el
  schema `public`. En `private`, Postgres da `EXECUTE` a `PUBLIC` en toda función nueva: hay que
  revocarlo a mano, como hace B13:
  `revoke all on function private.x(...) from public, anon, authenticated, service_role`.
- Los errores de negocio se mapean en tres lugares: `PEOPLE_ERROR_STATUS`
  (`src/lib/people/types.ts`), `mapDbError` (`src/server/people/errors.ts`, con
  `errors.test.ts`) y `src/locales/{es,en}/people.ts` (`errors.*`).

**Exportación y baja de empresas (B10)**

- `scripts/org-lifecycle.ts` tiene `EXPORT_TABLES` y `EXCLUDED_TABLES`, y
  `scripts/org-lifecycle.test.ts` falla si alguna `create table public.*` de las migraciones no
  está en una de las dos listas. Cada tabla nueva de B17 tiene que entrar ahí en la misma tarea
  que la crea.
- `private.org_row_counts` descubre solas las tablas con `organization_id`: no hay que tocarla.

**Límites de Workers (de los documentos del repo; verificar)**

- HUMA sigue en **Workers Free**: 10 ms de CPU y 50 subrequests por invocación según
  `docs/B4-DESIGN.md` y `B15-recibos-firma-masiva.md`. Pasar a Workers Paid (USD 5/mes,
  verificar) sigue pendiente (`PENDIENTES-USUARIO.md`, #7).
- Cada consulta de supabase-js desde el Worker es un subrequest, y `fetchAllPages` pagina de a
  1.000 filas (`src/server/people/roster.ts`, tope 20.000).
- El saldo de hoy (`getVacationBalances`) hace 4 lecturas y un cálculo O(1) por persona. El de B17
  suma unas 12 lecturas más sus páginas, y un recorrido día por día: hay que medirlo (T7).

**B14 (plan, todavía sin mergear)**

- `private.add_business_days(p_org uuid, p_from date, p_n int)` ya recibe la empresa desde B14
  (decisión de coordinación): B17 no cambia la firma, solo hace que consulte
  `private.org_days_off`.
- B14 redefine `upsert_absence_type` (claves `selfService` y `minNoticeDays`) y
  `private.seed_absence_types` en sus migraciones `20270101…`.

**i18n, scripts y CI**

- Los namespaces se descubren solos (`src/locales/index.ts`) y las claves solo se agregan.
- Los scripts son `bun scripts/*.ts`, y `scripts/*.test.ts` corre en vitest.
- Workflows: `.github/workflows/ci.yml` y `deploy.yml`.

## Decisiones (vinculantes para el contrato)

### A. Feriados

**1. Catálogo global curado, no una API en tiempo real.**

- Tabla `public.holidays` sin `organization_id`. Es una excepción a la regla del brief,
  justificada:
  - es dato de referencia público, igual para todas las empresas, sin datos personales;
  - la lee cualquier usuario `authenticated` (no `anon`) con una política
    `select ... using (true)`. Es la primera tabla global legible por usuarios:
    `email_suppressions` y `public_leads` también son globales, pero no tienen política (ver
    "Estado actual");
  - **nadie la escribe desde la app**: solo las migraciones.
- La fuente de verdad está versionada en el repo, en `supabase/holidays/<PAÍS>.json`, y un script
  genera la migración.
- El Worker nunca consulta APIs de feriados en tiempo de ejecución: no hay dependencia externa
  ni prueba de concepto de cron.
- El lint de seguridad no necesita excepciones: la tabla tiene RLS forzado y solo una política
  de `select`, y no hay RPCs con `p_org` que la escriban.

**2. Cada fecha del catálogo tiene estado: `provisional` o `confirmed`.**

- Los decretos llegan tarde o a mitad de año:
  - los puentes 2026 salieron el 26/12/2025 (Res. 164/2025);
  - el feriado del 9/11/2026 salió el 28/09/2026 (DNU 1103/2026).
- Para que el año siguiente nunca quede vacío, un generador por reglas lo carga como
  `provisional`. Las reglas salen de la Ley 27.399:
  - feriados fijos;
  - Carnaval, Jueves Santo y Viernes Santo calculados desde la Pascua;
  - trasladables movidos según el art. 6 (martes y miércoles pasan al lunes anterior; jueves y
    viernes, al lunes siguiente).
- Cuando sale el decreto, la fecha pasa a `confirmed` y se suman los puentes o los feriados
  extraordinarios.
- La pantalla marca "provisorio".
- **Horizonte:** la ventana del período 2027 llega al 30/4/2028, así que la semilla trae también
  2028 por reglas (`provisional`). Si un rango cae en un año sin catálogo para ese país (o la sede
  es de un país sin datos, como cualquiera que no sea AR en v1), la vista previa y los saldos
  avisan `holidays_missing` en lugar de contar cero feriados en silencio.
  - El aviso sale solo cuando los feriados cambian el número: unidad en días hábiles, o los días
    hábiles de la vista previa. En días corridos no se avisa, y el art. 152 no resta feriados
    (decisión 16). Un período anterior a 2026 en días hábiles (si `ledger_start_year` se movió
    hacia atrás, decisión 18) avisa siempre: es esperado y la pantalla lo dice.
  - Para que el horizonte no se agote, `holidays:check` también sale con diferencias (código 2)
    si al JSON de AR le falta el año siguiente al actual.
  - Las funciones SQL de la decisión 24 no avisan: un año sin catálogo da cero feriados. Se acepta
    porque la semilla llega a 2028 y el chequeo de arriba pide el año siguiente con tiempo.

**3. Cómo se actualiza el catálogo**

- **Aviso automático:** un workflow de GitHub (`holidays-watch.yml`) corre
  `scripts/holidays-check.ts`. Corre semanal de septiembre a marzo, y también a demanda.
  - Compara el JSON de AR solo con ArgentinaDatos. Nager queda para otros países: para AR daría
    diferencias todas las semanas (no trae puentes ni Jueves Santo y no mueve trasladables).
  - **Diferencias conocidas:** no cuentan como diferencia (a) una fecha del JSON con
    `checkIgnore` (por ejemplo, Jueves Santo y los feriados de subdivisión, que ArgentinaDatos no
    trae), con su motivo, y (b) un trasladable provisorio movido por regla cuyo `originalDate`
    coincide con la fecha que trae la fuente. Sin esto el issue quedaría abierto para siempre.
  - Si hay diferencias, abre o actualiza un issue con la etiqueta `holidays` y la tabla de
    diferencias.
  - No escribe nada.
- **Corrección:** una persona (o un agente con esfuerzo bajo):
  1. verifica en el Boletín Oficial;
  2. edita el JSON;
  3. genera **una migración nueva** con `bun run holidays:sql` (nunca se edita una migración ya
     aplicada). Después de B17, el nombre es `<AAAAMMDDhhmmss>_holidays_<país>_<años>.sql`, con
     el mayor entre la fecha UTC del momento y la última migración del repo más un segundo. Las
     migraciones del repo van adelantadas al calendario (hoy ya hay `20261222…` y B17 crea
     `holidays` en `20270104…`): con la fecha del momento a secas, una corrección generada antes
     del 4/1/2027 quedaría ordenada antes que la tabla y `db reset` fallaría en CI, mientras
     staging (`db push --include-all`) la aplicaría igual;
  4. abre el PR.

  Al mergear, staging aplica la migración; producción la aplica con el deploy manual.

- **Mientras tanto:** cada empresa puede cargar el día como propio (decisión 7). Cuando el
  catálogo lo trae, la pantalla le avisa que puede borrarlo.

**4. Cada fecha tiene un alcance y un tipo.**

- **Alcance:**
  - nacional;
  - subdivisión (provincia o CABA), con código ISO 3166-2, por ejemplo `AR-X`;
  - empresa;
  - convenio.
- **Tipo:**
  - `holiday` (feriado): descanso obligatorio (LCT art. 166);
  - `non_working` (día no laborable): el trabajo es optativo para el empleador privado, salvo
    en bancos, seguros y actividades afines (art. 167).
- **Categoría** (informativa): `fixed`, `movable`, `tourist`, `religious`, `provincial`,
  `extraordinary`.

**5. Días no laborables**

- La empresa elige si los da libres por defecto (`observe_non_working`; **sí por defecto**).
- Puede marcar excepciones fecha por fecha (`org_holiday_overrides`). Las excepciones solo
  valen para `non_working`: un feriado no se puede "desactivar".
- Un convenio puede forzar que se den libres (`non_working_days_off = true`, por ejemplo en
  bancarios, por el art. 167).
- Los días no laborables religiosos (Ley 27.399, arts. 2 y 3) dependen de la persona: quedan
  **fuera de v1**. La categoría queda en el enum.

**6. Jurisdicción por sede**

- `locations` suma dos columnas: `country_code` (ISO alfa-2) y `subdivision_code` (FK a
  `holiday_regions`).
- Backfill desde el texto libre:
  - `Argentina` → `AR`, `Chile` → `CL`, `México` → `MX`, y así con el resto (función
    `private.country_alias(text)` en la migración). Compara con `lower(trim(...))` y lista las
    variantes con y sin tilde ("méxico" y "mexico", "perú" y "peru", "españa" y "espana",
    "brasil" y "brazil"), porque `unaccent` no está instalada. Cubre todos los países de
    `new-hire-wizard.tsx` menos "Otro";
  - `CABA`, `Capital Federal` o `Ciudad Autónoma de Buenos Aires` en `city` → `AR-C`;
  - el resto queda nulo y la pantalla pide completarlo.
  - "Buenos Aires" solo no se adivina: puede ser CABA o la provincia.
- **Sedes nuevas:** como `private.resolve_location` crea sedes al dar de alta o editar personas,
  un trigger `before insert or update of country, city on locations` aplica el mismo alias
  cuando `country_code` es nulo o cambió el país en texto. Si el país cambia, borra
  `subdivision_code`. Lo que el alias no reconoce queda como estaba.
- Si la persona no tiene sede, o la sede no tiene código, se usan el país y la provincia por
  defecto de la empresa (`org_time_off_settings`). Si tampoco hay, se usa `AR` sin provincia
  (solo feriados nacionales).
- **Remotos:** quien trabaja remoto sin sede usa la provincia por defecto de la empresa. Si vive
  en otra provincia y RR.HH. quiere sus feriados provinciales, le asigna una sede (por ejemplo,
  "Remoto, Córdoba") o carga el día como propio. No se usa el domicilio de la persona.
- Se edita con una RPC nueva, `set_location_region`. No se toca `upsert_location`.

**7. Días propios de la empresa** (`org_holidays`)

- Fecha, nombre, tipo y, opcionalmente, una sede (feriado local o municipal, o el día de la
  empresa).
- Hasta 300 por año.
- Un día propio **siempre es libre** para quienes alcanza (toda la empresa o esa sede): la
  empresa lo cargó a propósito. `observe_non_working` y las excepciones solo afectan a los no
  laborables del catálogo. En los días propios, `kind` es informativo (la etiqueta "feriado" o
  "no laborable"). Lo mismo vale para los días del gremio con quienes tienen ese convenio.

**8. Feriados provinciales en el catálogo**

- En v1 entran:
  - los de subdivisión que fijen normas nacionales; por ejemplo, el DNU 1103/2026 fijó el
    10/11/2026 en Córdoba y CABA y el 11/11/2026 en la provincia de Buenos Aires;
  - los provinciales de las provincias de los pilotos, **solo con fuente oficial** encontrada en
    T4.
- Ninguna fuente abierta de las revisadas trae feriados provinciales de Argentina: Nager deja
  `subdivisionCodes` nulo y date-holidays tiene las provincias comentadas.
- Lo que falte lo carga la empresa por sede (decisión 7).

**9. Dónde se ven y dónde cuentan**

- Se ven en:
  - el Calendario: fuente nueva de solo lectura, con filtro "Feriados" y por sede, con
    `calendar:view`;
  - Inicio, en la semana, con `home:view`;
  - Ajustes: catálogo por año y por sede;
  - el diálogo de ausencias: lista de feriados del rango.
- Cuentan al calcular días hábiles.
- **No** cambian el requisito del art. 151 ni los días corridos (ver "Correcciones").

**10. LatAm, más adelante**

- El modelo ya es por país y subdivisión. v1 carga solo `AR`.
- Para sumar otro país hace falta:
  - un JSON nuevo, importado de Nager como `provisional` y revisado;
  - las regiones en `holiday_regions`;
  - plantillas de convenio.
- Los regímenes de vacaciones cambian mucho entre países (ver "Fuera de alcance").

### B. Convenios y saldo de vacaciones

**11. Una sola entidad: "convenio o política"** (`labor_agreements`), por empresa.

- Tiene un `kind`:
  - `law`: LCT, régimen general y personal fuera de convenio;
  - `cct`: convenio colectivo;
  - `company`: política propia, por ejemplo "15 días hábiles para todos".
- Se crea desde una **plantilla** del código (`src/lib/labor-agreements/templates.ts`) y queda
  copiada en la base, así que la empresa la puede editar.
- No hay catálogo global de convenios.

**12. Reglas de un convenio** (columna y valor por defecto, que es el de la LCT)

- **Escala** (`tiers`): lista de tramos `{minYears, days, unit}`.
  - `unit` es `calendar` (días corridos) o `business` (días hábiles), y se fija **por tramo**.
  - Bancarios mezcla unidades: 25 días hábiles de 15 a 20 años (CCT 18/75, art. 48 d).
- **Antigüedad:** se mide al `seniority_cutoff` (31/12, art. 150). Con 5, 10 o 20 años justos
  corresponde el tramo superior (decisión de producto ya tomada en B13).
- **Proporcional:** `proportional_divisor` = 20. Si la persona no llegó a trabajar la mitad de
  los días hábiles del año (art. 151), le corresponde 1 día cada 20 trabajados (art. 153). Nulo
  = sin proporcional.
- **Inicio** (`start_rule`): `monday` (art. 151: empiezan un lunes, o el siguiente día hábil si
  el lunes es feriado) o `any`.
- **Aviso, período y fraccionamiento** (art. 154 nuevo):
  - `notice_days` = 30;
  - `window_start` = 10-01 y `window_end` = 04-30;
  - `min_fraction_days` = 7.
- **Vencimiento y arrastre:**
  - `expires` = sí;
  - `expiry_month_day` = 05-31 del año siguiente. Sale del art. 157: si el empleador no las
    otorgó, el trabajador puede tomarlas de modo que terminen antes del 31/5;
  - `carryover_max_ratio` = 0,3333. Sale del art. 164: se puede acumular a un período la
    tercera parte del período anterior. El tope se calcula sobre el **derecho** del período (sin
    ajustes) y se redondea hacia abajo a medio día con una tolerancia de 0,01:
    `floor((ratio × derecho + 0,01) × 2) / 2`. Así 21 días dan 7 (con 0,333 a secas darían 6,5),
    14 dan 4,5, 28 dan 9 y 35 dan 11,5.
- **Días hábiles:** `business_weekdays` = lunes a viernes.
- **Días no laborables:** `non_working_days_off`. Nulo = lo que diga la empresa.

Las reglas de inicio, aviso, período y fraccionamiento **avisan, no bloquean**: la ley admite el
acuerdo de partes.

**13. Asignación y precedencia**

- Orden: persona (`employee_labor_agreements`, con historial por `effective_from`) → área → sede
  → empresa (`labor_agreement_defaults`).
- El área gana sobre la sede porque el convenio sigue a la actividad. Ejemplo: "Administración",
  fuera de convenio, dentro de una planta UOM.
- Para el período N se usa la asignación vigente al 31/12 de N, o a la fecha de baja si es
  anterior. La función recibe esa **fecha** (`on`), tanto en SQL (`private.employee_agreement`)
  como en TypeScript (`resolveAgreement`), para que la paridad sea uno a uno.
- **Área y sede son las de hoy:** `employees` no guarda historial de área ni de sede (los cambios
  están en `employment_lifecycle_events`, pero B17 no los usa en v1). Si alguien cambia de área y
  el predeterminado del área nueva es otro, cambia el convenio también de sus períodos pasados.
  Para fijarlo, se le asigna el convenio a la persona con su `effective_from`. La pantalla de
  asignación lo explica.
- Los días libres de una fecha (días del gremio, `non_working_days_off`) salen del convenio
  vigente **en esa fecha**; la unidad con que se cuentan los días de un período sale del convenio
  del período (al 31/12).
- La pantalla muestra el convenio resuelto y su origen ("por área: Depósito").

**14. Período vacacional en lugar de "año en que empieza"**

- El período N es el año calendario N. Su derecho se calcula con el convenio y con la antigüedad
  a la fecha de corte.
- Calendario del período N:
  - se puede usar desde el 1/1 de N; usar días antes del 1/10 es un "adelanto" y se avisa;
  - su ventana va del 1/10 de N al 30/4 de N+1;
  - vence el 31/5 de N+1.
- Cada día de una ausencia que descuenta saldo se imputa **al período abierto más viejo** que
  tenga saldo.
- Al vencer un período:
  - hasta un tercio de su derecho (tope de la decisión 12) pasa como "arrastre" al período
    siguiente; el arrastre no se vuelve a arrastrar;
  - el resto queda "vencido": se muestra, y RR.HH. lo puede devolver con un ajuste.
- **El arrastre conserva la unidad del período de origen.** Si la persona cambió de convenio y un
  período en corridos arrastra a uno en hábiles, los días que consumen el arrastre se cuentan en
  corridos, y los que consumen el período nuevo, en hábiles. La pantalla muestra el arrastre con
  su unidad.
- **Vencimientos futuros:** se procesan todas las ausencias no anuladas, también las futuras
  (vacaciones ya cargadas). Antes de imputar un día D se aplican los vencimientos con fecha
  anterior a D, para imputar bien lo que viene después. Al terminar se aplican también los
  vencimientos ya ocurridos (fecha < hoy en la zona horaria de la empresa). Un período cuyo
  vencimiento todavía no llegó tiene `status = open` y nunca muestra días "vencidos": si el
  recorrido ya le aplicó el vencimiento por una ausencia posterior, lo que vencería se informa
  aparte (`expiring`, "vencerían el 31/5 si no se usan") y su arrastre, como "arrastre previsto".
- Si no queda saldo en ningún período, el día se imputa al período más nuevo disponible y el
  saldo queda negativo ("excedido"). Se pide confirmación, como hoy.

**15. Conteo día por día** (función pura)

- Un día cuenta si se cumple una de estas condiciones:
  - la unidad del período al que se imputa es `calendar`;
  - la unidad es `business` y el día es hábil para esa persona: está en `business_weekdays` y no
    tiene feriado aplicable ni día no laborable observado.
- Medio día = 0,5, y solo si ese día cuenta.
- Así se resuelven los convenios mixtos y las ausencias que cruzan dos períodos.

**16. Art. 152: qué cuenta como trabajado**

- Las licencias legales o convencionales y la enfermedad cuentan como días trabajados para el
  art. 151.
- Se suma `absence_types.counts_as_worked` (sí por defecto, también en los tipos ya sembrados).
- Un tipo propio como "Falta injustificada" o "Suspensión" lo apaga, y esos días se restan de los
  trabajados.
- `nonWorkedDays` = días de `business_weekdays` del convenio dentro del año (y dentro del tramo
  ingreso o 1/1 a baja o 31/12) cubiertos por ausencias no anuladas de esos tipos, con medio día
  = 0,5. Los días "hábiles" del art. 151 también se cuentan con `business_weekdays` (con la LCT,
  lunes a viernes: lo mismo que B13) y sin restar feriados (ver "Correcciones").
- El interruptor "Cuenta como trabajado" va en Ajustes → Tipos de ausencia
  (`absence-types-section.tsx`, T7).

**17. Migración desde B13, sin cambiar los números de nadie el primer día**

- Cada empresa recibe un convenio `law` "Ley de Contrato de Trabajo (régimen general)", con
  14/21/28/35 días corridos, y queda como predeterminado de la empresa. Las empresas nuevas lo
  reciben por trigger.
- El saldo se sigue calculando en vivo (no se guarda), así que no hay un "recálculo": lo que
  cambia es la función.
- Un test dorado exige que el **derecho** calculado con ese convenio sea **idéntico** al de
  `vacation-balance.ts` en todos los casos de `vacation-balance.test.ts`: tramos, 5/10/20 años
  justos y proporcional.
- Un segundo test dorado exige que el **saldo del primer período** (`ledger_start_year`) sea
  igual al de B13 para ese año cuando no hay ausencias del año siguiente que lo consuman. Caso
  obligatorio: 14 días, un ajuste viejo de +5 para ese año, 10 días tomados en febrero y 5 en
  noviembre → B13 muestra 4, y el ledger también.
- Lo que sí cambia es a qué período se imputa cada día (decisión 14): las vacaciones de enero a
  mayo del año siguiente consumen primero el saldo que quede del período anterior.
- No hay ninguna escritura destructiva: el Worker viejo sigue funcionando con el esquema nuevo
  durante el deploy (las RPCs reemplazadas aceptan las llamadas viejas por nombre de parámetro, y
  las columnas nuevas tienen valor por defecto). Para volver atrás se despliega el Worker anterior;
  las tablas nuevas quedan sin uso y, si hiciera falta, se sacan con una migración nueva.

**18. Corte del arrastre automático, para no contar dos veces**

- `absence_balance_adjustments` suma `kind`: `correction`, `carryover` u `opening`. Las filas que
  ya existen quedan como `opening`.
- Si un período tiene un ajuste `opening` o `carryover`, **no recibe arrastre automático**: manda
  el manual.
- Cada empresa tiene un `ledger_start_year`.
  - **Empresas existentes: 2026, fijo en la migración** (no "el año anterior al de la migración"
    calculado al correr: daría valores distintos en CI, staging y producción según la fecha, y si
    cayera en 2025 no habría catálogo de ese año).
  - Empresas nuevas (trigger): el año anterior al de su alta, en su zona horaria.
  - Los períodos anteriores se consideran cerrados.
  - Se imputan las ausencias **desde el 1/1 de ese año**; las anteriores, no. Con el 1/1, el
    saldo del primer período coincide con el de B13 (B13 descontaba todas las ausencias que
    empezaban en el año), y un ajuste viejo de "saldo pendiente del año anterior" no se cuenta
    dos veces. Cortar en el 1/10, como decía el primer borrador, dejaba afuera las vacaciones de
    verano y los adelantos de junio a septiembre, y en el caso de la decisión 17 mostraba 14 días
    en lugar de 4.
- `save_org_time_off_settings` acepta `ledgerStartYear` solo entre el año actual − 5 y el año
  actual.
- El saldo inicial del primer período se carga con un ajuste `opening`.
- La pantalla de saldos marca los períodos sin arrastre automático y por qué ("hay un ajuste
  manual de arrastre o saldo inicial"). Una fila vieja que en realidad era una corrección también
  corta el arrastre: RR.HH. lo ve en esa marca y lo compensa con un ajuste.

**19. Retroactividad**

- Como el saldo se calcula en vivo, cualquiera de estos cambios recalcula todos los períodos
  desde `ledger_start_year`:
  - un convenio;
  - una asignación;
  - la provincia de una sede;
  - los feriados.
- Es lo esperado mientras el producto no tiene clientes.
- Antes de guardar, la pantalla avisa ("cambia los saldos de N personas"), y todo queda en
  `audit_log`.
- Para congelar la historia, se adelanta `ledger_start_year` y se cargan saldos `opening`.
- Guardar el cierre de cada período queda para v2.
- **El ledger corre siempre desde `ledger_start_year`**, sin saltear períodos: el arrastre y la
  imputación al período más viejo encadenan un período con el siguiente, así que recortar los
  primeros cambiaría los saldos. Si el tramo supera 8 períodos, la pantalla de saldos sugiere
  adelantar el año de inicio con saldos `opening` (mientras no haya cierres, el costo crece con
  los años).
- Con convenios en días corridos (la mayoría), cargar feriados no cambia ningún saldo.

**20. La vista previa se calcula en el servidor**

- El diálogo de ausencias deja de contar en el navegador (`checkAgainstBalance`, `absenceDays`) y
  pide `previewAbsenceDaysFn`.
- La respuesta trae:
  - días corridos y días hábiles;
  - días que descuenta, con su unidad;
  - feriados del rango;
  - saldo antes y después;
  - avisos: `start_not_monday`, `notice_short`, `outside_window`, `fraction_short`, `advance`,
    `exceeds_balance`, `holidays_missing` (decisión 2).
- La lista puede seguir mostrando días corridos. El conteo con unidad aparece en el diálogo, en
  el legajo y en los saldos (la T0 decide si la lista también lo trae).
- **Quién la ve:** el diálogo de carga sigue pidiendo `absences:view` (sin ese permiso no se
  pueden leer los tipos de ausencia, ver "Estado actual"). La server function también la acepta
  con `records:edit` o `payroll:edit` sin `absences:view`, pero entonces devuelve solo días
  corridos y hábiles, feriados y avisos de calendario: sin saldo ni "días que descuenta", porque
  no puede leer si el tipo descuenta saldo.

**21. Permisos, sin módulo nuevo**

- **Convenios:**
  - leer: `absences:view`, `payroll:view` o `records:view`;
  - crear, editar, archivar y cargar los días del gremio: `absences:edit`;
  - asignar a personas: `absences:edit`, `records:edit` o `payroll:edit` (igual que cargar
    ausencias);
  - predeterminados por área, sede o empresa: `absences:edit`.
- **Feriados:**
  - el catálogo lo lee cualquier usuario autenticado;
  - los días de la empresa y las excepciones los lee cualquier miembro activo
    (`private.is_member`) y los escriben `absences:edit` o `calendar:edit`;
  - la provincia de una sede la cambian `payroll:edit` (como `upsert_location`) o
    `absences:edit`;
  - `ledger_start_year` lo cambia solo `absences:edit`.
- **En pantalla** (hoy `StructureSection` y `RecordAbsences` filtran por otros permisos, ver
  "Estado actual"):
  - la provincia de las sedes también se edita desde la sección "Feriados", para que alguien con
    solo `absences:edit` pueda hacerlo; en "Estructura" se edita con `payroll:edit`;
  - la tarjeta de régimen del legajo se monta fuera de `RecordAbsences`, visible con lectura de
    convenios (T9);
  - la sección "Convenios y vacaciones" de Ajustes se ve con lectura de convenios; editar
    convenios y predeterminados pide `absences:edit`, y la asignación masiva, cualquiera de los
    tres `edit`.
- Un módulo nuevo obligaría a tocar el enum, `matrix_modules`, `valid_permission_matrix`,
  `can_view_people` y `src/lib/people/types.ts`. No vale la pena.

**22. Plantillas de v1**

Cada plantilla trae sus fuentes. Si algo no está verificado, lleva la marca "a revisar".

| Plantilla                  | Escala                                                                                                                                                       | Días del gremio                                                                                     | Estado                                             |
| -------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------ | --------------------------------------------------------------------------------------------------- | -------------------------------------------------- |
| `ar_lct`                   | 14/21/28/35 corridos                                                                                                                                         | —                                                                                                   | Verificada contra la LCT (Infoleg) y la Ley 27.802 |
| `ar_cct_130_75` (Comercio) | Igual a la LCT, según fuentes secundarias                                                                                                                    | 26/9, Día del Empleado de Comercio (Ley 26.541). Se traslada por acuerdo: en 2026 fue el lunes 28/9 | A revisar                                          |
| `ar_cct_18_75` (Bancarios) | Solo está verificado el tramo de 15 a 20 años: 25 días hábiles (art. 48 d). El resto toma la LCT hasta confirmarlo. Días no laborables libres (LCT art. 167) | 6/11, Día del Bancario, con régimen de feriado (art. 50)                                            | A revisar                                          |
| `ar_cct_260_75` (UOM)      | En el texto leído no hay cláusula de vacaciones: toma la LCT                                                                                                 | 7/9, Día del Trabajador Metalúrgico (art. 41)                                                       | A revisar                                          |
| `company_custom`           | Política propia; arranca igual a la LCT                                                                                                                      | —                                                                                                   | —                                                  |

**No se inventan números:** lo que no está verificado arranca igual a la LCT (el mínimo legal) y
queda marcado.

**23. Días del gremio** (`labor_agreement_days`)

- Se guardan como fechas concretas por año, no como reglas, porque se trasladan por acuerdo.
- Al abrir un año, la pantalla propone las fechas de la plantilla y RR.HH. las confirma o
  corrige.
- Solo aplican a quienes tienen ese convenio.

**24. Funciones SQL para otros bloques**

B14, B15, B18 y B20 necesitan saber **en SQL** si un día es libre: escalaciones en días hábiles,
recordatorios que no salen en feriados, cobertura y pulsos. Para que cada bloque no reimplemente
las reglas, B17 da tres funciones privadas:

- `private.org_days_off(p_org, p_from, p_to, p_location default null)`: días libres de la empresa
  (o de una sede). Usa el país y la provincia de la sede, o los de la empresa, más los días de la
  empresa y los no laborables observados.
- `private.employee_days_off(p_org, p_employee, p_from, p_to)`: lo mismo para una persona. Suma
  los días del gremio de su convenio y aplica `non_working_days_off`.
- `private.employee_agreement(p_org, p_employee, p_on)`: el convenio resuelto con la precedencia
  de la decisión 13.

Reglas comunes:

- Son la gemela de `applicableDaysOff` y `resolveAgreement` de TS.
- Un test de paridad (pgTAP) usa los mismos casos que vitest. La T0 escribe esa tabla de casos
  (entradas y salida esperada) en `docs/B17-DESIGN.md`, porque T1 y T3 (y T2 y T5) corren en
  paralelo y tienen que implementar exactamente los mismos.
- No tienen `grant` ni chequeo de permisos, como las funciones privadas de B18: las llaman las
  RPCs `security definer` de cada bloque con su propio modelo de permisos. Como en `private`
  Postgres da `EXECUTE` a `PUBLIC` por defecto, la migración hace
  `revoke all ... from public, anon, authenticated, service_role` de forma explícita.
- **Todo se filtra por `p_org`:** una sede o una persona de otra empresa no devuelve ninguna fila
  (y no cae en la región por defecto). Hay test.
- Rango de hasta 2.200 días (unos 6 años), para que el saldo pueda pedir los días libres de todo
  el ledger de una vez; devuelven solo los días libres (unos 25 por año). El tope de 400 días
  queda para las server functions de pantalla.
- `employee_days_off` aplica, para cada fecha, el convenio vigente en esa fecha (decisión 13),
  resuelto por conjunto y no con una llamada a `employee_agreement` por día.
- Un año sin catálogo para el país da cero feriados, sin aviso (aceptado; ver el horizonte de la
  decisión 2). Los días de la empresa y del gremio se devuelven igual.
- B17 **no redefine funciones de otros bloques** salvo el caso de B14 (T5b) descripto en
  "Dependencias".

**25. Categoría de convenio** (opcional)

- `employee_labor_agreements.category`: texto libre de hasta 60 caracteres, por ejemplo
  "Administrativo B".
- B16 lo usa como variable `categoria_convenio` y B20 como criterio a futuro.
- B17 no lo usa en ningún cálculo.

**26. Datos personales (Ley 25.326)**

- El convenio y la categoría de una persona son datos laborales, no sensibles: el CCT rige para
  todos los trabajadores de la actividad, afiliados o no.
- La **afiliación sindical sí es dato sensible** (art. 2 de la Ley 25.326). HUMA no la guarda: el
  campo `category` lleva la ayuda "Categoría del convenio (no cargues afiliación sindical)" y no
  hay ningún campo de afiliación ni de cuota sindical.
- Las tablas nuevas por empresa entran en la exportación de la empresa (`scripts/org-lifecycle.ts`,
  derecho de acceso y portabilidad) y se borran en cascada con la empresa.
- Nada de esto va a logs; `audit_log` guarda ids, fechas y el nombre del convenio, nunca `notes`.

**27. Tipos de contrato**

- B13 calcula saldo para todos, sin mirar `contract_type`. Las vacaciones de la LCT no aplican a
  `contractor` (monotributo) y las pasantías tienen su propio régimen.
- En v1 se sigue calculando como hoy (para no cambiar números el primer día), pero la fila de
  `contract_type in ('contractor', 'internship')` lleva la marca "Revisar: el tipo de contrato
  puede no tener vacaciones de la LCT". Ocultar esos saldos es una decisión tuya (ver "Decisiones
  tuyas").

## Modelo de datos (borrador para la T0)

**Migraciones (todas dentro del prefijo asignado):**

- `20270104000000_holidays.sql` (T3).
- `20270104000100_holidays_seed_ar.sql` (T4), generada desde `supabase/holidays/AR.json`.
- `20270104001000_labor_agreements.sql` (T5).

No se agregan valores a enums existentes. Si la T0 decide agregar alguno, va en una migración
aparte, `20270104000050_b17_enums.sql`, separada de la que lo usa. Los tipos nuevos se crean en
la migración que los usa.

Todas las tablas por empresa llevan:

- `organization_id` (FK con `on delete cascade`) y FKs compuestas;
- `enable` + `force row level security` y solo políticas de `select`;
- triggers de `updated_at` y de "no cambiar de organización", como en B13;
- `revoke all ... from public, anon, authenticated, service_role` y después
  `grant select ... to authenticated, service_role`, como B13 (test `01_rls_and_anon`: `anon`
  sin ningún grant);
- su entrada en `EXPORT_TABLES` de `scripts/org-lifecycle.ts` (las globales `holidays` y
  `holiday_regions` van en `EXCLUDED_TABLES`, con el motivo "catálogo global de referencia").

```text
-- enums nuevos (en la migración que los usa)
create type public.holiday_kind as enum ('holiday', 'non_working');
create type public.holiday_category as enum ('fixed', 'movable', 'tourist', 'religious', 'provincial',
  'extraordinary');
create type public.holiday_status as enum ('provisional', 'confirmed');
create type public.labor_agreement_kind as enum ('law', 'cct', 'company');
create type public.labor_agreement_scope as enum ('organization', 'location', 'department');
create type public.vacation_start_rule as enum ('any', 'monday');

-- A. Feriados (T3)
holiday_regions        (global) subdivision_code text pk (^[A-Z]{2}-[A-Z0-9]{1,3}$), country_code text
                       (^[A-Z]{2}$, = left(subdivision_code, 2)), name text (1..80), sort_order smallint
                       semilla: las 24 jurisdicciones de ISO 3166-2:AR (AR-A Salta … AR-Z Santa Cruz)
                       select: authenticated using (true); sin grants de escritura
holidays               (global) id, country_code, subdivision_code null (FK holiday_regions;
                       check left(subdivision_code, 2) = country_code), on_date date,
                       key text not null (^[0-9]{4}-[a-z0-9_-]{1,60}$, empieza con el año de on_date: clave
                         estable de la fecha en el JSON, por ejemplo '2027-soberania'),
                       kind holiday_kind, category holiday_category, name_es (1..120), name_en (1..120),
                       original_date date null (trasladable: fecha legal antes del traslado),
                       religion text null check (religion in ('jewish', 'islamic')),
                       check ((category = 'religious') = (religion is not null)),
                       status holiday_status default 'confirmed',
                       source text check (source in ('law', 'decree', 'resolution', 'provincial_law', 'rule',
                         'argentinadatos', 'nager')),
                       source_ref text null (<= 200; obligatorio si status = 'confirmed'; ej. 'DNU 1103/2026'),
                       created_at, updated_at
                       unique index (country_code, coalesce(subdivision_code, ''), key)
                       index (country_code, on_date)
                       select: authenticated using (true); sin grants de escritura (solo migraciones)
                       -- la migración generada sincroniza cada (país, año) que incluye: upsert por la clave
                       -- (si un traslado mueve la fecha, la fila se actualiza y conserva sus excepciones) y
                       -- delete de las filas de ese país y año cuya clave ya no está en el JSON
locations              + country_code text null (^[A-Z]{2}$)
                       + subdivision_code text null (FK holiday_regions; exige country_code del mismo país)
                       backfill: private.country_alias(lower(trim(country))) → ISO y AR-C para CABA en city
                       trigger locations_fill_region (before insert or update of country, city): mismo
                       alias si country_code es nulo o cambió el país; si cambia el país, subdivision_code
                       = null
org_time_off_settings  organization_id pk, default_country_code text not null default 'AR',
                       default_subdivision_code text null (FK holiday_regions, mismo país),
                       observe_non_working boolean not null default true,
                       ledger_start_year smallint not null check (between 2000 and 2100),
                       updated_by, updated_at
                       semilla: backfill de las existentes con
                       default_country_code = coalesce(organizations.country_code, 'AR') y
                       ledger_start_year = 2026 (fijo, decisión 18); trigger after insert on organizations
                       con ledger_start_year = extract(year from private.org_today(new.id)) - 1
                       select: private.is_member(organization_id)
org_holidays           id, organization_id, on_date date (2000-01-01..2100-12-31), name (1..120),
                       kind holiday_kind default 'non_working', location_id uuid null (FK compuesta a
                       locations), created_by, updated_by, created_at, updated_at
                       unique index (organization_id, on_date,
                         coalesce(location_id, '00000000-0000-0000-0000-000000000000'))
                       select: private.is_member(organization_id)
org_holiday_overrides  organization_id, holiday_id (FK holidays on delete cascade), observed boolean not null,
                       updated_by, updated_at; pk (organization_id, holiday_id)
                       solo para holidays.kind = 'non_working' (lo valida la RPC)
                       select: private.is_member(organization_id)

-- B. Convenios (T5)
labor_agreements       id, organization_id, kind labor_agreement_kind, name (1..120), code text null (<= 30),
                       template_key text null (^[a-z0-9_]{1,40}$), country_code text not null default 'AR',
                       tiers jsonb not null (private.valid_vacation_tiers: 1..10 tramos, minYears 0..60
                         ascendentes y únicos empezando en 0, days 0.5..60 de a 0.5, unit calendar|business),
                       seniority_cutoff text not null default '12-31' (private.valid_month_day; sin 02-29),
                       proportional_divisor smallint null default 20 (1..60),
                       start_rule vacation_start_rule not null default 'monday',
                       notice_days smallint not null default 30 (0..180),
                       window_start text not null default '10-01', window_end text not null default '04-30',
                       min_fraction_days smallint not null default 7 (0..60),
                       expires boolean not null default true, expiry_month_day text not null default '05-31',
                       carryover_max_ratio numeric(5,4) not null default 0.3333 (0..1; redondeo de la
                         decisión 12),
                       business_weekdays smallint[] not null default '{1,2,3,4,5}' (ISO 1..7, únicos, 1..7
                         elementos),
                       non_working_days_off boolean null, notes text null (<= 1000: fuente y artículos),
                       version integer not null default 1, archived_at, created_by, updated_by, created_at,
                       updated_at
                       unique (organization_id, id); unique index (organization_id, lower(name))
                       select: absences:view | payroll:view | records:view
labor_agreement_days   id, organization_id, agreement_id (FK compuesta), on_date date, name (1..120),
                       kind holiday_kind not null default 'holiday', created_by, created_at
                       unique (organization_id, agreement_id, on_date)
                       select: private.is_member (el calendario muestra el día sin revelar quién tiene el convenio)
employee_labor_agreements
                       id, organization_id, employee_id (FK compuesta, on delete cascade), agreement_id uuid
                       null (FK compuesta; null = volver al predeterminado), effective_from date not null
                       (2000-01-01..2100-12-31), category text null (1..60, decisiones 25 y 26), created_by,
                       created_at
                       unique (organization_id, employee_id, effective_from)
                       select: absences:view | payroll:view | records:view
labor_agreement_defaults
                       id, organization_id, scope labor_agreement_scope, location_id null (FK compuesta),
                       department_id null (FK compuesta), agreement_id not null (FK compuesta), updated_by,
                       updated_at
                       check: organization → los dos nulos; location → solo location_id; department → solo
                       department_id
                       unique index (organization_id, scope, coalesce(location_id, department_id,
                         '00000000-0000-0000-0000-000000000000'))
                       select: absences:view | payroll:view | records:view
absence_types          + counts_as_worked boolean not null default true
absence_balance_adjustments
                       + kind text not null check (kind in ('correction', 'carryover', 'opening'))
                       (se agrega con default 'opening', que llena las filas existentes, y después
                        alter column kind set default 'correction')

semilla (T5): private.seed_default_labor_agreement(p_org) crea el convenio 'law' con template_key
'ar_lct' y tiers [{0,14,calendar},{5,21,calendar},{10,28,calendar},{20,35,calendar}], más su fila en
labor_agreement_defaults (scope 'organization'). Trigger after insert on organizations + backfill.
```

Helpers privados, todos `immutable` o `stable` con `set search_path = ''`:

- `private.valid_month_day(text)`
- `private.valid_vacation_tiers(jsonb)`
- `private.valid_weekdays(smallint[])`
- `private.labor_agreement_audit(public.labor_agreements)`: metadata sin `notes`.
- `private.can_read_labor_agreements(org)`: `absences`, `payroll` o `records` en `view`.
  `security definer` y, a diferencia del resto, **con `grant execute` a `authenticated`**: la usan
  las políticas de `select`, que se evalúan con los privilegios del usuario (como
  `private.can_access`). Sin ese grant, toda lectura de convenios da `42501`.
- `private.country_alias(text)` (T3): nombre de país en texto libre → ISO alfa-2 o `null`.

Todos los helpers sin uso en políticas llevan `revoke all ... from public, anon, authenticated,
service_role`.

RPCs (security definer, `set search_path = ''`, `revoke execute ... from public, anon`). En todas
el orden es: permiso → fila dentro de la empresa → escritura → `audit_log` en la misma
transacción. El permiso se verifica **antes de mirar cualquier argumento** (la sonda del check 7
de `00_security_lint` las llama con todo en `null` y exige `42501`).

```text
-- A (T3)
save_org_time_off_settings(p_org, p_patch jsonb, p_ip)                    absences:edit | calendar:edit
    -- claves: defaultCountryCode, defaultSubdivisionCode, observeNonWorking, ledgerStartYear
    -- (ledgerStartYear exige además absences:edit); clave desconocida → 22023; audita claves cambiadas
upsert_org_holiday(p_org, p_id, p_holiday jsonb, p_ip) returns uuid       absences:edit | calendar:edit
    -- {onDate, name, kind, locationId}; sede de la empresa y no archivada; duplicado → P0001
    -- 'holiday_exists'; más de 300 en el año → 22023
delete_org_holiday(p_org, p_id, p_ip)                                     absences:edit | calendar:edit
set_holiday_override(p_org, p_holiday uuid, p_observed boolean, p_ip)     absences:edit | calendar:edit
    -- p_observed null borra la excepción; feriado inexistente → P0002; kind 'holiday' → 22023
set_location_region(p_org, p_location, p_country_code, p_subdivision_code, p_ip)
                                                                          payroll:edit | absences:edit
    -- país ^[A-Z]{2}$ o null (borra las dos); subdivisión null o existente en holiday_regions y del
    -- mismo país; audita from/to

-- B (T5)
upsert_labor_agreement(p_org, p_id, p_agreement jsonb, p_version integer, p_ip) returns jsonb
                                                                          absences:edit
    -- p_id null crea; devuelve {id, version}; versión vieja → P0001 'stale_version'; claves camelCase de
    -- las columnas de reglas + name, code, kind, templateKey, notes
archive_labor_agreement(p_org, p_id, p_archived boolean, p_ip)            absences:edit
    -- en uso (predeterminado, o asignación vigente o futura de una persona que no está 'exited')
    -- → P0001 'agreement_in_use'
save_labor_agreement_days(p_org, p_agreement, p_year integer, p_days jsonb, p_ip) returns integer
                                                                          absences:edit
    -- reemplaza las fechas de ese año: [{onDate, name, kind}], hasta 20, todas dentro del año
assign_labor_agreement(p_org, p_employees uuid[], p_agreement uuid, p_effective_from date,
  p_category text default null, p_ip) returns integer                     absences:edit | records:edit | payroll:edit
    -- 1..500 personas, todas de la empresa (si una no lo es, falla todo con P0002, sin escrituras
    -- parciales); convenio no archivado o null; p_effective_from obligatorio, entre 2000-01-01 y
    -- hoy + 366 días; upsert por (empleado, effective_from); un audit por persona (entity
    -- 'employee') con from/to
delete_labor_agreement_assignment(p_org, p_id, p_ip)                      absences:edit | records:edit | payroll:edit
set_labor_agreement_default(p_org, p_scope, p_target uuid, p_agreement uuid, p_ip)
                                                                          absences:edit
    -- organization: p_target null y p_agreement obligatorio (no se puede borrar);
    -- location/department: target de la empresa; p_agreement null borra ese predeterminado
upsert_absence_type(...)                                                  (existente: create or replace que
                                                                           suma la clave countsAsWorked,
                                                                           partiendo de la versión vigente
                                                                           en develop: si B14 ya está, la
                                                                           suya, con selfService y
                                                                           minNoticeDays; ver
                                                                           "Dependencias")
add_absence_balance_adjustment(p_org, p_employee, p_year, p_days, p_reason, p_kind text default
  'correction', p_ip)                                                     (existente: drop de la firma vieja
                                                                           (uuid, uuid, integer, numeric,
                                                                           text, inet) y create con p_kind;
                                                                           mismos permisos; sin overload)
private.seed_default_labor_agreement(p_org)                               privada (trigger y backfill)

-- Funciones SQL para otros bloques (decisión 24): privadas, stable, sin grant (revoke explícito),
-- set search_path = ''; todo filtrado por p_org
private.org_days_off(p_org, p_from, p_to, p_location uuid default null)
  returns table (on_date date, kind holiday_kind, scope text)             T3; rango <= 2.200 días
private.employee_days_off(p_org, p_employee, p_from, p_to)
  returns table (on_date date, kind holiday_kind, scope text)             T3 sin convenio; T5 la redefine
                                                                          (create or replace) para sumar
                                                                          días del gremio y
                                                                          non_working_days_off
private.employee_agreement(p_org, p_employee, p_on date) returns uuid     T5
    -- solo días que son libres (observed); scope in ('national','subdivision','company','agreement');
    -- un día con holiday y non_working devuelve una fila con kind 'holiday'
```

**Server functions:** siguen el patrón B13 (`src/lib/<dominio>.functions.ts` +
`src/server/<dominio>/` + `src/lib/<dominio>/{types,schemas,queries,hooks}.ts`).

Feriados (`src/lib/holidays.functions.ts`):

| Server function          | Permiso                                                            |
| ------------------------ | ------------------------------------------------------------------ |
| `listHolidayRegionsFn`   | Cualquier miembro                                                  |
| `getHolidayCatalogFn`    | `calendar:view` o `absences:view` (año y sede o provincia)         |
| `listCalendarHolidaysFn` | `calendar:view`, `home:view` o `absences:view` (rango ≤ 400 días)  |
| `getTimeOffSettingsFn`   | Cualquier miembro                                                  |
| `listLocationRegionsFn`  | Quien lee personas (RLS de `locations`); país y provincia por sede |
| `saveTimeOffSettingsFn`  | Como la RPC                                                        |
| `upsertOrgHolidayFn`     | Como la RPC                                                        |
| `deleteOrgHolidayFn`     | Como la RPC                                                        |
| `setHolidayOverrideFn`   | Como la RPC                                                        |
| `setLocationRegionFn`    | Como la RPC                                                        |

Convenios (`src/lib/labor-agreements.functions.ts`):

| Server function                 | Permiso                                                                              |
| ------------------------------- | ------------------------------------------------------------------------------------ |
| `listLaborAgreementsFn`         | Lectura de convenios; trae cuántas personas tiene cada uno, por origen               |
| `listAgreementTemplatesFn`      | Lectura de convenios (las plantillas son estáticas)                                  |
| `createAgreementFromTemplateFn` | `absences:edit`                                                                      |
| `upsertLaborAgreementFn`        | `absences:edit`                                                                      |
| `archiveLaborAgreementFn`       | `absences:edit`                                                                      |
| `getAgreementDaysFn`            | Lectura de convenios                                                                 |
| `saveAgreementDaysFn`           | `absences:edit`                                                                      |
| `assignLaborAgreementFn`        | `absences:edit`, `records:edit` o `payroll:edit`                                     |
| `deleteAgreementAssignmentFn`   | `absences:edit`, `records:edit` o `payroll:edit`                                     |
| `setAgreementDefaultFn`         | `absences:edit`                                                                      |
| `getEmployeeRegimeFn`           | Lectura de convenios; devuelve convenio resuelto, origen, historial, región y unidad |

Ausencias (`src/lib/absences.functions.ts`):

- `getVacationBalancesFn`: mismo nombre, forma nueva por período.
- `previewAbsenceDaysFn`:
  - lo puede llamar quien carga ausencias (`absences`, `records` o `payroll` en `edit`) o quien
    tiene `absences:view`;
  - sin `absences:view`, los campos de saldo y "días que descuenta" vuelven nulos, porque RLS no
    le deja leer las ausencias ni los tipos (decisión 20). La UI de hoy igual no le muestra el
    diálogo.

**Presupuesto de subrequests (verificar en T7):** `loadTimeOffContext` hace una lectura por tabla
(roster, sedes, configuración, catálogo, días propios, excepciones, convenios, predeterminados,
asignaciones, días del gremio, tipos, ausencias y ajustes) más las páginas de 1.000 filas. La T0
anota cuántas son para una empresa de 2.000 personas con 3 períodos. Si se acercan a 50 (el
límite de Free según el repo), la T0 elige entre leer todo con una RPC de lectura que devuelva
jsonb (con `require_access`, una sola llamada) o pasar a Workers Paid.

## Tareas

Resumen de esfuerzo y orden:

| Tarea | Qué                                 | Esfuerzo             | Va después de  | En paralelo con |
| ----- | ----------------------------------- | -------------------- | -------------- | --------------- |
| T0    | Contrato                            | alto                 | —              | —               |
| T1    | Motor de feriados (puro)            | medio                | T0             | T2, T3          |
| T2    | Motor de convenios y saldo (puro)   | alto (por la lógica) | T0             | T1, T3          |
| T3    | Migración de feriados y pgTAP       | **alto, no bajar**   | T0             | T1, T2          |
| T4    | Datos AR y proceso anual            | medio                | T1, T3         | T5              |
| T5    | Migración de convenios y pgTAP      | **alto, no bajar**   | T3             | T4              |
| T5b   | Feriados en B14 (condicional)       | **alto, no bajar**   | T5             | T6              |
| T6    | Servidor de feriados y convenios    | medio                | T1, T2, T3, T5 | T5b             |
| T7    | Saldo v2 en Ausencias               | medio-alto           | T6 (y T5b)     | T8, T10         |
| T8    | Ajustes: feriados y sedes           | medio                | T6             | T7, T10         |
| T9    | Ajustes: convenios y legajo         | medio                | T7, T8         | T10             |
| T10   | Calendario e Inicio                 | medio                | T6             | T7, T8, T9      |
| T11   | Prueba de punta a punta             | medio                | T4, T7 a T10   | —               |
| T12   | Revisión de seguridad (dos agentes) | **alto, no bajar**   | T11            | —               |
| T13   | Cierre                              | coordinador          | T12            | —               |

Ninguna tarea agrega rutas: `src/routeTree.gen.ts` no cambia.

### T0. Contrato — esfuerzo alto

Escribir `docs/B17-DESIGN.md` contra el código del momento. Puede que B14 o B22 hayan cambiado
ausencias, legajo o nómina. El documento fija:

- nombres finales de migraciones dentro del prefijo;
- columnas, constraints y firmas exactas de RPCs y server functions;
- esquema exacto de `supabase/holidays/AR.json`;
- si `listAbsences` devuelve días contados con unidad (decisión 20);
- dónde se monta la tarjeta de régimen de la persona si B22 ya unificó Legajo y Nómina;
- el mapeo de permisos si B22 cambió los módulos `payroll` o `records`;
- los códigos de error nuevos (`holiday_exists`, `agreement_in_use`) y dónde se mapean
  (`PEOPLE_ERROR_STATUS`, `mapDbError` y `people.errors.*` en es/en);
- si corre la T5b (B14 ya en `develop`) y, en ese caso, qué archivos del portal de B14 pasan a
  T7, si el aviso "lunes o el siguiente hábil" de B14 está en SQL o en TypeScript, y qué
  funciones de B14 llaman a `private.add_business_days` (la T5b las redefine);
- la versión de `upsert_absence_type` de la que parte T5 (la de B13 o la de B14) y sus claves;
- la **tabla de casos de paridad** SQL/TS (decisión 24): para `applicableDaysOff` /
  `org_days_off` / `employee_days_off` y para `resolveAgreement` / `employee_agreement`, con
  entradas y salida esperada. T1, T2, T3 y T5 implementan exactamente esos casos;
- el conteo de subrequests de `loadTimeOffContext` (ver arriba) y si hace falta la RPC de lectura;
- si se confirma la decisión 27 (tipos de contrato);
- la **lista definitiva de archivos exclusivos por tarea**. Se parte de la de este documento y
  se corrige solo si el código cambió.

Sin código.

### T1. Motor de feriados (puro) — esfuerzo medio (en paralelo con T2 y T3)

**Archivos exclusivos:**

- `src/lib/holidays/types.ts`
- `src/lib/holidays/day-set.ts` y `day-set.test.ts`
- `src/lib/holidays/ar-rules.ts` y `ar-rules.test.ts`
- `src/lib/holidays/regions.ts`

**Contenido:**

- `types.ts`:
  - `HolidayKind` (`holiday | nonWorking`), `HolidayCategory`, `HolidayScope`
    (`national | subdivision | company | agreement`);
  - `HolidayEntry`: `id`, `scope`, `date`, `name`, `kind`, `category | null`, `countryCode`,
    `subdivisionCode`, `locationId`, `agreementId`, `originalDate`, `status`, `observed`;
  - `DayOff`: `{date, kind, names[]}`.
- `day-set.ts`:
  - `resolveRegion({location, settings})`: devuelve `{countryCode, subdivisionCode}` con el
    fallback de la decisión 6.
  - `applicableDaysOff({entries, region, locationId, agreementId, observeNonWorking})`: devuelve
    un `Map<string, DayOff>`. Aplica país, subdivisión, sede, convenio, excepciones y `observed`;
    si el mismo día tiene `holiday` y `non_working`, gana `holiday`.
  - `isBusinessDay(date, daysOff, weekdays)`.
  - `countDays({startOn, endOn, halfDay}, unit, daysOff, weekdays)`.
  - `nextBusinessDay(date, daysOff, weekdays)`.
- `ar-rules.ts`:
  - `easterSunday(year)` (algoritmo gregoriano anónimo);
  - `argentinaRuleHolidays(year)`: feriados por reglas de la Ley 27.399 (arts. 1 y 6), todos con
    `status: "provisional"`, `source: "rule"`, `key` estable (`<año>-<slug>`), nombres es/en y
    `originalDate` en los trasladables.
- `regions.ts`: las 24 jurisdicciones de ISO 3166-2:AR, como espejo de la semilla de T3.
- Internamente las funciones trabajan con días como enteros (días desde 1970-01-01) y no crean un
  `Date` por día: el saldo de T7 las llama miles de veces por pedido.

**Tests (vitest):**

- Pascua de 2024 a 2028: 31/3, 20/4, 5/4, 28/3 y 16/4.
- Reglas 2027:
  - Güemes pasa al 21/6 (el 17/6 es jueves);
  - San Martín pasa al 16/8 y Diversidad Cultural al 11/10 (los dos caen martes);
  - el 20/11 cae sábado y queda en su fecha;
  - Carnaval 8 y 9/2, Jueves Santo 25/3 como `non_working`, Viernes Santo 26/3.
- Reglas 2026: coinciden con lo confirmado (15/6 por el 17/6 miércoles; 23/11 por el 20/11
  viernes).
- `applicableDaysOff`:
  - el feriado de `AR-X` no aplica en una sede de `AR-C`;
  - un día de empresa con sede aplica solo en esa sede;
  - un día del gremio aplica solo con ese convenio;
  - `non_working` respeta `observeNonWorking`, la excepción por fecha y
    `non_working_days_off = true`;
  - el 2/4/2026 (Malvinas y Jueves Santo) da `holiday`.
- `countDays`:
  - en corridos reproduce `absenceDays` actual, con medio día;
  - en hábiles excluye fines de semana y feriados;
  - el medio día en un borde no hábil no resta;
  - un rango todo feriado da 0 en hábiles y N en corridos.
- `nextBusinessDay`: con lunes feriado da martes.
- Los casos de paridad de la T0 (decisión 24), uno por uno.

**Criterio de aceptación:** tests en verde, sin imports de `src/server` y con cada función
documentada.

### T2. Motor de convenios y saldo por período (puro) — esfuerzo alto por la lógica (en paralelo con T1 y T3)

**Archivos exclusivos:**

- `src/lib/labor-agreements/types.ts`
- `src/lib/labor-agreements/schemas.ts` (zod de reglas y tramos)
- `src/lib/labor-agreements/templates.ts` y `templates.test.ts`
- `src/lib/labor-agreements/entitlement.ts` y `entitlement.test.ts`
- `src/lib/labor-agreements/ledger.ts` y `ledger.test.ts`
- `src/lib/labor-agreements/rules.ts` y `rules.test.ts`
- `src/lib/labor-agreements/resolve.ts` y `resolve.test.ts`

**Contenido:**

- `templates.ts`: las cinco plantillas de la decisión 22. Cada una con:
  - `key`, `kind`, `name`, `code`, `rules`;
  - `days` (`{monthDay, name, kind, note}`);
  - `sources` (links);
  - `needsReview`.
- `entitlement.ts`: `vacationEntitlement({rules, seniorityStart, exitDate, year, nonWorkedDays})`.
  - Devuelve `{seniorityYears, tier, days, unit, proportional, workedDays}`.
  - `seniorityStart` hoy es `hire_date`; si B22 suma una fecha de antigüedad reconocida, se usa
    esa.
- `ledger.ts`: `vacationLedger({periods, absences, adjustments, counts, today, ledgerStart})`.
  - `counts(date, unit)` se inyecta (lo arma T6 con T1), así T2 no depende de T1.
  - Algoritmo:
    - empieza en `ledgerStart` (sin saltear períodos) e imputa las ausencias desde el 1/1 de ese
      año (decisión 18);
    - recorre las ausencias en orden (`startOn`, `id`) día por día; antes de imputar un día aplica
      los vencimientos con fecha anterior, y al final solo los ya ocurridos (`< today`,
      decisión 14);
    - imputa cada día al período abierto más viejo con saldo;
    - dentro de un período consume primero el arrastre, contado con la unidad del período de
      origen;
    - al vencer aplica el tope de la decisión 12 (`carryover_max_ratio` sobre el derecho, a medio
      día hacia abajo con tolerancia 0,01), salvo que haya ajuste `opening` o `carryover` en el
      período siguiente;
    - si no queda saldo, imputa al período más nuevo disponible.
    - `periods` trae, por período, el convenio del 31/12 (o de la baja) con sus reglas; `counts`
      decide con los días libres de cada fecha.
  - Devuelve por período: `year`, `unit`, `agreementId`, `entitlement`, `adjustments`,
    `carriedIn` (con su unidad), `used`, `usedInAdvance`, `expired`, `expiring`, `carriedOut`,
    `autoCarryoverSuppressed`, `balance`, `windowStart`, `windowEnd`, `expiresOn` y `status`
    (`upcoming | open | expired`).
  - Devuelve además las imputaciones por ausencia.
- `rules.ts`: `vacationWarnings({rules, request, today, daysOff})`, con los códigos de la
  decisión 20.
- `resolve.ts`: `resolveAgreement({employee, on, assignments, defaults, agreements})`, con `on` =
  fecha de corte (31/12 del período o la baja, decisión 13), igual que `private.employee_agreement`.
  Devuelve `{agreement, origin}`, con `origin` entre `'employee'`, `'department'`,
  `'location'`, `'organization'` y `'fallback'`.

**Tests:**

- Test dorado:
  - una tabla con todos los casos de `vacation-balance.test.ts` y los valores esperados
    **escritos a mano**, calculados una vez con la función actual;
  - `vacationEntitlement` con `ar_lct` da el mismo `entitlement`, `seniorityYears`,
    `proportional` y `workedDays`;
  - no importa las funciones que T7 borra (`tierDays`, `vacationBalance`,
    `checkAgainstBalance`).
- Segundo test dorado (decisión 17): primer período con 14 días, ajuste `opening` de +5, 10 días
  en febrero y 5 en noviembre → saldo 4, igual que B13.
- `nonWorkedDays` resta del art. 151.
- Bancarios con 16 años: 25 días hábiles.
- Ledger:
  - una vacación en enero de N consume el período N-1;
  - en julio de N (con N-1 vencido) consume el arrastre y después N como adelanto;
  - el vencimiento del 31/5 arrastra el tope y vence el resto: con 21 días el tope es 7, con 14
    es 4,5;
  - el arrastre no se arrastra;
  - un ajuste `opening` o `carryover` suprime el arrastre automático;
  - sin saldo queda negativo;
  - con unidades mixtas entre períodos cuenta bien día por día;
  - un arrastre de un período en corridos hacia uno en hábiles se consume en corridos;
  - medio día;
  - un ingreso a mitad de año da proporcional;
  - con `expires = false` acumula;
  - con ratio 1 arrastra todo;
  - con `ledgerStart` ignora las ausencias anteriores al 1/1 de ese año y cuenta las de febrero;
  - con `today` antes del 31/5, el período anterior tiene `status = open` y `expired = 0`; si hay
    vacaciones cargadas para julio, esas se imputan después del vencimiento (arrastre y período
    nuevo) y lo que vencería aparece en `expiring`;
  - la vista previa excluye la ausencia que se está editando.
- Rendimiento (señal de regresión, no límite de Workers): el ledger de 2.000 personas con 3
  períodos y 30 días de ausencia por persona corre en vitest por debajo de un umbral que fija la
  T0 (por ejemplo, 200 ms en la máquina de CI). La medición real en el Worker es de T7.
- Avisos:
  - inicio que no es lunes;
  - lunes feriado con inicio martes: sin aviso;
  - aviso con menos de 30 días;
  - fuera de la ventana;
  - tramo de menos de 7 días;
  - `start_rule = 'any'`: sin aviso de inicio.
- `resolve`:
  - la asignación vigente al 31/12 gana;
  - `agreement_id` null vuelve al predeterminado;
  - el área gana sobre la sede, y la sede sobre la empresa;
  - los casos de paridad de la T0.
- `templates`: todas validan con el zod, y `ar_lct` coincide campo por campo con la semilla SQL
  documentada arriba.

### T3. Migración de feriados y pgTAP — esfuerzo alto, no bajar (en paralelo con T1 y T2)

**Archivos exclusivos:**

- `supabase/migrations/20270104000000_holidays.sql`
- `supabase/tests/database/b17_holidays.test.sql`
- `scripts/org-lifecycle.ts`: `org_time_off_settings`, `org_holidays` y `org_holiday_overrides`
  en `EXPORT_TABLES`; `holidays` y `holiday_regions` en `EXCLUDED_TABLES` (si no,
  `scripts/org-lifecycle.test.ts` falla)

**Contenido** (parte A del modelo de datos):

- enums `holiday_*`;
- `holiday_regions` con la semilla AR;
- `holidays` vacía (los datos van en T4);
- columnas de `locations` con su backfill, `private.country_alias` y el trigger
  `locations_fill_region` (decisión 6);
- `org_time_off_settings` con trigger y backfill (`ledger_start_year = 2026` para las existentes);
- `org_holidays` y `org_holiday_overrides`;
- RPCs de la parte A (permiso antes que cualquier validación);
- `private.org_days_off` y `private.employee_days_off` (sin convenio), decisión 24;
- grants y revokes (incluido el `revoke ... from public` de cada función de `private`), RLS y
  políticas.

**Fixtures:** los tests insertan sus propias filas en `holidays` con fechas de **2099** (dentro de
`begin`/`rollback`), para no depender de la semilla de T4 ni chocar con ella cuando T4 se mergee.

**Tests pgTAP:**

- Funciones de la decisión 24, con los casos de paridad de la T0 (los mismos que
  `day-set.test.ts` de T1):
  - sede `AR-X` contra sede `AR-C`;
  - día de empresa con sede;
  - `observe_non_working` apagado y excepción por fecha;
  - un día con un `holiday` y un `non_working` (como el 2/4/2026) devuelve una sola fila,
    `holiday`;
  - una sede o una persona de otra empresa no devuelve filas;
  - un rango de 2.200 días funciona y uno de 2.201 da 22023;
  - `authenticated`, `anon` y `PUBLIC` no las pueden ejecutar (`has_function_privilege`).
- Tablas globales:
  - `holidays` y `holiday_regions` se leen como miembro sin ningún módulo, y no como `anon`;
  - `authenticated` y `service_role` no tienen `insert`, `update` ni `delete`.
- Aislamiento: la configuración, los días propios y las excepciones de la empresa A no se ven
  desde B; un no miembro ve 0 filas.
- Semilla: cada empresa existente tiene su fila de configuración con `ledger_start_year = 2026`,
  y una empresa nueva la recibe por trigger con `default_country_code` tomado de
  `organizations.country_code` (o `AR`) y
  `ledger_start_year = extract(year from private.org_today(org)) - 1` (el test compara contra
  esa expresión, no contra un año fijo).
- Backfill: `Argentina` → `AR`; `méxico` y `mexico` → `MX`; ciudad `CABA` → `AR-C`; un país
  desconocido queda nulo.
- Trigger: una sede creada con `private.resolve_location(org, 'Argentina', 'Rosario')` (lo que
  usan `create_employee` y `update_employee`) nace con `AR`; cambiar el país en texto a "Chile"
  deja `CL` y borra la provincia.
- `save_org_time_off_settings`:
  - funciona con `calendar:edit` y con `absences:edit`;
  - `ledgerStartYear` con solo `calendar:edit` da 42501;
  - `ledgerStartYear` fuera de año actual − 5 … año actual da 22023;
  - con `view` da 42501, y desde otra empresa también.
- `upsert_org_holiday`:
  - sede de otra empresa o archivada → rechazada;
  - duplicado misma fecha y sede → `holiday_exists`;
  - nombre largo y fecha fuera de rango → 22023;
  - el tope anual funciona.
- `set_holiday_override`:
  - sobre un `holiday` → 22023;
  - sobre un `non_working` funciona;
  - con null se borra;
  - feriado inexistente → P0002.
- `set_location_region`:
  - subdivisión inexistente o de otro país → rechazada;
  - funciona con `payroll:edit` y con `absences:edit`;
  - con `records:edit` falla.
- Auditoría: cada escritura deja su fila en `audit_log`.
- `00_security_lint` sigue en verde **sin excepciones nuevas**.

### T4. Datos de feriados de Argentina y proceso anual — esfuerzo medio (después de T1 y T3; en paralelo con T5)

**Archivos exclusivos:**

- `supabase/holidays/AR.json`: fuente de verdad.
  - 2026 confirmado, y 2027 y 2028 provisorios por reglas (ver "Datos de referencia" y el
    horizonte de la decisión 2).
  - 2025, solo si se verifica. No hace falta para el saldo: `ledger_start_year` de las empresas
    existentes es 2026 (decisión 18). Si el usuario elige 2025, 2025 pasa a ser obligatorio.
  - Provinciales con fuente oficial, si se encuentran.
  - Cada fecha con `key` estable (`<año>-<slug>`) y, si corresponde, `checkIgnore` con el motivo
    (decisión 3).
- `supabase/holidays/README.md`: el proceso anual paso a paso, las fuentes oficiales a mirar
  (Boletín Oficial, normativa de argentina.gob.ar, boletines provinciales) y cómo pasar una fecha
  a confirmada.
- `scripts/holidays-data.ts`: lectura y validación del JSON con zod; tipos compartidos.
- `scripts/holidays-sql.ts`:
  - genera una migración que **sincroniza** cada (país, año) pedido
    (`--country AR --years 2026,2027,2028`):
    `insert ... on conflict (country_code, coalesce(subdivision_code, ''), key) do update` y
    `delete` de las filas de ese país y año cuya `key` ya no está en el JSON
    (un provisorio que se corrige o se saca no queda colgado; sus excepciones se borran en
    cascada);
  - los strings van con comillas simples duplicadas, y el zod de `holidays-data.ts` rechaza
    caracteres de control en nombres y referencias;
  - con `--out` escribe el archivo; sin `--out` lo nombra con el mayor entre la fecha UTC del
    momento y la última migración de `supabase/migrations` más un segundo (decisión 3). Con
    `--out`, falla si el timestamp no es mayor que el de la última migración existente (salvo
    que el archivo ya exista y se esté regenerando). La semilla de B17 se genera con
    `--out supabase/migrations/20270104000100_holidays_seed_ar.sql`;
  - el archivo generado empieza con "generado por scripts/holidays-sql.ts; no editar a mano".
- `scripts/holidays-check.ts`:
  - compara el JSON de AR con ArgentinaDatos (`/v1/feriados/{año}`); el de otros países, con
    Nager (`/api/v4/Holidays/{CC}/{año}`);
  - ignora las diferencias conocidas de la decisión 3 (`checkIgnore` y trasladables movidos por
    regla cuyo `originalDate` coincide con la fuente);
  - timeout de 10 s, tope de 256 KB por respuesta, validación con zod;
  - salida en markdown;
  - código de salida 0 sin diferencias, 2 con diferencias y 1 si falló la consulta (en ese caso no
    se toca ningún issue);
  - cuenta como diferencia que al JSON de AR le falte el año siguiente al actual (horizonte de la
    decisión 2);
  - **nunca escribe en la base**.
- `scripts/holidays.test.ts`:
  - el JSON es válido: fechas reales, sin duplicados, `key` única y con el año de la fecha,
    nombres es/en y `sourceRef` en lo confirmado;
  - lo provisorio de 2027 y 2028 coincide con `argentinaRuleHolidays`;
  - el SQL generado es determinístico (snapshot de un año chico) y trae el `delete` de
    sincronización;
  - las 24 regiones de `src/lib/holidays/regions.ts` coinciden con las que siembra
    `20270104000000_holidays.sql` (lee el archivo);
  - el comparador con respuestas falsas: una diferencia real da 2, Jueves Santo con
    `checkIgnore` y un trasladable movido por regla dan 0;
  - el horizonte, con la fecha inyectada: en 2028 con el JSON hasta 2028 da 2; en 2027, 0;
  - el nombre de la migración, con la fecha y la lista de archivos inyectadas: si la última
    migración es posterior a la fecha del momento, el nombre es esa más un segundo; `--out` con un
    timestamp menor o igual que la última migración falla.
- `supabase/migrations/20270104000100_holidays_seed_ar.sql`: generada con el script.
- `supabase/tests/database/b17_holidays_seed.test.sql`:
  - 2026 trae el 9/11 nacional, el 10/11 en `AR-C` y `AR-X`, y el 11/11 en `AR-B`;
  - los puentes del 23/3, 10/7 y 7/12 son `non_working` y `tourist`;
  - el 2/4 tiene Malvinas (`holiday`) y Jueves Santo (`non_working`);
  - todo 2027 y 2028 es `provisional`.
- `.github/workflows/holidays-watch.yml`:
  - `schedule: '0 12 * 9-12,1-3 1'` y `workflow_dispatch` (sin disparadores de PR);
  - `permissions: contents: read, issues: write`;
  - acciones fijadas por SHA;
  - corre el check; con código 2 crea o edita con `gh issue` un único issue abierto con la
    etiqueta `holidays` (la crea con `gh label create holidays --force` si no existe); con 0 no
    hace nada; con 1 falla el job sin tocar issues;
  - el contenido externo va escapado dentro de una tabla, con las `@` neutralizadas.
- `package.json`: scripts `holidays:sql` y `holidays:check`.

**Criterio de aceptación:** cada fecha confirmada tiene su norma en `sourceRef`, verificada en el
Boletín Oficial antes del merge. Es un paso humano: el agente deja la lista de lo que no pudo
verificar, y eso queda `provisional`.

### T5. Migración de convenios y pgTAP — esfuerzo alto, no bajar (después de T3; en paralelo con T4)

**Archivos exclusivos:**

- `supabase/migrations/20270104001000_labor_agreements.sql`
- `supabase/tests/database/b17_labor_agreements.test.sql`
- `scripts/org-lifecycle.ts`: `labor_agreements`, `labor_agreement_days`,
  `employee_labor_agreements` y `labor_agreement_defaults` en `EXPORT_TABLES` (T3 ya mergeada:
  no hay choque)

**Contenido** (parte B del modelo de datos):

- enums;
- helpers de validación (y `private.can_read_labor_agreements` con `grant execute` a
  `authenticated`, porque la usan las políticas);
- `labor_agreements`, `labor_agreement_days`, `employee_labor_agreements` y
  `labor_agreement_defaults`;
- semilla y trigger del convenio LCT;
- `counts_as_worked`;
- `kind` de los ajustes;
- RPCs de la parte B (permiso antes que cualquier validación);
- reemplazo de `upsert_absence_type`, **partiendo del texto vigente en `develop`**: si B14 ya
  está, se conservan `selfService`, `minNoticeDays` y su chequeo, y se suma `countsAsWorked`
  (como esta migración corre después de las `20270101…` de B14 en `db reset` y en staging, es la
  versión que queda);
- drop y create de `add_absence_balance_adjustment`;
- `private.employee_agreement`, y `create or replace` de `private.employee_days_off` para sumar
  los días del gremio y `non_working_days_off` con el convenio de cada fecha (decisión 24).

**Fixtures:** como en T3, filas propias en `holidays` con fechas de 2099; no depende de la
semilla de T4, que corre en paralelo.

**Tests pgTAP:**

- Paridad con `resolve.test.ts` de T2 (casos de la T0):
  - `private.employee_agreement` respeta la asignación vigente al 31/12;
  - el área gana sobre la sede, y la sede sobre la empresa;
  - un convenio null vuelve al predeterminado;
  - una persona de otra empresa devuelve `null`.
- `private.employee_days_off`:
  - suma el Día del Bancario solo a quien tiene ese convenio;
  - con `non_working_days_off = true` devuelve los no laborables aunque la empresa no los
    observe;
  - con un cambio de convenio a mitad del rango, cada fecha usa el convenio de esa fecha.
- Semilla:
  - cada empresa tiene un solo convenio `law` con los tramos exactos LCT, aviso 30, ventana
    10-01 a 04-30, vencimiento 05-31, arrastre 0,3333 y lunes a viernes;
  - su predeterminado de empresa apunta a él;
  - una empresa nueva recibe lo mismo.
- RLS: se lee con `absences:view`, `payroll:view` o `records:view` (sin error de permiso sobre
  `private.can_read_labor_agreements`); con solo `calendar:view` da 0 filas; desde otra
  empresa, también 0.
- `upsert_labor_agreement`:
  - rechaza tramos sin 0, desordenados, repetidos, más de 10, días que no son múltiplo de 0,5,
    unidad inválida o jsonb gigante;
  - rechaza `02-30` y `02-29`;
  - versión vieja → `stale_version`;
  - con `payroll:edit` falla.
- `archive_labor_agreement`: un convenio en uso (predeterminado, asignación vigente o futura) da
  `agreement_in_use`.
- `save_labor_agreement_days`: reemplaza el año; rechaza fechas de otro año, más de 20, o un
  convenio de otra empresa.
- `assign_labor_agreement`:
  - un id de otra empresa en la lista hace fallar todo, sin escrituras parciales;
  - un convenio archivado → rechazado;
  - la misma fecha hace upsert;
  - null vuelve al predeterminado;
  - funciona con `records:edit`;
  - más de 500 → 22023.
- `set_labor_agreement_default`: el de empresa no se puede borrar; sede o área de otra empresa →
  rechazada; convenio archivado → rechazado.
- `upsert_absence_type`: acepta `countsAsWorked`, las claves viejas siguen funcionando (también
  las de B14, si está) y una desconocida falla.
- `add_absence_balance_adjustment`:
  - existe **una sola** firma (`pg_proc`);
  - acepta `p_kind`;
  - las filas viejas quedaron `opening`.
- Auditoría de cada RPC, sin `notes` en la metadata.
- `00_security_lint` en verde.

### T5b. Feriados en las funciones de B14 — esfuerzo alto, no bajar (condicional; después de T5, en paralelo con T6)

**Por qué es una migración aparte.** El prefijo de B14 (`20270101…`) es anterior al de B17.

- El CI arma la base con `supabase db reset`, que aplica **todas** las migraciones por fecha: las
  de B14 corren antes que las de B17 **sin importar quién se mergee primero**. Por eso ninguna
  migración `20270101…` puede usar objetos de B17 (`private.org_days_off`, `counts_as_worked`,
  `kind`): en `db reset` todavía no existen.
- Staging aplica con `db push --include-all`, que ordena por fecha **solo lo pendiente**. Si B17
  ya está aplicado y B14 se mergea después, las `20270101…` de B14 corren en staging **después**
  de las de B17. El orden real difiere entre CI y staging.
- Consecuencia: toda función que redefinen los dos bloques (`upsert_absence_type`) tiene que
  quedar con su versión final en un archivo que ordene después de los dos. Si no, CI y staging
  terminan con versiones distintas: una sin `countsAsWorked` y otra sin `selfService`.

Por eso, lo que hace que las funciones de B14 cuenten feriados, y la versión combinada de lo que
redefinen los dos, vive siempre en `20270104002000_b14_holidays_balance.sql`, y lo escribe el
bloque que se mergee segundo:

- **si B14 ya está en `develop`,** lo hace esta tarea (y `upsert_absence_type` ya queda combinada
  en T5, que corre después de B14 en los dos entornos);
- **si B17 va primero,** esta tarea no corre. La rama de B14 suma esa migración con ese nombre
  (el coordinador le habilita ese nombre fuera de su prefijo) y los mismos tests. Además, esa
  migración es la que redefine `upsert_absence_type` con `selfService`, `minNoticeDays` **y**
  `countsAsWorked`; la versión que B14 tenga en sus `20270101…` queda pisada por la de T5 en
  `db reset` y por esta en los dos entornos.

La T0 deja escrito cuál de los dos casos aplica.

**Archivos exclusivos:**

- `supabase/migrations/20270104002000_b14_holidays_balance.sql`;
- `supabase/tests/database/b17_b14_holidays.test.sql`.

**Qué hace:**

- El plan de B14 ya declara `private.add_business_days(p_org uuid, p_from date, p_n int)`, con
  `p_org` sin uso hasta B17. La T5b la redefine (`create or replace`, misma firma) para que
  saltee fines de semana y `private.org_days_off(p_org, …)` con la región por defecto de la
  empresa (`p_location` nulo: el plazo es del aprobador, no de una sede). Si la T0 encuentra que
  B14 se implementó con la firma vieja `(p_from date, p_n int)`, que no recibe la empresa, la
  T5b crea la variante con `p_org`, redefine las funciones de B14 que la llaman (la T0 las
  lista) y borra la de dos parámetros si queda sin usos. Sin `grant` nuevo, con `revoke`
  explícito.
- Extiende la RPC `vacation_balance_inputs` de B14 (devuelve `jsonb`, así que sumar claves no
  cambia el tipo de retorno y no hace falta `drop`) para que devuelva además lo que necesita
  `vacationLedger`:
  - las reglas del convenio de cada período (sin `notes`);
  - los ajustes con `kind`;
  - `ledger_start_year`;
  - las ausencias del rango del ledger (desde el 1/1 de `ledger_start_year`, no solo las del
    año) de los tipos que descuentan saldo o con `counts_as_worked = false`;
  - los días libres de la persona en ese rango (`private.employee_days_off`).

  Mantiene el mismo chequeo (uno mismo, jefe vinculado, aprobador vigente o `absences:view`) y
  los mismos `grant`.

- Si B14 tiene el aviso "lunes o el siguiente hábil" en SQL, lo pasa a contar feriados; si
  está en TypeScript, lo cambia la T7.

**Tests:**

- un plazo de escalación que cruza un feriado nacional termina un día hábil después;
- un feriado de la empresa también se saltea; uno de otra empresa, no;
- las funciones de B14 que calculan plazos usan la variante con `p_org` (ningún uso de la de dos
  parámetros, si se borró);
- `vacation_balance_inputs` sigue sin devolver datos de otra persona ni de otra empresa, y trae
  las claves nuevas;
- `00_security_lint` en verde.

### T6. Servidor de feriados y convenios — esfuerzo medio (después de T1, T2, T3 y T5; en paralelo con T5b)

**Archivos exclusivos:**

- `src/lib/holidays/{schemas,queries,hooks}.ts`
- `src/lib/holidays.functions.ts`
- `src/server/holidays/service.ts`
- `src/lib/labor-agreements/{queries,hooks}.ts`; suma los schemas de inputs a `schemas.ts`
- `src/lib/labor-agreements.functions.ts`
- `src/server/labor-agreements/service.ts`
- `src/server/time-off/context.ts` y `context.test.ts`
- códigos de error nuevos (`holiday_exists` → 409, `agreement_in_use` → 409), si la T0 lo
  confirma: `src/lib/people/types.ts` (`PEOPLE_ERROR_STATUS`), `src/server/people/errors.ts`
  (`mapDbError`) y su `errors.test.ts`, y `src/locales/{es,en}/people.ts` (`errors.*`, claves
  nuevas)

**`src/server/time-off/context.ts`**

- `buildTimeOffContext(rows)`: **pura**. Recibe las filas ya leídas y devuelve dos helpers:
  - `daysOffFor(employeeId)`: usa T1; para cada fecha aplica el convenio vigente en esa fecha
    (decisión 13). Agrupa por combinación (región, sede, convenio) para no armar un conjunto por
    persona;
  - `agreementFor(employeeId, on)`: usa T2;
  - `missingCatalog(employeeId, from, to)`: años del rango sin ninguna fila del catálogo para el
    país de esa persona (origen del aviso `holidays_missing`, decisión 2).
- `loadTimeOffContext(ctx, {employeeIds?, from, to})` lee las filas con el token del usuario y
  llama a `buildTimeOffContext`:
  - el roster (o la parte pedida) y las sedes con región;
  - la configuración;
  - el catálogo de los países y subdivisiones necesarios en el rango;
  - los días de la empresa y las excepciones;
  - los convenios, predeterminados, asignaciones y días del gremio.
- Es el punto de reuso para B18 y el ICS de B8, que leen con el token de RR.HH. El portal de B14
  **no** puede usar el loader (el empleado no lee convenios por RLS): arma las mismas filas con
  `vacation_balance_inputs` (T5b) y llama a `buildTimeOffContext`.

**Server functions:** las de la sección del modelo de datos. Las plantillas se sirven desde
`templates.ts`. `createAgreementFromTemplateFn` arma el payload y llama a `upsert_labor_agreement`.

**Tests:**

- `context.test.ts`, con filas falsas:
  - precedencia del convenio;
  - fallback de región;
  - una sede sin código usa la provincia por defecto de la empresa;
  - un cambio de convenio a mitad de rango cambia los días del gremio desde esa fecha;
  - una sede de un país sin catálogo, o un año sin filas, da `missingCatalog`.
- Las server functions sin permiso responden 403.

### T7. Saldo v2 en Ausencias — esfuerzo medio-alto (después de T6, y de T5b si corrió; en paralelo con T8 y T10)

**Archivos exclusivos:**

- `src/server/absences/service.ts`
- `src/lib/absences.functions.ts`
- `src/lib/absences/{types,schemas,queries,hooks}.ts`
- `src/lib/absences/vacation-balance.ts` y su test
- `src/components/absences/{balances,absence-dialog,shared,record-absences}.tsx`
- `src/routes/dashboard.absences.tsx`: precarga y filtros de la tabla de saldos con la forma
  nueva (no agrega rutas)
- `src/components/settings/absence-types-section.tsx`: interruptor "Cuenta como trabajado"
  (`countsAsWorked`, decisión 16)
- `src/locales/{es,en}/absences.ts`
- si corrió la T5b: los archivos del portal de B14 que llaman a `vacationBalance` (los fija la
  T0; mientras T7 corre, nadie más los toca)

**Servidor**

- `getVacationBalances` usa `loadTimeOffContext` + `vacationLedger`.
  - Devuelve, por persona y período: convenio (nombre y `needsReview`), unidad y las columnas
    del ledger, y los avisos `holidays_missing` y de tipo de contrato (decisiones 2 y 27).
  - Admite `year` (período) y `employeeId`.
  - El ledger corre siempre desde `ledger_start_year` hasta `year + 1`, sin saltear períodos
    (decisión 19). Las ausencias se leen desde el 1/1 de `ledger_start_year` (no solo las que
    empiezan en el año), incluidas las de tipos con `counts_as_worked = false`.
- `previewAbsenceDays` hace la vista previa de la decisión 20:
  - rango ≤ 366 días;
  - excluye la ausencia que se está editando si viene `absenceId`;
  - lee solo los datos de esa persona (`employeeIds: [id]`);
  - devuelve el saldo y "días que descuenta" solo con `absences:view`.
- `upsertAbsenceType` pasa `countsAsWorked`, y `AbsenceType` lo suma.

**Medición en el Worker (verificar; no es opcional):**

- Con una empresa sintética en el stack privado (2.000 personas, 3 períodos, unas 30 ausencias
  por persona), medir `getVacationBalancesFn` y `previewAbsenceDaysFn` en `vite build` +
  `wrangler dev` (o en staging con `observability` y `wrangler tail`): tiempo de CPU y cantidad
  de subrequests por pedido.
- Umbral: lo que fije la T0 contra el límite vigente de Workers (hoy, según el repo, 10 ms de CPU
  y 50 subrequests en Free; verificar en la documentación de Cloudflare al hacer la tarea).
- Si no entra: la tabla de saldos se pide por área o paginada (por ejemplo, 50 personas), y se
  anota en `PENDIENTES-USUARIO.md` que hace falta Workers Paid. El reporte incluye los números.

**`vacation-balance.ts`**

- Se quedan `calendarDays`, `weekdaysBetween`, `wholeYears` y `absenceDays` (la usa `dayCount`
  de `shared.tsx` para la lista).
- Se borran `tierDays`, `vacationBalance` y `checkAgainstBalance` cuando no tengan usos. El test
  dorado de T2 ya cubre lo que probaban.
- Si B14 ya está, su saldo del portal pasa a `vacationLedger` con los datos nuevos de
  `vacation_balance_inputs` (T5b), y recién después se borra `vacationBalance`.

**Pantallas**

- **Tabla de saldos:**
  - columnas: Período, Convenio, Unidad, Corresponden, Arrastre (con su unidad), Ajustes,
    Tomados, Vencidos, Saldo y Vence el;
  - marcas "proporcional (arts. 151 y 153)", "adelanto", "convenio a revisar", "sin arrastre
    automático (hay un ajuste manual)", "vencerían el 31/5 si no se usan" y "revisar: tipo de
    contrato";
  - si el tramo del ledger supera 8 períodos, la sugerencia de adelantar el año de inicio
    (decisión 19);
  - texto nuevo `absences.balances.assumptionsByAgreement` en lugar de `assumptions`.
  - En móvil (375 px) la tabla queda dentro de `overflow-x-auto`, como hoy, con Período, Saldo y
    Vence el a la izquierda para que se vean sin desplazar.
- **Diálogo de ajuste:** suma el tipo (Corrección, Arrastre manual, Saldo inicial) con una ayuda
  corta.
- **Diálogo de ausencia:**
  - usa `usePreviewAbsenceDays` con debounce de 300 ms;
  - muestra los días que descuenta con su unidad, los feriados del rango y los avisos
    (`absences.warnings.<código>`, incluido `holidays_missing`);
  - mientras carga, deja ver lo ya escrito; si la vista previa falla, muestra el error con
    `peopleErrorCode` y no bloquea guardar (el servidor igual valida);
  - la confirmación de "excede el saldo" queda como está.
- **Legajo:** saldo por período de la persona y una línea con su régimen (convenio y provincia).
- **Tipos de ausencia (Ajustes):** interruptor "Cuenta como trabajado" con la ayuda "Apagalo para
  faltas injustificadas o suspensiones: se restan de los días trabajados del art. 151".
- Estados vacíos: sin períodos (persona que ingresa después del año pedido) → "Todavía no tiene
  vacaciones de este período".

**Criterios de aceptación:**

- Una persona con LCT y sin ausencias tiene el mismo derecho que antes.
- El caso de la decisión 17 (ajuste de +5, febrero y noviembre) muestra 4 en el período 2026.
- Una vacación de enero de 2027 descuenta del período 2026.
- Para un bancario de 16 años, la vista previa cuenta días hábiles sin feriados.
- Quien tiene `records:edit` sin `absences:view` sigue sin ver el diálogo ni los saldos (como
  hoy), y si llama a `previewAbsenceDaysFn` directo recibe saldo nulo.
- La medición en el Worker está en el reporte, con los números.

### T8. Ajustes: feriados y sedes — esfuerzo medio (después de T6; en paralelo con T7 y T10)

**Archivos exclusivos:**

- `src/components/settings/holidays-section.tsx` (nuevo)
- `src/components/settings/location-region-select.tsx` (nuevo): selector de país y provincia de
  una sede, compartido por las dos secciones
- `src/components/settings/structure-section.tsx`: prop nueva `canEditRegion`
- `src/routes/dashboard.settings.tsx`: montar la sección "Feriados" y pasar `canEditRegion`
- `src/locales/{es,en}/holidays.ts` (namespace nuevo)
- `src/locales/{es,en}/settings.ts`: claves nuevas de la sede

**Contenido de la sección "Feriados":**

- selector de año y de región (una sede, o una provincia);
- lista con marcas: nacional, provincial, empresa, gremio; feriado o no laborable; provisorio;
- interruptor "dar libres los días no laborables";
- excepción por fecha (solo en `non_working`);
- alta, edición y baja de días propios, con sede opcional;
- aviso si un día propio repite una fecha del catálogo;
- país y provincia por defecto para quien no tiene sede;
- **sedes y provincia:** lista de sedes con `location-region-select` y el contador "N sedes sin
  provincia" (datos de `listLocationRegionsFn`). Así alguien con solo `absences:edit`, que no ve
  "Estructura", puede completarlas.
- Estados vacíos y de error: año sin catálogo ("Todavía no hay feriados cargados para 2029: se
  cargan con cada actualización del catálogo"), país sin datos ("Solo hay feriados de Argentina;
  cargá los días como propios") y el error de cada acción con `peopleErrorCode` (incluido
  `holiday_exists`).
- Nombres de países con `Intl.DisplayNames` en el idioma de la pantalla (sin dependencias
  nuevas); provincias con el nombre de `holiday_regions`.
- En móvil (375 px), la lista y los formularios en una sola columna.

**En "Estructura":** por sede, el mismo `location-region-select` (editable con `canEditRegion`) y
el contador "N sedes sin provincia".

**Permisos de pantalla:** la sección "Feriados" se ve con `calendar:view` o `absences:view`, y se
edita con `calendar:edit` o `absences:edit`. La provincia de una sede la edita quien tiene
`payroll:edit` o `absences:edit` (`canEditRegion`), desde cualquiera de las dos secciones.

### T9. Ajustes: convenios y legajo — esfuerzo medio (después de T7 y T8)

**Archivos exclusivos:**

- `src/components/settings/labor-agreements-section.tsx` (nuevo)
- `src/components/labor-agreements/agreement-editor.tsx`
- `src/components/labor-agreements/tiers-editor.tsx`
- `src/components/labor-agreements/agreement-days-editor.tsx`
- `src/components/labor-agreements/assign-dialog.tsx`
- `src/components/labor-agreements/employee-regime-card.tsx`
- `src/routes/dashboard.settings.tsx`: montar la sección; va después de T8
- `src/routes/dashboard.records.tsx`: montar la tarjeta con una línea, entre `RecordProbation` y
  `RecordAbsences` (no dentro de `RecordAbsences`, que devuelve `null` sin `absences:view`). Si
  B22 ya unificó el legajo, va en `summary-tab.tsx` (lo fija la T0). Choca con B19 y B22: el
  coordinador serializa.
- `src/locales/{es,en}/laborAgreements.ts` (namespace nuevo)

**Sección "Convenios y vacaciones":**

- **Lista:** tipo, código, personas por origen y marca "a revisar" con sus fuentes.
- **Alta desde plantilla.**
- **Editor:**
  - tramos con unidad por tramo;
  - reglas con ayudas legales cortas ("Ley 27.802: aviso de 30 días");
  - notas.
- **Días del gremio por año:** propone los de la plantilla.
- **Predeterminados:** de la empresa, por área y por sede.
- **Asignación masiva:** filtro por área o sede, selección múltiple (hasta 500 por vez) y fecha
  de vigencia; campo de categoría con la ayuda de la decisión 26 ("no cargues afiliación
  sindical").
- **Aviso antes de guardar:** "cambia los saldos de N personas".
- **Aviso por área:** el predeterminado por área se aplica también a los períodos pasados de quien
  hoy está en esa área (decisión 13); para fijar el pasado, asignar a la persona.

**Permisos de pantalla:** la sección se ve con lectura de convenios (`absences`, `payroll` o
`records` en `view`); editar convenios, días del gremio y predeterminados pide `absences:edit`;
la asignación masiva, `absences`, `records` o `payroll` en `edit`.

**Tarjeta del legajo:** convenio resuelto con su origen, historial, y "cambiar desde [fecha]"
para quien puede asignar. Se ve con lectura de convenios, aunque la persona no tenga
`absences:view`.

**Estados vacíos y móvil:** sin convenios propios → "Todas las personas usan la Ley de Contrato
de Trabajo (predeterminado)"; plantilla "a revisar" → banda con las fuentes; en 375 px el editor
de tramos pasa a una columna.

### T10. Calendario e Inicio — esfuerzo medio (después de T6; en paralelo con T7, T8 y T9)

**Archivos exclusivos:**

- `src/routes/dashboard.calendar.tsx`
- `src/lib/calendar/{types,queries,hooks}.ts`, si hace falta
- `src/lib/home-news.ts`, `src/lib/weekly-news.ts` y sus tests
- `src/server/calendar/service.ts`
- `src/locales/{es,en}/calendar.ts`
- `src/locales/{es,en}/home.ts`

**Calendario:**

- fuente nueva `holiday` en `TYPE_META`, que no es editable: `EDITABLE_TYPES` excluye
  `holiday` además de `absence`;
- filtro "Feriados" y selector de sede ("Todas las sedes" por defecto);
- etiquetas:
  - nacional, sin etiqueta extra;
  - provincial o de sede, con el nombre de las sedes;
  - día del gremio, con el nombre del día;
  - "provisorio" cuando corresponde.

**Inicio:** la noticia semanal suma los feriados y días no laborables de la semana. Categoría
nueva `holidays` en `NewsCategory` (`weekly-news.ts`) y en `NEWS_CATEGORY_MODULES`
(`home-news.ts`) con `home`, `calendar` y `absences`. Muestra los nacionales y los provinciales o
de sede con el nombre de las sedes donde rigen (como el Calendario con "Todas las sedes"). Se
calcula en el servidor con la zona horaria de la empresa, como hoy; `getHomeNews` lee el catálogo
y los días de la empresa solo si la categoría está habilitada.

**Tests:** el armado de la semana con feriados, el filtro por sede, que `holiday` no aparece entre
los tipos editables y que la categoría `holidays` respeta `NEWS_CATEGORY_MODULES`.

### T11. Prueba de punta a punta — esfuerzo medio

Con la empresa de demo y los tres perfiles del brief:

1. **Feriados:**
   - completar la provincia de dos sedes (CABA y Córdoba);
   - ver el 10/11/2026 solo en esas sedes en el Calendario;
   - cargar un día propio para una sede;
   - con una persona con un convenio propio en días hábiles (no Bancarios: ese convenio da libres
     los no laborables siempre), ver que con "dar libres los no laborables" encendido el 7/12/2026
     no cuenta en la vista previa, y que al apagarlo **pasa a contar** como día hábil.
2. **Convenios:**
   - crear Bancarios desde la plantilla y asignarlo a una persona de 16 años de antigüedad;
   - la vista previa de una vacación del 30/11 al 11/12/2026 tiene que dar **8 días hábiles**: 10
     de lunes a viernes menos el 7/12 (no laborable, libre para Bancarios) y el 8/12 (feriado);
   - poner un predeterminado por área y comprobar el origen en el legajo.
3. **Saldo:**
   - una persona con LCT tiene el mismo derecho que antes;
   - el caso de la decisión 17 (ajuste de +5, 10 días en febrero y 5 en noviembre de 2026) da 4;
   - una vacación de enero de 2027 descuenta de 2026;
   - forzar la fecha al 1/6/2027 en el test del servidor (no en la UI) y ver el arrastre y el
     vencido; con la fecha en el 15/5/2027, el período 2026 sigue abierto y sin vencidos;
   - un ajuste `opening` suprime el arrastre y la tabla lo marca.
4. **Permisos:**
   - un miembro con solo `calendar:view` ve los feriados y no ve convenios;
   - uno con `records:edit` sin `absences:view` ve la tarjeta de régimen en el legajo, asigna
     convenios desde ahí y no ve saldos ni la pestaña de ausencias;
   - uno con solo `absences:edit` completa la provincia de una sede desde la sección "Feriados";
   - las llamadas directas a server functions sin permiso dan 403.
5. **Móvil:** Ajustes (Feriados y Convenios), la tabla de saldos y el diálogo de ausencia en 375 px,
   sin errores en la consola.

### T12. Revisión de seguridad — dos agentes en paralelo, esfuerzo alto (no bajar)

**Enfoque 1, base y permisos:**

- `holidays` y `holiday_regions` no tienen ningún camino de escritura (grants, políticas,
  funciones) y no se leen como `anon`;
- aislamiento de todas las tablas por empresa;
- la matriz de permisos de cada RPC (incluido `ledgerStartYear` solo con `absences:edit`);
- `assign_labor_agreement` con ids mezclados de otra empresa;
- FKs compuestas a sedes, áreas y convenios;
- el reemplazo de `upsert_absence_type` no aflojó ningún chequeo y conserva las claves de B14 si
  está;
- no quedó un overload viejo de `add_absence_balance_adjustment`;
- las funciones de la decisión 24 y los helpers de `private`: `revoke` explícito de `PUBLIC`
  (`has_function_privilege` de `authenticated` y `anon` en falso), filtro por `p_org` con sedes y
  personas de otra empresa, y que solo `private.can_read_labor_agreements` tenga `grant` a
  `authenticated`;
- si corrió la T5b: la `vacation_balance_inputs` redefinida mantiene el mismo chequeo (uno
  mismo, jefe vinculado, aprobador vigente o `absences:view`) y los mismos `grant`, y no
  devuelve datos de otra persona ni de otra empresa; las dos variantes de
  `private.add_business_days` siguen sin `grant`;
- `previewAbsenceDaysFn` no devuelve saldos sin `absences:view`;
- las políticas con `private.is_member` (no exigen MFA a owner o admin): confirmar que solo
  exponen datos no sensibles;
- datos personales (decisión 26): ningún campo de afiliación sindical, `notes` fuera de
  `audit_log`, las tablas nuevas en la exportación de la empresa;
- límites de tamaño de jsonb y arrays;
- `00_security_lint` sin excepciones nuevas.

**Enfoque 2, datos externos y CI:**

- `holidays-check.ts`: timeouts, topes de tamaño, validación, ninguna escritura, nada se evalúa;
- el workflow:
  - permisos mínimos y acciones fijadas por SHA;
  - no corre en PRs de forks;
  - escapa el cuerpo del issue (HTML o markdown en nombres que vienen de la API, menciones,
    links);
- el SQL generado escapa los strings, para que un nombre del JSON no pueda inyectar SQL en la
  migración, y el `delete` de sincronización solo toca el país y los años pedidos;
- el JSON solo cambia por PR revisado.

### T13. Cierre — coordinador

1. Correr todos los checks, más `db reset`, `test db` y `db lint`.
2. Actualizar la documentación:
   - `docs/DATA.md`: tablas, la excepción de tablas globales, reglas del período vacacional,
     corrección del texto del art. 151 y proceso anual de feriados;
   - `docs/AUTH.md`: permisos de convenios y feriados;
   - `docs/plan/README.md`: fila de B17;
   - `docs/plan/B8-integraciones.md`: la parte A, decisión 3, pasa a decir "reemplazada por
     B17";
   - `docs/plan/fuentes-externas.md`: fila de ArgentinaDatos y Nager;
   - `PENDIENTES-USUARIO.md`: cerrar el ítem de feriados de B13 D, sumar lo "a revisar" de las
     plantillas y, si la medición de T7 no entró en Workers Free, el pase a Workers Paid.
3. Abrir el PR, mergear y hacer el smoke test en staging.

## Datos de referencia para T4 (verificar cada fecha en el Boletín Oficial antes de confirmarla)

**2026 (confirmado; salvo lo marcado, sale de ArgentinaDatos y de las normas citadas):**

| Fecha       | Nombre                              | Tipo y categoría       | Alcance         | Norma              |
| ----------- | ----------------------------------- | ---------------------- | --------------- | ------------------ |
| 1/1         | Año Nuevo                           | feriado fijo           | nacional        | Ley 27.399         |
| 16/2 y 17/2 | Carnaval                            | feriado fijo           | nacional        | Ley 27.399         |
| 23/3        | Puente turístico                    | no laborable turístico | nacional        | Res. JGM 164/2025  |
| 24/3        | Día de la Memoria                   | feriado fijo           | nacional        | Ley 27.399         |
| 2/4         | Malvinas                            | feriado fijo           | nacional        | Ley 27.399         |
| 2/4         | Jueves Santo                        | no laborable fijo      | nacional        | Ley 27.399         |
| 3/4         | Viernes Santo                       | feriado fijo           | nacional        | Ley 27.399         |
| 1/5         | Día del Trabajador                  | feriado fijo           | nacional        | Ley 27.399         |
| 25/5        | Revolución de Mayo                  | feriado fijo           | nacional        | Ley 27.399         |
| 15/6        | Güemes (original 17/6)              | feriado trasladable    | nacional        | Ley 27.399, art. 6 |
| 20/6        | Belgrano                            | feriado fijo           | nacional        | Ley 27.399         |
| 9/7         | Independencia                       | feriado fijo           | nacional        | Ley 27.399         |
| 10/7        | Puente turístico                    | no laborable turístico | nacional        | Res. JGM 164/2025  |
| 17/8        | San Martín                          | feriado trasladable    | nacional        | Ley 27.399         |
| 12/10       | Diversidad Cultural                 | feriado trasladable    | nacional        | Ley 27.399         |
| 9/11        | Visita del papa León XIV            | feriado extraordinario | nacional        | DNU 1103/2026      |
| 10/11       | Visita del papa León XIV            | feriado extraordinario | `AR-C` y `AR-X` | DNU 1103/2026      |
| 11/11       | Visita del papa León XIV            | feriado extraordinario | `AR-B`          | DNU 1103/2026      |
| 23/11       | Soberanía Nacional (original 20/11) | feriado trasladable    | nacional        | Ley 27.399, art. 6 |
| 7/12        | Puente turístico                    | no laborable turístico | nacional        | Res. JGM 164/2025  |
| 8/12        | Inmaculada Concepción               | feriado fijo           | nacional        | Ley 27.399         |
| 25/12       | Navidad                             | feriado fijo           | nacional        | Ley 27.399         |

**2027 (provisorio, por reglas; los puentes todavía no se publicaron):**

- **Fijos:** 1/1; Carnaval 8/2 y 9/2; 24/3; Viernes Santo 26/3; 2/4; 1/5 (sábado); 25/5; 20/6
  (domingo); 9/7; 8/12; 25/12.
- **No laborable:** Jueves Santo 25/3.
- **Trasladables:**
  - 21/6 por el 17/6, que cae jueves;
  - 16/8 por el 17/8, que cae martes;
  - 11/10 por el 12/10, que cae martes;
  - el 20/11 cae sábado: el art. 6 no lo mueve, y la prensa dice que está por definirse.
- **Puentes:** el plazo legal era 50 días antes de fin de año (alrededor del 11/11/2026). No hay
  norma publicada al 2026-12-05.

**2028 (provisorio, por reglas):** lo genera `argentinaRuleHolidays(2028)` (Pascua el 16/4); no
hace falta cargarlo a mano. Existe para que la ventana del período 2027, que llega al 30/4/2028,
no cuente cero feriados (decisión 2).

## Dependencias con otros bloques

- **B14 Autoservicio de ausencias con aprobación** (su plan usa el prefijo `20270101…`, anterior
  al de B17):
  - **Qué consume de B17:**
    - `previewAbsenceDays`: días con unidad, feriados y avisos (aviso previo de 30 días, inicio
      en lunes, ventana, tramo mínimo);
    - el saldo por período.
  - **Funciones que B14 espera que B17 actualice:**
    - B14 espera que B17 sume los feriados a `private.add_business_days` (escalación) y al
      aviso "lunes o el siguiente hábil". El plan de B14 ya declara la función con `p_org`, así
      que alcanza con redefinir el cuerpo (si B14 se implementó con la firma vieja, la T5b
      agrega la variante con `p_org` y cambia a sus llamadores).
    - B14 también arma el saldo del portal con `vacationBalance` de B13, alimentada por su RPC
      `vacation_balance_inputs` (el empleado no tiene `absences:view`).
  - **Orden de migraciones:** el prefijo de B14 es anterior al de B17. `db reset` corre las de
    B14 primero aunque B17 se mergee antes, pero staging (`db push --include-all`) corre después
    las que lleguen después. Lo que hace que B14 cuente feriados, y la versión final de lo que
    redefinen los dos (`upsert_absence_type`), va siempre en
    `20270104002000_b14_holidays_balance.sql` (T5b) o en una migración posterior a las dos, y lo
    escribe el bloque que llegue segundo. Ninguna migración `20270101…` puede usar objetos de
    B17.
  - **Si B14 ya está en `develop` cuando corre B17,** T5 parte de la `upsert_absence_type` de B14
    y corre la **T5b** (esfuerzo alto, después de T5), que:
    - redefine el cuerpo de `private.add_business_days(p_org, p_from, p_n)` (o agrega esa
      variante y cambia a sus llamadores, si B14 quedó con la firma vieja);
    - extiende `vacation_balance_inputs` (jsonb) con las reglas del convenio por período, los
      ajustes con `kind`, `ledger_start_year`, las ausencias del rango del ledger y los días
      libres de la persona (`private.employee_agreement` y `private.employee_days_off`).

    Después, T7 cambia el portal de B14 a `vacationLedger` con `buildTimeOffContext`.

  - **Si B14 va después (orden recomendado en `docs/plan/README.md`),** su TypeScript usa
    directamente `vacationLedger`, `buildTimeOffContext` y la vista previa de B17, y su rama (T4
    de B14) suma la migración
    `20270104002000_b14_holidays_balance.sql` con el contenido de la T5b **más** su
    `upsert_absence_type` combinada (con `countsAsWorked`). El coordinador le habilita ese
    nombre.
  - B17 no siembra tipos de ausencia: el `self_service` que B14 pide para "los tipos que siembre
    B17" no aplica.
  - Archivos que pueden chocar:
    - `src/server/absences/service.ts` y `src/lib/absences/*`;
    - `absence-dialog.tsx`, `balances.tsx`, `record-absences.tsx` y
      `src/components/settings/absence-types-section.tsx` (B14 suma `self_service`, B17
      `countsAsWorked`);
    - las RPCs de ausencias: B17 reemplaza `upsert_absence_type` y
      `add_absence_balance_adjustment`.

    El bloque que llegue segundo arrastra los cambios del otro; lo resuelve su T0.

- **B15 Recibos con firma masiva:**
  - para que los recordatorios no salgan en feriados, usa `private.org_days_off` (o
    `employee_days_off`);
  - si el modelo único de recibo (Decreto 407/2026, cuyo anexo no se leyó) pide el convenio
    aplicable, B15 lo toma de `getEmployeeRegimeFn` (verificar).
- **B16 Plantillas de documentos con PDF y firma:**
  - las variables `convenio` y `categoria_convenio` salen de `getEmployeeRegimeFn` (nombre del
    convenio resuelto y `category`, decisión 25);
  - la "notificación de vacaciones por escrito con 30 días de anticipación" (art. 154) es una
    plantilla natural de B16. B17 le da las variables: período, días, unidad, inicio, fin y
    convenio.
- **B17 → B8 (ICS):** el feed ICS incluye los feriados que el usuario puede ver, usando
  `listCalendarHolidaysFn` o el servicio de T6.
- **B18 Mapa de cobertura del equipo:**
  - su T7 redefine `private.coverage_off_days` (que es de B18) para leer
    `private.employee_days_off`. B17 no la toca. `employee_days_off` es por persona: para un
    equipo grande B18 la llama una vez por persona; si eso pesa, la T0 de B18 puede pedir una
    variante por lote.
  - En la app usa `loadTimeOffContext` / `daysOffFor`.
  - B17 no trae jornada por persona: el descanso semanal sale de `business_weekdays` del
    convenio.
  - Puede chocar en `dashboard.calendar.tsx`.
- **B19 Legajo con línea de tiempo:**
  - los cambios de convenio quedan en `audit_log` (`labor_agreement.assigned`, entidad
    `employee`) y los de región en `location.region_set`;
  - B19 decide si los muestra. B17 no escribe `employment_lifecycle_events` en v1;
  - puede chocar en `dashboard.records.tsx`.
- **B20 Pulsos de onboarding y buddy automático:**
  - para saltear feriados al programar un pulso, usa `private.employee_days_off` (la tabla que
    B20 busca "al implementar" es esta función, no una tabla suelta);
  - la categoría de convenio (decisión 25) queda disponible para su ranking futuro.
- **B21 Passkeys y SSO:** sin relación.
- **B22 Unificación de Legajos y Nómina:**
  - el convenio **no** va en `employees`: vive en `employee_labor_agreements`, con historial;
  - la tarjeta de régimen (`employee-regime-card.tsx`) se monta en la ficha única de B22
    (`src/components/person/tabs/summary-tab.tsx`), y se edita desde la tarjeta con fecha de
    vigencia, no desde `EmployeeEditDialog`;
  - si B22 fusiona los módulos `payroll` y `records`, las listas de permisos de B17 siguen su
    mapeo (lo fija la T0 del bloque que vaya segundo);
  - si B22 agrega "fecha de antigüedad reconocida", `vacationEntitlement` la usa como
    `seniorityStart`;
  - el plan de B22 ya refleja esta sección (convenio en `employee_labor_agreements`, tarjeta en
    `summary-tab.tsx`, sin tocar `EmployeeEditDialog`);
  - puede chocar en `structure-section.tsx`, `dashboard.records.tsx` (T9 monta ahí la tarjeta) y
    `dashboard.settings.tsx`.
- **`dashboard.settings.tsx`:** también lo pueden tocar B14, B16, B20 y B21. Cada bloque monta su
  sección con un cambio chico; el coordinador resuelve el merge.

## Verificación (además de la T11)

- `bun run typecheck`, `bun run lint`, `bunx vitest run`, `bun run format:check` y
  `bun run build`.
- En el stack privado: `db reset`, `test db` (con todos los tests anteriores en verde) y
  `db lint --schema public,private`.
- Con `bun run holidays:check -- --country AR --years 2026,2027`, consultado el 2026-12-05
  contra ArgentinaDatos:
  - sin las reglas de "diferencias conocidas" (decisión 3) aparecerían: en 2026, Jueves Santo
    (2/4) y las fechas de subdivisión del 10 y 11/11, que ArgentinaDatos no trae; en 2027,
    Jueves Santo (25/3) y los trasladables movidos por regla (21/6, 16/8 y 11/10), que
    ArgentinaDatos deja en su fecha original;
  - con esas reglas, los dos años tienen que dar **cero diferencias** (código 0). Una diferencia
    nueva (por ejemplo, cuando se publiquen los puentes 2027) da código 2.
- En staging, después del merge:
  - `select count(*) from holidays where country_code = 'AR'` da lo esperado;
  - cada empresa tiene su convenio LCT predeterminado.

## Decisiones tuyas

| Decisión                                                              | Por defecto si no decidís                                                                                                                                       |
| --------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Período vacacional, vencimiento y arrastre (con tu contador)          | Período 1/10 a 30/4; vence el 31/5 del año siguiente; arrastre automático de hasta 1/3 (art. 164, que pide acuerdo de partes); el resto se muestra como vencido |
| Aviso previo de vacaciones                                            | 30 días (Ley 27.802), editable por convenio; verificar que la ley sigue vigente sin cautelar                                                                    |
| ¿La empresa da libres los días no laborables (Jueves Santo, puentes)? | Sí, editable por empresa y por fecha; bancarios siempre                                                                                                         |
| Precedencia del convenio                                              | Persona → área → sede → empresa                                                                                                                                 |
| Feriados provinciales                                                 | Solo con fuente oficial; el resto lo carga cada empresa por sede                                                                                                |
| Cómo se actualiza el catálogo                                         | Migración por PR después de verificar en el BO; issue automático semanal de septiembre a marzo (si no lo querés, se borra el workflow y queda el script manual) |
| Plantillas Comercio, Bancarios y UOM                                  | Se ofrecen marcadas "a revisar"; lo no verificado toma la LCT. Revisalas con tu contador antes de usarlas con clientes                                          |
| Año de inicio del saldo (`ledger_start_year`)                         | 2026 para las empresas existentes (fijo, para que CI, staging y producción den lo mismo); el año anterior al alta para las nuevas; editable                     |
| Desde cuándo se imputan ausencias en el primer período                | Desde el 1/1 de `ledger_start_year`, para que el saldo de ese período coincida con B13 (el borrador decía 1/10); revisalo con tu contador                       |
| ¿Saldo de vacaciones para monotributistas y pasantes?                 | Se calcula como hoy, con la marca "revisar: tipo de contrato" (decisión 27); si preferís, se oculta                                                             |
| Retroactividad al cambiar convenios o feriados                        | Recalcula en vivo, con aviso y auditoría; cierres de período en v2                                                                                              |
| Antigüedad de 5, 10 y 20 años justos                                  | Tramo superior (ya decidido en B13)                                                                                                                             |
| Días religiosos (Ley 27.399, arts. 2 y 3)                             | No se cargan en v1                                                                                                                                              |
| Workers Paid (USD 5/mes, verificar) si el saldo no entra en Free      | Lo decide la medición de T7; mientras tanto, la tabla de saldos se pide por área o paginada                                                                     |

## Fuera de alcance

- **Liquidación:** plus vacacional y retribución (art. 155), vacaciones no gozadas al egreso
  (art. 156) y escalas salariales de convenios.
- **Licencias especiales con tope por convenio** (matrimonio, examen, fallecimiento con sus días
  distintos por CCT): v2. Se siguen cargando como tipos de ausencia de B13.
- **Horario por persona:** quien trabaja sábados cuenta hábiles con el `business_weekdays` del
  convenio, no con su horario.
- **Períodos por aniversario:** México (LFT art. 76), Chile (feriado legal en días hábiles) y
  otros países de LatAm (verificar cada régimen) se planifican cuando haya un piloto.
- **Otros temas para más adelante:**
  - días religiosos por persona;
  - el control de "verano una vez cada tres años" (art. 154);
  - cierres guardados de períodos;
  - feriados municipales en el catálogo (van como días de la empresa por sede);
  - el feed ICS (B8);
  - importar automáticamente desde APIs sin revisión humana.

## Fuentes (consultadas el 2026-12-05)

**Normas**

- Ley 27.802 (BO 06/03/2026): el art. 41 reemplaza el art. 154 de la LCT (aviso de 30 días,
  fraccionamiento en tramos de 7 días como mínimo, período del 1/10 al 30/4 salvo acuerdo,
  enfermedad durante las vacaciones). Los arts. 132, 135 y 136 tratan la articulación de
  convenios. <https://www.boletinoficial.gob.ar/detalleAviso/primera/339128/20260306>
- LCT, texto actualizado en Infoleg: arts. 150 a 157, 162, 164, 165, 166 y 167.
  <https://servicios.infoleg.gob.ar/infolegInternet/anexos/25000-29999/25552/texact.htm>
- Ley 27.399 (feriados, días no laborables, traslados del art. 6, turísticos del art. 7):
  <https://www.argentina.gob.ar/normativa/nacional/ley-27399-281835/texto>
- Res. JGM 164/2025 (no laborables turísticos de 2026: 23/3, 10/7 y 7/12; BO 26/12/2025):
  <https://www.argentina.gob.ar/normativa/nacional/norma-421799/texto>
- DNU 1103/2026 (9/11 nacional; 10/11 en Córdoba y CABA; 11/11 en la provincia de Buenos Aires).
  Fuente secundaria; verificar en el BO:
  <https://chequeado.com/el-explicador/visita-del-papa-leon-xiv-cuales-son-los-feriados-del-9-10-y-11-de-noviembre-y-donde-rigen/>
- Página oficial de feriados 2026 (dinámica; categorías que incluyen "Feriado local"):
  <https://argentina.gob.ar/jefatura/feriados-nacionales-2026>

**APIs y datasets de feriados**

- ArgentinaDatos: ya responde 2027, con los trasladables sin mover y sin puentes; en 2026 trae
  puentes y el 9/11, pero no los días por provincia.
  <https://api.argentinadatos.com/v1/feriados/2027> ·
  <https://argentinadatos.com/docs/operations/get-feriados.html>
- Nager: v4 con `nationalHoliday`, `subdivisionCodes` y `holidayTypes`; "sin rate limits". En AR
  2027 trae 16 fechas, sin puentes ni Jueves Santo y sin mover trasladables.
  <https://nagerholidays.com/api> · <https://nagerholidays.com/api/v4/Holidays/AR/2027>
- date-holidays (AR, con las provincias comentadas):
  <https://cdn.jsdelivr.net/npm/date-holidays@3.28.0/data/countries/AR.yaml>
- ISO 3166-2:AR (24 jurisdicciones): <https://en.wikipedia.org/wiki/ISO_3166-2:AR>

**Convenios**

- CCT 18/75 Bancarios: art. 48 d (25 días hábiles de 15 a 20 años), art. 49 (examen) y art. 50
  (Día del Bancario, 6/11, con régimen de feriado).
  <https://labancaria.org/wp-content/uploads/2023/07/1875.pdf>
- CCT 260/75 UOM: art. 40 c (matrimonio), art. 41 (Día del Trabajador Metalúrgico, 7/9) y
  art. 42. <https://www.santafe.gov.ar/index.php/web/content/download/74492/361755/file/CCT>
- Comercio CCT 130/75, escala igual a la LCT (fuente secundaria):
  <https://estudiovilaplana.com.ar/empleados-de-comercio-servicios/>
- Día del Empleado de Comercio trasladado al 28/9 en 2026 (fuente secundaria):
  <https://www.iprofesional.com/impuestos/463486-dia-empleado-comercio-pasa-lunes-28-septiembre>

**Notas sobre la reforma y el calendario 2027** (secundarias; verificar)

- Reforma y vacaciones:
  <https://www.iprofesional.com/legales/469433-reforma-laboral-y-vacaciones-2026-fraccionamiento-plazos-de-aviso-y-pago>
- Puentes 2027 todavía pendientes al 20/11/2026: <https://www.infoviajera.com/?p=179171>
- El levantamiento de la cautelar sobre la Ley 27.802 viene de notas periodísticas sin norma
  citada: **verificar**.
