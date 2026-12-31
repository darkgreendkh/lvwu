"""Grows the maples of the court, several stems each, toward flat pads of leaves (space colonisation).   python scripts/grow_maples.py   -> public/assets/house/maples.binz
The page draws them from that file (src/world/Maples.ts), blender/maples.py lets them shade the baked light. Layout axes: x east, y up, z south; the foot of the tree at the origin.
The file: a line of JSON, padded to 4 bytes, then for every kind its bark (corners and picture coordinates, 16 bits each; triangles, the stoutest boughs first) and its sprays of leaves."""
import json, math, time, zlib, numpy as np
from scipy.spatial import cKDTree
KINDS = {
    'great':  dict(seed=11, R=4.5, low=2.75, high=8.3, stems=5, pads=96, pad=(.72, 1.18), fork=2.5, lean=(.10, .055), dense=25, step=.12, tip=.0048, k=1.86, spread=.24),
    'small':  dict(seed=5,  R=1.75, low=1.25, high=4.3, stems=3, pads=30, pad=(.40, .66), fork=1.0, lean=(.16, .09), dense=62, step=.075, tip=.0030, k=2.0, spread=.12),
    'slim':   dict(seed=23, R=1.35, low=1.5, high=5.0, stems=3, pads=27, pad=(.36, .56), fork=1.3, lean=(.09, .05), dense=66, step=.075, tip=.0030, k=2.0, spread=.10),
}

LEAST = .0040        # twigs thinner than this are left to the leaves
REACH = 10.0         # metres from the foot, what 32767 stands for; 16 m along the bark


def pads(c, r):
    """Flat clouds of leaves, laid like shingles over a dome: thick outside, airy within."""
    out = []; n = c['pads']; R, lo, hi = c['R'], c['low'], c['high']
    for i in range(n):
        u = (i + .5) / n; a = i * 2.39996 + r.uniform(-.3, .3); size = r.uniform(*c['pad']); t = min(1, u ** .56 * r.uniform(.94, 1.03)); rad = (R - size * .75) * t
        dome = lo + (hi - lo) * (1 - t ** 2.3) ** .62; deep = r.random() ** 1.7 * (hi - lo) * (.50 if t < .75 else .34); y = max(lo + .10 * (hi - lo) * (1 - t), dome - .12 - deep)
        out.append((rad * math.cos(a), y, rad * math.sin(a), size, size * r.uniform(.15, .24), a, .10 + .30 * t))
    return out


def cloud(c, r):
    P = []
    for x, y, z, s, thick, a, tip in pads(c, r):
        n = int(c['dense'] * math.pi * s * s); q = np.sqrt(r.random(n)); b = r.uniform(0, 2 * math.pi, n); u, v = q * np.cos(b) * s, q * np.sin(b) * s; h = r.uniform(-1, 1, n) * thick * np.sqrt(1 - q ** 2 * .8) - (u / s) ** 2 * thick * .5
        ca, sa = math.cos(a), math.sin(a); h = h - tip * u; P.append(np.stack([x + u * ca - v * sa, y + h, z + u * sa + v * ca], 1))
    return np.concatenate(P)


