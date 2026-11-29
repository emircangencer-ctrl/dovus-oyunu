"""Kapadokya sahnesi: Blender'da peri bacaları/zemin/balon modellenir, karakterlerle aynı çizgi film
piksel kurallarıyla katman katman render edilir; gökyüzü PIL ile renk bantlı çizilir.

Çalıştır: .venv313/bin/python pipeline/stage.py
Çıktı: spike/assets/sahne_*.png, balon_*.png, sahne.json
"""

import json
import math
import os
import random
import sys

import bpy  # noqa: I001 — bmesh, bpy yüklendikten sonra bulunur
import bmesh
import numpy as np
from mathutils import Vector
from PIL import Image

sys.path.insert(0, os.path.dirname(__file__))
import toon  # noqa: E402

HD = os.environ.get('HD') == '1'
OUT = os.environ.get('OUT', 'cikti/hd' if HD else 'cikti/piksel')
K = 2 if HD else 1  # çıktı ölçeği (HD: 1920×1080)
SSR = 2 if HD else 1  # HD'de iki kat render edip küçült (yumuşak kenar)
TMP = '/tmp/sahne'
SW, SH = 960, 540
STAGE_W = 1440
FLOOR_Y = 480

# malzeme kimlikleri
TUFF, CAP, CAVE, GROUND, ROCK, GRASS, B1, B2, BASKET, FAR, SNOW, POPLAR = 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12

PAL = {
    TUFF: ['#fff4dc', '#f6d6aa', '#e2b07e', '#b77a62', '#6e4250'],
    CAP: ['#d7a77c', '#b48058', '#8f5e44', '#663f36', '#3a2228'],
    CAVE: ['#5a3440', '#4a2a36', '#3a202c', '#2a1622', '#1a0c16'],
    GROUND: ['#fbe6c2', '#eccb98', '#d6a676', '#ad7a62', '#6a4650'],
    ROCK: ['#f0d2a4', '#d4a878', '#b4845e', '#86584c', '#4a2e36'],
    GRASS: ['#c8c070', '#9ea050', '#7a8040', '#565a36', '#2e3020'],
    FAR: ['#f6c6a8', '#e4ac96', '#c98e86', '#a67480', '#7a5a70'],
    SNOW: ['#ffffff', '#f4ecf4', '#dcd0e4', '#b8a8c8', '#8a7aa0'],
    POPLAR: ['#d8d470', '#9cac48', '#6e8a3a', '#4a6234', '#243020'],
    B1: ['#ffd27a', '#ff9a3c', '#e2602a', '#a83a24', '#5a1a14'],
    B2: ['#fff2c8', '#ffe07a', '#e8b23a', '#b07a22', '#5a3a10'],
    BASKET: ['#c89a6a', '#9a6a44', '#7a4e32', '#563424', '#2a1810'],
}
BALLOON_COLORS = {
    'kirmizi': {B1: ['#ff9a8a', '#ee4a3a', '#c42a2a', '#8a1a22', '#4a0a14'], B2: PAL[B2]},
    'mavi': {B1: ['#a8d8ff', '#4a9ae8', '#2a6ac4', '#1a428a', '#0a1a4a'], B2: ['#ffffff', '#eef2f6', '#c8d2dc', '#8a98a8', '#3a4250']},
    'yesil': {B1: ['#d2f0a0', '#7ac24a', '#4a962a', '#2e6a22', '#123012'], B2: ['#ffd8a0', '#ffa84a', '#e2782a', '#a84a1e', '#5a2210']},
}

L = np.array([-0.62, -0.45, 0.64])
L = L / np.linalg.norm(L)


def reset():
    bpy.ops.wm.read_factory_settings(use_empty=True)
    scn = bpy.context.scene
    scn.render.engine = 'CYCLES'
    scn.cycles.device = 'CPU'
    scn.cycles.samples = 1
    scn.cycles.use_denoising = False
    scn.cycles.max_bounces = 0
    scn.cycles.filter_width = 0.01
    scn.render.film_transparent = True
    vl = scn.view_layers[0]
    vl.use_pass_normal = True
    vl.use_pass_z = True
    vl.use_pass_material_index = True
    s = scn.render.image_settings
    s.media_type = 'MULTI_LAYER_IMAGE'
    s.color_depth = '32'
    return scn


