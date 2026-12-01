# Bekannte Umgehungsmöglichkeiten und technische Grenzen

Technische Grenzen der kontrollierten Arbeitsumgebung.

## Grundsätzlich nicht durchsetzbar (ausserhalb des Clients)

| Grenze | Auswirkung |
|---|---|
| **OS-Zwischenablage anderer Anwendungen** | Text aus einer anderen App kann vom Client nicht am Entstehen gehindert werden. Der Client **ignoriert** ihn nur beim Einfügen. Er kann ihn aber im Editor nicht „unsichtbar" machen, wenn er getippt wird. |
| **Workspace → extern** | Eine Seite kann per Skript (`execCommand`, Nutzergeste) das OS-Clipboard beschreiben. `navigator.clipboard.writeText` wird verweigert und das native Kopieren abgebrochen, aber ein hartnäckiger Gegner mit Skriptzugriff auf die Seite kann Inhalte nach aussen bringen. |
| **Abtippen / Diktieren / Zweitgerät** | Nicht erkennbar. Einzeleingaben Zeichen für Zeichen (normales Tippen, IME-Komposition, `insertTranscription`/Diktieren, Hardware-Tastaturen mit Einzeltasten-Makros) bleiben erlaubt. `insertFromPaste`/`insertFromYank`/externes `insertFromDrop` sowie grosse Einzel-`insertText`-Bursts (> 40 Zeichen, > 3 Wörter oder Zeilenumbrüche) werden im Editor und in den Recherche-Notizen abgefangen. |
| **Andere Anwendungen/Fenster, Screenshots, Screen-Sharing durch OS** | Die Gerätesperre gehört zu Phase 4. Dann wird geprüft, ob SEB oder der Kioskmodus verwalteter Geräte den App-Wechsel sperren kann, während der FocusLock-Workspace vollständig bedienbar bleibt. |
| **Manipulierter Client / Konfiguration** | Siehe Threat Model (B3, B5). Die lokale Entwicklungsdatei ist unsigniert. Wer Zugriff auf das Dataverzeichnis hat, kann Sitzungsdatei und Budget löschen (`--reset-session` ist ausdrücklich ein Dev-Hilfsmittel). |

## Innerhalb des Clients: bekannte Lücken und Einschränkungen

* **Seitengesteuertes Kopieren:** Eine Quellseite kann einen eigenen, kurzen Text auswählen und per Nutzergeste ins virtuelle Clipboard legen; die Policy (≤ 1 Wort, Budget) gilt weiterhin, aber der Inhalt ist nicht zwingend das, was der Nutzer sah.
* **Wortdefinition:** UAX #29 (`Intl.Segmenter`). „Hallo-Welt" zählt als 2 Wörter, „3.14" als 1. Unsichtbare Wortverbinder (U+2060, U+FEFF) werden als Trenner behandelt; weitere Format-Zeichen nicht. Zusätzlich begrenzt eine Zeichenobergrenze pro Wort (100) Nullwort-Payloads. Es bleibt eine Heuristik.
* **Nur Klartext:** Rich Text, Bilder und Dateien werden in Phase 1 nicht übertragen (auch nicht editor→editor; Formatierung geht beim Kopieren verloren).
* **Editor→Quelle** existiert nicht (Quellen erhalten kein Einfügen).
* **Mikrofon-Anfragen:** Eine reine Audio-`getUserMedia`-Anfrage erreichte in macOS-Tests den Permission-Handler nicht und blieb pending (nie gewährt). Kamera/Standort/Benachrichtigungen/Clipboard/Screen-Capture werden deterministisch abgelehnt.
* **Zoom:** Die Shell pinnt den Zoom auf 100 %; ein Strg+Mausrad-Zoom könnte die Ausrichtung der nativen Views stören (nicht getestet).
* **Kompatibilität externer Seiten:** Die Wikipedia-Beispielkonfiguration braucht `de.wikipedia.org`, `upload.wikimedia.org` und `thumb.wikimedia.org`; `auth.`/`meta.wikimedia.org` (Login-/Beacon-Aufrufe) bleiben gesperrt und erscheinen unter «Blockierte Aktionen». Seiten mit Abhängigkeiten auf nicht freigegebene Hosts (CDN, Login, Analytics) laden unvollständig. `blob:`-URLs und Embedded Frames sind standardmässig verboten. `lintWorkspace` warnt, und der Builder bietet unter «Zugriff» eine serverseitige Host-Abhängigkeitsprüfung für Weiterleitungen und statische HTML-/CSS-Ressourcen; per JavaScript nachgeladene Hosts erscheinen erst im Client.
* **Rechtsklick-Menü** ist deaktiviert (kein „Kopieren" per Kontextmenü); Tastaturkürzel und Bearbeiten-Menü (macOS) funktionieren.
* **Spellcheck/Autokorrektur** sind deaktiviert (Lernwerkzeug, später konfigurierbar).
* **Zeitgesteuerte Hinweise:** Bei verwalteten Sitzungen per Sitzungscode speichert der Server die Hinweistexte getrennt vom signierten Bundle und gibt jeden Hinweis erst über `get_session_hints` frei, sobald seit `session_code_clients.first_seen_at` genügend Serverzeit (`clock_timestamp()`) vergangen ist. Ein Verstellen der lokalen Systemuhr oder das direkte Auslesen des Bundles legt gesperrte Hinweise nicht offen. Im lokalen Entwicklungsmodus ohne Backend bleibt die Freigabe zeitlich an die lokale Uhr gebunden.
* **Timer:** Der Countdown im Workspace ist informativ. Der Server nimmt neue Abgaben bis zum Ablauf oder Widerruf des Aufgabencodes an.
* **Zuordnung von Abgaben:** Lernende geben ihren Namen selbst an. Der gemeinsame Klassencode und die Client-ID erlauben eine Abgabe pro Dokument und Installation.
* **Dev-Modus:** `FOCUSLOCK_DEVTOOLS=1` und `ELECTRON_RENDERER_URL` wirken nur in nicht gepackten Builds.
* **Linux-Bundles:** Electron unterstützt eingebettete ASAR-Integritätsprüfung nur auf macOS und Windows, nicht auf Linux.
* **Test-Hinweis:** E2E-Tests lösen Kopieren/Einfügen über native Editierbefehle (`webContents.copy/paste`) aus, nicht über echte Tastatureingaben; das entspricht dem Bearbeiten-Menü, nicht physischen Tasten.

## Stand der Sicherheitsmassnahmen

Umgesetzt:
* Paketierung mit Electron Fuses (`RunAsNode`, `NODE_OPTIONS`, `EnableNodeCliInspectArguments`, `OnlyLoadAppFromAsar`; eingebettete ASAR-Integrität auf macOS und Windows) und macOS-Notarisierungsworkflow.
* Plattformübergreifende E2E- und Bundle-Startprüfung in CI (macOS, Windows, Linux).
* Abhängigkeits-Audit in CI (`pnpm audit --audit-level=high`).
* Burst-Schutz gegen grosse Einzel-`insertText`-Eingaben (> 40 Zeichen, > 3 Wörter oder Zeilenumbrüche) im Dokumenteditor und in Recherche-Notizen.
* Serverseitige, zeitgekoppelte Freigabe zeitgesteuerter Hinweise (`workspace_versions.hints` + `get_session_hints` auf Basis der Serverzeit).

Weiterhin offen:
1. Produktive Signatur/Notarisierung mit Organisationszertifikaten (macOS Developer ID, Windows Authenticode) und SEB-/Kiosk-Abnahme auf Zielgeräten.
