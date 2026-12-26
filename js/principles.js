// Die Schachprinzipien: Grundlagenplan von der Eröffnung bis zum Endspiel – jeweils die Regel, WARUM sie gilt,
// wann es Ausnahmen gibt und welche Lektion sie übt. Dient als Nachschlageseite und als Offline-Antwort für
// „Frag den Coach“ in Lektionen und Eröffnungstheorie (wenn kein KI-Coach eingerichtet ist).

/** @typedef {{ id: string, area: string, title: string, rule: string, why: string, except?: string, lesson?: string, train?: [string, string], keys: string[] }} Principle */

export const AREAS = [
  ['opening', 'Eröffnung', 'Die ersten 10–15 Züge: Figuren raus, Zentrum, König in Sicherheit.'],
  ['safety', 'Sicherheit vor jedem Zug', 'Die meisten Partien unter 1800 entscheidet ein übersehener Schlag – nicht die Strategie.'],
  ['middlegame', 'Mittelspiel', 'Wenn alle Figuren draußen sind: Plan finden, Figuren verbessern, Schwächen angreifen.'],
  ['flanks', 'Damenflügel, Königsflügel, Zentrum', 'Wo spiele ich? Die Bauern zeigen dir den Flügel – und das Zentrum entscheidet, ob ein Flügelangriff erlaubt ist.'],
  ['endgame', 'Endspiel', 'Wenig Material: Der König wird stark, Bauern werden zu Damen.'],
  ['thinking', 'Wie Großmeister denken', 'Keine Geheimnisse, sondern Gewohnheiten: Die meisten stammen von Steinitz, Nimzowitsch, Capablanca, Kotov und heutigen Trainern – und Weltmeister wie Magnus Carlsen leben sie vor.'],
];

