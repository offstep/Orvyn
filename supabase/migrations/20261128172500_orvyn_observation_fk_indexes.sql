-- Cover the composite owner foreign keys used by dossier observations and activity logs.
drop index if exists public.activity_logs_account_idx;
create index if not exists activity_logs_account_owner_idx
  on public.activity_logs(account_id, user_id);
create index if not exists observations_account_owner_idx
  on public.observations(account_id, user_id);
