import type { ReactNode } from 'react';
import { Nav } from '@/components/shell/nav';
import { ThemeToggle } from '@/components/shell/theme-toggle';
import { Button } from '@/components/ui/button';
import { getContext } from '@/lib/session';
import { signOut } from '../login/actions';
import { switchOrganization } from '../actions-org';

const ROLE_LABEL = { owner: 'Inhaber/in', admin: 'Admin', teacher: 'Lehrkraft' } as const;

export default async function AppLayout({ children }: { children: ReactNode }) {
  const context = await getContext();
  return (
    <div className="grid min-h-dvh grid-cols-1 md:grid-cols-[15rem_1fr]">
      <aside className="flex flex-col gap-6 border-b border-border bg-surface px-3 py-4 md:border-r md:border-b-0">
        <div className="px-2.5">
          <p className="text-base font-semibold tracking-tight">FocusLock</p>
          <p className="mt-0.5 truncate text-xs text-muted-foreground" title={context.current.orgName}>
            {context.current.orgName}
          </p>
        </div>
        <Nav />
        {context.memberships.length > 1 ? (
          <form action={switchOrganization} className="px-2.5">
            <label htmlFor="org" className="text-xs text-muted-foreground">
              Organisation wechseln
            </label>
            <div className="mt-1 flex gap-1.5">
              <select id="org" name="orgId" defaultValue={context.current.orgId} className="h-8 min-w-0 flex-1 rounded-control border border-border-strong bg-surface px-2 text-sm">
                {context.memberships.map((m) => (
                  <option key={m.orgId} value={m.orgId}>
                    {m.orgName}
                  </option>
                ))}
              </select>
              <Button type="submit" size="sm">
                Los
              </Button>
            </div>
          </form>
        ) : null}
        <div className="mt-auto flex items-center justify-between gap-2 px-2.5">
          <div className="min-w-0">
            <p className="truncate text-xs" title={context.email}>
              {context.email}
            </p>
            <p className="text-xs text-muted-foreground">{ROLE_LABEL[context.current.role]}</p>
          </div>
          <div className="flex items-center gap-1">
            <ThemeToggle />
            <form action={signOut}>
              <Button type="submit" variant="ghost" size="sm">
                Abmelden
              </Button>
            </form>
          </div>
        </div>
      </aside>
      <main className="min-w-0 px-6 py-8 md:px-10">
        <div className="mx-auto max-w-5xl">{children}</div>
      </main>
    </div>
  );
}
