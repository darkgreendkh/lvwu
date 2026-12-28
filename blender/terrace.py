"""Roof terrace: furniture (baked light) and plants (`green`: no baked light, they stand in the open)."""
from upstairs import *

F3 = HOUSE['levels']['f3']


# ---------------------------------------------------------------- furniture

def pergola(w, h, d):
    p = []
    for x in (-1, 1):
        for z in (-1, 1): p.append(box((0.1, h - 0.02, 0.1), (x * (w / 2 - 0.05), (h - 0.02) / 2, z * (d / 2 - 0.05)), 'teak', bevel=0.006, grain='y'))
    for z in (-1, 1): p.append(box((w + 0.3, 0.14, 0.06), (0, h - 0.09, z * (d / 2 - 0.05)), 'teak', bevel=0.005, grain='x'))
    n = 11
    for i in range(n): p.append(box((0.045, 0.1, d + 0.36), (-w / 2 + 0.05 + (w - 0.1) * i / (n - 1), h + 0.03, 0), 'teak', bevel=0.004, grain='z'))
    for i in range(8): p.append(box((w + 0.2, 0.028, 0.045), (0, h + 0.094, -d / 2 + 0.1 + (d - 0.2) * i / 7), 'teak', bevel=0.003, grain='x', seg=1))
    # Knee braces.
    for x in (-1, 1):
        for z in (-1, 1): p.append(box((0.05, 0.52, 0.05), (x * (w / 2 - 0.24), h - 0.34, z * (d / 2 - 0.05)), 'teak', bevel=0.004, rot=(0, 0, x * -45), grain='y'))
    # A lantern hanging from the middle rafter.
    y = h - 0.62
    p += [tube([(0, y + 0.3, 0), (0, h - 0.02, 0)], 0.003, 'black-metal', segs=6), box((0.17, 0.012, 0.17), (0, y, 0), 'black-metal'), lathe([(0.1, 0), (0.02, 0.05), (0.012, 0.075), (0, 0.075)], (0, y + 0.225, 0), 'black-metal', segs=4 * 6)]
    for x in (-1, 1):
        for z in (-1, 1): p.append(box((0.01, 0.23, 0.01), (x * 0.075, y + 0.115, z * 0.075), 'black-metal', bevel=0))
    p.append(lathe([(0.03, 0), (0.03, 0.09), (0, 0.092)], (0, y + 0.006, 0), 'wax', segs=24))
    return p


def awning(w, h, d):
    """Slim frame for the sliding cloth (src/world/Awning.ts), falling 18 cm toward the lake (+z). The cloth itself is made by the web page."""
    fall, p = 0.18, []
    at = lambda z: h - 0.05 - fall * (z + d / 2) / d
    for x in (-1, 1):
        for z in (-1, 1):
            q = z * (d / 2 - 0.045); p.append(box((0.08, at(q) + 0.03, 0.08), (x * (w / 2 - 0.045), (at(q) + 0.03) / 2, q), 'teak', bevel=0.005, grain='y'))
            p.append(box((0.045, 0.42, 0.045), (x * (w / 2 - 0.19), at(q) - 0.22, q), 'teak', bevel=0.004, rot=(0, 0, x * 45), grain='y'))
        p.append(box((0.055, 0.1, d + 0.16), (x * (w / 2 - 0.045), at(0) + 0.0, 0), 'teak', bevel=0.005, rot=(math.degrees(math.atan2(fall, d)), 0, 0), grain='z'))
        # The track the cloth's rings run in.
        p.append(box((0.016, 0.02, d - 0.1), (x * (w / 2 - 0.092), at(0) - 0.035, 0), 'black-metal', bevel=0.002, rot=(math.degrees(math.atan2(fall, d)), 0, 0)))
    for z in (-1, 1): p.append(box((w + 0.1, 0.1, 0.055), (0, at(z * (d / 2 - 0.045)), z * (d / 2 - 0.045)), 'teak', bevel=0.005, grain='x'))
    # Pull cord with a wooden toggle on the post nearest the door.
    x, z = w / 2 - 0.1, -d / 2 + 0.045
    p += [tube([(x, at(z) - 0.03, z), (x + 0.004, 1.5, z), (x, 1.12, z)], 0.0035, 'cord', segs=6, smooth_path=5), lathe([(0, 0), (0.012, 0.004), (0.015, 0.05), (0.008, 0.09), (0, 0.092)], (x, 1.04, z), 'walnut', segs=16)]
    p.append(box((0.03, 0.09, 0.02), (w / 2 - 0.095, 1.3, z), 'black-metal', bevel=0.003))
    return p


