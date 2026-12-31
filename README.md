# ♞ CoaChess – Schach lernen mit Coach, offline mit Stockfish

**CoaChess** ist ein Schachtrainer im Stil von chess.com, der **komplett offline** auf dem Handy läuft.
Technisch ist es eine *Progressive Web App* (PWA): Du öffnest sie einmal im Browser,
installierst sie auf dem Startbildschirm, und danach läuft sie wie eine normale App –
ohne Internet. Die Engine (Stockfish 19) rechnet direkt auf dem Gerät.

## Funktionen

| Bereich | Was es kann |
|---|---|
| **🎯 Trainingsprogramm** | Einstufungstest (Taktik, Wachsamkeit, Wissen, Endspiel), persönliches Ziel, Wochenplan, der sich nach Einstufung und Fehlerprofil richtet, Tagesplan daraus und Wochenbericht mit Vergleich zur Vorwoche. |
| **🧠 Rechnen & Visualisieren** | Lösungen im Kopf berechnen (die Figuren bleiben stehen, Antworten werden nur angesagt) und Zugfolgen im Kopf verfolgen; im Coach-Modus erst Kandidatenzüge nennen und mit der Engine vergleichen. |
| **📚 Mein Repertoire** | Repertoire für Weiß, gegen 1.e4 und gegen 1.d4 mit von Stockfish berechneten Nebenvarianten, Karten-Training in wachsenden Abständen und Partien gegen den Computer aus dem Repertoire. |
| **🧭 Leitplan** | Der Weg zum fehlerarmen Spieler auf einer Seite: **Fehlerquote** (Fehler, Patzer, verpasste Chancen je Partie) mit Ziel je Stufe und Verlauf, die **Einheit für heute** in fester Reihenfolge (20, 40 oder 60 Minuten: Wiederholung, nächster Pfad-Schritt, Sicherheits-Check, Puzzles aus den eigenen Schwächen, eigene Fehler, einmal pro Woche eine ernste Partie mit Auswertung), **Empfehlungen** aus den eigenen Daten (Fehlerursache, Zeitnot, Partiephase, Eröffnung, Taktik-Themen) ein **Spielerprofil** (Stärken und Schwächen in sechs Bereichen aus den eigenen Partien und Übungen, die schwächsten bekommen einen eigenen Block in der Einheit) und ein **Wochenrückblick**. Dazu der **Sicherheits-Check**: Stellung und geplanter Zug – sicher oder Patzer? Bei einem Patzer die Widerlegung selbst finden. |
| **💬 Erklär-Coach** | Fragen zum eigenen Spiel antippen oder eintippen – „Wie stehe ich insgesamt da?“, „Was soll ich als Nächstes üben?“, „Wie mache ich weniger Fehler?“, „Was war mein größter Fehler?“, „Warum verliere ich?“, „Welche Eröffnung liegt mir?“, „Werde ich besser?“ und je Bereich des Spielerprofils. Die Antworten stammen aus den eigenen analysierten Partien und Übungen (keine KI): offline, kostenlos und mit echten Zahlen. |
| **🎓 Lektionen** | 44 Lektionen in 9 Kapiteln – Grundkurs (Grundlagen, Taktik, Mattbilder, Strategie, Endspiel) und Fortgeschrittenen-Kurs (Taktik, Angriff & Verteidigung, Strategie, Endspieltheorie): Erklärungen mit Pfeilen am Brett, Aufgaben zum Selberlösen (gleichwertige Züge erkennt die Engine an, falsche Züge werden erklärt) und Quizfragen. Fortschritt wird gespeichert. **Festigen:** nach 45 Lektionen eine Übungsrunde mit 6 Aufgaben genau zum Thema – echte Puzzles aus der Lichess-Datenbank, für die Strategie-Lektionen Stellungen aus Meisterpartien (2700er), deren Meisterzug Stockfish als klar besten bestätigt, für Patt und falschen Läufer erzeugte, mit der Endspiel-Datenbank geprüfte Aufgaben (`tools/build-strategy-practice.mjs`); alles offline, dazu kommen Aufgaben und Quizfragen abgeschlossener Lektionen nach 1, 3, 7, 16 und 35 Tagen zur Wiederholung. |
| **⚠️ Was droht?** | Übung: erst die Drohung des Gegners auf dem Brett zeigen, dann die beste Verteidigung finden (87 mit Stockfish erzeugte Stellungen). Im Coach-Modus zeigt der Schalter „Drohungen“ nach jedem gegnerischen Zug, was er droht (roter Pfeil, Erklärung, Matt-Warnung). |
| **🏆 Meisterpartien** | 8 berühmte Partien (Opernpartie, Unsterbliche, Immergrüne …) mit eigenen Kommentaren – durchspielen oder im Modus „Zug erraten“ als Meister spielen und Punkte sammeln. |
| **👁️ Brettvision** | Koordinaten-Training auf Zeit: Feld finden oder Feld benennen, aus weißer oder schwarzer Sicht, mit oder ohne Koordinaten. |
| **📅 Tagesplan & Erfolge** | Persönlicher Tagesplan auf der Startseite (Lektion, Puzzles, fällige Fehler, Drohungen, Eröffnung, Partie) und 28 Erfolge. |
| **Spielen** | 12 Computergegner von 250 bis 3200 Elo plus der Gegner **„Mitwachsend“**, der sich deiner Wertung anpasst. Farbe wählbar, optional mit Uhr (3+2 bis 30 Min), Zurücknehmen, Remis, Aufgeben. **Gewertete Partien** (ohne Tipps/Zurücknehmen) ergeben deine eigene Elo. Spielstil des Gegners wählbar (ausgewogen, angriffslustig, solide). Jede Stellung aus Analyse, Analysebrett oder Fehler-Training lässt sich gegen den Computer **ausspielen**. Partien werden automatisch gespeichert und können fortgesetzt werden. |
| **🌐 Online spielen** | Gegen alle mit einem Konto auf deinem Server (Familie): Herausforderung mit Farbwahl, **mit Uhr** (Bullet 1 Min bis Klassisch 60 \| 30, mit Inkrement) oder als **Fernschach** (1, 3 oder 7 Tage pro Zug). Der Server prüft jeden Zug und führt die Uhren; Züge kommen sofort an. Remis anbieten, Aufgeben, Abbrechen vor dem ersten Zugpaar, **Revanche**, **Vorzüge** (Premoves), Zurücknehmen auf Bitte (ungewertete Partien), eigene Online-Wertung mit Tafel in der Rangliste und **Bilanz gegeneinander**. Beendete Partien landen automatisch in *Meine Partien* und lassen sich dort **lokal mit Stockfish analysieren** – ihre Fehler gehen ins Fehler-Training. |
| **🏆 Tagespuzzle & Puzzle-Duell** | Jeden Tag ein Puzzle für alle (auch offline), der erste Versuch zählt – mit Rangliste der Gruppe und Serie. Im **Puzzle-Duell** spielen alle in der Gruppe dieselben 40 steigend schweren Puzzles gegen die Uhr (2, 3 oder 5 Minuten, 3 Fehler und Schluss), jeder wann er will, 48 Stunden lang – wer mehr löst, gewinnt. |
| **🎓 Coach-Modus** | Wähle vor der Partie eine **Eröffnung** (z. B. Italienisch, Sizilianisch, Londoner System). Der Computer folgt der Linie, und der Coach zeigt dir jeden Buchzug mit **ausführlicher Erklärung, warum er richtig ist**. Nach der Eröffnung zeigt er den besten Zug laut Stockfish mit Pfeil, Begründung in Worten („entwickelt eine Figur“, „Gabel“, „deckt den bedrohten Läufer“ …) und dem Plan. Jeder deiner Züge wird sofort bewertet; bei Fehlern kannst du zurücknehmen. Er warnt auch vor bedrohten Figuren und erklärt die Züge des Gegners. |
| **🔍 Partieanalyse** | Erst eine schnelle Übersicht in Sekunden, dann die genaue Analyse im Hintergrund. **Fazit in Worten**, Genauigkeit je Partiephase (Eröffnung/Mittelspiel/Endspiel), anklickbare **Schlüsselmomente**, Bewertungsgraph, Klassifizierung jedes Zuges (Brillant … Patzer) mit Erklärung, besserem Zug, bester Variante, „Warum schlecht?“ und **„Nochmal versuchen“**. **Partie besprechen:** die wichtigsten Momente der Reihe nach – erst selbst den Zug finden, dann die Auflösung. **Fehler nochmal versuchen:** alle eigenen Fehler der Partie der Reihe nach selbst korrigieren. **Gespielte Stärke** („Gespielt wie ≈ 1350“) mit Vergleich zur eigenen Wertung; in der Statistik als Verlauf, dazu Erfolg je eigener Eröffnung, Genauigkeit je Partiephase und Fehler in Zeitnot. |
| **🎯 Fehler-Training** | Deine Fehler aus analysierten Partien landen automatisch hier und werden in wachsenden Abständen wiederholt. Jeder Fehler bekommt eine **Ursache** (Figur hängen gelassen, Matt übersehen, Gabel übersehen …) – die Statistik zeigt dein **Schwächenprofil** mit passenden Übungen. |
| **🧩 Puzzles** | Über 2500 Taktikaufgaben aus echten Turnierpartien (beide Spieler Elo 2200+, Lichess-Broadcast-Datenbank) mit Angabe der Partie, eigener Puzzle-Wertung, Themenfilter (Gabel, Fesselung, Spieß, Abzug, Opfer, Endspiel …), Hinweisen und Lösung. Nach jedem Puzzle eine **Erklärung** und bei falschen Zügen die Widerlegung; ungewerteter **Lernmodus**. Mit Stockfish geprüft und nach Schwierigkeit bewertet (Wertung 500–2500). **Stärken und Schwächen je Thema** in der Statistik; „Meine Schwächen“ übt gezielt die schwächsten Themen. **Puzzle-Rush** in drei Varianten: 3 Minuten, 5 Minuten und Survival (ohne Uhr), jeweils mit eigenem Rekord. |
| **🔎 Eröffnungs-Explorer** | Zugstatistik aus 70.000 Turnierpartien (beide Spieler Elo 2200+, Lichess-Broadcasts eines Jahres): Häufigkeit, Weiß/Remis/Schwarz, Elo-Schnitt, Stockfish-Bewertung, Beispielpartien zum Nachspielen und ein Training gegen die Datenbank (der Gegner antwortet wie die Meister). |
| **🌱 Schach von null & Anfänger-Modus** | Regelkurs für absolute Neulinge: Brett, jede Figur mit Sterne-Aufgaben, Schach, Matt und Patt, Sonderzüge, Remis, ein Bauernspiel gegen den Computer und die erste Partie gegen Bruno. Beim ersten Start fragt die App, ob man die Regeln kennt; im Anfänger-Modus zeigt die Startseite immer den einen nächsten Schritt. |
| **🪜 Stufen-Pfad** | Stufe „Neuling“ (der Regelkurs, wird ohne Anfänger-Modus übersprungen) und vier Stufen (bis 800, 800–1200, 1200–1600, 1600+) mit Lektionen, Endspielen, Fallen und Puzzles im passenden Bereich; jede Stufe endet mit einer Prüfung (10 Puzzles, 7 richtig), die man auch direkt ablegen kann. |
| **⚔️ Konter-Training** | 55 Eröffnungen, die einem als Gegner begegnen (Schäfermatt-Versuche, Fried Liver, Stafford-, Englund-, Königs- und Evans-Gambit, Londoner System, Sizilianisch, Französisch, Caro-Kann, Holländisch, Königsindisch, Grob …): Idee des Gegners, Stärken und Schwachstellen, Konter-Plan und eine mit Stockfish geprüfte Antwortlinie mit Erklärung zu jedem Zug. Lernen, Üben in wachsenden Abständen und direkt gegen den Computer ausspielen; zeigt, welche Eröffnungen dir in deinen Partien am häufigsten begegnen. |
| **🪤 Fallen-Kurs** | 12 bekannte Eröffnungsfallen (Schäfermatt, Seekadettenmatt, Elefantenfalle, Arche-Noah-Falle …): selbst stellen und im kritischen Moment erkennen, mit Erklärung zu jedem wichtigen Zug. |
| **↻ Puzzle-Wiederholung** | Verpatzte oder nur mit Hilfe gelöste Puzzles kommen nach 1, 3, 7 und 16 Tagen wieder (eingestreut oder über den Filter „Wiederholen“); nach vier sauberen Lösungen gelten sie als gemeistert. Wiederholungen zählen nicht für die Wertung. |
| **🐦 Woodpecker** | Die Woodpecker-Methode: ein fester Satz (50/100/200 Puzzles, leicht/passend/fordernd) wird in mehreren Durchgängen gelöst – mit Uhr, Trefferquote, Vergleich zum vorigen Durchgang und Zielzeit (etwa die Hälfte). Pausieren jederzeit möglich. |
| **⚡ Puzzle-Rush** | 3 Minuten, so viele Puzzles wie möglich, immer schwerer, 3 Leben. |
| **📖 Eröffnungstrainer** | 18 Eröffnungen: erst die **Theorie** (Idee, warum die Eröffnung gut ist, Pläne beider Seiten, worauf zu achten ist), dann „Lernen“ mit Erklärung zu jedem Zug und „Üben“ aus dem Gedächtnis, für Weiß oder Schwarz. Geübte Linien werden in wachsenden Abständen zur Wiederholung fällig. **Dein Repertoire**: welche Eröffnungen du in deinen Partien spielst und wie erfolgreich. |
| **♚ Endspiel-Training** | 12 Lehrstellungen (Damen-/Turmmatt, Opposition, Lucena, Philidor, Läufer+Springer …) gegen volle Engine-Stärke. |
| **🔬 Analysebrett** | Freies Brett mit Live-Engine (3 Varianten) und **Variantenbaum** (Nebenvarianten anlegen, löschen, zur Hauptlinie machen), Engine-Linien per Tipp einfügen, FEN/PGN-Import, PGN mit Varianten teilen oder speichern. Der Arbeitsstand bleibt erhalten. |
| **📈 Statistik** | Eigene Elo-Kurve, Einblicke (Genauigkeit nach Farbe, Figur und Bedenkzeit, Verwertung von Gewinnstellungen, Bilanz nach Gegnerstärke), Bilanz, Genauigkeit pro Partie, Schwächenprofil, Verlauf der Puzzle-Wertung, Verteilung deiner Zugqualität, Bilanz pro Gegner, Tages-Serie. |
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