def mat(idx):
    name = f'm{idx}'
    m = bpy.data.materials.get(name)
    if m is None:
        m = bpy.data.materials.new(name)
        m.pass_index = idx
    return m


def link(ob, coll):
    coll.objects.link(ob)
    return ob


def lathe(name, profile, seg=40, groove=0.0, grooves=9, seed=0, coll=None, mats=(TUFF,)):
    """profile: [(z, r, malzeme)] alttan üste. Oluklar dikey erozyon izi verir."""
    rnd = random.Random(seed)
    phase = rnd.random() * 6.28
    bm = bmesh.new()
    rings = []
    for z, r, _m in profile:
        ring = []
        for i in range(seg):
            a = 2 * math.pi * i / seg
            rr = r * (1 + groove * math.sin(grooves * a + phase + z * 0.7) + 0.04 * math.sin(3 * a + phase * 2))
            ring.append(bm.verts.new((rr * math.cos(a), rr * math.sin(a), z)))
        rings.append(ring)
    me = bpy.data.meshes.new(name)
    ob = bpy.data.objects.new(name, me)
    used = sorted({m for _, _, m in profile})
    for m in used:
        me.materials.append(mat(m))
    for k in range(len(rings) - 1):
        mi = used.index(profile[k + 1][2])
        for i in range(seg):
            f = bm.faces.new((rings[k][i], rings[k][(i + 1) % seg], rings[k + 1][(i + 1) % seg], rings[k + 1][i]))
            f.material_index = mi
            f.smooth = True
    top = bm.faces.new(list(reversed(rings[-1])))
    top.material_index = used.index(profile[-1][2])
    bm.to_mesh(me)
    bm.free()
    (coll or bpy.context.scene.collection).objects.link(ob)
    return ob


def chimney(x, y, h, r, seed, coll, cap=True, caves=2):
    rnd = random.Random(seed)
    prof = []
    n = 14
    for k in range(n + 1):
        t = k / n
        # geniş taban, incelen gövde, boyun
        rr = r * (1.0 - 0.55 * t ** 0.8) * (1 + 0.25 * (1 - t) ** 3)
        prof.append((h * t, rr, TUFF))
    if cap:
        neck = prof[-1][1]
        ch = r * 0.9
        for k, (dz, rr) in enumerate([(0.02, neck * 1.05), (0.15, neck * 1.9), (0.45, neck * 2.1), (0.8, neck * 1.6), (1.0, neck * 0.5)]):
            prof.append((h + ch * dz, rr, CAP))
    ob = lathe(f'baca{seed}', prof, groove=0.06, grooves=rnd.randint(7, 12), seed=seed, coll=coll)
    ob.location = (x, y, 0)
    ob.rotation_euler.z = rnd.random() * 6.28
    # mağara pencereleri: kameraya bakan yüzde koyu oval yüzler
    for c in range(caves):
        zc = h * rnd.uniform(0.25, 0.65)
        cave = bpy.data.meshes.new(f'cave{seed}{c}')
        cob = bpy.data.objects.new(f'cave{seed}{c}', cave)
        bm = bmesh.new()
        bmesh.ops.create_circle(bm, cap_ends=True, segments=10, radius=r * rnd.uniform(0.09, 0.14))
        bm.to_mesh(cave)
        bm.free()
        cave.materials.append(mat(CAVE))
        coll.objects.link(cob)
        ang = math.radians(rnd.uniform(-60, 30)) - math.pi / 2
        rr = r * (1.0 - 0.55 * (zc / h) ** 0.8) * 1.04
        cob.location = (x + rr * math.cos(ang), y + rr * math.sin(ang), zc)
        cob.rotation_euler = (math.pi / 2, 0, ang + math.pi / 2)
        cob.scale = (0.8, 1.3, 1)
    return ob


