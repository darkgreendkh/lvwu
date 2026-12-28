"""Before the front door: a covered porch with a bench on ropes, the gate at the edge of the woods, dry stone walls beside it and flagstones between them.
Its sizes are layout/house.json "porch" and the platforms of layout/grounds.json, the same that src/layout/porch.ts reads. Its lamps are in blender/lanterns.py, its flowers in blender/border.py.
Everything here gets the light of the house's outside. The bench and the two leaves of the gate move: objects of their own, their origin where they turn."""
from furniture import *
from glasshouse import beam, clay, pane, tea_table
from house import name_board
from things import GROUNDS, at_place
from lanterns import ground_at as ground

P = RAW['porch']
(X0, Z0, X1, WALL), F = P['rect'], P['floor']
(RX0, RZ0, RX1, _), SPLIT = P['roof']['rect'], P['roof']['glassFrom']
SLOPE = (P['roof']['wall'] - P['roof']['eave']) / (WALL - RZ0)
roof = lambda z: P['roof']['wall'] - SLOPE * (WALL - z)          # its upper side, src/layout/porch.ts porchRoofAt
DOOR = next(d for d in HOUSE['doors'] if d['id'] == 'entry')['center'][0]
PX, PZ = P['posts']['x'], P['posts']['z']
GATE = P['gate']; (GX, GZ), TURN, HALF = GATE['at'], GATE['turn'], GATE['half']; GY = ground(GX, GZ)
at_gate = lambda x, z: (GX + x * math.cos(TURN) + z * math.sin(TURN), GZ - x * math.sin(TURN) + z * math.cos(TURN))
M = 'frame'


def plate(a, b, c, d, t, mat):
    """A flat board with these corners, in order round it, t thick, downward. Its grain runs from a to b."""
    p = [Vector(v) for v in (a, b, c, d)]; n = (p[1] - p[0]).cross(p[3] - p[0]).normalized()
    if n.y < 0: n = -n
    along = (p[1] - p[0]).normalized(); over = n.cross(along); bm = bmesh.new(); layer = bm.loops.layers.uv.new('UVMap'); top, low = [bm.verts.new(v) for v in p], [bm.verts.new(v - n * t) for v in p]
    bm.faces.new(top); bm.faces.new(low[::-1])
    for i in range(4): bm.faces.new((top[i], top[(i + 1) % 4], low[(i + 1) % 4], low[i]))
    outward(bm); bm.normal_update(); s = rng.random() * 5
    for f in bm.faces:
        for lp in f.loops: r = lp.vert.co - p[0]; lp[layer].uv = (r.dot(over) + r.dot(n) + s, r.dot(along) + s)
    return finish(bm, 'plate', mat, uv=True, smooth=False)


# ---------------------------------------------------------------- stone

def chunk(size, at, along, r, mat='stone'):
    """One rough block, its corners off square. `along`: which way its length runs, uphill too."""
    bm = bmesh.new(); bmesh.ops.create_cube(bm, size=1); j = 0.055; t = Vector(along).normalized(); n = Vector((-t.z, 0, t.x)).normalized(); up = n.cross(t); up = up if up.y > 0 else -up
    for v in bm.verts: v.co = Vector((v.co.x * size[0] * (1 + r.uniform(-j, j)), v.co.y * size[1] * (1 + r.uniform(-j, j) * 1.5), v.co.z * size[2] * (1 + r.uniform(-j, j))))
    bmesh.ops.bevel(bm, geom=bm.edges[:], offset=min(size) * 0.18, segments=1, affect='EDGES'); s = (r.random() * 5, r.random() * 5); layer = bm.loops.layers.uv.new('UVMap'); bm.normal_update()
    for f in bm.faces:
        for lp in f.loops: lp[layer].uv = project(lp.vert.co, f.normal, 1, s)
    m = Matrix((t, up, n)).transposed().to_4x4(); m.translation = Vector(at); bm.transform(m)
    return finish(bm, 'chunk', mat, uv=True)


