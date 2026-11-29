"""Mixamo iskeletli pehlivan: sahne kurulumu, hareket yükleme, kare render (HD çizgi film).

Kullanım (Blender python içinden):
    import hd_rig
    st = hd_rig.setup(yaw=65)
    hd_rig.use_action(st, 'hafif_yumruk')
    png = hd_rig.render(st, frame=12, out='/tmp/x.png')
"""

import math
import os
import sys

import bpy
from mathutils import Vector

sys.path.insert(0, os.path.dirname(__file__))
import hd_toon  # noqa: E402

KAYNAK = os.environ.get('KAYNAK', os.path.join(os.path.dirname(os.path.abspath(__file__)), 'kaynak'))
MIX = os.path.join(KAYNAK, 'mixamo')
TEX = os.path.join(KAYNAK, 'meshy')
TARGET_H = 420  # dik boy (px, 1080p ekran)
W, H = 520, 470  # tuval (px) — tekme ve itme için geniş
FOOT = 22  # tuval altından zemin çizgisi (px)
SS = 2


def _clear():
    bpy.ops.wm.read_factory_settings(use_empty=True)


def _import(name):
    before = set(bpy.data.objects)
    bpy.ops.import_scene.fbx(filepath=f'{MIX}/{name}.fbx')
    return [o for o in bpy.data.objects if o not in before]


def _fix_material(mesh):
    """Mixamo dokuyu taşımazsa Meshy'nin taban renk dokusunu bağla."""
    for slot in mesh.material_slots:
        m = slot.material
        if m is None or not m.use_nodes:
            continue
        bsdf = next((n for n in m.node_tree.nodes if n.type == 'BSDF_PRINCIPLED'), None)
        if bsdf is None:
            continue
        base = bsdf.inputs['Base Color']
        if base.is_linked:
            continue
        img = bpy.data.images.load(f'{TEX}/tex_Image_0.png', check_existing=True)
        tex = m.node_tree.nodes.new('ShaderNodeTexImage')
        tex.image = img
        m.node_tree.links.new(tex.outputs['Color'], base)


def _pants_mask(mesh):
    """Kıspet bölgesini (dinlenme pozunda diz altı–bel arası, gövde ortası) köşe niteliği olarak işaretler,
    gölgelendiriciden AOV olarak çıkarır: oyunda renk seçeneği için."""
    me = mesh.data
    zs = [v.co.z for v in me.vertices]
    zmin, zmax = min(zs), max(zs)
    h = zmax - zmin
    xs = [v.co.x for v in me.vertices]
    cx = (min(xs) + max(xs)) / 2
    attr = me.attributes.new('kispet', 'FLOAT', 'POINT')
    for v in me.vertices:
        rel = (v.co.z - zmin) / h
        attr.data[v.index].value = 1.0 if (0.255 < rel < 0.575 and abs(v.co.x - cx) < 0.29 * h / 1.9) else 0.0
    for slot in mesh.material_slots:
        m = slot.material
        nt = m.node_tree
        at = nt.nodes.new('ShaderNodeAttribute')
        at.attribute_name = 'kispet'
        aov = nt.nodes.new('ShaderNodeOutputAOV')
        aov.aov_name = 'kispet'
        nt.links.new(at.outputs['Fac'], aov.inputs['Value'])


def setup(yaw=65.0):
    _clear()
    scn = bpy.context.scene
    objs = _import('bekle')
    arm = next(o for o in objs if o.type == 'ARMATURE')
    mesh = next(o for o in objs if o.type == 'MESH')
    _fix_material(mesh)
    _pants_mask(mesh)
    actions = {'bekle': arm.animation_data.action}
    actions['bekle'].name = 'bekle'
    for name in ('yuru_ileri', 'yuru_geri', 'hafif_yumruk', 'agir_tekme', 'ozel', 'darbe'):
        new = _import(name)
        a2 = next(o for o in new if o.type == 'ARMATURE')
        act = a2.animation_data.action
        act.name = name
        act.use_fake_user = True
        actions[name] = act
        for o in new:
            bpy.data.objects.remove(o, do_unlink=True)
    # boy ölçümü: dinlenme pozunda
    arm.animation_data.action = None
    for pb in arm.pose.bones:
        pb.location = (0, 0, 0)
        pb.rotation_quaternion = (1, 0, 0, 0)
        pb.rotation_euler = (0, 0, 0)
    bpy.context.view_layer.update()
    dg = bpy.context.evaluated_depsgraph_get()
    me = mesh.evaluated_get(dg).to_mesh()
    zs = [(mesh.matrix_world @ v.co).z for v in me.vertices]
    mesh.evaluated_get(dg).to_mesh_clear()
    height = max(zs) - min(zs)
    ground = 0.0  # Mixamo hareketlerinde ayaklar z=0 zemininde
    arm.rotation_euler.z = math.radians(yaw)

    scn.render.engine = 'CYCLES'
    scn.cycles.device = 'CPU'
    scn.cycles.samples = 1
    scn.cycles.use_denoising = False
    scn.cycles.filter_width = 0.01
    scn.render.film_transparent = True
    scn.render.resolution_x, scn.render.resolution_y = W * SS, H * SS
    vl = scn.view_layers[0]
    vl.use_pass_normal = True
    vl.use_pass_z = True
    vl.use_pass_diffuse_color = True
    if 'kispet' not in [a.name for a in vl.aovs]:
        a = vl.aovs.add()
        a.name = 'kispet'
        a.type = 'VALUE'
    s = scn.render.image_settings
    s.media_type = 'MULTI_LAYER_IMAGE'
    s.color_depth = '32'
    ppm = TARGET_H / height
    cam = bpy.data.objects.new('Kam', bpy.data.cameras.new('Kam'))
    scn.collection.objects.link(cam)
    cam.data.type = 'ORTHO'
    cam.data.ortho_scale = W / ppm
    cam.location = (0, -20, ground + (H / 2 - FOOT) / ppm)
    cam.rotation_euler = (math.radians(90), 0, 0)
    cam.data.clip_end = 100
    scn.camera = cam
    return {'scn': scn, 'arm': arm, 'mesh': mesh, 'actions': actions, 'ppm': ppm, 'ground': ground, 'height': height}


def use_action(st, name):
    arm = st['arm']
    arm.animation_data.action = st['actions'][name]
    fr = st['actions'][name].frame_range
    return int(fr[0]), int(fr[1])


def bone_world(st, bone, frame):
    st['scn'].frame_set(frame)
    arm = st['arm']
    return arm.matrix_world @ arm.pose.bones[bone].head


def render(st, frame, out, variants=None):
    scn = st['scn']
    scn.frame_set(frame)
    scn.render.filepath = f'/tmp/hdr_{os.getpid()}.exr'
    bpy.ops.render.render(write_still=True)
    return hd_toon.shade(scn.render.filepath, out, ss=SS, variants=variants)


def hips_px(st, frame):
    """Kalçanın tuval merkezine göre yatay ekran konumu (px)."""
    p = bone_world(st, 'mixamorig:Hips', frame)
    return p.x * st['ppm']
