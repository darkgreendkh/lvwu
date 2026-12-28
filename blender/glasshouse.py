"""The arbour on the west wall: a paved floor, timber posts and beams, a glass roof over them, and what stands and grows in pots there. It has no walls.
Its sizes are layout/house.json "glasshouse", the same that src/layout/glasshouse.ts reads. Plants are lit live by the page; all the rest gets baked light.
The wisteria that climbs over it is grown by src/layout/wisteria.ts and drawn by the page; blender/wisteria.py has its shade."""
from furniture import *
from terrace import Green, weave
from things import watering_can

G = RAW['glasshouse']; R = G['roof']
(GX0, GZ0, GX1, GZ1), FLOOR, (RX0, RZ0, RX1, RZ1) = G['rect'], G['floor'], R['rect']
ZM, XM = (GZ0 + GZ1) / 2, (GX0 + GX1) / 2
AISLE = (1.8, 3.1, FLOOR, 2.3)          # z and y that stay clear of leaves
timber = 'frame'
glass_at = lambda x: R['west'] + (R['east'] - R['west']) * (x - RX0) / (RX1 - RX0)      # src/layout/glasshouse.ts glassAt, beamAt
beam_at = lambda x: glass_at(x) - 0.22
RAFTERS = [RX0 + 0.05 + (RX1 - 0.10 - RX0 - 0.05) * i / 8 for i in range(9)]


def beam(a, b, w, h, mat=timber, soft=0.06):
    """A squared timber from `a` to `b`, w wide and h high, its grain along it."""
    a, b = Vector(a), Vector(b); d = b - a; bm = bmesh.new(); bmesh.ops.create_cube(bm, size=1)
    z = d.normalized(); up = Vector((0, 1, 0)) if abs(z.y) < 0.98 else Vector((1, 0, 0)); up = (up - z * up.dot(z)).normalized(); x = up.cross(z)
    layer = bm.loops.layers.uv.new('UVMap'); s = rng.random() * 5
    for v in bm.verts: v.co = Vector((v.co.x * w, v.co.y * h, v.co.z * d.length))
    bmesh.ops.bevel(bm, geom=bm.edges[:], offset=min(w, h) * soft, segments=2, profile=0.5, affect='EDGES'); bm.normal_update()
    for f in bm.faces:
        for lp in f.loops: lp[layer].uv = project(lp.vert.co, f.normal, 2, (s, s))
    m = Matrix((x, up, z)).transposed().to_4x4(); m.translation = (a + b) / 2; bm.transform(m)
    return finish(bm, 'beam', mat, uv=True, smooth=False)


def pane(corners, t=0.008):
    """A flat piece of glass with these corners, in order round it."""
    p = [Vector(c) for c in corners]; n = (p[1] - p[0]).cross(p[2] - p[0]).normalized() * t / 2; bm = bmesh.new()
    a, b = [bm.verts.new(c - n) for c in p], [bm.verts.new(c + n) for c in p]; k = len(p)
    bm.faces.new(a[::-1]); bm.faces.new(b)
    for i in range(k): bm.faces.new((a[i], a[(i + 1) % k], b[(i + 1) % k], b[i]))
    outward(bm); return finish(bm, 'pane', 'glass', smooth=False)


def masonry():
    """Paving nearly level with the grass, the wide steps along it, the stepping stones, and a ring of stone with soil in it where each wisteria comes up."""
    p = [box((GX1 - GX0 - 0.004, 0.74, GZ1 - GZ0 - 0.004), (XM, FLOOR - 0.025 - 0.37, ZM), 'stone', bevel=0.004, grain='y'), box((GX1 - GX0 + 0.018, 0.045, GZ1 - GZ0 + 0.04), (XM - 0.011, FLOOR - 0.0225, ZM), 'stone-tile', bevel=0.006)]
    for s in HOUSE['solids']:
        c, z = s['center'], s['size']
        if s['id'] == 'glasshouse-corner':
            p += [box((z[0], z[1] - 0.03, z[2]), (c[0], c[1] - 0.015, c[2]), 'stone', bevel=0.004, grain='y'), box((z[0] - 0.002, 0.045, z[2] + 0.019), (c[0], FLOOR - 0.0225, c[2] + 0.0105), 'stone-tile', bevel=0.006)]
        elif s['id'].startswith('glasshouse-step') or s['id'] == 'deck-step-west': p.append(box(z, c, 'stone', bevel=0.012, grain='x' if z[0] > z[2] else 'z'))
        if s['id'].startswith('stone-'): p.append(stepping_stone(c, z, c[1] + z[1] / 2))
    for x, z in ROOTS: p += [lathe([(0.130, -0.01), (0.130, 0.016), (0.137, 0.022), (0.158, 0.022), (0.166, 0.014), (0.168, -0.01)], (x, FLOOR, z), 'stone', segs=28), lathe([(0.131, 0.006), (0.07, 0.014), (0, 0.017)], (x, FLOOR, z), 'soil', segs=20)]
    return p


