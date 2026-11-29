"""Kesilmiş video karelerinden oyun sprite sayfaları (HD, çizgi + hafif cel görünüm).

Çıktı (OUT): pehlivan.json + pehlivan_<sayfa>.webp + pehlivan_maske_<sayfa>.webp (kıspet maskesi, renk değişimi için)
Ölçek: her video için ayakta duruş boyu TARGET_H piksele normalize edilir.
"""
import json
import math
import os

import cv2
import numpy as np
from PIL import Image

OUT = 'sprite'
TARGET_H = 480          # ayakta boy (1080p'de ~%44, Emir'in seçtiği "3")
PAGE = 4096
PAD = 6
os.makedirs(OUT, exist_ok=True)

META = {v: json.load(open(f'out/{v}/meta.json')) for v in ('v1', 'v2b', 'v3b', 'v4')}


def rng(a, b, s=1):
    return list(range(a, b + 1, s))


MOVES = {
    # ad: (video, kareler, hız, döngü, vuruş karesi(video no), bekletme{video no: tik}, kök hareket)
    'hafif_yumruk': ('v2b', [10, 12, 14, 16, 18, 20, 36, 39, 42, 45, 48], 2.4, False, 18, {20: 4}, False),
    'agir_yumruk': ('v2b', rng(125, 128) + rng(131, 139) + [161, 164, 167, 170], 1.9, False, 131, {135: 5}, False),
    'agir_tekme': ('v2b', rng(220, 242, 2) + [256, 259, 262] + rng(265, 292, 3), 2.3, False, 238, {262: 3}, False),
    'ozel': ('v3b', rng(10, 31, 3) + [44, 50, 54, 58] + rng(60, 70, 1) + [76, 84] + rng(120, 144, 3), 2.0, False, 64,
             {84: 4}, False),
    # ileri atılma (→→): videodaki koşu adımları ~3 kat hızda
    'atil': ('v4', rng(283, 360), 1.0, False, None, {}, True),
    'darbe': ('v3b', rng(179, 193, 2) + rng(197, 233, 4), 1.8, False, None, {}, False),
    # hafif darbe: başın geri gidip dönmesi (ileri-geri oynatma, kareler paylaşılır)
    'darbe_hafif': ('v3b', [179, 181, 183, 185, 187, 189, 187, 185, 183, 181, 179], 1.3, False, None, {189: 3}, False),
    'darbe_govde': ('v3b', rng(255, 281, 3) + rng(289, 341, 5), 1.8, False, None, {}, False),
}
# KOF benzeri süreler (60 tik = 1 sn): (hazırlık tiki, vuruş karesinde bekleme, toplam tik)
TIMING = {
    'hafif_yumruk': (4, 3, 16),
    'agir_yumruk': (7, 4, 28),
    'agir_tekme': (9, 4, 34),
    'ozel': (14, 6, 46),
    'darbe_hafif': (0, 0, 16),
    'darbe': (0, 0, 24),
    'darbe_govde': (0, 0, 30),
    'atil': (0, 0, 28),
}


def _spread(frames, total):
    """Kareleri video aralıklarıyla orantılı tiklere dağıt; 1 tikten kısa kalanları atla (hata yayılımı)."""
    if not frames or total <= 0:
        return [], []
    gaps = [max(1, min(abs(frames[k + 1] - f) if k + 1 < len(frames) else 2, 4)) for k, f in enumerate(frames)]
    scale = total / sum(gaps)
    keep, ticks, acc = [], [], 0.0
    for k, (f, gp) in enumerate(zip(frames, gaps)):
        acc += gp * scale
        if acc >= 0.999 or k == len(frames) - 1:
            t = max(1, int(round(acc)))
            acc -= t
            keep.append(f)
            ticks.append(t)
    # toplamı tam tuttur
    diff = total - sum(ticks)
    if ticks:
        ticks[-1] = max(1, ticks[-1] + diff)
    return keep, ticks