Das Skript holt das Image `ghcr.io/dasistmeintemp-afk/chess-training:latest` (Web-App + Sync-Server;
ist es nicht abrufbar, wird es direkt auf dem Server gebaut), legt eine Unraid-Vorlage an und startet den
Container `schachtrainer` auf Port 8088 – er erscheint ganz normal im Docker-Tab mit Icon und WebUI-Link.
Es erzeugt einen **Einladungscode** für neue Konten und zeigt ihn am Ende an (gespeichert in
`/mnt/user/appdata/schachtrainer/einladungscode.txt`). Die Sync-Daten liegen in
`/mnt/user/appdata/schachtrainer/sync` und bleiben bei Updates erhalten.
Update: im Docker-Tab „Nach Updates suchen“ oder denselben Befehl erneut ausführen.
Optionen: `… | PORT=8090 bash`, `… | INVITE_CODE=meincode bash`.

**A1 – mit Docker Compose** (z. B. Plugin „Docker Compose Manager“ oder per SSH):

```bash
git clone https://github.com/dasistmeintemp-afk/chess-training.git /mnt/user/appdata/schachtrainer-src
```

```bash
cd /mnt/user/appdata/schachtrainer-src && INVITE_CODE=meincode docker compose up -d --build
```

Updates später mit `git pull` und erneut `docker compose up -d --build`. Die Sync-Daten liegen in `./sync-data`.

