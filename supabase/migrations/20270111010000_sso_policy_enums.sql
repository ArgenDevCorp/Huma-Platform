-- B21 T8: enums of the per-organization SSO policy (separate migration, *_enums.sql pattern).
-- Timestamp after every migration in develop (README, "Migraciones entre bloques"); see
-- docs/B21-DESIGN.md.
create type public.sso_provider as enum ('google', 'microsoft');
create type public.sso_connection_status as enum ('pending', 'active', 'disabled');
