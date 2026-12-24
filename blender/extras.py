"""What moves or comes and goes: the kettle, the rowing boat with its oars, the cat, the ducks. No light is baked for them, so they may change without touching the house.
blender -b -P blender/extras.py [-- look <node> <picture.jpg>]   -> public/assets/house/extras.glb"""
import sys; sys.path.insert(0, __file__.replace('\\', '/').rsplit('/', 1)[0])
from lib import *
import time
from furniture import mug

FUR = (0.60, 0.295, 0.115); DARK = (0.265, 0.098, 0.034); CREAM = (0.84, 0.735, 0.60)


def kettle():
    p = [lathe([(0, 0), (0.078, 0), (0.088, 0.012), (0.086, 0.06), (0.062, 0.108), (0.036, 0.12), (0.034, 0.126), (0.012, 0.132), (0.008, 0.14), (0.012, 0.15), (0, 0.156)], (0, 0, 0), 'steel', segs=40)]
    p.append(tube([(-0.07, 0.06, 0), (-0.11, 0.1, 0), (-0.128, 0.128, 0)], [0.017, 0.011, 0.009], 'steel', segs=14, smooth_path=4))
    p.append(tube([(-0.05, 0.1, 0), (-0.045, 0.185, 0), (0.045, 0.185, 0), (0.05, 0.1, 0)], 0.006, 'walnut', segs=10, smooth_path=6))
    return p


# --- the boat: bow toward -z, keel at y = 0, waterline at y = DRAUGHT
LONG, WIDE, DEEP = 3.5, 1.22, 0.44


def section(t, inset=0.0):
    """Half the hull's outline at `t` (0 stern .. 1 bow), keel to gunwale: [(x, y)]."""
    beam = WIDE / 2 * (0.76 + 0.24 * math.sin(min(1, t / 0.45) * math.pi / 2)) * (1 - max(0, (t - 0.45) / 0.55) ** 2.3) + 0.012
    rise = 0.03 * (1 - t) ** 2 + 0.17 * max(0, (t - 0.55) / 0.45) ** 2.2; top = DEEP + 0.05 * (1 - 2 * t) ** 2 + 0.09 * t ** 3
    out = []
    for k in range(9):
        a = k / 8; x = beam * math.sin(a * math.pi / 2) ** (0.72 + 0.5 * t); y = rise + (top - rise) * (1 - math.cos(a * math.pi / 2)) ** (0.92 - 0.25 * t)
        out.append((max(0, x - inset * min(1, a * 3)), y + inset * (1 - a)))
    return out