**HTTPS dazu (eine der Möglichkeiten):**

- **Tailscale (am einfachsten, nur für dich):** Tailscale-Plugin auf Unraid installieren,
  auf dem Handy die Tailscale-App. Dann auf dem Server
  `tailscale serve --bg 8088` – die App ist unter `https://<server-name>.<dein-tailnet>.ts.net`
  mit gültigem Zertifikat erreichbar, auch unterwegs.
- **Nginx Proxy Manager / SWAG** mit eigener Domain und Let's-Encrypt-Zertifikat,
  Ziel `http://<unraid-ip>:8088`.

### Engine

- **Mehrere Kerne:** Ist die Seite *cross-origin isolated* (der CoaChess-Server und die Android-App senden
  `Cross-Origin-Opener-Policy: same-origin` und `Cross-Origin-Embedder-Policy: require-corp`), nutzt die App
  die Mehrkern-Variante von Stockfish 19 lite (`engine/stockfish-mt.*`, gleich groß, mehrfach schneller).
  Sonst – z. B. auf GitHub Pages – die Einkern-Variante. Startet die Mehrkern-Engine nicht, fällt die App
  automatisch zurück und merkt sich das für das Gerät.
- **Starke Engine (optional):** Stockfish 19 mit großem Netz (ca. 95 MB) unter *Einstellungen → Engine*.
  Webseite: vom eigenen Server (das Docker-Image lädt die Dateien beim Bauen vom offiziellen
  Stockfish.js-Release und prüft die SHA-256-Summen), gespeichert in einem eigenen Cache, der Updates übersteht.
  Android-App: direkt vom offiziellen Release, ebenfalls geprüft – als Einkern-Variante, weil die Android-WebView
  kein `SharedArrayBuffer` bietet (deshalb rechnet die App auch sonst auf einem Kern). Genutzt nur für Partieanalyse und Analysebrett;
  Gegner, Coach und Puzzles bleiben bei der schnellen lite-Engine.
