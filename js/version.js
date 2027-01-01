// App-Version und Änderungsprotokoll („Was ist neu“).
// Bei jeder Veröffentlichung: APP_VERSION erhöhen, VERSION in sw.js gleich setzen und oben einen Eintrag ergänzen.
export const APP_VERSION = '2.55.1';

export const CHANGELOG = [
  {
    version: '2.55.1',
    date: '2027-01-01',
    items: [
      'Android: „Test senden“ zeigt die Benachrichtigung jetzt sofort – bisher wurde der Test bei offener App still abgehakt und kam nie (neue App nötig: Einstellungen → Benachrichtigungen → „Neue App herunterladen“)',
    ],
  },
  {
    version: '2.55.0',
    date: '2026-12-31',
    items: [
      'Computergegner jetzt mit Maia-3: ein Netz für jede Spielstärke – auch unter 1100 spielen Bruno, Lena, Tom und Mia wie echte Anfänger statt künstlich verschlechtert',
      'Menschenähnlich von Bruno bis Max (250–2000); gemessen an echten Lichess-Partien unter 1100 fast doppelt so menschlich wie bisher',
      'Spielstärken wieder mit Testpartien auf die bisherigen Stufen abgestimmt; läuft weiterhin komplett im Gerät und offline',
    ],
  },
  {
    version: '2.54.0',
    date: '2026-12-31',
    items: [
      'Menschenähnliche Computergegner: Bruno bis Felix (und der mitwachsende Gegner bis 1700) spielen jetzt mit Maia – Züge, wie echte Spieler dieser Stärke sie machen, mit ihren typischen Fehlern',
      'Gemessen an 2400 echten Lichess-Stellungen: Maia trifft den menschlichen Zug etwa doppelt so oft wie die bisherigen Bots',
      'Läuft komplett im Gerät und offline; Spielstärken mit Testpartien auf die bisherigen Stufen abgestimmt (deine Wertung bleibt vergleichbar)',
      'Android: Ältere App-Versionen bekommen bei den Benachrichtigungen einen direkten Download der neuen App; „Nach Updates suchen“ bietet eine neue App jetzt auch an, wenn die Inhalte schon aktuell sind',
    ],
  },
  {
    version: '2.53.0',
    date: '2026-12-31',
    items: [
      'Studien (Training → Studien): eigene Sammlungen mit Kapiteln, Kommentaren zu jedem Zug und Pfeilen/Kreisen – mit Engine und Coach, PGN-Import, teilbar mit der Gruppe',
      'Bedingte Züge im Fernschach und „Ohne Uhr“: Antworten auf mögliche Gegnerzüge vorab festlegen – passt der Zug, wird deine Antwort sofort gespielt',
      'Blindschach gegen den Computer: Figuren unsichtbar, „Zeigen“ zum Spicken, jeder Zug wird angesagt',
      'Einstellung „Züge ansagen“ (Sprachausgabe des Geräts)',
    ],
  },
  {
    version: '2.52.0',
    date: '2026-12-31',
    items: [
      'Arena-Turnier: live für alle gleichzeitig, freie Spieler bekommen sofort den nächsten Gegner – Sieg 2, Remis 1, ab zwei Siegen in Folge zählt jeder Sieg doppelt 🔥',
      'Live-Puzzle-Battle: Warteraum, Start für alle gleichzeitig, Punktestand der anderen während des Spiels',
      'Chess960 gegen den Computer und gegen dich selbst (zufällige Grundreihe, ohne Rochade)',
      'Online „Ohne Uhr“: in Ruhe spielen, ohne Uhr und ohne Frist',
      'Nach der Partie kurze Sätze senden: „Gut gespielt!“, „Danke für die Partie!“, „Revanche?“ …',
      'Partie gegen dich selbst: Nachbesprechung für Weiß und Schwarz; Puzzle-Themenfilter auf schmalen Handys vollständig',
    ],
  },
  {
    version: '2.51.1',
    date: '2026-12-31',
    items: [
      'iPhone/iPad (Web-App vom Home-Bildschirm): Benachrichtigungen bleiben zuverlässig erlaubt – iOS entzog sie bisher, wenn eine Meldung bei offener App unterdrückt wurde',
      '„Du bist am Zug“ kommt sofort, sobald du die App verlässt – auch in Live-Partien (vorher erst nach 45 Sekunden)',
    ],
  },
  {
    version: '2.51.0',
    date: '2026-12-30',
    items: [
      'Neue Partie gegen „Du selbst“: Weiß und Schwarz selbst ziehen – der Coach bewertet jeden Zug, zeigt Drohungen, hängende Figuren und Tipps für die Seite am Zug',
      '„Frag den Coach“ direkt in dieser Partie, Zurücknehmen um genau einen Halbzug, danach die normale Analyse und Nachbesprechung',
      'Partien gegen dich selbst zählen nicht für Elo, Statistik, Leitplan und Erfolge',
    ],
  },
  {
    version: '2.50.0',
    date: '2026-12-30',
    items: [
      'Neu: „Mit dir selbst spielen“ (Spielen) – beide Seiten selbst ziehen, Stockfish zeigt die besten Züge',
      '„Was droht?“ im Analysebrett: die Drohung der Gegenseite als Text und auf Wunsch als roter Pfeil',
      '„Frag den Coach“ zur aktuellen Stellung: Was droht? Wie verteidige ich mich? Wer steht besser? Was ist der Plan? – ohne KI aus der Engine, mit KI ausführlich und auch für eigene Fragen',
    ],
  },
  {
    version: '2.49.1',
    date: '2026-12-29',
    items: [
      'Nach dem Lösen verschwinden „Tipp“, „Hinweis“ und „Lösung zeigen“ – bei Rechnen, Lektionsaufgaben, Sterne-Aufgaben, „Was droht?“ und Aufgaben',
      'Figurensymbole (♘f3 statt Sf3) jetzt überall – Zuglisten, Puzzle-Lösungen, Erklärungen, Online-Partien, Rechnen, Coach – und standardmäßig eingeschaltet',
    ],
  },
  {
    version: '2.49.0',
    date: '2026-12-28',
    items: [
      'Android: Züge in Online-Partien kommen jetzt sofort als Benachrichtigung – solange eine Partie läuft, hält die App im Hintergrund die Verbindung zum Server offen (Anzeige „Wartet auf Züge“, abschaltbar)',
      'Live-Partien: „Du bist am Zug“ kommt auch, wenn du die App gerade erst verlassen hast',
    ],
  },
  {
    version: '2.48.0',
    date: '2026-12-28',
    items: [
      'Benachrichtigungen jetzt auch in der Android-App (ohne Google-Dienste): Herausforderungen, „Du bist am Zug“, Partieende, Remisangebote, Aufgaben – einschalten unter Einstellungen → Benachrichtigungen',
      'Online-Partien melden jetzt auch das Ergebnis (gewonnen/verloren/Remis, z. B. bei Aufgabe oder abgelaufener Zeit), Remisangebote und Bitten um Zurücknahme',
    ],
  },
  {
    version: '2.47.0',
    date: '2026-12-28',
    items: [
      'Wochenberichte zum Nachlesen: alle abgeschlossenen Wochen der letzten sechs Monate, mit Durchblättern (Training → Wochenberichte oder im Leitplan „Letzte Woche“)',
      'Gemeinsames Gerät: Meldet sich ein anderer Spieler an, fragt die App, ob das Gerät für ihn geleert werden soll – so hat jeder seinen eigenen Plan',
      'Beim Abmelden wird der letzte Stand noch auf den Server geladen',
      'Rechnen & Visualisieren: Stellungen aus allen passenden Puzzles um deine Wertung (Tausende statt 15) – die letzten 500 kommen nicht wieder',
    ],
  },
  {
    version: '2.46.0',
    date: '2026-12-27',
    items: [
      'Gegen Fehlgriffe: Einstellungen → Figurenbewegung – „Nur Ziehen“ zeigt beim Antippen nur die Laufwege, gezogen wird durch Schieben',
      'Zugbestätigung mit ✓/✗: nie, nur Fernschach, online (außer Bullet) oder immer – dann auch bei Puzzles und gegen den Computer',
    ],
  },
  {
    version: '2.45.0',
    date: '2026-12-26',
    items: [
      'Prinzipien-Check: Die Nachbesprechung erkennt Verstöße gegen die Eröffnungsprinzipien in deinen Partien (frühe Dame, späte Rochade, dieselbe Figur mehrfach, Randbauernzüge, Figuren zu Hause) – mit Link zum Warum',
      'Schachprinzipien zeigen oben, welche Prinzipien du in deinen letzten Partien am häufigsten verletzt',
      'Neu: Kandidatenzüge-Training (Training → Taktik & Rechnen) – erst 2–3 Kandidaten suchen, dann entscheiden; Stockfish bewertet jeden Kandidaten',
    ],
  },
  {
    version: '2.44.0',
    date: '2026-12-26',
    items: [
      'Schachprinzipien: neuer Bereich „Wie Großmeister denken“ – Kandidatenzüge, kleine Vorteile sammeln, zwei Schwächen, nicht hetzen, Prophylaxe, einfach gewinnen, Endspiele als Fundament, praktisch spielen',
      'Neuer Bereich „Damenflügel, Königsflügel, Zentrum“: was die Begriffe bedeuten, wo man angreift, Bauernmehrheit, Minoritätsangriff, verschiedenseitige Rochade',
    ],
  },
  {
    version: '2.43.0',
    date: '2026-12-26',
    items: [
      '„Frag den Coach“ unter jedem Lektionsschritt und in der Eröffnungstheorie: eigene Fragen wie „Warum ist das so?“ – mit KI-Coach zum Inhalt des Schritts beantwortet, sonst offline aus den Schachprinzipien',
      'Neue Seite „Schachprinzipien“ (Training → Dein Weg, oder bei den Lektionen): der Grundlagenplan von der Eröffnung bis zum Endspiel, jeweils mit Warum, Ausnahmen und passender Lektion',
    ],
  },
  {
    version: '2.42.0',
    date: '2026-12-25',
    items: [
      'Übungen für alle 13 Lektionen, die noch keine hatten – die Strategie-Lektionen mit Stellungen aus Meisterpartien (Spieler um 2700, der Meisterzug von Stockfish als klar bester bestätigt) samt Erklärung zum Thema',
      'Patt und falscher Läufer: eigene Aufgaben, exakt mit der Endspiel-Datenbank geprüft',
      'Nachbesprechung in jeder Partieanalyse: größter Fehler, was gut war und ein Tipp für die nächste Partie – mit KI-Coach auf Wunsch ausführlich',
      'Auswahlleisten (z. B. Bedenkzeit, Rangliste) und Auswahlfelder (z. B. Analysetiefe) auf schmalen Handys wieder lesbar',
    ],
  },
  {
    version: '2.41.1',
    date: '2026-12-25',
    items: [
      'Einstellungen als Tab unten in der Leiste (Zahnrad) – kein doppeltes Zahnrad mehr oben',
      'Freunde: das Symbol oben führt zu „Konto & Gruppen“ und sieht jetzt auch so aus',
    ],
  },
  {
    version: '2.41.0',
    date: '2026-12-25',
    items: [
      'Der Coach hat jetzt einen eigenen Tab in der unteren Leiste',
      'Den KI-Coach richtet der Administrator jetzt in den Einstellungen ein (statt in der Verwaltung); alle anderen sehen dort, ob er aktiv ist',
    ],
  },
  {
    version: '2.40.1',
    date: '2026-12-25',
    items: [
      'Erklär-Coach: zeigt, warum die KI gerade nicht antwortet (nicht angemeldet, offline, noch nicht eingerichtet) und wo man sie einrichtet',
      'Erklär-Coach: Antworten verschwinden nicht mehr hinter dem Eingabefeld',
    ],
  },
  {
    version: '2.40.0',
    date: '2026-12-25',
    items: [
      'KI-Coach (optional): Mit einer Sprach-KI auf eurem Server – kostenlos z. B. mit Ollama – beantwortet der Erklär-Coach freie Fragen zum Schach auf Grundlage deiner Partien, Fehler und Übungen. Ohne KI antwortet er wie bisher aus deinen Daten',
    ],
  },
  {
    version: '2.39.0',
    date: '2026-12-24',
    items: [
      'Erklär-Coach: Stell Fragen zu deinem Spiel – „Wie stehe ich da?“, „Was soll ich üben?“, „Was war mein größter Fehler?“, „Warum verliere ich?“ – die Antworten kommen aus deinen Partien und Übungen, offline und ohne KI',
    ],
  },
  {
    version: '2.38.0',
    date: '2026-12-24',
    items: [
      'Leitplan: dein Spielerprofil – Stärken und Schwächen in sechs Bereichen (Wachsamkeit, Taktik, Eröffnung, Mittelspiel, Endspiel, Zeiteinteilung), berechnet aus deinen Partien und Übungen, mit Verlauf',
      'Deine Schwächen bekommen jetzt einen eigenen Block in der täglichen Einheit',
    ],
  },
  {
    version: '2.37.0',
    date: '2026-12-23',
    items: [
      'Eröffnungen: erst die Theorie, dann die Praxis – zu allen 18 Eröffnungen die Idee, warum sie gut ist, die Pläne beider Seiten und worauf du achten musst',
    ],
  },
  {
    version: '2.36.3',
    date: '2026-12-23',
    items: [
      'Leitplan, Wochenpartie: zählt jetzt jede Partie der Woche (auch online und von Lichess/chess.com) und jede abgeschlossene Besprechung – und zeigt, welcher Teil noch fehlt',
    ],
  },
  {
    version: '2.36.2',
    date: '2026-12-23',
    items: [
      'Behoben: Die Übungsrunden zu den Lektionen fehlten in der Android-App und auf dem eigenen Server („keine Übungen“) – im Browser hing dadurch auch das Update auf 2.36',
    ],
  },
  {
    version: '2.36.1',
    date: '2026-12-22',
    items: [
      'Partieanalyse: Klick auf Patzer, Fehler, Verpasst usw. in der Zusammenfassung springt zum Zug – weitere Klicks zum nächsten',
    ],
  },
  {
    version: '2.36.0',
    date: '2026-12-21',
    items: [
      'Dein Leitplan: Fehlerquote mit Ziel je Stufe, die Trainingseinheit für heute (20, 40 oder 60 Minuten), Empfehlungen aus deinen Partien und ein Wochenrückblick',
      'Sicherheits-Check: sicher oder Patzer? Vor jedem Zug prüfen – und bei einem Patzer die Widerlegung selbst finden',
      'Lektionen festigen: nach 32 Lektionen eine Übungsrunde mit 6 echten Puzzles zum Thema, als eigener Schritt im Stufen-Pfad',
      'Wiederholung: Aufgaben aus abgeschlossenen Lektionen kommen nach 1, 3, 7, 16 und 35 Tagen wieder',
    ],
  },
  {
    version: '2.35.0',
    date: '2026-12-20',
    items: [
      'Partien von Lichess und chess.com kommen jetzt mit Uhr und Zugzeiten – und zählen in Einblicken, gespielter Stärke und Eröffnungen mit',
      '„Deine Eröffnungen“: mit „Üben“ direkt zur passenden Linie im Eröffnungstrainer oder ins Konter-Training',
      'Zeitnot bei Online-Partien genauer: die Uhr läuft erst ab dem dritten Halbzug',
    ],
  },
  {
    version: '2.34.0',
    date: '2026-12-19',
    items: [
      'Partieanalyse: „Gespielt wie ≈ 1350“ – deine gespielte Stärke im Vergleich zu deiner Wertung, auch in der Partienliste und als Verlauf in der Statistik',
      '„Fehler nochmal versuchen“: alle eigenen Fehler einer Partie der Reihe nach selbst korrigieren',
      'Puzzle-Rush in drei Varianten: 3 Minuten, 5 Minuten oder Survival ohne Uhr – jeweils mit eigenem Rekord',
      'Statistik: Erfolg je eigener Eröffnung, Genauigkeit je Partiephase und Fehler in Zeitnot',
    ],
  },
  {
    version: '2.33.0',
    date: '2026-12-19',
    items: [
      'Endspiel-Training mit der Endspiel-Datenbank des Servers: der Gegner verteidigt perfekt, und du siehst sofort, wenn ein Zug den Gewinn verschenkt – mit den richtigen Zügen und „Zug zurücknehmen“',
      'Neue Endspiele: Dame gegen Bauer auf der 7. Reihe, Turm gegen Bauer',
      'Statistik: deine Stärken und Schwächen je Puzzle-Thema; „Meine Schwächen“ übt gezielt die schwächsten Themen',
    ],
  },
  {
    version: '2.32.0',
    date: '2026-12-19',
    items: [
      'Tagespuzzle: jeden Tag ein Puzzle für alle, der erste Versuch zählt – mit Rangliste der Gruppe und Serie (auch offline spielbar)',
      'Puzzle-Duell: fordere deine Gruppe heraus – alle lösen dieselben 40 Puzzles gegen die Uhr, wer mehr schafft, gewinnt',
      'Endspiel-Datenbank auf dem Server (Verwaltung): Endspiele mit bis zu 5 Steinen werden exakt bewertet – „Weiß gewinnt“ oder „Remis“ im Analysebrett',
      'Über 1.700 Puzzles zum Thema Grundreihe',
      'Server-Puzzle-Vorrat kann sich monatlich automatisch ergänzen',
    ],
  },
  {
    version: '2.31.0',
    date: '2026-12-19',
    items: [
      'Partieanalyse: frei auf dem Brett ziehen – bessere Züge als eigene Variante ausprobieren, die Engine bewertet mit; „Bester Zug“ spielt die Antwort, danach zurück zur Partie, weiter im Analysebrett oder gegen den Computer',
      'Die Karte „Neuer Erfolg“ lässt sich nach oben wegwischen, am Computer per × oder Klick daneben schließen',
    ],
  },
  {
    version: '2.30.1',
    date: '2026-12-19',
    items: [
      'Partieanalyse: die Zugliste sitzt jetzt direkt am Brett (am Handy als Leiste darüber) – ein Klick springt zum Zug, Fehler sind markiert',
      'Stellung aufbauen: beim schnellen Wechsel in der Figurenleiste wird jetzt immer die richtige Figur gesetzt',
    ],
  },
  {
    version: '2.30.0',
    date: '2026-12-18',
    items: [
      'Puzzle-Vorrat auf dem eigenen Server: rund 3,6 Millionen Aufgaben aus der Lichess-Datenbank (in der Verwaltung zu laden) – angemeldet bekommst du daraus nur Puzzles, die du noch nicht kennst',
      'Offline geht alles weiter: die App hält einen Stapel davon auf dem Gerät bereit, dazu ihre eigenen 68.800 Puzzles; Gespieltes wird später nachgemeldet',
      'Thema „Grundreihe“ wird bei Lichess-Puzzles jetzt erkannt',
    ],
  },
  {
    version: '2.29.1',
    date: '2026-12-18',
    items: [
      'Mehr als dreimal so viele Puzzles: 68.800 statt 21.000',
      'Keine schnellen Wiederholungen mehr: zuerst kommen Puzzles, die du noch nie gespielt hast; verpatzte kommen nur noch geplant wieder (nach 1, 3, 7 und 16 Tagen)',
      'Auch im Lernmodus und beim Überspringen merkt sich die App, was du schon gesehen hast – auch über mehrere Geräte',
    ],
  },
  {
    version: '2.29.0',
    date: '2026-12-18',
    items: [
      'Analysebrett: Stellung aufbauen – Figuren antippen oder aufs Brett ziehen, Zugrecht und Rochade einstellen; die App prüft, ob die Stellung spielbar ist',
      'Analysebrett: Meisterpartien – welche Züge starke Spieler in der Stellung spielen und wie es ausging; antippen spielt den Zug',
    ],
  },
  {
    version: '2.28.0',
    date: '2026-12-18',
    items: [
      'Schnellerer Start: Seiten werden erst geladen, wenn du sie öffnest',
      'Puzzles laden viel schneller – nur die Aufgaben rund um deine Wertung statt aller 21.000 auf einmal',
      'Neu im Repertoire: „Aus deinen Partien“ – auf Knopfdruck zeigt die App, welche Eröffnungen du wirklich spielst, wo du die Linie verlässt und wie es läuft; übernommen wird nur, was du auswählst',
      'Server: Daten liegen jetzt in einer Datenbank (SQLite); die bisherigen Dateien werden beim ersten Start automatisch übernommen',
    ],
  },
  {
    version: '2.27.3',
    date: '2026-12-18',
    items: [
      'Unter der Haube: Coach, Online-Partie und Partie-Analyse als eigene, geprüfte Bausteine – Browser und Server nutzen dieselben Schachregeln',
      'Strengere automatische Prüfungen und viele neue Tests, auch für Speichern und Synchronisieren',
    ],
  },
  {
    version: '2.27.2',
    date: '2026-12-18',
    items: [
      'Unter der Haube aufgeräumt: Server in klare Module aufgeteilt, Spielregeln als eigener, geprüfter Baustein',
      'Automatische Prüfungen von Code-Stil und Typen; deutlich mehr Tests für Zugbewertung und Erklärungen',
      'Zu zweit: Remis durch Wiederholung heißt jetzt wie überall „dreifache Stellungswiederholung“',
    ],
  },
  {
    version: '2.27.1',
    date: '2026-12-18',
    items: [
      'Sicherheit: Benachrichtigungen gehen nur noch an die Push-Dienste der Browser – der Server lässt sich nicht mehr dazu bringen, Anfragen an andere Adressen (z. B. im Heimnetz) zu schicken',
      'Abmelden trägt die Benachrichtigungen dieses Geräts aus; meldet sich jemand anderes auf demselben Gerät an, bekommt nur noch er die Meldungen',
      'Gelöschte Konten verlieren auch Aufgaben und Benachrichtigungs-Abos, gesperrte bekommen keine Meldungen mehr',
      'Zuschauen bei beendeten Partien anderer nur noch kurz nach dem Ende',
    ],
  },
  {
    version: '2.27.0',
    date: '2026-12-17',
    items: [
      'Online-Wertungen je Bedenkzeit: Blitz, Schnellschach und Fernschach getrennt (die Gesamtwertung bleibt)',
      'Online-Statistik: Wertungsverlauf, Bilanz nach Farbe und Bedenkzeit, häufigste Gegner, deine Eröffnungen',
      'Duell-Seite: Bilanz gegen eine Person, letzte Ergebnisse, Serie, Wertungen im Vergleich und alle gemeinsamen Partien',
      'Benachrichtigungen (Einstellungen → Benachrichtigungen): Herausforderung, „Du bist am Zug“, neue Turnierpartie, neue Aufgabe – auch wenn die App zu ist (im Browser bzw. als installierte Web-App)',
      'Zuschauen: laufende Partien deiner Gruppe live mitverfolgen',
      'Reaktionen in Online-Partien: 👍 🤝 😮 😅 🔥 💪 🙈 👏 – erscheinen beim Gegner als Sprechblase',
      'Dialoge schließen sich beim Seitenwechsel (z. B. Zurück-Taste) und verdecken die neue Seite nicht mehr',
    ],
  },
  {
    version: '2.26.0',
    date: '2026-12-17',
    items: [
      'Rund 18.600 neue Puzzles aus der Lichess-Puzzle-Datenbank (beliebt, oft gespielt, von Einsteiger bis Meister) – zusammen über 21.000',
      'Eigene Partien von Lichess oder chess.com holen (Meine Partien): Benutzername eingeben, dein Server analysiert sie, Fehler landen im Fehler-Training',
      'Zu zweit an einem Gerät: gegeneinander am selben Handy oder Tablet, mit oder ohne Uhr, das Brett dreht sich auf Wunsch mit',
      'Aufgaben: Stellung im Analysebrett aufbauen und an die Familie schicken; die App prüft die Lösung mit der Engine, du siehst das Ergebnis',
      'Eltern-Ansicht für Gruppen-Admins: Aktivität der letzten 14 Tage, Puzzles, Lektionen, Fehler-Training, Genauigkeit, häufigste Fehler und gelöste Aufgaben – abschaltbar beim Mitglied',
    ],
  },
  {
    version: '2.25.0',
    date: '2026-12-17',
    items: [
      'Partie gegen den Computer: Züge in der Zugliste anklicken (oder ← →) zeigt frühere Stellungen; „Zur aktuellen Stellung“ oder → bis zum Ende führt zurück',
      'Rochade auch durch Ziehen des Königs auf den eigenen Turm (z. B. e1 auf h1)',
      'Züge im Coach-Text (bester Zug, Alternativen, Buchzug, Drohung) erscheinen beim Darüberfahren oder Antippen als Pfeil auf dem Brett',
      'Coach markiert eigene Figuren, die angegriffen und nicht gedeckt sind (roter Punkt) – abschaltbar über das Zahnrad im Coach',
      'Zug eintippen: Enter drücken, z. B. „Sf3“, „e4“, „0-0“ oder „e2e4“ schreiben, Enter – der Zug wird gespielt',
      'Mausrad über dem Brett blättert durch die Züge (Partie, Analyse, Besprechung, Online, Meisterpartien)',
      'Figurensymbole in Zuglisten (♘f3 statt Sf3) – einschaltbar unter Einstellungen → Darstellung',
      'Fokus-Modus (Taste Z oder Auge oben rechts): nur Brett, Uhren, Zugliste und Steuerung',
      'Brettgröße am Computer selbst einstellen: an der unteren rechten Ecke des Bretts ziehen, Doppelklick setzt zurück',
      'Springer-Pfeile werden als „L“ gezeichnet (zwei Felder, dann eins zur Seite) – eigene Pfeile und die Hinweis-Pfeile des Coachs',
      'Rechtsklick-Pfeile folgen dem Bewegungsmuster der Figur: Beim Ziehen werden ihre möglichen Felder markiert und der Pfeil rastet nur dort ein (Springer im L, Läufer diagonal …). Klick ohne Ziehen zeichnet einen Kreis, Shift = rot, Alt = blau, Linksklick löscht alles',
      'Vorzüge (Premove) auch gegen den Computer: Während er überlegt, kannst du deinen nächsten Zug vormerken – er wird sofort gespielt, wenn du dran bist. Abschaltbar unter Einstellungen → Spiel',
    ],
  },
  {
    version: '2.24.1',
    date: '2026-12-16',
    items: [
      'Flüssigeres Scrollen auf Handys und Tablets: Hintergrund und Leisten werden beim Scrollen nicht mehr ständig neu berechnet',
    ],
  },
  {
    version: '2.24.0',
    date: '2026-12-16',
    items: [
      'Komplett neues Design: fast schwarzes Graphit (bzw. warmes Papierweiß im hellen Modus), Limette aus dem App-Symbol als Akzent, Pfeifengelb für Coach und Erfolge',
      'Eigene Schriften für Titel, Zahlen und Text – in der App enthalten, funktionieren offline',
      'Startseite neu: Begrüßungskarte mit Datum und schräg gelegtem Brett, große Kennzahlen, Kacheln im Raster',
      'Runde Pillen-Knöpfe, schwebende Navigation auf dem Handy, Dialoge als Bottom-Sheet, Coach-Hinweise als Sprechblasen',
      'Computer: schlanke Seitenleiste, die beim Darüberfahren ausklappt (oder sich fest aufklappen lässt), mit gleitender Markierung',
      'Schnellsuche mit Strg+K (Mac: ⌘K): zu jeder Seite und jedem Training springen',
      'Viele Animationen: Inhalte gleiten nacheinander herein, Zahlen zählen hoch, Ringe füllen sich, Licht folgt der Maus, Klick-Wellen auf Knöpfen, das Brett der Begrüßungskarte neigt sich mit der Maus',
      'Hinweise blockieren keine Klicks mehr und erscheinen am Computer unten rechts',
      'Eigene Auswahllisten mit Animation statt der Browser-Klapplisten',
      'Neue Figurensätze (Merida, Chessnut, Spatial) und Brettfarben (CoaChess-Salbei, Sand, Nacht) mit Vorschau in den Einstellungen',
      'Feiern: Konfetti bei Siegen, Funkenregen bei gelösten Aufgaben, Serien-Anzeige und neue Erfolge als animierte Karte',
      'Tastenkürzel: H Tipp, U Zurück, F Drehen, bei Puzzles H/L/N – „?“ zeigt alle Kürzel der Seite; Tooltips an Knöpfen',
      'Training nach Themen gegliedert, Einstellungen am Computer mit Inhaltsverzeichnis',
      'Kopfzeile am Computer: deine Wertungen, Hell/Dunkel-Umschalter und Profil',
      'Diagramme in der Statistik: weiche Kurven, zeichnen sich beim Öffnen, Werte beim Darüberfahren; schimmernde Platzhalter beim Laden',
      'Behoben: Der Coach zeigte manchmal „undefined“ statt eines Tipps, wenn die Seite neu gezeichnet wurde, während er noch rechnete',
      'Behoben: Bei Online-Partien am Computer war das Brett zu groß und die eigene Uhr lag unter dem Bildschirmrand',
    ],
  },
  {
    version: '2.23.2',
    date: '2026-12-15',
    items: [
      'Updates kommen jetzt auch hinter Cloudflare zuverlässig an: Die App holt neue Dateien immer frisch vom Server, statt alte Zwischenstände aus dem Cache zu bekommen',
    ],
  },
  {
    version: '2.23.1',
    date: '2026-12-15',
    items: [
      'Update-Knopf zuverlässiger: Hängt das Aktivieren der neuen Version, lädt die App nach wenigen Sekunden frisch vom Server',
      'Einstellungen: neuer Knopf „Frisch laden“ (Web-App) – Fortschritt und Einstellungen bleiben erhalten',
      'Docker-Image ohne Zusatz-Manifeste, damit Unraid neue Versionen zuverlässig erkennt',
    ],
  },
  {
    version: '2.23.0',
    date: '2026-12-15',
    items: [
      'Der Schachtrainer heißt jetzt CoaChess – mit neuem Icon: der Springer als Coach mit Trainerpfeife',
      'Dein Fortschritt, deine Partien und dein Konto bleiben unverändert erhalten',
    ],
  },
  {
    version: '2.22.0',
    date: '2026-12-15',
    items: [
      'Neu: Mini-Turniere im Freunde-Tab – jeder gegen jeden (oder Hin- und Rückrunde) als Fernschach, mit Tabelle und Feinwertung',
      'Analyse auf dem Server: Fertige Partien rechnet dein Server im Hintergrund durch, auch wenn die App zu ist – Online-Partien automatisch für beide Spieler. Eigene Fehler landen von selbst im Fehler-Training',
      'Backups: Der Server sichert täglich alle Konten und Fortschritte (14 Tage); in der Verwaltung herunterladen, sofort sichern oder wiederherstellen',
      'Verwaltung: Server-Übersicht mit Konten, Online-Partien, Engine-Auslastung, Speicherplatz und Systemlast',
      'Regelkurs: neue Lernspiele „Dame gegen Bauern“, „Turm gegen Bauern“ und „Schlagen, ohne geschlagen zu werden“',
      'Lernpartie: Bei den ersten Partien (und gegen Bruno aus dem Kurs) leitet der Coach die Eröffnung Schritt für Schritt an und fasst am Ende zusammen',
    ],
  },
  {
    version: '2.21.0',
    date: '2026-12-15',
    items: [
      'Neu: Server-Engine – dein Schachtrainer-Server rechnet mit echtem Stockfish 19 auf der Hälfte seiner Kerne (einstellbar)',
      'Angemeldet laufen Coach-Bewertungen (Tiefe 18), Partieanalyse (Tiefe 20, mehrere Stellungen gleichzeitig) und Analysebrett auf dem Server – deutlich schneller und tiefer als im Browser',
      'Ohne Verbindung rechnet die App automatisch wieder selbst; Gegner und Puzzles bleiben immer auf dem Gerät. Abschaltbar unter Einstellungen → Engine',
    ],
  },
  {
    version: '2.20.1',
    date: '2026-12-15',
    items: [
      'Coach schneller: Er rechnet die Stellung schon, während du nachdenkst – spielst du einen der besten Züge, steht die Bewertung sofort da',
      'Die Bewertung deines letzten Zuges steht jetzt zuerst im Coach, vor Tipps und Drohungen',
      'Partieanalyse schneller: Stellungen, die der Coach schon kennt, werden nicht noch einmal gerechnet; ohne Mehrkern-Engine rechnen mehrere Engines parallel',
      'Auf starken Geräten (Mehrkern-Engine, ab 4 Kernen) rechnet der Coach tiefer (16 statt 13) und mit mehr Kernen',
      'Analysetiefe „Automatisch“ (neuer Standard): die genaue Analyse im Hintergrund rechnet auf starken Geräten bis Tiefe 18',
    ],
  },
  {
    version: '2.20.0',
    date: '2026-12-15',
    items: [
      'Neu: Kurs „Schach von null“ (Training) – alle Regeln für absolute Neulinge: Brett, jede Figur mit Sterne-Aufgaben, Schach, Matt und Patt, Rochade, en passant, Umwandlung und Remis',
      'Bauernspiel gegen den Computer als erstes kleines Spiel – und am Ende des Kurses die erste Partie gegen Bruno',
      'Anfänger-Modus (Einstellungen → Lernen): Startseite mit einem klaren nächsten Schritt, aufgeräumtes Training und eine einfachere Partie-Einstellung; beim ersten Start fragt die App, ob man die Regeln schon kennt',
      'Neue Lektion „Eröffnungen kontern: worauf du achten musst“ – die vier Fragen nach jedem Eröffnungszug, frühe Dame bestrafen, Gambits richtig behandeln (auch oben im Konter-Training)',
      'Stufen-Pfad: neue Stufe „Neuling“ vor „Einsteiger“ (wird übersprungen, wenn du die Regeln schon kennst)',
    ],
  },
  {
    version: '2.19.0',
    date: '2026-12-14',
    items: [
      'Neu: Konter-Training (Training → Konter-Training) – 55 Eröffnungen, die dir als Gegner begegnen, vom Schäfermatt-Versuch bis zum Londoner System',
      'Zu jeder Eröffnung: was der Gegner vorhat, Stärken und Schwachstellen, der Konter-Plan und eine mit Stockfish geprüfte Antwortlinie mit Erklärung zu jedem Zug',
      'Lernen, Üben in wachsenden Abständen oder direkt gegen den Computer ausspielen – und sehen, welche Eröffnungen dir in deinen Partien am häufigsten begegnen',
      'Mehrere Abzweigungen pro Eröffnung (was, wenn der Gegner anders weiterspielt?) – beim Üben kommt jede davon zufällig dran',
      'Einschätzung je Eröffnung: bestrafbar, riskant oder ausgeglichen – plus „Vorsicht“-Hinweise auf typische eigene Fehler; häufige Eröffnungen stehen oben',
      'Partie besprechen und Fehler-Training verlinken direkt zum passenden Konter, erkannt an der Stellung statt an der genauen Zugfolge',
    ],
  },
  {
    version: '2.18.0',
    date: '2026-12-12',
    items: [
      'Neuer Tab „Freunde“: wartende Partien und Herausforderungen, Rangliste, Mitglieder mit „Spielen“-Knopf, Einladen und Code eingeben – nach Gruppe filterbar',
      'Die Statistik erreichst du jetzt über die Zahlen auf der Startseite oder die Kachel im Training',
    ],
  },
  {
    version: '2.17.0',
    date: '2026-12-11',
    items: [
      'Neue Klänge: echte Figurenklänge beim Ziehen, Schlagen, Schach und Rochade, weiche Klaviertöne für gelöste Puzzles, Sieg und Niederlage',
      'Einstellungen → Töne: Klang-Set wählen (Holzfiguren & Klavier, Lichess sfx, Synthetisch) und alle Klänge vorhören',
    ],
  },
  {
    version: '2.16.0',
    date: '2026-12-11',
    items: [
      'Neues, schlichtes Design: ruhige Grautöne, eine Akzentfarbe, flache Knöpfe und Karten, dezent getönte Symbole',
      'Partie, Puzzle und Online-Partie passen auf dem Handy ohne Scrollen auf den Bildschirm – Tipps, Coach und Knöpfe sind direkt unter dem Brett sichtbar',
      'Aufgeräumte Startseite: die sechs wichtigsten Bereiche, alles Weitere im Training',
      'Der bisherige Stil bleibt wählbar: Einstellungen → Darstellung → Stil „Klassisch“',
      'Dazu: Dialoge passen auf jeden Bildschirm, ausgeblendete Umschalter bleiben verborgen, schmalere Listen am Desktop',
    ],
  },
  {
    version: '2.15.1',
    date: '2026-12-11',
    items: [
      'Dialoge passen auf jeden Bildschirm: der Inhalt scrollt, die Knöpfe bleiben immer erreichbar',
      'Umschalter, die nichts zu wählen haben (z. B. nur eine Gruppe), werden wieder ausgeblendet',
      'Listen und Einstellungen auf großen Bildschirmen angenehm schmal statt über die volle Breite',
      'Keine leeren Kästen mehr (Endspiel-Training, Brettvision)',
    ],
  },
  {
    version: '2.15.0',
    date: '2026-12-11',
    items: [
      'Nach jeder Partie direkt „Partie besprechen“ – die Besprechung startet nach der Analyse von selbst',
      'Online-Partie: frühere Stellungen ansehen (auf einen Zug tippen oder Pfeiltasten), Warnton unter 10 Sekunden, Ton bei neuer Herausforderung, Online-Status des Gegners wird laufend aufgefrischt',
      'Neue Seite „Konto & Gruppen“ (Einstellungen → Synchronisierung): Gruppen, Profil, Passwort, eigene Daten',
      'Willkommenskarte beim ersten Start',
      'Puzzles bis Wertung 2500 – schwerere Aufgaben für starke Spieler',
      'Texte passen jetzt zu Gruppen (Familie & Freunde)',
    ],
  },
  {
    version: '2.14.0',
    date: '2026-12-11',
    items: [
      'Gruppen wie bei Lichess-Teams: z. B. „Familie“ und „Schachfreunde“, jede mit eigenem Einladungslink – man sieht nur Leute aus gemeinsamen Gruppen',
      'Rangliste und Online-Lobby lassen sich nach Gruppe filtern',
      'Offene Herausforderung „Wer spielt?“: wer aus der Gruppe zuerst annimmt, spielt',
      'Gruppen-Admins können einladen, Codes erneuern und Mitglieder entfernen; Gruppen beitreten und verlassen unter Einstellungen → Synchronisierung',
      'Administrator: vorläufiges Passwort erzeugen, Konten sperren; eigenes Passwort ändern in den Einstellungen',
      'Bestehende Konten sind automatisch in der Gruppe „Familie“ (mit dem bisherigen Einladungscode)',
    ],
  },
  {
    version: '2.13.0',
    date: '2026-12-11',
    items: [
      'Datenschutz-Seite: was gespeichert wird und wer was sieht (Einstellungen → Lizenzen oder beim Registrieren)',
      'Eigene Daten herunterladen und Konto selbst löschen (Einstellungen → Synchronisierung)',
      'Server gehärtet: läuft ohne Root-Rechte, strenge Sicherheits-Header, Grenzen für Konten und Speicher, Schutz gegen gefälschte Absenderadressen',
      'Verwaltung: Betreiberangabe für die Datenschutz-Seite',
    ],
  },
  {
    version: '2.12.0',
    date: '2026-12-10',
    items: [
      'Partie besprechen: Die wichtigsten Momente einer Partie der Reihe nach – erst selbst den besten Zug suchen (zwei Versuche, Hinweis), dann die Auflösung mit Pfeilen, Erklärung und bester Variante',
      'Am Ende: wie viele Momente du selbst gefunden hast; die übrigen Stellungen kommen ins Fehler-Training',
      'Kleinkorrektur: an einigen Stellen erschien „null“ als Text',
    ],
  },
  {
    version: '2.11.1',
    date: '2026-12-10',
    items: [
      'Fast doppelt so viele Puzzles: jetzt über 2500 Aufgaben aus Turnierpartien (Elo 2200+), alle mit Stockfish geprüft und neu nach Schwierigkeit bewertet – dein bisheriger Fortschritt bleibt erhalten',
    ],
  },
  {
    version: '2.11.0',
    date: '2026-12-10',
    items: [
      'Online: Revanche mit einem Tipp (Farben getauscht) – nach der Partie oder direkt im Ergebnis-Fenster',
      'Online: Vorzüge bei Partien mit Uhr – den nächsten Zug schon eingeben, während der Gegner überlegt',
      'Online: in ungewerteten Partien um Zurücknahme bitten; der Gegner kann zustimmen oder ablehnen',
      'Online: Bilanz gegeneinander in der Spielerliste und eigene Tafel „Online“ in der Rangliste',
      'Laufende Partie gegen den Computer wird synchronisiert: am Handy anfangen, am PC weiterspielen',
      'Meine Partien: Filter Computer / Online / Importiert',
      'Lizenzen & Dank in den Einstellungen ergänzt (u. a. Lichess-Broadcast-Datenbank)',
    ],
  },
  {
    version: '2.10.0',
    date: '2026-12-10',
    items: [
      'Online spielen gegen die Familie (Spielen → Online gegen die Familie): Herausforderung mit Farbwahl, gewertet oder ungewertet',
      'Mit Uhr – Bullet, Blitz, Schnellschach, Klassisch (mit Inkrement) – oder als Fernschach mit 1, 3 oder 7 Tagen pro Zug',
      'Züge kommen sofort beim Gegner an; Remis anbieten, Aufgeben, Abbrechen vor dem ersten Zugpaar; eigene Online-Wertung',
      'Beendete Online-Partien landen automatisch in „Meine Partien“ und lassen sich mit der Engine analysieren (auch fürs Fehler-Training)',
      'Hinweis „Du bist am Zug“ auf der Startseite und am Spielen-Tab',
    ],
  },
  {
    version: '2.9.0',
    date: '2026-12-10',
    items: [
      'Familien-Rangliste: Puzzle-Wertung, Serie, Puzzles dieser Woche, Elo und Woodpecker im Vergleich (Training → Rangliste)',
      'Einladen per Link oder QR-Code – der Code ist beim Öffnen schon eingetragen',
      'Verwaltung für den Administrator: Konten ansehen und löschen, Einladungscode erneuern oder selbst festlegen',
      'Anzeigename und Sichtbarkeit in der Rangliste unter Einstellungen → Synchronisierung',
    ],
  },
  {
    version: '2.8.0',
    date: '2026-12-10',
    items: [
      'Puzzle-Wiederholung: verpatzte Puzzles kommen nach 1, 3, 7 und 16 Tagen wieder (Filter „Wiederholen“, Zähler am Puzzle-Tab)',
      'Woodpecker-Methode: fester Puzzle-Satz in mehreren Durchgängen mit Uhr – jedes Mal schneller (Training → Woodpecker)',
    ],
  },
  {
    version: '2.7.2',
    date: '2026-12-10',
    items: [
      'Robuster: Stürzt Stockfish ab (z. B. wenn Android Speicher braucht), startet die Engine automatisch neu, statt die App hängen zu lassen',
      'Voller Speicher oder beschädigte Daten führen nicht mehr zu leeren Seiten – die App bleibt bedienbar und sagt, was los ist',
      'Synchronisierung bricht bei schlechtem Netz sauber ab und erkennt Schutzseiten (z. B. Cloudflare)',
      'Puzzles: Das Brett rutscht beim automatischen Scrollen nicht mehr unter die Kopfzeile',
      'Hinter den Kulissen: automatische Tests vor jeder Veröffentlichung',
    ],
  },
  {
    version: '2.7.1',
    date: '2026-12-10',
    items: [
      'Starke Engine jetzt auch in der Android-App (als Einkern-Variante; die Android-WebView unterstützt keine Mehrkern-Engines)',
      'Klarere Hinweise in den Engine-Einstellungen',
    ],
  },
  {
    version: '2.7.0',
    date: '2026-12-10',
    items: [
      'Stockfish nutzt jetzt mehrere Prozessorkerne – Coach, Analyse und Analysebrett rechnen mehrfach schneller',
      'Starke Engine (großes Netz) als optionaler Download für genauere Analysen (Einstellungen → Engine)',
      'Menschlichere Gegner: Eröffnungen aus Meisterpartien, Fehler passend zur Spielstärke statt Zufallszügen',
      'Android: Backup exportieren und importieren funktioniert jetzt auch in der App',
    ],
  },
  {
    version: '2.6.0',
    date: '2026-12-10',
    items: [
      'Synchronisierung: Mit einem Konto auf deinem eigenen Server haben Handy und Webseite denselben Stand (Einstellungen → Synchronisierung)',
      'Konten für die ganze Familie (Registrierung mit Einladungscode), offline weiterhin voll nutzbar',
    ],
  },
  {
    version: '2.5.0',
    date: '2026-12-10',
    items: [
      'Webseite für große Bildschirme: Seitenleiste links, Brett so groß wie möglich, Zugliste, Coach und Steuerung im Panel rechts',
      'Startseite mit zwei Spalten, „Neue Partie“ mit Gegnerwahl links und Einstellungen rechts',
      'Auf dem Handy bleibt alles wie gewohnt',
    ],
  },
  {
    version: '2.4.1',
    date: '2026-12-10',
    items: [
      'Puzzles – Weiterspielen: Der Gegner antwortet jetzt nach etwa einer Sekunde (vorher auf Handys teils sehr lange, die Buttons wirkten wirkungslos)',
      'Mehrfaches Tippen stapelt keine Engine-Berechnungen mehr; Hinweis, falls Stockfish nicht antwortet',
      'Beim Weiterspielen, Beenden und „Nochmal versuchen“ wird das Brett automatisch ins Bild gescrollt',
    ],
  },
  {
    version: '2.4.0',
    date: '2026-12-09',
    items: [
      'Puzzles: „Weiterspielen“ nach dem Lösen – freie Züge, Stockfish antwortet als Gegner und bewertet jede Stellung (mit bestem Zug auf Wunsch)',
      'Nach einem falschen Zug: „Ab hier weiterspielen“ zeigt, wie der Gegner ihn widerlegt',
    ],
  },
  {
    version: '2.3.3',
    date: '2026-12-09',
    items: [
      '„Was droht?“ und Rechentraining: „Lösung zeigen“ erzeugte bei mehrfachem Tippen immer neue „Weiter“-Buttons und zählte die Übung mehrfach',
      'Lösung steht jetzt in einer Zeile mit dem Zug',
    ],
  },
  {
    version: '2.3.2',
    date: '2026-12-09',
    items: [
      'Android: Updates kommen jetzt direkt in der App („Jetzt aktualisieren“) – eine neue APK ist nur noch selten nötig',
    ],
  },
  {
    version: '2.3.1',
    date: '2026-12-09',
    items: [
      'Weniger scrollen: Puzzle-Aufgabe und Buttons direkt unter dem Brett, Wertung und Filter kompakt darunter',
      'Spiel mit Coach: Zugliste als Leiste über dem Brett, der Coach zeigt den wichtigsten Hinweis zuerst (weitere mit ‹ ›), Schalter hinter dem Zahnrad',
      'Auf kleinen Handys passt sich die Brettgröße an, damit Steuerung und Hinweise sichtbar bleiben',
    ],
  },
  {
    version: '2.3.0',
    date: '2026-12-09',
    items: [
      'Eröffnungs-Explorer: Was Spieler ab Elo 2200 spielen – 70.000 Turnierpartien, mit Erfolgsquoten, Stockfish-Bewertung und Beispielpartien',
      'Training gegen die Datenbank: Der Gegner antwortet wie die Meister, du bekommst Rückmeldung zu jedem Zug',
      'Meisterpartien nachspielen und ab jeder Stellung analysieren',
    ],
  },
  {
    version: '2.2.0',
    date: '2026-12-09',
    items: [
      'Puzzles aus echten Turnierpartien: über 1400 Aufgaben aus Partien von Spielern mit Elo 2200+, mit Angabe der Partie',
      'Stufen-Pfad: vier Stufen vom Einsteiger zum Fortgeschrittenen, jede mit Prüfung',
      'Fallen-Kurs: 12 bekannte Eröffnungsfallen selbst stellen und rechtzeitig erkennen',
      'Neuer Stil „Klassisch“ mit kräftigen grünen Buttons und Zugliste als Tabelle (alter Stil unter Einstellungen → Stil)',
    ],
  },
  {
    version: '2.1.0',
    date: '2026-12-09',
    items: [
      'Trainingsprogramm: Einstufungstest, persönliches Ziel, Wochenplan nach deinen Schwächen und Wochenbericht',
      'Coach-Schalter „Kandidaten“: erst Kandidatenzüge nennen, dann mit der Engine vergleichen',
      'Rechnen & Visualisieren: Lösungen im Kopf berechnen und Zugfolgen im Kopf verfolgen',
      'Fortgeschrittenen-Kurs: 19 neue Lektionen in 4 Kapiteln, 2 neue Endspiel-Übungen',
      'Mein Repertoire: Weiß, gegen 1.e4 und 1.d4 – mit Nebenvarianten, Karten-Training und Partien daraus',
      'Mehr Puzzles mit erkannten Motiven: Fesselung, Spieß, Abzug, Grundreihe, hängende Figuren',
    ],
  },
  {
    version: '2.0.1',
    date: '2026-12-09',
    items: [
      'Brett: Die Buchstaben a–h sind jetzt sichtbar und liegen über den Figuren',
    ],
  },
  {
    version: '2.0.0',
    date: '2026-12-08',
    items: [
      'Lektionskurs mit 25 Lektionen: Grundlagen, Taktik, Mattbilder, Strategie, Endspiel',
      'Erklärte Puzzles und ungewerteter Lernmodus',
      '„Was droht?“-Übung und Drohungsanzeige im Coach',
      'Meisterpartien mit Kommentaren und „Zug erraten“',
      'Tagesplan, 28 Erfolge und Einblicke in der Statistik',
      'Brettvision-Training und Spielstile der Gegner',
      'Jede Stellung gegen den Computer ausspielen',
      'Update-Hinweis: Neue Versionen werden jetzt angezeigt',
    ],
  },
  {
    version: '1.3.0',
    date: '2026-12-08',
    items: [
      'Partien in der Gerätedatenbank (kein „Speicher voll“ mehr)',
      'Neue Puzzle-Schwierigkeiten, Analyse-Zusammenfassung, Schwächenprofil',
      'Gewertete Partien mit eigener Elo und mitwachsender Gegner',
      'Analysebrett mit Varianten, Eröffnungs-Repertoire',
    ],
  },
];
