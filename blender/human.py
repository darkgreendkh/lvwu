"""The two people who can walk here, reckoned from MakeHuman's body (CC0): shape, joints, and what each spot of skin hangs on.
Only numpy, so that scripts outside Blender can use it too. Metres, layout axes: y up, looking along -z, left hand at -x, soles of the shoes at y = 0."""
import functools, gzip, io, json, os, zipfile
import numpy as np

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
RAW = os.path.join(ROOT, 'assets', 'raw')
EYES = 1.50          # the eyes of the walker, src/config.ts
SOLE = 0.018         # how much the shoes lift one

# How each is made up: shares of MakeHuman's shapes for young adults, and small changes of face and figure.
WHO = {
    'woman': {'sex': 'female', 'muscle': 0.46, 'weight': 0.30, 'ideal': 0.45, 'brows': 'eyebrow001', 'lashes': 'eyelashes01', 'face': {
        'mouth-corner-puller': 0.32, 'eye-?-slit': 0.10, 'eyebrows-?-inner-up': 0.16, 'mouth-scale-horiz-decr': 0.25, 'mouth-upperlip-volume-decr': 0.35, 'mouth-lowerlip-volume-decr': 0.35, 'mouth-lowerlip-height-decr': 0.2,
        'head-oval': 0.35, 'chin-triangle': 0.25, 'chin-width-decr': 0.2, '?-eye-scale-incr': 0.18, 'nose-scale-horiz-decr': 0.25, 'nose-point-width-decr': 0.2, '?-cheek-bones-decr': 0.2}},
    'man': {'sex': 'male', 'muscle': 0.54, 'weight': 0.40, 'ideal': 0.35, 'brows': 'eyebrow012', 'lashes': 'eyelashes01', 'face': {
        'mouth-corner-puller': 0.24, 'eyebrows-?-inner-up': 0.13, 'mouth-upperlip-volume-decr': 0.6, 'mouth-lowerlip-volume-decr': 0.6, 'mouth-upperlip-height-decr': 0.3, 'mouth-lowerlip-height-decr': 0.4,
        'nose-scale-horiz-decr': 0.3, 'nose-volume-decr': 0.3, 'head-rectangular': 0.2, 'chin-prominent-incr': 0.2, '?-eye-scale-incr': 0.1}},
}

SIDES = ('L', 'R')
FINGERS = ('thumb', 'index', 'middle', 'ring', 'little')
# Name, what it hangs from, and the bones of MakeHuman's own skeleton that go into it. `.S` stands for the side.
BONES = [
    ('hips', None, ['root', 'pelvis.L', 'pelvis.R']), ('belly', 'hips', ['spine05']), ('waist', 'belly', ['spine04', 'spine03']), ('chest', 'waist', ['spine02', 'spine01', 'breast.L', 'breast.R']),
    ('neck', 'chest', ['neck01']), ('neck2', 'neck', ['neck02', 'neck03']), ('head', 'neck2', ['head', '*face']),
    *[b for s in SIDES for b in ((f'eye{s}', 'head', [f'eye.{s}']), (f'lid{s}', 'head', [f'orbicularis03.{s}']))],
    *[b for s in SIDES for b in (
        (f'clav{s}', 'chest', [f'clavicle.{s}']), (f'cap{s}', f'clav{s}', [f'shoulder01.{s}']), (f'arm{s}', f'clav{s}', [f'upperarm01.{s}']), (f'armb{s}', f'arm{s}', [f'upperarm02.{s}']),
        (f'fore{s}', f'arm{s}', [f'lowerarm01.{s}']), (f'foreb{s}', f'fore{s}', [f'lowerarm02.{s}']), (f'hand{s}', f'fore{s}', [f'wrist.{s}', *(f'metacarpal{i}.{s}' for i in range(1, 5))]),
        *[(f'{f}{k}{s}', f'hand{s}' if k == 1 else f'{f}{k - 1}{s}', [f'finger{i + 1}-{k}.{s}']) for i, f in enumerate(FINGERS) for k in (1, 2, 3)],
        (f'thigh{s}', 'hips', [f'upperleg01.{s}']), (f'thighb{s}', f'thigh{s}', [f'upperleg02.{s}']), (f'shin{s}', f'thigh{s}', [f'lowerleg01.{s}']), (f'shinb{s}', f'shin{s}', [f'lowerleg02.{s}']),
        (f'foot{s}', f'shin{s}', [f'foot.{s}']), (f'toes{s}', f'foot{s}', [f'toe{i}-{k}.{s}' for i in range(1, 6) for k in (1, 2, 3)]))],
    *[(f'tail{k}', 'head' if k == 1 else f'tail{k - 1}', []) for k in (1, 2, 3, 4)],
]
JOINTS = [b[0] for b in BONES]
PARENT = [-1 if b[1] is None else JOINTS.index(b[1]) for b in BONES]


