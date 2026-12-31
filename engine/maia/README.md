# Maia-Netze

Aus [maia-chess](https://github.com/CSSLab/maia-chess) (McIlroy-Young, Sen, Kleinberg, Anderson: „Aligning Superhuman AI with Human
Behavior: Chess as a Model System“, KDD 2020) – **GPL-3.0**. Je eine Datei für die Lichess-Wertungsklassen 1100 bis 1900.

Umwandlung (nur der Zugkopf, Float16):

```bash
lc0 leela2onnx --input=maia-1500.pb.gz --output=maia-1500.onnx --onnx-opset=13 --onnx-data-type=f16
python3 tools/maia-export.py maia-1500.onnx engine/maia/maia-1500.bin engine/maia/policy-map.json
```

`policy.json` enthält die 1858 Lc0-Züge (`moves`, aus `src/neural/encoder.cc`) und ihre Stelle in der Policy-Ausgabe (`map`).
Ausgewertet wird in `js/maia.js` (reines JavaScript, geprüft gegen Lc0: gleicher wahrscheinlichster Zug in 1499 von 1500 Stellungen).
