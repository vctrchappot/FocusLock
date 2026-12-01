# FocusLock Pilotprobe für Phase 3

Die Probe zeigt, ob eine Lehrperson selbstständig eine Aufgabe veröffentlichen und eine Abgabe wiederfinden kann. Eine zweite Person übernimmt die Rolle der Lernenden. Für die lokale Probe reichen ein Mac, zwei Rollen und fiktive Namen. Plane rund 25 Minuten ein.

## Lokale Umgebung vorbereiten

Docker muss laufen. Die Befehle aus dem Projektverzeichnis ausführen. [Supabase CLI](https://supabase.com/docs/guides/local-development/cli/getting-started)

```bash
pnpm install
pnpm db:start
pnpm exec supabase migration up --local
pnpm setup:local
```

In zwei Terminals die Web-Verwaltung und den Desktop-Client starten.

```bash
pnpm --filter @focuslock/web dev --webpack
```

```bash
env -u ELECTRON_RUN_AS_NODE pnpm dev
```

Die Web-Verwaltung ist unter `http://127.0.0.1:3000` erreichbar. Der Desktop-Client zeigt die Eingabe für den Sitzungscode. Die Probe auf einem zweiten Gerät benötigt eine für beide Geräte erreichbare Umgebung.

## Aufgabe vorbereiten

1. Ein Lehrpersonenkonto und die Organisation **Pilotschule** anlegen.
2. Unter **Arbeitsbereiche** die Vorlage **Recherche mit Wikipedia** verwenden. Den Arbeitsbereich **Zwei Quellen zur Industrialisierung** nennen.
3. Unter **Zeitgesteuerte Hinweise** einen Hinweis ab Minute 1 hinzufügen. Titel etwa **Quellen vergleichen**, Text etwa **Untersuche, welche Frage jede Quelle beantwortet.**
4. Den Arbeitsbereich veröffentlichen. Unter **Klassen** die **Pilotklasse** anlegen und ihr den veröffentlichten Arbeitsbereich als Aufgabe zuweisen.
5. Den Sitzungscode an die zweite Person weitergeben. Die Aufgabe lautet, zwei kurze Aussagen zur Industrialisierung in eigenen Worten zu schreiben und mindestens eine Quelle anzugeben.

## Aufgabe bearbeiten und abgeben

1. Den Code im Desktop-Client eingeben und der Sitzung beitreten. Im Bereich **Hinweise** prüfen, ob der Hinweis zunächst gesperrt ist. Die Ansicht geöffnet lassen, bis der Hinweis erscheint.
2. In der vorgesehenen Website recherchieren. Unter **Recherche** eine Seite als Quelle merken und eine eigene Notiz speichern.
3. Den eigenen Text im Dokumenteditor schreiben. Unter **Dokument abgeben** einen fiktiven Namen eingeben, eine Quelle auswählen und die Abgabe bestätigen.
4. In der Web-Verwaltung die Aufgabe unter **Klassen** öffnen. Die Abgabe der Testperson enthält den Text und die ausgewählte Quelle.
5. Für einen weiteren Durchlauf eine neue Aufgabe mit neuem Code erstellen. Pro Installation und Dokument ist innerhalb einer Aufgabe eine verbindliche Abgabe möglich.

## Beobachtungen festhalten

Lass die Testpersonen die Aufgaben zunächst selbst lösen. Halte pro Stolperstelle fest, welche Aktion sie versucht haben, was sie erwartet haben und wie die Anwendung reagierte. Frage am Ende, ob der Zeitpunkt des Hinweises verständlich war und ob klar war, welche Quellen mit der Abgabe übertragen wurden.

Die Probe ist gelungen, wenn die Lehrperson eine Aufgabe mit gültigem Code veröffentlicht, die zweite Person eine Abgabe mit einer Quelle abschickt und die Lehrperson diese ohne Hilfe wiederfindet. Der Fokusmodus begrenzt Zugriffe innerhalb des Workspaces. Die Kontrolle anderer Apps auf dem Gerät gehört zur geplanten Gerätesperre in Phase 4. [Technische Grenzen](../security/limitations.md)

## Automatisierte Vorprüfung

Der lokale Supabase-Stack und die Konfiguration aus dem ersten Abschnitt müssen bereitstehen. Beende eventuell laufende Web-Entwicklungsserver auf Port 3000, damit Playwright den Produktionsbuild startet.

```bash
pnpm --filter @focuslock/e2e-tests exec playwright install chromium
pnpm lint
pnpm test:pilot
```

`test:pilot` prüft die Datenbankfunktionen, baut die Apps und testet den Web- und Desktop-Ablauf mit Beispieldaten. Die Web-Tests erzeugen fiktive Organisationen und Aufgaben im lokalen Stack.
