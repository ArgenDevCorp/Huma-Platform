# B20. Pulsos de onboarding, salud del onboarding y buddy sugerido

**Objetivo:** cerrar el circuito del onboarding con datos reales sobre lo que ya existe (B5, B13 B y
C). Son cinco piezas:

- **(A) Pulsos identificados:** encuestas cortas los días 7, 30 y 90 al ingreso y al buddy (y,
  opcional, al líder). Van con link personal y sin login, reusando el motor de B5.
- **(B) Señal de atención temprana:** una señal de riesgo de rotación temprana armada con reglas
  visibles, sin "caja negra". Escala a RR.HH. y, si la empresa lo activa, avisa al líder con las
  alertas de B13 C.
- **(C) Panel de salud del onboarding:** tareas vencidas por área, una aproximación al "tiempo
  hasta ser productivo", cumplimiento del buddy y escalamiento automático.
- **(D) Ranking sugerido de buddy:** ordenado por área, antigüedad, carga actual, sede e idioma,
  sin el líder. RR.HH. confirma.
- **(E) Fase 2, sin tareas en este bloque:** checklist sugerido por IA según puesto y área. Acá
  solo se definen los datos que necesita y lo que la fase 1 tiene que empezar a guardar.

**Depende de:** B4 (cola de mails, cron, links con HMAC), B5 (validadores de preguntas y
respuestas, `SurveyForm`, patrón de página pública), B13 B (buddy), B13 C (alertas al líder),
B13 D (ausencias, para el ranking) y B9 (áreas, sedes y permisos).
**Rama:** `feat/b20-onboarding-pulses` (una rama). El orden de merge que conviene es la parte D
(ranking, independiente), después A + B y al final C. Se puede partir en dos PRs: D sola, y
A + B + C juntas.
**Migraciones:** el rango de este bloque es **`20270107000000`–`20270107099999`**. Archivos
exactos en "Modelo de datos".

A diferencia de B13, este plan ya fija nombres, firmas y archivos: la T0 solo **verifica** el
contrato contra el código del momento y anota los desvíos. No rediseña.

## Estado actual (relevado el 2026-12-05 sobre `develop`, commit `64da1d7`)

**Encuestas (B5, en `main`).** Las tablas están en `20261218000100_surveys.sql`.

- `survey_responses` no tiene `employee_id`, ni invitación, ni hora, a propósito.
  `docs/B5-DESIGN.md` §0 dice: "Encuestas no anónimas: **No**. No existe ningún camino que guarde
  `employee_id` junto a una respuesta". Los tests `30_` a `33_surveys_*.test.sql` lo cubren.
- Los textos legales en borrador (`src/locales/es/legal.ts`: `surveysAnonymityDraft`,
  `access.surveysDraft`) prometen "Las respuestas a encuestas son anónimas".
- **Encuesta del ciclo de vida del primer mes.** Es la campaña continua `lifecycle_onboarding`.
  `private.survey_lifecycle_eligible` invita cuando `hire_date + 30` cae entre hoy y hace 7 días.
  Está activa por defecto (`survey_settings` sin fila = activa) y la crea el tick
  `surveys.tick` (`src/server/surveys/tick.ts`). Es **anónima** y sus resultados son agregados
  por trimestre, con mínimo de 5.
- **Piezas reusables:**
  - `private.survey_questions_valid(jsonb)`: de 1 a 60 preguntas `{id, type, text, dimension?,
required?, tone?}`; tipos `scale` (1 a 5), `nps`, `text`, `yes_no`; no hay elección única.
  - `private.survey_answers_valid(questions, answers)`.
  - La página `/s/$token` (`src/routes/s.$token.tsx`) con `SurveyForm`
    (`src/components/survey-public/survey-form.tsx`), `SurveyMessageCard`
    (`message-card.tsx`) y `buildPayload` (`model.ts`). Agrupa por `dimension`; sin dimensión,
    todo cae en un grupo "General".
  - **Ojo con `SurveyForm`:** debajo de cada pregunta de texto muestra un aviso **fijo**,
    `surveyPublic.form.textWarning` = "No incluyas tu nombre ni datos que te identifiquen". En
    un pulso identificado ese texto es falso, y no hay aviso de salud. El componente no deja
    cambiarlo desde afuera, así que reusarlo "sin modificarlo" no alcanza (ver T5).
    `surveyPublic.meta.description` dice "Encuesta anónima de tu empresa".
  - `AnonymityNotice`, que **no** sirve para pulsos identificados.
  - El servicio público `src/server/surveys/public.ts` (regex del token, solo se manda
    `sha256(token)`, mapeo de estados).
  - Rate limit por IP y por token con `private.rate_limit_hit`.
- La única pantalla que usa la participación del primer mes es el embudo de Analytics
  (`src/routes/dashboard.analytics.tsx`, alrededor de la línea 337: `lifecycle_onboarding` →
  `participation.rate`).

**Links que viajan por mail (B4).**

- `src/server/links/index.ts`: `LinkPurpose = invitation | preboarding | survey | signature |
buddy_kit`.
- `linkUrlFor` y la constante `LINK_PURPOSES` están en `src/server/email/worker.ts`. El worker
  exige `row.link_id` y que `ctx.link.purpose` coincida con `row.link_purpose`.
- Los checks `email_outbox_link_table_check` y `email_outbox_link_purpose_check` se
  redefinieron por última vez en `20261222000100_buddy.sql`.
- `TOKEN_PATH = /^\/(preboarding|s|sign|k|auth)(\/|$)/` en `src/security-headers.ts` manda
  `Referrer-Policy: no-referrer` en esas rutas.

**Mails y avisos.**

- `email_kind` hoy tiene: `invitation`, `preboarding_link`, `document_reminder`,
  `preboarding_submitted`, `template`, `automation`, `lead_notification`, `survey_invitation`,
  `survey_reminder`, los de firma (B6), `buddy_assigned` y `buddy_reminder`.
- Para encolar se usa `private.email_enqueue(...)` / `private.email_enqueue_auto(...)` con
  `idempotency_key` única. Con `p_enforce_quota` el tope es **500 mails por día (UTC) por
  empresa** (`private.email_daily_cap`) y **20 por destinatario**, y el conteo incluye **todas**
  las filas del día, también las que se encolaron sin cupo. O sea: los pulsos no frenan por cupo,
  pero suman al conteo que después frena a los mails con cupo.
- `email_render_context` se redefinió por última vez en `20261222000100_buddy.sql`. B13 C evitó
  redefinirla: `src/server/email/queue.ts` (`renderContext`) le **suma** el resultado de
  `leader_alert_render_vars` cuando el contexto es de una alerta al líder. Ese es el patrón que
  sigue este bloque.
- Avisos dentro de la app: `org_notifications` (`kind` del enum `org_notification_kind`,
  `module`, `params` de hasta 2 KB) los ve cualquiera con `can_access(org, module, 'view')`.
  El enum ya tiene `preboarding_submitted`, `document_signed` y `document_declined`, pero **el
  cliente solo conoce `preboarding_submitted`**: `ORG_NOTIFICATION_KINDS` en
  `src/lib/files/types.ts`, `toOrgNotificationRow` en `src/lib/files/mapping.ts` (descarta los
  kinds que no conoce y solo lee `employeeName`, `files` y `fields`) y
  `src/components/notifications-popover.tsx` (`serverNotif` siempre arma el texto de
  preboarding y lleva a `/dashboard/onboarding`). Un kind nuevo **no se ve** si no se toca eso
  (tarea T14).
- `private.can_access` usa `auth.uid()` (y para owner/admin exige MFA): **no sirve en el cron**.
  Para volver a verificar el permiso de un miembro desde el cron, el patrón es el de
  `preboarding_submit` (`20261211000000_email.sql`): `memberships` activa y rol owner/admin, o
  `module_permissions` del módulo con el nivel pedido; el mail sale de `auth.users`.
- Mails a RR.HH.: `email_member_subscriptions`, con `type` limitado a `'preboarding_submitted'`
  y `set_email_subscription` de B4.
- El plan gratis de Resend manda **100 mails por día** (PENDIENTES-USUARIO, B5).

**Buddy (B13 B).** Está en `20261222000100_buddy.sql`.

- `onboarding_buddies`: un buddy vigente por ingreso (`ended_at is null`).
- `assign_onboarding_buddy` valida etapa del ingreso, que el buddy no sea el propio ingreso, que
  esté activo y que tenga mail laboral. **No rechaza al líder** del ingreso, aunque la decisión 6
  de B13 dice "distinto del líder", y `b13_buddy.test.sql` no lo cubre.
- `onboarding_buddy_overview` devuelve como candidatos a **todos** los empleados `active` u
  `onboarding`, incluidos el líder y gente que todavía está ingresando. Como la RPC lo permitía,
  **puede haber asignaciones vigentes donde el buddy es el líder** (T0 las cuenta).
- `BuddyPanel` recibe solo `employeeId` (lo monta `dashboard.onboarding.tsx`, alrededor de la
  línea 1066): no conoce al líder del ingreso. Los errores de la RPC se traducen con
  `mapDbError` (`src/server/people/errors.ts`), `PEOPLE_ERROR_STATUS`
  (`src/lib/people/types.ts`) y `BUDDY_ERRORS` (`src/lib/buddy/errors.ts`): un código nuevo
  necesita los tres.
- `complete_onboarding` **no** cierra la fila del buddy: sigue vigente después del onboarding.
- Recordatorio diario: `private.buddy_run_reminders`. Tareas del buddy: `private.buddy_tasks`,
  que lee el jsonb del checklist con `assignee = "buddy"`.
- UI: `src/components/onboarding/buddy-panel.tsx`, un `Select` sobre todos los candidatos.

**Alertas al líder (B13 C).** Están en `20261222100000_leader_alerts.sql`.

- Enum `leader_milestone` (`first_month`, `three_months`, `work_anniversary`, `birthday`,
  `probation_end`) y `leader_alert_settings` (owner/admin, apagado por defecto).
- `leader_alert_log` con `unique (organization_id, employee_id, milestone, milestone_on)`.
- `run_leader_alerts(p_now)` llama a `private.leader_milestone_on`, que usa un `case` de plpgsql
  **sin `else`**: un valor nuevo del enum con una fila activa daría `CASE_NOT_FOUND` y cortaría
  el cron de alertas de todas las empresas.
- Render: `leader_alert_render_vars`. Lado TS: `src/lib/leader-alerts/model.ts`
  (`LEADER_MILESTONES`, `LEADER_CATALOG_KEY`, `leaderAlertsDue`: minuto %15 = 1). UI:
  `src/components/settings/leader-alerts-section.tsx`. Textos en
  `src/locales/{es,en}/leaderAlerts.ts`: `milestones.<hito>`, `milestoneHints.<hito>` y
  `mail.<hito>` (asunto y cuerpo); las opciones del selector de plantillas salen de
  `LEADER_MILESTONES` en `src/server/leader-alerts/service.ts`.
- **No hay vínculo usuario-empleado** (`memberships` no tiene `employee_id`): el líder y el buddy
  solo existen como empleados con mail laboral.

**Checklist de onboarding.**

- Vive en `employee_checklists.state` (jsonb `{phases, hiddenStepIds, hiddenPhaseIds}`).
- **Sin fila, el cliente arma la plantilla por defecto** con `checklistFor(hire_date)`
  (`src/lib/onboarding-model.ts`). Los ids de la plantilla son 101–104, 201–203, 301, 302, 401 y
  402 (`src/lib/sample-data.ts`).
