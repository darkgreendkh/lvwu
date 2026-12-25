"""First floor: bedroom, study, bathroom. Item-local like furniture.py: x right, y up from the floor, front toward -z."""
from furniture import *

WARM_HILLS = [(.70, .62, .50), (.60, .44, .31), (.44, .27, .17), (.27, .16, .11), (.14, .09, .07)]
MIST = [(.70, .70, .67), (.56, .59, .57), (.42, .47, .45), (.30, .35, .33), (.20, .24, .22)]


def gone(solids):
    for o in solids: bpy.data.objects.remove(o, do_unlink=True)


# ---------------------------------------------------------------- bedroom

def bed(w, h, d):
    p, back, foot = [], d / 2, -d / 2
    # Oak frame on short legs, slatted headboard.
    for s in (-1, 1): p.append(box((0.035, 0.16, d - 0.06), (s * (w / 2 - 0.02), 0.24, 0), 'oak', bevel=0.006, grain='z'))
    p.append(box((w - 0.04, 0.16, 0.035), (0, 0.24, foot + 0.025), 'oak', bevel=0.006))
    p.append(box((w - 0.08, 0.02, d - 0.1), (0, 0.29, 0), 'oak', bevel=0))
    for x in (-1, 1):
        for z in (-1, 1): p.append(tube([(x * (w / 2 - 0.1), 0, z * (d / 2 - 0.14)), (x * (w / 2 - 0.1), 0.17, z * (d / 2 - 0.14))], [0.02, 0.026], 'oak'))
    for s in (-1, 1): p.append(box((0.05, 1.08, 0.04), (s * (w / 2 - 0.025), 0.54, back - 0.025), 'oak', bevel=0.006, grain='y'))
    p += [box((w, 0.05, 0.045), (0, 1.09, back - 0.025), 'oak', bevel=0.008), box((w - 0.1, 0.05, 0.03), (0, 0.42, back - 0.025), 'oak', bevel=0.004)]
    n = 26
    p += one_light([box((0.022, 0.64, 0.016), ((i - (n - 1) / 2) * (w - 0.14) / (n - 1), 0.755, back - 0.025), 'oak', bevel=0.003, grain='y', seg=1) for i in range(n)], (w / 2 - 0.05, 0.445, back - 0.034), (0.1 - w, 0, 0), (0, 0.62, 0))
    top = 0.525
    p += soft_box(w - 0.09, 0.22, d - 0.12, (0, top - 0.11, -0.005), 'linen-white', r=0.045, puff=(0.004, 0.004, 0.004), step=0.06, seed=71)
    # Pillows: two leaning against the headboard, two in front, a small one.
    for s in (-1, 1):
        p += pillow(0.72, 0.17, (s * 0.42, top + 0.222, back - 0.165), 'linen-white', rot=(17, s * 2, s * 1.5), chop=0.10, seed=72 + s, tall=0.47)
        p += pillow(0.68, 0.16, (s * 0.40, top + 0.190, back - 0.335), 'linen-sand', rot=(30, -s * 4, -s * 2), chop=0.16, seed=75 + s, tall=0.43)
    p += pillow(0.46, 0.13, (0.06, top + 0.186, back - 0.525), 'linen-green', rot=(38, 7, 5), chop=0.22, seed=78)
    # Duvet, hanging over both sides and the foot; its turned-back end; a throw across the foot. The frame is 1.8 m wide: they hang just clear of it.
    half, foot = w / 2 + 0.012, foot - 0.012
    p += bedding(half, foot, 0.47, top + 0.008, 0.25, 'linen-white', thick=0.026, seed=81)
    p += bedding(half, 0.15, 0.485, top + 0.008, 0.25, 'linen-white', foot=False, lift=0.030, thick=0.022, seed=81)
    p += bedding(half, -0.90, -0.40, top + 0.008, 0.29, 'wool-moss', foot=False, lift=0.030, thick=0.007, seed=81, skew=0.025, fringe=0.05)
    return p


def nightstand(w, h, d, things):
    p = [box((w, 0.022, d), (0, h - 0.011, 0), 'oak'), box((w, 0.018, d), (0, 0.13, 0), 'oak'), box((w - 0.044, 0.018, d - 0.02), (0, 0.32, 0.005), 'oak')]
    for s in (-1, 1): p.append(box((0.022, h - 0.14, d), (s * (w / 2 - 0.011), (h - 0.022 + 0.139) / 2, 0), 'oak', grain='y'))
    p += [box((w - 0.05, 0.145, 0.018), (0, 0.402, -d / 2 + 0.012), 'oak', bevel=0.002), box((w - 0.04, h - 0.15, 0.008), (0, h / 2 + 0.06, d / 2 - 0.006), 'oak', bevel=0)]
    p.append(lathe([(0.013, 0), (0.014, 0.014), (0.009, 0.02), (0, 0.021)], (0, 0.402, -d / 2 + 0.003), 'brass', segs=18, rot=(-90, 0, 0)))
    p += legs(w, d, 0.13, 'oak', r=0.014, splay=0.0, inset=0.04)
    return p + things


def nightstand_w(w, h, d):
    t = book((-0.08, h, 0.02), 0.16, 0.23, 0.028, BOOK[4], rot=(0, 82, 0)) + book((-0.075, h + 0.028, 0.02), 0.14, 0.21, 0.022, BOOK[8], rot=(0, 95, 0)) + glasses((-0.08, h + 0.05, -0.02), 15)
    t += [pot(0.035, 0.1, (0.13, h, -0.06), 'ceramic', wall=0.003, foot=0.85, lip=0.5)] + vase_with_sprigs((0.12, h, 0.1), r=0.04, h=0.13, n=4, seed=14, height=0.26)
    return nightstand(w, h, d, t + row_of_books(-0.2, 0.08, 0.14, -0.13, 0.17))


