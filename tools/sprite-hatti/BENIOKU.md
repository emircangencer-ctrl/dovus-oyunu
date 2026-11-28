# 3D destekli piksel sprite hattı (görsel kanıt denemesi)

MakeHuman'ın CC0 taban örgüsü ve iskeletinden prototip dövüşçü kurar, Blender (bpy) ile render geçişleri
(normal, derinlik, malzeme) alır ve çizgi film gölgeli, palet indeksli piksel sprite'lara çevirir.

- `build_body.py` — vücut, kıspet, saç, bıyık, kaş; iskelet ve ağırlıklar → `out/pehlivan.blend`
- `rigctl.py` — poz kontrolü (el/ayak IK, kalça, omurga, bilek, yumruk)
- `anims.py` — anahtar pozlar ve kare süreleri; `pose_stance.py` duruş
- `toon.py` — ton bantları, kas oyukları, seçici dış çizgi, palet indeksi
- `export.py` — atlas + JSON + önizleme GIF (`BOY=kucuk|xiii|buyuk PPM=…`)
- `stage.py` — Kapadokya katmanları, gökyüzü, bulut, balonlar

Gerekenler: Python 3.13, `uv pip install bpy==5.3.0 numpy pillow OpenEXR scipy`,
MakeHuman deposu (CC0 varlıklar): `git clone --depth 1 --filter=blob:none --sparse https://github.com/makehumancommunity/makehuman.git mh`
