# FocusLock Betrieb und Paketierung

Anleitung zum Betrieb der Web-Verwaltung (`@focuslock/web`) mit einer entfernten Supabase-Instanz und zur Erstellung passender Desktop-Clients für macOS, Windows und Linux.

## 1. Datenbank (Supabase) vorbereiten

1. Ein Supabase-Projekt anlegen und die Datenbankmigrationen aus `supabase/migrations/` anwenden:
   ```bash
   pnpm exec supabase link --project-ref <PROJECT_REF>
   pnpm exec supabase db push
   ```
2. Die Projekt-URL (`SUPABASE_URL`, zwingend HTTPS) und den öffentlichen Schlüssel (`SUPABASE_ANON_KEY`, Publishable- oder Legacy-Anon-Key — **niemals** den `service_role`-Key) notieren.

## 2. Ed25519-Signaturschlüssel erzeugen

Veröffentlichte Arbeitsbereiche werden serverseitig mit Ed25519 signiert. Der private Schlüssel liegt ausschliesslich in den Server-Umgebungsvariablen von `@focuslock/web`.

```bash
node -e "
const { generateKeyPairSync } = require('node:crypto');
const { privateKey } = generateKeyPairSync('ed25519');
console.log(privateKey.export({ type: 'pkcs8', format: 'der' }).toString('base64'));
"
```

## 3. Web-Verwaltung (`@focuslock/web`) konfigurieren

Folgende Umgebungsvariablen für den Node.js-/Next.js-Server setzen:

| Variable | Zweck | Öffentlich? |
|---|---|---|
| `SUPABASE_URL` | HTTPS-Adresse des Supabase-Projekts | Ja |
| `SUPABASE_ANON_KEY` | Publishable- oder Anon-Key für Client- und Auth-Zugriffe | Ja |
| `FOCUSLOCK_SIGNING_KEY_ID` | Eindeutige Kennung des aktiven Signaturschlüssels (z. B. `schule-2026`) | Ja |
| `FOCUSLOCK_SIGNING_PRIVATE_KEY` | PKCS#8-DER-Schlüssel in Base64 | **Geheim** |

Build und Start:

```bash
pnpm --filter @focuslock/web build --webpack
pnpm --filter @focuslock/web start
```

Nach dem ersten Login eine Organisation anlegen. Unter **Einstellungen → Desktop-Client konfigurieren** steht danach die fertige öffentliche `client-config.json` zum Herunterladen bereit. Sie enthält ausschliesslich `backend.url`, `backend.anonKey` und `trustedKeys` (öffentlicher Prüfschlüssel).

## 4. Desktop-Client paketieren und prüfen

Die heruntergeladene `client-config.json` direkt in das Bundle des jeweiligen Zielsystems einbetten. Der Build muss auf dem jeweiligen Zielbetriebssystem laufen.

### macOS (SEB / Test-Mac)

Für die lokale Prüfung (Ad-hoc-Signatur):

```bash
pnpm --filter @focuslock/desktop package:macos -- --client-config /pfad/zu/client-config.json
pnpm --filter @focuslock/desktop verify:macos
```

Mit `--archive` erzeugt der Build zusätzlich ein signaturerhaltendes `.zip` (`ditto`), mit `--dmg` ein komprimiertes `.dmg`-Installationsabbild (beide jeweils mit `.sha256`-Prüfsumme). Bei gesetzter `Developer ID Application`-Identität und `--notary-profile` wird auch das `.dmg` signiert, notarisiert und gestapelt. Siehe [Gerätesperre auf macOS](phase-4-geraetesperre.md).

### Windows und Linux

```bash
pnpm --filter @focuslock/desktop package:desktop -- --client-config /pfad/zu/client-config.json --archive
pnpm --filter @focuslock/desktop verify:desktop
```

* **Ausgabe:** `apps/desktop/dist/windows/FocusLock-win32-<arch>/FocusLock.exe` bzw. `apps/desktop/dist/linux/FocusLock-linux-<arch>/FocusLock`. Mit `--archive` entsteht zusätzlich ein verteilbares `.zip` (Windows/macOS) bzw. `.tar.gz` (Linux) samt `.sha256`-Datei.
* **Linux-Sandbox:** Auf Distributionen mit eingeschränkten unprivilegierten User-Namespaces (z. B. Ubuntu 24.04) muss `chrome-sandbox` im Zielverzeichnis `root:root` gehören und Modus `4755` besitzen (`sudo chown root:root chrome-sandbox && sudo chmod 4755 chrome-sandbox`), da FocusLock `--no-sandbox` im paketierten Build verweigert.
* **Electron Fuses:** Auf allen Plattformen sperrt der Build `RunAsNode`, `NODE_OPTIONS`, Node-Inspektor-Argumente und erzwingt das Laden aus `app.asar`. Eingebettete ASAR-Integritätsprüfung ist auf macOS (`Info.plist`) und Windows (PE-Ressourcen) aktiv; auf Linux unterstützt Electron sie nicht.
* **Startprüfung:** `verify:desktop` prüft die gesetzten Fuses, startet die paketierte App mit deaktiviertem Remote-Debugging und verifiziert die Abweisung unsicherer Chromium-Startschalter (`--no-sandbox`, `--disable-web-security`, `--ignore-certificate-errors`, `--proxy-server`, `--host-resolver-rules`).
* **Windows-Gerätesperre:** Für verwaltete Windows-Geräte das Bundle zusätzlich per Authenticode signieren und über Shell Launcher sowie eine Anwendungsrichtlinie (AppLocker / WDAC) einschränken.

## 5. Schlüsselwechsel (Rotation)

1. Neuen Ed25519-Schlüssel mit neuer `FOCUSLOCK_SIGNING_KEY_ID` (z. B. `schule-2027`) erzeugen.
2. Vor der Umstellung eine `client-config.json` mit **altem und neuem** Eintrag in `trustedKeys` an die Clients verteilen.
3. Erst nachdem alle Clients aktualisiert sind, `FOCUSLOCK_SIGNING_KEY_ID` und `FOCUSLOCK_SIGNING_PRIVATE_KEY` am Server umstellen.
