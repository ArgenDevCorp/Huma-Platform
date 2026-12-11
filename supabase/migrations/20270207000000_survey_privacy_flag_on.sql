-- Surveys: turn on the survey_privacy_v2 platform flag (owner decision, 2026-12-11, without a
-- lawyer review; docs/plan/PENDIENTES-USUARIO.md). The privacy policy now covers anonymous and
-- identified surveys and the minimum of 3 (src/routes/privacy.tsx).
--
-- * private.survey_min_group() returns 3 from now on: new one-off launches and new lifecycle
--   campaigns (onboarding and exit alike, trigger survey_campaigns_lifecycle_min) take 3. The
--   exit survey follows the general rule, with no special minimum.
-- * Campaigns already launched keep the minimum they were launched with (5): the terms are frozen
--   per campaign (survey_campaigns_terms_frozen) and this migration does not rewrite them.
-- * Identified one-off campaigns can be launched and read (survey_identified_responses).
-- * The column default follows the single minimum (src/lib/surveys/identity.ts DEFAULT_MIN_GROUP);
--   every insert path sets min_group explicitly, so it only documents the value.
-- The flag stays operator-only (no grant, RPC or UI writes it): turning it off again brings back
-- 5 and refuses identified surveys, like before.

update private.platform_flags
set enabled = true, updated_at = now()
where key = 'survey_privacy_v2';

alter table public.survey_campaigns alter column min_group set default 3;
