"""The old monk of the temple: MakeHuman's body (CC0), a robe that falls as cloth, white brows and beard, a broom, a ladle; and all he does, reckoned here and only replayed by the page.
blender -b --factory-startup -P blender/monk.py -- base            -> build/monk/base.npz, monk.blend (body, robe, hair, pictures)
                                                  -- clip <name>    -> build/monk/<name>.npz (one motion with the robe falling as it will)
python blender/monk.py pack                                         -> public/assets/monk/monk.bin, skin_color.webp, skin_normal.webp
Layout axes: y up, looking along -z, left hand at -x."""
import sys, os, math, random, json; sys.dont_write_bytecode = True
HERE = os.path.dirname(os.path.abspath(__file__)); ROOT = os.path.dirname(HERE); sys.path.insert(0, HERE); WORK = os.environ.get('MONK_WORK') or os.path.join(ROOT, 'build', 'monk'); OUT = os.path.join(ROOT, 'public', 'assets', 'monk')
import numpy as np
import human as H
H.EYES = 1.46; SOLE = .012; FPS = 15; CUFF = float(os.environ.get('CUFF', .35))
H.WHO['monk'] = {'sex': 'male', 'muscle': 0.30, 'weight': 0.36, 'ideal': 0.10, 'brows': 'eyebrow012', 'lashes': 'eyelashes01', 'face': {
    'mouth-corner-puller': 0.95, 'eyebrows-?-inner-up': 0.8, 'eyebrows-?-extern-up': -0.35, 'mouth-upperlip-volume-decr': 1.0, 'mouth-lowerlip-volume-decr': 0.9, 'mouth-upperlip-height-decr': 0.5, 'mouth-lowerlip-height-decr': 0.5, '?-cheek-volume-decr': 0.75, '?-cheek-bones-decr': -0.6,
    '?-eye-bag-decr': -0.9, 'eye-?-slit': 0.35, '?-eye-scale-decr': 0.35, '?-eye-corner2-up': -0.6, 'head-oval': 0.4, 'nose-scale-vert-decr': -0.2, 'chin-prominent-incr': 0.15}}
unit = lambda v: np.asarray(v, float) / np.linalg.norm(v); V3 = lambda *a: np.array(a, float)
h = H.Human('monk'); J = {k: v.copy() for k, v in h.joint.items()}
# His soles: the lowest skin at rest.
h.v[:, 1] += SOLE - h.v[H.groups()['body'], 1].min(); D0 = h.joint['hips'][1]; _d = SOLE - .018
J = {k: v + [0, _d, 0] for k, v in J.items()}; h.joint = J
REST = {}
for s in 'LR':
    k = -1 if s == 'L' else 1; d = unit(J[f'middle1{s}'] - J[f'hand{s}']); REST[s] = (d, unit(-k * np.cross(d, J[f'index1{s}'] - J[f'little1{s}'])))
# Bones the page needs: whatever carries skin one sees.
SEEN = ['neck', 'neck2', 'head', 'lidL', 'lidR', *[f'{b}{s}' for s in 'LR' for b in ('fore', 'foreb', 'hand', *(f'{f}{i}' for f in H.FINGERS for i in (1, 2, 3)), 'shin', 'shinb', 'foot', 'toes')]]
PROPS = ['broom', 'ladle', 'incense']


def rot(x=0, y=0, z=0): return H.about([0, 1, 0], y) @ H.about([1, 0, 0], x) @ H.about([0, 0, 1], z)


def limb(a, l1, l2, to, hint):
    """Where the elbow (or knee) comes, and where the end really gets to."""
    d = to - a; L = min(np.linalg.norm(d), (l1 + l2) * .995); d = unit(d); x = (l1 * l1 - l2 * l2 + L * L) / (2 * L); q = np.asarray(hint, float); q = unit(q - d * (q @ d)); m = a + d * x + q * math.sqrt(max(l1 * l1 - x * x, 1e-9)); return m, a + d * L


FIST = dict(finger=(58, 125, 165), thumb=(12, 32, 55)); FLAT = dict(finger=(0, 0, 0), thumb=(0, 4, 6)); SOFT = dict(finger=(16, 38, 55), thumb=(4, 14, 24)); PINCH = dict(finger=(48, 95, 120), thumb=(10, 28, 44))
mixed = lambda a, b, t: {k: tuple(x + (y - x) * t for x, y in zip(a[k], b[k])) for k in a}


def pose(p):
    """p: move (x, y, z) of the hips, tilt of hips, belly, waist, chest, neck, neck2, head as (x, y, z) degrees seen from outside; feet {s: (ankle, pitch, yaw)}; hands {s: (wrist, along the fingers, out of the palm, elbow's way, grip)}. Returns turns and places of all joints."""
    turn, sleeve = {}, {}; move = V3(*p.get('move', (0, 0, 0)))
    for n in ('hips', 'belly', 'waist', 'chest', 'neck', 'neck2', 'head'): turn[n] = rot(*p[n]) if n in p else np.eye(3)
    W, at = h.spread(turn); at = {k: v + move for k, v in at.items()}
    for s in 'LR':
        k = -1 if s == 'L' else 1; to, pitch, yaw = p['feet'][s]; a = at[f'thigh{s}']; l1, l2 = np.linalg.norm(J[f'shin{s}'] - J[f'thigh{s}']), np.linalg.norm(J[f'foot{s}'] - J[f'shin{s}']); kn, end = limb(a, l1, l2, V3(*to), p.get('knee', {}).get(s, (k * .12, 0, -1)))
        toe = unit((J[f'toetip{s}'] - J[f'foot{s}']) * [1, 0, 1]); b1, b2 = unit(J[f'shin{s}'] - J[f'thigh{s}']), unit(J[f'foot{s}'] - J[f'shin{s}']); F = rot(0, yaw, 0); fw = F @ toe
        turn[f'thigh{s}'] = H.frame(kn - a, fw + 1e-3) @ H.frame(b1, toe).T; turn[f'shin{s}'] = H.frame(end - kn, fw + .4 * unit(kn - a) + 1e-3) @ H.frame(b2, toe).T; turn[f'foot{s}'] = F @ H.about([1, 0, 0], -pitch); turn[f'toes{s}'] = F @ H.about([1, 0, 0], -min(pitch, 0) - (pitch - 30 if pitch > 30 else 0)) if pitch > 0 else turn[f'foot{s}']
        to, f, palm, hint, grip = p['hands'][s]; lift = p.get('shrug', {}).get(s, 0); turn[f'clav{s}'] = W['chest'] @ H.about([0, 0, 1], k * lift); w2, at2 = h.spread(turn); a = at2[f'arm{s}'] + move
        l1, l2 = np.linalg.norm(J[f'fore{s}'] - J[f'arm{s}']), np.linalg.norm(J[f'hand{s}'] - J[f'fore{s}']); el, end = limb(a, l1, l2, V3(*to), hint); u, v = unit(el - a), unit(end - el); r1, r2 = J[f'fore{s}'] - J[f'arm{s}'], J[f'hand{s}'] - J[f'fore{s}']
        turn[f'arm{s}'] = H.frame(u, v + 1e-4) @ H.frame(r1, r2).T; Fo = H.frame(v, -u + 1e-4) @ H.frame(r2, -r1).T; d0, p0 = REST[s]; Ha = H.frame(f, palm) @ H.frame(d0, p0).T
        # The forearm turns with the hand, most of the way.
        q0 = Fo @ p0; q1 = Ha @ p0; q0 = unit(q0 - v * (q0 @ v)); q1 = unit(q1 - v * (q1 @ v)); tw = math.degrees(math.atan2(np.cross(q0, q1) @ v, q0 @ q1)); turn[f'fore{s}'] = H.about(v, max(-110, min(110, tw)) * .8) @ Fo; sleeve[s] = H.about(v, max(-35, min(35, tw)) * .5) @ Fo; turn[f'hand{s}'] = Ha
        ax = np.cross(d0, p0); shut = 1. if grip['finger'][1] < 5 else .45
        for q in H.FINGERS[1:]:
            fan = {'index': -3, 'middle': 0, 'ring': 3, 'little': 6}[q]; df = unit(J[f'{q}tip{s}'] - J[f'{q}1{s}']); df = unit(df - p0 * (df @ p0)); side = H.about(p0, shut * math.degrees(math.atan2(np.cross(df, d0) @ p0, df @ d0)))
            for i, deg in enumerate(grip['finger']):
                if shut == 1: g = (J[f'{q}{i + 2}{s}'] if i < 2 else J[f'{q}tip{s}']) - J[f'{q}{i + 1}{s}']; g = side @ g; deg = deg - math.degrees(math.atan2(g @ p0, g @ d0))
                turn[f'{q}{i + 1}{s}'] = Ha @ H.about(ax, deg + (fan if deg > 12 else 0)) @ side
        dt = unit(J[f'thumbtip{s}'] - J[f'thumb2{s}']); dt = unit(dt - p0 * (dt @ p0)); side = H.about(p0, (.75 if shut == 1 else 0) * math.degrees(math.atan2(np.cross(dt, d0) @ p0, dt @ d0)))
        for i, deg in enumerate(grip['thumb']): turn[f'thumb{i + 1}{s}'] = Ha @ H.about(ax, deg) @ side
    W, at = h.spread(turn); W = {**W, **{f'cuff{s}': sleeve[s] for s in 'LR'}}; return turn, W, {k: v + move for k, v in at.items()}