LAMP = next(g for g in RAW['outdoorLights'] if g['id'] == 'glasshouse')
XS, ZS = G['posts']['x'], G['posts']['z']
ROOTS = ((XS[0] + 0.03, ZS[1] - 0.09), (XS[1], ZS[1] - 0.09), (XS[0] + 0.03, ZS[0] + 0.09))


def stepping_stone(c, z, top):
    q = random.Random(round(c[0] * 100)); bm = bmesh.new(); rings = []; n = 15; ph = q.uniform(0, 9)
    for y, k in ((top - z[1], 0.98), (top - 0.018, 1.0), (top - 0.004, 0.965), (top, 0.90)):
        rings.append([bm.verts.new((c[0] + z[0] / 1.7 * k * w * math.cos(a), y, c[2] + z[2] / 1.6 * k * w * math.sin(a))) for a in (6.28318 * i / n for i in range(n)) for w in [1 + 0.11 * noise.noise(Vector((math.cos(a) * 1.4 + ph, math.sin(a) * 1.4, 0)))]])
    for a, b in zip(rings, rings[1:]):
        for i in range(n): bm.faces.new((a[i], b[i], b[(i + 1) % n], a[(i + 1) % n]))
    bm.faces.new(rings[-1]); bm.faces.new(rings[0][::-1]); outward(bm)
    return finish(bm, 'stepping', 'stone', smooth=False)


def frame():
    p = []; w = G['posts']['size']
    for z in ZS:
        for i, x in enumerate(XS):
            p += [beam((x, FLOOR + 0.035, z), (x, beam_at(x) - 0.08, z), w, w), box((w + 0.024, 0.05, w + 0.024), (x, FLOOR + 0.02, z), 'black-metal', bevel=0.004)]
            for d in ((1,), (1, -1), (-1,))[i]: p.append(beam((x, beam_at(x) - 0.52, z), (x + d * 0.46, beam_at(x + d * 0.46) - 0.07, z), 0.05, 0.06))
        p.append(beam((RX0 - 0.05, beam_at(RX0 - 0.05), z), (RX1 - 0.002, beam_at(RX1 - 0.002), z), 0.07, 0.17))
    for x in RAFTERS:
        p.append(beam((x, glass_at(x) - 0.08, RZ0), (x, glass_at(x) - 0.08, RZ1), 0.045, 0.12))
        # A strip on top holds the glass down.
        p.append(beam((x, glass_at(x) + 0.012, RZ0 + 0.01), (x, glass_at(x) + 0.012, RZ1 - 0.01), 0.04, 0.014))
    # Between two rafters, for the lamp.
    lamp = next(f for f in LAMP['fixtures'])['at']; a, b = max(x for x in RAFTERS if x < lamp[0]), min(x for x in RAFTERS if x > lamp[0])
    p.append(beam((a, glass_at(a) - 0.09, lamp[1]), (b, glass_at(b) - 0.09, lamp[1]), 0.05, 0.05))
    return p


def glazing():
    """The page has rain run down it."""
    return [join('glasshouse-roof', [pane([(RX0, glass_at(RX0), RZ0), (RX1 - 0.002, glass_at(RX1 - 0.002), RZ0), (RX1 - 0.002, glass_at(RX1 - 0.002), RZ1), (RX0, glass_at(RX0), RZ1)])])]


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


MAKE = {'glasshouse-orange': orange_tub, 'glasshouse-leaf-nw': tub(0.27, 0.42), 'porch-leaf': tub(0.24, 0.38), 'glasshouse-leaf-sw': tub(0.20, 0.32), 'glasshouse-leaf-n': tub(0.16, 0.26),
        'glasshouse-shrub': tub(0.18, 0.30), 'glasshouse-staging': staging, 'glasshouse-table': tea_table, 'glasshouse-armchair': armchair}
# ---------------------------------------------------------------- what grows in it

LEAF = ((.075, .15, .035), (.05, .115, .03), (.10, .19, .045))


def bend(v, lo, hi, soft=0.12):
    """Keeps `v` between lo and hi; what would go past is bent to run along them, as leaves do at a window."""
    if v > hi - soft: v = hi - soft * math.exp(-(v - hi + soft) / soft)
    if v < lo + soft: v = lo + soft * math.exp(-(lo + soft - v) / soft)
    return v


