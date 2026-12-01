# ADR 0001 – Monorepo mit Source-Only-Packages

**Status:** akzeptiert

**Entscheidung:** pnpm-Workspaces + Turborepo. Interne Packages (`policy-*`, `clipboard`, `workspace-engine`, `tools/*`) exportieren **TypeScript-Quellen** (`"exports": "./src/index.ts"`) und haben keinen eigenen Build. Die Apps bündeln sie (Vite/electron-vite).

**Gründe:** Kein doppelter Build-Schritt, sofortige Typisierung über Paketgrenzen, einfache Tests (Vitest führt TS direkt aus). Die Schemas sind dadurch garantiert dieselben für Client und (später) Builder.

**Konsequenzen:** Pakete sind nicht ohne Bundler ausserhalb des Monorepos nutzbar. Das ist für ein privates Produkt akzeptabel.

Verzeichnisse wurden nur angelegt, wenn benötigt (`tools/code|reader|calculator`, `database`, `supabase/` fehlen bewusst).
