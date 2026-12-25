"""The glasshouse on the west wall: low stone walls, slim painted steel, glass, and what stands and grows in it.
Its sizes are layout/house.json "glasshouse", the same that src/layout/glasshouse.ts reads. Plants are lit live by the page; all the rest gets baked light."""
from furniture import *
from terrace import Green, weave
from things import watering_can

G = RAW['glasshouse']
(GX0, GZ0, GX1, GZ1), FLOOR, SILL, EAVE, RIDGE, WALL = G['rect'], G['floor'], G['sill'], G['eave'], G['ridge'], G['wall']
ZM, XM, IN = (GZ0 + GZ1) / 2, (GX0 + GX1) / 2, WALL / 2
DZ0, DZ1 = G['door']['at'] - G['door']['width'] / 2, G['door']['at'] + G['door']['width'] / 2
HEAD = FLOOR + G['door']['height']
FZ0, FZ1, FX0, FX1 = GZ0 + IN, GZ1 - IN, GX0 + IN, GX1 - 0.03      # where the frame stands
AISLE = (1.8, 3.1, FLOOR, 2.3)          # z and y that stay clear of leaves
steel = 'glasshouse-frame'
roof = lambda z: EAVE + (RIDGE - EAVE) * (1 - abs(z - ZM) / (FZ1 - ZM))      # along the middle of the rafters


def bar(a, b, s=0.045, mat=steel):
    """A square bar from `a` to `b`, a little longer than that at both ends so that joints close."""
    a, b = Vector(a), Vector(b); d = b - a; bm = bmesh.new(); bmesh.ops.create_cube(bm, size=1)
    for v in bm.verts: v.co = Vector((v.co.x * s, v.co.y * s, v.co.z * (d.length + s * 0.6)))
    bmesh.ops.bevel(bm, geom=bm.edges[:], offset=s * 0.08, segments=1, profile=0.5, affect='EDGES')
    z = d.normalized(); x = (Vector((0, 1, 0)) if abs(z.y) < 0.9 else Vector((1, 0, 0))).cross(z).normalized()
    m = Matrix((x, z.cross(x), z)).transposed().to_4x4(); m.translation = (a + b) / 2; bm.transform(m)
    return finish(bm, 'bar', mat, smooth=False)


def pane(corners, t=0.008):
    """A flat piece of glass with these corners, in order round it."""
    p = [Vector(c) for c in corners]; n = (p[1] - p[0]).cross(p[2] - p[0]).normalized() * t / 2; bm = bmesh.new()
    a, b = [bm.verts.new(c - n) for c in p], [bm.verts.new(c + n) for c in p]; k = len(p)
    bm.faces.new(a[::-1]); bm.faces.new(b)
    for i in range(k): bm.faces.new((a[i], a[(i + 1) % k], b[(i + 1) % k], b[i]))
    outward(bm); return finish(bm, 'pane', 'glass', smooth=False)


def masonry():
    """Floor, low walls with their coping, and what the steps and stepping stones are."""
    p = [box((GX1 - GX0 - 0.004, 0.74, GZ1 - GZ0 - 0.004), (XM, FLOOR - 0.02 - 0.37, ZM), 'stone', bevel=0.004, grain='y'), box((GX1 - GX0 - 0.1, 0.02, GZ1 - GZ0 - 0.1), (XM, FLOOR - 0.01, ZM), 'stone-tile', bevel=0)]
    corner = OZ1
    for x0, z0, x1, z1 in ((GX0, GZ0, GX1, GZ0 + WALL), (GX0, GZ1 - WALL, GX1, GZ1), (GX0 + 0.001, GZ0 + WALL, GX0 + WALL, DZ0), (GX0 + 0.001, DZ1, GX0 + WALL, GZ1 - WALL), (GX1 - WALL, corner, GX1 - 0.001, GZ1 - WALL)):
        p.append(box((x1 - x0, SILL - 0.035 - FLOOR + 0.02, z1 - z0), ((x0 + x1) / 2, (SILL - 0.035 + FLOOR - 0.02) / 2, (z0 + z1) / 2), 'stone', bevel=0.005, grain='y'))
        long = x1 - x0 > z1 - z0
        p.append(box((x1 - x0 if long else 0.22, 0.035, 0.22 if long else z1 - z0 - 0.04), ((x0 + x1) / 2, SILL - 0.0175, (z0 + z1) / 2), 'trim', bevel=0.005))
    for s in HOUSE['solids']:
        c, z = s['center'], s['size']
        if s['id'] in ('glasshouse-step', 'deck-step-west'): p.append(box(z, c, 'stone', bevel=0.012, grain='y'))
        if s['id'].startswith('stone-'): p.append(stepping_stone(c, z, c[1] + z[1] / 2))
    return p


