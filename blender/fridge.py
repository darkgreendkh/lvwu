"""What is inside the fridge: its two rooms, the backs of its doors, the food. Lit by its own lamp alone, with the doors open; the page shows it only then (src/world/Fridge.ts).
blender -b -P blender/bake.py -- fridge [samples]   -> public/assets/house/fridge.glb, fridge.exr. Item-local, like the body in blender/kitchen.py."""
from kitchen import *

AJAR = -102.0      # degrees: how far the doors stand open while light is baked
M = fridge_parts(*ITEMS['fridge']['size'])
FRONT = M['front']
# The house's own light was baked with the doors shut: it left their backs, and the frame they shut against, black. These thin copies cover both.
COVER = 0.0008
RACK = 0.092        # how far the racks on the door reach into the room when it is shut


def hollow(y0, y1):
    """A room seen from its mouth: rounded back edges, a rim."""
    s, b = M['side'], M['back']; ring = lambda i, z, r: [(x, y, z) for x, y in rounded(-s, s, y0, y1, r, r, i, 6)]
    return [skin([ring(0, FRONT - COVER, 0.02), ring(0.004, FRONT + 0.02, 0.022), ring(0.01, b - 0.05, 0.035), ring(0.022, b - 0.014, 0.035), ring(0.05, b, 0.035)], 'liner')]


def shelf(y, z0=-0.145, z1=None):
    z1 = M['back'] - 0.012 if z1 is None else z1; w = 2 * M['side'] - 0.022
    return [box((w, 0.005, z1 - z0), (0, y - 0.0025, (z0 + z1) / 2), 'glass', bevel=0), box((w, 0.014, 0.01), (0, y - 0.003, z0), 'liner', bevel=0.002), box((w, 0.01, 0.008), (0, y - 0.003, z1), 'liner', bevel=0.001)] + [box((0.012, 0.012, z1 - z0 - 0.02), (s * (w / 2 + 0.002), y - 0.012, (z0 + z1) / 2), 'liner', bevel=0.003) for s in (-1, 1)]


def milk(at, r=0.036, h=0.235, inside=(.78, .77, .73), level=0.86, cap='enamel-rust'):
    k = h; prof = [(r * 0.94, 0), (r, 0.005), (r, k * 0.55), (r * 0.62, k * 0.76), (r * 0.5, k * 0.86), (r * 0.56, k * 0.97), (r * 0.54, k)]; p = [lathe([(0, 0), *prof], at, 'glass', segs=24)]
    p.append(color_faces(lathe([(0, 0.003), *[(max(0.001, a - 0.0028), max(0.004, b)) for a, b in prof if b < k * level], (float(np.interp(k * level, [b for _, b in prof], [a for a, _ in prof])) - 0.0028, k * level), (0, k * level)], at, 'book', segs=22), inside))
    return p + [lathe([(r * 0.6, 0), (r * 0.6, 0.012), (r * 0.5, 0.015), (0, 0.015)], (at[0], at[1] + k - 0.004, at[2]), cap, segs=20)]


def bottle(at, r, h, mat, cap='brass', label=None):
    p = [lathe([(0, 0), (r * 0.95, 0), (r, 0.004), (r, h * 0.6), (r * 0.85, h * 0.68), (r * 0.36, h * 0.82), (r * 0.34, h * 0.96), (0, h * 0.96)], at, mat, segs=24), lathe([(r * 0.4, 0), (r * 0.4, h * 0.07), (0, h * 0.072)], (at[0], at[1] + h * 0.94, at[2]), cap, segs=18)]
    if label: p.append(color_faces(lathe([(r + 0.0006, h * 0.18), (r + 0.0006, h * 0.5)], at, 'book', segs=24), label))
    return p


