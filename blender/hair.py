"""Hair as strips of strands: the woman's is combed back into a low tail, the man's is short. Strips are arrays, ready to be hung on the head and the tail's joints."""
import math, os, sys
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import numpy as np
from mathutils.bvhtree import BVHTree
import human as H

INSIDE = np.array([0, 1.525, -0.018])          # a point in the skull every spot of it can be seen from
TIE = np.array([0, 1.472, 0.079])          # where the tail is tied
DENSE, FULL, THIN, WISP = range(4)          # the four widths of strands in the picture


def unit(v): return v / np.maximum(np.linalg.norm(v, axis=-1, keepdims=True), 1e-12)


class Skull:
    """How far the skin of the head lies from the point inside, every way; ears are smoothed over."""

    def __init__(self, h, n=180, m=90):
        _, t, faces = H.base(); f = [x[0] for x in faces if x[2] == 'body' and t[x[1]].mean(0)[0] > 0.64 and t[x[1]].mean(0)[1] > 0.145]; mid = np.array([h.v[x].mean(0) for x in f]); off = (np.abs(mid[:, 0]) > 0.0655) & (mid[:, 1] > 1.445) & (mid[:, 1] < 1.520) & (mid[:, 2] > -0.045) & (mid[:, 2] < 0.030)
        tree = BVHTree.FromPolygons(h.v.tolist(), [x for x, o in zip(f, off) if not o]); r = np.full((n, m), np.nan)
        for i in range(n):
            for j in range(m):
                d = self.way(np.array(2 * math.pi * i / n), np.array(math.pi * (j + 0.5) / m)); hit = tree.ray_cast((INSIDE + d * 0.3).tolist(), (-d).tolist(), 0.3)
                if hit[0] is not None: r[i, j] = 0.3 - hit[3]
        for _ in range(60):
            bad = np.isnan(r)
            if not bad.any(): break
            near = np.stack([np.roll(r, 1, 0), np.roll(r, -1, 0), np.concatenate([r[:, :1], r[:, :-1]], 1), np.concatenate([r[:, 1:], r[:, -1:]], 1)]); mean = np.nanmean(near, 0) if True else r; r = np.where(bad, mean, r)
        for _ in range(3): r = (np.roll(r, 1, 0) + np.roll(r, -1, 0) + np.concatenate([r[:, :1], r[:, :-1]], 1) + np.concatenate([r[:, 1:], r[:, -1:]], 1) + 2 * r) / 6
        self.r, self.n, self.m = r, n, m

    @staticmethod
    def way(a, b): return np.stack([np.sin(b) * np.sin(a), np.cos(b), -np.sin(b) * np.cos(a)], -1)

    def far(self, d):
        a = np.arctan2(d[..., 0], -d[..., 2]) % (2 * math.pi) / (2 * math.pi) * self.n; b = np.clip(np.arccos(np.clip(d[..., 1], -1, 1)) / math.pi * self.m - 0.5, 0, self.m - 1.001); i, j = a.astype(int) % self.n, b.astype(int); f, g = a - np.floor(a), b - j; k = (i + 1) % self.n
        return (self.r[i, j] * (1 - f) + self.r[k, j] * f) * (1 - g) + (self.r[i, j + 1] * (1 - f) + self.r[k, j + 1] * f) * g

    def at(self, d, off=0.0): return INSIDE + d * (self.far(d) + off)[..., None]

    def normal(self, d):
        e = 0.03; a = unit(np.cross(d, np.array([0.3, 1.0, 0.2]))); b = np.cross(d, a); p = [self.at(unit(d + s)) for s in (a * e, -a * e, b * e, -b * e)]; n = unit(np.cross(p[0] - p[1], p[2] - p[3])); return n * np.sign((n * d).sum(-1, keepdims=True))