def nightstand_e(w, h, d):
    t = mug((-0.15, h, -0.08), 'ceramic-dark', turn=215) + book((0.13, h, -0.1), 0.13, 0.19, 0.02, BOOK[1], rot=(0, 78, 0))
    return nightstand(w, h, d, t + basket((0, 0.14, 0), w - 0.09, 0.13, d - 0.06))


def table_lamp(w, h, d):
    return [lathe([(0, 0), (0.05, 0), (0.054, 0.004), (0.075, 0.05), (0.078, 0.085), (0.06, 0.135), (0.024, 0.17), (0.02, 0.19), (0, 0.19)], (0, 0, 0), 'ceramic-dark', segs=40), tube([(0, 0.18, 0), (0, h - 0.06, 0)], 0.006, 'brass', segs=10)] + \
        [tube([(0, h - 0.035, 0), (0.088 * math.cos(a), h - 0.03, 0.088 * math.sin(a))], 0.0015, 'brass', segs=6) for a in (0, 2.09, 4.19)]


def bench(w, h, d):
    p = legs(w, d, h - 0.05, 'oak', r=0.019, splay=0.012, inset=0.05)
    for s in (-1, 1): p += [tube([(-w / 2 + 0.05, h - 0.06, s * (d / 2 - 0.05)), (w / 2 - 0.05, h - 0.06, s * (d / 2 - 0.05))], 0.016, 'oak'), tube([(s * (w / 2 - 0.05), h - 0.06, -d / 2 + 0.05), (s * (w / 2 - 0.05), h - 0.06, d / 2 - 0.05)], 0.016, 'oak')]
    # Seat of paper cord wound over the rails.
    n = 74
    cords = [tube([(x, h - 0.07, -d / 2 + 0.03), (x, h - 0.04, -d / 2 + 0.034), (x, h - 0.036, 0), (x, h - 0.04, d / 2 - 0.034), (x, h - 0.07, d / 2 - 0.03)], 0.0088, 'cord', segs=6, caps=False) for x in ((i - (n - 1) / 2) * (w - 0.14) / (n - 1) for i in range(n))]
    p += one_light(cords, (-w / 2 + 0.06, h - 0.026, d / 2 - 0.028), (w - 0.12, 0, 0), (0, 0, 0.056 - d))
    # Folded blankets.
    for i in range(3): p += soft_box(0.44 - 0.012 * i, 0.034, 0.32, (-0.36, h - 0.008 + i * 0.034, 0.0), ('wool-grey', 'linen-white', 'wool-throw')[i], r=0.015, puff=(0.002, 0.003, 0.002), wrinkle=0.002, rot=(0, 3 - 3 * i, 0), seed=91 + i, piping=False)
    return p


def wardrobe(w, h, d):
    """Four tall oak doors, the middle pair reeded."""
    p = [box((w, h - 0.08, d - 0.03), (0, h / 2 + 0.04, 0.015), 'oak', bevel=0.003, grain='y'), box((w - 0.04, 0.08, d - 0.09), (0, 0.04, 0.02), 'soot', bevel=0)]
    dw, f = (w - 0.02) / 4, -d / 2 + 0.012; reeded = []
    for i in range(4):
        x = -w / 2 + 0.01 + dw * (i + 0.5)
        door = box((dw - 0.004, h - 0.11, 0.022), (x, h / 2 + 0.035, f), 'oak-shade' if i in (1, 2) else 'oak', bevel=0.002, grain='y')
        if i in (1, 2): reeded += [box((0.0185, h - 0.13, 0.014), (x + (k - 9) * (dw - 0.03) / 19, h / 2 + 0.035, f - 0.014), 'oak', bevel=0.006, grain='y', seg=3) for k in range(19)] + [door]
        else: p.append(door)
        s = 1 if i % 2 == 0 else -1
        p.append(tube([(x + s * (dw / 2 - 0.028), 0.95, f - 0.036), (x + s * (dw / 2 - 0.028), 1.25, f - 0.036)], 0.006, 'black-metal', segs=10))
        for y in (0.98, 1.22): p.append(tube([(x + s * (dw / 2 - 0.028), y, f - 0.036), (x + s * (dw / 2 - 0.028), y, f)], 0.004, 'black-metal', segs=8))
    p += one_light(reeded, (dw, 0.09, f - 0.022), (-2 * dw, 0, 0), (0, h - 0.11, 0))
    # Boxes on top stay below the ceiling.
    p += basket((-0.55, h, 0.03), 0.5, 0.24, 0.38) + [slab((0.52, 0.2, 0.4), (0.4, h + 0.101, 0.03), 'linen-sand', radius=0.02, bevel=0.006), slab((0.535, 0.05, 0.415), (0.4, h + 0.205, 0.03), 'linen-sand', radius=0.02, bevel=0.006)]
    return p


