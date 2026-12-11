# Encuestas: grupo mínimo y encuestas identificadas (lote "portal-encuestas", 2027-02)

Complementa [B5](../plan/B5-encuestas.md) y [`docs/B5-DESIGN.md`](../B5-DESIGN.md).

## Estado: detrás de un flag de plataforma apagado

Todo lo de esta página está detrás del flag `survey_privacy_v2`
(`private.platform_flags`). Está **apagado en todos los ambientes** y no se puede prender desde
la app (tampoco un administrador de plataforma): solo por SQL de operador, después de la
revisión legal (ver `docs/plan/PENDIENTES-USUARIO.md`, "Portal y encuestas"). Con el flag
apagado todo funciona como antes: anónimas y grupo mínimo de 5.

## Grupo mínimo único

- Antes había un `MIN_GROUP = 5` en TypeScript y constantes en SQL. Ahora hay un solo valor por
  campaña: `survey_campaigns.min_group`, que se fija al lanzar con `private.survey_min_group()`
  (5 con el flag apagado, 3 con el flag prendido) y no cambia después (trigger
  `survey_campaigns_terms_frozen`).
- Participación, resultados, cortes, filtros y mails usan el mínimo de la campaña. Un grupo con
  menos respuestas que el mínimo no se muestra por separado: se suma al total de la empresa
  (supresión primaria y secundaria en `private.survey_suppress`, que nunca baja de 3).
- Las encuestas automáticas del ciclo de vida también toman `private.survey_min_group()` al
  abrirse (trigger `survey_campaigns_lifecycle_min`, porque `survey_lifecycle_due` no fija el
  mínimo). Las que ya están abiertas conservan 5; con el flag prendido, la próxima que se abra
  (después de cerrar la actual) toma 3.
- Quedan en 5 a propósito (más conservador): el pulso de onboarding, la cobertura de equipo, el
  aviso de encuestas parecidas y el umbral del gráfico de participación en Analytics.

## Anónima o identificada

- Al lanzar, quien edita encuestas elige **anónima** (por defecto) o **identificada**, y qué
  datos se adjuntan: nombre, puesto, equipo (al menos uno). Solo se ofrece con el flag prendido;
  la base rechaza `identified_unavailable` si está apagado.
- Quien responde ve antes de empezar que la encuesta es identificada y qué datos se comparten
  (página pública y mail de invitación). El mail nunca dice "anónima" en una identificada.
- Al responder se guarda una foto de esos datos (`survey_responses.respondent`).
- Las respuestas por persona se ven en el informe, al cerrar la campaña, con Encuestas: edición
  (`survey_identified_responses`, con `audit_log`). También exige el flag prendido.

## Referencia técnica

- Migración: `20270204000000_survey_privacy_flag.sql`.
- RPCs nuevas: `survey_features` (Encuestas: ver) y `survey_identified_responses` (Encuestas:
  edición).
- Lógica pura con tests: `src/lib/surveys/identity.ts`.
- pgTAP: `notes_survey_privacy.test.sql`.