def within(g, start, x0, x1, z0, z1):
    """Holds everything grown since `start` in this part of the floor, and below the beams."""
    for v in g.v[start:]:
        v.x = bend(v.x, x0, x1); v.z = bend(v.z, z0, z1); v.y = bend(v.y, -9, beam_at(v.x) - 0.12)


def crown(g, x, y, z, r, n, size, flat=0.85, wide=0.5, rgb=LEAF):
    q = g.q
    for _ in range(n):
        a, b = q.uniform(0, 6.283), math.acos(q.uniform(-0.75, 1)); o = Vector((math.sin(b) * math.cos(a), math.cos(b) * flat, math.sin(b) * math.sin(a))); k = r * q.uniform(0.35, 1) ** 0.5 * (1 + 0.20 * noise.noise(o * 2.3 + Vector((x, 0, 0))))
        d = (o + Vector((q.uniform(-.8, .8), q.uniform(-.8, .4), q.uniform(-.8, .8)))).normalized()
        g.leaf(Vector((x, y, z)) + o * k, d, q.uniform(*size), g.tint([v * (0.62 + 0.45 * k / r) for v in q.choice(rgb)]), wide, 0.10)


def plants():
    """Everything that stands in pots: one mesh of leaves, and the oranges."""
    g = Green(9); q = g.q; at = lambda k: ITEMS[k if k in ITEMS else f'glasshouse-{k}']['base']; f = FLOOR
    lo, hi, north, south = GX0 - 0.10, GX1 - 0.10, (GZ0 - 0.12, 1.70), (3.20, GZ1 + 0.06)
    x, _, z = at('orange'); n = len(g.v); crown(g, x, f + 1.74, z, 0.52, 2700, (0.045, 0.080), wide=0.56); within(g, n, -7.18, hi, *south)
    fruit = []
    for i in range(45):
        # Even over the crown, low and outward more than on top.
        t = (i + 0.5) / 45; b = math.acos(0.72 - 1.35 * t); a = i * 2.39996 + q.uniform(-.25, .25); k = 0.52 * q.uniform(0.86, 1.0)
        c = (bend(x + k * math.sin(b) * math.cos(a), -7.18, hi), f + 1.72 + k * 0.85 * math.cos(b) - 0.02, bend(z + k * math.sin(b) * math.sin(a), *south))
        fruit.append(lathe([(0, -0.0195), (0.011, -0.0165), (0.0185, -0.007), (0.0195, 0.003), (0.015, 0.0135), (0.006, 0.0182), (0, 0.0175)], c, 'fruit', segs=12, rot=(q.uniform(-15, 15), 0, q.uniform(-15, 15))))
    for k, count, tall, wide, rim, box_ in (('leaf-nw', 10, 2.20, 0.32, 0.40, (lo, -9.05, *north)), ('porch-leaf', 10, 1.32, 0.21, 0.36, (-6.10, -5.24, -6.0, -5.07)), ('leaf-sw', 9, 1.65, 0.23, 0.30, (lo, -9.68, 3.45, south[1])), ('leaf-n', 9, 1.35, 0.14, 0.24, (-9.7, -8.65, *north))):
        x, _, z = at(k); n = len(g.v); g.paddles(x, f + rim, z, count, tall, wide, **(dict(room=0.40, ripple=0.03) if k == 'porch-leaf' else {})); within(g, n, *box_)
    x, _, z = at('shrub'); n = len(g.v); crown(g, x, f + 0.66, z, 0.35, 620, (0.055, 0.10), wide=0.46); within(g, n, lo, -9.75, north[0], 1.78)
    for i in range(7):
        a = i * 2.4; s = Vector((math.cos(a), 0, math.sin(a))); g.strip([Vector((x, f + 0.27, z)), Vector((x, f + 0.45, z)) + s * 0.05, Vector((x, f + 0.68, z)) + s * 0.2], [0.010, 0.008, 0.004], s.cross(Vector((0, 1, 0))), (.10, .075, .045))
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


# In winter the tender ones are indoors, and hardy ones have their pots. The page shows whichever is in season (src/world/World.ts).
FIR, BOX, HOLLY = ((.022, .050, .026), (.030, .066, .030), (.018, .042, .024)), ((.040, .078, .022), (.032, .064, .020), (.054, .096, .028)), ((.016, .046, .018), (.022, .060, .022), (.030, .072, .026))