def stepping_stone(c, z, top):
    q = random.Random(round(c[0] * 100)); bm = bmesh.new(); rings = []; n = 15; ph = q.uniform(0, 9)
    for y, k in ((top - z[1], 0.98), (top - 0.018, 1.0), (top - 0.004, 0.965), (top, 0.90)):
        rings.append([bm.verts.new((c[0] + z[0] / 1.7 * k * w * math.cos(a), y, c[2] + z[2] / 1.6 * k * w * math.sin(a))) for a in (6.28318 * i / n for i in range(n)) for w in [1 + 0.11 * noise.noise(Vector((math.cos(a) * 1.4 + ph, math.sin(a) * 1.4, 0)))]])
    for a, b in zip(rings, rings[1:]):
        for i in range(n): bm.faces.new((a[i], b[i], b[(i + 1) % n], a[(i + 1) % n]))
    bm.faces.new(rings[-1]); bm.faces.new(rings[0][::-1]); outward(bm)
    return finish(bm, 'stepping', 'stone', smooth=False)


def frame():
    p = []; xs = [FX0 + (FX1 - FX0) * i / G['bays'] for i in range(G['bays'] + 1)]
    for z in (FZ0, FZ1):
        for x in xs: p.append(bar((x, SILL, z), (x, EAVE, z)))
        p += [bar((FX0, SILL + 0.022, z), (FX1, SILL + 0.022, z), 0.04), bar((FX0, EAVE, z), (FX1, EAVE, z), 0.055), bar((FX0, 2.12, z), (FX1, 2.12, z), 0.028)]
        half = (z + ZM) / 2; p.append(bar((FX0, roof(half), half), (FX1, roof(half), half), 0.028))
        for x in xs: p.append(bar((x, EAVE, z), (x, RIDGE, ZM)))
        # A gutter along the eaves.
        out = -1 if z < ZM else 1; p.append(box((GX1 - GX0 - 0.03, 0.05, 0.07), (XM - 0.01, EAVE - 0.03, z + out * 0.06), steel, bevel=0.006))
    p.append(bar((FX0, RIDGE, ZM), (FX1, RIDGE, ZM), 0.07))
    # West end, round the door; the strip past the corner of the house.
    for z in (DZ0 - 0.0225, DZ1 + 0.0225): p.append(bar((FX0, FLOOR, z), (FX0, roof(z), z)))
    for z in ((FZ0 + DZ0) / 2, (FZ1 + DZ1) / 2): p.append(bar((FX0, SILL, z), (FX0, roof(z), z), 0.035))
    p += [bar((FX0, HEAD + 0.0225, DZ0), (FX0, HEAD + 0.0225, DZ1)), bar((FX0, HEAD, ZM), (FX0, RIDGE, ZM), 0.035), bar((FX0, EAVE, FZ0), (FX0, EAVE, FZ1), 0.035)]
    for a, b in ((FZ0, DZ0), (DZ1, FZ1)): p += [bar((FX0, y, a), (FX0, y, b), s) for y, s in ((SILL + 0.022, 0.04), (2.12, 0.028))]
    e = OZ1 + 0.03; p += [bar((FX1, SILL, e), (FX1, roof(e), e)), bar((FX1, SILL + 0.022, e), (FX1, SILL + 0.022, FZ1), 0.04), bar((FX1, EAVE, e), (FX1, EAVE, FZ1), 0.035)]
    # Two rods under the rafters to hang things from.
    for z in {b[1] for b in G['baskets']}: p.append(tube([(FX0, roof(z) - 0.035, z), (FX1, roof(z) - 0.035, z)], 0.009, steel, segs=8))
    return p


