# Threat Model

> **Kernaussage:** Der Client erzwingt Regeln **innerhalb von FocusLock** zuverlässig. Er ist **keine** manipulationssichere Prüfungsumgebung. Electron allein kann das nicht leisten, und das Produkt behauptet es nicht.

## Schutzziele

1. Website-Inhalte erreichen nur freigegebene Ziele (Navigation und Ressourcen getrennt).
2. Der Textfluss von Quellen ins Dokument folgt der Policy (Wort-/Zeichenlimit, Budget).
3. Unvertrauter Web-Content erhält keinen Zugriff auf Node, Electron oder interne Schnittstellen.
4. Ungültige Konfiguration führt zu einem sicheren Fehlerzustand.
5. Datensparsamkeit: keine Überwachung, keine Inhalte der Zwischenablage.

## Trust Boundaries

| # | Grenze | Vertrauen | Mechanismus |
|---|---|---|---|
| B1 | Website-Panel ↔ Main | Web-Content **unvertraut** | Sandbox, Context Isolation, kein Node, Preload ohne `contextBridge`, eigene Partition, Request-Filter, IPC-Absendervalidierung |
| B2 | Shell-Renderer ↔ Main | eigener Code, minimal vertraut | Strict-CSP, `focuslock-app://`, minimale Bridge, Sender- und Payload-Validierung (Zod), keine Netzwerkzugriffe |
| B3 | Konfiguration → Desktop-Main-Process | Signiertes Bundle vom konfigurierten Backend oder lokale Datei im Entwicklungsmodus | Ed25519 mit lokal bereitgestelltem Vertrauensschlüssel, Zod-Strict-Schema und Konsistenzprüfung |
| B4 | Client ↔ Betriebssystem/andere Apps | ausserhalb der Kontrolle | nicht durchsetzbar (siehe unten) |
| B5 | Client ↔ lokale Persistenz | Nutzer kann Dateien ändern | Atomare Schreibvorgänge und Validierung beim Laden |
| B6 | Client ↔ Abgabe-RPC | Klassencode und Client-ID belegen die vorherige Einlösung | Gültiger Aufgabencode, freigegebenes Dokumentpanel und einmalige Abgabe pro Installation und Panel |
| B7 | Web-Verwaltung ↔ Abgaben | Lehrpersonen der Organisation | Supabase Auth, organisationsbezogene Row-Level-Security und lesende Tabellenrechte |

## Bedrohungsklassen

Legende: ✅ abgedeckt · ◐ teilweise · ❌ nicht abgedeckt

| Bedrohung | Beispiel | Status | Begründung |
|---|---|---|---|
| **Versehentliche Regelverletzung** | Link zu fremder Seite, falsch kopierter Absatz | ✅ | Navigation/Ressourcen/Clipboard-Policy, verständliche Hinweise |
| **Bewusste Umgehung innerhalb des Clients** | Drag & Drop, Kontextmenü, Cmd+V, Cut, `window.open`, Download, Redirect-Tricks, Wort-Verbinder (U+2060) | ✅ | Alle Pfade laufen durch dieselbe Policy; E2E- und Unit-getestet |
| **Bösartige externe Webseite** | Sandbox-Ausbruchsversuch, Node-Zugriff, IPC-Missbrauch, Permission-Prompts, Clipboard-Schreiben | ✅ (im Rahmen von Chromium/Electron) | B1-Massnahmen. Ein Chromium-0-Day ist nicht abgedeckt; Electron-Updates sind Pflicht |
| **Manipulation lokaler Konfiguration** | Schüler editiert `workspace.json` | Teilweise | Der Sitzungscode-Pfad prüft die Bundle-Signatur vor dem Start. Lokale Entwicklungsdateien sind unsigniert. Wer die Client-Konfiguration kontrolliert, kann deren Vertrauensschlüssel ändern. |
| **Manipulation des Clients** | gepatchter Anwendungscode oder sicherheitsrelevante Startoptionen | ◐ | Das macOS-Bundle erzwingt ASAR-Integrität, sperrt Debug-Zugänge und weist ausgewählte Chromium-Schalter zurück. Schutz gegen ersetzte Programme und OS-Einstellungen erfordert eine vertrauenswürdige Installation und Gerätekontrolle. |
| **Nutzung anderer Anwendungen** | zweiter Browser, KI-Chat, Notizen-App | ❌ | Braucht SEB/MDM/Kiosk (Phase 4). Der Client kann dies weder erkennen noch verhindern |
| **Zusätzliche physische Geräte** | Smartphone, zweiter Rechner | ❌ | Organisatorisch lösen (Aufsicht) |
| **Falscher Name bei der Abgabe** | Lernende geben den Namen einer anderen Person an | ❌ | Der Name beruht auf Selbstauskunft. Klassencode und Client-ID identifizieren eine Einlösung durch eine Installation. |
| **Abschreiben von Hand / Tippen** | Quelle abtippen | ❌ | Technisch nicht verhinderbar; pädagogisch adressieren (Quellenangaben, Reflexion) |

## Konkrete Massnahmen (Mapping auf Code)

* Default-Deny, Deny-overrides: `policy-engine/src/network.ts`
* Strukturierte URL-/Origin-/Pfad-Auswertung (kein String-Prefix): `policy-schema/src/patterns.ts`, `policy-engine/src/matching.ts`
* Request-/Navigations-/Permission-/Download-/Popup-Durchsetzung: `apps/desktop/src/main/enforcement.ts`
* Sender-Validierung (Top-Frame, registrierte Rolle, Origin): `apps/desktop/src/main/ipc-guard.ts`
* Payload-Validierung: `apps/desktop/src/shared/payloads.ts`
* Shell: nur eigenes Bundle (`shell-guard.ts`), CSP, Pfad-Traversal-Schutz (`asset-path.ts`)
* Fehlerzustand: `workspace-engine/src/load.ts`

## Annahmen

* Der Nutzer arbeitet in FocusLock mit unverändertem Client und unveränderter Konfiguration.
* Das Gerät ist nicht kompromittiert; Electron/Chromium werden aktuell gehalten.
* Die Lehrperson kennt die Grenzen (siehe `limitations.md`) und ergänzt organisatorische Massnahmen.
