"""Motions of real people for the two who walk here, from CMU's recordings (assets/raw/cmu-mocap, .bvh).
Every joint's turn is told against one pose: upright, looking along -z, arms straight out to the sides with palms down, legs straight, feet flat and straight ahead (blender/human.py, `aligned`), so both people can move by them.
usage: python scripts/motions.py   -> public/assets/person/motions.bin"""
import json, math, os, sys, zlib
import numpy as np

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
RAW = os.path.join(ROOT, 'assets', 'raw', 'cmu-mocap')
UNIT = 0.05644          # metres in a unit of these files
FLIP = np.diag([-1.0, 1.0, -1.0])          # they look along +z
# All files claim 120 pictures a second; from how fast people fall in them, these were taken at 60.
SLOW = ('141', '143')
TRUNK = {'hips': 'Hips', 'belly': 'LowerBack', 'waist': 'Spine', 'chest': 'Spine1', 'neck': 'Neck', 'neck2': 'Neck1', 'head': 'Head'}
ARM = {'clav': 'Shoulder', 'arm': 'Arm', 'fore': 'ForeArm', 'hand': 'Hand'}


def about(axis, a):
    """Turns about x, y or z, one for each angle."""
    a = np.asarray(a, float); c, s = np.cos(a), np.sin(a); R = np.zeros(a.shape + (3, 3)); i = 'xyz'.index(axis); j, k = (i + 1) % 3, (i + 2) % 3; R[..., i, i] = 1; R[..., j, j] = R[..., k, k] = c; R[..., j, k] = -s; R[..., k, j] = s; return R


class Take:
    """One recording: where every joint is and how it is turned, picture by picture."""

    def __init__(self, name, fps=30):
        self.name = name; lines = open(os.path.join(RAW, f'{name}.bvh')).read().split('\n'); stack, names, off, up, chan = [], [], [], [], []; n = 0
        for n, line in enumerate(lines):
            t = line.split()
            if not t: continue
            if t[0] in ('ROOT', 'JOINT'): cur = len(names); names.append(t[1]); up.append(stack[-1] if stack else -1)
            elif t[0] == 'End': cur = len(names); names.append(names[stack[-1]] + '_end'); up.append(stack[-1])
            elif t[0] == '{': stack.append(cur)
            elif t[0] == '}': stack.pop()
            elif t[0] == 'OFFSET': off.append([float(x) for x in t[1:4]])
            elif t[0] == 'CHANNELS': chan += [(cur, c) for c in t[2:]]
            elif t[0] == 'MOTION': break
        rows = np.array([l.split() for l in lines[n + 3:] if l.strip()], float)[1:]          # the first picture is the T-pose
        true = 60 if name.split('_')[0] in SLOW else 120; m = len(rows); own = np.zeros((m, len(names), 3, 3)); own[:] = np.eye(3); at = np.zeros((m, len(names), 3)); R = own.copy(); shift = np.tile(np.array(off), (m, 1, 1))
        for col, (j, c) in enumerate(chan):
            if c.endswith('position'): shift[:, j, 'XYZ'.index(c[0])] = rows[:, col] + (0 if up[j] < 0 else off[j]['XYZ'.index(c[0])])
            else: own[:, j] = own[:, j] @ about(c[0].lower(), np.radians(rows[:, col]))
        for j, u in enumerate(up):
            if u < 0: R[:, j], at[:, j] = own[:, j], shift[:, j]
            else: R[:, j] = R[:, u] @ own[:, j]; at[:, j] = at[:, u] + np.einsum('nij,nj->ni', R[:, u], shift[:, j])
        self.names, self.off = names, np.array(off) * UNIT; step = true / fps; pick = np.arange(0, m - 1, step); i = pick.astype(int); f = pick - i
        # Between two pictures: near enough half way for a turn of a few degrees.
        self.at = (at[i] * (1 - f)[:, None, None] + at[i + 1] * f[:, None, None]) @ FLIP * UNIT; A = R[i] * (1 - f)[:, None, None, None] + R[i + 1] * f[:, None, None, None]; self.R = FLIP @ tidy(A) @ FLIP; self.fps = fps

    def place(self, name): return self.at[:, self.names.index(name)]
    def turn(self, name): return self.R[:, self.names.index(name)]
    def rest(self, name): return self.off[self.names.index(name)] @ FLIP


