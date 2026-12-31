"""Maia-Netze (Lc0-Format, über `lc0 leela2onnx --onnx-data-type=f16`) in ein schlankes Binärformat für js/maia.js.

Aufruf: python3 tools/maia-export.py <maia-XXXX.onnx> <ausgabe.bin> [policy.json]
Format: Float16 (little endian) ohne Kopf, Reihenfolge wie LAYERS unten; Wertungskopf entfällt (nur Zugvorhersage).
policy.json: die 1858 Züge (Lc0-Reihenfolge, Sicht der Seite am Zug) und ihre Stelle in der 80×8×8-Policy-Ausgabe.
"""
import json
import sys

import numpy as np
import onnx
from onnx import numpy_helper

src, dst = sys.argv[1], sys.argv[2]
g = onnx.load(src).graph
w = {i.name: numpy_helper.to_array(i) for i in g.initializer}
LAYERS = ['/inputconv/w/kernel', '/inputconv/w/bias']
for b in range(6):
    p = f'/block{b}/conv'
    LAYERS += [f'{p}1/w/kernel', f'{p}1/w/bias', f'{p}2/w/kernel', f'{p}2/w/bias',
               f'{p}2/se/matmul1/w', f'{p}2/se/add1/w', f'{p}2/se/matmul2/w', f'{p}2/se/add2/w']
LAYERS += ['/policy/conv1/w/kernel', '/policy/conv1/w/bias', '/policy/conv2/w/kernel', '/policy/conv2/w/bias']
assert not any(f'/block6/' in n for n in w), 'unerwartet: mehr als 6 Blöcke'
with open(dst, 'wb') as f:
    for n in LAYERS:
        f.write(w[n].astype('<f2').tobytes())
print(dst, sum(w[n].size for n in LAYERS), 'Gewichte')
if len(sys.argv) > 3:
    mapping = w['/const/mapping_table'].tolist()
    print('policy map', len(mapping))
    json.dump({'map': mapping}, open(sys.argv[3], 'w'))