- **Gegner:** bis 1700 Elo ein menschliches Fehlermodell (Kandidatenzüge mit zur Stärke passender Rechentiefe,
  gewichtete Auswahl, gelegentliches „Übersehen“), darüber Stockfishs `UCI_Elo`. Eröffnungen spielen alle
  Gegner aus der Meisterdatenbank.

### Synchronisierung zwischen Handy und Webseite

Der Container enthält einen kleinen Sync-Server (`server/server.mjs`, Node.js ohne Fremdpakete) unter `/api`.
Jedes Familienmitglied legt in der App unter **Einstellungen → Synchronisierung** ein Konto an
(Name, Passwort, Einladungscode) und meldet sich auf allen Geräten damit an. Dann haben Handy-App und
Webseite denselben Stand: Partien, Puzzles und Wertung, Lektionen, Fehler-Training, Repertoire,
Stufen-Pfad, Fallen, Trainingsprogramm, Serie und Erfolge. Auch eine laufende Partie gegen den Computer
wird mitgenommen (am Handy anfangen, am PC weiterspielen). Gerätebezogen bleiben nur die Einstellungen (Farben, Töne …).

- Abgleich automatisch beim Start, alle 3 Minuten, beim Wechsel in/aus der App und per Knopf.
- Offline zuerst: Ohne Verbindung wird lokal weitergespielt und später zusammengeführt
  (bei Änderungen auf beiden Geräten werden die Daten vereinigt, nicht überschrieben).
- Die **Webseite** nutzt automatisch den eigenen Server. In der **Android-App** einmal die HTTPS-Adresse
  des Servers eintragen (z. B. die per Cloudflare-Tunnel erreichbare Domain).
- **Gruppen** (wie Teams bei Lichess): Jede Gruppe (z. B. „Familie“, „Schachfreunde“) hat einen eigenen
  Einladungslink mit QR-Code. Rangliste, Spielerliste und Online-Herausforderungen zeigen nur Leute aus gemeinsamen
  Gruppen. Gruppen legt der Administrator an; er kann **Gruppen-Admins** ernennen, die einladen, Codes erneuern und
  Mitglieder entfernen. Wer schon ein Konto hat, tritt mit einem weiteren Einladungslink einer Gruppe bei. Bestehende
  Konten wurden bei der Umstellung in die Gruppe „Familie“ mit dem bisherigen Einladungscode übernommen.
  **Offene Herausforderung:** „Wer spielt?“ – wer aus der Gruppe zuerst annimmt, spielt.
  Der Administrator kann außerdem ein **vorläufiges Passwort** erzeugen (es gibt keine E-Mail) und Konten **sperren**.
- **Rangliste:** Puzzle-Wertung, Serie, Woche, Elo, Online, Woodpecker (nur Zahlen, Anzeige abschaltbar,
  Anzeigename frei wählbar). Der **Administrator** (das zuerst angelegte Konto, oder per `ADMIN_NAMES`) hat unter
  *Einstellungen → Synchronisierung → Verwaltung & Einladen* einen Einladungslink mit QR-Code
  (`…/#/beitreten?code=…`, der Code ist dann schon eingetragen), kann den Code erneuern, selbst festlegen oder die
  Registrierung ausschalten und Konten löschen (der Fortschritt wird dabei nur beiseitegelegt). Ein dort gesetzter
  Code ersetzt `INVITE_CODE` aus dem Container und liegt in `sync/settings.json`.
- **Online-Partien** (`server/online.mjs`): liegen in `sync/online/<id>.json`, der Server prüft die Züge mit chess.js,
  führt die Uhren (Zeitüberschreitung, Fernschach-Frist) und erkennt Matt, Patt und Remis. Neue Züge und
  Herausforderungen kommen per Long-Polling ohne Verzögerung an, solange die App geöffnet ist
  (Push-Benachrichtigungen bei geschlossener App gibt es nicht).
- Sicherheit: Passwörter mit scrypt gehasht, Anmelde-Token nur als Hash gespeichert, Begrenzung von
  Fehlversuchen, Registrierung nur mit Einladungscode. Für den Zugriff von außen gehört HTTPS davor
  (Cloudflare-Tunnel, Tailscale, Reverse-Proxy).

#### Sicher betreiben, wenn Freunde mitmachen