def ground(coll, w, d, seed, m=GROUND, z=0.0, rough=0.08, fine=0.0, sub=(120, 40)):
    bpy.ops.mesh.primitive_grid_add(x_subdivisions=sub[0], y_subdivisions=sub[1], size=1)
    ob = bpy.context.active_object
    bpy.context.scene.collection.objects.unlink(ob)
    coll.objects.link(ob)
    ob.scale = (w, d, 1)
    ob.location = (0, d / 2 - 0.5, z)
    rnd = random.Random(seed)
    ph = [rnd.random() * 6 for _ in range(4)]
    for v in ob.data.vertices:
        x, y = v.co.x * w, v.co.y * d
        v.co.z = rough * (math.sin(x * 0.7 + ph[0]) + 0.5 * math.sin(x * 2.3 + y * 1.3 + ph[1]) + 0.3 * math.sin(y * 3 + ph[2])) * (0.3 + v.co.y + 0.5)
        if fine:
            v.co.z += fine * (math.sin(x * 9.1 + y * 4.3 + ph[3]) * math.sin(x * 5.7 - y * 7.9) + 0.6 * math.sin(x * 17.3 + y * 13.1) * math.sin(y * 11.7 - x * 3.1))
    ob.data.materials.append(mat(m))
    for p in ob.data.polygons:
        p.use_smooth = True
    return ob


def rock(coll, x, y, s, seed):
    bpy.ops.mesh.primitive_ico_sphere_add(subdivisions=2, radius=s)
    ob = bpy.context.active_object
    bpy.context.scene.collection.objects.unlink(ob)
    coll.objects.link(ob)
    rnd = random.Random(seed)
    for v in ob.data.vertices:
        v.co *= 1 + rnd.uniform(-0.18, 0.18)
    ob.location = (x, y, s * 0.3)
    ob.scale = (1.3, 1.0, 0.7)
    ob.data.materials.append(mat(ROCK))
    return ob


def cam(scn, width_m, cx, cz, pitch_deg):
    c = bpy.data.objects.get('Kam')
    if c is None:
        c = bpy.data.objects.new('Kam', bpy.data.cameras.new('Kam'))
        scn.collection.objects.link(c)
    c.data.type = 'ORTHO'
    c.data.ortho_scale = width_m
    c.data.clip_end = 500
    p = math.radians(pitch_deg)
    c.rotation_euler = (math.pi / 2 - p, 0, 0)
    c.location = (cx, -120 * math.cos(p), cz + 120 * math.sin(p))
    scn.camera = c
    return c


def render_layer(scn, colls, show, w, h, tag, pal=PAL, light=L):
    for c in colls.values():
        c.hide_render = True
    for name in show:
        colls[name].hide_render = False
    scn.render.resolution_x, scn.render.resolution_y = w * SSR, h * SSR
    os.makedirs(TMP, exist_ok=True)
    exr = f'{TMP}/{tag}.exr'
    scn.render.filepath = exr
    bpy.ops.render.render(write_still=True)
    im = shade_smooth(exr, pal, light) if HD else shade(exr, pal, light)
    if SSR > 1:
        im = _down(im, SSR)
    return im


