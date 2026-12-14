create sequence if not exists public.orvyn_messages_id_seq;

alter table public.orvyn_messages
  alter column id set default nextval('public.orvyn_messages_id_seq');

select setval(
  'public.orvyn_messages_id_seq',
  coalesce((select max(id) from public.orvyn_messages), 0) + 1,
  false
);

create table if not exists public.orvyn_uploads (
  upload_id uuid primary key,
  owner_id uuid not null,
  filename text not null,
  size_bytes bigint not null check (size_bytes > 0),
  last_modified bigint not null default 0,
  chunk_size integer not null,
  storage_path text not null,
  uploaded_at timestamptz not null default now(),
  completed_resource_id uuid
);

alter table public.orvyn_uploads enable row level security;
revoke all on table public.orvyn_uploads from anon, authenticated;
grant select, insert, update, delete on table public.orvyn_uploads to service_role;

create index if not exists orvyn_uploads_owner_created_idx
  on public.orvyn_uploads(owner_id, uploaded_at desc);