- **Nur über den Tunnel erreichbar machen** (Cloudflare-Tunnel o. Ä.), keinen Port im Router freigeben.
- **Cloudflare & Updates:** Der Server verbietet Cloudflare, App-Dateien zwischenzuspeichern (`no-cache` mit ETag,
  `CDN-Cache-Control: no-store`), und die App holt bei Updates jede Datei mit Versionskennung. Hängt eine ältere
  Installation trotzdem auf einer alten Version: im Cloudflare-Dashboard einmal *Caching → Purge Everything*.
- Container **nicht privilegiert**, kein Host-Netzwerk, nur das Volume `/data`. Der Server startet als root, übergibt
  `/data` an `PUID`/`PGID` (Standard 99/100 = nobody/users) und läuft danach **ohne Root-Rechte**.
- Einladungscode nach jeder Einladungswelle erneuern oder die Registrierung ausschalten (Verwaltung).
- Grenzen: `MAX_ACCOUNTS` (Standard 200 Konten), `MAX_SYNC_MB` (Standard 20 MB Fortschritt pro Konto).
- **Server-Engine:** Das Image enthält Stockfish 19 (aus dem offiziellen Quellcode gebaut, AVX2 bzw. SSE4.1 je nach
  Prozessor). Angemeldete Nutzer lassen Coach-Bewertungen, Partieanalyse und Analysebrett darüber rechnen – schneller
  und tiefer als im Browser; ohne Verbindung rechnet die App wieder selbst. `ENGINE_THREADS` (Standard: die Hälfte der
  Kerne, `0` = aus), `ENGINE_HASH_MB` (Standard 256), `ENGINE_MAX_DEPTH` (22), `ENGINE_MAX_MS` (3000 ms pro Stellung).
  Nur für angemeldete Nutzer, mit Begrenzung pro Nutzer. In der App abschaltbar (Einstellungen → Engine).
- **Endspiel-Datenbank:** In der Verwaltung lädt der Server auf Knopfdruck die Syzygy-Tabellen für Endspiele mit bis zu
  5 Steinen (etwa 1 GB, von `tablebase.lichess.ovh`) nach `DATA_DIR/syzygy`; ein abgebrochener Download lässt sich
  fortsetzen. Danach rechnet die Server-Engine solche Endspiele exakt, und das Analysebrett zeigt „Weiß gewinnt“,
  „Remis“ oder „Schwarz gewinnt“. `SYZYGY_PATH` nutzt stattdessen ein vorhandenes Verzeichnis, `SYZYGY_URL` eine andere Quelle.
- **Frag den Coach & Schachprinzipien:** Unter jedem Lektionsschritt und in der Eröffnungstheorie eigene Fragen stellen („Warum ist das so?“) – mit KI-Coach beantwortet er sie zum Inhalt des Schritts, sonst antwortet die App offline aus der Seite „Schachprinzipien“ (Grundlagenplan von Eröffnung bis Endspiel, dazu Damen-/Königsflügel und „Wie Großmeister denken“, je Prinzip Regel, Warum, Ausnahme und Lektion).
- **Wochenberichte:** Jede abgeschlossene Woche bleibt ein halbes Jahr zum Nachlesen (Training → Wochenberichte, oder im Leitplan „Letzte Woche“), mit Durchblättern.
- **Gemeinsames Gerät:** Meldet sich ein anderer Spieler an, fragt die App, ob das Gerät geleert werden soll – so mischen sich Pläne und Fortschritte nicht.
- **Benachrichtigungen in der Android-App:** ohne Google-Dienste – während einer Online-Partie hält ein Vordergrunddienst eine Dauerverbindung zum eigenen Server (Long-Polling, Züge in Sekunden, Anzeige „Wartet auf Züge“, abschaltbar); sonst fragt die App den Posteingang höchstens alle 15 Minuten ab (WorkManager). Im Browser wie bisher per Web Push.
- **Gegen Fehlgriffe:** Einstellungen → Figurenbewegung (Tippen und Ziehen / nur Ziehen / nur Tippen) und Zugbestätigung mit ✓/✗ (nie / nur Fernschach / online außer Bullet / immer, auch Puzzles) – wie bei Lichess.
- **Menschenähnliche Bots (Maia-3):** von 250 bis 2000 wählen die Computergegner ihre Züge mit Maia-3 (ein Transformer für alle Spielstärken, die Wertung geht als Zahl ein; reines JavaScript in einem Worker, offline, ~0,2 s pro Zug). Welche Maia-Wertung und Temperatur zu welcher Stufe passt, ist per Testpartien gegen das bisherige Fehlermodell bzw. Stockfish `UCI_Elo` abgestimmt (`tools/maia-calibrate.mjs`); darüber Stockfish.
- **Studien:** Kapitel mit Variantenbaum, Kommentaren und Pfeilen/Kreisen, bearbeitet im Analysebrett; PGN-Import (mit Kommentaren) und -Export; mit dem Konto synchronisiert und mit der Gruppe teilbar (ansehen, als Kopie übernehmen).
- **Bedingte Züge:** im Fernschach und „Ohne Uhr“ Antworten auf mögliche Gegnerzüge vorab festlegen; der Server spielt sie sofort, nur der Planende sieht sie.
- **Blindschach & Sprachansage:** unsichtbare Figuren mit „Zeigen“ zum Spicken; Züge werden auf Deutsch angesagt.
- **Arena-Turnier:** live in der Gruppe für eine feste Zeit (15–60 Min., 3|2 bis 10 Min.), freie Spieler werden laufend neu gepaart; Sieg 2, Remis 1, ab zwei Siegen in Folge doppelt 🔥; Pause möglich.
- **Live-Puzzle-Battle:** Puzzle-Duell im Warteraum, Start für alle gleichzeitig, Punktestand der anderen live.
- **Chess960:** gegen den Computer oder dich selbst (ohne Rochade – die Zugregeln der App kennen die 960-Rochade nicht).
- **Online ohne Uhr** sowie feste Sätze als Reaktion („Gut gespielt!“, „Revanche?“ …) – kein freier Chat.
- **Partie gegen „Du selbst“:** in „Neue Partie“ – beide Seiten selbst ziehen, Coach (Zugbewertung, Drohungen, Tipps) für die Seite am Zug, „Frag den Coach“, danach Analyse; zählt nicht für Elo und Statistik.
- **Mit dir selbst spielen:** Analysebrett mit beiden Seiten, Stockfish, „Was droht?“ (Text und roter Pfeil) und „Frag den Coach“ zur Stellung – offline aus der Engine, mit KI-Coach ausführlich.
- **Kandidatenzüge:** Denken wie ein Großmeister – erst 2–3 Kandidaten ziehen (das Brett springt zurück), dann entscheiden; Stockfish bewertet jeden Kandidaten und zeigt, ob der beste Zug dabei war. Taktische Puzzles abwechselnd mit ruhigen Stellungen aus Meisterpartien.
- **Nachbesprechung:** In jeder Partieanalyse drei Punkte – größter Fehler (antippen springt zum Zug), was gut war, ein Tipp mit passender Übung, dazu ein Prinzipien-Check der Eröffnung (frühe Dame, späte Rochade, dieselbe Figur mehrfach, Randbauern, Figuren zu Hause); mit KI-Coach auf Wunsch ausführlich formuliert.
- **KI-Coach (optional):** In den Einstellungen (als Server-Administrator) lässt sich eine Sprach-KI mit OpenAI-kompatibler Chat-Schnittstelle eintragen –
  kostenlos und privat z. B. **Ollama** (Unraid: Apps → „Ollama“, dann `ollama pull qwen2.5:7b`, Adresse `http://<IP>:11434/v1`).
  Dann beantwortet der Erklär-Coach freie Fragen zum Schach auf Grundlage der Daten des Spielers (Profil, Fehlerquote, letzte
  Partien, größte Fehler mit Stockfish-Bewertung, ohne Namen). Die KI ist angewiesen, nur Schachfragen zu beantworten und
  keine eigenen Zugfolgen zu erfinden. Alternativ per `AI_BASE_URL`, `AI_MODEL` und `AI_API_KEY`; der Schlüssel bleibt auf
  dem Server. Ohne KI (oder offline) antwortet der Erklär-Coach aus den Daten.