def shade(exr, pal, light):
    ch = toon.read_exr(exr)
    alpha = toon.get(ch, 'Combined')[..., 3] > 0.5
    n = np.stack([toon.get(ch, 'Normal.X'), toon.get(ch, 'Normal.Y'), toon.get(ch, 'Normal.Z')], axis=-1)
    nn = n / np.maximum(np.linalg.norm(n, axis=-1, keepdims=True), 1e-6)
    depth = toon.get(ch, 'Depth.Z')
    m = np.rint(toon.get(ch, 'Material Index.X')).astype(int)
    m[~alpha] = 0
    d = nn @ light
    band = np.full(alpha.shape, 2)
    band[d > 0.5] = 1
    band[d > 0.82] = 0
    band[d < 0.12] = 3
    k = toon._curvature(nn, alpha)
    band[alpha & (k < -0.12) & (band < 3)] += 1
    band = toon._despeckle(band, alpha, m)
    img = np.zeros(alpha.shape + (4,), dtype=np.uint8)
    rgb = {kk: np.array([toon.hex_rgb(c) for c in v], dtype=np.uint8) for kk, v in pal.items()}
    for mi, cols in rgb.items():
        sel = alpha & (m == mi)
        img[sel, :3] = cols[band[sel]]
        img[sel, 3] = 255
    edge = alpha & ~(toon._shift(alpha, 0, 1) & toon._shift(alpha, 0, -1) & toon._shift(alpha, 1, 0) & toon._shift(alpha, -1, 0))
    dz = np.zeros(alpha.shape, dtype=bool)
    for dy, dx in ((0, 1), (0, -1), (1, 0), (-1, 0)):
        dz |= alpha & toon._shift(alpha, dy, dx) & (toon._shiftv(depth, dy, dx) - depth > 1.2)
    line = edge | dz
    for mi, cols in rgb.items():
        sel = line & (m == mi)
        img[sel, :3] = cols[4] if mi not in (FAR,) else cols[3]
    return Image.fromarray(img, 'RGBA')


