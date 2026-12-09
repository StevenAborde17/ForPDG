create extension if not exists pgcrypto;

create table if not exists public.authorized_submitters (
  email text primary key,
  created_at timestamptz not null default now(),
  constraint authorized_submitters_email_lowercase
    check (email = lower(email))
);

create table if not exists public.admin_emails (
  email text primary key,
  created_at timestamptz not null default now(),
  constraint admin_emails_email_lowercase
    check (email = lower(email))
);

insert into public.admin_emails (email)
values ('stevenkeilaborde@gmail.com')
on conflict (email) do nothing;

insert into public.authorized_submitters (email)
values ('stevenkeilaborde@gmail.com')
on conflict (email) do nothing;

create table if not exists public.vods (
  id uuid primary key default gen_random_uuid(),
  title text not null check (char_length(trim(title)) between 1 and 100),
  opponent text not null check (char_length(trim(opponent)) between 1 and 80),
  division text not null default 'main' check (division in ('main', 'academy')),
  match_date date,
  map_name text check (map_name is null or char_length(map_name) <= 80),
  youtube_video_id text not null
    check (youtube_video_id ~ '^[A-Za-z0-9_-]{11}$'),
  notes text check (notes is null or char_length(notes) <= 500),
  submitted_by uuid not null references auth.users(id),
  created_at timestamptz not null default now()
);

alter table public.vods
  add column if not exists division text not null default 'main'
  check (division in ('main', 'academy'));

alter table public.authorized_submitters enable row level security;
alter table public.admin_emails enable row level security;
alter table public.vods enable row level security;

drop policy if exists "Anyone can view VODs" on public.vods;
drop policy if exists "Approved members can view VODs" on public.vods;
create policy "Approved members can view VODs"
  on public.vods
  for select
  to authenticated
  using (
    exists (
      select 1
      from public.authorized_submitters
      where email = lower((select auth.jwt() ->> 'email'))
    )
    or exists (
      select 1
      from public.admin_emails
      where email = lower((select auth.jwt() ->> 'email'))
    )
  );

drop policy if exists "Approved submitters can add VODs" on public.vods;
create policy "Approved submitters can add VODs"
  on public.vods
  for insert
  to authenticated
  with check (
    submitted_by = (select auth.uid())
    and (
      exists (
        select 1
        from public.authorized_submitters
        where email = lower((select auth.jwt() ->> 'email'))
      )
      or exists (
        select 1
        from public.admin_emails
        where email = lower((select auth.jwt() ->> 'email'))
      )
    )
  );

drop policy if exists "Uploaders and admins can remove VODs" on public.vods;
create policy "Uploaders and admins can remove VODs"
  on public.vods
  for delete
  to authenticated
  using (
    submitted_by = (select auth.uid())
    or exists (
      select 1
      from public.admin_emails
      where email = lower((select auth.jwt() ->> 'email'))
    )
  );

drop policy if exists "Submitters can check their own access" on public.authorized_submitters;
create policy "Submitters can check their own access"
  on public.authorized_submitters
  for select
  to authenticated
  using (email = lower((select auth.jwt() ->> 'email')));

drop policy if exists "Admins can view approved submitters" on public.authorized_submitters;
create policy "Admins can view approved submitters"
  on public.authorized_submitters
  for select
  to authenticated
  using (
    exists (
      select 1
      from public.admin_emails
      where email = lower((select auth.jwt() ->> 'email'))
    )
  );

drop policy if exists "Admins can approve submitters" on public.authorized_submitters;
create policy "Admins can approve submitters"
  on public.authorized_submitters
  for insert
  to authenticated
  with check (
    exists (
      select 1
      from public.admin_emails
      where email = lower((select auth.jwt() ->> 'email'))
    )
  );

drop policy if exists "Admins can remove submitters" on public.authorized_submitters;
create policy "Admins can remove submitters"
  on public.authorized_submitters
  for delete
  to authenticated
  using (
    exists (
      select 1
      from public.admin_emails
      where email = lower((select auth.jwt() ->> 'email'))
    )
  );

drop policy if exists "Admins can check their own status" on public.admin_emails;
create policy "Admins can check their own status"
  on public.admin_emails
  for select
  to authenticated
  using (email = lower((select auth.jwt() ->> 'email')));

revoke all on public.admin_emails from anon, authenticated;
grant select on public.admin_emails to authenticated;

revoke all on public.authorized_submitters from anon, authenticated;
grant select, insert, delete on public.authorized_submitters to authenticated;

revoke all on public.vods from anon, authenticated;
grant select on public.vods to authenticated;
grant insert on public.vods to authenticated;
grant delete on public.vods to authenticated;
grant select on public.authorized_submitters to authenticated;
