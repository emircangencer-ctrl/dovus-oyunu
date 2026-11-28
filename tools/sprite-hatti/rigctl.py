"""Poz kontrolü: el/ayak hedefleri (IK), dirsek/diz yönleri, kalça, omurga, baş, yumruk.

Karakter uzayı (rig nesnesinin yerel uzayı): ileri = -Y, sol = +X, yukarı = +Z, metre.
Pozlar sözlükle tanımlanır; kareler arası geçiş interp() ile yapılır.
"""

import math

import bpy
from mathutils import Euler, Vector

FWD = Vector((0, -1, 0))
LEFT = Vector((1, 0, 0))
UP = Vector((0, 0, 1))

FINGERS = [f'finger{i}-{j}' for i in range(1, 6) for j in range(1, 4)]
SPINE = ['spine05', 'spine04', 'spine03', 'spine02', 'spine01']


def cs(f, l, u):
    """Karakter uzayında nokta: ileri, sol, yukarı."""
    return FWD * f + LEFT * l + UP * u


def _empty(name, rig):
    e = bpy.data.objects.get(name)
    if e is None:
        e = bpy.data.objects.new(name, None)
        bpy.context.scene.collection.objects.link(e)
        e.parent = rig
    return e


def setup(rig):
    """IK zincirlerini ve hedef boşlukları bir kez kurar."""
    pb = rig.pose.bones
    rest = {}
    for side in ('L', 'R'):
        hand_t = _empty(f'hand_t.{side}', rig)
        elbow_p = _empty(f'elbow_p.{side}', rig)
        foot_t = _empty(f'foot_t.{side}', rig)
        knee_p = _empty(f'knee_p.{side}', rig)
        foot_r = _empty(f'foot_r.{side}', rig)
        c = pb[f'lowerarm02.{side}'].constraints.new('IK')
        c.target, c.pole_target, c.chain_count = hand_t, elbow_p, 4
        c.pole_angle = math.radians(-90)
        c = pb[f'lowerleg02.{side}'].constraints.new('IK')
        c.target, c.pole_target, c.chain_count = foot_t, knee_p, 4
        c.pole_angle = math.radians(-90)
        c = pb[f'foot.{side}'].constraints.new('COPY_ROTATION')
        c.target = foot_r
        c.mix_mode = 'REPLACE'
        b = rig.data.bones
        rest[f'wrist.{side}'] = b[f'lowerarm02.{side}'].tail_local.copy()
        rest[f'ankle.{side}'] = b[f'lowerleg02.{side}'].tail_local.copy()
        # ayak hedefinin yönü: dinlenme ayak kemiğinin dünya yönü
        foot_r.rotation_mode = 'QUATERNION'
        foot_r.rotation_quaternion = b[f'foot.{side}'].matrix_local.to_quaternion()
        foot_r['rest_q'] = list(foot_r.rotation_quaternion)
    rest['hips'] = rig.data.bones['root'].head_local.copy()
    rig['rest'] = {k: list(v) for k, v in rest.items()}
    return rest


def rest_of(rig, key):
    return Vector(rig['rest'][key])


DEFAULT = {
    'hips': (0.0, 0.0, 0.0),  # kalça kayması (ileri, sol, yukarı)
    'hips_rot': (0.0, 0.0, 0.0),  # kalça: öne eğilme, yana yatma, dönme (derece)
    'spine': (0.0, 0.0, 0.0),  # omurga toplam: öne eğilme, yana, dönme (derece; 5 kemiğe dağıtılır)
    'neck': (0.0, 0.0, 0.0),
    'head': (0.0, 0.0, 0.0),
    'hand.L': None,  # (ileri, sol, yukarı) karakter uzayı; None = dinlenme
    'hand.R': None,
    'elbow.L': (0.0, 0.6, -0.4),  # dirseğin göstereceği yön (kola göre) — karakter uzayı
    'elbow.R': (0.0, -0.6, -0.4),
    'foot.L': None,
    'foot.R': None,
    'knee.L': (1.0, 0.15, 0.0),
    'knee.R': (1.0, -0.15, 0.0),
    'foot_yaw.L': 0.0,
    'foot_yaw.R': 0.0,
    'foot_pitch.L': 0.0,  # + burun yukarı (tekmede taban öne)
    'foot_pitch.R': 0.0,
    'fist.L': 0.0,  # 0 açık el, 1 sıkı yumruk
    'fist.R': 0.0,
    'clav.L': (0.0, 0.0),  # köprücük: öne, yukarı (derece)
    'clav.R': (0.0, 0.0),
    'wrist.L': (0.0, 0.0),  # bilek: bükme, kendi ekseninde dönme (derece); 0,0 = önkolla düz
    'wrist.R': (0.0, 0.0),
    'scale': {'wrist': 1.25, 'foot': 1.12, 'head': 1.08, 'neck01': 1.08},  # çizgi film abartısı
}


def full(p):
    out = dict(DEFAULT)
    out.update(p)
    return out


