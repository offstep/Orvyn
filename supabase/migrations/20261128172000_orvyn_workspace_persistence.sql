-- ORVYN: persist full investigation dossiers and per-user activity logs.
-- Existing tracked_accounts rows are preserved; their legacy columns remain authoritative for handle/status.
alter table public.tracked_accounts
  add column if not exists case_no text,
  add column if not exists record jsonb not null default '{}'::jsonb,
  add column if not exists updated_at timestamptz not null default now();

create table if not exists public.activity_logs (
  id text primary key,
  user_id uuid not null references auth.users(id) on delete cascade,
  account_id uuid null,
  kind text not null check (kind in ('observation','profil','publication','important','systeme')),
  title text not null,
  detail text null,
  at timestamptz not null default now(),
  source text not null,
  is_demo boolean not null default false,
  created_at timestamptz not null default now(),
  constraint activity_logs_account_owner_fk
    foreign key (account_id, user_id)
    references public.tracked_accounts(id, user_id)
    on delete set null (account_id)
);

create index if not exists tracked_accounts_user_created_idx
  on public.tracked_accounts(user_id, created_at desc);
create index if not exists activity_logs_user_at_idx
  on public.activity_logs(user_id, at desc);
create index if not exists activity_logs_account_idx
  on public.activity_logs(account_id);

alter table public.activity_logs enable row level security;

create policy "Owners can read activity logs"
  on public.activity_logs for select to authenticated
  using ((select auth.uid()) = user_id);
create policy "Owners can create activity logs"
  on public.activity_logs for insert to authenticated
  with check ((select auth.uid()) = user_id);
create policy "Owners can update activity logs"
  on public.activity_logs for update to authenticated
  using ((select auth.uid()) = user_id)
  with check ((select auth.uid()) = user_id);
create policy "Owners can delete activity logs"
  on public.activity_logs for delete to authenticated
  using ((select auth.uid()) = user_id);

grant select, insert, update, delete on public.tracked_accounts to authenticated;
grant select, insert, update, delete on public.activity_logs to authenticated;
