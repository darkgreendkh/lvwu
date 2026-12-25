"""The kitchen and the dining table. Item-local like furniture.py: x right, y up from the floor, front toward -z; what hangs on the walls is in layout coordinates.
The fridge's body and doors stand here, shut; what is inside it is blender/fridge.py."""
from furniture import *

LINE = 'cabinet-line'      # the shadow in grooves and gaps: finer than the baked light can draw


def pose(parts, at, rot=(0, 0, 0)):
    """Parts built round the origin, turned about their own x, z, then the upright, and put at `at`."""
    m = Matrix.Translation(V(*at)) @ Matrix.Rotation(math.radians(rot[1]), 4, 'Z') @ Matrix.Rotation(math.radians(-rot[2]), 4, 'Y') @ Matrix.Rotation(math.radians(rot[0]), 4, 'X')
    for o in (parts := flat(parts)): o.data.transform(m)
    return parts


def tone(ob, shade):
    """Colours an object by place: `shade`(x, y, z) -> rgb, item-local as it was built."""
    a = ob.data.color_attributes.get('Color') or ob.data.color_attributes.new('Color', 'BYTE_COLOR', 'CORNER'); co = [v.co for v in ob.data.vertices]; seen = {}
    for l, c in zip(ob.data.loops, a.data):
        i = l.vertex_index
        if i not in seen: seen[i] = (*[max(0, min(1, v)) for v in shade(co[i].x, co[i].z, -co[i].y)], 1)
        c.color = seen[i]
    return ob


def rounded(x0, x1, y0, y1, top, foot, inset=0.0, n=8):
    """Corners of an upright oblong, counted so that faces between two of them look toward -z; its upper and lower corners rounded."""
    out = []
    for cx, cy, r, a0 in ((x0, y0, foot, 270), (x0, y1, top, 180), (x1, y1, top, 90), (x1, y0, foot, 0)):
        sx, sy = (1 if cx == x0 else -1), (1 if cy == y0 else -1); mx, my = cx + sx * r, cy + sy * r; k = max(0.0005, r - inset)
        for i in range(n + 1):
            a = math.radians(a0 - 90 * i / n) if r else math.radians(a0 - 45)
            out.append((mx + sx * max(0, inset - r) + (k * math.cos(a) if r else -sx * 0.0), my + sy * max(0, inset - r) + (k * math.sin(a) if r else 0.0)))
            if not r: break
    return out


def turn_in(o):
    """Shows a surface from its other side: a bowl's lining, a dial. The page draws only the side that faces out."""
    o.data.flip_normals(); return o


def skin(rings, mat, cap=True, smooth=True):
    """Skin over loops of points from the back to the front (-z)."""
    bm = bmesh.new(); rows = [[bm.verts.new(p) for p in r] for r in rings]; n = len(rows[0])
    for a, b in zip(rows, rows[1:]):
        for k in range(n): bm.faces.new((a[k], a[(k + 1) % n], b[(k + 1) % n], b[k]))
    if cap: bm.faces.new(rows[-1])
    return finish(bm, 'skin', mat, smooth=smooth)


def oblong(x0, x1, y0, y1, z, inset=0.0): return [(x0 + inset, y0 + inset, z), (x0 + inset, y1 - inset, z), (x1 - inset, y1 - inset, z), (x1 - inset, y0 + inset, z)]


def shaker(x0, x1, y0, y1, z, mat='cabinet', rail=0.052):
    """A framed front with a sunk panel, its face at z; a dark line round the panel."""
    at = lambda i, dz: oblong(x0, x1, y0, y1, z + dz, i)
    return [skin([at(0, 0.02), at(0, 0.002), at(0.002, 0), at(rail, 0)], mat, cap=False), skin([at(rail, 0), at(rail + 0.0035, 0.0075)], LINE, cap=False), skin([at(rail + 0.0035, 0.0075), at(rail + 0.02, 0.0075)], mat)]


def plain(x0, x1, y0, y1, z, mat='cabinet'):
    return [skin([oblong(x0, x1, y0, y1, z + 0.02), oblong(x0, x1, y0, y1, z + 0.002), oblong(x0, x1, y0, y1, z, 0.002)], mat)]


def knob(x, y, z, r=0.014): return [lathe([(r * 0.62, 0), (r * 0.42, 0.004), (r * 0.42, 0.012), (r, 0.018), (r * 0.92, 0.025), (0, 0.028)], (x, y, z), 'brass', segs=20, rot=(-90, 0, 0))]


def cup_pull(x, y, z, w=0.09, h=0.032, d=0.024):
    bm = bmesh.new(); n, m = 16, 7
    rows = [[bm.verts.new((x - w / 2 * math.cos(math.pi * i / n), y + h * math.sin(math.pi * i / n) ** 0.6 * math.cos(math.pi / 2 * j / m), z - 0.001 - d * math.sin(math.pi * i / n) ** 0.6 * math.sin(math.pi / 2 * j / m))) for j in range(m + 1)] for i in range(n + 1)]
    for i in range(n):
        for j in range(m): bm.faces.new((rows[i][j], rows[i + 1][j], rows[i + 1][j + 1], rows[i][j + 1]))
    bmesh.ops.remove_doubles(bm, verts=bm.verts[:], dist=1e-5)
    return [finish(bm, 'pull', 'brass'), tube([(x - w / 2, y, z - 0.002), *[(x - w / 2 * math.cos(math.pi * i / 12), y, z - 0.001 - d * math.sin(math.pi * i / 12) ** 0.6) for i in range(1, 12)], (x + w / 2, y, z - 0.002)], 0.0016, 'brass', segs=6)]


def drawers(x0, x1, y0, y1, z, parts=(0.3, 0.35, 0.35)):
    p, y = [], y1
    for share in parts:
        k = (y1 - y0) * share; p += shaker(x0, x1, y - k + 0.004, y, z, rail=0.04); p += cup_pull((x0 + x1) / 2, y - 0.028 - 0.026, z, 0.095); y -= k
    return p


def leaves_on(way, mat='leaf', size=0.03, every=0.03, seed=0, start=0.0, wide=0.62):
    """A stem along `way` with pointed leaves to either side."""
    q = random.Random(seed); pts = [Vector(p) for p in way]; out = [tube(pts, list(np.linspace(0.0017, 0.0007, len(pts))), mat, segs=5)]; bm = bmesh.new(); run, s, side = 0.0, start, 1
    for a, b in zip(pts, pts[1:]):
        long = (b - a).length; d = (b - a).normalized()
        while s < run + long:
            c = a + d * (s - run); across = d.cross(Vector((0, 1, 0))); across = across.normalized() if across.length > 1e-3 else Vector((1, 0, 0)); a_ = q.uniform(-0.7, 0.7)
            o = (across * side * math.cos(a_) + d.cross(across) * math.sin(a_) + d * 0.45).normalized(); w = o.cross(d).normalized(); up = w.cross(o); k = size * q.uniform(0.7, 1.15)
            v = [bm.verts.new(c + o * k * t + w * k * wide * h + up * k * z) for t, h, z in ((0.1, 0, 0), (0.45, 0.5, 0.10), (1.15, 0, -0.12), (0.45, -0.5, 0.10), (0.5, 0, 0.0))]
            for i, j in ((0, 1), (1, 2), (2, 3), (3, 0)): bm.faces.new((v[i], v[j], v[4]))
            side = -side; s += every * q.uniform(0.7, 1.3)
        run += long
    return out + [finish(bm, 'leaves', mat)]


def trailing(at, r=0.055, h=0.1, seed=0, reach=0.3, n=7, over=(0, -1), mat='terracotta', edge=0.11):
    """A pot whose shoots climb over its rim and hang down over the shelf, toward `over` (x, z)."""
    q = random.Random(seed); x, y, z = at; p = [pot(r, h, at, mat, wall=0.006, foot=0.7, lip=0.85), lathe([(r - 0.008, 0), (0, 0.006)], (x, y + h - 0.018, z), 'soil', segs=20)]
    for i in range(n):
        a = math.atan2(over[1], over[0]) + q.uniform(-1.25, 1.25); c, s = math.cos(a), math.sin(a); down = reach * q.uniform(0.45, 1.0); k = edge / max(0.45, c * over[0] + s * over[1])
        p += leaves_on([(x + c * r * 0.3, y + h - 0.02, z + s * r * 0.3), (x + c * r * 0.75, y + h + 0.03, z + s * r * 0.75), (x + c * r * 1.25, y + h + 0.012, z + s * r * 1.25), (x + c * k, y + 0.035, z + s * k), (x + c * (k + 0.018), y - down * 0.35, z + s * (k + 0.018)), (x + c * (k + 0.022), y - down * 0.7, z + s * (k + 0.022) + 0.01), (x + c * (k + 0.012), y - down, z + s * (k + 0.012))], size=0.034, every=0.024, seed=seed * 9 + i, start=0.03, wide=0.8)
    for i in range(9):
        a = q.uniform(0, 6.28); k = q.uniform(0.3, 1.0) * r; p += leaves_on([(x + math.cos(a) * k * 0.3, y + h - 0.02, z + math.sin(a) * k * 0.3), (x + math.cos(a) * k, y + h + q.uniform(0.03, 0.07), z + math.sin(a) * k)], size=0.034, every=0.02, seed=seed * 9 + 50 + i, start=0.02, wide=0.8)
    return p


def herb(at, kind, r=0.043, h=0.082, seed=0):
    """A clay pot of kitchen herbs: `basil` broad and round, `chives` like grass, `thyme` low and fine."""
    q = random.Random(seed); x, y, z = at; p = [lathe([(0, 0), (r * 0.72, 0), (r * 0.9, h * 0.76), (r, h * 0.77), (r * 1.02, h), (r * 0.93, h), (r * 0.88, h * 0.86), (0, h * 0.86)], at, 'terracotta', segs=28), lathe([(0, 0), (r * 1.05, 0), (r * 1.15, 0.009), (r * 1.08, 0.01), (r, 0.004), (0, 0.004)], (x, y - 0.0005, z), 'terracotta', segs=28)]
    top = y + h * 0.88
    if kind == 'chives':
        bm = bmesh.new()
        for _ in range(60):
            a, k, lean, tall = q.uniform(0, 6.28), r * 0.75 * math.sqrt(q.random()), q.uniform(0.008, 0.05), q.uniform(0.09, 0.17); b = Vector((x + math.cos(a) * k, top - 0.004, z + math.sin(a) * k)); o = Vector((math.cos(a + q.uniform(-0.6, 0.6)), 0, math.sin(a))); w = Vector((-o.z, 0, o.x)) * 0.0016
            rows = [[bm.verts.new(b + o * lean * t * t + Vector((0, tall * t, 0)) + w * s * (1 - 0.8 * t)) for s in (-1, 1)] for t in (0, 0.4, 0.75, 1)]
            for m, n in zip(rows, rows[1:]): bm.faces.new((m[0], m[1], n[1], n[0]))
        return p + [finish(bm, 'chives', 'leaf')]
    n, size, tall, every = (20, 0.042, 0.105, 0.015) if kind == 'basil' else (22, 0.011, 0.09, 0.007)
    for i in range(n):
        a, k = i * 2.4, r * 0.7 * math.sqrt((i + 0.5) / n); c, s = math.cos(a), math.sin(a); up = tall * q.uniform(0.6, 1.05); out = q.uniform(0.2, 0.9) * (0.03 if kind == 'basil' else 0.045)
        p += leaves_on([(x + c * k, top - 0.004, z + s * k), (x + c * (k + out * 0.4), top + up * 0.6, z + s * (k + out * 0.4)), (x + c * (k + out), top + up * (1 if kind == 'basil' else 0.75), z + s * (k + out))], size=size, every=every, seed=seed * 7 + i, start=0.025, wide=0.75)
    return p


def daisy(at, way, r, petals, heart=(.75, .50, .08), n=13):
    """One open flower looking along `way`."""
    d = Vector(way).normalized(); u = d.cross(Vector((0.3, 0.2, 0.9))).normalized(); w = d.cross(u); c = Vector(at); bm = bmesh.new()
    for i in range(n):
        a = 6.28318 * i / n + rng.uniform(-0.08, 0.08); o = u * math.cos(a) + w * math.sin(a); s = u * -math.sin(a) + w * math.cos(a); k = r * rng.uniform(0.9, 1.08)
        v = [bm.verts.new(c + o * k * t + s * k * h + d * k * z) for t, h, z in ((0.2, -0.06, 0.02), (0.2, 0.06, 0.02), (0.75, 0.15, 0.13), (1, 0, 0.06), (0.75, -0.15, 0.13))]; bm.faces.new(v[::-1])
        bm.faces.new([bm.verts.new(q.co - d * r * 0.02) for q in v])
    bm2 = bmesh.new(); bmesh.ops.create_uvsphere(bm2, u_segments=10, v_segments=6, radius=r * 0.27)
    for v in bm2.verts: v.co = c + v.co * 0.9 + d * r * 0.04
    return [color_faces(finish(bm, 'petals', 'book'), petals), color_faces(finish(bm2, 'heart', 'book'), heart)]


