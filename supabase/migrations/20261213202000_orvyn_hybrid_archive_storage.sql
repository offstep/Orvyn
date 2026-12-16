-- ORVYN hybrid archive storage.
-- Existing resources remain on Railway by default; only new imports opt into Neon Object Storage.
alter table public.orvyn_resources
  add column if not exists storage_backend text not null default 'railway',
  add column if not exists storage_path text,
  add column if not exists processed_count bigint not null default 0,
  add column if not exists progress_phase text;

-- The API uses the server-only service role. Keep archive metadata and message
-- contents inaccessible to browser roles; RLS remains enabled as defense in depth.
alter table public.orvyn_resources enable row level security;
alter table public.orvyn_messages enable row level security;

revoke all on table public.orvyn_resources, public.orvyn_messages from anon, authenticated;
grant select, insert, update, delete on table public.orvyn_resources, public.orvyn_messages to service_role;

create index if not exists orvyn_resources_owner_imported_idx
  on public.orvyn_resources(owner_id, imported_at desc);
create index if not exists orvyn_messages_owner_resource_date_idx
  on public.orvyn_messages(owner_id, resource_id, message_date desc);