def weave(path, y0, y1, r=0.0065, step=0.0135, wave=0.0045, ribs=0.05):
    """Wicker wall along a ground path [(x, z), ...]: rows weaving in and out of upright canes."""
    pts = [Vector((x, 0, z)) for x, z in path]
    s = [0.0]
    for a, b in zip(pts, pts[1:]): s.append(s[-1] + (b - a).length)
    n = max(4, round(s[-1] / (ribs / 2)))
    at = [(np.interp(k / n * s[-1], s, [q.x for q in pts]), np.interp(k / n * s[-1], s, [q.z for q in pts])) for k in range(n + 1)]
    out, rows = [], int((y1 - y0) / step)
    side = []
    for k in range(n + 1):
        a, b = Vector(at[max(0, k - 1)]), Vector(at[min(n, k + 1)])
        t = (b - a).normalized(); side.append((t.y, -t.x))
    for j in range(rows + 1):
        out.append(tube([(x + side[k][0] * wave * (1 if (k + j) % 2 else -1), y0 + j * step, z + side[k][1] * wave * (1 if (k + j) % 2 else -1)) for k, (x, z) in enumerate(at)], r, 'rattan', segs=4, caps=False))
    for k in range(0, n + 1, 2): out.append(tube([(at[k][0], y0, at[k][1]), (at[k][0], y1, at[k][1])], 0.004, 'rattan', segs=4, caps=False))
    out.append(tube([(x, y1 + 0.008, z) for x, z in at], 0.014, 'rattan', segs=8))
    return out


def rattan_sofa(w, h, d):
    a, b, r = w / 2 - 0.03, d / 2 - 0.03, 0.14
    corner = lambda cx, cz, a0: [(cx + r * math.cos(math.radians(a0 + 15 * k)), cz + r * math.sin(math.radians(a0 + 15 * k))) for k in range(7)]
    u = [(-a, -b)] + corner(-a + r, b - r, 180)[::1][:0] + [(-a, b - r)] + [(-a + r - r * math.cos(math.radians(15 * k)), b - r + r * math.sin(math.radians(15 * k))) for k in range(1, 7)] + [(a - r + r * math.sin(math.radians(15 * k)), b - r + r * math.cos(math.radians(15 * k))) for k in range(7)] + [(a, -b)]
    p = weave(u, 0.10, 0.62)
    # Back stands a little higher than the arms.
    p += weave([(-a + 0.12, b - 0.02), (a - 0.12, b - 0.02)], 0.62, h - 0.03)
    p += weave([(-a, -b), (a, -b)], 0.10, 0.30)
    p += [box((w - 0.09, 0.03, d - 0.09), (0, 0.30, 0), 'teak', bevel=0.004)]
    for x in (-1, 1):
        for z in (-1, 1): p.append(tube([(x * a, 0, z * b), (x * a, 0.12, z * b)], [0.014, 0.018], 'teak'))
    cw = (w - 0.14) / 2
    for s in (-1, 1):
        p.append(cushion(cw - 0.004, 0.13, d - 0.2, (s * cw / 2, 0.375, -0.06), 'linen-white', puff=2.2, slack=0.05, step=0.036, seed=131 + s))
        p.append(cushion(cw - 0.02, 0.40, 0.14, (s * cw / 2, 0.625, d / 2 - 0.165), 'linen-white', puff=3.2, slack=0.07, step=0.036, rot=(12, s * 2, s), seed=134 + s))
    p.append(cushion(0.42, 0.42, 0.09, (-0.42, 0.63, 0.02), 'linen-green', puff=5.5, slack=0.06, step=0.026, crown=0.6, rot=(24, 10, 6), seed=137))
    return p


