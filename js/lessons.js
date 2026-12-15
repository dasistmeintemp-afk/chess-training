// Lektionskurs: Grundlagen, Taktik, Mattbilder, Strategie, Endspiel.
// Schritt-Arten:
//   { text, fen?, arrows?: ['e2e4'], marks?: ['e4'], link?: [href, label] }
//   { task, fen, solution: [SAN…] (eigene Züge und Antworten abwechselnd), alts?: [SAN] (gleichwertige erste Züge),
//     hint, explain }
//   { quiz, fen?, arrows?, marks?, options: [..], answer: index, explain }
// Alle Stellungen werden mit tools/check-lessons.mjs geprüft (Legalität + Stockfish).

import { CATEGORIES2, LESSONS2 } from './lessons2.js';
import { RULES_CATEGORY, RULE_LESSONS } from './basics.js';

export { RULES_CATEGORY, RULE_LESSONS };

const CATEGORIES1 = [
  { id: 'basics', title: 'Grundlagen', icon: 'book', grad: 'g-green', desc: 'Figurenwert, Eröffnungsprinzipien, Königssicherheit, die Sicherheits-Checkliste' },
  { id: 'tactics', title: 'Taktik', icon: 'zap', grad: 'g-blue', desc: 'Gabel, Fesselung, Spieß, Abzug, Doppelangriff und mehr' },
  { id: 'mates', title: 'Mattbilder', icon: 'crown', grad: 'g-red', desc: 'Die wichtigsten Mattmuster, die man erkennen muss' },
  { id: 'strategy', title: 'Strategie', icon: 'target', grad: 'g-purple', desc: 'Offene Linien, Vorposten, Läufer, Bauernstruktur, Pläne' },
  { id: 'endgame', title: 'Endspiel', icon: 'flag', grad: 'g-orange', desc: 'Opposition, Quadratregel, Turmendspiele' },
];

