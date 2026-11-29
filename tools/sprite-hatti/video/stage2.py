"""Kapadokya arenası (Emir'in Canva tasarımı) → oyun için HD piksel art, katmanlı, canlandırmalı sahne.

- Canva'nın ayrıştırdığı katmanlar (manzara, peri bacaları, mangallar, zemin, kilimler, küpler, balonlar)
  sahne ölçeğine büyütülür (sahne genişliği 2400, ekran 1920×1080).
- Her katman ızgaraya oturtulup ortak 64 renklik paletle temiz piksel art'a çevrilir, sonra en yakın
  komşu ile ×G büyütülür (gerçek, keskin pikseller).
- Canlandırma verisi: balonlar (ayrı sprite), pencere ışığı titremesi (3 grup), mangal alevi kareleri,
  kuşlar. Konumlar sahne.json'a yazılır.
Kullanım: python3 stage2.py G çıktı_klasörü   (G: piksel boyu, 3 veya 4)
"""
import json
import math
import os
import random
import sys

import cv2
import numpy as np
from PIL import Image

SRC = os.environ.get('SRC', 'src')
G = int(sys.argv[1]) if len(sys.argv) > 1 else 3
OUT = sys.argv[2] if len(sys.argv) > 2 else f'sahne_g{G}'
STAGE_W, SH, SW = 2400, 1080, 1920
S = STAGE_W / 1672            # yerel → sahne ölçeği
DS = 1672 / 1920              # tasarım birimi → yerel
FULL_H = round(941 * S)
Y0 = FULL_H - SH              # üstten kırpılan kısım (gökyüzü)
PAR = {'manzara': 0.4, 'orta': 0.75, 'zemin': 1.0}
# mangallar tasarımda ekran kenarındaydı; sahne orta görünümde de görünsün diye içeri alınır
SHIFT = {'mangal_sol': 200, 'mangal_sag': -200, 'cali_sol': 120, 'cali_sag': -120}

L = json.load(open(f'{SRC}/layout.json'))
os.makedirs(OUT, exist_ok=True)


def layer_w(p):
    return round(SW + (STAGE_W - SW) * p)


def load(mid):
    return Image.open(f'{SRC}/katman/{mid}.png').convert('RGBA')


def place(canvas, mid, top, left, w, h, xoff=0):
    """Tasarım koordinatındaki öğeyi sahne uzayına (S ölçek, Y0 kırpma) yerleştir."""
    im = load(mid)
    tw, th = round(w * DS * S), round(h * DS * S)
    im = im.resize((tw, th), Image.LANCZOS)
    x = round(left * DS * S) + xoff
    y = round(top * DS * S) - Y0
    canvas.alpha_composite(im, (x, y)) if x >= 0 and y >= 0 else paste_clip(canvas, im, x, y)
    return x, y, tw, th


def paste_clip(canvas, im, x, y):
    cx0, cy0 = max(0, -x), max(0, -y)
    im = im.crop((cx0, cy0, im.width, im.height))
    canvas.alpha_composite(im, (max(0, x), max(0, y)))


def pixelize(img, pal):
    """Sahne çözünürlüğündeki RGBA → ızgaraya otur, palete indir, ×G büyüt."""
    w, h = img.size
    gw, gh = math.ceil(w / G), math.ceil(h / G)
    a = np.asarray(img).astype(np.float32) / 255.0
    pm = a[..., :3] * a[..., 3:4]
    small_pm = cv2.resize(pm, (gw, gh), interpolation=cv2.INTER_AREA)
    small_a = cv2.resize(a[..., 3], (gw, gh), interpolation=cv2.INTER_AREA)
    rgb = small_pm / np.maximum(small_a[..., None], 1e-4)
    # hafif keskinleştirme: piksel art'ta kenarlar net kalsın
    blur = cv2.GaussianBlur(rgb, (0, 0), 0.8)
    rgb = np.clip(rgb + (rgb - blur) * 0.6, 0, 1)
    q = map_palette((rgb * 255).astype(np.uint8), pal)
    alpha = (small_a > 0.5).astype(np.uint8) * 255
    out = Image.fromarray(np.dstack([q, alpha]), 'RGBA')
    return out.resize((gw * G, gh * G), Image.NEAREST).crop((0, 0, w, h))


def to_lab(rgb8):
    return cv2.cvtColor(rgb8.reshape(-1, 1, 3), cv2.COLOR_RGB2LAB).reshape(-1, 3).astype(np.float32)


def map_palette(rgb8, pal):
    pal_rgb, pal_lab = pal
    lab = to_lab(rgb8)
    out = np.empty(len(lab), np.int32)
    for i in range(0, len(lab), 200000):
        d = ((lab[i:i + 200000, None, :] - pal_lab[None]) ** 2).sum(axis=2)
        out[i:i + 200000] = d.argmin(axis=1)
    return pal_rgb[out].reshape(rgb8.shape)