def skin_at(turn, move, v, w): return h.posed(turn, v, w) + move


# ---------------------------------------------------------------- what he does
S = lambda t: (lambda c: c * c * (3 - 2 * c))(max(0., min(1., t)))
def keys(t, *ks):
    """Smoothly through (time, value) pairs, at rest at each."""
    if t <= ks[0][0]: return np.asarray(ks[0][1], float)
    for (a, x), (b, y) in zip(ks, ks[1:]):
        if t <= b: return np.asarray(x, float) + (np.asarray(y, float) - np.asarray(x, float)) * S((t - a) / (b - a))
    return np.asarray(ks[-1][1], float)


HIPS = J['hips'].copy(); FEET = {s: J[f'foot{s}'].copy() for s in 'LR'}
def trunk(stoop=1., bow=0., twist=0., nod=0., look=0., sway=0.):
    """His stoop, a bow on top of it (degrees at the shoulders), and which way he looks."""
    return {'hips': (-.25 * bow, .25 * twist, sway), 'belly': (-3 * stoop - .45 * bow, .4 * twist, sway * .5), 'waist': (-6 * stoop - .7 * bow, .7 * twist, 0), 'chest': (-10 * stoop - bow, twist, -sway * .5), 'neck': (-13 * stoop - bow - .3 * nod, twist + .3 * look, 0), 'neck2': (-11 * stoop - bow - .6 * nod, twist + .6 * look, 0), 'head': (-6 * stoop - bow - nod, twist + look, 0)}
def feet(L=(0, 0, 0), R=(0, 0, 0), pl=0, pr=0, yl=0, yr=0): return {'L': (FEET['L'] + V3(*L), pl, yl), 'R': (FEET['R'] + V3(*R), pr, yr)}
def back(b):
    """Hips go back as he bows."""
    return (0, -.06 * (1 - math.cos(math.radians(b))), .0022 * b)


# One hand in the other before the belly, thumbs meeting.
FOLD = {'L': ((-.095, .905, -.262), (.94, -.20, -.12), (.12, -.10, 1), (-1, -.55, .15), SOFT), 'R': ((.095, .918, -.278), (-.94, -.22, -.10), (-.12, -.10, 1), (1, -.55, .15), SOFT)}
# Palms together before the chest.
JOIN = {'L': ((-.025, 1.045, -.262), (.0, .955, -.30), (1, -.02, 0), (-1, -.62, .1), FLAT), 'R': ((.025, 1.045, -.262), (.0, .955, -.30), (-1, -.02, 0), (1, -.62, .1), FLAT)}
def hands(a, b=None, t=0., by=(0, 0, 0)):
    """From one hold to another."""
    out = {}
    for s in 'LR':
        x, y = a[s], (b or a)[s]; m = lambda i: V3(*x[i]) + (V3(*y[i]) - V3(*x[i])) * t; out[s] = (m(0) + V3(*by), m(1), m(2), m(3), mixed(x[4], y[4], t))
    return out
def ridden(hold, tr, ref):
    """A hold carried along by the chest, so that it stays before him as he bows."""
    _, W, at = tr; _, W0, at0 = ref; R = W['chest'] @ W0['chest'].T; return {s: (at['chest'] + R @ (V3(*q[0]) - at0['chest']), R @ V3(*q[1]), R @ V3(*q[2]), R @ V3(*q[3]), q[4]) for s, q in hold.items()}


def stand(t, T=6.):
    b = math.sin(2 * math.pi * t / T * 2); w = math.sin(2 * math.pi * t / T); return {**trunk(1 - .05 * b, sway=.7 * w), 'move': (.010 * w, -.004, 0), 'feet': feet(), 'hands': hands(FOLD, by=(0, .003 * b, -.002 * b)), 'shrug': {'L': .8 * b, 'R': .8 * b}}
STEP = .37; PACE = 4 / 3
def gait(t, stoop=1.):
    """Small steps of an old man. Feet and trunk of one walk; hips go on ahead."""
    f = {}; ph = t / PACE
    for s, o in (('L', 0.), ('R', .5)):
        u = (ph + o) % 1; st = .62
        if u < st: z = -STEP * st * (1 / 1) + (u / st) * 2 * STEP * st; z = STEP * (u / st - .5) * 2 * st; y, pitch = 0, -8 * (1 - S(u / .1)) + 26 * S((u - .44) / .18)
        else: k = (u - st) / (1 - st); z = STEP * st * (1 - 2 * S(k)); y = .045 * math.sin(math.pi * k); pitch = 26 * (1 - S(k / .5)) - 8 * S((k - .5) / .5)
        y += .055 * max(0, math.sin(math.radians(max(pitch, 0)))); f[s] = (FEET[s] + V3(-.02 if s == 'R' else .02, y, z + (.03 * max(0, pitch) / 26)), pitch, 0)
    w = 2 * math.pi * ph; return {**trunk(stoop, twist=2.5 * math.sin(w), look=-2.5 * math.sin(w), sway=1.4 * math.cos(w)), 'move': (-.018 * math.cos(w), -.020 - .010 * math.cos(2 * w), 0), 'feet': f}
SPEED = 2 * STEP / PACE        # both feet pass 2 STEP each time round


def walk(t):
    g = gait(t); w = 2 * math.pi * t / PACE; return {**g, 'hands': hands(FOLD, by=(-.012 * math.cos(w), -.010 - .006 * math.cos(2 * w), -.004)), 'shrug': {'L': 0, 'R': 0}}


def broom_grip(top, foot, s, up=.0):
    """The hand round the stick, as in the sketch: right one uppermost."""
    d = unit(V3(*foot) - V3(*top)); return d


GRIP = {'R': (V3(-.62, .10, -.78), V3(-.30, -.95, .05)), 'L': (V3(.50, -.42, -.76), V3(-.55, -.78, .10))}
D_REF = unit(V3(-.30, -.86, -.62))
def on_stick(top, foot, uR=.10, uL=float(os.environ.get('UL', .30))):
    """Both hands on the broom, whose stick goes from `top` to `foot`: the wrists, a hand's breadth off it."""
    top, foot = V3(*top), V3(*foot); d = unit(foot - top); a, b = D_REF, d; c = np.cross(a, b); ang = math.degrees(math.atan2(np.linalg.norm(c), a @ b)); R = H.about(c, ang) if np.linalg.norm(c) > 1e-5 else np.eye(3); out = {}
    for s, u in (('R', uR), ('L', uL)):
        f, _ = GRIP[s]; f = R @ f; f = unit(f - d * (f @ d) * .75); palm = np.cross(d, f) * (1 if s == 'R' else -1); palm = unit(palm - f * (palm @ f)); q = top + d * u; out[s] = (q - f * .078 - palm * .030, f, palm, (1, -.8, .25) if s == 'R' else (-1, *ELBOW), FIST)
    return out
