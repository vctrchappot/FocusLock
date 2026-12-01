<img src="assets/icon.svg" width="64" height="64" alt="">

# FocusLock

Kontrollierte digitale Lern- und Arbeitsumgebungen. Lehrpersonen definieren per Konfiguration, welche Webseiten, Werkzeuge und Zwischenablage-Regeln in einem Auftrag gelten; Lernende arbeiten selbstständig in einem fokussierten Workspace.

> *Technology that supports thinking, not replaces it.*
> FocusLock fördert Learning Integrity. Es ist **keine** Überwachungssoftware und **keine** manipulationssichere Prüfungsumgebung (siehe [Threat Model](docs/security/threat-model.md) und [bekannte Grenzen](docs/security/limitations.md)).

**Stand:** Der erste Meilenstein des Learning MVP (Phase 3) verbindet Klassen, Aufgaben und Abgaben. Lernende treten im Desktop-Client per Sitzungscode bei.

## Voraussetzungen

* Node.js ≥ 24.11 (`nvm use` liest `.nvmrc`)
* pnpm 12 (`corepack enable` oder `brew install pnpm`)
* Internetzugang für die Beispiel-Konfiguration (Wikipedia) und beim ersten Start (das Electron-Binary wird bei Bedarf automatisch geladen)
* macOS, Windows oder Linux (CI prüft E2E und Paketierung plattformübergreifend)

## Installation und Start

```bash
pnpm install          # installiert alle Abhängigkeiten (Electron-Binary folgt beim ersten Start)
pnpm dev              # startet den Desktop-Client im Entwicklungsmodus (HMR)
```

Produktions-Build lokal ausführen:

```bash
pnpm build
pnpm --filter @focuslock/desktop start
```

Der ungepackte Client lädt ohne Serverkonfiguration standardmässig [`apps/desktop/resources/workspaces/industrialisierung.json`](apps/desktop/resources/workspaces/industrialisierung.json). Eine andere Konfiguration:

```bash
pnpm --filter @focuslock/desktop exec electron-vite preview -- --workspace=/pfad/zu/workspace.json
# Budget/Timer/Dokument einer Konfiguration zurücksetzen (nur Entwicklung):
#   … -- --workspace=… --reset-session
```

> Läuft das Terminal selbst in einer Electron-App (z. B. manche IDEs), ist `ELECTRON_RUN_AS_NODE` gesetzt und Electron startet als reines Node. Dann: `env -u ELECTRON_RUN_AS_NODE pnpm dev`.

Ungültige Konfigurationen führen zu einem **sicheren Fehlerzustand**: keine Panels, kein Netzwerk, verständliche Fehlerliste.

## Per Sitzungscode beitreten

Lehrpersonen veröffentlichen in der Web-Verwaltung einen Workspace und erstellen dafür einen Sitzungscode. Für den lokalen Stack erzeugt `pnpm setup:local` nach `pnpm db:start` die Desktop-Konfiguration mit dem passenden öffentlichen Schlüssel. Anschliessend öffnet `pnpm dev` die Code-Eingabe.

Für einen anderen Server lässt sich die öffentliche `client-config.json` in den **Einstellungen** der Web-Verwaltung herunterladen oder direkt per Umgebung setzen.

```bash
FOCUSLOCK_SUPABASE_URL=http://127.0.0.1:54321 \
FOCUSLOCK_SUPABASE_KEY='<Publishable- oder Anon-Key>' \
FOCUSLOCK_TRUSTED_KEYS='[{"keyId":"<Schlüssel-ID>","publicKey":"<öffentlicher Schlüssel in Base64>"}]' \
pnpm dev
```

Der Desktop-Client öffnet die Code-Eingabe. Für entfernte Server ist HTTPS erforderlich. Beim Neustart wird der Code erneut online überprüft. Der Client speichert lokal eine zufällige Geräte-ID und setzt Dokumente, Timer und Kopierbudget pro Sitzung fort. Ein Widerruf verhindert weitere Einlösungen. Bereits geöffnete Arbeitsbereiche laufen weiter.

## Klassen, Aufgaben und Abgaben

1. In der Web-Verwaltung einen Arbeitsbereich mit Dokumenteditor veröffentlichen.
2. Unter **Klassen** eine Klasse anlegen. In der Klasse eine Aufgabe mit Titel, veröffentlichter Version und Gültigkeitsdauer erstellen. Den Sitzungscode an die Klasse weitergeben.
3. Lernende öffnen die Aufgabe im Desktop-Client per Code. Unter **Dokument abgeben** geben sie einen Namen ein und senden den aktuellen Textstand.
4. Lehrpersonen öffnen die Aufgabe in der Klassenansicht, lesen die eingegangenen Abgaben und können alle Abgaben einer Aufgabe als **Markdown** oder **CSV** exportieren.

Eine Abgabe speichert Klartext und den angegebenen Namen. Pro Client-Installation und Dokument ist eine verbindliche Abgabe möglich. Der Code muss dafür gültig sein. Entwürfe werden lokal gespeichert und erst beim Abgeben übertragen. Namen beruhen auf Selbstauskunft, und der Code gilt für die ganze Klasse.

Einen vorhandenen lokalen Stack mit `pnpm exec supabase migration up --local` aktualisieren. Nach `pnpm --filter @focuslock/web build` prüft `pnpm --filter @focuslock/e2e-tests test:e2e:web` den Ablauf inklusive Desktop-Client gegen lokales Supabase.

## Recherche im Arbeitsbereich

Unter **Recherche** können Lernende eigene Notizen speichern und die aktuell geöffnete Seite als Quelle merken. Gespeicherte Quellen zeigen Titel und Adresse. Sie lassen sich im Webseitenpanel wieder öffnen, solange die aktuelle Policy die Adresse erlaubt.

