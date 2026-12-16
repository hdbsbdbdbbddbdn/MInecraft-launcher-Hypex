# Windows-Installer ohne Node.js auf deinem PC bauen

Du musst Node.js **nicht** auf deinem eigenen Rechner installieren, wenn du den Installer über GitHub Actions bauen lässt. GitHub startet dafür einen Windows-Build-Rechner, auf dem Node.js nur während des Builds verwendet wird.

## Einmalige Einrichtung

1. Melde dich auf GitHub an oder erstelle mit Unterstützung deiner Eltern ein Konto.
2. Erstelle ein neues Repository mit dem Namen `hypex-minecraft-launcher`. Für private Tests kannst du es auf **Private** stellen.
3. Entpacke die Hypex-Projekt-ZIP vollständig auf deinem PC.
4. Öffne das Repository auf GitHub und wähle **Add file → Upload files**.
5. Lade den Inhalt des entpackten Projektordners hoch. Wichtig: Der Ordner `.github` muss mit hochgeladen werden. Wenn Windows ihn versteckt, aktiviere im Explorer **Ansicht → Einblenden → Ausgeblendete Elemente**.
6. Bestätige unten mit **Commit changes**. Der Build startet nach dem Hochladen auf dem Branch `main` automatisch.

## Installer herunterladen

1. Öffne im Repository den Reiter **Actions**.
2. Wähle links **Build Hypex for Windows**.
3. Öffne den neuesten erfolgreichen Lauf mit grünem Haken.
4. Scrolle zum Bereich **Artifacts**.
5. Lade `Hypex-Launcher-Windows-Setup` herunter und entpacke diese ZIP.
6. Darin liegt `Hypex Launcher Setup ... .exe`. Starte sie, um Hypex zu installieren.

Falls der Workflow nicht startet, öffne **Actions** und bestätige gegebenenfalls **I understand my workflows, go ahead and enable them**. Danach kannst du **Build Hypex for Windows → Run workflow** auswählen.

## Falls ein Build fehlschlägt

Öffne den fehlgeschlagenen Lauf im Reiter **Actions**, klicke den roten Schritt an und kopiere die Fehlermeldung. Teile keine Microsoft-Passwörter, Zugriffstoken oder privaten Schlüssel.

## Datenschutz-Hinweis

Der Workflow baut das Programm aus den Dateien in diesem Repository. Verwende für Tests keine echten Zugangsdaten oder Token im Quellcode. Das Microsoft-Konto wird erst später im laufenden Launcher über das offizielle Anmeldefenster verbunden.