def lengths(pts):
    s = [0.0]
    for a, b in zip(pts, pts[1:]): s.append(s[-1] + (b - a).length)
    return s


def rubble(line, tall, thick, seed, stone=(0.27, 0.14), foot=0.12):
    """A dry stone wall along [(x, z), ...]: courses of uneven stones, flat ones on top. Its far end crumbles down."""
    r = random.Random(seed); pts = [Vector((x, 0, z)) for x, z in line]; s = lengths(pts); whole = s[-1]; out = []
    def at(d):
        d = max(0, min(whole, d)); i = min(len(s) - 2, max(k for k in range(len(s)) if s[k] <= d)); a, b = pts[i], pts[i + 1]; return a.lerp(b, (d - s[i]) / (s[i + 1] - s[i])), (b - a).normalized()
    high = lambda d: tall * min(1, 0.25 + (whole - d) / 0.9)
    rows = round((tall + foot) / stone[1]); h = (tall + foot) / rows
    for side in (-1, 1):
        for row in range(rows):
            y = -foot + h * row; d = -r.random() * stone[0] * 0.5
            while d < whole:
                w = stone[0] * r.uniform(0.6, 1.55); m = d + w / 2; d += w
                if m > whole or m < 0 or y + h > high(m) + 0.03: continue
                p, t = at(m); n = Vector((-t.z, 0, t.x)); lean = 0.025 * row / rows; deep = thick * r.uniform(0.42, 0.52); c = p + n * side * (thick / 2 - deep / 2 - lean + r.uniform(-0.012, 0.014))
                out.append(chunk((w - 0.012, h - 0.010, deep), (c.x, ground(c.x, c.z) + y + h / 2, c.z), t, r))
    d = 0.0
    while d < whole - 0.05:
        w = min(r.uniform(0.26, 0.50), whole - d); p, t = at(d + w / 2); d += w
        if high(d - w / 2) < tall * 0.93: continue
        # The flat ones on top follow the slope.
        a, b = p - t * (w / 2), p + t * (w / 2); ya, yb = ground(a.x, a.z), ground(b.x, b.z)
        out.append(chunk((math.hypot(w, yb - ya) - 0.012, 0.085 * r.uniform(0.85, 1.25), thick + 0.06 * r.uniform(0.2, 1.3)), (p.x, (ya + yb) / 2 + tall + 0.032, p.z), (t.x, (yb - ya) / w + r.uniform(-0.02, 0.02), t.z), r))
    return out


def soft(line, k=8):
    """The same curve as `along` in src/layout/grounds.ts."""
    p = [Vector(q) for q in line]; out = []
    for i in range(len(p) - 1):
        a, b, c, d = p[max(0, i - 1)], p[i], p[i + 1], p[min(len(p) - 1, i + 2)]
        for j in range(k): t = j / k; out.append(0.5 * (2 * b + (c - a) * t + (2 * a - 5 * b + 4 * c - d) * t * t + (3 * b - a - 3 * c + d) * t ** 3))
    return out + [p[-1]]


WAY = soft(P['way']['line'])


def clip(poly, p, n):
    """The part of a polygon on the side of the line through p that n points away from."""
    out = []
    for a, b in zip(poly, poly[1:] + poly[:1]):
        da, db = (a - p).dot(n), (b - p).dot(n)
        if da <= 0: out.append(a)
        if da * db < 0: out.append(a.lerp(b, da / (da - db)))
    return out


TILE = TEX['stone-tile']['size'] / 4


