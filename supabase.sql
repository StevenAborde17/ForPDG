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

create table if not exists public.registered_accounts (
  user_id uuid primary key references auth.users(id) on delete cascade,
  email text not null,
  registered_at timestamptz not null,
  email_confirmed_at timestamptz,
  approval_status text not null default 'pending'
);

alter table public.registered_accounts
  add column if not exists approval_status text not null default 'pending';
alter table public.registered_accounts
  drop constraint if exists registered_accounts_approval_status_check;
alter table public.registered_accounts
  add constraint registered_accounts_approval_status_check
  check (approval_status in ('pending', 'approved', 'rejected'));

create or replace function public.sync_registered_account_approval()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if tg_op = 'DELETE' then
    update public.registered_accounts
    set approval_status = 'rejected'
    where email = old.email
      and approval_status = 'approved';
    return old;
  end if;

  update public.registered_accounts
  set approval_status = 'approved'
  where email = new.email
    and approval_status <> 'approved';
  return new;
end;
$$;

revoke all on function public.sync_registered_account_approval() from public, anon, authenticated;

drop trigger if exists sync_registered_account_approval on public.authorized_submitters;
create trigger sync_registered_account_approval
  after insert or update or delete on public.authorized_submitters
  for each row execute function public.sync_registered_account_approval();

create table if not exists public.archivist_divisions (
  email text not null references public.authorized_submitters(email) on delete cascade,
  division text not null check (division in ('main', 'academy')),
  created_at timestamptz not null default now(),
  primary key (email, division)
);

insert into public.admin_emails (email)
values ('stevenkeilaborde@gmail.com')
on conflict (email) do nothing;

insert into public.authorized_submitters (email)
values ('stevenkeilaborde@gmail.com')
on conflict (email) do nothing;

create or replace function public.current_user_is_admin()
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1
    from public.admin_emails
    where email = lower(coalesce(auth.jwt() ->> 'email', ''))
  );
$$;

create or replace function public.track_registered_account()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if new.email is not null then
    insert into public.registered_accounts (
      user_id,
      email,
      registered_at,
      email_confirmed_at,
      approval_status
    )
    values (
      new.id,
      lower(new.email),
      new.created_at,
      new.email_confirmed_at,
      case
        when exists (
          select 1
          from public.authorized_submitters
          where email = lower(new.email)
        ) or exists (
          select 1
          from public.admin_emails
          where email = lower(new.email)
        ) then 'approved'
        else 'pending'
      end
    )
    on conflict (user_id) do update
      set email = excluded.email,
          email_confirmed_at = excluded.email_confirmed_at;
  end if;
  return new;
end;
$$;

revoke all on function public.track_registered_account() from public, anon, authenticated;

drop trigger if exists track_registered_account_insert on auth.users;
create trigger track_registered_account_insert
  after insert on auth.users
  for each row execute function public.track_registered_account();

drop trigger if exists track_registered_account_update on auth.users;
create trigger track_registered_account_update
  after update of email, email_confirmed_at on auth.users
  for each row execute function public.track_registered_account();

insert into public.registered_accounts (user_id, email, registered_at, email_confirmed_at)
select id, lower(email), created_at, email_confirmed_at
from auth.users
where email is not null
on conflict (user_id) do nothing;

update public.registered_accounts as registration
set approval_status = 'approved'
where registration.approval_status = 'pending'
  and (
    exists (
      select 1
      from public.authorized_submitters
      where email = registration.email
    )
    or exists (
      select 1
      from public.admin_emails
      where email = registration.email
    )
  );

