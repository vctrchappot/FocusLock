# FocusLock Gerätesperre auf macOS

Für den ersten Gerätetest ist FocusLock als erlaubte Drittanbieter-App in **SEB mit AAC Multi-App Assessment Mode** vorgesehen. Die aktuellen SEB-Release-Notes dokumentieren diesen Modus ab SEB 3.4 auf macOS 12 oder neuer. Die Freigabe erfolgt über die App-Kennung und Identität der signierten Anwendung. Ob der komplette Electron-Workspace und seine Hilfsprozesse in einer aktiven SEB-Sitzung funktionieren, ist die offene Geräteprüfung. [SEB Release Notes](https://safeexambrowser.org/macosx/mac_release_notes_en.html) · [Apple Assessment Applications](https://developer.apple.com/documentation/automaticassessmentconfiguration/aeassessmentapplication)

## FocusLock für den Gerätetest paketieren

Der macOS-Build erzeugt eine App mit der Bundle-ID `org.focuslock.desktop`. Er verpackt die gebündelte Anwendung und die explizit gewählte öffentliche Client-Konfiguration in `app.asar`. Die Electron Fuses erzwingen den Start aus dem Archiv, prüfen seine Integrität und schalten den Node-Modus, die Node-Inspektor-Argumente und `NODE_OPTIONS` für das Bundle ab. Electron Packager erstellt das Bundle und signiert es nach dem Setzen der Fuses. [Electron Packager](https://electron.github.io/packager/main/) · [Electron Fuses](https://www.electronjs.org/docs/latest/tutorial/fuses)

Für eine lokale Probe mit laufendem Supabase-Stack die bestehende öffentliche Entwicklungskonfiguration explizit auswählen.

```bash
pnpm --filter @focuslock/desktop package:macos --client-config resources/client-config.local.json
```

Der Befehl gibt den Pfad zur `FocusLock.app` unter `apps/desktop/dist/macos` aus. Optional kann `--electron-zip-dir` auf ein Verzeichnis mit dem passenden Electron-Release-Archiv zeigen. Der lokale Paketbuild verwendet eine Ad-hoc-Signatur ohne Hardened Runtime. Für den SEB-Gerätetest eine öffentliche Client-Konfiguration mit einer vom Testgerät erreichbaren Backend-URL und eine gültige Signieridentität vom Typ Developer ID Application verwenden. Der Befehl akzeptiert die Identität über `FOCUSLOCK_MAC_SIGN_IDENTITY`. Für die von Apple geforderte Bereitstellung ausserhalb des App Store muss der signierte Build zusätzlich notarisiert sein. [Apple Assessment Applications](https://developer.apple.com/documentation/automaticassessmentconfiguration/aeassessmentapplication)

Beim Start entfernt das paketierte FocusLock zudem die Chromium-Schalter für Remote-Debugging. Der lokale Bündeltest prüft die Signatur, startet Electron mit temporären Profilen und verifiziert, dass ein Renderer startet, ohne einen Debug-Port oder eine Debug-Pipe zu öffnen. [Electron CommandLine](https://www.electronjs.org/docs/latest/api/command-line)

Die App-Kennung, die Fuse-Werte und die Startprüfung lassen sich am erzeugten Bundle nachvollziehen.

```bash
bundle="apps/desktop/dist/macos/FocusLock-darwin-$(node -p 'process.arch')/FocusLock.app"
pnpm --filter @focuslock/desktop verify:macos
plutil -extract CFBundleIdentifier raw "$bundle/Contents/Info.plist"
pnpm --filter @focuslock/desktop exec electron-fuses read --app "$PWD/$bundle"
```

## Abnahme auf einem separaten Test-Mac

1. Die signierte und notarisierte FocusLock-App im aktuellen SEB als erlaubte Drittanbieter-App für AAC Multi-App auswählen. FocusLock muss sein Backend und die für die Aufgabe freigegebenen Quellen erreichen können. SEB mit der Aufsichtsperson und einem dokumentierten Beenden-Verfahren starten.
2. In der aktiven AAC-Sitzung FocusLock öffnen. Eine Testaufgabe per Code starten. Quellenansicht, Editor, gespeicherte Recherche, Hinweise und eine Abgabe mit fiktiven Daten prüfen.
3. Versuchen, Safari, einen weiteren Browser, eine externe KI-App und den Finder zu öffnen. Die Gerätesperre gilt für diesen Test erst als bestanden, wenn diese Programme während der Session unzugänglich bleiben und der Fokuswechsel zur freigegebenen FocusLock-App funktioniert.
4. FocusLock während einer Testaufgabe beenden und erneut öffnen. Prüfen, ob die Gerätesperre aktiv bleibt und der Entwurf erhalten ist. Anschliessend SEB über den vorgesehenen Aufsichtsweg beenden und den normalen Desktop prüfen.

Ergebnisse zusammen mit macOS-Version, SEB-Version, FocusLock-Build und verwendetem AAC-Modus festhalten. Der bestehende Fokusmodus in FocusLock ist für Aufgaben ohne Gerätesperre vorgesehen.

## Weitere technische Optionen

Sollte der SEB-Gerätetest am Betrieb der Electron-Hilfsprozesse scheitern, ist eine eigene AAC-Integration der macOS-App ein separater Ansatz. Dafür braucht der App-Herausgeber Apples Assessment-Entitlement. Auf verwalteten Windows-Geräten lässt sich die Desktop-App als Shell starten. Die Beschränkung weiterer Apps benötigt zusätzlich eine freigegebene Anwendungsrichtlinie. [Apple Automatic Assessment Configuration](https://developer.apple.com/documentation/automaticassessmentconfiguration) · [Microsoft Shell Launcher](https://learn.microsoft.com/en-us/windows/configuration/shell-launcher/)