def bunch(at, height, seed, blooms=9, green=6, colors=((.80, .76, .66), (.78, .45, .30), (.72, .52, .18)), spread=0.42, r=0.028):
    """Cut flowers from the meadow, standing in whatever is at `at` (its mouth)."""
    q = random.Random(seed); p = []; x, y, z = at
    for i in range(green): p += sprig((x, y - 0.08, z), height * q.uniform(0.7, 1.0), seed * 13 + i, leaves=7, size=0.034, lean=spread)
    for i in range(blooms):
        a = i * 2.4 + q.uniform(-0.4, 0.4); lean = spread * q.uniform(0.15, 1.0) * height; tall = height * q.uniform(0.68, 1.08); c, s = math.cos(a), math.sin(a)
        top = (x + c * lean, y + tall - lean * 0.35, z + s * lean); p += leaves_on([(x, y - 0.08, z), (x + c * lean * 0.3, y + tall * 0.5, z + s * lean * 0.3), (x + c * lean * 0.85, y + (tall - lean * 0.35) * 0.93, z + s * lean * 0.85), top], size=0.02, every=0.045, seed=seed + i, start=0.12)
        p += daisy(top, (c * 0.7, 0.75, s * 0.7), r * q.uniform(0.75, 1.15), [v * q.uniform(0.9, 1.1) for v in colors[i % len(colors)]])
    return p


def jug(at, r=0.055, h=0.18, mat='enamel', turn=0, line='ceramic-dark'):
    """An enamelled milk jug with a dark rim."""
    p = [lathe([(0, 0), (r * 0.8, 0), (r * 0.84, 0.004), (r, h * 0.3), (r * 0.94, h * 0.55), (r * 0.62, h * 0.8), (r * 0.66, h * 0.93), (r * 0.8, h), (r * 0.76, h), (r * 0.6, h * 0.92), (r * 0.56, h * 0.8), (r * 0.6, h * 0.6)], (0, 0, 0), mat, segs=36)]
    p += [tube([(math.cos(a) * r * 0.79, h, math.sin(a) * r * 0.79) for a in np.linspace(0, 2 * math.pi, 33)], 0.0024, line, segs=6, caps=False), tube([(r * 0.68, h * 0.93, 0), (r * 1.35, h * 0.9, 0), (r * 1.55, h * 0.62, 0), (r * 1.2, h * 0.36, 0), (r * 0.98, h * 0.3, 0)], 0.0055, mat, segs=8, smooth_path=5)]
    return pose(p, at, (0, turn, 0))


def glass_jar(at, r, h, fill=None, level=0.7, lid='oak'):
    """Glass with something in it: `fill` is its colour."""
    p = [lathe([(0, 0), (r * 0.94, 0), (r, 0.006), (r, h * 0.88), (r * 0.9, h * 0.96), (r * 0.9, h)], at, 'glass', segs=24)]
    if fill: p.append(tone(lathe([(0, 0.004), (r * 0.9, 0.004), (r - 0.0035, 0.01), (r - 0.0035, h * level * 0.96), (r * 0.6, h * level), (0, h * level * 1.02)], at, 'book', segs=20), lambda x, y, z: [v * (1 + 0.28 * noise.noise(Vector((x * 210, y * 210, z * 210)))) for v in fill]))
    if lid: p.append(lathe([(0, h), (r * 0.93, h), (r * 0.96, h + 0.003), (r * 0.96, h + 0.016), (r * 0.9, h + 0.019), (0, h + 0.019)] if lid == 'oak' else [(0, h), (r * 0.8, h), (r * 0.86, h + 0.028), (0, h + 0.03)], at, lid, segs=24))
    return p


def saucepan(r, h, grip, mat='copper'):
    """Its bottom at the origin, handle toward +x, ending in a ring."""
    p = [lathe([(0, 0), (r * 0.94, 0), (r, 0.006), (r, h - 0.002), (r + 0.003, h), (r - 0.002, h), (r - 0.003, h - 0.004), (r - 0.003, 0.008), (0, 0.004)], (0, 0, 0), mat, segs=40), turn_in(lathe([(r - 0.0036, h - 0.004), (r - 0.0036, 0.009), (0, 0.0052)], (0, 0, 0), 'steel', segs=40))]
    y = h * 0.8; p += [tube([(r - 0.002, y, 0), (r + grip * 0.5, y + 0.012, 0), (r + grip, y + 0.016, 0)], [0.006, 0.0055, 0.0045], 'brass', segs=8), tube([(r + grip + 0.012 - 0.012 * math.cos(a), y + 0.016, 0.012 * math.sin(a)) for a in np.linspace(0, 2 * math.pi, 17)], 0.0026, 'brass', segs=6, caps=False)]
    return p


def loaf(at, long=0.26, wide=0.115, tall=0.095, turn=0, seed=0):
    """A country loaf: floury, split crust."""
    k = tall; ob = loft([(0, 0, 0), (long * 0.40, wide * 0.39, 0), (long * 0.48, wide * 0.48, k * 0.18), (long * 0.5, wide * 0.5, k * 0.4), (long * 0.46, wide * 0.44, k * 0.68), (long * 0.36, wide * 0.32, k * 0.88), (long * 0.2, wide * 0.16, k * 0.98), (0, 0, k)], (0, 0, 0), 'book', segs=56, power=2.15)
    cuts = [-0.3, -0.1, 0.1, 0.3]
    def split(x, z): return max(0.0, 1 - min(abs(x / long - c + z / wide * 0.13) for c in cuts) / 0.032) * (1 if abs(z) < wide * 0.33 else 0)
    for v in ob.data.vertices:
        x, y, z = v.co.x, v.co.z, -v.co.y; v.co.z += (0.006 * split(x, z) + 0.004 * noise.noise(Vector((x * 22, z * 22, seed)))) * min(1, y / 0.05)
    def crust(x, y, z):
        n = noise.noise(Vector((x * 40, y * 40, z * 40 + seed))); s = split(x, z) if y > tall * 0.6 else 0; f = max(0, noise.noise(Vector((x * 90, y * 60, z * 90)))) * min(1, y / tall); base = [a + (b - a) * min(1, y / tall + 0.25 * n) for a, b in zip((.42, .24, .10), (.33, .155, .055))]
        return [a + (b - a) * s + 0.30 * f * c for a, b, c in zip(base, (.72, .52, .30), (1, .95, .82))]
    return pose([tone(ob, crust)], at, (0, turn, 0))


def slice_of(at, rot, w=0.1, h=0.082, t=0.012):
    crumb = slab((w - 0.006, t + 0.0006, h - 0.006), (0, 0, 0), 'book', radius=0.03, bevel=0.001); rim = slab((w, t, h), (0, 0, 0), 'book', radius=0.033, bevel=0.002)
    return pose([tone(crumb, lambda x, y, z: [v * (1 + 0.14 * noise.noise(Vector((x * 170, z * 170, 1)))) for v in (.74, .60, .40)]), color_faces(rim, (.38, .20, .08))], at, rot)


FRUIT = {'lemon': ([(0, 0), (0.008, 0.002), (0.022, 0.014), (0.028, 0.036), (0.022, 0.058), (0.008, 0.07), (0, 0.074)], ((.72, .50, .05), (.78, .60, .10))),
         'apple': ([(0, 0.005), (0.016, 0.0), (0.031, 0.013), (0.038, 0.035), (0.034, 0.053), (0.02, 0.064), (0.008, 0.061), (0, 0.055)], ((.50, .07, .035), (.62, .38, .08))),
         'pear': ([(0, 0.004), (0.018, 0), (0.034, 0.018), (0.036, 0.036), (0.028, 0.058), (0.017, 0.076), (0.012, 0.09), (0.005, 0.096), (0, 0.096)], ((.40, .38, .08), (.58, .46, .12))),
         'orange': ([(0, 0.001), (0.018, 0.002), (0.034, 0.017), (0.0385, 0.037), (0.033, 0.058), (0.017, 0.072), (0, 0.073)], ((.72, .28, .03), (.76, .33, .04))),
         'tomato': ([(0, 0.004), (0.016, 0), (0.031, 0.012), (0.034, 0.028), (0.026, 0.044), (0.01, 0.048), (0, 0.044)], ((.55, .055, .025), (.60, .09, .03))),
         'egg': ([(0, 0), (0.012, 0.003), (0.0205, 0.015), (0.0215, 0.026), (0.016, 0.043), (0.007, 0.053), (0, 0.055)], ((.66, .44, .29), (.72, .52, .36)))}


def ripe(kind, at, seed=0, lie=None):
    q = random.Random(seed); prof, (a, b) = FRUIT[kind]; ob = lathe(prof, (0, 0, 0), 'book', segs=22); k = q.uniform(0, 6); d = q.uniform(0.92, 1.08)
    tone(ob, lambda x, y, z: [(u + (v - u) * max(0, min(1, 0.5 + 0.5 * math.sin(math.atan2(z, x) + k) + 0.35 * noise.noise(Vector((x * 60, y * 60, z * 60)))))) * d for u, v in zip(a, b)]); parts = [ob]; top = prof[-1][1]
    if kind in ('apple', 'pear'): parts.append(tube([(0, top - 0.004, 0), (0.002, top + 0.01, 0), (0.007, top + 0.017, 0.002)], [0.0013, 0.0016], 'wicker', segs=5))
    if kind == 'tomato':
        for i in range(5): t = i * 1.257; parts.append(tube([(0, top + 0.001, 0), (math.cos(t) * 0.009, top + 0.005, math.sin(t) * 0.009), (math.cos(t) * 0.018, top + 0.001, math.sin(t) * 0.018)], [0.0022, 0.0006], 'leaf', segs=4))
    return pose(parts, at, lie if lie else (q.uniform(-22, 22), q.uniform(0, 360), q.uniform(-22, 22)))


def bowl_of(at, kinds, r=0.15, h=0.085, mat='ceramic', seed=0):
    p = [pot(r, h, at, mat, wall=0.006, foot=0.42, segs=44, lip=0.62)]; q = random.Random(seed); low = [k for k in kinds[:6]]
    for i, k in enumerate(low): a = i * 6.283 / len(low) + 0.3; p += ripe(k, (at[0] + math.cos(a) * r * 0.46, at[1] + h * 0.42, at[2] + math.sin(a) * r * 0.46), seed + i, (q.uniform(80, 95), 90 - math.degrees(a), 0) if k in ('lemon', 'pear') else (q.uniform(-20, 20), q.uniform(0, 360), 0))
    for i, k in enumerate(kinds[6:]): a = i * 6.283 / max(1, len(kinds) - 6) + 0.9; p += ripe(k, (at[0] + math.cos(a) * r * 0.26, at[1] + h * 0.92, at[2] + math.sin(a) * r * 0.26), seed + 20 + i, (q.uniform(50, 90) if k in ('lemon', 'pear') else q.uniform(-25, 25), q.uniform(0, 360), 0))
    return p


def cake(at):
    """A plum cake on a footed stand, one piece gone, under a glass bell."""
    x, y, z = at; p = [lathe([(0, 0), (0.062, 0), (0.06, 0.006), (0.02, 0.02), (0.016, 0.06), (0.03, 0.078), (0.15, 0.086), (0.156, 0.092), (0.152, 0.096), (0.145, 0.092), (0, 0.092)], at, 'ceramic', segs=48)]
    t = y + 0.093; bm = bmesh.new(); r, h, n = 0.108, 0.05, 40; gap = 0.8; f = lambda a, k, dy: (x + math.cos(a) * k, t + dy, z + math.sin(a) * k); an = np.linspace(gap, 2 * math.pi, n + 1)
    prof = [(r - 0.006, 0), (r, 0.006), (r + 0.001, h - 0.012), (r - 0.006, h - 0.002), (r - 0.02, h + 0.002), (r * 0.5, h), (0.001, h - 0.002)]; rows = [[bm.verts.new(f(a, k, dy)) for k, dy in prof] for a in an]
    for a, b in zip(rows, rows[1:]):
        for i in range(len(prof) - 1): bm.faces.new((a[i], a[i + 1], b[i + 1], b[i]))
    for row, a in ((rows[0], an[0]), (rows[-1], an[-1])): bm.faces.new([*row, bm.verts.new(f(a, 0.001, 0))])
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces[:])
    def bake_(px, py, pz):
        a = math.atan2(pz - z, px - x); k = math.hypot(px - x, pz - z); n_ = noise.noise(Vector((px * 90, py * 90, pz * 90))); return [v * (1 + 0.3 * n_) for v in ((.55, .33, .13) if py > t + h - 0.004 else (.42, .22, .08))]
    p.append(tone(finish(bm, 'cake', 'book', smooth=False), bake_))
    for i in range(15):
        a = gap + 0.22 + (i % 9) * 0.6 if i < 9 else gap + 0.4 + (i - 9) * 0.88; k = r * (0.76 if i < 9 else 0.38); p.append(color_faces(lathe([(0, 0.008), (0.012, 0.006), (0.016, 0), (0.012, -0.005)], (x + math.cos(a) * k, t + h, z + math.sin(a) * k), 'book', segs=10, scale=(1, 1, 0.7), rot=(0, math.degrees(-a), 0)), ((.17, .035, .07), (.24, .05, .06))[i % 2]))
    p += [lathe([(0.132, 0.0), (0.134, 0.004), (0.134, 0.075), (0.12, 0.118), (0.085, 0.146), (0.035, 0.16), (0, 0.162)], (x, t, z), 'glass', segs=44), lathe([(0.006, 0), (0.006, 0.006), (0.014, 0.014), (0.015, 0.022), (0.008, 0.031), (0, 0.032)], (x, t + 0.161, z), 'brass', segs=20)]
    return p


# -------------------------------------------------------------- built-in

def carcass(x0, x1, h, d):
    """A closed cupboard behind its fronts, dark where they leave a gap; without a top."""
    return [box((x1 - x0, h - 0.135, d - 0.045), ((x0 + x1) / 2, (h - 0.135) / 2 + 0.1, 0.0225), 'cabinet', bevel=0.001, grain='y'), box((x1 - x0 - 0.003, h - 0.14, 0.004), ((x0 + x1) / 2, (h - 0.135) / 2 + 0.1, -d / 2 + 0.041), LINE, bevel=0)]


def kick(x0, x1, d): return [box((x1 - x0, 0.1, d - 0.11), ((x0 + x1) / 2, 0.05, 0.05), 'soot', bevel=0)]