/** @type {Principle[]} */
export const PRINCIPLES = [
  // ---------- Eröffnung ----------
  { id: 'center', area: 'opening', title: 'Kämpfe um das Zentrum', lesson: 'opening-principles',
    rule: 'Besetze oder kontrolliere die Felder e4, d4, e5 und d5 – mit Bauern und Figuren.',
    why: 'Vom Zentrum aus erreichen Figuren die meisten Felder und kommen schnell auf beide Flügel. Ein Springer auf e4 kontrolliert 8 Felder, am Rand auf a4 nur 4. Wer das Zentrum beherrscht, engt den Gegner ein und kann leichter angreifen.',
    except: 'Man kann das Zentrum auch aus der Ferne bekämpfen (z. B. mit Läufern auf den langen Diagonalen) und erst später angreifen – das ist aber eine Kunst für Fortgeschrittene.',
    keys: ['zentrum', 'mitte', 'e4', 'd4', 'e5', 'd5', 'zentral'] },
  { id: 'develop', area: 'opening', title: 'Entwickle Springer und Läufer zuerst', lesson: 'opening-principles',
    rule: 'Bringe in den ersten Zügen die Leichtfiguren (Springer, Läufer) ins Spiel – jede Figur am besten einmal.',
    why: 'In der Eröffnung zählt Zeit (Tempo): Jede Figur, die noch auf der Grundreihe steht, fehlt im Kampf. Wer seine Figuren schneller entwickelt, hat im Mittelspiel mehr Kraft am entscheidenden Ort. „Springer vor Läufer“, weil der Springer seine besten Felder (f3, c3) früher kennt.',
    keys: ['entwickl', 'springer', 'läufer', 'leichtfigur', 'tempo', 'zeit', 'figuren raus'] },
  { id: 'queen-early', area: 'opening', title: 'Die Dame nicht zu früh herausholen', lesson: 'counter-principles',
    rule: 'Lass die Dame in den ersten Zügen meist zu Hause – erst die Leichtfiguren.',
    why: 'Die Dame ist die wertvollste Figur (9 Bauern). Kommt sie früh heraus, kann der Gegner sie mit Entwicklungszügen angreifen (z. B. Sc6, Sf6, d5): Er bringt dabei Figuren ins Spiel, während die Dame jedes Mal flüchten muss. So verlierst du Tempo um Tempo und liegst in der Entwicklung zurück. Auch eine frühe Drohung wie Dh5 (gegen f7) ist leicht mit einem nützlichen Zug zu decken.',
    except: 'Wenn die Dame etwas Konkretes gewinnt oder der Gegner sie nicht gut angreifen kann (z. B. Skandinavisch: 1.e4 d5 2.exd5 Dxd5), ist ein früher Damenzug in Ordnung.',
    keys: ['dame', 'früh', 'damenzug', 'dh5', 'df3', 'scholar', 'schäfer', 'schaefer'] },
  { id: 'castle', area: 'opening', title: 'Bringe den König früh in Sicherheit (Rochade)', lesson: 'king-safety',
    rule: 'Rochiere meist in den ersten 10 Zügen.',
    why: 'Im Zentrum öffnen sich in der Eröffnung schnell Linien – ein König auf e1/e8 wird dann Ziel von Turm, Dame und Läufer. Die Rochade bringt den König hinter eine Bauernmauer und den Turm gleichzeitig zur Mitte, wo er gebraucht wird: zwei Fliegen mit einer Klappe.',
    except: 'In Damenendspielen oder bei geschlossenem Zentrum kann der König auch länger in der Mitte bleiben.',
    keys: ['rochade', 'rochier', 'könig', 'koenig', 'sicherheit', 'mitte'] },
  { id: 'same-piece', area: 'opening', title: 'Ziehe dieselbe Figur nicht doppelt ohne Grund', lesson: 'opening-principles',
    rule: 'In der Eröffnung jede Figur möglichst nur einmal ziehen.',
    why: 'Zwei Züge mit derselben Figur bedeuten: Eine andere Figur bleibt zu Hause. Das ist ein verschenktes Tempo – der Gegner entwickelt in der Zeit eine zusätzliche Figur.',
    except: 'Wenn du damit Material gewinnst, eine Drohung abwehrst oder die Figur angegriffen wird.',
    keys: ['doppelt', 'zweimal', 'dieselbe figur', 'gleiche figur', 'tempo'] },
  { id: 'pawn-moves', area: 'opening', title: 'Wenige Bauernzüge in der Eröffnung', lesson: 'opening-principles',
    rule: 'Zieh in der Eröffnung vor allem die Zentralbauern; Randbauern (a, h) und f/g-Bauern meist nicht.',
    why: 'Bauernzüge entwickeln keine Figuren und können nicht zurück: Jede Lücke bleibt für immer. Besonders f- und g-Bauernzüge schwächen den eigenen König (z. B. 1.f3? e5 2.g4?? Dh4#).',
    keys: ['bauernzug', 'randbauer', 'h3', 'a3', 'f3', 'g4', 'schwäch'] },
  { id: 'connect-rooks', area: 'opening', title: 'Verbinde die Türme', lesson: 'opening-principles',
    rule: 'Ziel der Eröffnung: Leichtfiguren draußen, König rochiert, Dame einen Schritt vor – dann sehen sich die Türme.',
    why: 'Verbundene Türme decken sich gegenseitig und können auf die offenen Linien in der Mitte ziehen. Erst dann ist die Eröffnung abgeschlossen und das Mittelspiel beginnt.',
    keys: ['türme verbinden', 'turm', 'grundreihe', 'abgeschlossen'] },
  { id: 'f7', area: 'opening', title: 'Achte auf f7 bzw. f2', lesson: 'counter-principles',
    rule: 'Das Feld f7 (bei Weiß f2) ist am Anfang nur vom König gedeckt – Angriffe darauf ernst nehmen.',
    why: 'Viele frühe Mattfallen (Schäfermatt, Legal-Matt, Fried Liver) zielen auf f7. Ein Entwicklungszug wie Sf6 oder De7, der f7 zusätzlich deckt oder die angreifende Figur blockiert, entschärft das meist.',
    keys: ['f7', 'f2', 'schäfermatt', 'schaefermatt', 'falle', 'matt in 4'] },
  { id: 'gambit', area: 'opening', title: 'Material gegen Zeit', lesson: 'counter-principles',
    rule: 'Ein geopferter Bauer (Gambit) bringt Entwicklungsvorsprung – nimm ihn nur, wenn du danach sicher weiterentwickeln kannst.',
    why: 'Ein Bauer ist etwa 1 Punkt wert, drei Tempi Entwicklung sind ähnlich viel. Wer gierig Bauern frisst und dabei Figuren zu Hause lässt, wird oft überrannt. Wer das Gambit ablehnt oder den Bauern bei Gelegenheit zurückgibt, ist meist auf der sicheren Seite.',
    keys: ['gambit', 'opfer', 'bauer nehmen', 'gierig', 'material'] },
  // ---------- Sicherheit ----------
  { id: 'blunder-check', area: 'safety', title: 'Vor jedem Zug: der Sicherheits-Check', lesson: 'checklist', train: ['#/sicherheitscheck', 'Sicherheits-Check üben'],
    rule: '1. Was will der Gegner mit seinem letzten Zug? 2. Was hängt nach meinem Zug? 3. Welche Schachs, Schlagzüge und Drohungen hat er dann?',
    why: 'Fast alle Partien unter Meisterniveau werden durch einen übersehenen Schlag entschieden. Diese drei Fragen kosten 10 Sekunden und verhindern die meisten Patzer – sie sind der größte Schritt zu „fast keine Fehler“.',
    keys: ['hängt', 'haengt', 'patzer', 'übersehen', 'fehler', 'check', 'sicher', 'blunder'] },
  { id: 'ccw', area: 'safety', title: 'Schachs, Schlagzüge, Drohungen – in dieser Reihenfolge', lesson: 'calculation',
    rule: 'Prüfe zuerst alle Schachs, dann alle Schlagzüge, dann Drohungen – für dich und für den Gegner.',
    why: 'Erzwingende Züge lassen dem Gegner wenig Auswahl, deshalb kann man sie genau berechnen. Dort verstecken sich fast alle Kombinationen und Mattbilder.',
    keys: ['schach', 'schlagzug', 'drohung', 'kombination', 'rechnen', 'berechnen', 'erzwing'] },
  { id: 'loose-pieces', area: 'safety', title: 'Ungedeckte Figuren fallen ab', lesson: 'double-attack',
    rule: 'Halte deine Figuren gedeckt – ungedeckte Figuren sind Ziele für Gabeln und Doppelangriffe.',
    why: 'Ein Doppelangriff funktioniert fast nur gegen ungedeckte oder höherwertige Figuren. Wer seine Figuren gedeckt hält, nimmt dem Gegner die meisten Taktiken.',
    keys: ['ungedeckt', 'gedeckt', 'gabel', 'doppelangriff', 'lose'] },
  { id: 'exchange-count', area: 'safety', title: 'Abtausch: Angreifer und Verteidiger zählen', lesson: 'values',
    rule: 'Bevor du schlägst oder eine Figur angreifen lässt: Zähle, wer wie oft schlagen kann – und mit welchen Figuren.',
    why: 'Bauer 1, Springer/Läufer 3, Turm 5, Dame 9. Ein Schlagabtausch geht zugunsten dessen aus, der zuletzt schlägt, aber nur wenn er dabei nicht mehr Wert hergibt.',
    keys: ['abtausch', 'tausch', 'zählen', 'figurenwert', 'wert', 'schlagen'] },
  // ---------- Mittelspiel ----------
  { id: 'plan', area: 'middlegame', title: 'Spiele mit Plan', lesson: 'plans',
    rule: 'Schau dir die Bauernstruktur an: Sie zeigt, wo du angreifen sollst und wohin deine Figuren gehören.',
    why: 'Bauern bewegen sich langsam und nur vorwärts – sie bestimmen die Stellung über viele Züge. Angreifen solltest du dort, wo du mehr Raum hast bzw. wohin deine Bauern zeigen. Ein mittelmäßiger Plan ist besser als gar keiner.',
    keys: ['plan', 'strategie', 'was soll ich', 'idee', 'struktur'] },
  { id: 'worst-piece', area: 'middlegame', title: 'Verbessere deine schlechteste Figur', lesson: 'piece-activity',
    rule: 'Wenn du nicht weißt, was du tun sollst: Finde die Figur mit den wenigsten Möglichkeiten und bring sie ins Spiel.',
    why: 'Eine Partie gewinnt man mit allen Figuren. Eine passive Figur ist wie ein Spieler auf der Ersatzbank – sie zu aktivieren macht deine ganze Stellung stärker.',
    keys: ['schlechteste', 'passiv', 'aktiv', 'verbessern', 'figur'] },
  { id: 'open-files', area: 'middlegame', title: 'Türme gehören auf offene Linien', lesson: 'open-files',
    rule: 'Stelle Türme auf Linien ohne eigene Bauern (offene oder halboffene Linien).',
    why: 'Ein Turm hinter eigenen Bauern ist eingesperrt. Auf der offenen Linie kann er bis in die gegnerische Stellung vordringen – ein Turm auf der 7. Reihe frisst Bauern und bindet den König.',
    keys: ['turm', 'offene linie', 'linie', '7. reihe', 'siebte'] },
  { id: 'outposts', area: 'middlegame', title: 'Springer auf Vorposten', lesson: 'outposts',
    rule: 'Ein Springer auf einem Feld, das kein gegnerischer Bauer angreifen kann und das ein eigener Bauer deckt, ist oft stärker als ein Turm.',
    why: 'Von dort kann er nicht vertrieben werden und greift tief in die gegnerische Stellung. Gegen ihn hilft nur der Tausch gegen eine eigene Leichtfigur.',
    keys: ['vorposten', 'springer', 'loch', 'feld'] },
  { id: 'bishops', area: 'middlegame', title: 'Guter und schlechter Läufer', lesson: 'bishops',
    rule: 'Stelle deine Bauern auf die Farbe, die dein Läufer NICHT hat.',
    why: 'Eigene Bauern auf der Farbe des Läufers versperren ihm die Diagonalen – er wird zum „großen Bauern“. Das Läuferpaar ist in offenen Stellungen etwa einen halben Bauern wert.',
    keys: ['läufer', 'laeufer', 'läuferpaar', 'farbe', 'diagonale'] },
  { id: 'exchanges', area: 'middlegame', title: 'Wann tauschen?', lesson: 'exchanges',
    rule: 'Mit Materialvorteil tauschen (aber Bauern behalten), bei Raumnachteil tauschen, gute Angreifer behalten.',
    why: 'Je weniger Material, desto mehr zählt ein Mehrbauer. Wer eingeengt steht, bekommt durch Tausch Luft. Wer angreift, will Figuren auf dem Brett.',
    keys: ['tauschen', 'tausch', 'abtauschen', 'vorteil'] },
  { id: 'king-attack', area: 'middlegame', title: 'Angriff braucht Überzahl', lesson: 'pawn-storm',
    rule: 'Greife den König erst an, wenn du dort mehr Figuren hast als der Gegner verteidigen kann – und das Zentrum stabil ist.',
    why: 'Ein Angriff mit zu wenig Figuren verpufft und hinterlässt Schwächen. Bei offenem Zentrum wird ein Flügelangriff mit einem Gegenschlag in der Mitte bestraft.',
    keys: ['angriff', 'königsangriff', 'bauernsturm', 'opfer', 'matt'] },
  { id: 'prophylaxis', area: 'middlegame', title: 'Prophylaxe: Was will der Gegner?', lesson: 'prophylaxis',
    rule: 'Frag dich vor deinem Plan: Was würde der Gegner jetzt am liebsten spielen – und kannst du das verhindern?',
    why: 'Starke Spieler verhindern die Ideen des Gegners, bevor sie gefährlich werden. Oft ist ein ruhiger Zug, der einen gegnerischen Plan unmöglich macht, der beste Zug der Stellung.',
    keys: ['prophylaxe', 'verhindern', 'gegner will', 'vorbeugen'] },
  // ---------- Flügel ----------
  { id: 'flank-terms', area: 'flanks', title: 'Was heißt Damenflügel und Königsflügel?', lesson: 'plans',
    rule: 'Damenflügel = die Linien a bis d (dort stehen am Anfang die Damen), Königsflügel = die Linien e bis h. Die Mitte sind vor allem die Felder d4, e4, d5, e5.',
    why: 'Großmeister denken in Flügeln: Ein Plan heißt dann z. B. „am Damenflügel angreifen, am Königsflügel verteidigen“. Das hilft, nicht jeden Zug einzeln zu suchen, sondern alle Figuren auf ein gemeinsames Ziel auszurichten.',
    keys: ['damenflügel', 'damenfluegel', 'queenside', 'queen side', 'königsflügel', 'koenigsfluegel', 'kingside', 'king side', 'flügel', 'fluegel'] },
  { id: 'pawns-point', area: 'flanks', title: 'Spiele dort, wohin deine Bauern zeigen', lesson: 'plans',
    rule: 'Bei einer Bauernkette (z. B. Weiß d4–e5 gegen Schwarz d5–e6) greift man auf dem Flügel an, auf den die Spitze der Kette zeigt.',
    why: 'Die Bauernkette gibt dir dort mehr Raum: Deine Figuren haben hinter den Bauern Platz zum Umgruppieren, die gegnerischen sind eingeengt. In der Französischen Verteidigung greift Weiß deshalb meist am Königsflügel an, Schwarz mit c5 am Damenflügel – beide gegen die Basis der Kette.',
    keys: ['bauernkette', 'kette', 'raum', 'flügel', 'angreifen wo', 'wo angreifen', 'zeigen'] },
  { id: 'majority', area: 'flanks', title: 'Bauernmehrheit am Damenflügel', lesson: 'majority',
    rule: 'Hast du auf einem Flügel mehr Bauern, schiebe sie vor – oft entsteht daraus ein Freibauer.',
    why: 'Eine Mehrheit am Damenflügel ist besonders wertvoll, weil die Könige meist kurz (am Königsflügel) rochiert haben: Der Freibauer entsteht weit weg vom gegnerischen König, der ihn im Endspiel nicht aufhalten kann.',
    keys: ['mehrheit', 'bauernmehrheit', 'damenflügel', 'queenside', 'freibauer'] },
  { id: 'minority-flank', area: 'flanks', title: 'Minoritätsangriff: weniger Bauern greifen mehr an', lesson: 'minority',
    rule: 'Mit zwei Bauern gegen drei (typisch b- und a-Bauer gegen a, b, c) vorrücken, um beim Gegner einen schwachen Bauern zu erzeugen.',
    why: 'Nach dem Tausch bleibt beim Gegner ein rückständiger oder isolierter Bauer (meist auf c6 bzw. c3), den deine Figuren dann belagern. Ein Klassiker aus dem Damengambit – genau so planen Großmeister am Damenflügel.',
    keys: ['minorität', 'minoritaet', 'minoritätsangriff', 'b4 b5', 'damengambit'] },
  { id: 'center-first', area: 'flanks', title: 'Flügelangriff nur bei sicherem Zentrum', lesson: 'pawn-storm',
    rule: 'Greife auf dem Flügel erst an, wenn das Zentrum geschlossen oder fest in deiner Hand ist.',
    why: 'Die beste Antwort auf einen Flügelangriff ist ein Gegenschlag im Zentrum: Die Mitte öffnet sich, und die Figuren des Angreifers stehen weit weg am Rand. Bei geschlossenem Zentrum dagegen dürfen beide Seiten auf „ihrem“ Flügel stürmen – dann zählt, wer schneller ist.',
    keys: ['zentrum', 'flügelangriff', 'bauernsturm', 'gegenschlag', 'geschlossen'] },
  { id: 'opposite-castling', area: 'flanks', title: 'Verschiedenseitige Rochade: Tempo zählt', lesson: 'pawn-storm',
    rule: 'Rochieren die Könige auf verschiedene Seiten, stürme mit den Bauern gegen den gegnerischen König – jedes Tempo zählt.',
    why: 'Die eigenen Bauern vor dem gegnerischen König vorzuschieben schwächt den eigenen König nicht (er steht ja auf der anderen Seite). Wer zuerst Linien öffnet, gewinnt meist. Verteidigungszüge sind hier oft zu langsam.',
    keys: ['verschiedenseitig', 'lange rochade', 'bauernsturm', 'rennen'] },
  // ---------- Denkweise ----------
  { id: 'candidates', area: 'thinking', title: 'Erst Kandidatenzüge, dann rechnen', lesson: 'calculation', train: ['#/kandidaten', 'Kandidatenzüge trainieren'],
    rule: 'Suche zuerst 2–3 sinnvolle Züge (Kandidaten) und rechne dann jeden der Reihe nach – statt beim ersten guten Einfall sofort zu ziehen.',
    why: 'Der erste Zug, der einem einfällt, ist oft nicht der beste. Wer bewusst Alternativen sucht (die Methode geht auf Alexander Kotov zurück), findet öfter den stärksten Zug und übersieht seltener eine Widerlegung. „Wenn du einen guten Zug siehst, suche einen besseren.“',
    keys: ['kandidat', 'kandidatenzüge', 'rechnen', 'denken', 'wie denken', 'denkweise', 'großmeister', 'grossmeister', 'carlsen', 'magnus'] },
  { id: 'small-edges', area: 'thinking', title: 'Kleine Vorteile sammeln', lesson: 'piece-activity',
    rule: 'Wenn kein Angriff da ist: kleine Vorteile anhäufen – die bessere Figur, ein schwacher Bauer beim Gegner, eine offene Linie, mehr Raum.',
    why: 'Schon Wilhelm Steinitz lehrte: Angreifen darf man erst mit Vorteil, bis dahin sammelt man kleine Pluspunkte. Magnus Carlsen ist berühmt dafür, aus scheinbar ausgeglichenen Stellungen mit winzigen Vorteilen über viele Züge Druck zu machen, bis der Gegner Fehler macht.',
    keys: ['vorteil', 'kleine vorteile', 'druck', 'ausgeglichen', 'carlsen', 'magnus', 'steinitz'] },
  { id: 'two-weaknesses', area: 'thinking', title: 'Das Prinzip der zwei Schwächen', lesson: 'weak-squares',
    rule: 'Eine Schwäche kann der Gegner verteidigen – greife eine zweite an einem anderen Ort an.',
    why: 'Die Verteidiger können nicht gleichzeitig an zwei Enden des Bretts stehen. Wer abwechselnd zwei Schwächen angreift (z. B. einen Bauern am Damenflügel und den König am Königsflügel), überlastet die gegnerischen Figuren.',
    keys: ['zwei schwächen', 'schwäche', 'schwaeche', 'überlast', 'verteidigen', 'umschalten'] },
  { id: 'no-hurry', area: 'thinking', title: 'Nicht hetzen', lesson: 'prophylaxis',
    rule: 'Steht der Gegner passiv und hat kein Gegenspiel: erst alle Figuren verbessern, dann zuschlagen.',
    why: 'Wer zu früh die Stellung öffnet, gibt dem Gegner Gegenspiel. Ein Verteidiger ohne Plan macht dagegen mit der Zeit oft von selbst Fehler. Starke Spieler verbessern deshalb in Ruhe ihre Stellung, bevor sie den entscheidenden Durchbruch spielen.',
    keys: ['hetzen', 'geduld', 'ruhe', 'langsam', 'zeit lassen', 'durchbruch'] },
  { id: 'prophylactic-thinking', area: 'thinking', title: 'Denk zuerst an den Gegner', lesson: 'prophylaxis',
    rule: 'Bei jedem Zug des Gegners: Was will er damit? Was wäre sein bester nächster Zug?',
    why: 'Aron Nimzowitsch machte die Prophylaxe berühmt, heute ist sie Standard bei allen Spitzenspielern: Wer die Pläne des Gegners kennt, kann sie früh verhindern – und spart sich später eine schwierige Verteidigung.',
    keys: ['gegner', 'prophylaxe', 'was will', 'nimzowitsch', 'plan des gegners'] },
  { id: 'simplify', area: 'thinking', title: 'Gewonnene Stellungen einfach gewinnen', lesson: 'exchanges',
    rule: 'Mit klarem Vorteil: Risiko vermeiden, Gegenspiel verhindern, tauschen – der einfachste Weg zum Sieg ist der beste.',
    why: 'José Raúl Capablanca war Meister darin: Statt spektakulärer Kombinationen wählte er den sicheren Weg ins gewonnene Endspiel. Viele Partien gehen verloren, weil man in gewonnener Stellung zu viel will.',
    keys: ['gewonnen', 'vorteil verwerten', 'einfach', 'risiko', 'capablanca', 'verwerten'] },
  { id: 'endgame-skill', area: 'thinking', title: 'Endspiele sind das Fundament', lesson: 'king-activity',
    rule: 'Lerne die Grundendspiele früh – sie entscheiden, welche Mittelspiel-Entscheidungen richtig sind.',
    why: 'Wer weiß, welches Endspiel gewonnen ist, weiß auch, wann er tauschen soll. Capablanca riet, mit Endspielen anzufangen; Carlsen gewinnt bis heute viele Partien erst im Endspiel, wo andere schon „Remis“ denken.',
    keys: ['endspiel lernen', 'fundament', 'grundlage', 'capablanca', 'carlsen', 'magnus', 'endspiele'] },
  { id: 'practical', area: 'thinking', title: 'Praktisch spielen: Zeit und Gegner', lesson: 'checklist',
    rule: 'Teile die Bedenkzeit ein, denke an den kritischen Momenten lange nach und spiele einfache Stellungen zügig.',
    why: 'Die beste Idee nützt nichts, wenn die Uhr abläuft. Kritische Momente erkennst du an Schlagzügen, Stellungsöffnungen und Entscheidungen, die sich nicht zurücknehmen lassen (Bauernzüge, Tausch). Dort lohnt sich die Zeit – sonst nicht.',
    keys: ['zeit', 'bedenkzeit', 'zeitnot', 'praktisch', 'kritisch', 'uhr'] },
  // ---------- Endspiel ----------
  { id: 'king-active', area: 'endgame', title: 'Der König wird zur Kampffigur', lesson: 'king-activity',
    rule: 'Im Endspiel den König zentralisieren und aktiv spielen.',
    why: 'Mit wenig Material droht kaum noch Matt – dafür ist der König eine starke Figur (etwa 4 Bauern wert), die Bauern deckt und gegnerische frisst.',
    keys: ['könig', 'aktiv', 'zentralisieren', 'endspiel'] },
  { id: 'passed-pawn', area: 'endgame', title: 'Freibauern müssen laufen', lesson: 'pawn-structure',
    rule: 'Schiebe Freibauern vor – und stelle Türme hinter sie (eigene und gegnerische).',
    why: 'Ein Freibauer bindet gegnerische Figuren, die ihn aufhalten müssen. Je weiter er kommt, desto mehr Kraft kostet er den Gegner. Der Turm hinter dem Bauern wird mit jedem Bauernzug stärker.',
    keys: ['freibauer', 'bauer', 'umwand', 'dame machen', 'turm hinter'] },
  { id: 'opposition', area: 'endgame', title: 'Opposition und Quadratregel', lesson: 'opposition',
    rule: 'In Bauernendspielen entscheiden Opposition (Könige gegenüber, der andere muss ziehen) und das Quadrat des Bauern.',
    why: 'Bauernendspiele sind exakt: Ein Tempo entscheidet zwischen Sieg und Remis. Wer die Opposition hat, zwingt den gegnerischen König zur Seite und kann den Bauern durchbringen.',
    keys: ['opposition', 'quadrat', 'bauernendspiel', 'tempo'] },
  { id: 'stalemate', area: 'endgame', title: 'Vorsicht Patt!', lesson: 'stalemate',
    rule: 'Mit großem Materialvorteil vor jedem Zug prüfen: Hat der Gegner danach noch einen legalen Zug?',
    why: 'Patt ist Remis – ein ganzer Punkt wird zu einem halben. Besonders mit der Dame gegen einen König am Rand passiert das schnell.',
    keys: ['patt', 'remis', 'legaler zug'] },
  { id: 'rook-endings', area: 'endgame', title: 'Turmendspiele: aktiver Turm', lesson: 'rook-endings',
    rule: 'Ein aktiver Turm ist im Turmendspiel oft einen Bauern wert – lieber einen Bauern geben als passiv verteidigen.',
    why: 'Turmendspiele sind die häufigsten Endspiele. Ein passiver Turm, der nur deckt, lässt den gegnerischen König und Turm frei schalten; ein aktiver Turm greift an und gibt Schachs.',
    keys: ['turmendspiel', 'turm', 'lucena', 'philidor', 'passiv'] },
];

