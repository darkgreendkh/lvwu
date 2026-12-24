"""What moves or comes and goes: the kettle, the rowing boat with its oars, the cat, the ducks. No light is baked for them, so they may change without touching the house.
blender -b -P blender/extras.py [-- look <node> <picture.jpg>]   -> public/assets/house/extras.glb"""
import sys; sys.path.insert(0, __file__.replace('\\', '/').rsplit('/', 1)[0])
from lib import *
import time
from furniture import mug

FUR = (0.56, 0.255, 0.085); DARK = (0.21, 0.072, 0.022); CREAM = (0.86, 0.74, 0.58)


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
        t = i / 8; w = width * (1 - t) ** 0.72 * (1 + 0.25 * math.sin(math.pi * t)) + 0.0009; c = root + up * t - f * 0.008 * t * t; ring = []
        for k in range(9): a = math.radians(-90 + 22.5 * k); ring.append(c + side * math.sin(a) * w - f * math.cos(a) * w * 0.8)
        for k in range(1, 8): a = math.radians(90 - 22.5 * k); ring.append(c + side * math.sin(a) * w * 0.88 - f * (math.cos(a) * w * 0.8 - 0.0028 * (1 - 0.6 * t)))
        rows.append([bm.verts.new(q) for q in ring])
    n = len(rows[0])
    for a, b in zip(rows, rows[1:]):
        for k in range(n): bm.faces.new((a[k], a[(k + 1) % n], b[(k + 1) % n], b[k]))
    bm.faces.new(rows[-1]); bm.faces.new(rows[0][::-1])
    outward(bm); ob = finish(bm, 'ear', 'fur')
    painted(ob, 'fur', lambda p, no: mix(mix(FUR, DARK, 0.5 + (p - root).dot(up) / up.length_squared), (0.62, 0.36, 0.27), 1 if no.dot(f) > 0.25 else 0), lambda p: 0.22)
    for q in ob.data.polygons: q.use_smooth = True
    return ob


def head(at, face, up=Vector((0, 1, 0)), scale=1.0):
    """Skull, cheeks, muzzle and ears; `face`: where the cat looks. -> parts to grow, the ears, and the places of its features."""
    f = Vector(face).normalized(); side = f.cross(up).normalized(); u = side.cross(f); at = Vector(at); q = lambda a, b, c: at + (f * a + u * b + side * c) * scale; k = scale
    parts = [(q(-0.012, 0.002, 0), q(0.008, 0.0, 0), 0.042 * k, 0.041 * k), (q(0.028, -0.016, 0), q(0.043, -0.017, 0), 0.021 * k, 0.014 * k), (q(0.03, -0.026, 0), q(0.040, -0.026, 0), 0.013 * k, 0.009 * k), (q(0.024, 0.008, 0), q(0.044, -0.007, 0), 0.017 * k, 0.0075 * k)]
    for s in (-1, 1): parts += [(q(0.002, -0.012, s * 0.022), q(-0.006, -0.010, s * 0.026), 0.023 * k, 0.022 * k), (q(0.036, -0.018, s * 0.008), q(0.045, -0.0185, s * 0.007), 0.0115 * k, 0.0095 * k)]
    ears = [ear(q(-0.006, 0.026, s * 0.026), q(-0.008, 0.079, s * 0.040), f * 0.9 + side * s * 0.45, 0.0215 * k) for s in (-1, 1)]
    return parts, ears, q


# How long the coat is, next to the longest: short on face and feet.
def coat(q, feet=()):
    return lambda p: min([1.0, 0.24 + max(0, (p - q(0.045, -0.012, 0)).length - 0.018) * 11] + [0.3 + max(0, (p - Vector(a)).length - 0.02) * 16 for a in feet])


def face_of(q, awake):
    out = [bead(q(0.0555, -0.0095, 0), 0.0042, (0.50, 0.19, 0.15), 'eye', (1.1, 0.8, 1.0))]
    for s in (-1, 1):
        if awake: out += [bead(q(0.0378, 0.006, s * 0.0185), 0.0095, (0.42, 0.44, 0.08)), bead(q(0.0455, 0.0063, s * 0.0205), 0.0038, (0.006, 0.006, 0.006), 'eye', (0.42, 1.45, 0.8)), tube([q(0.0478, 0.0095, s * 0.0100), q(0.0470, 0.0142, s * 0.0185), q(0.0385, 0.0100, s * 0.0285)], 0.0009, 'soot', segs=6, smooth_path=4)]
        else: out.append(tube([q(0.0485, 0.006, s * 0.0105), q(0.0470, 0.0005, s * 0.0180), q(0.0380, 0.004, s * 0.0265)], 0.0016, 'soot', segs=6, smooth_path=4))
        # Whiskers.
        for k in (-1, 0, 1): out.append(tube([q(0.047, -0.017 + k * 0.003, s * 0.011), q(0.046, -0.016 + k * 0.007, s * 0.034), q(0.036, -0.019 + k * 0.012, s * 0.060)], [0.00045, 0.0004, 0.0002], 'paper', segs=4, smooth_path=3))
    return out


