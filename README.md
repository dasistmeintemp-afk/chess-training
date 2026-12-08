# ♞ Schachtrainer – offline, mit Stockfish

Ein Schachtrainer im Stil von chess.com, der **komplett offline** auf dem Handy läuft.
Technisch ist es eine *Progressive Web App* (PWA): Du öffnest sie einmal im Browser,
installierst sie auf dem Startbildschirm, und danach läuft sie wie eine normale App –
ohne Internet. Die Engine (Stockfish 19) rechnet direkt auf dem Gerät.

## Funktionen

| Bereich | Was es kann |
|---|---|
| **Spielen** | 12 Computergegner von 250 bis 3200 Elo, Farbe wählbar, optional mit Uhr (3+2 bis 30 Min), Zurücknehmen, Remis anbieten, Aufgeben. Partien werden automatisch gespeichert und können fortgesetzt werden. |
| **🎓 Coach-Modus** | Wähle vor der Partie eine **Eröffnung** (z. B. Italienisch, Sizilianisch, Londoner System). Der Computer folgt der Linie, und der Coach zeigt dir jeden Buchzug mit **ausführlicher Erklärung, warum er richtig ist**. Nach der Eröffnung zeigt er den besten Zug laut Stockfish mit Pfeil, Begründung in Worten („entwickelt eine Figur“, „Gabel“, „deckt den bedrohten Läufer“ …) und dem Plan. Jeder deiner Züge wird sofort bewertet; bei Fehlern kannst du zurücknehmen. Er warnt auch vor bedrohten Figuren und erklärt die Züge des Gegners. |
| **🔍 Partieanalyse** | Tiefe Analyse jedes Zuges: Genauigkeit in %, geschätzte Spielstärke, Bewertungsgraph, Klassifizierung (Brillant, Großartig, Bester Zug, Exzellent, Gut, Buchzug, Ungenauigkeit, Fehler, Verpasst, Patzer). Zu jedem Zug: Erklärung, besserer Zug, beste Variante zum Durchklicken, „Warum schlecht?“ (gegnerische Widerlegung) und **„Nochmal versuchen“**. |
| **🎯 Fehler-Training** | Deine Fehler aus analysierten Partien landen automatisch hier und werden mit Wiederholung in wachsenden Abständen geübt (wie Karteikarten). |
| **🧩 Puzzles** | Taktikaufgaben mit eigener Wertung (Elo), Themenfilter (Matt in 1/2/3, Gabel, Opfer, Endspiel …), Hinweise und Lösung. Die Aufgaben wurden mit Stockfish erzeugt und geprüft. |
| **⚡ Puzzle-Rush** | 3 Minuten, so viele Puzzles wie möglich, immer schwerer, 3 Leben. |
| **📖 Eröffnungstrainer** | 18 Eröffnungen mit Erklärung zu jedem Zug. Modus „Lernen“ (mit Pfeil) und „Üben“ (aus dem Gedächtnis), für Weiß oder Schwarz, mit Sternen für fehlerfreie Durchgänge. |
| **♚ Endspiel-Training** | 12 Lehrstellungen (Damen-/Turmmatt, Opposition, Lucena, Philidor, Läufer+Springer …) gegen volle Engine-Stärke. |
| **🔬 Analysebrett** | Freies Brett mit Live-Engine (3 Varianten), FEN/PGN-Import, Eröffnungserkennung. |
| **📈 Statistik** | Bilanz, Genauigkeit pro Partie, Verlauf der Puzzle-Wertung, Verteilung deiner Zugqualität, Bilanz pro Gegner, Tages-Serie. |
| **Sonstiges** | Modernes Design mit Hell-/Dunkel-Modus, Tab-Leiste und flüssigen Übergängen, Vibration bei Zügen (Android), deutsche Notation (S, L, T, D, K), 5 Brettfarben, Töne, Backup-Export/-Import, alle Daten bleiben auf dem Gerät. |

## Installation

> **Wichtig:** Damit das Handy die App *installieren* und *offline* nutzen kann, muss sie
> einmal über **HTTPS** geladen werden (Browser-Regel für Service Worker).
> Über reines `http://192.168.x.x` läuft die App zwar im Browser, aber nicht offline.

### Variante A: Auf deinem Unraid-Server (Docker)

**A0 – ein Befehl (empfohlen):** In der Unraid-Weboberfläche oben rechts das Terminal (`>_`) öffnen und einfügen:

```bash
curl -fsSL https://raw.githubusercontent.com/dasistmeintemp-afk/chess-training/main/deploy/unraid-install.sh | bash
```

Das Skript lädt die App nach `/mnt/user/appdata/schachtrainer`, legt eine Unraid-Vorlage an und startet
den Container `schachtrainer` (nginx) auf Port 8088 – er erscheint ganz normal im Docker-Tab mit Icon und WebUI-Link.
Für ein Update denselben Befehl erneut ausführen. Anderer Port: `… | PORT=8090 bash`.

