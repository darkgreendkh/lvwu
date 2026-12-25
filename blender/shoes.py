"""Canvas shoes and ankle boots, drawn from a few outlines: no photographs, no marks of any maker."""
import math
import numpy as np
import human as H

T = [0, .03, .08, .16, .27, .40, .52, .64, .74, .83, .91, .97, 1]          # from the heel to the toe
IN = [.0285, .0288, .0292, .0298, .0298, .0285, .0320, .0390, .0420, .0410, .0400, .0395, .0390]          # how far the sole reaches to the inside,
OUT = [.0300, .0305, .0312, .0325, .0355, .0400, .0450, .0475, .0465, .0445, .0425, .0415, .0410]          # and to the outside,
HEEL, TOE = 0.115, 0.83          # before it is rounded off at both ends
TOP = [.060, .061, .062, .064, .070, .0800, .0690, .0560, .0475, .0420, .0370, .0300, .0215]          # the upper's highest line


def curve(xs, ys, x):
    """A smooth line through points."""
    xs, ys = np.array(xs, float), np.array(ys, float); d = np.diff(ys) / np.diff(xs); m = np.concatenate([[d[0]], np.where(d[1:] * d[:-1] > 0, 2 * d[1:] * d[:-1] / np.where(d[1:] + d[:-1] == 0, 1, d[1:] + d[:-1]), 0), [d[-1]]])
    i = np.clip(np.searchsorted(xs, x) - 1, 0, len(xs) - 2); h = xs[i + 1] - xs[i]; t = (np.asarray(x) - xs[i]) / h
    return ys[i] * (2 * t ** 3 - 3 * t ** 2 + 1) + m[i] * h * (t ** 3 - 2 * t ** 2 + t) + ys[i + 1] * (3 * t ** 2 - 2 * t ** 3) + m[i + 1] * h * (t ** 3 - t ** 2)


class Sheet:
    """Collects patches of surface: corners, picture corners in metres, tint and which stuff."""

    def __init__(self): self.v, self.t, self.c, self.k, self.f = [], [], [], [], []

    def grid(self, v, uv, color, stuff, flip=False, loop=False, keep=None):
        """A patch from rows of points (rows, columns, 3). `stuff`: the kind of cloth, or None for a plain surface."""
        n = sum(len(x) for x in self.v); r, c = v.shape[:2]; self.v.append(v.reshape(-1, 3)); self.t.append(np.asarray(uv, float).reshape(-1, 2)); self.c.append(np.broadcast_to(np.asarray(color, float), (r, c, 3)).reshape(-1, 3)); self.k.append(np.full(r * c, stuff))
        for i in range(r - 1):
            for j in range(c if loop else c - 1):
                q = [n + i * c + j, n + i * c + (j + 1) % c, n + (i + 1) * c + (j + 1) % c, n + (i + 1) * c + j]
                if keep is None or keep(i, j): self.f.append(q[::-1] if flip else q)

    def tube(self, points, radius, color, stuff, segs=6, flat=1.0, up=(0, 1, 0)):
        p = np.array(points, float); d = np.gradient(p, axis=0); d /= np.linalg.norm(d, axis=1, keepdims=True); a = np.cross(d, up); a /= np.maximum(np.linalg.norm(a, axis=1, keepdims=True), 1e-9); b = np.cross(a, d)
        t = np.arange(segs) / segs * 2 * math.pi; ring = p[:, None] + radius * (np.cos(t)[None, :, None] * a[:, None] + flat * np.sin(t)[None, :, None] * b[:, None]); long = np.concatenate([[0], np.cumsum(np.linalg.norm(np.diff(p, axis=0), axis=1))])
        self.grid(ring, np.stack(np.broadcast_arrays(t[None] * radius, long[:, None]), -1), color, stuff, loop=True)

    def done(self):
        return np.concatenate(self.v), np.concatenate(self.t), np.concatenate(self.c), np.concatenate(self.k), self.f