def tidy(A):
    """The nearest true turns."""
    u, _, v = np.linalg.svd(A); d = np.linalg.det(u @ v); u = u.copy(); u[..., :, 2] *= d[..., None]; return u @ v


def frame(along, toward):
    """Columns: along, toward made square to it, and the third."""
    d = along / np.linalg.norm(along, axis=-1, keepdims=True); f = toward - d * (toward * d).sum(-1, keepdims=True); f = f / np.maximum(np.linalg.norm(f, axis=-1, keepdims=True), 1e-9); return np.stack([d, f, np.cross(d, f)], -1)


def told(take):
    """Turns against the T-pose of every joint the recording knows, as seen from outside; and where hips and ankles are."""
    W = {n: take.turn(b) for n, b in TRUNK.items()}; at = {'hips': (take.place('LeftUpLeg') + take.place('RightUpLeg')) / 2}
    for s, side, k in (('L', 'Left', -1), ('R', 'Right', 1)):
        for n, b in ARM.items(): W[f'{n}{s}'] = take.turn(side + b)
        for n, a, b in (('thigh', 'UpLeg', 'Leg'), ('shin', 'Leg', 'Foot')): d = take.rest(side + b); W[f'{n}{s}'] = take.turn(side + a) @ frame(d, np.array([0, 0, -1.0])) @ frame(np.array([0, -1.0, 0]), np.array([0, 0, -1.0])).T
        W[f'foot{s}'] = take.turn(side + 'Foot'); W[f'toes{s}'] = take.turn(side + 'ToeBase'); at[f'foot{s}'] = take.place(side + 'Foot'); at[f'toes{s}'] = take.place(side + 'ToeBase'); at[f'hand{s}'] = take.place(side + 'Hand'); at[f'fore{s}'] = take.place(side + 'ForeArm'); at[f'arm{s}'] = take.place(side + 'Arm'); at[f'shin{s}'] = take.place(side + 'Leg'); at[f'thigh{s}'] = take.place(side + 'UpLeg')
    for n, b in (('chest', 'Spine1'), ('neck', 'Neck1'), ('head', 'Head'), ('crown', 'Head_end')): at[n] = take.place(b)
    return W, at


# ---------------------------------------------------------------- clips

# What a clip tells of the body, in this order; then where the hips are; then for either foot where the ankle is, and how it is pitched, turned, rolled, and its toes bent.
JOINTS = ['hips', 'belly', 'waist', 'chest', 'neck', 'neck2', 'head', 'clavL', 'armL', 'foreL', 'handL', 'clavR', 'armR', 'foreR', 'handR']
UP = {'belly': 'hips', 'waist': 'belly', 'chest': 'waist', 'neck': 'chest', 'neck2': 'neck', 'head': 'neck2', **{f'{a}{s}': f'{b}{s}' if b != 'chest' else b for s in 'LR' for a, b in (('clav', 'chest'), ('arm', 'clav'), ('fore', 'arm'), ('hand', 'fore'))}}
FPS = 30
PHASES = 32          # pictures in one round of a gait
# How the trunk is held on the whole, degrees back: people wear their markers differently, so only what moves is taken from the recording.
UPRIGHT = dict(hips=-2, belly=-1, waist=0, chest=0, neck=-4, neck2=-3, head=0)
GAITS = {
    # name: recording, from second, to second, how much after its foremost point the foot touches, when it lifts (share of a round, or None: at its hindmost point), lean
    'walk': ('07_12', 0.06, 2.15, 0.025, None, dict(hips=-5, belly=-4, waist=-3, chest=-3, neck=-9, neck2=-6, head=-1)),
    'run': ('35_22', 0.0, 1.28, 0.06, 0.31, dict(hips=-9, belly=-9, waist=-9, chest=-10, neck=-14, neck2=-10, head=-3)),
    'back': ('141_31', 1.0, 3.9, 0.0, None, dict(hips=-2, belly=0, waist=1, chest=2, neck=-4, neck2=-3, head=0)),
    'crouch': ('136_09', 3.2, 9.0, 0.03, None, dict(hips=-22, belly=-27, waist=-32, chest=-36, neck=-30, neck2=-18, head=-4)),
}
# name: recording, from second, to second, how fast it is played, seconds blended into its own start (for those that go on for ever)
SCENES = {
    'stand': ('113_21', 0.3, 11.2, 1.0, 1.4),
    'sit': ('143_18', 0.95, 3.75, 1.0, 0), 'rise': ('143_18', 9.75, 11.45, 1.0, 0),
    'jump': ('16_01', 0.35, 2.1, 1.0, 0),
    'stretch-woman': ('113_23', 1.6, 13.2, 1.6, 0), 'stretch-man': ('141_13', 0.75, 4.95, 0.9, 0),
    'wave-woman': ('113_27', 0.55, 4.1, 1.0, 0), 'wave-man': ('141_16', 0.0, 3.9, 1.0, 0),
}


