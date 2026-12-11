# Encuestas: grupo mínimo y encuestas identificadas (lote "portal-encuestas", 2027-02)

Complementa [B5](../plan/B5-encuestas.md) y [`docs/B5-DESIGN.md`](../B5-DESIGN.md).

## Estado: flag de plataforma prendido (2026-12-11)

Todo lo de esta página depende del flag `survey_privacy_v2` (`private.platform_flags`). Desde la
migración `20270207000000_survey_privacy_flag_on.sql` está **prendido** por decisión del dueño,
sin revisión de abogado (ver `docs/plan/PENDIENTES-USUARIO.md`): mínimo de 3 y encuestas
identificadas disponibles. La política de privacidad (`/privacy`, sección 2 y sección 4
"Encuestas anónimas e identificadas", actualizada el 11/12/2026) describe los dos tipos.

No se puede cambiar desde la app (tampoco un administrador de plataforma): solo por SQL de
operador. Si se apaga, todo vuelve a como era antes: anónimas y grupo mínimo de 5.

## Grupo mínimo único

- Antes había un `MIN_GROUP = 5` en TypeScript y constantes en SQL. Ahora hay un solo valor por
  campaña: `survey_campaigns.min_group`, que se fija al lanzar con `private.survey_min_group()`
  (5 con el flag apagado, 3 con el flag prendido) y no cambia después (trigger
  `survey_campaigns_terms_frozen`). Las campañas lanzadas antes de prender el flag conservan 5.
- En el cliente, `DEFAULT_MIN_GROUP` (`src/lib/surveys/identity.ts`, reexportado como
  `MIN_GROUP` en `analysis.ts`) vale 3, igual que `private.survey_min_group()` con el flag
  prendido, y el default de la columna `min_group` también es 3. Solo se usa si el servidor no
  manda el mínimo (el servidor siempre manda el de la campaña).
- Participación, resultados, cortes, filtros y mails usan el mínimo de la campaña. Un grupo con
  menos respuestas que el mínimo no se muestra por separado: se suma al total de la empresa
  (supresión primaria y secundaria en `private.survey_suppress`, que nunca baja de 3).
- Las encuestas automáticas del ciclo de vida también toman `private.survey_min_group()` al
  abrirse (trigger `survey_campaigns_lifecycle_min`, porque `survey_lifecycle_due` no fija el
  mínimo). Aplica igual a la de ingreso y a la de **salida** (regla general, sin un 5 especial).
  Las que ya estaban abiertas al prender el flag conservan 5; la próxima que se abra (después de
  cerrar la actual) toma 3.
- Quedan en 5 a propósito (más conservador): el pulso de onboarding, la cobertura de equipo, el
  aviso de encuestas parecidas y el umbral del gráfico de participación en Analytics.

## Anónima o identificada

- Al lanzar (Encuestas → Plantillas → Utilizar), quien edita encuestas elige **anónima** (por
  defecto) o **identificada**, y qué datos se adjuntan: nombre, puesto, equipo (al menos uno).
  Solo se ofrece con el flag prendido; la base rechaza `identified_unavailable` si está apagado.
  Las encuestas automáticas del ciclo de vida son siempre anónimas.
- Quien responde ve antes de empezar un aviso destacado "Esta encuesta NO es anónima" con los
  datos que se comparten como etiquetas (`src/components/survey-public/anonymity-notice.tsx`), y
  lo mismo en el mail de invitación. El mail nunca dice "anónima" en una identificada. La
  pantalla final confirma que la respuesta se guardó con esos datos.
- Al responder se guarda una foto de esos datos (`survey_responses.respondent`).
- Las respuestas por persona se ven en el informe, al cerrar la campaña, con Encuestas: edición
  (`survey_identified_responses`, con `audit_log`). También exige el flag prendido.

## Referencia técnica

- Migraciones: `20270204000000_survey_privacy_flag.sql` (flag y lógica) y
  `20270207000000_survey_privacy_flag_on.sql` (prende el flag, default de `min_group` = 3).
- RPCs nuevas: `survey_features` (Encuestas: ver) y `survey_identified_responses` (Encuestas:
  edición).
- Lógica pura con tests: `src/lib/surveys/identity.ts`.
- pgTAP: `notes_survey_privacy.test.sql` (verifica que el flag viene prendido y después lo apaga
  para seguir cubriendo la rama apagada); `33_surveys_results.test.sql` cubre la supresión con
  campañas congeladas en 5.
