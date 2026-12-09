// Fallen-Kurs: bekannte Eröffnungsfallen zum Selberstellen und zum Erkennen.
// moves: SAN (englische Figurenbuchstaben), side: die Seite, die die Falle stellt,
// bait: Index (0-basiert) des Fehlers, mit dem die andere Seite in die Falle tappt.
// notes: Erklärungen zu einzelnen Halbzügen (Index -> Text).
// Geprüft mit tools/check-traps.mjs (Legalität, Bewertung vor/nach dem Fehler).

export const TRAPS = [
  {
    id: 'schaefer', name: 'Schäfermatt', opening: 'Italienisch / Läuferspiel', side: 'w', level: 1,
    moves: 'e4 e5 Bc4 Nc6 Qh5 Nf6 Qxf7#', bait: 5,
    idea: 'Dame und Läufer zielen gemeinsam auf f7 – das Feld, das nur der König deckt.',
    avoid: 'Nach 3.Dh5 deckt 3...g6 oder 3...De7 den Bauern e5 und das Feld f7. Danach steht die weiße Dame früh im Spiel und wird mit Tempo vertrieben (...Sf6).',
    notes: {
      4: 'Die Dame greift gleichzeitig f7 und e5 an.',
      5: 'Ein natürlicher Entwicklungszug – aber er greift nur die Dame an und übersieht die Drohung auf f7.',
      6: 'Matt: Der Läufer c4 deckt die Dame, der König kann nicht schlagen.',
    },
  },
  {
    id: 'caro-smothered', name: 'Ersticktes Matt im Caro-Kann', opening: 'Caro-Kann', side: 'w', level: 1,
    moves: 'e4 c6 d4 d5 Nc3 dxe4 Nxe4 Nd7 Qe2 Ngf6 Nd6#', bait: 9,
    idea: 'Die Dame auf e2 fesselt den e-Bauern gegen den König. Sd6 gibt dann Matt, weil der König von den eigenen Figuren eingesperrt ist.',
    avoid: '5...Sdf6 (statt Sgf6) oder erst ...e6 schließt die e-Linie – der Bauer e7 ist dann nicht mehr gefesselt.',
    notes: {
      8: 'Ein ungewöhnlicher Zug: Die Dame stellt sich vor dem König auf die e-Linie.',
      9: 'Sieht normal aus, aber jetzt ist d6 nur noch vom gefesselten Bauern e7 gedeckt.',
      10: 'Ersticktes Matt! Der Bauer e7 darf wegen der Fesselung nicht schlagen, und der König ist eingemauert.',
    },
  },
  {
    id: 'petrov', name: 'Damenverlust im Russischen', opening: 'Russisch (Petrow)', side: 'w', level: 1,
    moves: 'e4 e5 Nf3 Nf6 Nxe5 Nxe4 Qe2 Nf6 Nc6+', bait: 7,
    idea: 'Auf der e-Linie stehen beide Damen hintereinander mit den Königen. Ein Springerzug mit Abzugsschach greift dann die schwarze Dame an.',
    avoid: 'Richtig ist 3...d6 (erst den Springer vertreiben, dann auf e4 schlagen). Nach 4.De2 rettet 4...De7 den Springer – der Zug ...Sf6 lässt dagegen das Abzugsschach zu.',
    notes: {
      5: 'Zu früh: Schwarz schlägt zurück, ohne erst den Springer e5 zu vertreiben.',
      6: 'Die Dame greift den Springer e4 an und steht auf der e-Linie gegenüber dem König.',
      7: 'Der Springer zieht weg – und öffnet die e-Linie zum eigenen König.',
      8: 'Abzugsschach! Gleichzeitig greift der Springer die Dame auf d8 an. Schwarz verliert die Dame.',
    },
  },
  {
    id: 'legal', name: 'Seekadettenmatt (Legal-Matt)', opening: 'Philidor-Verteidigung', side: 'w', level: 2,
    moves: 'e4 e5 Nf3 d6 Bc4 Bg4 Nc3 g6 Nxe5 Bxd1 Bxf7+ Ke7 Nd5#', bait: 9,
    idea: 'Die Fesselung des Springers ist nur eine Scheinfesselung: Weiß gibt die Dame, weil die Leichtfiguren den König mattsetzen.',
    avoid: 'Nicht die Dame schlagen! Nach 5.Sxe5 hält 5...dxe5 6.Dxg4 den Schaden klein. Besser schon vorher 4...Sf6 statt 4...g6.',
    notes: {
      8: 'Weiß ignoriert die Fesselung und schlägt auf e5. Die Dame d1 hängt.',
      9: 'Gierig: Schwarz nimmt die Dame – und läuft ins Matt.',
      10: 'Schach – der König muss nach e7, weil f7 vom Springer e5 bewacht wird.',
      12: 'Matt mit drei Leichtfiguren: Sd5, Se5 und Lc4 beherrschen alle Fluchtfelder.',
    },
  },
  {
    id: 'blackburne', name: 'Blackburne-Shilling-Falle', opening: 'Italienisch', side: 'b', level: 2,
    moves: 'e4 e5 Nf3 Nc6 Bc4 Nd4 Nxe5 Qg5 Nxf7 Qxg2 Rf1 Qxe4+ Be2 Nf3#', bait: 8,
    idea: 'Der Springer d4 sieht wie ein Fehler aus (e5 hängt). Wer gierig schlägt, gerät unter einen Angriff auf g2 und e2.',
    avoid: 'Schon 4.Sxe5 ist ungenau – mit 4.Sxd4 exd4 5.0-0 oder 4.c3 steht Weiß gut. Nach 4...Dg5 hält 5.0-0 Dxe5 6.c3 die Stellung zusammen; 5.Sxf7?? verliert sofort.',
    notes: {
      5: 'Ein provokanter Zug: Schwarz lässt den Bauern e5 hängen.',
      6: 'Gierig, aber noch nicht verloren.',
      7: 'Doppelangriff auf g2 und den Springer e5.',
      8: 'Der eigentliche Fehler: Weiß gabelt Dame und Turm – übersieht aber g2.',
      13: 'Ersticktes Matt mit dem Springer: Der König ist von seinen eigenen Figuren umgeben.',
    },
  },
  {
    id: 'stafford', name: 'Stafford-Gambit-Falle', opening: 'Russisch (Stafford-Gambit)', side: 'b', level: 2,
    moves: 'e4 e5 Nf3 Nf6 Nxe5 Nc6 Nxc6 dxc6 d3 Bc5 Bg5 Nxe4 Bxd8 Bxf2+ Ke2 Bg4#', bait: 10,
    idea: 'Schwarz opfert einen Bauern für schnelle Entwicklung. Der Läufer c5 zielt auf f2 – fesselt Weiß einen Springer, entsteht ein Matt.',
    avoid: 'Statt 6.Lg5 ist 6.Le2 solide. Weiß sollte die Figur f2 im Auge behalten und nicht die Dame „gewinnen“ wollen.',
    notes: {
      10: 'Die Fesselung auf f6 sieht stark aus – doch sie gibt Schwarz e4 frei.',
      11: 'Ein Damenopfer: Der Springer öffnet die Diagonale.',
      13: 'Schach – der König muss auf e2.',
      15: 'Matt: Läufer g4 und Springer e4 bewachen alle Fluchtfelder.',
    },
  },
  {
    id: 'englund', name: 'Englund-Gambit-Falle', opening: 'Englund-Gambit', side: 'b', level: 2,
    moves: 'd4 e5 dxe5 Nc6 Nf3 Qe7 Bf4 Qb4+ Bd2 Qxb2 Bc3 Bb4 Qd2 Bxc3 Qxc3 Qc1#', bait: 10,
    idea: 'Die schwarze Dame wirkt nach dem Bauernraub auf b2 eingesperrt. In Wahrheit hat sie die erste Reihe im Visier.',
    avoid: 'Statt 6.Lc3 schützt 6.Sc3 die Figuren – Weiß steht dann klar besser. Wichtig: die Grundreihe nicht von der Dame abschneiden.',
    notes: {
      7: 'Schach und Doppelangriff auf b2.',
      10: 'Weiß will die Dame angreifen – sperrt dabei aber die eigene Dame von c1 ab.',
      11: 'Fesselung: Der Läufer c3 ist gegen den König gefesselt.',
      15: 'Matt auf der Grundreihe: Der König steht noch auf e1 und hat keine Flucht.',
    },
  },
  {
    id: 'elephant', name: 'Elefantenfalle', opening: 'Damengambit', side: 'b', level: 3,
    moves: 'd4 d5 c4 e6 Nc3 Nf6 Bg5 Nbd7 cxd5 exd5 Nxd5 Nxd5 Bxd8 Bb4+ Qd2 Bxd2+ Kxd2 Kxd8', bait: 10,
    idea: 'Der Springer f6 scheint gefesselt – doch Schwarz darf trotzdem ziehen, weil danach ein Läuferschach die Dame zurückgewinnt.',
    avoid: 'Weiß sollte nicht 6.Sxd5 spielen, sondern ruhig entwickeln (6.e3). Merke: Eine Fesselung gegen die Dame ist keine absolute Fesselung.',
    notes: {
      10: 'Weiß „gewinnt“ einen Bauern, weil der Springer f6 gefesselt aussieht.',
      11: 'Schwarz ignoriert die Fesselung und gibt die Dame.',
      13: 'Zwischenschach! Damit kommt Schwarz zum Damenrückgewinn.',
      17: 'Ergebnis: Schwarz hat eine Leichtfigur mehr.',
    },
  },
  {
    id: 'noah', name: 'Arche-Noah-Falle', opening: 'Spanisch', side: 'b', level: 3,
    moves: 'e4 e5 Nf3 Nc6 Bb5 a6 Ba4 d6 d4 b5 Bb3 Nxd4 Nxd4 exd4 Qxd4 c5 Qd5 Be6 Qc6+ Bd7 Qd5 c4', bait: 14,
    idea: 'Der spanische Läufer auf b3 wird von den schwarzen Damenflügelbauern eingesperrt und gefangen.',
    avoid: 'Statt 8.Dxd4 spielt Weiß 8.c3 – dann hat der Läufer das Rückzugsfeld c2. Merke: Ein Läufer auf b3 ohne Rückzugsfeld (c2 frei halten!) ist gefährdet.',
    notes: {
      14: 'Die Dame schlägt zurück – aber jetzt kommt ...c5 mit Tempo.',
      15: 'Angriff auf die Dame, gleichzeitig wird c4 vorbereitet.',
      21: 'Der Läufer b3 ist gefangen: Alle Felder sind gedeckt oder blockiert.',
    },
  },
  {
    id: 'siberian', name: 'Sibirische Falle', opening: 'Sizilianisch (Morra-Gambit)', side: 'b', level: 3,
    moves: 'e4 c5 d4 cxd4 c3 dxc3 Nxc3 Nc6 Nf3 e6 Bc4 Qc7 O-O Nf6 Qe2 Ng4 h3 Nd4 Nxd4 Qh2#', bait: 16,
    idea: 'Dame c7 und Springer g4 zielen auf h2. Wenn der Springer f3 verschwindet, ist h2 nicht mehr gedeckt.',
    avoid: 'Statt 9.h3 bringt Weiß mit 9.Td1 den Turm ins Spiel und lässt den Springer g4 in Ruhe; h2 bleibt vom Springer f3 gedeckt. Vor jedem Zug prüfen: Was will der Gegner?',
    notes: {
      15: 'Der Springer zielt zusammen mit der Dame auf h2.',
      16: 'Weiß will den Springer vertreiben – übersieht aber die Idee ...Sd4.',
      17: 'Die Dame e2 wird angegriffen; nimmt Weiß den Springer, fällt h2.',
      19: 'Matt auf h2.',
    },
  },
  {
    id: 'fishing-pole', name: 'Angelruten-Falle', opening: 'Spanisch (Berliner Verteidigung)', side: 'b', level: 3,
    moves: 'e4 e5 Nf3 Nc6 Bb5 Nf6 O-O Ng4 h3 h5 hxg4 hxg4 Ne1 Qh4 f3 g3', bait: 10,
    idea: 'Der Springer g4 ist der Köder. Schlägt Weiß ihn, öffnet sich die h-Linie für Turm und Dame.',
    avoid: 'Weiß sollte den Springer nicht nehmen, sondern ruhig weiterspielen (Stockfish empfiehlt 6.La4). Eine geöffnete h-Linie vor dem eigenen König ist gefährlich.',
    notes: {
      9: 'Schwarz lässt den Springer stehen – die „Angelrute“.',
      10: 'Weiß beißt an.',
      11: 'Die h-Linie ist offen: Turm h8 und Dame zielen auf h2.',
      15: 'Droht ...Dh2+ und ...Dh1 matt. Weiß kann sich kaum noch verteidigen.',
    },
  },
  {
    id: 'lasker', name: 'Lasker-Falle', opening: 'Albins Gegengambit', side: 'b', level: 4,
    moves: 'd4 d5 c4 e5 dxe5 d4 e3 Bb4+ Bd2 dxe3 Bxb4 exf2+ Ke2 fxg1=N+', bait: 10,
    idea: 'Der Bauer d4 wird zur Waffe: Er schlägt sich bis zur ersten Reihe durch und wandelt in einen Springer mit Schach um.',
    avoid: 'Nach 4...Lb4+ ist 5.Ld2 noch gut, aber 6.fxe3 statt 6.Lxb4 ist Pflicht. Grundsätzlich: 4.Sf3 statt 4.e3.',
    notes: {
      8: 'Weiß blockt das Schach.',
      10: 'Weiß schlägt den Läufer – und übersieht den Bauern.',
      11: 'Schach! Der Bauer greift dabei auch g1 an.',
      13: 'Unterverwandlung in einen Springer mit Schach. Nach Txg1 folgt ...Lg4+ mit Damengewinn.',
    },
  },
];

export const getTrap = (id) => TRAPS.find((t) => t.id === id);
export const trapMoves = (t) => t.moves.split(' ');

const KEY = 'sct.traps';
export const trapProgress = () => { try { return JSON.parse(localStorage.getItem(KEY)) || {}; } catch { return {}; } };
export function saveTrapResult(id, mode, ok) {
  const p = trapProgress();
  const e = p[id] || {};
  e[mode] = Math.max(e[mode] || 0, ok ? 1 : 0);
  e.last = Date.now();
  p[id] = e;
  localStorage.setItem(KEY, JSON.stringify(p));
}
/** Eine Falle gilt als gelernt, wenn man sie stellen und erkennen kann. */
export const trapDone = (id, p = trapProgress()) => !!(p[id]?.set && p[id]?.avoid);