def grow(c):
    r = np.random.default_rng(c['seed']); A = cloud(c, r); pos, par, dirs = [], [], []
    for i in range(c['stems']):         # the stems, bowed outward from one foot
        a = 2 * math.pi * i / c['stems'] + r.uniform(-.25, .25); l1, l2 = c['lean'][0] * r.uniform(.8, 1.25), c['lean'][1] * r.uniform(.8, 1.3); s0 = c['spread'] * r.uniform(.75, 1.2); fork = c['fork'] * r.uniform(.82, 1.18); n = max(4, int(fork / c['step'])); wob = r.uniform(0, 6, 2); last = -1
        for j in range(n + 1):
            h = fork * j / n; d = s0 + l1 * h + l2 * h * h; side = .035 * math.sin(h * 2.1 + wob[0]) * h; p = np.array([d * math.cos(a) - side * math.sin(a), h, d * math.sin(a) + side * math.cos(a)]); pos.append(p); par.append(last)
            dirs.append(np.array([0, 1., 0]) if last < 0 else (p - pos[last]) / np.linalg.norm(p - pos[last])); last = len(pos) - 1
    first = len(pos); alive = np.ones(len(A), bool); st = c['step']; stall = 0
    for it in range(400):
        if not alive.any(): break
        P = np.array(pos); D = np.array(dirs); live = np.flatnonzero(alive); tree = cKDTree(P); dist, who = tree.query(A[live]); near = dist < st * 1.35; alive[live[near]] = False; live, dist, who = live[~near], dist[~near], who[~near]
        if not len(live): break
        v = (A[live] - P[who]) / dist[:, None]; w = np.minimum(1, .9 / dist); s = np.zeros_like(P); np.add.at(s, who, v * w[:, None]); on = np.unique(who); s = s[on]; s /= np.linalg.norm(s, axis=1, keepdims=True) + 1e-9
        far = np.zeros(len(P)); np.maximum.at(far, who, dist); far = far[on]; up = np.where(far > .9, .22, .02)
        d = s + .55 * D[on] + np.stack([np.zeros(len(on)), up, np.zeros(len(on))], 1) + r.normal(0, .13, s.shape); d /= np.linalg.norm(d, axis=1, keepdims=True); new = P[on] + d * st; free = tree.query(new)[0] > st * .55
        if not free.any(): stall += 1
        else: stall = 0
        if stall > 3: break
        for p, q_, g in zip(new[free], on[free], d[free]): pos.append(p); par.append(int(q_)); dirs.append(g)
        # What no branch gets any nearer to is let go.
        if it % 12 == 11:
            alive[live[(dist < st * 2.2)]] = False
    P, par = np.array(pos), np.array(par); n = len(P); kids = [[] for _ in range(n)]
    for i, q_ in enumerate(par):
        if q_ >= 0: kids[q_].append(i)
    k = c['k']; w = np.zeros(n)
    for i in range(n - 1, -1, -1):
        if not kids[i]: w[i] = c['tip'] ** k
        if par[i] >= 0: w[par[i]] += w[i]
    rad = w ** (1 / k)
    for _ in range(4):                  # bends grow soft with age
        m = P.copy()
        for i in range(n):
            if par[i] >= 0 and kids[i]: big = max(kids[i], key=lambda q_: rad[q_]); m[i] = .5 * P[i] + .25 * (P[par[i]] + P[big])
        P = m
    return P, par, rad, kids, first


def skin(P, par, rad, kids):
    """Tubes along the boughs: each goes on into its thickest twig, the others start anew from it."""
    V, F, U, T = [], [], [], []; count = 0; starts = [(i, None) for i in range(len(P)) if par[i] < 0]
    while starts:
        i, frm = starts.pop(); line = [i] if frm is None else [frm, i]
        while kids[line[-1]]:
            ks = sorted(kids[line[-1]], key=lambda q_: -rad[q_]); line.append(ks[0]); starts += [(q_, line[-2]) for q_ in ks[1:]]
        p = P[line]; r_ = rad[line].copy()
        if frm is not None: r_[0] = min(r_[0], r_[1] * 1.12)
        else: r_ = r_ * (1 + .55 * np.exp(-p[:, 1] / .16))       # the foot spreads
        if r_[0] < LEAST: continue
        keep = [0]
        for j in range(1, len(line)):               # fewer rings where nothing happens
            if j == len(line) - 1 or np.linalg.norm(p[j] - p[keep[-1]]) > max(.13 if r_[0] > .012 else .20, 2.4 * r_[j]): keep.append(j)
        p, r_ = p[keep], r_[keep]
        if len(p) < 2: continue
        t = np.gradient(p, axis=0); t /= np.linalg.norm(t, axis=1, keepdims=True) + 1e-9; s = np.cross(t[0], [.31, .17, .93]); s /= np.linalg.norm(s); m = 14 if r_[0] > .07 else 8 if r_[0] > .03 else 5 if r_[0] > .012 else 3; run = 0; a = np.linspace(0, 2 * math.pi, m + 1); around = max(.10, 2 * math.pi * r_[0])
        for j in range(len(p)):
            s = s - t[j] * (s @ t[j]); s /= np.linalg.norm(s); q_ = np.cross(t[j], s); run += np.linalg.norm(p[j] - p[j - 1]) if j else 0
            V.append(p[j] + r_[j] * (np.cos(a)[:, None] * s + np.sin(a)[:, None] * q_)); U.append(np.stack([a / (2 * math.pi) * around, np.full(m + 1, run)], 1))
        for j in range(len(p) - 1):
            b = count + j * (m + 1); i0 = np.arange(m); F.append(np.stack([b + i0, b + i0 + 1, b + i0 + m + 2, b + i0 + m + 1], 1))
            T.append(np.full(m, r_[0]))
        count += len(p) * (m + 1)
    F, T = np.concatenate(F), np.concatenate(T); order = np.argsort(-T, kind='stable'); return np.concatenate(V), F[order], np.concatenate(U), T[order]