- **Server-Analysen:** Fertige Partien rechnet der Server im Hintergrund (`ANALYSIS_DEPTH`, Standard 20; `ANALYSIS_MS`,
  4000 ms je Stellung) – nur wenn niemand interaktiv rechnet. Online-Partien automatisch für beide Spieler.
- **Datenbank:** Konten, Fortschritt, Online-Partien, Turniere und Analysen liegen in `DATA_DIR/coachess.sqlite` (SQLite,
  in Node eingebaut). Beim ersten Start nach dem Update übernimmt der Server die bisherigen JSON-Dateien automatisch und legt
  die Originale nach `DATA_DIR/json-archiv` (nichts wird gelöscht). Ist `accounts.json` beschädigt, startet er nicht und
  verändert nichts. `STORAGE=json` schaltet zurück auf einzelne JSON-Dateien (dann aus `json-archiv` zurückkopieren).
- **Puzzle-Vorrat:** In der Verwaltung lädt der Server auf Knopfdruck die Lichess-Puzzle-Datenbank (CC0, etwa 300 MB
  Download) nach `DATA_DIR/puzzles.sqlite`: rund 3,6 Millionen gut bewertete Aufgaben (etwa 0,9 GB, Import 20–30 Minuten
  in einem eigenen Thread). Angemeldete bekommen daraus Puzzles, die sie noch nicht kennen; die App hält davon einen Stapel
  auf dem Gerät bereit und hat ohne Verbindung weiter ihre eigenen 68.800 Puzzles. „Neue Puzzles ergänzen“ holt später
  Neues dazu. Auswahl: `PUZZLE_MIN_PLAYS` (Standard 200), `PUZZLE_MIN_POP` (Standard 80). Nicht Teil der Backups.
- **Backups:** täglich nach `DATA_DIR/backups` (gzip-JSON mit Konten, Fortschritt, Online-Partien, Turnieren),
  `BACKUP_KEEP` (Standard 14, `0` = aus). In der Verwaltung: jetzt sichern, herunterladen, wiederherstellen (der aktuelle
  Stand wird vorher gesichert; danach startet der Server neu – Docker startet ihn wieder). Backups enthalten die
  Passwort-Hashes – heruntergeladene Kopien also sicher aufbewahren.
- **Benachrichtigungen (Web Push):** Der Server schickt Meldungen bei Herausforderungen, „Du bist am Zug“, neuen
  Turnierpartien und Aufgaben – verschlüsselt über den Push-Dienst des Browsers (eigene Schlüssel in `DATA_DIR/vapid.json`).
  Braucht https (z. B. über Cloudflare). `PUSH_SUBJECT` = Kontakt für die Push-Dienste (z. B. `mailto:du@beispiel.de`).
  Funktioniert im Browser und als installierte Web-App (iPhone ab iOS 16.4 nur vom Home-Bildschirm), noch nicht in der Android-App.