def carton(at, c, turn=0, w=0.07, h=0.19):
    """Milk or juice in a gabled carton."""
    bm = bmesh.new(); a = w / 2; v = [bm.verts.new(q) for q in ((-a, 0, -a), (a, 0, -a), (a, 0, a), (-a, 0, a), (-a, h, -a), (a, h, -a), (a, h, a), (-a, h, a), (-a, h + 0.032, 0), (a, h + 0.032, 0), (-a, h + 0.048, 0), (a, h + 0.048, 0))]
    for f in ((0, 1, 5, 4), (1, 2, 6, 5), (2, 3, 7, 6), (3, 0, 4, 7), (4, 5, 9, 8), (6, 7, 8, 9), (5, 6, 9), (7, 4, 8), (8, 9, 11, 10)): bm.faces.new([v[i] for i in f])
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces[:])
    body = tone(finish(bm, 'carton', 'book', smooth=False), lambda x, y, z: (.80, .79, .74) if y > h * 0.5 else c)
    return pose([body, color_faces(box((w * 0.6, 0.02, 0.001), (0, h * 0.72, -a - 0.0005), 'book', bevel=0), c)], at, (0, turn, 0))


def greens(at, r=0.06, seed=0, c=((.16, .30, .06), (.46, .58, .22))):
    """A head of lettuce."""
    q = random.Random(seed); bm = bmesh.new(); mid = Vector((at[0], at[1] + r * 0.8, at[2]))
    for ring in range(4):
        n = 5 + ring; k = r * (0.45 + 0.19 * ring)
        for i in range(n):
            a = 6.283 * (i + 0.5 * (ring % 2)) / n + q.uniform(-0.2, 0.2); tilt = 1.25 - 0.36 * ring + q.uniform(-0.1, 0.1); o = Vector((math.cos(a), 0, math.sin(a))); s = Vector((-math.sin(a), 0, math.cos(a))); rows = []
            for u in range(6):
                t = u / 5; up = -0.75 + 1.55 * t; out = k * (1 - 0.55 * max(0, t - 0.45) ** 1.2 * tilt); wide = r * 0.62 * math.sin(math.pi * min(1, 0.18 + 0.72 * t)) ** 0.8
                rows.append([bm.verts.new(mid + o * (out + 0.004 * math.sin(w * 4 + u * 2 + i)) + s * wide * w - o * 0.35 * wide * w * w + Vector((0, r * up * (0.55 + 0.35 * tilt / 1.25) + 0.003 * math.sin(w * 6 + i), 0))) for w in (-1, -0.5, 0, 0.5, 1)])
            for x, y in zip(rows, rows[1:]):
                for w in range(4): bm.faces.new((x[w], y[w], y[w + 1], x[w + 1]))
            # The inside of the leaf, a hair behind.
            back = [[bm.verts.new(v.co - o * 0.0012) for v in r] for r in rows]
            for x, y in zip(back, back[1:]):
                for w in range(4): bm.faces.new((x[w], x[w + 1], y[w + 1], y[w]))
    return [tone(finish(bm, 'lettuce', 'book'), lambda x, y, z: [a + (b - a) * max(0, min(1, 0.35 + 0.9 * (y - at[1]) / (2 * r) + 0.3 * noise.noise(Vector((x * 70, y * 70, z * 70))))) for a, b in zip(c[1], c[0])])]