def rattan_table(w, h, d):
    r = w / 2 - 0.015
    ring = [(r * math.cos(a), r * math.sin(a)) for a in np.linspace(0, 2 * math.pi, 49)]
    p = weave(ring, 0.02, h - 0.05) + [lathe([(0, h - 0.03), (w / 2 - 0.006, h - 0.03), (w / 2, h - 0.022), (w / 2, h - 0.007), (w / 2 - 0.006, h), (0, h)], (0, 0, 0), 'teak', segs=48)]
    p += book((-0.05, h, 0.04), 0.15, 0.22, 0.026, BOOK[11], rot=(0, 65, 0)) + book((-0.045, h + 0.026, 0.04), 0.13, 0.2, 0.018, BOOK[10], rot=(0, 84, 0)) + mug((0.13, h, -0.08), turn=290) + glasses((-0.04, h + 0.044, 0.0), 40)
    return p


def lounger(w, h, d):
    """Slatted teak frame on wheels, back raised, long cushion. Feet toward -z."""
    y, hinge, tilt = 0.27, 0.22, 38
    p, t = [], math.radians(tilt)
    back = d / 2 - hinge - 0.02
    for s in (-1, 1):
        p.append(box((0.045, 0.07, d - 0.04), (s * (w / 2 - 0.03), y - 0.03, 0), 'teak', bevel=0.006, grain='z'))
        p.append(box((0.045, y - 0.03, 0.06), (s * (w / 2 - 0.03), (y - 0.03) / 2, -d / 2 + 0.2), 'teak', bevel=0.005, grain='y'))
        p.append(lathe([(0.0, -0.016), (0.105, -0.016), (0.112, -0.008), (0.112, 0.008), (0.105, 0.016), (0, 0.016)], (s * (w / 2 - 0.03), 0.112, d / 2 - 0.26), 'teak', segs=36, rot=(0, 0, 90)))
    for i in range(13): p.append(box((w - 0.1, 0.02, 0.07), (0, y + 0.012, -d / 2 + 0.06 + i * (hinge + d / 2 - 0.08) / 12.4), 'teak', bevel=0.004, grain='x'))
    m = 9
    for i in range(m):
        k = (i + 0.5) / m * back / math.cos(t) * 0.98
        p.append(box((w - 0.1, 0.02, 0.07), (0, y + 0.012 + k * math.sin(t), hinge + k * math.cos(t)), 'teak', bevel=0.004, grain='x', rot=(-tilt, 0, 0)))
    for s in (-1, 1): p.append(box((0.035, 0.04, back / math.cos(t)), (s * (w / 2 - 0.09), y - 0.012 + back / 2 * math.tan(t), hinge + back / 2), 'teak', bevel=0.004, grain='z', rot=(-tilt, 0, 0)))
    for s in (-1, 1): p.append(box((0.03, 0.02, 0.44), (s * (w / 2 - 0.12), y + 0.14, d / 2 - 0.3), 'teak', bevel=0.003, grain='z', rot=(62, 0, 0)))
    # Cushion in three sections, a head roll, a towel over the foot end of one.
    seat = hinge + d / 2 - 0.05
    for i in range(2): p.append(cushion(w - 0.07, 0.09, seat / 2 - 0.004, (0, y + 0.07, -d / 2 + 0.04 + seat * (i + 0.5) / 2), 'linen-white', puff=1.8, slack=0.03, step=0.036, crown=0.25, seed=141 + i))
    k = back / math.cos(t) * 0.5
    p.append(cushion(w - 0.07, 0.09, back / math.cos(t) - 0.02, (0, y + 0.06 + k * math.sin(t) + 0.03 * math.cos(t), hinge + k * math.cos(t) - 0.03), 'linen-white', puff=1.8, slack=0.03, step=0.036, crown=0.25, rot=(-tilt, 0, 0), seed=143))
    p.append(cushion(0.42, 0.12, 0.2, (0, y + 0.06 + k * 1.62 * math.sin(t) + 0.13 * math.cos(t), hinge + k * 1.62 * math.cos(t) - 0.09), 'linen-sand', puff=3, slack=0.05, step=0.026, crown=0.4, rot=(-tilt, 0, 0), seed=145))
    p += folded_towels((0.0, y + 0.118, -d / 2 + 0.2), 1, 0.42, 0.26, 4)
    return p


