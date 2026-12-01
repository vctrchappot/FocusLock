-- FocusLock Phase 2: RPC functions. All are SECURITY DEFINER with an empty search_path and
-- perform their own authorisation checks; none of them returns more than its caller may see.

-- ---------------------------------------------------------------------------------------------
-- Organisations and members
-- ---------------------------------------------------------------------------------------------

create function public.create_organization(p_name text)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_user uuid := (select auth.uid());
  v_org uuid;
begin
  if v_user is null then
    raise exception 'not_authenticated' using errcode = 'P0001';
  end if;
  if char_length(btrim(coalesce(p_name, ''))) not between 1 and 120 then
    raise exception 'invalid_name' using errcode = 'P0001';
  end if;
  insert into public.organizations (name, created_by) values (btrim(p_name), v_user) returning id into v_org;
  insert into public.memberships (org_id, user_id, role) values (v_org, v_user, 'owner');
  return v_org;
end
$$;

-- Adds an existing account to an organisation. (E-mail invitations need SMTP and follow later.)
create function public.add_member_by_email(p_org uuid, p_email text, p_role public.org_role)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_target uuid;
begin
  if not public.has_org_role(p_org, 'admin') or (p_role = 'owner' and not public.has_org_role(p_org, 'owner')) then
    raise exception 'forbidden' using errcode = 'P0001';
  end if;
  select u.id into v_target from auth.users u where lower(u.email) = lower(btrim(p_email));
  if v_target is null then
    raise exception 'user_not_found' using errcode = 'P0001';
  end if;
  if exists (select 1 from public.memberships where org_id = p_org and user_id = v_target) then
    raise exception 'already_member' using errcode = 'P0001';
  end if;
  insert into public.memberships (org_id, user_id, role) values (p_org, v_target, p_role);
end
$$;

-- ---------------------------------------------------------------------------------------------
-- Publishing
-- ---------------------------------------------------------------------------------------------

-- The caller (the web server) validates the draft, builds the payload and signs it with the
-- private key that only the server holds. This function stores the result as the next immutable
-- version. A forged signature would simply be rejected by clients; the database cannot sign.
create function public.publish_workspace(
  p_workspace_id uuid,
  p_payload jsonb,
  p_payload_sha256 text,
  p_key_id text,
  p_signature text
)
returns public.workspace_versions
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_ws public.workspaces;
  v_next integer;
  v_row public.workspace_versions;
begin
  select * into v_ws from public.workspaces where id = p_workspace_id for update;
  if not found or not public.has_org_role(v_ws.org_id, 'teacher') then
    raise exception 'forbidden' using errcode = 'P0001';
  end if;
  if v_ws.kind <> 'workspace' then
    raise exception 'templates_cannot_be_published' using errcode = 'P0001';
  end if;

  select coalesce(max(version), 0) + 1 into v_next from public.workspace_versions where workspace_id = p_workspace_id;
  if (p_payload ->> 'version')::integer is distinct from v_next then
    raise exception 'version_conflict' using errcode = 'P0001';
  end if;
  if p_payload ->> 'workspaceId' is distinct from p_workspace_id::text
     or p_payload -> 'config' ->> 'id' is distinct from p_workspace_id::text then
    raise exception 'payload_mismatch' using errcode = 'P0001';
  end if;

  insert into public.workspace_versions (workspace_id, org_id, version, payload, payload_sha256, key_id, signature, published_by)
  values (p_workspace_id, v_ws.org_id, v_next, p_payload, p_payload_sha256, p_key_id, p_signature, (select auth.uid()))
  returning * into v_row;
  return v_row;
end
$$;

create function public.revoke_session_code(p_code_id uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_org uuid;
begin
  select org_id into v_org from public.session_codes where id = p_code_id;
  if v_org is null or not public.has_org_role(v_org, 'teacher') then
    raise exception 'forbidden' using errcode = 'P0001';
  end if;
  update public.session_codes set revoked_at = now() where id = p_code_id and revoked_at is null;
end
$$;

-- ---------------------------------------------------------------------------------------------
-- Redemption (callable without an account)
-- ---------------------------------------------------------------------------------------------

-- Returns the signed bundle of the code's workspace version. Distinct devices are counted
-- against `max_clients`; the same device redeeming again does not use up another seat.
create function public.redeem_session_code(p_code text, p_client_id uuid)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_norm text := upper(regexp_replace(coalesce(p_code, ''), '[^A-Za-z0-9]', '', 'g'));
  v_code public.session_codes;
  v_version public.workspace_versions;
  v_new integer;
begin
  if p_client_id is null then
    raise exception 'invalid_client' using errcode = 'P0001';
  end if;
  if v_norm !~ '^[A-HJ-NP-Z2-9]{10}$' then
    raise exception 'code_not_found' using errcode = 'P0001';
  end if;

  -- Row lock serialises concurrent redemptions of one code so the seat count stays exact.
  select * into v_code from public.session_codes where code = v_norm for update;
  if not found then
    raise exception 'code_not_found' using errcode = 'P0001';
  end if;
  if v_code.revoked_at is not null then
    raise exception 'code_revoked' using errcode = 'P0001';
  end if;
  if v_code.expires_at <= now() then
    raise exception 'code_expired' using errcode = 'P0001';
  end if;

  insert into public.session_code_clients (code_id, client_id) values (v_code.id, p_client_id)
  on conflict do nothing;
  get diagnostics v_new = row_count;
  if v_new = 1 and v_code.max_clients is not null
     and (select count(*) from public.session_code_clients where code_id = v_code.id) > v_code.max_clients then
    raise exception 'client_limit_reached' using errcode = 'P0001';
  end if;

  select * into v_version from public.workspace_versions where id = v_code.workspace_version_id;
  return jsonb_build_object(
    'codeId', v_code.id,
    'expiresAt', v_code.expires_at,
    'bundle', jsonb_build_object('payload', v_version.payload, 'signature', v_version.signature, 'keyId', v_version.key_id)
  );
end
$$;

-- ---------------------------------------------------------------------------------------------
-- Execution privileges
-- ---------------------------------------------------------------------------------------------

-- Supabase's default privileges grant EXECUTE on new functions directly to anon, authenticated and
-- service_role, so `revoke ... from public` alone does not close anything. Start from nothing for every
-- function in the schema and grant back only what is intended. The web app never uses service_role.
do $$
declare
  fn regprocedure;
begin
  for fn in
    select p.oid::regprocedure from pg_proc p where p.pronamespace = 'public'::regnamespace
  loop
    execute format('revoke all on function %s from public, anon, authenticated, service_role', fn);
  end loop;
end
$$;

grant execute on function public.create_organization(text) to authenticated;
grant execute on function public.add_member_by_email(uuid, text, public.org_role) to authenticated;
grant execute on function public.publish_workspace(uuid, jsonb, text, text, text) to authenticated;
grant execute on function public.revoke_session_code(uuid) to authenticated;
grant execute on function public.redeem_session_code(text, uuid) to anon, authenticated;
-- Used inside row-level-security policies, which are evaluated with the caller's privileges.
grant execute on function public.has_org_role(uuid, public.org_role) to authenticated;
grant execute on function public.org_role_rank(public.org_role) to authenticated;