def counter_n(w, h, d):
    """The long run under the window: open shelf, drawers, a farmhouse sink, cupboards."""
    X = lambda x: ITEMS['counter-n']['base'][0] - x          # from places along the wall, west to east
    F, top, y0, y1 = -d / 2 + 0.02, h - 0.036, 0.105, h - 0.042; p = []
    def span(a, b, fn, *more, gap=0.002, lo=y0, hi=y1, **kw): return fn(X(b) + gap, X(a) - gap, lo, hi, F, *more, **kw)
    # Open oak shelf at the end: baskets and pans.
    a, b = 0.10, 0.72; mid, wide = (X(a) + X(b)) / 2, b - a
    for x in (X(a) - 0.011, X(b) + 0.011): p.append(box((0.022, top - 0.0, d - 0.03), (x, top / 2, 0.005), 'cabinet', bevel=0.002, grain='y'))
    p += [box((wide - 0.044, 0.022, d - 0.05), (mid, y, 0.012), 'oak', bevel=0.002) for y in (0.111, 0.475)] + [box((wide - 0.044, top - 0.1, 0.012), (mid, (top + 0.1) / 2, d / 2 - 0.02), 'oak', bevel=0, grain='x'), box((wide - 0.044, 0.05, 0.02), (mid, top - 0.026, F + 0.01), 'cabinet', bevel=0.002)]
    p += basket((mid, 0.123, -0.03), wide - 0.09, 0.24, d - 0.16) + pose([lathe([(0, 0), (0.105, 0), (0.12, 0.01), (0.123, 0.12), (0.127, 0.125), (0.119, 0.125), (0.117, 0.02), (0, 0.012)], (0, 0, 0), 'enamel-blue', segs=40), *[tube([(s * 0.121, 0.09, -0.03), (s * 0.15, 0.092, -0.02), (s * 0.15, 0.092, 0.02), (s * 0.121, 0.09, 0.03)], 0.005, 'enamel-blue', segs=8, smooth_path=4) for s in (-1, 1)]], (mid + 0.12, 0.487, -0.02), (0, 25, 0))
    for i in range(3): p.append(pot(0.095 - i * 0.006, 0.075, (mid - 0.15, 0.487 + i * 0.026, -0.03), ('ceramic', 'enamel', 'ceramic')[i], wall=0.005, foot=0.5, segs=36))
    p += carcass(X(1.30), X(0.72), h, d) + carcass(X(4.23), X(2.30), h, d) + kick(X(4.22), X(0.72), d)
    p += span(0.72, 1.30, drawers)
    # A slot for trays and boards between the drawers and the sink.
    a, b = 1.30, 1.50; mid = (X(a) + X(b)) / 2; p += [box((0.02, top - 0.1, d - 0.035), (x, (top + 0.1) / 2, 0.0025), 'cabinet', bevel=0.002, grain='y') for x in (X(b) + 0.01,)] + [box((b - a, 0.02, d - 0.05), (mid, 0.11, 0.01), 'oak', bevel=0.002), box((b - a, top - 0.1, 0.01), (mid, (top + 0.1) / 2, 0.2), LINE, bevel=0)]
    for x, hh, t, m in ((0.055, 0.50, 0.018, 'walnut'), (0.022, 0.56, 0.02, 'oak'), (-0.012, 0.44, 0.006, 'steel'), (-0.03, 0.47, 0.006, 'steel'), (-0.058, 0.42, 0.018, 'oak')): p += pose([slab((hh, t, 0.40), (0, 0, 0), m, radius=0.03, bevel=0.002)], (mid + x, 0.121 + hh / 2, -0.07), (0, 0, 90))
    # Farmhouse sink: its white front stands before the doors.
    a, b, sx, sw = 1.50, 2.30, X(1.90), 0.79; deep, front, back = 0.225, -d / 2 - 0.012, 0.145; cz, hz = (front + back) / 2, (back - front) / 2; rim = h - 0.006
    ring = lambda i, y: [(math.copysign(abs(math.cos(t)) ** 0.13, math.cos(t)) * (sw / 2 - i) + sx, y, math.copysign(abs(math.sin(t)) ** 0.13, math.sin(t)) * (hz - i) + cz) for t in np.linspace(0, 2 * math.pi, 73)[:-1]]
    p.append(skin([ring(0.004, rim - deep - 0.02), ring(0, rim - deep - 0.012), ring(0, rim - 0.006), ring(0.005, rim), ring(0.02, rim), ring(0.026, rim - 0.006), ring(0.034, rim - deep + 0.05), ring(0.06, rim - deep + 0.012), ring(0.12, rim - deep + 0.002), ring(0.2, rim - deep)], 'sanitary')); turn_in(p[-1])
    p += [lathe([(0.042, 0), (0.04, 0.003), (0.03, 0.001), (0, 0.001)], (sx, rim - deep + 0.0015, cz), 'brass', segs=28), box((b - a, h - 0.36, d - 0.045), (sx, (h - 0.36) / 2 + 0.1, 0.0225), 'cabinet', bevel=0.001), box((b - a - 0.003, h - 0.365, 0.004), (sx, (h - 0.36) / 2 + 0.1, -d / 2 + 0.041), LINE, bevel=0)]
    for s in (-1, 1): p += shaker(sx + (0.002 if s > 0 else -0.398), sx + (0.398 if s > 0 else -0.002), y0, rim - deep - 0.026, F) + knob(sx + s * 0.035, rim - deep - 0.075, F)
    p += span(2.30, 2.90, shaker) + span(2.90, 3.60, shaker) + knob(X(2.95), h - 0.11, F)
    # A linen towel on a brass bar across the cupboard beside the sink.
    ty, tx = h - 0.115, X(2.60); p += [tube([(tx - 0.24, ty, F - 0.045), (tx + 0.24, ty, F - 0.045)], 0.006, 'brass', segs=10)] + [tube([(tx + s * 0.225, ty, F - 0.045), (tx + s * 0.225, ty, F)], 0.0045, 'brass', segs=8) for s in (-1, 1)]
    hang = lambda z, lo, hi, r=0.011: [(-(z + r + 0.001), lo), (-(z + r), (lo + ty) / 2), (-(z + r * 0.95), ty - 0.01), (-(z + r * 0.4), ty + r * 0.92), (-(z - r * 0.4), ty + r * 0.92), (-(z - r * 0.95), ty - 0.01), (-(z - r), (hi + ty) / 2), (-(z - r - 0.001), hi)]
    p += [move(o, (tx + 0.04, 0, 0)) for o in towel_over(hang(F - 0.045, h - 0.44, h - 0.50)[::-1], 0.27, 'linen-white', thick=0.005, bands=((0.035, 0.05, 'linen-rust'), (0.06, 0.066, 'linen-rust'), (0.075, 0.081, 'linen-rust')), ripple=0.005, seed=5)]
    # Stone worktop, open where the sink stands.
    q0, q1 = sx - sw / 2 + 0.006, sx + sw / 2 - 0.006
    for x0, x1, z0, z1 in ((-w / 2, q0, -d / 2, d / 2), (q1, w / 2, -d / 2, d / 2), (q0, q1, back - 0.012, d / 2)): p.append(box((x1 - x0, 0.034, z1 - z0), ((x0 + x1) / 2, h - 0.017, (z0 + z1) / 2), 'worktop', bevel=0.004))
    # Bridge tap: two feet, a bar across, a tall neck, cross handles.
    z, t = 0.225, h - 0.001
    for s in (-1, 1): p += [lathe([(0.025, 0), (0.025, 0.006), (0.015, 0.011), (0.0125, 0.03), (0.0125, 0.075), (0.017, 0.08), (0.017, 0.1), (0.012, 0.106), (0.012, 0.122), (0, 0.124)], (sx + s * 0.1, t, z), 'brass', segs=24), *[tube([(sx + s * 0.1 - 0.032 * math.cos(a), t + 0.116, z - 0.032 * math.sin(a)), (sx + s * 0.1 + 0.032 * math.cos(a), t + 0.116, z + 0.032 * math.sin(a))], [0.0055, 0.004, 0.0055], 'brass', segs=8) for a in (0.4 * s, 0.4 * s + 1.571)]]
    p += [tube([(sx - 0.1, t + 0.09, z), (sx + 0.1, t + 0.09, z)], 0.01, 'brass', segs=12), lathe([(0.016, 0), (0.018, 0.012), (0.0125, 0.026)], (sx, t + 0.092, z), 'brass', segs=20), tube([(sx, t + 0.09, z), (sx, t + 0.27, z), (sx, t + 0.345, z - 0.03), (sx, t + 0.375, z - 0.095), (sx, t + 0.345, z - 0.16), (sx, t + 0.285, z - 0.18)], 0.0105, 'brass', segs=14, smooth_path=8), lathe([(0.0125, 0), (0.014, 0.004), (0.014, 0.014), (0.011, 0.018)], (sx, t + 0.27, z - 0.181), 'brass', segs=18)]
    return p + on_counter_n(h, d, X)


def on_counter_n(h, d, X):
    b = d / 2 - 0.014; p = []          # the tiles
    # West of the window: a mixer, boards against the tiles, spoons, oils.
    p += mixer((X(0.40), h, 0.03), 158)
    p += pose([slab((0.27, 0.02, 0.42), (0, 0, 0), 'walnut', radius=0.05, grain='z'), lathe([(0.012, 0.0104), (0.012, 0.0108)], (0, 0, 0.17), LINE, segs=16)], (X(0.86), h + 0.207, b - 0.062), (-76, 0, 0)) + pose([slab((0.30, 0.018, 0.30), (0, 0, 0), 'oak', radius=0.149, corner=20, grain='z')], (X(1.0), h + 0.147, b - 0.082), (-75, 0, 0))
    p += [pot(0.052, 0.145, (X(1.16), h, 0.2), 'enamel', wall=0.005, foot=0.9, lip=0.8), tube([(X(1.16) + math.cos(a) * 0.0495, h + 0.145, 0.2 + math.sin(a) * 0.0495) for a in np.linspace(0, 2 * math.pi, 33)], 0.0026, 'ceramic-dark', segs=6, caps=False)]
    q = random.Random(8)
    for i in range(6):
        a = i * 1.05 + 0.3; c, s = math.cos(a), math.sin(a); up = 0.25 + 0.05 * (i % 3); foot, tip = Vector((X(1.16) - c * 0.02, h + 0.01, 0.2 - s * 0.02)), Vector((X(1.16) + c * 0.052, h + up, 0.2 + s * 0.045)); m = ('oak', 'walnut', 'oak', 'steel', 'oak', 'walnut')[i]
        p.append(tube([foot, tip], [0.0045, 0.0055], m, segs=8)); d_ = (tip - foot).normalized()
        if m == 'steel': p += [tube([tip + Vector((math.cos(t + k) * 0.022 * math.sin(math.pi * v), 0.085 * v, math.sin(t + k) * 0.022 * math.sin(math.pi * v))) for v in np.linspace(0, 1, 9)], 0.0009, 'steel', segs=4) for t in np.linspace(0, 3.14, 5)[:-1] for k in (0, 3.14159)]
        else: p += pose([lathe([(0, 0), (0.017, 0.012), (0.022, 0.03), (0.018, 0.052), (0, 0.062)], (0, -0.008, 0), m, segs=16, scale=(1, 1, 0.3))], tip, (0, q.uniform(0, 180), 0))
    p.append(slab((0.26, 0.012, 0.13), (X(0.74) + 0.0, h + 0.006, -0.1), 'oak', radius=0.02))
    for x, r, k, m in ((0.66, 0.03, 0.2, 'leaf'), (0.735, 0.027, 0.17, 'glass')):
        p += [lathe([(0, 0), (r, 0), (r + 0.001, 0.004), (r, k * 0.6), (r * 0.42, k * 0.78), (r * 0.36, k), (r * 0.44, k + 0.004), (0, k + 0.004)], (X(x), h + 0.012, -0.1), m, segs=24), lathe([(r * 0.3, 0), (r * 0.36, 0.016), (0, 0.018)], (X(x), h + 0.015 + k, -0.1), 'oak', segs=14)]
        if m == 'glass': p.append(color_faces(lathe([(0, 0.004), (r - 0.003, 0.004), (r - 0.003, k * 0.55), (0, k * 0.55)], (X(x), h + 0.012, -0.1), 'book', segs=18), (.55, .36, .06)))
    p += [lathe([(0, 0), (0.024, 0), (0.026, 0.01), (0.016, 0.045), (0.014, 0.085), (0.02, 0.105), (0.019, 0.115), (0.01, 0.123), (0.0145, 0.136), (0.008, 0.149), (0, 0.151)], (X(0.80), h + 0.012, -0.1), 'walnut', segs=22), pot(0.024, 0.036, (X(0.845), h + 0.012, -0.075), 'ceramic', wall=0.004, foot=0.7, segs=22)]
    # Right of the sink: soap and brush on a dish, folded cloths.
    x = X(2.42); p += [slab((0.2, 0.01, 0.1), (x, h + 0.005, 0.2), 'ceramic', radius=0.03), lathe([(0, 0), (0.03, 0), (0.031, 0.1), (0.02, 0.125), (0.011, 0.13), (0.011, 0.15), (0, 0.151)], (x + 0.05, h + 0.01, 0.2), 'amber', segs=28), tube([(x + 0.05, h + 0.16, 0.2), (x + 0.05, h + 0.185, 0.2), (x + 0.05, h + 0.185, 0.165)], 0.0035, 'brass', segs=8)]
    p += pose([lathe([(0, 0.0), (0.028, 0.0), (0.03, 0.014), (0.018, 0.022), (0.008, 0.034), (0, 0.036)], (0, 0.012, 0), 'oak', segs=20), lathe([(0.026, 0), (0.03, 0.014), (0, 0.014)], (0, 0, 0), 'linen-sand', segs=20), tube([(0, 0.04, 0), (0.01, 0.052, 0.0), (0.055, 0.07, 0)], [0.006, 0.007], 'oak', segs=8)], (x - 0.045, h + 0.01, 0.195), (0, 150, 0))
    # Under the shelves: glass jars, a teapot, the cookbook on its stand; a crock for bread in the corner.
    for x, r, k, c, l in ((2.80, 0.052, 0.25, (.74, .58, .30), 0.88), (2.915, 0.052, 0.20, (.80, .76, .66), 0.7), (3.03, 0.048, 0.155, (.34, .16, .07), 0.75), (3.135, 0.044, 0.12, (.16, .08, .04), 0.8)): p += glass_jar((X(x), h, 0.2), r, k, c, l)
    p += pose(cookbook(), (X(3.36), h, 0.12), (0, -12, 0))
    p += [lathe([(0, 0), (0.125, 0), (0.132, 0.008), (0.136, 0.19), (0.13, 0.2), (0.122, 0.2)], (X(3.90), h, 0.1), 'enamel', segs=48), lathe([(0.138, 0), (0.138, 0.014), (0.12, 0.026), (0.03, 0.034), (0, 0.034)], (X(3.90), h + 0.196, 0.1), 'oak', segs=40), lathe([(0.012, 0), (0.017, 0.012), (0.012, 0.024), (0, 0.026)], (X(3.90), h + 0.229, 0.1), 'brass', segs=18), *[tube([(X(3.90) + math.cos(a) * 0.1345, h + y, 0.1 + math.sin(a) * 0.1345) for a in np.linspace(0, 2 * math.pi, 49)], 0.0022, 'ceramic-dark', segs=6, caps=False) for y in (0.02, 0.186)]]
    return p