**A1 – ohne Kommandozeile (über die Unraid-Oberfläche):**

1. Dieses Repository als ZIP herunterladen und den Inhalt nach
   `/mnt/user/appdata/schachtrainer/` kopieren (so dass dort `index.html` liegt).
2. In Unraid: **Docker → Add Container**
   - Name: `schachtrainer`
   - Repository: `nginx:alpine`
   - **Add another Path**: Container Path `/usr/share/nginx/html`, Host Path `/mnt/user/appdata/schachtrainer`, Access Mode *Read Only*
   - **Add another Port**: Container Port `80`, Host Port `8088`
3. Anwenden. Die App ist nun unter `http://<unraid-ip>:8088` erreichbar.

**A2 – mit Docker Compose** (z. B. Plugin „Docker Compose Manager“ oder per SSH):

```bash
git clone https://github.com/dasistmeintemp-afk/chess-training.git /mnt/user/appdata/schachtrainer
```

```bash
cd /mnt/user/appdata/schachtrainer && docker compose up -d --build
```

Updates später mit `git pull` und erneut `docker compose up -d --build`.

**HTTPS dazu (eine der Möglichkeiten):**

- **Tailscale (am einfachsten, nur für dich):** Tailscale-Plugin auf Unraid installieren,
  auf dem Handy die Tailscale-App. Dann auf dem Server
  `tailscale serve --bg 8088` – die App ist unter `https://<server-name>.<dein-tailnet>.ts.net`
  mit gültigem Zertifikat erreichbar, auch unterwegs.
- **Nginx Proxy Manager / SWAG** mit eigener Domain und Let's-Encrypt-Zertifikat,
  Ziel `http://<unraid-ip>:8088`.

### Variante B: GitHub Pages (ganz ohne Server)

Das Repository enthält einen Workflow, der die App über GitHub Pages veröffentlicht
(kostenlos, HTTPS). Einmalig: auf GitHub **Settings → Pages → Source: GitHub Actions**
einstellen und den Code auf `main` bringen. Danach ist die App unter
`https://dasistmeintemp-afk.github.io/chess-training/` erreichbar. Nach dem ersten
Öffnen und Installieren braucht sie kein Internet mehr.

### Auf dem Handy installieren

1. Die HTTPS-Adresse im Browser öffnen und kurz warten (die Engine, ca. 2 MB, wird gespeichert).
2. **Android (Chrome):** Menü ⋮ → „App installieren“ bzw. „Zum Startbildschirm hinzufügen“.
   **iPhone (Safari):** Teilen-Symbol → „Zum Home-Bildschirm“.
3. Fertig – die App startet im Vollbild und funktioniert offline.

Tipp: In den Einstellungen gibt es „Backup exportieren“, um Partien und Fortschritt zu sichern.

## Entwicklung

Reine statische Dateien, kein Build-Schritt nötig.

```bash
npm install
```

```bash
npm run serve
```

- `npm run vendor` – kopiert chess.js, chessground und Stockfish aus `node_modules` in die App
- `npm run puzzles -- 100 1` – erzeugt neue Puzzles (100 Selbstpartien, Worker 1), danach
  `node tools/generate-puzzles.mjs merge`
- `npm run check-data` – prüft Eröffnungen, Endspiele und Puzzles auf legale Züge

Nach Änderungen an Dateien die `VERSION` in `sw.js` erhöhen, damit installierte Apps das Update laden.

### Aufbau

```
index.html, sw.js, manifest.webmanifest   App-Hülle, Offline-Cache
js/engine.js      Stockfish im Web Worker (UCI), Bewertungs-Hilfen
js/analysis.js    Partieanalyse, Zugklassifizierung, Genauigkeit, Erklärungen
js/explain.js     Zugbeschreibung in Worten (Taktikmotive, Entwicklung …)
js/openings.js    Eröffnungsdatenbank mit Erklärung zu jedem Zug
js/bots.js        Computergegner (250–3200)
js/views/*        Bildschirme (Spiel, Analyse, Puzzles, Trainer …)
tools/            Puzzle-Generator und Datenprüfung (Node.js)
```

## Lizenzen

- [Stockfish](https://stockfishchess.org/) / [stockfish.js](https://github.com/nmrugg/stockfish.js) – GPLv3
- [chessground](https://github.com/lichess-org/chessground) – GPLv3 (Figuren „cburnett“: CC BY-SA 3.0 / GPLv2+)
- [chess.js](https://github.com/jhlywa/chess.js) – BSD-2-Clause

Dieses Projekt steht daher ebenfalls unter der **GPL-3.0-or-later**.
