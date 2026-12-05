# B5. Encuestas reales

**Objetivo:** que una encuesta llegue de verdad a las personas, que respondan desde un link sin
iniciar sesión, que las respuestas queden en la base **sin poder vincularse a quien respondió**
y que los resultados se calculen en el servidor, con el mínimo de 5 respuestas por grupo
aplicado ahí y no en el navegador. Analytics pasa a mostrar el clima con datos reales.

**Depende de:** B4 (mail saliente, cola de envíos y cron) y B3 (patrón de flujo público con
token). B9 recomendado (áreas y sedes administrables para los cortes).
**Rama:** `feat/b5-surveys`.

Este bloque está lejos: el código va a cambiar antes de empezarlo. Por eso arranca con una
tarea de **contrato** (T0) que fija archivos, nombres y firmas exactas contra el código de ese
momento. Las decisiones y el modelo de datos de abajo son los que la T0 tiene que respetar.

## Estado actual (relevado el 2026-12-05 sobre `main`)

Todo vive en el navegador. No hay código de encuestas en `src/server`. Archivos:
`src/lib/survey-model.ts`, `src/lib/survey-results.ts` (+ test), `src/components/survey-dialogs.tsx`,
`src/components/survey-report.tsx`, `src/routes/dashboard.surveys.tsx`, y el clima en
`src/routes/dashboard.analytics.tsx` + `src/lib/analytics-model.ts`.

- **Plantillas:** 4 categorías (`pulse`, `clima`, `capacitacion`, `eventos`) con 16 plantillas y
  102 preguntas fijas en código (`survey-model.ts`). Los ids de las preguntas dependen de la
  posición (`<plantilla>-<n>`). Los nombres de las dimensiones (en español) y los ids de las
  categorías se usan como claves de lógica. Tipos de pregunta: `escala` (1 a 5), `nps` (0 a
  10), `texto`, `si-no`. Se pueden editar y crear plantillas; todo el árbol se guarda en
  `huma-survey-templates-v2`.
- **Lanzar:** el diálogo pide nombre, destinatarios (toda la empresa o un área) y fecha de
  cierre. Guarda en `huma-surveys-launched` solo la **cantidad** de destinatarios y una copia de
  las preguntas. No se envía nada. El "avance" de respuestas es inventado (fórmula sobre el
  reloj del navegador). La fecha de cierre no se aplica; cerrar es un botón.
- **Resultados:** **no se guardan respuestas.** Se generan en cada render con un generador
  pseudoaleatorio con semilla (`survey-results.ts`), más 10 corridas de demo fijas
  (`DEMO_RUNS`). El análisis (favorabilidad, eNPS, cortes por área y antigüedad, insights por
  reglas, plan de acción con textos fijos, comparación con la edición anterior) está bien
  armado y testeado, pero corre sobre datos inventados.
- **Anonimato:** el mínimo de 5 (`MIN_GROUP`) se aplica en el navegador y solo a algunos
  cortes. No cubre el total ni las preguntas de encuestas chicas, ni los comentarios textuales,
  ni la participación de áreas chicas. El **CSV** exporta una fila por persona, en orden de
  legajo, con área, antigüedad exacta y texto libre: se puede re-identificar a la gente, y no
  neutraliza fórmulas.
- **Analytics:** toma la última encuesta de clima de toda la empresa, calcula sobre el roster
  y alimenta tarjetas, mapa de calor, metas (`huma-analytics-goals`, por defecto favorabilidad
  70 y eNPS +20), alertas y la correlación clima vs rotación. Usa el permiso de `analytics` e
  ignora el de `surveys`.
- **Permisos:** solo en la página (`edit` para crear, lanzar y cerrar; `view` ve todo y exporta
  CSV y PDF). El precio dice que encuestas es del plan Pro; nada lo aplica (B7).
- **Textos que prometen cosas que no existen:** "Encuesta enviada a {count} personas", "IA" en
  la landing, en precios y en el informe ("Resumen inteligente"; son reglas fijas), el chip
  "Encuesta" automática en los pasos de offboarding, la notificación de "encuesta pendiente" y
  la plantilla de mail con `{{enlace_encuesta}}` apuntando a un dominio de ejemplo.
  Avisos honestos que hay que sacar cuando haya datos reales: `src/locales/es/surveyReport.ts`
  (aviso de datos de ejemplo) y `src/locales/es/humi.ts` (respuesta sobre encuestas).
- **Lo que promete el texto legal** (`src/locales/es/legal.ts`): resultados agregados, nunca por
  persona en grupos de menos de 5.

## Decisiones (vinculantes para el contrato)