create or replace function public.set_archivist_divisions(
  target_email text,
  selected_divisions text[]
)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  normalized_email text := lower(trim(target_email));
begin
  if not public.current_user_is_admin() then
    raise exception 'Only admins can assign archivist archive access.';
  end if;

  if normalized_email is null or not exists (
    select 1
    from public.authorized_submitters
    where email = normalized_email
  ) then
    raise exception 'The selected account is not approved.';
  end if;

  if selected_divisions is null or exists (
    select 1
    from unnest(selected_divisions) as selected(division)
    where selected.division is null
      or selected.division not in ('main', 'academy')
  ) then
    raise exception 'Choose valid archive divisions.';
  end if;

  delete from public.archivist_divisions
  where email = normalized_email;

  insert into public.archivist_divisions (email, division)
  select normalized_email, selected.division
  from (
    select distinct unnest(selected_divisions) as division
  ) as selected;
end;
$$;

create or replace function public.reject_registered_account(target_user_id uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  if not public.current_user_is_admin() then
    raise exception 'Only admins can reject registrations.';
  end if;

  update public.registered_accounts as registration
  set approval_status = 'rejected'
  where registration.user_id = target_user_id
    and registration.approval_status = 'pending'
    and not exists (
      select 1
      from public.authorized_submitters
      where email = registration.email
    );

  if not found then
    raise exception 'This registration is no longer pending.';
  end if;
end;
$$;

revoke all on function public.current_user_is_admin() from public, anon;
grant execute on function public.current_user_is_admin() to authenticated;
revoke all on function public.set_archivist_divisions(text, text[]) from public, anon, authenticated;
grant execute on function public.set_archivist_divisions(text, text[]) to authenticated;
revoke all on function public.reject_registered_account(uuid) from public, anon, authenticated;
grant execute on function public.reject_registered_account(uuid) to authenticated;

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
alter table public.registered_accounts enable row level security;
alter table public.archivist_divisions enable row level security;
alter table public.vods enable row level security;

drop policy if exists "Anyone can view VODs" on public.vods;
drop policy if exists "Approved members can view VODs" on public.vods;
drop policy if exists "Admins and assigned archivists can view VODs" on public.vods;
create policy "Admins and assigned archivists can view VODs"
  on public.vods
  for select
  to authenticated
  using (
    (select public.current_user_is_admin())
    or exists (
      select 1
      from public.archivist_divisions
      where email = lower((select auth.jwt() ->> 'email'))
        and division = vods.division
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
drop policy if exists "Admins can remove VODs" on public.vods;
create policy "Admins can remove VODs"
  on public.vods
  for delete
  to authenticated
  using ((select public.current_user_is_admin()));

drop policy if exists "Admins can update VOD titles" on public.vods;
create policy "Admins can update VOD titles"
  on public.vods
  for update
  to authenticated
  using ((select public.current_user_is_admin()))
  with check ((select public.current_user_is_admin()));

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

drop policy if exists "Admins can view all admin emails" on public.admin_emails;
create policy "Admins can view all admin emails"
  on public.admin_emails
  for select
  to authenticated
  using ((select public.current_user_is_admin()));

drop policy if exists "Admins can view registered accounts" on public.registered_accounts;
create policy "Admins can view registered accounts"
  on public.registered_accounts
  for select
  to authenticated
  using ((select public.current_user_is_admin()));

drop policy if exists "Users can view their archivist divisions" on public.archivist_divisions;
create policy "Users can view their archivist divisions"
  on public.archivist_divisions
  for select
  to authenticated
  using (
    email = lower((select auth.jwt() ->> 'email'))
    or (select public.current_user_is_admin())
  );

revoke all on public.admin_emails from anon, authenticated;
grant select on public.admin_emails to authenticated;

revoke all on public.registered_accounts from anon, authenticated;
grant select on public.registered_accounts to authenticated;

revoke all on public.authorized_submitters from anon, authenticated;
grant select, insert, delete on public.authorized_submitters to authenticated;

revoke all on public.archivist_divisions from anon, authenticated;
grant select on public.archivist_divisions to authenticated;

revoke all on public.vods from anon, authenticated;
grant select on public.vods to authenticated;
grant insert on public.vods to authenticated;
grant update (title) on public.vods to authenticated;
grant delete on public.vods to authenticated;
grant select on public.authorized_submitters to authenticated;