def flags(wide, size=0.45, seed=3, lift=0.022, joint=0.022):
    """Broken slabs along the way: every stone has the shape its neighbours leave it. They lie nearly level with the grass, so that feet stand on them."""
    r = random.Random(seed); s = lengths(WAY); rows = round(s[-1] / (size * 0.86)); across = round(wide / size); sites = []; out = []
    for i in range(rows + 1):
        d = s[-1] * i / rows; k = min(len(s) - 2, max(j for j in range(len(s)) if s[j] <= d + 1e-9)); t = (WAY[k + 1] - WAY[k]).normalized(); p = WAY[k].lerp(WAY[k + 1], (d - s[k]) / (s[k + 1] - s[k])); n = Vector((-t.y, t.x))
        for j in range(-1, across + 1):
            u = (j + 0.5 + (0.25 if i % 2 else -0.25)) / across - 0.5
            sites.append((p + n * (u * wide + r.uniform(-.09, .09)) + t * r.uniform(-.10, .10), 0 <= j < across and 0 < i < rows))
    step = next(q for q in GROUNDS['platforms'] if q['id'] == 'porch-step')
    for k, (c, real) in enumerate(sites):
        if not real: continue
        poly = [c + Vector(v) for v in ((-1, -1), (1, -1), (1, 1), (-1, 1))]
        for m, (o, _) in enumerate(sites):
            L = (o - c).length
            if m != k and L < 1.6 and len(poly) > 2: poly = clip(poly, c + (o - c) / 2 - (o - c) / L * joint, (o - c) / L)
        # Not into the step at its end.
        poly = clip(poly, Vector((0, step['min'][2] - 0.015)), Vector((0, 1)))
        if len(poly) < 3 or sum(a.x * b.y - b.x * a.y for a, b in zip(poly, poly[1:] + poly[:1])) < 0.03: continue
        poly = [v for a, b in zip(poly, poly[1:] + poly[:1]) for v in (a.lerp(b, 0.16), a.lerp(b, 0.84))]       # corners worn off
        mid = sum(poly, Vector((0, 0))) / len(poly); top = lift * r.uniform(0.8, 1.2); tilt = (r.uniform(-.012, .012), r.uniform(-.012, .012)); bm = bmesh.new(); rings = []
        for dy, q in ((-0.07, 1.0), (top - 0.008, 1.0), (top, 0.955)):
            rings.append([bm.verts.new((v.x, ground(v.x, v.y) + dy + (v.x - mid.x) * tilt[0] + (v.y - mid.y) * tilt[1], v.y)) for v in (mid + (w - mid) * q for w in poly)])
        for a, b in zip(rings, rings[1:]):
            for i in range(len(a)): bm.faces.new((a[i], a[(i + 1) % len(a)], b[(i + 1) % len(a)], b[i]))
        # Open below, so that nothing but its top can tell which way is out.
        lid = bm.faces.new(rings[-1]); outward(bm); bm.normal_update()
        if lid.normal.y < 0: bmesh.ops.reverse_faces(bm, faces=bm.faces[:])
        layer = bm.loops.layers.uv.new('UVMap'); bm.normal_update(); a = r.uniform(0, 6.28); turned = lambda c: ((c.x - mid.x) * math.cos(a) - (c.z - mid.y) * math.sin(a), (c.x - mid.x) * math.sin(a) + (c.z - mid.y) * math.cos(a))
        # Each slab is cut out of the middle of one of the picture's tiles, or their joints would run across it.
        k = min(1, 0.45 * TILE / max(abs(v) for q in bm.verts for v in turned(q.co))); off = [(r.randrange(4) + 0.5) * TILE for _ in 'uv']
        for f in bm.faces:
            for lp in f.loops: u, v = turned(lp.vert.co); lp[layer].uv = (u * k + off[0], v * k + off[1])
        out.append(finish(bm, 'flag', 'slate', uv=True, smooth=False))
    return out


def step(p):
    """One broad step: a base of split stone under a sawn slab."""
    (x0, _, z0), (x1, top, z1) = p['min'], p['max']
    return [box((x1 - x0 - .03, top + .10, z1 - z0 - .02), ((x0 + x1) / 2, (top - .145) / 2, (z0 + z1) / 2 + .005), 'stone', bevel=.006, grain='y'), box((x1 - x0, .045, z1 - z0), ((x0 + x1) / 2, top - .0225, (z0 + z1) / 2), 'slate', bevel=.008)]


# ---------------------------------------------------------------- the porch