def shell(inset, mat, flip):
    n = 28; bm = bmesh.new(); layer = bm.loops.layers.uv.new('UVMap'); rows = []
    for i in range(n + 1):
        t = i / n; half = section(t, inset); z = LONG / 2 - LONG * t; ring = [(-x, y) for x, y in half[::-1]] + half[1:]
        # The stem leans forward.
        rows.append([bm.verts.new((x, y, z - 0.10 * t ** 6 * (y / DEEP) * 1.6)) for x, y in ring])
    for i in range(n):
        for j in range(len(rows[0]) - 1):
            q = [rows[i][j], rows[i][j + 1], rows[i + 1][j + 1], rows[i + 1][j]]; f = bm.faces.new(q[::-1] if flip else q)
            for lp in f.loops: lp[layer].uv = (lp.vert.co.y * 1.3 + abs(lp.vert.co.x), lp.vert.co.z)
    # Transom.
    end = [bm.verts.new((v.co.x, v.co.y, v.co.z - (0.02 if flip else 0))) for v in rows[0]]; n2 = len(end) - 1
    for i in range(n2 // 2):
        q = [end[i], end[i + 1], end[n2 - i - 1], end[n2 - i]]; q = q[:2] + q[3:] if i + 1 == n2 - i - 1 else q; f = bm.faces.new(q if flip else q[::-1])
        for lp in f.loops: lp[layer].uv = (lp.vert.co.y, lp.vert.co.x)
    return finish(bm, 'hull', mat, uv=True)


def boat():
    p = [shell(0, 'boat-paint', False), shell(0.02, 'oak', True)]
    half = section(0, 0.02); p.append(slab((2 * half[-1][0], 0.02, 0.05), (0, half[-1][1], LONG / 2 - 0.012), 'walnut', radius=0.01, bevel=0.004))
    for s in (-1, 1):
        rim = []
        for i in range(29):
            t = i / 28; x, y = section(t)[-1]; rim.append((s * (x - 0.008), y + 0.006, LONG / 2 - LONG * t - 0.10 * t ** 6 * (y / DEEP) * 1.6))
        p.append(tube(rim, 0.019, 'walnut', segs=8))
        # A strake below the rim, and the rowlocks.
        p.append(tube([(s * (section(i / 28)[5][0] + 0.004), section(i / 28)[5][1], LONG / 2 - LONG * i / 28 - 0.03 * (i / 28) ** 6) for i in range(28)], 0.007, 'boat-paint', segs=6))
        x, y = section(0.40)[-1]; z = LONG / 2 - LONG * 0.40
        p += [box((0.05, 0.03, 0.12), (s * (x - 0.015), y + 0.02, z), 'walnut', bevel=0.006), tube([(s * (x - 0.012), y + 0.03, z - 0.028), (s * (x - 0.012), y + 0.075, z - 0.034)], 0.006, 'brass', segs=8), tube([(s * (x - 0.012), y + 0.03, z + 0.028), (s * (x - 0.012), y + 0.075, z + 0.034)], 0.006, 'brass', segs=8)]
    # Thwarts, ribs, bottom boards, the keel.
    for t, y in ((0.09, 0.27), (0.50, 0.26), (0.80, 0.33)):
        half = section(t, 0.02); x = np.interp(y, [q[1] for q in half], [q[0] for q in half]); p.append(slab((2 * x + 0.01, 0.024, 0.24 if t > 0.1 else 0.34), (0, y, LONG / 2 - LONG * t), 'oak', radius=0.01, bevel=0.004))
    for i in range(1, 9):
        t = i / 9.6; p.append(tube([(x, y + 0.002, LONG / 2 - LONG * t) for x, y in [(-a, b) for a, b in section(t, 0.024)[:0:-1]] + section(t, 0.024)], 0.009, 'oak', segs=6))
    for k in (-2, -1, 0, 1, 2): p.append(box((0.105, 0.012, 1.9), (k * 0.115, 0.082, 0.15), 'oak', bevel=0.003, grain='z'))
    p.append(tube([(0, -0.012, LONG / 2), (0, -0.012, -0.6), (0, 0.06, -1.25), (0, 0.24, -LONG / 2 + 0.02), (0, 0.56, -LONG / 2 - 0.13)], 0.022, 'walnut', segs=8, smooth_path=4))
    p.append(tube([(0, 0.40, -LONG / 2 + 0.16), (0, 0.47, -LONG / 2 + 0.10), (0, 0.45, -LONG / 2 + 0.02)], 0.008, 'brass', segs=8, smooth_path=4))
    return p


def oar():
    """Pivots at the origin (the rowlock); the blade lies toward +x."""
    p = [tube([(-0.62, 0, 0), (-0.44, 0, 0), (0, 0, 0), (1.15, 0, 0)], [0.015, 0.02, 0.022, 0.017], 'oak', segs=12)]
    p.append(slab((0.56, 0.014, 0.135), (1.40, 0, 0), 'oak', radius=0.05, bevel=0.006)); p.append(tube([(-0.07, 0, 0), (0.07, 0, 0)], 0.026, 'leather', segs=14))
    return p


def cap():
    """Closes the boat at its rim: drawn into the depth only, it keeps the lake out of the hull."""
    bm = bmesh.new(); left, right = [], []
    for i in range(29):
        t = i / 28; x, y = section(t, 0.02)[-1]; z = LONG / 2 - LONG * t - 0.10 * t ** 6 * (y / DEEP) * 1.6; left.append(bm.verts.new((-x, y - 0.005, z))); right.append(bm.verts.new((x, y - 0.005, z)))
    for i in range(28): bm.faces.new((left[i], left[i + 1], right[i + 1], right[i]))
    return [finish(bm, 'cap', 'paper')]


# --- animals: balls and sausages grown together
def grown(parts, voxel, blend, count):
    """`parts`: [(a, b, ra, rb)] sausages from a to b, or (centre, (rx, ry, rz)) balls -> one skin, flowing into each other over `blend` metres."""
    import openvdb
    lo, hi = Vector((9, 9, 9)), Vector((-9, -9, -9))
    for q in parts:
        for c, r in ([(q[0], max(q[1]))] if len(q) == 2 else [(q[0], q[2]), (q[1], q[3])]):
            for k in range(3): lo[k] = min(lo[k], c[k] - r - blend); hi[k] = max(hi[k], c[k] + r + blend)
    axes = [np.arange(lo[k], hi[k], voxel, np.float32) for k in range(3)]; P = np.stack(np.meshgrid(*axes, indexing='ij'), -1); d = np.full(P.shape[:3], 1.0, np.float32)
    for q in parts:
        if len(q) == 2:
            r = np.array(q[1], np.float32); k0 = np.linalg.norm((P - np.array(q[0], np.float32)) / r, axis=-1); k1 = np.linalg.norm((P - np.array(q[0], np.float32)) / r ** 2, axis=-1); e = k0 * (k0 - 1) / np.maximum(k1, 1e-6)
        else:
            a, b = np.array(q[0], np.float32), np.array(q[1], np.float32); ab = b - a; t = np.clip(((P - a) @ ab) / max(ab @ ab, 1e-9), 0, 1); e = np.linalg.norm(P - a - t[..., None] * ab, axis=-1) - (q[2] + (q[3] - q[2]) * t)
        # Thin parts (ears) flow in less, or they would be swallowed.
        k = min(blend, (min(q[1]) if len(q) == 2 else min(q[2], q[3])) * 0.9 + 0.002); h = np.clip(0.5 + 0.5 * (d - e) / k, 0, 1); d = d + (e - d) * h - k * h * (1 - h)
    g = openvdb.FloatGrid(1.0); g.copyFromArray(d); g.transform = openvdb.createLinearTransform(voxel); pts, quads = g.convertToQuads(0.0)
    me = bpy.data.meshes.new('grown'); me.from_pydata([V(*(np.array(p) + lo)) for p in pts], [], [q.tolist()[::-1] for q in quads]); me.materials.append(None)
    ob = bpy.data.objects.new('grown', me); bpy.context.scene.collection.objects.link(ob)
    bm = bmesh.new(); bm.from_mesh(me); bmesh.ops.recalc_face_normals(bm, faces=bm.faces); bm.to_mesh(me); bm.free()
    m = ob.modifiers.new('Smooth', 'SMOOTH'); m.factor = 0.5; m.iterations = 2
    m = ob.modifiers.new('Decimate', 'DECIMATE'); m.ratio = min(1, count / (2 * len(quads))); apply_modifiers(ob)
    for p in ob.data.polygons: p.use_smooth = True
    return ob


def painted(ob, mat, colour, length=None):
    """`colour(p, n)`: layout position and normal of a corner -> rgb. `length(p)`: of the hair there, 0..1, kept where opacity would be."""
    me = ob.data; me.materials.clear(); me.materials.append(material(mat))
    c = me.color_attributes.new('Color', 'FLOAT_COLOR', 'POINT')
    for v in me.vertices: c.data[v.index].color = (*colour(Vector((v.co.x, v.co.z, -v.co.y)), Vector((v.normal.x, v.normal.z, -v.normal.y))), length(Vector((v.co.x, v.co.z, -v.co.y))) if length else 1)
    if not me.uv_layers: me.uv_layers.new(name='UVMap')
    return ob


def bead(at, r, rgb, mat='eye', stretch=(1, 1, 1)):
    bm = bmesh.new(); bmesh.ops.create_icosphere(bm, subdivisions=2, radius=1)
    for v in bm.verts: v.co = Vector((v.co.x * r * stretch[0] + at[0], v.co.y * r * stretch[1] + at[1], v.co.z * r * stretch[2] + at[2]))
    return color_faces(finish(bm, 'bead', mat), rgb)


mix = lambda a, b, k: tuple(x + (y - x) * max(0, min(1, k)) for x, y in zip(a, b))


def tabby(line, pale, rings=150, strong=0.95):
    """Rings across the body, following `line` (points from rump to head); `pale(p, n)`: 0..1 how cream-coloured."""
    line = [Vector(q) for q in line]; long = _along(line)
    def colour(p, n):
        best = (9, 0)
        for i in range(len(line) - 1):
            d = line[i + 1] - line[i]; t = max(0, min(1, (p - line[i]).dot(d) / d.length_squared)); best = min(best, ((p - line[i] - d * t).length, long[i] + t * d.length))
        wave = math.sin(best[1] * rings + 2.2 * noise.noise(p * 22) + 1.6 * noise.noise(p * 9)); up = 0.35 + 0.65 * max(0, min(1, n.y * 1.2 + 0.5))
        c = mix(FUR, DARK, max(0, wave - 0.05) * strong * up); c = mix(c, CREAM, pale(p, n)); g = 1 + 0.16 * noise.noise(p * 60)
        return tuple(v * g for v in c)
    return colour


def _along(points):
    out = [0.0]
    for a, b in zip(points, points[1:]): out.append(out[-1] + (b - a).length)
    return out


def ear(root, tip, front, width):
    """A thin cup, pointed at the top; `front`: where its hollow faces."""
    root, tip = Vector(root), Vector(tip); up = tip - root; f = Vector(front); f = (f - up * (f.dot(up) / up.length_squared)).normalized(); side = up.normalized().cross(f); bm = bmesh.new(); rows = []
    for i in range(9):
        t = i / 8; w = width * (1 - t ** 1.5) ** 0.80 * (1 + 0.10 * math.sin(math.pi * t)) + 0.0009; c = root + up * t - f * 0.008 * t * t; ring = []
        for k in range(9): a = math.radians(-90 + 22.5 * k); ring.append(c + side * math.sin(a) * w - f * math.cos(a) * w * 0.8)
        for k in range(1, 8): a = math.radians(90 - 22.5 * k); ring.append(c + side * math.sin(a) * w * 0.88 - f * (math.cos(a) * w * 0.8 - 0.0028 * (1 - 0.6 * t)))
        rows.append([bm.verts.new(q) for q in ring])
    n = len(rows[0])
    for a, b in zip(rows, rows[1:]):
        for k in range(n): bm.faces.new((a[k], a[(k + 1) % n], b[(k + 1) % n], b[k]))
    bm.faces.new(rows[-1]); bm.faces.new(rows[0][::-1])
    outward(bm); ob = finish(bm, 'ear', 'fur')
    painted(ob, 'fur', lambda p, no: mix(mix(FUR, DARK, 0.5 + (p - root).dot(up) / up.length_squared), (0.66, 0.43, 0.34), 1 if no.dot(f) > 0.25 else 0), lambda p: 0.20)
    for q in ob.data.polygons: q.use_smooth = True
    return ob


def eye_shape(p, wide=50, high=33):
    """Below 1 inside the opening between the lids; `p`: a direction from the middle of the eye, (outward, up, forward)."""
    x, y = math.degrees(math.atan2(p.x, p.z)), math.degrees(math.atan2(p.y, math.hypot(p.x, p.z))); y -= 0.16 * x
    if p.z <= 0: return 9
    # Rounder above, pointed at both ends.
    return math.hypot(x / wide, y / (high * (1.0 if y > 0 else 0.86) * max(0.12, 1 - 0.55 * (x / wide) ** 2)))


def head(at, face, up=Vector((0, 1, 0)), scale=1.0, awake=True):
    """The head by itself, its skin finer than the body's: skull, brow, bridge of the nose, muzzle, lids, ears, eyes, whiskers. `face`: where the cat looks. -> (parts with a coat, the others, q)"""
    f = Vector(face).normalized(); side = f.cross(up).normalized(); u = side.cross(f); at = Vector(at); k = scale; q = lambda a, b, c: at + (f * a + u * b + side * c) * k
    parts = [(q(-0.016, 0.004, 0), q(0.002, 0.005, 0), 0.0345 * k, 0.0335 * k), (q(-0.026, -0.010, 0), q(-0.012, -0.006, 0), 0.027 * k, 0.031 * k), (q(0.006, 0.013, 0), q(0.023, 0.0065, 0), 0.0215 * k, 0.0130 * k), (q(0.022, 0.0055, 0), q(0.0440, -0.0045, 0), 0.0118 * k, 0.0066 * k),
             (q(0.018, -0.0235, 0), q(0.0355, -0.0243, 0), 0.0115 * k, 0.0076 * k), (q(0.018, -0.012, 0), q(0.034, -0.0135, 0), 0.0195 * k, 0.0135 * k)]
    # Cheeks, whisker pads, and the ridge over each eye.
    for s in (-1, 1): parts += [(q(-0.008, -0.010, s * 0.0205), q(0.009, -0.0135, s * 0.0195), 0.0225 * k, 0.0165 * k), (q(0.0320, -0.0150, s * 0.0078), q(0.0405, -0.0160, s * 0.0078), 0.0108 * k, 0.0092 * k), (q(0.008, 0.0135, s * 0.0185), q(0.0225, 0.0150, s * 0.0130), 0.0125 * k, 0.0060 * k), (q(0.0140, 0.0030, s * 0.0168), q(0.0190, 0.0030, s * 0.0172), 0.0130 * k, 0.0122 * k)]
    skin = grown(parts, 0.0021, 0.0085, 6400)
    from mathutils.bvhtree import BVHTree
    dg = bpy.context.evaluated_depsgraph_get(); tree = BVHTree.FromObject(skin, dg); L = lambda v: Vector((v.x, v.z, -v.y)); on = lambda p, lift=0.0: (lambda hit: L(hit[0]) + L(hit[1]) * lift)(tree.find_nearest(V(*p)))
    eyes = [(s, q(0.0240, 0.0035, s * 0.0168), (f * 0.94 + side * s * 0.33 + u * 0.05).normalized()) for s in (-1, 1)]; R = 0.0118 * k; coated, bare = [], []
    inside = lambda p: (p - at) / k
    def where(p): v = inside(p); return v.dot(f), v.dot(u), v.dot(side)
    line = lambda d, w: max(0.0, 1 - (d / w) ** 2)
    def colour(p, n):
        a, b, c = where(p); c = abs(c); g = 1 + 0.12 * noise.noise(p * 90); dark = 0.0
        # The M on the brow, running back over the skull as stripes.
        if b > 0.006 and a < 0.030:
            rise = max(0, min(1, (b - 0.010) / 0.010)); back = max(0, 0.022 - a)
            dark = max(line(c - 0.0045 - 0.05 * back, 0.0022), line(c - 0.0125 - 0.10 * back, 0.0026), 0.8 * line(c - 0.0205 - 0.08 * back, 0.0026)) * rise
        # Two lines from the outer corner of the eye across the cheek.
        if a < 0.016 and b < 0.012: dark = max(dark, 0.9 * line(b - 0.001 + 0.55 * (0.016 - a), 0.0026), 0.8 * line(b + 0.0125 + 0.45 * (0.016 - a), 0.0028))
        base = mix(FUR, (0.20, 0.070, 0.024), min(1, dark * 1.15))
        pale = max(1.45 - math.hypot(a - 0.041, b + 0.021, c * 0.85) / 0.0165, 0.9 - math.hypot(b + 0.036, a - 0.02) / 0.016)
        for s, e, d in eyes: pale = max(pale, 0.42 * line((p - e).length / k - 0.0140, 0.0045) * (1 if b > 0.008 or b < -0.003 else 0.2))
        base = mix(base, CREAM, pale)
        # The bridge of the nose is short-haired and a little redder.
        if c < 0.0065 and a > 0.024 and b > -0.012: base = mix(base, (0.62, 0.32, 0.17), 0.6)
        return tuple(v * g for v in base)
    near_eye = lambda p: min((p - e).length for _, e, _ in eyes) / k
    def hair(p):
        a, b, c = where(p); nose = math.dist((a, b, c), (0.0518, -0.0072, 0)); return max(0.03, min(1.0, 0.13 + max(0, 0.030 - a) * 9, 0.03 + max(0, near_eye(p) - 0.0125) * 30, 0.02 + max(0, nose - 0.006) * 14))
    coated.append(painted(skin, 'fur', colour, hair))
    for s, e, d in eyes:
        out = (side * s - d * d.dot(side * s)).normalized(); upward = (u - d * d.dot(u) - out * out.dot(u)).normalized(); local = lambda v: Vector((v.dot(out), v.dot(upward), v.dot(d))); world = lambda v: out * v.x + upward * v.y + d * v.z
        # Lids: a skin round the ball, drawn ring by ring outward from the opening.
        bm = bmesh.new(); rows = []; n = 44
        for j in range(n):
            t = 2 * math.pi * j / n; reach = 0.0; on_ball = lambda r: Vector((math.sin(r) * math.cos(t), math.sin(r) * math.sin(t), math.cos(r)))
            if awake:
                while eye_shape(on_ball(reach)) < 1: reach += 0.004
            rows.append([bm.verts.new(e + world(on_ball(r)) * R * lift) for r, lift in [(reach + (1.75 - reach) * k ** 1.4, 1.012 + 0.045 * min(1, k * 5)) for k in (0, 0.03, 0.07, 0.13, 0.22, 0.36, 0.56, 0.78, 1)]])
        for a_, b_ in zip(rows, rows[1:] + rows[:1]):
            for i in range(len(a_) - 1): bm.faces.new((a_[i], a_[i + 1], b_[i + 1], b_[i]))
        bmesh.ops.remove_doubles(bm, verts=bm.verts, dist=1e-6); bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
        if sum((t.calc_center_median() - e_).dot(t.normal) for e_ in [Vector(e)] for t in bm.faces) < 0: bmesh.ops.reverse_faces(bm, faces=bm.faces[:])
        ob = finish(bm, 'lid', 'fur')
        for t in ob.data.polygons: t.use_smooth = True
        painted(ob, 'fur', lambda p, n: mix((0.040, 0.022, 0.016), colour(p, n), (eye_shape(local((p - e).normalized())) - 1.07) / 0.16) if awake else colour(p, n), lambda p: 0.0 if awake else 0.12); coated.append(ob)
        if not awake:
            bare.append(tube([e + world(Vector((math.sin(math.radians(x)) * math.cos(math.radians(y)), math.sin(math.radians(y)), math.cos(math.radians(x)) * math.cos(math.radians(y))))) * R * 1.06 for x, y in ((-50, -2), (-28, -13), (0, -17), (28, -10), (52, 3))], 0.0010 * k, 'soot', segs=6, smooth_path=4)); continue
        bm = bmesh.new(); bmesh.ops.create_icosphere(bm, subdivisions=5, radius=1); bmesh.ops.delete(bm, geom=[t for t in bm.faces if t.calc_center_median().z < 0.5], context='FACES')
        for v in bm.verts: v.co = Vector(e + world(v.co) * R)
        if s > 0: bmesh.ops.reverse_faces(bm, faces=bm.faces[:])
        bm.normal_update(); ball = finish(bm, 'eye', 'eye')
        if (ball.data.polygons[0].normal @ (ball.data.polygons[0].center - V(*e))) < 0: raise SystemExit('an eye looks inward')
        def iris(p, n):
            v = local((p - e) / R); r = math.degrees(math.acos(max(-1, min(1, v.normalized().z)))); slit = math.hypot(v.x / 0.17, v.y / 0.66)
            ring = 1 + 0.25 * noise.noise(Vector((math.atan2(v.y, v.x) * 9, r * 0.1, 0)))
            c = mix((0.62, 0.40, 0.075), (0.34, 0.36, 0.085), (r - 14) / 24); c = tuple(x * ring for x in c); c = mix(c, (0.05, 0.035, 0.015), (r - 41) / 7); return mix((0.004, 0.004, 0.004), c, (slit - 0.92) / 0.16)
        bare.append(painted(ball, 'eye', iris))
    # The nose: a small brick-red wedge, two slits, and the mouth under it.
    bm = bmesh.new(); bmesh.ops.create_icosphere(bm, subdivisions=3, radius=1)
    for v in bm.verts:
        c = v.co; wide = 0.0056 * (0.55 + 0.45 * max(-1, min(1, c.y * 1.6 + 0.5))); v.co = Vector(q(0.0507 + c.z * 0.0024 - 0.0012 * c.y, -0.0068 + c.y * 0.0036, c.x * wide))
    outward(bm); coat_nose = finish(bm, 'nose', 'fur')
    for t in coat_nose.data.polygons: t.use_smooth = True
    coated.append(painted(coat_nose, 'fur', lambda p, n: (0.055, 0.02, 0.018) if math.hypot(abs(where(p)[2]) - 0.0026, (where(p)[1] + 0.0084) * 1.6) < 0.0011 else (0.42, 0.175, 0.140), lambda p: 0.0))
    bare.append(tube([on(q(0.056, y, 0), 0.0007) for y in (-0.0105, -0.0135, -0.0165)], 0.00032 * k, 'soot', segs=5, smooth_path=3))
    for s in (-1, 1):
        bare.append(tube([on(q(a, b, s * c), 0.0007) for a, b, c in ((0.056, -0.0165, 0), (0.055, -0.0196, 0.0026), (0.052, -0.0205, 0.0060), (0.047, -0.0195, 0.0098))], 0.00026 * k, 'soot', segs=5, smooth_path=4))
        for j, (y, drop) in enumerate(((-0.0115, 0.008), (-0.0140, 0.000), (-0.0165, -0.007), (-0.0185, -0.014))):
            root = q(0.0420 - 0.002 * (j % 2), y, s * (0.0140 + 0.001 * (j % 2))); bare.append(tube([root, root + (side * s * 0.030 + f * 0.004 + u * drop * 0.6) * k, root + (side * s * (0.058 - 0.004 * j) - f * 0.010 + u * (drop - 0.006)) * k], [0.00022, 0.00018, 0.00006], 'paper', segs=4, smooth_path=4))
        for j in (0, 1): root = q(0.018, 0.0180, s * (0.0140 + 0.004 * j)); bare.append(tube([root, root + (u * 0.011 + side * s * 0.004 + f * 0.005) * k, root + (u * 0.021 + side * s * 0.010 + f * 0.006) * k], [0.00016, 0.00013, 0.00005], 'paper', segs=4, smooth_path=3))
        coated.append(ear(q(-0.010, 0.0170, s * 0.0225), q(-0.014, 0.0590, s * 0.0385), f * 0.84 + side * s * 0.54, 0.0195 * k))
    return coated, bare, q


# How long the coat is, next to the longest: short on the feet, soft at the breast.
def coat(feet=()):
    return lambda p: min([0.85] + [0.20 + max(0, (p - Vector(a)).length - 0.016) * 9 for a in feet])


def cat_asleep():
    """Curled up on its side, chin on its paws, the tail round them."""
    at = lambda deg, r, y: Vector((math.cos(math.radians(deg)) * r, y, math.sin(math.radians(deg)) * r))
    # From the rump along the back to the shoulders: high at the haunch, lower at the waist, high again at the shoulder.
    keys = [(-4, 0.104, 0.070, 0.070), (30, 0.118, 0.079, 0.080), (62, 0.124, 0.076, 0.076), (100, 0.127, 0.066, 0.066), (140, 0.125, 0.064, 0.063), (180, 0.120, 0.069, 0.066), (212, 0.112, 0.074, 0.062), (238, 0.108, 0.078, 0.050), (256, 0.114, 0.082, 0.041)]
    deg = np.linspace(-4, 256, 27); spine = [(float(d), *[float(np.interp(d, [k[0] for k in keys], [k[n] for k in keys])) for n in (1, 2, 3)]) for d in deg]
    parts = [(at(*a[:3]), at(*b[:3]), a[3], b[3]) for a, b in zip(spine, spine[1:])]
    # Belly in the middle, the thigh laid over it with its foot, two forelegs under the chin.
    parts += [((0, 0.034, 0), (0.080, 0.036, 0.080)), (at(8, 0.090, 0.092), at(330, 0.090, 0.062), 0.052, 0.040), (at(330, 0.090, 0.062), at(312, 0.108, 0.030), 0.040, 0.021), (at(318, 0.128, 0.020), at(292, 0.120, 0.017), 0.0205, 0.0160), (at(222, 0.100, 0.045), at(258, 0.128, 0.022), 0.032, 0.019), (at(258, 0.128, 0.022), at(288, 0.154, 0.018), 0.019, 0.0165), (at(232, 0.120, 0.035), at(272, 0.160, 0.018), 0.026, 0.0165)]
    here = at(274, 0.132, 0.080); face = at(328, 0.165, 0.062) - here; coated, bare, q = head(here, face, scale=1.06, awake=False); body = grown(parts + [(at(256, 0.114, 0.082), here, 0.041, 0.030)], 0.0032, 0.015, 8500)
    tail = [at(18, 0.185, 0.050), at(358, 0.202, 0.030), at(338, 0.206, 0.023), at(318, 0.203, 0.021), at(300, 0.199, 0.021), at(282, 0.196, 0.021), at(266, 0.194, 0.022), at(254, 0.190, 0.023)]
    tail_ob = tube(tail, [0.020, 0.021, 0.021, 0.0205, 0.020, 0.019, 0.017, 0.011], 'fur', segs=14, smooth_path=4)
    pale = lambda p, n: max(1.1 - (p - at(290, 0.150, 0.016)).length / 0.028, 1.1 - (p - at(306, 0.118, 0.016)).length / 0.026, 0.9 * (0.03 - p.y) / 0.02 if n.y < 0 else 0)
    stripes = tabby([at(*a[:3]) for a in spine] + [q(0.02, 0.04, 0)], pale, 230, 0.8); painted(body, 'fur', stripes, coat((at(290, 0.150, 0.018), at(306, 0.118, 0.018))))
    painted(tail_ob, 'fur', tabby(tail, lambda p, n: 0), lambda p: 0.9)
    return [body, tail_ob, *coated, *bare]


def cat_awake():
    """On its feet, facing -z, as layout/cat.json has its joints; sitting, walking and all else is done in the page."""
    J = json.load(open(path('layout/cat.json'), encoding='utf8')); P = Vector; hip, mid, chest, neck, top = (P(J[k]) for k in ('hip', 'mid', 'chest', 'neck', 'head'))
    parts = [((0, 0.194, 0.098), (0.047, 0.055, 0.060)), (hip + P((0, -0.012, 0)), mid + P((0, -0.018, 0)), 0.050, 0.050), (mid + P((0, -0.018, 0)), chest + P((0, -0.012, 0)), 0.050, 0.052), ((0, 0.178, 0.025), (0.047, 0.050, 0.080)), ((0, 0.184, -0.082), (0.047, 0.060, 0.056)), (P((0, 0.206, -0.108)), top + P((0, -0.010, 0.020)), 0.041, 0.0265)]
    feet = []
    for s in (-1, 1):
        at = lambda v: P((v[0] * s, v[1], v[2])); S, E, W, F = map(at, J['fore']); H, K, A, T = map(at, J['hind'])
        parts += [((s * 0.034, 0.192, -0.096), (0.024, 0.044, 0.036)), (S, E, 0.0265, 0.0190), (E, W, 0.0182, 0.0128), (W, F, 0.0132, 0.0142), (F, F + P((0, -0.001, -0.012)), 0.0142, 0.0125),
                  ((s * 0.036, 0.172, 0.088), (0.030, 0.050, 0.048)), (H, K, 0.036, 0.0265), (K, A, 0.0230, 0.0122), (A, T, 0.0118, 0.0135), (T, T + P((0, -0.001, -0.022)), 0.0138, 0.0125)]
        # Toes.
        for x in (-0.0075, 0, 0.0075): parts += [(F + P((x, -0.002, -0.010)), F + P((x * 1.15, -0.003, -0.018)), 0.0068, 0.0064), (T + P((x, -0.002, -0.020)), T + P((x * 1.15, -0.003, -0.028)), 0.0066, 0.0062)]
        feet += [F + P((0, 0, -0.008)), T + P((0, 0, -0.014))]
    coated, bare, q = head(top, (0, -0.08, -1), scale=1.06); body = grown(parts, 0.0030, 0.013, 10500)
    legs = [[(P((v[0] * s, v[1], v[2]))) for v in J[k]] for s in (-1, 1) for k in ('fore', 'hind')]; back = [P((0, 0.23, 0.16)), P((0, 0.235, 0.10)), P((0, 0.24, 0)), P((0, 0.235, -0.09)), P((0, 0.25, -0.135)), P((0, 0.29, -0.17))]
    trunk = tabby(back, lambda p, n: 0, 235, 0.8)
    def colour(p, n):
        if p.y > 0.135: c = trunk(p, n)
        else:
            # Bands across the legs.
            wave = math.sin(p.y * 330 + 1.6 * noise.noise(p * 26) + (1.5 if p.z > 0 else 0)); c = mix(FUR, DARK, max(0, wave - 0.25) * 0.75 * max(0, min(1, (p.y - 0.035) / 0.03)))
        # A dark line along the back.
        if n.y > 0.6 and p.z > -0.12: c = mix(c, DARK, 0.65 * max(0, 1 - (p.x / 0.009) ** 2))
        pale = max([1.2 - (p - P((0, 0.190, -0.142))).length / 0.040, 1.0 - (p - P((0, 0.238, -0.160))).length / 0.030, 1.3 * -n.y - 0.45 if p.y > 0.11 else 0, 0.7 * max(0, 1 - abs(p.x) / 0.03) if 0.05 < p.y < 0.13 else 0] + [1.35 - (p - a).length / 0.024 for a in feet])
        return mix(c, CREAM, pale)
    painted(body, 'fur', colour, coat(feet))
    tail = [P(v) for v in J['tail']]; tail = [P((0, 0.216, 0.128))] + tail; tail_ob = tube(tail, [0.0165, 0.0165, 0.0150, 0.0145, 0.0142, 0.0138, 0.0128, 0.0075], 'fur', segs=14, smooth_path=4)
    painted(tail_ob, 'fur', tabby(tail, lambda p, n: 0, 230, 0.9), lambda p: 1.0)
    return [body, tail_ob, *coated, *bare]


def wing(s, drake):
    """One wing, spread. It lies apart from the body, from |x| = 0.12 outward: by that the page knows it and folds it away (src/outdoors/wildlife.ts)."""
    bm = bmesh.new(); rows = []; n, m = 13, 6
    for i in range(n):
        t = i / (n - 1); lead = -0.075 - 0.055 * math.sin(math.pi * min(1, t * 1.15)) + 0.115 * t ** 2.2; chord = 0.145 * (1 - 0.18 * t) * (1 - max(0, (t - 0.72) / 0.28) ** 2.2 * 0.82)
        # The tips of the flight feathers.
        chord *= 1 - (0.05 + 0.10 * t) * (i % 2)
        row = [(lead + chord * k / m, 0.010 * math.sin(math.pi * min(1, k / m * 1.5)) * (1 - 0.7 * t)) for k in range(m + 1)]
        rows.append([bm.verts.new((s * (0.12 + 0.335 * t), 0.085 + y, z)) for z, y in row] + [bm.verts.new((s * (0.12 + 0.335 * t), 0.085 + y - 0.004 * (1 - 0.6 * t), z)) for z, y in row[::-1]])
    for a, b in zip(rows, rows[1:]):
        for k in range(len(a)): bm.faces.new((a[k], a[(k + 1) % len(a)], b[(k + 1) % len(a)], b[k]))
    bm.faces.new(rows[0]); bm.faces.new(rows[-1]); bmesh.ops.recalc_face_normals(bm, faces=bm.faces); ob = finish(bm, 'wing', 'feather')
    def colour(p, n):
        t = max(0, (abs(p.x) - 0.12) / 0.335); lead = -0.075 - 0.055 * math.sin(math.pi * min(1, t * 1.15)) + 0.115 * t ** 2.2; k = (p.z - lead) / 0.14
        if n.y < -0.2: return (0.62, 0.60, 0.56)
        if t < 0.52 and k > 0.55: return (0.72, 0.71, 0.68) if k > 0.93 or k < 0.62 else (0.035, 0.07, 0.30)
        return tuple(v * (1 - 0.35 * k) for v in ((0.33, 0.29, 0.25) if drake else (0.27, 0.19, 0.12)))
    return painted(ob, 'feather', colour)


def duck(drake):
    """Afloat: y = 0 is the water. Swims toward -z."""
    q = Vector
    parts = [((0, 0.034, 0.0), (0.080, 0.074, 0.150)), ((0, 0.050, 0.105), (0.057, 0.046, 0.090)), (q((0, 0.066, 0.150)), q((0, 0.092, 0.232)), 0.028, 0.009), ((0, 0.044, -0.098), (0.066, 0.070, 0.074)),
             # Breast, the neck in a shallow S, crown, cheeks and brow.
             (q((0, 0.074, -0.122)), q((0, 0.122, -0.128)), 0.040, 0.0265), (q((0, 0.122, -0.128)), q((0, 0.172, -0.142)), 0.0265, 0.0245), ((0, 0.190, -0.156), (0.0270, 0.0290, 0.0365)), ((0, 0.182, -0.170), (0.0225, 0.0190, 0.0270))]
    parts += [((s * 0.012, 0.183, -0.158), (0.0165, 0.0190, 0.0240)) for s in (-1, 1)]
    # Folded wings, their long feathers crossed over the tail.
    parts += [((s * 0.056, 0.072, 0.020), (0.030, 0.042, 0.115)) for s in (-1, 1)] + [(q((s * 0.044, 0.088, 0.085)), q((s * 0.016, 0.098, 0.190)), 0.019, 0.006) for s in (-1, 1)]
    if drake: parts += [(q((0, 0.096, 0.165)), q((0, 0.113, 0.186)), 0.0085, 0.0050), (q((0, 0.113, 0.186)), q((0, 0.119, 0.176)), 0.0050, 0.0035)]
    body = grown(parts, 0.0036, 0.017, 4200)
    def colour(p, n):
        g = 1 + 0.30 * noise.noise(p * 55); headed = p.y > 0.128 and p.z < -0.09; fine = 1 + 0.22 * math.sin(p.z * 620 + 5 * noise.noise(p * 40)); wing = abs(p.x) > 0.040 and p.y > 0.052 and p.z > -0.085 or p.y > 0.085 and p.z > 0.07
        # The blue patch, white on both sides, just shows below the folded wing.
        flag = 0.030 < p.z < 0.088 and 0.050 < p.y < 0.068 and abs(p.x) > 0.062
        if flag: return (0.70, 0.69, 0.66) if p.z < 0.036 or p.z > 0.082 else (0.03, 0.065, 0.28)
        if drake:
            if headed:
                if p.y < 0.139: return (0.80, 0.79, 0.75)
                k = 0.5 + 0.5 * n.y; return (0.010 + 0.010 * k, 0.060 + 0.060 * k, 0.045 + 0.012 * (1 - k))
            if p.z < -0.070 and p.y > 0.0: return tuple(v * g for v in (0.155, 0.062, 0.036))
            if p.z > 0.135: return (0.018, 0.018, 0.022) if p.y > 0.098 or p.z < 0.165 else (0.66, 0.65, 0.62)
            if p.y > 0.092 and abs(p.x) < 0.034: return tuple(v * fine * 0.8 for v in (0.20, 0.17, 0.145))
            return tuple(v * fine for v in ((0.31, 0.275, 0.235) if wing else (0.50, 0.49, 0.465)))
        if headed:
            stripe = abs(p.y - 0.1945 - 0.1 * (p.z + 0.17)) < 0.0042 and p.z < -0.140; crown = p.y > 0.203
            return tuple(v * (0.9 + 0.35 * noise.noise(p * 150)) for v in ((0.115, 0.075, 0.045) if stripe or crown else (0.40, 0.30, 0.195)))
        # Each feather dark with a buff edge.
        lie = noise.cell(Vector((p.x * 62 + 3, p.y * 62, p.z * 44))); scale = 0.5 + 0.5 * math.sin(p.z * 270 + lie * 1.2 + 2.6 * math.cos(p.x * 190 + p.y * 160)); k = max(0, min(1, (scale - 0.28) * 2.2))
        return tuple(v * g for v in mix((0.36, 0.245, 0.140) if not wing else (0.31, 0.215, 0.125), (0.115, 0.070, 0.038), k))
    painted(body, 'feather', colour)
    # A flat bill, wider toward its tip.
    beak = color_faces(loft([(0.0125, 0.0125, 0.0), (0.0110, 0.0085, 0.012), (0.0112, 0.0058, 0.026), (0.0128, 0.0042, 0.040), (0.0112, 0.0030, 0.050), (0.0050, 0.0018, 0.0555), (0, 0, 0.0562)], (0, 0, 0), 'feather', segs=16, power=2.3), (0.56, 0.47, 0.10) if drake else (0.47, 0.235, 0.075))
    beak.matrix_world = Matrix.Translation(V(0, 0.181, -0.186)) @ Matrix.Rotation(math.radians(-101), 4, 'X'); bpy.context.view_layer.update(); beak.data.transform(beak.matrix_world); beak.matrix_world = Matrix.Identity(4)
    return [body, beak, *[bead((s * 0.0252, 0.1965, -0.1680), 0.0046, (0.008, 0.007, 0.006), 'feather') for s in (-1, 1)], *[wing(s, drake) for s in (-1, 1)]]


MAKE = {'kettle': kettle, 'cup': lambda: mug((0, 0, 0)), 'boat': boat, 'oar': oar, 'boat-cap': cap, 'cat-asleep': cat_asleep, 'cat-awake': cat_awake, 'drake': lambda: duck(True), 'duck': lambda: duck(False)}

if __name__ == '__main__':
    if 'face' in sys.argv: MAKE = {'face': lambda: [o for part in head((0, 0.05, 0), (0, 0, -1))[:2] for o in part]}
    args = sys.argv[sys.argv.index('--') + 1:] if '--' in sys.argv else []
    s = reset(); obs = []
    for name, make in MAKE.items():
        if args and args[1] != name: continue
        rng.seed(sum(map(ord, name))); obs.append(join(name, flat(make())))
    if args:
        import scene
        box((8, 0.02, 8), (0, -0.01, 0), 'oak'); scene.light(); r = max(obs[0].dimensions); c = bpy.data.objects.new('Cam', bpy.data.cameras.new('Cam')); s.collection.objects.link(c)
        eye = [float(v) for v in args[3].split(',')] if len(args) > 3 else (0.7, 0.7, -1.0); mid = V(0, obs[0].dimensions.z * (float(args[4]) if len(args) > 4 else 0.5), 0); r *= float(args[5]) if len(args) > 5 else 1
        c.location = mid + V(*eye) * r * 1.6; c.rotation_euler = (mid - c.location).to_track_quat('-Z', 'Y').to_euler(); c.data.angle = math.radians(38); s.camera = c
        s.cycles.samples = 48; s.cycles.use_denoising = True; s.render.resolution_x, s.render.resolution_y = 960, 640; s.view_settings.view_transform = 'AgX'; s.view_settings.exposure = -0.6
        s.render.image_settings.file_format = 'JPEG'; s.render.filepath = args[2]; bpy.ops.render.render(write_still=True); sys.exit()
    bpy.ops.object.select_all(action='DESELECT')
    for o in obs: o.select_set(True)
    bpy.context.view_layer.objects.active = obs[0]
    file = path('public/assets/house/extras.glb')
    bpy.ops.export_scene.gltf(filepath=file, use_selection=True, export_format='GLB', export_materials='EXPORT', export_image_format='NONE', export_normals=True, export_tangents=False, export_vertex_color='ACTIVE', export_active_vertex_color_when_no_material=False, export_animations=False, export_yup=True)
    size = slim(file)
    stamps = path('public/assets/house/manifest.json'); made = json.load(open(stamps)); made['extras'] = int(time.time()); json.dump(made, open(stamps, 'w'))
    print('extras', size, 'bytes', {o.name: sum(len(p.vertices) - 2 for p in o.data.polygons) for o in obs})