def mixer(at, turn):
    """A stand mixer in cream enamel, its steel bowl under the head."""
    e = 'enamel'; p = [loft([(0.1, 0.165, 0), (0.105, 0.17, 0.006), (0.102, 0.166, 0.026), (0.08, 0.14, 0.036), (0, 0, 0.037)], (0, 0, 0), e, segs=44, power=3.2), loft([(0.052, 0.05, 0), (0.046, 0.042, 0.06), (0.044, 0.04, 0.17), (0.05, 0.05, 0.22)], (0, 0.03, 0.105), e, segs=32, power=2.8)]
    head = loft([(0, 0, -0.165), (0.03, 0.03, -0.162), (0.052, 0.05, -0.14), (0.064, 0.06, -0.08), (0.066, 0.062, 0.02), (0.06, 0.058, 0.1), (0.04, 0.042, 0.145), (0.02, 0.02, 0.158), (0, 0, 0.16)], (0, 0, 0), e, segs=36, power=2.4); p += pose([head], (0, 0.285, 0.0), (-90, 0, 0))
    p += [tube([(math.copysign(0.0665, s), 0.285, z) for z in (-0.12, 0.13)], 0.0035, 'steel', segs=6) for s in (-1, 1)] + [lathe([(0.021, 0), (0.021, 0.012), (0.012, 0.016), (0, 0.016)], (0, 0.288, -0.16), 'steel', segs=22, rot=(-90, 0, 0)), lathe([(0.03, 0), (0.026, -0.022), (0.009, -0.026), (0.008, -0.05)], (0, 0.232, -0.085), 'steel', segs=22), lathe([(0.012, 0), (0.014, 0.012), (0, 0.016)], (0.062, 0.26, 0.05), 'black-metal', segs=14, rot=(0, 0, -90))]
    p += [lathe([(0, 0), (0.05, 0), (0.052, 0.01), (0.06, 0.02), (0.095, 0.07), (0.106, 0.13), (0.108, 0.152), (0.111, 0.154), (0.105, 0.154), (0.102, 0.13), (0.09, 0.07), (0.05, 0.022), (0, 0.02)], (0, 0.036, -0.075), 'steel', segs=44), tube([(0.103, 0.15, -0.075), (0.15, 0.155, -0.075), (0.155, 0.105, -0.075), (0.105, 0.09, -0.075)], 0.0045, 'steel', segs=8, smooth_path=6)]
    return pose(p, at, (0, turn, 0))


def cookbook():
    """Open on a little oak easel, front toward -z."""
    page = open_book((0, 0, 0), 0); page += [color_faces(box((0.11, 0.0008, 0.075), (0.079, 0.0195, 0.055), 'book', bevel=0), (.58, .30, .13))]
    p = pose(page, (0, 0.135, -0.004), (-64, 0, 0)) + pose([box((0.30, 0.012, 0.23), (0, -0.007, 0), 'oak', bevel=0.003), box((0.30, 0.03, 0.012), (0, 0.008, -0.118), 'oak', bevel=0.003)], (0, 0.135, -0.004), (-64, 0, 0))
    return p + [box((0.025, 0.2, 0.012), (0, 0.093, 0.085), 'oak', rot=(14, 0, 0), bevel=0.002)]


def hob_pot(at, mat='enamel-rust'):
    r = 0.118; p = [lathe([(0, 0), (r * 0.9, 0), (r, 0.012), (r + 0.003, 0.1), (r + 0.005, 0.108), (r - 0.002, 0.11)], at, mat, segs=44), lathe([(r + 0.004, 0), (r + 0.003, 0.008), (r * 0.8, 0.022), (r * 0.3, 0.032), (0, 0.034)], (at[0], at[1] + 0.109, at[2]), mat, segs=44), lathe([(0.008, 0), (0.008, 0.01), (0.018, 0.016), (0.018, 0.026), (0.01, 0.031), (0, 0.032)], (at[0], at[1] + 0.141, at[2]), 'brass', segs=20)]
    return p + [tube([(at[0] + s * r, at[1] + 0.085, at[2] - 0.036), (at[0] + s * (r + 0.036), at[1] + 0.088, at[2] - 0.024), (at[0] + s * (r + 0.036), at[1] + 0.088, at[2] + 0.024), (at[0] + s * r, at[1] + 0.085, at[2] + 0.036)], 0.0065, mat, segs=8, smooth_path=5) for s in (-1, 1)]


HOB, GRATE = -0.70, 0.030        # middle of the range along counter-e, and how high its grates stand above the worktop: src/world/Household.ts puts the kettle there


def range_cooker(x, h, d, w=0.6):
    """Cream enamel, brass knobs and rail, cast-iron grates."""
    F = -d / 2 + 0.012; e = 'enamel'; p = [box((w - 0.004, h - 0.09, d - 0.05), (x, (h - 0.09) / 2 + 0.085, 0.025), e, bevel=0.003), box((w - 0.05, 0.085, d - 0.12), (x, 0.043, 0.04), 'soot', bevel=0)] + [lathe([(0.017, 0), (0.017, 0.085)], (x + s * (w / 2 - 0.04), 0, z), 'black-metal', segs=14) for s in (-1, 1) for z in (-d / 2 + 0.06, d / 2 - 0.05)]
    p += [skin([[(px + x, py, F + dz) for px, py in rounded(-w / 2 + 0.004, w / 2 - 0.004, y0, y1, 0.012, 0.012, i)] for i, dz in ((0, 0.03), (0, 0.004), (0.004, 0))], e) for y0, y1 in ((h - 0.125, h - 0.02), (0.255, h - 0.135), (0.095, 0.245))]
    # The oven's window in a brass frame, a clock, five knobs.
    y0, y1 = 0.335, 0.585; p += [skin([[(px + x, py, F + dz) for px, py in rounded(-0.2, 0.2, y0, y1, 0.03, 0.03, i)] for i, dz in ((-0.006, 0.0), (-0.004, -0.003), (0.002, -0.003), (0.004, 0.0))], 'brass', cap=False), skin([[(px + x, py, F - 0.0005) for px, py in rounded(-0.2, 0.2, y0, y1, 0.03, 0.03, i)] for i in (0.002, 0.03)], 'ceramic-dark')]
    for k, dx in enumerate((-0.235, -0.155, 0.075, 0.155, 0.235)): p += [lathe([(0.024, 0), (0.024, 0.003), (0.0185, 0.004), (0.0175, 0.022), (0.015, 0.025), (0, 0.025)], (x + dx, h - 0.073, F), 'brass', segs=26, rot=(-90, 0, 0)), box((0.003, 0.014, 0.002), (x + dx, h - 0.066, F - 0.0255), 'soot', bevel=0)]
    p += [lathe([(0.034, 0), (0.034, 0.005), (0.029, 0.006)], (x - 0.045, h - 0.073, F), 'brass', segs=36, rot=(-90, 0, 0)), turn_in(lathe([(0.0295, 0), (0, 0)], (x - 0.045, h - 0.073, F - 0.0045), 'paper', segs=32, rot=(-90, 0, 0))), box((0.0024, 0.02, 0.001), (x - 0.045, h - 0.064, F - 0.0055), 'soot', bevel=0), box((0.013, 0.0024, 0.001), (x - 0.0395, h - 0.073, F - 0.0055), 'soot', bevel=0)]
    ry, rz = h - 0.172, F - 0.042
    for y, half in ((ry, 0.26), (0.205, 0.12)): p += [tube([(x - half, y, rz if half > 0.2 else F - 0.028), (x + half, y, rz if half > 0.2 else F - 0.028)], 0.008 if half > 0.2 else 0.006, 'brass', segs=12)] + [tube([(x + s * (half - 0.02), y, rz if half > 0.2 else F - 0.028), (x + s * (half - 0.02), y, F)], 0.006, 'brass', segs=10) for s in (-1, 1)]
    way = [(-(rz + 0.013), h - 0.50), (-(rz + 0.012), h - 0.33), (-(rz + 0.011), ry - 0.01), (-(rz + 0.005), ry + 0.0115), (-(rz - 0.005), ry + 0.0115), (-(rz - 0.012), ry - 0.01), (-(rz - 0.013), h - 0.36), (-(rz - 0.014), h - 0.57)]
    p += [move(o, (x + 0.09, 0, 0)) for o in towel_over(way[::-1], 0.25, 'linen-white', thick=0.005, bands=((0.03, 0.04, 'linen-green'), (0.052, 0.076, 'linen-green'), (0.088, 0.098, 'linen-green')), ripple=0.005, seed=9)]
    # The top: enamel tray, four burners, two grates.
    t = h + 0.001; p += [slab((w, 0.014, d - 0.02), (x, h - 0.003, 0.004), e, radius=0.012, bevel=0.004), slab((w - 0.05, 0.003, d - 0.09), (x, t + 0.0035, 0.0), 'black-metal', radius=0.02, bevel=0.001)]
    for dx in (-0.14, 0.14):
        for z, r in ((0.115, 0.036), (-0.14, 0.03 if dx < 0 else 0.04)): p += [lathe([(r + 0.012, 0), (r + 0.01, 0.006), (r, 0.009)], (x + dx, t + 0.004, z), 'steel', segs=28), lathe([(r, 0), (r + 0.002, 0.004), (r - 0.002, 0.01), (0, 0.011)], (x + dx, t + 0.012, z), 'soot', segs=28)]
        g = h + GRATE - 0.005; x0, x1, z0, z1 = x + dx - 0.13, x + dx + 0.13, -0.265, 0.25; bar = lambda pts: tube(pts, 0.0052, 'black-metal', segs=6)
        p.append(bar([(x0, g, z0), (x1, g, z0), (x1, g, z1), (x0, g, z1), (x0, g, z0)])); p.append(bar([(x0, g, -0.01), (x1, g, -0.01)]))
        for z in (0.115, -0.14): p += [bar([(x + dx + s * 0.13, g, z), (x + dx + s * 0.03, g, z)]) for s in (-1, 1)] + [bar([(x + dx, g, z + s * (0.125)), (x + dx, g, z + s * 0.03)]) for s in (-1, 1)]
        p += [bar([(a, g, b), (a, t + 0.004, b)]) for a in (x0, x1) for b in (z0, z1)]
    return p + hob_pot((x - 0.14, h + GRATE, 0.115))


def counter_e(w, h, d):
    F, y0, y1 = -d / 2 + 0.02, 0.105, h - 0.042; a, b = HOB - 0.302, HOB + 0.302
    p = range_cooker(HOB, h, d) + carcass(b, w / 2, h, d) + kick(b, w / 2, d) + [box((a + w / 2, h - 0.036, d - 0.02), ((a - w / 2) / 2, (h - 0.036) / 2, 0.01), 'cabinet', bevel=0.002, grain='y'), box((a + w / 2, 0.034, d), ((a - w / 2) / 2, h - 0.017, 0), 'worktop', bevel=0.003), box((w / 2 - b, 0.034, d), ((b + w / 2) / 2, h - 0.017, 0), 'worktop', bevel=0.004)]
    p += drawers(b + 0.002, 0.268, y0, y1, F) + shaker(0.272, 0.664, y0, y1, F) + shaker(0.668, w / 2 - 0.004, y0, y1, F) + knob(0.63, h - 0.11, F) + knob(0.70, h - 0.11, F)
    # Salt by the stove, a board with garlic and a knife, a bowl of eggs; the middle stays free for the cup (src/world/Household.ts).
    p += [pot(0.05, 0.062, (-0.31, h, 0.2), 'terracotta', wall=0.006, foot=0.85, segs=32), lathe([(0.052, 0), (0.05, 0.01), (0.012, 0.014), (0.012, 0.026), (0, 0.03)], (-0.31, h + 0.062, 0.2), 'oak', segs=28)]
    p += [slab((0.36, 0.022, 0.24), (0.22, h + 0.011, -0.02), 'oak', radius=0.025, rot=5)]
    for x, z, s in ((0.13, 0.03, 1.0), (0.185, 0.055, 0.9)): p.append(tone(lathe([(0, 0.002), (0.014, 0), (0.026, 0.014), (0.022, 0.03), (0.006, 0.046), (0.004, 0.062), (0, 0.063)], (x, h + 0.022, z), 'book', segs=18, scale=(s, s, s)), lambda px, py, pz: [v * (0.9 + 0.1 * math.sin(math.atan2(pz - z, px - x) * 8)) for v in (.78, .72, .64)]))
    p += ripe('tomato', (0.30, h + 0.022, 0.04), 3) + ripe('tomato', (0.365, h + 0.022, 0.01), 4) + [box((0.19, 0.0016, 0.026), (0.20, h + 0.0235, -0.07), 'steel', bevel=0.0004, rot=(0, 6, 0)), slab((0.11, 0.014, 0.022), (0.347, h + 0.03, -0.087), 'walnut', radius=0.008, rot=6)]
    p += [pot(0.095, 0.06, (0.60, h, 0.12), 'enamel-blue', wall=0.005, foot=0.5, segs=36)]
    for i in range(6): a_ = i * 1.05; p += ripe('egg', (0.60 + math.cos(a_) * 0.045 * (i > 0), h + (0.022 if i else 0.045), 0.12 + math.sin(a_) * 0.045 * (i > 0)), 30 + i, (80 + i * 7, i * 67, 0))
    return p