def carrots(at, n=6, seed=0, turn=0):
    q = random.Random(seed); p = []
    for i in range(n):
        x, y = (i % 3 - 1) * 0.026 + q.uniform(-0.004, 0.004), 0.013 + (i // 3) * 0.021; l = q.uniform(0.13, 0.17); bend = q.uniform(-0.008, 0.008)
        p.append(color_faces(tube([(x, y, -l / 2), (x + bend * 0.4, y, -l / 2 + 0.01), (x + bend, y, 0), (x, y, l / 2)], [0.007, 0.0135, 0.0105, 0.002], 'book', segs=10, smooth_path=3), [v * q.uniform(0.9, 1.1) for v in (.66, .22, .035)]))
        for k in range(4): p.append(tube([(x, y, -l / 2), (x + q.uniform(-0.014, 0.014), y + q.uniform(0.0, 0.016), -l / 2 - q.uniform(0.03, 0.055))], [0.0018, 0.001], 'leaf', segs=4))
    return pose(p, at, (0, turn, 0))


def eggs(at, n=(5, 2)):
    """A grey carton with its lid off."""
    x, y, z = at; w, d = n[0] * 0.047 + 0.012, n[1] * 0.047 + 0.012; p = [color_faces(slab((w, 0.032, d), (x, y + 0.016, z), 'book', radius=0.012, bevel=0.003), (.40, .385, .35))]
    for i in range(n[0]):
        for j in range(n[1]):
            if (i, j) != (n[0] - 1, 0): p += ripe('egg', (x + (i - (n[0] - 1) / 2) * 0.047, y + 0.018, z + (j - (n[1] - 1) / 2) * 0.047), i * 7 + j, (0, i * 50, 0))
    return p


def cheese(at, turn=0):
    bm = bmesh.new(); r, h, a = 0.11, 0.055, 0.62; n = 10; lo_, hi_ = ([bm.verts.new((0, y, 0))] + [bm.verts.new((math.cos(a * (i / n - 0.5)) * r, y, math.sin(a * (i / n - 0.5)) * r)) for i in range(n + 1)] for y in (0, h))
    bm.faces.new(hi_[::-1]); bm.faces.new(lo_)
    for i in range(n + 2): j = (i + 1) % (n + 2); bm.faces.new((lo_[i], hi_[i], hi_[j], lo_[j]))
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces[:]); body = finish(bm, 'cheese', 'book', smooth=False); paint = tone(body, lambda x, y, z: (.52, .30, .07) if math.hypot(x, z) > r - 0.002 else (.78, .56, .18))
    holes = [color_faces(lathe([(s, 0), (s * 0.6, 0.0004), (0, 0.0005)], (0, 0, 0), 'book', segs=12), (.55, .36, .09)) for s in (0.009, 0.006, 0.0075)]
    side = Vector((math.cos(a / 2), 0, -math.sin(a / 2)))
    for o, (t, y) in zip(holes, ((0.05, 0.02), (0.078, 0.037), (0.085, 0.014))): pose([o], tuple(side * t + Vector((0, y, 0)) + Vector((-math.sin(a / 2), 0, -math.cos(a / 2))) * 0.0006), (90, math.degrees(a / 2), 0))
    return pose([paint, *holes, slab((0.17, 0.012, 0.13), (0.055, -0.0062, 0), 'oak', radius=0.02)], (at[0], at[1] + 0.0125, at[2]), (0, turn, 0))


def box_of(at, w, h, d, inner, lid='enamel-blue', turn=0):
    """A lidded glass box with what `inner` (its parts, round the origin) puts in it."""
    return pose([box((w, h, d), (0, h / 2, 0), 'glass', bevel=0.008), slab((w + 0.006, 0.014, d + 0.006), (0, h + 0.005, 0), lid, radius=0.014, bevel=0.004), *inner], at, (0, turn, 0))


def berries(w, d, y, seed=0, n=34, c=(.55, .04, .025)):
    q = random.Random(seed); p = []
    for i in range(n): p.append(color_faces(lathe([(0, 0), (0.008, 0.006), (0.0125, 0.016), (0.009, 0.023), (0, 0.025)], (q.uniform(-1, 1) * (w / 2 - 0.018), y + (i % 3) * 0.013, q.uniform(-1, 1) * (d / 2 - 0.018)), 'book', segs=10, rot=(q.uniform(0, 180), q.uniform(0, 360), 0)), [v * q.uniform(0.75, 1.2) for v in c]))
    return p


def drawer(x, y, w, h, z0, z1):
    """A clear crisper on its runners."""
    return [box((w, h, 0.005), (x, y + h / 2, z0), 'glass', bevel=0), box((w, 0.02, 0.013), (x, y + h - 0.008, z0 - 0.001), 'liner', bevel=0.004), box((0.12, 0.007, 0.012), (x, y + h - 0.026, z0 - 0.007), 'enamel-blue', bevel=0.002), box((w, 0.005, z1 - z0), (x, y + 0.003, (z0 + z1) / 2), 'liner', bevel=0.001)] + [box((0.005, h * 0.9, z1 - z0), (x + s * (w / 2 - 0.003), y + h * 0.45, (z0 + z1) / 2), 'glass', bevel=0) for s in (-1, 1)]