def spruce(g, x, y, z, h, r):
    """A young one: whorls of boughs, each a spine with twigs to both sides, thick with needles."""
    q = g.q; rings = 15; g.strip([Vector((x, y, z)), Vector((x, y + h * 0.97, z))], [0.016, 0.004], Vector((1, 0, 0)), (.07, .05, .035)); g.strip([Vector((x, y, z)), Vector((x, y + h * 0.97, z))], [0.016, 0.004], Vector((0, 0, 1)), (.07, .05, .035))
    for i in range(rings):
        t = i / (rings - 1); long = r * (1 - t) ** 0.85 + 0.045; n = 10 - int(5 * t)
        for k in range(n):
            a = 6.283 * (k + 0.5 * (i % 2)) / n + q.uniform(-.18, .18); o = Vector((math.cos(a), 0, math.sin(a))); side = Vector((-o.z, 0, o.x)); l = long * q.uniform(0.82, 1.08); rise = 0.10 + 0.55 * t; base = Vector((x, y + 0.13 + (h * 0.92 - 0.13) * t + q.uniform(-.02, .02), z)); m = max(3, int(l / 0.045))
            for j in range(m):
                u = (j + 0.6) / m; at = base + o * (l * u) + Vector((0, l * (rise * u - 0.30 * u * u), 0)); twig = 0.030 + 0.085 * (1 - u) * min(1, l / 0.25)
                for s in (-1, 1):
                    d = (o * 0.75 + side * s * 0.8 + Vector((0, q.uniform(-.25, .2), 0))).normalized()
                    g.leaf(at, d, twig + 0.036, g.tint([v * (0.62 + 0.62 * u) for v in q.choice(FIR)]), 0.26, 0.10)
                g.leaf(at, (o + Vector((0, q.uniform(.1, .7), 0)) + side * q.uniform(-.3, .3)).normalized(), 0.05, g.tint([v * (0.7 + 0.6 * u) for v in q.choice(FIR)]), 0.24, 0.10)
    for k in range(5): a = k * 1.257; g.leaf(Vector((x, y + h * 0.90, z)), Vector((0.25 * math.cos(a), 1, 0.25 * math.sin(a))).normalized(), 0.13, g.tint(FIR[1]), 0.16, 0.1)


def ball(g, x, y, z, r, rgb, sides=12, rings=7):
    """A dark round heart, so that one does not see through what is clipped round it."""
    n = len(g.v)
    for i in range(rings + 1):
        b = math.pi * i / rings
        for k in range(sides): a = 6.283 * k / sides; g.v.append(Vector((x + r * math.sin(b) * math.cos(a), y + r * math.cos(b), z + r * math.sin(b) * math.sin(a)))); g.c.append(rgb)
    g.f += [(n + i * sides + k, n + i * sides + (k + 1) % sides, n + (i + 1) * sides + (k + 1) % sides, n + (i + 1) * sides + k) for i in range(rings) for k in range(sides)]


def clipped(g, x, y, z, r, n):
    """Box, cut to a ball."""
    q = g.q; ball(g, x, y, z, r * 0.90, (.010, .020, .007))
    for i in range(n):
        b, a = math.acos(1 - 2 * (i + 0.5) / n), i * 2.39996; o = Vector((math.sin(b) * math.cos(a), math.cos(b), math.sin(b) * math.sin(a))); d = (o * 0.8 + Vector((q.uniform(-1, 1), q.uniform(-.6, 1), q.uniform(-1, 1)))).normalized()
        g.leaf(Vector((x, y, z)) + o * r * q.uniform(0.86, 0.97), d, q.uniform(0.023, 0.037), g.tint(q.choice(BOX)), 0.62, 0.10)


def heather(g, x, y, z, r, tall, n):
    q = g.q
    for i in range(n):
        a, k = i * 2.39996, math.sqrt((i + 0.5) / n); o = Vector((math.cos(a) * k * 0.9 + q.uniform(-.2, .2), 1.25, math.sin(a) * k * 0.9 + q.uniform(-.2, .2))).normalized(); foot = Vector((x + math.cos(a) * r * k * 0.6, y, z + math.sin(a) * r * k * 0.6)); l = tall * q.uniform(0.7, 1.05); side = o.cross(Vector((0.3, 0, 1))).normalized(); c = q.choice(((.34, .10, .24), (.42, .16, .32), (.27, .075, .17)))
        g.strip([foot, foot + o * l], [0.003, 0.002], side, (.045, .062, .026))
        for j in range(9):
            t = 0.18 + 0.82 * j / 8; b = j * 2.4 + a; g.leaf(foot + o * (l * t), (o * 0.6 + Vector((math.cos(b), 0.2, math.sin(b)))).normalized(), 0.017 if t < 0.5 else 0.013, g.tint((.050, .082, .030) if t < 0.5 else c), 0.5, 0.05)