LONG = 1.42; ELBOW = eval(os.environ.get('ELBOW', '(-.12, .15)'))
def sweeping(t, T=2.8):
    """Two strokes from right to left, the broom lifted a little on its way back."""
    u = (t / T) % 1; k = S(u / .56); b = S((u - .56) / .44); x = 1 - 2 * k if u < .56 else -1 + 2 * b; lift = 0 if u < .56 else .055 * math.sin(math.pi * b)
    foot = V3(-.05 + .36 * x, .0 + lift, -.84 + .05 * x * x); top = foot + unit(V3(.17 - .07 * x, 1.0, .60)) * LONG; top[0] = .09 + .05 * x; top[2] = -.245; d = unit(top - foot); foot = top - d * LONG if False else foot; tw = 9 * x
    return {**trunk(1.15, bow=11, twist=-tw, nod=6, look=-4 * x), 'move': (.022 * x, -.022, .024), 'feet': feet(L=(-.03, 0, -.10), R=(.03, 0, .10), yl=6, yr=-10), 'hands': on_stick(top, foot), 'broom': (top, foot)}
LEAN_TOP, LEAN_FOOT = V3(-.262, 1.375, -.045), V3(-.430, .0, -.37)
def carried(t):
    """The broom in his right hand, upright beside him."""
    g = gait(t, 1.05); w = 2 * math.pi * t / PACE; sw = math.sin(w); foot = V3(.40, .13 + .008 * math.cos(2 * w), -.40 + .02 * sw); top = foot + unit(V3(-.10, 1, .34)) * LONG; d = unit(foot - top); q = top + d * .62; f = unit(V3(.35, -.10, -.93)); f = unit(f - d * (f @ d)); palm = unit(np.cross(f, d)); palm = palm if palm[0] < 0 else -palm
    lh = ((-.235, .80 + .01 * abs(sw), -.03 + .10 * sw), (-.02, -.97, -.22 + .15 * sw), (.96, .0, .15), (-1, -.2, .5), SOFT)
    return {**g, 'hands': {'R': (q - f * .078 - palm * .030, f, palm, (1, -.6, .5), FIST), 'L': lh}, 'broom': (top, foot)}


BOWED = 4.4
def greeting(t, lean):
    """Palms together and a bow."""
    up = S(t / 1.05) * (1 - S((t - 3.3) / 1.1)); bow = 24 * S((t - .95) / .8) * (1 - S((t - 2.45) / .9)); tr = {**trunk(1 - .25 * up, bow=bow, nod=3 * up - 4 * S((t - 3.1) / .6) * up), 'move': back(bow), 'feet': feet()}
    ref = pose({**trunk(), 'feet': feet(), 'hands': FOLD}); now = pose({**tr, 'hands': FOLD}); p = {**tr, 'hands': ridden(hands(FOLD, JOIN, up), now, ref)}
    if lean: p['broom'] = (LEAN_TOP, LEAN_FOOT)
    return p
def greet(t): return greeting(t, False)
def greetb(t): return greeting(t, True)


# Three sticks of incense between fingers and thumbs.
HOLD = {'L': ((-.052, 1.10, -.262), (.42, .52, -.74), (.80, -.42, .25), (-1, -.62, .1), PINCH), 'R': ((.052, 1.10, -.262), (-.42, .52, -.74), (-.80, -.42, .25), (1, -.62, .1), PINCH)}
PLACED = 5.3
def incense(t):
    """Lifts the sticks to his brow, bows twice, sets them in the burner, joins his palms and bows once more."""
    lift = float(keys(t, (0, 0), (.9, 1), (4.0, 1), (4.7, 0), (9, 0))); bow = float(keys(t, (1.0, 0), (1.6, 20), (2.2, 2), (2.8, 20), (3.5, 0), (4.3, 0), (5.1, 15), (5.6, 13), (6.5, 0), (6.9, 0), (7.7, 26), (8.3, 26), (9.2, 0)))
    reach = float(keys(t, (4.0, 0), (5.1, 1), (5.45, 1), (6.3, 0))); palms = float(keys(t, (5.9, 0), (6.8, 1), (9.0, 1), (9.9, 0))); have = float(keys(t, (0, 0), (.7, 1), (5.5, 1), (6.2, 0)))
    tr = {**trunk(1 - .2 * lift, bow=bow, nod=-4 * lift), 'move': back(bow) if reach < .01 else tuple(V3(*back(bow)) + V3(0, 0, -.10 * reach)), 'feet': feet(R=(0, 0, 0))}; ref = pose({**trunk(), 'feet': feet(), 'hands': FOLD}); now = pose({**tr, 'hands': FOLD}); a = hands(FOLD, HOLD, have); a = hands(a, JOIN, palms)
    a = {s: (V3(*q[0]) + V3(0, .175, -.02) * lift, *q[1:]) for s, q in a.items()}; q = ridden(a, now, ref); far = {'L': ((-.052, .955, -.50), (.36, .10, -.93), (.86, -.36, .10), (-1, -.62, .1), PINCH), 'R': ((.052, .955, -.50), (-.36, .10, -.93), (-.86, -.36, .10), (1, -.62, .1), PINCH)}
    p = {**tr, 'hands': hands(q, far, reach) if reach > 0 else q}
    if t < PLACED: tip = sum(V3(*p['hands'][s][0]) + unit(p['hands'][s][1]) * .085 for s in 'LR') / 2; d = unit(V3(0, 1, -.25 + .25 * reach) * 1.0); p['incense'] = (tip + d * .24, tip - d * .06)
    return p


STRIKE = 2.4            # when the log meets the bell; the page lets it go .. 1.6 s before
def log_at(t):
    """How far the log is drawn back, as Bell.update in src/world/HillLife.ts moves it."""
    t = t - (STRIKE - 1.6); L = 1.14
    if t < 0: return 0.
    a = .42 * S(t / 1.1) if t < 1.1 else .42 + (-.17 - .42) * ((t - 1.1) / .5) ** 2 if t < 1.6 else max(-.17, -.17 * math.cos((t - 1.6) * 2.9) * math.exp(-(t - 1.6) / 1.5)); return L * math.sin(a)
def bell(t):
    """Takes the log by both hands, draws it back, lets it swing; then listens with joined palms."""
    on = float(keys(t, (0, 0), (.75, 1), (STRIKE - .10, 1), (STRIKE + .75, 0))); z = max(-.13, log_at(min(t, STRIKE))); g = max(z, 0) / .465; palms = float(keys(t, (STRIKE + .7, 0), (STRIKE + 1.6, 1), (STRIKE + 3.6, 1), (STRIKE + 4.6, 0))); bow = 14 * float(keys(t, (STRIKE + 1.5, 0), (STRIKE + 2.2, 1), (STRIKE + 2.8, 1), (STRIKE + 3.6, 0)))
    tr = {**trunk(1 - .5 * on, bow=bow - 7 * g + (4 * on if g <= 0 else 0), nod=-6 * on), 'move': tuple(V3(*back(bow)) + V3(0, -.012 * on, (.17 * g + .75 * min(z, 0)) * on)), 'feet': feet(L=(0, 0, -.13 * on), R=(.02 * on, 0, .16 * on), yr=-14 * on)}; ref = pose({**trunk(), 'feet': feet(), 'hands': FOLD}); now = pose({**tr, 'hands': FOLD}); q = ridden(hands(FOLD, JOIN, palms), now, ref)
    far = {s: ((k * .085, 1.560, -.30 - .09 * (s == 'L') + z), (-k * .16, .62, -.77), (-k * .94, .28, .0), (k, -.75, .25), mixed(SOFT, FIST, .35)) for s, k in (('L', -1), ('R', 1))}
    return {**tr, 'hands': hands(q, far, on), 'shrug': {'L': 8 * on, 'R': 8 * on}}