def lounge_chair(w, h, d):
    """Rounded wool-loop armchair on oak feet."""
    p = legs(w - 0.08, d - 0.08, 0.14, 'oak', r=0.02, splay=0.015)
    p.append(loft([(0, 0, 0.13), (w / 2 - 0.10, d / 2 - 0.10, 0.13), (w / 2 - 0.05, d / 2 - 0.05, 0.16), (w / 2 - 0.05, d / 2 - 0.05, 0.27), (w / 2 - 0.08, d / 2 - 0.08, 0.29), (0, 0, 0.29)], (0, 0, 0), 'boucle', power=3.6))
    p.append(cushion(w - 0.24, 0.17, d - 0.2, (0, 0.355, -0.075), 'boucle', puff=2.4, slack=0.04, step=0.032, crown=0.3, seed=101))
    # Back and arms in one soft roll, lower towards the front.
    path = [((w / 2 - 0.085) * math.sin(a), 0, 0.02 + (d / 2 - 0.105) * math.cos(a) ** 1 if abs(a) < 1.571 else 0.02) for a in np.linspace(-1.571, 1.571, 23)]
    path = [(path[0][0], 0, -d / 2 + 0.11), (path[0][0], 0, -d / 4)] + path + [(path[-1][0], 0, -d / 4), (path[-1][0], 0, -d / 2 + 0.11)]
    bm = bmesh.new(); layer = bm.loops.layers.uv.new('UVMap')
    rows = []
    n, m = len(path), 16
    for i, (x, _, z) in enumerate(path):
        a, b = Vector(path[max(0, i - 1)]), Vector(path[min(n - 1, i + 1)])
        along = (b - a).normalized(); out = Vector((along.z, 0, -along.x))
        back = max(0.0, min(1.0, (z + 0.12) / (d / 2 - 0.02)))
        top = 0.56 + (h - 0.56) * back ** 0.8
        mid, half = (top + 0.2) / 2, (top - 0.2) / 2
        row = []
        for k in range(m):
            q = 6.283185 * k / m
            c, s = math.cos(q), math.sin(q)
            c, s = math.copysign(abs(c) ** 0.7, c), math.copysign(abs(s) ** 0.7, s)
            lump = 0.006 * noise.noise(Vector((x * 7, s * 2, z * 7)))
            row.append(bm.verts.new(Vector((x, mid + s * half, z)) + out * (c * (0.075 + lump) - 0.025 * back * s)))
        rows.append(row)
    for a, b in zip(rows, rows[1:]):
        for k in range(m):
            f = bm.faces.new((a[k], a[(k + 1) % m], b[(k + 1) % m], b[k])); f.normal_update()
    for r in (rows[0], rows[-1]):
        c = bm.verts.new(sum((v.co for v in r), Vector()) / m + Vector((0, 0, -0.03)))
        for k in range(m): bm.faces.new((c, r[k], r[(k + 1) % m]))
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces[:])
    for f in bm.faces:
        for lp in f.loops: lp[layer].uv = project(lp.vert.co, f.normal)
    p.append(finish(bm, 'shell', 'boucle', uv=True))
    p.append(cushion(0.40, 0.30, 0.10, (0.04, 0.55, d / 2 - 0.27), 'linen-rust', puff=5, slack=0.06, step=0.024, crown=0.55, rot=(20, 6, -4), seed=103))
    return p


def round_table(w, h, d):
    r = w / 2
    p = [lathe([(0, h - 0.026), (r - 0.008, h - 0.026), (r, h - 0.018), (r, h - 0.006), (r - 0.006, h), (0, h)], (0, 0, 0), 'walnut', segs=48)]
    for a in (30, 150, 270): p.append(tube([(math.cos(math.radians(a)) * (r - 0.05), 0, math.sin(math.radians(a)) * (r - 0.05)), (math.cos(math.radians(a)) * (r - 0.1), h - 0.02, math.sin(math.radians(a)) * (r - 0.1))], [0.011, 0.016], 'walnut'))
    return p


def side_table_bed(w, h, d):
    return round_table(w, h, d) + mug((0.09, h, -0.05), turn=60) + book((-0.06, h, 0.03), 0.14, 0.21, 0.024, BOOK[0], rot=(0, 70, 0))


# ---------------------------------------------------------------- study

def desk(w, h, d):
    p = [slab((w, 0.034, d), (0, h - 0.017, 0), 'walnut', radius=0.03, bevel=0.006)] + legs(w, d, h - 0.03, 'walnut', r=0.026, splay=0.015, inset=0.08)
    p.append(box((w - 0.22, 0.09, 0.02), (0, h - 0.08, d / 2 - 0.1), 'walnut'))
    p.append(box((0.62, 0.1, d - 0.2), (0.0, h - 0.085, 0.0), 'walnut', bevel=0.003))
    p.append(tube([(-0.05, h - 0.085, -d / 2 + 0.082), (0.05, h - 0.085, -d / 2 + 0.082)], 0.005, 'brass', segs=8))
    # Someone sits on the -z side: notebook in front, pen, letters, a pot of pencils, tea, books on the left.
    p += open_book((-0.02, h, -0.12), 176)
    p += [tube([(0.24, h + 0.005, -0.16), (0.27, h + 0.005, -0.03)], 0.0045, 'black-metal', segs=10), tube([(0.27, h + 0.005, -0.03), (0.2725, h + 0.005, -0.02)], [0.0045, 0.001], 'brass', segs=8)]
    for i, (x, z, t) in enumerate(((0.44, -0.06, 12), (0.46, -0.04, -4), (0.43, -0.02, 5))): p.append(box((0.21, 0.0009, 0.297), (x, h + 0.001 + i * 0.0011, z), 'paper', bevel=0, rot=(0, t, 0)))
    p += [pot(0.04, 0.1, (-0.36, h, 0.18), 'ceramic-dark', wall=0.004, foot=0.95)]
    for i in range(6): p.append(tube([(-0.36 + 0.012 * math.cos(i * 2.1), h + 0.01, 0.18 + 0.012 * math.sin(i * 2.1)), (-0.36 + 0.034 * math.cos(i * 2.1), h + 0.165 + 0.01 * (i % 3), 0.18 + 0.034 * math.sin(i * 2.1))], 0.0035, ('oak', 'walnut', 'black-metal')[i % 3], segs=6))
    p += mug((-0.30, h, -0.13), turn=150)
    for i, (bw, bh, t, k) in enumerate(((0.2, 0.27, 0.034, 9), (0.17, 0.245, 0.028, 0), (0.16, 0.23, 0.02, 8), (0.13, 0.19, 0.024, 3))): p += book((-0.66, h + (0, 0.034, 0.062, 0.082)[i], 0.06), bw, bh, t, BOOK[k], rot=(0, (86, 94, 79, 101)[i], 0))
    p += pot_plant((-0.66, h + 0.106, 0.06), 0.045, 0.075, seed=33, n=18, reach=0.15)
    return p


