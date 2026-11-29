"""HD çizgi film render: dokulu 3D modelden pürüzsüz (kenar yumuşatmalı) dövüşçü sprite'ı.

Cycles'tan albedo (DiffCol), normal, derinlik ve alfa geçişleri alınır; ışık bantları, parlama,
kenar ışığı ve dış çizgi burada hesaplanır. İki kat çözünürlükte hesaplanıp küçültülür (pürüzsüz kenar).
"""

import numpy as np
from PIL import Image

import toon

# Işık: sol-ön-üst (karakter uzayında değil, dünya uzayında; kamera +Y'ye bakar)
L = np.array([-0.55, -0.6, 0.58])
L = L / np.linalg.norm(L)
V = np.array([0.0, -1.0, 0.0])
H = (L + V) / np.linalg.norm(L + V)
RIM = np.array([0.8, 0.35, 0.25])
RIM = RIM / np.linalg.norm(RIM)


def smoothstep(e0, e1, x):
    t = np.clip((x - e0) / (e1 - e0), 0, 1)
    return t * t * (3 - 2 * t)


def shade(exr_path, out_png, ss=2, outline_px=1.0, variants=None):
    ch = toon.read_exr(exr_path)
    a = toon.get(ch, 'Combined')[..., 3]
    alpha = a > 0.5
    alb = np.asarray(toon.get(ch, 'Diffuse Color'))[..., :3]
    n = np.stack([toon.get(ch, 'Normal.X'), toon.get(ch, 'Normal.Y'), toon.get(ch, 'Normal.Z')], axis=-1)
    nn = n / np.maximum(np.linalg.norm(n, axis=-1, keepdims=True), 1e-6)
    depth = toon.get(ch, 'Depth.Z')

    d = nn @ L
    # yumuşak kenarlı 3 bant: gölge / orta / ışık
    light = 0.42 + 0.33 * smoothstep(-0.05, 0.08, d) + 0.30 * smoothstep(0.45, 0.58, d)
    spec = smoothstep(0.93, 0.96, nn @ H) * 0.55
    rim = smoothstep(0.55, 0.75, nn @ RIM) * smoothstep(0.0, 0.35, 1 - np.abs(nn @ V)) * 0.35
    # albedo doğrusal → ekran
    base = np.clip(alb, 0, 1) ** (1 / 2.2)
    shadow_tint = np.array([0.78, 0.70, 0.92])  # gölgede hafif mor-soğuk ton (KOF tarzı)
    t = np.clip((light - 0.42) / 0.63, 0, 1)[..., None]
    col = base * (light[..., None]) * (shadow_tint * (1 - t) + t)
    col = col + spec[..., None] * np.array([1.0, 0.95, 0.85]) + rim[..., None] * np.array([1.0, 0.85, 0.7])
    col = np.clip(col, 0, 1)

    # dış çizgi + iç derinlik çizgileri: koyulaştırılmış yerel renk
    edge = alpha & ~(toon._shift(alpha, 0, 1) & toon._shift(alpha, 0, -1) & toon._shift(alpha, 1, 0) & toon._shift(alpha, -1, 0))
    dz = np.zeros(alpha.shape, dtype=bool)
    for dy, dx in ((0, 1), (0, -1), (1, 0), (-1, 0)):
        dz |= alpha & toon._shift(alpha, dy, dx) & (toon._shiftv(depth, dy, dx) - depth > 0.05)
    line = edge | dz
    # çizgiyi ss kadar kalınlaştır (küçültünce ~1 piksel kalır)
    thick = line.copy()
    for _ in range(max(1, int(ss * outline_px)) - 1):
        thick |= alpha & (toon._shift(thick, 0, 1) | toon._shift(thick, 1, 0))
    col[thick] = base[thick] * np.array([0.22, 0.16, 0.2])

    outs = [(out_png, col)]
    try:
        mask = np.asarray(toon.get(ch, 'kispet.X', 'kispet'))
        if mask.ndim == 3:
            mask = mask[..., 0]
    except KeyError:
        mask = None
    if variants and mask is not None:
        m = (mask > 0.5)[..., None]
        lum = col @ np.array([0.3, 0.59, 0.11])
        for path, tint in variants:
            t = np.array(tint)
            # siyah deri: parlaklığa göre renk tonu ver (gölgeler koyu, parıltılar açık kalır)
            rec = np.clip(lum[..., None] * t * 3.2 + (lum[..., None] ** 2) * 0.9, 0, 1)
            outs.append((path, np.where(m, rec, col)))
    for path, c in outs:
        _save(c, alpha, path, ss)
    return out_png


def _save(col, alpha, out_png, ss):
    rgba = np.zeros(alpha.shape + (4,), dtype=np.float32)
    rgba[..., :3] = col
    rgba[..., 3] = alpha.astype(np.float32)
    # önceden çarpılmış alfa ile küçült → temiz kenar
    pm = rgba.copy()
    pm[..., :3] *= pm[..., 3:4]
    h, w = alpha.shape
    im = Image.fromarray((pm * 255).astype(np.uint8), 'RGBA')
    small = im.resize((w // ss, h // ss), Image.LANCZOS)
    arr = np.asarray(small).astype(np.float32) / 255
    out = arr.copy()
    m = arr[..., 3:4] > 1e-3
    out[..., :3] = np.where(m, arr[..., :3] / np.maximum(arr[..., 3:4], 1e-3), 0)
    Image.fromarray((np.clip(out, 0, 1) * 255).astype(np.uint8), 'RGBA').save(out_png)