def floor():
    """Boards on a base of split stone, out to the steps."""
    n = round((X1 - X0) / 0.14); w = (X1 - X0) / n; deep = WALL - 0.047 - Z0; mid = (X0 + X1) / 2
    p = [box((w - .005, .028, deep + .01), (X0 + w * (i + .5), F - .014, WALL - .047 - deep / 2 - .005), 'teak', bevel=.003, grain='z') for i in range(n)]
    p += [box((X1 - X0 - .05, .60, WALL - Z0 - .03), (mid, F - .032 - .30, (WALL + Z0) / 2), 'stone', bevel=.004, grain='y'), box((X1 - X0 + .01, .055, .022), (mid, F - .032, Z0 - .012), 'teak', bevel=.003)]
    # Before the house's stone foot, which would show above the boards.
    p += [box((b - a, .125, .022), ((a + b) / 2, F + .0625, WALL - .062), M, bevel=.004, grain='x') for a, b in ((X0 + .19, DOOR - .63), (DOOR + .63, X1 - .02))]
    p += [box((.022, .055, WALL - .05 - Z0), (x, F - .032, (WALL - .05 + Z0) / 2), 'teak', bevel=.003, grain='z') for x in (X0 - .006, X1 + .006)]
    for q in GROUNDS['platforms']:
        if q['id'].startswith('porch-step'): p += step(q)
    return p


def timbers():
    yb = roof(PZ) - .265; p = []; s = P['posts']['size']
    for i, x in enumerate(PX):
        p += [beam((x, F + .03, PZ), (x, yb - .10, PZ), s, s), box((s + .025, .05, s + .025), (x, F + .02, PZ), 'black-metal', bevel=.004), beam((x, F, WALL - .09), (x, roof(WALL - .09) - .17, WALL - .09), .11, .10), beam((x, yb + .02, PZ + .05), (x, roof(WALL) - .27, WALL - .05), .09, .16)]
        p += [beam((x, yb - .62, PZ), (x + d * .50, yb - .10, PZ), .06, .08) for d in (-1, 1) if (i, d) not in ((0, -1), (len(PX) - 1, 1))]
    p.append(beam((RX0 + .10, yb, PZ), (RX1 - .10, yb, PZ), .13, .22))
    # Boards over the seat, glass over the door: this side is in shade all day, and a roof as deep as this would leave the door in the dark.
    at = [RX0 + .09 + (SPLIT - RX0 - .09) * i / 5 for i in range(5)] + [SPLIT + (RX1 - .09 - SPLIT) * i / 4 for i in range(5)]
    p += [beam((x, roof(WALL - .03) - .090, WALL - .03), (x, roof(RZ0 + .03) - .090, RZ0 + .03), .055, .13) for x in at]
    # What the bench hangs on.
    x, z = P['swing']['at']; p.append(beam((at[1] - .06, roof(z) - .20, z), (at[4] + .06, roof(z) - .20, z), .09, .09))
    return p


def cover():
    """Standing-seam metal over boards, bars between the panes, a dark edge round it all."""
    up = lambda x, z, dy=0.0: (x, roof(z) + dy, z); m = 'black-metal'; t = .022; k = round((SPLIT - RX0) / .42)
    p = [plate(up(RX0, WALL), up(SPLIT, WALL), up(SPLIT, RZ0), up(RX0, RZ0), .025, 'ceiling'), plate(up(RX0, WALL, t), up(SPLIT, WALL, t), up(SPLIT, RZ0, t), up(RX0, RZ0, t), t, m)]
    p += [beam(up(RX0 + (SPLIT - RX0) * i / k, WALL, .034), up(RX0 + (SPLIT - RX0) * i / k, RZ0, .034), .016, .030, m) for i in range(k + 1)]
    p += [beam(up(SPLIT + (RX1 - .09 - SPLIT) * i / 4, WALL, .002), up(SPLIT + (RX1 - .09 - SPLIT) * i / 4, RZ0, .002), .045, .014, m) for i in range(1, 5)]
    return p + [beam(up(RX0, RZ0 - .015, -.03), up(RX1, RZ0 - .015, -.03), .03, .13, m)] + [beam(up(x, WALL, -.03), up(x, RZ0 - .02, -.03), .03, .13, m) for x in (RX0 - .012, RX1 + .012)]