def glazing():
    """Upright glass, and the roof on its own: the page has rain run down it."""
    up = [pane([(FX0, SILL, z), (FX1, SILL, z), (FX1, EAVE, z), (FX0, EAVE, z)]) for z in (FZ0, FZ1)]
    up += [pane([(FX0, SILL, FZ0), (FX0, EAVE, FZ0), (FX0, roof(DZ0 - 0.0225), DZ0 - 0.0225), (FX0, SILL, DZ0 - 0.0225)]), pane([(FX0, SILL, FZ1), (FX0, EAVE, FZ1), (FX0, roof(DZ1 + 0.0225), DZ1 + 0.0225), (FX0, SILL, DZ1 + 0.0225)])]
    up += [pane([(FX0, HEAD + 0.0225, DZ0 - 0.0225), (FX0, roof(DZ0 - 0.0225), DZ0 - 0.0225), (FX0, RIDGE, ZM), (FX0, roof(DZ1 + 0.0225), DZ1 + 0.0225), (FX0, HEAD + 0.0225, DZ1 + 0.0225)])]
    e = OZ1 + 0.03; up.append(pane([(FX1, SILL, e), (FX1, roof(e), e), (FX1, EAVE, FZ1), (FX1, SILL, FZ1)]))
    top = [pane([(GX0, EAVE - 0.01, z), (GX1 - 0.002, EAVE - 0.01, z), (GX1 - 0.002, RIDGE + 0.03, ZM), (GX0, RIDGE + 0.03, ZM)]) for z in (GZ0 + 0.02, GZ1 - 0.02)]
    return [join('glasshouse-glass', up), join('glasshouse-roof', top)]


# ---------------------------------------------------------------- what stands in it

def clay(r, h, at=(0, 0, 0)):
    return [pot(r, h, at, 'clay', wall=min(0.012, r * 0.1), foot=0.70, lip=0.88, segs=36 if r > 0.12 else 24), lathe([(r * 0.93, 0), (0, 0.01)], (at[0], at[1] + h - r * 0.13, at[2]), 'soil', segs=24)]


SAUCER = lambda r: lathe([(0, 0), (r * 0.86, 0), (r * 0.98, 0.03), (r * 0.93, 0.03), (r * 0.82, 0.012), (0, 0.012)], (0, 0, 0), 'clay', segs=36)


def orange_tub(w, h, d):
    return clay(0.27, 0.42) + [SAUCER(0.27), tube([(0, 0.37, 0), (0.02, 0.9, -0.01), (-0.02, 1.5, 0.01), (0.0, 1.72, 0.0)], [0.032, 0.026, 0.020, 0.014], 'log-bark', segs=12, smooth_path=3)] + \
        [tube([(-0.015, y, 0.0), (0.16 * math.cos(a), y + 0.16, 0.16 * math.sin(a)), (0.30 * math.cos(a), y + 0.34, 0.30 * math.sin(a))], [0.012, 0.009, 0.004], 'log-bark', segs=7, smooth_path=2) for y, a in ((1.36, 0.4), (1.42, 2.5), (1.48, 4.6), (1.56, 5.7), (1.58, 1.5))]


def tub(r, h): return lambda *size: clay(r, h) + [SAUCER(r)]