# The joints whose own turn a pose tells; the others share it out: `cap` half of the arm's lift, `armb`, `foreb`, `thighb` and `shinb` the twist.
HELPERS = {f'{a}{s}': f'{b}{s}' for s in SIDES for a, b in (('cap', 'arm'), ('armb', 'arm'), ('foreb', 'fore'), ('thighb', 'thigh'), ('shinb', 'shin'))}


def about(axis, degrees):
    """A turn about an axis."""
    a = np.array(axis, float); a /= np.linalg.norm(a); t = np.radians(degrees); K = np.array([[0, -a[2], a[1]], [a[2], 0, -a[0]], [-a[1], a[0], 0]])
    return np.eye(3) + np.sin(t) * K + (1 - np.cos(t)) * K @ K


def frame(along, toward):
    """Three directions as columns: along a limb, the way it bends, and the axis it bends about."""
    d = np.array(along, float); d /= np.linalg.norm(d); f = np.array(toward, float); f = f - d * (f @ d); f /= np.linalg.norm(f)
    return np.stack([d, f, np.cross(d, f)], 1)


def part_way(R, share):
    """That share of a turn."""
    t = np.arccos(np.clip((np.trace(R) - 1) / 2, -1, 1))
    if t < 1e-6: return np.eye(3)
    a = np.array([R[2, 1] - R[1, 2], R[0, 2] - R[2, 0], R[1, 0] - R[0, 1]])
    return about(a, np.degrees(t) * share)


# Where the hair starts, all round the head: degrees from straight ahead, and how high.
HAIRLINE = {
    'woman': [(0, 1.571), (18, 1.573), (32, 1.572), (45, 1.560), (56, 1.541), (66, 1.521), (74, 1.502), (80, 1.489), (87, 1.492), (93, 1.513), (106, 1.513), (113, 1.492), (121, 1.470), (135, 1.448), (155, 1.437), (180, 1.433)],
    'man': [(0, 1.568), (20, 1.570), (34, 1.571), (46, 1.556), (56, 1.539), (64, 1.521), (70, 1.501), (75, 1.479), (87, 1.477), (92, 1.513), (106, 1.513), (113, 1.488), (122, 1.464), (135, 1.444), (155, 1.432), (180, 1.428)],
}


def hairline(who, v, middle=-0.02):
    """How far each spot lies above the line where the hair starts, metres."""
    t = np.degrees(np.arctan2(np.abs(v[:, 0]), -(v[:, 2] - middle))); p = np.array(HAIRLINE[who]); a = np.linspace(0, 180, 361); y = np.interp(a, p[:, 0], p[:, 1]); k = np.exp(-(np.arange(-16, 17) / 6) ** 2); y = np.convolve(np.pad(y, 16, 'edge'), k / k.sum(), 'valid')
    return v[:, 1] - np.interp(t, a, y)


def raw(name):
    return os.path.join(RAW, 'mpfb2', name)


@functools.lru_cache(None)
def pack():
    return zipfile.ZipFile(os.path.join(RAW, 'makehuman', 'makehuman_system_assets_cc0.zip'))


def picture(name):
    """The bytes of a picture in MakeHuman's pack."""
    return io.BytesIO(pack().read(name))


@functools.lru_cache(None)
def groups():
    return {k: np.concatenate([np.arange(a, b + 1) for a, b in v]) for k, v in json.load(open(raw('basemesh_vertex_groups.json'))).items()}


def read_obj(lines):
    """Corners of an .obj: where, where in the picture, and its faces as (spots, picture spots, group)."""
    v, t, faces, group = [], [], [], ''
    for line in lines:
        p = line.split()
        if not p: continue
        if p[0] == 'v': v.append([float(x) for x in p[1:4]])
        elif p[0] == 'vt': t.append([float(x) for x in p[1:3]])
        elif p[0] == 'g': group = p[1] if len(p) > 1 else ''
        elif p[0] == 'f':
            c = [x.split('/') for x in p[1:]]
            faces.append(([int(x[0]) - 1 for x in c], [int(x[1]) - 1 for x in c] if len(c[0]) > 1 and c[0][1] else None, group))
    return np.array(v), np.array(t), faces