def glazing():
    """The page has rain run down it."""
    up = lambda x, z: (x, roof(z) - .012, z); return [join('porch-glass', [pane([up(SPLIT, WALL), up(RX1, WALL), up(RX1, RZ0), up(SPLIT, RZ0)])])]


def surround(w=1.0, h=2.15, t=0.09, deep=0.09):
    """A heavy timber frame round the front door."""
    z = WALL - .02 - deep / 2
    return [box((t, h + t, deep), (DOOR + s * (w / 2 + t / 2 + .03), F + (h + t) / 2, z), M, bevel=.005, grain='y') for s in (-1, 1)] + [box((w + 2 * t + .22, t + .02, deep + .04), (DOOR, F + h + t / 2 + .02, z - .01), M, bevel=.005, grain='x')]


def firewood():
    """Split wood in a rack, half a wall against the wind; its ends show to both sides. Behind them there is no more than a dark core."""
    (x0, z0, x1, z1), tall = P['firewood']['rect'], P['firewood']['tall']; r = random.Random(5); d = .118; long = x1 - x0; p = []; y = F + .09; row = 0
    while y + d / 2 < F + tall:
        off = d / 2 if row % 2 else 0
        for i in range(int((z1 - z0 - off) / d)):
            rr = d / 2 * r.uniform(.80, 1.03); z = z0 + d / 2 + off + i * d; half = long / 2 * r.uniform(.93, 1.0); turn = r.uniform(0, 360)
            for s in (-1, 1):
                x = (x0 + x1) / 2 + s * half; ring = [(rr * (1 + .06 * math.sin(3 * a + turn)) * math.cos(a), rr * (1 + .06 * math.sin(2 * a + turn)) * math.sin(a)) for a in (6.2832 * k / 10 for k in range(10))]; bm = bmesh.new(); layer = bm.loops.layers.uv.new('UVMap')
                back, front = ([bm.verts.new((u, y + a, z + b)) for a, b in ring] for u in (x - s * .06, x)); rim = 6.2832 * rr
                for k in range(10):
                    f = bm.faces.new((back[k], back[k - 1], front[k - 1], front[k])); f.smooth = True
                    for lp, uv in zip(f.loops, ((k, 0), (k - 1, 0), (k - 1, .06), (k, .06))): lp[layer].uv = (uv[0] * rim / 10 + row * .13, uv[1] + i * .07)
                outward(bm); p.append(finish(bm, 'log', 'log-bark', uv=True)); bm = bmesh.new(); layer = bm.loops.layers.uv.new('UVMap'); f = bm.faces.new([bm.verts.new((x, y + a * .99, z + b * .99)) for a, b in ring]); f.normal_update()
                if f.normal.x * s < 0: f.normal_flip()
                for lp in f.loops: lp[layer].uv = (lp.vert.co.y - y + row * .31, lp.vert.co.z - z + i * .17)
                p.append(finish(bm, 'log-end', 'log-end', uv=True, smooth=False))
        y += d * .885; row += 1
    p.append(box((long - .13, y - d * .9 - F - .06, z1 - z0 - .04), ((x0 + x1) / 2, F + .06 + (y - d * .9 - F - .06) / 2, (z0 + z1) / 2), 'soot', bevel=0))
    p += [box((long, tall + .06, .05), ((x0 + x1) / 2, F + (tall + .06) / 2, z), 'beam', bevel=.004, grain='y') for z in (z0 - .03, z1 + .03)]
    return p + [box((long - .06, .05, z1 - z0 + .1), ((x0 + x1) / 2, F + .025, (z0 + z1) / 2), 'beam', bevel=.004)]