def staging(w, h, d):
    """A slatted bench with small pots on it and a can underneath."""
    top = 0.80; p = [box((w, 0.022, d / 5 - 0.012), (0, top - 0.011, -d / 2 + d / 5 * (i + 0.5)), 'teak', bevel=0.004) for i in range(5)]
    for a in (-1, 1):
        for b in (-1, 1): p.append(box((0.05, top - 0.022, 0.05), (a * (w / 2 - 0.06), (top - 0.022) / 2, b * (d / 2 - 0.045)), 'teak', bevel=0.004))
        p += [box((0.03, 0.05, d - 0.14), (a * (w / 2 - 0.06), y, 0), 'teak', bevel=0.004) for y in (top - 0.05, 0.20)]
    for z in (-0.13, 0, 0.13): p.append(box((w - 0.14, 0.018, 0.11), (0, 0.234, z), 'teak', bevel=0.004))
    for x, z, r, k in POTS: p += clay(r, k, (x, top, z))
    p += watering_can((0.36, 0.243, 0.0), 160) + [pot(0.075, 0.12, (-0.34 + 0.004 * i, 0.243 + 0.028 * i, 0.02), 'clay', wall=0.007, foot=0.7, lip=0.88, segs=24) for i in range(4)]
    return p


# Small pots on the bench: along it, across it, how wide, how high.
POTS = ((-0.62, 0.03, 0.075, 0.125), (-0.40, -0.06, 0.062, 0.10), (-0.17, 0.05, 0.085, 0.14), (0.10, -0.03, 0.066, 0.105), (0.34, 0.06, 0.080, 0.13), (0.60, -0.02, 0.064, 0.105))


def tea_table(w, h, d):
    r = w / 2 - 0.02
    return weave([(r * math.cos(a), r * math.sin(a)) for a in np.linspace(0, 2 * math.pi, 41)], 0.02, h - 0.05, r=0.009, step=0.021) + [lathe([(0, h - 0.028), (w / 2 - 0.006, h - 0.028), (w / 2, h - 0.02), (w / 2, h - 0.006), (w / 2 - 0.006, h), (0, h)], (0, 0, 0), 'teak', segs=44),
        lathe([(0, 0.003), (0.035, 0.0), (0.072, 0.012), (0.070, 0.015), (0.03, 0.006), (0, 0.006)], (0.03, h, -0.02), 'ceramic', segs=32)] + mug((0.03, h + 0.006, -0.02), turn=215)


MAKE = {'glasshouse-orange': orange_tub, 'glasshouse-leaf-nw': tub(0.27, 0.42), 'glasshouse-leaf-ne': tub(0.24, 0.38), 'glasshouse-leaf-sw': tub(0.20, 0.32), 'glasshouse-leaf-n': tub(0.16, 0.26),
        'glasshouse-shrub': tub(0.18, 0.30), 'glasshouse-staging': staging, 'glasshouse-table': tea_table, 'glasshouse-armchair': armchair}
BASKET = 2.98       # the hanging pots' underside


def baskets():
    p = []
    for x, z in G['baskets']:
        p += clay(0.14, 0.13, (x, BASKET, z)); rod = roof(z) - 0.035
        p += [tube([(x + 0.132 * math.cos(a), BASKET + 0.125, z + 0.132 * math.sin(a)), (x, rod - 0.06, z)], 0.0028, 'black-metal', segs=5) for a in (0.3, 2.4, 4.5)]
        p.append(tube([(x, rod - 0.065, z), (x, rod - 0.02, z - 0.013), (x, rod + 0.013, z), (x, rod - 0.004, z + 0.012)], 0.003, 'black-metal', segs=6, smooth_path=3))
    return join('glasshouse-baskets', p)


# ---------------------------------------------------------------- what grows in it

LEAF = ((.075, .15, .035), (.05, .115, .03), (.10, .19, .045))


def bend(v, lo, hi, soft=0.12):
    """Keeps `v` between lo and hi; what would go past is bent to run along them, as leaves do at a window."""
    if v > hi - soft: v = hi - soft * math.exp(-(v - hi + soft) / soft)
    if v < lo + soft: v = lo + soft * math.exp(-(lo + soft - v) / soft)
    return v


