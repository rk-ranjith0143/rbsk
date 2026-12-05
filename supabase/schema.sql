create table if not exists public.profiles (
  id uuid primary key references auth.users (id) on delete cascade,
  email text not null,
  role text not null default 'user' check (role in ('admin', 'user')),
  response_access text not null default 'own' check (response_access in ('all', 'own')),
  created_at timestamptz not null default now()
);

alter table public.profiles add column if not exists response_access text;
update public.profiles set response_access = 'own' where response_access is null;
update public.profiles set response_access = 'all' where role = 'admin';
alter table public.profiles alter column response_access set default 'own';
alter table public.profiles alter column response_access set not null;
do $$
begin
  alter table public.profiles drop constraint if exists profiles_response_access_check;
  alter table public.profiles add constraint profiles_response_access_check
    check (response_access in ('all', 'own'));
exception
  when duplicate_object then null;
end $$;

create table if not exists public.forms (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  title text not null check (char_length(title) between 1 and 100),
  description text not null default '' check (char_length(description) <= 500),
  response_access text not null default 'own' check (response_access in ('all', 'own')),
  fields jsonb not null default '[]'::jsonb,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

alter table public.forms add column if not exists response_access text;
update public.forms set response_access = 'own' where response_access is null;
alter table public.forms alter column response_access set default 'own';
alter table public.forms alter column response_access set not null;
do $$
begin
  alter table public.forms drop constraint if exists forms_response_access_check;
  alter table public.forms add constraint forms_response_access_check
    check (response_access in ('all', 'own'));
exception
  when duplicate_object then null;
end $$;

create table if not exists public.choice_lists (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  name text not null check (char_length(name) between 1 and 100),
  options text[] not null check (cardinality(options) > 0),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists public.submissions (
  id uuid primary key default gen_random_uuid(),
  form_id uuid not null references public.forms (id) on delete cascade,
  submitted_by uuid not null default auth.uid() references auth.users (id) on delete cascade,
  data jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now()
);

create index if not exists forms_owner_id_idx on public.forms (owner_id);
create index if not exists submissions_form_id_idx on public.submissions (form_id);
create index if not exists submissions_created_at_idx on public.submissions (created_at desc);

create or replace function public.handle_new_user()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  insert into public.profiles (id, email)
  values (new.id, coalesce(new.email, ''));
  return new;
end;
$$;

drop trigger if exists on_auth_user_created on auth.users;
create trigger on_auth_user_created
  after insert on auth.users
  for each row execute procedure public.handle_new_user();

create or replace function public.is_admin()
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1
    from public.profiles
    where id = (select auth.uid())
      and role = 'admin'
  );
$$;

alter table public.profiles enable row level security;
alter table public.forms enable row level security;
alter table public.choice_lists enable row level security;
alter table public.submissions enable row level security;

drop policy if exists "Profiles are visible to self and admins" on public.profiles;
drop policy if exists "Authenticated users read profiles" on public.profiles;
create policy "Authenticated users read profiles"
  on public.profiles for select to authenticated
  using (true);

drop policy if exists "Users read their forms and admins read all forms" on public.forms;
drop policy if exists "Users create their own forms" on public.forms;
drop policy if exists "Owners and admins update forms" on public.forms;
drop policy if exists "Owners and admins delete forms" on public.forms;
drop policy if exists "Authenticated users read forms" on public.forms;
drop policy if exists "Admins create forms" on public.forms;
drop policy if exists "Admins update forms" on public.forms;
drop policy if exists "Admins delete forms" on public.forms;
create policy "Authenticated users read forms"
  on public.forms for select to authenticated
  using (true);

create policy "Admins create forms"
  on public.forms for insert to authenticated
  with check ((select public.is_admin()));

create policy "Admins update forms"
  on public.forms for update to authenticated
  using ((select public.is_admin()))
  with check ((select public.is_admin()));

create policy "Admins delete forms"
  on public.forms for delete to authenticated
  using ((select public.is_admin()));

drop policy if exists "Admins read choice lists" on public.choice_lists;
drop policy if exists "Admins create choice lists" on public.choice_lists;
drop policy if exists "Admins update choice lists" on public.choice_lists;
drop policy if exists "Admins delete choice lists" on public.choice_lists;
create policy "Admins read choice lists"
  on public.choice_lists for select to authenticated
  using ((select public.is_admin()));

create policy "Admins create choice lists"
  on public.choice_lists for insert to authenticated
  with check ((select public.is_admin()));

create policy "Admins update choice lists"
  on public.choice_lists for update to authenticated
  using ((select public.is_admin()))
  with check ((select public.is_admin()));

create policy "Admins delete choice lists"
  on public.choice_lists for delete to authenticated
  using ((select public.is_admin()));

drop policy if exists "Owners and admins read form submissions" on public.submissions;
drop policy if exists "Users submit to their own forms" on public.submissions;
drop policy if exists "Authenticated users read responses" on public.submissions;
drop policy if exists "Authenticated users submit responses" on public.submissions;
drop policy if exists "Authenticated users update responses" on public.submissions;
drop policy if exists "Admins delete responses" on public.submissions;
create policy "Authenticated users read responses"
  on public.submissions for select to authenticated
  using (
    submitted_by = (select auth.uid())
    or (select public.is_admin())
    or exists (
      select 1
      from public.forms
      where forms.id = submissions.form_id
        and forms.response_access = 'all'
    )
  );

create policy "Authenticated users submit responses"
  on public.submissions for insert to authenticated
  with check (
    submitted_by = (select auth.uid())
    and exists (select 1 from public.forms where forms.id = submissions.form_id)
  );

create policy "Authenticated users update responses"
  on public.submissions for update to authenticated
  using (true)
  with check (true);

create policy "Admins delete responses"
  on public.submissions for delete to authenticated
  using ((select public.is_admin()));

grant select on public.profiles to authenticated;
grant select, update on public.profiles to service_role;
grant select, insert, update, delete on public.forms to authenticated;
grant select, insert, update, delete on public.choice_lists to authenticated;
grant select, insert, delete on public.submissions to authenticated;
revoke update on public.submissions from authenticated;
grant update (data) on public.submissions to authenticated;
grant execute on function public.is_admin() to authenticated;
