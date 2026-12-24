"""Everything that stands in the ground-floor hall, and the small things other rooms borrow. Item-local: x right, y up from the floor, front toward -z.
Each item stays inside the size given in layout/house.json (its collision box)."""
from lib import *

ITEMS = {f['id']: f for f in HOUSE['furniture']}
F1 = HOUSE['levels']['f1']


def legs(w, d, h, mat, r=0.016, splay=0.03, inset=0.06, top=0):
    out = []
    for sx in (-1, 1):
        for sz in (-1, 1):
            x, z = sx * (w / 2 - inset), sz * (d / 2 - inset)
            out.append(tube([(x + sx * splay, 0, z + sz * splay), (x, h + top, z)], [r * 0.7, r], mat, segs=12))
    return out


# ------------------------------------------------------------- living room

def sofa(w, h, d):
    p, arm, low = [], 0.19, 0.0
    iw = w - 2 * arm
    p.append(box((w - 0.06, 0.09, d - 0.1), (0, 0.155, 0.02), 'sofa', bevel=0.02, seg=3))
    p += legs(w - 0.1, d - 0.12, 0.12, 'walnut', r=0.02, splay=0.01)
    knit = 0.6        # a coarser cloth than the curtains: its threads show from across the room
    for s in (-1, 1): p += soft_box(arm, 0.43, d - 0.05, (s * (w / 2 - arm / 2 - 0.006), 0.355, 0.0), 'sofa', r=0.05, puff=(0.012, 0.012, 0.008), seed=s + 5, weave=knit)
    p += soft_box(iw + 0.02, 0.56, 0.17, (0, 0.45, d / 2 - 0.105), 'sofa', r=0.055, puff=(0, 0.008, 0.012), seed=2, weave=knit)
    for i in range(3):
        cw = iw / 3; x = -iw / 2 + cw * (i + 0.5)
        p += soft_box(cw - 0.006, 0.165, d - 0.25, (x, 0.285, -0.108), 'sofa', r=0.04, puff=(0.002, 0.026, 0.016), sag=(0.012, 0.02, 0.008)[i], seed=i + 11, rot=(0, rng.uniform(-0.5, 0.5), 0), weave=knit, wrinkle=0.0045)
        p += soft_box(cw - 0.016, 0.42, 0.155, (x, 0.585 + rng.uniform(-0.006, 0.006), d / 2 - 0.272), 'sofa', r=0.055, puff=(0.004, 0.016, 0.042), seed=i + 21, rot=(9 + rng.uniform(-2, 2), rng.uniform(-1.5, 1.5), rng.uniform(-1.2, 1.2)), weave=knit, wrinkle=0.006)
    # Scatter cushions, and a throw over the right arm.
    for x, y, z, s, mat, r, seed, chop in ((-0.80, 0.585, 0.0, 0.46, 'linen-green', (20, 14, 5), 31, 0.35), (-0.48, 0.55, -0.075, 0.40, 'linen-rust', (24, -10, -7), 32, 0.15), (0.52, 0.585, 0.02, 0.46, 'linen-white', (19, 8, -4), 33, 0.45)):
        p += pillow(s, 0.17, (x, y, z), mat, rot=r, chop=chop, seed=seed)
    a, t = w / 2 - arm / 2 - 0.006, arm / 2 + 0.014
    p += throw_over([(a - t - 0.10, 0.405), (a - t - 0.03, 0.41), (a - t, 0.47), (a - t + 0.012, 0.555), (a - t + 0.05, 0.588), (a, 0.594), (a + t - 0.05, 0.588), (a + t - 0.012, 0.555), (a + t, 0.47), (a + t + 0.004, 0.36), (a + t + 0.006, 0.25)], 0.46, (0, 0, -0.14), 'wool-throw', seed=3)
    return p


def armchair(w, h, d):
    """Leather sling-back chair with a walnut frame."""
    p = []
    for s in (-1, 1):
        x = s * (w / 2 - 0.035)
        p.append(tube([(x, 0, -d / 2 + 0.05), (x, 0.3, -d / 2 + 0.075), (x, 0.555, -d / 2 + 0.09)], [0.014, 0.019, 0.017], 'walnut', segs=14))
        p.append(tube([(x, 0, d / 2 - 0.05), (x, 0.3, d / 2 - 0.13), (x, 0.545, d / 2 - 0.15)], [0.014, 0.019, 0.017], 'walnut', segs=14))
        p.append(slab((0.07, 0.024, d - 0.12), (x, 0.565, -0.01), 'walnut', radius=0.03, bevel=0.007, grain='z'))
        p.append(tube([(x, 0.285, -d / 2 + 0.07), (x, 0.235, d / 2 - 0.1)], 0.014, 'walnut'))
    for z, y in ((-d / 2 + 0.075, 0.285), (d / 2 - 0.12, 0.235)): p.append(tube([(-w / 2 + 0.035, y, z), (w / 2 - 0.035, y, z)], 0.014, 'walnut'))
    p.append(cushion(w - 0.13, 0.13, d - 0.2, (0, 0.355, -0.06), 'leather', puff=2.0, slack=0.035, step=0.028, rot=(4, 0, 0), seed=41))
    p.append(cushion(w - 0.14, 0.44, 0.12, (0, 0.575, d / 2 - 0.165), 'leather', puff=2.2, slack=0.045, step=0.028, rot=(17, 0, 0), seed=42))
    p.append(cushion(0.40, 0.27, 0.10, (0.03, 0.50, d / 2 - 0.265), 'wool-grey', puff=4.5, slack=0.05, step=0.022, crown=0.5, rot=(22, 4, 3), seed=43))
    return p


def mug(at, mat='ceramic', r=0.04, h=0.088, turn=0, drink=True):
    p = [pot(r, h, at, mat, wall=0.0035, foot=0.88, lip=0.45)]
    a = math.radians(turn)
    pts = []
    for i in range(9):
        t = math.pi * i / 8
        q = r - 0.002 + 0.026 * math.sin(t)
        pts.append((at[0] + math.cos(a) * q, at[1] + h * 0.52 + 0.028 * math.cos(t), at[2] + math.sin(a) * q))
    p.append(tube(pts, 0.0042, mat, segs=8))
    if drink: p.append(lathe([(r - 0.004, 0), (0, 0)], (at[0], at[1] + h * 0.8, at[2]), 'soil', segs=24))
    return p


BOOK = [(.30, .08, .06), (.09, .14, .20), (.55, .50, .40), (.12, .17, .11), (.42, .25, .08), (.05, .05, .06), (.36, .33, .29), (.20, .10, .07), (.62, .57, .48), (.13, .23, .26), (.48, .16, .07), (.26, .28, .18)]


def book(at, w, h, t, rgb, rot=(0, 0, 0), edge=0.0008):
    """Lying flat: w across, h long (z), t thick; the cover overhangs the pages; spine at -x."""
    m = Matrix.Translation(V(*at)) @ Matrix.Rotation(math.radians(rot[1]), 4, 'Z') @ Matrix.Rotation(math.radians(rot[0]), 4, 'X') @ Matrix.Rotation(math.radians(-rot[2]), 4, 'Y')
    c = 0.0025
    parts = [color_faces(box((w, c, h), (0, y, 0), 'book', bevel=edge, seg=1), rgb) for y in (c / 2, t - c / 2)]
    parts.append(color_faces(box((c, t, h), (-w / 2 + c / 2, t / 2, 0), 'book', bevel=edge, seg=1), rgb))
    parts.append(box((w - 0.007, t - 2 * c, h - 0.007), (0.0005, t / 2, 0), 'paper', bevel=0))
    for o in parts: o.data.transform(m)
    return parts