def fridge_room():
    y0, y1 = M['mouths']['fridge']; z = 0.06; p = hollow(y0, y1)
    # The lamp under its ceiling, and two strips up the sides.
    p += [slab((0.26, 0.012, 0.12), (0, y1 - 0.006, -0.02), 'fridge-lamp', radius=0.03)] + [box((0.004, 0.86, 0.012), (s * (M['side'] - 0.004), 1.29, -0.185), 'fridge-lamp', bevel=0.001) for s in (-1, 1)]
    a, b, c, d = 0.885, 1.115, 1.335, 1.555
    for y in (a, b, c, d): p += shelf(y)
    for x in (-0.1425, 0.1425): p += drawer(x, y0 + 0.006, 0.272, 0.19, -0.14, 0.24)
    g = y0 + 0.014
    p += greens((-0.20, g, -0.05), 0.062, 3) + greens((-0.08, g, 0.0), 0.058, 5, ((.20, .24, .08), (.50, .56, .30))) + greens((-0.17, g, 0.11), 0.062, 8) + ripe('tomato', (-0.055, g, -0.10), 41) + ripe('tomato', (-0.10, g, -0.105), 42) + carrots((0.085, g, 0.0), 6, 4, 6) + [color_faces(tube([(0.15, g + 0.021, -0.11), (0.152, g + 0.022, -0.09), (0.156, g + 0.024, 0.02), (0.152, g + 0.022, 0.12), (0.15, g + 0.02, 0.14)], [0.006, 0.019, 0.021, 0.019, 0.005], 'book', segs=14, smooth_path=4), (.06, .14, .03))]
    for i, (x, zz) in enumerate(((0.205, -0.10), (0.235, -0.02), (0.2, 0.05), (0.24, 0.12))): p += ripe(('apple', 'apple', 'pear', 'apple')[i], (x, g, zz), 50 + i)
    # From below: a pot of soup, strawberries; eggs, cheese, yoghurt; jam, a covered bowl, half a tart; milk and juice.
    p += pose(hob_pot((0, 0, 0), 'enamel-rust'), (-0.145, a, 0.07)) + box_of((0.135, a, 0.02), 0.19, 0.075, 0.15, berries(0.18, 0.14, 0.006, 5), 'enamel') + box_of((0.14, a + 0.09, 0.03), 0.17, 0.06, 0.13, [color_faces(slab((0.158, 0.036, 0.118), (0, 0.021, 0), 'book', radius=0.01), (.62, .42, .16))], 'enamel-rust', 4)
    p += eggs((-0.15, b, -0.02)) + cheese((0.02, b, 0.05), 62) + [slab((0.17, 0.008, 0.1), (-0.14, b + 0.004, 0.16), 'ceramic', radius=0.02), box((0.11, 0.04, 0.055), (-0.14, b + 0.028, 0.16), 'wax', bevel=0.005)]
    for i, (x, zz) in enumerate(((0.155, -0.05), (0.225, -0.035), (0.19, 0.04), (0.245, 0.06))): p += glass_jar((x, b, zz), 0.031, 0.085, ((.80, .76, .70), (.72, .40, .42), (.80, .76, .70), (.44, .30, .50))[i], 0.85, lid=('oak', 'enamel-blue')[i % 2])
    for i, (x, zz, r, h, col) in enumerate(((-0.24, -0.06, 0.034, 0.10, (.42, .05, .03)), (-0.165, -0.045, 0.034, 0.10, (.60, .28, .04)), (-0.21, 0.04, 0.038, 0.14, (.26, .30, .08)), (-0.12, 0.05, 0.034, 0.12, (.14, .05, .10)))): p += glass_jar((x, c, zz), r, h, col, 0.86, lid=('enamel-rust', 'oak', 'enamel', 'oak')[i])
    p += [pot(0.085, 0.075, (0.03, c, 0.06), 'enamel-blue', wall=0.004, foot=0.55), lathe([(0.087, 0), (0.087, 0.006), (0.04, 0.012), (0, 0.013)], (0.03, c + 0.074, 0.06), 'linen-sand', segs=32)] + [lathe([(0, 0), (0.085, 0), (0.092, 0.024), (0.088, 0.024), (0.084, 0.004), (0, 0.004)], (0.19, c, 0.03), 'terracotta', segs=36), color_faces(lathe([(0.087, 0.018), (0.08, 0.023), (0.05, 0.021), (0, 0.022)], (0.19, c, 0.03), 'book', segs=30), (.40, .10, .12))]
    q = random.Random(3)
    for i in range(20): t, k = i * 2.4, 0.07 * math.sqrt((i + 0.5) / 20); p.append(color_faces(lathe([(0, 0), (0.0095, 0.006), (0.0085, 0.014), (0, 0.017)], (0.19 + math.cos(t) * k, c + 0.019, 0.03 + math.sin(t) * k), 'book', segs=10), ((.13, .05, .22), (.30, .03, .06))[i % 3 == 0]))
    p += milk((-0.235, d, -0.06), h=0.222) + milk((-0.155, d, -0.075), h=0.222, level=0.55) + pose(jug((0, 0, 0), 0.055, 0.17), (-0.18, d, 0.06), (0, 210, 0)) + bottle((0.0, d, 0.03), 0.036, 0.235, 'leaf', 'brass', (.72, .66, .50)) + milk((0.10, d, -0.03), 0.036, 0.215, (.70, .30, .035), 0.8, 'oak') + carton((0.20, d, -0.02), (.10, .26, .34), 8) + bowl_of((0.18, d, 0.14), ('lemon', 'lemon', 'lemon'), 0.07, 0.05, 'ceramic', 4)
    return p


