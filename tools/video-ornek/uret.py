"""Deneme videosu: Pehlivan paketinin kareleri yeşil fona yerleştirilir; doğru sonuç (alfa) bilindiği için Stüdyo'nun
video hattı ölçülebilir. Canva videolarına benzer: ışığı değişen yeşil fon, açık zemin, yer gölgesi, sıkıştırma izi.

  python3 uret.py <çıktı klasörü> [--gercek]
    ornek.mp4    duruş, ağır yumruk, duruş, ağır tekme, duruş | kesme | ileri yürüyüş
    hayalet.mp4  duruş ve ağır tekme; sağda yapay zekânın eklediği yarı saydam ikinci figür
    kisa.mp4     yarı boy: duruş ve ağır tekme (uçtan uca testler; CI'da ekran kartı yok, küçük olmalı)
    kisa-hayalet.mp4  yarı boy: hayalet.mp4
  --gercek: H.264 kopyaları ve doğru alfa (<ad>.npy) ile olay aralıkları da yazılır (depoya girmez)
Gerekenler: ffmpeg, numpy, opencv-python-headless, pillow
"""
import json
import os
import subprocess
import sys

import cv2
import numpy as np
from PIL import Image

W, H, FPS = 1344, 768, 24
KOK = os.path.join(os.path.dirname(__file__), '../../apps/game/public/karakterler/pehlivan')
OLCEK = 1 / 0.706           # videodaki boy / sprite boyu (Canva videolarındaki gibi ~680 piksel)
ZEMIN = 735                 # ayak tabanı satırı
YAVAS = 2.4                 # hareketler videoda ağır çekim

art = json.load(open(f'{KOK}/pack.json'))['art']
yurume = json.load(open(f'{KOK}/pack.json'))['fighter']['walkF'] / 256 * 2   # sprite pikseli / tik
sayfa = [np.asarray(Image.open(f'{KOK}/sayfa_{i}.webp').convert('RGBA')).astype(np.float32) / 255 for i in range(art['pages'])]


def fon(rng):
    y, x = np.mgrid[0:H, 0:W].astype(np.float32)
    isik = 1 - 0.55 * (((x - W / 2) / W) ** 2 * 2.2 + ((y - H * 0.55) / H) ** 2 * 1.4)
    f = np.stack([0.03 * isik, 0.36 * isik + 0.02, 0.22 * isik + 0.01], -1)
    zemin = 640 + 6 * np.sin(x / 300)
    k = np.clip((y - zemin) / 10, 0, 1)[..., None]
    yer = np.stack([0.13 * isik, 0.50 * isik, 0.33 * isik], -1)
    f = f * (1 - k) + yer * k
    leke = cv2.GaussianBlur(rng.normal(0, 1, (H, W)).astype(np.float32), (0, 0), 30)
    return f + (leke / leke.std() * 0.006)[..., None]


def adim(anim, tik):
    s = art['anims'][anim]['steps']
    top = sum(a['t'] for a in s)
    t = tik % top if art['anims'][anim]['loop'] is not None else min(tik, top - 1)
    for a in s:
        if t < a['t']:
            return a
        t -= a['t']
    return s[-1]


def figur(anim, tik, kalca, ters=False):
    """Kareyi video ölçeğinde tuvale yerleştirir → ön çarpımlı RGBA (H, W, 4)."""
    a = adim(anim, tik)
    fr = art['frames'][a['f']]
    im = sayfa[fr['p']][fr['y']:fr['y'] + fr['h'], fr['x']:fr['x'] + fr['w']]
    pm = np.dstack([im[..., :3] * im[..., 3:], im[..., 3]])
    M = np.float32([[OLCEK, 0, kalca + a['dx'] * OLCEK], [0, OLCEK, ZEMIN + a['dy'] * OLCEK]])
    if ters:
        M = np.float32([[-OLCEK, 0, kalca - a['dx'] * OLCEK], [0, OLCEK, ZEMIN + a['dy'] * OLCEK]])
    return np.clip(cv2.warpAffine(pm, M, (W, H), flags=cv2.INTER_CUBIC), 0, 1)


def golge(f, fig, kalca):
    """Figürün yere yatırılmış, bulanık gölgesi: yalnız koyulaşma (rengi yeşil kalır)."""
    M = np.float32([[1, -0.9, 0.9 * ZEMIN], [0, -0.07, ZEMIN * 1.07 - 4]])
    g = cv2.warpAffine(fig[..., 3], M, (W, H))
    ayak = np.zeros((H, W), np.float32)
    cv2.ellipse(ayak, (int(kalca), ZEMIN - 4), (190, 16), 0, 0, 360, 1, -1)
    g = np.clip(cv2.GaussianBlur(g, (0, 0), 5) * 0.4 + cv2.GaussianBlur(ayak, (0, 0), 9) * 0.35, 0, 0.6)
    return f * (1 - g[..., None])


