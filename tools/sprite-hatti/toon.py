"""Render geçişlerinden (normal, derinlik, malzeme) çizgi film gölgeli piksel sprite üretir.

Işık ve renk bantları burada, Blender'ın dışında hesaplanır; böylece her kare aynı kurallarla boyanır.
"""

import numpy as np
import OpenEXR
from PIL import Image

# Malzeme kimlikleri (Blender material.pass_index)
SKIN, LEATHER, HAIR, EYE, BAND, BROW = 1, 2, 3, 4, 5, 6

# Her malzeme: [vurgu, açık, orta, gölge, koyu(çizgi)] — sıcak ışık, soğuk gölge (KOF tarzı)
PAL = {
    SKIN: ['#ffe0b0', '#eeaa72', '#c97f4a', '#8e4d2e', '#4c2416'],
    LEATHER: ['#7d8ca0', '#33313a', '#211f26', '#141217', '#060508'],
    HAIR: ['#5c6478', '#262330', '#18161f', '#0e0c12', '#050407'],
    EYE: ['#f4efe6', '#d9d2c8', '#9a8f86', '#3a2a24', '#1a100c'],
    BAND: ['#ffe08a', '#e8b84a', '#c08a2a', '#8a5a1a', '#4a2a0a'],
    BROW: ['#33261f', '#241a15', '#1a120e', '#120c09', '#0a0605'],
}

ORDER = [SKIN, LEATHER, HAIR, EYE, BAND, BROW]
LAST_INDEX = [None]

# Işık yönü: yüzeyden ışığa (sol-ön-üst). Kamera +Y yönüne bakar.
L = np.array([-0.55, -0.62, 0.56])
L = L / np.linalg.norm(L)
V = np.array([0.0, -1.0, 0.0])
H = (L + V) / np.linalg.norm(L + V)


def hex_rgb(h):
    return [int(h[i : i + 2], 16) for i in (1, 3, 5)]


PAL_RGB = {k: np.array([hex_rgb(c) for c in v], dtype=np.uint8) for k, v in PAL.items()}


def read_exr(path):
    # Blender 5 her geçişi ayrı bir parçaya (part) yazar; hepsini birleştir.
    f = OpenEXR.File(path)
    out = {}
    for part in f.parts:
        for name, c in part.channels.items():
            out[name] = np.asarray(c.pixels)
    return out


def get(ch, *names):
    for n in names:
        for k in ch:
            if k.endswith(n):
                return ch[k]
    raise KeyError(names)


def shade(exr_path, png_path, preview_scale=0):
    ch = read_exr(exr_path)
    rgba = get(ch, 'Combined', 'RGBA')
    alpha = rgba[..., 3] > 0.5
    n = np.stack([get(ch, 'Normal.X'), get(ch, 'Normal.Y'), get(ch, 'Normal.Z')], axis=-1)
    depth = get(ch, 'Depth.Z')
    mat = np.rint(get(ch, 'Material Index.X')).astype(int)
    mat[~alpha] = 0

    hgt, wid = alpha.shape
    nn = n / np.maximum(np.linalg.norm(n, axis=-1, keepdims=True), 1e-6)
    d = nn @ L
    s = nn @ H
    rim = 1 - np.clip(-(nn @ V) * -1, 0, 1)  # kenara yakınlık (yüzey kameradan döndükçe artar)

    band = np.full(alpha.shape, 2)  # orta
    band[d > 0.55] = 1  # açık
    band[d < 0.10] = 3  # gölge
    # deri: ışığa dik bakan düzlemler vurgu bandı (kas biçimini çizer); yağ parıltısı dar
    band[(mat == SKIN) & (d > 0.9)] = 0
    for m, thr in ((SKIN, 0.99), (LEATHER, 0.996), (HAIR, 0.975)):
        band[(mat == m) & (s > thr) & (d > 0.3)] = 0

    # oyuk/çıkıntı: ekran uzayında normal ıraksaması — kas aralarını bir ton koyulaştır, sırtları aç
    k = _curvature(nn, alpha)
    inner = alpha & _shift(alpha, 0, 1) & _shift(alpha, 0, -1) & _shift(alpha, 1, 0) & _shift(alpha, -1, 0)
    body = inner & np.isin(mat, [SKIN, LEATHER])
    band[body & (k < -CAV) & (band < 3)] += 1
    band[body & (k > RIDGE) & (band > 0) & (d > 0.35)] -= 1

    # yalnız pikselleri temizle: band değeri 4 komşusunun hiçbirine uymayan pikseli çoğunluğa çek
    band = _despeckle(band, alpha, mat)

    img = np.zeros((hgt, wid, 4), dtype=np.uint8)
    for m, pal in PAL_RGB.items():
        sel = alpha & (mat == m)
        img[sel, :3] = pal[band[sel]]
        img[sel, 3] = 255

    # dış çizgi: dolu piksel, komşusu boş → koyu ton
    edge = alpha & ~(_shift(alpha, 0, 1) & _shift(alpha, 0, -1) & _shift(alpha, 1, 0) & _shift(alpha, -1, 0))
    # iç çizgi: komşudan belirgin şekilde önde olan piksel (kol gövdenin önünde gibi)
    dz = np.zeros(alpha.shape, dtype=bool)
    for dy, dx in ((0, 1), (0, -1), (1, 0), (-1, 0)):
        nb = _shiftv(depth, dy, dx)
        nba = _shift(alpha, dy, dx)
        dz |= alpha & nba & (nb - depth > 0.04)
    # malzeme sınırı: koyu olan malzeme tarafına çizgi
    mb = np.zeros(alpha.shape, dtype=bool)
    for dy, dx in ((0, 1), (1, 0)):
        nb = _shiftv(mat, dy, dx)
        mb |= alpha & (nb != mat) & _shift(alpha, dy, dx) & (mat == LEATHER)
    line = edge | dz | mb
    for m, pal in PAL_RGB.items():
        sel = line & (mat == m)
        img[sel, :3] = pal[4]

    # palet indeksi: 0 boş; (malzeme sırası)*5 + bant + 1 — oyunda renk seçenekleri bu indeksle boyanır
    idx = np.zeros((hgt, wid), dtype=np.uint8)
    final_band = band.copy()
    final_band[line] = 4
    for m in PAL_RGB:
        sel = alpha & (mat == m)
        idx[sel] = (ORDER.index(m)) * 5 + final_band[sel] + 1
    LAST_INDEX[0] = idx
    im = Image.fromarray(img, 'RGBA')
    im.save(png_path)
    if preview_scale:
        bg = Image.new('RGBA', im.size, (120, 140, 170, 255))
        bg.alpha_composite(im)
        bg.resize((wid * preview_scale, hgt * preview_scale), Image.NEAREST).save(png_path.replace('.png', f'_x{preview_scale}.png'))
    return im