def freezer_room():
    y0, y1 = M['mouths']['freezer']; p = hollow(y0, y1) + [box((0.004, 0.28, 0.012), (s * (M['side'] - 0.004), (y0 + y1) / 2 + 0.02, -0.185), 'fridge-lamp', bevel=0.001) for s in (-1, 1)] + [slab((0.2, 0.01, 0.08), (0, y1 - 0.005, -0.03), 'fridge-lamp', radius=0.02)]
    mid = 0.335; p += drawer(0, y0 + 0.006, 0.56, 0.17, -0.14, 0.24) + shelf(mid - 0.012)
    g = y0 + 0.014; q = random.Random(6)
    def bag(at, c, turn, s=1.0):
        # A bag of frozen peas: lumpy, crimped at both ends.
        ob = soft_box(0.17 * s, 0.05, 0.13 * s, (0, 0.028, 0), 'book', r=0.02, puff=(0.004, 0.012, 0.004), wrinkle=0.006, seed=round(turn), step=0.02, piping=False); ob = flat(ob)
        for o in ob: tone(o, lambda x, y, z: (.78, .77, .72) if abs(x) > 0.062 * s else [v * (1 + 0.35 * noise.noise(Vector((x * 120, y * 120, z * 120)))) for v in c])
        return pose(ob, at, (0, turn, 0))
    p += bag((-0.17, g, -0.05), (.12, .32, .06), 12) + bag((-0.15, g + 0.055, 0.0), (.55, .30, .05), -9) + bag((0.02, g, 0.0), (.42, .06, .14), 88) + bag((0.18, g, -0.04), (.12, .32, .06), 5) + pose([box((0.17, 0.04, 0.10), (0, 0.02, 0), 'terracotta', bevel=0.002)], (0.18, g + 0.066, -0.02), (0, 14, 0))
    # Ice cream, ice cubes, bread for the week.
    y = mid - 0.012
    for x, r, c, lid in ((-0.2, 0.058, (.80, .74, .60), 'enamel-rust'), (-0.075, 0.05, (.62, .30, .30), 'enamel-blue')): p += [lathe([(0, 0), (r * 0.86, 0), (r, 0.10), (0, 0.10)], (x, y, 0.0), 'ceramic', segs=32), color_faces(lathe([(r * 0.9, 0.02), (r * 0.975, 0.082)], (x, y, 0.0), 'book', segs=32), c), lathe([(r + 0.004, 0), (r + 0.004, 0.012), (r - 0.004, 0.015), (0, 0.014)], (x, y + 0.098, 0.0), lid, segs=32)]
    p += [box((0.12, 0.03, 0.24), (0.06, y + 0.015, 0.03), 'enamel-blue', bevel=0.004)] + [box((0.024, 0.012, 0.024), (0.06 + (i - 1.5) * 0.0275, y + 0.032, -0.07 + j * 0.0275), 'ice', bevel=0.004, rot=(0, q.uniform(-4, 4), 0)) for i in range(4) for j in range(8)]
    return p + loaf((0.20, y + 0.002, 0.02), long=0.2, wide=0.10, tall=0.08, turn=84, seed=12)