def within(g, start, x0, x1, z0, z1):
    """Holds everything grown since `start` in this part of the glasshouse, and under its roof."""
    for v in g.v[start:]:
        v.x = bend(v.x, x0, x1); v.z = bend(v.z, z0, z1); v.y = bend(v.y, -9, roof(v.z) - 0.07)


def crown(g, x, y, z, r, n, size, flat=0.85, wide=0.5):
    q = g.q
    for _ in range(n):
        a, b = q.uniform(0, 6.283), math.acos(q.uniform(-0.75, 1)); o = Vector((math.sin(b) * math.cos(a), math.cos(b) * flat, math.sin(b) * math.sin(a))); k = r * q.uniform(0.35, 1) ** 0.5 * (1 + 0.20 * noise.noise(o * 2.3 + Vector((x, 0, 0))))
        d = (o + Vector((q.uniform(-.8, .8), q.uniform(-.8, .4), q.uniform(-.8, .8)))).normalized()
        g.leaf(Vector((x, y, z)) + o * k, d, q.uniform(*size), g.tint([v * (0.62 + 0.45 * k / r) for v in q.choice(LEAF)]), wide, 0.10)


def plants():
    """Everything that stands in pots: one mesh of leaves, and the oranges."""
    g = Green(9); q = g.q; at = lambda k: ITEMS[f'glasshouse-{k}']['base']; f = FLOOR
    lo, hi, north, south = GX0 + WALL + 0.02, GX1 - 0.10, (GZ0 + WALL + 0.02, 1.70), (3.20, GZ1 - WALL - 0.02)
    x, _, z = at('orange'); n = len(g.v); crown(g, x, f + 1.74, z, 0.52, 2700, (0.045, 0.080), wide=0.56); within(g, n, lo, hi, *south)
    fruit = []
    for i in range(45):
        # Even over the crown, low and outward more than on top.
        t = (i + 0.5) / 45; b = math.acos(0.72 - 1.35 * t); a = i * 2.39996 + q.uniform(-.25, .25); k = 0.52 * q.uniform(0.86, 1.0)
        c = (bend(x + k * math.sin(b) * math.cos(a), lo, hi), f + 1.72 + k * 0.85 * math.cos(b) - 0.02, bend(z + k * math.sin(b) * math.sin(a), *south))
        fruit.append(lathe([(0, -0.0195), (0.011, -0.0165), (0.0185, -0.007), (0.0195, 0.003), (0.015, 0.0135), (0.006, 0.0182), (0, 0.0175)], c, 'fruit', segs=12, rot=(q.uniform(-15, 15), 0, q.uniform(-15, 15))))
    for k, count, tall, wide, rim, box_ in (('leaf-nw', 10, 2.55, 0.32, 0.40, (lo, -8.95, *north)), ('leaf-ne', 8, 2.35, 0.28, 0.36, (-7.2, hi, north[0], 1.52)), ('leaf-sw', 9, 1.75, 0.23, 0.30, (lo, -9.55, *south)), ('leaf-n', 9, 1.35, 0.14, 0.24, (-9.7, -8.65, *north))):
        x, _, z = at(k); n = len(g.v); g.paddles(x, f + rim, z, count, tall, wide); within(g, n, *box_)
    x, _, z = at('shrub'); n = len(g.v); crown(g, x, f + 0.66, z, 0.35, 620, (0.055, 0.10), wide=0.46); within(g, n, -7.05, hi, 3.40, south[1])
    for i in range(7):
        a = i * 2.4; s = Vector((math.cos(a), 0, math.sin(a))); g.strip([Vector((x, f + 0.27, z)), Vector((x, f + 0.45, z)) + s * 0.05, Vector((x, f + 0.68, z)) + s * 0.2], [0.010, 0.008, 0.004], s.cross(Vector((0, 1, 0))), (.10, .075, .045))
    # The bench stands turned by nothing: along the wall as it is.
    x, _, z = at('staging'); n = len(g.v)
    for i, (dx, dz, r, h) in enumerate(POTS):
        y = f + 0.80 + h - 0.01
        if i % 3 == 0: crown(g, x + dx, y + r * 0.9, z + dz, r * 1.7, 100, (0.028, 0.05), wide=0.6)
        elif i % 3 == 1:
            for k in range(46):
                o = g.way(q.uniform(0.9, 3.2)); l = q.uniform(0.12, 0.23); side = o.cross(Vector((0, 1, 0))).normalized()
                g.strip([Vector((x + dx, y - 0.005, z + dz)) + o * (l * t) - Vector((0, 0.07 * t * t, 0)) for t in (0, 0.4, 0.75, 1)], [0.006, 0.009, 0.007, 0.001], side, g.tint((.09, .17, .06)), (.17, .24, .09))
        else: g.paddles(x + dx, y - 0.01, z + dz, 8, 0.36, 0.055)
    within(g, n, lo, hi, *north)
    leaves = g.object('glasshouse-plants')
    return [leaves, join('glasshouse-fruit', fruit)]


