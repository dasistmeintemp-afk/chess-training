# Maia-3 (5M)

Aus [Maia-3](https://github.com/CSSLab/maia3) (Monroe, Eilender, Chalmers, Tang, Anderson: „Chessformer: A Unified Architecture
for Chess Modeling“, ICLR 2026) – **AGPL-3.0**. Checkpoint: [UofTCSSLab/Maia3-5M](https://huggingface.co/UofTCSSLab/Maia3-5M).

Ein Netz für alle Spielstärken: Die Wertung des Spielers am Zug und des Gegners gehen als Zahl ein.

Umwandlung (nur der Zugkopf, Float16, 9,7 MB):

```bash
python3 tools/maia3-export.py maia3-5m.pt engine/maia3/maia3-5m.bin
```

Ausgewertet wird in `js/maia3.js` (reines JavaScript, ohne Bibliothek). Geprüft gegen das PyTorch-Original: gleicher
wahrscheinlichster Zug in 480 von 480 Stellungen, Wahrscheinlichkeiten auf 0,1 Prozentpunkte genau.