WATER = 5.2
def water(t):
    """Dips the ladle into the pail at his right, and lets the water run over the greens before him."""
    u = (t / WATER) % 1; dip = float(keys(u, (0, 0), (.16, 1), (.25, 1), (.42, 0), (1, 0))); pour = float(keys(u, (.40, 0), (.52, 1), (.80, 1), (.94, 0))); swing = float(keys(u, (.50, 0), (.80, 1), (1, 0)))
    bowl = keys(u, (0, (.20, .34, -.60)), (.16, (.36, .23, -.42)), (.25, (.36, .23, -.42)), (.42, (.22, .46, -.66)), (.52, (.26, .42, -.84)), (.80, (-.22, .42, -.88)), (1, (.20, .34, -.60))); bow = 24 + 9 * dip + 3 * pour; hand = bowl + unit(V3(.10 - .05 * swing, .80, .50)) * .66; d = unit(bowl - hand)
    f = unit(V3(-.45, -.30, -.84)); f = unit(f - d * (f @ d)); palm = np.cross(d, f); palm = palm if palm[1] < 0 else -palm; left = ((-.165, .72, -.21), (.10, -.72, -.62), (.42, -.45, .75), (-1, -.3, .4), SOFT)
    return {**trunk(1, bow=bow, twist=-7 * dip + 6 * swing, nod=4), 'move': tuple(V3(*back(bow)) + V3(0, -.05, .0)), 'feet': feet(L=(-.03, 0, -.10), R=(.03, 0, .07), yl=5, yr=-9), 'hands': {'R': (hand - f * .078 - palm * .030, f, palm, (1, -.35, .5), FIST), 'L': left}, 'ladle': (hand - d * .12, bowl), 'tip': pour}


SEAT = .40
LAP = {'L': ((-.105, .610, .095), (.93, -.05, -.32), (0, .98, .15), (-1, -.25, .25), SOFT), 'R': ((.105, .598, .088), (-.93, -.05, -.32), (0, .98, .15), (1, -.25, .25), SOFT)}
def seated(k, t, T=6.):
    """k: 0 standing, 1 sitting on a stool."""
    b = math.sin(2 * math.pi * t / T * 2); bow = 34 * math.sin(math.pi * min(1, max(0, k))) ** 1.0; dn = S(k); tr = {**trunk(1 - .35 * dn - .05 * b, bow=bow, nod=3 * dn), 'move': (0, -(HIPS[1] - SEAT - .085) * dn, .30 * S(k / .8)), 'feet': feet(L=(-.03 * dn, 0, -.05 * dn), R=(.03 * dn, 0, -.05 * dn), yl=8 * dn, yr=-8 * dn), 'knee': {'L': (-.30 * dn - .12, 0, -1), 'R': (.30 * dn + .12, 0, -1)}}
    ref = pose({**trunk(), 'feet': feet(), 'hands': FOLD}); now = pose({**tr, 'hands': FOLD}); return {**tr, 'hands': hands(ridden(FOLD, now, ref), {s: (V3(*q[0]) + V3(0, .002 * b, 0), *q[1:]) for s, q in LAP.items()}, S((k - .35) / .65)), 'shrug': {'L': .8 * b, 'R': .8 * b}}
SITS = 2.6
def sitdown(t): return seated(t / SITS, 0)
def sit(t): return seated(1, t)


# name: (what, seconds, goes round, moves on by metres a second)
CLIPS = {'stand': (stand, 6., True, 0), 'walk': (walk, PACE, True, SPEED), 'walkb': (carried, PACE, True, SPEED), 'sweep': (sweeping, 2.8, True, 0), 'greet': (greet, BOWED, False, 0), 'greetb': (greetb, BOWED, False, 0), 'incense': (incense, 10., False, 0), 'bell': (bell, STRIKE + 4.8, False, 0), 'water': (water, WATER, True, 0), 'sitdown': (sitdown, SITS + .8, False, 0), 'sit': (sit, 6., True, 0)}
# The robe is cut with his arms held away, so that sleeves and body do not grow together.
AWAY = {s: ((k * .46, 1.00, -.24), (k * .55, -.42, -.72), (-k * .72, -.60, -.30), (k, -.35, .35), SOFT) for s, k in (('L', -1), ('R', 1))}
BASE = lambda: pose({**trunk(), 'feet': feet(), 'hands': AWAY})


# ---------------------------------------------------------------- in Blender
def B(v): return (v[0], -v[2], v[1])
def L_(a): return np.stack([a[:, 0], a[:, 2], -a[:, 1]], 1)
def co(me): a = np.empty(len(me.vertices) * 3, np.float32); me.vertices.foreach_get('co', a); return a.reshape(-1, 3)


def reach():
    """How far hands stay from where they are wanted: an arm is only so long."""
    for n, (what, T, *_) in CLIPS.items():
        w = {}
        for t in np.arange(0, T, .1):
            p = what(t); at = pose(p)[2]
            for s in 'LR': d = np.linalg.norm(at[f'hand{s}'] - V3(*p['hands'][s][0])); f = np.linalg.norm(at[f'foot{s}'] - p['feet'][s][0]); w[s] = max(w.get(s, (0, 0)), (round(float(d), 3), round(float(t), 1))); w['foot' + s] = max(w.get('foot' + s, 0), round(float(f), 3))
        print(n, w)