def desk_lamp(w, h, d):
    p = [lathe([(0, 0), (0.075, 0), (0.077, 0.004), (0.074, 0.014), (0.012, 0.018)], (0, 0, 0), 'brass', segs=36), tube([(0.0, 0.015, 0.04), (0.0, 0.28, 0.045), (0.0, 0.40, 0.02), (0.0, 0.425, -0.02)], 0.006, 'brass', segs=10, smooth_path=6)]
    return p + [lathe([(0.012, h - 0.018), (0.014, h), (0, h)], (0, 0, -0.02), 'brass', segs=18)]


def desk_chair(w, h, d):
    p = dining_chair(w, h, d)
    gone(p[-1:]); p = p[:-1]
    p.append(cushion(w - 0.08, 0.07, d - 0.13, (0, 0.46, -0.015), 'leather', puff=1.8, slack=0.03, step=0.03, crown=0.3, seed=111))
    for s in (-1, 1):
        x = s * (w / 2 - 0.03)
        p.append(tube([(x, 0.665, -d / 2 + 0.08), (x, 0.675, 0.0), (x * 0.98, 0.70, d / 2 - 0.07)], [0.013, 0.016, 0.012], 'oak', smooth_path=5)); p.append(tube([(x * 0.99, 0.42, -d / 2 + 0.07), (x, 0.665, -d / 2 + 0.09)], [0.015, 0.012], 'oak'))
    return p


def book_wall(w, h, d):
    """Bays of 60 cm by six rows, floor to head height, filled the way books get filled."""
    t, p, n, rows = 0.024, [], round(w / 0.6), 6
    base, cell = 0.09, (w - t) / n
    ys = [base + (h - base - t) * k / rows for k in range(rows + 1)]
    for i in range(n + 1): p.append(box((t, h, d), (-w / 2 + t / 2 + i * cell, h / 2, 0), 'oak', grain='y'))
    for y in ys:
        for i in range(n): p.append(box((cell - t, t, d - 0.012), (-w / 2 + t + i * cell + (cell - t) / 2, y + t / 2, 0.004), 'oak', bevel=0.002, seg=1))
    p += [box((w - 0.03, h - 0.1, 0.008), (0, h / 2 + 0.03, d / 2 - 0.008), 'oak', bevel=0, grain='x'), box((w - 0.05, base, 0.02), (0, base / 2, -d / 2 + 0.05), 'oak', bevel=0)]
    room, clear, z = cell - t, ys[1] - ys[0] - t, -d / 2 + 0.05
    x0 = lambda i: -w / 2 + t + i * cell
    tall = clear * 0.93
    special = {(0, 4): 'vase', (1, 1): 'flat', (2, 3): 'picture', (3, 5): 'plant', (4, 2): 'globe', (5, 4): 'flat', (6, 1): 'bowl', (0, 0): 'basket', (3, 0): 'basket', (6, 0): 'basket', (6, 3): 'jars', (4, 4): 'camera', (1, 5): 'jars', (7, 2): 'flat', (8, 4): 'plant', (8, 0): 'basket', (7, 5): 'picture'}
    for r in range(rows):
        y = ys[r] + t
        for i in range(n):
            a, mid = x0(i), x0(i) + room / 2
            kind = special.get((i, r))
            if kind == 'basket': p += basket((mid, y, 0.0), room - 0.05, clear * 0.72, d - 0.07); continue
            fill = {None: rng.choice((0.98, 0.98, 0.9, 0.8, 0.66)), 'vase': 0.5, 'flat': 0.45, 'picture': 0.0, 'plant': 0.42, 'globe': 0.45, 'bowl': 0.4, 'jars': 0.3, 'camera': 0.55}[kind]
            if fill: p += row_of_books(a, a + room * fill, y, z, tall, edge=0)
            q = a + room * (fill + 1) / 2
            if kind == 'vase': p.append(lathe([(0, 0), (0.045, 0), (0.075, 0.08), (0.06, 0.17), (0.025, 0.22), (0.032, 0.25), (0.026, 0.25), (0.02, 0.21)], (q, y, 0), 'ceramic', segs=32))
            if kind == 'flat':
                for k in range(5): p += book((q, y + k * 0.027, 0.0), 0.17 - k * 0.006, 0.24 - k * 0.01, 0.027, BOOK[(k * 5 + i) % 12], rot=(0, 90 + (3, -5, 8, -2, 5)[k], 0))
                p.append(pot(0.04, 0.05, (q, y + 0.135, 0), 'ceramic-dark', foot=0.6))
            if kind == 'picture': p += picture((mid, y, 0.09), room * 0.72, clear * 0.8, MIST, seed=2)
            if kind == 'plant': p += pot_plant((q, y, -0.02), 0.06, 0.11, seed=41, n=20, reach=0.2)
            if kind == 'globe':
                p += [color_faces(lathe([(0.085 * math.cos(u), 0.085 * math.sin(u)) for u in np.linspace(-1.5708, 1.5708, 15)], (q, y + 0.155, 0), 'book', segs=28), (.20, .30, .33)), lathe([(0, 0), (0.055, 0), (0.05, 0.012), (0.012, 0.02), (0.009, 0.06), (0, 0.06)], (q, y, 0), 'walnut', segs=28)]
                p.append(tube([(q + 0.096 * math.cos(u), y + 0.155 + 0.096 * math.sin(u), 0.0) for u in np.linspace(-1.57, 1.57, 17)], 0.004, 'brass', segs=8))
            if kind == 'bowl': p.append(pot(0.1, 0.09, (q, y, 0), 'walnut', wall=0.008, foot=0.45))
            if kind == 'jars':
                for k, (r_, hh) in enumerate(((0.05, 0.2), (0.042, 0.14), (0.05, 0.1))): p.append(lathe([(0, 0), (r_, 0), (r_ + 0.004, hh * 0.5), (r_ * 0.7, hh * 0.9), (r_ * 0.72, hh), (0, hh)], (a + room * (0.42 + 0.23 * k), y, 0.02 * (k - 1)), ('ceramic-dark', 'ceramic', 'wicker')[k], segs=28))
            if kind == 'camera':
                p += [slab((0.14, 0.08, 0.055), (q, y + 0.041, -0.02), 'black-metal', radius=0.015, bevel=0.006), lathe([(0.03, 0), (0.03, 0.035), (0.026, 0.037), (0.022, 0.02), (0, 0.022)], (q, y + 0.04, -0.045), 'black-metal', segs=28, rot=(-90, 0, 0)), box((0.05, 0.02, 0.04), (q, y + 0.088, -0.02), 'steel', bevel=0.004)]
    # On top, up to the ceiling's shadow: two leaning pictures and a long box.
    p += picture((-1.2, h, 0.10), 0.36, 0.27, WARM_HILLS, seed=1) + basket((1.3, h, 0.0), 0.5, 0.2, d - 0.08)
    # And two pots whose strands hang down before the books.
    for x, seed in ((-2.05, 51), (0.35, 52)): p += trailing_pot((x, h, -0.055), 0.075, 0.12, seed, edge=d / 2 - 0.055)
    return p