def retime(idx, active, startup, hold, total):
    if active is None:
        return _spread(idx, total)
    a = idx.index(active)
    s_idx, s_t = _spread(idx[:a], startup)
    r_idx, r_t = _spread(idx[a + 1:], total - startup - hold)
    return s_idx + [active] + r_idx, s_t + [hold] + r_t


LOOPS = {
    # ad: (video, aralık, periyot aralığı, kök hareket)
    'bekle': ('v1', (4, 112), (28, 64), False),
    # hızlı yürüyüş videosu (v4): gerçek hızın 2 katı, ayak kaymadan
    'yuru_ileri': ('v4', (34, 108), (18, 50), True),
    'yuru_geri': ('v4', (130, 232), (18, 50), True),
}


def frame(v, i):
    m = META[v]['frames'][i]
    im = np.asarray(Image.open(f'out/{v}/f{i:04d}.png').convert('RGBA'))
    return m, im


def stand_height(v):
    fr = [f for f in META[v]['frames'][:12] if f]
    return float(np.median([f['box'][3] - f['box'][1] for f in fr]))


def sole_y(v):
    fr = [f for f in META[v]['frames'] if f]
    return float(np.median([f['box'][3] for f in fr]))


def pose_vec(v, i, ref_x):
    """Döngü noktası aramak için kalçaya hizalı küçük alfa maskesi."""
    m, im = frame(v, i)
    a = np.zeros((768, 1344), np.float32)
    x0, y0, x1, y1 = m['box']
    a[y0:y1, x0:x1] = im[..., 3] / 255.0
    sh = int(round(ref_x - m['hip']))
    a = np.roll(a, sh, axis=1)
    return cv2.resize(a, (168, 96), interpolation=cv2.INTER_AREA)


def find_loop(v, span, per):
    a, b = span
    ok = [i for i in range(a, b + 1) if META[v]['frames'][i]]
    ref = 600.0
    vec = {i: pose_vec(v, i, ref) for i in ok}
    best = None
    for i in ok:
        for j in ok:
            p = j - i
            if per[0] <= p <= per[1]:
                d = float(np.abs(vec[i] - vec[j]).mean())
                # uzun döngüleri biraz ödüllendir (daha doğal), hareket çok az olanları değil
                score = d - p * 0.00004
                if best is None or score < best[0]:
                    best = (score, i, j, d)
    return best


