import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { FAKE_SIGNATURE, FAKE_SHA, buildWorld, createWorkspace, payloadFor, publish, type World } from './db';

let w: World;
beforeEach(async () => {
  w = await buildWorld();
});
afterEach(async () => {
  await w.tx.rollback();
});

const denied = /row-level security|permission denied|forbidden|violates/i;

describe('accounts and profiles', () => {
  it('creates a profile with the e-mail for every new auth user', async () => {
    await w.tx.as('superuser');
    const rows = await w.tx.q(`select email, display_name from public.profiles where id = $1`, [w.alice.user]);
    expect(rows).toEqual([{ email: 'alice@example.test', display_name: 'alice' }]);
  });

  it('shows profiles of organisation colleagues but not of strangers', async () => {
    await w.tx.as(w.bob);
    const visible = (await w.tx.q<{ email: string }>('select email from public.profiles order by email')).map((r) => r.email);
    expect(visible).toEqual(['alice@example.test', 'bob@example.test', 'carol@example.test']);
  });

  it('lets users change their display name but not their e-mail or someone else’s profile', async () => {
    await w.tx.as(w.bob);
    expect((await w.tx.attempt(`update public.profiles set display_name = 'Bob B.' where id = $1`, [w.bob.user])).ok).toBe(true);
    expect((await w.tx.attempt(`update public.profiles set email = 'x@x.test' where id = $1`, [w.bob.user])).ok).toBe(false);
    const other = await w.tx.attempt(`update public.profiles set display_name = 'hacked' where id = $1`, [w.alice.user]);
    expect(other.ok && other.rowCount).toBe(0);
  });
});

describe('organisations', () => {
  it('requires authentication and a valid name to create one', async () => {
    await w.tx.as('anon');
    expect((await w.tx.attempt(`select public.create_organization('X')`)).ok).toBe(false);
    await w.tx.as(w.alice);
    const blank = await w.tx.attempt(`select public.create_organization('   ')`);
    expect(!blank.ok && blank.message).toMatch(/invalid_name/);
    const huge = await w.tx.attempt(`select public.create_organization($1)`, ['x'.repeat(121)]);
    expect(huge.ok).toBe(false);
  });

  it('cannot be created directly (no insert privilege), so nobody can pick their own owner row', async () => {
    await w.tx.as(w.mallory);
    expect((await w.tx.attempt(`insert into public.organizations (name) values ('Direkt')`)).ok).toBe(false);
  });

  it('is invisible to outsiders', async () => {
    await w.tx.as(w.mallory);
    const names = (await w.tx.q<{ name: string }>('select name from public.organizations')).map((r) => r.name);
    expect(names).toEqual(['Schule M']);
  });

  it('can be renamed by admins only', async () => {
    await w.tx.as(w.bob);
    const teacher = await w.tx.attempt(`update public.organizations set name = 'Neu' where id = $1`, [w.orgA]);
    expect(teacher.ok && teacher.rowCount).toBe(0);
    await w.tx.as(w.carol);
    const admin = await w.tx.attempt(`update public.organizations set name = 'Neu' where id = $1`, [w.orgA]);
    expect(admin.ok && admin.rowCount).toBe(1);
  });

  it('can be deleted by owners only', async () => {
    await w.tx.as(w.carol);
    const admin = await w.tx.attempt('delete from public.organizations where id = $1', [w.orgA]);
    expect(admin.ok && admin.rowCount).toBe(0);
    await w.tx.as(w.alice);
    const owner = await w.tx.attempt('delete from public.organizations where id = $1', [w.orgA]);
    expect(owner.ok && owner.rowCount).toBe(1);
  });
});

