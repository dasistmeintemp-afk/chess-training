// Theorie zu den Eröffnungslinien (js/openings.js): Idee, warum die Eröffnung gut ist, Pläne für beide Seiten
// und worauf man achten muss. Wird im Eröffnungstrainer vor „Lernen“ und „Üben“ gezeigt.
/** @typedef {{ idea: string, why: string[], plans: { w: string[], b: string[] }, watch: string[] }} Theory */

/** @type {Record<string, Theory>} */
export const THEORY = {
  italian: {
    idea: 'Weiß entwickelt schnell nach den Eröffnungsprinzipien: Springer f3 greift e5 an, der Läufer auf c4 zielt auf den schwachen Punkt f7. Mit c3 und d3 baut Weiß ein ruhiges, festes Zentrum auf und bereitet später d3–d4 vor.',
    why: [
      'Jeder Zug entwickelt eine Figur oder sichert das Zentrum – ideal, um gesunde Eröffnungsgewohnheiten zu lernen.',
      'Der König ist nach wenigen Zügen rochiert und sicher, die Bauernstruktur hat keine Schwächen.',
      'Wenig auswendig zu lernen: Die Pläne sind wichtiger als genaue Zugfolgen – und trotzdem wird sie bis in die Weltspitze gespielt.',
    ],
    plans: {
      w: ['Te1, h3 (verhindert …Lg4) und das Springermanöver Sbd2–f1–g3 Richtung Königsflügel.', 'a4: gibt dem Läufer auf c4 Luft und verhindert, dass …b5 ihn vertreibt.', 'Zum richtigen Zeitpunkt d3–d4 – erst wenn e4 gedeckt ist.'],
      b: ['…a6 und …La7: Der Läufer bleibt auf der Diagonale gegen f2 und kann nicht mit d4 angegriffen werden.', '…Se7–g6 oder …Te8 und …Sf8–g6 wie Weiß.', 'Befreiung mit …d5, wenn Weiß zu langsam spielt.'],
    },
    watch: ['Die Fesselung Lg5 (bzw. …Lg4) ist zweischneidig: Nach …h6 und …g5 kann der Läufer abgeschnitten werden.', 'd3–d4 nicht zu früh: Nach dem Abtausch darf der Bauer e4 nicht hängen bleiben.', 'Gegen …Sa5 oder …d5 den Läufer c4 rechtzeitig nach b3 zurückziehen.'],
  },
  twoknights: {
    idea: 'Schwarz spielt nicht 3…Lc5, sondern greift sofort mit 3…Sf6 den Bauern e4 an. Auf 4.Sg5 (Angriff auf f7) antwortet Schwarz mit 4…d5 und nach 5.exd5 mit 5…Sa5: Schwarz gibt einen Bauern und bekommt dafür schnelle Entwicklung und Tempo.',
    why: [
      'Weiß zieht mit Sg5 und Lb5 dieselben Figuren mehrmals – Schwarz holt dabei Entwicklungsvorsprung heraus.',
      'Nach …bxc6 und …e4 jagt Schwarz die weißen Figuren und hat offene Linien für Türme und Läufer.',
      'Praktisch sehr unangenehm für Weiß: Der Mehrbauer ist schwer zu verwerten, während Schwarz aktiv spielt.',
    ],
    plans: {
      w: ['Den Mehrbauern behalten, sicher rochieren und die Entwicklung nachholen (d4, Sc3, f4).', 'Den Springer e5 im Zentrum stabilisieren (d4, f4).'],
      b: ['Mit Tempo entwickeln: …Ld6 oder …Lc5, …Dc7, schnell rochieren.', '…e4 vertreibt den Springer f3, danach Druck über die offene b- und d-Linie.', 'Initiative statt Material: Den Bauern muss man nicht sofort zurückgewinnen.'],
    },
    watch: ['Nach 5.exd5 ist 5…Sxd5?! riskant: 6.Sxf7! (Fried-Liver-Angriff) oder 6.d4 – der schwarze König gerät in Gefahr. Darum 5…Sa5!', 'Als Weiß: Nach Sg5 nicht gierig weiter angreifen, sondern die Entwicklung nachholen – sonst überrollt Schwarz dich.'],
  },
  ruy: {
    idea: 'Der Läufer auf b5 greift den Springer c6 an – den Verteidiger von e5. Daraus entsteht dauerhafter, indirekter Druck auf das schwarze Zentrum. Mit c3 und d4 baut Weiß ein großes Zentrum auf.',
    why: [
      'Eine der ältesten und gehaltvollsten Eröffnungen: Weiß behält lange einen kleinen, aber stabilen Vorteil.',
      'Die Pläne sind flexibel – Angriff am Königsflügel, am Damenflügel oder im Zentrum.',
      'Weltmeister von Capablanca bis Carlsen haben sie als Hauptwaffe gespielt.',
    ],
    plans: {
      w: ['c3 und d4: großes Zentrum.', 'Das typische Manöver Sbd2–f1–g3 und h3 (gegen …Lg4).', 'Der Läufer zieht sich nach c2 zurück und zielt auf den schwarzen König; a4 greift den Bauern b5 an.'],
      b: ['…Sa5 tauscht oder vertreibt den Läufer b3, danach …c5 und Raum am Damenflügel.', '…Lb7, …Te8 und …Lf8: Druck auf e4.', 'Das Zentrum e5 unbedingt halten.'],
    },
    watch: ['Nach 4.Lxc6 dxc6 gewinnt 5.Sxe5? nichts: 5…Dd4! holt den Bauern zurück.', 'Vorsicht vor der Arche-Noah-Falle: Bei einem frühen d4 kann Schwarz den Läufer b3 mit …c5–c4 einsperren.', 'Spanisch ist eine Geduldseröffnung: Vorteil langsam vergrößern statt überstürzt angreifen.'],
  },
  berlin: {
    idea: 'Schwarz greift e4 mit 3…Sf6 an und nimmt nach der Rochade den Bauern (4…Sxe4). Nach 5.d4 Sd6 6.Lxc6 dxc6 7.dxe5 Sf5 8.Dxd8+ Kxd8 entsteht das berühmte Berliner Endspiel: Die Damen sind vom Brett.',
    why: [
      'Extrem solide: Ohne Damen kann Weiß den König in der Mitte kaum angreifen.',
      'Schwarz hat das Läuferpaar – ein langfristiger Vorteil, der den Doppelbauern ausgleicht.',
      'Kramnik hat damit 2000 Kasparow den WM-Titel abgenommen – seitdem eine der sichersten Antworten auf Spanisch.',
    ],
    plans: {
      w: ['Mit der Bauernmehrheit am Königsflügel vorgehen (f4–f5), den Bauern e5 als Keil nutzen.', 'Die Türme auf die offene d-Linie bringen.'],
      b: ['König nach e8 oder c7, …h6 und …Ke8 – der König ist im Endspiel eine starke Figur.', 'Das Läuferpaar aktivieren (…Le7, …Ld7, …Le6) und die Stellung langsam öffnen.', 'Der Springer auf f5 blockiert den weißen Königsflügel.'],
    },
    watch: ['Keine Eröffnung für schnelle Siege: Schwarz muss geduldig verteidigen und abwarten.', 'Ohne Damen den König nicht verstecken, sondern aktivieren – aber Grundreihen- und Abzugsschachs im Blick behalten.'],
  },
  scotch: {
    idea: 'Weiß öffnet sofort mit 3.d4 das Zentrum. Nach 4.Sxd4 Sf6 5.Sxc6 bxc6 6.e5 bekommt Weiß Raum, der Springer d5 wird mit c4 vertrieben. Schwarz hat einen Doppelbauern, aber aktive Figuren.',
    why: [
      'Klare, offene Stellungen mit verständlichen Plänen – deutlich weniger Theorie als Spanisch.',
      'Der Bauer e5 nimmt Schwarz Felder weg (f6, d6), der schwarze Doppelbauer auf c7/c6 ist langfristig eine Schwäche.',
      'Kasparow hat die Schottische in WM-Kämpfen wiederbelebt.',
    ],
    plans: {
      w: ['c4 vertreibt den Springer, danach b3, Lb2 und g3, Lg2: die Läufer auf die langen Diagonalen.', 'Den Bauern e5 stützen (f4, Lb2) und Sd2–f3.'],
      b: ['…La6 fesselt den Bauern c4 an die Dame e2.', '…g6 und …Lg7 oder …f6 und …d6: den Bauern e5 angreifen.', 'Die halboffene b-Linie für den Turm nutzen.'],
    },
    watch: ['Die Dame auf e2 blockiert den Läufer f1 – der Läufer kommt über g3/g2 oder b3 ins Spiel.', 'Der Bauer e5 kann zur Schwäche werden, wenn Weiß ihn nicht stützt.'],
  },
  najdorf: {
    idea: 'Mit 1…c5 kämpft Schwarz um d4 – asymmetrisch statt mit 1…e5. Der Zug …a6 (Najdorf) ist flexibel: Er verhindert Sb5 und Lb5 und bereitet …e5 oder …b5 vor. In dieser Linie spielt Weiß den Englischen Angriff (Le3, f3, Dd2, lange Rochade).',
    why: [
      'Schwarz spielt auf Gewinn: Die Stellung ist unausgeglichen und voller Möglichkeiten für beide Seiten.',
      'Schwarz hat zwei Zentralbauern (d6, e5) gegen einen (e4) und die halboffene c-Linie.',
      'Die Lieblingseröffnung von Fischer und Kasparow.',
    ],
    plans: {
      w: ['Bauernsturm g4–g5 gegen den schwarzen König, Sd5 auf das Loch d5.', 'Den Punkt d5 kontrollieren (Sc3, Ld3/Lc4).'],
      b: ['Gegenangriff am Damenflügel: …b5–b4, Turm auf die c-Linie, Druck auf den weißen König.', '…Sbd7–b6 oder …Le6: das Feld d5 bewachen.', 'Befreiung mit …d5 – wenn sie möglich ist, ist sie meist gut.'],
    },
    watch: ['Nach …e5 hat Schwarz ein Loch auf d5: Dieses Feld muss immer bewacht sein.', 'Entgegengesetzte Rochaden sind ein Wettrennen – jedes verlorene Tempo kann die Partie kosten.'],
  },
  dragon: {
    idea: 'Schwarz stellt den Läufer nach g7 (Fianchetto). Er zielt über die lange Diagonale auf d4 und den Damenflügel – wenn sich die Stellung öffnet, ist er die stärkste Figur. In dieser Linie spielt Weiß den aggressiven Jugoslawischen Angriff mit langer Rochade.',
    why: [
      'Sehr dynamisch: Beide Seiten greifen den gegnerischen König an, Schwarz hat gute Gewinnchancen.',
      'Der Drachenläufer auf g7 und die halboffene c-Linie zielen genau auf den lang rochierten weißen König.',
      'Typisches Opfer …Txc3 zerstört die Bauern vor dem weißen König.',
    ],
    plans: {
      w: ['h4–h5 öffnet die h-Linie gegen den schwarzen König.', 'Lh6 tauscht den gefährlichen Drachenläufer ab.', 'Sd5 und Lb3: wichtige Felder besetzen.'],
      b: ['…Tc8, …Se5–c4 (tauscht den Läufer), …Da5 und …b5: Angriff auf den weißen König.', 'Das Qualitätsopfer …Txc3 öffnet die weiße Königsstellung.', '…h5 kann den weißen Angriff bremsen.'],
    },
    watch: ['Tauscht Weiß den Läufer g7 mit Lh6 und öffnet die h-Linie, wird der schwarze König schnell matt – deshalb mit Tempo gegenangreifen.', 'Passives Spiel ist im Drachen tödlich.'],
  },
  french: {
    idea: 'Schwarz spielt 1…e6 und dann …d5. Nach 3.e5 (Vorstoßvariante) ist das Zentrum geschlossen: Schwarz greift die weiße Bauernkette d4–e5 an ihrer Basis an – erst mit …c5 gegen d4, später mit …f6 gegen e5.',
    why: [
      'Klare, logische Pläne: Druck auf d4 mit …c5, …Sc6, …Db6 und …Sge7–f5.',
      'Die Struktur ist fest – Schwarz bekommt kaum frühe taktische Probleme.',
      'Die Dame auf b6 greift gleichzeitig d4 und b2 an.',
    ],
    plans: {
      w: ['Die Kette halten: c3, Sf3, Ld3, Rochade; mit a3 und b4 Raum am Damenflügel.', 'Am Königsflügel angreifen, weil e5 Schwarz dort Platz nimmt.'],
      b: ['…c5, …Sc6, …Db6, …Ld7, …Sge7–f5: alles gegen d4.', 'Später …f6: den Bauern e5 angreifen und die f-Linie öffnen.', 'Den „schlechten“ Läufer c8 über d7 nach b5 tauschen.'],
    },
    watch: ['Der Läufer c8 steht hinter den eigenen Bauern (e6) – plane, wie er ins Spiel kommt.', 'Nach a3 droht b4 mit Raumgewinn; …c4 schließt dann den Damenflügel.'],
  },
  carokann: {
    idea: 'Schwarz bereitet mit 1…c6 den Zug …d5 vor. Anders als im Französischen bleibt der Läufer c8 frei: Er kommt mit …Lf5 heraus, bevor …e6 gespielt wird. In der klassischen Variante jagt Weiß ihn mit Sg3, h4 und h5.',
    why: [
      'Sehr solide: Die schwarze Struktur hat keine Schwächen, die Endspiele sind oft angenehm.',
      'Alle Figuren haben gute Felder – auch der Läufer c8, das Sorgenkind vieler Eröffnungen.',
      'Von Weltmeistern wie Karpow und Capablanca gespielt.',
    ],
    plans: {
      w: ['h4–h5 gewinnt Raum am Königsflügel, dann Ld2, De2 und lange Rochade.', 'Sf3–e5 und Druck auf f7.'],
      b: ['…Sd7, …Sgf6, …e6, …Ld6 oder …Le7, …Dc7 und Rochade.', 'Mit …c5 das weiße Zentrum angreifen.', 'Nach dem Läufertausch auf d3 ins sichere Endspiel steuern.'],
    },
    watch: ['Gegen h4 und h5 braucht der Läufer das Feld h7: Darum …h6, sonst wird er eingesperrt.', 'Bleibt der König in der Mitte, achte auf Springeropfer auf e6 oder f7.'],
  },
  scandi: {
    idea: 'Schwarz greift sofort mit 1…d5 den Bauern e4 an und schlägt mit der Dame zurück. Nach 3.Sc3 geht die Dame nach a5: Dort fesselt sie den Springer c3 und steht außer Reichweite der weißen Figuren.',
    why: [
      'Einfach und direkt: Schwarz bestimmt schon im ersten Zug die Struktur und vermeidet viel Theorie.',
      'Mit …c6 und …Lf5 entsteht eine solide Caro-Kann-ähnliche Stellung, der Läufer c8 ist aktiv.',
      'Weiß hat kein großes Zentrum mehr – nur den Bauern d4.',
    ],
    plans: {
      w: ['Mit Tempo entwickeln: Die schwarze Dame mit Ld2, Sd5 oder b4 angreifen.', 'Rochade und Zentrum d4–d5 vorbereiten.'],
      b: ['…Sf6, …c6 (Rückzugsfeld c7 für die Dame), …Lf5, …e6, …Sbd7, rochieren.', 'Den Läufer f8 nach b4 oder e7 entwickeln.'],
    },
    watch: ['Die Dame wird mit Tempo gejagt – halte ihr immer ein Rückzugsfeld frei (c7, d8).', 'Nicht zu viele Damenzüge: Weiß hat sonst einen großen Entwicklungsvorsprung.'],
  },
  qgd: {
    idea: 'Mit 2.c4 greift Weiß den Bauern d5 an – ein „Gambit“ nur dem Namen nach, denn den Bauern holt Weiß fast immer zurück. Schwarz lehnt mit 2…e6 ab und hält d5. Der Läufer g5 fesselt den Springer f6, der d5 deckt.',
    why: [
      'Klassisches Positionsspiel: Weiß hat mehr Raum und leichteres Spiel.',
      'Die Pläne sind gut zu lernen, z. B. die Carlsbad-Struktur nach cxd5 exd5 mit dem Minoritätsangriff b4–b5.',
      'Seit über 100 Jahren eine Hauptlinie auf Weltmeisterschaftsniveau.',
    ],
    plans: {
      w: ['Tc1, Ld3 und Rochade, dann cxd5 und der Minoritätsangriff b4–b5 gegen den Bauern c6.', 'Alternativ Zentrum mit e3–e4.'],
      b: ['Tartakower-System: …h6, …b6 und …Lb7 – der Läufer kommt über b7 ins Spiel.', 'Befreiung mit …c5 (auch hängende Bauern c5/d5 sind dann möglich) oder …dxc4 und …c5.'],
    },
    watch: ['Elefantenfalle: Hat Schwarz …Sbd7 (statt …Le7) gespielt, ist cxd5 exd5 Sxd5? ein Fehler – …Sxd5! Lxd8 Lb4+ Dd2 Lxd2+ Kxd2 Kxd8 gewinnt eine Figur.', 'Der Läufer c8 ist Schwarzes Problemfigur – darum …b6 und …Lb7.'],
  },
  qga: {
    idea: 'Schwarz nimmt den Bauern c4 an und gibt das Zentrum vorübergehend auf. Weiß holt den Bauern mit Lxc4 zurück und hat dann ein schönes Zentrum und freies Spiel. Schwarz greift es mit …c5 an.',
    why: [
      'Weiß entwickelt bequem und mit Tempo – der Läufer schlägt auf c4 und steht dort aktiv.',
      'Oft entsteht ein isolierter Damenbauer für Weiß: Er gibt Raum und Angriffschancen.',
      'Schwarz kann den Bauern nicht halten (…b5?! wird mit a4 bestraft), Weiß gewinnt ihn also sicher zurück.',
    ],
    plans: {
      w: ['De2, Td1 und dxc5 oder e4: das Zentrum nutzen.', 'Mit isoliertem d-Bauern: Sc3, Ld3, Angriff am Königsflügel und der Durchbruch d4–d5.', 'a4 verhindert …b5, wenn Schwarz Raum am Damenflügel will.'],
      b: ['…c5 und …Sc6: das weiße Zentrum angreifen, …a6 und …b5 Raum gewinnen.', 'Gegen den isolierten Bauern Figuren tauschen und das Feld d5 blockieren.'],
    },
    watch: ['Nach …a6 droht …b5 mit Tempo auf den Läufer – rechtzeitig a4 spielen oder den Läufer zurückziehen.', 'Den Bauern nie mit b3 „festhalten“ wollen: Schnelle Entwicklung ist wichtiger.'],
  },
  slav: {
    idea: 'Schwarz deckt d5 mit 2…c6 statt …e6 – so bleibt der Läufer c8 frei. In dieser Linie nimmt Schwarz auf c4, und nach a4 kommt …Lf5 heraus, bevor …e6 die Diagonale schließt.',
    why: [
      'Sehr solide: Schwarz hält das Zentrum und entwickelt alle Figuren aktiv.',
      'Das typische Problem der Damengambit-Verteidigungen – der Läufer c8 – ist gelöst.',
      'Klare Pläne: …e6, …Lb4, …Sbd7, Rochade.',
    ],
    plans: {
      w: ['Mit e3 und Lxc4 den Bauern zurückgewinnen, dann e4 im Zentrum.', 'Sh4 jagt den Läufer f5.', 'a4 verhindert …b5.'],
      b: ['…e6, …Lb4 (fesselt Sc3), …Sbd7 und Rochade.', 'Befreiung mit …c5 oder …e5.', 'Gegen Sh4 den Läufer nach g6 oder g4 stellen.'],
    },
    watch: ['Ist der Läufer c8 auf f5, fehlt er bei b7: Gegen Db3 rechtzeitig …Db6 oder …Dc7 spielen.', 'Den Bauern c4 nicht um jeden Preis halten (…b5?), sonst bekommt Weiß mit a4 und b3 Spiel.'],
  },
  london: {
    idea: 'Ein Systemaufbau: Weiß spielt fast immer dieselben Züge – d4, Lf4, e3, c3, Sd2, Sgf3, Ld3 und Rochade –, egal was Schwarz macht. Die Pyramide c3–d4–e3 ist sehr stabil.',
    why: [
      'Sehr wenig Theorie: Man lernt einen Aufbau und typische Pläne statt Zugfolgen.',
      'Solide und sicher – ideal, um ohne Risiko in ein spielbares Mittelspiel zu kommen.',
      'Der Läufer f4 steht vor der Bauernkette und ist aktiv, nicht eingesperrt.',
    ],
    plans: {
      w: ['Se5 und f4: Angriff am Königsflügel (Stonewall-Aufbau).', 'Dc2, Lxh7-Ideen und h3 als Luftloch.', 'Später e3–e4 als Zentrumsdurchbruch; Lg3 erhält den Läufer gegen …Ld6.'],
      b: ['…c5 und …Db6: Druck auf d4 und b2.', '…Ld6 tauscht den aktiven weißen Läufer.', '…Sh5 jagt den Läufer f4.'],
    },
    watch: ['Gegen …Db6 hängt der Bauer b2 – mit Db3 oder Dc1 decken.', 'Gegen …Sh5 braucht der Läufer f4 ein Rückzugsfeld: Darum oft h3 oder Lg3.'],
  },
  kid: {
    idea: 'Schwarz überlässt Weiß zunächst das große Zentrum (c4, d4, e4) und greift es später mit …e5 an. Der Läufer auf g7 wirkt über die lange Diagonale. Nach d5 ist das Zentrum geschlossen – und jede Seite greift auf ihrem Flügel an.',
    why: [
      'Sehr kämpferisch: Die Stellungen sind unausgeglichen, Schwarz spielt auf Gewinn.',
      'Nach d5 greift Schwarz mit …f5–f4, …g5–g4 direkt den weißen König an.',
      'Fischer und Kasparow haben damit unzählige Partien gewonnen.',
    ],
    plans: {
      w: ['Angriff am Damenflügel: c5, b4, Sd2–c4 und Durchbruch nach c7.', 'Den Königsflügel mit g3, Kh1 und Tg1 rechtzeitig sichern.'],
      b: ['…Se8 oder …Sd7, dann …f5, …f4, …g5, …g4: Bauernsturm gegen den weißen König.', 'Die Springer nach g6 und f6, die Dame nach h4.', 'Das Feld e5 als Stützpunkt nutzen.'],
    },
    watch: ['Ein Wettrennen: Wer zuerst durchbricht, gewinnt meist – jedes Tempo zählt.', 'Nicht zu langsam spielen: Bricht Weiß am Damenflügel durch, bevor dein Angriff ankommt, wird es schwer.'],
  },
  nimzo: {
    idea: 'Der Läufer b4 fesselt den Springer c3, der das Feld e4 kontrolliert. So verhindert Schwarz e2–e4. Oft gibt Schwarz das Läuferpaar ab (…Lxc3), um Weiß Doppelbauern zu geben oder schneller zu entwickeln – mit Dc2 vermeidet Weiß den Doppelbauern.',
    why: [
      'Eine der besten Verteidigungen gegen 1.d4: flexibel, solide und trotzdem aktiv.',
      'Schwarz kämpft mit Figuren statt Bauern um das Zentrum (e4).',
      'Klare Ideen: …b6 und …Lb7 kontrollieren e4, die Springer stehen gut.',
    ],
    plans: {
      w: ['Das Läuferpaar nutzen: die Stellung öffnen (f3 und e4, später c5 oder d5).', 'Lg5 fesselt den Springer f6.'],
      b: ['…b6, …Lb7 und …Se4: das Feld e4 beherrschen.', '…d6 und …e5 oder …c5: das weiße Zentrum angreifen.', 'Nach dem Tausch auf c3 die Stellung geschlossen halten – dort sind Springer besser als Läufer.'],
    },
    watch: ['Nach …Lxc3 hat Weiß das Läuferpaar: Öffnet sich die Stellung, wird es stark.', 'Gegen Lg5 rechtzeitig …h6: Die Fesselung kann sonst lästig werden.'],
  },
  english: {
    idea: 'Mit 1.c4 kontrolliert Weiß das Feld d5 von der Seite. Nach …e5 entsteht ein „umgekehrter Sizilianer“ – Weiß hat ein Tempo mehr. Der Läufer auf g2 wirkt über die lange Diagonale auf d5 und b7.',
    why: [
      'Flexibel und positionell: Weiß umgeht viel Theorie der Hauptlinien mit 1.e4 und 1.d4.',
      'Der Läufer g2 übt dauerhaft Druck auf das Zentrum und den Damenflügel aus.',
      'Gute Wahl für Spieler, die Pläne lieber verstehen als Varianten auswendig lernen.',
    ],
    plans: {
      w: ['Tb1, a3, b4–b5: Vorstoß am Damenflügel.', 'd3 und Druck auf der c-Linie; Springer und Läufer gegen das schwarze Zentrum.', 'Den Springer d5 mit Sxd5 oder Db3 angreifen.'],
      b: ['Mit …e5 und …d5 das Zentrum besetzen.', 'Am Königsflügel angreifen: …f5–f4, …Le6 und …Dd7.'],
    },
    watch: ['Schwarz bekommt oft das Zentrum – Weiß greift es mit Figuren und Flügelbauern an, statt es selbst zu besetzen.', 'Der Bauer b2 und die lange Diagonale: Nach Lg2 nicht vergessen, den Damenflügel zu entwickeln.'],
  },
  kingsgambit: {
    idea: 'Weiß opfert mit 2.f4 einen Bauern, um den Bauern e5 vom Zentrum abzulenken und die f-Linie zu öffnen. In der Kieseritzky-Variante greift Weiß mit h4 die schwarze Bauernkette an, der Springer springt nach e5 und zielt auf f7 und g4.',
    why: [
      'Eine romantische Angriffseröffnung: Schwarz muss sehr genau spielen, sonst bricht die Stellung zusammen.',
      'Weiß bekommt ein großes Zentrum (d4) und offene Linien gegen f7.',
      'Lehrreich: Man lernt, wie Entwicklung und Initiative Material aufwiegen.',
    ],
    plans: {
      w: ['d4, Lxf4, Lc4 und Sc3: alles gegen f7, schnell entwickeln.', 'Den Bauern f4 und oft auch g4 zurückgewinnen.', 'Die f-Linie für den Turm öffnen.'],
      b: ['Den Mehrbauern mit …g5 schützen, aber die Entwicklung nicht vergessen.', 'Mit …d6 oder …d5 den Springer e5 vertreiben und das Zentrum öffnen.', 'Den weißen König über die Diagonale e1–h4 angreifen.'],
    },
    watch: ['Der weiße König ist geschwächt: Achte auf …Dh4+ über die offene Diagonale e1–h4.', 'Verpufft der Angriff, fehlt Weiß einfach ein Bauer – also mit Tempo spielen, nicht nach Material jagen.'],
  },
};

export const theoryFor = (id) => THEORY[id] || null;