const norm = (s) => String(s || '').toLowerCase().replace(/[„“"!?.,:;()]/g, ' ');

/**
 * Passende Prinzipien zu einer Frage (und dem Thema des Schritts bzw. der Lektion).
 * @param {string} question
 * @param {{ text?: string, lesson?: string }} [ctx]
 * @returns {Principle[]} höchstens zwei, bestes zuerst
 */
export function matchPrinciples(question, ctx = {}) {
  const q = norm(question); const t = norm(ctx.text);
  /** @type {[number, Principle][]} */
  const scored = PRINCIPLES.map((p) => {
    let s = 0;
    for (const k of p.keys) { if (q.includes(k)) s += 3; if (t.includes(k)) s += 1; }
    if (ctx.lesson && p.lesson === ctx.lesson) s += 2;
    if (q.includes(norm(p.title))) s += 5;
    return /** @type {[number, Principle]} */ ([s, p]);
  }).filter(([s]) => s > 0).sort((a, b) => b[0] - a[0]);
  return scored.slice(0, 2).map(([, p]) => p);
}

/** Alle Prinzipien eines Bereichs */
export const principlesOf = (area) => PRINCIPLES.filter((p) => p.area === area);

/**
 * Kompakter Text für den KI-Coach: worüber gerade gesprochen wird (Lektion/Theorie, Stellung)
 * @param {{ title: string, text?: string, fen?: string, extra?: string }} o
 */
export function theoryContext({ title, text, fen, extra }) {
  const L = [`Der Spieler lernt gerade die Lektion bzw. Theorie „${title}“ in der App und fragt dazu.`];
  if (text) L.push(`Inhalt dieses Schritts: ${String(text).replace(/<[^>]+>/g, '').replace(/\s+/g, ' ').trim()}`);
  if (fen) L.push(`Stellung am Brett (FEN): ${fen}`);
  if (extra) L.push(extra);
  const rel = matchPrinciples('', { text });
  if (rel.length) L.push(`Passende Grundprinzipien: ${rel.map((p) => `${p.title} – ${p.why}`).join(' | ')}`);
  return L.join('\n');
}
