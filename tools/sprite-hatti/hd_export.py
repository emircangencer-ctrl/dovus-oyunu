"""HD pehlivan: Mixamo hareketlerinden seçilmiş kareleri render eder, renk seçenekleriyle atlas + JSON yazar.

Çalıştır: .venv313/bin/python pipeline/hd_export.py
Çıktı: spike/hd/pehlivan_<renk>_<n>.webp, spike/hd/pehlivan.json
"""

import json
import os
import sys

sys.path.insert(0, os.path.dirname(__file__))
import hd_rig  # noqa: E402
from PIL import Image  # noqa: E402

OUT = os.environ.get('OUT', 'cikti/hd')
TMP = '/tmp/hdx'
YAW = 70
VARIANTS = {'siyah': None, 'kizil': (0.75, 0.12, 0.10), 'lacivert': (0.12, 0.22, 0.62)}

# (kareler, tikler, döngü, etkin çizim indeksi)
PLAN = {
    'bekle': (list(range(1, 89, 3)), [6] * 30, True, None),
    'yuru_ileri': (list(range(1, 28, 2)), [3] * 14, True, None),
    'yuru_geri': (list(range(1, 24, 2)), [3] * 12, True, None),
    'hafif_yumruk': ([5, 9, 12, 15, 18, 23, 30, 38, 45], [2, 2, 1, 3, 2, 2, 3, 3, 2], False, 3),
    'agir_tekme': ([16, 22, 26, 30, 34, 37, 40, 43, 46, 52, 60], [2, 2, 2, 2, 2, 2, 4, 3, 3, 4, 4], False, 6),
    'ozel': (
        [16, 22, 28, 34, 40, 46, 50, 54, 58, 62, 66, 70, 76, 82, 88, 94, 100],
        [2, 2, 2, 2, 2, 2, 2, 2, 2, 2, 4, 12, 6, 3, 3, 3, 3],
        False,
        10,
    ),
    'darbe': ([3, 5, 7, 9, 11, 15, 19, 23, 27, 31, 35], [1, 1, 2, 2, 3, 2, 2, 2, 2, 2, 2], False, None),
}

SHEET = 4096


def main():
    os.makedirs(OUT, exist_ok=True)
    os.makedirs(TMP, exist_ok=True)
    st = hd_rig.setup(yaw=YAW)
    anchor = (hd_rig.W // 2, hd_rig.H - hd_rig.FOOT)
    frames = []  # (dosyalar{renk: yol}, kutu)
    meta = {'anchor': list(anchor), 'anims': {}, 'frames': [], 'colors': list(VARIANTS)}
    for name, (fr, ticks, loop, active) in PLAN.items():
        hd_rig.use_action(st, name)
        seq = []
        for f, t in zip(fr, ticks):
            base = f'{TMP}/{name}_{f}_siyah.png'
            var = [(f'{TMP}/{name}_{f}_{c}.png', tint) for c, tint in VARIANTS.items() if tint]
            hd_rig.render(st, f, base, variants=var)
            files = {'siyah': base, **{c: f'{TMP}/{name}_{f}_{c}.png' for c, tint in VARIANTS.items() if tint}}
            im = Image.open(base)
            box = im.getbbox()
            frames.append((files, box))
            seq.append({'f': len(frames) - 1, 't': t, 'hx': round(hd_rig.hips_px(st, f), 1)})
        meta['anims'][name] = {'loop': loop, 'active': active, 'seq': seq}
        print(name, len(seq), flush=True)

    # paketle: satır satır, 4096 genişlik, gerekirse yeni sayfa
    pages = []
    place = []
    x = y = rowh = 0
    page = 0
    for files, (x0, y0, x1, y1) in frames:
        w, h = x1 - x0, y1 - y0
        if x + w > SHEET:
            x, y, rowh = 0, y + rowh + 2, 0
        if y + h > SHEET:
            page += 1
            x = y = rowh = 0
        place.append((page, x, y))
        x += w + 2
        rowh = max(rowh, h)
    npages = page + 1
    heights = [0] * npages
    for (pg, px, py), (_, (x0, y0, x1, y1)) in zip(place, frames):
        heights[pg] = max(heights[pg], py + (y1 - y0))
    for color in VARIANTS:
        sheets = [Image.new('RGBA', (SHEET, heights[i]), (0, 0, 0, 0)) for i in range(npages)]
        for (pg, px, py), (files, box) in zip(place, frames):
            sheets[pg].paste(Image.open(files[color]).crop(box), (px, py))
        for i, sh in enumerate(sheets):
            sh.save(f'{OUT}/pehlivan_{color}_{i}.webp', 'WEBP', quality=90, method=6)
    for (pg, px, py), (files, (x0, y0, x1, y1)) in zip(place, frames):
        meta['frames'].append({'p': pg, 'x': px, 'y': py, 'w': x1 - x0, 'h': y1 - y0, 'ox': x0 - anchor[0], 'oy': y0 - anchor[1]})
    meta['pages'] = npages
    json.dump(meta, open(f'{OUT}/pehlivan.json', 'w'))
    print('sayfa', npages, 'kare', len(frames))


main()