def _rot_char(pb, rig, euler_deg, order='XYZ'):
    """Kemiği karakter uzayındaki (ileri-sol-yukarı) eksenlere göre döndürür; dinlenme pozuna göre."""
    fwd_tilt, side_tilt, twist = (math.radians(a) for a in euler_deg)
    # ileri eğilme: sol eksen etrafında; yana yatma: ileri eksen; dönme: yukarı eksen
    from mathutils import Matrix

    r = Matrix.Rotation(fwd_tilt, 3, LEFT) @ Matrix.Rotation(side_tilt, 3, FWD) @ Matrix.Rotation(twist, 3, UP)
    rest = pb.bone.matrix_local.to_3x3()
    local = rest.inverted() @ r @ rest
    pb.rotation_mode = 'QUATERNION'
    pb.rotation_quaternion = local.to_quaternion()


def apply(rig, p):
    p = full(p)
    pb = rig.pose.bones
    for b in pb:
        b.rotation_mode = 'QUATERNION'
        b.rotation_quaternion = (1, 0, 0, 0)
        b.location = (0, 0, 0)
    # kalça: root kemiği hem taşınır hem döner
    root = pb['root']
    off = cs(*p['hips'])
    root_rest = root.bone.matrix_local.to_3x3()
    root.location = root_rest.inverted() @ off
    _rot_char(root, rig, p['hips_rot'])
    # omurga: toplam açıyı kemiklere böl (alt kemikler daha az)
    share = [0.1, 0.2, 0.25, 0.25, 0.2]
    for name, k in zip(SPINE, share):
        _rot_char(pb[name], rig, [a * k for a in p['spine']])
    for name, k in (('neck01', 0.4), ('neck02', 0.3), ('neck03', 0.3)):
        _rot_char(pb[name], rig, [a * k for a in p['neck']])
    _rot_char(pb['head'], rig, p['head'])
    for side, sgn in (('L', 1), ('R', -1)):
        fwd, up = p[f'clav.{side}']
        _rot_char(pb[f'clavicle.{side}'], rig, (0, -up * sgn, -fwd * sgn))
        ht = bpy.data.objects[f'hand_t.{side}']
        hand = p[f'hand.{side}']
        ht.location = cs(*hand) if hand is not None else rest_of(rig, f'wrist.{side}')
        ep = bpy.data.objects[f'elbow_p.{side}']
        ep.location = ht.location + cs(*p[f'elbow.{side}']) * 0.5
        ft = bpy.data.objects[f'foot_t.{side}']
        foot = p[f'foot.{side}']
        ft.location = cs(*foot) if foot is not None else rest_of(rig, f'ankle.{side}')
        kp = bpy.data.objects[f'knee_p.{side}']
        kp.location = ft.location + cs(*p[f'knee.{side}']) * 0.6 + UP * 0.45
        fr = bpy.data.objects[f'foot_r.{side}']
        from mathutils import Matrix, Quaternion

        q0 = Quaternion(fr['rest_q'])
        yaw = Matrix.Rotation(math.radians(p[f'foot_yaw.{side}']), 3, UP)
        pitch = Matrix.Rotation(math.radians(p[f'foot_pitch.{side}']), 3, LEFT)
        fr.rotation_quaternion = (yaw @ pitch).to_quaternion() @ q0
        _straight_wrist(rig, side, *p[f'wrist.{side}'])
        f = p[f'fist.{side}']
        for fn in FINGERS:
            b = pb.get(f'{fn}.{side}')
            if b is None:
                continue
            b.rotation_mode = 'XYZ'
            if fn.startswith('finger1'):
                b.rotation_euler = Euler((math.radians(-30 * f), 0, math.radians(40 * f)))
            else:
                ang = (90, 100, 80)[int(fn[-1]) - 1] * f
                b.rotation_euler = Euler((math.radians(ang), 0, 0))
    _apply_scale(rig, p['scale'])
    bpy.context.view_layer.update()


def _straight_wrist(rig, side, bend, twist):
    from mathutils import Matrix, Quaternion

    pb = rig.pose.bones[f'wrist.{side}']
    parent = rig.data.bones[f'lowerarm02.{side}']
    rel = (parent.matrix_local.to_3x3().inverted() @ pb.bone.matrix_local.to_3x3()).to_quaternion()
    tw = Quaternion((rel.w, 0.0, rel.y, 0.0)).normalized()
    extra = Matrix.Rotation(math.radians(bend), 3, 'X').to_quaternion() @ Matrix.Rotation(math.radians(twist), 3, 'Y').to_quaternion()
    pb.rotation_mode = 'QUATERNION'
    pb.rotation_quaternion = rel.inverted() @ tw @ extra


def _apply_scale(rig, sc):
    for b in rig.pose.bones:
        for key, k in sc.items():
            if b.name == key or b.name.startswith(key + '.'):
                b.scale = (k, k, k)


def lerp(a, b, t):
    if a is None or b is None or isinstance(a, dict):
        return b if t >= 0.5 else a
    if isinstance(a, (int, float)):
        return a + (b - a) * t
    return tuple(x + (y - x) * t for x, y in zip(a, b))


def interp(p0, p1, t):
    a, b = full(p0), full(p1)
    return {k: lerp(a[k], b[k], t) for k in a}


def ease(t, kind='inout'):
    if kind == 'in':
        return t * t
    if kind == 'out':
        return 1 - (1 - t) * (1 - t)
    return t * t * (3 - 2 * t)
