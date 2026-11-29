# Sprite hattı

**Güncel yol: `video/` klasörü (Canva videosundan HD sprite + HD piksel art sahne).** Aşağıdaki 3D (Meshy + Mixamo)
ve eski piksel hatları başvuru için duruyor; Emir 29 Kasım 2026'da 3D sonucunu yeterli bulmadı.

# HD sprite hattı (güncel yol)

Canva konsept görselinden 3D model → hareket yakalama animasyonları → HD çizgi film render → oyun sayfaları.

1. **Model:** Meshy (ücretsiz plan, Meshy 6 Lite) konsept görselden dokulu model üretti → `kaynak/meshy/pehlivan_lite.glb`
   (doku: `tex_Image_0.png`). Lisans CC BY 4.0: oyunun emeği geçenler ekranında **"3D model: Meshy (meshy.ai)"** yazmalı.
2. **İskelet ve hareketler:** model FBX olarak Mixamo'ya yüklendi, otomatik iskelet (65 kemik) + 7 hareket indirildi →
   `kaynak/mixamo/*.fbx` (bekle, yuru_ileri, yuru_geri, hafif_yumruk, agir_tekme, ozel, darbe). Mixamo hareketleri oyunda
   kullanılabilir; dosyaların kendisi ayrıca dağıtılmaz (depo özel).
3. **Render:** `hd_rig.py` sahneyi kurar (yan dönüş 70°, ayakta boy 420 px @1080p, ortografik kamera), `hd_toon.py`
   albedo × ışık bantları, parlama, kenar ışığı, dış çizgi ve kıspet rengi seçeneklerini (siyah/kızıl/lacivert) uygular.
4. **Dışa aktarım:** `hd_export.py` hangi karelerin kaç tik süreceğini (`PLAN`) belirler; 4096 genişlikte WebP sayfaları ve
   `pehlivan.json` (çapa, kareler, kalça kayması `hx`, vuruş karesi `active`) üretir → `OUT=cikti/hd`.
5. **Sahne:** `HD=1 python stage.py` → Kapadokya katmanları, bulut, balonlar (`cikti/hd`).

Çalıştırma (Python 3.13 sanal ortamında `bpy==5.3.0 numpy pillow OpenEXR scipy`):

```
cd tools/sprite-hatti
OUT=cikti/hd python hd_export.py      # ~3 dk, 104 kare × 3 renk
HD=1 OUT=cikti/hd python stage.py      # ~1 dk
cp cikti/hd/* ../../apps/game/public/gorsel-kanit/
```

Yeni hareket eklemek: Mixamo'dan aynı karakterle FBX indir (Without Skin, 30 fps) → `kaynak/mixamo/` → `PLAN`'a satır ekle.

---

# Eski piksel hattı (yerine HD hat geçti, başvuru için duruyor)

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