- **Verwaltung → Server:** Konten (online/heute/Woche), Partien, Turniere, Engine-Auslastung, Speicherplatz, Systemlast.
- `TRUST_PROXY=auto` (Standard): Die Client-Adresse aus `CF-Connecting-IP`/`X-Forwarded-For` gilt nur, wenn die
  Anfrage von einem Proxy im eigenen Netz kommt (z. B. cloudflared) – so lässt sich die Sperre gegen das
  Durchprobieren von Passwörtern nicht mit gefälschten Headern umgehen.
- Strenge Sicherheits-Header (Content-Security-Policy, kein Einbetten in fremde Seiten).
- **Datenschutz:** Seite `#/datenschutz` (was gespeichert wird, wer was sieht); jeder kann seine Daten herunterladen
  und sein Konto selbst löschen. Die Betreiberangabe (Name, Kontakt) trägt der Administrator in der Verwaltung ein.
- Den Datenordner (`appdata/schachtrainer`) ins Backup aufnehmen.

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

Tipp: Mit der Synchronisierung (siehe oben) ist dein Fortschritt zusätzlich auf deinem Server gesichert.

## Android-App (APK)

Statt der PWA gibt es auch eine echte Android-App. Sie enthält die komplette Web-App
samt Stockfish und läuft **ohne Server und ohne Internet**. Das Internet braucht sie nur für
die Update-Prüfung (höchstens alle 6 Stunden, bei GitHub). Alle Partien und Fortschritte
bleiben auf dem Handy.

**Installieren:**

