-- 0006: Library requests.
-- A lawyer asks the admin to add a law, a Cassation collection or a book to the legal
-- library, optionally attaching the PDF. The admin reviews each request in the web app
-- and ingests accepted files through WF-00 (outside the app).
--
-- Writes go through the Express API (service role): the browser can only read its own rows.
-- Admins are the users listed in app_admins.

create type public.library_request_kind as enum ('law', 'cassation', 'book', 'other');
create type public.library_request_status as enum ('pending', 'in_review', 'added', 'rejected');

-- ---- Admins ------------------------------------------------------------------
create table public.app_admins (
  user_id    uuid primary key references auth.users(id) on delete cascade,
  created_at timestamptz not null default now()
);
comment on table public.app_admins is 'Users who may review library requests. Managed by SQL only.';

alter table public.app_admins enable row level security;
revoke all on public.app_admins from anon, authenticated;
grant select on public.app_admins to authenticated;
-- A user can only learn whether they themselves are an admin.
create policy app_admins_select_self on public.app_admins
  for select to authenticated using (user_id = (select auth.uid()));

-- ---- Requests ----------------------------------------------------------------
create table public.library_requests (
  id              uuid primary key default gen_random_uuid(),
  owner_id        uuid not null references auth.users(id) on delete cascade,
  kind            public.library_request_kind not null,
  title           text not null check (char_length(btrim(title)) between 2 and 300),
  law_number      text check (char_length(law_number) <= 20),
  law_year        int  check (law_year between 1800 and 2100),
  source_url      text check (char_length(source_url) <= 1000 and source_url ~* '^https?://'),
  details         text check (char_length(details) <= 2000),
  attachment_path text check (char_length(attachment_path) <= 512),
  attachment_name text check (char_length(attachment_name) <= 255),
  attachment_size bigint check (attachment_size > 0),
  status          public.library_request_status not null default 'pending',
  admin_note      text check (char_length(admin_note) <= 1000),
  reviewed_by     uuid references auth.users(id) on delete set null,
  reviewed_at     timestamptz,
  created_at      timestamptz not null default now(),
  updated_at      timestamptz not null default now(),
  check ((attachment_path is null) = (attachment_name is null))
);
comment on table public.library_requests is 'Requests from lawyers to add a law, ruling collection or book to the legal library.';

create index library_requests_owner_idx  on public.library_requests (owner_id, created_at desc);
create index library_requests_status_idx on public.library_requests (status, created_at desc);
create index library_requests_reviewer_idx on public.library_requests (reviewed_by);

create trigger library_requests_updated_at
  before update on public.library_requests
  for each row execute function public.set_updated_at();

alter table public.library_requests enable row level security;
revoke all on public.library_requests from anon, authenticated;
grant select on public.library_requests to authenticated;
create policy library_requests_select_own on public.library_requests
  for select to authenticated using (owner_id = (select auth.uid()));

-- Admin list with the requester's name and email (auth.users is not exposed to PostgREST).
create or replace function public.admin_list_library_requests(p_status public.library_request_status default null)
returns table (
  id uuid, owner_id uuid, requester_name text, requester_email text,
  kind public.library_request_kind, title text, law_number text, law_year int,
  source_url text, details text, attachment_name text, attachment_size bigint,
  status public.library_request_status, admin_note text, reviewed_at timestamptz,
  created_at timestamptz, updated_at timestamptz
)
language sql stable security definer set search_path = ''
as $$
  select r.id, r.owner_id, p.full_name, u.email::text,
         r.kind, r.title, r.law_number, r.law_year,
         r.source_url, r.details, r.attachment_name, r.attachment_size,
         r.status, r.admin_note, r.reviewed_at, r.created_at, r.updated_at
  from public.library_requests r
  left join public.profiles p on p.id = r.owner_id
  left join auth.users u on u.id = r.owner_id
  where p_status is null or r.status = p_status
  order by (r.status = 'pending') desc, r.created_at desc
  limit 500;
$$;
revoke all on function public.admin_list_library_requests(public.library_request_status) from public, anon, authenticated;
grant execute on function public.admin_list_library_requests(public.library_request_status) to service_role;

-- ---- Attachments (private bucket, PDF only, 50 MB) -----------------------------
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('library-requests', 'library-requests', false, 52428800, array['application/pdf'])
on conflict (id) do nothing;

-- Upload only inside {own user id}/...; nobody reads through RLS (the admin gets a signed link from the API).
create policy library_requests_storage_insert on storage.objects
  for insert to authenticated
  with check (
    bucket_id = 'library-requests'
    and (storage.foldername(name))[1] = (select auth.uid())::text
  );