class Strips:
    def __init__(self, seed): self.rng = np.random.default_rng(seed); self.v, self.n, self.t, self.c, self.w, self.f, self.count = [], [], [], [], [], [], 0

    def add(self, p, normal, wide, window, light, joint, roll=0.0, long=1.0, round_=0.9):
        """A strip along the points `p` (k, 3); `wide`: how wide at each; `joint`: name, or a table of weights per point."""
        k = len(p); d = unit(np.gradient(p, axis=0)); n = unit(normal - d * (normal * d).sum(1, keepdims=True)); side = np.cross(d, n); c, s = math.cos(roll), math.sin(roll); face = n * c + side * s; across = side * c - n * s; wide = np.broadcast_to(wide, k)[:, None]
        u0, u1 = (window * 256 + 9) / 1024, (window * 256 + 247) / 1024
        if self.rng.random() < 0.5: u0, u1 = u1, u0
        run = np.concatenate([[0], np.cumsum(np.linalg.norm(np.diff(p, axis=0), axis=1))]); vv = 1 - (6 + 748 * run / run[-1] * long) / 1024; w = np.zeros((k, len(H.JOINTS)))
        if isinstance(joint, str): w[:, H.JOINTS.index(joint)] = 1
        else: w = joint
        # Lit like the head it lies on, only partly like a flat strip.
        for q, u in ((-0.5, u0), (0.5, u1)): self.v.append(p + across * wide * q); self.n.append(unit(face + across * q * round_)); self.t.append(np.stack([np.full(k, u), vv], 1)); self.c.append(np.repeat(np.broadcast_to(light, k)[:, None], 3, 1)); self.w.append(w)
        b = self.count; a = np.arange(k - 1); self.f.append(np.concatenate([np.stack([b + a, b + a + k, b + a + k + 1], 1), np.stack([b + a, b + a + k + 1, b + a + 1], 1)])); self.count += 2 * k

    def done(self): return tuple(np.concatenate(x) for x in (self.v, self.n, self.t, self.c, self.w, self.f))


def slerp(a, b, t):
    o = np.arccos(np.clip(a @ b, -1, 1)); return (np.sin((1 - t) * o)[:, None] * a + np.sin(t * o)[:, None] * b) / np.sin(o)


def edge(who, skull, count, up=0.0, to=None):
    """Ways from inside the skull to spots along the hairline, all round; `up`: metres above it. On their way to `to` they lie evenly."""
    fine = 720; b = np.linspace(0.05, 2.2, 500); out = []
    for x in (np.arange(fine) + 0.5) / fine * 2 * math.pi: d = Skull.way(np.full(500, x), b); y = H.hairline(who, skull.at(d)) - up; k = np.flatnonzero(y > 0); out.append(d[k[-1]] if len(k) else d[0])
    out = np.array(out); step = np.linalg.norm(np.roll(out, -1, 0) - out, axis=1)
    if to is not None: half = np.array([slerp(d, to, np.array([0.45]))[0] for d in out]); step = np.maximum(step, np.linalg.norm(np.roll(half, -1, 0) - half, axis=1))
    run = np.concatenate([[0], np.cumsum(step)]); return out[np.minimum(np.searchsorted(run, (np.arange(count) + 0.5) / count * run[-1]), fine - 1)]