def cat_asleep():
    """Curled up on its side, chin on its paws, the tail round them."""
    at = lambda deg, r, y: Vector((math.cos(math.radians(deg)) * r, y, math.sin(math.radians(deg)) * r))
    # From the rump along the back to the shoulders: high at the haunch, lower at the waist, high again at the shoulder.
    keys = [(-4, 0.104, 0.070, 0.070), (30, 0.118, 0.079, 0.080), (62, 0.124, 0.076, 0.076), (100, 0.127, 0.066, 0.066), (140, 0.125, 0.064, 0.063), (180, 0.120, 0.069, 0.066), (212, 0.112, 0.074, 0.062), (238, 0.108, 0.078, 0.050), (256, 0.114, 0.082, 0.041)]
    deg = np.linspace(-4, 256, 27); spine = [(float(d), *[float(np.interp(d, [k[0] for k in keys], [k[n] for k in keys])) for n in (1, 2, 3)]) for d in deg]
    parts = [(at(*a[:3]), at(*b[:3]), a[3], b[3]) for a, b in zip(spine, spine[1:])]
    # Belly in the middle, the thigh laid over it with its foot, two forelegs under the chin.
    parts += [((0, 0.034, 0), (0.080, 0.036, 0.080)), (at(8, 0.090, 0.092), at(330, 0.090, 0.062), 0.052, 0.040), (at(330, 0.090, 0.062), at(312, 0.108, 0.030), 0.040, 0.021), (at(318, 0.128, 0.020), at(292, 0.120, 0.017), 0.0205, 0.0160), (at(222, 0.100, 0.045), at(258, 0.128, 0.022), 0.032, 0.019), (at(258, 0.128, 0.022), at(288, 0.154, 0.018), 0.019, 0.0165), (at(232, 0.120, 0.035), at(272, 0.160, 0.018), 0.026, 0.0165)]
    here = at(274, 0.132, 0.080); face = at(328, 0.165, 0.062) - here; more, ears, q = head(here, face, scale=1.06); body = grown(parts + more, 0.0032, 0.015, 9500)
    tail = [at(18, 0.185, 0.050), at(358, 0.202, 0.030), at(338, 0.206, 0.023), at(318, 0.203, 0.021), at(300, 0.199, 0.021), at(282, 0.196, 0.021), at(266, 0.194, 0.022), at(254, 0.190, 0.023)]
    tail_ob = tube(tail, [0.020, 0.021, 0.021, 0.0205, 0.020, 0.019, 0.017, 0.011], 'fur', segs=14, smooth_path=4)
    pale = lambda p, n: max(1.35 - (p - q(0.045, -0.026, 0)).length / 0.022, 1.1 - (p - at(290, 0.150, 0.016)).length / 0.028, 1.1 - (p - at(306, 0.118, 0.016)).length / 0.026, 0.9 * (0.03 - p.y) / 0.02 if n.y < 0 else 0)
    stripes = tabby([at(*a[:3]) for a in spine] + [q(0.02, 0.04, 0)], pale, 200, 0.95); painted(body, 'fur', stripes, coat(q, (at(290, 0.150, 0.018), at(306, 0.118, 0.018))))
    painted(tail_ob, 'fur', tabby(tail, lambda p, n: 0), lambda p: 0.9)
    return [body, tail_ob, *ears, *face_of(q, False)]