def shoe(kind, colors, scale, wide=1.0):
    """A left shoe: its heel at the origin, its toe along -z, its inside toward +x. Metres."""
    s = Sheet(); long = 0.262 * scale; n = 34; t = (1 - np.cos(np.linspace(0, math.pi, n))) / 2; boot = kind == 'boot'; cloth = None if boot else 'canvas'
    round_ = np.sqrt(np.clip(1 - np.clip((HEEL - t) / HEEL, 0, 1) ** 2, 0, 1)) * np.sqrt(np.clip(1 - np.clip((t - TOE) / (1 - TOE), 0, 1) ** 2.2, 0, 1))
    wi, wo = curve(T, IN, t) * round_ * scale * wide, curve(T, OUT, t) * round_ * scale * wide; top = curve(T, TOP, t) * (0.6 + 0.4 * scale); z = -t * long
    mid = 0.004 * np.sin(t * math.pi) - 0.006 * t ** 3          # the way a foot bends inward
    rise = 0.010 * np.clip((t - 0.66) / 0.34, 0, 1) ** 2          # the toe stands off the ground
    under = np.full(n, 0.020 if not boot else 0.022); base = under + rise; top = np.maximum(top + rise, base + 0.0015)
    # The sole: its side a little proud of the upper, its edge rounded.
    out = 0.0035; rings = []; ways = [(-0.004, 0.0), (0.0, 0.0025), (out, 0.006), (out + 0.0005, 0.013), (out, 0.021), (out - 0.0016, 0.0245), (-0.002, 0.0250)]
    around = np.concatenate([np.arange(n), np.arange(n - 2, 0, -1)]); side = np.concatenate([np.ones(n), -np.ones(n - 2)])
    line = np.stack([mid[around] + np.where(side > 0, wi[around], -wo[around]), z[around]], 1); nxt, prv = np.roll(line, -1, 0), np.roll(line, 1, 0); d = nxt - prv; normal = np.stack([-d[:, 1], d[:, 0]], 1); normal /= np.maximum(np.linalg.norm(normal, axis=1, keepdims=True), 1e-9); normal *= np.sign((normal * (line - line.mean(0))).sum(1).mean())
    arch = 0.004 * np.exp(-((t[around] - 0.42) / 0.12) ** 2) if not boot else 0.012 * np.clip((0.40 - np.abs(t[around] - 0.44)) / 0.12, 0, 1) * (t[around] > 0.26)
    for push, y in ways: p = line + normal * push * (0.7 if boot else 1.0); rings.append(np.stack([p[:, 0], (y if y > 0.02 else y + arch * (1 - y / 0.021)) * (1.0 if not boot else 1.04) + rise[around], p[:, 1]], 1))
    ring = np.stack(rings); girth = np.concatenate([[0], np.cumsum(np.linalg.norm(np.diff(line, axis=0), axis=1))]); tint = np.array(colors['sole'], float)[None, None] * np.array([0.55, 0.7, 1, 1, 1, 0.92, 0.8])[:, None, None]
    s.grid(ring, np.stack(np.broadcast_arrays(girth[None], np.array([w[1] for w in ways])[:, None]), -1), tint, None, loop=True)
    # What touches the ground.
    k = np.arange(n); bottom = np.stack([ring[0][k], ring[0][np.where(k == 0, 0, np.where(k == n - 1, n - 1, 2 * n - 2 - k))]], 1); s.grid(bottom, bottom[..., [0, 2]], np.array(colors['sole']) * 0.5, None, flip=True)
    if boot:          # a strip along the seam, stitched
        p = line + normal * 0.0026; w = np.stack([np.stack([(line + normal * a)[:, 0], base[around] + b, (line + normal * a)[:, 1]], 1) for a, b in ((0.0030, 0.0032), (0.0024, 0.0056), (-0.0010, 0.0060))]); s.grid(w, np.stack(np.broadcast_arrays(girth[None], np.array([0, .002, .004])[:, None]), -1), np.array(colors['welt']), None, loop=True)
    # The upper: two walls that meet over the toes and leave room for the ankle and the tongue.
    lace, shut = 0.40, 0.655 if not boot else 0.47; m = 10; a = np.linspace(0, 1, m)
    gap = np.where(t < shut, 0.0155 * scale * np.clip((shut - t) / 0.05, 0, 1) ** 0.5 * (0.75 + 0.6 * np.clip((shut - t) / 0.25, 0, 1)), 0.0); collar = np.clip((lace + 0.02 - t) / 0.10, 0, 1); collar = collar * collar * (3 - 2 * collar)
    neck = 0.0345 * scale * np.sqrt(np.clip(1 - ((t - 0.185) / 0.225) ** 2, 0.0, 1))
    for sign, w in ((1, wi), (-1, wo)):
        w = np.maximum(w - 0.0012, 0); over = np.arccos(np.clip((gap / np.maximum(w, 1e-4)) ** (1 / 0.72), 0, 1)); over[w < 2e-3] = math.pi / 2
        ph = over[:, None] * a[None]; x1 = w[:, None] * np.cos(ph) ** 0.72; y1 = base[:, None] + (top - base)[:, None] * np.sin(ph) ** 0.86
        high = top[:, None] - base[:, None]; x2 = w[:, None] * (1 + 0.05 * np.sin(math.pi * np.minimum(a * 2, 1)))[None] + (neck - w)[:, None] * (a * a * (3 - 2 * a))[None]; y2 = base[:, None] + high * a[None]
        c = collar[:, None]; x = x1 + (x2 - x1) * c; y = y1 + (y2 - y1) * c
        # The heel leans in a little toward the top.
        back = 0.010 * scale * np.clip(1 - t / 0.10, 0, 1)[:, None] * a[None] ** 1.5; fwd = 0.004 * np.sin(math.pi * a)[None] * np.clip(1 - t / 0.05, 0, 1)[:, None]
        v = np.stack([mid[:, None] + sign * x, y, np.broadcast_to(z[:, None], x.shape) - back + fwd], -1); run = np.concatenate([np.zeros((n, 1)), np.cumsum(np.linalg.norm(np.diff(v, axis=1), axis=2), 1)], 1)
        tint = np.broadcast_to(np.array(colors['upper'], float), (n, m, 3)).copy()
        if not boot: tint[(t > 0.90)[:, None] & (y < base[:, None] + 0.0175)] = colors['sole']; tint[(t < 0.045)[:, None] & np.ones_like(y, bool)] = np.array(colors['upper']) * 0.86
        tint *= (0.72 + 0.28 * np.clip((y - base[:, None]) / 0.010, 0, 1))[..., None]
        s.grid(v, np.stack([-np.broadcast_to(z[:, None], x.shape), run], -1), tint, cloth, flip=sign < 0)
        # The edge turned in, so that it has a thickness.
        e = v[:, -1]; to = np.stack([mid - e[:, 0], np.zeros(n), np.minimum(-0.185 * long - e[:, 2], 0) * (t < 0.185)], 1); to[(t >= 0.185)] = [-sign, 0, 0]; to /= np.maximum(np.linalg.norm(to, axis=1, keepdims=True), 1e-9); inn = np.stack([e + to * a_ + [0, b_, 0] for a_, b_ in ((0, 0), (.0018, .0006), (.0030, -.0015), (.0036, -.022))], 1)
        s.grid(inn[t < shut + 0.01], np.stack([-np.broadcast_to(z[:, None], (n, 4)), np.broadcast_to(np.array([0, .002, .004, .024])[None], (n, 4))], -1)[t < shut + 0.01], np.array(colors['lining']) * np.array([1, 1, .8, .35])[None, :, None], cloth, flip=sign < 0)
    if not boot:
        # The tongue, and laces across it.
        q = np.linspace(0.385, 0.69, 14); h = curve(T, TOP, q) * (0.6 + 0.4 * scale); u = np.linspace(-1, 1, 7); lift = 0.022 * np.clip((0.43 - q) / 0.045, 0, 1) ** 1.3
        tx = curve([0, 1], [0.0225, 0.0225], q)[:, None] * u[None] * scale; ty = h[:, None] - 0.0055 + lift[:, None] - 0.0075 * (u ** 2)[None]; tz = -q[:, None] * long + 0.012 * np.clip((0.43 - q) / 0.045, 0, 1)[:, None] * 0; tongue = np.stack([mid.mean() + tx, ty, np.broadcast_to(tz, tx.shape)], -1)
        s.grid(tongue, np.stack([tongue[..., 0], -tongue[..., 2]], -1), np.array(colors['upper']) * 0.9, cloth); s.grid(tongue - [0, 0.003, 0], np.stack([tongue[..., 0], -tongue[..., 2]], -1), np.array(colors['lining']) * 0.7, cloth, flip=True)
        for k, q in enumerate(np.linspace(0.425, 0.615, 5)):
            h = float(curve(T, TOP, np.array([q]))[0]) * (0.6 + 0.4 * scale); half = 0.0155 * scale * (0.75 + 0.6 * np.clip((shut - q) / 0.25, 0, 1)) + 0.0065; x = np.linspace(-half, half, 9); y = h + 0.0022 - 0.0035 * (x / half) ** 2 - 0.0035 * (np.abs(x / half) > 0.95); s.tube(np.stack([0.002 + x, y, -q * long + 0.0035 * x / half], 1), 0.0024, colors['lace'], cloth, flat=0.45)
        # A small bow.
        h = float(curve(T, TOP, np.array([0.425]))[0]) * (0.6 + 0.4 * scale) + 0.0045; z0 = -0.432 * long
        for sg in (-1, 1):
            r = np.linspace(0, 1, 13); s.tube(np.stack([0.002 + sg * 0.024 * np.sin(math.pi * r) ** 0.8, h - 0.004 * np.sin(math.pi * r) ** 2 - 0.004 * r, z0 - 0.018 * np.sin(2 * math.pi * r) * 0.6 - 0.004], 1), 0.0021, colors['lace'], cloth, flat=0.5)
            r = np.linspace(0, 1, 8); s.tube(np.stack([0.002 + sg * (0.003 + 0.026 * r), h - 0.002 - 0.013 * r ** 1.6, z0 - 0.014 * r + 0.002], 1), 0.0021, colors['lace'], cloth, flat=0.5)
        s.tube([[-0.002, h + 0.001, z0 - .001], [0.002, h + 0.0022, z0 - .001], [0.006, h + 0.001, z0 - .001]], 0.0032, colors['lace'], cloth)
    else:
        # The leg of it, pulled on without laces: leather in front and behind, elastic let in at the sides.
        q = np.linspace(0, 1, 11); y = 0.050 + 0.128 * q; front = -long * (0.500 - 0.105 * np.sin(np.minimum(q * 1.5, 1) * math.pi / 2)); rear = -0.0125 * scale + 0.004 * q; half = (0.0320 + 0.0100 * q ** 0.8) * scale
        side_ = np.radians(17); a = np.concatenate([np.linspace(side_, math.pi - side_, 14), np.linspace(math.pi - side_, math.pi + side_, 6), np.linspace(math.pi + side_, 2 * math.pi - side_, 14), np.linspace(2 * math.pi - side_, 2 * math.pi + side_, 6)])
        gore = np.concatenate([np.zeros(14, bool), np.ones(6, bool), np.zeros(14, bool), np.ones(6, bool)]); middle = (front + rear) / 2; reach = (rear - front) / 2; deep = np.where(gore, 0.0012, 0)[None] * np.clip((q - 0.12) / 0.1, 0, 1)[:, None]
        v = np.stack([mid.mean() * 0.6 + (half[:, None] - deep) * np.cos(a)[None], np.broadcast_to(y[:, None], (11, 40)) + 0.006 * np.sin(a)[None] * q[:, None], middle[:, None] - (reach[:, None] - deep) * np.sin(a)[None]], -1)
        run = np.concatenate([[0], np.cumsum(np.linalg.norm(np.diff(v[5], axis=0), axis=1))]); tint = np.broadcast_to(np.where(gore[None, :, None], np.array(colors['upper']) * 0.32, np.array(colors['upper'])), (11, 40, 3)).copy(); tint[-1] *= 0.8
        s.grid(v, np.stack(np.broadcast_arrays(run[None], y[:, None]), -1), tint, None)
        e = v[-1]; to = np.stack([-np.cos(a), np.zeros(40), np.sin(a)], 1); inn = np.stack([e + to * a_ + [0, b_, 0] for a_, b_ in ((0, 0), (.0015, .0008), (.0030, 0), (.0040, -.035))]); s.grid(inn, np.stack(np.broadcast_arrays(run[None], np.array([0, .002, .004, .03])[:, None]), -1), np.array(colors['lining']) * np.array([1, 1, .8, .3])[:, None, None], None)
    v, uv, c, k, f = s.done()
    return v, uv, c, k, f