@functools.lru_cache(None)
def base():
    return read_obj(open(raw('base.obj'), encoding='utf8'))


@functools.lru_cache(None)
def target(name):
    """How far a shape moves each spot."""
    rows = np.array([[float(x) for x in l.split()] for l in gzip.open(raw(f'{name}.target.gz'), 'rt') if l.strip() and l[0] != '#'])
    out = np.zeros((len(base()[0]), 3))
    # The middle of the road is no change at all.
    if len(rows): out[rows[:, 0].astype(int)] = rows[:, 1:4]
    return out


def between(low, mid, high, t):
    """Shares of two neighbouring shapes, t from 0 to 1."""
    return [(low, 1 - 2 * t), (mid, 2 * t)] if t < 0.5 else [(mid, 2 - 2 * t), (high, 2 * t - 1)]


def shape(who):
    """The whole of MakeHuman's mesh, helpers and all, in its own axes and size."""
    w = WHO[who]; sex = w['sex']; v = base()[0] + target(f'asian-{sex}-young')
    for muscle, a in between('min', 'average', 'max', w['muscle']):
        for weight, b in between('min', 'average', 'max', w['weight']):
            if a * b > 1e-4: v = v + a * b * target(f'universal-{sex}-young-{muscle}muscle-{weight}weight')
    if w.get('ideal'): v = v + w['ideal'] * target(f'{sex}-young-averagemuscle-averageweight-idealproportions')
    # A question mark stands for either side.
    for name, share in w['face'].items():
        for side in (('left', 'right') if name.startswith('eye') else ('l', 'r')) if '?' in name else ('',): v = v + share * target(name.replace('?', side))
    return v


class Part:
    """A piece of surface: where its corners are, its picture's corners, faces of both, and what it hangs on."""

    def __init__(self, v, t, faces, tfaces, weights):
        self.v, self.t, self.faces, self.tfaces, self.weights = v, t, faces, tfaces, weights