def clean(im, scale):
    """Ölçekle, taban gölgesi çizgisini ve turkuaz kalıntıyı temizle, cel + çizgi uygula."""
    im = np.pad(im, ((PAD, PAD), (PAD, PAD), (0, 0)))   # dış çizgi kırpılmasın
    h, w = im.shape[:2]
    a = im.astype(np.float32) / 255.0
    # turkuaz/yeşil kalıntı
    r, g, b = a[..., 0], a[..., 1], a[..., 2]
    teal = ((g - r) > 0.05) & ((b - r) > 0.03) & (np.abs(g - b) < 0.09)
    a[..., 3] = np.where(teal, 0, a[..., 3])
    # taban bandında ince yatay çizgileri (gölge izi) sil: dikey açma
    band = int(h * 0.94)
    al = a[..., 3]
    m = (al[band:] > 0.3).astype(np.uint8)
    opened = cv2.morphologyEx(m, cv2.MORPH_OPEN, np.ones((7, 1), np.uint8))
    al[band:] = al[band:] * opened
    a[..., 3] = al
    # zemin gölgesi izi: alt %25'te ten olmayan, ince (dikeyde 9 px'ten kalın olmayan) yatay yapılar
    hsv0 = cv2.cvtColor(np.clip(a[..., :3], 0, 1), cv2.COLOR_RGB2HSV)
    b2 = int(h * 0.75)
    sk = (hsv0[b2:, :, 1] > 0.42) & (hsv0[b2:, :, 2] > 0.25) & ((hsv0[b2:, :, 0] < 45) | (hsv0[b2:, :, 0] > 340))
    ns = ((a[b2:, :, 3] > 0.3) & ~sk).astype(np.uint8)
    thick = cv2.morphologyEx(ns, cv2.MORPH_OPEN, np.ones((9, 1), np.uint8))
    thin = (ns > 0) & (thick == 0)
    a[b2:, :, 3] = np.where(thin, 0, a[b2:, :, 3])
    # küçük adacıkları at
    mm = (a[..., 3] > 0.3).astype(np.uint8)
    n, lab, st, _ = cv2.connectedComponentsWithStats(mm, 8)
    if n > 2:
        keep = np.zeros_like(mm)
        big = 1 + int(np.argmax(st[1:, cv2.CC_STAT_AREA]))
        for k in range(1, n):
            if k == big or st[k, cv2.CC_STAT_AREA] > 400:
                keep[lab == k] = 1
        a[..., 3] *= cv2.dilate(keep, np.ones((3, 3), np.uint8))
    # premultiplied ölçekleme
    pm = a.copy()
    pm[..., :3] *= pm[..., 3:4]
    nw, nh = max(1, round(w * scale)), max(1, round(h * scale))
    pm = cv2.resize(pm, (nw, nh), interpolation=cv2.INTER_AREA)
    al = pm[..., 3]
    rgb = pm[..., :3] / np.maximum(al[..., None], 1e-4)
    # hafif cel: değeri yarı yarıya 6 basamağa çek, biraz doygunluk + kontrast
    hsv = cv2.cvtColor(np.clip(rgb, 0, 1).astype(np.float32), cv2.COLOR_RGB2HSV)
    vv = hsv[..., 2]
    hsv[..., 2] = vv * 0.55 + (np.round(vv * 6) / 6) * 0.45
    hsv[..., 1] = np.clip(hsv[..., 1] * 1.08, 0, 1)
    rgb = cv2.cvtColor(hsv, cv2.COLOR_HSV2RGB)
    rgb = np.clip((rgb - 0.5) * 1.07 + 0.5, 0, 1)
    # dış çizgi (2 px, koyu sıcak kahve)
    solid = (al > 0.5).astype(np.uint8)
    dil = cv2.dilate(solid, cv2.getStructuringElement(cv2.MORPH_ELLIPSE, (5, 5))).astype(np.float32)
    dil = cv2.GaussianBlur(dil, (3, 3), 0)
    ring = np.clip(dil - al, 0, 1)
    line = np.array([0.11, 0.05, 0.07], np.float32)
    out_a = np.clip(al + ring, 0, 1)
    out_rgb = (rgb * al[..., None] + line * ring[..., None]) / np.maximum(out_a[..., None], 1e-4)
    out = np.dstack([np.clip(out_rgb, 0, 1), out_a])
    # kıspet maskesi çizgi eklenmeden önceki görüntüden (çizgi boyanmasın)
    inner = (np.dstack([np.clip(rgb, 0, 1), al]) * 255).astype(np.uint8)
    mask = pants_mask(inner)
    mask = (mask.astype(np.float32) * np.clip(al, 0, 1)).astype(np.uint8)
    return (out * 255).astype(np.uint8), mask