def pair(h, kind, colors):
    """Both shoes on the feet of someone standing at rest: corners, picture corners, tints, stuff, faces, and what they hang on."""
    out = []; n = 0
    for sd, k in (('L', -1), ('R', 1)):
        ankle, toe = h.joint[f'foot{sd}'], h.joint[f'toetip{sd}']; foot = h.v[H.groups()['body']]; foot = foot[(foot[:, 0] * k > 0) & (foot[:, 1] < 0.075)]
        ang = math.atan2(k * (toe[0] - ankle[0]), ankle[2] - toe[2]); back = foot[:, 2].max(); front = foot[:, 2].min(); long = (back - front) / math.cos(ang); scale = (long + 0.014) / 0.262
        v, uv, c, stuff, f = shoe(kind, colors, scale); v = v.copy(); v[:, 0] *= -k          # inside faces inward
        a = -k * ang; R = H.about([0, 1, 0], math.degrees(a)); heel = np.array([ankle[0] + k * 0.002, 0, back + 0.006]); heel[0] -= k * math.tan(ang) * (heel[2] - ankle[2]); v = v @ R.T + heel
        f = [q[::-1] for q in f] if k > 0 else f; w = np.zeros((len(v), len(H.JOINTS))); ball = h.joint[f'toes{sd}'][2]; bend = np.clip((ball + 0.012 - v[:, 2]) / 0.032, 0, 1); bend = bend * bend * (3 - 2 * bend)
        shaft = np.clip((v[:, 1] - 0.095) / 0.05, 0, 0.75) if kind == 'boot' else np.clip((v[:, 1] - 0.075) / 0.06, 0, 0.3); J = H.JOINTS.index
        w[:, J(f'toes{sd}')] = bend * (1 - shaft); w[:, J(f'foot{sd}')] = (1 - bend) * (1 - shaft); w[:, J(f'shinb{sd}')] = shaft
        out.append((v, uv, c, stuff, [[i + n for i in q] for q in f], w)); n += len(v)
    return (*(np.concatenate([o[i] for o in out]) for i in range(4)), out[0][4] + out[1][4], np.concatenate([o[5] for o in out]))