describe('memberships and roles', () => {
  it('stops an outsider from adding themselves to someone else’s organisation', async () => {
    await w.tx.as(w.mallory);
    const result = await w.tx.attempt(`insert into public.memberships (org_id, user_id, role) values ($1, $2, 'owner')`, [w.orgA, w.mallory.user]);
    expect(!result.ok && result.message).toMatch(denied);
  });

  it('stops a teacher from promoting themselves or adding people', async () => {
    await w.tx.as(w.bob);
    const promote = await w.tx.attempt(`update public.memberships set role = 'owner' where org_id = $1 and user_id = $2`, [w.orgA, w.bob.user]);
    expect(promote.ok && promote.rowCount).toBe(0);
    const add = await w.tx.attempt(`insert into public.memberships (org_id, user_id, role) values ($1, $2, 'teacher')`, [w.orgA, w.mallory.user]);
    expect(add.ok).toBe(false);
  });

  it('lets admins manage teachers but not touch owners or create owners', async () => {
    await w.tx.as(w.carol);
    const makeOwner = await w.tx.attempt(`update public.memberships set role = 'owner' where org_id = $1 and user_id = $2`, [w.orgA, w.bob.user]);
    expect(makeOwner.ok ? makeOwner.rowCount : 0).toBe(0);
    const demoteOwner = await w.tx.attempt(`update public.memberships set role = 'teacher' where org_id = $1 and user_id = $2`, [w.orgA, w.alice.user]);
    expect(demoteOwner.ok ? demoteOwner.rowCount : 0).toBe(0);
    const removeOwner = await w.tx.attempt(`delete from public.memberships where org_id = $1 and user_id = $2`, [w.orgA, w.alice.user]);
    expect(removeOwner.ok ? removeOwner.rowCount : 0).toBe(0);
    const removeTeacher = await w.tx.attempt(`delete from public.memberships where org_id = $1 and user_id = $2`, [w.orgA, w.bob.user]);
    expect(removeTeacher.ok && removeTeacher.rowCount).toBe(1);
  });

  it('keeps at least one owner', async () => {
    await w.tx.as(w.alice);
    const leave = await w.tx.attempt(`delete from public.memberships where org_id = $1 and user_id = $2`, [w.orgA, w.alice.user]);
    expect(!leave.ok && leave.message).toMatch(/last_owner/);
    const demote = await w.tx.attempt(`update public.memberships set role = 'admin' where org_id = $1 and user_id = $2`, [w.orgA, w.alice.user]);
    expect(!demote.ok && demote.message).toMatch(/last_owner/);
  });

  it('allows an owner to leave once another owner exists, and anyone to leave voluntarily', async () => {
    await w.tx.as(w.alice);
    await w.tx.q(`update public.memberships set role = 'owner' where org_id = $1 and user_id = $2`, [w.orgA, w.carol.user]);
    expect((await w.tx.attempt(`delete from public.memberships where org_id = $1 and user_id = $2`, [w.orgA, w.alice.user])).ok).toBe(true);
    await w.tx.as(w.bob);
    const leave = await w.tx.attempt(`delete from public.memberships where org_id = $1 and user_id = $2`, [w.orgA, w.bob.user]);
    expect(leave.ok && leave.rowCount).toBe(1);
  });

  it('hides member lists from outsiders', async () => {
    await w.tx.as(w.mallory);
    expect(await w.tx.q('select * from public.memberships where org_id = $1', [w.orgA])).toEqual([]);
  });

  describe('add_member_by_email', () => {
    it('lets admins add existing accounts', async () => {
      await w.tx.as('superuser');
      const dave = await w.tx.createUser('dave@example.test');
      await w.tx.as(w.carol);
      expect((await w.tx.attempt(`select public.add_member_by_email($1, ' Dave@Example.test ', 'teacher')`, [w.orgA])).ok).toBe(true);
      await w.tx.as('superuser');
      expect(await w.tx.q(`select role from public.memberships where org_id = $1 and user_id = $2`, [w.orgA, dave])).toEqual([{ role: 'teacher' }]);
    });

    it('rejects teachers, outsiders, unknown users, duplicates and owner grants by admins', async () => {
      await w.tx.as(w.bob);
      expect((await w.tx.attempt(`select public.add_member_by_email($1, 'mallory@example.test', 'teacher')`, [w.orgA])).ok).toBe(false);
      await w.tx.as(w.mallory);
      expect((await w.tx.attempt(`select public.add_member_by_email($1, 'mallory@example.test', 'owner')`, [w.orgA])).ok).toBe(false);
      await w.tx.as(w.carol);
      const unknown = await w.tx.attempt(`select public.add_member_by_email($1, 'nobody@example.test', 'teacher')`, [w.orgA]);
      expect(!unknown.ok && unknown.message).toMatch(/user_not_found/);
      const duplicate = await w.tx.attempt(`select public.add_member_by_email($1, 'bob@example.test', 'teacher')`, [w.orgA]);
      expect(!duplicate.ok && duplicate.message).toMatch(/already_member/);
      const owner = await w.tx.attempt(`select public.add_member_by_email($1, 'mallory@example.test', 'owner')`, [w.orgA]);
      expect(!owner.ok && owner.message).toMatch(/forbidden/);
    });

    it('is not callable anonymously', async () => {
      await w.tx.as('anon');
      expect((await w.tx.attempt(`select public.add_member_by_email($1, 'bob@example.test', 'teacher')`, [w.orgA])).ok).toBe(false);
    });
  });
});

