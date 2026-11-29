"""Yeşil fon anahtarlama: video karelerinden temiz alfa + yeşil taşma temizliği.

Kamera sabit olduğu için her video için temiz bir fon plakası çıkarılır (yalnızca kesin yeşil
olan karelerin ortalaması). Ön plan = yeşil olmayan VEYA plakadan belirgin farklı olan.
Zemindeki gölge sadece koyulaşma olduğu için zemin bölgesinde renk tonu farkına bakılır.
"""
import subprocess

import cv2
import numpy as np


def frames(path, w=1344, h=768):
    p = subprocess.Popen(['ffmpeg', '-v', 'error', '-i', path, '-f', 'rawvideo', '-pix_fmt', 'rgb24', '-'],
                         stdout=subprocess.PIPE, stderr=subprocess.DEVNULL)
    n = w * h * 3
    i = 0
    try:
        while True:
            buf = p.stdout.read(n)
            if len(buf) < n:
                break
            yield i, np.frombuffer(buf, np.uint8).reshape(h, w, 3)
            i += 1
    finally:
        p.stdout.close()
        p.kill()
        p.wait()


def smooth(e0, e1, x):
    t = np.clip((x - e0) / (e1 - e0), 0, 1)
    return t * t * (3 - 2 * t)


def greenness(f):
    r, g, b = f[..., 0], f[..., 1], f[..., 2]
    return (g - np.maximum(r, b)) / (g + 0.04)


def build_plate(path, step=2):
    """Kesin yeşil piksellerin ortalaması: karakter olmayan fon."""
    acc = None
    cnt = None
    for i, rgb in frames(path):
        if i % step:
            continue
        f = rgb.astype(np.float32) / 255.0
        m = (greenness(f) > 0.28).astype(np.float32)
        m = cv2.erode(m, np.ones((9, 9), np.uint8))
        if acc is None:
            acc = np.zeros_like(f)
            cnt = np.zeros(f.shape[:2], np.float32)
        acc += f * m[..., None]
        cnt += m
    plate = acc / np.maximum(cnt, 1)[..., None]
    hole = (cnt < 1).astype(np.uint8)
    if hole.any():
        p8 = (plate * 255).astype(np.uint8)
        plate = cv2.inpaint(p8, hole, 7, cv2.INPAINT_TELEA).astype(np.float32) / 255.0
    return plate


def local_bg(f, sigma=45, thr=0.28):
    """Normalize konvolüsyon: kesin yeşil piksellerden karakterin arkasındaki fon rengini tahmin et."""
    m = (greenness(f) > thr).astype(np.float32)
    m = cv2.erode(m, np.ones((7, 7), np.uint8))
    small = cv2.resize(f * m[..., None], None, fx=0.25, fy=0.25, interpolation=cv2.INTER_AREA)
    ms = cv2.resize(m, None, fx=0.25, fy=0.25, interpolation=cv2.INTER_AREA)
    k = int(sigma / 4) * 2 + 1
    num = cv2.GaussianBlur(small, (0, 0), sigma / 4)
    den = cv2.GaussianBlur(ms, (0, 0), sigma / 4)[..., None]
    bg = num / np.maximum(den, 1e-4)
    # hiç kesin yeşil olmayan yerlerde daha geniş bulanıklık
    num2 = cv2.GaussianBlur(small, (0, 0), sigma)
    den2 = cv2.GaussianBlur(ms, (0, 0), sigma)[..., None]
    bg2 = num2 / np.maximum(den2, 1e-4)
    w = np.clip(den * 4, 0, 1)
    bg = bg * w + bg2 * (1 - w)
    return cv2.resize(bg, (f.shape[1], f.shape[0]), interpolation=cv2.INTER_LINEAR)


def floor_line(plate):
    """Zemin başlangıcı: fonun parlaklığının satır satır sıçradığı yer (alt yarıda)."""
    lum = plate.mean(axis=(1, 2))
    h = len(lum)
    d = np.diff(lum[h // 2:])
    return h // 2 + int(np.argmax(d)) - 4


def key(rgb, plate, fy):
    f = rgb.astype(np.float32) / 255.0
    r, g, b = f[..., 0], f[..., 1], f[..., 2]
    fg_green = 1.0 - smooth(0.06, 0.20, greenness(f))
    diff = np.sqrt(((f - plate) ** 2).sum(axis=2))
    # zeminde gölgeyi yok say: parlaklığı eşitleyip yalnızca renk farkına bak
    s_f = f / (f.sum(axis=2, keepdims=True) + 1e-3)
    s_p = plate / (plate.sum(axis=2, keepdims=True) + 1e-3)
    chroma = np.sqrt(((s_f - s_p) ** 2).sum(axis=2)) * 3.0
    fg_diff = smooth(0.10, 0.22, diff)
    # zeminde gölge yeşilimsi koyuluktur: orada yalnızca yeşil olmayan (ten, kumaş) ön plandır
    fg_diff[fy:] = smooth(0.10, 0.22, chroma[fy:]) * (1.0 - smooth(0.02, 0.12, greenness(f)[fy:]))
    alpha = np.maximum(fg_green, fg_diff)
    m = (alpha > 0.5).astype(np.uint8)
    n, lab, stats, _ = cv2.connectedComponentsWithStats(m, 8)
    if n > 1:
        big = 1 + int(np.argmax(stats[1:, cv2.CC_STAT_AREA]))
        keep = (lab == big).astype(np.uint8)
        # içteki delikleri doldur
        cnts, _ = cv2.findContours(keep, cv2.RETR_EXTERNAL, cv2.CHAIN_APPROX_NONE)
        solid = np.zeros_like(keep)
        cv2.drawContours(solid, cnts, -1, 1, -1)
        keep = cv2.dilate(solid, np.ones((3, 3), np.uint8))
        alpha = np.maximum(alpha, solid.astype(np.float32) * (cv2.erode(solid, np.ones((5, 5), np.uint8)) > 0))
        alpha = alpha * keep
    a8 = (np.clip(alpha, 0, 1) * 255).astype(np.uint8)
    a8 = cv2.erode(a8, np.ones((2, 2), np.uint8))
    a8 = cv2.GaussianBlur(a8, (3, 3), 0)
    alpha = a8.astype(np.float32) / 255.0
    # yeşil taşma temizliği
    lim = np.maximum(r, b) + 0.015
    g2 = np.minimum(g, lim)
    out = np.dstack([r, g2, b, alpha])
    return (np.clip(out, 0, 1) * 255).astype(np.uint8)