def cat_awake():
    """Sitting upright, tail round its feet. Faces -z."""
    parts = [((0, 0.080, 0.070), (0.070, 0.080, 0.082)), (Vector((0, 0.105, 0.055)), Vector((0, 0.200, -0.020)), 0.070, 0.052), (Vector((0, 0.200, -0.020)), Vector((0, 0.238, -0.036)), 0.052, 0.043), (Vector((0, 0.238, -0.036)), Vector((0, 0.290, -0.052)), 0.042, 0.034)]
    for s in (-1, 1):
        parts += [((s * 0.050, 0.068, 0.040), (0.033, 0.064, 0.068)), (Vector((s * 0.062, 0.017, 0.000)), Vector((s * 0.058, 0.015, -0.046)), 0.018, 0.0150),
                  (Vector((s * 0.026, 0.185, -0.036)), Vector((s * 0.025, 0.095, -0.062)), 0.027, 0.0185), (Vector((s * 0.025, 0.095, -0.062)), Vector((s * 0.024, 0.018, -0.066)), 0.0185, 0.0150), (Vector((s * 0.024, 0.015, -0.068)), Vector((s * 0.024, 0.013, -0.088)), 0.0165, 0.0140)]
    more, ears, q = head((0, 0.318, -0.070), (0, -0.10, -1), scale=1.04); body = grown(parts + more, 0.0032, 0.014, 9500)
    tail = [Vector(v) for v in ((0.0, 0.045, 0.135), (0.045, 0.024, 0.150), (0.092, 0.019, 0.120), (0.112, 0.018, 0.060), (0.106, 0.018, -0.005), (0.082, 0.018, -0.060), (0.045, 0.018, -0.103), (0.005, 0.018, -0.122))]
    tail_ob = tube(tail, [0.019, 0.019, 0.0185, 0.018, 0.0175, 0.017, 0.0155, 0.010], 'fur', segs=14, smooth_path=4)
    feet = [(s * x, 0.014, z) for s in (-1, 1) for x, z in ((0.024, -0.080), (0.060, -0.035))]
    pale = lambda p, n: max([1.35 - (p - q(0.045, -0.026, 0)).length / 0.022, 1.2 - (p - Vector((0, 0.215, -0.090))).length / 0.045] + [1.15 - (p - Vector(a)).length / 0.03 for a in feet])
    painted(body, 'fur', tabby([(0, 0.06, 0.16), (0, 0.13, 0.12), (0, 0.22, 0.03), (0, 0.29, -0.02), q(-0.03, 0.045, 0), q(0.045, 0.02, 0)], pale), coat(q, feet))
    painted(tail_ob, 'fur', tabby(tail, lambda p, n: 0), lambda p: 0.9)
    return [body, tail_ob, *ears, *face_of(q, True)]


def duck(drake):
    """Afloat: y = 0 is the water. Swims toward -z."""
    parts = [((0, 0.035, 0.0), (0.082, 0.075, 0.155)), ((0, 0.055, 0.12), (0.055, 0.045, 0.085)), (Vector((0, 0.065, 0.17)), Vector((0, 0.10, 0.235)), 0.030, 0.012), ((0, 0.045, -0.10), (0.066, 0.068, 0.075)), (Vector((0, 0.08, -0.13)), Vector((0, 0.155, -0.145)), 0.040, 0.027), ((0, 0.185, -0.158), (0.031, 0.032, 0.040))]
    parts += [((s * 0.06, 0.07, 0.035), (0.032, 0.045, 0.125)) for s in (-1, 1)]
    body = grown(parts, 0.0045, 0.022, 2200)
    def colour(p, n):
        g = 1 + 0.35 * noise.noise(p * 55); headed = p.y > 0.13 and p.z < -0.09
        if drake:
            if headed: return (0.012, 0.085, 0.045) if p.y > 0.148 else (0.75, 0.74, 0.70)
            if p.z < -0.075: return tuple(v * g for v in (0.17, 0.075, 0.045))
            if p.z > 0.145: return (0.03, 0.03, 0.035) if p.y > 0.07 else (0.60, 0.59, 0.56)
            wing = abs(p.x) > 0.045 and p.y > 0.055
            return tuple(v * g for v in ((0.30, 0.27, 0.23) if wing else (0.46, 0.45, 0.42)))
        spots = 0.75 + 0.5 * max(0, noise.noise(Vector((p.x * 60, p.y * 60, p.z * 38)))) * 2
        base = (0.30, 0.20, 0.115) if not headed else (0.36, 0.26, 0.16)
        return tuple(v * spots * (0.55 if headed and p.y > 0.20 else 1) for v in base)
    painted(body, 'feather', colour)
    beak = color_faces(loft([(0.011, 0.012, 0.0), (0.012, 0.0075, 0.018), (0.014, 0.005, 0.036), (0.011, 0.003, 0.048), (0, 0, 0.051)], (0, 0, 0), 'feather', segs=14, power=2.2), (0.50, 0.42, 0.10) if drake else (0.42, 0.24, 0.08))
    beak.matrix_world = Matrix.Translation(V(0, 0.178, -0.186)) @ Matrix.Rotation(math.radians(97), 4, 'X'); bpy.context.view_layer.update(); beak.data.transform(beak.matrix_world); beak.matrix_world = Matrix.Identity(4)
    return [body, beak, *[bead((s * 0.0275, 0.193, -0.172), 0.0042, (0.01, 0.01, 0.01)) for s in (-1, 1)]]


MAKE = {'kettle': kettle, 'cup': lambda: mug((0, 0, 0)), 'boat': boat, 'oar': oar, 'boat-cap': cap, 'cat-asleep': cat_asleep, 'cat-awake': cat_awake, 'drake': lambda: duck(True), 'duck': lambda: duck(False)}

if __name__ == '__main__':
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