def hanging():
    """Strands over the rims of the three hanging pots."""
    g = Green(31); q = g.q; y0 = BASKET + 0.13; low = 2.30
    for x, z in G['baskets']:
        for i in range(44):
            a = i * 2.39996 + q.uniform(-.2, .2); r = 0.145; reach = y0 - low - 0.07; m = reach * (q.uniform(0.25, 1) if i % 3 else q.uniform(0.7, 1)); ph = q.uniform(0, 6)
            for k in range(int(m / 0.030)):
                t = k * 0.030; w = r + 0.045 * min(1, t * 5) + 0.012 * math.sin(t * 7 + ph)
                p = Vector((x + math.cos(a) * w + 0.015 * math.sin(t * 6 + ph), y0 + 0.02 * math.exp(-t * 20) - t, z + math.sin(a) * w))
                g.leaf(p, Vector((q.uniform(-1, 1), q.uniform(-1, .3), q.uniform(-1, 1))).normalized(), q.uniform(0.030, 0.052) * (1 - 0.35 * t / m), g.tint((.10, .19, .055), 0.25), 0.78, 0.08)
        crown(g, x, y0 + 0.03, z, 0.17, 130, (0.035, 0.06), flat=0.6, wide=0.7)
    return g.object('glasshouse-hanging')