def bent(degrees): return about('x', np.radians(degrees))
def middle(R): return tidy(R.mean(0))
def angles(F):
    """Pitch (toes up), turn (to the left) and roll of a foot: F = pitch * turn * roll, so that a foot may stand on its very tip."""
    f = -F[..., :, 2]; return np.stack([np.arctan2(f[..., 1], -f[..., 2]), np.arcsin(np.clip(-f[..., 0], -1, 1)), np.arctan2(-F[..., 0, 1], F[..., 0, 0])], -1)


def steady(x, t):
    """The straight line that fits best: where from, how fast."""
    A = np.stack([np.ones_like(t), t], 1); return np.linalg.lstsq(A, x, rcond=None)[0]


def legs(take): return sum(np.linalg.norm(take.rest(b)) for b in ('LeftLeg', 'LeftFoot'))


def arrange(W, at, heading, origin, long, lean, still):
    """Every joint's turn against the one it hangs on, seen by someone at `origin` (one for each picture) who looks along `heading`; lengths in legs. `still`: the pictures in which the trunk is held as `lean` says."""
    c, s = heading; R = np.array([[c, 0, s], [0, 1, 0], [-s, 0, c]]).T; n = len(W['hips']); W = {k: R @ v for k, v in W.items()}
    for j, a in lean.items(): W[j] = W[j] @ middle(W[j][still]).T @ bent(a)
    # The elbow of these skeletons is hinged a third of the way round.
    for k in 'LR': W[f'arm{k}'] = W[f'arm{k}'] @ bent(30); W[f'fore{k}'] = W[f'fore{k}'] @ bent(30)
    own = np.stack([W['hips'], *(np.einsum('nji,njk->nik', W[UP[j]], W[j]) for j in JOINTS[1:])], 1); place = lambda p: (p - origin) @ R.T / long
    feet = []
    for k in 'LR':
        a, t = angles(W[f'foot{k}']), angles(W[f'toes{k}'])[:, 0]; feet.append(np.concatenate([place(at[f'foot{k}']), a, (t - a[:, 0])[:, None]], 1))
    return own, place(at['hips']), np.stack(feet, 1)


def level(feet, flat):
    """Lays the foot flat where it stands: heights from the ankle of a standing foot, pitch and roll from the sole. `flat`: a list of pictures for each foot."""
    for k in (0, 1): f = feet[:, k]; f[:, [1, 3, 5, 6]] -= np.median(f[flat[k]][:, [1, 3, 5, 6]], 0)
    return feet


def mirrored(own, hips, feet):
    M = np.diag([-1.0, 1, 1]); swap = [JOINTS.index(j[:-1] + {'L': 'R', 'R': 'L'}[j[-1]]) if j[-1] in 'LR' and j not in ('hips',) else i for i, j in enumerate(JOINTS)]
    f = feet[:, ::-1].copy(); f[..., 0] *= -1; f[..., 4] *= -1; f[..., 5] *= -1; return M @ own[:, swap] @ M, hips * [-1, 1, 1], f