def hood(x, up, back, w=0.62):
    """Plastered like the walls: wide over the stove, an oak band round its foot, drawn in to a flue that ends at the ceiling."""
    def ring(half, deep, y): return [(x - half, y, back), (x - half, y, back - deep), (x + half, y, back - deep), (x + half, y, back)]
    bm = bmesh.new(); rows = [[bm.verts.new(c) for c in ring(*r)] for r in ((w / 2 - 0.012, 0.448, 0.20), (w / 2 - 0.016, 0.444, 0.235), *[(w / 2 - 0.016 - (w / 2 - 0.196) * t ** 0.75, 0.444 - 0.102 * t ** 0.75, 0.235 + 0.47 * t) for t in np.linspace(0.08, 1, 9)], (0.18, 0.342, up))]
    for a, b in zip(rows, rows[1:]):
        for k in range(3): bm.faces.new((a[k], a[k + 1], b[k + 1], b[k]))
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces[:])
    if min(bm.faces, key=lambda f: f.calc_center_median().z).normal.z > 0: bmesh.ops.reverse_faces(bm, faces=bm.faces[:])
    from things import led
    p = [finish(bm, 'hood', 'plaster', smooth=False), box((w, 0.085, 0.46), (x, 0.165, back - 0.23), 'oak', bevel=0.004), box((w - 0.05, 0.004, 0.40), (x, 0.121, back - 0.225), 'steel', bevel=0.001), box((w + 0.012, 0.014, 0.466), (x, 0.213, back - 0.233), 'oak', bevel=0.004)] + led(0.3, (x, 0.1145, back - 0.33))
    return p


def plate_stack(at, n, r=0.12, mat='ceramic'): return [lathe([(0, 0), (r * 0.58, 0), (r, 0.014), (r - 0.002, 0.016), (r * 0.58, 0.004), (0, 0.004)], (at[0], at[1] + i * 0.0075, at[2]), mat, segs=36) for i in range(n)]


def leaning_plate(at, r, mat, lean=77): return pose([lathe([(0, 0), (r * 0.62, 0), (r, 0.012), (r - 0.002, 0.015), (r * 0.62, 0.0045), (0, 0.0045)], (0, 0, 0), mat, segs=40)], (at[0], at[1] + r * math.sin(math.radians(lean)), at[2]), (-lean, 0, 0))


def teapot(at, turn=0, mat='enamel-rust'):
    p = [lathe([(0, 0), (0.05, 0), (0.054, 0.006), (0.078, 0.045), (0.074, 0.085), (0.042, 0.112), (0.036, 0.114)], (0, 0, 0), mat, segs=36), lathe([(0.042, 0), (0.038, 0.01), (0.014, 0.018), (0.008, 0.024), (0.013, 0.034), (0, 0.04)], (0, 0.112, 0), mat, segs=30)]
    p += [tube([(0.066, 0.04, 0), (0.1, 0.06, 0), (0.118, 0.1, 0), (0.138, 0.118, 0)], [0.017, 0.012, 0.0085, 0.0075], mat, segs=12, smooth_path=5), tube([(-0.066, 0.09, 0), (-0.115, 0.105, 0), (-0.125, 0.06, 0), (-0.074, 0.032, 0)], 0.0065, mat, segs=8, smooth_path=6)]
    return pose(p, at, (0, turn, 0))


def uppers_e(w, h, d):
    """Hood over the stove, then two oak shelves that meet the ones on the north wall, a brass rail with pans below them."""
    back = d / 2; X = lambda z: ITEMS['uppers-e']['base'][2] - z; stove = X(-2.365); p = hood(stove, h, back)
    x0, x1, dz, deep = stove + 0.36, X(-4.512), back - 0.12, 0.24
    from things import led
    for y in (0.05, 0.44):
        p.append(box((x1 - x0, 0.034, deep), ((x0 + x1) / 2, y, dz), 'oak', bevel=0.004))
        for x in (x0 + 0.14, (x0 + x1) / 2 + 0.1): p += [tube([(x, y - 0.018, back - deep + 0.03), (x, y - 0.03, back - 0.07), (x, y - 0.1, back - 0.012), (x, y - 0.15, back - 0.008)], 0.006, 'brass', segs=8, smooth_path=5), box((0.02, 0.16, 0.006), (x, y - 0.1, back - 0.004), 'brass', bevel=0.002)]
    p += led(x1 - x0 - 0.3, ((x0 + x1) / 2, 0.028, back - deep + 0.03))
    lo, hi = 0.067, 0.457
    # Below: plates upright and stacked, mugs, a teapot, bowls.
    p += plate_stack((x0 + 0.15, lo, dz), 6) + [pot(0.07, 0.055, (x0 + 0.15, lo + 0.055 + i * 0.02, dz), 'ceramic', foot=0.5) for i in range(3)]
    for dx, out, r, m in ((0.36, 0.035, 0.12, 'ceramic'), (0.56, 0.035, 0.12, 'enamel'), (0.46, 0.075, 0.088, 'enamel-blue')): p += leaning_plate((x0 + dx, lo, back - out - r * 0.21), r, m, 78)
    p += teapot((x0 + 0.76, lo, dz), 200)
    for i in range(4): p += mug((x0 + 0.95 + i * 0.105, lo, dz - 0.02 + 0.035 * (i % 2)), ('ceramic', 'enamel-blue', 'enamel-rust', 'ceramic-dark')[i], turn=200 + i * 40, drink=False)
    p += [pot(0.085 - 0.007 * i, 0.07, (x0 + 1.42, lo + i * 0.024, dz), ('ceramic-dark', 'ceramic', 'ceramic')[i], foot=0.5) for i in range(3)]
    # Above: baskets, jars, cookbooks, a plant that hangs down, copper.
    p += trailing((x0 + 0.13, hi, dz + 0.01), seed=4, reach=0.42, n=9) + row_of_books(x0 + 0.28, x0 + 0.62, hi, back - deep + 0.03, 0.25)
    for i, (r, k, c) in enumerate(((0.05, 0.19, (.72, .62, .42)), (0.046, 0.15, (.48, .30, .10)), (0.042, 0.12, (.30, .05, .03)))): p += glass_jar((x0 + 0.72 + i * 0.11, hi, dz), r, k, c, 0.8, lid='steel' if i == 2 else 'oak')
    p += pose(saucepan(0.095, 0.095, 0.15), (x0 + 1.10, hi, dz), (0, 20, 0)) + basket((x0 + 1.38, hi, dz), 0.26, 0.17, 0.2)
    # The rail.
    y, z = -0.085, back - 0.05; r0, r1 = x0 + 0.02, x0 + 0.98; p += [tube([(r0, y, z), (r1, y, z)], 0.0055, 'brass', segs=10)] + [tube([(x, y, z), (x, y, back)], 0.0045, 'brass', segs=8) for x in (r0 + 0.04, r1 - 0.04)] + [lathe([(0.014, 0), (0.014, 0.006), (0, 0.007)], (x, y, back), 'brass', segs=16, rot=(-90, 0, 0)) for x in (r0 + 0.04, r1 - 0.04)]
    hook = lambda x, l=0.045: tube([(x, y + 0.004, z + 0.007), (x, y + 0.0075, z), (x, y + 0.002, z - 0.0075), (x, y - l * 0.6, z - 0.006), (x, y - l, z - 0.002), (x, y - l - 0.004, z - 0.01), (x, y - l + 0.007, z - 0.014)], 0.0021, 'brass', segs=6, smooth_path=4)
    for i, (dx, r, k, g) in enumerate(((0.14, 0.085, 0.05, 0.13), (0.33, 0.07, 0.05, 0.12), (0.49, 0.056, 0.045, 0.105))):
        x = x0 + dx; p.append(hook(x))
        p += hang_pan(saucepan(r, k, g), (x, y - 0.045, z - 0.006), r + g + 0.012, k * 0.8 + 0.016)
    for i, (dx, m) in enumerate(((0.63, 'ladle'), (0.71, 'turner'), (0.79, 'skimmer'), (0.88, 'sieve'))): p.append(hook(x0 + dx, 0.03)); p += tool(m, (x0 + dx, y - 0.03, z - 0.006))
    return p


def hang_pan(parts, ring, long, high):
    """A pan by the ring of its handle on a hook: the handle upright, its bottom toward the room."""
    m = Matrix.Translation(V(*ring)) @ Matrix(((0, 1, 0, 0), (0, 0, 1, 0), (1, 0, 0, 0), (0, 0, 0, 1))) @ Matrix.Translation(Vector((-long, 0, -high)))
    for o in (parts := flat(parts)): o.data.transform(m)
    return parts


def tool(kind, at):
    x, y, z = at; s = 'steel'; p = [tube([(x, y, z), (x, y - 0.012, z), (x, y - 0.2, z + 0.004)], [0.0035, 0.004, 0.003], s, segs=8), tube([(x + 0.007 * math.cos(a), y + 0.004 + 0.007 * math.sin(a), z) for a in np.linspace(0, 6.283, 13)], 0.0016, s, segs=5, caps=False)]
    if kind == 'ladle': p += pose([lathe([(0, 0), (0.024, 0.004), (0.038, 0.022), (0.04, 0.036), (0.0385, 0.036), (0.0365, 0.022), (0, 0.002)], (0, 0, 0), s, segs=26)], (x, y - 0.232, z - 0.02), (0, 0, 0))
    elif kind == 'turner': p.append(box((0.075, 0.10, 0.0016), (x, y - 0.245, z + 0.004), s, bevel=0.0005))
    elif kind == 'skimmer': p += pose([lathe([(0, 0), (0.05, 0.006), (0.052, 0.008), (0, 0.002)], (0, 0, 0), s, segs=30)], (x, y - 0.245, z + 0.0), (90, 0, 0))
    else: p += [tube([(x + 0.042 * math.cos(a), y - 0.24 + 0.042 * math.sin(a), z) for a in np.linspace(0, 6.283, 31)], 0.003, s, segs=6, caps=False)] + pose([lathe([(0, 0.0), (0.024, 0.006), (0.038, 0.022), (0.042, 0.04)], (0, 0, 0), 'brass', segs=26)], (x, y - 0.24, z - 0.04), (90, 0, 0))
    return p


# --------------------------------------------------------------- walls (layout coordinates)