def reading_chair(w, h, d):
    p = armchair(w, 0.8, d)
    hard = [box((0.1, 0.35, d - 0.1), (w / 2 - 0.045, 0.40, 0), 'leather', bevel=0.02), box((w - 0.16, 0.12, d - 0.2), (0, 0.35, -0.06), 'leather', bevel=0.04)]
    th = drape(0.42, 0.8, (w / 2 - 0.1, 0.70, -0.02), 'wool-throw', hard, rot=90, frames=50, step=0.026)
    for v in th.data.vertices: v.co.x = min(v.co.x, w / 2 + 0.05)
    gone(hard)
    return p + [th]


# ---------------------------------------------------------------- bathroom

def folded_towels(at, n=3, w=0.34, d=0.24, seed=0, mats=('towel', 'towel', 'linen-sand')):
    return [cushion(w - 0.01 * i, 0.042, d, (at[0], at[1] + 0.024 + i * 0.043, at[2]), mats[i % 3], puff=1.4, slack=0.03, step=0.024, crown=0.25, rot=(0, (i * 37 + seed) % 7 - 3, 0), seed=121 + i + seed) for i in range(n)]


def bathtub(w, h, d):
    a, b = w / 2, d / 2
    p = [loft([(0, 0, 0.0), (a - 0.24, b - 0.13, 0.0), (a - 0.17, b - 0.085, 0.02), (a - 0.07, b - 0.045, 0.28), (a - 0.012, b - 0.008, h - 0.03), (a, b, h - 0.014), (a - 0.004, b - 0.004, h - 0.003), (a - 0.018, b - 0.016, h),
               (a - 0.04, b - 0.036, h - 0.006), (a - 0.055, b - 0.05, h - 0.04), (a - 0.11, b - 0.085, 0.3), (a - 0.19, b - 0.14, 0.17), (a - 0.32, b - 0.22, 0.135), (0, 0, 0.128)], (0, 0, 0), 'sanitary', segs=72, power=2.7)]
    p.append(lathe([(0.03, 0), (0.028, 0.004), (0, 0.005)], (0.36, 0.131, 0), 'brass', segs=24))
    # Tap over the wall side; oak tray across with soap, a candle and a book; a towel over the rim.
    z = b - 0.03
    p += [tube([(0.0, h - 0.004, z), (0.0, h + 0.2, z), (0.0, h + 0.235, z - 0.03), (0.0, h + 0.235, z - 0.15), (0.0, h + 0.215, z - 0.17)], 0.011, 'brass', segs=12, smooth_path=6), lathe([(0.026, 0), (0.024, 0.01), (0.012, 0.014)], (0.0, h - 0.004, z), 'brass', segs=24)]
    for s in (-1, 1): p += [lathe([(0.022, 0), (0.02, 0.03), (0.012, 0.036), (0.012, 0.05), (0, 0.051)], (s * 0.11, h - 0.004, z), 'brass', segs=20), tube([(s * 0.11, h + 0.04, z), (s * 0.155, h + 0.05, z)], 0.0045, 'brass', segs=8)]
    p.append(slab((0.17, 0.018, d + 0.02), (-0.30, h + 0.009, 0), 'oak', radius=0.02, grain='z'))
    y = h + 0.018
    p += [lathe([(0, 0), (0.034, 0), (0.036, 0.075), (0.033, 0.075), (0.032, 0.05), (0, 0.05)], (-0.30, y, 0.2), 'ceramic', segs=28), pot(0.05, 0.02, (-0.30, y, -0.24), 'ceramic-dark', wall=0.004, foot=0.7), slab((0.07, 0.022, 0.045), (-0.30, y + 0.018, -0.24), 'wax', radius=0.018, bevel=0.007, rot=25)]
    p += book((-0.30, y, -0.02), 0.12, 0.18, 0.018, BOOK[6], rot=(0, 97, 0))
    # A bath towel, folded once lengthwise, hung smoothly over the near rim; it follows the curve of the tub.
    x0 = 0.27; rim = lambda x: b * (1 - min(1, abs(x + x0) / a) ** 2.7) ** (1 / 2.7)
    way = lambda out, into: [(0.017, h - out), (0.018, h - out / 2), (0.014, h - 0.03), (0.006, h - 0.002), (-0.018, h + 0.009), (-0.042, h - 0.004), (-0.062, h - 0.05), (-0.078, h - into * 0.6), (-0.100, h - into)]
    for lift, out, into, wide in ((0.0, 0.33, 0.21, 0.35), (0.013, 0.31, 0.225, 0.342)):
        p += [move(o, (x0, 0, 0)) for o in towel_over(way(out, into), wide, 'towel', thick=0.011, bend=rim, bands=((0.055, 0.075, 'linen-sand'), (0.085, 0.092, 'linen-sand')) if lift else (), seed=3, lift=lift)]
    return p