describe('workspaces', () => {
  it('lets teachers create and edit workspaces in their organisation', async () => {
    const id = await createWorkspace(w.tx, w.bob, w.orgA, w.bob.user, { name: 'Industrialisierung' });
    await w.tx.as(w.alice);
    const rows = await w.tx.q('select name from public.workspaces where id = $1', [id]);
    expect(rows).toEqual([{ name: 'Industrialisierung' }]);
    await w.tx.as(w.bob);
    expect((await w.tx.attempt(`update public.workspaces set draft = '{"name":"Neu"}' where id = $1`, [id])).ok).toBe(true);
  });

  it('derives the display name from the draft and tolerates drafts without a name', async () => {
    const id = await createWorkspace(w.tx, w.bob, w.orgA, w.bob.user, { layout: {} });
    await w.tx.as(w.bob);
    expect(await w.tx.q('select name from public.workspaces where id = $1', [id])).toEqual([{ name: 'Ohne Titel' }]);
  });

  it('blocks outsiders from creating workspaces in a foreign organisation', async () => {
    await w.tx.as(w.mallory);
    const result = await w.tx.attempt(`insert into public.workspaces (org_id, draft, created_by) values ($1, '{}', $2)`, [w.orgA, w.mallory.user]);
    expect(!result.ok && result.message).toMatch(denied);
  });

  it('blocks spoofing created_by', async () => {
    await w.tx.as(w.bob);
    const result = await w.tx.attempt(`insert into public.workspaces (org_id, draft, created_by) values ($1, '{}', $2)`, [w.orgA, w.alice.user]);
    expect(result.ok).toBe(false);
  });

  it('hides workspaces from outsiders and blocks their updates and deletes', async () => {
    const id = await createWorkspace(w.tx, w.alice, w.orgA, w.alice.user);
    await w.tx.as(w.mallory);
    expect(await w.tx.q('select id from public.workspaces where id = $1', [id])).toEqual([]);
    const update = await w.tx.attempt(`update public.workspaces set draft = '{"name":"pwn"}' where id = $1`, [id]);
    expect(update.ok && update.rowCount).toBe(0);
    const del = await w.tx.attempt('delete from public.workspaces where id = $1', [id]);
    expect(del.ok && del.rowCount).toBe(0);
  });

  it('cannot be moved to another organisation', async () => {
    const id = await createWorkspace(w.tx, w.alice, w.orgA, w.alice.user);
    await w.tx.as('superuser');
    await w.tx.q(`insert into public.memberships (org_id, user_id, role) values ($1, $2, 'teacher')`, [w.orgM, w.alice.user]);
    await w.tx.as(w.alice);
    const moved = await w.tx.attempt('update public.workspaces set org_id = $1 where id = $2', [w.orgM, id]);
    expect(moved.ok).toBe(false); // no column privilege on org_id
  });

  it('rejects drafts that are not objects', async () => {
    await w.tx.as(w.bob);
    expect((await w.tx.attempt(`insert into public.workspaces (org_id, draft, created_by) values ($1, '[]', $2)`, [w.orgA, w.bob.user])).ok).toBe(false);
    expect((await w.tx.attempt(`insert into public.workspaces (org_id, draft, created_by) values ($1, '"x"', $2)`, [w.orgA, w.bob.user])).ok).toBe(false);
  });

  it('lets a user who belongs to two organisations only act within each role', async () => {
    await w.tx.as('superuser');
    await w.tx.q(`insert into public.memberships (org_id, user_id, role) values ($1, $2, 'teacher')`, [w.orgM, w.bob.user]);
    const id = await createWorkspace(w.tx, w.bob, w.orgM, w.bob.user);
    await w.tx.as(w.bob);
    expect((await w.tx.q('select id from public.workspaces')).map((r) => r.id)).toContain(id);
    const rename = await w.tx.attempt(`update public.organizations set name = 'x' where id = $1`, [w.orgM]);
    expect(rename.ok && rename.rowCount).toBe(0);
  });
});

