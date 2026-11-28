"""MakeHuman (CC0) taban örgüsünden prototip pehlivan: vücut + kıspet + saç + göz, iskelet ve ağırlıklar.

Çalıştır: .venv313/bin/python pipeline/build_body.py
Çıktı: pipeline/out/pehlivan.blend
"""

import json
import math
import os
import sys
from collections import defaultdict

import bpy
import numpy as np
from mathutils import Matrix, Vector

MH = '/home/claude/kanit/mh/makehuman/data'
OUT = '/home/claude/kanit/pipeline/out/pehlivan.blend'

# ---- Vücut ayarları (MakeHuman makro değerleri, 0..1) ----
MUSCLE = 1.0
WEIGHT = 0.72
HEIGHT = 0.55
PROPORTION = 1.0
RACE = {'caucasian': 0.8, 'asian': 0.1, 'african': 0.1}
EXTRA = {  # ek hedefler: dosya → ağırlık
    'torso/torso-vshape-incr.target': 1.0,
    'torso/torso-scale-horiz-incr.target': 0.55,
    'torso/torso-scale-depth-incr.target': 0.3,
    'torso/torso-muscle-pectoral-incr.target': 1.0,
    'torso/torso-muscle-dorsi-incr.target': 1.0,
    'neck/neck-scale-horiz-incr.target': 1.0,
    'neck/neck-scale-depth-incr.target': 0.6,
    'stomach/stomach-tone-incr.target': 0.6,
    'armslegs/l-upperarm-muscle-incr.target': 1.0,
    'armslegs/r-upperarm-muscle-incr.target': 1.0,
    'armslegs/l-upperarm-scale-horiz-incr.target': 0.4,
    'armslegs/r-upperarm-scale-horiz-incr.target': 0.4,
    'armslegs/l-lowerarm-muscle-incr.target': 0.8,
    'armslegs/r-lowerarm-muscle-incr.target': 0.8,
    'armslegs/l-upperleg-muscle-incr.target': 0.8,
    'armslegs/r-upperleg-muscle-incr.target': 0.8,
    'armslegs/l-lowerleg-muscle-incr.target': 0.8,
    'armslegs/r-lowerleg-muscle-incr.target': 0.8,
}


def read_obj(path):
    verts = []
    faces = defaultdict(list)
    grp = None
    for line in open(path):
        if line.startswith('v '):
            verts.append([float(x) for x in line.split()[1:4]])
        elif line.startswith('g '):
            grp = line.split()[1]
        elif line.startswith('f '):
            faces[grp].append([int(t.split('/')[0]) - 1 for t in line.split()[1:]])
    return np.array(verts, dtype=np.float64), faces


def apply_target(v, rel, w):
    if w == 0:
        return
    p = os.path.join(MH, 'targets', rel)
    if not os.path.exists(p):
        print('eksik hedef', rel)
        return
    for line in open(p):
        if not line.strip() or line.startswith('#'):
            continue
        a = line.split()
        v[int(a[0])] += w * np.array([float(a[1]), float(a[2]), float(a[3])])


def tri(x):
    """0..1 değeri min/average/max ağırlıklarına böler."""
    if x < 0.5:
        return {'min': (0.5 - x) * 2, 'average': 1 - (0.5 - x) * 2, 'max': 0.0}
    return {'min': 0.0, 'average': 1 - (x - 0.5) * 2, 'max': (x - 0.5) * 2}


def build_vertices():
    v, faces = read_obj(os.path.join(MH, '3dobjs/base.obj'))
    mw, ww = tri(MUSCLE), tri(WEIGHT)
    for m, a in mw.items():
        for w, b in ww.items():
            k = a * b
            apply_target(v, f'macrodetails/universal-male-young-{m}muscle-{w}weight.target', k)
            apply_target(v, f'macrodetails/height/male-young-{m}muscle-{w}weight-maxheight.target', k * max(0, HEIGHT - 0.5) * 2)
            apply_target(v, f'macrodetails/height/male-young-{m}muscle-{w}weight-minheight.target', k * max(0, 0.5 - HEIGHT) * 2)
            apply_target(v, f'macrodetails/proportions/male-young-{m}muscle-{w}weight-idealproportions.target', k * PROPORTION)
    for race, r in RACE.items():
        apply_target(v, f'macrodetails/{race}-male-young.target', r)
    for rel, w in EXTRA.items():
        apply_target(v, rel, w)
    return v, faces


