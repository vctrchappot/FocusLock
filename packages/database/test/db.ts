import pg from 'pg';

export const DATABASE_URL = process.env.DATABASE_URL ?? 'postgresql://postgres:postgres@127.0.0.1:54322/postgres';

export type Actor = { user: string } | 'anon' | 'superuser';
export type Attempt = { ok: true; rows: Record<string, unknown>[]; rowCount: number } | { ok: false; message: string };

/** One database transaction that is always rolled back. Statements run under a chosen Supabase role. */
export class Tx {
  private constructor(private readonly client: pg.Client) {}

  static async begin(): Promise<Tx> {
    const client = new pg.Client({ connectionString: DATABASE_URL });
    await client.connect();
    await client.query('begin');
    return new Tx(client);
  }

  async rollback(): Promise<void> {
    await this.client.query('rollback');
    await this.client.end();
  }

  /** Switches the session role the way PostgREST does for a request. */
  async as(actor: Actor): Promise<void> {
    await this.client.query('reset role');
    if (actor === 'superuser') return;
    const claims = actor === 'anon' ? { role: 'anon' } : { sub: actor.user, role: 'authenticated' };
    await this.client.query('select set_config($1, $2, true), set_config($3, $4, true)', [
      'request.jwt.claims',
      JSON.stringify(claims),
      'request.jwt.claim.sub',
      actor === 'anon' ? '' : actor.user,
    ]);
    await this.client.query(`set local role ${actor === 'anon' ? 'anon' : 'authenticated'}`);
  }

  async q<T extends Record<string, unknown> = Record<string, unknown>>(text: string, params: unknown[] = []): Promise<T[]> {
    return (await this.client.query(text, params)).rows as T[];
  }

  /** Runs a statement inside a savepoint so that an expected failure does not abort the transaction. */
  async attempt(text: string, params: unknown[] = []): Promise<Attempt> {
    await this.client.query('savepoint attempt');
    try {
      const result = await this.client.query(text, params);
      await this.client.query('release savepoint attempt');
      return { ok: true, rows: result.rows as Record<string, unknown>[], rowCount: result.rowCount ?? 0 };
    } catch (error) {
      await this.client.query('rollback to savepoint attempt');
      return { ok: false, message: error instanceof Error ? error.message : String(error) };
    }
  }

  async createUser(email: string): Promise<string> {
    const [row] = await this.q<{ id: string }>(
      `insert into auth.users (id, email, aud, role) values (gen_random_uuid(), $1, 'authenticated', 'authenticated') returning id`,
      [email],
    );
    return (row as { id: string }).id;
  }
}

export interface World {
  tx: Tx;
  /** Owner of org A. */
  alice: { user: string };
  /** Teacher in org A. */
  bob: { user: string };
  /** Admin in org A. */
  carol: { user: string };
  /** Owner of org M, no relation to org A. */
  mallory: { user: string };
  orgA: string;
  orgM: string;
}

/** Two unrelated organisations with a few members, built as the superuser. */
export async function buildWorld(): Promise<World> {
  const tx = await Tx.begin();
  const alice = { user: await tx.createUser('alice@example.test') };
  const bob = { user: await tx.createUser('bob@example.test') };
  const carol = { user: await tx.createUser('carol@example.test') };
  const mallory = { user: await tx.createUser('mallory@example.test') };

  await tx.as(alice);
  const [a] = await tx.q<{ id: string }>('select public.create_organization($1) as id', ['Schule A']);
  const orgA = (a as { id: string }).id;
  await tx.as(mallory);
  const [m] = await tx.q<{ id: string }>('select public.create_organization($1) as id', ['Schule M']);
  const orgM = (m as { id: string }).id;

  await tx.as('superuser');
  await tx.q(`insert into public.memberships (org_id, user_id, role) values ($1, $2, 'teacher'), ($1, $3, 'admin')`, [orgA, bob.user, carol.user]);
  return { tx, alice, bob, carol, mallory, orgA, orgM };
}

export const FAKE_SIGNATURE = 'A'.repeat(88);
export const FAKE_SHA = 'a'.repeat(64);

export function payloadFor(workspaceId: string, version: number): Record<string, unknown> {
  return { workspaceId, version, issuedAt: '2025-01-01T00:00:00.000Z', config: { id: workspaceId, name: 'Test' } };
}

export async function createWorkspace(tx: Tx, actor: Actor, orgId: string, userId: string, draft: object = { name: 'Geschichte' }): Promise<string> {
  await tx.as(actor);
  const [row] = await tx.q<{ id: string }>(
    `insert into public.workspaces (org_id, draft, created_by) values ($1, $2::jsonb, $3) returning id`,
    [orgId, JSON.stringify(draft), userId],
  );
  return (row as { id: string }).id;
}

export async function publish(tx: Tx, actor: Actor, workspaceId: string, version: number): Promise<Attempt> {
  await tx.as(actor);
  return tx.attempt('select * from public.publish_workspace($1, $2::jsonb, $3, $4, $5)', [
    workspaceId,
    JSON.stringify(payloadFor(workspaceId, version)),
    FAKE_SHA,
    'key-1',
    FAKE_SIGNATURE,
  ]);
}