describe('publishing', () => {
  it('creates sequential immutable versions', async () => {
    const ws = await createWorkspace(w.tx, w.bob, w.orgA, w.bob.user);
    expect((await publish(w.tx, w.bob, ws, 1)).ok).toBe(true);
    expect((await publish(w.tx, w.bob, ws, 2)).ok).toBe(true);
    await w.tx.as(w.bob);
    expect((await w.tx.q('select version from public.workspace_versions order by version')).map((r) => r.version)).toEqual([1, 2]);
  });

  it('rejects wrong version numbers (replay, skipping, concurrent publish)', async () => {
    const ws = await createWorkspace(w.tx, w.bob, w.orgA, w.bob.user);
    await publish(w.tx, w.bob, ws, 1);
    for (const version of [1, 3, 0]) {
      const result = await publish(w.tx, w.bob, ws, version);
      expect(!result.ok && result.message).toMatch(/version_conflict/);
    }
  });

  it('rejects payloads that do not belong to the workspace', async () => {
    const ws = await createWorkspace(w.tx, w.bob, w.orgA, w.bob.user);
    const other = await createWorkspace(w.tx, w.bob, w.orgA, w.bob.user);
    await w.tx.as(w.bob);
    const wrongWorkspace = await w.tx.attempt('select * from public.publish_workspace($1, $2::jsonb, $3, $4, $5)', [ws, JSON.stringify(payloadFor(other, 1)), FAKE_SHA, 'k', FAKE_SIGNATURE]);
    expect(!wrongWorkspace.ok && wrongWorkspace.message).toMatch(/payload_mismatch/);
    const wrongConfig = await w.tx.attempt('select * from public.publish_workspace($1, $2::jsonb, $3, $4, $5)', [
      ws,
      JSON.stringify({ ...payloadFor(ws, 1), config: { id: other } }),
      FAKE_SHA,
      'k',
      FAKE_SIGNATURE,
    ]);
    expect(!wrongConfig.ok && wrongConfig.message).toMatch(/payload_mismatch/);
  });

  it('forbids publishing for outsiders and anonymous callers', async () => {
    const ws = await createWorkspace(w.tx, w.bob, w.orgA, w.bob.user);
    const outsider = await publish(w.tx, w.mallory, ws, 1);
    expect(!outsider.ok && outsider.message).toMatch(/forbidden/);
    const anon = await publish(w.tx, 'anon', ws, 1);
    expect(anon.ok).toBe(false);
  });

  it('does not publish templates', async () => {
    await w.tx.as(w.bob);
    const [row] = await w.tx.q<{ id: string }>(`insert into public.workspaces (org_id, kind, draft, created_by) values ($1, 'template', '{"name":"T"}', $2) returning id`, [w.orgA, w.bob.user]);
    const result = await publish(w.tx, w.bob, (row as { id: string }).id, 1);
    expect(!result.ok && result.message).toMatch(/templates_cannot_be_published/);
  });

  it('cannot be bypassed by inserting versions directly', async () => {
    const ws = await createWorkspace(w.tx, w.alice, w.orgA, w.alice.user);
    await w.tx.as(w.alice);
    const result = await w.tx.attempt(
      `insert into public.workspace_versions (workspace_id, org_id, version, payload, payload_sha256, key_id, signature) values ($1, $2, 1, '{}', $3, 'k', $4)`,
      [ws, w.orgA, FAKE_SHA, FAKE_SIGNATURE],
    );
    expect(!result.ok && result.message).toMatch(denied);
  });

  it('makes versions immutable, even for privileged roles', async () => {
    const ws = await createWorkspace(w.tx, w.bob, w.orgA, w.bob.user);
    await publish(w.tx, w.bob, ws, 1);
    for (const actor of [w.bob, 'superuser' as const]) {
      await w.tx.as(actor);
      const result = await w.tx.attempt(`update public.workspace_versions set payload = '{"x":1}'`);
      expect(result.ok).toBe(false);
    }
  });

  it('hides versions from outsiders', async () => {
    const ws = await createWorkspace(w.tx, w.bob, w.orgA, w.bob.user);
    await publish(w.tx, w.bob, ws, 1);
    await w.tx.as(w.mallory);
    expect(await w.tx.q('select id from public.workspace_versions')).toEqual([]);
  });
});