def shower(w, h, d):
    """Walk-in: low stone tray, two fixed panes, rain head on a riser. Walls behind (+z) and at -x."""
    pane = w * 0.38
    p = [box((w, 0.05, d), (0, 0.025, 0), 'stone-tile', bevel=0.004), box((0.7, 0.004, 0.06), (0.0, 0.0515, d / 2 - 0.09), 'steel', bevel=0.001)]
    p += [box((0.008, h - 0.06, d - 0.02), (w / 2 - 0.012, h / 2 + 0.02, 0), 'glass', bevel=0), box((pane, h - 0.06, 0.008), (w / 2 - pane / 2 - 0.02, h / 2 + 0.02, -d / 2 + 0.012), 'glass', bevel=0)]
    p += [box((0.02, 0.02, d - 0.004), (w / 2 - 0.012, h, 0), 'black-metal'), box((pane + 0.02, 0.02, 0.02), (w / 2 - pane / 2 - 0.01, h, -d / 2 + 0.012), 'black-metal'), box((0.02, h - 0.05, 0.02), (w / 2 - 0.012, h / 2 + 0.03, -d / 2 + 0.012), 'black-metal'),
          box((0.016, h - 0.05, 0.02), (w / 2 - pane - 0.025, h / 2 + 0.03, -d / 2 + 0.012), 'black-metal'), box((0.02, h - 0.05, 0.016), (w / 2 - 0.012, h / 2 + 0.03, d / 2 - 0.01), 'black-metal')]
    x, z = -0.06, d / 2 - 0.035
    p += [tube([(x, 1.02, z), (x, 2.1, z), (x, 2.17, z - 0.05), (x, 2.17, z - 0.36), (x, 2.13, z - 0.39)], 0.0105, 'brass', segs=12, smooth_path=6), lathe([(0.0, 0.03), (0.02, 0.028), (0.12, 0.012), (0.122, 0), (0, 0)], (x, 2.105, z - 0.39), 'brass', segs=44)]
    p += [tube([(x - 0.14, 1.02, z), (x + 0.14, 1.02, z)], 0.02, 'brass', segs=16)] + [lathe([(0.024, 0), (0.024, 0.035), (0, 0.037)], (x + s * 0.14, 1.02, z), 'brass', segs=20, rot=(0, 0, -90 * s)) for s in (-1, 1)]
    for y in (1.02, 1.95): p.append(tube([(x, y, z), (x, y, d / 2 - 0.001)], 0.009, 'brass', segs=10))
    # Hand shower on its hose, a corner shelf with bottles.
    p += [tube([(x + 0.05, 1.0, z - 0.01), (x + 0.1, 0.55, z - 0.02), (x + 0.2, 0.52, z - 0.02), (x + 0.24, 0.95, z - 0.03), (x + 0.2, 1.36, z - 0.05)], 0.006, 'steel', segs=8, smooth_path=8), tube([(x + 0.2, 1.36, z - 0.05), (x + 0.2, 1.52, z - 0.075)], [0.01, 0.014], 'brass', segs=12), lathe([(0, 0.02), (0.045, 0.012), (0.046, 0), (0, 0)], (x + 0.2, 1.53, z - 0.1), 'brass', segs=28, rot=(-50, 0, 0))]
    p.append(slab((0.16, 0.012, 0.26), (-w / 2 + 0.075, 1.12, d / 2 - 0.17), 'oak', radius=0.02, grain='z'))
    for i, (r, k, m) in enumerate(((0.03, 0.17, 'ceramic-dark'), (0.03, 0.14, 'ceramic'), (0.026, 0.1, 'brass'))): p.append(lathe([(0, 0), (r, 0), (r, k * 0.8), (r * 0.4, k * 0.9), (r * 0.4, k), (0, k)], (-w / 2 + 0.07, 1.126, d / 2 - 0.09 - i * 0.075), m, segs=24))
    return p


