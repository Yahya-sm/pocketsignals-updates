# PocketSignals – Projekt für einen neuen PC / neuen Chat

Stand: **Version 1.0.243** (29.11.2026). Signal-App für PocketOption: Windows-Programm (Electron) und Android-App,
beide mit derselben JavaScript-Engine. **Nur Signale – keine automatischen Trades.**

## Was im Ordner ist

| Ordner / Datei | Inhalt |
|---|---|
| `src/` | Engine: Verbindung zu PocketOption, Strategien, Radar, Muster, Updater, lokaler Server |
| `ui/` | Oberfläche für PC und Handy |
| `android/` | Android-App (Java), **ohne** Signierschlüssel |
| `tools/` | Build-, Test- und Release-Skripte |
| `main.js`, `preload.js`, `package.json` | Electron-Programm für den PC |
| `CLAUDE.md` | **Ausführliche Notizen für Claude**: Aufbau, Fallstricke, alle Änderungen bis heute |
| `meine-einstellungen/settings.json` | Deine Einstellungen von diesem PC (ohne Sitzung, ohne Passwörter) |

## Was absichtlich NICHT drin ist

- `.github-token` (GitHub-Zugang für Releases) – neu anlegen, siehe unten.
- `android/signal-app.keystore` (Signierschlüssel der APK) – liegt auf diesem PC und als Secret `APK_KEYSTORE_B64` auf GitHub.
  **Nie verlieren und nie den Paketnamen `com.signalapp.mobile` ändern**, sonst lassen sich Handy-Updates nicht mehr installieren.
- `data/` (Signale, Sitzungen, OTC-Aufzeichnungen), PocketOption-Sitzung, `.env`.
- `node_modules/`, `build-pc/`, `updates/`, fertige `.exe` / `.apk` / `.zip` – werden neu gebaut.

## Einrichten auf dem neuen PC

**Du musst nur:** den Ordner entpacken (z. B. nach `Dokumente\signal-app\app`), Claude in diesem Ordner öffnen und den
Text unten einfügen. Node.js, `npm install` und die Tests erledigt Claude selbst (Abschnitt „Einrichtung durch die KI“).

Für Releases später: eine Datei `.github-token` mit einem GitHub-Token (Rechte: repo) in den Ordner legen.
Repository: `Yahya-sm/pocketsignals-updates`. Jeder Push auf `main` = neue Version (Build läuft auf GitHub).

## Einrichtung durch die KI (Anweisung an Claude)

Claude, bitte führe diese Schritte selbst aus, prüfe nach jedem Schritt das Ergebnis und erkläre dem Nutzer kurz auf Russisch,
was passiert ist. Bei Windows-Abfragen (Administratorrechte, UAC) den Nutzer bitten, auf „Ja“ zu klicken.

1. **Prüfen, was schon da ist:** `node -v`, `npm -v`, `git --version`.
2. **Node.js installieren, falls es fehlt** (LTS, mindestens Version 20):
   `winget install --id OpenJS.NodeJS.LTS -e --accept-source-agreements --accept-package-agreements`
   Danach ein neues Terminal öffnen bzw. PATH neu laden und `node -v` erneut prüfen.
   Falls `winget` fehlt: den Nutzer bitten, Node.js LTS von https://nodejs.org zu installieren.
3. **Git installieren, falls es fehlt** (wird nicht zwingend gebraucht, ist aber praktisch):
   `winget install --id Git.Git -e --accept-source-agreements --accept-package-agreements`
4. **Abhängigkeiten im Projektordner installieren:** `npm install`
   (lädt Electron und `ws`; dauert einige Minuten, braucht Internet).
5. **Testen, ob alles läuft:**
   - `node --check` auf `src/*.js` und `ui/*.js`
   - `node tools/build-mobile.js`
   - `node tools/test-bundle.js` → erwartet: `strategies: 38` und `switch script ok: true`
6. **Optional die Oberfläche ansehen:** `node tools/serve-mobile.js` starten (Port 7790) und im Browser öffnen.
   Oder das PC-Programm aus dem Quellcode starten: `node_modules\electron\dist\electron.exe .`
7. **Was der Nutzer selbst tun muss** (Claude darf das nicht für ihn erledigen):
   - eine Datei `.github-token` mit seinem GitHub-Token in den Projektordner legen (nur für Releases);
   - sich in PocketOption selbst anmelden (Passwort gibt nur der Nutzer ein, am besten Demo-Konto);
   - den Signierschlüssel `signal-app.keystore` nur selbst kopieren, falls lokal APKs gebaut werden sollen (Releases auf GitHub brauchen ihn nicht).

Fertig ist die Einrichtung, wenn Schritt 5 ohne Fehler durchläuft.

## Text für den neuen Chat mit Claude

Kopiere das in den neuen Chat (Arbeitsordner = der entpackte Projektordner):

> Das ist mein Projekt PocketSignals (Signal-App für PocketOption, PC + Android). Lies zuerst `START-HIER.md` und
> `CLAUDE.md` komplett – dort stehen Aufbau, Regeln und alle bisherigen Änderungen. Aktueller Stand: Version 1.0.243.
> **Richte zuerst alles selbst ein** nach dem Abschnitt „Einrichtung durch die KI“ in `START-HIER.md` (Node.js, Git,
> `npm install`, Test) und sag mir danach, was geklappt hat und was ich noch tun muss (z. B. `.github-token`).
> Regeln: nur Signale, keine automatischen Trades; keine Sitzungen, Schlüssel, `.github-token`, `*.keystore`, `data/`
> veröffentlichen; vor jeder Änderung eine Sicherung machen; vor jedem Release mich fragen; meine Einstellungen nur mit
> meiner Zustimmung ändern. Antworte auf Russisch, einfach erklärt.
> Release-Ablauf: `node --check` auf geänderte Dateien → `node tools/build-mobile.js; node tools/test-bundle.js` →
> `node tools/github-sync.js "<Nachricht>"` → `node tools/watch-build.js` → APK aus dem GitHub-Release laden.

## Einstellungen übernehmen (optional)

In der App: **Einstellungen → Import** und `meine-einstellungen/settings.json` wählen.

## Offene Punkte zum Zeitpunkt der Übergabe

- PocketSignals auf diesem PC (`C:\Program Files\PocketSignals`) blieb bei 1.0.202 – das Online-Update meldete „aktuell“,
  installierte aber nichts. Auf einem neuen PC am besten frisch installieren:
  https://github.com/Yahya-sm/pocketsignals-updates/releases/download/installer/PocketSignals-Setup.exe
  (danach „Einstellungen → Update“ auf 1.0.243).
- Strategien zeigen auf der Historie bisher alle etwa 50 % – nichts davon ist ein bewiesener Vorteil.
