-- Commit the enum extension before using the value in the permission matrix.
alter type public.app_module add value if not exists 'recruiting';
