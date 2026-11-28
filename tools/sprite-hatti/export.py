"""Tüm animasyonları render eder; palet indeksli atlas + kare verisi (JSON) + önizleme GIF'leri yazar.

Çalıştır: .venv313/bin/python pipeline/export.py
"""

import json
import os
import sys

sys.path.insert(0, os.path.dirname(__file__))
import anims  # noqa: E402
import numpy as np  # noqa: E402
import render  # noqa: E402
import rigctl  # noqa: E402
import toon  # noqa: E402
from PIL import Image  # noqa: E402

OUT = '/home/claude/kanit/spike/assets'
TAG = os.environ.get('BOY', 'xiii')
PREV = '/home/claude/kanit/pipeline/out/preview/' + os.environ.get('BOY', 'xiii')
ANCHOR = (render.CANVAS[0] // 2, render.CANVAS[1] - render.FOOT_Y)

# Renk seçenekleri: malzeme sırası toon.ORDER; her biri 5 ton (vurgu, açık, orta, gölge, çizgi)
PALETTES = {
    'siyah_kispet': dict(toon.PAL),
    'kizil_kispet': {
        **toon.PAL,
        toon.SKIN: ['#ffe8c8', '#f4c08e', '#d8955f', '#a2643e', '#5a2c1c'],
        toon.LEATHER: ['#e08a6a', '#8e2f24', '#6a1f1a', '#451311', '#1c0606'],
        toon.HAIR: ['#8a6a52', '#4a3226', '#33221a', '#201510', '#0c0705'],
    },
    'zeytin_kispet': {
        **toon.PAL,
        toon.SKIN: ['#f2cc9c', '#d49a62', '#ad713e', '#7a4826', '#3e1f10'],
        toon.LEATHER: ['#b8c08a', '#5a6236', '#434a26', '#2c3118', '#0e1007'],
        toon.HAIR: ['#a0a0a8', '#5a5a64', '#40404a', '#2a2a32', '#101014'],
    },
}


def palette_list(pal):
    out = ['#00000000']
    for m in toon.ORDER:
        out.extend(pal[m])
    return out


def main():
    os.makedirs(OUT, exist_ok=True)
    os.makedirs(PREV, exist_ok=True)
    scn, rig = render.setup()
    rigctl.setup(rig)
    frames = []  # (indeks dizisi, kırpma kutusu)
    cache = {}
    meta = {'anchor': list(ANCHOR), 'ppm': render.PPM, 'walk': {'ileri': 4.9 * render.PPM / 121, 'geri': 3.9 * render.PPM / 121}, 'anims': {}}
    for name, fn in anims.ANIMS.items():
        seq = []
        for pose, ticks in fn():
            key = repr(sorted((k, repr(v)) for k, v in rigctl.full(pose).items()))
            if key not in cache:
                rigctl.apply(rig, pose)
                render.render_frame(scn, f'/tmp/exp_{os.getpid()}', 'f')
                idx = toon.LAST_INDEX[0].copy()
                ys, xs = np.nonzero(idx)
                box = (int(xs.min()), int(ys.min()), int(xs.max()) + 1, int(ys.max()) + 1)
                cache[key] = len(frames)
                frames.append((idx, box))
            seq.append({'f': cache[key], 't': ticks})
        meta['anims'][name] = {'loop': name in ('bekle', 'yuru_ileri', 'yuru_geri'), 'seq': seq}
        print(name, len(seq), 'çizim')

    # atlas: satır satır paketle
    W = 2048
    x = y = rowh = 0
    place = []
    for idx, (x0, y0, x1, y1) in frames:
        w, h = x1 - x0, y1 - y0
        if x + w > W:
            x, y, rowh = 0, y + rowh + 1, 0
        place.append((x, y))
        x += w + 1
        rowh = max(rowh, h)
    H = y + rowh
    atlas = np.zeros((H, W), dtype=np.uint8)
    meta['frames'] = []
    for (idx, (x0, y0, x1, y1)), (px, py) in zip(frames, place):
        atlas[py : py + (y1 - y0), px : px + (x1 - x0)] = idx[y0:y1, x0:x1]
        meta['frames'].append({'x': px, 'y': py, 'w': x1 - x0, 'h': y1 - y0, 'ox': x0 - ANCHOR[0], 'oy': y0 - ANCHOR[1]})
    rgba = np.zeros((H, W, 4), dtype=np.uint8)
    rgba[..., 0] = atlas
    rgba[..., 3] = np.where(atlas > 0, 255, 0)
    Image.fromarray(rgba, 'RGBA').save(f'{OUT}/pehlivan_{TAG}_idx.png', optimize=True)
    meta['palettes'] = {k: palette_list(v) for k, v in PALETTES.items()}
    json.dump(meta, open(f'{OUT}/pehlivan_{TAG}.json', 'w'), ensure_ascii=False)
    print('atlas', W, H, 'kare', len(frames))

    # önizleme GIF'leri (varsayılan palet, 2x)
    pal = np.array([[int(c[i : i + 2], 16) for i in (1, 3, 5)] for c in palette_list(PALETTES['siyah_kispet'])], dtype=np.uint8)
    for name, a in meta['anims'].items():
        ims, durs = [], []
        for st in a['seq']:
            idx, box = frames[st['f']]
            rgb = pal[idx]
            img = np.where(idx[..., None] > 0, rgb, np.array([118, 138, 168], dtype=np.uint8))
            im = Image.fromarray(img.astype(np.uint8), 'RGB').resize((idx.shape[1] * 2, idx.shape[0] * 2), Image.NEAREST)
            ims.append(im)
            durs.append(round(st['t'] * 1000 / 60))
        ims[0].save(f'{PREV}/{name}.gif', save_all=True, append_images=ims[1:], duration=durs, loop=0)


main()