1. **Anonimato real, no "confidencial".** La respuesta se guarda **sin** `employee_id` y sin
   referencia a la invitación. La invitación solo guarda `responded = true` (sin hora). La fecha
   de la respuesta se guarda como día (`submitted_on date`), no como timestamp. Los usuarios de
   la empresa **no pueden leer** ni invitaciones ni respuestas: solo ven agregados que devuelve
   una RPC. Límite que hay que decir con honestidad en el texto legal: HUMA no guarda el vínculo,
   pero no garantiza anonimato frente a un análisis forense de la base (la invitación y la
   respuesta se escriben en la misma transacción).
2. **Mínimo de 5 en el servidor, en todo:** total, cada pregunta, cada corte, participación por
   grupo y comentarios. Si en un corte se oculta exactamente **un** grupo, se oculta también el
   siguiente más chico (si no, se deduce restando del total). Un solo corte por vez, sin cruces
   (área × antigüedad). El 5 es fijo: es lo que promete el texto legal.
3. **Comentarios textuales:** se muestran solo si la pregunta tiene 5 respuestas o más, sin
   ningún atributo (ni área ni antigüedad) y en orden aleatorio (no el de llegada).
4. **Exportar:** solo un CSV **agregado** (pregunta × grupo, con los mismos ocultamientos que la
   pantalla) y con celdas neutralizadas. Nunca filas por persona. El PDF sigue siendo imprimir
   la pantalla.
5. **Link personal por invitación,** derivado con HMAC según la regla de B4 (decisión 3): la
   invitación guarda `token_nonce` y `token_hash`, nunca el token, y el link se recalcula al
   enviar cada mail. Así un recordatorio manda el mismo link que la invitación original. Sirve
   para que cada persona responda una sola vez y para mandar recordatorios solo a quien no
   respondió. La página pública es `/s/$token`, sin sesión, con rate limit por IP y por token
   (`private.rate_limit_hit`).
6. **Atributos para los cortes, congelados al responder:** área, sede y **banda** de antigüedad
   (menos de 1 año / 1 a 3 / más de 3), copiados del empleado en el momento de la respuesta.
   Nunca la antigüedad exacta ni la fecha de ingreso. Así los resultados no cambian si después
   alguien cambia de área, y no se guarda nada que identifique.
7. **Plantillas en la base, por empresa.** Las 16 plantillas de HUMA siguen en código como
   catálogo de solo lectura; usarlas o editarlas crea una copia de la empresa. Ids estables:
   cada pregunta tiene un `id` que no depende de la posición, y las dimensiones y categorías
   pasan a claves en inglés (`engagement`, `leadership`, …) con su etiqueta por i18n.
8. **Al lanzar se congela todo:** preguntas (copia), lista de destinatarios (empleados activos
   ese día con mail laboral; ver decisión 12) e invitaciones. Cambios posteriores en la
   plantilla o el roster no afectan a la campaña.
9. **Calendario aplicado en el servidor:** `opens_at`, `closes_at` y recordatorios (por defecto 3
   días antes del cierre). El cron de B4 manda los recordatorios y cierra las campañas vencidas.
   Cerrar a mano sigue existiendo.
10. **El análisis corre en el servidor sobre agregados.** Las funciones puras de
    `survey-results.ts` (favorabilidad, eNPS, insights, plan de acción, comparación) se adaptan
    para recibir distribuciones ya agregadas y se ejecutan en una server function. Las
    respuestas individuales nunca salen de la base.
11. **Encuestas del ciclo de vida** (primer mes y salida): una campaña **continua** por tipo y por
    empresa. Cada ingreso que cumple 30 días y cada salida iniciada recibe una invitación
    automática. Los resultados se muestran solo agregados y con el mismo mínimo de 5 (no hay
    encuestas por persona). Es lo que hace que el chip "Encuesta" de offboarding sea verdad.
12. **Sin mail laboral:** no se invita. La pantalla de lanzar muestra cuántas personas quedan
    afuera. (Usar el mail personal es una decisión tuya; por defecto, no.)
13. **Datos de demo:** el generador pseudoaleatorio sale de la app y pasa a
    `scripts/` para que `admin:seed-demo` cree respuestas sintéticas reales en la empresa de
    demo (HUMA Test). La app nunca vuelve a inventar resultados.
14. **Metas de Analytics en la base** (`analytics_goals` por empresa, editables por quien tiene
    `analytics:edit`), y las tarjetas de clima en Analytics piden `surveys:view` además de
    `analytics:view`.

## Modelo de datos (borrador para la T0)

Migración `supabase/migrations/<timestamp>_surveys.sql`. Todas las tablas con
`organization_id`, FKs compuestas, RLS forzado. Errores como B2/B3.

