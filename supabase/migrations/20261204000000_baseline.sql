-- Baseline: private schema for helpers that must never be exposed by the Data API.
create schema if not exists private;
revoke all on schema private from anon, authenticated;
