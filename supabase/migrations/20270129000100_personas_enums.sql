-- Personas backlog (PL-04): new enum values for "Cancelar ingreso" and "Reabrir ingreso".
-- Separate migration: a new enum value cannot be used in the transaction that adds it.
-- A cancelled hire is stored like a completed exit (stage exited, exit_date = hire_date) whose
-- exit_details row carries this exit type, so every "not exited" filter already excludes it.
alter type public.exit_type add value if not exists 'hire_cancelled';
alter type public.lifecycle_event_type add value if not exists 'hire_cancelled';
alter type public.lifecycle_event_type add value if not exists 'hire_reopened';