```text
survey_templates      id, organization_id, source ('huma' | 'custom'), huma_key (text, null si custom),
                      category_key, name, description, questions jsonb (validada), archived_at,
                      created_by, created_at, updated_at
                      select: surveys:view

survey_campaigns      id, organization_id, template_id (nullable), kind ('one_off' |
                      'lifecycle_onboarding' | 'lifecycle_exit'), name, category_key,
                      audience jsonb ({type: all|departments|locations|recent_hires, ids[]}),
                      questions jsonb (copia congelada), status ('draft' | 'open' | 'closed' |
                      'cancelled'), opens_at, closes_at, closed_at, reminder_offsets int[],
                      invited_count, created_by, created_at
                      unique parcial: un solo lifecycle abierto por tipo y empresa
                      select: surveys:view

survey_invitations    id, organization_id, campaign_id, employee_id, token_nonce bytea,
                      token_hash text unique, expires_at, sent_at, last_reminded_at, reminders_sent, responded boolean,
                      revoked_at; unique (campaign_id, employee_id)
                      SIN política de select para authenticated

survey_responses      id, organization_id, campaign_id, submitted_on date,
                      segment jsonb ({department_id, location_id, tenure_band}),
                      answers jsonb (validada contra la copia de preguntas)
                      SIN employee_id, SIN invitation_id, SIN política de select para authenticated

analytics_goals       organization_id (pk), favorability_target int, enps_target int, updated_at
                      select: analytics:view
```

RPCs (security definer, `search_path = ''`, auditoría en la misma transacción salvo la respuesta
anónima, que **no** se audita con datos de la persona):

```text
upsert_survey_template(p_org, p_id, p_payload, p_ip)          surveys:edit
archive_survey_template(p_org, p_id, p_ip)                     surveys:edit
launch_survey(p_org, p_payload, p_invites jsonb, p_ip)         surveys:edit
    -- p_invites: [{employee_id, token_nonce, token_hash}] generados en el Worker (B4, decisión 3); la RPC valida que cada
    -- empleado sea de la empresa, esté activo y entre en la audiencia; congela preguntas.
close_survey(p_org, p_campaign, p_ip)                          surveys:edit
cancel_survey(p_org, p_campaign, p_ip)                         surveys:edit
survey_participation(p_org, p_campaign) returns jsonb          surveys:view (con mínimo de 5)
survey_results(p_org, p_campaign, p_cut text) returns jsonb    surveys:view
    -- p_cut: 'none' | 'department' | 'location' | 'tenure'; distribuciones por pregunta y grupo,
    -- con supresión primaria y secundaria; comentarios aparte, sin atributos y mezclados.
survey_resolve(p_token_hash, p_ip) returns jsonb               solo service role
survey_submit(p_token_hash, p_answers jsonb, p_ip) returns void solo service role
    -- valida token, ventana abierta, no respondida, respuestas contra la copia; inserta la
    -- respuesta con el segmento congelado y marca responded = true, todo en una transacción.
set_analytics_goals(p_org, p_favorability, p_enps, p_ip)       analytics:edit
```

Server functions (patrón de B2/B3): `listSurveyTemplatesFn`, `upsertSurveyTemplateFn`,
`archiveSurveyTemplateFn`, `launchSurveyFn` (genera tokens, llama la RPC, encola los mails de
B4), `closeSurveyFn`, `cancelSurveyFn`, `listSurveyCampaignsFn`, `getSurveyResultsFn` (llama
`survey_results` y corre el análisis), `exportSurveyResultsCsvFn`, `getAnalyticsClimateFn`,
`setAnalyticsGoalsFn`; públicas: `resolveSurveyFn`, `submitSurveyFn` (con el mismo patrón de
rate limit e IP que el preboarding de B3).

## Tareas

### T0. Contrato — esfuerzo alto

Escribir `docs/B5-DESIGN.md` con el contrato exacto contra el código del momento: nombre de la
migración, columnas y constraints, firmas de las RPCs y server functions, cómo se usa la cola de
mails y el cron de B4, cómo se genera y envía el link, archivos exclusivos de cada tarea. Validar
el modelo de anonimato contra las decisiones 1 a 4 y listar qué textos legales hay que cambiar
(para vos y tu abogado, no para un agente). Sin código.

### T1. Migración y pgTAP — en paralelo con T2, esfuerzo alto (no bajar)

Tests mínimos: aislamiento entre empresas; `authenticated` no puede leer invitaciones ni
respuestas ni con `select` directo; una invitación responde una sola vez; token vencido,
revocado o de campaña cerrada falla; respuestas inválidas para la copia de preguntas fallan;
`survey_results` nunca devuelve un grupo de menos de 5, aplica la supresión secundaria y no
devuelve comentarios con menos de 5 respuestas; `survey_participation` respeta el mínimo;
`launch_survey` rechaza empleados de otra empresa, inactivos o fuera de la audiencia; solo un
lifecycle abierto por tipo; auditoría de lanzar, cerrar y cancelar.

