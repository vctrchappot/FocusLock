# ADR 0003 – Durchsetzungsmodell des Clients

**Status:** akzeptiert

1. **Pure Engine, dünne Durchsetzung.** Entscheidungen fallen in `policy-engine`/`clipboard` (testbar ohne Electron); `enforcement.ts` wendet sie an.
2. **Autoritative Schicht = `session.webRequest.onBeforeRequest`** je Panel-Partition. Navigations-Events sind nur Komfort/Defense-in-Depth.
3. **`WebContentsView` statt iFrame/`<webview>`.** Eigener Renderer-Prozess, eigene Partition, kein Embedding in unserem DOM. `webviewTag` ist deaktiviert, `will-attach-webview` wird abgebrochen.
4. **Eigene In-Memory-Partition pro Panel und Start** (`focuslock:<uuid>:<panelId>`): keine geteilten Cookies/Storage, kein Persistieren.
5. **Virtuelle Zwischenablage im Main Process.** Die OS-Zwischenablage wird weder gelesen noch geschrieben. Ein Pfad ⇒ eine Policy-Auswertung ⇒ ein Budget-Ledger.
6. **Chromium-Sicherheit bleibt aktiv:** keine deaktivierte `webSecurity`, keine unsicheren Flags; `app.enableSandbox()`.
7. **Shell über eigenes Schema `focuslock-app://`** statt `file://`: kontrollierte Header (CSP), Pfad-Traversal-Schutz, klare Origin für die IPC-Absendervalidierung.
8. **Native Views liegen über HTML.** Overlays suspendieren die Views (`setVisible(false)`), statt Z-Order zu emulieren.

**Verworfen:** Content-Injection in Fremdseiten zur Kopierkontrolle (angreifbar durch die Seite); Prüfung nur über `will-navigate` (deckt Redirects/Subressourcen nicht ab).