def row_of_books(x0, x1, y, z, hmax, lean=True, edge=0.0008):
    """Upright books, spines to the front (-z), a few of them leaning at the end."""
    p, x = [], x0
    while x < x1 - 0.045:
        t, h, w = rng.uniform(0.014, 0.042), rng.uniform(0.72, 0.98) * hmax, rng.uniform(0.13, 0.185)
        rgb = [min(1, v * rng.uniform(0.75, 1.25)) for v in rng.choice(BOOK)]
        # From lying (w across x, h along z, t up) to standing with the spine at -z.
        parts = book((0, 0, 0), w, h, t, rgb, edge=edge)
        stand = Matrix.Rotation(math.radians(-90), 4, 'Z') @ Matrix.Rotation(math.radians(90), 4, 'X')
        for o in parts: o.data.transform(stand)
        co = np.array([v.co for o in parts for v in o.data.vertices])
        a, b = co.min(0), co.max(0)
        turn = Matrix.Identity(4)
        if b[0] - a[0] > 0.06: turn = Matrix.Rotation(math.radians(90), 4, 'Z')
        for o in parts: o.data.transform(turn)
        co = np.array([v.co for o in parts for v in o.data.vertices]); a, b = co.min(0), co.max(0)
        tip = -math.radians(9) if lean and x + t > x1 - 0.09 else 0
        front = z + rng.uniform(0, 0.012)
        for o in parts: o.data.transform(Matrix.Translation(V(x, y, front) + Vector((0, 0, 0))) @ Matrix.Rotation(tip, 4, 'Y') @ Matrix.Translation(Vector((-a[0], -b[1], -a[2]))))
        p += parts
        x += t + 0.0012
    return p


def coffee_table(w, h, d):
    p = [slab((w, 0.032, d), (0, h - 0.016, 0), 'oak', radius=0.09, bevel=0.006)]
    p += legs(w - 0.02, d - 0.02, h - 0.03, 'oak', r=0.022, splay=0.02, inset=0.09)
    p.append(slab((w - 0.24, 0.016, d - 0.2), (0, 0.15, 0), 'oak', radius=0.05))
    y = h
    # Tray with a candle and two mugs, an open book, reading glasses, a stack below.
    p.append(slab((0.40, 0.012, 0.27), (-0.30, y + 0.006, 0.04), 'walnut', radius=0.04, rot=8))
    p.append(lathe([(0.0, 0.0), (0.034, 0), (0.036, 0.003), (0.036, 0.075), (0.034, 0.075), (0.033, 0.01), (0, 0.01)], (-0.40, y + 0.012, 0.09), 'ceramic-dark', segs=28))
    p.append(lathe([(0.032, 0), (0.032, 0.045), (0, 0.047)], (-0.40, y + 0.022, 0.09), 'wax', segs=24))
    p.append(tube([(-0.40, y + 0.066, 0.09), (-0.399, y + 0.078, 0.091)], 0.001, 'soot', segs=6))
    p += mug((-0.24, y + 0.012, 0.0), turn=35) + mug((0.44, y, -0.17), 'ceramic-dark', turn=150)
    p += open_book((0.14, y, -0.03), 24)
    p += glasses((0.33, y, 0.15), -30)
    for i, (bw, bh, t) in enumerate(((0.24, 0.31, 0.03), (0.21, 0.28, 0.022), (0.17, 0.24, 0.026))): p += book((0.2 + i * 0.006, 0.158 + (0, 0.03, 0.052)[i], 0.02), bw, bh, t, BOOK[(i * 5 + 2) % 12], rot=(0, 90 + (4, -7, 11)[i], 0))
    return p


def open_book(at, turn):
    """Two swelling page blocks on an open cover."""
    bm = bmesh.new(); layer = bm.loops.layers.uv.new('UVMap')
    n, w, d = 14, 0.155, 0.225
    # Still 6 mm thick at the outer edge: level with the cover, the two would flicker through each other.
    prof = [(w * i / n, 0.0075 - 0.0012 * i / n + 0.0105 * math.sin(math.pi * (0.2 + 0.8 * i / n))) for i in range(n + 1)]
    page = lambda x: np.interp(np.abs(x), [q[0] for q in prof], [q[1] for q in prof])
    for s in (-1, 1):
        top = [[bm.verts.new((s * x, y, z * d / 2)) for x, y in prof] for z in (-1, 1)]
        low = [[bm.verts.new((s * x, 0.0025, z * d / 2)) for x, y in prof] for z in (-1, 1)]
        for i in range(n):
            for q in ((top[0][i], top[0][i + 1], top[1][i + 1], top[1][i]), (low[0][i], low[0][i + 1], top[0][i + 1], top[0][i]), (low[1][i], low[1][i + 1], top[1][i + 1], top[1][i])):
                f = bm.faces.new(q)
                for lp in f.loops: lp[layer].uv = (lp.vert.co.x, lp.vert.co.z)
        f = bm.faces.new((low[0][n], low[1][n], top[1][n], top[0][n]))
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces[:])
    ob = finish(bm, 'pages', 'paper', uv=True)
    cover = color_faces(box((0.325, 0.003, 0.236), (0, 0.0015, 0), 'book', bevel=0.001, seg=1), (.30, .08, .06))
    # Lines of print: thin dark strips just above the paper, straight from point to point and so lifted by what the paper bulges between them.
    lines = []
    for s in (-1, 1):
        for i in range(17):
            z = -d / 2 + 0.024 + i * 0.0108
            long = 1 if (i * 7 + s) % 6 else 0.55
            pts = [(s * (0.02 + (w - 0.042) * k / 6 * long) if s > 0 else -(w - 0.022) + (w - 0.042) * k / 6 * long) for k in range(7)]
            bulge = [max(0, (page(np.linspace(a, b, 24)) - np.linspace(page(a), page(b), 24)).max()) for a, b in zip(pts, pts[1:])]
            ys = [page(v) + 0.0005 + max(bulge[max(0, k - 1):k + 1]) for k, v in enumerate(pts)]
            for a, b, ya, yb in zip(pts, pts[1:], ys, ys[1:]): lines.append((a, ya, b, yb, z))
    bm = bmesh.new()
    for a, ya, b, yb, z in lines:
        q = [bm.verts.new(c) for c in ((a, ya, z - 0.0016), (a, ya, z + 0.0016), (b, yb, z + 0.0016), (b, yb, z - 0.0016))]
        f = bm.faces.new(q); f.normal_update()
        if f.normal.y < 0: f.normal_flip()
    ink = color_faces(finish(bm, 'ink', 'book'), (.33, .31, .28))
    return [move(o, at, turn) for o in (ob, cover, ink)]


def glasses(at, turn):
    p = []
    for s in (-1, 1):
        ring = [(s * 0.034 + 0.023 * math.cos(a), 0.021 + 0.019 * math.sin(a), 0.0) for a in np.linspace(0, 2 * math.pi, 25)]
        p.append(tube(ring, 0.0016, 'black-metal', segs=6, caps=False))
        p.append(tube([(s * 0.058, 0.03, 0), (s * 0.06, 0.03, 0.005), (s * 0.058, 0.026, 0.09), (s * 0.055, 0.004, 0.13)], 0.0014, 'black-metal', segs=6))
    p.append(tube([(-0.012, 0.026, 0), (0, 0.03, 0), (0.012, 0.026, 0)], 0.0015, 'black-metal', segs=6))
    return [move(o, at, turn) for o in p]