def moss():
    """Outside, where the sun never comes: cushions along the edges of the porch's steps and on the stone at the foot of the north wall. It has the same file as
    what grows in the glasshouse, being lit the same way. The page leaves it out in winter."""
    g = Green(12); q = g.q; shades = ((.030, .056, .008), (.030, .056, .008), (.020, .040, .007), (.020, .040, .007), (.052, .074, .013)); z0 = OZ0

    def cushion(x, y, z, r, h):
        """A few small lumps grown into one another, close as velvet, with a fringe of tips along the rim."""
        for _ in range(q.choice((1, 2, 2))):
            rr = r * q.uniform(0.6, 1.0); cx, cz, top = x + q.uniform(-.7, .7) * r, z + q.uniform(-.25, .25) * r, rr * h * q.uniform(0.8, 1.3); c = g.tint(q.choice(shades)); n = 9
            edge = [q.uniform(0.75, 1.15) for _ in range(n)]; first = len(g.v); g.v.append(Vector((cx, y + top, cz))); g.c.append([v * 1.25 for v in c])
            for k, drop, shade in ((0.45, 0.80, 1.15), (0.80, 0.42, 0.95), (1.0, 0.0, 0.6)):
                for a in range(n):
                    t = 6.283 * a / n; g.v.append(Vector((cx + math.cos(t) * rr * k * edge[a], y + top * drop * q.uniform(0.85, 1.12), cz + math.sin(t) * rr * k * edge[a]))); g.c.append([v * shade * q.uniform(0.85, 1.15) for v in c])
            for a in range(n):
                b = (a + 1) % n; g.f.append((first, first + 1 + b, first + 1 + a))
                for ring in (0, 1): u, w = first + 1 + ring * n, first + 1 + (ring + 1) * n; g.f.append((u + a, u + b, w + b, w + a))
            for _ in range(int(900 * rr)):
                a, k = q.uniform(0, 6.283), q.uniform(0.3, 1.0); at = Vector((cx + math.cos(a) * rr * k * 0.95, y + top * (1 - k * k) * 0.9, cz + math.sin(a) * rr * k * 0.95)); o = Vector((math.cos(a) * k, 0.8, math.sin(a) * k)).normalized() * q.uniform(0.005, 0.010); side = Vector((o.z, 0, -o.x)).normalized() * 0.0022 if abs(o.x) + abs(o.z) > 1e-4 else Vector((0.002, 0, 0))
                m = len(g.v); g.v += [at - side, at + side, at + o]; t = g.tint(q.choice(shades)); g.c += [t, t, [v * 1.3 for v in t]]; g.f.append((m, m + 1, m + 2))
    # Not where one treads.
    for z, y, n in ((z0 - 1.58, 0.14, 26), (z0 - 1.19, 0.30, 16)):
        for _ in range(n): cushion(q.choice((q.uniform(-2.09, -1.55), q.uniform(-0.65, -0.11), q.uniform(-2.09, -0.11))), y - 0.004, z + q.uniform(0.01, 0.10), q.uniform(0.02, 0.055), 0.32)
    for _ in range(90):
        x = -5.9 + 9.5 * q.random() ** 1.5
        if -2.2 < x < 0.0: continue
        # On the ledge of the plinth, and down where it meets the ground.
        if q.random() < 0.45: cushion(x, 0.278, z0 - 0.026, q.uniform(0.012, 0.024), 0.4)
        else: cushion(x, -0.01, z0 - 0.045 - 0.10 * q.random(), q.uniform(0.03, 0.08), 0.4)
    n = sum(len(f) - 2 for f in g.f); print('moss', n, 'triangles', flush=True)
    if n > 15000: raise SystemExit(f'{n} triangles of moss; 15000 are allowed')
    return g.object('moss', 'moss')


def clear_aisle(obs):
    """One walks here: no leaf may hang into it."""
    z0, z1, y0, y1 = AISLE
    for o in obs:
        co = np.empty(len(o.data.vertices) * 3, np.float32); o.data.vertices.foreach_get('co', co); co = (co.reshape(-1, 3) @ np.array(o.matrix_world.to_3x3(), np.float32).T) + np.array(o.matrix_world.translation, np.float32)
        bad = (-co[:, 1] > z0) & (-co[:, 1] < z1) & (co[:, 2] > y0) & (co[:, 2] < y1) & (co[:, 0] < GX1)
        if bad.any(): raise SystemExit(f'{o.name}: {int(bad.sum())} corners of leaves hang into the way, such as {co[bad][0]}')
        if (-co[:, 1]).min() < GZ0 or (-co[:, 1]).max() > GZ1: raise SystemExit(f'{o.name} grows through the glass')


def build():
    # Not just `glasshouse`: that is the name of its door.
    body = join('glasshouse-body', flat([masonry(), frame()]))
    green = plants() + [hanging()]; clear_aisle(green)
    leaves = sum(len(p.vertices) - 2 for o in green if o.name != 'glasshouse-fruit' for p in o.data.polygons)
    if leaves > 60000: raise SystemExit(f'{leaves} triangles of leaves in the glasshouse; 60000 are allowed')
    print('glasshouse leaves', leaves, 'triangles', flush=True)
    return {'glasshouse': [body, *place(MAKE, {}, ()), baskets()], 'glass': glazing(), 'garden': green + [moss()]}