class Human:
    """One of the two, standing at rest."""

    def __init__(self, who):
        self.who = who; g = groups(); v = shape(who)
        at = lambda n: v[g[n]].mean(0)
        eyes = (at('joint-l-eye') + at('joint-r-eye')) / 2; low = v[g['body'], 1].min()
        self.scale = (EYES - SOLE) / (eyes[1] - low)
        turn = np.array([-1.0, 1.0, -1.0])
        # Its middle stands over the spot between the ankles.
        feet = (at('joint-l-ankle') + at('joint-r-ankle')) / 2
        self.v = (v - [0, low, feet[2]]) * turn * self.scale + [0, SOLE, 0]
        self.eyes = np.stack([self.v[g[f'joint-{s}-eye']].mean(0) for s in 'lr'])
        self.rig = json.load(open(raw('rig.default.json')))
        self.joint = {name: self._end(parts[0], 'head') for name, _, parts in BONES if parts}
        # The toes bend where the second one starts, the fingers end where the last bone does.
        for s in SIDES:
            self.joint[f'toes{s}'] = (self._end(f'toe1-1.{s}', 'head') + self._end(f'toe3-1.{s}', 'head')) / 2; self.joint[f'toetip{s}'] = self._end(f'toe2-3.{s}', 'tail')
            for i, f in enumerate(FINGERS): self.joint[f'{f}tip{s}'] = self._end(f'finger{i + 1}-3.{s}', 'tail')
        self._stand()

    def _stand(self):
        """MakeHuman's own rest has legs and arms spread. Here the feet stand under the hips and the arms hang a little way off, so that cloth falls as it does on someone standing."""
        turn = {}
        for s, k in (('L', -1), ('R', 1)):
            j = self.joint; hip, ankle, toe = j[f'thigh{s}'], j[f'foot{s}'], j[f'toetip{s}']
            lean = np.degrees(np.arctan2(k * (ankle[0] - hip[0]), hip[1] - ankle[1]))
            leg = about([0, 0, 1], -k * (lean - 1.0)); turn[f'thigh{s}'] = leg
            out = np.degrees(np.arctan2(k * (toe[0] - ankle[0]), ankle[2] - toe[2]))
            turn[f'foot{s}'] = about([0, 1, 0], k * (out - 7.0)); turn[f'shin{s}'] = leg
            up, low = j[f'fore{s}'] - j[f'arm{s}'], j[f'hand{s}'] - j[f'fore{s}']
            want = lambda side, ahead: np.array([k * np.sin(np.radians(side)), -np.cos(np.radians(side)), -np.tan(np.radians(ahead))])
            a, b = want(24, 1), want(13, 20)
            turn[f'arm{s}'] = frame(a, b) @ frame(up, low).T; turn[f'fore{s}'] = frame(b, -a) @ frame(low, -up).T
            turn[f'clav{s}'] = about([0, 0, 1], k * -2.0); turn[f'hand{s}'] = turn[f'fore{s}']
        self.v = self.posed(turn); low = self.v[groups()['body'], 1].min(); self.v[:, 1] += SOLE - low
        for n in self.joint: self.joint[n][1] += SOLE - low
        for name, parent, parts in BONES:
            if parts: continue
            # A pony tail starts where it is tied, behind the head.
            self.joint[name] = self.joint['head'] + [0, -0.01, 0.125] if parent == 'head' else self.joint[parent] + [0, -0.055, 0.004]
        # Standing straighter has raised the eyes by a hair.
        k = (EYES - SOLE) / (self.joint['eyeL'][1] - SOLE); self.scale *= k; ground = np.array([0, SOLE, 0])
        self.v = (self.v - ground) * k + ground; self.joint = {n: (p - ground) * k + ground for n, p in self.joint.items()}
        self.eyes = np.stack([self.joint['eyeL'], self.joint['eyeR']])

    def spread(self, turn):
        """Every joint's turn against its rest and its place, from the turns of some of them, all as seen from outside."""
        W, at = {}, {}; helper = {}
        for name, parent, parts in BONES:
            if not parts: continue
            up = parent if parent not in HELPERS else HELPERS[parent]
            if name in HELPERS: helper[name] = up; continue
            W[name] = turn.get(name, W[up] if up else np.eye(3)); at[name] = self.joint[name] if up is None else at[up] + W[up] @ (self.joint[name] - self.joint[up])
        for name, up in helper.items():
            main = HELPERS[name]; on = 'clav' + name[-1] if name.startswith('cap') else main
            W[name] = part_way(W[main] @ W[on].T, 0.5) @ W[on] if name.startswith('cap') else W[main]; at[name] = at[on] + W[on] @ (self.joint[name] - self.joint[on])
        for name in self.joint:
            if 'tip' in name: up = name.replace('tip', '3') if name[:3] != 'toe' else 'toes' + name[-1]; at[name] = at[up] + W[up] @ (self.joint[name] - self.joint[up])
        return W, at

    def aligned(self):
        """For every joint the turn that takes it from this rest into the pose all motions are told in: upright, arms straight out, palms down, legs straight, feet flat and straight ahead. With it both people move by the same numbers.
        Also the axis each thumb bends about, in that pose."""
        j = self.joint; A = {n: np.eye(3) for n in JOINTS}; unit = lambda v: v / np.linalg.norm(v); ahead, up, down = np.array([0, 0, -1.0]), np.array([0, 1.0, 0]), np.array([0, -1.0, 0]); thumb = {}
        for s, k in (('L', -1.0), ('R', 1.0)):
            side = np.array([k, 0, 0]); a, b, c = j[f'arm{s}'], j[f'fore{s}'], j[f'hand{s}']; d1, d2 = unit(b - a), unit(c - b); bend = unit(d2 - d1 * (d2 @ d1)); t = np.arccos(np.clip(d1 @ d2, -1, 1))
            A[f'arm{s}'] = frame(side, ahead) @ frame(d1, bend).T; A[f'fore{s}'] = frame(side, ahead) @ frame(d2, -np.sin(t) * d1 + np.cos(t) * bend).T
            dh = unit(j[f'middle1{s}'] - c); palm = -k * np.cross(dh, j[f'index1{s}'] - j[f'little1{s}']); A[f'hand{s}'] = frame(side, down) @ frame(dh, palm).T
            for f in FINGERS[1:]:
                for i in (1, 2, 3): A[f'{f}{i}{s}'] = frame(side, down) @ frame((j[f'{f}{i + 1}{s}'] if i < 3 else j[f'{f}tip{s}']) - j[f'{f}{i}{s}'], palm).T
            for i in (1, 2, 3): A[f'thumb{i}{s}'] = A[f'hand{s}']
            # The thumb closes toward the root of the ring finger.
            d = unit(j[f'thumbtip{s}'] - j[f'thumb2{s}']); to = j[f'ring1{s}'] - j[f'thumb2{s}'] + 0.02 * unit(palm); thumb[s] = A[f'hand{s}'] @ unit(np.cross(d, to))
            fore = j[f'toetip{s}'] - j[f'foot{s}']; fore = unit(fore * [1, 0, 1]); A[f'thigh{s}'] = frame(down, ahead) @ frame(j[f'shin{s}'] - j[f'thigh{s}'], fore).T; A[f'shin{s}'] = frame(down, ahead) @ frame(j[f'foot{s}'] - j[f'shin{s}'], fore).T; A[f'foot{s}'] = A[f'toes{s}'] = frame(ahead, up) @ frame(fore, up).T
        for n, m in HELPERS.items(): A[n] = A[m]
        return A, thumb

    def posed(self, turn, v=None, weights=None):
        """The body bent. Without `v` it is moved for good, joints and all."""
        W, at = self.spread(turn); src = self.v if v is None else v; w = self.weights if weights is None else weights; out = np.zeros_like(src)
        for i, name in enumerate(JOINTS):
            if name in W: out += w[:, i:i + 1] * ((src - self.joint[name]) @ W[name].T + at[name])
        if v is None: self.joint = {n: at[n].copy() for n in at}
        return out

    def _end(self, bone, end):
        e = self.rig[bone][end]
        if e['strategy'] == 'CUBE': return self.v[groups()[e['cube_name']]].mean(0)
        if e['strategy'] == 'MEAN': return self.v[e['vertex_indices']].mean(0)
        return self.v[e['vertex_index']]

    def fitted(self, name):
        """A thing made for MakeHuman's body (eyes, lashes, brows), put on this one: each of its corners lies by a triangle of the body's."""
        own = shape(self.who); rows, size, reading = [], [1.0] * 3, False
        for line in pack().read(f'{name}.mhclo').decode('utf8').splitlines():
            p = line.split()
            if p and p[0] in ('x_scale', 'y_scale', 'z_scale'):
                k = 'xyz'.index(p[0][0]); size[k] = abs(own[int(p[1]), k] - own[int(p[2]), k]) / float(p[3])
            elif p and p[0] == 'verts': reading = True
            elif reading and p and p[0].isdigit(): rows.append([int(p[0])] * 3 + [1, 0, 0, 0, 0, 0] if len(p) == 1 else [int(x) for x in p[:3]] + [float(x) for x in p[3:9]])
            elif reading and rows: break
        r = np.array(rows); i = r[:, :3].astype(int); a = r[:, 3:6, None]
        v = (self.v[i] * a).sum(1) + r[:, 6:9] * size * [-1, 1, -1] * self.scale
        _, t, faces = read_obj(pack().read(f'{name}.obj').decode('utf8').splitlines())
        return Part(v, t, [f[0] for f in faces], [f[1] for f in faces], (self.weights[i] * a).sum(1))

    @functools.cached_property
    def weights(self):
        """What every spot hangs on, a column per joint. Each row adds up to one."""
        own = {src: i for i, (_, _, parts) in enumerate(BONES) for src in parts}
        table = json.load(open(raw('weights.default.json')))['weights']
        w = np.zeros((len(self.v), len(BONES)))
        for bone, rows in table.items():
            r = np.array(rows, float).reshape(-1, 2)
            if len(r): w[r[:, 0].astype(int), own.get(bone, JOINTS.index('head'))] += r[:, 1]
        # Beside the neck the skin goes with the chest, and only farther out with the shoulder: else a raised arm pushes up a hump there.
        j = self.joint; far = np.clip((np.hypot(self.v[:, 0], (self.v[:, 2] - j['neck'][2]) * 0.8) - 0.065) / 0.10, 0, 1); far = far * far * (3 - 2 * far)
        for s in SIDES: i = JOINTS.index(f'clav{s}'); w[:, JOINTS.index('chest')] += w[:, i] * (1 - far); w[:, i] *= far
        return w / np.maximum(w.sum(1, keepdims=True), 1e-9)


