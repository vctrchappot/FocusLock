import { randomUUID } from 'node:crypto';
import { expect, it } from 'vitest';
import { buildWorld, createWorkspace, FAKE_SHA, FAKE_SIGNATURE, payloadFor } from './db';

it('withholds future hints from redeemed bundles and releases them by server clock', async () => {
  const { tx, orgA, bob } = await buildWorld();
  try {
    const workspaceId = await createWorkspace(tx, bob, orgA, bob.user);
    const payload = { ...payloadFor(workspaceId, 1), config: { id: workspaceId, panels: [{ type: 'document', id: 'document' }] } };
    const hints = [
      { afterMinutes: 0, title: 'Einstieg', text: 'Formuliere eine Leitfrage.' },
      { afterMinutes: 5, title: 'Vertiefung', text: 'Geheimer Hinweis nach fünf Minuten.' },
    ];

    await tx.as(bob);
    expect(
      await tx.attempt(
        "select id from public.publish_workspace($1, $2::jsonb, $3, 'test', $4, $5::jsonb)",
        [workspaceId, JSON.stringify(payload), FAKE_SHA, FAKE_SIGNATURE, JSON.stringify([{ afterMinutes: -1, title: 'x', text: 'y' }])],
      ),
    ).toMatchObject({ ok: false, message: 'invalid_hints' });

    const [version] = await tx.q<{ id: string }>(
      "select id from public.publish_workspace($1, $2::jsonb, $3, 'test', $4, $5::jsonb)",
      [workspaceId, JSON.stringify(payload), FAKE_SHA, FAKE_SIGNATURE, JSON.stringify(hints)],
    );
    const code = 'HNTS234567';
    const [sessionCode] = await tx.q<{ id: string }>(
      `insert into public.session_codes (org_id, workspace_version_id, code, label, created_by, expires_at)
       values ($1, $2, $3, 'Hinweistest', $4, now() + interval '1 hour') returning id`,
      [orgA, version?.id, code, bob.user],
    );

    await tx.as('anon');
    const device = randomUUID();
    const outsider = randomUUID();

    // Unredeemed clients cannot query hints, and anon cannot read workspace_versions directly.
    expect(await tx.attempt('select public.get_session_hints($1, $2)', [code, device])).toMatchObject({
      ok: false,
      message: 'hints_forbidden',
    });
    expect(await tx.attempt('select hints from public.workspace_versions')).toMatchObject({ ok: false });

    // Redeeming reports hasHints=true without leaking any hint text inside the signed bundle.
    const [redeemed] = await tx.q<{ result: Record<string, unknown> }>('select public.redeem_session_code($1, $2) as result', [code, device]);
    expect(redeemed?.result).toMatchObject({ hasHints: true });
    expect(JSON.stringify(redeemed?.result)).not.toContain('Geheimer Hinweis');
    expect(JSON.stringify(redeemed?.result)).not.toContain('Formuliere eine Leitfrage');

    // Immediately after joining: minute-0 hint is available, minute-5 hint is locked without title/text.
    const [initial] = await tx.q<{ result: { items: unknown[]; nextInMs: number | null } }>(
      'select public.get_session_hints($1, $2) as result',
      [code, device],
    );
    expect(initial?.result.items).toEqual([
      { status: 'available', afterMinutes: 0, title: 'Einstieg', text: 'Formuliere eine Leitfrage.' },
      { status: 'locked', afterMinutes: 5 },
    ]);
    expect(JSON.stringify(initial?.result)).not.toContain('Geheimer Hinweis');
    expect(JSON.stringify(initial?.result)).not.toContain('Vertiefung');
    expect(initial?.result.nextInMs).toBeGreaterThan(200_000);
    expect(initial?.result.nextInMs).toBeLessThanOrEqual(300_000);

    // Another device that has not redeemed the code still gets rejected.
    expect(await tx.attempt('select public.get_session_hints($1, $2)', [code, outsider])).toMatchObject({
      ok: false,
      message: 'hints_forbidden',
    });

    // Advance the server-recorded first_seen_at by 6 minutes: minute-5 hint now unlocks.
    await tx.as('superuser');
    await tx.q(
      "update public.session_code_clients set first_seen_at = clock_timestamp() - interval '6 minutes' where code_id = $1 and client_id = $2",
      [sessionCode?.id, device],
    );

    await tx.as('anon');
    const [unlocked] = await tx.q<{ result: { items: unknown[]; nextInMs: number | null } }>(
      'select public.get_session_hints($1, $2) as result',
      [code, device],
    );
    expect(unlocked?.result).toEqual({
      items: [
        { status: 'available', afterMinutes: 0, title: 'Einstieg', text: 'Formuliere eine Leitfrage.' },
        { status: 'available', afterMinutes: 5, title: 'Vertiefung', text: 'Geheimer Hinweis nach fünf Minuten.' },
      ],
      nextInMs: null,
    });

    // Revoking the session code closes hint access.
    await tx.as(bob);
    await tx.q('select public.revoke_session_code($1)', [sessionCode?.id]);
    await tx.as('anon');
    expect(await tx.attempt('select public.get_session_hints($1, $2)', [code, device])).toMatchObject({
      ok: false,
      message: 'hints_closed',
    });
  } finally {
    await tx.rollback();
  }
});
