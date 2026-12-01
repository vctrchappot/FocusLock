# Architektur – Überblick (Phase 1)

FocusLock ist ein hybrides System aus drei Komponenten. In Phase 1 existiert nur der **Secure Learning Client**; Management Platform und Backend sind vorbereitet (gemeinsame Schemas), aber nicht implementiert.

```
 Management Platform (Phase 2)        Backend & Policy Service (Phase 2)
 Next.js, Workspace Builder      ──►  Supabase: Auth, Postgres, Storage, Policy-Distribution
        │  nutzt dieselben Schemas              │ signierte Workspace-Konfiguration (Phase 2)
        ▼                                       ▼
 ┌──────────────────────── Secure Learning Client (Electron) ────────────────────────┐
 │  Main Process (privilegiert, vertrauenswürdig)                                      │
 │   • lädt + validiert Workspace (workspace-engine → policy-schema, policy-engine)    │
 │   • setzt Policies durch (enforcement.ts)  • virtuelle Zwischenablage              │
 │   • lokale Persistenz (Dokument, Session)  • IPC mit Sender- und Payload-Validierung│
 │                                                                                     │
 │  Shell Renderer (eigener, vertrauenswürdiger Code)     Website-Panels (UNVERTRAUT) │
 │   React/Tailwind, Tiptap-Editor, Layout, Statusleiste   WebContentsView je Panel   │
 │   window.focuslock (minimale Bridge)                    eigene In-Memory-Partition │
 │                                                         sandbox, kein Node, Preload │
 │                                                         ohne exponierte API        │
 └─────────────────────────────────────────────────────────────────────────────────────┘
```

## Pakete und Abhängigkeitsrichtung

```
policy-schema  ◄── policy-engine ◄── workspace-engine ◄── apps/desktop
      ▲                                                        ▲
      └──────────── clipboard ◄── tools/document ──────────────┘
                                   ui (Design Tokens) ─────────┘
```

| Paket | Verantwortung | Abhängigkeiten |
|---|---|---|
| `policy-schema` | Zod-Schemas (Workspace v1, Policy), Origin-/Pfad-Muster-Parser | zod |
| `policy-engine` | Reine, deterministische Auswertung: Netzwerk, Redirects, Browser, Permissions | policy-schema |
| `clipboard` | Unicode-Wortzählung, Transferregeln, Budget-Ledger | policy-schema |
| `workspace-engine` | `loadWorkspace` (sicherer Fehlerzustand), Lint-Warnungen, Layout-Mathematik | policy-schema, policy-engine |
| `tools/document` | Tiptap-Editor mit kontrollierter Zwischenablage | clipboard |
| `ui` | Design Tokens (shadcn-kompatible Namen) | – |
| `apps/desktop` | Electron: main / preload / renderer | alle |

Die Engines enthalten **kein** Electron, React oder DOM. Trennung „Auswertung" ↔ „Durchsetzung": `policy-engine` entscheidet, `apps/desktop/src/main/enforcement.ts` wendet an.

## Datenfluss: Navigation

1. Konfiguration → `loadWorkspace()` → Zod-Validierung → Kompilierung → Prüfung, dass jede Panel-Start-URL laut Policy navigierbar ist. Jeder Fehler ⇒ sicherer Fehlerzustand, **keine** Panels, **kein** Netzwerk.
2. Pro Website-Panel: eigene Partition `focuslock:<uuid>:<panelId>` (In-Memory), eigener Request-Filter.
3. Jede Anfrage der Partition läuft durch `session.webRequest.onBeforeRequest` → `evaluateRequest()`. Redirect-Hops lösen eine neue Anfrage aus und werden erneut bewertet (E2E-getestet, auch für Subressourcen).
4. `will-navigate`, `will-frame-navigate`, `will-redirect` brechen Navigationen früher ab (Nutzer bleibt auf der Seite, statt eine Chromium-Fehlerseite zu sehen). Defense-in-Depth, nicht die Hauptschicht.

## Datenfluss: Zwischenablage

```
Quelle (Website)                  Main Process                         Editor (Shell)
 copy-Event ──preload──► site:copy ──► ClipboardService.copy('source')
 (native Schreib-                        evaluateCopy: Regel + Budget-Vorabprüfung
  aktion abgebrochen)                    virtueller Clip (nur RAM)
                                                                       Paste-Ereignis (preventDefault,
                                                                       clipboardData wird nie gelesen)
                       ◄── clipboard:paste ◄────────────────────────── bridge.paste()
 ClipboardService.paste(): evaluatePaste → Budget belasten → Text zurück → view.pasteText()
```

* Die OS-Zwischenablage wird weder beschrieben noch gelesen.
* Text wird nie persistiert oder geloggt; gespeichert werden nur Zähler (`session.json`).
* Das Budget wird beim **Einfügen** belastet (nur dann gelangt Text ins Dokument) und überlebt Neustarts.

## Persistenz (lokal)

`<userData>/sessions/<workspaceId>/` → `session.json` (Startzeit, Wortzähler), `document-<panelId>.json`. Atomare, synchrone Schreibvorgänge (tmp + rename), Pfade aus validierten Bezeichnern. Autosave: 500 ms Debounce + Flush bei `pagehide`.

## UI

Kompakte Top Bar (Titel, Modus, Timer, Regeln), Panels mit Resizable Divider (Zeiger + Tastatur, WAI-ARIA Splitter), Statusleiste (Hinweis, Kopierbudget, Blockierungen). Overlays (Sheets) **suspendieren** die nativen Website-Views, weil native Views immer über HTML liegen.

Die nativen Views werden aus gemessenen Slot-Rechtecken der Shell positioniert; Main validiert und begrenzt sie (Zod, Clamping auf Fenstergrösse).