def berries(g, x, y, z, r, clusters):
    q = g.q
    for i in range(clusters):
        b, a = math.acos(0.85 - 1.5 * (i + 0.5) / clusters), i * 2.39996; o = Vector((math.sin(b) * math.cos(a), math.cos(b) * 0.95, math.sin(b) * math.sin(a))); at = Vector((x, y, z)) + o * r * q.uniform(0.90, 1.0)
        for _ in range(q.randint(2, 5)): c = at + Vector((q.uniform(-1, 1), q.uniform(-1, 1), q.uniform(-1, 1))) * 0.013; ball(g, *c, 0.0058, g.tint((.36, .012, .010), 0.2), 5, 3)


def winter():
    """What stands in the same pots from the first frost on."""
    g = Green(21); q = g.q; at = lambda k: ITEMS[k if k in ITEMS else f'glasshouse-{k}']['base']; f = FLOOR
    # The trunk by the door is part of the arbour's own model and stays: a holly takes it over, its crown where the oranges' was.
    x, _, z = at('orange'); n = len(g.v); crown(g, x, f + 1.72, z, 0.25, 210, (0.085, 0.115), flat=0.95, wide=0.7, rgb=[[v * 0.45 for v in c] for c in HOLLY]); crown(g, x, f + 1.72, z, 0.42, 1400, (0.070, 0.104), flat=0.95, wide=0.56, rgb=HOLLY); within(g, n, -7.18, GX1 - 0.10, 3.20, GZ1 + 0.06); berries(g, x, f + 1.72, z, 0.43, 40)
    x, _, z = at('leaf-nw'); spruce(g, x, f + 0.36, z, 1.38, 0.38)
    x, _, z = at('porch-leaf'); clipped(g, x, f + 0.62, z, 0.27, 1250)
    x, _, z = at('leaf-sw'); clipped(g, x, f + 0.52, z, 0.225, 950)
    x, _, z = at('leaf-n'); heather(g, x, f + 0.23, z, 0.15, 0.27, 130)
    x, _, z = at('shrub'); clipped(g, x, f + 0.46, z, 0.19, 720)
    x, _, z = at('staging')
    for i, (dx, dz, r, h) in enumerate(POTS):
        y = f + 0.80 + h - 0.01
        if i % 3 == 1: clipped(g, x + dx, y + r * 0.95, z + dz, r * 1.15, 170)
        else: heather(g, x + dx, y - 0.005, z + dz, r, 0.15, 46)
    return g.object('glasshouse-winter')


def moss():
    """Outside, where the sun never comes: cushions at the foot of the porch, of its steps and of the north wall. It has the same file as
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
    from lanterns import ground_at
    px0, pz0, px1, _ = RAW['porch']['rect']; base = lambda x, z, r: cushion(x, ground_at(x, z) - 0.01, z, r, 0.4)
    # Where stone meets the grass: along the front of the porch, its two sides, and its steps.
    for n, a, b in ((26, (px0, pz0), (-2.72, pz0)), (10, (px1, pz0), (px1, z0 - 0.1)), (8, (px0 - 0.45, z0 - 2.2), (px0 - 0.45, z0 - 0.5)), (9, (-2.6, pz0 - 0.47), (-1.75, pz0 - 0.47)), (7, (-0.35, pz0 - 0.47), (0.4, pz0 - 0.47))):
        d = Vector((b[0] - a[0], b[1] - a[1])).normalized(); out = Vector((d.y, -d.x)) if a[1] == b[1] else Vector((1 if a[0] > 0 else -1, 0))
        for _ in range(n): t = q.random(); u = 0.02 + 0.08 * q.random() ** 2; base(a[0] + (b[0] - a[0]) * t + out.x * u, a[1] + (b[1] - a[1]) * t + out.y * u, q.uniform(0.025, 0.07))
    for _ in range(36):
        x = px1 + 0.1 + 3.2 * q.random() ** 1.5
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


def build(plants_now='summer'):
    # Not just `glasshouse`: that is the name of its door.
    body = join('glasshouse-body', flat([masonry(), frame()]))
    green = plants(); cold = winter(); clear_aisle(green + [cold])
    for some in ([green[0]], [cold]):
        n = sum(len(p.vertices) - 2 for o in some for p in o.data.polygons); print(some[0].name, n, 'triangles', flush=True)
        if n > 45000: raise SystemExit(f'{n} triangles of leaves in the arbour; 45000 are allowed')
    for o in green + [cold]: o.hide_render = (o is cold) != (plants_now == 'winter')
    return {'glasshouse': [body, *place(MAKE, {}, ())], 'glass': glazing(), 'garden': green + [cold, moss()]}