def door_inside(which):
    """Back of a door, item-local to its hinge as when it is shut: a raised panel with racks and what stands in them."""
    y0, y1 = M['mouths'][which]; s = M['side'] - 0.014; b = FRONT - 0.0004; ring = lambda i, z: [(x, y, z) for x, y in rounded(-s, s, y0 + 0.014, y1 - 0.014, 0.03, 0.03, i)][::-1]
    hx = M['half']; lo, hi, tr, br = (M['split'] + 0.012, M['top'], 0.075, 0.012) if which == 'fridge' else (M['foot'] + 0.004, M['split'] - 0.004, 0.012, 0.02); edge = lambda i, z: [(x, y, z) for x, y in rounded(-hx, hx, lo, hi, tr, br, i)][::-1]
    p = [skin([edge(0.021, FRONT - 0.004 + COVER)], 'enamel'), skin([edge(0.0115, FRONT - 0.0075), edge(0.0115, FRONT - 0.0005 + COVER), edge(0.0215, FRONT - 0.0005 + COVER), edge(0.0215, FRONT - 0.004)], 'soot', cap=False), skin([ring(0, b), ring(0.002, b + 0.012), ring(0.008, b + 0.018), ring(0.03, b + 0.019), ring(0.036, b + 0.012)], 'liner')]; f = b + 0.013; w = 2 * s - 0.07
    def rack(y, high=0.07):
        z1 = FRONT + RACK; r = [slab((w, 0.008, z1 - f), (0, y, (f + z1) / 2), 'liner', radius=0.018, bevel=0.002), box((w - 0.02, high - 0.012, 0.004), (0, y + high / 2, z1 - 0.004), 'glass', bevel=0), tube([(-w / 2 + 0.006, y + high, f), (-w / 2 + 0.006, y + high, z1 - 0.018), (-w / 2 + 0.02, y + high, z1 - 0.004), (w / 2 - 0.02, y + high, z1 - 0.004), (w / 2 - 0.006, y + high, z1 - 0.018), (w / 2 - 0.006, y + high, f)], 0.004, 'liner', segs=8, smooth_path=3)]
        return r + [box((0.004, high - 0.01, z1 - f - 0.012), (sx * (w / 2 - 0.006), y + high / 2, (f + z1) / 2), 'glass', bevel=0) for sx in (-1, 1)]
    z = FRONT + 0.05
    if which == 'freezer': p += rack(0.19, 0.06) + [slab((0.15, 0.10, 0.03), (0, 0, 0), 'enamel-rust', radius=0.006, bevel=0.002)]; pose([p[-1]], (-0.10, 0.245, z)); p += pose([slab((0.13, 0.09, 0.028), (0, 0, 0), 'enamel-blue', radius=0.006, bevel=0.002)], (0.09, 0.24, z)); return [move(o, (-M['hinge'][0], 0, -M['hinge'][1])) for o in flat(p)]
    p += rack(0.70, 0.09) + rack(1.09) + rack(1.40, 0.06); g = 0.704
    p += milk((-0.17, g, z), 0.034, 0.27) + bottle((-0.09, g, z), 0.034, 0.30, 'leaf', 'enamel-rust', (.76, .72, .58)) + carton((-0.01, g, z), (.60, .26, .05), 0, 0.062, 0.2) + bottle((0.07, g, z), 0.031, 0.27, 'amber', 'enamel', (.60, .44, .16)) + milk((0.145, g, z), 0.033, 0.25, (.55, .58, .56), 0.9, 'enamel-blue')
    g = 1.094; p += bottle((-0.17, g, z), 0.027, 0.17, 'enamel-rust', 'liner', (.80, .76, .64)) + color_bottle((-0.105, g, z), 0.026, 0.155, (.66, .44, .04)) + glass_jar((-0.035, g, z), 0.03, 0.10, (.30, .34, .08), 0.9, lid='enamel') + glass_jar((0.035, g, z), 0.03, 0.11, (.50, .08, .04), 0.88, lid='oak') + bottle((0.10, g, z), 0.024, 0.18, 'amber', 'soot', (.74, .20, .08)) + bottle((0.16, g, z), 0.024, 0.165, 'soot', 'enamel-rust', (.78, .74, .60))
    g = 1.404; p += [pot(0.032, 0.05, (-0.165, g, z), 'ceramic', foot=0.8), *glass_jar((-0.09, g, z), 0.028, 0.065, (.62, .30, .05), 0.85, lid='enamel'), *glass_jar((-0.025, g, z), 0.028, 0.065, (.40, .05, .08), 0.85, lid='oak')]; p += sum([ripe('egg', (0.05 + i * 0.047, g + 0.002, z), 60 + i, (0, 30 * i, 0)) for i in range(3)], [])
    # The butter behind its flap.
    p += [slab((w, 0.008, RACK - 0.02), (0, 1.60, FRONT + 0.05), 'liner', radius=0.015), box((w - 0.03, 0.09, 0.004), (0, 1.65, FRONT + RACK - 0.012), 'glass', bevel=0), box((w - 0.02, 0.012, RACK - 0.02), (0, 1.70, FRONT + 0.05), 'liner', bevel=0.004), box((0.10, 0.035, 0.045), (-0.07, 1.623, z), 'wax', bevel=0.004), box((0.09, 0.03, 0.045), (0.08, 1.62, z), 'steel', bevel=0.003)]
    return [move(o, (-M['hinge'][0], 0, -M['hinge'][1])) for o in flat(p)]


