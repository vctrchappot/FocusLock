import type { Database } from '@focuslock/database';
import { cookies } from 'next/headers';
import { redirect } from 'next/navigation';
import { cache } from 'react';
import { createClient } from './supabase/server';

export type Role = Database['public']['Enums']['org_role'];

export interface Membership {
  readonly orgId: string;
  readonly orgName: string;
  readonly role: Role;
}

export interface AppContext {
  readonly userId: string;
  readonly email: string;
  readonly memberships: readonly Membership[];
  readonly current: Membership;
}

export const ORG_COOKIE = 'focuslock-org';

/** The signed-in user, validated against the auth server (not just the cookie). */
export const getUser = cache(async () => {
  const supabase = await createClient();
  const { data } = await supabase.auth.getUser();
  return data.user;
});

/** Resolves the authenticated organisation context without redirecting, for route handlers. */
export async function getRouteContext(): Promise<AppContext | null> {
  const user = await getUser();
  if (!user) return null;

  const supabase = await createClient();
  const { data, error } = await supabase.from('memberships').select('org_id, role, organizations(name)').eq('user_id', user.id);
  if (error) throw new Error(`Could not load memberships: ${error.message}`);

  const memberships: Membership[] = data.map((row) => ({ orgId: row.org_id, orgName: row.organizations.name, role: row.role }));
  memberships.sort((a, b) => a.orgName.localeCompare(b.orgName, 'de'));
  const first = memberships[0];
  if (!first) return null;

  const selected = (await cookies()).get(ORG_COOKIE)?.value;
  const current = memberships.find((m) => m.orgId === selected) ?? first;
  return { userId: user.id, email: user.email ?? '', memberships, current };
}

/** Everything a page inside the application needs. Redirects to login or onboarding when unmet. */
export const getContext = cache(async (): Promise<AppContext> => {
  const user = await getUser();
  if (!user) redirect('/login');

  const supabase = await createClient();
  const { data, error } = await supabase.from('memberships').select('org_id, role, organizations(name)').eq('user_id', user.id);
  if (error) throw new Error(`Could not load memberships: ${error.message}`);

  const memberships: Membership[] = data.map((row) => ({ orgId: row.org_id, orgName: row.organizations.name, role: row.role }));
  memberships.sort((a, b) => a.orgName.localeCompare(b.orgName, 'de'));
  const first = memberships[0];
  if (!first) redirect('/onboarding');

  const selected = (await cookies()).get(ORG_COOKIE)?.value;
  const current = memberships.find((m) => m.orgId === selected) ?? first;
  return { userId: user.id, email: user.email ?? '', memberships, current };
});