def gait(name):
    """One round of a gait, the left foot touching the ground at its start and the right one half way through."""
    file, a, b, late, lift, lean = GAITS[name]; fps = 120; take = Take(file, fps); W, at = told(take); i = slice(int(a * fps), int(b * fps)); W, at = {k: v[i] for k, v in W.items()}, {k: v[i] for k, v in at.items()}; t = np.arange(len(at['hips'])) / fps
    line = steady(at['hips'] * [1, 0, 1], t); v = line[1]; speed = np.linalg.norm(v); go = v / speed; look = -middle(W['hips'])[:, 2]; ahead = 1 if look @ go > 0 else -1; f = go * ahead; heading = (-f[2], -f[0]); long = legs(take); origin = line[0] + t[:, None] * v
    own, hips, feet = arrange(W, at, heading, origin, long, lean, slice(None))
    # A foot is foremost just before it touches and hindmost as it lifts.
    way = [-feet[:, k, 2] * ahead for k in (0, 1)]; near = int(0.22 * fps); top = [[j for j in range(1, len(t) - 1) if w[j] == w[max(0, j - near):j + near + 1].max()] for w in way]; low = [[j for j in range(1, len(t) - 1) if w[j] == w[max(0, j - near):j + near + 1].min()] for w in way]
    touch = [[j / fps + late for j in q] for q in top]; rounds = []
    for k in (0, 1):
        for t0, t1 in zip(touch[k], touch[k][1:]):
            mid = [x for x in touch[1 - k] if t0 < x < t1]
            if mid and t1 < t[-1]: rounds.append((k, t0, mid[0], t1))
    if not rounds: raise SystemExit(f'{name}: no whole round found, touches at {touch}')
    # Some of the floors were not quite level.
    seen = lambda x, s: np.interp(s, t, x); climb = np.sum([seen(hips[:, 1], t1) - seen(hips[:, 1], t0) for _, t0, _, t1 in rounds]) / np.sum([t1 - t0 for _, t0, _, t1 in rounds]); hips[:, 1] -= climb * t; feet[:, :, 1] -= climb * t[:, None]
    period = np.mean([r[3] - r[1] for r in rounds]); up = lift or np.mean([(min(x / fps for x in low[k] if x / fps > t0) - t0) / (t1 - t0) for k, t0, _, t1 in rounds if any(x / fps > t0 for x in low[k])]); sums = None
    for k, t0, tm, t1 in rounds:
        # Time runs a little unevenly so that the other foot touches half way.
        q = np.arange(PHASES) / PHASES; when = np.where(q < 0.5, t0 + (tm - t0) * q * 2, tm + (t1 - tm) * (q * 2 - 1)) * fps; j = when.astype(int); g = when - j; pick = lambda x: x[j] * (1 - g).reshape(-1, *[1] * (x.ndim - 1)) + x[j + 1] * g.reshape(-1, *[1] * (x.ndim - 1)); one = (tidy(pick(own)), pick(hips), pick(feet)); one = mirrored(*one) if k else one; sums = one if sums is None else tuple(s + x for s, x in zip(sums, one))
    own, hips, feet = tidy(sums[0]), sums[1] / len(rounds), sums[2] / len(rounds); hips[:, [0, 2]] -= hips[:, [0, 2]].mean(0) * [0, 1]
    # Both halves alike.
    o2, h2, f2 = (np.roll(x, -PHASES // 2, 0) for x in mirrored(own, hips, feet)); own, hips, feet = tidy(own + o2), (hips + h2) / 2, (feet + f2) / 2
    flat = [((np.arange(PHASES) / PHASES - 0.5 * k) % 1 > 0.3 * up) & ((np.arange(PHASES) / PHASES - 0.5 * k) % 1 < 0.55 * up) for k in (0, 1)]; base = [np.median(feet[flat[k], k, 1]) for k in (0, 1)]; hips[:, 1] -= np.mean(base); feet = level(feet, flat)
    print(f'{name:8s} {len(rounds)} rounds of {period:.3f} s, {2 / period:.2f} steps/s, {speed:.2f} m/s, foot down for {up:.2f} of a round')
    return dict(loop=True, seconds=round(float(period), 4), speed=round(float(speed / long), 4), ahead=ahead, up=round(float(up), 4)), own, hips, feet


def scene(name):
    """Something done once, on the spot, starting from standing."""
    file, a, b, fast, blend = SCENES[name]; take = Take(file, 60); W, at = told(take); i = slice(int(a * 60), int(b * 60)); W, at = {k: v[i] for k, v in W.items()}, {k: v[i] for k, v in at.items()}; n = len(at['hips']); first = slice(0, 10) if not blend else slice(None); long = legs(take)
    # Seen from between the feet, along the way they and the hips point at the start.
    at0 = (at['footL'][first].mean(0) + at['footR'][first].mean(0)) / 2 * [1, 0, 1]; f = -middle(W['hips'][first])[:, 2] * [1, 0, 1]; f = f / np.linalg.norm(f)
    if name == 'rise': at0 = (at['footL'][-10:].mean(0) + at['footR'][-10:].mean(0)) / 2 * [1, 0, 1]; f = -middle(W['hips'][-10:])[:, 2] * [1, 0, 1]; f = f / np.linalg.norm(f); first = slice(n - 10, n)
    own, hips, feet = arrange(W, at, (-f[2], -f[0]), at0, long, UPRIGHT, first); flat = [np.arange(n)[first]] * 2; hips[:, 1] -= np.mean([np.median(feet[first][:, k, 1]) for k in (0, 1)]); feet = level(feet, flat)
    when = np.arange(0, n - 1.001, 60 / FPS * fast); j = when.astype(int); g = when - j; pick = lambda x: x[j] * (1 - g).reshape(-1, *[1] * (x.ndim - 1)) + x[j + 1] * g.reshape(-1, *[1] * (x.ndim - 1)); own, hips, feet = tidy(pick(own)), pick(hips), pick(feet)
    if blend:
        m = int(blend * FPS); s = np.arange(m) / m; s = s * s * (3 - 2 * s); mix = lambda x: np.concatenate([x[-m:] * (1 - s).reshape(-1, *[1] * (x.ndim - 1)) + x[:m] * s.reshape(-1, *[1] * (x.ndim - 1)), x[m:-m]]); own, hips, feet = tidy(mix(own)), mix(hips), mix(feet)
    print(f'{name:14s} {len(own) / FPS:.2f} s, hips {hips[:, 1].min():.2f} to {hips[:, 1].max():.2f} legs high'); return dict(loop=bool(blend), seconds=round(len(own) / FPS, 4), speed=0, ahead=1, up=1), own, hips, feet


def quaternions(R):
    """x, y, z, w; w never below nought."""
    m = R.reshape(-1, 3, 3); q = np.zeros((len(m), 4)); q[:, 3] = np.sqrt(np.maximum(0, 1 + m[:, 0, 0] + m[:, 1, 1] + m[:, 2, 2])) / 2
    for i in range(3): j, k = (i + 1) % 3, (i + 2) % 3; q[:, i] = np.sqrt(np.maximum(0, 1 + m[:, i, i] - m[:, j, j] - m[:, k, k])) / 2 * np.where(m[:, k, j] - m[:, j, k] < 0, -1, 1)
    return (q / np.linalg.norm(q, axis=1, keepdims=True)).reshape(*R.shape[:-2], 4)


def write(file, clips):
    """A list of what is in it, then for every clip each number's run through time, as steps from one picture to the next."""
    told_, planes = {}, []
    for name, (info, own, hips, feet) in clips.items():
        a = np.concatenate([quaternions(own).reshape(len(own), -1) * 32767, hips * 8000, (feet * np.array([8000] * 3 + [8000] * 4)).reshape(len(own), -1)], 1); a = np.round(a).astype(np.int16); told_[name] = {**info, 'frames': len(a)}; d = np.diff(a, axis=0, prepend=np.zeros((1, a.shape[1]), np.int16)).astype(np.int16).T; planes += [(d & 255).astype(np.uint8).tobytes(), (d >> 8 & 255).astype(np.uint8).tobytes()]
    text = json.dumps({'joints': JOINTS, 'clips': told_}, separators=(',', ':')).encode(); raw = len(text).to_bytes(4, 'little') + text + b''.join(planes); packed = zlib.compress(raw, 9)
    with open(file, 'wb') as f: f.write(packed)
    print(f'{os.path.relpath(file, ROOT)}: {len(packed)} bytes')


def everything(): return {**{n: gait(n) for n in GAITS}, **{n: scene(n) for n in SCENES}}


if __name__ == '__main__': write(os.path.join(ROOT, 'public', 'assets', 'person', 'motions.bin'), everything())