- Cada paso tiene `id`, `title`, `done`, `owner` (texto libre: "RRHH", "Líder de área", "IT /
  Operaciones"), `due`, `area` (al crearse es igual a `owner`), `assignee` y, opcionales,
  `automation` y `person`. **No guarda cuándo se completó.**
- **Los pasos que agrega la empresa tienen `id = Date.now()`** (unos 1,7 billones,
  `dashboard.onboarding.tsx`, alrededor de la línea 858): no entran en un `integer` de
  Postgres. Las fases propias usan `phase-<Date.now()>`.
- El cliente valida el estado con `checklistState` (`src/lib/people/schemas.ts`), que deja
  `phases` como `unknown[]`: un campo nuevo por paso (`doneOn`) no rompe la carga.
- `save_employee_checklist` (última versión en el buddy) valida `assignee` y la versión
  optimista. El cliente solo guarda cuando alguien edita (`dashboard.onboarding.tsx`, alrededor de
  la línea 600). Las tareas vencidas se calculan solo en el navegador (`checklistPending`).

**Ciclo de vida.** `employment_lifecycle_events` registra `onboarding_completed` con
`effective_date` (lo escribe `complete_onboarding`). Etapas: `upcoming_hire`, `onboarding`,
`active`, `offboarding`, `exited`.

**Datos disponibles para el ranking de buddy.**

- En `employees`: `department_id` (obligatorio), `location_id`, `manager_id`, `position` (texto
  libre), `modality` y `hire_date`.
- Idiomas: `employee_personal.native_language` y `secondary_languages` (`es`, `en`, `pt`, `fr`,
  `de`, `it`). Por RLS los puede leer quien tiene `onboarding:view`.
- **No hay columna de seniority ni de nivel o categoría.** La categoría de convenio llega con
  B17 (`employee_labor_agreements.category`); B22 no agrega nivel.
- Ausencias de B13 D en `absences` (con `cancelled_at`); su `select` pide `absences:view`.

**Analytics.** Ya muestra la rotación temprana a 90 días (`early90` en
`src/lib/analytics/people.ts`) y el embudo de onboarding.

**Cron** (`src/server/cron/jobs.ts`, por minuto, en UTC). Antes de `email.drain` corren las
automatizaciones de mail, `leader_alerts.run` (minuto %15 = 1) y `surveys.tick` (minuto
%15 = 5). Después: `signatures.evidence` (%5 = 2), `files.scan_pending` (%5 = 0) y `backup.files`.

**Configuración.** `src/routes/dashboard.settings.tsx` tiene secciones por componente
(`BuddyKitSection`, `LeaderAlertsSection`, etc., en `src/components/settings/`).

**Export por empresa.** `scripts/org-lifecycle.ts` clasifica cada tabla pública (lista de
export con `omit`, o `EXCLUDED_TABLES` con el motivo). **`scripts/org-lifecycle.test.ts` falla
si una tabla creada en `supabase/migrations/` no está clasificada**: la tarea que crea la tabla
tiene que clasificarla, o `bunx vitest run` queda en rojo.

**i18n.** `src/locales/index.ts` descubre los namespaces solo (`import.meta.glob`): un archivo
nuevo en `src/locales/{es,en}/` no se registra en ningún lado.

**Textos legales.** Los borradores de B5 se muestran solo en desarrollo:
`SHOW_SURVEY_LEGAL_DRAFT = import.meta.env.DEV` en `src/routes/privacy.tsx`
(`legal.privacy.surveysAnonymityDraft.*`) y en `src/routes/security.tsx`
(`legal.security.access.surveysDraft`, que dice "Las respuestas a encuestas son anónimas").

**Acceso.** Toda la app está detrás de Cloudflare Access hasta el lanzamiento (B10, paso 7);
las rutas públicas con token (`/s/*`, `/preboarding/*`, `/sign/*`, `/k/*`) siguen esa misma
política (PENDIENTES-USUARIO, B6).

**Deploy de migraciones.** `.github/workflows/deploy.yml` corre `supabase db push --include-all`:
una migración con timestamp anterior a la última aplicada igual se aplica (en staging, en orden
de merge). `db reset` y CI las aplican en orden de timestamp.

**Permisos.** Los pulsos, la salud y el ranking usan el módulo **`onboarding`** que ya existe;
no se suma ningún módulo.

## Decisiones (vinculantes para el contrato)

### A. Pulsos

1. **Los pulsos son identificados, no anónimos.** Motivos:
   - El objetivo es acompañar a **una persona** (que alguien la llame si en la primera semana no
     tiene accesos). Eso es imposible si no se sabe quién respondió.
   - Con uno a tres ingresos por mes, un pulso "anónimo" del día 7 se re-identifica por la fecha
     y el área. Prometer anonimato sería mentir.
   - El canal anónimo ya existe: la encuesta del primer mes de B5 sigue siendo para feedback
     agregado y honesto.

   Consecuencias:
   - Tablas **propias**: nunca `survey_responses`, cuyo contrato de anonimato no se toca.
   - Ruta pública propia (`/p/$token`), propósito de link propio (`pulse`) y mails propios.
   - Aviso **explícito** en el mail y arriba del formulario, en un borrador `DRAFT_LEGAL`. Tiene
     que prometer solo lo que el sistema garantiza: `can_access` deja pasar a todo owner/admin,
     una empresa le puede dar `onboarding:edit` a un líder y no hay vínculo usuario-empleado
     para impedir que alguien lea respuestas sobre sí mismo. Texto (Ley 25.326 art. 6:
     finalidad, destinatarios, si es voluntario):
     - **Ingreso:** "Este check-in **no es anónimo**: tus respuestas las ven las personas de
       <empresa> con permiso para gestionar el onboarding (normalmente RR.HH.), para
       acompañarte. No se le mandan a tu líder ni a tu buddy. Responder es voluntario. No
       escribas datos de salud ni de otras personas."
     - **Buddy y líder:** "Este check-in **no es anónimo**: tus respuestas sobre <nombre> las
       ven las personas de <empresa> con permiso para gestionar el onboarding (normalmente
       RR.HH.). No se le mandan a <nombre>. Responder es voluntario. No escribas datos de salud."
   - El mail y la página dicen "check-in", **nunca** "encuesta anónima". Se suma un párrafo nuevo
     a la política de privacidad y una línea a la página de seguridad (claves nuevas,
     `DRAFT_LEGAL`). El párrafo dice también que el buddy y el líder pueden opinar **sobre** el
     ingreso, y que esas opiniones son datos del ingreso: si pide acceso (art. 14), la empresa
     se las tiene que dar.
   - El aviso del formulario se muestra **siempre** (es el deber de informar), aunque sea
     borrador, con la marca "Texto en revisión legal" como `AnonymityNotice`. Las secciones de
     privacidad y seguridad siguen el patrón de B5 (`import.meta.env.DEV`).
   - "Los textos `DRAFT_LEGAL` bloquean activar pulsos en empresas cliente" es una regla de
     **proceso**, no de código: hoy la app está detrás de Cloudflare Access y la habilitación
     va en el checklist de lanzamiento de B10. `save_onboarding_pulse_settings` no lo chequea.
   - Esto cambia, **solo para los pulsos**, la decisión por defecto de B5 "¿Permitir encuestas no
     anónimas? No por ahora". Queda en "Decisiones tuyas".

2. **Quién recibe y cuándo.**
   - Por defecto: el ingreso los días **7, 30 y 90**, el buddy los días **7 y 30**, y el líder
     (`manager`) **apagado**. Si el líder se activa, 30 y 90; sus días tienen que ser 15 o más.
   - La empresa puede cambiar los días: de 1 a 180, sin repetir, menores o iguales a
     `window_days` y **como mucho uno por etapa** (así, hasta 3 por destinatario). Dos pulsos de
     la misma etapa harían las mismas preguntas dos veces.
   - Cada día cae en una etapa del catálogo: hasta 14 → `first_week`, de 15 a 60 →
     `first_month`, más de 60 → `third_month`.
   - **Una invitación por (ingreso, destinatario, etapa).** Si la empresa cambia los días con un
     onboarding en curso (por ejemplo de 7 a 10), el pulso de esa etapa que ya salió no se
     repite. Si se reemplaza al buddy o cambia el líder, el pulso pendiente se revoca (decisión
     7, `onboarding_pulse_expire`) y **no se vuelve a emitir** para esa etapa: el nuevo recibe
     el de la etapa siguiente.
   - La fecha de cada pulso es `due_on = hire_date + días`. Se manda el **primer día hábil**
     desde `due_on`, en la zona horaria de la empresa: en v1, lunes a viernes. Si al implementar
     ya está en `main` la función `private.employee_days_off` de B17 (días libres por persona:
     descanso del convenio, feriado o día no laborable de la empresa; orden recomendado: B17
     antes que B20), se usa con quien responde para saltear también feriados. Si no está B17
     pero sí `private.coverage_off_days` de B18, se usa esa; si no hay ninguna, solo fines de
     semana, y quien mergee segundo la conecta (T0 lo confirma). Se manda a la
     `send_hour_local` de la empresa (10 por defecto).
   - Ventana de recuperación de 4 días: un pulso de sábado sale el lunes.
   - **Sin envíos retroactivos:** solo se mandan pulsos con `due_on` mayor o igual a la fecha
     local de `enabled_at`.

3. **Quién puede recibir un pulso.**
   - El ingreso tiene que estar en etapa `upcoming_hire`, `onboarding` o `active` (no
     `offboarding` ni `exited`).
   - Quien responde necesita **mail laboral**, como en B5: nunca al personal.
   - **Buddy:** el que tenga la fila vigente (`ended_at is null`) al emitir, asignado al menos 3
     días antes de `due_on` (si no, no tiene con qué opinar y ese pulso se saltea). Como
     `complete_onboarding` no cierra la fila, el buddy del día 90 es el que siga vigente. Si el
     buddy vigente es el `manager_id` del ingreso (asignaciones viejas, de antes de la decisión
     24, o un cambio de líder posterior), cuenta como **sin buddy** (`skipped_no_buddy`): el
     pulso del buddy no le llega al líder.
   - **Líder:** el empleado de `manager_id`, sin `exited` y con mail laboral.
   - Quien responde nunca es el mismo ingreso, salvo en el pulso del ingreso.
   - Los pulsos salteados no se guardan: la RPC de estado los calcula al vuelo
     (`skipped_no_email`, `skipped_no_buddy`, `skipped_no_manager`).

4. **Preguntas: catálogo fijo en el código, con ids estables y una copia congelada por
   invitación.**
   - El idioma es el `default_locale` de la empresa. En los pulsos del buddy y del líder se
     intercala el **nombre de pila** del ingreso. `first_name` admite hasta 100 caracteres y no
     prohíbe saltos de línea, y `survey_questions_valid` rechaza textos con `\r`/`\n` o de más
     de 300: el catálogo limpia el nombre antes de intercalarlo (sin caracteres de control,
     espacios colapsados, recortado a 60). Si no, un nombre raro haría descartar el pulso en
     silencio.
   - La copia se valida con los validadores de B5 más una regla propia: estar las preguntas
     núcleo, como máximo 7, sin `nps` y sin `dimension`.
   - Tipos: `scale` (1 a 5), `yes_no` y `text` (el límite de B5: 2000 caracteres, el mismo que
     `MAX_TEXT_ANSWER` de `SurveyForm`). El aviso de salud lo pone la página (T5): el de
     `SurveyForm` no sirve.
   - Cambiar un texto del catálogo es una clave i18n nueva (las claves no se editan) y un
     `PULSE_CATALOG_VERSION` nuevo; las invitaciones ya emitidas conservan su copia.
   - Que la empresa edite las preguntas queda para la **fase 2**: las reglas de la señal
     (decisión 10) dependen de los ids núcleo.

   | Destinatario · etapa                | Preguntas (id · tipo · `*` = obligatoria y núcleo)                                                                                                                                                                                                                                                                                                                                                                               |
   | ----------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
   | Ingreso · `first_week`              | `nh_setup` scale\* ("Desde el primer día tuve lo necesario: equipo, cuentas y accesos"), `nh_welcome` scale\* ("Me sentí bien recibido/a por mi equipo"), `nh_clarity` scale\* ("Sé qué se espera de mí en las próximas semanas"), `nh_buddy_contact` yes_no\* **solo si tiene buddy** ("Mi buddy se puso en contacto conmigo"), `nh_help` yes_no\* ("¿Querés que alguien de RR.HH. te contacte?"), `nh_comment` text (opcional) |
   | Ingreso · `first_month`             | `nh_resources` scale\* ("Tengo las herramientas y la información que necesito"), `nh_expectations` scale\* ("El puesto se parece a lo que me contaron en la búsqueda"), `nh_leader_support` scale\* ("Mi líder me da el apoyo que necesito"), `nh_belonging` scale\* ("Me siento parte del equipo"), `nh_intent_stay` scale\* ("Me veo trabajando acá dentro de un año"), `nh_help` yes_no\*, `nh_comment` text                  |
   | Ingreso · `third_month`             | `nh_autonomy` scale\* ("Puedo hacer la mayor parte de mi trabajo sin ayuda"), `nh_expectations` scale\*, `nh_leader_support` scale\*, `nh_intent_stay` scale\*, `nh_onboarding_overall` scale\* ("En general, mi incorporación fue buena"), `nh_help` yes_no\*, `nh_comment` text                                                                                                                                                |
   | Buddy · `first_week`                | `bd_contact` yes_no\* ("Pude reunirme con {nombre} esta semana"), `bd_adaptation` scale\* ("Veo que {nombre} se está adaptando bien"), `bd_concern` yes_no\* ("¿Notaste algo que RR.HH. debería saber para ayudar a {nombre}?"), `bd_comment` text                                                                                                                                                                               |
   | Buddy · `first_month`/`third_month` | `bd_contact` yes_no\* ("En el último mes nos reunimos al menos una vez por semana"), `bd_adaptation` scale\*, `bd_autonomy` scale\* ("{nombre} ya resuelve solo/a la mayor parte de sus tareas"), `bd_concern` yes_no\*, `bd_comment` text                                                                                                                                                                                       |
   | Líder · `first_month`/`third_month` | `mg_autonomy` scale\* ("{nombre} ya trabaja con autonomía en sus tareas principales"), `mg_on_track` scale\* ("La incorporación de {nombre} va según lo planeado"), `mg_concern` yes_no\* ("¿Hay algo en lo que RR.HH. pueda ayudar con la incorporación de {nombre}?"), `mg_comment` text                                                                                                                                       |

   Los textos en español y en inglés van en `src/locales/{es,en}/onboardingPulses.ts`, bajo
   `catalog.<id>` y `catalog.<id>_<etapa>` cuando el texto cambia según la etapa (por ejemplo
   `bd_contact`). El catálogo los lee con el idioma explícito, como hace
   `src/server/leader-alerts/service.ts` con `esLeader` y `enLeader`.

5. **Quién ve qué.**
   - **Respuestas individuales y comentarios:** solo quien tiene **`onboarding:edit`**, y
     **solo por la RPC** `onboarding_pulse_responses_for`. La tabla `onboarding_pulse_responses`
     no tiene política de `select` ni `grant` a `authenticated` (como las invitaciones), así que
     no se puede leer con un `select` directo de supabase-js. La RPC **audita cada lectura**
     (`onboarding_pulse.responses_viewed` con `{employeeId, count}`), como
     `employee_sensitive.viewed` en `src/server/people/service.ts`, pero dentro de la base.
   - **Estados de cada pulso** (programado, enviado, respondido, vencido, salteado) y
     **agregados del panel:** `onboarding:view`, nunca respuestas.
   - El ingreso no ve lo que respondieron su buddy ni su líder, y al revés.
   - **Al líder y al buddy nunca se les manda una respuesta** (ni por mail ni por aviso;
     decisión 8). **Límite honesto:** quien tenga `onboarding:edit` (todo owner/admin y
     cualquier miembro, también con rol `leader`, al que la empresa se lo dé) ve todas las
     respuestas, incluidas las que hablan de sí mismo (`nh_leader_support`,
     `nh_buddy_contact`). No hay vínculo usuario-empleado para impedirlo. La pantalla de pulsos
     (T6) lo dice: "Quien tenga edición de Onboarding ve las respuestas; no se la des a líderes
     de equipo". Bloquearlo por código queda en "Decisiones tuyas".
   - `audit_log` de una respuesta: solo ids (invitación, destinatario, etapa), nunca las
     respuestas. En los logs del Worker, solo códigos e ids de invitación.

6. **Comentarios.** Hasta 2000 caracteres (el límite de B5, para reusar el formulario sin
   tocarlo), con el aviso "No incluyas datos de salud ni datos de
   otras personas".
   - Se ven solo en el panel, con `onboarding:edit`, y se muestran como texto (React escapa; nada
     de `dangerouslySetInnerHTML`).
   - Nunca van en mails, avisos, el CSV del panel, `audit_log` ni logs. La única salida es la
     exportación completa de la empresa (`admin:export-org`, B10), que corre HUMA a pedido de la
     empresa y lleva todas sus tablas.

7. **El link.**
   - Propósito `pulse`, derivado con HMAC al enviar (B4, decisión 3). La base guarda solo
     `token_nonce` y `token_hash`.
   - Vence a los **14 días** de emitido. Hay **un** recordatorio a los `reminder_after_days` (3
     por defecto; 0 = sin recordatorio).
   - Se responde una sola vez y no se puede editar.
   - Mismo mensaje para un link inválido, vencido o revocado.
   - Rate limit como B5, con prefijo `op:`: `resolve` 60 por IP cada 10 minutos y 60 por token
     por hora; `submit` 20 por IP por hora y 5 por token por hora.
   - La página muestra solo el nombre y el logo de la empresa, el **nombre de pila** de quien
     responde, el del ingreso (en los pulsos del buddy y del líder), la etapa y las preguntas.
   - Si el link se reenvía a otra persona, esa persona puede responder: es el mismo riesgo
     aceptado en B5. Un código por mail como en B6 queda fuera de v1.

8. **Alerta al líder (B13 C), sin respuestas y sin la palabra "riesgo".**
   - Hito nuevo `onboarding_check_in` en `leader_milestone`. Lo configura owner/admin en
     "Alertas al líder" y viene **apagado**.
   - Se manda cuando la señal de un ingreso **pasa a `at_risk`** (decisión 11), a la
     `send_hour_local` de ese hito. `lead_days` no aplica y se oculta en la pantalla.
   - Va al mail laboral del líder (`manager_id`), con las mismas reglas que B13: sin líder,
     líder `exited` o sin mail laboral → no se manda.
   - Contenido: nombre del colaborador y un mensaje sugerido de apoyo ("Te sugerimos una
     conversación 1 a 1 esta semana para ver cómo va su incorporación; RR.HH. tiene el
     detalle"). **Nunca** respuestas, motivos ni la palabra "riesgo".
   - **No se manda** si:
     - los motivos incluyen `low_leader_support` (el problema puede ser el líder), o
     - todos los motivos vienen del propio líder (`manager_*`), porque ya lo sabe, o
     - ya salió una alerta `onboarding_check_in` para ese ingreso en los últimos **30 días**
       (si la señal sube y baja, el líder no recibe un mail por cada vuelta).
   - **Ojo:** como los motivos de proceso solos no llegan a `at_risk` (decisión 11), cada alerta
     implica que **hubo al menos una respuesta negativa** del ingreso, su buddy o su líder. El
     mail no la muestra, pero el líder lo puede inferir. Por eso viene apagada y está en
     "Decisiones tuyas".
   - Registro en `leader_alert_log` (`milestone_on` = fecha de la evaluación), con `outbox_id`
     completado después de encolar, igual que `run_leader_alerts`: `leader_alert_render_vars`
     hace el join por esa columna. El `unique` existente evita duplicados y la pantalla de B13 lo
     muestra en "últimos envíos".
   - El texto incorporado (cuando la empresa no eligió plantilla) va en
     `leaderAlerts.mail.onboarding_check_in` y `leaderAlerts.milestones.onboarding_check_in`
     (`src/locales/{es,en}/leaderAlerts.ts`). `src/server/email/leader-alert-render.ts` lo lee
     solo, a partir de `LEADER_MILESTONES`.
   - **Por qué tanto cuidado:** durante el período de prueba (LCT art. 92 bis, 6 meses según la
     Ley 27.742; verificar si hubo una reforma posterior) la empresa puede terminar la relación
     sin expresar causa y con menos costo que después (alcance exacto: verificar con tu abogado
     o contador). Una etiqueta "riesgo de renuncia" en manos del líder podría usarse en contra
     del ingreso. La señal es para acompañar, no para evaluar.

9. **Convivencia con lo que ya sale el día 30.** Ese día el ingreso puede recibir la encuesta
   **anónima** de B5 (si la empresa la tiene activa), el mail `first_month` de B4 (si está activo)
   y el pulso del día 30. Además, al líder le puede llegar su alerta `first_month` de B13.
   - **Decisión:** conviven, sin acoplar módulos. La pantalla de pulsos (T6) muestra un aviso
     cuando la encuesta del ciclo de vida de B5 está activa y hay un pulso del ingreso entre los
     días 25 y 35: "Las personas recibirían dos encuestas en la misma semana; una anónima y otra
     identificada".
   - El aviso trae el botón "Apagar la encuesta anónima del primer mes", que llama al
     `saveSurveySettingsFn` existente. Solo se muestra con `surveys:edit`; sin ese permiso, el
     aviso lo dice.
   - El embudo de Analytics usa la participación de B5 cuando esa campaña está abierta y, si no,
     la del pulso del día 30 (T10).
   - Recomendación para vos: mantener la anónima solo en empresas con unos 20 ingresos por
     trimestre o más; con menos, el mínimo de 5 deja los resultados casi siempre en
     "insuficientes".

### B. Señal de atención temprana y escalamiento

10. **Motivos por respuesta** (`private.pulse_attention(audience, answers) returns text[]`,
    función pura que se calcula al guardar la respuesta). Una escala de 2 o menos es "baja".
    - **Ingreso:** `help_requested` (`nh_help` = sí), `low_resources` (`nh_setup` o
      `nh_resources` ≤ 2), `low_belonging` (`nh_welcome` o `nh_belonging` ≤ 2), `low_clarity`
      (`nh_clarity` ≤ 2), `expectations_gap` (`nh_expectations` ≤ 2), `low_leader_support`
      (`nh_leader_support` ≤ 2), `low_intent_to_stay` (`nh_intent_stay` ≤ 2), `low_autonomy`
      (`nh_autonomy` ≤ 2) y `no_buddy_contact` (`nh_buddy_contact` = no). `nh_onboarding_overall`
      ≤ 2 da `low_overall`.
    - **Buddy:** `buddy_no_contact` (`bd_contact` = no), `buddy_low_adaptation`
      (`bd_adaptation` ≤ 2), `buddy_concern` (`bd_concern` = sí) y `buddy_low_autonomy`
      (`bd_autonomy` ≤ 2).
    - **Líder:** `manager_concern` (`mg_concern` = sí), `manager_low_autonomy` (`mg_autonomy`
      ≤ 2) y `manager_off_track` (`mg_on_track` ≤ 2).

11. **Nivel de la señal por ingreso** (`private.onboarding_risk(org, employee, today)` devuelve
    `level` y `reasons[]`). Se calcula solo dentro de la ventana: desde `hire_date` hasta
    `hire_date + window_days` (90 por defecto), y si no está `exited`.
    - **Entradas:**
      - los motivos de la **última** respuesta de cada destinatario dentro de la ventana;
      - `pulses_unanswered`: 2 o más pulsos del ingreso vencidos sin responder;
      - `overdue_tasks`: 3 o más pasos vencidos, o uno vencido hace 7 días o más (decisión 15),
        **solo mientras el ingreso está en `upcoming_hire` u `onboarding`** (después de
        `complete_onboarding` los pasos pendientes ya no cuentan);
      - `no_buddy`: sin buddy vigente (o con el líder como buddy) y `hire_date + 3` ya pasó,
        **solo si la empresa usa buddy**: al menos una fila en `onboarding_buddies` (vigente o
        cerrada: al reasignar se cierra con `ended_at` y nunca se borra) con `assigned_at` en
        los últimos 12 meses. No sirve mirar `buddy_offsets`: su valor por defecto (`{7,30}`) no
        está vacío y toda empresa que enciende pulsos con los valores por defecto pasaría el
        filtro. Si no, toda empresa sin buddy tendría a todos en `watch`. Consecuencia aceptada:
        una empresa que nunca asignó un buddy no recibe el aviso `no_buddy` hasta su primera
        asignación;
      - `declining_scores`: el promedio de las escalas núcleo del último pulso del ingreso bajó 1
        punto o más respecto del anterior.
    - **Nivel:**
      - `at_risk` si aparece `low_intent_to_stay`, **o** si hay 3 motivos o más **y al menos uno
        sale de una respuesta** (decisión 10 o `declining_scores`). Con motivos solo de proceso
        (`overdue_tasks`, `no_buddy`, `pulses_unanswered`) el máximo es `watch`. Si no fuera así,
        una empresa que no usa checklist ni buddy tendría a todos sus ingresos en `at_risk` y le
        llegarían alertas al líder sin que nadie haya dicho nada;
      - `watch` con 1 o 2 motivos (o con 3 o más solo de proceso);
      - `ok` sin motivos.
    - **Sin puntaje numérico ni modelo estadístico.** Las reglas están escritas en este archivo,
      en el comentario de la función y en `docs/DATA.md`, y los motivos siempre se muestran.
      Ninguna acción sobre la persona es automática: lo único automático son avisos para que
      alguien hable con ella.
    - En pantalla se llama "Necesita atención", no "riesgo de renuncia".
    - La Ley 25.326 (art. 20) prohíbe fundar decisiones **judiciales o administrativas** solo en
      un tratamiento automatizado que valore conductas. No está claro que se aplique a un
      empleador privado (verificar con tu abogado), pero adoptamos el principio igual.
    - Las reglas y los umbrales son una **primera versión**: se validan con los datos de salidas
      tempranas (decisión 18, KPI "salidas en la ventana con señal previa") antes de tocarlos.

12. **Escalamiento automático**, sin repetir (tabla `onboarding_escalations` con clave única por
    motivo y período). **Solo en empresas con pulsos encendidos** (`onboarding_pulse_settings.enabled`):
    la señal, los escalamientos, los avisos y el resumen no corren en las demás, para que el
    deploy no empiece a generar avisos en empresas que no activaron nada. El paso (1) de
    `onboarding_health_process` (respuestas sin procesar) corre igual, porque solo hay
    respuestas donde hubo pulsos.

    | Disparador                                                                                                    | Qué se hace                                                                                                                            | Una vez por                |
    | ------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------- | -------------------------- |
    | `help_requested` en una respuesta                                                                             | En el siguiente tick (hasta 15 min): aviso en la app (`onboarding_attention`, motivo `check_in`) + mail a los suscriptos (decisión 13) | respuesta                  |
    | La señal pasa a `at_risk`                                                                                     | Aviso en la app (`check_in`) + resumen diario + alerta al líder (decisión 8)                                                           | ingreso y paso a `at_risk` |
    | Tareas vencidas hace `overdue_escalation_days` días o más (3 por defecto; 0 = apagado)                        | Aviso en la app (`overdue_tasks`) + resumen diario                                                                                     | ingreso y semana ISO       |
    | Faltan 3 días o menos para el ingreso (o ya ingresó) y sigue sin buddy, si la empresa usa buddy (decisión 11) | Aviso en la app (`no_buddy`) + resumen diario                                                                                          | ingreso                    |

    Los avisos en la app (`org_notifications`, módulo `onboarding`) los ve quien tiene
    `onboarding:view`, y con `view` la señal está oculta (decisiones 5 y 14). Por eso:
    - los de motivo `check_in` (pedido de ayuda y paso a `at_risk`) van **sin nombre y sin
      `employee_id`**: "Hay check-ins de onboarding que necesitan atención", con link al panel.
      Si dijeran el nombre, cualquiera con `view` (también un líder con ese permiso) sabría a
      quién se refiere la señal;
      además, desde los fixes de seguridad de B20 solo los ve quien tiene `onboarding:edit`
      (`org_notifications.min_access = 'edit'`): con `view`, la hora del aviso y el `respondedAt`
      del estado de los pulsos alcanzaban para saber quién había respondido en ese tick;
    - los de `overdue_tasks` y `no_buddy` (datos de proceso que `view` ya ve en el panel) sí
      llevan el nombre.
    - `params`: `{reason: 'check_in' | 'overdue_tasks' | 'no_buddy', employeeName?}`. Nunca
      motivos de la señal ni respuestas. El detalle está en el panel, con `onboarding:edit`.

13. **Resumen diario por mail a RR.HH.**
    - Cada miembro **se suscribe solo** desde el panel (tabla propia
      `onboarding_digest_subscriptions`). Hace falta `onboarding:edit`, y se vuelve a verificar al
      enviar con el patrón de `preboarding_submit` (membresía activa y owner/admin, o
      `module_permissions` de `onboarding` en `edit`), porque `can_access` no sirve en el cron.
    - Los mismos suscriptos reciben el **mail de pedido de ayuda** en el siguiente tick (hasta
      15 minutos, decisión 12),
      aunque `digest_enabled` esté apagado. Si no hay ningún suscripto, el pedido queda solo en
      el aviso de la app y en el panel: la pantalla de pulsos (T6) lo explica y el panel (T7)
      avisa "Nadie recibe por mail los pedidos de ayuda" (con `onboarding_digest_status`).
    - Se manda a la `digest_hour_local`, solo si hay algo que contar y si la empresa activó el
      resumen (`digest_enabled`).
    - Contenido: cantidades por motivo de escalamiento y hasta 10 nombres con ese motivo **en
      palabras** (`check_in` = "check-in con temas para conversar", tareas vencidas, sin buddy).
      Nunca los motivos de la señal (decisión 10), respuestas ni comentarios. Incluye el link al
      panel.
    - Los mails con cupo (ayuda, resumen, alerta al líder) pueden quedar `suppressed`/`quota` en
      un día con muchos pulsos, porque los pulsos suman al conteo de 500 por día. El aviso en la
      app se crea siempre.
    - No se reusa `email_member_subscriptions` para no redefinir las funciones de B4.

### C. Panel de salud del onboarding

14. **Ruta nueva `/dashboard/onboarding-health`** con `onboarding:view`, enlazada desde el
    encabezado de `/dashboard/onboarding`.
    - **Población:** ingresos con `hire_date` entre `hoy - window_days` y `hoy + 14`, que no
      estén `exited`. Los que salieron dentro de la ventana se cuentan aparte como "salidas
      tempranas".
    - La señal, sus motivos, la autonomía declarada y las respuestas aparecen solo con
      `onboarding:edit`; si no, la RPC devuelve `null` en esos campos.

15. **De dónde salen las tareas.**
    - Vencida = no hecha, no oculta, con `due` anterior a hoy (fecha de la empresa) y con el
      ingreso todavía en `upcoming_hire` u `onboarding`. Un ingreso que ya pasó a `active` no
      suma tareas vencidas aunque su checklist haya quedado a medias.
    - Los ids de paso se leen como `bigint` y con cuidado: los pasos propios tienen
      `id = Date.now()`, que no entra en un `integer`. Un id que no sea un número entero de hasta
      15 dígitos se ignora (no rompe el panel).
    - Por **área responsable**, se usa `step.area` (o, si falta, `step.owner`), recortado, en
      minúsculas y sin espacios dobles. Se muestra el primer texto original que aparece. Top 10 y
      "Otras". Los pasos `assignee = "buddy"` van al grupo "Buddy".
    - Por **área del ingreso**, se usa `employees.department_id`.
    - Limitación declarada en pantalla: el área de una tarea es texto libre que escribe la
      empresa.

16. **Fecha de cumplimiento puesta por el servidor.** `save_employee_checklist` (se redefine)
    agrega `doneOn` a cada paso:
    - si el paso pasa de no hecho a hecho, `doneOn = org_today`;
    - si deja de estar hecho, se borra;
    - si ya estaba hecho, se copia el `doneOn` del estado anterior.
    - Los pasos se emparejan **por id**, aunque cambien de fase. Un paso nuevo que llega ya hecho
      recibe `org_today`.
    - El `doneOn` que mande el cliente **se ignora siempre**. Rige desde el deploy, sin
      retroactivos: los pasos hechos antes quedan "sin fecha".
    - Como es la misma función, también aplica a los checklists de `offboarding` (no molesta y
      queda la fecha).

17. **Checklist materializado.** El cron crea la fila del checklist por defecto para los ingresos
    de la ventana que no la tienen y que están en `upcoming_hire` u `onboarding` (los mismos que
    lista `/dashboard/onboarding`). Corre en todas las empresas, tengan pulsos o no: lo que crea
    es idéntico a lo que el navegador ya muestra.
    - Usa `checklistFor(hire_date)` de `src/lib/onboarding-model.ts`, lo mismo que hoy arma el
      navegador (`dashboard.onboarding.tsx`, alrededor de la línea 682:
      `saved?.state.phases ?? checklistFor(...)`). `checklistFor` deja todos los pasos con
      `done: false`, así que lo materializado es idéntico a lo que RR.HH. ya ve, con
      `hiddenStepIds: []` y `hiddenPhaseIds: []`. La T0 lo vuelve a confirmar: si el cliente
      cambia cómo arma el default, la materialización se ajusta o se desactiva.
    - Solo inserta (`on conflict do nothing`, versión 1), como mucho 50 por tick, y audita
      `onboarding_checklist.materialized`.
    - Carrera aceptada: si alguien tenía abierta la pantalla con el checklist sin fila y edita
      justo después de la materialización, su guardado manda `expected = 0` contra la versión 1
      y recibe `stale_version`. El cliente ya maneja ese caso (aviso y recarga,
      `dashboard.onboarding.tsx`); pasa una sola vez por ingreso.
    - Sin esto, los ingresos que nadie abrió (justo los más descuidados) no tendrían tareas que
      medir.

18. **Aproximación al tiempo hasta ser productivo.** HUMA no tiene datos de desempeño, así que
    son dos medidas y la pantalla lo explica.
    - **Autonomía declarada** (solo con `onboarding:edit`): la primera etapa en la que una
      pregunta de autonomía (`bd_autonomy` del día 30, `nh_autonomy` del día 90 o `mg_autonomy`)
      dio 4 o más. Se muestra como distribución: "al día 30", "al día 90", "no a los 90" y "sin
      dato". La granularidad es la del pulso.
    - **Días hasta completar el onboarding:** el `doneOn` más tardío de los pasos no ocultos
      cuando todos están hechos. Si no hay fechas, el `effective_date` del evento
      `onboarding_completed`. Mediana por área del ingreso y por mes de ingreso, con su `n`.
    - **KPI de validación** (`onboarding:edit`): salidas dentro de la ventana y cuántas tuvieron
      `watch` o `at_risk` antes de salir.

19. **Cumplimiento del buddy.**
    - Por ingreso, cuatro indicadores:
      - buddy asignado a más tardar en `hire_date`;
      - pasos del buddy hechos a tiempo (`doneOn <= due`);
      - pulsos del buddy respondidos;
      - contacto informado (`bd_contact` = sí, o `nh_buddy_contact` = sí).
    - Por buddy: carga actual (decisión 22) y el porcentaje promedio de esos indicadores entre los
      ingresos que tiene a cargo.

20. **KPIs del encabezado:**
    - ingresos en la ventana;
    - ingresos con tareas vencidas y total de tareas vencidas;
    - tasa de respuesta por destinatario;
    - porcentaje con buddy a tiempo;
    - mediana de días hasta completar el onboarding;
    - "necesitan atención" (`watch` y `at_risk`, solo con edit);
    - ingresos sin mail laboral (no reciben pulsos).

    Exportar CSV: solo agregados (áreas, medianas, tasas), con celdas neutralizadas. Nunca
    respuestas ni señales por persona.

### D. Ranking sugerido de buddy

21. **Sugerencia, no asignación automática.** El panel del buddy muestra las 5 mejores opciones
    con los motivos, y RR.HH. confirma con el `assign_onboarding_buddy` de siempre. La asignación
    automática sin confirmación queda en "Decisiones tuyas" (por defecto, no). Cuando un ingreso
    queda sin buddy, el aviso de la decisión 12 lleva a esta lista.

22. **Filtros que excluyen.** Queda afuera quien:
    - sea el propio ingreso;
    - sea **su líder** (`manager_id`);
    - tenga como jefe al ingreso (sus reportes directos);
    - no esté `active` (se excluyen `onboarding`, `upcoming_hire`, `offboarding` y `exited`);
    - no tenga mail laboral;
    - tenga menos de **180 días** de antigüedad;
    - ya tenga **3 o más ingresos a cargo**.

    "A cargo" = fila vigente cuyo ingreso no está `exited` y sigue en `upcoming_hire` u
    `onboarding`, o ingresó hace menos de **90 días** (fijo en v1). No usa `window_days` a
    propósito: así la migración del ranking (T2) no lee `onboarding_pulse_settings`, que crea
    T1, y las dos tareas corren en paralelo.

23. **Puntaje** (constantes en la función SQL, documentadas en su comentario y en `docs/DATA.md`;
    que la empresa las configure queda para la fase 2):

    | Criterio                                                                                                                    | Puntos | Código del motivo   |
    | --------------------------------------------------------------------------------------------------------------------------- | ------ | ------------------- |
    | Misma área (`department_id`)                                                                                                | +40    | `same_department`   |
    | Misma sede, cuando ninguno de los dos es `remote`                                                                           | +20    | `same_location`     |
    | Misma modalidad (`modality`)                                                                                                | +5     | `same_modality`     |
    | Habla el idioma nativo del ingreso, **solo si** ese idioma no es el `default_locale` de la empresa (si no, coinciden todos) | +15    | `shares_language`   |
    | Antigüedad de 1 a 5 años                                                                                                    | +15    | `tenure_sweet_spot` |
    | Antigüedad de más de 5 años                                                                                                 | +10    | `tenure_senior`     |
    | Antigüedad de 180 a 364 días                                                                                                | +5     | `tenure_recent`     |
    | Mismo puesto (`position`, sin distinguir mayúsculas)                                                                        | +5     | `same_position`     |
    | Ya fue buddy al menos una vez                                                                                               | +5     | `experienced`       |
    | Sin ingresos a cargo                                                                                                        | +10    | `available`         |
    | Por cada ingreso a cargo                                                                                                    | −15    | `load_1`, `load_2`  |
    | Ausencia no anulada que se cruza con los primeros 7 días del ingreso                                                        | −30    | `away_first_week`   |
    - Desempate: menor carga, después mayor antigüedad y después nombre.
    - "Seniority" significa **antigüedad en la empresa**, porque no hay columna de nivel. La
      categoría de convenio de B17 (`employee_labor_agreements.category`) se puede sumar como
      criterio en otra versión.

24. **Arreglo de B13.** `assign_onboarding_buddy` (se redefine) rechaza al líder del ingreso con
    el error nuevo `buddy_is_manager` (P0001) y su clave i18n. Es lo que pedía la decisión 6 de
    B13 y la implementación no hacía.

25. **Privacidad del ranking.**
    - La RPC pide `onboarding:edit` (solo la usa quien asigna). Si el ingreso no está en
      `upcoming_hire` u `onboarding`, da `not_onboarding` (P0001), igual que
      `assign_onboarding_buddy`.
    - Lee `absences` dentro de la función (definer) aunque quien asigna no tenga
      `absences:view`: es una filtración mínima y aceptada (solo "no disponible la primera
      semana", sin tipo ni fechas).
    - Devuelve **códigos de motivo**: nunca qué idiomas habla nadie ni el tipo o las fechas de una
      ausencia (`away_first_week` solo dice "no disponible la primera semana").

### E. Fase 2 (sin tareas en este bloque): checklist sugerido con IA

26. Queda fuera de las tareas de B20. Lo que sí se fija:
    - **Datos que necesita:** checklists completos de ingresos anteriores, con sus pasos
      (título, área, `due` relativo a `hire_date`, `doneOn`, si estaba oculto, si era del buddy y
      si venía de la plantilla, que se sabe porque sus ids son 101–402, o si era propio).
      Puesto, área, sede, modalidad y tipo de contrato del ingreso. Resultados: escalas de
      `nh_setup`, `nh_resources` y `nh_clarity`, días hasta completar y si salió en los primeros
      90 o 180 días.
    - **Mínimo:** 5 onboardings completos del mismo área o del mismo puesto normalizado. Con
      menos, se ofrece la plantilla de HUMA.
    - **Paso previo sin IA:** "checklist sugerido por frecuencia", con los pasos que aparecen en
      el 60 % o más de los checklists del área y su desfase mediano. Es determinístico y barato,
      y alcanza para medir si vale la pena la IA.
    - **IA:** con la infraestructura y las decisiones de B8 parte C (proveedor, modelo,
      retención cero, subencargado). Al modelo **solo le llegan agregados** (títulos, frecuencias,
      desfases y áreas): nunca nombres, comentarios ni respuestas de pulsos.
    - La salida es un borrador que se valida contra el esquema de `OnbPhase`. RR.HH. lo revisa y
      lo edita; **nunca se aplica solo**. Hace falta un set de evaluación antes de elegir modelo.
    - Lo que la fase 1 deja listo: `doneOn` (decisión 16), checklists materializados (decisión 17) y respuestas de pulsos con ids estables.

## Modelo de datos

Migraciones (todas en el rango asignado):

| Archivo                                                              | Tarea | Contenido                                                                                         |
| -------------------------------------------------------------------- | ----- | ------------------------------------------------------------------------------------------------- |
| `supabase/migrations/20270107000000_onboarding_pulses_enums.sql`     | T1    | Solo `alter type ... add value` (no se pueden usar en la misma transacción)                       |
| `supabase/migrations/20270107000100_onboarding_pulses.sql`           | T1    | Tipos nuevos, tablas de pulsos, checks del outbox, RPCs de pulsos (admin, públicas y cron), purga |
| `supabase/migrations/20270107000200_onboarding_health.sql`           | T3    | `doneOn`, materialización, señal, escalamiento, resumen, panel, hook de alertas al líder          |
| `supabase/migrations/20270107000300_buddy_matching.sql`              | T2    | Ranking y `assign_onboarding_buddy` con el chequeo del líder                                      |
| `supabase/migrations/20270107000400_onboarding_pulses_demo_seed.sql` | T9    | Semilla de demo (empresa de demo solamente)                                                       |

**Orden de migraciones con otros bloques.** `deploy.yml` aplica con `--include-all`, así que
una migración con timestamp anterior a la última ya aplicada no se rechaza. Pero staging aplica
en **orden de merge** y `db reset`/CI en **orden de timestamp**. Para cada función o check
compartido (ver "Puntos compartidos"), el cuerpo completo vigente tiene que quedar en la
migración de **timestamp más alto**; si no, staging y una base nueva quedan distintas.

- Un bloque con timestamp **posterior** que redefine lo mismo (hoy ninguno: B22,
  `20270109`, solo toca la política de `exit_details`) copia el cuerpo de B20.
- Un bloque con timestamp **anterior** que redefine lo mismo y se mergea **después** de B20
  (B14, `20270101`, recrea los checks del outbox) no puede arreglarlo desde su rango. Lo decide
  el coordinador: mergear en orden de timestamp, o una migración de arreglo con timestamp
  posterior que asigna él. El orden recomendado de `docs/plan/README.md` mergea B14 antes que
  B20, así que B20 copia los checks de B14 y el caso no se da. La T0 lo detecta y lo anota en `docs/B20-DESIGN.md`. B20 no sale
  de su rango por su cuenta.

```text
-- 20270107000000_onboarding_pulses_enums.sql
alter type public.email_kind add value if not exists 'onboarding_pulse';
alter type public.email_kind add value if not exists 'onboarding_pulse_reminder';
alter type public.email_kind add value if not exists 'onboarding_help_requested';
alter type public.email_kind add value if not exists 'onboarding_digest';
alter type public.org_notification_kind add value if not exists 'onboarding_attention';
alter type public.leader_milestone add value if not exists 'onboarding_check_in';

-- 20270107000100_onboarding_pulses.sql (tipos nuevos: se pueden usar en la misma migración)
create type public.onboarding_pulse_audience as enum ('new_hire', 'buddy', 'manager');
create type public.onboarding_pulse_stage as enum ('first_week', 'first_month', 'third_month');

onboarding_pulse_settings        -- sin fila = pulsos apagados
  organization_id uuid pk (FK organizations on delete cascade)
  enabled boolean not null default false
  enabled_at timestamptz                      -- se fija cada vez que pasa de false a true
  new_hire_offsets smallint[] not null default '{7,30,90}'
  buddy_offsets smallint[] not null default '{7,30}'
  manager_offsets smallint[] not null default '{}'
  send_hour_local smallint not null default 10 check (0..23)
  reminder_after_days smallint not null default 3 check (0..7)
  window_days smallint not null default 90 check (30..180)
  overdue_escalation_days smallint not null default 3 check (0..30)   -- 0 = sin escalamiento por tareas
  digest_enabled boolean not null default false
  digest_hour_local smallint not null default 9 check (0..23)
  updated_by uuid (FK auth.users on delete set null), updated_at timestamptz
  check: private.pulse_offsets_valid(new_hire_offsets, window_days, 1)
     and private.pulse_offsets_valid(buddy_offsets, window_days, 1)
     and private.pulse_offsets_valid(manager_offsets, window_days, 15)
     -- de min a 180, sin repetir, en orden creciente, <= window_days y como mucho uno por
     -- etapa de private.pulse_stage_for (o sea, hasta 3)
  select: onboarding:view

onboarding_pulse_invitations     -- tiene tokens: SIN política de select y sin grants a authenticated
  id uuid pk, organization_id
  employee_id uuid                            -- el ingreso (sujeto)
  respondent_employee_id uuid                 -- quien responde (el ingreso, el buddy o el líder)
  audience onboarding_pulse_audience, stage onboarding_pulse_stage
  offset_days smallint check (1..180), due_on date
  questions jsonb not null check (private.survey_questions_valid(questions))
  catalog_version text not null check (~ '^[0-9]{4}-[0-9]{2}$')
  token_nonce text null check (~ '^[A-Za-z0-9_-]{22}$'), token_hash text null unique check (~ '^[0-9a-f]{64}$')
  check ((token_nonce is null) = (token_hash is null))
    -- NULLABLES a propósito (distinto de onboarding_buddy_links): solo la semilla de demo (T9) los deja
    -- en null. onboarding_pulse_issue siempre los llena; resolve/submit buscan por hash (un null nunca
    -- coincide) y onboarding_pulse_mail_context devuelve link null si token_nonce es null.
  expires_at timestamptz not null
  created_at timestamptz not null default now()   -- onboarding_pulse_issue lo fija en p_now (recordatorios y purga lo usan)
  reminded_at timestamptz, responded_at timestamptz, revoked_at timestamptz
  unique (organization_id, id)
  unique (organization_id, employee_id, audience, stage)        -- decisión 2: una por etapa
  check ((audience = 'new_hire') = (respondent_employee_id = employee_id))
  check (stage = private.pulse_stage_for(offset_days))
  FKs compuestas (organization_id, employee_id) y (organization_id, respondent_employee_id)
    → employees on delete cascade
  índices: (organization_id, employee_id), pendientes (expires_at) where responded_at is null and revoked_at is null

onboarding_pulse_responses       -- identificadas: SIN política de select y sin grants a authenticated
  id uuid pk, organization_id
  invitation_id uuid not null unique, FK compuesta → onboarding_pulse_invitations on delete cascade
  employee_id, respondent_employee_id, audience, stage, offset_days   -- copiados de la invitación
    FKs compuestas (organization_id, employee_id) y (organization_id, respondent_employee_id) → employees
  submitted_at timestamptz not null default now()
  answers jsonb not null check (jsonb_typeof = 'object' and pg_column_size <= 16384)
  attention_reasons text[] not null default '{}'
  processed_at timestamptz                    -- lo marca el cron (T3) al escalar
  índices: (organization_id, employee_id, submitted_at desc), (processed_at) where processed_at is null
  lectura: solo por onboarding_pulse_responses_for (onboarding:edit, auditada) y por las RPCs definer
    del panel (agregados)

triggers "no cambiar de organización" en las tres tablas (patrón private.buddy_same_org)
email_outbox: se recrean email_outbox_link_table_check (+ 'onboarding_pulse_invitations') y
  email_outbox_link_purpose_check (+ 'pulse'), con la lista COMPLETA vigente al implementar

-- 20270107000200_onboarding_health.sql
create type public.onboarding_risk_level as enum ('ok', 'watch', 'at_risk');
create type public.onboarding_escalation_reason as enum ('help_requested', 'at_risk', 'overdue_tasks', 'no_buddy');

onboarding_risk_state            -- una fila por ingreso evaluado (estado actual)
  organization_id, employee_id, pk (organization_id, employee_id), FK compuesta → employees
  level onboarding_risk_level not null, reasons text[] not null default '{}'
  since date not null, evaluated_on date not null, updated_at timestamptz
  select: onboarding:edit

onboarding_risk_events           -- historial: una fila cada vez que cambian el nivel o los motivos
  id uuid pk, organization_id, employee_id (FK compuesta), level, reasons text[]
  evaluated_on date not null, created_at timestamptz default now()
  leader_alerted_at timestamptz               -- alerta al líder encolada (decisión 8)
  índice (organization_id, employee_id, created_at desc)
  select: onboarding:edit

onboarding_escalations           -- idempotencia del escalamiento (decisión 12)
  id uuid pk, organization_id, employee_id (FK compuesta), reason onboarding_escalation_reason
  period_key text not null check (length <= 80)   -- id de respuesta | fecha de la evaluación | 'YYYY-Www' | 'once'
  notification_id uuid (FK org_notifications on delete set null), created_at
  unique (organization_id, employee_id, reason, period_key)
  select: onboarding:edit

onboarding_digest_subscriptions
  organization_id, user_id, created_at, pk (organization_id, user_id)
  FK (organization_id, user_id) → memberships (organization_id, user_id) on delete cascade
  select: la propia fila (user_id = auth.uid()) o owner/admin
```

Todas las tablas nuevas llevan `organization_id` (FK con `on delete cascade`), `enable` y `force
row level security`, solo políticas de `select`, `revoke all ... from public, anon,
authenticated, service_role` y después `grant select` donde corresponde (patrón de
`20261222000100_buddy.sql`).

**RPCs** (`security definer`, `set search_path = ''`, `revoke execute ... from public, anon`;
permiso, después la fila dentro de la empresa, después la escritura, después `audit_log` en la
misma transacción). Errores: `42501` sin permiso, `22023` entrada inválida, `P0002` no
encontrado y `P0001` con código de negocio.

```text
-- 0100: privadas (sin execute para nadie)
private.pulse_offsets_valid(p_offsets smallint[], p_window smallint, p_min smallint) returns boolean   immutable
private.pulse_stage_for(p_offset smallint) returns onboarding_pulse_stage                           immutable
private.pulse_core_ids(p_audience, p_stage, p_has_buddy boolean) returns text[]                      immutable
private.pulse_questions_ok(p_audience, p_stage, p_has_buddy, p_questions jsonb) returns boolean
    -- survey_questions_valid + todas las núcleo + <= 7 + sin 'nps' + sin 'dimension'
private.pulse_attention(p_audience, p_answers jsonb) returns text[]                                 immutable
private.pulse_respondent(p_org, p_employee, p_audience, p_due date) returns uuid
    -- el ingreso; el buddy vigente asignado <= due - 3 días y distinto del manager_id;
    -- o el manager_id que no esté exited; null si no hay
private.pulse_eligible(p_org, p_employee, p_audience, p_offset, p_respondent, p_today) returns boolean
private.op_ip_bucket(p_action text, p_ip inet) returns text        -- igual que private.sv_ip_bucket, prefijo 'op:'

-- 0100: con sesión
save_onboarding_pulse_settings(p_org, p_patch jsonb, p_ip) returns void                  onboarding:edit
    -- claves: enabled, newHireOffsets, buddyOffsets, managerOffsets, sendHourLocal, reminderAfterDays,
    -- windowDays, overdueEscalationDays, digestEnabled, digestHourLocal; claves desconocidas → 22023.
    -- Al encender fija enabled_at = now(). Al apagar revoca las invitaciones sin responder.
    -- Audita 'onboarding_pulse.settings_saved' con el patch.
onboarding_pulse_status(p_org, p_employee uuid default null) returns jsonb               onboarding:view
    -- sin p_employee: por ingreso de la ventana: [{employeeId, pulses: [{audience, offsetDays, stage, dueOn,
    -- status: scheduled|sent|responded|expired|revoked|skipped_no_email|skipped_no_buddy|skipped_no_manager,
    -- sentAt, respondedAt}]}]. Con p_employee: además, todas las invitaciones de esa persona aunque
    -- esté fuera de la ventana (las usa la línea de tiempo de B19; los "skipped" y "scheduled" solo
    -- dentro de la ventana). Nunca respuestas.
onboarding_pulse_responses_for(p_org, p_employee, p_ip) returns jsonb                    onboarding:edit
    -- volatile: audita 'onboarding_pulse.responses_viewed' {employeeId, count} en la misma transacción.
    -- [{responseId, audience, stage, offsetDays, submittedAt, respondentName, questions, answers, attentionReasons}]
revoke_onboarding_pulse(p_org, p_invitation, p_ip) returns void                          onboarding:edit
    -- revoca un link pendiente (se mandó mal o se filtró). Audita.

-- 0100: públicas (solo service_role)
onboarding_pulse_resolve(p_token_hash text, p_ip inet) returns jsonb
    -- {status: open|responded|invalid|rate_limited, org{displayName, logoPath, locale},
    --  respondentFirstName, subjectFirstName (null si audience = new_hire), audience, stage, questions, expiresAt}
onboarding_pulse_submit(p_token_hash text, p_answers jsonb, p_ip inet) returns jsonb
    -- {status: ok|responded|invalid|rate_limited|invalid_answers}. Bloquea la invitación (for update),
    -- valida con private.survey_answers_valid(i.questions, answers) (textos de 1 a 2000), recorta
    -- textos, inserta la respuesta con attention_reasons, marca responded_at y audita
    -- 'onboarding_pulse.submitted' {invitationId, audience, stage} con p_ip. Nunca las respuestas.

-- 0100: cron (solo service_role)
onboarding_pulse_due(p_now timestamptz default now(), p_limit integer default 200)
  returns table (organization_id, employee_id, audience, offset_days, stage, due_on,
                 respondent_employee_id, locale text, subject_first_name text, has_buddy boolean)
    -- empresas con enabled, a su send_hour_local, en día hábil (decisión 2), due_on <= hoy <= due_on + 4,
    -- due_on >= fecha local de enabled_at, sin invitación previa para (ingreso, destinatario, etapa),
    -- con quien responde resuelto y con mail laboral.
onboarding_pulse_issue(p_items jsonb, p_now timestamptz default now()) returns integer
    -- [{organizationId, employeeId, audience, offsetDays, respondentEmployeeId, questions,
    --   catalogVersion, tokenNonce, tokenHash}] (como mucho 500). Recibe el MISMO p_now que
    -- onboarding_pulse_due (si no, un tick simulado con --at o un test en fin de semana descartaría
    -- todo). Vuelve a validar con pulse_eligible (con la fecha local de p_now) y pulse_questions_ok,
    -- y exige respondentEmployeeId = private.pulse_respondent(...) recalculado (nunca confía en el
    -- que manda el Worker); descarta lo inválido. Inserta con created_at = p_now,
    -- expires_at = p_now + 14 days y tokens no nulos (on conflict do nothing) y encola kind 'onboarding_pulse', template_key 'onboarding_pulse',
    -- recipient 'employee' = quien responde, to = su work_email, params {invitationId},
    -- link_table 'onboarding_pulse_invitations', purpose 'pulse', clave 'pulse:<id>:invite'.
    -- Con private.email_enqueue(..., p_enforce_quota => false), como survey_issue_lifecycle_invites:
    -- con cupo, una sola empresa pasada de su tope diario levantaría P0001 y revertiría el lote
    -- entero (todas las empresas) en cada tick. email_enqueue_auto no sirve acá porque no lleva link.
onboarding_pulse_due_reminders(p_now, p_limit integer default 200) returns integer
    -- sin responder, sin revocar, vigentes, reminded_at null, emitidas hace >= reminder_after_days días
    -- (> 0), a la send_hour_local y en día hábil. Clave 'pulse:<id>:reminder'. También sin cupo.
    -- Los mails sin link (ayuda, resumen, alerta al líder) usan private.email_enqueue_auto, que
    -- aplica el cupo y, si se pasa, deja la fila en 'suppressed'/'quota' sin revertir nada.
onboarding_pulse_expire(p_now) returns integer
    -- revoca las pendientes cuyo ingreso pasó a offboarding/exited, cuyo buddy ya no es el vigente
    -- o cuyo líder ya no es el manager_id actual.
onboarding_pulse_purge(p_now) returns integer
    -- borra invitaciones (y en cascada sus respuestas) con created_at < p_now - 24 months.
onboarding_pulse_mail_context(p_id uuid) returns jsonb
    -- para filas del outbox de kind onboarding_pulse / onboarding_pulse_reminder:
    -- {link: {purpose:'pulse', nonce, expiresAt} | null si ya respondió, se revocó, venció o no tiene token,
    --  params: {audience, stage, subjectFirstName, expiresAt}}. queue.ts lo suma al contexto.

-- 0200: privadas
private.checklist_stamp_done(p_old jsonb, p_new jsonb, p_today date) returns jsonb
    -- decisión 16; tolera jsonb mal formado (sin casts que puedan fallar, como private.buddy_tasks)
private.checklist_steps(p_org, p_employee)
  returns table (step_id bigint, title text, area text, due date, done boolean, done_on date,
                 assignee text, hidden boolean)
    -- bigint: los pasos propios tienen id = Date.now(). Ids que no sean enteros de hasta 15 dígitos,
    -- fechas inválidas o pasos que no sean objetos se ignoran (sin casts que fallen)
private.onboarding_risk(p_org, p_employee, p_today) returns table (level onboarding_risk_level, reasons text[])
private.member_can(p_org, p_user uuid, p_module app_module, p_level access_level) returns boolean
    -- para el cron: el patrón de preboarding_submit (membresía activa y owner/admin, o module_permissions);
    -- sin auth.uid() ni MFA
private.leader_milestone_on(...)   -- SE REDEFINE: cuerpo vigente + "when 'onboarding_check_in' then return null;"
                                   -- + "else return null;" para que un valor futuro no vuelva a cortar el cron

-- 0200: con sesión
save_employee_checklist(...)          -- SE REDEFINE: cuerpo vigente + p_state := checklist_stamp_done(estado viejo, p_state, org_today)
onboarding_health(p_org, p_department uuid default null) returns jsonb                    onboarding:view
    -- forma en la sección "Contrato del panel"; los campos de la señal y la autonomía van en null sin onboarding:edit
onboarding_digest_status(p_org) returns jsonb                                              onboarding:view
    -- {subscribed: boolean (la propia), recipients: integer (suscriptos que hoy siguen con edit)}
set_onboarding_digest_subscription(p_org, p_enabled boolean, p_ip) returns void           onboarding:edit (la propia)
    -- apagar la propia suscripción solo pide ser miembro activo (private.has_role con los cuatro roles):
    -- quien perdió el permiso se puede dar de baja
onboarding_pulse_participation(p_org, p_from date, p_to date) returns jsonb               onboarding:view o analytics:view
    -- tasa por destinatario y etapa; null si hubo menos de 5 invitaciones en el período

-- 0200: cron (solo service_role)
onboarding_materialize_due(p_now, p_limit integer default 50)
  returns table (organization_id, employee_id, hire_date)        -- ingresos de la ventana sin fila de checklist
onboarding_materialize_checklists(p_items jsonb) returns integer
    -- [{organizationId, employeeId, state}]: valida forma, tamaño (<= 65536) y checklist_assignees_valid;
    -- insert ... on conflict (employee_id, kind) do nothing; audita 'onboarding_checklist.materialized'
onboarding_health_process(p_now) returns jsonb
    -- en este orden, con un límite por paso:
    -- (1) respuestas con processed_at null: help_requested → escalamiento + aviso (motivo check_in,
    --     sin nombre ni employee_id) + mail (en este mismo tick) a cada suscripto de onboarding_digest_subscriptions
    --     con private.member_can(..., 'onboarding', 'edit'), aunque digest_enabled esté apagado
    --     (kind 'onboarding_help_requested', recipient 'member', mail de auth.users,
    --     clave 'onb_help:<respuesta>:<usuario>'); marca processed_at;
    -- los pasos (2) a (5) solo para empresas con onboarding_pulse_settings.enabled (decisión 12):
    -- (2) evalúa la señal (onboarding_risk) de los ingresos de la ventana con evaluated_on < hoy local
    --     o con respuestas nuevas (como mucho 500); upsert del estado e historial si cambió;
    --     paso a at_risk → escalamiento + aviso (check_in, sin nombre ni employee_id);
    -- (3) tareas vencidas (si overdue_escalation_days > 0) y falta de buddy (si la empresa usa buddy:
    --     alguna fila en onboarding_buddies con assigned_at en los últimos 12 meses, decisión 11)
    --     → escalamiento + aviso con nombre;
    -- (4) alertas al líder pendientes (events at_risk de los últimos 7 días con leader_alerted_at null,
    --     setting 'onboarding_check_in' activo, a su send_hour_local, reglas de la decisión 8, sin otra
    --     fila 'onboarding_check_in' de ese ingreso en leader_alert_log en los últimos 30 días):
    --     insert en leader_alert_log (on conflict do nothing) + email_enqueue_auto(kind 'automation',
    --     template_key 'leader_onboarding_check_in', template del setting o null, recipient = el líder,
    --     params {leaderAlert: true, logId, milestone, employeeId, milestoneOn},
    --     clave 'leader:onboarding_check_in:<empleado>:<fecha>'); después update leader_alert_log
    --     set outbox_id (como run_leader_alerts) y onboarding_risk_events.leader_alerted_at;
    -- (5) resumen a la digest_hour_local, si digest_enabled: por suscripto que hoy siga con
    --     onboarding:edit (private.member_can), si hay ítems, kind 'onboarding_digest',
    --     clave 'onb_digest:<usuario>:<fecha local>'.
    -- Devuelve {helped, evaluated, escalated, leaderAlerts, digests}.
onboarding_health_purge(p_now) returns integer
    -- retención (decisión tuya, 24 meses por defecto, la misma que las respuestas): borra
    -- onboarding_risk_events y onboarding_escalations con created_at < p_now - 24 months, y
    -- onboarding_risk_state con evaluated_on < p_now - 24 months. Son datos derivados de las respuestas.
onboarding_hr_mail_context(p_id uuid) returns jsonb
    -- para onboarding_help_requested: {params: {employeeFirstName, employeeLastName}}
    -- para onboarding_digest: {params: {counts: {checkIn, overdue, noBuddy}, items: [{name, reason}] (<= 10)}}

-- 0300
onboarding_buddy_suggestions(p_org, p_employee, p_limit integer default 5) returns jsonb   onboarding:edit
    -- [{employeeId, name, position, departmentName, locationName, score, load, reasons: text[]}]
    -- lee employee_personal y absences dentro de la función (definer) y solo devuelve códigos (decisión 25)
assign_onboarding_buddy(...)   -- SE REDEFINE: cuerpo vigente + "if p_buddy = v_hire.manager_id then raise 'buddy_is_manager'"
                               -- (P0001), después de 'buddy_is_new_hire' y antes de leer al buddy.
                               -- Las asignaciones vigentes donde ya pasa no se tocan (decisión 3 las trata como "sin buddy").

-- 0400
onboarding_pulse_seed(p_organization_id uuid, p_rows jsonb) returns integer
    -- solo la empresa de demo (misma marca que survey_seed_responses: 100 o más external_ref '^E-[0-9]{4}$');
    -- crea invitaciones ya respondidas (token_nonce y token_hash null: nunca abren la página) y sus
    -- respuestas, validadas con pulse_questions_ok y survey_answers_valid, con processed_at null.
    -- Fechas: cada ítem de p_rows trae submittedAt (en el pasado, nunca now() para todos, porque la
    -- "última respuesta" y declining_scores dependen del orden); due_on = hire_date + offset_days,
    -- created_at = due_on (a la send_hour_local), responded_at = submitted_at = submittedAt y
    -- expires_at = created_at + 14 days. Se rechaza submittedAt anterior a created_at o futuro.
    -- Enciende los pulsos de la empresa de demo (insert en onboarding_pulse_settings con enabled = true
    -- y enabled_at = now(), on conflict do nothing: no pisa una configuración existente), porque sin
    -- enabled los pasos (2) a (5) de onboarding_health_process no corren y el panel no mostraría la
    -- señal. Sin outbox ni auditoría. Solo service_role (revoke de public, anon y authenticated).
```

Ninguna de estas funciones toca `email_render_context` ni `email_run_automations`: los datos del
mail se suman en `src/server/email/queue.ts` con las dos RPCs `*_mail_context` (patrón de
`leader_alert_render_vars`).

**Contrato del panel** (lo que devuelve `onboarding_health`):

```text
{ window: {from, to, days},
  kpis: { hires, hiresWithOverdue, overdueTasks, noWorkEmail,
          responseRate: {new_hire, buddy, manager},          -- null si no hubo invitaciones
          buddyOnTimePct, medianDaysToComplete,
          attention: {watch, atRisk} | null,                  -- solo con edit
          earlyExits: {count, flaggedBefore | null} },        -- flaggedBefore solo con edit
  overdueByArea: [{area, count, hires}],                      -- top 10 + {area: null} = "Otras"
  overdueByDepartment: [{departmentId, name, count, hires}],
  timeToComplete: {byDepartment: [{departmentId, name, n, median}], byCohort: [{month, n, median}]},
  autonomy: {by30, by90, notBy90, noData} | null,             -- solo con edit
  buddies: [{buddyEmployeeId, name, load, compliancePct}],
  people: [{employeeId, name, departmentName, hireDate, stage, day, overdueCount, buddyName,
            buddyOnTime, pulses: [{audience, offsetDays, status}],
            risk: {level, reasons, since} | null}] }          -- risk solo con edit
```

**Server functions y archivos de app** (patrón B13: `src/lib/<dominio>.functions.ts` +
`src/server/<dominio>/` + `src/lib/<dominio>/{types,schemas,queries,hooks}.ts`; las guardas con
`requireModule(session, ["onboarding"], level)` de `src/server/people/context.ts`, como
`src/lib/buddy.functions.ts`):

- `src/lib/onboarding-pulses.functions.ts`:
  - `getPulseSettingsFn` (view) y `savePulseSettingsFn` (edit);
  - `getPulseStatusFn` (view);
  - `getPulseResponsesFn` (edit; la RPC audita la lectura, así que el servicio la llama con
    `p_ip`);
  - `revokePulseFn` (edit).
- `src/lib/onboarding-pulse-public.functions.ts`: `resolvePulseFn` (GET) y `submitPulseFn`
  (POST), sin `authMiddleware`, como `src/lib/survey-public.functions.ts`.
- `src/lib/onboarding-health.functions.ts`:
  - `getOnboardingHealthFn` (view);
  - `setDigestSubscriptionFn`: sin `requireModule` (solo `authMiddleware` y la empresa activa),
    porque la RPC decide: suscribirse pide `onboarding:edit` y darse de baja solo membresía activa
    (quien perdió el permiso tiene que poder darse de baja);
  - `getDigestSubscriptionFn` (view);
  - `getPulseParticipationFn` (onboarding:view **o** analytics:view).
- `src/lib/buddy.functions.ts` (existente): `getBuddySuggestionsFn` (edit).
- Cron: `src/server/onboarding-pulses/job.ts` exporta `onboardingTickJob`:
  - nombre `onboarding.tick`;
  - `shouldRun: minuto UTC % 15 === 9`; si otro bloque ya tomó ese minuto, el siguiente libre;
  - presupuesto de 20 s;
  - se registra en `src/server/cron/jobs.ts` **antes** de `email.drain`.
  - Pasos, cada uno con su `try/catch` y logs solo con cantidades: `onboarding_pulse_expire` →
    `onboarding_materialize_due` + `checklistFor` + `onboarding_materialize_checklists` →
    `onboarding_pulse_due` + catálogo + `newDerivedLink("pulse")` + `onboarding_pulse_issue`
    (con el mismo `p_now`) → `onboarding_pulse_due_reminders` → `onboarding_health_process` →
    `onboarding_pulse_purge` y `onboarding_health_purge` **solo en la hora 3 UTC** (con minuto
    %15 = 9 el tick que corre es el de las 03:09; un `minute === 0` no correría nunca).
  - **CPU (verificar):** en Workers Free el límite es de 10 ms de CPU por invocación
    (`fuentes-externas.md`); la espera de red no cuenta, pero el HMAC de cada link, el armado del
    catálogo y el render sí. 200 links por tick más el drain del mismo minuto pueden pasarse.
    Arrancar con lotes de 50 (`p_limit`), medir en staging con `exceededCpu` en los logs y subir
    si alcanza. El límite de subrequests por invocación (cada RPC es una; el worker de mails
    suma una por mail para `*_mail_context`) también hay que verificarlo contra la documentación
    vigente de Cloudflare.

## Tareas

Convenciones de todas las tareas: leer este archivo y `00-brief-agentes.md`, tocar **solo** los
archivos listados y cumplir la "Definición de terminado" del brief. Las claves de i18n solo se
agregan, nunca se editan ni se borran, y siempre en es y en en.

### T0. Verificación del contrato — esfuerzo alto

Contra el código del momento, confirmar o ajustar:

- el cuerpo **vigente** de las funciones que se redefinen (`save_employee_checklist`,
  `assign_onboarding_buddy`, `private.leader_milestone_on`) y en qué migración está;
- la lista completa de los checks del outbox, y si B14 (que los recrea con timestamp anterior)
  ya está en `main` o se va a mergear después (regla de "Orden de migraciones");
- el minuto libre del cron;
- si ya está en `main` `private.employee_days_off` de B17 (o, si no, `private.coverage_off_days`
  de B18; decisión 2) y el vínculo usuario-empleado de B14;
- qué valores tienen hoy `org_notification_kind` y `leader_milestone` (otros bloques, como B14,
  suman kinds: no es un problema, porque `add value if not exists` es aditivo, pero el cliente
  de avisos de T14 tiene que conocer los vigentes);
- cuántas asignaciones vigentes de buddy tienen como buddy al líder del ingreso (decisión 3):
  el agente no se conecta a staging, así que deja la consulta de solo lectura escrita en
  `docs/B20-DESIGN.md` para que la corra el coordinador (resultado: un número, sin nombres);
- que `checklistFor` siga siendo lo que arma el navegador sin fila (decisión 17) y que los pasos
  propios sigan usando `Date.now()` como id.

Escribe `docs/B20-DESIGN.md` **solo con los desvíos** de este plan y su motivo, más la tabla
final de archivos por tarea si cambió algo. Sin código. Archivo exclusivo: `docs/B20-DESIGN.md`.

### T1. Migración de pulsos y pgTAP — esfuerzo alto (no bajar). En paralelo con T2

**Archivos exclusivos:**

- `supabase/migrations/20270107000000_onboarding_pulses_enums.sql`
- `supabase/migrations/20270107000100_onboarding_pulses.sql`
- `supabase/tests/database/b20_pulses_rls.test.sql`
- `supabase/tests/database/b20_pulses_rpcs.test.sql`
- `supabase/tests/database/b20_pulses_public.test.sql`
- `supabase/tests/database/b20_pulses_cron.test.sql`
- `scripts/org-lifecycle.ts` (solo sus tres tablas) y, si hace falta, `scripts/org-lifecycle.test.ts`:
  sin esto `scripts/org-lifecycle.test.ts` falla apenas existe la migración. Export de
  `onboarding_pulse_settings`, `onboarding_pulse_invitations` (con
  `omit: ["token_hash", "token_nonce"]`) y `onboarding_pulse_responses` (la exportación de la
  empresa es su derecho de acceso y portabilidad; son datos de la empresa cliente).

Todo lo de 0000 y 0100 del modelo de datos.

**Tests mínimos:**

- **RLS:** aislamiento entre empresas en las tres tablas. `authenticated` no lee
  `onboarding_pulse_invitations` ni `onboarding_pulse_responses` con `select` directo, ni con
  `onboarding:edit` (0 filas o error de permiso). `anon` no ve nada.
- **`onboarding_pulse_responses_for`:** con `view` → 42501; con `edit` devuelve las respuestas y
  escribe un `audit_log` `onboarding_pulse.responses_viewed` sin respuestas en `details`.
- **Configuración:**
  - `save_onboarding_pulse_settings` con `view` → 42501;
  - días inválidos → 22023 (0, 181, repetidos, desordenados, dos en la misma etapa como
    `{7,14}`, mayores que la ventana, líder con menos de 15);
  - `overdueEscalationDays = 0` se acepta;
  - encender fija `enabled_at`; apagar revoca las pendientes;
  - auditoría.
- **`onboarding_pulse_due`:**
  - zona horaria de dos empresas con husos distintos;
  - solo a la `send_hour_local`;
  - un `due_on` de sábado sale el lunes y no el domingo;
  - ventana de 4 días;
  - sin retroactivos (`due_on` anterior a `enabled_at`);
  - el ingreso `exited`/`offboarding` no recibe;
  - sin mail laboral no recibe;
  - buddy asignado hace menos de 3 días → no;
  - buddy vigente que es el líder del ingreso → no (`skipped_no_buddy` en el estado);
  - líder `exited` → no;
  - sin duplicados con invitación existente, también si la empresa cambió los días de esa
    etapa (de 7 a 10) después de emitir;
  - con un `p_now` de un día hábil aunque el test corra un sábado (todas las fechas salen de
    `p_now`).
- **`onboarding_pulse_issue`:**
  - descarta ítems no elegibles, de otra empresa, con un `respondentEmployeeId` distinto del
    que resuelve `pulse_respondent` o con preguntas inválidas (falta una núcleo, más de 7,
    `nps`, `dimension`, texto con salto de línea);
  - usa el `p_now` que recibe (mismo resultado que `onboarding_pulse_due` con ese `p_now`) y
    deja `created_at = p_now`;
  - encola un solo mail por invitación con la clave correcta;
  - correrlo dos veces no duplica;
  - con el buddy reemplazado después de revocar su pulso, el nuevo buddy no recibe el de esa
    etapa.
- **Fechas en los tests:** `resolve` y `submit` usan el `now()` real (vencimiento y rate limit),
  así que en esos tests las invitaciones se arman con fechas derivadas de `now()` (por ejemplo
  `now() - interval '1 day'`), no con una fecha fija. Las RPCs con `p_now` sí usan fechas fijas.
- **Público:**
  - token inválido, vencido o revocado → `invalid`;
  - una invitación con `token_nonce` y `token_hash` null (insertada a mano como en la semilla)
    no se abre con ningún hash y `onboarding_pulse_mail_context` da link `null`; un solo token
    null (el otro no) viola el check;
  - responder dos veces → `responded`;
  - respuestas inválidas → `invalid_answers`;
  - texto de más de 2000 → `invalid_answers`;
  - rate limit por IP y por token;
  - `resolve` no devuelve mail, apellido, área ni datos de otros;
  - `attention_reasons` correctos para cada regla de la decisión 10 (un caso por motivo);
  - `audit_log` de submit sin respuestas.
- **Recordatorios:** uno solo, nunca si ya respondió o con `reminder_after_days = 0`.
- **`onboarding_pulse_expire`:** revoca al cambiar el buddy o el líder y al pasar el ingreso a
  `offboarding`.
- **Purga:** borra lo de más de 24 meses.
- **`onboarding_pulse_mail_context`:** link `null` con una invitación respondida, revocada o
  vencida.
- **`onboarding_pulse_status` con `p_employee`:** devuelve también invitaciones de esa persona
  fuera de la ventana.
- **Seguridad:** todas las RPCs con `p_org` dan 42501 con el resto en null (como exige
  `00_security_lint`); las de service role no son ejecutables por `authenticated`.

### T2. Migración del ranking de buddy y pgTAP — esfuerzo alto (no bajar). En paralelo con T1

**Archivos exclusivos:**

- `supabase/migrations/20270107000300_buddy_matching.sql`
- `supabase/tests/database/b20_buddy_matching.test.sql`

Todo lo de 0300 del modelo de datos (decisiones 21 a 25). No lee ninguna tabla de T1 (la carga
usa 90 días fijos, decisión 22), así que se puede probar sin la migración 0100.

**Tests mínimos:**

- 42501 con `view`;
- ingreso que no está en `upcoming_hire` u `onboarding` → `not_onboarding`;
- **excluidos:** el líder, los reportes del ingreso, el propio ingreso, `onboarding`, `exited`,
  sin mail, menos de 180 días y carga de 3 o más;
- orden por puntaje con un caso armado para cada criterio de la tabla de la decisión 23;
- `shares_language` no suma si el idioma es el de la empresa;
- `same_location` no suma con modalidad `remote`;
- `away_first_week` con una ausencia que se cruza (y no con una anulada);
- desempate;
- la salida no contiene idiomas, tipos de ausencia ni fechas;
- aislamiento entre empresas;
- `assign_onboarding_buddy` con el líder → `buddy_is_manager`;
- los tests de `b13_buddy.test.sql` siguen en verde.

### T3. Migración de salud del onboarding y pgTAP — esfuerzo alto (no bajar). Después de T1

**Archivos exclusivos:**

- `supabase/migrations/20270107000200_onboarding_health.sql`
- `supabase/tests/database/b20_health.test.sql`
- `supabase/tests/database/b20_escalations.test.sql`
- `scripts/org-lifecycle.ts` (solo sus cuatro tablas): export de `onboarding_risk_state`,
  `onboarding_risk_events`, `onboarding_escalations` y `onboarding_digest_subscriptions`.

Todo lo de 0200 del modelo de datos (decisiones 8, 10 a 20).

**Tests mínimos:**

- **`doneOn`:**
  - false → true pone la fecha de la empresa;
  - true → false la borra;
  - el `doneOn` del cliente se ignora (no se puede falsificar ni borrar);
  - un paso que cambia de fase conserva su `doneOn`;
  - jsonb mal formado no rompe;
  - `assignee` y la versión optimista siguen funcionando, también para `offboarding`.
- **Materialización:** no pisa una fila existente; rechaza estados inválidos o de otra empresa;
  `onboarding_materialize_due` no devuelve ingresos `active`, `offboarding` ni `exited`.
- **`private.checklist_steps`:** un paso propio con `id` 1765000000000 (como `Date.now()`) se lee
  bien; un id no numérico o una fecha inválida se ignoran sin error.
- **`onboarding_risk`:** un caso por regla; `at_risk` con `low_intent_to_stay` y con 3 motivos
  de los que al menos uno sale de una respuesta; **`overdue_tasks` + `no_buddy` +
  `pulses_unanswered` sin respuestas da `watch`, no `at_risk`** (y no genera alerta al líder);
  fuera de la ventana no evalúa; `overdue_tasks` no cuenta con el ingreso en `active`; `no_buddy`
  no aparece si la empresa no tiene ninguna fila en `onboarding_buddies` de los últimos 12 meses,
  aunque `buddy_offsets` tenga su valor por defecto.
- **Historial:** se escribe solo si cambia algo.
- **Escalamiento:**
  - una empresa con pulsos apagados no recibe avisos, señal ni resumen (pasos 2 a 5);
  - `help_requested` genera un aviso y un mail por suscripto que siga con `onboarding:edit` (no a
    un suscripto que perdió el permiso), aunque `digest_enabled` esté apagado;
  - nada se repite al correr dos veces;
  - el aviso de tareas vencidas es uno por semana ISO, y no sale con
    `overdue_escalation_days = 0`;
  - `no_buddy` es uno solo.
- **Avisos:** los de `check_in` sin nombre y con `employee_id` null; los de `overdue_tasks` y
  `no_buddy` con nombre; en ningún caso motivos de la señal ni respuestas en `params`.
- **Alerta al líder:**
  - se manda a la hora configurada y una sola vez;
  - no se manda con `low_leader_support`, con motivos solo del líder, sin líder, con el setting
    apagado o si ya salió otra para ese ingreso en los últimos 30 días;
  - `run_leader_alerts` no se rompe con una fila activa de `onboarding_check_in` (la regresión
    del `CASE_NOT_FOUND`).
- **`onboarding_health`:**
  - con `view`, `risk`, `attention`, `autonomy` y `flaggedBefore` vienen en null;
  - con `edit`, vienen;
  - tareas vencidas por área normalizada y por área del ingreso;
  - medianas.
- **`onboarding_health_purge`:** borra eventos, escalamientos y estados de más de 24 meses.
- **Suscripción al resumen:**
  - `set_onboarding_digest_subscription(true)` con `view` → 42501; con `edit` funciona y audita;
  - darse de baja funciona sin `onboarding:edit` (miembro activo) y sin membresía → 42501;
  - `onboarding_digest_status` devuelve `subscribed` de quien llama y `recipients` sin contar a
    un suscripto que perdió `edit`; con `view` funciona y sin permiso → 42501.
- **`onboarding_pulse_participation`:** null con menos de 5 invitaciones; acepta
  `analytics:view`.
- **Seguridad:** aislamiento entre empresas en todo; 42501 con nulls.

### T4. Servidor de pulsos, cron y mails — esfuerzo alto. Después de T1, en paralelo con T3 y T8

**Archivos exclusivos:**

- `src/lib/onboarding-pulses/catalog.ts` (+ `catalog.test.ts`): `PULSE_CATALOG_VERSION`,
  `pulseStage(offset)` y `buildPulseQuestions({audience, stage, locale, subjectFirstName,
hasBuddy})`.
- `src/lib/onboarding-pulses/{types,schemas,queries,hooks}.ts` y
  `src/lib/onboarding-pulses.functions.ts`.
- `src/lib/onboarding-pulse-public.functions.ts`.
- `src/server/onboarding-pulses/{service,public,tick,job,errors}.ts` (+ `service.test.ts`,
  `public.test.ts`, `tick.test.ts`).
- `src/locales/{es,en}/onboardingPulses.ts` (namespace nuevo: `catalog.*`, `status.*`,
  `errors.*`; se descubre solo, no hay registro en `src/locales/index.ts`).
- Archivos compartidos, solo la parte de esta tarea:
  - `src/server/links/index.ts`: suma `"pulse"` a `LinkPurpose`.
  - `src/server/email/worker.ts`: `LINK_PURPOSES` + `linkUrlFor` → `/p/<token>`.
  - `src/server/email/queue.ts`: en `renderContext`, para los kinds `onboarding_pulse`,
    `onboarding_pulse_reminder`, `onboarding_help_requested` y `onboarding_digest`, suma
    `link`/`hasLink`/`params` de `onboarding_pulse_mail_context` u `onboarding_hr_mail_context`
    con un helper nuevo `src/server/email/onboarding-render.ts` (+ test), igual que
    `leader-alert-render.ts`.
  - `src/server/email/render.ts`: los cuatro casos nuevos.
  - `src/locales/{es,en}/email.ts`: claves nuevas `onboardingPulse.*`,
    `onboardingPulseReminder.*`, `onboardingHelp.*` y `onboardingDigest.*`. El aviso
    "identificado" lleva el comentario `DRAFT_LEGAL`.
  - `src/server/cron/jobs.ts`: una entrada.

**Qué hace:**

- **Mails:**
  - El pulso dice "check-in", quién ve las respuestas (el texto de la decisión 1, con su variante
    para buddy y líder), que es voluntario y cuándo vence. El recordatorio usa el mismo link.
  - El de ayuda a RR.HH. dice "<Nombre> pidió que RR.HH. lo/la contacte", sin respuestas. El
    resumen tiene cantidades, nombres con su motivo de escalamiento en palabras (decisión 13) y
    el link al panel.
  - En asuntos y cuerpos, los nombres pasan por el escape que ya usa `render.ts` (sin saltos de
    línea en el asunto).
- **Catálogo:** limpia `subjectFirstName` antes de intercalarlo (decisión 4: sin caracteres de
  control, espacios colapsados, hasta 60).
- **Tick:** pasa el mismo `now` a `onboarding_pulse_due` y a `onboarding_pulse_issue`, y lotes de
  50 (ver "CPU" en el contrato del cron).
- **Tests:**
  - catálogo: núcleo presente en cada combinación, como máximo 7, textos de hasta 300 sin saltos,
    paridad es/en e interpolación sin HTML; con un nombre de 100 caracteres y con `\n` en el
    medio, todas las preguntas siguen pasando las reglas de `survey_questions_valid`;
  - tick con `rpc` falso: orden de pasos, un error no corta los siguientes, nada de tokens ni ids
    de empleado en los logs, la purga solo en la hora 3 UTC;
  - el servicio público mapea estados y rechaza tokens mal formados sin llamar a la base;
  - render: las respuestas no llegan nunca al mail.

### T5. Página pública `/p/$token` y texto legal — esfuerzo alto (flujo público). Después de T4

**Archivos exclusivos:**

- `src/routes/p.$token.tsx` y `src/routeTree.gen.ts`.
- `src/components/pulse-public/identified-notice.tsx` (aviso "no es anónimo" de la decisión 1,
  con su variante por destinatario, `DRAFT_LEGAL`, visible siempre).
- `src/locales/{es,en}/pulsePublic.ts` (namespace nuevo; se descubre solo).
- `src/security-headers.ts` (suma `p` a `TOKEN_PATH`) y `src/security-headers.test.ts`.
- `src/locales/{es,en}/legal.ts` (claves nuevas `legal.privacy.checkInsDraft.*` y
  `legal.security.access.checkInsDraft`, `DRAFT_LEGAL`), `src/routes/privacy.tsx` (sección nueva)
  y `src/routes/security.tsx` (una línea: "Los check-ins de onboarding no son anónimos"), con
  el mismo interruptor de borrador que B5 (`import.meta.env.DEV`).
- `src/components/survey-public/survey-form.tsx` (+ test si hay): **una prop opcional**
  `textWarning?: string` que reemplaza a `surveyPublic.form.textWarning` cuando viene. Sin la
  prop, B5 se ve exactamente igual (los tests `30_`–`33_` y la página `/s/` no cambian).

**Qué hace:**

- Reusa `SurveyForm` (con la prop nueva), `SurveyMessageCard` y `buildPayload` de
  `src/components/survey-public/`. Las preguntas no tienen dimensión, así que salen en un grupo.
  La página pasa `textWarning = pulsePublic.form.textWarning` ("No incluyas datos de salud ni
  de otras personas").
- **Chequeo obligatorio:** ningún texto reusado (`surveyPublic.form.*` y lo que muestre
  `SurveyMessageCard`) puede mencionar anonimato **ni pedir que no te identifiques**. Grep de
  "anónim", "anonym", "identifi" y "identif" en las claves que usa la página. Los títulos y
  descripciones de los estados (ya respondida, inválido, gracias) salen de `pulsePublic`, no de
  `surveyPublic` (`surveyPublic.done.description` dice "sin ningún dato que te identifique").
  Nunca se usa `AnonymityNotice` ni `surveyPublic.meta.*`.
- Meta `referrer: no-referrer` y `robots: noindex`.
- **Estados:** abierta, ya respondida, link inválido (mismo mensaje para inválido, vencido y
  revocado) y error con reintento.
- Muestra el nombre y el logo de la empresa (B9), el saludo con el nombre de pila y, en los
  pulsos del buddy y del líder, "sobre <nombre>".
- Si respondió `nh_help` = sí, el mensaje final dice "RR.HH. va a recibir tu pedido en los
  próximos minutos": es verdad, porque el siguiente tick (cada 15 minutos) crea el aviso en la
  app siempre, haya suscriptos por mail o no.
- Apta para celular y accesible (labels, foco en el primer error).
- Los textos de la página (no las preguntas, que vienen congeladas en el idioma de la empresa)
  siguen el idioma del navegador como `/s/`, en es y en.
- **Prueba:** con un hostname sin sesión (por ejemplo `anon-b20.localhost`).

### T6. Configuración de pulsos y alerta al líder — esfuerzo medio. Después de T4 (en paralelo con T5)

**Archivos exclusivos:**

- `src/components/settings/onboarding-pulses-section.tsx` y `src/routes/dashboard.settings.tsx`
  (una sección nueva visible con `onboarding:view`; edita con `onboarding:edit`).
- Claves nuevas en `src/locales/{es,en}/onboardingPulses.ts` (`settings.*`).
- En `src/lib/leader-alerts/model.ts`: `onboarding_check_in` en `LEADER_MILESTONES` y
  `LEADER_CATALOG_KEY` → `leader_onboarding_check_in`; `src/lib/leader-alerts/model.test.ts`.
- `src/components/settings/leader-alerts-section.tsx`: para este hito, oculta "días de
  anticipación".
- `src/server/leader-alerts/service.ts`: solo si hace falta para que la plantilla de catálogo
  `leader_onboarding_check_in` aparezca en el selector (las opciones salen de
  `LEADER_MILESTONES`).
- Claves nuevas en `src/locales/{es,en}/leaderAlerts.ts`: `milestones.onboarding_check_in`,
  `milestoneHints.onboarding_check_in` y `mail.onboarding_check_in` (asunto y cuerpo con el
  mensaje sugerido de la decisión 8, sin respuestas ni la palabra "riesgo"). Es el texto
  incorporado que lee `src/server/email/leader-alert-render.ts` cuando la empresa no eligió
  plantilla. El hint dice que cada aviso sale porque alguien respondió algo que conviene
  conversar (decisión 8, "Ojo").

**Qué hace:**

- Encender o apagar, días por destinatario (como mucho uno por etapa), hora, recordatorio,
  ventana, días para escalar tareas (0 = no escalar) y resumen diario con su hora.
- El aviso de convivencia con la encuesta anónima del primer mes (decisión 9), con el botón que
  llama a `saveSurveySettingsFn` solo si hay `surveys:edit`.
- El texto que explica qué es identificado y quién ve qué, con el límite honesto de la decisión
  5: "Quien tenga edición de Onboarding ve las respuestas, incluidas las que hablan de su
  líder o de su buddy. No se la des a líderes de equipo".
- "Los pedidos de ayuda llegan por mail solo a quienes se suscriban desde el panel de salud"
  (el aviso de "nadie suscripto" lo muestra el panel, T7).
- Si la empresa tiene Resend gratis y muchos ingresos, aviso del cupo de 100 mails por día (solo
  texto).
- Estados: cargando, error con reintento y solo lectura con `onboarding:view`.

### T7. Panel de salud del onboarding — esfuerzo medio. Después de T3, T4 y T5 (T5 también agrega una ruta)

**Archivos exclusivos:**

- `src/routes/dashboard.onboarding-health.tsx` (loader SSR + hidratación, como
  `dashboard.index.tsx`) y `src/routeTree.gen.ts`.
- `src/server/onboarding-health/service.ts` (+ test).
- `src/lib/onboarding-health.functions.ts` y `src/lib/onboarding-health/{types,queries,hooks,format}.ts`
  (+ `format.test.ts`).
- `src/components/onboarding-health/*`.
- `src/locales/{es,en}/onboardingHealth.ts` (namespace nuevo; se descubre solo).
- `src/routes/dashboard.onboarding.tsx`: solo un botón "Salud del onboarding" en el encabezado.
- Solo si B22 ya está en `main`: `src/components/person/tabs/onboarding-tab.tsx` (bloque
  "Check-ins", ver "Dependencias con otros bloques").

**Qué hace:**

- KPIs, tareas vencidas por área responsable y por área del ingreso, tiempo hasta completar por
  área y por mes, autonomía (solo con edit), tabla de buddies con carga y cumplimiento, y tabla de
  personas con estados de pulsos, tareas vencidas, buddy y "Necesita atención" con motivos en
  palabras (solo con edit).
- Con edit, el detalle de una persona abre un panel con sus respuestas (`getPulseResponsesFn`,
  que queda auditada: se pide al abrir el panel, no al cargar la tabla) y comentarios como
  texto, y "Revocar link" en los pendientes.
- Interruptor "Recibir el resumen diario por mail" (también avisa que con él llegan los pedidos
  de ayuda), con `getDigestSubscriptionFn` sobre `onboarding_digest_status`. Si `recipients` es
  0, un aviso: "Nadie recibe por mail los pedidos de ayuda".
- CSV agregado con celdas neutralizadas (`neutralizeCsv` / `toCsv` de `src/lib/csv.ts`).
- Textos de límites honestos: tareas en texto libre, autonomía declarada, `doneOn` desde el
  deploy.
- Estados: sin ingresos en la ventana, pulsos apagados (link a Configuración para quien tenga
  edit), cargando y error con reintento. En celular, las tablas pasan a tarjetas o tienen
  scroll horizontal; los KPIs se apilan.

### T8. Sugerencias en el panel del buddy — esfuerzo medio. Después de T2

**Archivos exclusivos:**

- `src/components/onboarding/buddy-panel.tsx` (prop nueva `managerId: string | null`).
- `src/routes/dashboard.onboarding.tsx`: solo pasarle `managerId` del ingreso a `BuddyPanel`
  (alrededor de la línea 1066; el modelo de personas ya trae `managerId`). T7 toca el mismo
  archivo más tarde, en otra ola.
- `src/lib/buddy/{types,schemas,queries,hooks,errors}.ts` (en `errors.ts`, `buddy_is_manager`
  en `BUDDY_ERRORS`) y `src/lib/buddy.functions.ts`.
- `src/lib/people/types.ts` (solo `buddy_is_manager: 409` en `PEOPLE_ERROR_STATUS`) y
  `src/server/people/errors.ts` (`mapDbError`: `buddy_is_manager` → `buddy_is_manager`) con su
  caso en `src/server/people/errors.test.ts`. Sin esto, el error llega como "invalid".
- `src/server/buddy/service.ts` (+ `service.test.ts`).
- Claves nuevas en `src/locales/{es,en}/onboarding.ts` (`onboarding.buddy.suggestions.*`,
  `onboarding.buddy.errors.buddy_is_manager`, `onboarding.buddy.managerIsBuddy`, un texto por
  código de motivo).

**Qué hace:**

- Con `onboarding:edit`, arriba del `Select` aparecen las 5 sugerencias con chips de motivos y la
  carga; "Asignar" usa el `assignBuddy` existente.
- El `Select` manual sigue, pero sin el líder del ingreso.
- Si el buddy vigente es el líder (asignación vieja), un aviso: "El buddy es el líder del
  ingreso: no recibe los check-ins de buddy. Conviene reasignarlo".
- Sin sugerencias: "No hay candidatos que cumplan los criterios" y el motivo más común. Error
  de carga de las sugerencias: el `Select` manual sigue funcionando.

### T9. Datos de demo — esfuerzo alto (migración con una función definer que escribe respuestas identificadas). Después de T1 y T3

**Archivos exclusivos:**

- `supabase/migrations/20270107000400_onboarding_pulses_demo_seed.sql`.
- `supabase/tests/database/b20_demo_seed.test.sql`: rechaza una empresa que no es de demo, no
  la puede ejecutar `authenticated` ni `anon`, las invitaciones creadas no tienen token, y
  enciende los pulsos de la empresa de demo sin pisar una fila de configuración que ya exista.
- `scripts/pulse-demo.ts` y la llamada en `scripts/seed-demo.ts`.

**Qué hace:** en la empresa de demo, pulsos respondidos para 8 o más ingresos recientes, con
casos `ok`, `watch` y `at_risk` y comentarios ficticios (sin datos de salud ni de personas
reales), para que el panel se vea completo. Entra en el alcance de T12.

- **Pulsos encendidos:** la semilla enciende los pulsos de la empresa de demo (ver
  `onboarding_pulse_seed`); si no, la señal nunca se calcula (decisión 12). La señal `watch` /
  `at_risk` aparece después del siguiente tick del cron (en local:
  `bun run cron:tick -- --at <ISO>`); la semilla no escribe `onboarding_risk_state` a mano.
- **Qué hace el cron después en la demo:** con `enabled_at = now()` no emite pulsos atrasados,
  pero sí los que vencen desde ese día para los ingresos de la demo. Esos mails van a los
  correos ficticios de la demo, que el worker deja en `suppressed_env` / `demo_address`
  (`src/server/email/guards.ts` con `src/server/email/demo-addresses.ts`): no sale nada. Las
  respuestas sembradas con `help_requested` generan el aviso `check_in` en la campana de la
  demo, y mail solo si alguien de la demo se suscribió al resumen. Anotarlo en el reporte.

### T10. Embudo de Analytics — esfuerzo medio. Después de T7

**Archivos exclusivos:**

- `src/routes/dashboard.analytics.tsx` (solo el cálculo de `firstMonthSurveyRate` de la decisión
  9), con el hook de participación de T7.

La clasificación de las tablas nuevas en `scripts/org-lifecycle.ts` la hacen T1 y T3 (si no, el
test de esa lista queda en rojo desde la primera migración).

### T11. Prueba de punta a punta — esfuerzo medio

> **Estado 2026-12-10:** pasos 1, 2 y 6 pasaron en local; 3 a 5 no se corrieron (solo pgTAP) y
> pasan a staging.
> T12 hecha (#104). Falta la corrida en staging ([`CIERRES-2026-12-10.md`](./CIERRES-2026-12-10.md), secciones 3 y 4).

Con el mail de B4 en modo prueba y la empresa de demo:

1. Activar pulsos y poner la `send_hour_local` en la hora local actual. Crear un ingreso con
   `hire_date` = hoy − 7 y buddy asignado hace más de 3 días (`due_on` = hoy, que es mayor o
   igual a la fecha de `enabled_at`). Hacerlo un día hábil: un `due_on` de fin de semana sale
   recién el lunes. Forzar el tick con `bun run cron:tick -- --at <ISO>`, donde `<ISO>` es hoy,
   en el instante UTC que cae en la `send_hour_local` de la empresa, con minuto 09 (el `now`
   llega a `onboarding_pulse_due` y a `onboarding_pulse_issue`). Recibir los pulsos del día 7
   del ingreso y del buddy.
2. Responder desde hostnames sin sesión, uno de ellos con `nh_help` = sí. Correr otro tick. Ver
   el aviso en la app (sin nombre, porque es `check_in`), el mail de ayuda a un suscripto y el
   estado en el panel. Ver en `audit_log` el `responses_viewed` al abrir las respuestas.
3. Forzar `at_risk` y ver la alerta al líder sin respuestas. Repetir con `low_leader_support` y
   comprobar que **no** sale.
4. Ver el ranking de buddy, que el líder no aparece y que asignar desde una sugerencia funciona.
5. Marcar un paso hecho y comprobar `doneOn`.
6. Hacer todo con los tres perfiles del brief. Con `onboarding:view`, comprobar que no se ven
   respuestas, motivos ni señal, ni en la pantalla ni llamando a la server function (403 o
   campos en null).

### T12. Revisión de seguridad — dos agentes en paralelo, esfuerzo alto (no bajar)

- **Enfoque 1, datos y permisos:**
  - respuestas, comentarios o la señal que llegan a quien tiene solo `onboarding:view` (panel,
    avisos, mails, `audit_log`, logs del Worker, export);
  - qué ve el líder (mail, `leader_alert_log`);
  - que `survey_responses` y todo B5 sigan sin vínculo con personas (nada de B20 escribe ahí);
  - el ranking expone idiomas o ausencias;
  - `doneOn` falsificable;
  - la materialización pisa un checklist;
  - escritura cruzada entre empresas en todas las RPCs;
  - un suscripto que perdió el permiso sigue recibiendo el resumen o los pedidos de ayuda;
  - lectura de respuestas sin pasar por la RPC auditada (`select` directo, export, otra RPC);
  - avisos de la app que nombran a alguien con motivo `check_in`;
  - la semilla de demo de T9 (quién la puede ejecutar y en qué empresa).
- **Enfoque 2, flujo público y mails:**
  - reuso, enumeración o adivinación de tokens; rate limit;
  - links revocados o vencidos que igual mandan recordatorio;
  - `resolve` que devuelve datos de más;
  - XSS en comentarios (panel) e inyección en mails (nombres con HTML, saltos de línea en
    asuntos);
  - destinatarios equivocados (buddy reemplazado, líder cambiado, mail personal);
  - duplicados por reintentos del cron o por cambios de configuración;
  - volumen (empresa grande con muchos ingresos el mismo día) frente al presupuesto del tick y al
    cupo de Resend.

### T14. Avisos del onboarding en la campana — esfuerzo medio. Después de T3, en paralelo con T5 y T6

Sin esta tarea, los avisos `onboarding_attention` existen en la base pero **no se ven**: el
cliente descarta los kinds que no conoce (ver "Estado actual").

**Archivos exclusivos:**

- `src/lib/files/types.ts`: suma `onboarding_attention` a `ORG_NOTIFICATION_KINDS` y `reason`
  a los `params` de `OrgNotificationRow`. Si T0 encontró otros kinds nuevos de bloques ya
  mergeados, los deja como están (solo suma el de B20). Con el orden recomendado, B14 ya
  generalizó el cliente (mapa por kind, su T8) y B20 solo agrega su entrada al mapa.
- `src/lib/files/mapping.ts`: `toOrgNotificationRow` lee `reason` (solo `check_in`,
  `overdue_tasks` o `no_buddy`; otro valor → descarta la fila) y `employeeName` cuando viene;
  con sus casos en `src/lib/files/mapping.test.ts`.
- `src/components/notifications-popover.tsx`: `serverNotif` arma el texto según el kind; para
  `onboarding_attention`, título y cuerpo por `reason` y link a `/dashboard/onboarding-health`
  (`Notif.to` es `string`, así que compila antes de que T7 cree la ruta; el link funciona cuando
  T7 entra en la misma rama). `preboarding_submitted` queda igual.
- Claves nuevas en `src/locales/{es,en}/shell.ts` (`shell.notifications.onboardingAttention.*`).

**Qué hace y criterios:**

- `check_in`: "Hay check-ins de onboarding que necesitan atención" (sin nombre, aunque
  `params` traiga uno por error: no se muestra).
- `overdue_tasks`: "<Nombre> tiene tareas de onboarding vencidas"; `no_buddy`: "<Nombre> todavía
  no tiene buddy".
- Tests: un kind desconocido se sigue descartando; `check_in` nunca muestra nombre; el link de
  cada kind.
- Probado en el navegador con `onboarding:view` (ve los avisos) y sin acceso (no ve nada).

### T13. Cierre — coordinador

- Checks, `db reset` + `test db` + `db lint`.
- Actualizar `docs/DATA.md` (tablas nuevas, reglas de la señal, puntajes del ranking, `doneOn`,
  retención de 24 meses) y `docs/AUTH.md` (qué ve `onboarding:view` y qué ve `onboarding:edit` en
  pulsos y salud).
- Pendientes para vos en `docs/plan/PENDIENTES-USUARIO.md`: textos `DRAFT_LEGAL`, decisiones de
  abajo, cupo de Resend, medir la CPU del tick en staging, y **Cloudflare Access**: `/p/*` sigue
  la misma política que `/s/*` hasta el lanzamiento, y se suma a la lista de rutas públicas del
  paso 7 de B10.
- PR, merge y smoke test en staging con pulsos entre ustedes (cuentas con alias).

### Paralelismo y esfuerzo (resumen)

| Ola | Tareas                          | Esfuerzo                 |
| --- | ------------------------------- | ------------------------ |
| 1   | T0                              | alto                     |
| 2   | T1 ∥ T2                         | alto, alto               |
| 3   | T3 ∥ T4 ∥ T8                    | alto, alto, medio        |
| 4   | T5 ∥ T6 ∥ T14                   | alto, medio, medio       |
| 5   | T7 → T10; T9 en paralelo con T7 | medio, medio, alto       |
| 6   | T11 → T12 (dos agentes) → T13   | medio, alto, coordinador |

Solo una tarea por vez agrega rutas (T5 y T7: `src/routeTree.gen.ts`). Nadie toca
`src/locales/index.ts` (los namespaces se descubren solos). Archivos que se repiten en olas
distintas, nunca en la misma: `scripts/org-lifecycle.ts` (T1, después T3),
`src/routes/dashboard.onboarding.tsx` (T8, después T7) y
`src/locales/{es,en}/onboardingPulses.ts` (T4, después T6). En la ola 4, T5 toca `legal.ts`,
`privacy.tsx`, `security.tsx` y `survey-form.tsx`; T6, Configuración y alertas al líder; T14,
la campana y `shell.ts`: no se cruzan.

**Ojo con el stack privado en las olas con migraciones (para el coordinador):**
`bun run stack -- reset` vuelve a copiar `supabase/migrations/` y `supabase/tests/` del árbol de
trabajo. Si dos tareas comparten árbol, el `reset` de una levanta lo que la otra tiene a medio
escribir y puede fallar por algo ajeno. Pasa en la ola 2 (T1 ∥ T2), en la 3 (T3 con T4 y T8) y
en la 5 (T9 con T7). Antes de leer un fallo de `db reset` o de `test db` como propio, el agente
mira si viene de un archivo de otra tarea y, si es así, lo anota en el reporte en vez de tocarlo.

## Verificación del bloque

1. Todos los tests anteriores siguen en verde; en particular `30_`–`33_surveys_*`, `b13_buddy` y
   `b13_leader_alerts`, y `00_security_lint`.
2. Un pulso completo de punta a punta en staging: emisión, mail, respuesta, aviso, panel.
3. Con `onboarding:view`, ninguna llamada devuelve respuestas, motivos ni señal, y ningún aviso
   de la campana nombra a alguien con motivo `check_in`.
4. La alerta al líder no contiene respuestas ni la palabra "riesgo", y no sale con
   `low_leader_support`.
5. `run_leader_alerts` sigue funcionando con el hito nuevo activo.
6. Una empresa con pulsos apagados no recibe avisos ni mails nuevos después del deploy (solo
   la materialización de checklists y el `doneOn`).
7. `scripts/org-lifecycle.test.ts` en verde con las siete tablas nuevas clasificadas.

## Dependencias con otros bloques

- **B5 (hecho):** se reusan los validadores (`private.survey_questions_valid`,
  `private.survey_answers_valid`), `SurveyForm`, `SurveyMessageCard`, `buildPayload`, el patrón
  de la página pública y el del tick. **No se toca ninguna tabla ni función SQL de B5.** En el
  código, solo se suma una prop opcional a `SurveyForm` (`textWarning`, T5), sin cambiar cómo
  se ve `/s/`.
- **B13 B y C (hechos):** se redefine `assign_onboarding_buddy` (rechazo del líder) y
  `private.leader_milestone_on` (hito nuevo). Se usan `onboarding_buddies`,
  `leader_alert_settings` y `leader_alert_log`. **B13 D:** el ranking lee `absences`.
- **B14 Autoservicio de ausencias con aprobación:**
  - según su plan, los pedidos viven en `absence_requests` (`pending`, `approved`, `rejected`,
    `withdrawn`) y aprobar crea la fila en `absences`. Entonces `away_first_week` sigue contando
    solo `absences` no anuladas; un pedido `pending` no resta en v1 (verificar en T0);
  - B14 crea el **vínculo usuario-legajo** (`employee_accounts`) y el portal `/portal`. Eso
    habilita la v2: la persona responde sus pulsos logueada desde el portal en vez de por link, y
    el líder vinculado ve la salud de su equipo. B14 redefine `email_render_context`; B20 no la
    toca;
  - B14 **recrea los checks del outbox** (links del portal y de aprobación) con timestamp
    anterior (`20270101`): ver "Orden de migraciones" en el modelo de datos;
  - B14 suma valores a `org_notification_kind` y generaliza la campana en su T8
    (`ORG_NOTIFICATION_KINDS`, `notifications-popover.tsx`); la T14 de B20 solo agrega su kind
    a ese mapa. Si B20 llegara antes, generaliza B20 y B14 suma lo suyo.
- **B15 Recibos con firma masiva:** comparte el cupo diario de Resend. No recrea los checks del
  outbox (usa los links de firma de B6), pero redefine `private.email_daily_cap` (500 más los
  `signature_*` del día) y `email_run_automations` (solo `document_reminder`); B20 no toca
  ninguna de las dos. Su T7 suma kinds a la campana como la T14.
- **B16 Plantillas de documentos con PDF y firma:** sin dependencia directa. Toca
  `src/server/email/queue.ts` con el mismo patrón de mezcla (quien mergea segundo integra). En
  la fase 2, el checklist sugerido puede proponer qué documentos de B16 mandar.
- **B17 Feriados y convenios colectivos:**
  - los días libres de quien responde salen de `private.employee_days_off(p_org, p_employee, p_from, p_to)` de B17 (decisión 2; B17 no tiene una tabla suelta de feriados para esto);
  - la categoría de convenio vive en `employee_labor_agreements.category`; puede entrar como
    criterio del ranking en una versión siguiente.
- **B18 Mapa de cobertura del equipo:** su plan define `private.coverage_off_days(p_org, p_from,
p_to, p_employees)`, que devuelve **solo días no laborables** por persona (`rest`, `holiday`,
  `org_day_off`), **no ausencias** (el propio plan de B18 lo aclara). Por eso
  `away_first_week` del ranking sigue leyendo `absences` con `cancelled_at is null`. El envío
  de pulsos usa `private.employee_days_off` de B17; esta función de B18 solo si B17 no está
  (decisión 2). Sin dependencia dura. El panel
  puede enlazar el mapa del área.
- **B19 Legajo con línea de tiempo:** su plan deja a B20 definir la fuente de los check-ins y las
  fechas por paso. B20 le da `onboarding_pulse_status(p_org, p_employee)` ("check-in del día N
  enviado o respondido", sin contenido; con `p_employee` incluye invitaciones fuera de la
  ventana; la RPC pide `onboarding:view`, así que la línea de tiempo muestra esa fuente solo a
  quien tenga ese permiso) y `doneOn` en cada paso del checklist, para sumar pasos como hitos.
  Con el orden recomendado (B19 antes que B20), **B20 suma esas dos fuentes**
  (`onboarding_pulse`, `onboarding_step_done`) en `src/lib/timeline/sources.ts` y
  `src/lib/timeline/permissions.ts` de B19, con las reglas de su decisión 17, en una tarea
  chica después de T4 que fija la T0. La señal y las respuestas **no** van a la línea de tiempo. El buddy
  ya aparece por `buddy_changed`.
- **B21 Passkeys y SSO:** sin dependencia. Los pulsos siguen con link y token. Con un portal del
  empleado autenticado (v2), el link podría reemplazarse.
- **B22 Unificación de Legajos y Nómina:**
  - su plan reserva la pestaña `onboarding` de la ficha (`src/components/person/tabs/onboarding-tab.tsx`)
    y le pide a B20 que la extienda (buddy, pulsos). Si B22 ya está en `main` cuando arranca
    T7, T7 suma a esa pestaña un bloque "Check-ins": estados con `onboarding:view`, respuestas con
    `onboarding:edit`, con los mismos hooks del panel. Si B22 llega después, lo hace la T0 de B22;
  - B22 pasa el legajo a `/dashboard/people/<id>` (con redirección desde
    `/dashboard/records?person=`): T7 enlaza a la ruta vigente al implementar;
  - si B22 suma nivel o seniority al empleado, el ranking lo puede usar (versión siguiente).

**Puntos compartidos con bloques escritos en paralelo** (quien mergea segundo integra; para
SQL, además, la regla de "Orden de migraciones"):

- **Funciones que se redefinen** (tomar siempre el cuerpo vigente):
  - checks `email_outbox_link_table_check` y `email_outbox_link_purpose_check` (también B14);
  - `save_employee_checklist`;
  - `assign_onboarding_buddy`;
  - `private.leader_milestone_on`.
- **Archivos compartidos:**
  - `src/server/email/queue.ts` (`renderContext`; también B14 y B16), `worker.ts`
    (`LINK_PURPOSES`, `linkUrlFor`) y `src/server/links/index.ts` (`LinkPurpose`; B14 suma
    `portal_invite` y `absence_action`);
  - `src/server/cron/jobs.ts` (minuto %15 = 9);
  - `src/security-headers.ts` (`TOKEN_PATH`; B14 suma `/r`);
  - `src/routeTree.gen.ts`;
  - `legal.ts`, `email.ts` y `shell.ts` de `src/locales/{es,en}/`;
  - `src/lib/files/types.ts`, `src/lib/files/mapping.ts` y
    `src/components/notifications-popover.tsx` (kinds de avisos; también B14);
  - `src/lib/people/types.ts` y `src/server/people/errors.ts` (códigos de error);
  - `src/components/survey-public/survey-form.tsx` (prop opcional);
  - `scripts/org-lifecycle.ts`.
- **Enums:** valores nuevos en `email_kind`, `org_notification_kind` y `leader_milestone`,
  siempre en una migración aparte.
- **Lo que este bloque NO toca:** `email_render_context` ni `email_run_automations`.

## Decisiones tuyas

| Decisión                                                                                                                                                                  | Por defecto si no decidís                                                                                                                                                                                                                                                                       |
| ------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Pulsos **identificados** (excepción a "sin encuestas no anónimas" de B5), con el aviso `DRAFT_LEGAL` y el párrafo nuevo en la política de privacidad (con tu abogado)     | Identificados. Activarlos en empresas cliente queda frenado **por proceso** (Access + checklist de lanzamiento de B10) hasta que tu abogado apruebe los textos; el código no lo bloquea                                                                                                         |
| Quién ve respuestas individuales y comentarios                                                                                                                            | Solo `onboarding:edit`, por una RPC que audita cada lectura                                                                                                                                                                                                                                     |
| ¿Bloquear por código que un miembro con rol `leader` vea respuestas aunque tenga `onboarding:edit`? (sin vínculo usuario-empleado no se puede saber si habla de sí mismo) | No: solo el aviso en Configuración. Si decís que sí, la RPC de respuestas exige además rol distinto de `leader`                                                                                                                                                                                 |
| ¿Quién puede encender los pulsos identificados?                                                                                                                           | `onboarding:edit`, como el resto del módulo. Alternativa más estricta: solo owner/admin, como las alertas al líder                                                                                                                                                                              |
| ¿El líder recibe la alerta "check-in con temas para conversar" (hito `onboarding_check_in`)?                                                                              | Disponible pero apagado; sin respuestas ni motivos; no sale si el motivo es el líder; como mucho una cada 30 días. Ojo: cada alerta implica que hubo alguna respuesta negativa                                                                                                                  |
| ¿Mostrar al líder las respuestas o los puntajes?                                                                                                                          | No                                                                                                                                                                                                                                                                                              |
| Pulso al líder (`manager`) los días 30 y 90                                                                                                                               | Apagado                                                                                                                                                                                                                                                                                         |
| Convivencia con la encuesta anónima del primer mes de B5                                                                                                                  | Conviven con aviso y botón para apagar la anónima; recomendación: anónima solo con unos 20 ingresos por trimestre o más                                                                                                                                                                         |
| Retención de respuestas identificadas (con tu abogado)                                                                                                                    | 24 meses y se borran, junto con la señal, su historial y los escalamientos                                                                                                                                                                                                                      |
| ¿Cifrar los comentarios (texto libre) con la clave de la empresa, como los datos sensibles de B10? Pueden traer datos de salud aunque el aviso lo pida                    | No en v1 (solo el aviso). Las reglas de la señal no leen el texto, así que se puede sumar después sin cambiar la señal                                                                                                                                                                          |
| ¿A quién le llega el pedido de ayuda si nadie se suscribió?                                                                                                               | A nadie por mail: queda el aviso en la app y el panel muestra "Nadie recibe por mail los pedidos de ayuda"                                                                                                                                                                                      |
| Días de envío: ¿uno por etapa (como mucho 3 por destinatario) y una sola invitación por ingreso, destinatario y etapa? (decisión 2)                                       | Sí: cambiar los días o el buddy después de emitir no manda un segundo pulso de esa etapa. Permitir más de uno por etapa obliga a otra clave única y a otro texto de etapa                                                                                                                       |
| ¿La señal, los escalamientos, los avisos y el resumen corren solo en empresas con pulsos encendidos? (decisión 12)                                                        | Sí: el deploy no genera avisos de tareas vencidas ni de falta de buddy en empresas que no activaron nada. Alternativa: escalar tareas vencidas y falta de buddy aunque los pulsos estén apagados                                                                                                |
| ¿Los avisos en la app del motivo `check_in` van sin nombre? (decisión 12)                                                                                                 | Sí: con `onboarding:view` (también un líder con ese permiso) no se puede saber de quién es la señal. Cuesta un clic más para llegar a la persona                                                                                                                                                |
| Escalamiento por tareas vencidas (`overdue_escalation_days`)                                                                                                              | 3 días por defecto; 0 lo apaga                                                                                                                                                                                                                                                                  |
| Motivo `low_overall` (`nh_onboarding_overall` ≤ 2: la pregunta general del onboarding también cuenta como motivo) (decisión 10)                                           | Entra, como motivo de respuesta (suma para llegar a `at_risk` con 3 motivos)                                                                                                                                                                                                                    |
| Carga del buddy para el ranking: ventana fija de 90 días en vez de la `window_days` de la empresa (decisión 22)                                                           | 90 días fijos: así T2 no depende de las tablas de T1 y la carga no cambia si la empresa toca la ventana                                                                                                                                                                                         |
| Asignación automática del buddy sin confirmación                                                                                                                          | No: sugerencia + RR.HH. confirma                                                                                                                                                                                                                                                                |
| Puntajes del ranking, carga máxima (3) y antigüedad mínima (180 días)                                                                                                     | Los de las decisiones 22 y 23                                                                                                                                                                                                                                                                   |
| Umbrales de la señal (escala ≤ 2, 3 motivos = `at_risk`)                                                                                                                  | Los de las decisiones 10 y 11; revisar con datos reales a los 6 meses                                                                                                                                                                                                                           |
| Plan pago de Resend si los pulsos suben el volumen por encima de 100 mails por día                                                                                        | No se contrata nada. Los pulsos no frenan por el tope de B4 (500 por día por empresa; como la encuesta del primer mes de B5), pero suman al conteo; si Resend frena, el worker reintenta y salen más tarde. Los mails a RR.HH. y al líder sí respetan el tope (si se pasa, quedan `suppressed`) |
| Workers Paid si el tick se pasa de la CPU del plan gratis (10 ms)                                                                                                         | Medir en staging con lotes de 50; si aparece `exceededCpu`, decidir (ya está en PENDIENTES, punto 14)                                                                                                                                                                                           |
| Fase 2: checklist sugerido (primero por frecuencia, después con IA según B8 C)                                                                                            | No entra en B20                                                                                                                                                                                                                                                                                 |

## Fuera de alcance

- Edición de las preguntas por empresa.
- Pulsos por WhatsApp o Slack.
- Elección única y preguntas condicionales en el motor de B5.
- Código por mail para responder (como B6).
- Respuestas logueadas (espera a B14 o B21).
- Asignación automática del buddy.
- Pesos del ranking configurables.
- Modelo estadístico de rotación.
- Integración con evaluaciones de desempeño.
- Checklist con IA (fase 2).
- Escalamiento al líder por tareas vencidas (el `owner` de una tarea es texto libre; v2 con
  responsables con identidad).

## Fuentes

- Ley 25.326 de Protección de Datos Personales, texto en
  [argentina.gob.ar/normativa](https://www.argentina.gob.ar/normativa/nacional/ley-25326-64790/texto).
  Art. 5 (consentimiento y la excepción por relación contractual), art. 6 (informar finalidad,
  destinatarios y si es voluntario), art. 14 (acceso), art. 20 (valoraciones automatizadas en
  actos judiciales o administrativos; **verificar** con tu abogado si alcanza a un empleador
  privado).
- Ley 27.742 (Ley Bases), art. 92 bis de la LCT: período de prueba de 6 meses
  ([iProfesional](https://www.iprofesional.com/legales/410897-nueva-ley-27-742-cambios-en-el-periodo-de-prueba-en-contratos-de-trabajo),
  [Blog del Contador](https://blogdelcontador.com.ar/periodo-de-prueba-cambios-ley-bases-modernizacion-laboral)).
  **Verificar** el texto vigente en InfoLEG: hay menciones a una reforma posterior (Ley 27.802) y
  a proyectos que vuelven a 3 meses.
- AAIP, "Guía para usar la IA de manera responsable" (septiembre de 2024,
  [PDF](https://argentina.gob.ar/sites/default/files/aaip-argentina-guia_para_usar_la_ia_de_manera_responsable.pdf)).
  Referencia para la fase 2; **no se pudo leer su contenido**, verificar antes de citarla.
- Proyecto 3540-D-2025 (transparencia algorítmica y revisión humana; no vigente,
  [HCDN](https://www4.hcdn.gob.ar/dependencias/dsecretaria/Periodo2025/PDF2025/TP2025/3540-D-2025.pdf)).
  Contexto de por qué conviene una señal con reglas visibles.
- Cadencia 7/30/90 y "cada etapa responde una pregunta distinta": guías de proveedores
  ([SurveyMonkey](https://www.surveymonkey.com/learn/employee-feedback/onboarding-success-metrics/),
  [Zoho](https://www.zoho.com/survey/insight/employee-onboarding-survey.html),
  [Umbrex](https://umbrex.com/resources/company-analysis/human-resources/new-hire-satisfaction-score/)).
  Son orientativas, no estándares.
- Rotación temprana y expectativas del puesto: [SHRM, "new hires skip role doesn't meet
  expectations"](https://www.shrm.org/mena/topics-tools/news/talent-acquisition/new-hires-skip-role-doesnt-meet-expectations).
  BambooHR: 31 % de salidas en los primeros 6 meses (encuesta de 2014,
  [HR Dive](https://hrdive.com/news/many-employees-quit-early-due-to-poor-onboarding-survey-says/405359))
  y 44 % con dudas en la primera semana (2023,
  [BambooHR](https://www.bamboohr.com/about-bamboohr/press-release/44-of-new-hires-regret-their-decision-within-a-week-bamboohr-study-finds)).
  **Datos de proveedores o viejos, solo orientativos**; justifican medir `nh_expectations` y
  `nh_intent_stay`, no los umbrales.
- Cupo del plan gratis de Resend (100 mails por día): ya registrado en `fuentes-externas.md` y en
  PENDIENTES-USUARIO (B5); verificar si cambió.
- Límites de Cloudflare Workers (10 ms de CPU por invocación en Free; en Paid, hasta 5 min para
  crons de menos de 1 h): `fuentes-externas.md`, sección Cloudflare, con link a
  [Límites](https://developers.cloudflare.com/workers/platform/limits/). El límite de
  subrequests por invocación no está registrado: **verificar** antes de subir los lotes del tick.