def back_hair(h):
    """Combed back from the face into a tail at the nape."""
    skull = Skull(h); s = Strips(21); rng = s.rng; to = unit(TIE - INSIDE); k = 17; q = np.linspace(0, 1, k)
    def comb(d0, off, wide, window, light, lift=0.0, sway=0.0):
        """From one spot on the scalp to the tie."""
        way = slerp(d0, to, q); turn = np.cross(d0, to); turn = turn / max(np.linalg.norm(turn), 1e-9); way = unit(way + (np.sin(q * math.pi) * sway)[:, None] * turn); reach = np.arccos(np.clip(d0 @ to, -1, 1)); body = np.sin(np.clip(q, 0, 1) * math.pi) ** 0.8 * min(1, reach / 1.4)
        p = skull.at(way, 0.0008 + (off + lift * body) * np.clip(q * 5, 0.12, 1)); n = skull.normal(way); a = rng.uniform(0, 6.3); r = 0.0095 * math.sqrt(rng.random()); end = TIE + np.array([math.cos(a) * r, math.sin(a) * r, 0.0]) + [0, 0, -0.004]; g = np.clip((q - 0.70) / 0.30, 0, 1); g = g * g * (3 - 2 * g)
        p = p * (1 - g[:, None]) + (end + (p - end) * 0.15) * g[:, None]; s.add(p, n, wide * (0.72 + 0.28 * np.sin(q * math.pi)) * (1 - 0.62 * g), window, light * (0.62 + 0.38 * np.clip(q * 6, 0, 1)) * (1 - 0.35 * g), 'head', rng.normal(0, 0.10), 1.0)
    # A close layer from the hairline, fuller ones over it, a few strands that went their own way.
    for d in edge('woman', skull, 118, 0.0005, to): comb(d, 0.0030, 0.0165, DENSE, rng.uniform(0.62, 0.86), 0.0045, rng.normal(0, 0.02))
    for d in edge('woman', skull, 84, 0.006, to): comb(d, 0.0048, 0.0170, FULL, rng.uniform(0.75, 1.0), 0.0075, rng.normal(0, 0.035))
    for d in edge('woman', skull, 50, 0.018, to): comb(d, 0.0060, 0.0170, FULL if rng.random() < 0.6 else THIN, rng.uniform(0.85, 1.12), 0.0100, rng.normal(0, 0.05))
    for d in edge('woman', skull, 34, 0.0, to): comb(d, 0.0050, 0.0150, WISP if rng.random() < 0.5 else THIN, rng.uniform(0.9, 1.15), 0.0125, rng.normal(0, 0.08))
    # Short new hair along the forehead and temples.
    for d in edge('woman', skull, 120, -0.001):
        if d[2] > -0.2 or rng.random() < 0.35: continue
        t = np.linspace(0, 1, 5); way = slerp(d, to, t * rng.uniform(0.07, 0.16)); s.add(skull.at(way, 0.0006 + 0.0022 * t), skull.normal(way), 0.009, WISP if rng.random() < 0.6 else THIN, rng.uniform(0.7, 1.0), 'head', rng.normal(0, 0.3), rng.uniform(0.8, 1))
    # Loose strands beside the face.
    for side in (-1, 1):
        for i in range(5):
            a = math.radians(side * rng.uniform(56, 66)); b = np.linspace(0.4, 2.0, 300); d = Skull.way(np.full(300, a), b); y = H.hairline('woman', skull.at(d)); d0 = d[np.flatnonzero(y > 0.001)[-1]]; p0 = skull.at(d0, 0.002); long = rng.uniform(0.075, 0.115); t = np.linspace(0, 1, 9)
            p = p0 + np.stack([side * (0.010 * np.sin(t * 2.2) + 0.003 * i * t), 0.004 * np.sin(t * 3) - long * t ** 1.1, -0.006 * np.sin(t * 2.6) + 0.012 * t * t + rng.normal(0, 0.002)], 1); d1 = unit(p - INSIDE); low = skull.at(d1, 0.003); r = np.linalg.norm(p - INSIDE, axis=1); m = np.linalg.norm(low - INSIDE, axis=1); p = INSIDE + d1 * np.maximum(r, m)[:, None]
            s.add(p, d1, 0.0065, THIN if i < 2 else WISP, rng.uniform(0.8, 1.05), 'head', rng.normal(0, 0.4))
    # The tail, on joints of its own.
    J = [H.JOINTS.index(f'tail{i}') for i in (1, 2, 3, 4)]; y = [h.joint[f'tail{i}'][1] for i in (1, 2, 3, 4)]
    def tail(a, share, long, window, light, wide, stray=0.0):
        t = np.linspace(0, 1, 15); run = t * long; r = share * (0.0075 + 0.0165 * np.sin(np.clip(run / 0.17, 0, 1) * math.pi / 2) ** 1.2) * np.where(run > 0.13, 1 - 0.55 * ((run - 0.13) / 0.17) ** 1.5, 1) + stray * t * t
        mid = TIE + np.stack([0.004 * np.sin(t * 3 + 1), -run + 0.016 * (1 - np.exp(-run / 0.02)), 0.024 * (1 - np.exp(-run / 0.022)) - 0.010 * t], 1); out = np.stack([np.full(15, math.cos(a)), np.zeros(15), np.full(15, math.sin(a))], 1); p = mid + out * r[:, None]; w = np.zeros((15, len(H.JOINTS)))
        for i in range(15):
            f = np.interp(p[i, 1], y[::-1], [3, 2, 1, 0]); lo = min(int(f), 2); w[i, J[lo]] += 1 - (f - lo); w[i, J[lo + 1]] += f - lo
        s.add(p, out, wide * (0.55 + 0.45 * np.clip(run / 0.05, 0, 1)), window, light * (0.55 + 0.45 * np.clip(run / 0.03, 0, 1)), w, rng.normal(0, 0.25))
    for i in range(16): tail(i / 16 * 6.283 + rng.normal(0, 0.1), 0.62, rng.uniform(0.24, 0.28), DENSE, rng.uniform(0.5, 0.7), 0.017)
    for i in range(30): tail(i / 30 * 6.283 + rng.normal(0, 0.1), rng.uniform(0.88, 1.05), rng.uniform(0.24, 0.30), FULL, rng.uniform(0.75, 1.05), 0.015)
    for i in range(14): tail(rng.uniform(0, 6.283), rng.uniform(1.0, 1.2), rng.uniform(0.18, 0.31), THIN if i % 2 else WISP, rng.uniform(0.85, 1.1), 0.014, rng.uniform(0, 0.010))
    # What ties it.
    a = np.linspace(0, 2 * math.pi, 15); b = np.linspace(0, 2 * math.pi, 7); A, Bb = np.meshgrid(a, b, indexing='ij'); ring = TIE + [0, -0.001, 0.003] + np.stack([(0.0098 + 0.0032 * np.cos(Bb)) * np.cos(A), (0.0098 + 0.0032 * np.cos(Bb)) * np.sin(A) * 0.95, 0.0035 * np.sin(Bb)], -1); nn = unit(ring - (TIE + [0, -0.001, 0.003] + np.stack([0.0098 * np.cos(A), 0.0098 * np.sin(A) * 0.95, 0 * A], -1)))
    w = np.zeros((105, len(H.JOINTS))); w[:, H.JOINTS.index('head')] = 1; f = np.array([x for i in range(14) for j in range(6) for x in ((i * 7 + j, i * 7 + 7 + j, i * 7 + 8 + j), (i * 7 + j, i * 7 + 8 + j, i * 7 + 1 + j))]); s.v.append(ring.reshape(-1, 3)); s.n.append(nn.reshape(-1, 3)); s.t.append(np.tile([128 / 1024, 1 - 300 / 1024], (105, 1))); s.c.append(np.full((105, 3), 0.35)); s.w.append(w); s.f.append(f + s.count); s.count += 105
    return s.done()