def walls():
    """What hangs on the north wall and stands on its ledges, and on top of the fridge."""
    from things import led
    f, wall = F1, Z0; p = []; east = HX0
    # Shelves right of the window, level with those round the corner.
    x0, x1 = 2.74, east - 0.002
    for y in (f + 1.55, f + 1.94):
        p.append(box((x1 - x0, 0.034, 0.24), ((x0 + x1) / 2, y, wall + 0.12), 'oak', bevel=0.004))
        for x in (x0 + 0.14, x0 + 0.86): p += [tube([(x, y - 0.018, wall + 0.21), (x, y - 0.03, wall + 0.07), (x, y - 0.1, wall + 0.012), (x, y - 0.15, wall + 0.008)], 0.006, 'brass', segs=8, smooth_path=5), box((0.02, 0.16, 0.006), (x, y - 0.1, wall + 0.004), 'brass', bevel=0.002)]
    p += led(x1 - x0 - 0.5, ((x0 + x1) / 2 - 0.1, f + 1.528, wall + 0.2))
    lo, hi, z = f + 1.567, f + 1.957, wall + 0.12
    p += herbs_in((2.86, lo, z)) + plate_stack((3.10, lo, z), 5, 0.1, 'enamel-blue') + [pot(0.062, 0.05, (3.10, lo + 0.045 + i * 0.018, z), 'ceramic', foot=0.5) for i in range(3)]
    p += pose(jug((0, 0, 0), 0.06, 0.2), (3.31, lo, z), (0, 215, 0))
    for i, (r, k, c) in enumerate(((0.046, 0.15, (.62, .40, .16)), (0.042, 0.12, (.22, .28, .08)), (0.042, 0.10, (.50, .14, .05)))): p += glass_jar((3.46 + i * 0.105, lo, z), r, k, c, 0.75)
    p += pose([lathe([(0, 0), (0.07, 0), (0.105, 0.05), (0.11, 0.1), (0.106, 0.1), (0.098, 0.05), (0.066, 0.008), (0, 0.006)], (0, 0, 0), 'copper', segs=40)], (3.95, lo, z))
    # Upper board: a picture leaning on the wall, a big jug, a plant hanging over the corner.
    p += picture((2.99, hi, wall + 0.075), 0.34, 0.27, [(.70, .62, .50), (.60, .44, .31), (.44, .27, .17), (.27, .16, .11), (.14, .09, .07)], lean=8, turn=180, seed=31) + [lathe([(0, 0), (0.05, 0), (0.075, 0.06), (0.07, 0.13), (0.035, 0.19), (0.04, 0.22), (0.034, 0.22), (0.028, 0.19)], (3.28, hi, z), 'ceramic', segs=36)]
    p += sum([book((3.50, hi + (0, 0.03, 0.054)[i], z), 0.17 - 0.008 * i, 0.22 - 0.012 * i, t, BOOK[k], rot=(0, r, 0)) for i, (t, k, r) in enumerate(((0.03, 6, 92), (0.024, 2, 83), (0.028, 9, 97)))], [])
    p += [pot(0.04, 0.045, (3.50, hi + 0.082, z), 'enamel-rust', wall=0.004, foot=0.6)] + trailing((3.80, hi, z + 0.005), r=0.06, h=0.11, seed=11, reach=0.34, n=9, over=(0, 1), mat='ceramic')
    # Hooks under the lower board with cups.
    for i in range(3):
        x = x0 + 0.32 + i * 0.13; y = f + 1.533; p.append(tube([(x, y, wall + 0.15), (x, y - 0.018, wall + 0.15), (x, y - 0.03, wall + 0.156), (x, y - 0.034, wall + 0.166), (x, y - 0.026, wall + 0.174)], 0.002, 'brass', segs=6, smooth_path=4))
        p += hang_mug((x, y - 0.034, wall + 0.166), ('enamel-rust', 'ceramic', 'enamel-blue')[i], (12, -8, 5)[i])
    # Left of the window: a peg rail with apron, mitt, garlic, lavender; the clock above.
    y = f + 1.70; p.append(box((0.92, 0.075, 0.018), (0.64, y, wall + 0.0095), 'oak', bevel=0.004)); pegs = [0.26, 0.45, 0.64, 0.83, 1.02]
    for x in pegs: p.append(tube([(x, y - 0.004, wall + 0.015), (x, y + 0.012, wall + 0.07)], [0.007, 0.010], 'walnut', segs=12))
    p += apron((pegs[0] + 0.02, y, wall)) + dried((pegs[2], y - 0.02, wall + 0.045)) + garlic((pegs[3], y - 0.01, wall + 0.05)) + mitt((pegs[4], y, wall + 0.035))
    c, r, q = (0.64, f + 2.10, wall + 0.0), 0.15, -1
    p += [lathe([(r, 0), (r + 0.004, 0.01), (r, 0.032), (r - 0.012, 0.036), (r - 0.016, 0.026)], c, 'walnut', segs=56, rot=(90, 0, 0)), lathe([(r - 0.014, 0.022), (0, 0.022)], c, 'paper', segs=48, rot=(90, 0, 0))]
    for k in range(12): a = math.radians(30 * k); l = 0.02 if k % 3 == 0 else 0.011; p.append(pose([box((0.0035, l, 0.001), (0, r - 0.03 - l / 2, 0), 'soot', bevel=0)], (c[0], c[1], wall + 0.0228), (0, 0, math.degrees(a))))
    for a, l, t in ((-54, 0.066, 0.0055), (60, 0.1, 0.0038)): p.append(pose([box((t, l, 0.001), (0, l / 2 - 0.012, 0), 'soot', bevel=0)], (c[0], c[1], wall + 0.0245), (0, 0, -a)))
    p.append(lathe([(0.006, 0), (0.005, 0.004), (0, 0.005)], (c[0], c[1], wall + 0.024), 'brass', segs=14, rot=(90, 0, 0)))
    # The window: pots of herbs on its board, a short linen valance on a brass rod.
    sill = f + 1.1 + 0.0155
    for x, k, seed in ((1.36, 'basil', 3), (1.50, 'thyme', 5), (2.32, 'chives', 7), (2.46, 'basil', 9)): p += herb((x, sill, wall - 0.035), k, seed=seed)
    p += valance(1.9, f + 2.06, wall, 1.62)
    # On top of the fridge.
    fr = ITEMS['fridge']; x, z, y = fr['base'][0] + 0.03, fr['base'][2], fr['base'][1] + 1.885
    return p + basket((x, y, z - 0.10), 0.36, 0.19, 0.3) + [move(o, (x + 0.02, y, z + 0.19)) for o in book((0, 0, 0), 0.2, 0.27, 0.03, BOOK[10], rot=(0, 8, 0)) + book((0, 0.03, 0), 0.18, 0.25, 0.024, BOOK[8], rot=(0, -6, 0)) + book((0, 0.054, 0), 0.17, 0.24, 0.03, BOOK[3], rot=(0, 3, 0))] + [pot(0.05, 0.07, (x + 0.02, y + 0.084, z + 0.19), 'terracotta', wall=0.005, foot=0.7)]


def herbs_in(at): return jug(at, 0.05, 0.14, 'ceramic', 30) + sum([sprig((at[0], at[1] + 0.09, at[2]), 0.2 + 0.03 * (i % 3), 300 + i, leaves=8, size=0.03, lean=0.32) for i in range(5)], [])


def hang_mug(at, mat, tilt):
    """By its handle: mouth to one side."""
    r, h = 0.036, 0.075; m = Matrix.Translation(V(*at)) @ Matrix.Rotation(math.radians(tilt), 4, 'Z') @ Matrix.Rotation(math.radians(-90), 4, 'Y') @ Matrix.Rotation(math.radians(24), 4, 'Y') @ Matrix.Translation(Vector((-(r + 0.02), 0, -h * 0.52)))
    parts = mug((0, 0, 0), mat, r=r, h=h, drink=False)
    for o in parts: o.data.transform(m)
    return parts


def apron(at):
    """Hanging by its neck strap in loose folds, front toward +z."""
    x, y, z = at; n, m = 26, 22; hang = []
    for i in range(m + 1):
        t = i / m; row = []; half = 0.075 + 0.085 * min(1, t / 0.38) ** 1.6; yy = y - 0.13 - 0.52 * t
        for j in range(n + 1):
            u = j / n * 2 - 1; deep = (0.012 + 0.02 * t) * math.sin(u * 7.5 + 0.6 * math.sin(t * 3)); row.append(Vector((x + u * half * (1 - 0.06 * t) + 0.008 * math.sin(t * 4), yy + 0.012 * (1 - u * u) * (1 - t), z + 0.05 + deep + 0.006 * math.sin(u * 17 + t * 2))))
        hang.append(row)
    p = two_skins(hang, _long(hang), 0.34, 'linen-green', 0.004, hems=True)
    p += [tube([(x + s * 0.07, y - 0.13, z + 0.05), (x + s * 0.045, y - 0.05, z + 0.055), (x + s * 0.008, y + 0.016, z + 0.055)], 0.0045, 'linen-sand', segs=6, smooth_path=5) for s in (-1, 1)]
    pocket = [[Vector((x + u * 0.075, y - 0.42 - 0.1 * v, z + 0.068 + 0.026 * math.cos(u * 1.4))) for u in np.linspace(-1, 1, 9)] for v in np.linspace(0, 1, 5)]
    return p + two_skins(pocket, _long(pocket), 0.15, 'linen-sand', 0.003, hems=True)


def _long(rows):
    out = [0.0]; k = len(rows[0]) // 2
    for a, b in zip(rows, rows[1:]): out.append(out[-1] + (b[k] - a[k]).length)
    return out


def dried(at):
    """A bunch of dried lavender, heads down."""
    q = random.Random(4); x, y, z = at; p = [tube([(x, y + 0.03, z), (x, y - 0.03, z)], 0.0018, 'cord', segs=5), lathe([(0.013, 0), (0.016, 0.009), (0.013, 0.018)], (x, y - 0.075, z), 'linen-sand', segs=16)]; bm = bmesh.new()
    for i in range(26):
        a, k = q.uniform(0, 6.28), math.sqrt(q.random()); l = q.uniform(0.2, 0.27); tip = Vector((x + math.cos(a) * k * 0.05, y - 0.03 - l, z + math.sin(a) * k * 0.03)); neck = Vector((x + math.cos(a) * k * 0.01, y - 0.065, z + math.sin(a) * k * 0.01)); p.append(tube([(x - math.cos(a) * k * 0.016, y - 0.028, z), neck, tip], 0.0009, 'wicker', segs=4))
        d = (tip - neck).normalized()
        for v in range(9):
            c = tip - d * 0.0065 * v; s = 0.0052 * (1 - abs(v - 5) / 9); ring = [bm.verts.new(c + Vector((math.cos(t + v), 0.35, math.sin(t + v))) * s) for t in (0, 1.57, 3.14, 4.71)]; bm.faces.new(ring); low = bm.verts.new(c + d * s * 1.6)
            for m in range(4): bm.faces.new((ring[m], ring[(m + 1) % 4], low))
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces[:])
    return p + [color_faces(finish(bm, 'lavender', 'book', smooth=False), (.24, .19, .36))]


def garlic(at):
    q = random.Random(9); x, y, z = at; p = [tube([(x, y + 0.02, z), (x + 0.004, y - 0.12, z), (x, y - 0.3, z)], 0.006, 'cord', segs=7)]
    for i in range(9): a = i * 2.2; p.append(pose([tone(lathe([(0, 0.002), (0.013, 0), (0.024, 0.013), (0.02, 0.028), (0.006, 0.043), (0.003, 0.06), (0, 0.061)], (0, 0, 0), 'book', segs=16), lambda px, py, pz: [v * (0.92 + 0.08 * math.sin(math.atan2(pz, px) * 7)) for v in (.76, .68, .62)])], (x + math.cos(a) * 0.026, y - 0.075 - i * 0.027, z + abs(math.sin(a)) * 0.018), (q.uniform(-20, 20), q.uniform(0, 360), -math.cos(a) * 50)))
    return p


def mitt(at):
    """An oven glove, quilted, hanging by its loop."""
    x, y, z = at; ring = [(-0.052, 0), (-0.058, -0.09), (-0.062, -0.15), (-0.05, -0.215), (-0.018, -0.245), (0.022, -0.235), (0.042, -0.2), (0.046, -0.155), (0.062, -0.158), (0.082, -0.135), (0.08, -0.105), (0.058, -0.075), (0.05, 0)]
    bm = bmesh.new(); mid = Vector((0, -0.11, 0)); layers = [[bm.verts.new((mid.x + (px - mid.x) * k, y - 0.045 + mid.y + (py - mid.y) * k, z + dz)) for px, py in ring] for k, dz in ((0.9, -0.012), (1, 0), (0.92, 0.014), (0.6, 0.02))]; n = len(ring)
    for v in [v for l in layers for v in l]: v.co.x += x
    for a, b in zip(layers, layers[1:]):
        for k in range(n): bm.faces.new((a[k], b[k], b[(k + 1) % n], a[(k + 1) % n]))
    bm.faces.new(layers[-1]); bmesh.ops.recalc_face_normals(bm, faces=bm.faces[:])
    return [finish(bm, 'mitt', 'linen-rust'), box((0.115, 0.022, 0.034), (x, y - 0.045, z), 'linen-sand', bevel=0.006), tube([(x - 0.02, y - 0.035, z), (x - 0.012, y + 0.01, z + 0.006), (x + 0.012, y + 0.01, z + 0.006), (x + 0.02, y - 0.035, z)], 0.002, 'linen-sand', segs=5, smooth_path=4)]


def valance(x, y, wall, w):
    """A short curtain gathered on its rod, clear of the view."""
    n, m, r = 150, 9, 0.24; z = wall + 0.055; rows = []
    for i in range(m + 1):
        t = i / m; row = []
        for j in range(n + 1):
            u = j / n; ph = u * 2 * math.pi * 17 + 0.7 * math.sin(u * 13) + 0.3 * math.sin(t * 3 + u * 20); row.append(Vector((x + (u - 0.5) * w * (1 + 0.012 * t), y + 0.022 - r * t - 0.006 * math.sin(u * 9) * t, z + 0.014 + (0.008 + 0.014 * t) * math.sin(ph))))
        rows.append(row)
    p = two_skins(rows, _long(rows), w * 1.7, 'linen-white', 0.0022, bands=((0.195, 0.203, 'linen-green'), (0.212, 0.216, 'linen-green')))
    return p + [tube([(x - w / 2 - 0.05, y, z), (x + w / 2 + 0.05, y, z)], 0.0065, 'brass', segs=10)] + [q for s in (-1, 1) for q in (lathe([(0, -0.012), (0.012, -0.006), (0.013, 0.006), (0, 0.014)], (x + s * (w / 2 + 0.056), y, z), 'brass', segs=16, rot=(0, 0, 90)), tube([(x + s * (w / 2 + 0.03), y, z), (x + s * (w / 2 + 0.03), y, wall)], 0.0045, 'brass', segs=8))]


# --------------------------------------------------------------- island, stools

