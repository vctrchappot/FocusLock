-- An assignment is a session code linked to a class and a published workspace version.
create table public.classes (
  id uuid primary key default gen_random_uuid(),
  org_id uuid not null references public.organizations (id) on delete cascade,
  name text not null check (char_length(btrim(name)) between 1 and 120),
  unique (org_id, id),
  unique (org_id, name)
);

alter table public.session_codes
  add column class_id uuid,
  add constraint session_codes_class_fkey foreign key (org_id, class_id) references public.classes (org_id, id),
  add constraint session_codes_assignment_title check (class_id is null or coalesce(char_length(btrim(label)), 0) > 0);
create index session_codes_class_idx on public.session_codes (org_id, class_id, created_at desc) where class_id is not null;

create table public.submissions (
  id uuid primary key default gen_random_uuid(),
  code_id uuid not null,
  client_id uuid not null,
  panel_id text not null check (panel_id ~ '^[a-z][a-z0-9-]{0,39}$'),
  student_name text not null check (char_length(btrim(student_name)) between 1 and 120),
  body text not null check (octet_length(body) between 1 and 1000000 and body ~ '[^[:space:]]'),
  submitted_at timestamptz not null default now(),
  foreign key (code_id, client_id) references public.session_code_clients (code_id, client_id) on delete cascade,
  unique (code_id, client_id, panel_id)
);
create index submissions_by_assignment on public.submissions (code_id, submitted_at desc, id desc);

alter table public.classes enable row level security;
alter table public.submissions enable row level security;
revoke all on public.classes, public.submissions from public, anon, authenticated;
grant select, insert (org_id, name), update (name) on public.classes to authenticated;
grant select (id, code_id, panel_id, student_name, body, submitted_at) on public.submissions to authenticated;
grant select (class_id), insert (class_id) on public.session_codes to authenticated;

create policy classes_select on public.classes for select to authenticated
  using (public.has_org_role(org_id, 'teacher'));
create policy classes_insert on public.classes for insert to authenticated
  with check (public.has_org_role(org_id, 'teacher'));
create policy classes_update on public.classes for update to authenticated
  using (public.has_org_role(org_id, 'teacher')) with check (public.has_org_role(org_id, 'teacher'));
create policy submissions_select on public.submissions for select to authenticated
  using (exists (
    select 1 from public.session_codes c where c.id = code_id and public.has_org_role(c.org_id, 'teacher')
  ));

alter policy session_codes_insert on public.session_codes with check (
  public.has_org_role(org_id, 'teacher')
  and created_by = (select auth.uid())
  and revoked_at is null
  and exists (
    select 1 from public.workspace_versions v where v.id = workspace_version_id
    and v.org_id = session_codes.org_id
    and (session_codes.class_id is null or v.payload -> 'config' -> 'panels' @> '[{"type":"document"}]'::jsonb)
  )
  and (class_id is null or exists (
    select 1 from public.classes c where c.id = class_id and c.org_id = session_codes.org_id
  ))
);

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
  ) || case when v_code.class_id is not null then jsonb_build_object(
    'submittedPanels', coalesce((
      select jsonb_agg(s.panel_id) from public.submissions s
      where s.code_id = v_code.id and s.client_id = p_client_id
    ), '[]'::jsonb)
  ) else '{}'::jsonb end;
end
$$;

-- The shared code plus the previously redeemed device ID authorise one immutable
-- submission per document. Lock the code to order submissions against expiration/revocation.
create function public.submit_document(
  p_code text, p_client_id uuid, p_panel_id text, p_student_name text, p_body text
)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_code public.session_codes;
begin
  if p_code is null or p_code !~ '^[A-HJ-NP-Z2-9]{10}$'
     or p_client_id is null or p_panel_id is null
     or p_panel_id !~ '^[a-z][a-z0-9-]{0,39}$'
     or p_student_name is null or char_length(btrim(p_student_name)) not between 1 and 120
     or p_student_name !~ '[^[:space:]]'
     or p_body is null or octet_length(p_body) not between 1 and 1000000 or p_body !~ '[^[:space:]]' then
    raise exception 'invalid_submission' using errcode = 'P0001';
  end if;

  select * into v_code from public.session_codes where code = p_code and class_id is not null for update;
  if not found or not exists (
    select 1 from public.session_code_clients where code_id = v_code.id and client_id = p_client_id
  ) then
    raise exception 'submission_forbidden' using errcode = 'P0001';
  end if;

  if exists (
    select 1 from public.submissions s where s.code_id = v_code.id
      and s.client_id = p_client_id and s.panel_id = p_panel_id
  ) then
    raise exception 'already_submitted' using errcode = 'P0001';
  end if;

  if v_code.revoked_at is not null or v_code.expires_at <= clock_timestamp() then
    raise exception 'submission_closed' using errcode = 'P0001';
  end if;

  if not exists (
    select 1 from public.workspace_versions v where v.id = v_code.workspace_version_id
    and v.payload -> 'config' -> 'panels' @> jsonb_build_array(jsonb_build_object('type', 'document', 'id', p_panel_id))
  ) then
    raise exception 'submission_forbidden' using errcode = 'P0001';
  end if;

  insert into public.submissions (code_id, client_id, panel_id, student_name, body)
  values (v_code.id, p_client_id, p_panel_id, btrim(p_student_name), p_body);
end
$$;

revoke all on function public.submit_document(text, uuid, text, text, text) from public, anon, authenticated, service_role;
grant execute on function public.submit_document(text, uuid, text, text, text) to anon, authenticated;