def palette():
    """Tüm katmanlardan örneklenen piksellerle Lab uzayında k-ortalama: 128 renk."""
    rng = np.random.default_rng(1)
    samples = []
    comp = np.asarray(Image.open(f'{SRC}/arena_composite.png').convert('RGB')).reshape(-1, 3)
    samples.append(comp[rng.choice(len(comp), 120000, replace=False)])
    for mid, *_r, name in L['elements']:
        a = np.asarray(load(mid))
        px = a[a[..., 3] > 200][:, :3]
        if len(px):
            samples.append(px[rng.choice(len(px), min(len(px), 6000), replace=False)])
    allp = np.concatenate(samples).astype(np.uint8)
    lab = to_lab(allp)
    crit = (cv2.TERM_CRITERIA_EPS + cv2.TERM_CRITERIA_MAX_ITER, 30, 0.5)
    _, _, centers = cv2.kmeans(lab, 128, None, crit, 3, cv2.KMEANS_PP_CENTERS)
    c8 = np.clip(centers, 0, 255).astype(np.uint8).reshape(-1, 1, 3)
    pal_rgb = cv2.cvtColor(c8, cv2.COLOR_LAB2RGB).reshape(-1, 3)
    return pal_rgb, centers.astype(np.float32)


def palette_old():
    comp = Image.open(f'{SRC}/arena_composite.png').convert('RGB')
    extra = Image.new('RGB', (comp.width, 160))
    # balonların doygun renkleri paletten düşmesin
    x = 0
    for mid, *_r, name in L['elements']:
        if name == 'balon':
            b = load(mid)
            bg = Image.new('RGBA', b.size, (0, 0, 0, 255))
            bg.alpha_composite(b)
            extra.paste(bg.convert('RGB').resize((b.width, 160)), (x, 0))
            x += b.width
    both = Image.new('RGB', (comp.width, comp.height + 160))
    both.paste(comp, (0, 0))
    both.paste(extra, (0, comp.height))
    return both.quantize(colors=72, method=Image.Quantize.MEDIANCUT, dither=Image.Dither.NONE)