def make_base():
    import bpy, bmesh
    from mathutils import Vector
    from mathutils.bvhtree import BVHTree
    bpy.ops.wm.read_factory_settings(use_empty=True); sc = bpy.context.scene; r = random.Random(8); turn, W, at = BASE(); body = skin_at(turn, V3(0, 0, 0), h.v, h.weights); _, tuv, faces = H.base(); fs = [f for f in faces if f[2] == 'body']; J_ = J
    # ---- robe: a rough skin round the body, welded into one
    bm = bmesh.new()
    def loft(rings, m=40):
        rows = []
        for c, d, ra, rb, x in rings: d = Vector(d).normalized(); x = Vector(x); x = (x - d * x.dot(d)).normalized(); y = d.cross(x); rows.append([bm.verts.new(Vector(c) + x * (ra * math.cos(6.28318 * i / m)) + y * (rb * math.sin(6.28318 * i / m))) for i in range(m)])
        for a, b_ in zip(rows, rows[1:]):
            for i in range(m): bm.faces.new((a[i], a[(i + 1) % m], b_[(i + 1) % m], b_[i]))
        bm.faces.new(rows[0][::-1]); bm.faces.new(rows[-1])
    neck, chest, waist, hips = at['neck'], at['chest'], at['waist'], at['hips']; X = (1, 0, 0); mid = (at['thighL'] + at['thighR']) / 2
    loft([((0, neck[1] + .055, neck[2] + .000), (0, -1, 0), .066, .068, X), ((0, neck[1] + .02, neck[2] + .004), (0, -1, 0), .092, .086, X), ((0, neck[1] - .045, neck[2] + .006), (0, -1, 0), .185, .112, X), ((0, chest[1] + .02, chest[2] - .022), (0, -1, 0), .205, .172, X), ((0, waist[1], waist[2] - .028), (0, -1, 0), .200, .172, X), ((0, hips[1], hips[2] - .015), (0, -1, 0), .215, .176, X), ((0, .66, mid[2] - .01), (0, -1, 0), .240, .212, X), ((0, .40, mid[2]), (0, -1, 0), .275, .262, X), ((0, .10, mid[2]), (0, -1, 0), .310, .312, X)], 64)
    for s in 'LR':
        a, e, w_ = (at[f'{k}{s}'] for k in ('arm', 'fore', 'hand')); d1, d2 = unit(e - a), unit(w_ - e); up = V3(0, 1, 0); k = -1 if s == 'L' else 1
        loft([(a - d1 * .05 + [-.05 * k, .012, 0], d1, .080, .090, up), (a + d1 * .06, d1, .082, .080, up), (a + d1 * .17 - up * .012, d1, .090, .080, up), (e - up * .03, unit(d1 + d2), .108, .076, up), (e + d2 * .12 - up * .045, d2, .110, .064, up), (w_ + d2 * .010 - up * .050, d2, .126, .058, up)], 40)
    me = bpy.data.meshes.new('robe'); bm.to_mesh(me); robe = bpy.data.objects.new('robe', me); sc.collection.objects.link(robe); v = co(me); me.vertices.foreach_set('co', np.stack([v[:, 0], -v[:, 2], v[:, 1]], 1).ravel())
    bpy.context.view_layer.objects.active = robe; rm = robe.modifiers.new('R', 'REMESH'); rm.mode = 'VOXEL'; rm.voxel_size = .0185; sm = robe.modifiers.new('M', 'SMOOTH'); sm.factor = .5; sm.iterations = 5
    me2 = bpy.data.meshes.new_from_object(robe.evaluated_get(bpy.context.evaluated_depsgraph_get())); robe.modifiers.clear(); robe.data = me2; bm = bmesh.new(); bm.from_mesh(me2); gone = []
    def slit(c, no, near=9):
        geo = [f for f in bm.faces if (f.calc_center_median() - Vector(B(c))).length < near]; geo += list({e for f in geo for e in f.edges}) + list({v for f in geo for v in f.verts}); bmesh.ops.bisect_plane(bm, geom=geo, plane_co=B(c), plane_no=B(no), dist=1e-4)
    HEM = .115; slit((0, HEM, 0), (0, 1, 0)); slit((0, neck[1] + .030, neck[2]), unit((0, 1, -.50)), .2)
    for s in 'LR': slit(at[f'hand{s}'] - unit(at[f'hand{s}'] - at[f'fore{s}']) * .045, unit(at[f'hand{s}'] - at[f'fore{s}']), .24)
    for f in bm.faces:
        c = f.calc_center_median(); p_ = V3(c.x, c.z, -c.y); cut = p_[1] < HEM or (p_[1] > neck[1] + .030 - (p_[2] - neck[2]) * -.50 + 1e-5 and np.hypot(p_[0], p_[2] - neck[2]) < .15)
        for s in 'LR':
            e, w_ = at[f'fore{s}'], at[f'hand{s}']; d2 = unit(w_ - e)
            if (p_ - w_) @ d2 > -.045 and np.linalg.norm(p_ - w_) < .30 and abs((p_ - w_) @ unit(np.cross(d2, [0, 1, 0]))) < .080 and p_[1] > w_[1] - .22 and (p_[0] / .235) ** 2 + ((p_[2] - hips[2]) / .205) ** 2 > 1.20: cut = True
        if cut: gone.append(f)
    bmesh.ops.delete(bm, geom=gone, context='FACES'); bmesh.ops.remove_doubles(bm, verts=bm.verts, dist=.004)
    # Only the largest piece; crumbs of the cuts go.
    seen, parts = set(), []
    for v in bm.verts:
        if v in seen: continue
        st, part = [v], []
        while st:
            u = st.pop()
            if u in seen: continue
            seen.add(u); part.append(u); st += [e.other_vert(u) for e in u.link_edges]
        parts.append(part)
    parts.sort(key=len); print('pieces', [len(p) for p in parts]); bmesh.ops.delete(bm, geom=[v for p in parts[:-1] for v in p], context='VERTS'); bmesh.ops.triangulate(bm, faces=[f for f in bm.faces if len(f.verts) != 4]); bm.to_mesh(me2); rv = L_(co(me2)); rf = [tuple(p.vertices) for p in me2.polygons]; print('robe', len(rv), len(rf))
    # What the robe hangs on while it moves: the shoulders and the back of the neck with the chest and the collar bones.
    pin = np.clip((rv[:, 1] - (neck[1] - .10)) / .07, 0, 1) * np.where(np.abs(rv[:, 0]) < .16, 1, .35)
    cuff = {}
    for s in 'LR': w_, d2 = at[f'hand{s}'], unit(at[f'hand{s}'] - at[f'fore{s}']); u = (rv - w_) @ d2; far = np.linalg.norm(rv - w_ - u[:, None] * d2, axis=1); cuff[s] = np.clip((u + .13) / .07, 0, 1) * np.clip((.16 - far) / .04, 0, 1) * np.where((rv - w_)[:, 0] * (-1 if s == 'L' else 1) > -.10, 1, 0) * (.35 + .65 * np.clip((rv - w_)[:, 1] / .05 + .5, 0, 1))
    print('cuffs', (cuff['L'] > .1).sum(), (cuff['R'] > .1).sum())
    # ---- brows and beard
    head = BVHTree.FromPolygons([B(p) for p in body], [f[0] for f in fs]); hv, hf, hs = [], [], []
    def strand(p, d, l, w, droop, k=4):
        n0 = len(hv); d = Vector(d).normalized(); s = d.cross(Vector((r.uniform(-1, 1), r.uniform(-1, 1), r.uniform(-1, 1)))).normalized(); c = Vector(p); tone = r.uniform(.78, 1.05)
        for i in range(k): t = i / (k - 1); hv.extend([c + s * w * (1 - t * .8) / 2, c - s * w * (1 - t * .8) / 2]); hs.extend([tone * (.72 + .28 * t)] * 2); d = (d + Vector((0, 0, -droop / k))).normalized(); c = c + d * l / (k - 1)
        hf.extend((n0 + 2 * i, n0 + 2 * i + 1, n0 + 2 * i + 3, n0 + 2 * i + 2) for i in range(k - 1))
    from mathutils import noise
    p = h.fitted('eyebrows/eyebrow012/eyebrow012'); bv = skin_at(turn, 0, p.v, p.weights); f_ = p.faces; Rh = W['head']
    for _ in range(420):
        f = r.choice(f_); a, b_, c = (bv[f[i]] for i in (0, 1, 2)); u, w_ = r.random(), r.random(); p0 = a + (b_ - a) * u + (c - b_) * w_; x = (Rh.T @ (p0 - at['head']))[0]; s = 1 if x > 0 else -1; o_ = min(1, abs(x) / .05); hit = head.find_nearest(Vector(B(p0)))
        if r.random() < .25 and o_ > .85: continue
        strand(hit[0], B(Rh @ V3(s * (.55 + .5 * o_), .45 - .9 * o_, -.50)), r.uniform(.006, .010) + .011 * o_ ** 3 * r.random(), .00075, .35 + .8 * o_, 3)
    eye = J_['eyeL'][1]; bodyset = {i for f in fs for i in f[0]}; box_ = [i for i, q in enumerate(h.v) if i in bodyset and eye - .128 < q[1] < eye - .064 and abs(q[0]) < .036 and q[2] < J_['eyeL'][2] + .022 and q[2] < J_['neck'][2] - .05]
    for i in box_:
        q = h.v[i]; dy = eye - q[1]; x = q[0]
        if dy > .092 and abs(x) < .030: m, ln = 15, .070 * (1 - (abs(x) / .036) ** 1.6)
        elif .068 < dy < .0755 and .006 < abs(x) < .033: m, ln = 7, .010 + .55 * abs(x)
        else: continue
        for _ in range(m):
            p0 = Vector(B(body[i])) + Vector((r.gauss(0, .0035), r.gauss(0, .003), r.gauss(0, .003))); hit = head.find_nearest(p0); lock = noise.noise(hit[0] * 160); side = -x * (7 if dy > .09 else -9) + lock * .5 + r.uniform(-.18, .18)
            strand(hit[0], B(Rh @ V3(side, -1.0, -.62 + r.uniform(-.2, .2))), max(.007, ln * r.uniform(.5, 1.0) * (1 + .3 * lock)), .00085, .9)
    back_ = lambda a: (np.array([[q[0], q[2], -q[1]] for q in a]) - at['head']) @ Rh + J_['head']      # to the head at rest
    np.savez(os.path.join(WORK, 'base.npz'), robe=rv, quads=np.array([f if len(f) == 4 else (*f, f[0]) for f in rf]), pin=pin, cuffL=cuff['L'], cuffR=cuff['R'], hair=back_(hv), hairf=np.array(hf), hairs=np.array(hs)); print('hair', len(hv)); pictures(fs, tuv, body, at)


