export const ORG_ROLES = ['owner', 'admin', 'teacher'] as const;
export type OrgRole = (typeof ORG_ROLES)[number];

const RANK: Record<OrgRole, number> = { owner: 3, admin: 2, teacher: 1 };

/** UI-side convenience only. Authorisation is enforced by row level security in the database. */
export function hasRole(role: OrgRole | null | undefined, minimum: OrgRole): boolean {
  return role !== null && role !== undefined && RANK[role] >= RANK[minimum];
}
