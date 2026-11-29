"""Seyirciler: Canva'nın ürettiği 6 köylü → tek tek kesilir, sahne paletiyle piksel art'a çevrilir."""
import json
import sys

import cv2
import numpy as np
from PIL import Image

sys.argv = ['stage2.py', '3', 'sahne_g3']
import stage2  # noqa: E402

# sahnedeki boyları (px) — korkuluk duvarının arkasında dururlar, belden yukarısı görünür.
# Dövüşçü 480 px; seyirciler biraz geride olduğu için ~%70 ölçek.
TARGET = [340, 330, 352, 250, 322, 356]   # yaşlı adam, kadın, genç, çocuk, nine, efe
ALT = 0.93                                # her kişinin ikinci (biraz kısa) sürümü, kalabalık çeşitli görünsün
im = Image.open('src/seyirci.png').convert('RGBA')
a = np.asarray(im)
solid = (a[..., 3] > 235).astype(np.uint8)
solid = cv2.morphologyEx(solid, cv2.MORPH_OPEN, np.ones((3, 3), np.uint8))
n, lab, st, cen = cv2.connectedComponentsWithStats(solid, 8)
people = sorted([k for k in range(1, n) if st[k, cv2.CC_STAT_AREA] > 5000], key=lambda k: st[k, 0])
print('kişi', len(people))
pal = stage2.palette()
out = []
for idx, k in enumerate(people):
    x, y, w, h = st[k, :4]
    m = (lab == k)
    crop = a[y:y + h, x:x + w].copy()
    crop[..., 3] = np.where(m[y:y + h, x:x + w], 255, 0)
    p = Image.fromarray(crop, 'RGBA')
    for v, f in enumerate((1.0, ALT)):
        th = round((TARGET[idx] if idx < len(TARGET) else 330) * f)
        tw = round(w * th / h)
        q = p.resize((tw, th), Image.LANCZOS)
        px = stage2.pixelize(q, pal)
        name = f'seyirci_{idx}{"ab"[v]}.png'
        px.save(f'sahne_g3/{name}', optimize=True)
        out.append({'img': name, 'w': tw, 'h': th, 'who': idx})
        print(name, tw, th)

# yerleşim: duvarın arkasında, ayak çizgisi 838 (duvar üstü ~672); çocuklar öne, yetişkin arkasına
BY = {o['img']: o for o in out}
PLACE = [('seyirci_0a.png', 70, False), ('seyirci_1b.png', 185, False), ('seyirci_3a.png', 300, False),
         ('seyirci_5b.png', 395, False), ('seyirci_4a.png', 820, False), ('seyirci_2b.png', 1545, True),
         ('seyirci_1a.png', 1880, True), ('seyirci_2a.png', 1990, True), ('seyirci_3b.png', 2110, True),
         ('seyirci_5a.png', 2200, True), ('seyirci_0b.png', 2300, True)]
meta = json.load(open('sahne_g3/sahne.json'))
meta['crowd'] = [{'img': n, 'x': x, 'y': 838, 'flip': f, 'w': BY[n]['w'], 'h': BY[n]['h'], 'ph': round(k * 1.37, 2)}
                 for k, (n, x, f) in enumerate(PLACE)]
json.dump(meta, open('sahne_g3/sahne.json', 'w'), indent=1)