def pictures(fs, tuv, body, at):
    """His skin with the folds of age drawn into it: colour and relief for the page."""
    import bpy
    bpy.ops.wm.read_factory_settings(use_empty=True); sc = bpy.context.scene; file = os.path.join(WORK, 'skin.png'); open(file, 'wb').write(H.picture('skins/old_asian_male/old_lightskinned_male_diffuse2.png').read()); me = bpy.data.meshes.new('s'); me.from_pydata([B(p) for p in h.v], [], [f[0] for f in fs]); o = bpy.data.objects.new('s', me); sc.collection.objects.link(o); uv = me.uv_layers.new(name='UVMap').data; i = 0
    for f in fs:
        for p in f[1]: uv[i].uv = tuple(tuv[p]); i += 1
    for p in me.polygons: p.use_smooth = True
    sk = bpy.data.materials.new('k'); me.materials.append(sk); sk.use_nodes = True; n, l = sk.node_tree.nodes, sk.node_tree.links; b = n['Principled BSDF']; t = n.new('ShaderNodeTexImage'); t.image = bpy.data.images.load(file); hs = n.new('ShaderNodeHueSaturation'); hs.inputs['Value'].default_value = .86; hs.inputs['Saturation'].default_value = .80; l.new(t.outputs[0], hs.inputs['Color'])
    bp = n.new('ShaderNodeBump'); bp.inputs['Strength'].default_value = .35; bp.inputs['Distance'].default_value = .0012; l.new(t.outputs[0], bp.inputs['Height'])
    EY = J['eyeL'][1]; EX = abs(J['eyeL'][0]); BW, BH = .20, .26; N_ = 1024; g = np.zeros((N_, int(N_ * BW / BH)), np.float32); yy, xx = np.mgrid[0:g.shape[0], 0:g.shape[1]]; px = (xx + .5) / g.shape[1] * BW - BW / 2; py = (yy + .5) / g.shape[0] * BH + EY - .14
    def crease(g, pts, w, deep):
        q = np.array(pts, float); tt = np.linspace(0, len(q) - 1, 60); q = np.stack([np.interp(tt, range(len(q)), q[:, k]) for k in (0, 1)], 1)
        for sx in (-1, 1) if pts[0][0] > 0 else (1,):
            d = np.full(g.shape, 9., np.float32); m = np.zeros(g.shape, np.float32)
            for i, (x_, y_) in enumerate(q): e = np.hypot(px - sx * x_, py - EY - y_); c = e < d; d = np.where(c, e, d); m = np.where(c, math.sin(math.pi * (i + 1) / 61) ** .5, m)
            g = np.minimum(g, -deep * m * np.exp(-(d / w) ** 2))
        return g
    for k, yk in enumerate((.036, .045, .054, .062)): g = crease(g, [(x, yk + .0022 * math.sin(x * 90 + k * 1.7) - .55 * x * x * (1 + k * .4)) for x in np.linspace(-.046 + k * .003, .044 - k * .002, 12)], .0011, .75)
    for a, y1 in ((.012, .010), (0, .0005), (-.012, -.008)): g = crease(g, [(EX + .016, a * .25 - .001), (EX + .026, y1)], .0010, .9)
    for pts, w, d in (([(EX - .015, -.010), (EX - .003, -.0165), (EX + .012, -.013)], .0014, .8), ([(EX - .012, -.016), (EX + .002, -.0235), (EX + .015, -.019)], .0014, .5), ([(.0165, -.036), (.024, -.046), (.0295, -.058), (.0305, -.068)], .0020, 1.0), ([(.0265, -.071), (.0290, -.080), (.0275, -.088)], .0016, .7), ([(.040, -.030), (.044, -.045), (.041, -.060)], .0030, .5)): g = crease(g, pts, w, d)
    im = bpy.data.images.new('lines', g.shape[1], g.shape[0], float_buffer=True); im.colorspace_settings.name = 'Non-Color'; p4 = np.ones((*g.shape, 4), np.float32); p4[..., :3] = (1 + g)[..., None]; im.pixels.foreach_set(p4.ravel()); im.pack()
    rs = me.attributes.new('rest', 'FLOAT_VECTOR', 'POINT'); front = (h.v[:, 2] < J['head'][2] + .02) & (h.v[:, 1] > EY - .13); rs.data.foreach_set('vector', np.stack([np.where(front, h.v[:, 0] / BW + .5, 0), (h.v[:, 1] - EY + .14) / BH, 0 * h.v[:, 0]], 1).astype(np.float32).ravel())
    ra, sx_, mp_, li = n.new('ShaderNodeAttribute'), n.new('ShaderNodeSeparateXYZ'), n.new('ShaderNodeCombineXYZ'), n.new('ShaderNodeTexImage'); ra.attribute_name = 'rest'; l.new(ra.outputs['Vector'], sx_.inputs[0]); li.image = im; li.extension = 'EXTEND'; l.new(sx_.outputs[0], mp_.inputs[0]); l.new(sx_.outputs[1], mp_.inputs[1]); l.new(mp_.outputs[0], li.inputs[0])
    b2 = n.new('ShaderNodeBump'); b2.inputs['Strength'].default_value = 1.0; b2.inputs['Distance'].default_value = .0026; l.new(li.outputs[0], b2.inputs['Height']); l.new(bp.outputs[0], b2.inputs['Normal']); l.new(b2.outputs[0], b.inputs['Normal'])
    dk = n.new('ShaderNodeMix'); dk.data_type = 'RGBA'; dk.inputs[6].default_value = (.58, .40, .32, 1); dk.inputs[7].default_value = (1, 1, 1, 1); l.new(li.outputs[0], dk.inputs[0]); mu = n.new('ShaderNodeMix'); mu.data_type = 'RGBA'; mu.blend_type = 'MULTIPLY'; mu.inputs[0].default_value = 1; l.new(hs.outputs[0], mu.inputs[6]); l.new(dk.outputs[2], mu.inputs[7]); em = n.new('ShaderNodeEmission'); l.new(mu.outputs[2], em.inputs[0]); out = n['Material Output']
    sc.render.engine = 'CYCLES'; sc.cycles.device = 'CPU'; sc.cycles.samples = 4; sc.render.bake.margin = 6; bpy.context.view_layer.objects.active = o; o.select_set(True)
    for kind, name, cs in (('EMIT', 'skin_color', 'sRGB'), ('NORMAL', 'skin_normal', 'Non-Color')):
        img = bpy.data.images.new(name, 2048, 2048); img.colorspace_settings.name = cs; tx = n.new('ShaderNodeTexImage'); tx.image = img; n.active = tx; l.new((em if kind == 'EMIT' else b).outputs[0], out.inputs[0]); bpy.ops.object.bake(type=kind, margin=6); img.filepath_raw = os.path.join(WORK, f'{name}.png'); img.file_format = 'PNG'; img.save(); print(name, flush=True)
    open(os.path.join(WORK, 'eye.png'), 'wb').write(H.picture([x for x in H.pack().namelist() if x.startswith('eyes/materials') and 'brown' in x and x.endswith('.png')][0]).read())