const LESSONS1 = [
  // ===================== GRUNDLAGEN =====================
  {
    id: 'values', cat: 'basics', title: 'Figurenwert und Abtausch',
    steps: [
      { text: '<p>Jede Figur hat einen ungefähren Wert in <b>Bauerneinheiten</b>:</p><ul><li>Bauer = 1</li><li>Springer = 3, Läufer = 3</li><li>Turm = 5</li><li>Dame = 9</li><li>König = unbezahlbar</li></ul><p>Mit diesen Zahlen kannst du jeden Abtausch bewerten.</p>', fen: 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1' },
      { text: '<p>Grundregel: <b>Tausche nur, wenn du mindestens genauso viel bekommst, wie du gibst.</b> Eine Figur, die angegriffen und nicht gedeckt ist, nennt man <b>hängend</b> – sie kann gratis geschlagen werden.</p><p>Hier greift der weiße Läufer den schwarzen Springer an. Der Springer ist nicht gedeckt.</p>', fen: '4k3/ppp5/8/4n3/8/2B5/PPP5/4K3 w - - 0 1', arrows: ['c3e5'] },
      { task: 'Gewinne die hängende Figur.', fen: '4k3/ppp5/8/4n3/8/2B5/PPP5/4K3 w - - 0 1', solution: ['Bxe5'], hint: 'Welche schwarze Figur ist angegriffen und ungedeckt?', explain: 'Der Springer auf e5 war nicht gedeckt – du gewinnst 3 Bauerneinheiten ohne Gegenleistung.' },
      { task: 'Dein Springer kann zwei Figuren schlagen. Welche Wahl ist richtig?', fen: '4k3/pp6/3p4/4p3/1b6/3N4/PP6/6K1 w - - 0 1', solution: ['Nxb4'], hint: 'Prüfe, welche Figur gedeckt ist: Der Bauer auf e5 wird vom Bauern d6 verteidigt.', explain: 'Nach Sxe5? dxe5 hättest du einen Springer (3) für einen Bauern (1) gegeben. Der Läufer auf b4 ist dagegen ungedeckt – ein Gewinn von 3 Punkten.' },
      { quiz: 'Lohnt es sich, deinen Turm (5) für einen gegnerischen Läufer (3) zu geben?', options: ['Ja, immer', 'Nein, außer es bringt einen konkreten Vorteil (z. B. Matt)', 'Nur im Endspiel'], answer: 1, explain: 'Turm gegen Leichtfigur heißt „Qualität verlieren“ – 2 Punkte weniger. Das lohnt sich nur, wenn du dafür etwas Konkretes bekommst, etwa einen Mattangriff.' },
    ],
  },
  {
    id: 'opening-principles', cat: 'basics', title: 'Die Eröffnungsprinzipien',
    steps: [
      { text: '<p>In der Eröffnung gelten drei Grundsätze:</p><ol><li><b>Kämpfe um das Zentrum</b> (Felder d4, e4, d5, e5).</li><li><b>Entwickle deine Leichtfiguren</b> (Springer und Läufer) schnell.</li><li><b>Bringe deinen König in Sicherheit</b> – meist durch die Rochade.</li></ol>', fen: 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1', marks: ['d4', 'e4', 'd5', 'e5'] },
      { text: '<p>Eine gute Entwicklung sieht so aus: Bauern im Zentrum, Springer auf f3/c3, Läufer aktiv, König rochiert, Türme verbunden.</p><p>Faustregeln: Ziehe <b>keine Figur zweimal</b> ohne Grund, hole die <b>Dame nicht zu früh</b> heraus und ziehe nicht zu viele Randbauern.</p>', fen: 'r1bq1rk1/pppp1ppp/2n2n2/2b1p3/2B1P3/2NP1N2/PPP2PPP/R1BQ1RK1 w - - 4 6' },
      { text: '<p>Der schwächste Punkt am Anfang ist <b>f7</b> (bzw. f2 für Weiß): Er wird nur vom König verteidigt. Viele frühe Angriffe zielen genau dorthin – wie hier Dame und Läufer.</p>', fen: 'r1bqkbnr/pppp1ppp/2n5/4p2Q/2B1P3/8/PPPP1PPP/RNB1K1NR b KQkq - 3 3', arrows: ['h5f7', 'c4f7'] },
      { task: 'Schwarz droht Dxf7#. Verteidige f7 (und e5)!', fen: 'r1bqkbnr/pppp1ppp/2n5/4p2Q/2B1P3/8/PPPP1PPP/RNB1K1NR b KQkq - 3 3', solution: ['g6'], alts: ['Qe7', 'Qf6'], hint: 'Ein Bauernzug kann die Dame vertreiben und f7 schützen.', explain: '…g6 vertreibt die Dame mit Tempo. Auch …De7 hält alles zusammen. Falsch wäre …Sf6??, denn nach Dxf7# ist die Partie vorbei.' },
      { task: 'Schwarz hat …Sf6?? gespielt. Bestrafe den Fehler!', fen: 'r1bqkb1r/pppp1ppp/2n2n2/4p2Q/2B1P3/8/PPPP1PPP/RNB1K1NR w KQkq - 4 4', solution: ['Qxf7#'], hint: 'Der Punkt f7 wird zweimal angegriffen und nur einmal verteidigt.', explain: 'Das „Schäfermatt“: Dame und Läufer greifen f7 an, der König kann nicht entkommen. Genau deshalb muss man f7 früh im Blick haben.' },
      { quiz: 'Welcher Zug passt am besten zu den Eröffnungsprinzipien nach 1.e4 e5?', fen: 'rnbqkbnr/pppp1ppp/8/4p3/4P3/8/PPPP1PPP/RNBQKBNR w KQkq - 0 2', options: ['2.Dh5', '2.Sf3', '2.a4', '2.Ke2'], answer: 1, explain: '2.Sf3 entwickelt eine Figur, greift e5 an und bereitet die Rochade vor. 2.Dh5 bringt die Dame zu früh heraus, 2.a4 tut nichts für das Zentrum, 2.Ke2 verbaut die Rochade.' },
    ],
  },
  {
    id: 'counter-principles', cat: 'basics', title: 'Eröffnungen kontern: worauf du achten musst',
    steps: [
      { text: '<p>Als <b>Schwarz</b> ziehst du als Zweiter – du reagierst auf das, was Weiß vorhat. Dein erstes Ziel ist deshalb <b>nicht</b>, sofort zu gewinnen, sondern <b>sicher auszugleichen</b>:</p><ul><li>Bestimme das Zentrum mit (…e5 oder …d5).</li><li>Entwickle Springer und Läufer.</li><li>Rochiere.</li></ul><p>Bestrafen kannst du erst, wenn der Gegner gegen die Eröffnungsprinzipien verstößt – und genau darauf achtest du.</p>', fen: 'rnbqkbnr/pppp1ppp/8/4p3/4P3/8/PPPP1PPP/RNBQKBNR w KQkq - 0 2' },
      { text: '<p>Stell dir nach <b>jedem</b> Eröffnungszug des Gegners vier Fragen:</p><ol><li><b>Was droht er?</b> Vor allem gegen f7 (Dame + Läufer) und gegen ungedeckte Figuren.</li><li><b>Verstößt der Zug gegen ein Prinzip?</b> Dame zu früh draußen, dieselbe Figur zweimal, Randbauern, König gezogen.</li><li><b>Kann ich mit Tempo entwickeln?</b> Eine Figur herausbringen und dabei etwas angreifen – so holst du Zeit auf.</li><li><b>Ist das Angebot vergiftet?</b> Ein geschenkter Bauer (Gambit) ist nur gut, wenn du danach nicht in Gefahr gerätst.</li></ol>' },
      { text: '<p>Ein typischer Prinzipienverstoß: <b>Die Dame kommt früh heraus.</b> Hier greift sie e5 an und schielt auf f7.</p><p>Keine Panik – du deckst die Drohung <b>mit einem Entwicklungszug</b>. Danach kannst du die Dame mit weiteren Figuren jagen und gewinnst Zeit.</p>', fen: 'rnbqkbnr/pppp1ppp/8/4p2Q/4P3/8/PPPP1PPP/RNB1KBNR b KQkq - 1 2', arrows: ['h5e5', 'h5f7'] },
      { task: 'Weiß droht Dxe5+. Decke e5 – am besten mit einem Entwicklungszug.', fen: 'rnbqkbnr/pppp1ppp/8/4p2Q/4P3/8/PPPP1PPP/RNB1KBNR b KQkq - 1 2', solution: ['Nc6'], alts: ['d6', 'Qe7'], hint: 'Welcher Springer kann e5 decken?', explain: '…Sc6 deckt e5 und bringt eine Figur ins Spiel. Vorsicht mit …Sf6?? (Dxe5+) und …g6?? (Dxe5+ mit Turmgewinn): Erst die Drohung prüfen, dann entwickeln.' },
      { task: 'Nach 3.Lc4 g6 4.Df3 zielt die Dame wieder auf f7. Verteidige – und entwickle dabei!', fen: 'r1bqkbnr/pppp1p1p/2n3p1/4p3/2B1P3/5Q2/PPPP1PPP/RNB1K1NR b KQkq - 1 4', solution: ['Nf6'], alts: ['Qe7', 'Qf6'], hint: 'Ein Springer kann sich vor f7 auf die f-Linie stellen.', explain: '…Sf6 versperrt die f-Linie, entwickelt und bereitet die Rochade vor. Die weiße Dame hat zweimal gezogen und nichts erreicht – du stehst bequem.' },
      { task: 'Weiß hat mit der Dame auf d4 zurückgeschlagen. Entwickle mit Tempo!', fen: 'rnbqkbnr/pppp1ppp/8/8/3QP3/8/PPP2PPP/RNB1KBNR b KQkq - 0 3', solution: ['Nc6'], alts: ['Nf6'], hint: 'Welche Figur kann sich entwickeln und dabei die Dame angreifen?', explain: '…Sc6 greift die Dame an – sie muss schon wieder ziehen (auch …Sf6 ist gut, droht aber nichts). Jeder Tempogewinn bringt dich in der Entwicklung nach vorn.' },
      { quiz: 'Weiß bietet dir in der Eröffnung einen Bauern an (Gambit). Was ist die beste Faustregel?', options: ['Immer nehmen – Material ist Material', 'Nehmen, wenn du danach sicher entwickeln kannst; sonst lieber ablehnen und die Mitte besetzen', 'Nie nehmen'], answer: 1, explain: 'Gambits geben Material für Zeit. Wer nimmt und danach nur noch die Bauern festhält, gerät oft unter Angriff. Wer ablehnt und solide entwickelt, steht fast immer gut.' },
      { quiz: 'Weiß spielt ein ruhiges System (z. B. das Londoner System) und greift nichts an. Was tust du?', options: ['Sofort angreifen, egal wie', 'Ruhig bleiben: Mitte besetzen, entwickeln, rochieren – und den typischen Hebel (z. B. …c5) vorbereiten', 'Die Dame früh herausholen'], answer: 1, explain: 'Gegen solide Systeme gibt es keinen schnellen Gewinn. Du gleichst mit gesunden Zügen aus; wie man jedes System gezielt angeht, zeigt das Konter-Training.' },
      { text: '<p>Merke: <b>Erst prüfen, dann entwickeln.</b> Die meisten Eröffnungs-Fallen funktionieren nur, wenn man die Drohung übersieht oder gierig nimmt.</p><p>Für die einzelnen Eröffnungen – vom Schäfermatt-Versuch bis zum Londoner System – findest du im Konter-Training Stärken, Schwächen und eine geprüfte Antwort.</p>', link: ['#/konter', 'Zum Konter-Training'] },
    ],
  },
  {
    id: 'king-safety', cat: 'basics', title: 'Königssicherheit und Rochade',
    steps: [
      { text: '<p>Ein König in der Mitte ist gefährlich, sobald sich Linien öffnen. Die <b>Rochade</b> bringt den König in eine Ecke und den Turm ins Spiel – mit einem einzigen Zug.</p><p>Bedingungen: König und Turm wurden noch nicht gezogen, die Felder dazwischen sind frei, und der König steht nicht im Schach und zieht nicht über ein angegriffenes Feld.</p>', fen: 'r3k2r/pppq1ppp/2npbn2/2b1p3/2B1P3/2NPBN2/PPPQ1PPP/R3K2R w KQkq - 6 8', arrows: ['e1g1', 'h1f1'] },
      { text: '<p>Nach der Rochade gilt: <b>Bauern vor dem König möglichst nicht ziehen.</b> Jeder Bauernzug dort schafft Löcher, in die gegnerische Figuren eindringen können.</p><p>Ein Luftloch (z. B. h3 oder g3) kann aber sinnvoll sein, um Grundreihenmatt zu verhindern – dazu später mehr.</p>', fen: 'r4rk1/ppp2ppp/2n5/3q4/8/2N5/PPP2PPP/R2Q1RK1 w - - 0 12', marks: ['f2', 'g2', 'h2'] },
      { quiz: 'Warum sollte man meist früh rochieren?', options: ['Weil man sonst die Rochade verliert', 'Damit der König sicher steht und der Turm aktiv wird', 'Weil es Pflicht ist'], answer: 1, explain: 'Die Rochade erledigt zwei Aufgaben auf einmal: Der König verlässt die gefährliche Mitte, und der Turm kommt Richtung Zentrum, wo er später auf offenen Linien wirkt.' },
      { quiz: 'Weiß hat rochiert. Welcher Bauernzug schwächt den eigenen König am meisten?', fen: 'r1bq1rk1/ppp2ppp/2np1n2/2b1p3/2B1P3/2PP1N2/PP3PPP/RNBQ1RK1 w - - 0 7', options: ['h3', 'g4', 'a3', 'b4'], answer: 1, explain: 'g4 reißt ein großes Loch vor dem König (f3, h3, h4 werden schwach) und öffnet Linien. h3 ist ein kleines Luftloch und oft harmlos, a3/b4 betreffen den König gar nicht.' },
    ],
  },
  {
    id: 'checklist', cat: 'basics', title: 'Die Sicherheits-Checkliste',
    steps: [
      { text: '<p>Die meisten Partien unter 1500 Elo werden durch <b>übersehene Figuren</b> entschieden. Gewöhne dir vor <b>jedem</b> Zug drei Fragen an:</p><ol><li><b>Was droht mein Gegner?</b> (Was greift sein letzter Zug an?)</li><li><b>Schachs, Schlagzüge, Drohungen</b> – für beide Seiten.</li><li><b>Hängt nach meinem Zug etwas?</b> Ist jede Figur gedeckt?</li></ol>' },
      { task: 'Dein Gegner hat gerade einen Fehler gemacht. Was kannst du gewinnen?', fen: '4k3/ppp5/8/3q4/8/2N5/PPP5/4K2R w - - 0 1', solution: ['Nxd5'], hint: 'Schau, welche Figuren dein Springer angreift.', explain: 'Die Dame stand ungedeckt im Angriffsbereich des Springers. Immer zuerst prüfen: Gibt es etwas Gratis zu schlagen?' },
      { task: 'Schwarz droht Dxh2#. Verhindere das Matt – am besten mit Tempo!', fen: 'r5k1/pp3ppp/3b4/8/7q/2N5/PP2QPPP/5RK1 w - - 0 1', solution: ['g3'], alts: ['h3', 'f4'], hint: 'Der Läufer auf d6 unterstützt die Dame auf der Diagonale nach h2.', explain: 'g3 unterbricht die Läuferdiagonale und greift gleichzeitig die Dame an. Wer die Drohung des Gegners nicht prüft, wird hier sofort mattgesetzt.' },
      { quiz: 'Du willst einen Zug spielen. Was prüfst du zuerst?', options: ['Ob der Zug schön aussieht', 'Was der letzte Zug des Gegners droht', 'Wie viel Bedenkzeit übrig ist'], answer: 1, explain: 'Die gegnerische Drohung zu kennen ist die wichtigste Gewohnheit überhaupt – sie verhindert die meisten Patzer.' },
    ],
  },
  {
    id: 'basic-mates', cat: 'basics', title: 'Erste Matts: Dame und Turm',
    steps: [
      { text: '<p><b>Schachmatt</b> heißt: Der König steht im Schach und hat keinen legalen Zug mehr. Mit Dame oder Turm und dem eigenen König kann man immer mattsetzen – der König muss nur an den Rand gedrängt werden.</p><p>Wichtig: Der <b>eigene König hilft mit</b>, indem er Fluchtfelder abdeckt.</p>', fen: '7k/8/6K1/8/8/8/8/1Q6 w - - 0 1', marks: ['g7', 'h7', 'g8'] },
      { task: 'Setze mit der Dame matt.', fen: '7k/8/6K1/8/8/8/8/1Q6 w - - 0 1', solution: ['Qb8#'], hint: 'Der König steht auf der 8. Reihe – kontrolliere die ganze Reihe.', explain: 'Die Dame gibt auf der 8. Reihe Schach, dein König deckt g7 und h7. Kein Fluchtfeld mehr – matt.' },
      { task: 'Setze mit dem Turm matt.', fen: '6k1/8/6K1/8/8/8/8/R7 w - - 0 1', solution: ['Ra8#'], hint: 'Auch hier hilft der König: Er hält den gegnerischen König auf der 8. Reihe fest.', explain: 'Der Turm kontrolliert die 8. Reihe, der weiße König deckt f7, g7 und h7. Das ist das Grundmuster jedes Turmmatts.' },
      { text: '<p>Übe das Mattsetzen gegen die Engine – erst mit der Dame, dann mit dem Turm.</p>', link: ['#/endgame/kq', 'Damenmatt üben'] },
    ],
  },
  {
    id: 'stalemate', cat: 'basics', title: 'Vorsicht Patt!',
    steps: [
      { text: '<p><b>Patt</b>: Der Spieler am Zug steht <b>nicht</b> im Schach, hat aber keinen legalen Zug. Die Partie endet <b>remis</b> – ein bitterer Ausgang, wenn man eigentlich gewinnt.</p><p>Hier würde 1.Df7?? den König einsperren, ohne Schach zu geben: Patt!</p>', fen: '7k/8/6K1/8/8/8/8/5Q2 w - - 0 1', arrows: ['f1f7'] },
      { quiz: 'Weiß ist am Zug. Welcher Zug führt zum Patt?', fen: '7k/8/6K1/8/8/8/8/5Q2 w - - 0 1', options: ['Df8#', 'Df7', 'Dh1+', 'Df6'], answer: 1, explain: 'Nach Df7 hat Schwarz keinen Zug (g8, g7, h7 sind gedeckt), steht aber nicht im Schach – Patt. Df8 wäre dagegen Matt.' },
      { task: 'Setze matt – ohne Patt!', fen: '7k/8/6K1/8/8/8/8/5Q2 w - - 0 1', solution: ['Qf8#'], hint: 'Gib Schach auf der 8. Reihe.', explain: 'Df8 gibt Schach, und der König hat kein Feld. Merke: Wenn der Gegner fast keine Züge mehr hat, prüfe vor jedem Zug, ob er überhaupt noch ziehen kann.' },
    ],
  },

  // ===================== TAKTIK =====================
  {
    id: 'fork', cat: 'tactics', title: 'Die Gabel',
    steps: [
      { text: '<p>Bei einer <b>Gabel</b> greift eine Figur <b>zwei (oder mehr) gegnerische Figuren gleichzeitig</b> an. Der Gegner kann nur eine retten.</p><p>Der Springer ist der König der Gabeln, weil seine Angriffe schwer zu sehen sind. Besonders stark: Gabeln mit Schach.</p>', fen: '6k1/5ppp/2q5/3N4/8/8/5PPP/6K1 w - - 0 1', arrows: ['d5e7'] },
      { task: 'Finde die Springergabel!', fen: '6k1/5ppp/2q5/3N4/8/8/5PPP/6K1 w - - 0 1', solution: ['Ne7+', 'Kf8', 'Nxc6'], hint: 'Von welchem Feld aus greift der Springer König und Dame an?', explain: 'Se7+ greift König und Dame an. Der König muss ziehen, danach fällt die Dame.' },
      { task: 'Auch Bauern können gabeln. Gewinne Material!', fen: '4k3/6pp/3r1n2/8/3PP3/8/6PP/4K2R w - - 0 1', solution: ['e5'], hint: 'Ein Bauer schlägt schräg nach vorne – welche Felder greift er nach einem Vorstoß an?', explain: 'e5 greift Turm und Springer gleichzeitig an. Schwarz verliert eine Figur.' },
      { task: 'Eine Damengabel mit Schach!', fen: 'r5k1/6pp/8/8/8/8/6PP/3Q2K1 w - - 0 1', solution: ['Qd5+', 'Kh8', 'Qxa8+'], hint: 'Suche ein Feld, von dem aus die Dame den König und den Turm auf a8 angreift.', explain: 'Dd5+ greift König (über f7) und Turm (über b7) an. Nach dem Königszug fällt der Turm.' },
    ],
  },
  {
    id: 'pin', cat: 'tactics', title: 'Die Fesselung',
    steps: [
      { text: '<p>Bei einer <b>Fesselung</b> kann eine Figur nicht ziehen, weil dahinter eine wertvollere Figur steht.</p><ul><li><b>Absolute Fesselung</b>: Dahinter steht der König – die Figur darf gar nicht ziehen.</li><li><b>Relative Fesselung</b>: Dahinter steht z. B. die Dame – ziehen ist erlaubt, kostet aber Material.</li></ul>', fen: '4k3/pp6/2n5/1B6/3P4/8/PP6/4K3 w - - 0 1', arrows: ['b5e8'] },
      { task: 'Der Springer ist an den König gefesselt. Gewinne ihn!', fen: '4k3/pp6/2n5/1B6/3P4/8/PP6/4K3 w - - 0 1', solution: ['d5'], hint: 'Greife die gefesselte Figur ein weiteres Mal an – am besten mit einer Figur von geringem Wert.', explain: 'd5 greift den Springer an. Er darf nicht ziehen (sonst stünde der König im Schach) und geht verloren. Regel: Gefesselte Figuren mit Bauern angreifen!' },
      { task: 'Fessele die schwarze Dame an ihren König.', fen: '4k3/8/8/4q3/8/8/5K2/R7 w - - 0 1', solution: ['Re1', 'Qxe1+', 'Kxe1'], hint: 'König und Dame stehen auf derselben Linie.', explain: 'Te1 fesselt die Dame an den König. Sie kann nur noch den Turm schlagen und wird zurückgeschlagen: Dame (9) gegen Turm (5).' },
    ],
  },
  {
    id: 'skewer', cat: 'tactics', title: 'Der Spieß',
    steps: [
      { text: '<p>Der <b>Spieß</b> ist eine umgekehrte Fesselung: Die <b>wertvollere</b> Figur steht vorne und wird angegriffen. Sie muss weichen – und die Figur dahinter fällt.</p><p>Typisch: Schach auf den König, dahinter steht die Dame oder ein Turm.</p>', fen: '4q3/8/8/8/4k3/8/8/K6R w - - 0 1', arrows: ['h1e1', 'e1e8'] },
      { task: 'Spieße König und Dame auf!', fen: '4q3/8/8/8/4k3/8/8/K6R w - - 0 1', solution: ['Re1+', 'Kd3', 'Rxe8'], hint: 'König und Dame stehen auf derselben Linie. Gib von unten Schach.', explain: 'Te1+ zwingt den König von der e-Linie – danach schlägt der Turm die Dame.' },
    ],
  },
  {
    id: 'discovered', cat: 'tactics', title: 'Abzugsangriff und Abzugsschach',
    steps: [
      { text: '<p>Beim <b>Abzugsangriff</b> zieht eine Figur weg und gibt dadurch die Linie einer anderen Figur frei. So entstehen <b>zwei Angriffe mit einem Zug</b>.</p><p>Besonders stark ist das <b>Abzugsschach</b>: Die wegziehende Figur kann fast alles tun, weil der Gegner zuerst das Schach abwehren muss.</p>', fen: '3qk3/8/8/4N3/8/8/8/4R1K1 w - - 0 1', arrows: ['e1e8'] },
      { task: 'Nutze das Abzugsschach, um die Dame zu gewinnen.', fen: '3qk3/8/8/4N3/8/8/8/4R1K1 w - - 0 1', solution: ['Nc6+', 'Qe7', 'Nxe7'], hint: 'Der Springer gibt die e-Linie frei – wohin muss er ziehen, um gleichzeitig die Dame anzugreifen?', explain: 'Sc6+ deckt das Schach des Turms auf und greift die Dame an. Schwarz muss das Schach abwehren, danach fällt die Dame.' },
    ],
  },
  {
    id: 'double-attack', cat: 'tactics', title: 'Der Doppelangriff',
    steps: [
      { text: '<p>Jede Figur kann zwei Ziele gleichzeitig angreifen – das ist ein <b>Doppelangriff</b>. Die Dame ist dafür ideal, weil sie in alle Richtungen zieht. Achte besonders auf <b>ungedeckte Figuren</b> und den König.</p>', fen: 'r5k1/6pp/8/8/8/8/6PP/3Q2K1 w - - 0 1' },
      { task: 'Die Dame greift zwei ungedeckte Figuren an. Finde den Zug!', fen: '6k1/5pp1/7p/1b5n/8/8/5PPP/4Q1K1 w - - 0 1', solution: ['Qe5'], hint: 'Beide Figuren stehen auf der 5. Reihe.', explain: 'Die Dame greift beide ungedeckten Figuren an – Schwarz kann nur eine retten.' },
    ],
  },
  {
    id: 'remove-defender', cat: 'tactics', title: 'Beseitigung des Verteidigers',
    steps: [
      { text: '<p>Manchmal hängt alles an <b>einer</b> verteidigenden Figur. Schlägst du sie, bricht die Verteidigung zusammen.</p><p>Hier greifen Dame und Läufer h7 an – nur der Springer f6 verteidigt (und greift sogar die Dame an). Frage dich: <b>Welche Figur hält die Stellung des Gegners zusammen?</b></p>', fen: 'q4rk1/pp3ppp/5n2/6BQ/8/3B4/5PPP/6K1 w - - 0 1', arrows: ['d3h7', 'h5h7', 'g5f6'] },
      { task: 'Beseitige den Verteidiger von h7!', fen: 'q4rk1/pp3ppp/5n2/6BQ/8/3B4/5PPP/6K1 w - - 0 1', solution: ['Bxf6'], hint: 'Der Springer f6 ist die einzige Figur, die h7 deckt.', explain: 'Lxf6! – nach …gxf6 oder …Dxf6 folgt Dxh7#. Der Springer war der einzige Verteidiger von h7.' },
    ],
  },
  {
    id: 'overload', cat: 'tactics', title: 'Die Überlastung',
    steps: [
      { text: '<p>Eine Figur ist <b>überlastet</b>, wenn sie zwei Aufgaben gleichzeitig erfüllen muss. Greifst du eine der beiden Aufgaben an, muss sie die andere aufgeben.</p><p>Hier muss der schwarze Turm auf d8 den Springer d4 decken <b>und</b> die Grundreihe gegen Te8# schützen.</p>', fen: '3r2k1/5ppp/8/8/3n4/8/5PPP/3RR1K1 w - - 0 1', arrows: ['d1d4', 'e1e8'] },
      { task: 'Nutze die Überlastung des Turms aus!', fen: '3r2k1/5ppp/8/8/3n4/8/5PPP/3RR1K1 w - - 0 1', solution: ['Rxd4'], hint: 'Was passiert, wenn der Turm d8 zurückschlägt?', explain: 'Txd4! – schlägt Schwarz mit dem Turm zurück (…Txd4), folgt Te8# auf der ungedeckten Grundreihe. Also verliert Schwarz den Springer.' },
    ],
  },

  // ===================== MATTBILDER =====================
  {
    id: 'mate-backrank', cat: 'mates', title: 'Das Grundreihenmatt',
    steps: [
      { text: '<p>Steht der König hinter seinen eigenen, ungezogenen Bauern, kann ein Turm oder die Dame auf der <b>Grundreihe</b> mattsetzen. Das ist eines der häufigsten Mattbilder überhaupt.</p><p>Vorbeugung: ein <b>Luftloch</b> (z. B. h3/h6) oder eine Figur, die die Grundreihe deckt.</p>', fen: '6k1/5ppp/8/8/8/8/5PPP/3R2K1 w - - 0 1', arrows: ['d1d8'] },
      { task: 'Setze matt!', fen: '6k1/5ppp/8/8/8/8/5PPP/3R2K1 w - - 0 1', solution: ['Rd8#'], hint: 'Die eigenen Bauern sperren den schwarzen König ein.', explain: 'Td8 ist matt, weil der König durch f7, g7 und h7 eingemauert ist.' },
      { task: 'Schwarz deckt die Grundreihe mit einem Turm – du hast zwei. Matt in 2!', fen: '2r3k1/5ppp/8/8/8/8/4RPPP/4R1K1 w - - 0 1', solution: ['Re8+', 'Rxe8', 'Rxe8#'], hint: 'Zwei Angreifer gegen einen Verteidiger: Biete den vorderen Turm an.', explain: 'Te8+ – Schwarz muss schlagen, und der zweite Turm setzt auf e8 matt. Auf der Grundreihe zählt, wer mehr Figuren hat.' },
    ],
  },
  {
    id: 'mate-smothered', cat: 'mates', title: 'Das erstickte Matt',
    steps: [
      { text: '<p>Beim <b>erstickten Matt</b> ist der König von seinen eigenen Figuren eingeschlossen, und ein Springer setzt matt – der Springer kann nicht geblockt werden.</p>', fen: '6rk/6pp/8/6N1/8/8/8/6K1 w - - 0 1', arrows: ['g5f7'] },
      { task: 'Setze mit dem Springer matt.', fen: '6rk/6pp/8/6N1/8/8/8/6K1 w - - 0 1', solution: ['Nf7#'], hint: 'Der König hat kein einziges freies Feld.', explain: 'Sf7 gibt Schach, und g8, g7, h7 sind von schwarzen Figuren besetzt – erstickt!' },
      { task: 'Das berühmte Damenopfer: Matt in 2!', fen: 'r6k/6pp/7N/8/8/1Q6/8/6K1 w - - 0 1', solution: ['Qg8+', 'Rxg8', 'Nf7#'], hint: 'Zwinge den Turm auf g8, damit der König eingemauert ist.', explain: 'Dg8+!! – der König darf nicht schlagen (der Springer deckt g8), also muss der Turm nehmen. Danach ist der König erstickt: Sf7#.' },
    ],
  },
  {
    id: 'mate-h7', cat: 'mates', title: 'Matt auf h7: Dame und Läufer',
    steps: [
      { text: '<p>Dame und Läufer auf derselben Diagonale sind ein gefährliches Duo. Zielt der Läufer auf <b>h7</b> (bzw. h2) und die Dame kommt dazu, droht oft sofort Matt.</p>', fen: '5rk1/5ppp/8/7Q/8/3B4/8/6K1 w - - 0 1', arrows: ['d3h7', 'h5h7'] },
      { task: 'Setze matt!', fen: '5rk1/5ppp/8/7Q/8/3B4/8/6K1 w - - 0 1', solution: ['Qxh7#'], hint: 'Welcher Bauer ist doppelt angegriffen und nur vom König gedeckt?', explain: 'Dxh7 – die Dame ist vom Läufer gedeckt, und der Turm f8 nimmt dem König das letzte Fluchtfeld.' },
    ],
  },
  {
    id: 'mate-rooks', cat: 'mates', title: 'Die Treppe: Matt mit zwei Türmen',
    steps: [
      { text: '<p>Zwei Türme setzen ohne Hilfe des Königs matt: Einer sperrt eine Reihe ab, der andere gibt Schach auf der nächsten. So wird der König Stufe für Stufe an den Rand getrieben.</p>', fen: '4k3/R7/8/8/8/8/8/1R4K1 w - - 0 1', arrows: ['b1b8'] },
      { task: 'Setze matt.', fen: '4k3/R7/8/8/8/8/8/1R4K1 w - - 0 1', solution: ['Rb8#'], hint: 'Der Turm auf a7 sperrt bereits die 7. Reihe.', explain: 'Tb8 gibt Schach auf der 8. Reihe, Ta7 deckt alle Felder der 7. Reihe. Kein Entkommen.' },
      { text: '<p>Übe die Treppe gegen die Engine – von der Brettmitte aus.</p>', link: ['#/endgame/krr', 'Zwei-Türme-Matt üben'] },
    ],
  },

  // ===================== STRATEGIE =====================
  {
    id: 'open-files', cat: 'strategy', title: 'Türme gehören auf offene Linien',
    steps: [
      { text: '<p>Eine <b>offene Linie</b> hat keine Bauern. Ein Turm darauf wirkt bis in die gegnerische Stellung, kann eindringen (oft auf die 7. Reihe) und die Linie kontrollieren.</p><p>Eine <b>halboffene Linie</b> hat nur gegnerische Bauern – auch dort üben Türme Druck aus.</p>', fen: 'r4rk1/pp3ppp/2p5/8/8/8/PP3PPP/R4RK1 w - - 0 1', marks: ['d1', 'e1', 'd8', 'e8'] },
      { quiz: 'Wohin gehört der Turm von f1?', fen: 'r4rk1/pp3ppp/2p5/8/8/8/PP3PPP/R4RK1 w - - 0 1', options: ['Auf die d-Linie (Td1)', 'Auf b1', 'Er bleibt auf f1'], answer: 0, explain: 'Die d-Linie und die e-Linie sind offen. Td1 besetzt eine offene Linie und droht, auf d7 (7. Reihe) einzudringen.' },
      { text: '<p>Ein Turm auf der <b>7. Reihe</b> (für Weiß) greift die gegnerischen Bauern von der Seite an und sperrt den König ein. Zwei Türme auf der 7. Reihe sind oft entscheidend.</p>' },
    ],
  },
  {
    id: 'outposts', cat: 'strategy', title: 'Vorposten und starke Springer',
    steps: [
      { text: '<p>Ein <b>Vorposten</b> ist ein Feld in der gegnerischen Hälfte, das <b>kein gegnerischer Bauer mehr angreifen kann</b> und das von einem eigenen Bauern gedeckt ist.</p><p>Ein Springer auf einem Vorposten ist oft stärker als ein Turm: Er lässt sich nicht vertreiben.</p>', fen: 'r2q1rk1/pp3ppp/3p4/2pNp3/2P1P3/8/PP3PPP/R2Q1RK1 w - - 0 1', marks: ['d5'] },
      { quiz: 'Warum ist d5 hier ein idealer Platz für den weißen Springer?', fen: 'r2q1rk1/pp3ppp/3p4/2pNp3/2P1P3/8/PP3PPP/R2Q1RK1 w - - 0 1', options: ['Weil er dort gegnerische Figuren schlagen kann', 'Weil kein schwarzer Bauer ihn vertreiben kann und e4/c4 ihn decken', 'Weil Springer immer in die Mitte gehören'], answer: 1, explain: 'Die schwarzen c- und e-Bauern sind schon vorbeigezogen – nichts kann den Springer vertreiben. Von d5 kontrolliert er wichtige Felder in der schwarzen Stellung.' },
    ],
  },
  {
    id: 'bishops', cat: 'strategy', title: 'Guter und schlechter Läufer',
    steps: [
      { text: '<p>Ein Läufer ist <b>schlecht</b>, wenn die eigenen Bauern auf seiner Feldfarbe stehen und ihm den Weg versperren. Ein <b>guter</b> Läufer hat freie Diagonalen.</p><p>Faustregel: Stelle deine Bauern auf die <b>andere</b> Farbe als deinen Läufer.</p>', fen: '4k3/4b3/4p3/3pP3/3P4/2P5/8/2B1K3 w - - 0 1', marks: ['c3', 'd4', 'e5'] },
      { quiz: 'Welcher Läufer ist hier schlecht?', fen: '4k3/4b3/4p3/3pP3/3P4/2P5/8/2B1K3 w - - 0 1', options: ['Der weiße Läufer auf c1', 'Der schwarze Läufer auf e7', 'Beide sind gleich gut'], answer: 0, explain: 'Die weißen Bauern c3, d4 und e5 stehen alle auf dunklen Feldern – genau dort, wo der weiße Läufer ziehen müsste. Er ist eingemauert. Die schwarzen Bauern d5 und e6 stehen auf hellen Feldern, der dunkelfeldrige Läufer e7 hat dagegen freie Bahn (z. B. nach b4 oder g5).' },
      { text: '<p>Das <b>Läuferpaar</b> (beide Läufer gegen Läufer und Springer) ist in offenen Stellungen ein Vorteil von etwa einem halben Bauern.</p>' },
    ],
  },
  {
    id: 'pawn-structure', cat: 'strategy', title: 'Bauernstruktur: Schwächen und Freibauern',
    steps: [
      { text: '<p>Bauern können nicht zurück – jede Bauernstruktur ist eine langfristige Entscheidung. Typische Schwächen:</p><ul><li><b>Isolierter Bauer</b> (Isolani): kein eigener Bauer auf den Nachbarlinien – hier d4.</li><li><b>Doppelbauer</b>: zwei Bauern auf derselben Linie – hier f7/f6.</li><li><b>Rückständiger Bauer</b>: kann nicht mehr von Nachbarbauern gedeckt werden.</li></ul>', fen: '4k3/pp3p1p/5p2/8/3P4/8/PP3PPP/4K3 w - - 0 1', marks: ['d4', 'f7', 'f6'] },
      { text: '<p>Ein <b>Freibauer</b> hat keine gegnerischen Bauern mehr vor sich oder auf den Nachbarlinien. Er kann zur Dame laufen und ist besonders im Endspiel eine Macht. Merksatz: <b>„Freibauern müssen laufen!“</b></p>', fen: '8/5k2/8/1P6/8/8/5K2/8 w - - 0 1', marks: ['b5'] },
      { quiz: 'Welcher weiße Bauer ist isoliert?', fen: '4k3/pp3p1p/5p2/8/3P4/8/PP3PPP/4K3 w - - 0 1', options: ['Der Bauer auf a2', 'Der Bauer auf d4', 'Der Bauer auf g2'], answer: 1, explain: 'Auf der c- und der e-Linie hat Weiß keine Bauern mehr – der d4-Bauer kann nie von einem Nachbarbauern gedeckt werden. Das Feld vor ihm (d5) ist ein idealer Platz für gegnerische Figuren.' },
      { quiz: 'Welche Schwäche hat Schwarz in dieser Stellung?', fen: '4k3/pp3p1p/5p2/8/3P4/8/PP3PPP/4K3 w - - 0 1', options: ['Einen Doppelbauern auf der f-Linie', 'Einen Isolani auf a7', 'Keine'], answer: 0, explain: 'f7 und f6 stehen auf derselben Linie. Doppelbauern decken sich nicht gegenseitig und sind im Endspiel oft schwach. Außerdem ist h7 isoliert (kein g-Bauer).' },
    ],
  },
  {
    id: 'plans', cat: 'strategy', title: 'Einen Plan finden',
    steps: [
      { text: '<p>Wenn es keine Taktik gibt, brauchst du einen Plan. Stelle dir diese Fragen:</p><ol><li><b>Welche ist meine schlechteste Figur?</b> Verbessere sie.</li><li><b>Wo sind die Schwächen des Gegners?</b> Greife sie an.</li><li><b>Wo bin ich am Brett stärker?</b> Dort solltest du spielen.</li></ol>' },
      { quiz: 'Der weiße Springer steht auf a3 am Rand. Was ist der beste Plan?', fen: 'r1bq1rk1/pp2bppp/2n1pn2/3p4/3P4/N1P1PN2/PP1B1PPP/R2QKB1R w KQ - 0 8', options: ['Den Springer über c2 nach e1/d3 oder b5 umgruppieren', 'Den Springer auf a3 stehen lassen', 'Mit g4 angreifen'], answer: 0, explain: '„Ein Springer am Rand bringt Kummer und Schand.“ Die schlechteste Figur zuerst verbessern – über c2 kommt der Springer ins Spiel.' },
    ],
  },

  // ===================== ENDSPIEL =====================
  {
    id: 'opposition', cat: 'endgame', title: 'Die Opposition',
    steps: [
      { text: '<p>Stehen sich die Könige mit <b>einem Feld Abstand</b> gegenüber, hat die Seite die <b>Opposition</b>, die <b>nicht</b> am Zug ist. Der andere König muss ausweichen.</p><p>Im Bauernendspiel entscheidet die Opposition oft über Sieg oder Remis.</p>', fen: '4k3/8/4K3/4P3/8/8/8/8 w - - 0 1', marks: ['e6', 'e8'] },
      { task: 'Weiß am Zug gewinnt. Finde den ersten Zug!', fen: '4k3/8/4K3/4P3/8/8/8/8 w - - 0 1', solution: ['Kd6'], alts: ['Kf6'], hint: 'Nicht den Bauern ziehen – erst den König seitlich vorbeischieben.', explain: 'Kd6 (oder Kf6): Der König geht seitlich vor den Bauern. Steht dein König auf der 6. Reihe vor dem Bauern, gewinnst du immer.' },
      { text: '<p>Spiele dieses Endspiel bis zum Ende gegen die Engine.</p>', link: ['#/endgame/opp', 'Opposition üben'] },
    ],
  },
  {
    id: 'square-rule', cat: 'endgame', title: 'Die Quadratregel',
    steps: [
      { text: '<p>Kann der König einen Freibauern noch einholen? Zeichne gedanklich ein <b>Quadrat</b> vom Bauern bis zur Umwandlungsreihe. Kann der König (wenn er am Zug ist) ins Quadrat ziehen, holt er den Bauern ein.</p>', fen: '8/8/8/1P6/8/8/5k2/7K b - - 0 1', marks: ['b5', 'b8', 'e8', 'e5'] },
      { quiz: 'Schwarz ist am Zug. Holt der schwarze König den Bauern ein?', fen: '8/8/8/1P6/8/8/5k2/7K b - - 0 1', options: ['Ja', 'Nein'], answer: 1, explain: 'Das Quadrat reicht von b5 bis e8. Der König auf f2 erreicht mit einem Zug nur e3/e2 – das liegt nicht im Quadrat. Der Bauer läuft durch.' },
      { quiz: 'Und wenn der schwarze König auf f4 steht (Schwarz am Zug)?', fen: '8/8/8/1P6/5k2/8/8/7K b - - 0 1', options: ['Ja, er holt ihn ein', 'Nein'], answer: 0, explain: 'Von f4 zieht der König nach e5 – das liegt im Quadrat b5–e8. Er holt den Bauern rechtzeitig ein.' },
    ],
  },
  {
    id: 'rook-endings', cat: 'endgame', title: 'Turmendspiele: die wichtigsten Regeln',
    steps: [
      { text: '<p>Turmendspiele sind die häufigsten Endspiele. Drei Regeln helfen fast immer:</p><ol><li><b>Der Turm gehört hinter den Freibauern</b> – egal ob eigener oder gegnerischer.</li><li><b>Aktiver Turm vor Material</b>: Ein passiver Turm verliert oft.</li><li><b>Den gegnerischen König abschneiden</b>, z. B. entlang einer Linie.</li></ol>', fen: '8/8/1P6/8/5k2/8/1R6/6K1 w - - 0 1', arrows: ['b2b6'] },
      { quiz: 'Wo steht der weiße Turm am besten, um den Freibauern b6 zu unterstützen?', fen: '8/8/1P6/8/5k2/8/1R6/6K1 w - - 0 1', options: ['Hinter dem Bauern auf der b-Linie (wie jetzt)', 'Vor dem Bauern auf b8', 'Auf der 1. Reihe'], answer: 0, explain: 'Hinter dem Bauern wird der Turm mit jedem Bauernschritt aktiver. Vor dem Bauern würde er ihn blockieren.' },
      { text: '<p>Die zwei wichtigsten Lehrstellungen: <b>Lucena</b> (gewinnen durch Brückenbau) und <b>Philidor</b> (Remis durch die Verteidigung auf der 6. Reihe).</p>', link: ['#/endgame/lucena', 'Lucena üben'] },
    ],
  },
];

export const CATEGORIES = [...CATEGORIES1, ...CATEGORIES2];
export const LESSONS = [...LESSONS1, ...LESSONS2];

// Der Regelkurs zählt nicht zu „Lektionen“ (eigene Seite #/basics), ist aber über getLesson erreichbar.
export const getLesson = (id) => LESSONS.find((l) => l.id === id) || RULE_LESSONS.find((l) => l.id === id);
export const categoryOf = (lesson) => (lesson.cat === 'rules' ? RULES_CATEGORY : CATEGORIES.find((c) => c.id === lesson.cat));