def island(w, h, d):
    """Walnut top on sage: drawers and cupboards toward the stove, boarded behind the stools, open shelves for cookbooks at the west end."""
    x0, x1, z0, z1, top = -w / 2 + 0.04, w / 2 - 0.04, -d / 2 + 0.02, 0.19, h - 0.052; F = z0; s0 = x0 + 0.27; p = []
    p += [slab((w, 0.05, d), (0, h - 0.025, 0), 'butcher', radius=0.03, bevel=0.007), box((x1 - s0, top - 0.1, z1 - z0 - 0.022 - 0.02), ((s0 + x1) / 2, (top + 0.1) / 2, (z0 + z1) / 2 + 0.001), 'cabinet', bevel=0.001, grain='y'), box((x1 - s0 - 0.004, top - 0.105, 0.004), ((s0 + x1) / 2, (top + 0.1) / 2, z0 + 0.0195), LINE, bevel=0), box((x1 - x0 - 0.05, 0.1, z1 - z0 - 0.07), ((x0 + x1) / 2, 0.05, (z0 + z1) / 2 + 0.02), 'soot', bevel=0)]
    y0, y1 = 0.105, top - 0.004; k = (x1 - s0) / 4
    p += shaker(s0 + 0.002, s0 + k - 0.002, y0, y1, F) + shaker(s0 + k + 0.002, s0 + 2 * k - 0.002, y0, y1, F) + knob(s0 + k - 0.04, h - 0.13, F) + knob(s0 + k + 0.04, h - 0.13, F) + drawers(s0 + 2 * k + 0.002, s0 + 3 * k - 0.002, y0, y1, F) + drawers(s0 + 3 * k + 0.002, x1 - 0.002, y0, y1, F)
    # Boards with a groove between them on the stools' side.
    n = 24; wide = (x1 - x0) / n; boards = [box((wide - 0.0035, top - 0.17, 0.012), (x0 + wide * (i + 0.5), (top + 0.17) / 2, z1 - 0.006), 'cabinet', bevel=0.002, grain='y') for i in range(n)] + [box((x1 - x0 - 0.004, top - 0.17, 0.004), ((x0 + x1) / 2, (top + 0.17) / 2, z1 - 0.014), LINE, bevel=0)]
    p += one_light(boards, (x0, 0.17, z1 + 0.004), (x1 - x0, 0, 0), (0, top - 0.17, 0)) + [box((x1 - x0 + 0.008, 0.15, 0.022), ((x0 + x1) / 2, 0.095, z1 - 0.004), 'cabinet', bevel=0.004), box((x1 - x0 + 0.004, 0.012, 0.016), ((x0 + x1) / 2, 0.176, z1 - 0.004), 'cabinet', bevel=0.004)]
    # The top reaches over the knees on three oak brackets.
    for x in (x0 + 0.05, 0.0, x1 - 0.05): p += [box((0.045, 0.26, 0.03), (x, top - 0.13, z1 + 0.015), 'oak', bevel=0.004, grain='y'), box((0.045, 0.03, 0.22), (x, top - 0.015, z1 + 0.11), 'oak', bevel=0.004, grain='z'), tube([(x, top - 0.235, z1 + 0.03), (x, top - 0.13, z1 + 0.06), (x, top - 0.045, z1 + 0.13), (x, top - 0.03, z1 + 0.195)], 0.0135, 'oak', segs=10, smooth_path=6)]
    # East end: a framed panel, a rail with a cloth.
    zc, half = (z0 + z1) / 2 + 0.003, (z1 - z0) / 2 - 0.006; p += pose(shaker(-half, half, 0.105, y1, 0, rail=0.06), (x1 + 0.002, 0, zc), (0, -90, 0))
    ty = h - 0.16; p += pose([tube([(-0.2, ty, -0.04), (0.2, ty, -0.04)], 0.006, 'brass', segs=10), *[tube([(s * 0.18, ty, -0.04), (s * 0.18, ty, 0)], 0.0045, 'brass', segs=8) for s in (-1, 1)], *[move(o, (-0.03, 0, 0)) for o in towel_over([(0.052, h - 0.52), (0.051, h - 0.3), (0.05, ty - 0.008), (0.044, ty + 0.009), (0.036, ty + 0.009), (0.030, ty - 0.008), (0.029, h - 0.3), (0.028, h - 0.46)], 0.24, 'linen-rust', thick=0.005, bands=((0.03, 0.045, 'linen-white'),), ripple=0.004, seed=2)]], (x1 + 0.002, 0, zc), (0, -90, 0))
    # West end: shelves.
    zz, dd = (z0 + z1) / 2 + 0.002, z1 - z0 - 0.02
    p += [box((0.27, top - 0.0, 0.022), (x0 + 0.135, top / 2 + 0.0, z), 'cabinet', bevel=0.002, grain='y') for z in (z0 + 0.011, z1 - 0.024)] + [box((0.262, 0.022, dd - 0.03), (x0 + 0.137, y, zz - 0.008), 'oak', bevel=0.002, grain='z') for y in (0.111, 0.36, 0.60)] + [box((0.006, top - 0.1, dd - 0.03), (s0 - 0.004, (top + 0.1) / 2, zz - 0.008), 'oak', bevel=0, grain='y')]
    m = x0 + 0.02; row = lambda a, b, y, hh: pose(row_of_books(a, b, 0, 0, hh), (m, y, zz), (0, 90, 0))
    p += row(-0.24, 0.10, 0.611, 0.22) + row(-0.05, 0.25, 0.371, 0.22) + pose([pot(0.075, 0.09, (0, 0, 0), 'terracotta', wall=0.006, foot=0.6)], (m + 0.10, 0.611, zz - 0.18)) + basket((m + 0.115, 0.122, zz), 0.21, 0.17, 0.42)
    p += [pot(0.07 - 0.005 * i, 0.055, (m + 0.1, 0.371 + i * 0.02, zz + 0.15), 'ceramic', foot=0.5) for i in range(3)]
    # On it: bread being cut, fruit, a cake, flowers.
    p += [slab((0.46, 0.024, 0.27), (-0.56, h + 0.012, 0.03), 'oak', radius=0.03, rot=-9)]; y = h + 0.024
    p += loaf((-0.62, y, 0.045), turn=-12, long=0.24) + slice_of((-0.435, y + 0.007, 0.055), (0, 70, 0)) + slice_of((-0.42, y + 0.021, 0.035), (0, 95, 4)) + [box((0.21, 0.0016, 0.026), (-0.52, y + 0.001, -0.055), 'steel', bevel=0.0004, rot=(0, -14, 0)), slab((0.11, 0.014, 0.022), (-0.366, y + 0.007, -0.017), 'walnut', radius=0.008, rot=-14)]
    p += [box((0.075, 0.045, 0.05), (-0.86, h + 0.0305, 0.12), 'wax', bevel=0.004, rot=(0, 20, 0)), slab((0.15, 0.008, 0.095), (-0.86, h + 0.004, 0.12), 'ceramic', radius=0.03, rot=20)]
    p += bowl_of((0.20, h, 0.02), ('orange', 'lemon', 'apple', 'pear', 'apple', 'lemon', 'orange', 'pear', 'apple'), seed=6) + cake((0.76, h, 0.02))
    p += jug((-0.13, h, 0.16), 0.06, 0.2, turn=150) + bunch((-0.13, h + 0.19, 0.16), 0.24, 17, blooms=13, green=6)
    # A striped cloth folded beside the bread.
    for i in range(3): p.append(slab((0.2 - i * 0.004, 0.008, 0.15), (-0.30, h + 0.0045 + i * 0.0085, -0.27), 'linen-rust' if i == 1 else 'linen-white', radius=0.015, rot=-8 + i * 2))
    return p


def bar_stool(w, h, d):
    """Turned oak legs, a brass ring for the feet, a dished seat with a tied cushion."""
    seat = h - 0.04; p = [loft([(0, 0, 0), (w / 2 - 0.03, d / 2 - 0.03, 0), (w / 2 - 0.004, d / 2 - 0.004, 0.012), (w / 2, d / 2, 0.024), (w / 2 - 0.006, d / 2 - 0.006, 0.034), (w / 2 - 0.05, d / 2 - 0.05, 0.029), (0, 0, 0.024)], (0, seat - 0.022, 0), 'oak', segs=48, power=2.3)]; feet = []
    for sx in (-1, 1):
        for sz in (-1, 1):
            a, b = Vector((sx * (w / 2 - 0.015), 0, sz * (d / 2 - 0.015))), Vector((sx * (w / 2 - 0.085), seat - 0.015, sz * (d / 2 - 0.085))); q = lambda t: tuple(a.lerp(b, t)); feet.append(q(0.33))
            p.append(tube([q(t) for t in (0, 0.04, 0.12, 0.3, 0.55, 0.8, 1)], [0.0095, 0.0115, 0.013, 0.017, 0.0175, 0.0155, 0.0125], 'oak', segs=14))
    r = math.hypot(feet[0][0], feet[0][2]) - 0.004; p.append(tube([(math.cos(t) * r, feet[0][1], math.sin(t) * r) for t in np.linspace(0, 6.28319, 49)], 0.0075, 'brass', segs=8, caps=False))
    for (ax, ay, az), (bx, by, bz) in ((feet[0], feet[2]), (feet[1], feet[3])): p.append(tube([(ax * 0.88, ay + 0.14, az * 0.88), (bx * 0.88, by + 0.14, bz * 0.88)], 0.009, 'oak', segs=10))
    p += soft_box(w - 0.05, 0.036, d - 0.05, (0, h - 0.012, 0), 'linen-sand', r=0.016, puff=(0, 0.007, 0), seed=77, step=0.05)
    return p + [tube([(sx * (w / 2 - 0.05), h - 0.012, d / 2 - 0.045), (sx * (w / 2 - 0.045), h - 0.05, d / 2 - 0.02), (sx * (w / 2 - 0.062), h - 0.11, d / 2 - 0.022)], 0.003, 'linen-sand', segs=5, smooth_path=4) for sx in (-1, 1)]


def runner(w, h, d):
    """A woven runner before the sink: stripes toward its ends, a fringe."""
    p = rug(w, h, d, 'rug-flat', 'linen-rust', 64, 24) + [box((k, 0.004, d - 0.07), (s * (w / 2 - o), h + 0.0022, 0), m, bevel=0.0015) for s in (-1, 1) for o, k, m in ((0.10, 0.012, 'linen-green'), (0.262, 0.05, 'linen-green'), (0.31, 0.01, 'linen-rust'), (0.52, 0.012, 'linen-green'), (0.55, 0.03, 'linen-rust'), (0.58, 0.012, 'linen-green'))]
    for s in (-1, 1):
        for j in range(34): z = (j / 33 - 0.5) * (d - 0.03); p.append(tube([(s * (w / 2 - 0.006), 0.006, z), (s * (w / 2 + 0.012), 0.005, z + rng.uniform(-0.003, 0.003)), (s * (w / 2 + rng.uniform(0.032, 0.042)), 0.002, z + rng.uniform(-0.008, 0.008))], [0.0024, 0.0022, 0.0012], 'linen-sand', segs=5))
    return p


# --------------------------------------------------------------- dining

def setting(x, z, face, seed):
    """One place at the table: woven mat, two plates, linen napkin, knife and fork, a glass. `face`: 1 sits at +z."""
    p = [lathe([(0, 0), (0.18, 0), (0.183, 0.002), (0.18, 0.0045), (0, 0.0045)], (0, 0, 0), 'rattan', segs=48)] + [tube([(math.cos(a) * r, 0.0046, math.sin(a) * r) for a in np.linspace(0, 6.28319, 41)], 0.0022, 'wicker', segs=4, caps=False) for r in (0.176, 0.163, 0.15, 0.137)]
    y = 0.0055; p += [lathe([(0, 0), (0.075, 0), (0.105, 0.006), (0.133, 0.015), (0.131, 0.0175), (0.10, 0.0085), (0, 0.006)], (0, y, 0), 'ceramic', segs=48), lathe([(0, 0), (0.055, 0), (0.078, 0.006), (0.098, 0.015), (0.096, 0.017), (0.074, 0.0085), (0, 0.006)], (0, y + 0.0075, 0), 'enamel-blue' if seed % 2 else 'ceramic', segs=44)]
    p += pose([slab((0.052, 0.012, 0.17), (0, 0, 0), 'linen-green', radius=0.012, grain='z'), lathe([(0.03, -0.012), (0.032, 0), (0.03, 0.012)], (0, 0, 0), 'brass', segs=24, rot=(90, 0, 0), scale=(1, 1, 0.42))], (0.0, y + 0.022, 0.0), (0, 18 if seed % 2 else -24, 0))
    p += [box((0.012, 0.0022, 0.10), (0.215, 0.004, 0.045), 'steel', bevel=0.0008), box((0.019, 0.0016, 0.105), (0.217, 0.004, -0.055), 'steel', bevel=0.0006), box((0.009, 0.0022, 0.13), (-0.215, 0.004, 0.03), 'steel', bevel=0.0008), box((0.022, 0.0018, 0.03), (-0.215, 0.004, -0.05), 'steel', bevel=0.0008)] + [box((0.0032, 0.0016, 0.045), (-0.215 + k * 0.0062, 0.0042, -0.085), 'steel', bevel=0.0004) for k in (-1, 0, 1)]
    p += [lathe([(0, 0.003), (0.024, 0), (0.027, 0.003), (0.034, 0.05), (0.036, 0.092), (0.0345, 0.092), (0.0325, 0.05), (0.026, 0.008), (0, 0.007)], (0.19, 0.0, -0.19), 'glass', segs=28)]
    return pose(p, (x, 0.0, z), (0, 0 if face > 0 else 180, 0))