def simulate(name):
    """One motion with the robe falling over him, recorded FPS times a second."""
    import bpy, time
    from mathutils import Vector
    what, T, loop, speed = CLIPS[name]; d = np.load(os.path.join(WORK, 'base.npz')); bpy.ops.wm.read_factory_settings(use_empty=True); sc = bpy.context.scene; sc.render.fps = 60; SUB = 60 // FPS; faces = [f[0] for f in H.base()[2] if f[2] == 'body']; clock = time.time()
    n = round(T * FPS); step = T / n; start, settle = 1.0, .6; rounds = (max(1, math.ceil(2.4 / T)) if loop else 0); total = start + settle + rounds * T + (T if loop else T); base_turn, base_W, base_at = BASE()
    def at_time(t):
        """The pose, and how far on he is; first from the pose the robe was cut in to the start of the motion."""
        u = t - start - settle; first = what(0.)
        if u >= 0: tr = pose(what(u % T if loop else min(u, T))); return tr, speed * max(u, 0)
        k = S((t) / start); q = {**first}; b0 = {**trunk(), 'feet': feet(), 'hands': AWAY, 'move': (0, 0, 0)}
        for key in ('hips', 'belly', 'waist', 'chest', 'neck', 'neck2', 'head', 'move'): q[key] = tuple(V3(*b0[key]) * (1 - k) + V3(*first.get(key, (0, 0, 0))) * k)
        q['feet'] = {s: (b0['feet'][s][0] * (1 - k) + first['feet'][s][0] * k, b0['feet'][s][1] * (1 - k) + first['feet'][s][1] * k, b0['feet'][s][2] * (1 - k) + first['feet'][s][2] * k) for s in 'LR'}
        # Hands go round in front of the robe, not through it.
        q['hands'] = hands(b0['hands'], first['hands'], k, by=(0, 0, -.06 * math.sin(math.pi * k))); return pose(q), 0.
    me = bpy.data.meshes.new('body'); me.from_pydata([B(p) for p in h.v], [], faces); body = bpy.data.objects.new('body', me); sc.collection.objects.link(body)
    rv, quads, pin = d['robe'], d['quads'], d['pin']; rm = bpy.data.meshes.new('robe'); rm.from_pydata([B(p) for p in rv], [], [tuple(dict.fromkeys(q)) for q in quads.tolist()]); robe = bpy.data.objects.new('robe', rm); sc.collection.objects.link(robe); vg = robe.vertex_groups.new(name='pin')
    # The pinned part goes with chest and collar bones, the cuffs loosely with the wrists.
    names = ['chest', 'clavL', 'clavR', 'neck', 'cuffL', 'cuffR']; place_ = lambda a: {**a, 'cuffL': a['foreL'], 'cuffR': a['foreR']}; bt, ba = base_W, place_(base_at); wt = np.zeros((len(rv), 6)); sd = np.clip((np.abs(rv[:, 0]) - .07) / .10, 0, 1); wt[:, 1] = sd * (rv[:, 0] < 0); wt[:, 2] = sd * (rv[:, 0] > 0); wt[:, 3] = np.clip((rv[:, 1] - ba['neck'][1] + .02) / .06, 0, 1) * (1 - sd) * .5; wt[:, 0] = 1 - wt[:, 1:].sum(1)
    for i, s in ((4, 'L'), (5, 'R')): cu = d['cuff' + s] * (pin <= 0); wt[cu > 0] = 0; wt[cu > 0, i] = 1; pin = np.maximum(pin, CUFF * cu)
    for i in np.nonzero(pin > 0)[0]: vg.add([int(i)], float(pin[i]), 'REPLACE')
    from mathutils import Matrix, Quaternion
    arm = bpy.data.armatures.new('hang'); rig = bpy.data.objects.new('hang', arm); sc.collection.objects.link(rig); bpy.context.view_layer.objects.active = rig; bpy.ops.object.mode_set(mode='EDIT'); C_ = np.array([[1, 0, 0], [0, 0, -1], [0, 1, 0]], float); eye = np.eye(3)
    own = [b for b in H.JOINTS if b in base_W and h.weights[:, H.JOINTS.index(b)].max() > 0]
    # Each bone: its name, where it is and how it is turned when nothing moves, and whose moves it makes.
    bones_ = [(f'to-{b}', ba[b], bt[b], b) for b in names] + [(f'in-{b}', J[b], eye, b) for b in own]
    for n_, p_, _, _ in bones_: e = arm.edit_bones.new(n_); e.head = B(p_); e.tail = B(p_ + [0, .1, 0])
    bpy.ops.object.mode_set(mode='OBJECT')
    for o_, pre, list_, ws in ((robe, 'to-', names, wt), (body, 'in-', own, h.weights[:, [H.JOINTS.index(b) for b in own]])):
        for i, b in enumerate(list_):
            g = o_.vertex_groups.new(name=pre + b)
            for k in np.nonzero(ws[:, i] > 1e-3)[0]: g.add([int(k)], float(ws[k, i]), 'REPLACE')
        am = o_.modifiers.new('A', 'ARMATURE'); am.object = rig
    body.modifiers.new('C', 'COLLISION'); body.collision.thickness_outer = .008; body.collision.thickness_inner = .03; body.collision.cloth_friction = float(os.environ.get('FRIC', 4)); body.collision.use_culling = False
    curves = {}
    def hang(f, W, at, on):
        at = place_(at)
        for n_, p_, r_, b in bones_:
            R = Matrix((C_ @ (W[b] @ r_.T) @ C_.T).tolist()).to_4x4(); D = Matrix.Translation(Vector(B(at[b] - V3(0, 0, on)))) @ R @ Matrix.Translation(-Vector(B(p_))); M0 = arm.bones[n_].matrix_local; m = M0.inverted() @ D @ M0; q = m.to_quaternion(); c_ = curves.setdefault(n_, []); q = -q if c_ and Quaternion(c_[-1][1][3:]).dot(q) < 0 else q; c_.append((f, (*m.to_translation(), *q)))
    def lay():
        rig.animation_data_create(); act = bpy.data.actions.new('moves'); rig.animation_data.action = act
        for n_, c_ in curves.items():
            pb = rig.pose.bones[n_]; pb.rotation_mode = 'QUATERNION'; pb.keyframe_insert('location', frame=1); pb.keyframe_insert('rotation_quaternion', frame=1)
        bag = act.layers[0].strips[0].channelbags[0]
        for fc in bag.fcurves:
            n_ = fc.data_path.split('"')[1]; j = fc.array_index + (3 if 'quaternion' in fc.data_path else 0); c_ = curves[n_]; fc.keyframe_points.clear(); fc.keyframe_points.add(len(c_)); fc.keyframe_points.foreach_set('co', np.array([(f, v[j]) for f, v in c_], np.float32).ravel())
            for kp in fc.keyframe_points: kp.interpolation = 'LINEAR'
            fc.update()
    if name in ('sit', 'sitdown'): bpy.ops.mesh.primitive_cylinder_add(radius=.17, depth=.05, location=B((0, SEAT - .035, .42))); st = bpy.context.object; st.modifiers.new('C', 'COLLISION'); st.collision.thickness_outer = .006
    cm = robe.modifiers.new('Cloth', 'CLOTH'); cs = cm.settings; cs.quality = int(os.environ.get('QUAL', 5)); cs.mass = .30; cs.tension_stiffness = cs.compression_stiffness = 15; cs.shear_stiffness = 5; cs.bending_stiffness = float(os.environ.get('BEND', 6)); cs.vertex_group_mass = 'pin'; cs.pin_stiffness = 1; cs.air_damping = 1.6; cs.tension_damping = cs.compression_damping = cs.shear_damping = 8; cs.bending_damping = .6; cs.shrink_min = -.02; c = cm.collision_settings; c.collision_quality = int(os.environ.get('CQ', 3)); c.use_self_collision = True; c.self_distance_min = .004; c.distance_min = .006; cs.use_dynamic_mesh = False
    frames = round(total * 60); cm.point_cache.frame_start = 1; cm.point_cache.frame_end = frames + 2; sc.frame_end = frames + 2; got, bones, props, poses = [], [], [], {}
    for f in range(1, frames + 3): (tu, W_, at_), on_ = at_time((f - 1) / 60); hang(f, W_, at_, on_); poses[f] = ((tu, W_, at_), on_)
    lay()
    begin = start + settle + rounds * T
    for f in range(1, frames + 2):
        sc.frame_set(f); u = (f - 1) / 60 - begin; k = round(u * FPS)
        ev = robe.evaluated_get(bpy.context.evaluated_depsgraph_get()); 
        if abs(u * FPS - k) < 1e-3 and (-4 if loop else 0) <= k <= n:
            (turn, W, at), on = poses[f]; got.append((k, L_(co(ev.data)) + [0, 0, on])); bones.append((k, [(at[b].copy(), W[b].copy()) for b in SEEN])); p = what((k / FPS) % T if loop else k / FPS); props.append((k, {q: p[q] for q in PROPS if q in p}, p.get('tip', 0)))
        if f % 60 == 0: print(name, f, frames, round(time.time() - clock), 's', flush=True)
    rob = {k: v for k, v in got}; bon = {k: v for k, v in bones}; pro = {k: (a, b) for k, a, b in props}
    if loop:        # its last four pictures run into those just before its first
        for i in range(4): t = (i + 1) / 5; rob[n - 4 + i] = rob[n - 4 + i] * (1 - t) + rob[-4 + i] * t
        span = range(n)
    else: span = range(n + 1)
    np.savez(os.path.join(WORK, f'{name}.npz'), robe=np.array([rob[k] for k in span], np.float32), place=np.array([[q[0] for q in bon[k]] for k in span], np.float32), turn=np.array([[q[1] for q in bon[k]] for k in span], np.float32),
             props=np.array([[np.concatenate([pro[k][0][q][0], pro[k][0][q][1], [1]]) if q in pro[k][0] else np.zeros(7) for q in PROPS] for k in span], np.float32), tip=np.array([pro[k][1] for k in span], np.float32)); print(name, 'done', len(span), round(time.time() - clock), 's')