def lounger_table(w, h, d):
    r = w / 2
    p = [lathe([(0, h - 0.026), (r - 0.008, h - 0.026), (r, h - 0.018), (r, h - 0.006), (r - 0.006, h), (0, h)], (0, 0, 0), 'teak', segs=48)]
    for a in (45, 135, 225, 315): p.append(tube([(math.cos(math.radians(a)) * (r - 0.03), 0, math.sin(math.radians(a)) * (r - 0.03)), (math.cos(math.radians(a)) * (r - 0.09), h - 0.02, math.sin(math.radians(a)) * (r - 0.09))], [0.011, 0.016], 'teak'))
    # Straw hat and a carafe.
    p.append(lathe([(0.0, 0.098), (0.05, 0.096), (0.075, 0.082), (0.084, 0.05), (0.09, 0.016), (0.13, 0.008), (0.172, 0.012), (0.173, 0.008), (0.13, 0.003), (0.086, 0.008), (0, 0.008)], (-0.045, h, 0.03), 'cord', segs=40, scale=(1, 1, 1.06)))
    p.append(lathe([(0.0915, 0.014), (0.0885, 0.036)], (-0.045, h, 0.03), 'linen-rust', segs=40, scale=(1, 1, 1.06)))
    p += [lathe([(0, 0), (0.036, 0), (0.04, 0.01), (0.04, 0.06), (0.016, 0.12), (0.016, 0.15), (0.022, 0.17), (0.02, 0.17), (0.013, 0.15)], (0.15, h, -0.06), 'ceramic', segs=28), pot(0.028, 0.07, (0.12, h, -0.145), 'ceramic', wall=0.003, foot=0.85)]
    return p


def planter(w, h, d):
    """Board box on feet, filled with earth."""
    p = []
    for k in range(4):
        y = 0.05 + (h - 0.07) / 4 * (k + 0.5)
        for s in (-1, 1):
            p.append(box((w, (h - 0.07) / 4 - 0.005, 0.024), (0, y, s * (d / 2 - 0.012)), 'teak', bevel=0.003, grain='x', seg=1)); p.append(box((0.024, (h - 0.07) / 4 - 0.005, d - 0.05), (s * (w / 2 - 0.012), y, 0), 'teak', bevel=0.003, grain='z', seg=1))
    for s in (-1, 1): p.append(box((w + 0.02, 0.022, 0.06), (0, h - 0.011, s * (d / 2 - 0.022)), 'teak', bevel=0.004, grain='x')); p.append(box((0.06, 0.022, d - 0.07), (s * (w / 2 - 0.022), h - 0.011, 0), 'teak', bevel=0.004, grain='z'))
    p.append(box((w - 0.05, 0.05, d - 0.05), (0, h - 0.075, 0), 'soil', bevel=0))
    for x in (-1, 1): p.append(box((0.08, 0.05, d - 0.06), (x * (w / 2 - 0.2), 0.025, 0), 'teak', bevel=0.002))
    return p


