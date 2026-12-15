// Kurs „Schach von null“: die Regeln für absolute Neulinge.
// Zusätzlich zu den Schritt-Arten aus lessons.js gibt es hier:
//   { stars, pieces: { a1: 'R', e5: 'p' }, targets: [Felder mit Stern], only?: 'R', capture?: true, safe?: true, hint, explain }
//       Figuren frei ziehen (der Gegner zieht nicht): alle Sterne einsammeln, bei capture alle schwarzen Figuren schlagen,
//       bei safe darf der König kein angegriffenes Feld betreten (rot markiert).
//   { game: 'pawns', text } – Bauernspiel gegen den Computer
//   { chase: 'queen'|'rook', text } – eine Figur gegen Bauern: alle schlagen, bevor einer durchkommt
//   { task, …, any: true } – jeder legale Zug ist richtig (z. B. „Bring den König aus dem Schach“)

export const RULES_CATEGORY = { id: 'rules', title: 'Schach von null', icon: 'knight', grad: 'g-green', desc: 'Die Regeln Schritt für Schritt – für alle, die noch nie Schach gespielt haben' };

const START = 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1';

export const RULE_LESSONS = [
  {
    id: 'r-board', cat: 'rules', title: 'Das Brett und das Ziel',
    steps: [
      { text: '<p>Schach spielen zwei Spieler: <b>Weiß</b> und <b>Schwarz</b>. Jeder hat 16 Figuren: einen König, eine Dame, zwei Türme, zwei Läufer, zwei Springer und acht Bauern.</p><p>Das Brett hat 64 Felder. Unten rechts liegt immer ein <b>helles</b> Feld.</p>', fen: START, marks: ['h1'] },
      { text: '<p>Jedes Feld hat einen Namen: erst der <b>Buchstabe</b> der Linie (a bis h, von links nach rechts), dann die <b>Zahl</b> der Reihe (1 bis 8, von unten nach oben).</p><p>Das markierte Feld heißt also <b>e4</b>.</p>', fen: START, marks: ['e4'] },
      { quiz: 'Wie heißt das markierte Feld?', fen: START, marks: ['c6'], options: ['c6', '6c', 'f3', 'c3'], answer: 0, explain: 'Linie c (dritte von links), Reihe 6 (sechste von unten) – also c6.' },
      { text: '<p><b>Weiß beginnt.</b> Danach wird abwechselnd gezogen – immer genau ein Zug.</p><p>Das <b>Ziel</b>: den gegnerischen König so angreifen, dass er nicht mehr entkommen kann. Das heißt <b>Schachmatt</b> – und damit ist die Partie gewonnen.</p>', fen: START },
      { quiz: 'Wie gewinnt man eine Schachpartie?', options: ['Wer die meisten Figuren schlägt', 'Wer den gegnerischen König mattsetzt', 'Wer zuerst die andere Seite erreicht'], answer: 1, explain: 'Nur das Schachmatt entscheidet. Mehr Figuren helfen natürlich dabei – aber gewonnen ist erst, wenn der König matt ist.' },
    ],
  },
  {
    id: 'r-rook', cat: 'rules', title: 'Der Turm',
    steps: [
      { text: '<p>Der <b>Turm</b> zieht geradeaus: nach oben, unten, links oder rechts – so weit er will. Er kann aber <b>nicht über Figuren springen</b>.</p>', fen: '8/8/8/8/3R4/8/8/8 w - - 0 1', arrows: ['d4d8', 'd4d1', 'd4a4', 'd4h4'] },
      { stars: 'Sammle mit dem Turm alle Sterne ein.', pieces: { a1: 'R' }, targets: ['a6', 'f6', 'f2'], hint: 'Ziehe zuerst nach oben zu a6.', explain: 'Der Turm hat die Sterne geradeaus erreicht – auch über viele Felder in einem Zug.' },
      { stars: 'Deine Bauern stehen im Weg. Sammle den Stern trotzdem ein!', pieces: { b2: 'R', b5: 'P', e2: 'P' }, targets: ['b8'], only: 'R', hint: 'Fahre erst zur Seite, dann nach oben und wieder zurück.', explain: 'Eigene Figuren blockieren den Weg – man muss um sie herumfahren.' },
      { text: '<p><b>Schlagen</b>: Steht auf dem Zielfeld eine gegnerische Figur, darf man sie schlagen. Sie wird vom Brett genommen, und die eigene Figur steht dann dort.</p>', fen: '8/8/8/3p4/8/8/8/3R4 w - - 0 1', arrows: ['d1d5'] },
      { stars: 'Schlage alle schwarzen Bauern mit dem Turm.', pieces: { a1: 'R', a6: 'p', f6: 'p', f3: 'p' }, targets: [], capture: true, hint: 'Beginne mit dem Bauern auf a6.', explain: 'Stark! Der Turm schlägt genau so, wie er zieht.' },
    ],
  },
  {
    id: 'r-bishop', cat: 'rules', title: 'Der Läufer',
    steps: [
      { text: '<p>Der <b>Läufer</b> zieht schräg (diagonal), so weit er will. Auch er kann nicht springen.</p><p>Weil er immer schräg zieht, bleibt er sein ganzes Leben auf <b>derselben Feldfarbe</b>.</p>', fen: '8/8/8/8/3B4/8/8/8 w - - 0 1', arrows: ['d4h8', 'd4a7', 'd4a1', 'd4g1'] },
      { stars: 'Sammle mit dem Läufer alle Sterne ein.', pieces: { c1: 'B' }, targets: ['f4', 'd6', 'h2'], hint: 'Schräg nach oben rechts geht es zu f4.', explain: 'Alle Sterne lagen auf dunklen Feldern – genau dort, wo der Läufer hinkommt.' },
      { stars: 'Schlage alle schwarzen Bauern.', pieces: { f1: 'B', b5: 'p', d3: 'p', h3: 'p' }, targets: [], capture: true, hint: 'Vom Feld d3 aus erreichst du auch b5.', explain: 'Richtig – der Läufer schlägt schräg.' },
      { quiz: 'Ein Läufer steht auf einem hellen Feld. Kann er jemals ein dunkles Feld erreichen?', options: ['Ja, nach zwei Zügen', 'Nein, nie', 'Nur beim Schlagen'], answer: 1, explain: 'Schräge Züge bleiben immer auf derselben Farbe. Darum hat jeder Spieler einen hellfeldrigen und einen dunkelfeldrigen Läufer.' },
    ],
  },
  {
    id: 'r-queen', cat: 'rules', title: 'Die Dame',
    steps: [
      { text: '<p>Die <b>Dame</b> ist die stärkste Figur: Sie zieht wie Turm <b>und</b> Läufer zusammen – geradeaus und schräg, so weit sie will.</p>', fen: '8/8/8/8/3Q4/8/8/8 w - - 0 1', arrows: ['d4d8', 'd4h8', 'd4h4', 'd4g1', 'd4d1', 'd4a1', 'd4a4', 'd4a7'] },
      { stars: 'Sammle mit der Dame alle Sterne ein.', pieces: { d1: 'Q' }, targets: ['d7', 'a4', 'h8', 'b1'], hint: 'Probiere auch die schrägen Wege.', explain: 'Die Dame kommt fast überall schnell hin – deshalb ist sie so wertvoll.' },
      { stars: 'Schlage alle schwarzen Figuren.', pieces: { d4: 'Q', a7: 'p', g7: 'n', b2: 'b', g1: 'r' }, targets: [], capture: true, hint: 'Jede Figur ist geradeaus oder schräg erreichbar.', explain: 'Perfekt. Pass im echten Spiel nur auf, dass deine Dame nicht selbst geschlagen wird!' },
    ],
  },
  {
    id: 'r-knight', cat: 'rules', title: 'Der Springer',
    steps: [
      { text: '<p>Der <b>Springer</b> zieht wie ein <b>L</b>: zwei Felder geradeaus und dann eins zur Seite.</p><p>Er ist die einzige Figur, die <b>über andere springen</b> kann. Er landet immer auf einem Feld der anderen Farbe.</p>', fen: '8/8/8/8/3N4/8/8/8 w - - 0 1', marks: ['c6', 'e6', 'f5', 'f3', 'e2', 'c2', 'b3', 'b5'] },
      { stars: 'Sammle mit dem Springer alle Sterne ein.', pieces: { b1: 'N' }, targets: ['c3', 'd5', 'f6', 'e4'], hint: 'Von b1 erreichst du c3 – zwei nach oben, eins nach rechts.', explain: 'Gut gesprungen! Das L-Muster wird mit etwas Übung ganz selbstverständlich.' },
      { stars: 'Der Springer ist eingemauert – aber er kann springen!', pieces: { g1: 'N', f2: 'P', g2: 'P', h2: 'P', e2: 'P' }, targets: ['f3', 'e5'], only: 'N', hint: 'Springe einfach über die Bauern nach f3.', explain: 'Genau: Kein anderer Stein kann über Figuren hinweg ziehen.' },
      { stars: 'Schlage alle schwarzen Bauern.', pieces: { d4: 'N', b5: 'p', c7: 'p', e6: 'p', g5: 'p' }, targets: [], capture: true, hint: 'Die Bauern sind in einer Kette angeordnet – fang bei b5 an.', explain: 'Super – du hast den Springer im Griff.' },
    ],
  },
  {
    id: 'r-king', cat: 'rules', title: 'Der König',
    steps: [
      { text: '<p>Der <b>König</b> ist die wichtigste Figur – aber langsam: Er zieht nur <b>ein Feld</b> in jede Richtung.</p>', fen: '8/8/8/8/3K4/8/8/8 w - - 0 1', marks: ['c5', 'd5', 'e5', 'c4', 'e4', 'c3', 'd3', 'e3'] },
      { stars: 'Sammle mit dem König alle Sterne ein.', pieces: { e1: 'K' }, targets: ['e3', 'g4', 'g6'], hint: 'Ein Schritt nach dem anderen – auch schräg.', explain: 'Langsam, aber sicher.' },
      { text: '<p>Ganz wichtig: Der König darf <b>niemals auf ein Feld ziehen, das angegriffen ist</b>. Dort könnte er geschlagen werden – und das ist verboten.</p><p>Im nächsten Schritt sind die angegriffenen Felder <b style="color:var(--danger)">rot</b> markiert.</p>', fen: '8/8/8/r3P3/8/8/8/4K3 w - - 0 1', arrows: ['a5d5'] },
      { stars: 'Bring den König zum Stern – ohne ein rotes Feld zu betreten.', pieces: { e1: 'K', a5: 'r', e5: 'P' }, targets: ['f7'], only: 'K', safe: true, hint: 'Dein Bauer auf e5 hält den Turm auf – rechts davon ist die Reihe frei.', explain: 'Richtig: Der Turm greift die ganze 5. Reihe an, nur hinter deinem Bauern ist sie sicher.' },
    ],
  },
  {
    id: 'r-pawn', cat: 'rules', title: 'Der Bauer',
    steps: [
      { text: '<p>Der <b>Bauer</b> zieht nur <b>nach vorn</b>, ein Feld weit. Steht er noch auf seinem Startfeld, darf er auch <b>zwei Felder</b> auf einmal ziehen.</p><p>Er zieht nie zurück.</p>', fen: '8/8/8/8/8/5P2/1P6/8 w - - 0 1', arrows: ['b2b4', 'f3f4'] },
      { stars: 'Sammle die Sterne mit dem Bauern ein.', pieces: { e2: 'P' }, targets: ['e4', 'e6'], hint: 'Vom Startfeld darfst du zwei Felder ziehen.', explain: 'Gut – der Doppelschritt geht nur beim ersten Zug eines Bauern.' },
      { text: '<p>Der Bauer <b>schlägt anders, als er zieht</b>: schräg nach vorn, ein Feld weit.</p><p>Steht direkt vor ihm eine Figur, ist er blockiert – er kann sie nicht geradeaus schlagen.</p>', fen: '8/8/8/2p1p3/3P4/8/8/8 w - - 0 1', arrows: ['d4c5', 'd4e5'] },
      { stars: 'Schlage alle schwarzen Bauern.', pieces: { d4: 'P', e5: 'p', f6: 'p', g7: 'p' }, targets: [], capture: true, hint: 'Immer schräg nach vorn.', explain: 'Genau so schlagen Bauern.' },
      { text: '<p><b>Umwandlung</b>: Erreicht ein Bauer die letzte Reihe, wird er zu einer anderen Figur – fast immer zur <b>Dame</b>.</p><p>Darum ist jeder Bauer wertvoll, der weit nach vorn kommt.</p>', fen: '8/1P6/8/8/8/8/8/8 w - - 0 1', arrows: ['b7b8'] },
      { stars: 'Bring den Bauern nach vorn, mach ihn zur Dame und sammle dann den zweiten Stern.', pieces: { b6: 'P' }, targets: ['b8', 'h2'], hint: 'Auf b8 wird der Bauer automatisch zur Dame – und die zieht schräg bis h2.', explain: 'Aus dem kleinen Bauern ist eine Dame geworden!' },
    ],
  },
  {
    id: 'r-pawngame', cat: 'rules', title: 'Das Bauernspiel',
    steps: [
      { text: '<p>Zeit für ein erstes Spiel – nur mit Bauern!</p><ul><li>Du spielst Weiß und beginnst.</li><li>Wer zuerst mit einem Bauern die <b>gegnerische Grundreihe</b> erreicht, gewinnt.</li><li>Wer nicht mehr ziehen kann, verliert.</li></ul><p>Tipp: Ein Bauer, der von einem eigenen Bauern <b>gedeckt</b> ist, kann nicht einfach geschlagen werden.</p>', fen: '8/pppppppp/8/8/8/8/PPPPPPPP/8 w - - 0 1' },
      { game: 'pawns', text: 'Gewinne das Bauernspiel gegen den Computer.' },
    ],
  },
  {
    id: 'r-games', cat: 'rules', title: 'Lernspiele: Jagd auf die Bauern',
    steps: [
      { text: '<p>Jetzt jagst du mit einer starken Figur die Bauern des Computers.</p><ul><li>Du gewinnst, wenn alle Bauern geschlagen sind.</li><li>Der Computer gewinnt, wenn ein Bauer <b>unten ankommt</b> – oder wenn er deine Figur schlägt.</li></ul><p>Denk daran: Bauern schlagen <b>schräg nach vorn</b>. Die rot markierten Felder sind gefährlich!</p>', fen: '8/1pppppp1/8/8/8/8/8/3Q4 w - - 0 1' },
      { chase: 'queen', text: 'Dame gegen sechs Bauern: Schlage alle, bevor einer durchkommt.' },
      { chase: 'rook', text: 'Schwerer: Turm gegen zwei Bauern. Der Turm zieht nur geradeaus!' },
      { stars: 'Schlage alle Bauern – ohne je auf ein rotes Feld zu ziehen. Bauern, die sich gegenseitig decken, musst du in der richtigen Reihenfolge holen.', pieces: { d1: 'Q', b6: 'p', c7: 'p', f6: 'p', g7: 'p' }, targets: [], capture: true, safe: true, hint: 'Welcher Bauer ist von keinem anderen gedeckt? Mit dem fängst du an.', explain: 'Genau so denkt man auch in echten Partien: Erst schlagen, was nicht gedeckt ist – dann wird der Rest schwach.' },
    ],
  },
  {
    id: 'r-check', cat: 'rules', title: 'Schach!',
    steps: [
      { text: '<p>Wird der König angegriffen, steht er <b>im Schach</b>. Dann <b>muss</b> man sofort etwas dagegen tun. Es gibt drei Möglichkeiten:</p><ol><li><b>Wegziehen</b> – der König geht auf ein sicheres Feld.</li><li><b>Dazwischenziehen</b> – eine Figur stellt sich in den Weg.</li><li><b>Schlagen</b> – die angreifende Figur wird geschlagen.</li></ol>', fen: '4r2k/8/8/8/8/8/8/4K3 w - - 0 1', arrows: ['e8e1'] },
      { task: 'Dein König steht im Schach. Zieh ihn weg!', fen: '4r2k/8/8/8/8/8/8/4K3 w - - 0 1', solution: ['Kd2'], any: true, hint: 'Der Turm greift nur die e-Linie an – geh zur Seite.', explain: 'Neben der e-Linie ist der König sicher.' },
      { task: 'Schach auf der Grundreihe! Der König kann nicht weg – stell eine Figur dazwischen.', fen: 'k7/8/8/8/8/8/4BPPP/r5K1 w - - 0 1', solution: ['Bf1'], any: true, hint: 'Dein Läufer kann sich zwischen Turm und König stellen.', explain: 'Der Läufer blockiert den Angriff. Merke: Bauern vor dem König können auch zur Falle werden.' },
      { task: 'Schach! Schlage die angreifende Figur.', fen: 'k7/8/8/8/8/3N4/6PP/4r2K w - - 0 1', solution: ['Nxe1'], hint: 'Dein Springer kann den Turm erreichen.', explain: 'Die einfachste Lösung: Wer angreift, wird geschlagen.' },
      { quiz: 'Darfst du einen Zug machen, nach dem dein eigener König im Schach steht?', options: ['Ja, wenn ich dafür etwas schlage', 'Nein, niemals', 'Nur mit dem König'], answer: 1, explain: 'Ein Zug, der den eigenen König im Schach lässt oder hineinstellt, ist verboten. Die App lässt solche Züge gar nicht zu.' },
    ],
  },
  {
    id: 'r-mate', cat: 'rules', title: 'Matt und Patt',
    steps: [
      { text: '<p><b>Schachmatt</b>: Der König steht im Schach, und es gibt <b>keine</b> der drei Rettungen mehr. Die Partie ist vorbei – wer mattsetzt, gewinnt.</p><p>Hier kann Schwarz nicht weg (eigene Bauern), nichts dazwischenstellen und den Turm nicht schlagen.</p>', fen: 'R5k1/5ppp/8/8/8/8/8/6K1 b - - 0 1', arrows: ['a8g8'] },
      { task: 'Setze matt!', fen: '6k1/5ppp/8/8/8/8/8/R5K1 w - - 0 1', solution: ['Ra8#'], hint: 'Der schwarze König ist hinter seinen Bauern eingesperrt.', explain: 'Das ist das Grundreihenmatt – eines der häufigsten Matts überhaupt.' },
      { task: 'Setze mit der Dame matt.', fen: 'k7/8/1K6/8/8/8/8/6Q1 w - - 0 1', solution: ['Qg8#'], hint: 'Dein König bewacht a7 und b7 – greife den König auf der 8. Reihe an.', explain: 'König und Dame arbeiten zusammen: Der König deckt die Fluchtfelder, die Dame gibt Schach.' },
      { text: '<p><b>Patt</b>: Der Spieler am Zug steht <b>nicht</b> im Schach, kann aber keinen einzigen Zug machen. Dann endet die Partie <b>unentschieden</b> (Remis).</p><p>Hier ist Schwarz am Zug: Jedes Feld des Königs ist bewacht, aber er steht nicht im Schach – Patt!</p>', fen: '7k/5Q2/6K1/8/8/8/8/8 b - - 0 1' },
      { quiz: 'Schwarz ist am Zug. Was ist das?', fen: '4k3/8/8/8/8/8/8/4R1K1 b - - 0 1', options: ['Schach', 'Schachmatt', 'Patt'], answer: 0, explain: 'Der Turm greift den König an – Schach. Aber der König kann nach d7, d8, f7 oder f8 ausweichen, also kein Matt.' },
      { quiz: 'Schwarz ist am Zug. Was ist das?', fen: 'R5k1/5ppp/8/8/8/8/8/6K1 b - - 0 1', options: ['Schach', 'Schachmatt', 'Patt'], answer: 1, explain: 'Schach – und keine Rettung möglich. Matt!' },
      { quiz: 'Schwarz ist am Zug. Was ist das?', fen: '7k/5Q2/6K1/8/8/8/8/8 b - - 0 1', options: ['Schach', 'Schachmatt', 'Patt'], answer: 2, explain: 'Kein Schach, aber auch kein Zug: Patt. Wer gewinnt, muss darauf achten, dem Gegner noch einen Zug zu lassen.' },
    ],
  },
  {
    id: 'r-special', cat: 'rules', title: 'Sonderzüge',
    steps: [
      { text: '<p>Die <b>Rochade</b> ist der einzige Zug, bei dem zwei Figuren gleichzeitig ziehen: Der König geht <b>zwei Felder</b> zur Seite, der Turm springt über ihn hinweg.</p><p>Das bringt den König in Sicherheit. Erlaubt ist sie nur, wenn König und Turm noch nicht gezogen haben, die Felder dazwischen frei sind und der König nicht im Schach steht oder über ein angegriffenes Feld zieht.</p>', fen: 'r3k2r/pppppppp/8/8/8/8/PPPPPPPP/R3K2R w KQkq - 0 1', arrows: ['e1g1', 'h1f1'] },
      { task: 'Rochiere kurz – ziehe den König zwei Felder nach rechts.', fen: 'r3k2r/pppppppp/8/8/8/8/PPPPPPPP/R3K2R w KQkq - 0 1', solution: ['O-O'], hint: 'Ziehe den König von e1 nach g1. Den Turm stellt die App von selbst um.', explain: 'Kurze Rochade: König g1, Turm f1. Die lange Rochade zur anderen Seite geht genauso (König nach c1).' },
      { text: '<p><b>En passant</b> („im Vorbeigehen“): Zieht ein gegnerischer Bauer mit dem Doppelschritt direkt <b>neben</b> deinen Bauern, darfst du ihn schlagen, als wäre er nur ein Feld gezogen – aber <b>nur im direkt folgenden Zug</b>.</p>', fen: '4k3/8/8/3pP3/8/8/8/4K3 w - d6 0 1', arrows: ['e5d6'], marks: ['d5'] },
      { task: 'Schwarz hat gerade d7–d5 gespielt. Schlage en passant!', fen: '4k3/8/8/3pP3/8/8/8/4K3 w - d6 0 1', solution: ['exd6'], hint: 'Ziehe deinen Bauern schräg nach d6 – der schwarze Bauer verschwindet.', explain: 'Der Bauer auf d5 ist weg, obwohl du auf d6 gezogen bist. Das ist en passant.' },
      { task: 'Wandle deinen Bauern in eine Dame um.', fen: '4k3/1P6/8/8/8/8/8/4K3 w - - 0 1', solution: ['b8=Q+'], hint: 'Ziehe den Bauern auf b8 und wähle die Dame.', explain: 'Eine neue Dame – und sie gibt sogar gleich Schach!' },
    ],
  },
  {
    id: 'r-draw', cat: 'rules', title: 'Remis und deine erste Partie',
    steps: [
      { text: '<p>Eine Partie kann auch <b>unentschieden</b> (Remis) enden:</p><ul><li><b>Patt</b> – kein Zug, aber kein Schach</li><li>Beide haben <b>zu wenig Figuren</b> zum Mattsetzen (z. B. nur noch die Könige)</li><li>Dieselbe Stellung kommt <b>dreimal</b> vor</li><li><b>50 Züge</b> lang wurde kein Bauer gezogen und nichts geschlagen</li><li>Beide <b>einigen</b> sich auf Remis</li></ul>' },
      { quiz: 'Nur noch die beiden Könige stehen auf dem Brett. Wie endet die Partie?', fen: '8/8/3k4/8/8/4K3/8/8 w - - 0 1', options: ['Wer am Zug ist, gewinnt', 'Remis', 'Weiß gewinnt'], answer: 1, explain: 'Mit dem König allein kann niemand mattsetzen – Remis.' },
      { text: '<p>Wie viel sind die Figuren ungefähr wert? Das hilft dir beim Tauschen:</p><ul><li>Bauer = 1</li><li>Springer = 3, Läufer = 3</li><li>Turm = 5</li><li>Dame = 9</li></ul><p>Tausche nie eine wertvolle Figur gegen eine schwächere, ohne guten Grund.</p>', fen: START },
      { text: '<p>Deine erste Partie! Drei Tipps:</p><ol><li><b>Bauern in die Mitte</b> (e4, d4) und die <b>Springer und Läufer</b> herausholen.</li><li><b>Rochiere</b> früh – dann steht dein König sicher.</li><li>Frag dich vor jedem Zug: <b>Was greift der Gegner an? Hängt bei mir etwas?</b></li></ol><p>Bruno kennt gerade erst die Regeln – genau richtig für den Anfang. Der Coach zeigt dir Tipps, und du darfst Züge zurücknehmen.</p>', fen: START, link: ['#/play?bot=b1', 'Gegen Bruno spielen'] },
    ],
  },
];