1. Auf dem Handy die [neueste Release-Seite](https://github.com/dasistmeintemp-afk/chess-training/releases/latest)
   öffnen und `schachtrainer.apk` herunterladen.
2. Antippen und installieren (beim ersten Mal „Installation aus unbekannten Quellen“
   für den Browser bzw. die Dateien-App erlauben).
3. **Updates kommen direkt in der App** (ab APK 1.0.13): Sie zeigt „Update verfügbar →
   Jetzt aktualisieren“, lädt das Inhaltspaket (`web.zip`, ca. 3 MB) und startet neu – ohne
   Installation. Nur wenn sich der Android-Teil selbst ändert, bietet sie eine neue APK an;
   die wird einfach drüber installiert, die Daten bleiben erhalten (gleicher Schlüssel).

Hinweis: Die APK hat ihren eigenen Speicher. Partien aus der Browser-/PWA-Version
überträgst du mit „Backup exportieren“ und in der App „Backup importieren“.

**So funktioniert es:** `android/` ist ein kleines Gradle-Projekt (Kotlin, minSdk 24). Beim
Build kopiert der Gradle-Task `copyWebApp` die Web-Dateien (`index.html`,
`manifest.webmanifest`, `css/`, `js/`, `engine/`, `icons/`, `data/*.json`) in die
APK-Assets – sie liegen also nur einmal im Repo. Eine WebView lädt sie über
`WebViewAssetLoader` unter `https://appassets.androidplatform.net/`, damit `fetch`,
Web Worker (Stockfish-WASM) und `localStorage` wie im Browser funktionieren. Stockfish
ist die single-threaded Build, COOP/COEP-Header sind deshalb nicht nötig. Der Service
Worker (`sw.js`) wird in der App absichtlich nicht geladen: Die Dateien liegen ohnehin
lokal, und sein Cache würde nach einem App-Update alte Versionen ausliefern.

**Automatischer Build:** Der Workflow `.github/workflows/android.yml` baut die APK bei
jedem Push und Pull Request (Download unter *Actions → Artifacts*) und veröffentlicht sie
bei jedem Push auf `main` als Release `apk-v1.0.<Nummer>` mit `schachtrainer.apk`,
`web.zip` (komplette Web-App) und `web.json` (`version` = `APP_VERSION` aus `js/version.js`,
`sha256`, `size`, `minNative`).

**Inhalts-Updates:** `WebUpdater.kt` vergleicht `web.json` mit der laufenden Inhaltsversion,
lädt `web.zip`, prüft die SHA-256-Summe und entpackt nach `files/web/<version>`. Die App
liefert Dateien zuerst von dort, sonst aus den APK-Assets; der Origin bleibt gleich, also
bleiben `localStorage` und IndexedDB erhalten. Wichtig: Für jedes Update `APP_VERSION`
erhöhen. Braucht neuer Web-Code eine neue native Funktion, `NATIVE_API` in `WebUpdater.kt`
erhöhen – dann bieten ältere Apps stattdessen die neue APK an.

**Signierung:** Veröffentlichte APKs werden mit einem privaten Schlüssel signiert, der nur als
GitHub-Secret existiert (*Settings → Secrets and variables → Actions*): `KEYSTORE_BASE64` (Keystore als
Base64), `KEYSTORE_PASSWORD` und `KEYSTORE_ALIAS` (z. B. `schachtrainer`). Fehlen sie, bricht der Release-Build
auf `main` ab. Den Schlüssel und das Passwort gut sichern: Ohne denselben Schlüssel lässt Android kein Update zu
(dann hilft nur Deinstallieren, vorher synchronisieren oder Backup exportieren). Lokale Test-Builds ohne
Schlüssel verwenden den Android-Debug-Schlüssel.

Schlüssel erzeugen, z. B. im Unraid-Terminal (der Schlüssel verlässt den Server nicht):

```bash
mkdir -p /mnt/user/appdata/schachtrainer/signing && cd /mnt/user/appdata/schachtrainer/signing && docker run --rm -it -v "$PWD":/out eclipse-temurin:17-jre keytool -genkeypair -keystore /out/release.keystore -alias schachtrainer -keyalg RSA -keysize 4096 -validity 20000 -dname "CN=Schachtrainer" && base64 -w0 release.keystore > keystore-base64.txt
```

**Lokal bauen** (Android Studio oder JDK 17 + Android SDK):

```bash
cd android && ./gradlew assembleRelease
```

Die APK liegt dann unter `android/app/build/outputs/apk/release/app-release.apk`.

## Entwicklung

Reine statische Dateien, kein Build-Schritt nötig.

### Tests

```bash
npm test
```

- **Unit-Tests** (`tests/unit`, `node --test`): Zusammenführung bei der Synchronisierung und die Server-API
  (Einladungscode, Anmeldung, Versionskonflikte, CORS, Isolations-Header, Schutz vor Durchprobieren, Online-Partien
  mit Zugprüfung, Uhr, Remis und Wertung).
- **Browser-Tests** (`tests/e2e`, Playwright, Desktop- und Handy-Größe): Navigation durch alle Bereiche, Partie mit
  Coach bis zur Analyse, Puzzles (lösen, Widerlegung, Weiterspielen), Explorer-Training, Fallen-Kurs, „Was droht?“,
  Stufen-Pfad, Mehrkern-Engine, Offline-Betrieb, Synchronisierung zwischen zwei Geräten und eine Online-Partie
  zwischen zwei Konten (Herausforderung, Matt, Analyse; Fernschach mit Remis). Sie starten den echten
  Server mit leerem Datenordner. Jede Seite wird zusätzlich auf JavaScript-Fehler geprüft.
- Auf GitHub laufen Datenprüfung, Fallen-Prüfung (Stockfish) und alle Tests bei jedem Push (Workflow *Tests*).
  APK und Docker-Image werden auf `main` erst gebaut und veröffentlicht, wenn die Tests erfolgreich waren.

```bash
npm install
```

```bash
npm run serve
```

- `npm run vendor` – kopiert chess.js, chessground und Stockfish aus `node_modules` in die App
- `npm run puzzles -- 100 1` – erzeugt neue Puzzles (100 Selbstpartien, Worker 1), danach
  `node tools/generate-puzzles.mjs merge` und `npm run rate-puzzles` (Schwierigkeit neu bewerten)
- `npm run check-data` – prüft Eröffnungen, Endspiele und Puzzles auf legale Züge
- `node tools/check-lessons.mjs` – prüft alle Lektionen (Legalität, Lösungen mit Stockfish)
- `node tools/master-puzzles.mjs <datei.pgn> [Worker] [Anzahl]` – Puzzles aus Turnierpartien (Lichess-Broadcast-PGN, CC0); danach `MASTERS_ONLY=1 node tools/generate-puzzles.mjs merge`, `tag-puzzles`, `rate-puzzles`
- `node tools/build-explorer.mjs <datei.pgn> …` – baut den Eröffnungs-Explorer (data/explorer.json, data/master-games.json)
- `node tools/check-traps.mjs` – prüft den Fallen-Kurs mit Stockfish
- `node tools/check-counters.mjs` – prüft das Konter-Training mit Stockfish (jeder Konter-Zug nahe am besten Zug)
- `node tools/check-lessons.mjs [id]` – prüft Lektionen mit Stockfish (optional nur eine)
- `node tools/tag-puzzles.mjs` – erkennt Motive (Fesselung, Spieß, Abzug, Grundreihe …) in allen Puzzles
- `node tools/build-repertoire.mjs` – berechnet die Nebenvarianten für das Repertoire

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
- [Maia-3](https://github.com/CSSLab/maia3) (CSSLab, Universität Toronto) – AGPL-3.0: menschenähnliche Bot-Züge; Netz „Maia3-5M“ von [Hugging Face](https://huggingface.co/UofTCSSLab/Maia3-5M) in `engine/maia3/` (umgewandelt mit `tools/maia3-export.py`), in `js/maia3.js` nachgebaut
- [chessground](https://github.com/lichess-org/chessground) – GPLv3 (Figuren „cburnett“: CC BY-SA 3.0 / GPLv2+)
- Figurensätze aus [lila](https://github.com/lichess-org/lila) (`css/pieces/`): „Merida“ von Armando Hernandez Marroquin – GPLv2+; „Chessnut“ von [Alexis Luengas](https://github.com/LexLuengas/chessnut-pieces) – Apache 2.0; „Spatial“ von [Maurizio Monge](https://github.com/maurimo/chess-art) – MIT
- Schriften (`css/fonts/`): [Bricolage Grotesque](https://github.com/ateliertriay/bricolage) und [Inter](https://github.com/rsms/inter) – SIL Open Font License 1.1
- [chess.js](https://github.com/jhlywa/chess.js) – BSD-2-Clause
- [qrcode-generator](https://github.com/kazuhikoarase/qrcode-generator) – MIT
- Klänge: [PyChess](https://github.com/pychess/pychess) – GPLv3; Lichess-Sets „piano“ und „sfx“ von [Enigmahack](https://github.com/Enigmahack) ([lila](https://github.com/lichess-org/lila)) – AGPLv3+ (Details: `sounds/README.md`)
- Puzzle-Stellungen aus der [Lichess-Broadcast-Datenbank](https://database.lichess.org/#broadcasts) – CC0
- Weitere Puzzles aus der [Lichess-Puzzle-Datenbank](https://database.lichess.org/#puzzles) – CC0 (Auswahl: `node tools/import-lichess-puzzles.mjs`)

Dieses Projekt steht daher ebenfalls unter der **GPL-3.0-or-later**.
