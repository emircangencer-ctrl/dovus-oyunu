"""Seyirciler: Canva'nın ürettiği 6 köylü → tek tek kesilir, sahne paletiyle piksel art'a çevrilir."""
import json
import sys

import cv2
import numpy as np
from PIL import Image

sys.argv = ['stage2.py', '3', 'sahne_g3']
import stage2  # noqa: E402

TARGET = [150, 146, 156, 118, 144, 158]   # sahnedeki boyları (px): yaşlı adam, kadın, genç, çocuk, nine, efe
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
    th = TARGET[idx] if idx < len(TARGET) else 150
    tw = round(w * th / h)
    p = p.resize((tw, th), Image.LANCZOS)
    px = stage2.pixelize(p, pal)
    name = f'seyirci_{idx}.png'
    px.save(f'sahne_g3/{name}', optimize=True)
    out.append({'img': name, 'w': tw, 'h': th})
    print(name, tw, th)
json.dump(out, open('sahne_g3/seyirci.json', 'w'))
