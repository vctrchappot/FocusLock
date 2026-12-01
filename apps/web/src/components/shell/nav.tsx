'use client';

import { FileText, Home, KeyRound, LayoutTemplate, Settings, Users } from 'lucide-react';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { cn } from '@/lib/cn';

const ITEMS = [
  { href: '/', label: 'Übersicht', icon: Home },
  { href: '/workspaces', label: 'Arbeitsbereiche', icon: FileText },
  { href: '/classes', label: 'Klassen', icon: Users },
  { href: '/sessions', label: 'Sitzungen', icon: KeyRound },
  { href: '/templates', label: 'Vorlagen', icon: LayoutTemplate },
  { href: '/settings', label: 'Einstellungen', icon: Settings },
] as const;

export function Nav() {
  const pathname = usePathname();
  return (
    <nav aria-label="Hauptnavigation" className="flex flex-col gap-0.5">
      {ITEMS.map(({ href, label, icon: Icon }) => {
        const active = href === '/' ? pathname === '/' : pathname === href || pathname.startsWith(`${href}/`);
        return (
          <Link
            key={href}
            href={href}
            aria-current={active ? 'page' : undefined}
            className={cn('flex items-center gap-2.5 rounded-control px-2.5 py-1.5 text-sm transition-colors', active ? 'bg-primary-soft font-medium text-primary' : 'text-muted-foreground hover:bg-muted hover:text-foreground')}
          >
            <Icon className="size-4" aria-hidden />
            {label}
          </Link>
        );
      })}
    </nav>
  );
}