def color_bottle(at, r, h, c): return [color_faces(lathe([(0, 0), (r, 0), (r, h * 0.62), (r * 0.5, h * 0.8), (0, h * 0.8)], at, 'book', segs=22), c), lathe([(r * 0.5, 0), (r * 0.4, h * 0.16), (r * 0.14, h * 0.24), (0, h * 0.24)], (at[0], at[1] + h * 0.79, at[2]), 'liner', segs=18)]


def build():
    """The rooms' insides, and the doors' as objects that turn about the same hinge as the doors."""
    f = ITEMS['fridge']; rng.seed(77); hx, hz = M['hinge']; c, s = math.cos(f['rotY']), math.sin(f['rotY']); x, y, z = f['base']; hinge = (x + hx * c + hz * s, y, z - hx * s + hz * c)
    return [join('fridge-inside', flat(fridge_room() + [frame(*f['size'], COVER)]), f['base'], f['rotY']), join('freezer-inside', flat(freezer_room()), f['base'], f['rotY'])] + [join(f'{k}-door-inside', door_inside(k), hinge, f['rotY']) for k in ('fridge', 'freezer')]


def swing(obs, degrees):
    """Turns the doors, and what is on their backs, from shut."""
    r = ITEMS['fridge']['rotY'] + math.radians(degrees)
    for o in obs:
        if '-door' in o.name: at = o.matrix_world.translation.copy(); o.matrix_world = Matrix.Translation(at) @ Matrix.Rotation(r, 4, 'Z')


def lamp():
    """Its own light: from the ceiling and from both edges of the mouth, inward."""
    f = ITEMS['fridge']; m = Matrix.Translation(V(*f['base'])) @ Matrix.Rotation(f['rotY'], 4, 'Z')
    def area(at, way, size, watts):
        d = bpy.data.lights.new('Lamp-cold', 'AREA'); d.shape = 'RECTANGLE'; d.size, d.size_y = size; d.energy = watts; o = bpy.data.objects.new('Lamp-cold', d); bpy.context.scene.collection.objects.link(o)
        o.matrix_world = m @ Matrix.Translation(V(*at)) @ V(*way).to_track_quat('-Z', 'Y').to_matrix().to_4x4()
    top = M['mouths']['fridge'][1]; low = M['mouths']['freezer'][1]
    area((0, top - 0.02, -0.02), (0, -1, 0.05), (0.26, 0.12), 2.2); area((0, low - 0.018, -0.03), (0, -1, 0.1), (0.2, 0.08), 1.0)
    for s_ in (-1, 1): area((s_ * (M['side'] - 0.012), 1.24, -0.185), (-s_, 0, 0.55), (0.03, 1.0), 2.4); area((s_ * (M['side'] - 0.012), 0.34, -0.185), (-s_, 0, 0.55), (0.03, 0.34), 0.8)
    # What the kitchen throws on the backs of the doors.
    area((-0.75, 1.15, -0.55), (1, 0, 0.12), (0.5, 1.4), 7)
    area((-0.45, 1.1, -1.5), (0.25, 0, 1), (0.8, 1.4), 9)