def to_blender(p):
    # MakeHuman: Y yukarı, desimetre → Blender: Z yukarı, metre
    return Vector((p[0] * 0.1, -p[2] * 0.1, p[1] * 0.1))


def make_mesh(name, verts_bl, face_lists, weights):
    used = sorted({i for f in face_lists for i in f})
    remap = {old: new for new, old in enumerate(used)}
    me = bpy.data.meshes.new(name)
    me.from_pydata([verts_bl[i] for i in used], [], [[remap[i] for i in f] for f in face_lists])
    me.update()
    ob = bpy.data.objects.new(name, me)
    bpy.context.scene.collection.objects.link(ob)
    for bone, lst in weights.items():
        vg = None
        for vi, w in lst:
            if vi in remap:
                if vg is None:
                    vg = ob.vertex_groups.new(name=bone)
                vg.add([remap[vi]], w, 'REPLACE')
    for p in me.polygons:
        p.use_smooth = True
    return ob, remap


def build_armature(v):
    sk = json.load(open(os.path.join(MH, 'rigs/default.mhskel')))
    jpos = {name: to_blender(v[idx].mean(axis=0)) for name, idx in sk['joints'].items()}

    def jp(ref):
        return jpos[ref]

    arm = bpy.data.armatures.new('Rig')
    ob = bpy.data.objects.new('Rig', arm)
    bpy.context.scene.collection.objects.link(ob)
    bpy.context.view_layer.objects.active = ob
    bpy.ops.object.mode_set(mode='EDIT')
    eb = {}
    for name, b in sk['bones'].items():
        e = arm.edit_bones.new(name)
        e.head = jp(b['head'])
        e.tail = jp(b['tail'])
        if (e.tail - e.head).length < 1e-4:
            e.tail = e.head + Vector((0, 0, 0.01))
        plane = sk['planes'].get(b['rotation_plane'])
        if plane:
            a, c, d = (jp(x) for x in plane)
            n = (c - a).cross(d - c)
            if n.length > 1e-6:
                e.align_roll(n.normalized())
        eb[name] = e
    for name, b in sk['bones'].items():
        if b['parent']:
            eb[name].parent = eb[b['parent']]
            if (eb[name].head - eb[b['parent']].tail).length < 1e-4:
                eb[name].use_connect = True
    bpy.ops.object.mode_set(mode='OBJECT')
    return ob


def dominant_bones(weights, n):
    best = [None] * n
    bw = [0.0] * n
    for bone, lst in weights.items():
        for vi, w in lst:
            if w > bw[vi]:
                bw[vi] = w
                best[vi] = bone
    return best


LOWER = ('root', 'spine05', 'pelvis', 'upperleg', 'lowerleg')


def pants_faces(v, tights, dom, sk_joint):
    """Tayt yardımcısından kıspet: belden baldır ortasına; kollara ait yüzler hariç."""
    ys = v[:, 1]
    knee = sk_joint('lowerleg01.L____head')[1]
    ankle = sk_joint('foot.L____head')[1]
    waist = sk_joint('spine05____tail')[1]
    cut = knee - (knee - ankle) * 0.38  # dizin biraz altı
    out = []
    for f in tights:
        if not all(dom[i] and dom[i].startswith(LOWER) for i in f):
            continue
        y = ys[f].mean()
        if cut < y < waist:
            out.append(f)
    return out


def hair_faces(v, hair, sk_joint):
    """Uzun saç yardımcısından kısa saç: kaş çizgisinin üstü, ensede biraz aşağısı."""
    eye = sk_joint('eye.L____head')
    brow = eye[1] + 0.25  # desimetre
    nape = eye[1] - 0.35
    out = []
    for f in hair:
        y = v[f, 1].mean()
        z = v[f, 2].mean()  # +z ön
        front = z > eye[2] - 0.6
        if y > brow or (not front and y > nape):
            out.append(f)
    return out