def main():
    pal = palette()
    els = {name: e for e in L['elements'] for name in [e[5]] if name != 'balon'}
    meta = {'floorY': 950, 'stageW': STAGE_W, 'grid': G, 'layers': [], 'balloons': [], 'glow': [], 'fires': []}

    # 1) manzara (gökyüzü + vadi): tam sahne genişliğinde çizilir, kaydırma payı ortadan
    man = Image.new('RGBA', (STAGE_W, SH), (0, 0, 0, 0))
    # altlık: Canva'nın düzleştirilmiş görüntüsü (manzaranın şeffaf alt kenarını doldurur; üstü zeminle örtülür)
    comp = Image.open(f'{SRC}/arena_composite.png').convert('RGBA').resize((STAGE_W, FULL_H), Image.LANCZOS)
    man.alpha_composite(comp.crop((0, Y0, STAGE_W, FULL_H)))
    mid, top, left, w, h, _ = els['manzara']
    place(man, mid, top, left, w, h)
    pixelize(man, pal).save(f'{OUT}/sahne_manzara.png', optimize=True)
    meta['layers'].append({'img': 'sahne_manzara.png', 'par': PAR['manzara'], 'w': STAGE_W})

    # 2) orta katman: peri bacaları, mangallı çalılar, çalılar
    orta = Image.new('RGBA', (STAGE_W, SH), (0, 0, 0, 0))
    boxes = {}
    for name in ['peri_sol', 'peri_sag', 'cali_sol', 'cali_sag', 'mangal_sol', 'mangal_sag']:
        mid, top, left, w, h, _ = els[name]
        boxes[name] = place(orta, mid, top, left, w, h, SHIFT.get(name, 0))
    # sol/sağ kenarda kesik kalan peri bacası kümesini ayna ile uzat (kaydırınca düz kesik görünmesin)
    o = np.asarray(orta).copy()
    for side in ('l', 'r'):
        strip = 160
        if side == 'l':
            src = o[:, :strip][:, ::-1]
            o[:, :strip] = np.where(o[:, :strip, 3:4] > 0, o[:, :strip], src)
        else:
            src = o[:, -strip:][:, ::-1]
            o[:, -strip:] = np.where(o[:, -strip:, 3:4] > 0, o[:, -strip:], src)
    orta = Image.fromarray(o, 'RGBA')
    orta_px = pixelize(orta, pal)
    orta_px.save(f'{OUT}/sahne_orta.png', optimize=True)
    meta['layers'].append({'img': 'sahne_orta.png', 'par': PAR['orta'], 'w': STAGE_W})

    # pencere ışıkları: sıcak, parlak pikseller → 3 titreme grubu (toplamsal katman)
    op = np.asarray(orta_px).astype(np.int16)
    r, g, b, al = op[..., 0], op[..., 1], op[..., 2], op[..., 3]
    warm = (al > 0) & (r > 200) & (g > 120) & (b < 120) & (r - b > 110)
    warm8 = warm.astype(np.uint8)
    n, lab = cv2.connectedComponents(cv2.dilate(warm8, np.ones((G * 2, G * 2), np.uint8)))
    rnd = random.Random(7)
    groups = [np.zeros(warm.shape, np.uint8) for _ in range(3)]
    for k in range(1, n):
        groups[rnd.randrange(3)][(lab == k) & (warm8 > 0)] = 1
    # titreme önceden pişirilir: 4 hazır ışık durumu (oyunda yalnızca resim değişir, ek çizim yok)
    glows = []
    for gm in groups:
        gl = cv2.GaussianBlur(cv2.dilate(gm, np.ones((G * 2 + 1, G * 2 + 1), np.uint8)).astype(np.float32), (0, 0), G * 2)
        glows.append(np.clip(gl * 1.6, 0, 1))
    STATES = [(0.75, 0.45, 0.2), (0.45, 0.2, 0.75), (0.2, 0.75, 0.45), (0.65, 0.6, 0.55)]
    base_rgb = op[..., :3].astype(np.float32) / 255.0
    warmc = np.array([1.0, 0.67, 0.27], np.float32)
    meta['ortaStates'] = []
    for si, st in enumerate(STATES):
        add = sum(gl * w for gl, w in zip(glows, st)) * 0.55
        # ışığı piksel ızgarasına oturt (blok ortalaması), sonra keskin büyüt
        gh, gw = SH // G, STAGE_W // G
        add_s = cv2.resize(add, (gw, gh), interpolation=cv2.INTER_AREA)
        add_s = np.round(add_s * 6) / 6
        add = cv2.resize(add_s, (STAGE_W, SH), interpolation=cv2.INTER_NEAREST)[:SH, :STAGE_W]
        rgb = np.clip(base_rgb + add[..., None] * warmc, 0, 1)
        out = np.dstack([(rgb * 255).astype(np.uint8), op[..., 3].astype(np.uint8)])
        Image.fromarray(out, 'RGBA').save(f'{OUT}/sahne_orta_{si}.png', optimize=True)
        meta['ortaStates'].append(f'sahne_orta_{si}.png')

    # mangal alevleri: kâsenin üst ortası (yerel görselde elle ölçüldü)
    LAMP = {'mangal_sol': (60, 118), 'mangal_sag': (255, 125)}
    for name, (nx, ny) in LAMP.items():
        mid, top, left, w, h, _ = els[name]
        k = w / load(mid).width
        sx = (left + nx * k) * DS * S + SHIFT.get(name, 0)
        sy = (top + ny * k) * DS * S - Y0
        meta['fires'].append({'x': round(sx), 'y': round(sy), 'par': PAR['orta'], 's': 1.0})

    # 3) zemin: korkuluk, taş zemin, kilimler, kartal, küpler, ön köşeler
    zem = Image.new('RGBA', (STAGE_W, SH), (0, 0, 0, 0))
    for name in ['zemin', 'kilim_sol', 'kilim_sag', 'kartal', 'kup_sol1', 'kup_sol2', 'kup_sag2', 'kup_sag1',
                 'kose_sol', 'kose_sag']:
        mid, top, left, w, h, _ = els[name]
        place(zem, mid, top, left, w, h)
    pixelize(zem, pal).save(f'{OUT}/sahne_zemin.png', optimize=True)
    meta['layers'].append({'img': 'sahne_zemin.png', 'par': PAR['zemin'], 'w': STAGE_W})

    # balonlar: ayrı sprite, boyuna göre paralaks
    for k, (mid, top, left, w, h, name) in enumerate([e for e in L['elements'] if e[5] == 'balon']):
        im = load(mid)
        tw, th = round(w * DS * S), round(h * DS * S)
        im = im.resize((tw, th), Image.LANCZOS)
        px = pixelize(im, pal)
        px.save(f'{OUT}/balon_{k}.png', optimize=True)
        size = th / FULL_H
        meta['balloons'].append({'img': f'balon_{k}.png', 'x': round(left * DS * S), 'y': round(top * DS * S) - Y0,
                                 'par': round(0.15 + size * 1.6, 3), 'w': tw, 'h': th})
    json.dump(meta, open(f'{OUT}/sahne.json', 'w'), indent=1)
    print('ok', OUT, len(meta['balloons']), 'balon', len(meta['fires']), 'alev')


if __name__ == '__main__':
    main()
