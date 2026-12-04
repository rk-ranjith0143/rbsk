create table public.profiles (
  id uuid primary key references auth.users (id) on delete cascade,
  email text not null,
  role text not null default 'user' check (role in ('admin', 'user')),
  created_at timestamptz not null default now()
);

create table public.forms (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  title text not null check (char_length(title) between 1 and 100),
  description text not null default '' check (char_length(description) <= 500),
  fields jsonb not null default '[]'::jsonb,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table public.submissions (
  id uuid primary key default gen_random_uuid(),
  form_id uuid not null references public.forms (id) on delete cascade,
  submitted_by uuid not null default auth.uid() references auth.users (id) on delete cascade,
  data jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now()
);

create index forms_owner_id_idx on public.forms (owner_id);
create index submissions_form_id_idx on public.submissions (form_id);
create index submissions_created_at_idx on public.submissions (created_at desc);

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
alter table public.submissions enable row level security;

create policy "Profiles are visible to self and admins"
  on public.profiles for select to authenticated
  using (id = (select auth.uid()) or (select public.is_admin()));

create policy "Users read their forms and admins read all forms"
  on public.forms for select to authenticated
  using (owner_id = (select auth.uid()) or (select public.is_admin()));

create policy "Users create their own forms"
  on public.forms for insert to authenticated
  with check (owner_id = (select auth.uid()));

create policy "Owners and admins update forms"
  on public.forms for update to authenticated
  using (owner_id = (select auth.uid()) or (select public.is_admin()))
  with check (owner_id = (select auth.uid()) or (select public.is_admin()));

create policy "Owners and admins delete forms"
  on public.forms for delete to authenticated
  using (owner_id = (select auth.uid()) or (select public.is_admin()));

create policy "Owners and admins read form submissions"
  on public.submissions for select to authenticated
  using (
    (select public.is_admin())
    or exists (
      select 1
      from public.forms
      where forms.id = submissions.form_id
        and forms.owner_id = (select auth.uid())
    )
  );

create policy "Users submit to their own forms"
  on public.submissions for insert to authenticated
  with check (
    submitted_by = (select auth.uid())
    and exists (
      select 1
      from public.forms
      where forms.id = submissions.form_id
        and (forms.owner_id = (select auth.uid()) or (select public.is_admin()))
    )
  );

grant select on public.profiles to authenticated;
grant select, insert, update, delete on public.forms to authenticated;
grant select, insert on public.submissions to authenticated;
grant execute on function public.is_admin() to authenticated;
