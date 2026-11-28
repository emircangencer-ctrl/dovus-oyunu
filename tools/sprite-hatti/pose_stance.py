import rigctl

STANCE = {
    'hips': (0.02, 0.0, -0.13),
    'hips_rot': (4, 0, 6),
    'spine': (12, 0, 6),
    'neck': (-4, 0, -4),
    'head': (-6, 0, -6),
    'foot.L': (0.27, 0.21, 0.075),
    'foot.R': (-0.30, -0.19, 0.075),
    'foot_yaw.L': 8,
    'foot_yaw.R': -35,
    'knee.L': (1.0, 0.35, 0.0),
    'knee.R': (0.8, -0.6, 0.0),
    'hand.L': (0.52, 0.18, 1.28),
    'hand.R': (0.42, -0.20, 1.18),
    'elbow.L': (0.0, 1.0, -0.6),
    'elbow.R': (0.0, -1.0, -0.6),
    'fist.L': 0.7,
    'fist.R': 0.7,
    'wrist.L': (0, -30),
    'wrist.R': (0, 30),
    'clav.L': (8, -4),
    'clav.R': (6, -4),
}


def frames(rig, scn):
    rigctl.setup(rig)
    rigctl.apply(rig, STANCE)
    yield 'stance'
