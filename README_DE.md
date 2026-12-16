# Hypex Minecraft Launcher

**Version 0.1.1 · Windows x64 · Entwicklungsfassung**

Hypex ist ein unabhängiger Launcher für Minecraft Java Edition mit Profilen, Fabric und Modrinth-Modsuche. Das Projekt verwendet Electron als Desktop-Hülle und EML Lib für Anmeldung und Minecraft-Start.

> Hypex ist kein offizielles Produkt von Mojang Studios oder Microsoft. Minecraft wird nicht mitgeliefert. Zum Spielen ist ein gültiges Minecraft-Java-Konto erforderlich.

## Du möchtest nur Hypex benutzen?

Du brauchst Node.js **nicht**, um eine fertige Hypex-Setup-Datei auszuführen. Der Installer muss zuerst einmal gebaut werden. Das geht entweder lokal mit Node.js oder ohne Node.js auf deinem PC über GitHub Actions.

**Der einfache Weg ohne Node.js:** Folge der Datei [`BUILD_WITH_GITHUB.md`](BUILD_WITH_GITHUB.md). GitHub baut den Windows-Installer auf einem eigenen Windows-Rechner und stellt ihn anschließend als Download bereit.

## Voraussetzungen für den fertigen Launcher

- Windows 10 oder Windows 11 (64 Bit)
- Internetverbindung für Microsoft-Anmeldung, Minecraft-Dateien, Java, Fabric und Modrinth
- Ein gültiges Minecraft-Java-Konto

## Funktionen in dieser Fassung

- Minecraft-Versionen aus dem offiziellen Mojang-Versionsmanifest
- Microsoft-Anmeldung über EML Lib
- Verschlüsselte lokale Kontoablage über Electron `safeStorage`, sofern Windows sichere Speicherung anbietet
- Getrennte PvP-, SMP- und eigene Profile
- Vanilla und Fabric
- Automatischer Java-Download über EML Lib
- RAM-Limit und drei Themes
- Modrinth-Suche für Fabric-Mods passend zur Minecraft-Version
- Download erforderlicher Mod-Abhängigkeiten
- Installierte Mods anzeigen und entfernen
- Hypex-Appsymbol und Windows-Installer-Konfiguration

## Windows-Installer ohne Node.js auf deinem PC bauen

1. Erstelle ein GitHub-Repository und lade den Inhalt dieses Projektordners hoch.
2. Achte darauf, dass der versteckte Ordner `.github` mit hochgeladen wird.
3. Nach dem Hochladen startet der Workflow **Build Hypex for Windows** automatisch.
4. Öffne im Repository den Reiter **Actions**.
5. Öffne den neuesten erfolgreichen Workflow-Lauf.
6. Lade im Bereich **Artifacts** die Datei `Hypex-Launcher-Windows-Setup` herunter und entpacke sie.
7. Starte die darin enthaltene `Hypex-Launcher-Setup-0.1.1-x64.exe`.

Eine bebilderte Schritt-für-Schritt-Anleitung steht in [`BUILD_WITH_GITHUB.md`](BUILD_WITH_GITHUB.md).

## Lokaler Start oder lokaler Build (optional)

Nur wenn du selbst am Quellcode arbeiten oder den Installer lokal erstellen möchtest, brauchst du Node.js (Version 24 wird für den Build-Workflow verwendet).

Entwicklungsstart:

```powershell
npm install
npm run dev
```

Syntaxprüfung:

```powershell
npm run check
```

Windows-Installer erstellen:

```powershell
npm install
npm run dist
```

Der Installer liegt anschließend im Ordner `release`.

## Datenspeicherung

Einstellungen und Profilnamen liegen im Electron-Ordner `userData`. Das Microsoft-Konto wird als `account.bin` über `safeStorage` verschlüsselt gespeichert, wenn die sichere Speicherung verfügbar ist. Minecraft-Profile liegen im Benutzerverzeichnis unter `.HypexLauncher`.

## Vor einer öffentlichen Veröffentlichung

- Die App muss auf echten Windows-PCs und mit verschiedenen Minecraft-Versionen und Fabric-Modkombinationen getestet werden.
- Microsoft-Token-Aktualisierung und Abmeldung müssen praktisch getestet werden.
- Der GitHub-Actions-Build ist vorbereitet, aber ein erfolgreicher Installer-Build wurde in dieser Umgebung noch nicht ausgeführt.
- Für die Veröffentlichung müssen Datenschutz, Lizenztexte, Support, Signierung der Windows-App und die jeweils geltenden Nutzungsbedingungen geprüft werden.
- Mod-Dateien sollten vor der Installation auf Kompatibilität, Berechtigungen und Projektlizenz geprüft werden.
- Bei einer kommerziellen Nutzung müssen deine Eltern bei Verträgen, Konten und geschäftlichen Schritten eingebunden werden.

## Technische Dokumentation

- EML Lib: https://github.com/Electron-Minecraft-Launcher/EML-Lib
- EML MicrosoftAuth: https://emlproject.com/docs/v2/eml-lib-and-launcher/api-reference/microsoftauth
- EML Launcher: https://emlproject.com/docs/v2/eml-lib-and-launcher/api-reference/launcher
- Mojang Version Manifest: https://piston-meta.mojang.com/mc/game/version_manifest_v2.json
- Fabric Meta: https://meta.fabricmc.net/
- Modrinth API: https://docs.modrinth.com/
- electron-builder Windows / NSIS: https://www.electron.build/v26/docs/nsis/

EML Lib ist laut Projekt unter MIT lizenziert. Die EML-Projektseite stellt klar, dass sie nicht mit Mojang Studios, Microsoft oder OpenJS verbunden ist.
