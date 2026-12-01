'use client';

import { Moon, Sun } from 'lucide-react';
import { Button } from '@/components/ui/button';

export function ThemeToggle() {
  function toggle() {
    const next = document.documentElement.dataset.theme === 'dark' ? 'light' : 'dark';
    document.documentElement.dataset.theme = next;
    try {
      localStorage.setItem('focuslock-theme', next);
    } catch {
      // Storage may be unavailable (private mode); the choice then only lasts for this page view.
    }
  }
  return (
    <Button variant="ghost" size="sm" onClick={toggle} aria-label="Darstellung wechseln" title="Hell/Dunkel">
      <Sun className="hidden size-4 [[data-theme=dark]_&]:block" aria-hidden />
      <Moon className="size-4 [[data-theme=dark]_&]:hidden" aria-hidden />
    </Button>
  );
}
