"""Birden çok poz varyantını tek çalıştırmada render edip yan yana kontrol sayfası yapar.

Kullanım (Blender python):  import sheet; sheet.run([(etiket, poz), ...], '/tmp/x.png', scale=2)
"""

import os
import sys

sys.path.insert(0, os.path.dirname(__file__))
import render  # noqa: E402
import rigctl  # noqa: E402
from PIL import Image, ImageDraw  # noqa: E402

_STATE = {}


def _scene():
    if 'scn' not in _STATE:
        scn, rig = render.setup()
        rigctl.setup(rig)
        _STATE['scn'], _STATE['rig'] = scn, rig
    return _STATE['scn'], _STATE['rig']


def run(variants, out_png, scale=2, crop=None, bg=(120, 140, 170, 255)):
    scn, rig = _scene()
    tiles = []
    for tag, pose in variants:
        rigctl.apply(rig, pose)
        png = render.render_frame(scn, f'/tmp/sheet_{os.getpid()}', tag)
        im = Image.open(png)
        if crop:
            im = im.crop(crop)
        b = Image.new('RGBA', im.size, bg)
        b.alpha_composite(im)
        b = b.resize((im.width * scale, im.height * scale), Image.NEAREST)
        ImageDraw.Draw(b).text((6, 4), tag, fill=(255, 255, 255, 255))
        tiles.append(b)
    w = sum(t.width for t in tiles)
    h = max(t.height for t in tiles)
    out = Image.new('RGBA', (w, h), bg)
    x = 0
    for t in tiles:
        out.paste(t, (x, 0))
        x += t.width
    out.save(out_png)
    return out_png
