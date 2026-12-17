# Hypex Launcher 0.3.1

Windows-Minecraft-Java-Launcher auf Basis von Electron.

## Enthaltene Funktionen

- Microsoft-Anmeldung über das Auth-Fenster der verwendeten Launcher-Bibliothek.
- Minecraft-Instanzen mit eigenem Namen, Minecraft-Version und Vanilla-/Fabric-Auswahl.
- Speicherung der Instanzen und Einstellungen im lokalen Hypex-Benutzerordner.
- Modrinth-Suche für Fabric-Mods, Ressourcenpakete und Shader.
- Download und Verwaltung von `.jar`-Mods sowie `.zip`-Ressourcenpaketen und Shaderpacks.
- Import eigener Dateien über einen Windows-Dateiauswahldialog.
- Automatische Update-Prüfung in installierten Windows-Versionen. Updates werden heruntergeladen; nach dem Download werden die Release-Notizen angezeigt. Die Installation erfolgt beim Neustart oder beim nächsten Beenden von Hypex.

## Aktuelle Grenzen dieser Version

- Als Client-Loader werden derzeit Vanilla und Fabric unterstützt. Forge, NeoForge und Quilt sind noch nicht integriert.
- Mods aus Modrinth werden in dieser Version für Fabric-Instanzen gesucht. Ressourcenpakete und Shader können unabhängig vom Loader hinzugefügt werden.
- Paper ist eine Minecraft-Server-Software und kein Client-Modloader. Eine Paper-Serververwaltung ist deshalb eine separate spätere Funktion.
- Für Shaderpacks wird im Spiel ein passender Grafik-Loader wie Iris benötigt. Hypex installiert Iris in dieser Version nicht automatisch.
- Das Update-System unterstützt Windows-Installer (NSIS) und öffentliche GitHub-Releases.

## Lokal starten

Voraussetzung für Entwickler: Node.js 22 und npm.

```bash
npm install
npm run check
npm run dev
```

## Windows-Installer über GitHub Actions erstellen

1. Lade den Inhalt dieses Projektordners in das Root-Verzeichnis deines GitHub-Repositories hoch. Nicht nur die ZIP-Datei hochladen.
2. Öffne den Tab **Actions** und starte **Build Hypex Launcher** mit **Run workflow**.
3. Ein manueller Lauf erstellt einen Test-Build. Die Dateien stehen anschließend unter **Artifacts** als `Hypex-Launcher-Windows` bereit.

## Eine veröffentlichte Version mit Auto-Updates bereitstellen

1. Erhöhe in `package.json` die Versionsnummer, z. B. von `0.3.1` auf `0.3.2`.
2. Übertrage die geänderten Dateien in das GitHub-Repository.
3. Öffne **Releases** und erstelle eine neue Veröffentlichung mit passendem Tag, z. B. `v0.2.1`.
4. Klicke **Publish release**. Dadurch startet der Release-Workflow.
5. Der Workflow erstellt den Windows-Installer und veröffentlicht die vom Update-System benötigten Dateien einschließlich `latest.yml` als Release-Anhänge.

Der Workflow verwendet dafür das kurzlebige `GITHUB_TOKEN` von GitHub Actions. Es wird kein persönlicher Token im Launcher gespeichert.

Wichtig: Das erste Release mit diesem Update-System kann von einer zuvor installierten Version 0.1.1 noch nicht automatisch erkannt werden, da diese alte Version noch keinen Update-Code enthält. Für bestehende Nutzer muss Version 0.3.0 zunächst einmal manuell installiert werden. Ab dann können spätere Releases automatisch erkannt werden.

## Sicherheits- und Kompatibilitätshinweise

- Dateien werden in der ausgewählten Instanz in die passenden Ordner `mods`, `resourcepacks` oder `shaderpacks` kopiert.
- Zulässige Upload-Dateien: `.jar` für Mods sowie `.zip` für Ressourcenpakete und Shaderpacks.
- Die Dateigröße wird auf 500 MB begrenzt.
- Modrinth-Dateien werden nur von `https://cdn.modrinth.com` geladen.
- Der Launcher ist ein unabhängiges Community-Projekt und steht nicht in Verbindung mit Mojang oder Microsoft.


## Skin-Studio (0.3.0)
- Suche nach Minecraft-Spielernamen und lade deren aktuellen Skin aus den Mojang-Profilinformationen.
- Importiere eine PNG-Datei, bemale einzelne Pixel im 64×64-Raster, nutze den Radierer und exportiere den Skin als PNG.
- Zum Übernehmen öffnet Hypex die offizielle Minecraft-Skin-Seite. Die Kontoänderung wird dort vom Nutzer bestätigt.
- Hinweis: Der Editor bearbeitet die 64×64-Skin-Textur. Eine drehbare 3D-Vorschau und direkter Skin-Upload über Microsoft-Konto sind in dieser Version noch nicht enthalten.


## Hypex 0.3.1 – Admin-Center und Online-Anzeige

- Admin-Center wird für ein angemeldetes Minecraft-Konto angezeigt, dessen verifizierter Name mit einem kleingeschriebenen `j` beginnt.
- Im Admin-Center können lokale Rollen (Spieler, Creator, Supporter, Admin) vergeben und wieder entfernt werden. Diese Rollen werden aktuell nur auf dem jeweiligen PC gespeichert.
- Oben rechts gibt es eine Live-Online-Anzeige. Für eine gemeinsame Zahl muss der Präsenz-Server aus `presence-server/` auf einem HTTPS-fähigen Node-Host betrieben werden. Alle Launcher müssen dieselbe Server-Adresse in den Einstellungen verwenden.
- Die Online-Zahl zählt aktive Hypex-Launcher-Installationen mit Heartbeat, nicht Minecraft-Spieler auf Servern.

**Hinweis zur Alpha:** Die kleingeschriebene-j-Regel ist die gewünschte vorläufige Admin-Regel. Vor einem öffentlichen Creator-/Rechtesystem sollte die Berechtigung serverseitig an eine festgelegte Minecraft-UUID gebunden werden; der Präfix allein ist keine sichere dauerhafte Identität. Rollen und Freigaben sind noch nicht cloud-synchronisiert.