def dress():
    """Bands, collar and beads, laid on the robe as it hangs on him standing; his shoes. -> dress.npz"""
    import bpy, bmesh
    from mathutils import Vector
    from mathutils.bvhtree import BVHTree
    b = np.load(os.path.join(WORK, 'base.npz')); st = np.load(os.path.join(WORK, 'stand.npz'))['robe'][0].astype(float); quads = [tuple(dict.fromkeys(q)) for q in b['quads'].tolist()]; tris = [t for q in quads for t in ([(q[0], q[1], q[2]), (q[0], q[2], q[3])] if len(q) == 4 else [q])]; tree = BVHTree.FromPolygons([Vector(p) for p in st], tris); _, _, at = pose(stand(0.)); neck = at['neck']
    verts, faces, kind, hold = [], [], [], []
    def bind(p, n0=None):
        """The triangle a spot hangs on, its shares in the corners, and how far it stands off."""
        q, nr, i, _ = tree.find_nearest(Vector(p)); t = tris[i]; A, B_, C = (st[k] for k in t); q = V3(*q); m = np.stack([A - C, B_ - C], 1); u = np.linalg.lstsq(m, q - C, rcond=None)[0]; n = unit(np.cross(B_ - A, C - A)); hold.append((*t, u[0], u[1], 1 - u[0] - u[1], (V3(*p) - q) @ n))
    def band(path, wide, lift, tone, n=44):
        P = np.array(path, float); t = np.linspace(0, len(P) - 1, n); fine = np.stack([np.interp(t, range(len(P)), P[:, k]) for k in range(3)], 1); hits = [tree.find_nearest(Vector(p)) for p in fine]; mid = V3(0, 0, neck[2]); nr = []
        for h_ in hits: c = V3(0, h_[0][1], mid[2]); nr.append(V3(*h_[1]) if V3(*h_[1]) @ (V3(*h_[0]) - c) > 0 else -V3(*h_[1]))
        nr = np.array(nr)
        for _ in range(8): nr = np.array([unit(nr[max(i - 1, 0)] + nr[i] + nr[min(i + 1, n - 1)]) for i in range(n)])
        US = ((-.5, .15), (-.44, 1), (-.22, 1.1), (0, 1.1), (.22, 1.1), (.44, 1), (.5, .15)); on = np.array([V3(*h_[0]) for h_ in hits]); rows = []
        for _ in range(3): on = np.array([(on[max(i - 1, 0)] + 2 * on[i] + on[min(i + 1, n - 1)]) / 4 for i in range(n)])
        for i in range(n):
            d = unit(on[min(i + 1, n - 1)] - on[max(i - 1, 0)]); side = unit(np.cross(d, nr[i])); row = []
            for u, li in US: q = on[i] + side * u * wide; g = tree.ray_cast(Vector(q + nr[i] * .06), Vector(-nr[i]), .14); g = V3(*(g[0] if g[0] is not None else tree.find_nearest(Vector(q))[0])); row.append(g + nr[i] * lift * li)
            rows.append(row)
        rows = np.array(rows)
        for _ in range(4): rows = (rows[np.maximum(np.arange(n) - 1, 0)] + 2 * rows + rows[np.minimum(np.arange(n) + 1, n - 1)]) / 4
        a0 = len(verts)
        for i in range(n):
            for j in range(7): verts.append(rows[i][j]); kind.append(tone); bind(rows[i][j])
        for i in range(n - 1):
            for j in range(6): a = a0 + 7 * i + j; faces.append((a, a + 1, a + 8, a + 7))
    fz = neck[2] - .10; ny = neck[1]
    right = [(.0, ny + .055, neck[2] + .11), (.085, ny + .045, neck[2] + .05), (.092, ny + .015, neck[2] - .04), (.060, ny - .06, fz - .07), (-.03, ny - .18, fz - .12), (-.10, ny - .28, fz - .12), (-.165, ny - .38, fz - .08)]; left = [(.0, ny + .055, neck[2] + .11), (-.085, ny + .045, neck[2] + .05), (-.092, ny + .015, neck[2] - .04), (-.060, ny - .06, fz - .07), (-.015, ny - .135, fz - .12)]
    band(left, .050, .007, 1, 34); band(right, .050, .011, 1)
    nb = len(verts); beads = []
    for i in range(46):
        a = 6.28318 * i / 46; x, y = math.sin(a) * .100, math.cos(a); p0 = V3(x, ny - .125 + y * .15, neck[2] - .10 - .06 * (1 - y) / 2 if math.cos(a) < .55 else neck[2] + .02); g = tree.ray_cast(Vector(p0 + [0, 0, -.30]), Vector((0, 0, 1)))
        if g[0] is None or y > .62: continue
        beads.append(V3(*g[0]) + [0, .002, -.0155]); bind(beads[-1])
    print('band', nb, 'beads', len(beads))
    # Shoes: the feet, thicker, in one smooth skin.
    v = h.v; fs = [f[0] for f in H.base()[2] if f[2] == 'body']; tri = np.array([(f[0], f[i], f[i + 1]) for f in fs for i in range(1, len(f) - 1)]); nn = np.zeros_like(v); cr = np.cross(v[tri[:, 1]] - v[tri[:, 0]], v[tri[:, 2]] - v[tri[:, 0]]); [np.add.at(nn, tri[:, k], cr) for k in range(3)]; nn /= np.maximum(np.linalg.norm(nn, axis=1, keepdims=True), 1e-9); skin = sorted({i for f in fs for i in f}); sv, sf = [], []
    bpy.ops.wm.read_factory_settings(use_empty=True)
    for s in 'LR':
        k = -1 if s == 'L' else 1; bm = bmesh.new(); vs = [bm.verts.new(v[i] + nn[i] * .0105) for i in skin if v[i, 1] < .072 and v[i, 0] * k > 0]; g_ = bmesh.ops.convex_hull(bm, input=vs); bmesh.ops.delete(bm, geom=list({x for x in g_['geom_interior'] + g_['geom_unused'] if isinstance(x, bmesh.types.BMVert)}), context='VERTS'); me = bpy.data.meshes.new('shoe'); bm.to_mesh(me); o = bpy.data.objects.new('shoe', me); bpy.context.scene.collection.objects.link(o)
        m = o.modifiers.new('R', 'REMESH'); m.mode = 'VOXEL'; m.voxel_size = .009; q = o.modifiers.new('M', 'SMOOTH'); q.factor = .5; q.iterations = 5; me = bpy.data.meshes.new_from_object(o.evaluated_get(bpy.context.evaluated_depsgraph_get())); a0 = len(sv); sv += [tuple(x.co) for x in me.vertices]; sf += [tuple(i + a0 for i in p.vertices) for p in me.polygons]
    print('shoes', len(sv), len(sf)); np.savez(os.path.join(WORK, 'dress.npz'), v=np.array(verts + beads), faces=np.array(faces), nband=nb, hold=np.array(hold), shoe=np.array(sv), shoef=np.array([f if len(f) == 4 else (*f, f[0]) for f in sf]))


if __name__ == '__main__':
    os.makedirs(WORK, exist_ok=True); args = sys.argv[sys.argv.index('--') + 1:] if '--' in sys.argv else sys.argv[1:]
    if args[0] == 'base': make_base()
    if args[0] == 'clip': [simulate(n) for n in args[1:]]
    if args[0] == 'dress': dress()
    if args[0] == 'pack': import monk_pack; monk_pack.run()
