"""Prototip pehlivanın animasyonları: anahtar pozlar + kare süreleri (60 Hz tik).

Her animasyon: çizim listesi; her çizim (poz, tik). Yürüyüşte ayaklar gövdeye göre hesaplanır
ki oyunda karakter kayarken basan ayak yere çakılı görünsün.
"""

import math

from pose_stance import STANCE

import os

PPM = float(os.environ.get('PPM', '121'))
_K = PPM / 121.0
SCREEN_PER_FWD = math.sin(math.radians(62))  # karakterin 1 m ileri gitmesi ekranda kaç m


def P(**kw):
    p = dict(STANCE)
    for k, v in kw.items():
        p[k.replace('_L', '.L').replace('_R', '.R')] = v
    return p


def add(a, b):
    return tuple(x + y for x, y in zip(a, b))


# ---------------- Bekleme: nefes alan döngü ----------------
def idle():
    out = []
    n = 8
    for i in range(n):
        ph = 2 * math.pi * i / n
        b = math.sin(ph)
        lag = math.sin(ph - 0.6)
        out.append(
            (
                P(
                    hips=(0.02, 0.0, -0.13 - 0.014 * (1 - b) / 2),
                    spine=(12 + 2.2 * b, 0, 6),
                    neck=(-4 - 1.5 * b, 0, -4),
                    head=(-6 - 1.0 * lag, 0, -6),
                    hand_L=add(STANCE['hand.L'], (0.0, 0.0, 0.016 * lag)),
                    hand_R=add(STANCE['hand.R'], (0.0, 0.0, 0.018 * math.sin(ph - 1.0))),
                    clav_L=(8, -4 + 3 * b),
                    clav_R=(6, -4 + 3 * b),
                ),
                6,
            )
        )
    return out


# ---------------- Yürüme (ileri / geri) ----------------
def walk(speed_px, n=8, ticks=3, backward=False):
    cyc = n * ticks
    D = speed_px * cyc / PPM / SCREEN_PER_FWD  # bir döngüde gövdenin aldığı yol (m, karakter uzayı)
    sw = 0.42  # salınım payı
    out = []
    L0f, R0f = STANCE['foot.L'][0], STANCE['foot.R'][0]
    mid = (L0f + R0f) / 2
    reach = D * (1 - sw) / 2

    def foot(t, start_phase):
        # basan ayak: +reach'ten -reach'e; salınım: -reach'ten +reach'e
        ph = (t + start_phase) % 1.0
        if ph < 1 - sw:
            q = ph / (1 - sw)
            return mid + reach - 2 * reach * q, 0.0
        q = (ph - (1 - sw)) / sw
        e = q * q * (3 - 2 * q)
        return mid - reach + 2 * reach * e, math.sin(math.pi * q)

    for i in range(n):
        t = i / n
        if backward:
            t = 1 - t
        lf, ll = foot(t, 0.0)
        rf, rl = foot(t, 0.5)
        dbl = abs(math.cos(2 * math.pi * t * 2))
        sway = math.sin(2 * math.pi * t)
        out.append(
            (
                P(
                    hips=(0.02, 0.0, -0.12 - 0.022 * dbl),
                    hips_rot=(4, 0, 6 + 5 * sway),
                    spine=(12, 0, 6 - 7 * sway),
                    foot_L=(lf + (L0f - mid) * 0.35, 0.21, 0.075 + 0.11 * ll),
                    foot_R=(rf + (R0f - mid) * 0.35, -0.19, 0.075 + 0.11 * rl),
                    foot_yaw_L=8,
                    foot_yaw_R=-25,
                    foot_pitch_L=-18 * ll,
                    foot_pitch_R=-18 * rl,
                    hand_L=add(STANCE['hand.L'], (0.03 * sway, 0, 0.012 * dbl)),
                    hand_R=add(STANCE['hand.R'], (-0.03 * sway, 0, 0.012 * dbl)),
                ),
                ticks,
            )
        )
    return out


# ---------------- Hafif yumruk (A): 4 hazırlık / 3 etkin / 7 toparlanma ----------------
def jab():
    ext = P(
        hips=(0.10, 0.0, -0.13),
        hips_rot=(4, 0, -4),
        spine=(10, 0, -18),
        neck=(-4, 0, 8),
        head=(-6, 0, 10),
        hand_L=(0.86, 0.02, 1.43),
        elbow_L=(0.0, 1.0, -0.2),
        wrist_L=(0, -40),
        fist_L=1.0,
        hand_R=(0.38, -0.14, 1.30),
        clav_L=(18, 0),
    )
    mid = P(
        hips=(0.06, 0.0, -0.13),
        hips_rot=(4, 0, 0),
        spine=(11, 0, -8),
        hand_L=(0.62, 0.08, 1.38),
        elbow_L=(0.0, 1.0, -0.4),
        wrist_L=(0, -40),
        fist_L=1.0,
        hand_R=(0.40, -0.16, 1.24),
        clav_L=(12, -2),
    )
    pull = P(hand_L=add(STANCE['hand.L'], (-0.05, 0.0, 0.04)), fist_L=1.0, spine=(12, 0, 9))
    return [(pull, 2), (mid, 2), (ext, 3), (mid, 4), (P(fist_L=0.85), 3)]


