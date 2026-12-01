# ADR 0004 – Workspace-/Policy-Schema v1

**Status:** akzeptiert

Verbesserungen gegenüber dem konzeptionellen Beispiel:

* **Nur durchsetzbare Werte akzeptiert.** Schalter, die Phase 1 nur restriktiv unterstützt (`popups`, `downloads`, `uploads`, `extensions`, `externalProtocols`, `allowExternalClipboard`), sind `z.literal(false)`; `validateRedirects` ist `literal(true)`. Ein „offenes" Versprechen ohne Durchsetzung gibt es nicht. Nicht implementierte Modi (`citation-required`, `internal-only`, `session-budget` als Modus) werden vom Schema **abgelehnt**, nicht still ignoriert. Session-Modi `restricted`/`exam` ebenso.
* **`strictObject` überall:** Tippfehler wie `netwrok` schwächen keine Policy, sondern scheitern.
* **Eindeutige Prioritäten:** *Deny-overrides*, unabhängig von der Reihenfolge; danach erlaubende Regel; sonst Default-Deny. Deny-Regeln ohne explizite Methoden/Ressourcentypen decken **alle** ab (Allow-Regeln nur konservative Defaults).
* **Navigation ≠ Ressourcen:** zwei Regellisten. Ressourcentypen mit Risiko (`subFrame`, `webSocket`, `object`, `ping`) müssen ausdrücklich genannt werden. Methoden-Defaults: Navigation `GET/HEAD`, Ressourcen `GET/HEAD/OPTIONS`.
* **Strukturierte Muster:** `origin` (`https://host[:port]`, `https://*.host` nur echte Subdomains, `*.tld` und IPs verboten), `paths` (`/a/b`, `*` = ein Segment, `**` = Rest), `query` (Allow-Liste mit exakten Werten oder `*`).
* **Eigene Übertragungsrichtungen:** `clipboard.sourceToEditor` / `editorToEditor`, optional `sessionBudget`.
* **Versionierung:** `schemaVersion: 1`; Parsen ist idempotent (Export → Import → identisch).
* **Konsistenzprüfung ausserhalb des Schemas** (`workspace-engine`): Start-URLs müssen navigierbar sein.

Nicht umgesetzt (bewusst): Layouts jenseits `single`/`horizontal-split`/`vertical-split`, Panel-Typen jenseits `website`/`document`, panelspezifische Policies.