def sahneler():
    """(anim, tik, kalça x) kare listesi ve olayların kare aralıkları"""
    k, olay = [], []

    def ekle(ad, n, anim, tik0, hiz, x, vx=0.0):
        olay.append({'ad': ad, 'from': len(k), 'to': len(k) + n - 1})
        for i in range(n):
            k.append((anim, tik0 + i * 60 / FPS * hiz, x + vx * i))
    ekle('durus', 30, 'bekle', 0, 1, 480)
    ekle('agir_yumruk', 28, 'agir_yumruk', 0, 1 / YAVAS, 480)
    ekle('durus', 16, 'bekle', 0, 1, 480)
    ekle('agir_tekme', 34, 'agir_tekme', 0, 1 / YAVAS, 480)
    ekle('durus', 16, 'bekle', 0, 1, 480)
    ekle('yuru_ileri', 60, 'yuru_ileri', 0, 1 / YAVAS, 300, yurume * OLCEK * 60 / FPS / YAVAS)
    return k, olay


def yaz(yol, kareler, *kodek):
    p = subprocess.Popen(['ffmpeg', '-y', '-v', 'error', '-f', 'rawvideo', '-pix_fmt', 'rgb24', '-s', f'{W}x{H}', '-r', str(FPS),
                          '-i', '-', '-vf', 'scale=out_color_matrix=bt709:out_range=tv', *kodek, '-pix_fmt', 'yuv420p',
                          '-colorspace', 'bt709', '-color_primaries', 'bt709', '-color_trc', 'bt709', '-color_range', 'tv', '-movflags', '+faststart', yol], stdin=subprocess.PIPE)
    for f in kareler:
        p.stdin.write(f.tobytes())
    p.stdin.close()
    if p.wait():
        sys.exit('ffmpeg hatası')


def kucult(kaynak, hedef, secim):
    subprocess.run(['ffmpeg', '-y', '-v', 'error', '-i', kaynak, '-vf', f"select='{secim}',setpts=N/{FPS}/TB,scale=672:384", '-r', str(FPS),
                    '-c:v', 'libvpx-vp9', '-crf', '32', '-b:v', '0', '-g', '48', '-pix_fmt', 'yuv420p', '-movflags', '+faststart', hedef], check=True)


def main():
    out, gercek = sys.argv[1], '--gercek' in sys.argv
    os.makedirs(out, exist_ok=True)
    rng = np.random.default_rng(3)
    liste, olay = sahneler()
    for ad, sahne, hayalet in (('ornek', liste, False), ('hayalet', liste[:12] + liste[74:124], True)):
        zemin = fon(rng)
        kareler, alfa = [], []
        for anim, tik, x in sahne:
            f = zemin.copy()
            if hayalet:
                g = figur('bekle', 0, 1010, True) * 0.45
                f = f * (1 - g[..., 3:]) + g[..., :3]
            fig = figur(anim, tik, x)
            f = golge(f, fig, x)
            f = f * (1 - fig[..., 3:]) + fig[..., :3]
            f = f + rng.normal(0, 0.006, f.shape)
            kareler.append((np.clip(f, 0, 1) * 255 + 0.5).astype(np.uint8))
            alfa.append((fig[..., 3] * 255 + 0.5).astype(np.uint8))
        yaz(f'{out}/{ad}.mp4', kareler, '-c:v', 'libvpx-vp9', '-crf', '36', '-b:v', '0', '-g', '48', '-row-mt', '1', '-cpu-used', '3')
        if gercek:
            yaz(f'{out}/{ad}_h264.mp4', kareler, '-c:v', 'libx264', '-crf', '17', '-preset', 'fast', '-bf', '2')
            np.save(f'{out}/{ad}.npy', np.stack(alfa))
        print(ad, len(kareler), 'kare', os.path.getsize(f'{out}/{ad}.mp4') // 1024, 'KB')
    if gercek:
        json.dump(olay, open(f'{out}/ornek.json', 'w'))
    kucult(f'{out}/ornek.mp4', f'{out}/kisa.mp4', 'lt(n,28)+between(n,70,118)')
    kucult(f'{out}/hayalet.mp4', f'{out}/kisa-hayalet.mp4', '1')
    print(olay)


if __name__ == '__main__':
    main()
