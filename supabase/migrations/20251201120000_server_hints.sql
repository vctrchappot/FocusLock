-- Server-side time-synced hint release:
--   * Timed hints for published workspaces are stored on `workspace_versions.hints`, not inside
--     the signed client bundle, so redeeming a session code cannot reveal future hint texts early.
--   * `get_session_hints` computes elapsed time exclusively from PostgreSQL's `clock_timestamp()`
--     and `session_code_clients.first_seen_at`, withholding locked hint titles and texts until due.

alter table public.workspace_versions
  add column hints jsonb not null default '[]'::jsonb
  check (jsonb_typeof(hints) = 'array' and jsonb_array_length(hints) <= 12);

-- Replace the 5-argument publish_workspace with a backwards-compatible 6-argument version.
drop function public.publish_workspace(uuid, jsonb, text, text, text);

create function public.publish_workspace(
  p_workspace_id uuid,
  p_payload jsonb,
  p_payload_sha256 text,
  p_key_id text,
  p_signature text,
  p_hints jsonb default '[]'::jsonb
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
  v_hints jsonb := coalesce(p_hints, '[]'::jsonb);
  v_hint jsonb;
begin
  select * into v_ws from public.workspaces where id = p_workspace_id for update;
  if not found or not public.has_org_role(v_ws.org_id, 'teacher') then
    raise exception 'forbidden' using errcode = 'P0001';
  end if;
  if v_ws.kind <> 'workspace' then
    raise exception 'templates_cannot_be_published' using errcode = 'P0001';
  end if;

  if jsonb_typeof(v_hints) <> 'array' or jsonb_array_length(v_hints) > 12 then
    raise exception 'invalid_hints' using errcode = 'P0001';
  end if;
  for v_hint in select value from jsonb_array_elements(v_hints) loop
    if jsonb_typeof(v_hint) <> 'object'
       or jsonb_typeof(v_hint -> 'afterMinutes') <> 'number'
       or (v_hint ->> 'afterMinutes') !~ '^[0-9]+$'
       or (v_hint ->> 'afterMinutes')::integer not between 0 and 1440
       or jsonb_typeof(v_hint -> 'title') <> 'string'
       or char_length(btrim(v_hint ->> 'title')) not between 1 and 80
       or jsonb_typeof(v_hint -> 'text') <> 'string'
       or char_length(btrim(v_hint ->> 'text')) not between 1 and 2000 then
      raise exception 'invalid_hints' using errcode = 'P0001';
    end if;
  end loop;

  select coalesce(max(version), 0) + 1 into v_next from public.workspace_versions where workspace_id = p_workspace_id;
  if (p_payload ->> 'version')::integer is distinct from v_next then
    raise exception 'version_conflict' using errcode = 'P0001';
  end if;
  if p_payload ->> 'workspaceId' is distinct from p_workspace_id::text
     or p_payload -> 'config' ->> 'id' is distinct from p_workspace_id::text then
    raise exception 'payload_mismatch' using errcode = 'P0001';
  end if;

  insert into public.workspace_versions (workspace_id, org_id, version, payload, payload_sha256, key_id, signature, published_by, hints)
  values (p_workspace_id, v_ws.org_id, v_next, p_payload, p_payload_sha256, p_key_id, p_signature, (select auth.uid()), v_hints)
  returning * into v_row;
  return v_row;
end
$$;

create or replace function public.redeem_session_code(p_code text, p_client_id uuid)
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
  v_has_hints boolean;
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
  v_has_hints := jsonb_array_length(v_version.hints) > 0
    or (jsonb_typeof(v_version.payload -> 'config' -> 'hints') = 'array'
        and jsonb_array_length(v_version.payload -> 'config' -> 'hints') > 0);

  return jsonb_build_object(
    'codeId', v_code.id,
    'expiresAt', v_code.expires_at,
    'hasHints', v_has_hints,
    'bundle', jsonb_build_object('payload', v_version.payload, 'signature', v_version.signature, 'keyId', v_version.key_id)
  ) || case when v_code.class_id is not null then jsonb_build_object(
    'submittedPanels', coalesce((
      select jsonb_agg(s.panel_id) from public.submissions s
      where s.code_id = v_code.id and s.client_id = p_client_id
    ), '[]'::jsonb)
  ) else '{}'::jsonb end;
end
$$;

-- Returns only the hints that have unlocked according to server time (`clock_timestamp()`)
-- since this device first redeemed the session code (`session_code_clients.first_seen_at`).
-- Future hints expose only `{ status: 'locked', afterMinutes }`.
create function public.get_session_hints(p_code text, p_client_id uuid)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_norm text := upper(regexp_replace(coalesce(p_code, ''), '[^A-Za-z0-9]', '', 'g'));
  v_code public.session_codes;
  v_client public.session_code_clients;
  v_version public.workspace_versions;
  v_hints jsonb;
  v_elapsed_ms bigint;
  v_remaining_ms bigint;
  v_next_in_ms bigint := null;
  v_items jsonb := '[]'::jsonb;
  v_entry record;
begin
  if p_client_id is null or v_norm !~ '^[A-HJ-NP-Z2-9]{10}$' then
    raise exception 'hints_forbidden' using errcode = 'P0001';
  end if;

  select * into v_code from public.session_codes where code = v_norm;
  if not found then
    raise exception 'hints_forbidden' using errcode = 'P0001';
  end if;

  select * into v_client from public.session_code_clients where code_id = v_code.id and client_id = p_client_id;
  if not found then
    raise exception 'hints_forbidden' using errcode = 'P0001';
  end if;

  if v_code.revoked_at is not null or v_code.expires_at <= clock_timestamp() then
    raise exception 'hints_closed' using errcode = 'P0001';
  end if;

  select * into v_version from public.workspace_versions where id = v_code.workspace_version_id;
  v_hints := case
    when jsonb_array_length(v_version.hints) > 0 then v_version.hints
    when jsonb_typeof(v_version.payload -> 'config' -> 'hints') = 'array' then v_version.payload -> 'config' -> 'hints'
    else '[]'::jsonb
  end;

  v_elapsed_ms := greatest(0, floor(extract(epoch from (clock_timestamp() - v_client.first_seen_at)) * 1000))::bigint;

  for v_entry in
    select
      (elem ->> 'afterMinutes')::integer as after_minutes,
      btrim(elem ->> 'title') as title,
      btrim(elem ->> 'text') as text
    from jsonb_array_elements(v_hints) with ordinality as t(elem, ord)
    order by (elem ->> 'afterMinutes')::integer asc, ord asc
  loop
    v_remaining_ms := (v_entry.after_minutes::bigint * 60000) - v_elapsed_ms;
    if v_remaining_ms <= 0 then
      v_items := v_items || jsonb_build_array(jsonb_build_object(
        'status', 'available',
        'afterMinutes', v_entry.after_minutes,
        'title', v_entry.title,
        'text', v_entry.text
      ));
    else
      v_next_in_ms := case when v_next_in_ms is null then v_remaining_ms else least(v_next_in_ms, v_remaining_ms) end;
      v_items := v_items || jsonb_build_array(jsonb_build_object(
        'status', 'locked',
        'afterMinutes', v_entry.after_minutes
      ));
    end if;
  end loop;

  return jsonb_build_object('items', v_items, 'nextInMs', v_next_in_ms);
end
$$;

revoke all on function public.publish_workspace(uuid, jsonb, text, text, text, jsonb) from public, anon, authenticated, service_role;
grant execute on function public.publish_workspace(uuid, jsonb, text, text, text, jsonb) to authenticated;

revoke all on function public.get_session_hints(text, uuid) from public, anon, authenticated, service_role;
grant execute on function public.get_session_hints(text, uuid) to anon, authenticated;
