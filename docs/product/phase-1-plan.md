# Phase 1 – Umsetzungsplan und Status

Ziel: technischer Proof of Concept, **keine** vorgetäuschte Sicherheit.

| # | Schritt | Status |
|---|---|---|
| 1 | Monorepo (pnpm, Turborepo, TS strict, ESLint, Vitest, Playwright) | ✅ |
| 2 | `policy-schema` (Workspace v1, Policy, Muster-Parser) | ✅ |
| 3 | `policy-engine` (Netzwerk, Redirects, Browser, Permissions) | ✅ |
| 4 | `clipboard` (UAX-#29-Wortzählung, Limits, Budget) | ✅ |
| 5 | `workspace-engine` (sicheres Laden, Lint, Layout-Mathematik) | ✅ |
| 6 | Electron-Client: Main/Preload/Renderer, Durchsetzung, IPC-Validierung | ✅ |
| 7 | Shell-UI: Top Bar, Panels, Divider, Statusleiste, Regeln, Fehlerzustand | ✅ |
| 8 | Tiptap-Dokument mit kontrollierter Zwischenablage, Autosave | ✅ |
| 9 | Automatisierte Tests (Unit + E2E gegen echtes Chromium) | ✅ |
| 10 | Dokumentation (Architektur, Threat Model, Grenzen, ADRs) | ✅ |

## Nicht Teil von Phase 1
Benutzer-/Klassenverwaltung, Supabase, Microsoft Word, vollständiger Workspace Builder, MDM/SEB, KI-Funktionen, OS-Lockdown, Packaging/Signierung.

## Nächste Schritte (Freigabe nötig)
Phase 2: Next.js-Management, Auth, Supabase, Builder (gleiche Schemas), signierte Policy-Distribution, Session-Codes.
