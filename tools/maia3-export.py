"""Maia-3 (CSSLab, AGPL-3.0; Checkpoint von Hugging Face „UofTCSSLab/Maia3-5M“) für js/maia3.js umwandeln.

Aufruf: python3 tools/maia3-export.py maia3-5m.pt engine/maia3/maia3-5m.bin
Format: Float16 (little endian) ohne Kopf in der Reihenfolge von names() unten. Wert- und Bedenkzeit-Kopf
entfallen (nur die Zugvorhersage wird gebraucht). Das GAB-Gewicht ist in allen Schichten dasselbe und steht nur einmal drin.
"""
import sys

import torch

src, dst = sys.argv[1], sys.argv[2]
sd = torch.load(src, map_location='cpu', weights_only=True)
sd = sd.get('model_state_dict', sd)
sd = {k.replace('smolgen', 'gab'): v.float() for k, v in sd.items()}
LAYERS = 8
for i in range(LAYERS):
    assert torch.equal(sd[f'transformer.layers.{i}.self_attn.gab_weight'], sd['gab_shared_weight']), 'GAB-Gewicht nicht geteilt'


def names():
    yield 'gab_shared_weight'                      # (4096, 64)
    yield 'elo_embedding_low.weight'               # (1, 128)
    yield 'elo_embedding_high.weight'              # (1, 128)
    yield 'token_projection.weight'                # (256, 352)
    yield 'token_projection.bias'
    for i in range(LAYERS):
        p = f'transformer.layers.{i}.'
        yield from (p + n for n in [
            'self_attn.mha.in_proj_weight',        # (768, 256) q,k,v
            'self_attn.mha.out_proj.weight',       # (256, 256)
            'self_attn.sm2.weight', 'self_attn.sm2.bias',      # (64, 256)
            'self_attn.ln1.weight', 'self_attn.ln1.bias',
            'self_attn.sm3.weight', 'self_attn.sm3.bias',      # (512, 64)
            'self_attn.ln2.weight', 'self_attn.ln2.bias',
            'linear1.weight', 'linear1.bias',      # (512, 256)
            'linear2.weight', 'linear2.bias',      # (256, 512)
            'norm1.weight', 'norm2.weight',        # RMSNorm
        ])
    yield from ['transformer.norm.weight', 'transformer.norm.bias',
                'proj_sq_from.weight', 'proj_sq_to.weight', 'promo_bias_proj.weight']


total = 0
with open(dst, 'wb') as f:
    for n in names():
        t = sd[n].contiguous().numpy().astype('<f2')
        f.write(t.tobytes())
        total += t.size
print(dst, total, 'Gewichte', f'{2 * total / 1048576:.1f} MB')
