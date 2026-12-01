import { randomUUID } from 'node:crypto';
import { expect, it } from 'vitest';
import { buildWorld, createWorkspace, FAKE_SHA, FAKE_SIGNATURE, payloadFor } from './db';

it('authorises assignment submissions by redeemed device, document and organisation', async () => {
  const { tx, orgA, orgM, bob, mallory } = await buildWorld();
  try {
    await tx.as(mallory);
    const [externalClass] = await tx.q<{ id: string }>("insert into public.classes (org_id, name) values ($1, '8a') returning id", [orgM]);
    const workspaceId = await createWorkspace(tx, bob, orgA, bob.user);
    const payload = { ...payloadFor(workspaceId, 1), config: { id: workspaceId, panels: [{ type: 'document', id: 'document' }] } };
    const [version] = await tx.q<{ id: string }>(
      "select id from public.publish_workspace($1, $2::jsonb, $3, 'test', $4)",
      [workspaceId, JSON.stringify(payload), FAKE_SHA, FAKE_SIGNATURE],
    );
    const [classroom] = await tx.q<{ id: string }>("insert into public.classes (org_id, name) values ($1, '8b') returning id", [orgA]);
    const code = 'ABCDE23456';
    const insertAssignment = `insert into public.session_codes (org_id, workspace_version_id, class_id, code, label, created_by, expires_at)
      values ($1, $2, $3, $4, 'Recherche', $5, now() + interval '1 hour') returning id`;
    expect(await tx.attempt(insertAssignment, [orgA, version?.id, externalClass?.id, code, bob.user])).toMatchObject({ ok: false });
    const [assignment] = await tx.q<{ id: string }>(insertAssignment, [orgA, version?.id, classroom?.id, code, bob.user]);

    await tx.as('anon');
    const device = randomUUID();
    const anotherDevice = randomUUID();
    const redeem = 'select public.redeem_session_code($1, $2) as result';
    const submit = "select public.submit_document($1, $2, $3, 'Lin', $4)";
    expect(await tx.attempt(submit, [code, device, 'document', 'Entwurf'])).toMatchObject({ ok: false, message: 'submission_forbidden' });
    expect(await tx.q(redeem, [code, device])).toMatchObject([{ result: { submittedPanels: [] } }]);
    await tx.q(redeem, [code, anotherDevice]);
    expect(await tx.attempt(submit, [code, device, 'research', 'Entwurf'])).toMatchObject({ ok: false, message: 'submission_forbidden' });
    expect(await tx.attempt(submit, [code, device, 'document', ' \n\t'])).toMatchObject({ ok: false, message: 'invalid_submission' });
    await tx.q(submit, [code, device, 'document', 'Endfassung']);
    expect(await tx.attempt(submit, [code, device, 'document', 'Überschreiben'])).toMatchObject({ ok: false, message: 'already_submitted' });
    expect(await tx.q(redeem, [code, device])).toMatchObject([{ result: { submittedPanels: ['document'] } }]);
    expect(await tx.q(redeem, [code, anotherDevice])).toMatchObject([{ result: { submittedPanels: [] } }]);
    expect(await tx.attempt('select body from public.submissions')).toMatchObject({ ok: false });

    await tx.as(mallory);
    expect(await tx.q('select body from public.submissions where code_id = $1', [assignment?.id])).toEqual([]);

    await tx.as(bob);
    expect(await tx.q('select body from public.submissions where code_id = $1', [assignment?.id])).toEqual([{ body: 'Endfassung' }]);
    expect(await tx.attempt("update public.submissions set body = 'Geändert' where code_id = $1", [assignment?.id])).toMatchObject({ ok: false });
    await tx.q('select public.revoke_session_code($1)', [assignment?.id]);
    await tx.as('anon');
    expect(await tx.attempt(submit, [code, anotherDevice, 'document', 'Zu spät'])).toMatchObject({ ok: false, message: 'submission_closed' });
  } finally {
    await tx.rollback();
  }
});
