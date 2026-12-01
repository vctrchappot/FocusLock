# FocusLock – Entwicklungsregeln

FocusLock ist eine kontrollierte Lern- und Arbeitsumgebung (Learning Integrity, nicht Überwachung). Leitsatz: *Technology that supports thinking, not replaces it.*

## Befehle

```bash
pnpm install              # Node >= 24.11 (siehe .nvmrc), pnpm 12
pnpm dev                  # Desktop-Client mit HMR
pnpm typecheck && pnpm lint && pnpm test && pnpm build && pnpm test:e2e   # = pnpm check
pnpm --filter @focuslock/policy-engine test                                 # einzelnes Paket
```

E2E: Playwright startet echte Electron-Instanzen gegen lokale Fixture-Server (`tests/e2e`). **Hosts, die selbst Electron sind, setzen `ELECTRON_RUN_AS_NODE`; der Test-Helper entfernt die Variable.** Starte Electron manuell nur mit `env -u ELECTRON_RUN_AS_NODE`.

## Architekturregeln (nicht verhandelbar)

1. **Default-Deny.** Neue Fähigkeiten sind aus, bis eine Policy sie erlaubt. Schema akzeptiert nur Werte, die tatsächlich durchgesetzt werden (siehe ADR 0004). Unbekannte Schlüssel ⇒ Fehler.
2. **Sicherheitsentscheidungen nur im Main Process.** React, versteckte Buttons und UI-Zustand sind keine Sicherheitsgrenze.
3. **Engines sind rein.** `policy-schema`, `policy-engine`, `clipboard`, `workspace-engine` importieren weder Electron noch React noch DOM. Entscheidung (Engine) und Durchsetzung (`apps/desktop/src/main/enforcement.ts`) bleiben getrennt. Keine duplizierte Policy-Logik im UI.
4. **Eine Schema-Quelle.** Builder (Phase 2) und Client verwenden dieselben Zod-Schemas.
5. **Trust Boundaries validieren.** Jede IPC-Nachricht: Absender (`ipc-guard.ts`: registrierte Rolle, Top-Frame, Origin) **und** Payload (`shared/payloads.ts`, strict Zod). Neue Kanäle: in `shared/ipc.ts` deklarieren, Schema anlegen, Test in `apps/desktop/test` ergänzen.
6. **Externe Inhalte sind unvertraut.** Website-Views: `sandbox`, `contextIsolation`, kein Node, Preload ohne `contextBridge`, eigene In-Memory-Partition. Niemals `webSecurity`, Sandbox oder CSP abschwächen, um Kompatibilität zu erreichen.
7. **URLs nie per String-Präfix prüfen.** Immer `URL`-Parser + `matchOrigin`/`matchPath`.
8. **Zwischenablage:** Die OS-Zwischenablage wird nie gelesen oder beschrieben; Text läuft über den virtuellen Clip im Main Process. Clipboard-Inhalte werden nie persistiert oder geloggt.
9. **Datenschutz:** keine Screenshots, Keylogger, Webcam, versteckte Telemetrie, Verdächtigkeitsscores. Nur erfassen, was die Funktion braucht.
10. **Ehrlichkeit:** Nichts als „manipulationssicher" bezeichnen. Neue Grenzen/Umgehungen in `docs/security/limitations.md` eintragen, Änderungen am Bedrohungsbild in `threat-model.md`.

## Code-Konventionen

* TypeScript strict (`noUncheckedIndexedAccess` etc.), **kein `any`**, `unknown` + Validierung an Grenzen. Kein `!`.
* Interne Packages exportieren Quellen (`src/index.ts`), kein Build-Schritt (ADR 0001).
* Code und Bezeichner: Englisch. UI-Texte: Deutsch, ausschliesslich in `apps/desktop/src/renderer/messages.ts`. Engines liefern Reason-Codes, keine Sätze.
* Versionen zentral im `catalog:` von `pnpm-workspace.yaml`. Keine Dependency ohne Begründung; Abweichungen als ADR in `docs/decisions/`.
* TypeScript ist auf 6.0.x gepinnt (typescript-eslint, ADR 0002).
* Kommentare nur, wo das *Warum* nicht offensichtlich ist (Sicherheitsannahmen, Plattformeigenheiten).
* Verzeichnisse/Pakete erst anlegen, wenn sie gebraucht werden.

## Tests

* Sicherheitsrelevantes braucht **negative** Tests (Umgehungsversuche), nicht nur den Erfolgsfall.
* Policy-/Clipboard-Logik: Vitest im jeweiligen Paket. Electron-Verhalten: Playwright (`tests/e2e`). Ein E2E-Test, der nie fehlschlagen kann, ist wertlos: neue Durchsetzungstests per Mutation (Durchsetzung kurz abschalten) gegenprüfen.
* Native Edit-Befehle (`webContents.copy/paste`) statt synthetischer Tastendrücke verwenden, wenn Website-Views betroffen sind.

## Phasen

Phase 1 (PoC) ist umgesetzt. Phase 2+ (Next.js, Supabase, Builder, Word, MDM/SEB, KI) **erst nach ausdrücklicher Freigabe**. Keine Cloud-Deployments, keine externen Veröffentlichungen ohne Freigabe.
