"""Sahne + iki dövüşçünün tek karelik önizlemesi (960×540), oranı ve genel görünümü değerlendirmek için."""

import json
import sys

import numpy as np
from PIL import Image

A = '/home/claude/kanit/spike/assets'
cam_x = int(sys.argv[1]) if len(sys.argv) > 1 else 240
out = sys.argv[2] if len(sys.argv) > 2 else '/tmp/sahne_onizleme.png'

st = json.load(open(f'{A}/sahne.json'))
canvas = Image.new('RGBA', (960, 540), (0, 0, 0, 255))
max_cam = st['stageW'] - 960
for i, layer in enumerate(st['layers']):
    im = Image.open(f"{A}/{layer['img']}").convert('RGBA')
    off = -int(cam_x * (im.width - 960) / max_cam) if im.width > 960 else 0
    canvas.alpha_composite(im, (off, 0)) if off >= 0 else canvas.alpha_composite(im.crop((-off, 0, -off + 960, 540)))
    if i == 0:
        for (fn, x, y) in [('bulut_0.png', 120, 60), ('bulut_2.png', 560, 110)]:
            canvas.alpha_composite(Image.open(f'{A}/{fn}'), (x, y))
    if i == 1:
        for (fn, x, y) in [('balon_mavi_26.png', 640, 140), ('balon_yesil_26.png', 120, 190)]:
            canvas.alpha_composite(Image.open(f'{A}/{fn}'), (x, y))
    if i == 2:
        for (fn, x, y) in [('balon_kirmizi_44.png', 760, 60), ('balon_yesil_44.png', 330, 30)]:
            canvas.alpha_composite(Image.open(f'{A}/{fn}'), (x, y))

meta = json.load(open(f'{A}/pehlivan.json'))
idx = np.array(Image.open(f'{A}/pehlivan_idx.png'))[..., 0]


def fighter(pal_name, frame_no, x, flip):
    fr = meta['frames'][frame_no]
    pal = meta['palettes'][pal_name]
    cols = np.array([[int(c[i:i + 2], 16) for i in (1, 3, 5)] + [255] for c in pal], dtype=np.uint8)
    cols[0] = 0
    sub = idx[fr['y']:fr['y'] + fr['h'], fr['x']:fr['x'] + fr['w']]
    img = Image.fromarray(cols[sub], 'RGBA')
    ox = fr['ox']
    if flip:
        img = img.transpose(Image.FLIP_LEFT_RIGHT)
        ox = -(fr['ox'] + fr['w'])
    # gölge
    sh = Image.new('RGBA', (90, 12), (0, 0, 0, 0))
    a = np.zeros((12, 90, 4), np.uint8)
    yy, xx = np.mgrid[0:12, 0:90]
    a[((xx - 45) / 45) ** 2 + ((yy - 6) / 6) ** 2 < 1] = (60, 30, 50, 110)
    sh = Image.fromarray(a, 'RGBA')
    canvas.alpha_composite(sh, (x - 45, st['floorY'] - 6))
    canvas.alpha_composite(img, (x + ox, st['floorY'] + fr['oy']))


f0 = meta['anims']['bekle']['seq'][0]['f']
fighter('siyah_kispet', f0, 480 - 150 + (240 - cam_x), False)
fighter('kizil_kispet', f0, 480 + 150 + (240 - cam_x), True)
canvas.save(out)
canvas.resize((1920, 1080), Image.NEAREST).save(out.replace('.png', '_x2.png'))
