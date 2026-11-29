"""Videodan ana dövüşçüyü kare kare keser (2. sürüm, kare başına yerel fon tahmini).

python3 extract2.py <ad> [hayalet_x]
  hayalet_x verilirse (ör. 760) bu sütunun sağı için zaman medyanı plakası kullanılır:
  yapay zekanın eklediği sabit yarı saydam figür fon sayılır, ana karakterin oraya uzanan eli/ayağı kalır.
Çıktı: out/<ad>/f####.png (kırpılmış RGBA, yeşil taşma temizlenmiş) + meta.json
"""
import json
import os
import sys

import cv2
import numpy as np

from key import frames, greenness, local_bg, smooth

W, H = 1344, 768


def median_plate(path, step=3):
    stack = [rgb for i, rgb in frames(path) if i % step == 0]
    return np.median(np.stack(stack), axis=0).astype(np.float32) / 255.0


def floor_y(path):
    acc = None
    n = 0
    for i, rgb in frames(path):
        if i % 20:
            continue
        f = rgb.astype(np.float32) / 255.0
        lum = local_bg(f).mean(axis=(1, 2))
        acc = lum if acc is None else acc + lum
        n += 1
    lum = acc / n
    d = np.diff(lum[H // 2:])
    return H // 2 + int(np.argmax(d)) - 4


def main(name, ghost_x=None):
    path = f'src/{name}.mp4'
    out = f'out/{name}'
    os.makedirs(out, exist_ok=True)
    fy = floor_y(path)
    mp = median_plate(path) if ghost_x else None
    if ghost_x:
        wgt = np.clip((np.arange(W) - (ghost_x - 40)) / 80.0, 0, 1).astype(np.float32)[None, :, None]
    meta = []
    prev_cx = None
    for i, rgb in frames(path):
        f = rgb.astype(np.float32) / 255.0
        plate = local_bg(f)
        gr = greenness(f)
        fg_green = 1.0 - smooth(0.05, 0.18, gr)
        if ghost_x:
            plate = plate * (1 - wgt) + mp * wgt
            fg_green = fg_green * (1 - wgt[..., 0])
        diff = np.sqrt(((f - plate) ** 2).sum(axis=2))
        fg_diff = smooth(0.09, 0.20, diff)
        s_f = f / (f.sum(axis=2, keepdims=True) + 1e-3)
        s_p = plate / (plate.sum(axis=2, keepdims=True) + 1e-3)
        chroma = np.sqrt(((s_f - s_p) ** 2).sum(axis=2)) * 3.0
        fg_diff[fy:] = smooth(0.10, 0.22, chroma[fy:]) * (1.0 - smooth(0.02, 0.12, gr[fy:]))
        a = np.maximum(fg_green, fg_diff)
        # ön geçiş: ayak tabanı satırı → en alt bantta (bilek altı) yalnızca ten rengi ön plandır,
        # zemindeki gölge (yeşil/turkuaz koyuluk) atılır
        m0 = (a > 0.5).astype(np.uint8)
        n0, lab0, st0, _ = cv2.connectedComponentsWithStats(m0, 8)
        if n0 > 1:
            k0 = 1 + int(np.argmax(st0[1:, cv2.CC_STAT_AREA]))
            y0p, hp = st0[k0, 1], st0[k0, 3]
            ys0 = np.nonzero((lab0 == k0).any(axis=1))[0]
            # gölge en alt satırları uzatabilir: ten pikselinin en alt satırı ayak tabanıdır
            skin = smooth(0.0, 0.05, f[..., 0] - f[..., 1]) * smooth(0.12, 0.22, f[..., 0])
            skin_rows = np.nonzero((skin * (lab0 == k0)).sum(axis=1) > 3)[0]
            sole = int(skin_rows.max()) if len(skin_rows) else int(ys0.max())
            band0 = max(0, sole - int(hp * 0.10))
            a[band0:] = a[band0:] * skin[band0:]
            a[sole + 3:] = 0
        m = (a > 0.5).astype(np.uint8)
        m = cv2.morphologyEx(m, cv2.MORPH_OPEN, np.ones((3, 3), np.uint8))
        n, lab, st, cen = cv2.connectedComponentsWithStats(m, 8)
        if n <= 1:
            meta.append(None)
            continue
        big = [k for k in range(1, n) if st[k, cv2.CC_STAT_AREA] > 3000] or \
              [1 + int(np.argmax(st[1:, cv2.CC_STAT_AREA]))]
        if prev_cx is None:
            k = max(big, key=lambda k: st[k, cv2.CC_STAT_AREA])
        else:
            k = min(big, key=lambda k: abs(cen[k][0] - prev_cx) - st[k, cv2.CC_STAT_AREA] / 4000.0)
        comp = (lab == k).astype(np.uint8)
        # gövdeye çok yakın küçük kopuk parçaları (parmak ucu, saç) geri ekle
        near = cv2.dilate(comp, np.ones((15, 15), np.uint8))
        for j in range(1, n):
            if j != k and st[j, cv2.CC_STAT_AREA] > 30 and (near[lab == j] > 0).mean() > 0.5:
                comp[lab == j] = 1
        # turkuaz/yeşil kalıntı (hayalet teması, yansıma lekesi): ten/siyah olmayan yeşilimsi pikseller
        r_, g_, b_ = f[..., 0], f[..., 1], f[..., 2]
        teal = ((g_ - r_) > 0.07) & ((b_ - r_) > 0.05) & (np.abs(g_ - b_) < 0.07) & ((g_ + b_) > 0.15)
        comp[cv2.morphologyEx(teal.astype(np.uint8), cv2.MORPH_OPEN, np.ones((3, 3), np.uint8)) > 0] = 0
        # parlak siyah pantolondaki fon yansımalarının açtığı kenar çentiklerini kapat
        comp = cv2.morphologyEx(comp, cv2.MORPH_CLOSE, cv2.getStructuringElement(cv2.MORPH_ELLIPSE, (13, 13)))
        nn, ll, ss, _ = cv2.connectedComponentsWithStats(comp, 8)
        if nn > 2:
            comp = (ll == 1 + int(np.argmax(ss[1:, cv2.CC_STAT_AREA]))).astype(np.uint8)
        cnts, _ = cv2.findContours(comp, cv2.RETR_EXTERNAL, cv2.CHAIN_APPROX_NONE)
        solid = np.zeros_like(comp)
        cv2.drawContours(solid, cnts, -1, 1, -1)
        a = a * cv2.dilate(solid, np.ones((3, 3), np.uint8))
        a = np.maximum(a, cv2.erode(solid, np.ones((3, 3), np.uint8)).astype(np.float32))
        a8 = cv2.GaussianBlur((np.clip(a, 0, 1) * 255).astype(np.uint8), (3, 3), 0)
        ys, xs = np.nonzero(a8 > 24)
        if len(xs) < 500:
            meta.append(None)
            continue
        x0, x1, y0, y1 = xs.min(), xs.max() + 1, ys.min(), ys.max() + 1
        r, g, b = f[..., 0], f[..., 1], f[..., 2]
        # yeşil taşma: kenarda daha sert, içeride hafif
        edge = 1.0 - cv2.erode(solid, np.ones((7, 7), np.uint8)).astype(np.float32)
        lim = np.maximum(r, b) + 0.015 * (1 - edge)
        g2 = np.minimum(g, lim)
        rgba = np.dstack([r, g2, b, a8.astype(np.float32) / 255.0])
        crop = (np.clip(rgba[y0:y1, x0:x1], 0, 1) * 255).astype(np.uint8)
        cv2.imwrite(f'{out}/f{i:04d}.png', cv2.cvtColor(crop, cv2.COLOR_RGBA2BGRA))
        hh = y1 - y0
        band = a8[y0 + int(hh * 0.45):y0 + int(hh * 0.6), :].astype(np.float64)
        hip = float((band.sum(axis=0) * np.arange(W)).sum() / max(band.sum(), 1))
        # ayak tabanı: en alt %4'lük satırlardaki alfa ağırlık merkezi
        foot = a8[y1 - max(4, hh // 25):y1, :].astype(np.float64)
        footx = float((foot.sum(axis=0) * np.arange(W)).sum() / max(foot.sum(), 1))
        prev_cx = cen[k][0]
        meta.append({'i': i, 'box': [int(x0), int(y0), int(x1), int(y1)], 'hip': round(hip, 1),
                     'foot': round(footx, 1),
                     'touch': bool(x0 <= 1 or y0 <= 1 or x1 >= W - 1 or y1 >= H - 1)})
        if i % 90 == 0:
            print(name, i, meta[-1], flush=True)
    json.dump({'floor_y': fy, 'frames': meta}, open(f'{out}/meta.json', 'w'))


if __name__ == '__main__':
    main(sys.argv[1], int(sys.argv[2]) if len(sys.argv) > 2 else None)
