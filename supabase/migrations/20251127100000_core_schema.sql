-- FocusLock Phase 2: core schema, row level security.
--
-- Security model
--   * Teachers/admins authenticate with Supabase Auth; every table is protected by RLS keyed on
--     organisation membership. The web app never uses the service-role key.
--   * Published workspace versions are immutable, signed bundles. Trust in a bundle rests on the
--     Ed25519 signature checked by the client, not on this database.
--   * Students have no accounts; they redeem session codes through `redeem_session_code`.

create type public.org_role as enum ('owner', 'admin', 'teacher');

-- ---------------------------------------------------------------------------------------------
-- Tables
-- ---------------------------------------------------------------------------------------------

create table public.profiles (
  id uuid primary key references auth.users (id) on delete cascade,
  email text not null default '' check (char_length(email) <= 320),
  display_name text not null default '' check (char_length(display_name) <= 120),
  created_at timestamptz not null default now()
);

create table public.organizations (
  id uuid primary key default gen_random_uuid(),
  name text not null check (char_length(btrim(name)) between 1 and 120),
  created_by uuid references auth.users (id) on delete set null,
  created_at timestamptz not null default now()
);

create table public.memberships (
  org_id uuid not null references public.organizations (id) on delete cascade,
  user_id uuid not null references auth.users (id) on delete cascade,
  role public.org_role not null,
  created_at timestamptz not null default now(),
  primary key (org_id, user_id)
);
create index memberships_user_id_idx on public.memberships (user_id);

