// Fortgeschrittenen-Kurs (ca. 1400–2000 Elo). Format wie in lessons.js.

export const CATEGORIES2 = [
  { id: 'tactics2', title: 'Taktik für Fortgeschrittene', icon: 'zap', grad: 'g-blue', desc: 'Zwischenzug, Läuferopfer, Mattnetze, Rechnen', advanced: true },
  { id: 'attack', title: 'Angriff & Verteidigung', icon: 'flame', grad: 'g-red', desc: 'Königsangriff, Bauernsturm, richtig verteidigen', advanced: true },
  { id: 'strategy2', title: 'Strategie für Fortgeschrittene', icon: 'target', grad: 'g-purple', desc: 'Bauernstrukturen, schwache Felder, Pläne, Prophylaxe', advanced: true },
  { id: 'endgame2', title: 'Endspieltheorie', icon: 'flag', grad: 'g-orange', desc: 'Freibauern, Zugzwang, Läufer- und Turmendspiele', advanced: true },
];

export const LESSONS2 = [
  // ===================== TAKTIK FÜR FORTGESCHRITTENE =====================
  {
    id: 'zwischenzug', cat: 'tactics2', title: 'Der Zwischenzug',
    steps: [
      { text: '<p>Ein <b>Zwischenzug</b> ist ein Zug, den man einschiebt, statt das „Selbstverständliche“ zu tun – meist statt zurückzuschlagen. Er funktioniert, wenn er eine Drohung schafft, die der Gegner sofort beantworten muss (Schach, Mattdrohung, Angriff auf die Dame).</p><p>Starke Spieler fragen sich vor jedem „automatischen“ Zug: <b>Gibt es vorher etwas Besseres?</b></p>' },
      { task: 'Schwarz hat gerade deine Dame auf d2 geschlagen. Musst du zurückschlagen?', fen: '4r1k1/5ppp/8/8/8/1N6/3q1PPP/4R1K1 w - - 0 1', solution: ['Rxe8#'], hint: 'Bevor du zurückschlägst: Gibt es ein Schach?', explain: 'Txe8# – statt die Dame zurückzuschlagen, setzt Weiß sofort matt. Zuerst immer Schachs, Schlagzüge und Drohungen prüfen – auch wenn ein Rückschlag „selbstverständlich“ aussieht.' },
      { quiz: 'Wann ist ein Zwischenzug besonders oft möglich?', options: ['Wenn der Gegner gerade geschlagen hat und eine eigene Figur hängt', 'Nur in der Eröffnung', 'Nur mit dem König'], answer: 0, explain: 'Nach einem Schlagzug stehen oft Figuren ungedeckt oder Linien offen. Bevor du zurückschlägst, prüfe Schachs und Angriffe auf die Dame – der Rückschlag läuft meistens nicht weg.' },
    ],
  },
  {
    id: 'greek-gift', cat: 'tactics2', title: 'Das Läuferopfer auf h7',
    steps: [
      { text: '<p>Das klassische <b>Läuferopfer auf h7</b> (auch „griechisches Geschenk“): Lxh7+ Kxh7, Sg5+ und Dh5 mit Mattangriff. Es funktioniert typischerweise, wenn:</p><ul><li>ein weißer Läufer auf d3 steht und h7 nur vom König gedeckt ist,</li><li>der Springer nach g5 springen kann (und dort nicht einfach geschlagen wird),</li><li>die Dame schnell nach h5 kommt,</li><li>ein weißer Bauer auf e5 den Verteidiger Sf6 vertrieben hat.</li></ul>', fen: 'r1bq1rk1/pppn1ppp/4p3/3pP3/1b1P4/2NB1N2/PPP2PPP/R1BQK2R w KQ - 0 8', arrows: ['d3h7', 'f3g5', 'd1h5'] },
      { quiz: 'Welche Figur fehlt Schwarz hier zur Verteidigung von h7?', fen: 'r1bq1rk1/pppn1ppp/4p3/3pP3/1b1P4/2NB1N2/PPP2PPP/R1BQK2R w KQ - 0 8', options: ['Ein Springer auf f6', 'Ein Turm auf h8', 'Die Dame auf a5'], answer: 0, explain: 'Der Springer f6 ist der wichtigste Verteidiger am Königsflügel: Er deckt h7 und das Feld h5. Hier hat der Bauer e5 ihn vertrieben – deshalb ist Schwarz anfällig für Lxh7+.' },
      { quiz: 'Wann solltest du das Läuferopfer NICHT spielen?', options: ['Wenn Schwarz nach Sg5+ mit …Kg6 oder …Lxg5 einfach entkommt', 'Wenn der Läufer auf d3 steht', 'Wenn es Schach ist'], answer: 0, explain: 'Das Opfer muss konkret berechnet werden: Kann der König nach g6 oder g8 entkommen? Kann Schwarz den Springer auf g5 schlagen? Ohne Dame auf h5 und Springer auf g5 bleibt nur ein verlorener Läufer.' },
    ],
  },
  {
    id: 'mating-net', cat: 'tactics2', title: 'Mattnetze und ruhige Züge',
    steps: [
      { text: '<p>Nicht jeder Angriff besteht aus Schachs. Oft entscheidet ein <b>ruhiger Zug</b>, der dem König das letzte Fluchtfeld nimmt – danach ist eine Mattdrohung nicht mehr abzuwehren.</p><p>Frage: <b>Welche Felder hat der gegnerische König noch? Kann ich sie mit einem Zug alle wegnehmen?</b></p>' },
      { task: 'Der Läufer h6 hat das Mattnetz schon geknüpft. Setze matt!', fen: '6k1/5p1p/6pB/8/8/8/5PPP/3Q2K1 w - - 0 1', solution: ['Qd8#'], hint: 'Welche Felder nimmt der Läufer h6 dem König weg?', explain: 'Dd8# – der Läufer h6 deckt g7 und f8, die eigenen Bauern sperren den Rest. Der eigentlich starke Zug war der ruhige Läuferzug nach h6, der das Netz vorbereitet hat.' },
      { quiz: 'Was ist ein „Mattnetz“?', options: ['Eine Stellung, in der der König kaum Felder hat und ein Matt nicht mehr abzuwehren ist', 'Ein Matt nur mit Bauern', 'Wenn beide Könige im Schach stehen'], answer: 0, explain: 'Im Mattnetz fehlt dem König der Platz. Oft genügt dann ein ruhiger Zug, um ein unabwendbares Matt vorzubereiten.' },
    ],
  },
  {
    id: 'calculation', cat: 'tactics2', title: 'Richtig rechnen',
    steps: [
      { text: '<p>Starke Spieler rechnen nicht mehr, sondern <b>strukturierter</b>:</p><ol><li><b>Kandidatenzüge</b> sammeln (zuerst Schachs, Schlagzüge, Drohungen).</li><li>Jeden Kandidaten <b>bis zu einer ruhigen Stellung</b> durchrechnen.</li><li>Die <b>stärkste Antwort des Gegners</b> annehmen, nicht die bequemste.</li><li>Am Ende <b>bewerten</b>: Material, Königssicherheit, Aktivität.</li></ol><p>Trainiere das mit dem Coach-Schalter „Kandidaten“ und im Training „Rechnen & Visualisieren“.</p>', link: ['#/calc', 'Rechentraining öffnen'] },
      { quiz: 'Mit welchen Zügen beginnst du die Suche nach Kandidaten?', options: ['Schachs, Schlagzüge und Drohungen', 'Bauernzüge am Rand', 'Königszüge'], answer: 0, explain: 'Forcierende Züge schränken die Antworten des Gegners ein – deshalb lassen sie sich am besten berechnen und enthalten fast alle taktischen Lösungen.' },
      { quiz: 'Du rechnest eine Variante. Welche Antwort des Gegners nimmst du an?', options: ['Die stärkste, auch wenn sie unangenehm ist', 'Die, die ich mir wünsche', 'Irgendeine'], answer: 0, explain: '„Hoffnungsschach“ ist der häufigste Rechenfehler: Man rechnet nur die Antworten, die einem gefallen. Prüfe immer die gefährlichste Antwort zuerst.' },
    ],
  },

  // ===================== ANGRIFF & VERTEIDIGUNG =====================
  {
    id: 'king-center', cat: 'attack', title: 'Den König in der Mitte bestrafen',
    steps: [
      { text: '<p>Bleibt der gegnerische König in der Mitte, während sich Linien öffnen, ist das oft entscheidend. Die Rezepte:</p><ul><li><b>Zentrum öffnen</b> (Bauernhebel, notfalls mit Bauernopfer),</li><li><b>Türme auf die offenen Linien</b> (e- und d-Linie),</li><li><b>Rochade verhindern</b>, z. B. durch einen Läufer auf a3/c5 oder ein Schach.</li></ul><p>Ein Musterbeispiel ist die Opernpartie von Morphy.</p>', link: ['#/classic/opera', 'Opernpartie ansehen'] },
      { quiz: 'Der Gegner hat noch nicht rochiert, die e-Linie ist halb offen. Was ist meist der beste Plan?', options: ['Das Zentrum öffnen und die Türme auf die e-Linie bringen', 'Bauern am Damenflügel ziehen', 'Den eigenen König spazieren führen'], answer: 0, explain: 'Je schneller Linien zum König geöffnet werden, desto weniger Zeit hat der Gegner zur Rochade. Entwicklungsvorsprung ist ein Vorteil, der verfliegt – nutze ihn sofort.' },
    ],
  },
  {
    id: 'pawn-storm', cat: 'attack', title: 'Bauernsturm bei entgegengesetzten Rochaden',
    steps: [
      { text: '<p>Haben die Könige auf <b>verschiedenen Seiten</b> rochiert, entsteht ein Wettrennen: Beide stürmen mit den Bauern gegen den gegnerischen König. Die eigenen Bauern vor dem König werden dabei nicht geschwächt – sie stehen ja auf der anderen Seite.</p><ul><li><b>Tempo ist alles</b>: Wer zuerst Linien öffnet, gewinnt.</li><li>Ein <b>Bauernopfer</b> zum Linienöffnen lohnt sich oft.</li><li>In der Verteidigung möglichst <b>keine Bauern vor dem eigenen König ziehen</b> – das gibt dem Angreifer einen Hebel.</li></ul>' },
      { quiz: 'Weiß hat lang, Schwarz kurz rochiert. Welcher Plan passt für Weiß?', options: ['g4–g5 und h4–h5, um Linien gegen den König zu öffnen', 'Den König zurück nach e1 bringen', 'Am Damenflügel b4 spielen'], answer: 0, explain: 'Mit langer Rochade stürmt Weiß am Königsflügel. b4 würde dagegen den eigenen König schwächen.' },
      { quiz: 'Dein König steht kurz rochiert, der Gegner stürmt mit g- und h-Bauer. Was ist meist falsch?', options: ['…h6 und …g5 ziehen, um „zurückzuschlagen“', 'Im Zentrum oder am anderen Flügel Gegenspiel suchen', 'Figuren zur Verteidigung heranführen'], answer: 0, explain: 'Bauernzüge vor dem eigenen König geben dem Angreifer Angriffsziele (Hebel) und öffnen Linien. Besser: Gegenangriff im Zentrum oder Figuren heranführen.' },
    ],
  },
  {
    id: 'defense', cat: 'attack', title: 'Richtig verteidigen',
    steps: [
      { text: '<p>Verteidigen ist eine eigene Kunst. Die wichtigsten Regeln:</p><ol><li><b>Angreifende Figuren tauschen</b> – jede getauschte Angriffsfigur schwächt den Angriff.</li><li><b>Figuren zum König</b> bringen (besonders einen Springer nach f6/f8).</li><li><b>Gegenangriff im Zentrum</b> – ein Angriff am Flügel wird am besten im Zentrum beantwortet.</li><li><b>Material zurückgeben</b>, wenn das den Angriff stoppt.</li></ol>' },
      { quiz: 'Du wirst am Königsflügel angegriffen. Was hilft am meisten?', options: ['Angreifende Figuren tauschen und Figuren zum König bringen', 'Einen Bauern am anderen Flügel gewinnen', 'Die Dame weit weg schicken'], answer: 0, explain: 'Tausch reduziert die Angriffskraft, zusätzliche Verteidiger schließen Lücken. Gier (Bauern am anderen Flügel) verliert oft die Partie.' },
      { quiz: 'Wann ist es klug, Material zurückzugeben?', options: ['Wenn dadurch ein gefährlicher Angriff gestoppt wird', 'Nie', 'Immer sofort'], answer: 0, explain: 'Ein Bauer weniger mit sicherem König ist meist besser als ein Bauer mehr in einem Mattangriff.' },
    ],
  },

  // ===================== STRATEGIE FÜR FORTGESCHRITTENE =====================
  {
    id: 'minority', cat: 'strategy2', title: 'Der Minoritätsangriff',
    steps: [
      { text: '<p>In der <b>Karlsbader Struktur</b> (typisch für das Damengambit) hat Weiß am Damenflügel zwei Bauern (a, b) gegen drei schwarze (a, b, c). Mit dem <b>Minoritätsangriff</b> b4–b5 erzeugt Weiß eine Schwäche: Nach bxc6 bleibt Schwarz ein rückständiger c-Bauer oder ein isolierter d-Bauer.</p>', fen: 'r4rk1/pp3ppp/2p5/3p4/3P4/4P3/PP3PPP/R4RK1 w - - 0 1', arrows: ['b2b4', 'b4b5'] },
      { quiz: 'Welcher Plan ist für Weiß in dieser Struktur typisch?', fen: 'r4rk1/pp3ppp/2p5/3p4/3P4/4P3/PP3PPP/R4RK1 w - - 0 1', options: ['b4–b5 (Minoritätsangriff)', 'g4–g5 am Königsflügel', 'Sofort e4 ohne Vorbereitung'], answer: 0, explain: 'Der Minoritätsangriff schafft eine dauerhafte Schwäche in der schwarzen Bauernstruktur, die Weiß später mit Figuren angreifen kann.' },
    ],
  },
  {
    id: 'majority', cat: 'strategy2', title: 'Bauernmehrheit und entfernter Freibauer',
    steps: [
      { text: '<p>Eine <b>Bauernmehrheit</b> auf einem Flügel (z. B. 2 gegen 1) kann einen Freibauern erzeugen. Liegt dieser weit vom Geschehen entfernt – ein <b>entfernter Freibauer</b> –, lenkt er den gegnerischen König ab, während der eigene König die anderen Bauern frisst.</p>', fen: '6k1/p4ppp/8/8/8/8/PP3PPP/6K1 w - - 0 1', marks: ['a2', 'b2', 'a7'] },
      { quiz: 'Was ist der Vorteil von Weiß in diesem Bauernendspiel?', fen: '6k1/p4ppp/8/8/8/8/PP3PPP/6K1 w - - 0 1', options: ['Die Mehrheit am Damenflügel – daraus wird ein entfernter Freibauer', 'Gar keiner, die Stellung ist gleich', 'Der weiße König steht aktiver'], answer: 0, explain: 'Weiß hat einen Bauern mehr am Damenflügel. Daraus entsteht ein Freibauer, der den schwarzen König weglockt – dann entscheidet der weiße König am anderen Flügel.' },
    ],
  },
  {
    id: 'weak-squares', cat: 'strategy2', title: 'Schwache Felder und Löcher',
    steps: [
      { text: '<p>Ein <b>schwaches Feld</b> (Loch) kann von keinem eigenen Bauern mehr gedeckt werden. Dort setzen sich gegnerische Figuren fest. Löcher entstehen durch Bauernzüge – vor allem, wenn der Läufer der passenden Farbe fehlt.</p><p>Hier hat Schwarz …g6 gespielt, und der schwarzfeldrige Läufer fehlt: Die Felder f6 und h6 sind dauerhaft schwach.</p>', fen: 'r4rk1/pp1b1p1p/4p1p1/8/3P4/5N2/PP3PPP/R4RK1 w - - 0 1', marks: ['f6', 'h6'] },
      { quiz: 'Welche Felder sind im schwarzen Lager geschwächt?', fen: 'r4rk1/pp1b1p1p/4p1p1/8/3P4/5N2/PP3PPP/R4RK1 w - - 0 1', options: ['f6 und h6', 'a6 und b6', 'd8 und e8'], answer: 0, explain: 'Nach …g6 deckt kein Bauer mehr f6 und h6, und ohne dunkelfeldrigen Läufer kann Schwarz sie auch mit Figuren schlecht kontrollieren. Ein weißer Springer oder die Dame auf diesen Feldern wäre sehr gefährlich.' },
    ],
  },
  {
    id: 'bishop-knight', cat: 'strategy2', title: 'Läufer gegen Springer',
    steps: [
      { text: '<p>Läufer und Springer sind etwa gleich viel wert – aber die Stellung entscheidet:</p><ul><li><b>Läufer</b> lieben <b>offene Stellungen</b> und Bauern auf <b>beiden Flügeln</b> (weite Wege).</li><li><b>Springer</b> lieben <b>geschlossene Stellungen</b>, <b>Vorposten</b> und Bauern auf nur einem Flügel.</li></ul>' },
      { quiz: 'Offene Stellung, Bauern auf beiden Flügeln. Wer hat die bessere Leichtfigur?', fen: '6k1/1p3ppp/p3n3/8/8/4B3/PP3PPP/6K1 w - - 0 1', options: ['Weiß mit dem Läufer', 'Schwarz mit dem Springer', 'Beide sind genau gleich'], answer: 0, explain: 'Der Läufer kann in einem Zug von einem Flügel zum anderen wechseln, der Springer braucht dafür viele Züge. Die Stellung ist noch ausgeglichen, aber auf lange Sicht hat der Läufer die besseren Chancen.' },
      { quiz: 'Geschlossenes Zentrum mit blockierten Bauern und einem sicheren Vorposten auf d5. Was ist besser?', options: ['Ein Springer, der auf d5 steht', 'Ein Läufer, dessen Bauern auf seiner Farbe blockiert sind', 'Kein Unterschied'], answer: 0, explain: 'Ein Springer auf einem Vorposten ist in geschlossenen Stellungen oft stärker als ein „schlechter“ Läufer hinter den eigenen Bauern.' },
    ],
  },
  {
    id: 'iqp', cat: 'strategy2', title: 'Der isolierte Damenbauer',
    steps: [
      { text: '<p>Der <b>Isolani</b> auf d4 ist zugleich Stärke und Schwäche:</p><ul><li><b>Für den Besitzer</b>: Raum, freie Linien, Vorposten auf e5/c5 – also <b>aktiv spielen</b>, Königsangriff, manchmal Durchbruch d4–d5.</li><li><b>Für den Gegner</b>: <b>Das Feld vor dem Bauern (d5) blockieren</b>, Figuren tauschen und den Bauern im Endspiel angreifen.</li></ul>', fen: 'r1bq1rk1/pp2bppp/2n1pn2/8/3P4/2NB1N2/PP3PPP/R1BQ1RK1 w - - 0 9', marks: ['d4', 'd5', 'e5'] },
      { quiz: 'Weiß hat den Isolani. Was ist der richtige Plan für Weiß?', fen: 'r1bq1rk1/pp2bppp/2n1pn2/8/3P4/2NB1N2/PP3PPP/R1BQ1RK1 w - - 0 9', options: ['Aktiv spielen: Figuren zum Königsangriff, Se5, eventuell d4–d5', 'Möglichst viele Figuren tauschen', 'Passiv abwarten'], answer: 0, explain: 'Je mehr Figuren auf dem Brett sind, desto mehr zählt die Aktivität des Isolani-Besitzers. Im Endspiel wird der Bauer dagegen zur Schwäche.' },
      { quiz: 'Und was ist der richtige Plan für Schwarz?', fen: 'r1bq1rk1/pp2bppp/2n1pn2/8/3P4/2NB1N2/PP3PPP/R1BQ1RK1 w - - 0 9', options: ['Das Feld d5 mit einer Figur blockieren und Figuren tauschen', 'Den eigenen König angreifen lassen', 'Den Isolani sofort mit der Dame schlagen wollen'], answer: 0, explain: 'Ein Springer auf d5 blockiert den Bauern ideal. Jeder Figurentausch bringt Schwarz dem günstigen Endspiel näher.' },
    ],
  },
  {
    id: 'exchanges', cat: 'strategy2', title: 'Wann tauschen?',
    steps: [
      { text: '<p>Abtausch verändert den Charakter der Stellung. Faustregeln:</p><ul><li><b>Mit Materialvorteil: Figuren tauschen</b>, Bauern behalten.</li><li><b>Unter Druck</b> (Angriff gegen dich): Angreifer tauschen.</li><li><b>Mit Raumvorteil</b>: Tausch vermeiden – der Gegner braucht Platz.</li><li>Tausche deine <b>schlechten</b> gegen seine <b>guten</b> Figuren.</li></ul>' },
      { quiz: 'Du hast einen Bauern mehr. Was ist die Faustregel?', options: ['Figuren tauschen, Bauern behalten', 'Bauern tauschen, Figuren behalten', 'Gar nichts tauschen'], answer: 0, explain: 'Je weniger Figuren auf dem Brett sind, desto stärker wirkt der Mehrbauer – im reinen Bauernendspiel ist er oft entscheidend.' },
      { quiz: 'Du hast viel Raum, der Gegner steht gedrängt. Was solltest du eher vermeiden?', options: ['Figurentausch – er befreit den Gegner', 'Weitere Entwicklung', 'Deinen Raumvorteil auszubauen'], answer: 0, explain: 'Wer wenig Platz hat, wünscht sich Tausch. Mit Raumvorteil hältst du Figuren auf dem Brett und lässt den Gegner ersticken.' },
    ],
  },
  {
    id: 'prophylaxis', cat: 'strategy2', title: 'Prophylaxe – was will der Gegner?',
    steps: [
      { text: '<p><b>Prophylaxe</b> heißt: die Pläne des Gegners erkennen und verhindern, <b>bevor</b> sie gefährlich werden. Die Frage lautet nicht nur „Was droht jetzt?“, sondern <b>„Was möchte mein Gegner als Nächstes tun – und wie verhindere ich das?“</b></p><p>Typische prophylaktische Züge: ein Luftloch gegen Grundreihenmatt, ein Bauernzug gegen ein Springerfeld, ein Turm auf eine Linie, bevor der Gegner sie öffnet.</p>' },
      { quiz: 'Der Gegner will seinen Springer über g4 nach e3 bringen. Was ist ein prophylaktischer Zug?', options: ['h3 – der Springer kann nicht nach g4', 'Ein Bauernzug am Damenflügel', 'Die Dame tauschen anbieten'], answer: 0, explain: 'h3 nimmt dem Springer das Feld g4 – der Plan des Gegners ist gestoppt, bevor er beginnt.' },
      { quiz: 'Warum ist ein „Luftloch“ (z. B. h3) oft sinnvoll?', options: ['Es verhindert ein späteres Grundreihenmatt', 'Es greift den Gegner an', 'Es entwickelt eine Figur'], answer: 0, explain: 'Ein kleiner Bauernzug zur rechten Zeit nimmt dem Gegner ganze Kombinationen. Prophylaxe ist billiger als Verteidigung.' },
    ],
  },
  {
    id: 'piece-activity', cat: 'strategy2', title: 'Die schlechteste Figur verbessern',
    steps: [
      { text: '<p>Ein Satz des Großmeisters Siegbert Tarrasch ist bis heute gültig: <b>Eine schlecht stehende Figur verdirbt die ganze Stellung.</b> In ruhigen Stellungen ist der beste Plan oft, die <b>schlechteste eigene Figur</b> auf ein besseres Feld zu bringen – und die beste gegnerische Figur abzutauschen.</p>' },
      { quiz: 'Dein Läufer steht hinter den eigenen Bauern eingesperrt. Was ist ein guter Plan?', options: ['Ihn über einen Umweg aktivieren oder gegen eine gute gegnerische Figur tauschen', 'Ihn stehen lassen', 'Alle Bauern auf seine Farbe stellen'], answer: 0, explain: 'Eine passive Figur ist wie ein Spieler weniger. Bring sie ins Spiel oder tausche sie gegen eine aktive Figur des Gegners.' },
    ],
  },

  // ===================== ENDSPIELTHEORIE =====================
  {
    id: 'king-activity', cat: 'endgame2', title: 'Der König im Endspiel',
    steps: [
      { text: '<p>Im Mittelspiel versteckt sich der König, im Endspiel ist er eine <b>starke Angriffsfigur</b> (etwa so viel wert wie eine Leichtfigur). Sobald die Damen getauscht sind: <b>König ins Zentrum!</b></p><p>Er unterstützt eigene Freibauern, stoppt gegnerische und greift schwache Bauern an.</p>' },
      { quiz: 'Die Damen sind getauscht, wenige Figuren stehen noch. Was tust du mit dem König?', options: ['Ins Zentrum bringen', 'In der Ecke lassen', 'Hinter die Bauern stellen'], answer: 0, explain: 'Ohne Damen droht kaum noch Matt. Der König im Zentrum kann in alle Richtungen eingreifen – oft entscheidet der aktivere König das Endspiel.' },
    ],
  },
  {
    id: 'zugzwang', cat: 'endgame2', title: 'Zugzwang',
    steps: [
      { text: '<p><b>Zugzwang</b>: Die Seite am Zug würde am liebsten passen, weil jeder Zug die Stellung verschlechtert. Im Bauernendspiel entscheidet oft nur, <b>wer am Zug ist</b> – die Opposition ist ein Spezialfall davon.</p>', fen: '4k3/8/4PK2/8/8/8/8/8 w - - 0 1', marks: ['e7', 'f7', 'd7'] },
      { quiz: 'Weiß ist am Zug (König f6, Bauer e6 gegen König e8). Wie endet die Partie bei bestem Spiel?', fen: '4k3/8/4PK2/8/8/8/8/8 w - - 0 1', options: ['Weiß gewinnt', 'Remis', 'Schwarz gewinnt'], answer: 0, explain: '1.e7! Kd7 2.Kf7 – der weiße König deckt e8, der Bauer wird zur Dame. Schwarz ist nach 1.e7 im Zugzwang: Er muss das Feld e8 freigeben.' },
      { quiz: 'Dieselbe Stellung, aber Schwarz ist am Zug. Und jetzt?', fen: '4k3/8/4PK2/8/8/8/8/8 b - - 0 1', options: ['Remis', 'Weiß gewinnt trotzdem', 'Schwarz gewinnt'], answer: 0, explain: '1…Kf8! – nach 2.e7+ Ke8 3.Ke6 ist Schwarz patt, und andere Versuche bringen Weiß nicht weiter. Ein einziges Tempo entscheidet zwischen Sieg und Remis.' },
      { text: '<p>Merke: Im Bauernendspiel immer zuerst fragen <b>„Wer muss ziehen?“</b> – und Wartezüge (Tempozüge) als Waffe nutzen. Übe das im Endspieltraining.</p>', link: ['#/endgame/keysq', 'Schlüsselfelder üben'] },
    ],
  },
  {
    id: 'wrong-bishop', cat: 'endgame2', title: 'Falscher Läufer und Randbauer',
    steps: [
      { text: '<p>Ein Randbauer (a- oder h-Bauer) ist im Endspiel oft schwer zu verwandeln. Mit einem Läufer, der das <b>Umwandlungsfeld nicht kontrolliert</b> („falscher Läufer“), reicht selbst ein Läufer mehr nicht: Erreicht der verteidigende König die Ecke, ist es <b>remis</b>.</p>', fen: 'k7/8/8/P7/8/8/8/2B1K3 w - - 0 1', marks: ['a8'] },
      { quiz: 'Kann Weiß diese Stellung gewinnen?', fen: 'k7/8/8/P7/8/8/8/2B1K3 w - - 0 1', options: ['Nein – der Läufer kontrolliert a8 nicht, der König bleibt in der Ecke (Remis)', 'Ja, ganz leicht', 'Nur mit Weiß am Zug'], answer: 0, explain: 'a8 ist ein helles Feld, der weiße Läufer ist dunkelfeldrig. Der schwarze König pendelt zwischen a8 und b7 – Weiß kann ihn nicht vertreiben, ohne Patt zu setzen.' },
      { quiz: 'Was kann ein Springer im Endspiel schlecht aufhalten?', options: ['Einen Randbauern', 'Einen Bauern auf der d-Linie', 'Einen blockierten Bauern'], answer: 0, explain: 'Am Rand hat der Springer nur wenige Felder – gegen einen Randbauern kommt er oft zu spät. Gleichzeitig ist ein Randbauer für den Angreifer mit Springer schwerer zu verwandeln.' },
    ],
  },
  {
    id: 'rook-endgames2', cat: 'endgame2', title: 'Turmendspiele: Lucena und Philidor',
    steps: [
      { text: '<p>Die zwei wichtigsten Lehrstellungen im Turmendspiel:</p><ul><li><b>Lucena</b> (gewinnen): König vor dem eigenen Bauern auf der 8. Reihe, der gegnerische König abgeschnitten. Gewinnmethode: „<b>Brückenbau</b>“ – der Turm schirmt den König von Seitenschachs ab.</li><li><b>Philidor</b> (remis halten): Der verteidigende Turm bleibt auf der <b>6. Reihe</b>, bis der Bauer dorthin zieht – dann gibt er von hinten Schach.</li></ul>', link: ['#/endgame/lucena', 'Lucena üben'] },
      { quiz: 'Philidor-Verteidigung: Wo steht der verteidigende Turm, solange der Bauer auf der 5. Reihe steht?', options: ['Auf der 6. Reihe', 'Auf der 1. Reihe', 'Direkt vor dem Bauern'], answer: 0, explain: 'Auf der 6. Reihe hält der Turm den gegnerischen König von seiner Bauernstütze fern. Zieht der Bauer auf die 6. Reihe, geht der Turm nach hinten und gibt Schach – der König hat dann keinen Schutz mehr.' },
      { text: '<p>Jetzt die Verteidigung selbst ausprobieren:</p>', link: ['#/endgame/philidor', 'Philidor üben'] },
      { quiz: 'Was ist im Turmendspiel meist wichtiger?', options: ['Ein aktiver Turm, auch für einen Bauern', 'Den Bauern um jeden Preis halten', 'Den Turm passiv hinter die Bauern stellen'], answer: 0, explain: 'Ein aktiver Turm, der gegnerische Bauern angreift und den König abschneidet, ist meist mehr wert als ein Bauer. Passive Türme verlieren Turmendspiele.' },
    ],
  },
];