def face_regions(v, body, sk_joint):
    """Kaş yüzleri (vücut içinde malzeme) ve bıyık kabuğu için yüz listeleri."""
    eye = sk_joint('eye.L____head')
    cx = eye[0] - 0.31
    brows, stache = [], []
    for fi, f in enumerate(body):
        p = v[f]
        c = p.mean(axis=0) - np.array([cx, eye[1], eye[2]])
        n = np.cross(p[1] - p[0], p[2] - p[0])
        if np.linalg.norm(n) < 1e-9:
            continue
        n = n / np.linalg.norm(n)
        if n[2] < 0.25 or c[2] < -0.25:
            continue
        ax = abs(c[0])
        if 0.08 < ax < 0.56 and 0.08 < c[1] < 0.2 + 0.05 * (ax > 0.4):
            brows.append(fi)
        elif 0.14 < ax < 0.46 and -0.05 < c[1] < 0.04 and c[2] > -0.12:
            brows.append(fi)  # göz yarığı: bu boyda 1-2 koyu piksel
        side = ax > 0.24
        if ax < 0.46 and (-0.64 < c[1] < -0.44 or (side and -0.8 < c[1] < -0.44)):
            stache.append(f)
    return brows, stache


def main():
    for o in list(bpy.data.objects):
        bpy.data.objects.remove(o)
    v, faces = build_vertices()
    v[:, 1] -= v[:13380, 1].min()  # tabanlar y=0'da
    weights = json.load(open(os.path.join(MH, 'rigs/default_weights.mhw')))['weights']
    rig = build_armature(v)

    # kıspet deri kalınlığı: tayt noktalarını normal yönünde biraz dışarı it (vücuda göre)
    vb = [to_blender(p) for p in v]
    sk = json.load(open(os.path.join(MH, 'rigs/default.mhskel')))

    def sk_joint(name):
        return v[sk['joints'][name]].mean(axis=0)

    dom = dominant_bones(weights, len(v))
    brows, stache = face_regions(v, faces['body'], sk_joint)
    parts = {
        'Body': faces['body'],
        'Mustache': stache,
        'Pants': pants_faces(v, faces['helper-tights'], dom, sk_joint),
        'Hair': hair_faces(v, faces['helper-hair'], sk_joint),
        'Eyes': faces['helper-l-eye'] + faces['helper-r-eye'],
    }
    obs = {}
    for name, fl in parts.items():
        ob, _ = make_mesh(name, vb, fl, weights)
        ob.parent = rig
        mod = ob.modifiers.new('Armature', 'ARMATURE')
        mod.object = rig
        obs[name] = ob

    # kıspet bol dursun: uyluk ortasında en geniş, bel ve baldırda dar
    pants = obs['Pants']
    zs = np.array([vx.co.z for vx in pants.data.vertices])
    lo, hi = zs.min(), zs.max()
    vg = pants.vertex_groups.new(name='bol')
    for vx, z in zip(pants.data.vertices, zs):
        t = (z - lo) / (hi - lo)
        w = math.sin(math.pi * min(1.0, max(0.0, (t - 0.05) / 0.85))) ** 0.7
        vg.add([vx.index], float(w), 'REPLACE')
    for name, amt, group in (('Pants', 0.012, ''), ('Pants', 0.022, 'bol'), ('Hair', 0.010, ''), ('Mustache', 0.005, '')):
        sol = obs[name].modifiers.new('Kalinlik', 'DISPLACE')
        sol.strength = amt
        sol.mid_level = 0.0
        sol.vertex_group = group
        obs[name].modifiers.move(len(obs[name].modifiers) - 1, 0)

    for name, ob in obs.items():
        mat = bpy.data.materials.new(name)
        ob.data.materials.append(mat)
    brow_mat = bpy.data.materials.new('Brow')
    obs['Body'].data.materials.append(brow_mat)
    _, remap = None, None
    body_polys = obs['Body'].data.polygons
    for fi in brows:
        body_polys[fi].material_index = 1
    bpy.ops.wm.save_as_mainfile(filepath=OUT)
    h = max(p.z for p in vb[:13380]) - min(p.z for p in vb[:13380])
    print('boy (m):', round(h, 3), 'kemik:', len(rig.data.bones))


main()