# ---------------- Ağır tekme (D): 9 / 4 / 20 ----------------
def kick():
    chamber = P(
        hips=(-0.02, 0.0, -0.08),
        hips_rot=(-6, 0, -10),
        spine=(0, 0, 10),
        foot_L=(0.30, 0.16, 0.58),
        knee_L=(1.0, 0.1, 0.4),
        foot_pitch_L=-30,
        foot_R=(-0.30, -0.19, 0.075),
        hand_L=(0.40, 0.25, 1.30),
        hand_R=(0.20, -0.30, 1.20),
    )
    ext = P(
        hips=(-0.06, 0.0, -0.06),
        hips_rot=(-16, 0, -14),
        spine=(-6, 0, 14),
        neck=(6, 0, -6),
        head=(4, 0, -8),
        foot_L=(0.92, 0.10, 0.92),
        knee_L=(0.3, 0.2, 1.0),
        foot_pitch_L=55,
        foot_R=(-0.32, -0.19, 0.075),
        foot_yaw_R=-50,
        hand_L=(0.30, 0.34, 1.22),
        hand_R=(0.05, -0.34, 1.12),
        elbow_L=(0.0, 1.0, -0.2),
        elbow_R=(0.0, -1.0, -0.2),
    )
    lift = P(foot_L=(0.24, 0.20, 0.25), knee_L=(1.0, 0.2, 0.2), hips=(0.0, 0.0, -0.11), spine=(8, 0, 8))
    return [(lift, 3), (chamber, 3), (P(**{**_kw(chamber), 'foot_L': (0.62, 0.12, 0.80), 'foot_pitch_L': 20}), 3), (ext, 4), (ext, 6), (chamber, 6), (lift, 5), (P(), 3)]


def _kw(p):
    return {k.replace('.L', '_L').replace('.R', '_R'): v for k, v in p.items()}


# ---------------- Özel hareket: Pehlivan Pençesi (iki el itiş + şok dalgası) ----------------
def special():
    crouch = P(
        hips=(-0.08, 0.0, -0.22),
        hips_rot=(10, 0, 14),
        spine=(20, 0, 16),
        neck=(-10, 0, -8),
        hand_L=(0.05, 0.30, 1.10),
        hand_R=(-0.05, -0.32, 1.02),
        elbow_L=(-0.6, 1.0, -0.4),
        elbow_R=(-0.6, -1.0, -0.4),
        wrist_L=(-40, -90),
        wrist_R=(-40, 90),
        fist_L=0.1,
        fist_R=0.1,
    )
    coil = P(**{**_kw(crouch), 'hips': (-0.12, 0.0, -0.24), 'spine': (24, 0, 22), 'hand_L': (-0.02, 0.32, 1.12), 'hand_R': (-0.12, -0.30, 1.04)})
    thrust = P(
        hips=(0.24, 0.0, -0.20),
        hips_rot=(6, 0, -2),
        spine=(16, 0, -4),
        neck=(-8, 0, 0),
        head=(-6, 0, 2),
        foot_L=(0.52, 0.21, 0.075),
        foot_R=(-0.28, -0.19, 0.075),
        knee_L=(1.0, 0.4, 0.0),
        hand_L=(0.92, 0.18, 1.30),
        hand_R=(0.88, -0.14, 1.16),
        elbow_L=(0.0, 1.0, -0.3),
        elbow_R=(0.0, -1.0, -0.3),
        wrist_L=(75, 90),
        wrist_R=(75, -90),
        fist_L=0.0,
        fist_R=0.0,
    )
    follow = P(**{**_kw(thrust), 'hips': (0.20, 0.0, -0.19), 'hand_L': (0.80, 0.20, 1.28), 'hand_R': (0.74, -0.16, 1.12)})
    back = P(**{**_kw(thrust), 'hips': (0.10, 0.0, -0.16), 'foot_L': (0.40, 0.21, 0.075), 'hand_L': (0.62, 0.20, 1.26), 'hand_R': (0.52, -0.18, 1.14), 'wrist_L': (-30, -40), 'wrist_R': (-30, 40), 'fist_L': 0.5, 'fist_R': 0.5})
    return [(crouch, 4), (coil, 6), (thrust, 3), (thrust, 10), (follow, 8), (back, 6), (P(), 4)]


# ---------------- Darbe alma (yüksek) ----------------
def hit():
    snap = P(
        hips=(-0.16, 0.0, -0.11),
        hips_rot=(-12, 0, 6),
        spine=(-22, 0, -8),
        neck=(18, 0, 10),
        head=(24, 0, 12),
        hand_L=(0.26, 0.40, 1.30),
        hand_R=(0.02, -0.42, 1.16),
        elbow_L=(0.0, 1.0, 0.2),
        elbow_R=(0.0, -1.0, 0.2),
        fist_L=0.3,
        fist_R=0.3,
    )
    sag = P(**{**_kw(snap), 'spine': (-6, 0, -2), 'neck': (6, 0, 4), 'head': (8, 0, 4), 'hips': (-0.06, 0.0, -0.14)})
    return [(snap, 6), (sag, 6), (P(hips=(-0.02, 0, -0.14), spine=(6, 0, 4)), 4)]


ANIMS = {
    'bekle': idle,
    'yuru_ileri': lambda: walk(4.9 * _K),
    'yuru_geri': lambda: walk(3.9 * _K, backward=True),
    'hafif_yumruk': jab,
    'agir_tekme': kick,
    'ozel': special,
    'darbe': hit,
}