# ---------------------------------------------------------------- plants

class Green:
    """Collects coloured leaves and petals into one mesh (layout coordinates, metres)."""
    def __init__(self, seed): self.v, self.f, self.c, self.q = [], [], [], random.Random(seed)

    def strip(self, pts, widths, side, rgb, tip=None):
        """A blade along `pts`, `widths` wide, coloured from `rgb` to `tip`."""
        n0, n = len(self.v), len(pts)
        for i, p in enumerate(pts):
            t = i / (n - 1); c = [a + (b - a) * t for a, b in zip(rgb, tip or rgb)]
            for s in (-1, 1): self.v.append(p + side * (s * widths[i] / 2)); self.c.append(c)
        for i in range(n - 1): self.f.append((n0 + 2 * i, n0 + 2 * i + 1, n0 + 2 * i + 3, n0 + 2 * i + 2))

    def leaf(self, at, out, size, rgb, wide=0.55, fold=0.12):
        side = out.cross(Vector((0, 1, 0)))
        side = side.normalized() if side.length > 1e-3 else Vector((1, 0, 0))
        up = side.cross(out)
        n = len(self.v)
        for u, w, k in ((0, 0, 0), (0.35, -wide / 2, fold), (0.4, 0, 0), (0.35, wide / 2, fold), (1, 0, -0.1)):
            self.v.append(at + out * (u * size) + side * (w * size) + up * (k * size)); self.c.append([v * (0.86 + 0.3 * u) for v in rgb])
        self.f += [(n, n + 2, n + 1), (n, n + 3, n + 2), (n + 1, n + 2, n + 4), (n + 2, n + 3, n + 4)]

    def tint(self, rgb, k=0.18):
        g = self.q.uniform(1 - k, 1 + k); w = self.q.uniform(-0.05, 0.05)
        return [rgb[0] * (g + w), rgb[1] * g, rgb[2] * (g - w)]

    def way(self, up):
        a = self.q.uniform(0, 6.283); return Vector((math.cos(a), up, math.sin(a))).normalized()

    def lavender(self, x, y, z, size=1.0):
        q = self.q
        for _ in range(int(70 * size)):
            o = self.way(q.uniform(0.4, 2.2)); l = q.uniform(0.09, 0.19) * size
            self.strip([Vector((x, y, z)) + o * (l * t) + Vector((0, -0.05 * t * t * size, 0)) for t in (0.15, 0.6, 1)], [0.004, 0.0055, 0.001], o.cross(Vector((0, 1, 0))).normalized(), self.tint((.16, .20, .12)), self.tint((.27, .32, .22)))
        for _ in range(int(46 * size)):
            o = self.way(q.uniform(1.3, 4.5)); l = q.uniform(0.27, 0.40) * size; s = o.cross(Vector((0, 1, 0))).normalized()
            base = Vector((x + q.uniform(-.04, .04), y, z + q.uniform(-.04, .04)))
            p = [base + o * (l * t) + Vector((0, 0.05 * t * t, 0)) for t in (0.2, 0.6, 1)]
            self.strip(p, [0.0028, 0.0024, 0.002], s, (.20, .25, .13), (.26, .28, .20))
            c = self.tint((.23, .14, .42), 0.25); up = (p[2] - p[1]).normalized(); s2 = up.cross(s)
            for e in (s, s2):
                h = q.uniform(0.045, 0.07)
                self.strip([p[2] + up * (h * t) for t in (-0.1, 0.12, 0.3, 0.42, 0.62, 0.78, 1)], [0.004, 0.0135, 0.008, 0.0145, 0.008, 0.011, 0.002], e, c, [v * 1.35 for v in c])

    def daisies(self, x, y, z, size=1.0):
        q = self.q
        for _ in range(int(85 * size)):
            o = self.way(q.uniform(0.2, 1.6)); at = Vector((x + q.uniform(-.09, .09), y + q.uniform(0, 0.10), z + q.uniform(-.08, .08)))
            self.leaf(at, o, q.uniform(0.035, 0.065), self.tint((.11, .20, .05)), 0.42)
        for _ in range(int(17 * size)):
            o = self.way(q.uniform(1.6, 6)); l = q.uniform(0.16, 0.27); s = o.cross(Vector((0, 1, 0))).normalized()
            top = Vector((x, y, z)) + Vector((q.uniform(-.06, .06), 0, q.uniform(-.06, .06))) + o * l
            self.strip([top - o * l * 0.9, top], [0.003, 0.0025], s, (.14, .22, .07))
            up = (o + Vector((-0.25, 0.5, 0.3))).normalized(); a = up.cross(Vector((1, 0, 0))).normalized(); b = up.cross(a)
            r, n, m = q.uniform(0.016, 0.022), len(self.v), 11
            for k in range(m):
                t0 = 6.283 * k / m; d = a * math.cos(t0) + b * math.sin(t0); e = up.cross(d)
                j = len(self.v)
                self.v += [top + d * r * 0.25 - e * 0.0016, top + d * r * 0.25 + e * 0.0016, top + d * r + e * 0.0032 + up * 0.002, top + d * r - e * 0.0032 + up * 0.002]; self.c += [(.70, .69, .64)] * 2 + [(.86, .86, .83)] * 2
                self.f.append((j, j + 1, j + 2, j + 3))
            j = len(self.v); self.v += [top + (a * math.cos(6.283 * k / 7) + b * math.sin(6.283 * k / 7)) * r * 0.34 + up * 0.002 for k in range(7)] + [top + up * 0.006]; self.c += [(.62, .38, .03)] * 8
            self.f += [(j + k, j + (k + 1) % 7, j + 7) for k in range(7)]

    def grass(self, x, y, z, size=1.0):
        q = self.q
        for _ in range(int(150 * size)):
            o = self.way(q.uniform(1.4, 4.5)); l = q.uniform(0.32, 0.62) * size; s = o.cross(Vector((0, 1, 0))).normalized()
            fall = q.uniform(0.18, 0.42) * l
            side = Vector((o.x, 0, o.z)).normalized()
            self.strip([Vector((x + o.x * 0.05, y, z + o.z * 0.05)) + o * (l * t) + side * (fall * t * t * 0.8) - Vector((0, fall * t ** 3, 0)) for t in (0, 0.3, 0.55, 0.78, 1)], [0.0045, 0.0055, 0.0045, 0.003, 0.0008], s, self.tint((.15, .20, .07)), self.tint((.34, .35, .16)))
        for _ in range(int(13 * size)):
            o = self.way(q.uniform(2.2, 5)); l = q.uniform(0.55, 0.76) * size; s = o.cross(Vector((0, 1, 0))).normalized(); side = Vector((o.x, 0, o.z)).normalized()
            p = [Vector((x, y, z)) + o * (l * t) + side * (0.14 * t * t) - Vector((0, 0.09 * t ** 3, 0)) for t in (0, 0.4, 0.72, 0.8, 0.9, 1)]
            self.strip(p[:3], [0.003, 0.0025, 0.002], s, (.24, .25, .11), (.42, .36, .20))
            for e in (s, o.cross(s)): self.strip(p[2:], [0.004, 0.019, 0.017, 0.002], e, self.tint((.50, .40, .26)), (.66, .57, .42))

    def shrub(self, x, y, z, size=1.0):
        q = self.q
        for _ in range(int(520 * size)):
            o = self.way(q.uniform(-0.1, 2.5)); r = q.uniform(0.6, 1.0) ** 0.5
            at = Vector((x + o.x * 0.19 * r * size, y + (0.10 + 0.20 * r * max(0, o.y) + 0.05) * size, z + o.z * 0.18 * r * size))
            self.leaf(at, (o + Vector((q.uniform(-.7, .7), q.uniform(-.2, .8), q.uniform(-.7, .7)))).normalized(), q.uniform(0.024, 0.042), self.tint([v * (0.55 + 0.5 * r) for v in (.10, .17, .055)], 0.25), 0.62)

    def paddles(self, x, y, z, n, tall, wide, rgb=((.075, .15, .035), (.05, .115, .03), (.10, .19, .045)), room=9, ripple=0.10):
        """Big leaves on stalks: each a midrib and two halves that rise from it, its edge rippled. `room`: how far they may reach."""
        q = self.q
        for i in range(n):
            a = i * 2.4 + q.uniform(-.4, .4); lean = q.uniform(0.12, 0.55); h = tall * q.uniform(0.6, 1.0) * (0.72 + 0.28 * ((i * 5) % n) / n); o = Vector((math.cos(a), 0, math.sin(a))); side = Vector((-o.z, 0, o.x)); c = self.tint(q.choice(rgb))
            leaf = h * 0.52; reach = lean * h * 0.35 + leaf * (0.35 + lean); k = min(1, room / reach)
            stalk = [Vector((x, y, z)) + o * (lean * h * 0.35 * k * t * t) + Vector((0, h * 0.62 * t, 0)) for t in (0, .35, .7, 1)]
            for s in (side, o): self.strip(stalk, [0.020, 0.016, 0.013, 0.010], s, [v * 1.3 for v in c])
            m, n0, ph = 12, len(self.v), q.uniform(0, 6)
            for j in range(m + 1):
                t = j / m; mid = stalk[-1] + o * (leaf * (0.35 + lean) * k * t) + Vector((0, leaf * (0.75 * t - (0.45 + lean) * t * t), 0)); w = wide * math.sin(math.pi * min(1, 0.05 + 0.95 * t)) ** 0.55 / 2
                for u in (-1, -0.55, 0, 0.55, 1):
                    r = ripple * wide * u * u * math.sin(t * 21 + ph + (u > 0) * 1.7); self.v.append(mid + side * (u * w) + Vector((0, abs(u) * w * 0.42 + r, 0))); self.c.append([v * (1.45 if u == 0 else 1.0) * (0.85 + 0.35 * t) for v in c])
            for j in range(m):
                for e in range(4): b = n0 + 5 * j + e; self.f.append((b, b + 1, b + 6, b + 5))

    def object(self, name, mat='foliage'):
        me = bpy.data.meshes.new(name); me.from_pydata([V(*v) for v in self.v], [], self.f)
        a = me.color_attributes.new('Color', 'BYTE_COLOR', 'CORNER'); li = np.empty(len(me.loops), np.int32); me.loops.foreach_get('vertex_index', li)
        c = np.clip(np.concatenate([np.array(self.c, np.float32), np.ones((len(self.c), 1), np.float32)], 1), 0, 1)[li]
        a.data.foreach_set('color', c.ravel())
        me.uv_layers.new(name='UVMap')
        for p in me.polygons: p.use_smooth = True
        me.materials.append(material(mat))
        ob = bpy.data.objects.new(name, me); bpy.context.scene.collection.objects.link(ob)
        return ob