def rug(w, h, d, mat='rug', stripe='wool-grey', nx=120, nz=92):
    """A thick pile rug: soft wavy edge, slightly uneven surface."""
    bm = bmesh.new(); layer = bm.loops.layers.uv.new('UVMap')
    g = []
    for j in range(nz + 1):
        row = []
        for i in range(nx + 1):
            u, v = i / nx * 2 - 1, j / nz * 2 - 1
            e = max(abs(u), abs(v))
            x = u * w / 2 + 0.006 * noise.noise(Vector((u * 9, v * 9, 1))); z = v * d / 2 + 0.006 * noise.noise(Vector((u * 9, v * 9, 5)))
            y = 0.003 + (h - 0.001) * min(1, (1 - e) * w / 2 / 0.02) ** 0.5 + 0.0025 * noise.noise(Vector((x * 6, z * 6, 2)))
            row.append(bm.verts.new((x, y if e < 1 else 0.001, z)))
        g.append(row)
    for j in range(nz):
        for i in range(nx):
            f = bm.faces.new((g[j][i], g[j + 1][i], g[j + 1][i + 1], g[j][i + 1]))
            for lp in f.loops: lp[layer].uv = (lp.vert.co.x, lp.vert.co.z)
    base = finish(bm, 'rug', mat, uv=True)
    # A few woven stripes near the short ends.
    return [base] + [box((0.022, 0.004, d - 0.09), (s * (w / 2 - o), h + 0.0025, 0), stripe, bevel=0.0015) for s in (-1, 1) for o in (0.16, 0.205, 0.34)]


def floor_lamp(w, h, d):
    p = [lathe([(0, 0), (0.135, 0), (0.138, 0.004), (0.136, 0.016), (0.03, 0.022), (0.012, 0.03)], (0, 0, 0), 'black-metal', segs=40),
         tube([(0, 0.02, 0), (0, h - 0.12, 0)], 0.0085, 'black-metal'), lathe([(0.018, 0), (0.02, 0.05), (0.012, 0.06)], (0, h - 0.24, 0), 'brass', segs=20)]
    for a in (0, 120, 240): p.append(tube([(0, h - 0.045, 0), (0.15 * math.cos(math.radians(a)), h - 0.03, 0.15 * math.sin(math.radians(a)))], 0.002, 'black-metal', segs=6))
    return p


def lamp_shade(r0, r1, h, y):
    return lathe([(r1, y), (r0, y + h), (r0 - 0.003, y + h), (r1 - 0.003, y)], (0, 0, 0), 'shade', segs=48)