def pants_mask(rgba):
    """Kıspet (siyah parlak pantolon + kemer): en büyük koyu, az doygun bölge; saç ayrı tutulur."""
    a = rgba.astype(np.float32) / 255.0
    rgb, al = a[..., :3], a[..., 3]
    hsv = cv2.cvtColor(rgb, cv2.COLOR_RGB2HSV)
    h = al.shape[0]
    skin = (hsv[..., 1] > 0.42) & (hsv[..., 2] > 0.18) & ((hsv[..., 0] < 45) | (hsv[..., 0] > 340))
    dark = ((((hsv[..., 2] < 0.40) & (hsv[..., 1] < 0.42)) | (hsv[..., 2] < 0.16)) & (al > 0.5) & ~skin).astype(np.uint8)
    dark = cv2.morphologyEx(dark, cv2.MORPH_OPEN, np.ones((3, 3), np.uint8))
    n, lab, st, cen = cv2.connectedComponentsWithStats(dark, 8)
    if n <= 1:
        return np.zeros(al.shape, np.uint8)
    k = 1 + int(np.argmax(st[1:, cv2.CC_STAT_AREA]))
    m = (lab == k).astype(np.uint8)
    for j in range(1, n):
        if j != k and st[j, cv2.CC_STAT_AREA] > st[k, cv2.CC_STAT_AREA] * 0.2 and cen[j][1] > h * 0.4:
            m[lab == j] = 1
    # parlak deri yansımalarına doğru büyü: ten olmayan, az doygun komşu pikseller (gri/beyaz parlama)
    cand = ((~skin) & ((hsv[..., 1] < 0.40) | (hsv[..., 2] < 0.16)) & (al > 0.5)).astype(np.uint8)
    k3 = np.ones((3, 3), np.uint8)
    for _ in range(40):
        grown = cv2.dilate(m, k3) & cand
        if (grown == m).all():
            break
        m = grown | m
    # yalnızca küçük delikleri (kumaş parlamaları) doldur; büyük kapalı alanlar (gövde) dolmasın
    inv = (1 - m).astype(np.uint8)
    nh, lh, sh, _ = cv2.connectedComponentsWithStats(inv, 4)
    for j in range(1, nh):
        x, y, w, hh, area = sh[j]
        touches = x == 0 or y == 0 or x + w >= m.shape[1] or y + hh >= m.shape[0]
        if not touches and area < 2500 and (skin[lh == j].mean() < 0.3):
            m[lh == j] = 1
    soft = cv2.GaussianBlur(m.astype(np.float32), (3, 3), 0)
    return (soft * al * 255).astype(np.uint8)