MIRROR = (0.0, 1.57, 0.41)      # x, y, radius: the web page puts a live mirror here (src/render/mirror.ts reads the model)


def vanity(w, h, d):
    """Wall-hung oak drawers under a stone top, a bowl basin, round mirror, two lights."""
    top, back = h - 0.12, d / 2
    p = [box((w - 0.02, 0.40, d - 0.03), (0, top - 0.24, 0.012), 'oak', bevel=0.003), box((w, 0.035, d), (0, top - 0.018, 0), 'worktop', bevel=0.004)]
    for s in (-1, 1):
        for k in range(2):
            y = top - 0.14 - k * 0.195
            p.append(box((w / 2 - 0.016, 0.185, 0.02), (s * (w / 4 - 0.002), y, -d / 2 + 0.018), 'oak', bevel=0.002)); p.append(box((0.16, 0.006, 0.014), (s * w / 4, y + 0.092, -d / 2 + 0.006), 'brass', bevel=0.002))
    p.append(box((w - 0.08, 0.022, d - 0.1), (0, 0.19, 0.03), 'oak', bevel=0.004))
    for s in (-1, 1): p.append(box((0.022, 0.24, d - 0.12), (s * (w / 2 - 0.06), 0.31, 0.04), 'oak', bevel=0.003, grain='y'))
    p += folded_towels((-0.27, 0.2, 0.02), 4, seed=3) + folded_towels((0.1, 0.2, 0.02), 2, seed=5) + basket((0.4, 0.201, 0.03), 0.24, 0.17, 0.28)
    p.append(loft([(0, 0, 0), (0.13, 0.10, 0), (0.16, 0.13, 0.008), (0.225, 0.172, 0.115), (0.227, 0.174, 0.124), (0.219, 0.166, 0.125), (0.212, 0.16, 0.112), (0.15, 0.115, 0.025), (0.05, 0.04, 0.016), (0, 0, 0.015)], (0, top, -0.03), 'sanitary', segs=56, power=2.4))
    p.append(lathe([(0.02, 0), (0.018, 0.003), (0, 0.004)], (0, top + 0.015, -0.03), 'brass', segs=20))
    p += [tube([(0, top + 0.21, back), (0, top + 0.21, back - 0.17), (0, top + 0.19, back - 0.19)], 0.0105, 'brass', segs=12, smooth_path=5), lathe([(0.03, 0), (0.028, 0.008), (0.012, 0.01)], (0, top + 0.21, back), 'brass', segs=24, rot=(-90, 0, 0))]
    p += [lathe([(0.026, 0), (0.024, 0.03), (0, 0.032)], (0.13, top + 0.21, back), 'brass', segs=20, rot=(-90, 0, 0)), tube([(0.13, top + 0.21, back - 0.028), (0.13, top + 0.265, back - 0.034)], 0.0045, 'brass', segs=8)]
    # Soap, a cup of brushes, a small plant.
    p += [lathe([(0, 0), (0.03, 0), (0.031, 0.11), (0.012, 0.13), (0.012, 0.15), (0, 0.151)], (-0.34, top, 0.02), 'ceramic-dark', segs=28), tube([(-0.34, top + 0.15, 0.02), (-0.34, top + 0.175, 0.02), (-0.34, top + 0.175, -0.02)], 0.0035, 'brass', segs=8), pot(0.034, 0.09, (-0.43, top, 0.08), 'ceramic', wall=0.004, foot=0.9)]
    for i in range(2): p.append(tube([(-0.435 + 0.01 * i, top + 0.01, 0.08), (-0.455 + 0.05 * i, top + 0.185, 0.095)], [0.003, 0.0045], ('oak', 'walnut')[i], segs=8))
    p += pot_plant((0.43, top, 0.08), 0.05, 0.085, seed=55, n=24, reach=0.2)
    x, y, r = MIRROR
    p.append(tube([(x + (r + 0.006) * math.cos(a), y + (r + 0.006) * math.sin(a), back - 0.014) for a in np.linspace(0, 2 * math.pi, 65)], 0.011, 'black-metal', segs=10, caps=False))
    for s in (-1, 1): p += [box((0.05, 0.12, 0.02), (s * (w / 2 - 0.2), 1.6, back - 0.01), 'brass', bevel=0.004), lathe([(0.0, -0.09), (0.034, -0.085), (0.04, 0.0), (0.034, 0.085), (0, 0.09)], (s * (w / 2 - 0.2), 1.6, back - 0.065), 'lamp@vanity', segs=28)]
    return p


def vanity_mirror(w, h, d):
    x, y, r = MIRROR
    o = lathe([(0, 0), (r, 0)], (x, y, d / 2 - 0.012), 'mirror', segs=64, rot=(-90, 0, 0))
    return o


def toilet(w, h, d):
    b = d / 2
    p = [loft([(0, 0, 0), (0.115, 0.17, 0), (0.12, 0.175, 0.01), (0.12, 0.185, 0.2), (0.165, 0.235, 0.33), (0.18, 0.25, 0.385), (0.178, 0.248, 0.395), (0.12, 0.18, 0.395), (0, 0, 0.395)], (0, 0, -0.085), 'sanitary', segs=56, power=2.3)]
    p.append(loft([(0, 0, 0), (0.183, 0.25, 0), (0.187, 0.254, 0.006), (0.187, 0.254, 0.022), (0.18, 0.247, 0.03), (0, 0, 0.034)], (0, 0.397, -0.083), 'sanitary', segs=56, power=2.4))
    p += [slab((w - 0.02, 0.36, 0.165), (0, 0.555, b - 0.085), 'sanitary', radius=0.05, bevel=0.01), slab((w, 0.022, 0.18), (0, h - 0.008, b - 0.092), 'sanitary', radius=0.05, bevel=0.006), box((0.22, 0.38, 0.2), (0, 0.19, b - 0.12), 'sanitary', bevel=0.03, seg=3)]
    p.append(lathe([(0.021, 0), (0.02, 0.006), (0, 0.007)], (0, h + 0.003, b - 0.09), 'brass', segs=24))
    p += folded_towels((-0.09, h + 0.003, b - 0.09), 1, 0.15, 0.13, 9)
    p += pot_plant((0.12, h + 0.003, b - 0.09), 0.04, 0.07, seed=61, n=16, reach=0.12)
    return p


