// Berühmte Partien der Schachgeschichte (Partienotationen sind gemeinfrei),
// Kommentare eigens für diese App geschrieben.
// notes: Schlüssel "Zugnummer + w/b", z. B. "9w" = 9. Zug von Weiß.

export const CLASSICS = [
  {
    id: 'legal', white: 'Légal de Kermur', black: 'Saint Brie', event: 'Paris', year: 1750, result: '1-0', side: 'w', level: 1,
    title: 'Légals Matt',
    intro: 'Eine der ältesten überlieferten Kurzpartien. Sie zeigt eine Falle, die bis heute in Anfängerpartien vorkommt: Weiß opfert die Dame und setzt mit den Leichtfiguren matt.',
    moves: 'e4 e5 Nf3 d6 Bc4 Bg4 Nc3 g6 Nxe5 Bxd1 Bxf7+ Ke7 Nd5#',
    notes: {
      '3b': 'Der Läufer fesselt den Springer f3 an die weiße Dame – scheinbar.',
      '4b': '…g6 ist zu langsam. Besser war …Sf6 oder …Sc6 mit normaler Entwicklung.',
      '5w': 'Das Damenopfer! Die „Fesselung“ ist nur relativ – Weiß darf den Springer ziehen, wenn er dafür etwas Besseres bekommt.',
      '5b': 'Schwarz nimmt die Dame – und läuft ins Matt. Mit …dxe5 hätte Schwarz nur einen Bauern verloren.',
      '6w': 'Schach mit Tempo – der König muss nach e7.',
      '7w': 'Matt durch drei Leichtfiguren. Merke: Entwickle deine Figuren, bevor du auf Beute gehst!',
    },
  },
  {
    id: 'opera', white: 'Paul Morphy', black: 'Herzog Karl & Graf Isouard', event: 'Paris (in der Oper)', year: 1858, result: '1-0', side: 'w', level: 1,
    title: 'Die Opernpartie',
    intro: 'Morphy spielte diese Partie während einer Opernvorstellung. Sie ist das Lehrbuchbeispiel für schnelle Entwicklung, offene Linien und Angriff gegen einen König in der Mitte.',
    moves: 'e4 e5 Nf3 d6 d4 Bg4 dxe5 Bxf3 Qxf3 dxe5 Bc4 Nf6 Qb3 Qe7 Nc3 c6 Bg5 b5 Nxb5 cxb5 Bxb5+ Nbd7 O-O-O Rd8 Rxd7 Rxd7 Rd1 Qe6 Bxd7+ Nxd7 Qb8+ Nxb8 Rd8#',
    notes: {
      '3b': 'Schwarz verteidigt e5 mit einer Fesselung – aber der Läufer wird bald getauscht.',
      '6w': 'Weiß hat das Läuferpaar und einen Entwicklungsvorsprung.',
      '7w': 'Doppelangriff auf f7 und b7: Dame und Läufer arbeiten zusammen.',
      '9w': 'Jeder weiße Zug entwickelt eine Figur – Schwarz zieht Bauern.',
      '10w': 'Ein Opfer, um Linien gegen den König in der Mitte zu öffnen.',
      '12w': 'Lange Rochade mit Tempo: Der Turm kommt sofort auf die offene d-Linie.',
      '13w': 'Weiß gibt einen Turm, um den wichtigsten Verteidiger (Sd7) zu beseitigen.',
      '16w': 'Das berühmte Damenopfer: Die Dame lenkt den Springer von d8 ab.',
      '17w': 'Matt! Läufer und Turm erledigen den Rest. Morphy hat nur mit entwickelten Figuren angegriffen.',
    },
  },
  {
    id: 'immortal', white: 'Adolf Anderssen', black: 'Lionel Kieseritzky', event: 'London', year: 1851, result: '1-0', side: 'w', level: 3,
    title: 'Die Unsterbliche Partie',
    intro: 'Das romantische Schach in Reinform: Anderssen opfert Läufer, beide Türme und die Dame – und setzt mit den drei verbliebenen Leichtfiguren matt.',
    moves: 'e4 e5 f4 exf4 Bc4 Qh4+ Kf1 b5 Bxb5 Nf6 Nf3 Qh6 d3 Nh5 Nh4 Qg5 Nf5 c6 g4 Nf6 Rg1 cxb5 h4 Qg6 h5 Qg5 Qf3 Ng8 Bxf4 Qf6 Nc3 Bc5 Nd5 Qxb2 Bd6 Bxg1 e5 Qxa1+ Ke2 Na6 Nxg7+ Kd8 Qf6+ Nxf6 Be7#',
    notes: {
      '2w': 'Das Königsgambit: Weiß opfert einen Bauern für schnelle Entwicklung.',
      '4b': 'Das Bryan-Gegengambit – Schwarz gibt seinerseits einen Bauern zurück.',
      '9w': 'Der Springer f5 ist ein Monster: Er greift g7 an und blockiert die schwarze Entwicklung.',
      '11w': 'Anderssen opfert den Läufer und spielt auf Angriff am Königsflügel.',
      '15w': 'Die Figuren kommen mit Tempo ins Spiel – Schwarz hat seine Dame verausgabt.',
      '18w': 'Das erste Turmopfer: Ld6! ignoriert den Angriff auf g1.',
      '19w': 'Das zweite Turmopfer – die schwarze Dame frisst und steht im Abseits.',
      '21w': 'Jetzt jagen die Leichtfiguren den König.',
      '22w': 'Das Damenopfer zur Krönung: Df6+!! lenkt den Springer ab.',
      '23w': 'Matt mit drei Leichtfiguren gegen eine fast komplette schwarze Armee.',
    },
  },
  {
    id: 'evergreen', white: 'Adolf Anderssen', black: 'Jean Dufresne', event: 'Berlin', year: 1852, result: '1-0', side: 'w', level: 3,
    title: 'Die Immergrüne Partie',
    intro: 'Im Evans-Gambit opfert Anderssen einen Bauern für Entwicklung, öffnet das Zentrum und beendet die Partie mit einer brillanten Kombination.',
    moves: 'e4 e5 Nf3 Nc6 Bc4 Bc5 b4 Bxb4 c3 Ba5 d4 exd4 O-O d3 Qb3 Qf6 e5 Qg6 Re1 Nge7 Ba3 b5 Qxb5 Rb8 Qa4 Bb6 Nbd2 Bb7 Ne4 Qf5 Bxd3 Qh5 Nf6+ gxf6 exf6 Rg8 Rad1 Qxf3 Rxe7+ Nxe7 Qxd7+ Kxd7 Bf5+ Ke8 Bd7+ Kf8 Bxe7#',
    notes: {
      '4w': 'Das Evans-Gambit: Ein Bauer für das Zentrum und schnelle Entwicklung.',
      '7w': 'Weiß rochiert, statt den Bauern zurückzugewinnen – Entwicklung zuerst.',
      '9w': 'Weiß drängt mit Raumgewinn – der schwarze Springer findet kein gutes Feld.',
      '11w': 'Der Läufer a3 verhindert die schwarze Rochade.',
      '17w': 'Ein Opfer, um die Linien vor dem schwarzen König zu öffnen.',
      '19w': 'Ruhig weiterentwickeln, obwohl Schwarz mit Matt auf g2 droht!',
      '20w': 'Die Kombination beginnt: Txe7+!',
      '21w': 'Das Damenopfer – der König muss schlagen.',
      '22w': 'Doppelschach! Das stärkste Schach überhaupt.',
      '24w': 'Matt. Eine der schönsten Kombinationen der Schachgeschichte.',
    },
  },
  {
    id: 'reti-tartakower', white: 'Richard Réti', black: 'Savielly Tartakower', event: 'Wien', year: 1910, result: '1-0', side: 'w', level: 2,
    title: 'Damenopfer und Doppelschach',
    intro: 'Eine kurze Caro-Kann-Partie, in der Schwarz seinen König in der Mitte lässt. Réti bestraft das mit einem Damenopfer und einem Doppelschach.',
    moves: 'e4 c6 d4 d5 Nc3 dxe4 Nxe4 Nf6 Qd3 e5 dxe5 Qa5+ Bd2 Qxe5 O-O-O Nxe4 Qd8+ Kxd8 Bg5+ Kc7 Bd8#',
    notes: {
      '5w': 'Ein ungewöhnlicher, aber aktiver Damenzug.',
      '6b': 'Schwarz holt den Bauern zurück – aber sein König steht noch in der Mitte.',
      '8w': 'Lange Rochade: Der Turm steht sofort auf der d-Linie gegenüber dem schwarzen König.',
      '8b': 'Schwarz nimmt den Springer – und übersieht die Kombination.',
      '9w': 'Das Damenopfer! Der König muss schlagen.',
      '10w': 'Doppelschach von Läufer g5 und Turm d1 – der König muss ziehen.',
      '11w': 'Matt. Eine Lehre: Lass deinen König nicht in der Mitte, wenn Linien offen sind.',
    },
  },
  {
    id: 'lasker-thomas', white: 'Edward Lasker', black: 'George Thomas', event: 'London', year: 1912, result: '1-0', side: 'w', level: 2,
    title: 'Die Königsjagd',
    intro: 'Nach einem Damenopfer wird der schwarze König über das ganze Brett bis nach g1 gejagt – eine der spektakulärsten Königsjagden der Geschichte.',
    moves: 'd4 e6 Nf3 f5 Nc3 Nf6 Bg5 Be7 Bxf6 Bxf6 e4 fxe4 Nxe4 b6 Ne5 O-O Bd3 Bb7 Qh5 Qe7 Qxh7+ Kxh7 Nxf6+ Kh6 Neg4+ Kg5 h4+ Kf4 g3+ Kf3 Be2+ Kg2 Rh2+ Kg1 Kd2#',
    notes: {
      '10w': 'Dame, Läufer und zwei Springer zielen auf den schwarzen König.',
      '11w': 'Das Damenopfer: Dxh7+!! – der König muss schlagen.',
      '12w': 'Abzugsschach – und die Jagd beginnt.',
      '14w': 'Jeder weiße Zug ist Schach, der König wird nach vorne getrieben.',
      '16w': 'Der König steht schon auf f3 – mitten im weißen Lager.',
      '18w': 'Matt durch einen Königszug! Der weiße König deckt das letzte Fluchtfeld.',
    },
  },
  {
    id: 'steinitz-bardeleben', white: 'Wilhelm Steinitz', black: 'Curt von Bardeleben', event: 'Hastings', year: 1895, result: '1-0', side: 'w', level: 3,
    title: 'Steinitz’ berühmte Kombination',
    intro: 'Steinitz, der erste Weltmeister, verwandelt einen Entwicklungsvorsprung in eine unvergessliche Kombination: Sein Turm gibt auf der 7. Reihe immer wieder Schach und kann nicht geschlagen werden.',
    moves: 'e4 e5 Nf3 Nc6 Bc4 Bc5 c3 Nf6 d4 exd4 cxd4 Bb4+ Nc3 d5 exd5 Nxd5 O-O Be6 Bg5 Be7 Bxd5 Bxd5 Nxd5 Qxd5 Bxe7 Nxe7 Re1 f6 Qe2 Qd7 Rac1 c6 d5 cxd5 Nd4 Kf7 Ne6 Rhc8 Qg4 g6 Ng5+ Ke8 Rxe7+ Kf8 Rf7+ Kg8 Rg7+ Kh8 Rxh7+',
    notes: {
      '14w': 'Der schwarze König steht noch in der Mitte – Weiß öffnet die e-Linie.',
      '17w': 'Ein Bauernopfer, um die Linien weiter zu öffnen.',
      '18w': 'Der Springer springt nach e6 und lähmt die schwarzen Figuren.',
      '22w': 'Txe7+!! – der Turm darf nicht geschlagen werden, sonst folgt Matt bzw. Damenverlust.',
      '23w': 'Der „verrückte Turm“ gibt auf der 7. Reihe immer wieder Schach.',
      '25w': 'Hier gab von Bardeleben auf und verließ den Turniersaal. Steinitz zeigte danach das Matt in zehn Zügen.',
    },
  },
  {
    id: 'levitsky-marshall', white: 'Stepan Levitsky', black: 'Frank Marshall', event: 'Breslau', year: 1912, result: '0-1', side: 'b', level: 3,
    title: 'Der „Goldmünzenzug“',
    intro: 'Der Legende nach warfen die Zuschauer nach Marshalls letztem Zug Goldmünzen aufs Brett. Du spielst Schwarz.',
    moves: 'd4 e6 e4 d5 Nc3 c5 Nf3 Nc6 exd5 exd5 Be2 Nf6 O-O Be7 Bg5 O-O dxc5 Be6 Nd4 Bxc5 Nxe6 fxe6 Bg4 Qd6 Bh3 Rae8 Qd2 Bb4 Bxf6 Rxf6 Rad1 Qc5 Qe2 Bxc3 bxc3 Qxc3 Rxd5 Nd4 Qh5 Ref8 Re5 Rh6 Qg5 Rxh3 Rc5 Qg3',
    notes: {
      '10b': 'Schwarz hat aktive Figuren und die halboffene f-Linie.',
      '19b': 'Der Springer kommt mit Tempo nach d4.',
      '21b': 'Der Turm geht über die 6. Reihe in den Angriff.',
      '22b': 'Txh3 – Schwarz schlägt den Läufer, der den König schützt.',
      '23b': 'Dg3!!: Die Dame steht dreifach angegriffen – aber jedes Schlagen verliert. Nach hxg3 Se2#, nach fxg3 Se2+ mit Matt, nach Dxg3 Se2+ und Sxg3.',
    },
  },
];

export const getClassic = (id) => CLASSICS.find((g) => g.id === id);

/** Schlüssel "9w" für einen Halbzug-Index (0-basiert, Partie ab Grundstellung). */
export const noteKey = (ply) => `${Math.floor(ply / 2) + 1}${ply % 2 === 0 ? 'w' : 'b'}`;