def short_hair(h):
    """Short at the sides and the neck, longer on top, brushed forward and a little to one side."""
    skull = Skull(h); s = Strips(22); rng = s.rng; whorl = unit(np.array([0.010, 0.80, 0.52])); golden = math.pi * (3 - math.sqrt(5)); roots = []
    for i in range(3400):
        y = 1 - 1.62 * (i + 0.5) / 3400; r = math.sqrt(1 - y * y); roots.append((math.sin(i * golden) * r, y, math.cos(i * golden) * r))
    roots = unit(np.array(roots) + rng.normal(0, 0.012, (3400, 3))); p = skull.at(roots); above = H.hairline('man', p); keep = above > 0.0005; roots, p, above = roots[keep], p[keep], above[keep]
    # How long: high up a hand's breadth of fingers, at the sides hardly more than a brush.
    top = np.clip((p[:, 1] - 1.548) / 0.034, 0, 1); front = np.clip((-(p[:, 2]) - 0.02) / 0.05, 0, 1); top = top * top * (3 - 2 * top); back = np.clip((p[:, 2] - 0.0) / 0.05, 0, 1); long = 0.009 + 0.016 * np.clip(above / 0.05, 0, 1) + top * (0.026 + 0.012 * front) + 0.008 * back * np.clip(above / 0.06, 0, 1)
    for i in rng.permutation(len(roots)):
        d, L, tp = roots[i], long[i] * rng.uniform(0.78, 1.15), top[i]
        if rng.random() > (0.80 if tp < 0.5 else 0.62): continue
        k = 4 if tp < 0.4 else 6; t = np.linspace(0, 1, k); way = d.copy(); pts, ns = [], []; lay = rng.normal(0, 0.20); under = rng.random() < 0.4; high = rng.uniform(0.6, 1.3)
        for j in range(k):
            n = unit(way); flow = way - whorl; flow -= n * (flow @ n); flow = unit(flow + 1e-6)
            # Forward and across the forehead on top, down at the sides and the back.
            want = flow * 1.0 + np.array([0.42 * tp, 0, -0.75 * tp]) + np.array([0, -1.0 * (1 - tp) - 0.25, 0]); want -= n * (want @ n); want = unit(want); want = unit(want + np.cross(n, want) * lay)
            rise = (0.0010 if under else 0.0024) + (0.0042 * (1 - tp) * math.sin(t[j] * 1.7) + (0.0085 * math.sin(min(1, t[j] * 1.3) * math.pi / 2) + L * 0.13 * math.sin(t[j] * math.pi)) * tp) * high * (0.55 if under else 1.0)
            pts.append(skull.at(way[None], np.array([rise * min(1, t[j] * 4 + 0.12)]))[0]); ns.append(n); way = unit(way + want * L / (k - 1) / 0.095)
        wide = (0.0072 + 0.0040 * tp) * rng.uniform(0.75, 1.2)
        s.add(np.array(pts), np.array(ns), wide * (1 - 0.72 * t ** 1.8), DENSE if under else FULL if rng.random() < 0.65 else THIN, rng.uniform(0.70, 1.08) * (0.8 if under else 1) * (0.55 + 0.45 * np.clip(t * 2.5, 0, 1)), 'head', rng.normal(0, 0.12), 1.0, 0.35)
    return s.done()