create table public.workspaces (
  id uuid primary key default gen_random_uuid(),
  org_id uuid not null references public.organizations (id) on delete cascade,
  kind text not null default 'workspace' check (kind in ('workspace', 'template')),
  -- The builder's working copy. May be incomplete/invalid; only publishing validates and signs it.
  draft jsonb not null check (jsonb_typeof(draft) = 'object' and pg_column_size(draft) < 1000000),
  name text generated always as (coalesce(nullif(btrim(draft ->> 'name'), ''), 'Ohne Titel')) stored,
  created_by uuid references auth.users (id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index workspaces_org_idx on public.workspaces (org_id, kind, updated_at desc);

create table public.workspace_versions (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references public.workspaces (id) on delete cascade,
  org_id uuid not null references public.organizations (id) on delete cascade,
  version integer not null check (version >= 1),
  -- Exactly the payload that was signed (see packages/policy-bundle).
  payload jsonb not null check (jsonb_typeof(payload) = 'object'),
  payload_sha256 text not null check (payload_sha256 ~ '^[0-9a-f]{64}$'),
  key_id text not null check (char_length(key_id) between 1 and 64),
  signature text not null check (char_length(signature) between 40 and 200),
  published_by uuid references auth.users (id) on delete set null,
  published_at timestamptz not null default now(),
  unique (workspace_id, version)
);
create index workspace_versions_org_idx on public.workspace_versions (org_id, published_at desc);

create table public.session_codes (
  id uuid primary key default gen_random_uuid(),
  org_id uuid not null references public.organizations (id) on delete cascade,
  workspace_version_id uuid not null references public.workspace_versions (id) on delete cascade,
  -- 10 characters from a 32-symbol alphabet without I, O, 0, 1 (about 50 bits).
  code text not null unique check (code ~ '^[A-HJ-NP-Z2-9]{10}$'),
  label text check (char_length(label) <= 120),
  created_by uuid references auth.users (id) on delete set null,
  created_at timestamptz not null default now(),
  expires_at timestamptz not null,
  revoked_at timestamptz,
  -- Maximum number of distinct client devices; null = unlimited.
  max_clients integer check (max_clients is null or max_clients between 1 and 10000)
);
create index session_codes_org_idx on public.session_codes (org_id, created_at desc);

-- Pseudonymous device ids only (random uuid generated per client install). No personal data.
create table public.session_code_clients (
  code_id uuid not null references public.session_codes (id) on delete cascade,
  client_id uuid not null,
  first_seen_at timestamptz not null default now(),
  primary key (code_id, client_id)
);

-- ---------------------------------------------------------------------------------------------
-- Helpers
-- ---------------------------------------------------------------------------------------------

create function public.org_role_rank(p_role public.org_role)
returns integer
language sql
immutable
set search_path = ''
as $$
  select case p_role when 'owner' then 3 when 'admin' then 2 when 'teacher' then 1 end
$$;

-- SECURITY DEFINER so that policies on `memberships` itself can use it without recursion.
create function public.has_org_role(p_org uuid, p_min public.org_role)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1
    from public.memberships m
    where m.org_id = p_org
      and m.user_id = (select auth.uid())
      and public.org_role_rank(m.role) >= public.org_role_rank(p_min)
  )
$$;

create function public.touch_updated_at()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  new.updated_at := now();
  return new;
end
$$;

create function public.forbid_update()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  raise exception '% rows are immutable', tg_table_name using errcode = 'P0001';
end
$$;

create function public.forbid_org_change()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if new.org_id is distinct from old.org_id then
    raise exception 'org_id cannot be changed' using errcode = 'P0001';
  end if;
  return new;
end
$$;

-- Every organisation keeps at least one owner (unless the organisation itself is being deleted).
create function public.keep_last_owner()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if old.role = 'owner'
     and (tg_op = 'DELETE' or new.role <> 'owner')
     and exists (select 1 from public.organizations o where o.id = old.org_id)
     and not exists (
       select 1 from public.memberships m
       where m.org_id = old.org_id and m.role = 'owner' and m.user_id <> old.user_id
     )
  then
    raise exception 'last_owner' using errcode = 'P0001';
  end if;
  return coalesce(new, old);
end
$$;

create function public.handle_new_user()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  insert into public.profiles (id, email, display_name)
  values (
    new.id,
    coalesce(new.email, ''),
    left(coalesce(nullif(btrim(new.raw_user_meta_data ->> 'display_name'), ''), split_part(coalesce(new.email, ''), '@', 1)), 120)
  );
  return new;
end
$$;

create trigger on_auth_user_created
  after insert on auth.users
  for each row execute function public.handle_new_user();

create trigger workspaces_touch before update on public.workspaces
  for each row execute function public.touch_updated_at();
create trigger workspaces_no_org_change before update on public.workspaces
  for each row execute function public.forbid_org_change();
create trigger workspace_versions_immutable before update on public.workspace_versions
  for each row execute function public.forbid_update();
create trigger memberships_keep_last_owner before update or delete on public.memberships
  for each row execute function public.keep_last_owner();

-- ---------------------------------------------------------------------------------------------
-- Row level security
-- ---------------------------------------------------------------------------------------------

alter table public.profiles enable row level security;
alter table public.organizations enable row level security;
alter table public.memberships enable row level security;
alter table public.workspaces enable row level security;
alter table public.workspace_versions enable row level security;
alter table public.session_codes enable row level security;
alter table public.session_code_clients enable row level security;

-- profiles: own profile and the profiles of people in a shared organisation.
create policy profiles_select on public.profiles for select to authenticated
  using (
    id = (select auth.uid())
    or exists (
      select 1
      from public.memberships mine
      join public.memberships theirs on theirs.org_id = mine.org_id
      where mine.user_id = (select auth.uid()) and theirs.user_id = profiles.id
    )
  );
create policy profiles_update on public.profiles for update to authenticated
  using (id = (select auth.uid())) with check (id = (select auth.uid()));

-- organizations: created through create_organization(); deletion is reserved to owners.
create policy organizations_select on public.organizations for select to authenticated
  using (public.has_org_role(id, 'teacher'));
create policy organizations_update on public.organizations for update to authenticated
  using (public.has_org_role(id, 'admin')) with check (public.has_org_role(id, 'admin'));
create policy organizations_delete on public.organizations for delete to authenticated
  using (public.has_org_role(id, 'owner'));

-- memberships: admins manage members; only owners may grant or touch the owner role.
create policy memberships_select on public.memberships for select to authenticated
  using (public.has_org_role(org_id, 'teacher'));
create policy memberships_insert on public.memberships for insert to authenticated
  with check (
    public.has_org_role(org_id, 'admin')
    and (role <> 'owner' or public.has_org_role(org_id, 'owner'))
  );
create policy memberships_update on public.memberships for update to authenticated
  using (public.has_org_role(org_id, 'admin') and (role <> 'owner' or public.has_org_role(org_id, 'owner')))
  with check (public.has_org_role(org_id, 'admin') and (role <> 'owner' or public.has_org_role(org_id, 'owner')));
create policy memberships_delete on public.memberships for delete to authenticated
  using (
    user_id = (select auth.uid())
    or (public.has_org_role(org_id, 'admin') and (role <> 'owner' or public.has_org_role(org_id, 'owner')))
  );

-- workspaces: teachers and above.
create policy workspaces_select on public.workspaces for select to authenticated
  using (public.has_org_role(org_id, 'teacher'));
create policy workspaces_insert on public.workspaces for insert to authenticated
  with check (public.has_org_role(org_id, 'teacher') and created_by = (select auth.uid()));
create policy workspaces_update on public.workspaces for update to authenticated
  using (public.has_org_role(org_id, 'teacher')) with check (public.has_org_role(org_id, 'teacher'));
create policy workspaces_delete on public.workspaces for delete to authenticated
  using (public.has_org_role(org_id, 'teacher'));

-- workspace_versions: read-only for members; rows are created by publish_workspace().
create policy workspace_versions_select on public.workspace_versions for select to authenticated
  using (public.has_org_role(org_id, 'teacher'));

-- session_codes: members create and delete; revocation goes through revoke_session_code().
create policy session_codes_select on public.session_codes for select to authenticated
  using (public.has_org_role(org_id, 'teacher'));
create policy session_codes_insert on public.session_codes for insert to authenticated
  with check (
    public.has_org_role(org_id, 'teacher')
    and created_by = (select auth.uid())
    and revoked_at is null
    and exists (
      select 1 from public.workspace_versions v
      where v.id = workspace_version_id and v.org_id = session_codes.org_id
    )
  );
create policy session_codes_delete on public.session_codes for delete to authenticated
  using (public.has_org_role(org_id, 'teacher'));

create policy session_code_clients_select on public.session_code_clients for select to authenticated
  using (exists (
    select 1 from public.session_codes c
    where c.id = code_id and public.has_org_role(c.org_id, 'teacher')
  ));

-- ---------------------------------------------------------------------------------------------
-- Privileges: explicit grants, nothing for anonymous users on tables.
-- ---------------------------------------------------------------------------------------------

revoke all on all tables in schema public from anon, authenticated;
grant select, update (display_name) on public.profiles to authenticated;
grant select, update (name), delete on public.organizations to authenticated;
grant select, insert (org_id, user_id, role), update (role), delete on public.memberships to authenticated;
grant select, insert (org_id, kind, draft, created_by), update (draft, kind), delete on public.workspaces to authenticated;
grant select on public.workspace_versions to authenticated;
grant select, insert (org_id, workspace_version_id, code, label, created_by, expires_at, max_clients), delete on public.session_codes to authenticated;
grant select on public.session_code_clients to authenticated;

revoke all on function public.org_role_rank(public.org_role) from public;
revoke all on function public.has_org_role(uuid, public.org_role) from public;
grant execute on function public.org_role_rank(public.org_role) to authenticated;
grant execute on function public.has_org_role(uuid, public.org_role) to authenticated;