Notizen und Quellen bleiben lokal pro Sitzung. Gespeicherte Notizen stehen nach einem Neustart wieder zur Verfügung. Im Abgabeformular können Lernende einzelne gespeicherte Quellen auswählen. Ihre Titel und Adressen erscheinen unter **Quellen** am Ende der Abgabe. Die Auswahl ist optional. Recherche-Notizen bleiben auf dem Gerät.

## Zeitgesteuerte Hinweise

Im Workspace-Builder können Lehrpersonen unter **Zeitgesteuerte Hinweise** einen Titel, den Hinweistext und die Freigabeminute festlegen. Minute 0 gibt einen Hinweis sofort frei. Nach Veröffentlichung des Arbeitsbereichs zeigen Desktop-Clients die Hinweise unter **Hinweise** an. Die Zeit läuft ab dem gespeicherten Sitzungsstart und zählt auch bei geschlossenem Client weiter.

## Pilotprobe für Phase 3

Die [Pilotanleitung](docs/product/phase-3-pilot.md) führt mit fiktiven Daten durch Veröffentlichung, Recherche und Abgabe. `pnpm test:pilot` prüft mit dem lokalen Stack die Datenbank sowie den Ablauf von der Web-Verwaltung bis zum Desktop-Client.

## Betrieb, Paketierung und Gerätesperre

* **Betrieb & Paketierung (macOS, Windows, Linux):** [Betriebsanleitung](docs/product/deployment.md) (`package:desktop` / `verify:desktop`)
* **macOS-Notarisierung & SEB-Gerätetest:** [Gerätetest für Phase 4](docs/product/phase-4-geraetesperre.md) (`package:macos` / `verify:macos`)

## Qualitätssicherung

```bash
pnpm audit --audit-level=high  # Abhängigkeitsprüfung
pnpm typecheck                 # TypeScript strict, alle Pakete
pnpm lint                      # ESLint (typed, strict)
pnpm test                      # Unit-Tests (Vitest)
pnpm build                     # Produktions-Build
pnpm test:e2e                  # Playwright gegen echtes Electron (öffnet kurz Fenster)
pnpm check                     # Typecheck, Lint, Unit-Tests, Build und Desktop-E2E
```

## Eine Konfiguration schreiben

Ein Workspace besteht aus Layout, Panels und Policy (Schema v1, [ADR 0004](docs/decisions/0004-schema-design.md)):

```json
{
  "schemaVersion": 1,
  "id": "history-industrialisierung",
  "name": "Industrialisierung",
  "layout": { "type": "horizontal-split", "resizable": true, "initialRatio": 0.5 },
  "panels": [
    { "id": "research", "type": "website", "title": "Wikipedia", "url": "https://de.wikipedia.org/wiki/Industrialisierung" },
    { "id": "document", "type": "document", "title": "Dokument" }
  ],
  "policy": {
    "defaultAction": "deny",
    "network": {
      "navigation": [{ "origin": "https://de.wikipedia.org", "paths": ["/wiki/*"] }],
      "resources":  [
        { "origin": "https://de.wikipedia.org" },
        { "origin": "https://upload.wikimedia.org" },
        { "origin": "https://thumb.wikimedia.org" }
      ]
    },
    "clipboard": {
      "sourceToEditor": { "mode": "word-limit", "maxWords": 1 },
      "sessionBudget": { "words": 50 }
    }
  },
  "session": { "mode": "focused", "durationMinutes": 45 }
}
```

* **Alles, was nicht erlaubt ist, ist verboten.** `deny`-Regeln schlagen `allow`-Regeln unabhängig von der Reihenfolge.
* *Navigation* (Seiten, die geöffnet werden dürfen) und *Ressourcen* (was Seiten laden dürfen, z. B. Bilder von `upload.wikimedia.org`) sind getrennt.
* Externe Seiten laden oft von mehr Hosts, als man erwartet (Wikipedia-Bilder z. B. von `upload.` **und** `thumb.wikimedia.org`). Blockierte Anfragen listet der Client unter «Blockierte Aktionen»; Konfiguration im Preview testen.
* Muster: `origin` exakt oder `https://*.beispiel.org` (nur Subdomains), `paths` mit `*` (ein Segment) und `**` (Rest), optional `query` und `methods`.
* Zwischenablage: `disabled`, `word-limit`, `character-limit`, `unrestricted` je Richtung (`sourceToEditor`, `editorToEditor`), optionales `sessionBudget`.

## Projektstruktur

```
apps/desktop        Electron-Client (main · preload · renderer)
apps/web            Web-Verwaltung für Lehrpersonen (Next.js)
packages/           policy-schema · policy-engine · policy-bundle · clipboard · workspace-engine · database · ui · tools/document
tests/              Playwright-Tests (Desktop-Electron und Web-Pilotstack)
docs/               architecture · security · product · decisions
```

Weiterführend: [Architektur](docs/architecture/overview.md) · [Threat Model](docs/security/threat-model.md) · [Grenzen](docs/security/limitations.md) · [Betrieb](docs/product/deployment.md) · [Entwicklungsregeln](CLAUDE.md)

## Datenschutz (Phase 1)

Das Dokument wird ausschliesslich lokal gespeichert. Es werden weder Bildschirm, Tastatureingaben noch Zwischenablage-Inhalte aufgezeichnet. Persistiert werden nur Startzeit und Anzahl übernommener Wörter. Rechtliche Konformität (DSG/DSGVO) wurde nicht geprüft.

Created in [T3 Code](https://t3.codes).