def plants_for(item, mix, seed):
    """Fills one planter from end to end with the kinds in `mix`."""
    f = ITEMS[item]; g = Green(seed); w, h, d = f['size']
    n = round(w / 0.27)
    for i in range(n):
        u = -w / 2 + 0.16 + (w - 0.32) * i / (n - 1)
        kind = mix[i % len(mix)]; k = g.q.uniform(0.85, 1.12)
        g_z = g.q.uniform(-0.05, 0.05)
        getattr(g, kind)(u, h - 0.055, g_z, k)
        # Daisies fill the front edge everywhere.
        if kind != 'daisies' and i % 3 == 1: g.daisies(u + 0.12, h - 0.055, -d / 2 + 0.11, 0.6)
    o = g.object(f'{item}_plants')
    o.matrix_world = Matrix.Translation(V(*f['base'])) @ Matrix.Rotation(f['rotY'], 4, 'Z')
    return o


def vine():
    """Two climbers up the pergola's back posts, wandering over the rafters."""
    f = ITEMS['pergola']; w, h, d = f['size']; g = Green(77); q = g.q
    stems = []
    def leaves(path, dense, y_keep=0.0):
        for a, b in zip(path, path[1:]):
            a, b = Vector(a), Vector(b)
            for _ in range(max(1, int((b - a).length * dense))):
                at = a.lerp(b, q.random()) + Vector((q.gauss(0, .07), q.gauss(0, .05), q.gauss(0, .07)))
                o = Vector((q.uniform(-1, 1), q.uniform(-1.1, 0.35), q.uniform(-1, 1))).normalized()
                g.leaf(at, o, q.uniform(0.055, 0.10), g.tint((.12, .21, .05), 0.3), 0.85, 0.08)
    for sx, turns in ((1, 5), (-1, 4)):
        px, pz = sx * (w / 2 - 0.05), d / 2 - 0.05
        trunk = [(px + 0.075 * math.cos(t * turns * 6.283), t * h, pz + 0.075 * math.sin(t * turns * 6.283)) for t in np.linspace(0, 1, 40)]
        stems.append(tube(trunk, list(np.linspace(0.016, 0.008, 40)), 'log-bark', segs=8))
        leaves(trunk[6:], 150)
        for b in range(5):
            x, z, a = px, pz, math.radians((180 if sx > 0 else 0) + q.uniform(-10, 60) * (1 if sx > 0 else -1) * (b / 2.5))
            path = [(x, h, z)]
            for k in range(13):
                a += q.uniform(-0.45, 0.45); x += 0.17 * math.cos(a); z -= 0.17 * abs(math.sin(a)) + 0.035 * b * 0.5
                x = max(-w / 2 - 0.05, min(w / 2 + 0.05, x)); z = max(-d / 2 - 0.1, z)
                path.append((x, h + 0.13 + 0.02 * math.sin(k * 1.7), z))
            stems.append(tube(path, list(np.linspace(0.008, 0.003, len(path))), 'log-bark', segs=6)); leaves(path, 210)
            if b % 2 == 0:       # a tendril hanging down
                x, y, z = path[4 + b]; hang = [(x + 0.03 * math.sin(k), y - 0.07 * k, z + 0.03 * math.cos(k * 1.3)) for k in range(q.randint(5, 9))]
                stems.append(tube(hang, 0.0025, 'log-bark', segs=5)); leaves(hang, 60)
    out = [g.object('vine'), join('vine_stems', stems)]
    for o in out: o.matrix_world = Matrix.Translation(V(*f['base'])) @ Matrix.Rotation(f['rotY'], 4, 'Z')
    return out


MAKE_TOP = {'awning': awning, 'pergola': pergola, 'rattan-sofa': rattan_sofa, 'rattan-table': rattan_table, 'lounger-w': lounger, 'lounger-e': lounger, 'lounger-table': lounger_table, 'planter-w': planter, 'planter-n': planter, 'planter-hut': planter}


def build():
    things = place(MAKE_TOP, {}, (lounger,))
    # Low growth on the lake side; the tall grass stands along the north rail.
    green = [plants_for('planter-w', ('lavender', 'lavender', 'daisies', 'shrub'), 201), plants_for('planter-n', ('grass', 'shrub', 'lavender', 'grass', 'daisies'), 202), plants_for('planter-hut', ('lavender', 'shrub', 'lavender', 'daisies'), 203)] + vine()
    import things as life
    return {'terrace': things + [life.terrace_things()], 'green': green}