def main():
    frames_out = []       # (anim, step) -> görüntü
    cache = {}
    anims = {}
    scale = {v: TARGET_H / stand_height(v) for v in META}
    sole = {v: sole_y(v) for v in META}
    print('ölçek', {k: round(s, 3) for k, s in scale.items()})

    def add_anim(name, v, idx, ticks, loop, active, root):
        s = scale[v]
        first = META[v]['frames'][idx[0]]
        ax = first['hip']
        hip0 = first['hip']
        seq = []
        for i, t in zip(idx, ticks):
            m, im = frame(v, i)
            x0, y0, x1, y1 = m['box']
            key = (v, i)
            if key in cache:
                fid = cache[key]
                ox = (x0 - PAD - ax) * s
                oy = (y0 - PAD - sole[v]) * s
                hx = (m['hip'] - hip0) * s if root else 0.0
                seq.append({'f': fid, 't': int(t), 'hx': round(hx, 1), 'ox': round(ox, 1), 'oy': round(oy, 1), 'src': i})
                continue
            img, mask = clean(im, s)
            # çizgi için 2 px pay: kırpma kutusu ölçeklenmiş koordinatta
            ox = (x0 - PAD - ax) * s
            oy = (y0 - PAD - sole[v]) * s
            frames_out.append((img, mask))
            cache[key] = len(frames_out) - 1
            hx = (m['hip'] - hip0) * s if root else 0.0
            seq.append({'f': len(frames_out) - 1, 't': int(t), 'hx': round(hx, 1), 'ox': round(ox, 1),
                        'oy': round(oy, 1), 'src': i})
        anims[name] = {'loop': loop, 'seq': seq, 'active': None if active is None else idx.index(active)}
        if active is not None:
            # vuruş anındaki en uç nokta (kalçaya göre x, tabana göre y), sahne ölçeğinde
            m, im = frame(v, active)
            al = im[..., 3] > 128
            xs = np.nonzero(al.any(axis=0))[0]
            xr = int(xs.max())
            ys = np.nonzero(al[:, max(0, xr - 12):xr + 1].any(axis=1))[0]
            tx = (m['box'][0] + xr - ax) * s
            ty = (m['box'][1] + float(ys.mean()) - sole[v]) * s
            anims[name]['tip'] = [round(tx, 1), round(ty, 1)]
        print(name, len(seq), 'kare', sum(st['t'] for st in seq), 'tik')

    for name, (v, span, per, root) in LOOPS.items():
        sc, i, j, d = find_loop(v, span, per)
        idx = list(range(i, j, 1 if root else 2))
        print(name, 'döngü', i, j, 'fark', round(d, 4))
        # yürüyüş 1.8 kat hızlı oynar (ayak kaymadan, kök hareketle birlikte), bekleme gerçek hızda
        sp = 2.5 if root else 0.5
        ticks, acc = [], 0.0
        for _ in idx:
            acc += 2.5 / sp
            t = max(1, int(round(acc)))
            acc -= t
            ticks.append(t)
        add_anim(name, v, idx, ticks, True, None, root)
        if root:
            # döngünün tamamında kalçanın gittiği yol (sonraki turda devam için)
            hip_j = META[v]['frames'][j]['hip']
            anims[name]['cycle_dx'] = round((hip_j - META[v]['frames'][i]['hip']) * scale[v], 1)
    for name, (v, idx, speed, loop, active, hold, root) in MOVES.items():
        idx = [i for i in idx if META[v]['frames'][i]]
        if name in TIMING:
            idx, ticks = retime(idx, active, *TIMING[name])
        else:
            ticks = []
            acc = 0.0
            for k, i in enumerate(idx):
                gap = (idx[k + 1] - i) if k + 1 < len(idx) else 2
                acc += min(gap, 3) * 2.5 / speed
                t = max(1, int(round(acc)))
                acc -= t
                ticks.append(hold.get(i, t))
        add_anim(name, v, idx, ticks, loop, active, root)

    # sayfalara yerleştir (raf paketleme)
    order = sorted(range(len(frames_out)), key=lambda k: -frames_out[k][0].shape[0])
    pages = []
    place = {}
    x = y = shelf = 0
    pi = 0
    for k in order:
        h, w = frames_out[k][0].shape[:2]
        if x + w > PAGE:
            x, y, shelf = 0, y + shelf + 4, 0
        if y + h > PAGE:
            pi += 1
            x = y = shelf = 0
        place[k] = (pi, x, y, w, h)
        x += w + 4
        shelf = max(shelf, h)
    npages = pi + 1
    for p in range(npages):
        hmax = max(place[k][2] + place[k][4] for k in place if place[k][0] == p)
        col = np.zeros((hmax, PAGE, 4), np.uint8)
        msk = np.zeros((hmax, PAGE), np.uint8)
        for k, (pp, x, y, w, h) in place.items():
            if pp != p:
                continue
            col[y:y + h, x:x + w] = frames_out[k][0]
            msk[y:y + h, x:x + w] = frames_out[k][1]
        used = max(place[k][1] + place[k][3] for k in place if place[k][0] == p)
        Image.fromarray(col[:, :used], 'RGBA').save(f'{OUT}/pehlivan_{p}.webp', quality=90, method=6, alpha_quality=100)
        Image.fromarray(msk[:, :used], 'L').save(f'{OUT}/pehlivan_maske_{p}.webp', quality=80, method=6)
    meta = {'target_h': TARGET_H, 'pages': npages, 'anims': anims,
            'frames': [{'p': place[k][0], 'x': place[k][1], 'y': place[k][2], 'w': place[k][3], 'h': place[k][4]}
                       for k in range(len(frames_out))]}
    json.dump(meta, open(f'{OUT}/pehlivan.json', 'w'), separators=(',', ':'))
    print('kare', len(frames_out), 'sayfa', npages, {f: os.path.getsize(f'{OUT}/{f}') // 1024 for f in os.listdir(OUT)})


if __name__ == '__main__':
    main()
