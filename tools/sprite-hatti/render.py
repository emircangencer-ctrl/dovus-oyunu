"""pehlivan.blend → render geçişleri (EXR) → çizgi film piksel sprite (PNG).

Kullanım: .venv313/bin/python pipeline/render.py <poz_modülü> <çıktı_önek> [kare_listesi]
"""

import importlib
import math
import os
import sys

import bpy

sys.path.insert(0, os.path.dirname(__file__))
import toon  # noqa: E402

BLEND = '/home/claude/kanit/pipeline/out/pehlivan.blend'
PPM = float(os.environ.get('PPM', '121'))  # metre başına piksel: 121 → dik boy ≈ 220 px, duruş ≈ 200 px
_K = PPM / 121.0
CANVAS = (int(320 * max(1.0, _K)) // 2 * 2, int(288 * max(1.0, _K)) // 2 * 2)
FOOT_Y = int(24 * max(1.0, _K))  # tuvalin altından zemin çizgisine piksel
FACE_YAW = 62  # karakter sağa bakar, gövdesi kameraya ~28° açık

MATS = {'Body': toon.SKIN, 'Pants': toon.LEATHER, 'Hair': toon.HAIR, 'Eyes': toon.EYE, 'Mustache': toon.HAIR, 'Brow': toon.BROW}


def setup():
    bpy.ops.wm.open_mainfile(filepath=BLEND)
    scn = bpy.context.scene
    scn.render.engine = 'CYCLES'
    scn.cycles.device = 'CPU'
    scn.cycles.samples = 1
    scn.cycles.use_denoising = False
    scn.cycles.max_bounces = 0
    scn.cycles.filter_width = 0.01
    scn.render.film_transparent = True
    scn.render.resolution_x, scn.render.resolution_y = CANVAS
    scn.render.resolution_percentage = 100
    vl = scn.view_layers[0]
    vl.use_pass_normal = True
    vl.use_pass_z = True
    vl.use_pass_material_index = True
    s = scn.render.image_settings
    try:
        s.media_type = 'MULTI_LAYER_IMAGE'
    except Exception:
        pass
    try:
        s.file_format = 'OPEN_EXR_MULTILAYER'
    except TypeError:
        s.file_format = 'OPEN_EXR'
    s.color_depth = '32'
    for name, idx in MATS.items():
        bpy.data.materials[name].pass_index = idx
    rig = bpy.data.objects['Rig']
    rig.rotation_euler.z = math.radians(FACE_YAW)
    cam_data = bpy.data.cameras.new('Cam')
    cam_data.type = 'ORTHO'
    cam_data.ortho_scale = CANVAS[0] / PPM
    cam = bpy.data.objects.new('Cam', cam_data)
    scn.collection.objects.link(cam)
    scn.camera = cam
    # zemin (z=0) tuvalin altından FOOT_Y piksel yukarıda
    half_h = CANVAS[1] / PPM / 2
    cam.location = (0.0, -10.0, half_h - FOOT_Y / PPM)
    cam.rotation_euler = (math.radians(90), 0, 0)
    return scn, rig


def render_frame(scn, out_prefix, tag):
    exr = f'{out_prefix}_{tag}.exr'
    scn.render.filepath = exr
    bpy.ops.render.render(write_still=True)
    if not os.path.exists(exr):
        # bazı sürümler uzantıyı kendisi ekler
        alt = [p for p in os.listdir(os.path.dirname(exr)) if p.startswith(os.path.basename(exr))]
        exr = os.path.join(os.path.dirname(exr), alt[0])
    png = f'{out_prefix}_{tag}.png'
    toon.shade(exr, png, preview_scale=3)
    return png


def main():
    pose_mod = sys.argv[1] if len(sys.argv) > 1 else 'rest'
    out_prefix = sys.argv[2] if len(sys.argv) > 2 else '/home/claude/kanit/pipeline/out/test'
    scn, rig = setup()
    if pose_mod == 'rest':
        print(render_frame(scn, out_prefix, 'rest'))
        return
    mod = importlib.import_module(pose_mod)
    for tag in mod.frames(rig, scn):
        print(render_frame(scn, out_prefix, tag))


if __name__ == '__main__':
    main()