### T2. Servidor, análisis y envío — en paralelo con T1, esfuerzo alto

Server functions; adaptar el análisis de `survey-results.ts` a entradas agregadas (con tests que
reusen los casos actuales); generación de tokens; encolar invitaciones y recordatorios en B4;
tarea de cron que cierra campañas vencidas y manda recordatorios; enganche de las encuestas del
ciclo de vida (día 30 del ingreso e inicio de salida).

### T3. Página pública `/s/$token` — después de T1 y T2, esfuerzo alto (flujo público)

Una pregunta por pantalla o todas juntas (decidir en T0), apta para celular, accesible, con el
nombre y logo de la empresa (B9) y un texto claro de anonimato. Estados: abierta, ya respondida,
cerrada, link inválido (mismo mensaje para inválido y vencido, como el preboarding). Sin datos
personales en la página. Probar con un hostname sin sesión.

### T4. Pantalla de Encuestas — en paralelo con T3, esfuerzo medio

Plantillas desde la base; diálogo de lanzar con audiencia (toda la empresa, áreas, sedes,
ingresos recientes), fechas y recordatorios, mostrando cuántos quedan afuera por no tener mail;
lista de campañas con participación real; cerrar y cancelar; informe desde
`getSurveyResultsFn` con selector de corte; CSV agregado. Borrar el generador y `DEMO_RUNS` de la
app. Sumar las claves `huma-survey-templates-v2`, `huma-surveys-launched` y
`huma-surveys-finished` a la limpieza legacy.

### T5. Analytics con datos reales — en paralelo con T3 y T4, esfuerzo medio

Clima desde `getAnalyticsClimateFn` (última campaña de clima cerrada de toda la empresa); metas
desde `analytics_goals` (borrar `huma-analytics-goals`); tarjetas de clima solo con
`surveys:view`; el embudo de onboarding deja de usar el "85 % inventado" de la encuesta del
primer mes y usa la participación real de la campaña continua.

### T6. Datos de demo — después de T1, esfuerzo bajo

Mover el generador a `scripts/` y extender `admin:seed-demo` para crear plantillas, campañas
cerradas y respuestas sintéticas en la empresa de demo, respetando el mínimo de 5 para que el
informe se vea completo.

### T7. Textos — después de T4, esfuerzo bajo

Sacar los avisos de datos de ejemplo, corregir "Encuesta enviada" para que diga la verdad
(invitaciones encoladas), y aplicar tu decisión sobre la palabra "IA" (ver abajo). Claves nuevas,
nunca editar las existentes.

### T8. Prueba de punta a punta — esfuerzo medio

Con el mail de B4 en modo prueba: lanzar a un área de 6 personas de demo, responder desde 5
links en hostnames sin sesión, comprobar que el informe aparece recién con la quinta respuesta,
que el área chica queda oculta y que el CSV no tiene filas por persona. Intentar responder dos
veces y con un link vencido.

### T9. Revisión de seguridad — dos agentes en paralelo, esfuerzo alto (no bajar)

- **Enfoque 1, re-identificación:** diferencias entre cortes, grupos ocultos deducibles, orden y
  fecha de las respuestas, comentarios, campañas chicas, comparación entre ediciones, encuestas
  del ciclo de vida, lo que queda en `audit_log` y en los logs.
- **Enfoque 2, flujo público:** relleno de urnas, reuso de tokens, enumeración, rate limit,
  campañas cerradas o canceladas, inyección en respuestas y XSS al mostrar comentarios, qué
  devuelve `survey_resolve` a un token ajeno.

### T10. Cierre — coordinador

Checks, PR, merge, staging con una campaña real chica entre ustedes (5 cuentas con alias).

## Decisiones tuyas

| Decisión                                                                                    | Por defecto si no decidís            |
| ------------------------------------------------------------------------------------------- | ------------------------------------ |
| Texto legal sobre anonimato (con tu abogado), incluido el límite de la decisión 1           | Bloquea el lanzamiento a clientes    |
| La palabra "IA" en landing, precios e informe: sacarla o implementar un resumen con IA (B8) | Sacarla y decir "resumen automático" |
| Encuestas del ciclo de vida (primer mes y salida) automáticas                               | Sí, desactivables por empresa        |
| Invitar al mail personal cuando no hay mail laboral                                         | No                                   |
| ¿Permitir encuestas no anónimas (por ejemplo, feedback 1 a 1)?                              | No por ahora                         |

## Fuera de alcance

Encuestas por WhatsApp o Slack, preguntas condicionales, traducción de encuestas a varios
idiomas a la vez, benchmarks contra otras empresas.