def dining_table(w, h, d):
    top = h - 0.02; p = [slab((w, 0.04, d), (0, top, 0), 'oak', radius=0.06, bevel=0.009), box((w - 0.34, 0.075, 0.022), (0, h - 0.078, d / 2 - 0.13), 'oak', bevel=0.004), box((w - 0.34, 0.075, 0.022), (0, h - 0.078, -d / 2 + 0.13), 'oak', bevel=0.004)] + [box((0.022, 0.075, d - 0.3), (s * (w / 2 - 0.17), h - 0.078, 0), 'oak', bevel=0.004, grain='z') for s in (-1, 1)]
    for sx in (-1, 1):
        for sz in (-1, 1): x, z = sx * (w / 2 - 0.15), sz * (d / 2 - 0.13); p += [box((0.075, 0.1, 0.075), (x, h - 0.088, z), 'oak', bevel=0.005, grain='y'), lathe([(0.018, 0), (0.021, 0.02), (0.024, 0.2), (0.031, 0.42), (0.034, 0.52), (0.026, 0.55), (0.036, 0.572), (0.036, 0.6), (0.03, 0.612)], (x, 0, z), 'oak', segs=22)]
    # Linen runner down the middle, hanging over both ends.
    way = [(-w / 2 - 0.013, h - 0.21), (-w / 2 - 0.013, h - 0.1), (-w / 2 - 0.010, h - 0.018), (-w / 2 + 0.006, h + 0.0022), (-w / 4, h + 0.003), (0, h + 0.003), (w / 4, h + 0.003), (w / 2 - 0.006, h + 0.0022), (w / 2 + 0.010, h - 0.018), (w / 2 + 0.013, h - 0.1), (w / 2 + 0.013, h - 0.21)]
    fine, long = smooth_way(way, 6, (0.03, 0.045, 0.055, 0.061, -0.061, -0.055, -0.045, -0.03)); n = 14; total = long[-1]; rows = [[Vector((q.x + (0.005 * math.sin(j * 0.9 + 2 * q.x) * min(1, max(0, h - q.y) / 0.15)), q.y, (j / n - 0.5) * 0.34)) for j in range(n + 1)] for q in fine]
    edge = [(a, b, 'linen-green') for a, b in ((0.03, 0.045), (0.055, 0.061), (total - 0.061, total - 0.055), (total - 0.045, total - 0.03))]; p += two_skins(rows, long, 0.34, 'linen-white', 0.0035, edge, hems=True)
    y = h + 0.006
    p += [lathe([(0, 0), (0.045, 0), (0.05, 0.005), (0.078, 0.06), (0.084, 0.1), (0.07, 0.15), (0.043, 0.18), (0.041, 0.2), (0.052, 0.215), (0.048, 0.216), (0.036, 0.2), (0.037, 0.18)], (0.04, y, 0.0), 'ceramic', segs=44)] + bunch((0.04, y + 0.205, 0.0), 0.27, 23, blooms=16, green=8, spread=0.5)
    for x, k in ((-0.20, 0.19), (-0.29, 0.14), (0.30, 0.165)): p += [lathe([(0, 0), (0.04, 0), (0.042, 0.004), (0.014, 0.012), (0.007, 0.022), (0.007, k * 0.5 - 0.012), (0.014, k * 0.5), (0.014, k * 0.5 + 0.02), (0.011, k * 0.5 + 0.02)], (x, y, 0.045 if x < -0.25 else -0.03), 'brass', segs=26), lathe([(0.0098, 0), (0.0095, k * 0.8), (0.004, k * 0.8 + 0.004), (0, k * 0.8 + 0.003)], (x, y + k * 0.5 + 0.004, 0.045 if x < -0.25 else -0.03), 'wax', segs=16), tube([(x, y + k * 1.3 + 0.004, 0.045 if x < -0.25 else -0.03), (x + 0.001, y + k * 1.3 + 0.014, 0.045 if x < -0.25 else -0.03)], 0.0008, 'soot', segs=5)]
    # Bread in a basket with a cloth, a carafe of water, butter.
    p += basket((-0.52, y, 0.0), 0.27, 0.075, 0.2) + soft_box(0.23, 0.03, 0.17, (-0.52, y + 0.055, 0), 'linen-white', r=0.012, puff=(0, 0.004, 0), seed=91, step=0.025, piping=False)
    for i, (dx, dz, t) in enumerate(((-0.055, 0.03, 20), (0.05, 0.035, 80), (0.0, -0.04, 140))): p += loaf((-0.52 + dx, y + 0.064, dz), long=0.095, wide=0.075, tall=0.05, turn=t, seed=i + 3)
    p += [lathe([(0, 0.002), (0.048, 0), (0.054, 0.006), (0.056, 0.08), (0.03, 0.15), (0.024, 0.2), (0.031, 0.235), (0.029, 0.235), (0.022, 0.2)], (0.53, y, -0.01), 'glass', segs=36), lathe([(0.021, 0), (0.024, 0.02), (0.012, 0.026), (0.015, 0.04), (0, 0.044)], (0.53, y + 0.226, -0.01), 'oak', segs=20)]
    for i, (x, s) in enumerate(((-0.7, 1), (0.7, 1), (-0.7, -1), (0.7, -1), (0.0, 1), (0.0, -1))): p += [move(o, (0, h, 0)) for o in setting(x, s * (d / 2 - 0.195), s, i)]
    return p


def dining_chair(w, h, d):
    from furniture import dining_chair as frame
    return frame(w, h, d) + soft_box(w - 0.11, 0.03, d - 0.16, (0, 0.45 + 0.025, -0.012), 'linen-green', r=0.013, puff=(0, 0.006, 0), seed=83, step=0.06)


# --------------------------------------------------------------- fridge

def fridge_parts(w, h, d):
    """Measures shared with blender/fridge.py: outline, mouths of the two rooms, plane the doors shut against, their face, and where they hinge (item-local)."""
    front = -d / 2 + 0.075
    return {'half': w / 2, 'top': h - 0.015, 'foot': 0.05, 'front': front, 'face': -d / 2, 'split': 0.60, 'mouths': {'fridge': (0.655, h - 0.075), 'freezer': (0.115, 0.555)}, 'side': w / 2 - 0.05, 'back': d / 2 - 0.06, 'hinge': (w / 2 - 0.012, -d / 2 + 0.004)}


def fridge(w, h, d):
    """The body: open in front, where its two doors shut (`fridge_door`)."""
    m = fridge_parts(w, h, d); half, top, foot, front, back = m['half'], m['top'], m['foot'], m['front'], d / 2; e = 'enamel'
    ring = lambda i, z: [(x, y, z) for x, y in rounded(-half, half, foot, top, 0.075, 0.02, i)]
    p = [skin([ring(0.006, back), ring(0, back - 0.006), ring(0, front + 0.006), ring(0.004, front)], e, cap=False), skin([ring(0.006, back)], 'soot')]
    p.append(frame(w, h, d))
    return p + [box((w - 0.06, 0.05, d - 0.14), (0, 0.027, 0.03), 'soot', bevel=0)]


def frame(w, h, d, out=0.0):
    """What the fridge's doors shut against, with its two mouths; `out` = how far before its place."""
    m = fridge_parts(w, h, d); front = m['front'] - out
    bm = bmesh.new(); loops = [[(x, y, front) for x, y in rounded(-m['half'], m['half'], m['foot'], m['top'], 0.075, 0.02, 0.004)]] + [[(x, y, front) for x, y in rounded(-m['side'], m['side'], a, b, 0.02, 0.02, 0, 4)] for a, b in m['mouths'].values()]
    edges = []
    for l in loops: vs = [bm.verts.new(c) for c in l]; edges += [bm.edges.new((a, b)) for a, b in zip(vs, vs[1:] + vs[:1])]
    bmesh.ops.triangle_fill(bm, use_beauty=True, edges=edges, normal=(0, 0, -1)); bm.normal_update()
    for f in bm.faces:
        if f.normal.z > 0: f.normal_flip()
    return finish(bm, 'frame', 'enamel')


def fridge_door(which):
    """A door as it is when shut, item-local to its hinge: pillowed enamel, a dark seal, a brass handle; what is stuck to it."""
    w, h, d = ITEMS['fridge']['size']; m = fridge_parts(w, h, d); hx, hz = m['hinge']; half, front, face, split = m['half'], m['front'], m['face'], m['split']
    y0, y1, tr, br = (split + 0.012, m['top'], 0.075, 0.012) if which == 'fridge' else (m['foot'] + 0.004, split - 0.004, 0.012, 0.02); ring = lambda i, z: [(x, y, z) for x, y in rounded(-half, half, y0, y1, tr, br, i)]
    p = [skin([ring(0.0, front - 0.007), ring(0, face + 0.028), ring(0.004, face + 0.014), ring(0.013, face + 0.004), ring(0.03, face), ring(0.1, face - 0.003)], 'enamel'), skin([ring(0.012, front - 0.0005), ring(0.012, front - 0.0075)], 'soot', cap=False), skin([[*reversed(r)] for r in (ring(0.012, front - 0.007), ring(0.0, front - 0.007))], 'enamel', cap=False), skin([[*reversed(ring(0.02, front - 0.004))]], 'enamel')]
    # Handle: a curved bar on the free side.
    x = -half + 0.075; a, b = (0.80, 1.12) if which == 'fridge' else (0.36, 0.36)
    if which == 'fridge': p += [tube([(x, a, face - 0.002), (x, a + 0.012, face - 0.036), (x, a + 0.05, face - 0.047), (x, b - 0.05, face - 0.047), (x, b - 0.012, face - 0.036), (x, b, face - 0.002)], [0.011, 0.009, 0.0095, 0.0095, 0.009, 0.011], 'brass', segs=14, smooth_path=5)] + [lathe([(0.018, 0), (0.017, 0.005), (0.011, 0.008)], (x, y, face), 'brass', segs=20, rot=(-90, 0, 0)) for y in (a, b)]
    else: p += [tube([(x, 0.50, face - 0.002), (x + 0.012, 0.50, face - 0.034), (x + 0.05, 0.50, face - 0.045), (x + 0.21, 0.50, face - 0.045), (x + 0.248, 0.50, face - 0.034), (x + 0.26, 0.50, face - 0.002)], [0.011, 0.009, 0.0095, 0.0095, 0.009, 0.011], 'brass', segs=14, smooth_path=5)] + [lathe([(0.018, 0), (0.017, 0.005), (0.011, 0.008)], (x + k, 0.50, face), 'brass', segs=20, rot=(-90, 0, 0)) for k in (0, 0.26)]
    if which == 'fridge':
        # A child's drawing, a photograph, a list, small magnets, the maker's plate.
        z = face - 0.0045; stick = lambda x, y, w_, h_, c, turn=0.0, up=0.0: pose([color_faces(box((w_, h_, 0.0008), (0, 0, 0), 'book', bevel=0), c)], (x, y, z - up), (0, 0, turn))
        paint = lambda x, y, turn, bits: sum([pose(stick(dx, dy, a_, b_, c, t, 0.0005 + 0.0003 * i), (x, y, 0), (0, 0, turn)) for i, (dx, dy, a_, b_, c, t) in enumerate(bits)], [])
        p += stick(0.07, 1.42, 0.19, 0.14, (.80, .77, .68), 3) + paint(0.07, 1.42, 3, [(0, 0.028, 0.17, 0.065, (.45, .62, .72), 0), (0, -0.033, 0.17, 0.055, (.38, .52, .22), 0), (-0.02, -0.006, 0.05, 0.04, (.55, .27, .13), 0), (-0.02, 0.02, 0.036, 0.036, (.42, .12, .08), 45), (-0.02, -0.014, 0.012, 0.022, (.16, .09, .05), 0), (0.055, 0.045, 0.022, 0.022, (.82, .62, .12), 20), (0.06, -0.035, 0.05, 0.014, (.24, .42, .60), 0)])
        p += stick(-0.10, 1.36, 0.075, 0.095, (.80, .78, .73), -5) + paint(-0.10, 1.36, -5, [(0, 0.008, 0.063, 0.063, (.26, .36, .40), 0), (0, -0.012, 0.063, 0.022, (.14, .22, .13), 0), (0.008, 0.012, 0.02, 0.012, (.72, .66, .52), 0)])
        p += stick(0.05, 1.22, 0.085, 0.13, (.80, .72, .46), -2) + paint(0.05, 1.22, -2, [(-0.006 + 0.004 * (i % 2), 0.042 - i * 0.016, 0.055 - 0.012 * (i % 3), 0.0025, (.20, .19, .18), 0) for i in range(6)])
        for x_, y_, c in ((0.07, 1.485, (.55, .10, .06)), (-0.10, 1.40, (.10, .28, .33)), (0.05, 1.278, (.70, .46, .08)), (-0.20, 1.50, (.24, .33, .17))): p.append(color_faces(lathe([(0.0125, 0), (0.0125, 0.004), (0.010, 0.0065), (0, 0.007)], (x_, y_, z), 'book', segs=20, rot=(-90, 0, 0)), c))
        p += [slab((0.11, 0.004, 0.02), (0, 0, 0), 'brass', radius=0.009, bevel=0.001)]; pose([p[-1]], (0.0, 1.70, face - 0.003), (90, 0, 0))
    return [move(o, (-hx, 0, -hz)) for o in flat(p)]


def doors():
    """The fridge's two doors, each an object of its own that turns about its hinge (src/world/Fridge.ts)."""
    f = ITEMS['fridge']; w, h, d = f['size']; hx, hz = fridge_parts(w, h, d)['hinge']; c, s = math.cos(f['rotY']), math.sin(f['rotY']); x, y, z = f['base']
    return [join(f'{k}-door', fridge_door(k), (x + hx * c + hz * s, y, z - hx * s + hz * c), f['rotY']) for k in ('fridge', 'freezer')]


MAKE = {'counter-n': counter_n, 'counter-e': counter_e, 'uppers-e': uppers_e, 'fridge': fridge, 'island': island, 'rug-kitchen': runner,
        'stool-1': bar_stool, 'stool-2': bar_stool, 'stool-3': bar_stool, 'dining-table': dining_table, 'dining-pendant': pendant, **{f'chair-{k}': dining_chair for k in ('n1', 'n2', 'n3', 's1', 's2', 's3')}}


def build(): return place(MAKE, SHADES, (bar_stool, dining_chair)) + doors()