class Skin:
    """The skin that is ever seen: `skin` always, `arms` with short sleeves, `feet` with the shoes off. What clothes hide is left out, of the body and of its picture.
    `faces[part]`: lists of (spots, picture spots); `spots`: where each picture spot has moved to in the small picture, `size`: how big that is, `moves`: (left, top, right, bottom in the big picture, left, top in the small one, how much smaller)."""

    def __init__(self, h, big=2048):
        _, t, faces = base(); J = h.joint; v = h.v; w = h.weights; name = np.array(JOINTS)[w.argmax(1)]; self.faces = {'skin': [], 'arms': [], 'feet': []}; j_neck = J['neck']
        for spots, pic, group in faces:
            if group != 'body': continue
            m, q = v[spots].mean(0), t[pic].mean(0); k = -1 if m[0] < 0 else 1; s = 'L' if k < 0 else 'R'
            # Inside the mouth, and behind the eyes.
            if (q[0] > 0.75 and q[1] < 0.14) or (q[0] < 0.16 and 0.54 < q[1] < 0.64): continue
            if q[0] > 0.64 and q[1] > 0.145 and m[1] > 1.2: self.faces['skin'].append((spots, pic)); continue
            if 0.36 < q[0] < 0.77 and q[1] < 0.2: self.faces['skin'].append((spots, pic)); continue
            if q[0] < 0.37 and q[1] < 0.17: self.faces['feet'].append((spots, pic)); continue
            limb = name[spots[0]][:-1]
            if limb in ('arm', 'armb', 'fore', 'foreb', 'hand', 'cap'):
                a, b, c = J[f'arm{s}'], J[f'fore{s}'], J[f'hand{s}']; up = (m - a) @ (b - a) / ((b - a) @ (b - a)); down = np.linalg.norm(c - b) - (m - b) @ (c - b) / np.linalg.norm(c - b)
                if down < 0.075: self.faces['skin'].append((spots, pic))
                elif up > 0.40: self.faces['arms'].append((spots, pic))
            elif limb in ('thigh', 'thighb', 'shin', 'shinb', 'foot') and m[1] < 0.36: self.faces['feet'].append((spots, pic))
            elif m[1] > 1.25 and np.hypot(m[0], (m[2] - j_neck[2]) * 0.8) < 0.098: self.faces['skin'].append((spots, pic))
        # Pieces that hang together in the picture.
        root = {}
        def find(i):
            while root[i] != i: root[i] = root[root[i]]; i = root[i]
            return i
        every = [f for part in self.faces.values() for f in part]
        for _, pic in every:
            for i in pic: root.setdefault(i, i)
            for i in pic[1:]: root[find(i)] = find(pic[0])
        pieces = {}
        for i in root: pieces.setdefault(find(i), []).append(i)
        boxes = []
        for ids in pieces.values():
            q = t[ids]; x0, y0, x1, y1 = q[:, 0].min(), 1 - q[:, 1].max(), q[:, 0].max(), 1 - q[:, 1].min(); c = np.array([q[:, 0].mean(), q[:, 1].mean()])
            share = 1.0 if c[0] > 0.64 and c[1] > 0.14 or (0.36 < c[0] < 0.77 and c[1] < 0.2) else 0.5 if c[0] < 0.37 and c[1] < 0.17 else 0.5
            boxes.append((ids, np.floor(np.array([x0, y0]) * big) - 5, np.ceil(np.array([x1, y1]) * big) + 5, share))
        boxes.sort(key=lambda b: -(b[2] - b[1])[1] * b[3]); wide = 1152; line = np.zeros(wide, int); self.moves, self.spots = [], np.zeros((len(t), 2))
        for ids, lo, hi, share in boxes:
            bw, bh = (int(np.ceil(x * share)) + 4 for x in hi - lo); best = min(range(0, wide - bw + 1, 4), key=lambda x: (line[x:x + bw].max(), x)); top = line[best:best + bw].max(); line[best:best + bw] = top + bh
            self.moves.append((*(int(x) for x in (*lo, *hi)), best + 2, int(top) + 2, share)); self.spots[ids] = (np.stack([t[ids, 0], 1 - t[ids, 1]], 1) * big - lo) * share + [best + 2, top + 2]
        self.size = (wide, int(np.ceil(line.max() / 64)) * 64); self.big = big

    def uv(self):
        return np.stack([self.spots[:, 0] / self.size[0], 1 - self.spots[:, 1] / self.size[1]], 1)
