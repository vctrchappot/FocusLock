# FocusLock Gerätesperre auf macOS

Für den ersten Gerätetest ist FocusLock als erlaubte Drittanbieter-App in **SEB mit AAC Multi-App Assessment Mode** vorgesehen. Die aktuellen SEB-Release-Notes dokumentieren diesen Modus ab SEB 3.4 auf macOS 12 oder neuer. Die Freigabe erfolgt über die App-Kennung und Identität der signierten Anwendung. Ob der komplette Electron-Workspace und seine Hilfsprozesse in einer aktiven SEB-Sitzung funktionieren, ist die offene Geräteprüfung. [SEB Release Notes](https://safeexambrowser.org/macosx/mac_release_notes_en.html) · [Apple Assessment Applications](https://developer.apple.com/documentation/automaticassessmentconfiguration/aeassessmentapplication)

## FocusLock für den Gerätetest paketieren

Der macOS-Build erzeugt eine App mit der Bundle-ID `org.focuslock.desktop`. Er verpackt die gebündelte Anwendung und die explizit gewählte öffentliche Client-Konfiguration in `app.asar`. Die Electron Fuses erzwingen den Start aus dem Archiv, prüfen seine Integrität und schalten den Node-Modus, die Node-Inspektor-Argumente und `NODE_OPTIONS` für das Bundle ab. Electron Packager erstellt das Bundle und signiert es nach dem Setzen der Fuses. [Electron Packager](https://electron.github.io/packager/main/) · [Electron Fuses](https://www.electronjs.org/docs/latest/tutorial/fuses)

Für eine lokale Probe mit laufendem Supabase-Stack die bestehende öffentliche Entwicklungskonfiguration explizit auswählen.

```bash
pnpm --filter @focuslock/desktop package:macos --client-config resources/client-config.local.json
```

Der Befehl gibt den Pfad zur `FocusLock.app` unter `apps/desktop/dist/macos` aus. Optional kann `--electron-zip-dir` auf ein Verzeichnis mit dem passenden Electron-Release-Archiv zeigen. Der lokale Paketbuild verwendet eine Ad-hoc-Signatur ohne Hardened Runtime.

## Notarisierten Testbuild erstellen

Der Testbuild benötigt eine Signieridentität vom Typ **Developer ID Application** im Schlüsselbund und ein mit `xcrun notarytool store-credentials` angelegtes Schlüsselbundprofil. Verwende eine öffentliche Client-Konfiguration mit einer vom Testgerät erreichbaren Backend-URL. [Apple Developer ID](https://developer.apple.com/developer-id/) · [Apple Notarisierung](https://developer.apple.com/documentation/security/customizing-the-notarization-workflow/)

```bash
FOCUSLOCK_MAC_SIGN_IDENTITY='Developer ID Application: Name (TEAMID)' \
  pnpm --filter @focuslock/desktop package:macos \
  --client-config /absoluter/pfad/client-config.json \
  --notary-profile focuslock-seb
```

Mit `--notary-profile` reicht Electron Packager den signierten Build bei Apple ein, wartet auf das Ergebnis und heftet das Notarisierungsticket an die App. Der fertige Build erscheint unter `apps/desktop/dist/macos-notarized`. Das lokale Ad-hoc-Bundle liegt weiterhin unter `dist/macos`.

```bash
pnpm --filter @focuslock/desktop verify:macos --notarized
```

Die Prüfung umfasst die Developer-ID-Signatur, das angeheftete Ticket, Gatekeeper und den Starttest. Auf einem separaten Test-Mac empfiehlt Apple, das tatsächlich verteilte Paket zu prüfen. Für den Transfer kann die geprüfte App mit `ditto` archiviert werden. [Apple Paketierung für die Verteilung](https://developer.apple.com/documentation/xcode/packaging-mac-software-for-distribution)

```bash
bundle="apps/desktop/dist/macos-notarized/FocusLock-darwin-$(node -p 'process.arch')/FocusLock.app"
ditto -c -k --keepParent "$bundle" "$(dirname "$bundle")/FocusLock.zip"
```

## Lokale Startprüfung

Beim Start entfernt das paketierte FocusLock die Chromium-Schalter für Remote-Debugging. Der Client verweigert den Start mit ausgewählten Schaltern, die Sandbox, Webseitenisolation, TLS-Prüfung oder Netzwerkauflösung verändern. Der Bündeltest prüft die Signatur, die Abweisung solcher Starts und den Renderer-Start mit geschlossenem Debug-Port und geschlossener Debug-Pipe. GitHub Actions führt ihn im macOS-Job mit einem Ad-hoc-Bundle aus. [Electron CommandLine](https://www.electronjs.org/docs/latest/api/command-line)

Ein installierter Client mit ungültiger oder fehlender Client-Konfiguration zeigt vor der Code-Eingabe einen Hinweis auf die Einrichtung.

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