def swing():
    """A bench on ropes, facing north, with cushions; as if it stood in its place."""
    (x, z), w, d = P['swing']['at'], P['swing']['width'], P['swing']['depth']; top = roof(z) - .10; s = F + P['swing']['seat'] - .08
    p = [box((w, .024, .082), (x, s, z - d / 2 + .05 + i * .092), 'teak', bevel=.005, grain='x') for i in range(6)]
    for a in (-1, 1):
        p += [box((.05, .055, d + .06), (x + a * (w / 2 - .12), s - .04, z), 'teak', bevel=.005, grain='z'), beam((x + a * (w / 2 - .12), s - .03, z + d / 2 - .02), (x + a * (w / 2 - .12), s + .50, z + d / 2 + .12), .045, .05, 'teak'),
              box((.06, .026, d - .02), (x + a * (w / 2 - .03), s + .24, z + .02), 'teak', bevel=.006, grain='z'), box((.04, .22, .04), (x + a * (w / 2 - .03), s + .12, z - d / 2 + .08), 'teak', bevel=.004, grain='y')]
        # Two ropes on either side meet at the beam, with a turn round it.
        for b, dz in ((-1, -.05), (1, .06)): p.append(tube([(x + a * (w / 2 - .03), s - .05, z + b * (d / 2 - .06)), (x + a * (w / 2 - .03), s + .25, z + b * (d / 2 - .06)), (x + a * (w / 2 - .06), top - .04, z + dz)], .0105, 'linen-sand', segs=8))
        for k in (-1, 1): p.append(tube([(x + a * (w / 2 - .06) + k * .012, roof(z) - .20 + .056 * math.cos(t), z + .056 * math.sin(t)) for t in np.linspace(0, 6.2832, 13)], .0105, 'linen-sand', segs=6, caps=False))
    p += [box((w, .070, .020), (x, s + t, z + d / 2 + .02 + .27 * t - .03), 'teak', bevel=.005, grain='x', rot=(15, 0, 0)) for t in (.12 + .09 * i for i in range(5))]
    p += soft_box(w - .18, .085, d - .06, (x, s + .062, z - .005), 'linen-sand', r=.032, seed=51, step=.055)
    p += pillow(.44, .15, (x - .52, s + .31, z + .14), 'linen-green', rot=(17, 8, 4), chop=.3, seed=52, n=16) + pillow(.40, .14, (x - .18, s + .29, z + .13), 'linen-white', rot=(19, -9, -5), chop=.2, seed=53, n=16) + pillow(.44, .15, (x + .52, s + .31, z + .14), 'linen-rust', rot=(17, -8, -3), chop=.35, seed=54, n=16)
    return join('porch-swing', [move(o, (-x, -top, -z)) for o in flat(p)], (x, top, z))


def things():
    x, z = P['table']['at']; w, h = P['table']['size']; p = at_place(tea_table(w, h, w), (x, F, z))
    for x, z, r, h in P['pots']: p += clay(r, h, (x, ground(x, z) - .01, z))
    return p


# ---------------------------------------------------------------- the gate