describe('session codes', () => {
  const CODE = 'ABCDEFGHJK';
  let ws: string;
  let versionId: string;

  beforeEach(async () => {
    ws = await createWorkspace(w.tx, w.bob, w.orgA, w.bob.user);
    await publish(w.tx, w.bob, ws, 1);
    await w.tx.as('superuser');
    const [v] = await w.tx.q<{ id: string }>('select id from public.workspace_versions where workspace_id = $1', [ws]);
    versionId = (v as { id: string }).id;
  });

  const insertCode = async (actor: Parameters<typeof w.tx.as>[0], by: string, org: string, version: string, code = CODE, preRevoked = false) => {
    await w.tx.as(actor);
    // revoked_at has no INSERT privilege, so it must only be named when a test wants to provoke the denial.
    const columns = preRevoked ? ', revoked_at' : '';
    const values = preRevoked ? ', now()' : '';
    return w.tx.attempt(
      `insert into public.session_codes (org_id, workspace_version_id, code, created_by, expires_at${columns})
       values ($1, $2, $3, $4, now() + interval '1 day'${values}) returning id`,
      [org, version, code, by],
    );
  };

  it('lets teachers create codes for their own versions', async () => {
    expect((await insertCode(w.bob, w.bob.user, w.orgA, versionId)).ok).toBe(true);
  });

  it('blocks codes for another organisation’s version, or on behalf of another organisation', async () => {
    const foreign = await insertCode(w.mallory, w.mallory.user, w.orgM, versionId); // version belongs to org A
    expect(foreign.ok).toBe(false);
    const forged = await insertCode(w.mallory, w.mallory.user, w.orgA, versionId);
    expect(forged.ok).toBe(false);
  });

  it('blocks spoofed authors, pre-revoked codes and malformed codes', async () => {
    expect((await insertCode(w.bob, w.alice.user, w.orgA, versionId)).ok).toBe(false);
    expect((await insertCode(w.bob, w.bob.user, w.orgA, versionId, CODE, true)).ok).toBe(false);
    for (const bad of ['abc', 'ABCDEFGHJ0', 'ABCDEFGHIO', 'ABCDEFGHJKL', 'abcdefghjk']) {
      expect((await insertCode(w.bob, w.bob.user, w.orgA, versionId, bad)).ok, bad).toBe(false);
    }
  });

  it('rejects duplicate codes', async () => {
    await insertCode(w.bob, w.bob.user, w.orgA, versionId);
    expect((await insertCode(w.bob, w.bob.user, w.orgA, versionId)).ok).toBe(false);
  });

  it('revokes via RPC only; direct updates are not allowed', async () => {
    await insertCode(w.bob, w.bob.user, w.orgA, versionId);
    await w.tx.as(w.bob);
    const [row] = await w.tx.q<{ id: string }>('select id from public.session_codes');
    const id = (row as { id: string }).id;
    expect((await w.tx.attempt(`update public.session_codes set expires_at = now() + interval '1 year' where id = $1`, [id])).ok).toBe(false);
    await w.tx.as(w.mallory);
    const foreign = await w.tx.attempt('select public.revoke_session_code($1)', [id]);
    expect(!foreign.ok && foreign.message).toMatch(/forbidden/);
    await w.tx.as(w.bob);
    expect((await w.tx.attempt('select public.revoke_session_code($1)', [id])).ok).toBe(true);
    expect((await w.tx.q('select revoked_at from public.session_codes where id = $1', [id]))[0]?.revoked_at).not.toBeNull();
  });

  describe('redemption', () => {
    const client = '11111111-1111-4111-8111-111111111111';
    const redeem = async (code: string, clientId = client, actor: Parameters<typeof w.tx.as>[0] = 'anon') => {
      await w.tx.as(actor);
      return w.tx.attempt('select public.redeem_session_code($1, $2) as result', [code, clientId]);
    };

    beforeEach(async () => {
      await insertCode(w.bob, w.bob.user, w.orgA, versionId);
    });

    it('works without an account and returns only the signed bundle', async () => {
      const result = await redeem(CODE);
      expect(result.ok).toBe(true);
      const body = (result.ok ? result.rows[0]?.result : null) as { codeId: string; bundle: { payload: { version: number }; signature: string; keyId: string } };
      expect(body.bundle.payload.version).toBe(1);
      expect(body.bundle.signature).toBe(FAKE_SIGNATURE);
      expect(body.bundle.keyId).toBe('key-1');
      // No internal ids that identify the organisation or its people.
      const serialized = JSON.stringify(body);
      for (const secret of [w.orgA, w.bob.user, w.alice.user]) expect(serialized).not.toContain(secret);
    });

    it('accepts lower case, spaces and dashes', async () => {
      expect((await redeem('abcde-fghjk')).ok).toBe(true);
      expect((await redeem(' ABCDE FGHJK ')).ok).toBe(true);
    });

    it('treats unknown and malformed codes the same', async () => {
      for (const code of ['ZZZZZZZZZZ', '', 'short', "'; drop table session_codes;--", 'ABCDEFGHJK1']) {
        const result = await redeem(code);
        expect(!result.ok && result.message, code).toMatch(/code_not_found/);
      }
    });

    it('rejects a missing client id', async () => {
      await w.tx.as('anon');
      const result = await w.tx.attempt('select public.redeem_session_code($1, null)', [CODE]);
      expect(!result.ok && result.message).toMatch(/invalid_client/);
    });

    it('rejects expired and revoked codes', async () => {
      await w.tx.as('superuser');
      await w.tx.q(`update public.session_codes set expires_at = now() - interval '1 second'`);
      const expired = await redeem(CODE);
      expect(!expired.ok && expired.message).toMatch(/code_expired/);
      await w.tx.as('superuser');
      await w.tx.q(`update public.session_codes set expires_at = now() + interval '1 day', revoked_at = now()`);
      const revoked = await redeem(CODE);
      expect(!revoked.ok && revoked.message).toMatch(/code_revoked/);
    });

    it('counts distinct devices against max_clients and lets known devices return', async () => {
      await w.tx.as('superuser');
      await w.tx.q('update public.session_codes set max_clients = 2');
      const a = '00000000-0000-4000-8000-00000000000a';
      const b = '00000000-0000-4000-8000-00000000000b';
      const c = '00000000-0000-4000-8000-00000000000c';
      expect((await redeem(CODE, a)).ok).toBe(true);
      expect((await redeem(CODE, a)).ok).toBe(true); // same device again
      expect((await redeem(CODE, b)).ok).toBe(true);
      const third = await redeem(CODE, c);
      expect(!third.ok && third.message).toMatch(/client_limit_reached/);
      expect((await redeem(CODE, a)).ok).toBe(true); // known devices still work
      await w.tx.as('superuser');
      expect(await w.tx.q('select count(*)::int as n from public.session_code_clients c join public.session_codes s on s.id = c.code_id where s.code = $1', [CODE])).toEqual([{ n: 2 }]); // the rejected device left no trace
    });

    it('exposes no tables to anonymous users', async () => {
      await w.tx.as('anon');
      for (const table of ['session_codes', 'workspace_versions', 'workspaces', 'organizations', 'memberships', 'profiles', 'session_code_clients']) {
        const result = await w.tx.attempt(`select * from public.${table}`);
        expect(!result.ok && result.message, table).toMatch(/permission denied/);
      }
    });

    it('shows teachers how many devices joined, and nobody else', async () => {
      await redeem(CODE);
      await w.tx.as(w.bob);
      expect(await w.tx.q('select client_id from public.session_code_clients')).toHaveLength(1);
      await w.tx.as(w.mallory);
      expect(await w.tx.q('select client_id from public.session_code_clients')).toHaveLength(0);
    });
  });
});

describe('function privileges', () => {
  it('only exposes redeem_session_code to anonymous callers', async () => {
    await w.tx.as('anon');
    for (const call of [
      `select public.create_organization('x')`,
      `select public.revoke_session_code(gen_random_uuid())`,
      `select public.has_org_role(gen_random_uuid(), 'teacher')`,
    ]) {
      const result = await w.tx.attempt(call);
      expect(!result.ok && result.message, call).toMatch(/permission denied/);
    }
  });
});