def _down(im, f):
    a = np.asarray(im).astype(np.float32) / 255
    pm = a.copy()
    pm[..., :3] *= pm[..., 3:4]
    small = Image.fromarray((pm * 255).astype(np.uint8), 'RGBA').resize((im.width // f, im.height // f), Image.LANCZOS)
    b = np.asarray(small).astype(np.float32) / 255
    out = b.copy()
    out[..., :3] = np.where(b[..., 3:4] > 1e-3, b[..., :3] / np.maximum(b[..., 3:4], 1e-3), 0)
    return Image.fromarray((np.clip(out, 0, 1) * 255).astype(np.uint8), 'RGBA')


def _ss(e0, e1, x):
    t = np.clip((x - e0) / (e1 - e0), 0, 1)
    return t * t * (3 - 2 * t)


def shade_smooth(exr, pal, light):
    """HD sahne: yumuşak geçişli ışık bantları, ince koyu çizgi; renk paletin orta tonundan."""
    ch = toon.read_exr(exr)
    alpha = toon.get(ch, 'Combined')[..., 3] > 0.5
    n = np.stack([toon.get(ch, 'Normal.X'), toon.get(ch, 'Normal.Y'), toon.get(ch, 'Normal.Z')], axis=-1)
    nn = n / np.maximum(np.linalg.norm(n, axis=-1, keepdims=True), 1e-6)
    depth = toon.get(ch, 'Depth.Z')
    m = np.rint(toon.get(ch, 'Material Index.X')).astype(int)
    m[~alpha] = 0
    d = nn @ light
    t = 0.3 * _ss(-0.1, 0.12, d) + 0.35 * _ss(0.35, 0.55, d) + 0.35 * _ss(0.75, 0.9, d)
    img = np.zeros(alpha.shape + (4,), dtype=np.float32)
    for mi, cols in pal.items():
        c = np.array([toon.hex_rgb(x) for x in cols], dtype=np.float32) / 255
        sel = alpha & (m == mi)
        if not sel.any():
            continue
        tt = t[sel][:, None]
        # gölge (3) → orta (2) → açık (1) → vurgu (0) arasında yumuşak geçiş
        col = np.where(tt < 0.5, c[3] + (c[2] - c[3]) * (tt / 0.5), c[2] + (c[1] - c[2]) * ((tt - 0.5) / 0.35))
        col = np.where(tt > 0.85, c[1] + (c[0] - c[1]) * ((tt - 0.85) / 0.15), col)
        img[sel, :3] = col
        img[sel, 3] = 1
    edge = alpha & ~(toon._shift(alpha, 0, 1) & toon._shift(alpha, 0, -1) & toon._shift(alpha, 1, 0) & toon._shift(alpha, -1, 0))
    dz = np.zeros(alpha.shape, dtype=bool)
    for dy, dx in ((0, 1), (0, -1), (1, 0), (-1, 0)):
        dz |= alpha & toon._shift(alpha, dy, dx) & (toon._shiftv(depth, dy, dx) - depth > 1.2)
    line = edge | dz
    for mi, cols in pal.items():
        sel = line & (m == mi)
        img[sel, :3] = np.array(toon.hex_rgb(cols[4] if mi != FAR else cols[3]), dtype=np.float32) / 255
    return Image.fromarray((img * 255).astype(np.uint8), 'RGBA')


def sky_smooth():
    W, H = 1040 * K, SH * K
    stops = [(0, (46, 44, 104)), (0.45, (150, 96, 150)), (0.78, (250, 170, 120)), (1.0, (255, 214, 160))]
    y = np.linspace(0, 1, H) / 0.86
    y = np.clip(y, 0, 1)
    col = np.zeros((H, 3))
    for (a, ca), (b, cb) in zip(stops, stops[1:]):
        sel = (y >= a) & (y <= b)
        q = ((y[sel] - a) / (b - a))[:, None]
        col[sel] = np.array(ca) + (np.array(cb) - np.array(ca)) * q
    img = np.repeat(col[:, None, :], W, axis=1)
    yy, xx = np.mgrid[0:H, 0:W]
    cx, cy, r = 700 * K, int(H * 0.55), 40 * K
    dd = np.hypot(xx - cx, yy - cy)
    glow = np.clip(1 - (dd - r) / (60 * K), 0, 1)[..., None] * 0.45
    img = img * (1 - glow) + np.array([255, 230, 170]) * glow
    img[dd < r] = (255, 240, 200)
    return Image.fromarray(img.astype(np.uint8), 'RGB')


def cloud_smooth(w, h, seed):
    """Yumuşak çizgi film bulutu: kenarlar görüntü içinde kalır, alt kenar düz ama yumuşak."""
    s = 4
    W, Hh = w * K * s, h * K * s
    rnd = random.Random(seed)
    yy, xx = np.mgrid[0:Hh, 0:W]
    a = np.zeros((Hh, W), bool)
    for _ in range(9):
        rx, ry = rnd.uniform(0.10, 0.2) * W, rnd.uniform(0.25, 0.42) * Hh
        cx = rnd.uniform(rx + 0.02 * W, W - rx - 0.02 * W)
        cy = rnd.uniform(max(ry + 0.04 * Hh, 0.45 * Hh), 0.72 * Hh)
        a |= ((xx - cx) / rx) ** 2 + ((yy - cy) / ry) ** 2 < 1
    # alt kenar: düz taban, 6 piksellik yumuşak geçiş
    base = 0.8 * Hh
    fade = np.clip((base - yy) / (6 * K * s), 0, 1)
    img = np.zeros((Hh, W, 4), np.float32)
    shade_y = yy / Hh
    top = np.array([255, 240, 222]) / 255
    bot = np.array([196, 136, 160]) / 255
    t = np.clip((shade_y - 0.3) / 0.5, 0, 1)[..., None]
    img[..., :3] = top * (1 - t) + bot * t
    img[..., 3] = a * fade * 0.96
    im = Image.fromarray((img * 255).astype(np.uint8), 'RGBA')
    return _down(im, s)


def sky():
    """Gün doğumu: mor-laciverdden turuncuya, Bayer titreşimli bantlar, birkaç piksel bulut."""
    W, H = 1040, SH
    top = np.array([46, 44, 104], float)
    mid = np.array([150, 96, 150], float)
    low = np.array([250, 170, 120], float)
    hor = np.array([255, 214, 160], float)
    bayer = np.array([[0, 8, 2, 10], [12, 4, 14, 6], [3, 11, 1, 9], [15, 7, 13, 5]]) / 16.0
    stops = [(0, top), (0.45, mid), (0.78, low), (1.0, hor)]
    levels = 14
    img = np.zeros((H, W, 3), np.uint8)
    for y in range(H):
        t = y / (H * 0.86)
        t = min(1.0, t)
        for (a, ca), (b, cb) in zip(stops, stops[1:]):
            if a <= t <= b:
                q = (t - a) / (b - a)
                break
        band = t * levels
        lo, frac = int(band), band - int(band)
        for x in range(W):
            tt = (lo + (1 if frac > bayer[y % 4, x % 4] else 0)) / levels
            tt = min(1.0, tt)
            for (a, ca), (b, cb) in zip(stops, stops[1:]):
                if a <= tt <= b:
                    qq = (tt - a) / (b - a)
                    img[y, x] = (ca + (cb - ca) * qq).astype(np.uint8)
                    break
    # güneş: ufukta yarım disk
    cx, cy, r = 700, int(H * 0.55), 40
    yy, xx = np.mgrid[0:H, 0:W]
    dd = np.hypot(xx - cx, yy - cy)
    img[dd < r + 10] = (img[dd < r + 10] * 0.6 + np.array([255, 230, 170]) * 0.4).astype(np.uint8)
    img[dd < r] = (255, 240, 200)
    return Image.fromarray(img, 'RGB')


def cloud(w, h, seed):
    rnd = random.Random(seed)
    a = np.zeros((h, w), bool)
    yy, xx = np.mgrid[0:h, 0:w]
    for _ in range(9):
        cx, cy = rnd.uniform(0.15, 0.85) * w, rnd.uniform(0.45, 0.8) * h
        rx, ry = rnd.uniform(0.12, 0.25) * w, rnd.uniform(0.25, 0.45) * h
        a |= ((xx - cx) / rx) ** 2 + ((yy - cy) / ry) ** 2 < 1
    a[int(h * 0.82) :, :] = False
    img = np.zeros((h, w, 4), np.uint8)
    lit = a & ~np.roll(a, 3, axis=0)
    img[a] = (238, 170, 170, 255)
    img[a & (yy < h * 0.6)] = (255, 214, 190, 255)
    img[lit] = (255, 236, 214, 255)
    shadow = a & ~np.roll(a, -3, axis=0)
    img[shadow] = (190, 128, 150, 255)
    return Image.fromarray(img, 'RGBA')


def main():
    os.makedirs(OUT, exist_ok=True)
    scn = reset()
    colls = {}
    for name in ('far', 'mid', 'near', 'balon'):
        c = bpy.data.collections.new(name)
        scn.collection.children.link(c)
        colls[name] = c

    # uzak: Erciyes benzeri dağ + uzak baca kümesi (tek ton grubu FAR)
    mtn = ground(colls['far'], 220, 60, 21, m=FAR, z=0, rough=0.0, sub=(220, 40))
    mtn.location.y = 175
    mtn.data.materials.append(mat(SNOW))
    for v in mtn.data.vertices:
        x = v.co.x * 220
        yy = v.co.y
        hgt = 15 * math.exp(-((x + 25) / 30) ** 2) + 8 * math.exp(-((x - 30) / 20) ** 2) + 3 * math.exp(-((x + 80) / 30) ** 2) + 2.5
        hgt += 0.6 * math.sin(x * 0.31) + 0.35 * math.sin(x * 0.83 + 1.3)
        v.co.z = hgt * min(1.0, max(0.0, (0.5 - yy) * 1.4))
    for f in mtn.data.polygons:
        f.material_index = 1 if f.center.z > 11.5 else 0
    for i in range(16):
        x = -48 + i * 6.4 + random.Random(i).uniform(-2, 2)
        ob = chimney(x, 90 + random.Random(i + 9).uniform(0, 10), random.Random(i).uniform(5, 11), random.Random(i).uniform(1.2, 2.2), 100 + i, colls['far'], cap=i % 3 == 0, caves=0)
        ob.data.materials[0] = mat(FAR)
        if len(ob.data.materials) > 1:
            ob.data.materials[1] = mat(FAR)

    # orta: baca kümesi
    rnd = random.Random(7)
    xs = [-27, -22.5, -10.5, -6.5, 5.5, 9.5, 13.5, 18, 22.5, 27]
    for i, x in enumerate(xs):
        h = rnd.uniform(5.5, 12.5)
        chimney(x + rnd.uniform(-1, 1), 34 + rnd.uniform(-4, 8), h, rnd.uniform(1.2, 2.4), 200 + i, colls['mid'], cap=rnd.random() < 0.6, caves=rnd.randint(1, 3))
    # Uçhisar benzeri kale kayası: geniş, çok pencereli
    castle = []
    for k in range(13):
        t = k / 12
        castle.append((14 * t, 6.5 * (1 - 0.45 * t ** 1.4) * (1 + 0.15 * (1 - t) ** 2), TUFF))
    castle.append((14.6, 1.8, TUFF))
    cb = lathe('kale', castle, seg=56, groove=0.05, grooves=17, seed=77, coll=colls['mid'])
    cb.location = (-16.5, 48, 0)
    for c in range(14):
        zc = 1.5 + (c % 7) * 1.7
        ang = math.radians(-120 + (c * 37) % 70)
        r = 6.5 * (1 - 0.45 * (zc / 14) ** 1.4) * 1.02
        cv = bpy.data.objects.new(f'kp{c}', bpy.data.meshes.new(f'kp{c}'))
        bm = bmesh.new()
        bmesh.ops.create_circle(bm, cap_ends=True, segments=8, radius=0.32)
        bm.to_mesh(cv.data)
        bm.free()
        cv.data.materials.append(mat(CAVE))
        colls['mid'].objects.link(cv)
        cv.location = (-16.5 + r * math.cos(ang), 48 + r * math.sin(ang), zc)
        cv.rotation_euler = (math.pi / 2, 0, ang + math.pi / 2)
        cv.scale = (0.8, 1.4, 1)
    # kavaklar
    for i in range(9):
        bpy.ops.mesh.primitive_uv_sphere_add(segments=12, ring_count=10, radius=1)
        t = bpy.context.active_object
        scn.collection.objects.unlink(t)
        colls['mid'].objects.link(t)
        t.scale = (0.55, 0.55, rnd.uniform(1.8, 2.6))
        t.location = (rnd.uniform(-8, 6) + (i % 3) * 0.9, 26 + rnd.uniform(0, 4), t.scale.z * 0.9)
        t.data.materials.append(mat(POPLAR))
        for p in t.data.polygons:
            p.use_smooth = True
    ground(colls['mid'], 90, 40, 5, z=0, rough=0.35, fine=0.05, sub=(200, 60)).location.y = 30

    # yakın: dövüş zemini + kenarlarda alçak kaya/bacalar
    g = ground(colls['near'], 16, 7.5, 11, z=0, rough=0.03, fine=0.012, sub=(420, 200))
    g.location.y = 1.25
    pr = random.Random(5)
    for i in range(70):
        x, y = pr.uniform(-8, 8), pr.uniform(-0.6, 5)
        bpy.ops.mesh.primitive_ico_sphere_add(subdivisions=1, radius=pr.uniform(0.025, 0.06), location=(x, y, 0.01))
        pb = bpy.context.active_object
        scn.collection.objects.unlink(pb)
        colls['near'].objects.link(pb)
        pb.scale.z = 0.6
        pb.data.materials.append(mat(ROCK))
    for i in range(18):
        x, y = pr.uniform(-8, 8), pr.uniform(3.0, 5.2)
        for j in range(5):
            bpy.ops.mesh.primitive_cone_add(vertices=5, radius1=0.035, depth=pr.uniform(0.07, 0.15), location=(x + pr.uniform(-0.12, 0.12), y + pr.uniform(-0.05, 0.05), 0.08))
            gb = bpy.context.active_object
            scn.collection.objects.unlink(gb)
            colls['near'].objects.link(gb)
            gb.rotation_euler = (pr.uniform(-0.4, 0.4), pr.uniform(-0.4, 0.4), 0)
            gb.data.materials.append(mat(GRASS))
    for i, (x, y, s) in enumerate([(-5.6, 3.2, 0.35), (-4.9, 4.0, 0.22), (4.6, 3.6, 0.3), (5.5, 2.8, 0.2), (-1.5, 5.2, 0.18), (2.2, 5.0, 0.24)]):
        rock(colls['near'], x, y, s, 300 + i)
    chimney(-6.4, 6.5, 3.2, 0.75, 400, colls['near'], cap=True, caves=1)
    chimney(6.2, 6.8, 3.8, 0.85, 401, colls['near'], cap=True, caves=2)

    layers = {}
    # katman piksel yoğunlukları ve paralaks oranları
    # yakın: 1 m = 121 px (karakterle aynı); zemin çizgisi FLOOR_Y
    specs = [
        ('far', 0.22, 9.0, 18, 2.0),
        ('mid', 0.5, 20.0, 9, 1.0),
        ('near', 1.0, 121.0, 0.9, 10.0),
    ]
    for name, par, ppm, cz, pitch in specs:
        w = int(SW + (STAGE_W - SW) * par)
        width_m = w / ppm
        w *= K
        if name == 'near':
            # zemin y=0 ekranda FLOOR_Y'ye otursun: kamerayı ortala
            cz = (FLOOR_Y - SH / 2) / ppm / math.cos(math.radians(pitch))
        cam(scn, width_m, 0, cz, pitch)
        im = render_layer(scn, colls, [name], w, SH * K, name)
        layers[name] = (im, par)
        im.save(f'{OUT}/sahne_{name}.png', optimize=True)
        print(name, w)

    (sky_smooth() if HD else sky()).save(f'{OUT}/sahne_gok.png', optimize=True)
    for i, (w, h) in enumerate([(220, 70), (160, 50), (260, 80)]):
        (cloud_smooth(w, h, i) if HD else cloud(w, h, i)).save(f'{OUT}/bulut_{i}.png')

    # balon: gözyaşı biçimli küre + dikey şeritler + sepet
    for c in colls.values():
        c.hide_render = True
    prof = []
    for k in range(25):
        t = k / 24
        a = math.pi * t
        r = math.sin(a) * (1.0 + 0.25 * math.sin(a)) * (0.55 + 0.45 * t)
        prof.append((t * 2.4, max(r, 0.18 if k == 0 else r), B1))
    b = lathe('balon', prof, seg=24, groove=0.02, grooves=12, seed=1, coll=colls['balon'])
    b.data.materials.append(mat(B2))
    for f in b.data.polygons:
        ang = math.atan2(f.center.y, f.center.x)
        f.material_index = 1 if int((ang + math.pi) / (2 * math.pi) * 12) % 2 else 0
    bpy.ops.mesh.primitive_cube_add(size=0.3, location=(0, 0, -0.35))
    bk = bpy.context.active_object
    scn.collection.objects.unlink(bk)
    colls['balon'].objects.link(bk)
    bk.data.materials.append(mat(BASKET))
    balloons = {}
    for size in (72, 44, 26):
        for cname, pc in BALLOON_COLORS.items():
            pal = {**PAL, **pc}
            cam(scn, 3.4, 0, 1.0, 3)
            im = render_layer(scn, colls, ['balon'], size * K, int(size * 1.2) * K, f'balon{size}{cname}', pal=pal)
            fn = f'balon_{cname}_{size}.png'
            im.save(f'{OUT}/{fn}')
            balloons.setdefault(str(size), []).append(fn)
    json.dump(
        {
            'floorY': FLOOR_Y * K,
            'stageW': STAGE_W * K,
            'layers': [
                {'img': 'sahne_gok.png', 'par': 0.08},
                {'img': 'sahne_far.png', 'par': 0.22},
                {'img': 'sahne_mid.png', 'par': 0.5},
                {'img': 'sahne_near.png', 'par': 1.0},
            ],
            'balloons': balloons,
            'clouds': [f'bulut_{i}.png' for i in range(3)],
        },
        open(f'{OUT}/sahne.json', 'w'),
    )


if __name__ == '__main__':
    main()