CAV = 0.10
RIDGE = 0.16


def _curvature(nn, alpha):
    # ekran: x sağ = dünya +X, y aşağı = dünya -Z
    nx = np.where(alpha, nn[..., 0], 0.0)
    nz = np.where(alpha, nn[..., 2], 0.0)
    dx = (_shiftv(nx, 0, 1) - _shiftv(nx, 0, -1)) * 0.5
    dy = (_shiftv(-nz, 1, 0) - _shiftv(-nz, -1, 0)) * 0.5
    dx = np.where(np.abs(dx) > 1, 0, dx)
    dy = np.where(np.abs(dy) > 1, 0, dy)
    k = dx + dy
    # 3x3 ortalama: tek piksellik gürültüyü yumuşat
    acc = np.zeros_like(k)
    for yy in (-1, 0, 1):
        for xx in (-1, 0, 1):
            acc += np.where(np.abs(_shiftv(k, yy, xx)) > 1e8, 0, _shiftv(k, yy, xx))
    return acc / 9


def _shift(a, dy, dx):
    out = np.zeros_like(a)
    h, w = a.shape
    ys, yd = (slice(dy, h), slice(0, h - dy)) if dy >= 0 else (slice(0, h + dy), slice(-dy, h))
    xs, xd = (slice(dx, w), slice(0, w - dx)) if dx >= 0 else (slice(0, w + dx), slice(-dx, w))
    out[yd, xd] = a[ys, xs]
    return out


def _shiftv(a, dy, dx):
    out = np.full_like(a, 1e9 if a.dtype.kind == 'f' else -1)
    h, w = a.shape
    ys, yd = (slice(dy, h), slice(0, h - dy)) if dy >= 0 else (slice(0, h + dy), slice(-dy, h))
    xs, xd = (slice(dx, w), slice(0, w - dx)) if dx >= 0 else (slice(0, w + dx), slice(-dx, w))
    out[yd, xd] = a[ys, xs]
    return out


def _despeckle(band, alpha, mat):
    b = band.copy()
    nbs = [_shiftv(band, dy, dx) for dy, dx in ((0, 1), (0, -1), (1, 0), (-1, 0))]
    same = sum((x == band).astype(int) for x in nbs)
    lonely = alpha & (same == 0)
    # komşuların en sık değeri
    stack = np.stack(nbs, axis=-1)
    for y, x in zip(*np.nonzero(lonely)):
        vals = [v for v in stack[y, x] if v >= 0]
        if vals:
            b[y, x] = max(set(vals), key=vals.count)
    return b