def sprays(P, par, rad, kids, first, c):
    """Where leaves sit: every tip, and here and there along the last twigs."""
    r = np.random.default_rng(c['seed'] + 1); at, to = [], []; thin = c['tip'] * 2.6
    for i in range(first, len(P)):
        d = P[i] - P[par[i]]; d /= np.linalg.norm(d) + 1e-9
        if not kids[i]: at.append(P[i]); to.append(d)
        if rad[i] > thin * 1.5 or r.random() > (.80 if rad[i] < thin else .40): continue
        side = np.cross(d, [0, 1, 0]); side /= np.linalg.norm(side) + 1e-9; v = d * r.uniform(.2, .7) + side * r.choice([-1, 1]) * r.uniform(.6, 1) + np.array([0, r.uniform(-.1, .25), 0]); at.append(P[i]); to.append(v / np.linalg.norm(v))
    return np.array(at), np.array(to)


whole, head = [], {}; at_ = 0
def put(a, kind):
    """Where in the file it starts, how many numbers."""
    global at_
    b = np.ascontiguousarray(a, kind).tobytes(); b += bytes(-len(b) % 4); whole.append(b); at_ += len(b); return [at_ - len(b), int(a.size)]


for name, c in KINDS.items():
    t = time.time(); P, par, rad, kids, first = grow(c); V, F, U, T = skin(P, par, rad, kids); at, to = sprays(P, par, rad, kids, first, c); q = np.random.default_rng(3).permutation(len(at)); at, to = at[q], to[q]; assert np.abs(V).max() < REACH and np.abs(at).max() < REACH
    tri = np.concatenate([F[:, [0, 2, 1]], F[:, [0, 3, 2]]], 1).reshape(-1, 3)
    head[name] = {'at': put(np.round(V / REACH * 32767), np.int16), 'uv': put(np.round(np.clip(U / 16, -1, 1) * 32767), np.int16), 'index': put(tri, np.uint32), 'stout': int((T > .018).sum()) * 6, 'boughs': int((T > .0075).sum()) * 6, 'sprays': put(np.round(np.concatenate([at / REACH, to], 1) * 32767), np.int16), 'size': [c['R'], c['low'], c['high']]}
    print(name, 'bark', len(tri), 'triangles, stout', head[name]['stout'] // 3, 'sprays', len(at), round(time.time() - t, 1), 's')
def close(file, to='public/assets/house/maples.bin'):
    """Writes it, packed (scripts/pack.py): every field of every tree on its own."""
    import pack
    i = file.index(b'\n') + 1; at, how = 0, [[i, 1, 1]]
    for h in json.loads(file[:i])['kinds'].values():
        for n, numbers, size in (('at', 3, 2), ('uv', 2, 2), ('index', 3, 4), ('sprays', 6, 2)): how += [[h[n][0] - at, 1, 1], [h[n][1] * size, numbers * size, size]]; at = h[n][0] + h[n][1] * size
    open(to, 'wb').write(file); print(to, *pack.pack_fields(to, how))


line = json.dumps({'reach': REACH, 'bark': 16.0, 'kinds': head}, separators=(',', ':')); line += ' ' * (-(len(line) + 1) % 4) + '\n'
file = line.encode() + b''.join(whole); close(file); m = json.load(open('public/assets/house/manifest.json')); m['maples'] = zlib.crc32(file); json.dump(m, open('public/assets/house/manifest.json', 'w')); print('maples, unpacked', round((len(line) + at_) / 1e6, 2), 'MB')
