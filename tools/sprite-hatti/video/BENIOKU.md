# Video → sprite hattı (29 Kasım 2026)

> **Dövüşçü için artık Stüdyo kullanılır** (28 Aralık 2026): `/studyo` → karakter → VİDEODAN EKLE
> (`apps/game/src/studyo/video/`). Aynı işi tarayıcıda, daha temiz yapar (hareketli ikinci figür, zemin lekesi, yeşil
> cepler). Bu betikler kaynak ve karşılaştırma için durur; sahne ve seyirci adımları hâlâ buradan.

Dövüşçü: Emir'in Canva'daki pehlivan görseli → Canva yapay zeka videoları (yeşil fon, sabit kamera) → kare kare
kesme → HD sprite sayfaları. Sahne: Emir'in Canva'daki Kapadokya arenası → katmanlar → HD piksel art + canlandırma.

## Kaynaklar (Canva hesabında)

- Pehlivan kavram görseli: `MAHcSP0vIOw`; yeşil fon duruş karesi: `MAHcS2UA0eg`
- Hareket videoları: `VAHcS4ge50w` (bekle/yürü, v1), `VAHcS78MAb8` (yumruk/tekme, v2b), `VAHcS4fMbVY` (özel/darbe, v3b), `VAHcUGV05sE` (hızlı yürüyüş/atılma, v4)
- Arena tasarımı: `DAHb3Oqab4g` 1. sayfa (katman kimlikleri `layout.json` içinde)
- Seyirciler: `MAHcTesfy_s`

`src/` klasörüne konacaklar: `v1.mp4 v2b.mp4 v3b.mp4 v4.mp4`, `katman/<MediaId>.png`, `arena_composite.png`, `seyirci.png`.

## Adımlar

```
python3 extract2.py v1            # karakteri kare kare kes → out/v1
python3 extract2.py v2b 800       # 800: sağdaki yapay zeka hayaletini fon say
python3 extract2.py v3b
python3 extract2.py v4
python3 build_sprites.py          # → sprite/ (pehlivan.json, pehlivan_N.webp, pehlivan_maske_N.webp)
python3 stage2.py 3 sahne_g3      # → sahne katmanları, ışık, balon, alev (3 px piksel ızgarası)
python3 crowd.py                  # → seyirci sprite'ları
cp sprite/* ../../../apps/game/public/gorsel-kanit/
# sahne: PNG'ler kayıpsız WebP'ye çevrilir (aynı pikseller, ~%60 küçük), sahne.json'daki adlar .webp olur
python3 -c "from PIL import Image;import glob,os;[Image.open(f).save(f[:-4]+'.webp','WEBP',lossless=True,method=6,exact=True) for f in glob.glob('sahne_g3/*.png')]"
cp sahne_g3/*.webp ../../../apps/game/public/sahneler/kapadokya/   # sahne.json'u da .webp adlarıyla güncelle
```
Sahne standardı: 2400×1080, zemin çizgisi 950 (oyunun taban pikselinin tam iki katı; `packages/fight/src/stage.ts`).
`build_sprites.py` içindeki `MOVES` hangi video karesinin hangi harekete gireceğini, `TIMING` ise KOF benzeri
süreleri (hazırlık / vuruş / toplam tik, 60 tik = 1 sn) belirler.
Kıspet rengi oyunda maske ile boyanır (siyah / kızıl / lacivert).

## Bilinen sınırlar

- Yapay zeka videoları bazen ikinci bir figür ekliyor; `extract2.py` bunu ayıklıyor, yine de yeni videoda kontrol et.
- Bu hatla her yeni hareket için Canva'da yeni video gerekir (aylık yapay zeka hakkı).