def sprig(base, height, seed, leaves=9, size=0.045, lean=0.25, mat='leaf'):
    """A eucalyptus-like stem with round leaves."""
    r = random.Random(seed)
    a = r.uniform(0, 6.28)
    pts = [(base[0] + math.cos(a) * lean * height * t * t, base[1] + height * t, base[2] + math.sin(a) * lean * height * t * t) for t in np.linspace(0, 1, 9)]
    p = [tube(pts, list(np.linspace(0.0022, 0.0009, 9)), 'wicker', segs=6)]
    bm = bmesh.new()
    for i in range(leaves * 2):
        t = 0.3 + 0.7 * (i // 2 + 1) / leaves
        c = Vector([np.interp(t, np.linspace(0, 1, 9), [q[k] for q in pts]) for k in range(3)])
        b = a + 1.57 + math.pi * (i % 2) + r.uniform(-0.5, 0.5)
        out = Vector((math.cos(b), r.uniform(0.1, 0.7), math.sin(b))).normalized()
        side = out.cross(Vector((0, 1, 0))).normalized(); up = side.cross(out)
        s = size * (1.15 - 0.55 * t) * r.uniform(0.8, 1.15)
        rim = []
        for k in range(10):
            q = 6.28318 * k / 10
            rim.append(bm.verts.new(c + out * s * (0.62 + 0.55 * math.cos(q)) + side * s * 0.5 * math.sin(q) + up * s * 0.12 * math.cos(2 * q)))
        m = bm.verts.new(c + out * s * 0.62 - up * s * 0.05)
        for k in range(10): bm.faces.new((m, rim[k], rim[(k + 1) % 10]))
    p.append(finish(bm, 'leaves', mat))
    return p


def vase_with_sprigs(at, r=0.055, h=0.2, n=6, seed=1, height=0.42):
    p = [lathe([(0, 0), (r * 0.62, 0), (r * 0.7, 0.004), (r, h * 0.35), (r * 0.92, h * 0.6), (r * 0.42, h * 0.86), (r * 0.40, h * 0.94), (r * 0.52, h), (r * 0.48, h), (r * 0.36, h * 0.94), (r * 0.36, h * 0.8)], at, 'ceramic', segs=36)]
    for i in range(n): p += sprig((at[0], at[1] + h * 0.5, at[2]), height * (0.75 + 0.3 * ((i * 7) % 5) / 5), seed * 31 + i, lean=0.42)
    return p


def pot_plant(at, r=0.11, h=0.2, seed=5, n=22, reach=0.42):
    """Arching strap leaves in a ceramic pot."""
    p = [pot(r, h, at, 'ceramic', wall=0.008, foot=0.72, lip=0.9), lathe([(r - 0.012, 0), (0, 0.008)], (at[0], at[1] + h - 0.025, at[2]), 'soil', segs=24)]
    q = random.Random(seed)
    bm = bmesh.new()
    for i in range(n):
        a = i * 2.4 + q.uniform(-0.3, 0.3)
        l, w = reach * q.uniform(0.65, 1.1), q.uniform(0.022, 0.034)
        up = q.uniform(0.8, 1.5)
        prev = None
        for k in range(9):
            t = k / 8
            rad = 0.02 + l * (t * 0.85) * (0.6 + 0.4 * t)
            y = at[1] + h - 0.03 + l * (up * t - 1.05 * t * t)
            c = Vector((at[0] + math.cos(a) * rad, y, at[2] + math.sin(a) * rad))
            s = Vector((-math.sin(a), 0, math.cos(a))) * w * math.sin(math.pi * min(1, 0.12 + t * 0.88)) ** 0.7
            row = [bm.verts.new(c - s + Vector((0, 0.006, 0))), bm.verts.new(c), bm.verts.new(c + s + Vector((0, 0.006, 0)))]
            if prev:
                bm.faces.new((prev[0], prev[1], row[1], row[0])); bm.faces.new((prev[1], prev[2], row[2], row[1]))
            prev = row
    return p + [finish(bm, 'plant', 'leaf')]


def basket(at, w, h, d):
    """Woven basket: stacked wavy rounds."""
    p = [slab((w - 0.03, 0.01, d - 0.03), (at[0], at[1] + 0.006, at[2]), 'wicker', radius=0.03)]
    rows = round(h / 0.016)
    for j in range(rows):
        k = 0.94 + 0.06 * j / rows
        pts = []
        for i in range(73):
            a = 6.28318 * i / 72
            c, s = math.cos(a), math.sin(a)
            e = 0.35
            pts.append((at[0] + math.copysign(abs(c) ** e, c) * (w / 2 - 0.012) * k + 0.0028 * math.sin(i * math.pi / 2 + j * math.pi) * c, at[1] + 0.012 + j * 0.016, at[2] + math.copysign(abs(s) ** e, s) * (d / 2 - 0.012) * k + 0.0028 * math.sin(i * math.pi / 2 + j * math.pi) * s))
        p.append(tube(pts, 0.0085, 'wicker', segs=6, caps=False))
    return p


def radio():
    """A small walnut set: cloth in front of the loudspeaker, a dial, two knobs. Front toward -z."""
    w, h, d = 0.27, 0.15, 0.10; f = -d / 2
    p = [slab((w, d, h), (0, 0, 0), 'walnut', radius=0.022, bevel=0.005)]
    m = Matrix.Translation(V(0, h / 2 + 0.006, 0)) @ Matrix.Rotation(math.radians(90), 4, 'X'); p[0].data.transform(m)
    p.append(box((0.142, 0.112, 0.004), (0.052, h / 2 + 0.006, f - 0.001), 'linen-sand', bevel=0.0015))
    for k in range(7): p.append(box((0.142, 0.0035, 0.005), (0.052, 0.034 + k * 0.0157, f - 0.0035), 'walnut', bevel=0.001))
    p.append(box((0.082, 0.034, 0.003), (-0.077, 0.112, f - 0.001), 'paper', bevel=0.001))
    for k in range(9): p.append(box((0.0012, 0.009 if k % 2 else 0.014, 0.001), (-0.109 + k * 0.008, 0.115, f - 0.0032), 'soot', bevel=0))
    p.append(box((0.0014, 0.028, 0.0012), (-0.066, 0.112, f - 0.0034), 'brass', bevel=0))
    for x, r in ((-0.100, 0.015), (-0.054, 0.015)): p.append(lathe([(0, 0), (r, 0), (r, 0.012), (r - 0.002, 0.015), (0, 0.015)], (x, 0.058, f), 'brass', segs=28, rot=(-90, 0, 0)))
    p.append(tube([(-0.09, h + 0.008, 0.02), (-0.09, h + 0.034, 0.02), (0.09, h + 0.034, 0.02), (0.09, h + 0.008, 0.02)], 0.005, 'leather', segs=8, smooth_path=5))
    for x in (-0.1, 0.1):
        for z in (-0.03, 0.03): p.append(lathe([(0, 0), (0.008, 0), (0.008, 0.008), (0, 0.008)], (x, 0, z), 'soot', segs=12))
    return p


def low_shelf(w, h, d):
    """Oak shelf, two rows of four, open to the front (-z), filled unevenly."""
    t, p = 0.024, []
    p += [box((w, t, d), (0, h - t / 2, 0), 'oak'), box((w - 2 * t, t, d - 0.01), (0, 0.07, 0.003), 'oak'), box((w - 2 * t, t * 0.8, d - 0.02), (0, (h + 0.07) / 2, 0.006), 'oak')]
    cell = (w - t) / 4
    for i in range(5): p.append(box((t, h - t - (0.0 if i in (0, 4) else 0.08), d - (0 if i in (0, 4) else 0.02)), (-w / 2 + t / 2 + i * cell, (h - t) / 2 + (0 if i in (0, 4) else 0.04), 0.0 if i in (0, 4) else 0.006), 'oak', grain='y'))
    p.append(box((w - 2 * t, h - 0.08, 0.008), (0, h / 2 + 0.03, d / 2 - 0.008), 'oak', grain='x'))
    p.append(box((w - 0.1, 0.058, 0.02), (0, 0.029, -d / 2 + 0.05), 'oak'))
    y0, y1 = 0.082, (h + 0.07) / 2 + t * 0.4
    cx = lambda i: -w / 2 + t + i * cell
    z = -d / 2 + 0.055
    room = cell - t
    p += row_of_books(cx(0), cx(0) + room * 0.82, y1, z, 0.33)
    p += row_of_books(cx(1), cx(1) + room * 0.5, y1, z, 0.31)
    for k in range(4): p += book((cx(1) + room * 0.76, y1 + k * 0.027, 0.0), 0.17 - k * 0.008, 0.24 - k * 0.012, 0.027, BOOK[(k * 5 + 3) % 12], rot=(0, 90 + (3, -5, 8, -2)[k], 0))
    p += pot_plant((cx(1) + room * 0.76, y1 + 0.108, 0.0), 0.045, 0.075, seed=8, n=14, reach=0.13)
    p += basket((cx(2) + room / 2, y1, 0.0), room - 0.06, 0.24, d - 0.07)
    p += row_of_books(cx(3), cx(3) + room * 0.7, y1, z, 0.33)
    p += basket((cx(0) + room / 2, y0, 0.0), room - 0.06, 0.25, d - 0.07)
    p += row_of_books(cx(1), cx(1) + room * 0.9, y0, z, 0.32)
    p += row_of_books(cx(2), cx(2) + room * 0.62, y0, z, 0.32)
    p.append(pot(0.075, 0.13, (cx(2) + room * 0.84, y0, 0.0), 'ceramic-dark', wall=0.006, foot=0.55))
    p += row_of_books(cx(3), cx(3) + room * 0.45, y0, z, 0.30)
    p += [lathe([(0, 0), (0.07, 0), (0.10, 0.07), (0.095, 0.15), (0.045, 0.23), (0.05, 0.25), (0.045, 0.25), (0.04, 0.23)], (cx(3) + room * 0.73, y0, 0.0), 'ceramic', segs=36)]
    # On top: a leaning picture, a plant, a vase, a small wireless.
    p += picture((-0.92, h, 0.10), 0.62, 0.46)
    plant = pot_plant((1.18, h, -0.02), 0.105, 0.18, seed=4, n=26, reach=0.34)
    for o in plant:  # leaves press against the wall instead of growing into it
        for v in o.data.vertices: v.co.y = max(v.co.y, 0.006 - d / 2)
    p += plant
    p += vase_with_sprigs((-0.30, h, 0.02), seed=2)
    p += [move(o, (0.34, h, 0.02)) for o in radio()]
    p += book((0.72, h, 0.0), 0.2, 0.27, 0.03, BOOK[9], rot=(0, 82, 0)) + book((0.725, h + 0.03, 0.0), 0.16, 0.23, 0.02, BOOK[2], rot=(0, 97, 0))
    return p


BLUE_HILLS = [(.62, .66, .66), (.42, .52, .54), (.26, .37, .36), (.15, .25, .20), (.09, .15, .10)]


def picture(at, w, h, bands=BLUE_HILLS, lean=9, turn=0, seed=0):
    """Framed landscape print, front toward -z, leaning on the wall or hung (lean=0): painted hills in vertex colour."""
    parts = []
    for s in (-1, 1):
        parts.append(box((0.022, h, 0.02), (s * (w / 2 - 0.011), h / 2, 0), 'oak', bevel=0.002)); parts.append(box((w, 0.022, 0.02), (0, h / 2 + s * (h / 2 - 0.011), 0), 'oak', bevel=0.002))
    parts.append(box((w - 0.03, h - 0.03, 0.003), (0, h / 2, 0.004), 'paper', bevel=0))
    iw, ih = w - 0.17, h - 0.17
    for b, c in enumerate(bands):
        bm = bmesh.new()
        n = 40
        top = [ih * (1 if b == 0 else 0.78 - 0.17 * b + 0.07 * math.sin(i * 0.17 * (b + 1) + b * 2 + seed) + 0.03 * math.sin(i * 0.5 + b + seed)) for i in range(n + 1)]
        vs = [(bm.verts.new((-iw / 2 + iw * i / n, 0.085, 0.0022 - b * 0.0003)), bm.verts.new((-iw / 2 + iw * i / n, 0.085 + top[i], 0.0022 - b * 0.0003))) for i in range(n + 1)]
        for q, r_ in zip(vs, vs[1:]):
            f = bm.faces.new((q[0], q[1], r_[1], r_[0])); f.normal_update()
            if f.normal.z > 0: f.normal_flip()
        parts.append(color_faces(finish(bm, 'print', 'book'), c))
    m = Matrix.Translation(V(*at)) @ Matrix.Rotation(math.radians(turn), 4, 'Z') @ Matrix.Rotation(math.radians(-lean), 4, 'X')
    for o in parts: o.data.transform(m)
    return parts


def shoe_cabinet(w, h, d):
    p = [box((w, 0.024, d), (0, h - 0.012, 0), 'walnut'), box((w - 0.02, h - 0.1, d - 0.03), (0, h / 2 + 0.028, 0.012), 'walnut', grain='y')]
    p += legs(w, d, 0.09, 'black-metal', r=0.01, splay=0)
    reeds = [box((0.0155, h - 0.15, 0.012), (s * (w / 4) + (i - 8) * 0.0215, h / 2 + 0.03, -d / 2 + 0.018), 'walnut', bevel=0.003, grain='y') for s in (-1, 1) for i in range(17)]
    p += one_light(reeds + [box((w - 0.024, h - 0.13, 0.004), (0, h / 2 + 0.03, -d / 2 + 0.0255), 'walnut-shade', bevel=0, grain='y')], (w / 2 - 0.011, 0.104, -d / 2 + 0.011), (0.022 - w, 0, 0), (0, h - 0.148, 0))
    for s in (-1, 1):
        p.append(tube([(s * 0.014, h * 0.5, -d / 2 + 0.006), (s * 0.014, h * 0.62, -d / 2 + 0.006)], 0.004, 'brass', segs=8))
    p.append(pot(0.085, 0.045, (-0.2, h, 0), 'ceramic-dark', wall=0.005, foot=0.5))
    for i in range(3): p.append(tube([(-0.2 + 0.02 * i, h + 0.014, 0.01 * i), (-0.17 + 0.012 * i, h + 0.02, 0.03 - 0.02 * i)], 0.004, 'brass', segs=8))
    p += vase_with_sprigs((0.24, h, 0.03), r=0.05, h=0.17, n=5, seed=6, height=0.36)
    return p


def sideboard(w, h, d):
    """Low oak cabinet under the east window: two reeded fronts, open middle."""
    t, m = 0.024, w * 0.3
    p = [box((w, t, d), (0, h - t / 2, 0), 'oak'), box((w - 0.02, t, d - 0.01), (0, 0.14, 0), 'oak'), box((w - 0.02, h - 0.16, 0.01), (0, h / 2 + 0.06, d / 2 - 0.01), 'oak', grain='x')]
    for x in (-w / 2 + t / 2, -w / 2 + m, w / 2 - m, w / 2 - t / 2): p.append(box((t, h - 0.14, d - 0.005), (x, (h - t + 0.14) / 2, 0), 'oak', grain='y'))
    p.append(box((w - 2 * m, 0.02, d - 0.03), (0, 0.46, 0.005), 'oak')); p += legs(w, d, 0.14, 'oak', r=0.018, splay=0.01)
    for s in (-1, 1):
        x = s * (w / 2 - m / 2 - t / 4)
        n = round((m - 0.05) / 0.021); wide = m - t - 0.006
        p += one_light([box((0.0145, h - 0.2, 0.012), (x + (i - (n - 1) / 2) * 0.021, h / 2 + 0.055, -d / 2 + 0.002), 'oak', bevel=0.004, grain='y') for i in range(n)] + [box((wide, h - 0.19, 0.016), (x, h / 2 + 0.055, -d / 2 + 0.012), 'oak-shade', bevel=0.002, grain='y')],
                       (x + wide / 2, 0.15, -d / 2 - 0.005), (-wide, 0, 0), (0, h - 0.19, 0))
        p += handle_bar(x - s * (m / 2 - 0.05), 0.12, h * 0.55, -d / 2 - 0.004, up=True)
    p += basket((-0.16, 0.153, 0.0), 0.3, 0.2, d - 0.1) + row_of_books(0.03, 0.30, 0.153, -d / 2 + 0.06, 0.26)
    for i in range(5): p.append(lathe([(0, 0), (0.08, 0), (0.125, 0.014), (0.122, 0.016), (0.075, 0.004)], (-0.16, 0.471 + i * 0.008, 0.0), 'ceramic', segs=32))
    for i in range(3): p.append(pot(0.075, 0.06, (0.15, 0.471 + i * 0.022, 0.0), 'ceramic-dark', foot=0.5))
    p += vase_with_sprigs((-0.55, h, 0.04), r=0.07, h=0.24, n=7, seed=15, height=0.42) + pot_plant((0.62, h, 0.02), 0.08, 0.13, seed=19, n=20, reach=0.2)
    p += [slab((0.42, 0.016, 0.28), (0.12, h + 0.008, -0.02), 'walnut', radius=0.03), pot(0.05, 0.12, (0.0, h + 0.016, 0.0), 'ceramic', wall=0.004, foot=0.8)] + mug((0.16, h + 0.016, 0.05), turn=30) + mug((0.25, h + 0.016, -0.05), 'ceramic-dark', turn=200)
    return p


def nook_bench(w, h, d):
    """The seat under the stairs: a box with two drawers, a long cushion, pillows, a throw."""
    top = h - 0.09
    p = [box((w, 0.028, d), (0, top - 0.014, 0), 'oak', bevel=0.004), box((w - 0.02, top - 0.09, d - 0.03), (0, (top - 0.03 + 0.06) / 2, 0.012), 'oak', bevel=0.002), box((w - 0.08, 0.06, d - 0.08), (0, 0.03, 0.02), 'soot', bevel=0)]
    for s in (-1, 1):
        p.append(box((w / 2 - 0.02, top - 0.1, 0.018), (s * (w / 4 - 0.003), (top - 0.03 + 0.065) / 2, -d / 2 + 0.012), 'oak', bevel=0.003)); p += handle_bar(s * w / 4 - 0.06, s * w / 4 + 0.06, top - 0.09, -d / 2 + 0.003)
    p += soft_box(w - 0.03, 0.09, d - 0.03, (0, top + 0.045, 0.0), 'linen-sand', r=0.022, puff=(0, 0.008, 0.004), seed=181)
    for x, s, mat, r, seed in ((-0.44, 0.44, 'linen-green', (20, 10, 5), 182), (-0.12, 0.38, 'linen-white', (24, -8, -6), 183), (0.46, 0.42, 'linen-rust', (18, -9, -4), 184)):
        p += pillow(s, 0.15, (x, top + 0.27, d / 2 - 0.12), mat, rot=r, chop=0.25, seed=seed)
    p += book((0.1, top + 0.095, -0.1), 0.15, 0.22, 0.025, BOOK[3], rot=(0, 75, 0))
    return p


# ------------------------------------------------------------- kitchen and dining, first version

def handle_bar(x0, x1, y, z, up=False):
    """A brass bar on two posts, standing 25 mm off the front at z."""
    ends = [(x0, y, z - 0.025), (x1, y, z - 0.025)] if not up else [(x0, y, z - 0.025), (x0, y + x1, z - 0.025)]
    at = [[a + (b - a) * k for a, b in zip(*ends)] for k in (0.1, 0.9)]
    return [tube(ends, 0.005, 'brass', segs=8)] + [tube([p, (p[0], p[1], z)], 0.0035, 'brass', segs=6) for p in at]


def counter(w, h, d, doors, sink=None, hob=None, oven=None):
    """Base cabinets under a stone worktop; `sink`/`hob` = x of their middle, `oven` = which front is one."""
    low = 0.23 if sink is not None else 0.0            # room for the basin behind the fronts
    body = h - 0.13 - low
    p = [box((w - 0.04, body, d - 0.05), (0, body / 2 + 0.095, 0.015), 'cabinet', bevel=0.001), box((w - 0.02, 0.095, d - 0.12), (0, 0.047, 0.03), 'soot', bevel=0)]
    p += [box((0.02, h - 0.127, d - 0.05), (s * (w / 2 - 0.015), (h - 0.127) / 2 + 0.095, 0.015), 'cabinet', bevel=0.001) for s in (-1, 1)]
    if sink is None: p.append(box((w, 0.032, d), (0, h - 0.016, 0), 'worktop', bevel=0.004))
    else:
        # Worktop left open round an under-mounted steel basin.
        bw, bd, bz, deep = 0.52, 0.38, -0.03, 0.18
        x0, x1, z0, z1 = sink - bw / 2, sink + bw / 2, bz - bd / 2, bz + bd / 2
        for a, b, c, e in ((-w / 2, x0, -d / 2, d / 2), (x1, w / 2, -d / 2, d / 2), (x0, x1, -d / 2, z0), (x0, x1, z1, d / 2)):
            p.append(box((b - a, 0.032, e - c), ((a + b) / 2, h - 0.016, (c + e) / 2), 'worktop', bevel=0.0012))
        y = h - 0.03
        for size, at in (((bw + 0.02, 0.004, bd + 0.02), (sink, y - deep, bz)), ((0.004, deep, bd + 0.02), (x0 - 0.006, y - deep / 2, bz)), ((0.004, deep, bd + 0.02), (x1 + 0.006, y - deep / 2, bz)),
                         ((bw + 0.02, deep, 0.004), (sink, y - deep / 2, z0 - 0.006)), ((bw + 0.02, deep, 0.004), (sink, y - deep / 2, z1 + 0.006))): p.append(box(size, at, 'steel', bevel=0.001))
        p.append(lathe([(0.042, 0), (0.04, 0.003), (0.03, 0.001), (0, 0.001)], (sink, y - deep + 0.002, bz), 'steel', segs=28))
        p += [tube([(sink, h, 0.235), (sink, h + 0.26, 0.235), (sink, h + 0.33, 0.17), (sink, h + 0.32, 0.07), (sink, h + 0.25, 0.04)], 0.011, 'brass', segs=12, smooth_path=8), lathe([(0.026, 0), (0.024, 0.02), (0.012, 0.025)], (sink, h, 0.235), 'brass', segs=20)]
        p.append(tube([(sink + 0.02, h + 0.05, 0.235), (sink + 0.085, h + 0.075, 0.235)], [0.006, 0.0045], 'brass', segs=10))
        p += [lathe([(0, 0), (0.03, 0), (0.031, 0.1), (0.02, 0.125), (0.011, 0.13), (0.011, 0.15), (0, 0.151)], (sink - 0.33, h, 0.21), 'ceramic-dark', segs=28), tube([(sink - 0.33, h + 0.15, 0.21), (sink - 0.33, h + 0.175, 0.21), (sink - 0.33, h + 0.175, 0.175)], 0.0035, 'brass', segs=8)]
    face = -d / 2 + 0.03
    dw = (w - 0.012) / doors
    for i in range(doors):
        x = -w / 2 + 0.006 + dw * (i + 0.5)
        if i == oven:
            p += [box((dw - 0.004, h - 0.154, 0.02), (x, 0.105 + (h - 0.15) / 2, face), 'black-metal', bevel=0.003), box((dw - 0.1, h - 0.42, 0.006), (x, 0.36, face - 0.012), 'ceramic-dark', bevel=0.002)]
            p += [tube([(x - dw / 2 + 0.05, h - 0.2, face - 0.045), (x + dw / 2 - 0.05, h - 0.2, face - 0.045)], 0.008, 'steel', segs=12)] + [tube([(x + s * (dw / 2 - 0.08), h - 0.2, face - 0.045), (x + s * (dw / 2 - 0.08), h - 0.2, face)], 0.005, 'steel', segs=8) for s in (-1, 1)]
            for k in range(4): p.append(lathe([(0.018, 0), (0.016, 0.018), (0, 0.019)], (x + (k - 1.5) * 0.085, h - 0.1, face - 0.01), 'steel', segs=20, rot=(-90, 0, 0)))
        elif i % 3 == 1:
            for k in range(3):
                hh = (h - 0.15) / 3
                p.append(box((dw - 0.004, hh - 0.004, 0.02), (x, 0.105 + hh * (k + 0.5), face), 'cabinet', bevel=0.002)); p += handle_bar(x - 0.06, x + 0.06, 0.105 + hh * (k + 0.86), face - 0.01)
        else:
            p.append(box((dw - 0.004, h - 0.154, 0.02), (x, 0.105 + (h - 0.15) / 2, face), 'cabinet', bevel=0.002))
            s = 1 if i % 2 else -1
            p += handle_bar(x + s * (dw / 2 - 0.045), 0.13, h - 0.22, face - 0.01, up=True)
    if hob is not None:
        p.append(slab((0.58, 0.008, 0.48), (hob, h + 0.003, -0.02), 'ceramic-dark', radius=0.02, bevel=0.002))
        for x, z, r in ((-0.14, 0.08, 0.09), (0.14, 0.08, 0.075), (-0.14, -0.13, 0.075), (0.14, -0.13, 0.09)): p.append(lathe([(r, 0), (r, 0.0006), (r - 0.003, 0.0006), (r - 0.003, 0)], (hob + x, h + 0.0068, -0.02 + z), 'steel', segs=40))
        p += [lathe([(0, 0), (0.095, 0), (0.105, 0.008), (0.108, 0.12), (0.103, 0.12), (0.10, 0.012)], (hob - 0.14, h + 0.008, 0.06), 'ceramic-dark', segs=36), lathe([(0.108, 0), (0.09, 0.02), (0.02, 0.03), (0.016, 0.045), (0, 0.05)], (hob - 0.14, h + 0.128, 0.06), 'ceramic-dark', segs=36)]
        for s in (-1, 1): p.append(tube([(hob - 0.14 + s * 0.105, h + 0.1, 0.035), (hob - 0.14 + s * 0.135, h + 0.103, 0.045), (hob - 0.14 + s * 0.135, h + 0.103, 0.075), (hob - 0.14 + s * 0.105, h + 0.1, 0.085)], 0.006, 'ceramic-dark', segs=8))
    return p


def fruit(at, kind, seed=0):
    q = random.Random(seed)
    if kind == 'lemon': prof, c = [(0, 0), (0.008, 0.002), (0.022, 0.014), (0.028, 0.036), (0.022, 0.058), (0.008, 0.07), (0, 0.074)], (.72, .50, .05)
    else: prof, c = [(0, 0.004), (0.02, 0), (0.036, 0.022), (0.036, 0.042), (0.02, 0.062), (0.004, 0.056), (0, 0.056)], (.38, .07, .035)
    return color_faces(lathe(prof, at, 'book', segs=20, rot=(q.uniform(60, 110) if kind == 'lemon' else q.uniform(-20, 20), q.uniform(0, 360), 0)), [v * q.uniform(0.85, 1.15) for v in c])


def island(w, h, d):
    p = counter(w, h, d, 4) + [pot(0.15, 0.09, (0.52, h, 0.05), 'ceramic', wall=0.006, foot=0.45, segs=40)]
    for i, (x, z, y) in enumerate(((0.46, 0.02, 0.035), (0.56, 0.01, 0.035), (0.52, 0.11, 0.035), (0.51, 0.05, 0.075))): p.append(fruit((x, h + y + 0.02, z), 'lemon', i))
    # A board with a loaf, two slices and the knife.
    p.append(slab((0.44, 0.022, 0.26), (-0.42, h + 0.011, 0.02), 'oak', radius=0.03, rot=-9))
    y = h + 0.022
    p.append(color_faces(loft([(0, 0, 0), (0.1, 0.045, 0.0), (0.122, 0.058, 0.02), (0.12, 0.055, 0.05), (0.09, 0.036, 0.074), (0.04, 0.014, 0.082), (0, 0, 0.083)], (-0.49, y, 0.04), 'book', segs=28, power=2.2), (.36, .19, .075)))
    for k in range(4): p.append(color_faces(box((0.008, 0.003, 0.055), (-0.56 + k * 0.045, y + 0.0775 - 0.004 * abs(k - 1.5), 0.04), 'book', rot=(0, 28, 0), bevel=0.001), (.62, .45, .26)))
    for k in range(2):
        p.append(color_faces(slab((0.1, 0.012, 0.075), (-0.315 + k * 0.012, y + 0.006 + k * 0.012, 0.045 - k * 0.02), 'book', radius=0.03, rot=80 + k * 16), (.70, .55, .36)))
    p += [box((0.21, 0.0016, 0.026), (-0.38, y + 0.001, -0.065), 'steel', bevel=0.0004, rot=(0, -14, 0)), slab((0.11, 0.014, 0.022), (-0.226, y + 0.007, -0.027), 'walnut', radius=0.008, rot=-14)]
    p += vase_with_sprigs((0.02, h, 0.12), r=0.05, h=0.18, n=5, seed=9, height=0.34)
    return p


def kitchen_things(w, h, d):
    """On the long worktop: boards, oil, a jar of spoons, bowls."""
    p = [slab((0.26, 0.018, 0.40), (0, 0, 0), 'oak', radius=0.04, grain='z'), slab((0.2, 0.016, 0.3), (0, 0, 0), 'walnut', radius=0.03, grain='z')]
    p[0].data.transform(Matrix.Translation(V(-1.0, h + 0.20, d / 2 - 0.06)) @ Matrix.Rotation(math.radians(78), 4, 'X')); p[1].data.transform(Matrix.Translation(V(-0.84, h + 0.15, d / 2 - 0.09)) @ Matrix.Rotation(math.radians(76), 4, 'X'))
    p += [pot(0.05, 0.14, (-1.3, h, 0.16), 'ceramic', wall=0.005, foot=0.9)]
    for i in range(5): p.append(tube([(-1.3 + 0.01 * i - 0.02, h + 0.01, 0.16), (-1.36 + 0.035 * i, h + 0.26 + 0.02 * (i % 2), 0.17 + 0.02 * (i % 3))], [0.004, 0.009], 'oak', segs=8))
    p += [lathe([(0, 0), (0.032, 0), (0.033, 0.16), (0.012, 0.21), (0.012, 0.25), (0.015, 0.255), (0, 0.26)], (-1.46, h, 0.14), 'leaf', segs=24)]
    for i in range(3): p.append(pot(0.075, 0.04, (1.2, h + i * 0.014, 0.1), 'ceramic', wall=0.004, foot=0.5))
    # Jars along the tiles, a folded cloth, herbs on the window side.
    for i, (r, k) in enumerate(((0.05, 0.17), (0.045, 0.13), (0.04, 0.10))):
        x = -0.55 + i * 0.12
        p += [lathe([(0, 0), (r, 0), (r + 0.002, 0.004), (r + 0.002, k), (0, k)], (x, h, 0.2), 'ceramic', segs=28), lathe([(r, 0), (r + 0.001, 0.016), (0, 0.018)], (x, h + k, 0.2), 'oak', segs=28)]
    for i in range(3): p.append(slab((0.2 - i * 0.004, 0.009, 0.14), (0.86, h + 0.005 + i * 0.009, -0.08), 'linen-green' if i == 1 else 'linen-white', radius=0.015, rot=6 + i * 2))
    p += pot_plant((0.72, h, 0.2), 0.055, 0.1, seed=21, n=26, reach=0.15)
    return p


def uppers(w, h, d):
    """Open oak shelves with crockery."""
    p = []
    for y in (0.05, 0.42): p += [box((w, 0.032, d - 0.06), (0, y, 0.03), 'oak', bevel=0.004)] + [box((0.02, 0.09, 0.2), (x, y - 0.06, 0.07), 'black-metal') for x in (-w / 2 + 0.15, w / 2 - 0.15)]
    for i in range(5): p.append(lathe([(0, 0), (0.07, 0), (0.12, 0.014), (0.118, 0.016), (0.07, 0.004)], (-0.42, 0.066 + i * 0.008, 0.02), 'ceramic', segs=32))
    for i in range(3): p.append(pot(0.07, 0.06, (-0.12, 0.066 + i * 0.022, 0.02), 'ceramic', foot=0.5))
    for i in range(4): p += mug((0.12 + i * 0.115, 0.066, 0.0 + 0.03 * (i % 2)), 'ceramic' if i % 2 else 'ceramic-dark', turn=200 + i * 30, drink=False)
    for i in range(4): p.append(lathe([(0, 0), (0.045, 0), (0.045, 0.13), (0.04, 0.135), (0.04, 0.15), (0, 0.152)], (-0.48 + i * 0.13, 0.436, 0.02), 'ceramic' if i % 2 else 'wicker', segs=24))
    p += pot_plant((0.40, 0.436, 0.02), 0.06, 0.1, seed=12, n=18, reach=0.2)
    for i in range(3): p.append(pot(0.085 - 0.008 * i, 0.07, (-0.74, 0.066 + i * 0.024, 0.02), 'ceramic-dark', foot=0.5))
    p += row_of_books(0.56, 0.86, 0.436, -0.08, 0.24) + basket((0.76, 0.066, 0.02), 0.24, 0.2, 0.22)
    p.append(pot(0.08, 0.14, (-0.76, 0.436, 0.02), 'wicker', foot=0.8))
    from things import led
    p += led(w - 0.36, (0, 0.029, -0.06))
    return p


def fridge(w, h, d):
    f = -d / 2 + 0.018
    return [box((w, h, d - 0.04), (0, h / 2, 0.02), 'cabinet', bevel=0.004), box((w - 0.01, h * 0.62, 0.03), (0, h * 0.68, f), 'cabinet', bevel=0.004), box((w - 0.01, h * 0.34, 0.03), (0, h * 0.19, f), 'cabinet', bevel=0.004),
            tube([(-w / 2 + 0.06, h * 0.45, f - 0.03), (-w / 2 + 0.06, h * 0.75, f - 0.03)], 0.007, 'brass'), tube([(-w / 2 + 0.06, h * 0.2, f - 0.03), (-w / 2 + 0.06, h * 0.33, f - 0.03)], 0.007, 'brass')]


def stool(w, h, d):
    p = [slab((w, 0.035, d), (0, h - 0.018, 0), 'oak', radius=0.15, bevel=0.008)] + legs(w, d, h - 0.03, 'oak', r=0.016, splay=0.015, inset=0.06)
    for z in (-1, 1): p.append(tube([(-w / 2 + 0.05, 0.22, z * (d / 2 - 0.05)), (w / 2 - 0.05, 0.22, z * (d / 2 - 0.05))], 0.009, 'oak'))
    for x in (-1, 1): p.append(tube([(x * (w / 2 - 0.05), 0.27, -d / 2 + 0.05), (x * (w / 2 - 0.05), 0.27, d / 2 - 0.05)], 0.009, 'oak'))
    return p


def dining_table(w, h, d):
    p = [slab((w, 0.038, d), (0, h - 0.019, 0), 'oak', radius=0.06, bevel=0.007)] + legs(w - 0.05, d - 0.05, h - 0.035, 'oak', r=0.032, splay=0.02, inset=0.1)
    for s in (-1, 1): p.append(box((w - 0.36, 0.07, 0.022), (0, h - 0.075, s * (d / 2 - 0.12)), 'oak'))
    p.append(box((1.3, 0.003, 0.34), (0, h + 0.002, 0), 'linen-white', bevel=0.001))
    p += vase_with_sprigs((0.05, h + 0.003, 0.02), r=0.075, h=0.24, n=9, seed=3, height=0.5)
    p.append(pot(0.14, 0.07, (-0.42, h + 0.003, 0.0), 'walnut', wall=0.008, foot=0.45, segs=40))
    for i, (x, z) in enumerate(((-0.46, 0.03), (-0.38, 0.04), (-0.42, -0.05))): p.append(color_faces(lathe([(0, 0.004), (0.02, 0), (0.036, 0.022), (0.036, 0.042), (0.02, 0.062), (0.004, 0.056), (0, 0.056)], (x, h + 0.02 + 0.003 * i, z), 'book', segs=20), ((.35, .05, .03), (.42, .12, .04), (.30, .32, .06))[i]))
    for x, z, t in ((0.72, -0.27, 20), (0.70, 0.27, 200)):
        p += [lathe([(0, 0.003), (0.05, 0), (0.085, 0.006), (0.115, 0.016), (0.113, 0.018), (0.08, 0.009), (0, 0.008)], (x, h, z), 'ceramic', segs=40), slab((0.09, 0.006, 0.19), (x - 0.2, h + 0.003, z), 'linen-green', radius=0.01, grain='z')]
        p += mug((x + 0.17, h, z + 0.06), 'ceramic-dark', turn=t)
        for k in (-1, 1): p.append(box((0.012, 0.002, 0.18), (x - 0.2 + k * 0.014, h + 0.0075, z), 'steel', bevel=0.0008))
    return p


def dining_chair(w, h, d):
    """Curved-back chair, woven seat."""
    p, sy = [], 0.45
    for s in (-1, 1):
        x = s * (w / 2 - 0.045)
        p.append(tube([(x, 0, -d / 2 + 0.04), (x * 0.98, sy - 0.01, -d / 2 + 0.055)], [0.012, 0.018], 'oak'))
        p.append(tube([(x * 0.95, 0, d / 2 - 0.03), (x * 0.97, sy * 0.9, d / 2 - 0.08), (x * 0.92, h - 0.10, d / 2 - 0.045)], [0.012, 0.018, 0.012], 'oak', smooth_path=6))
        p.append(tube([(x, 0.26, -d / 2 + 0.05), (x * 0.97, 0.24, d / 2 - 0.07)], 0.009, 'oak'))
        p.append(tube([(x, sy - 0.03, -d / 2 + 0.05), (x * 0.96, sy - 0.03, d / 2 - 0.08)], 0.013, 'oak'))
    for z in (-d / 2 + 0.055, d / 2 - 0.08): p.append(tube([(-w / 2 + 0.045, sy - 0.03, z), (w / 2 - 0.045, sy - 0.03, z)], 0.013, 'oak'))
    arc = [((w / 2 - 0.03) * math.sin(t), h - 0.055 + 0.02 * math.cos(t), d / 2 - 0.09 + 0.055 * math.cos(t)) for t in np.linspace(-1.5, 1.5, 17)]
    for k in range(4): p.append(tube([(a, b - 0.016 * k + 0.03, c) for a, b, c in arc], 0.0105, 'oak', segs=10))
    p.append(cushion(w - 0.07, 0.045, d - 0.13, (0, sy - 0.006, -0.012), 'wicker', puff=1.0, slack=0.01, step=0.03, crown=0.2, seed=61))
    return p


def pendant(w, h, d):
    """Slim oak bar hanging on two cords to the ceiling (item y is 1.75 above the floor)."""
    up = 2.72 - ITEMS['dining-pendant']['base'][1] + F1
    p = [slab((w, 0.05, 0.05), (0, 0.145, 0), 'oak', radius=0.024, bevel=0.005)]
    for s in (-1, 1): p.append(tube([(s * w * 0.35, 0.165, 0), (s * w * 0.35, up - 0.01, 0)], 0.0016, 'black-metal', segs=6))
    p.append(slab((w * 0.8, 0.02, 0.05), (0, up - 0.01, 0), 'black-metal', radius=0.02))
    return p


MAKE = {
    'rug-living': rug, 'sofa': sofa, 'coffee-table': coffee_table, 'armchair-living': armchair, 'floor-lamp': floor_lamp, 'bookshelf-low': low_shelf, 'shoe-cabinet': shoe_cabinet,
    'counter-n': lambda w, h, d: counter(w, h, d, 7, sink=0.265) + kitchen_things(w, h, d), 'counter-e': lambda w, h, d: counter(w, h, d, 3, hob=-0.7, oven=0), 'uppers-e': uppers, 'fridge': fridge,
    'island': island, 'sideboard': sideboard, 'nook-bench': nook_bench,
    'stool-1': stool, 'stool-2': stool, 'stool-3': stool, 'dining-table': dining_table, 'dining-pendant': pendant,
    **{f'chair-{k}': dining_chair for k in ('n1', 'n2', 'n3', 's1', 's2', 's3')},
}
# Shades light up in the game, so they are objects of their own.
SHADES = {'floor-lamp': lambda w, h, d: lamp_shade(0.155, 0.195, 0.27, h - 0.275), 'dining-pendant': lambda w, h, d: slab((w - 0.06, 0.012, 0.036), (0, 0.116, 0), 'shade', radius=0.017, bevel=0.002)}


def place(make, shades, twins_of, room_of=None):
    """Builds every item where the layout has it. `make`: id -> function(w, h, d); repeated ones share a mesh."""
    out, twins = [], {}
    for k, fn in make.items():
        f = ITEMS[k]
        key = fn.__name__ if fn in twins_of else k
        rng.seed(sum(map(ord, k)))
        if key in twins:
            ob = twins[key].copy(); ob.data = twins[key].data.copy(); bpy.context.scene.collection.objects.link(ob)
            ob.name = ob.data.name = k
            # People never push chairs in quite straight.
            ob.matrix_world = Matrix.Translation(V(*f['base'])) @ Matrix.Rotation(f['rotY'] + math.radians(rng.uniform(-7, 7) if 'chair' in k else rng.uniform(-1, 1) if 'lounger' in k else rng.uniform(0, 90)), 4, 'Z')
        else:
            ob = twins[key] = join(k, flat(fn(*f['size'])), f['base'], f['rotY'])
        out.append(ob)
        if k in shades: out.append(join(f'{k}_shade', [shades[k](*f['size'])], f['base'], f['rotY']))
        if room_of:
            for o in out[-2:] if k in shades else out[-1:]: o['room'] = room_of(f['base'][0], f['base'][2])
    return out


def build():
    return {'room': place(MAKE, SHADES, (stool, dining_chair))}