def gate():
    """In its own axes, z toward the house, on the ground of its middle."""
    w = HALF; R = GATE['roof']; post = GATE['post']; p = []; half, deep = R['long'] / 2, R['wide'] / 2
    for a in (-1, 1):
        p += [beam((a * w, -.2, 0), (a * w, 2.36, 0), post, post), beam((a * w, 1.86, 0), (a * (w - .42), 2.30, 0), .06, .08), box((.30, .42, .30), (a * w, .10, 0), 'stone', bevel=.02, grain='y'), beam((a * w, 2.42, -deep + .08), (a * w, 2.42, deep - .08), .10, .12)]
    p += [beam((-w - .42, 2.36, 0), (w + .42, 2.36, 0), .13, .17), beam((-w - .5, 2.88, 0), (w + .5, 2.88, 0), .08, .12)] + [beam((a * w, 2.44, 0), (a * w, 2.86, 0), .09, .09) for a in (-1, 0, 1)]
    r = random.Random(2)
    for f in (-1, 1):
        low, top = Vector((0, R['eave'], f * deep)), Vector((0, R['ridge'], 0)); n = Vector((1, 0, 0)).cross(low - top).normalized(); n = n if n.y > 0 else -n
        p.append(plate((-half, top.y, 0), (half, top.y, 0), (half, low.y, low.z), (-half, low.y, low.z), .022, 'ceiling')); rows = []
        # Split shingles, six rows of them. Each is thinner than a dot of the baked light: the slope is lit as a whole.
        for row in range(6):
            a, b = top.lerp(low, 1.02 - row / 6 if row == 0 else 1 - row / 6), top.lerp(low, max(0, 1 - row / 6 - .24)); x = -half - .02 - r.random() * .05
            while x < half:
                d = min(r.uniform(.09, .15), half + .02 - x)
                if d > .03:
                    e = a + n * .030 + (a - b).normalized() * r.uniform(-.012, .012); u = b + n * .010; l, m = x + .003, x + d - .003
                    rows.append(plate((l, e.y, e.z), (l, u.y, u.z), (m, u.y, u.z), (m, e.y, e.z), .012, 'shingle'))
                x += d
        c = low + n * .045; p += one_light(rows, (half * f, c.y, c.z), (-2 * half * f, 0, 0), top - low)
    p.append(box((2 * half, .035, .15), (0, R['ridge'] + .04, 0), 'shingle', bevel=.004, grain='x'))
    # A letterbox, and the house's name under the lamp, on the side one comes from.
    g = 'enamel-green'; x = -w - .02
    p += [box((.30, .36, .15), (x, 1.22, -.165), g, bevel=.012), box((.33, .022, .19), (x, 1.41, -.17), g, bevel=.008), box((.20, .030, .008), (x, 1.32, -.244), 'brass', bevel=.003), box((.05, .05, .006), (x, 1.16, -.243), 'brass', bevel=.002)]
    sign = name_board()
    for o in sign: o.data.transform(Matrix.Translation(V(w, -.36, -.085)) @ Matrix.Translation(-V(-1.87, 0, WALL - .02)))
    return join('gate-frame', p + sign, (GX, GY, GZ), TURN)


def leaves():
    """Each from its hinge, the first along +x and the second along -x; they are lit standing open, as the page has them at first."""
    out = []; L = GATE['leaf']; wide, tall = L['wide'], L['tall']
    for i, a in enumerate((1, -1)):
        p = [box((.055, tall - .04, .042), (a * u, tall / 2 + .04, 0), M, bevel=.004, grain='y') for u in (.03, wide - .035)] + [box((wide - .06, .07, .04), (a * wide / 2, y, 0), M, bevel=.004, grain='x') for y in (.16, tall - .10)]
        p += [box((.048, tall - .30, .02), (a * (.10 + k * (wide - .20) / 6), tall / 2 + .03, 0), M, bevel=.003, grain='y') for k in range(7)] + [beam((a * .05, .18, .02), (a * (wide - .06), tall - .13, .02), .045, .02)]
        p += [box((.10, .022, .006), (a * .07, y, -.023), 'oak-shade', bevel=.001) for y in (.16, tall - .10)]
        x, z = at_gate(-a * wide, .02); out.append(join(f'gate-{i}', p, (x, GY, z), TURN - a * math.radians(L['open'][i])))
    return out


def build():
    line = lambda k: [at_gate(x, z) for x, z in P['walls'][k]]; W = P['walls']
    parts = {f.__name__: flat(f()) for f in (floor, timbers, cover, surround, firewood, things)}
    print({k: sum(len(q.vertices) - 2 for o in v for q in o.data.polygons) for k, v in parts.items()}, flush=True)
    porch = join('porch', flat(list(parts.values())))
    ways = join('way', flat([flags(P['way']['wide']), rubble(line('east'), W['tall'], W['thick'], 5), rubble(line('west'), W['tall'], W['thick'], 6)]))
    obs = [porch, ways, gate(), swing(), *leaves()]
    for o in obs: print(o.name, sum(len(q.vertices) - 2 for q in o.data.polygons), 'triangles', flush=True)
    return {'outside': obs, 'glass': glazing()}