# ---------------------------------------------------------------- on the walls and floors (part of the house)

def hangings():
    f2 = HOUSE['levels']['f2']
    out = {'bed': [], 'bath': [], 'study': [], 'landing': []}
    # Over the bed; in the corridor; between the study windows.
    out['bed'] += picture((-3.92, f2 + 1.32, Z0 + 0.015), 0.62, 0.8, MIST, lean=0, turn=180, seed=3) + picture((-2.88, f2 + 1.32, Z0 + 0.015), 0.62, 0.8, WARM_HILLS, lean=0, turn=180, seed=5)
    out['bed'] += picture((X0 + 0.015, f2 + 1.15, -2.1), 1.15, 0.82, BLUE_HILLS, lean=0, turn=-90, seed=11)
    for i, (x, b) in enumerate(((2.5, MIST), (3.1, BLUE_HILLS))): out['landing'] += picture((x, f2 + 1.25, BATH_S + 0.075), 0.42, 0.54, b, lean=0, turn=180, seed=7 + i)
    run = rug(4.4, 0.012, 0.8, 'wool-grey', 'linen-white', 76, 16)
    for o in run: move(o, (2.8, f2, -0.16))
    out['landing'] += run
    mat = rug(1.1, 0.018, 0.65, 'towel', 'linen-sand', 44, 26)
    for o in mat[:1]: move(o, (1.35, f2, -3.45))
    gone(mat[1:]); out['bath'].append(mat[0])
    study = rug(2.9, 0.016, 1.7, 'rug', 'linen-green', 88, 52)
    for o in study: move(o, (3.7, f2, 2.35))
    out['study'] += study
    # Towel rail beside the door, a hamper in the corner, a paper roll by the toilet.
    y, z, xc = f2 + 1.02, BATH_S - 0.072, 2.75
    out['bath'].append(tube([(xc - 0.3, y, z - 0.06), (xc + 0.3, y, z - 0.06)], 0.009, 'brass', segs=12))
    for x in (xc - 0.27, xc + 0.27): out['bath'].append(tube([(x, y, z), (x, y, z - 0.06)], 0.007, 'brass', segs=10))
    bar = [box((0.56, 0.02, 0.02), (xc, y, z - 0.06), 'towel', bevel=0.008)]
    tw = drape(0.40, 1.0, (xc - 0.02, y + 0.05, z - 0.075), 'towel', bar, frames=70, step=0.025, thickness=0.01)
    for v in tw.data.vertices: v.co.y = max(v.co.y, 0.02 - z - 0.012)          # not into the wall
    gone(bar); out['bath'].append(tw)
    out['bath'] += basket((STAIR_W - 0.29, f2, BATH_S - 0.27), 0.36, 0.5, 0.36)
    y, z = f2 + 0.72, ITEMS['toilet']['base'][2] + 0.38
    out['bath'] += [tube([(-0.168, y, z), (-0.10, y, z), (-0.10, y, z + 0.13)], 0.006, 'brass', segs=8), lathe([(0.02, 0), (0.052, 0), (0.052, 0.1), (0.02, 0.1)], (-0.10, y - 0.0, z + 0.02), 'paper', segs=32, rot=(90, 0, 0))]
    return out


MAKE_UP = {
    'rug-bed': lambda w, h, d: rug(w, h, d, 'rug', 'linen-green', 84, 54), 'bed': bed, 'nightstand-w': nightstand_w, 'nightstand-e': nightstand_e, 'bed-lamp': table_lamp, 'bed-bench': bench, 'wardrobe': wardrobe, 'armchair-bed': lounge_chair, 'side-table-bed': side_table_bed,
    'bathtub': bathtub, 'shower': shower, 'vanity': vanity, 'toilet': toilet, 'bath-stool': lambda w, h, d: stool(w, h, d) + folded_towels((0, h, 0), 3, 0.3, 0.26, 2),
    'desk': desk, 'desk-lamp': desk_lamp, 'desk-chair': desk_chair, 'book-wall': book_wall, 'armchair-study': reading_chair,
}
SHADES_UP = {'bed-lamp': lambda w, h, d: lamp_shade(0.085, 0.12, 0.19, h - 0.19), 'desk-lamp': lambda w, h, d: move(lathe([(0.10, h - 0.115), (0.085, h - 0.06), (0.03, h - 0.02), (0.012, h - 0.016), (0.03, h - 0.023), (0.082, h - 0.063), (0.097, h - 0.115)], (0, 0, 0), 'shade', segs=44), (0, 0, -0.02))}


def build():
    from house import room_at
    out = place(MAKE_UP, SHADES_UP, (), room_at)
    f = ITEMS['vanity']
    rng.seed(1)
    m = join('vanity_mirror', [vanity_mirror(*f['size'])], f['base'], f['rotY']); m['room'] = 'bath'
    return {'suite': out + [m]}
