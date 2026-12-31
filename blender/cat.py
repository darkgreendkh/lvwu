"""The house cat, a Ragdoll after two photographs the owner gave: black-brown mask and ears, a white blaze, a grey-brown coat, white below. Once curled up asleep, once on its feet with its skin tied to bones. blender/extras.py puts both into extras.glb.
Its coat is painted dot by dot into public/assets/house/coat-<which>.webp, all following the way the hair lies; the long hair of ruff, britches, belly and tail goes as single locks into cat-locks.binz (src/world/catLocks.ts makes strips of them).
In the corners of the skin: which way the hair lies (red, green, blue) and how long it is (where opacity would be); `_JOINTS` and `_WEIGHTS`: the bones each hangs on.
blender -b --factory-startup -P blender/cat.py -- look <cat-awake|cat-asleep|face> <picture.jpg> [eye x,y,z] [aim height] [far]"""
import sys; sys.path.insert(0, __file__.replace('\\', '/').rsplit('/', 1)[0])
from lib import *

J = json.load(open(path('layout/cat.json'), encoding='utf8')); A = lambda *v: np.array(v, np.float32)
DOTS = 2048
# Linear light. White below, the coat low down and on the back, the mask, round the eyes, bare skin.
WHITE = A(.78, .765, .735); CREAM = A(.52, .425, .350); FAWN = A(.300, .225, .175); BROWN = A(.105, .074, .060); SEAL = A(.030, .0205, .0175); PINK = A(.70, .265, .250)
SHORT = 0.0095          # as far as the skins of short fur reach, metres: COAT in src/world/Cat.ts
smooth = lambda a, b, x: (lambda t: t * t * (3 - 2 * t))(np.clip((x - a) / (b - a), 0, 1))
unit = lambda v: v / np.maximum(np.linalg.norm(v, axis=-1, keepdims=True), 1e-9)
dot = lambda a, b: np.sum(a * b, -1)


# ---------------------------------------------------------------- shapes as distances
def ball(c, r, axes=None):
    c, r = A(*c), A(*r)
    def f(P):
        q = P - c
        if axes is not None: q = q @ np.array(axes, np.float32).T
        k0 = np.linalg.norm(q / r, axis=-1); return k0 * (k0 - 1) / np.maximum(np.linalg.norm(q / r ** 2, axis=-1), 1e-6)
    return f


def rod(a, b, ra, rb):
    a, b = A(*a), A(*b); ab = b - a
    def f(P): t = np.clip(((P - a) @ ab) / max(ab @ ab, 1e-9), 0, 1); return np.linalg.norm(P - a - t[..., None] * ab, axis=-1) - (ra + (rb - ra) * t)
    return f


def nearest(P, line):
    """For every point: how far along a line of points, how far from it, and the nearest place on it."""
    line = np.asarray(line, np.float32); best = np.full(P.shape[:-1], 9.0, np.float32); along = np.zeros_like(best); at = np.zeros_like(P); s = 0.0
    for a, b in zip(line, line[1:]):
        ab = b - a; t = np.clip(((P - a) @ ab) / max(ab @ ab, 1e-9), 0, 1); q = a + t[..., None] * ab; d = np.linalg.norm(P - q, axis=-1); m = d < best; long = float(np.linalg.norm(ab))
        best = np.where(m, d, best); along = np.where(m, s + t * long, along); at = np.where(m[..., None], q, at); s += long
    return along, best, at


def lengths(line): return np.concatenate([[0], np.cumsum(np.linalg.norm(np.diff(np.asarray(line, np.float32), axis=0), axis=1))])


def sweep(line, wide, tall, up=(0, 1, 0)):
    """An oval drawn along a line: its half width and half height at every point."""
    line = np.asarray(line, np.float32); s = lengths(line); up = A(*up)
    def f(P):
        along, _, at = nearest(P, line); q = P - at; i = np.clip(np.searchsorted(s, along, 'right') - 1, 0, len(line) - 2); way = unit(np.diff(line, axis=0))[i]
        a, b = np.interp(along, s, wide), np.interp(along, s, tall); U = unit(up - way * dot(np.broadcast_to(up, way.shape), way)[..., None]); S = np.cross(way, U); c = np.minimum(a, b)
        x, y, z = dot(q, S), dot(q, U), dot(q, way); k0 = np.sqrt((x / a) ** 2 + (y / b) ** 2 + (z / c) ** 2); k1 = np.sqrt((x / a ** 2) ** 2 + (y / b ** 2) ** 2 + (z / c ** 2) ** 2)
        return np.where(k0 < 1e-4, -c, k0 * (k0 - 1) / np.maximum(k1, 1e-6))
    return f


def both(f):
    """The same on the left as on the right."""
    def g(P): q = P.copy(); q[..., 0] = np.abs(q[..., 0]); return f(q)
    return g


def meet(d, e, k): h = np.clip(0.5 + 0.5 * (d - e) / k, 0, 1); return d + (e - d) * h - k * h * (1 - h)


def skin(parts, lo, hi, voxel, count, name, cut=None):
    """`parts`: [(distance, how softly it flows into what is there already)] -> one closed skin."""
    import openvdb
    axes = [np.arange(lo[k], hi[k], voxel, np.float32) for k in range(3)]; P = np.stack(np.meshgrid(*axes, indexing='ij'), -1); d = np.full(P.shape[:3], 1.0, np.float32)
    for f, k in parts: d = meet(d, f(P), k)
    if cut: d = -meet(-d, cut(P), 0.0015)
    g = openvdb.FloatGrid(1.0); g.copyFromArray(d); g.transform = openvdb.createLinearTransform(voxel); pts, quads = g.convertToQuads(0.0)
    me = bpy.data.meshes.new(name); me.from_pydata([V(*(np.array(p) + A(*lo))) for p in pts], [], [q.tolist()[::-1] for q in quads]); ob = bpy.data.objects.new(name, me); bpy.context.scene.collection.objects.link(ob)
    bm = bmesh.new(); bm.from_mesh(me); bmesh.ops.recalc_face_normals(bm, faces=bm.faces); bm.to_mesh(me); bm.free()
    m = ob.modifiers.new('Smooth', 'SMOOTH'); m.factor = 0.5; m.iterations = 2
    m = ob.modifiers.new('Decimate', 'DECIMATE'); m.ratio = min(1, count / (2 * len(quads))); apply_modifiers(ob)
    for p in ob.data.polygons: p.use_smooth = True
    return ob


# ---------------------------------------------------------------- noise
def _hash(i, seed):
    i = i.astype(np.int64); h = (i[..., 0] * 73856093) ^ (i[..., 1] * 19349663) ^ (i[..., 2] * 83492791) ^ (seed * 2654435761); h = (h ^ (h >> 13)) * 1274126177 & 0xffffffff; return ((h ^ (h >> 16)) & 0xffffff).astype(np.float32) / 0xffffff


def grain(P, f, seed=0): return _hash(np.floor(P * f), seed)


def clouds(P, f, seed=0):
    """Soft noise, -1..1."""
    q = P * f; i = np.floor(q); t = (q - i).astype(np.float32); t = t * t * (3 - 2 * t); out = 0
    for x in (0, 1):
        for y in (0, 1):
            for z in (0, 1): out = out + _hash(i + np.array((x, y, z)), seed) * (t[..., 0] if x else 1 - t[..., 0]) * (t[..., 1] if y else 1 - t[..., 1]) * (t[..., 2] if z else 1 - t[..., 2])
    return out * 2 - 1


def strands(P, F, f, long, seed=0, n=9):
    """Fine grain smeared along the hair: 0..1, much alike along each strand."""
    s = sum(grain(P + F * ((k / (n - 1) - 0.5) * long), f, seed) for k in range(n)) / n; return np.clip(0.5 + (s - 0.5) * 1.7 * math.sqrt(n / 3), 0, 1)


mix = lambda a, b, k: a + (b - a) * (k[..., None] if isinstance(k, np.ndarray) and np.ndim(a) + np.ndim(b) > 0 and k.ndim else k)
ridge = lambda d, w: np.clip(1 - (d / w) ** 2, 0, 1)


# ---------------------------------------------------------------- the head by itself: middle of the skull at the origin, looking along -z; built for a length of about 10 cm
EYE = A(*J['eye']['at']); EYE_R = J['eye']['radius']; LOOKS = unit(A(*J['eye']['looks'])); SCALE = J['eye']['scale']
OUT = unit(A(1, 0, 0) - LOOKS * LOOKS[0]); UPW = unit(A(0, 1, 0) - LOOKS * LOOKS[1] - OUT * OUT[1])


def opening(x, y, wide=58, high=48):
    """Below 1 between the lids; `x`, `y`: degrees outward and up from the middle of the eye."""
    y = y - 0.12 * x + 0.5; return np.hypot(x / wide, y / (high * 0.92 * np.maximum(0.10, 1 - 0.30 * (x / wide) ** 2)))


def eyewards(P):
    """Degrees outward and up from the middle of the nearer eye, and the distance from it."""
    q = P.copy(); q[..., 0] = np.abs(q[..., 0]); q -= EYE; far = np.linalg.norm(q, axis=-1); d = q / np.maximum(far, 1e-9)[..., None]; o, u, w = d @ OUT, d @ UPW, d @ LOOKS
    return np.degrees(np.arctan2(o, w)), np.degrees(np.arctan2(u, np.hypot(o, w))), far


def ear(s):
    """A thin cup running up to a point, set wide, its hollow turned forward and outward."""
    root, tip = Vector((s * 0.0268, 0.0165, 0.0070)), Vector((s * 0.0425, 0.0490, 0.0030)); up = tip - root; f = Vector((s * 0.42, 0.02, -0.91)); f = (f - up * (f.dot(up) / up.length_squared)).normalized(); side = up.normalized().cross(f); bm = bmesh.new(); rows = []; n, m = 14, 8
    for i in range(-3, n + 1):
        t = max(0, i / n); foot = max(0, -i) / 3; w = 0.0205 * max(0.0, 1 - t ** 1.35) ** 0.80 * (1 + 0.16 * math.sin(math.pi * t)) * (1 - 0.30 * foot) + 0.0010; c = root + up * (t - 0.26 * foot) - f * (0.008 * t * t - 0.002 * foot) + f * 0.004 * t ** 3; ring = []; deep = 0.78 * (1 - 0.35 * t)
        for k in range(2 * m + 1): a = math.radians(-96 + 192 * k / (2 * m)); ring.append(c + side * math.sin(a) * w - f * math.cos(a) * w * deep)
        for k in range(1, 2 * m): a = math.radians(96 - 192 * k / (2 * m)); ring.append(c + side * math.sin(a) * w * 0.90 - f * (math.cos(a) * w * deep - 0.0024 * (1 - 0.6 * t)))
        rows.append([bm.verts.new(q) for q in ring])
    for a, b in zip(rows, rows[1:]):
        for k in range(len(a)): bm.faces.new((a[k], a[(k + 1) % len(a)], b[(k + 1) % len(a)], b[k]))
    bm.faces.new(rows[-1]); bm.faces.new(rows[0][::-1]); outward(bm); return finish(bm, 'ear', None)
EAR0, EARUP, EARF = A(0.0268, 0.0165, 0.0070), A(0.0157, 0.0325, -0.0040), unit(A(0.42, 0.02, -0.91))


def lids(s, awake):
    """The skin round one eye, ring by ring outward from the opening."""
    bm = bmesh.new(); rows = []; n = 52; turn = lambda v: Vector((s * v[0], v[1], v[2])); ends = lambda r, t: (math.degrees(math.atan2(math.sin(r) * math.cos(t), math.cos(r))), math.degrees(math.atan2(math.sin(r) * math.sin(t), math.hypot(math.sin(r) * math.cos(t), math.cos(r)))))
    for j in range(n):
        t = 2 * math.pi * j / n; r = 0.0
        if awake:
            while opening(*ends(r, t)) < 1: r += 0.004
        ring = []
        for k in (0, 0.02, 0.05, 0.10, 0.18, 0.30, 0.48, 0.72, 1):
            q = r + (1.85 - r) * k ** 1.3; v = OUT * (math.sin(q) * math.cos(t)) + UPW * (math.sin(q) * math.sin(t)) + LOOKS * math.cos(q); ring.append(bm.verts.new(turn(EYE + v * EYE_R * (1.050 + 0.026 * min(1, k * 5) - 0.16 * max(0, k - 0.30)))))
        rows.append(ring)
    for a, b in zip(rows, rows[1:] + rows[:1]):
        for i in range(len(a) - 1): bm.faces.new((a[i], a[i + 1], b[i + 1], b[i]))
    bmesh.ops.remove_doubles(bm, verts=bm.verts, dist=1e-6); bmesh.ops.recalc_face_normals(bm, faces=bm.faces); mid = Vector(turn(EYE))
    if sum((t.calc_center_median() - mid).dot(t.normal) for t in bm.faces) < 0: bmesh.ops.reverse_faces(bm, faces=bm.faces[:])
    return finish(bm, 'lid', None)


def head_parts():
    m = lambda *a: both(ball(*a)); r = lambda *a: both(rod(*a))
    return [(ball((0, 0.0050, 0.0110), (0.0370, 0.0285, 0.0340)), 0.004), (ball((0, 0.0030, -0.0030), (0.0350, 0.0270, 0.0265)), 0.012), (ball((0, -0.0080, 0.0260), (0.0330, 0.0310, 0.0250)), 0.014),
            # A broad brow, flat between the ears; a short nose with a soft dip.
            (rod((0, 0.0170, -0.0060), (0, 0.0100, -0.0220), 0.0165, 0.0125), 0.012), (rod((0, 0.0080, -0.0230), (0, -0.0035, -0.0400), 0.0105, 0.0072), 0.010), (ball((0, -0.0068, -0.0420), (0.0072, 0.0052, 0.0052)), 0.005),
            # Full cheeks: the wedge is as broad as it is long.
            (m((0.0262, -0.0120, -0.0005), (0.0215, 0.0210, 0.0225)), 0.013), (m((0.0215, -0.0110, -0.0150), (0.0125, 0.0100, 0.0130)), 0.010), (r((0.0225, 0.0160, -0.0080), (0.0135, 0.0135, -0.0225), 0.0110, 0.0065), 0.009), (m((0.0200, 0.0020, -0.0155), (0.0145, 0.0130, 0.0132)), 0.008),
            # A round muzzle and a strong chin.
            (ball((0, -0.0135, -0.0270), (0.0175, 0.0120, 0.0150)), 0.010), (m((0.0092, -0.0146, -0.0355), (0.0114, 0.0090, 0.0098)), 0.0055), (ball((0, -0.0245, -0.0325), (0.0085, 0.0062, 0.0090)), 0.006), (rod((0, -0.0205, -0.0080), (0, -0.0230, -0.0280), 0.0170, 0.0085), 0.012)]


AWAKE = True
def eye_hole(P): x, y, far = eyewards(P); return np.maximum(far - EYE_R * 1.09, (opening(x, y) - 1.12) * 0.010)


def face_white(x, y):
    """Below 0 inside the white: a straight blaze from the brow down between the eyes, out under them over the cheeks, all of chin and throat."""
    down = 0.0225 - y; half = np.interp(down, [0, 0.0025, 0.007, 0.0195, 0.0235, 0.0275, 0.0330, 0.0400, 0.0480], [-0.0015, 0.0053, 0.0066, 0.0080, 0.0104, 0.0190, 0.0262, 0.0350, 0.0560]); return x - half


def mouth_at(P): x, y, ahead = np.abs(P[:, 0]), P[:, 1], -P[:, 2]; return np.maximum(np.abs(y + 0.0188) / 0.0014, x / np.maximum(1e-4, 0.0036 * np.clip((y + 0.0170) / -0.0026, 0.05, 1))) + 9 * (ahead < 0.034)


def head_colour(P, N, F, part, hair):
    """`part`: 1 skin, 2 lids, 3 ears, 4 nose."""
    x, y, z = np.abs(P[:, 0]), P[:, 1], P[:, 2]; ahead = -z; rag = P + F * ((hair - 0.5) * 0.007)[:, None]; rx, ry, ra = np.abs(rag[:, 0]), rag[:, 1], -rag[:, 2]; wob = clouds(P, 90, 3) * 0.0010 + clouds(P, 230, 4) * 0.0005; ex, ey, far = eyewards(P); shape = opening(ex, ey)
    # The mask: nearly black round the eyes, over the cheeks and at the blaze, greyer brown on the forehead; behind the cheeks the coat of the body.
    c = mix(SEAL * 1.25, BROWN, smooth(0.0135, 0.0250, far) * smooth(-0.004, 0.012, ry)); c = mix(c, FAWN * 0.80, smooth(0.008, 0.020, ry) * smooth(0.0085, 0.0150, rx) * smooth(0.028, 0.019, rx) * 0.42); c = mix(c, SEAL * 1.5, 0.7 * smooth(0.0040, 0.0010, face_white(rx, ry)) * smooth(0.002, 0.010, ry))
    c = mix(c, BROWN * 1.15, smooth(0.004, -0.010, ra) * 0.8); c = mix(c, FAWN, smooth(-0.008, -0.026, ra))
    white = smooth(0.0016, -0.0016, face_white(rx, ry) + wob) * smooth(-0.012, 0.000, ra - 0.35 * np.minimum(0, ry + 0.012)); white = np.maximum(white, smooth(-0.0195, -0.0265, ry + wob * 2)); c = mix(c, WHITE, white)
    if AWAKE:
        # Dark rims; the mouth stands a little open.
        c = mix(c, SEAL * 0.6, smooth(1.20, 1.05, shape) * smooth(EYE_R * 1.25, EYE_R * 1.16, far)); c = mix(c, A(.40, .17, .155), 0.7 * smooth(0.0007, 0.0002, x) * smooth(-0.0105, -0.0120, y) * smooth(-0.0185, -0.0165, y) * smooth(0.034, 0.037, ahead) * (part == 1)); c = mix(c, A(.33, .095, .092), smooth(1.15, 0.80, mouth_at(P)) * (part == 1)); c = mix(c, PINK * 0.9, 0.35 * smooth(2.2, 1.1, mouth_at(P)) * (part == 1))
    e = part == 3
    if e.any():
        p = P[e]; s = np.sign(p[:, :1]); one = np.concatenate([s, 0 * s + 1, 0 * s + 1], 1); t = dot(p - EAR0 * one, EARUP * one) / (EARUP @ EARUP); inside = smooth(0.05, 0.30, dot(N[e], EARF * one)); outer = mix(BROWN * 0.8, SEAL * 1.1, smooth(0.05, 0.6, t)); inner = mix(A(.225, .165, .150) * (0.70 + 0.25 * t)[:, None], BROWN * 0.9, 0.35 + 0.5 * smooth(0.5, 1.0, t)); c[e] = mix(outer, inner, inside)
    n = part == 4
    if n.any(): p = P[n]; hole = smooth(0.0014, 0.0008, np.hypot(np.abs(p[:, 0]) - 0.0029, (p[:, 1] + 0.0092) * 1.5)); c[n] = mix(PINK * (0.94 + 0.08 * clouds(p, 900, 5))[:, None], A(.10, .022, .020), hole)
    return c


def head_long(P, part):
    """How long its hair is, metres: hardly any on the nose, a ruff behind the cheeks."""
    x, y, ahead = np.abs(P[:, 0]), P[:, 1], -P[:, 2]; _, _, far = eyewards(P); nose = np.linalg.norm(P - A(0, -0.0076, -0.0480), axis=1); L = 0.0030 + 0.0050 * smooth(0.030, 0.010, ahead) + 0.016 * smooth(0.012, -0.012, ahead) * smooth(0.012, -0.004, y) + 0.010 * smooth(-0.004, -0.022, ahead); L = np.minimum.reduce([L, 0.0004 + np.maximum(0, far - EYE_R * 1.16) * 0.75, 0.0006 + np.maximum(0, nose - 0.0056) * 0.55, np.where(AWAKE, 0.0002 + np.maximum(0, mouth_at(P) - 1.0) * 0.0016, 1)]); L = np.where(np.isin(part, (2, 4)), 0, L); L = np.where(y > 0.012, np.minimum(L, 0.0085), L); return np.where(part == 3, 0.0016, L)


def head_hair(P, part):
    """Which way it lies: from the nose back over the skull, down over the cheeks."""
    x, y, ahead = P[:, 0], P[:, 1], -P[:, 2]; away = unit(P - A(0, -0.004, -0.050)); F = away + A(0, -0.60, 0.25) * smooth(0.02, -0.01, y)[:, None] + A(0, 0, 0.8) * smooth(0.0, 0.02, y)[:, None]; e = part == 3
    if e.any(): s = np.sign(x[e])[:, None]; F[e] = np.concatenate([s, 0 * s + 1, 0 * s + 1], 1) * EARUP
    return F


def whiskers(skull):
    """Long and white, a dozen a side, bowed under their own weight; five over each eye."""
    from mathutils.bvhtree import BVHTree
    tree = BVHTree.FromObject(skull, bpy.context.evaluated_depsgraph_get()); L = lambda v: Vector((v.x, v.z, -v.y)); on = lambda p, lift: (lambda hit: L(hit[0]) + L(hit[1]) * lift)(tree.find_nearest(V(*p))); r = np.random.default_rng(5); out = []
    for s in (1, -1):
        for j, yy in enumerate((-0.0108, -0.0136, -0.0163, -0.0186)):
            for k in range(4 if j < 3 else 2):
                root = on((s * 0.02, yy - 0.0004 * k, -(0.0430 - 0.0036 * k - 0.001 * j)), -0.0004); long = (0.050, 0.070, 0.080, 0.066)[k] * (1 - 0.06 * j) * r.uniform(0.88, 1.12); a = 0.20 - 0.34 * j + 0.10 * k + r.normal(0, 0.05); d = Vector((s * 0.92, a, 0.02 + 0.17 * k)).normalized(); drop = 0.10 + 0.10 * r.random()
                out.append(tube([root, root + d * long * 0.35 + Vector((0, 0.03 * long, -0.02 * long)), root + d * long * 0.7 + Vector((0, -0.2 * drop * long, 0)), root + d * long + Vector((0, -drop * long * 1.3, 0.05 * long))], [0.00023, 0.00019, 0.00013, 0.00003], 'paper', segs=4, smooth_path=4))
        for j in range(4): root = on((s * (0.0125 + 0.0026 * j), 0.0215 - 0.0006 * j, -0.0200 + 0.0015 * j), -0.0003); g = r.uniform(0.75, 1.0); out.append(tube([root, root + Vector((s * 0.004 * (j - 0.6), 0.016, -0.008)) * g, root + Vector((s * (0.004 + 0.0075 * j), 0.033 - 0.002 * j, -0.004)) * g], [0.00018, 0.00013, 0.00003], 'paper', segs=4, smooth_path=4))
    return out


def head(awake=True):
    """-> (what has a coat: [(object, part)], the bare rest: [object]), all in the head's own frame."""
    skull = skin(head_parts(), (-0.052, -0.050, -0.064), (0.052, 0.052, 0.062), 0.0014, 9000, 'skull', eye_hole if awake else None); coated = [(skull, 1)]; bare = []
    from mathutils.bvhtree import BVHTree
    tree = BVHTree.FromObject(skull, bpy.context.evaluated_depsgraph_get()); L = lambda v: Vector((v.x, v.z, -v.y)); on = lambda p, lift=0.0: (lambda hit: L(hit[0]) + L(hit[1]) * lift)(tree.find_nearest(V(*p)))
    for s in (1, -1):
        turn = lambda v: Vector((s * v[0], v[1], v[2])); world = lambda x, y, z: Vector(turn(OUT * x + UPW * y + LOOKS * z)); mid = Vector(turn(EYE)); coated.append((lids(s, awake), 2)); coated.append((ear(s), 3))
        if awake:
            # The ball; where on it one is, seen along its axis, goes into its texture coordinates: the page paints iris and pupil.
            bm = bmesh.new(); bmesh.ops.create_icosphere(bm, subdivisions=5, radius=1); bmesh.ops.delete(bm, geom=[t for t in bm.faces if t.calc_center_median().z < 0.35], context='FACES'); layer = bm.loops.layers.uv.new('UVMap')
            for t in bm.faces:
                for lp in t.loops: lp[layer].uv = (0.5 + 0.5 * lp.vert.co.x, 0.5 - 0.5 * lp.vert.co.y)
            for v in bm.verts:
                # The clear front stands out a little.
                c = v.co.copy(); v.co = mid + world(*c) * EYE_R * (1 + 0.028 * smooth(0.80, 1.0, c.z))
            if s > 0: bmesh.ops.reverse_faces(bm, faces=bm.faces[:])
            bm.normal_update(); eye = finish(bm, 'eye', 'eye', uv=True); bare.append(eye)
            if (eye.data.polygons[0].normal @ (eye.data.polygons[0].center - V(*mid))) < 0: raise SystemExit('an eye looks inward')
        else:
            at = lambda x, y: mid + world(math.sin(math.radians(x)) * math.cos(math.radians(y)), math.sin(math.radians(y)), math.cos(math.radians(x)) * math.cos(math.radians(y))) * EYE_R * 1.092
            bare.append(tube([at(x, y) for x, y in ((-54, -3), (-30, -13), (0, -16), (30, -9), (56, 5))], 0.0008, 'soot', segs=6, smooth_path=5))
        # Asleep the mouth is a line.
        if not awake: bare.append(tube([on((s * c, b, -a), 0.0002) for a, b, c in ((0.0535, -0.0172, 0), (0.0525, -0.0197, 0.0026), (0.0495, -0.0208, 0.0060), (0.0440, -0.0208, 0.0092), (0.0390, -0.0200, 0.0115))], [0.00026, 0.00024, 0.0002, 0.00014, 0.00004], 'soot', segs=5, smooth_path=4))
    # The nose: a small wedge, broad above; under it the cleft.
    bm = bmesh.new(); bmesh.ops.create_icosphere(bm, subdivisions=4, radius=1)
    for v in bm.verts: c = v.co.copy(); v.co = Vector((c.x * 0.0065 * (0.50 + 0.50 * max(-1, min(1, c.y * 1.5 + 0.55))), -0.0078 + c.y * 0.0037, -(0.0486 + c.z * 0.0026 - 0.0010 * c.y - 0.0016 * abs(c.x) ** 2)))
    outward(bm); coated.append((finish(bm, 'nose', None), 4)); bare.extend(whiskers(skull))
    return coated, bare


# ---------------------------------------------------------------- from parts to one painted skin
def arrays(ob):
    """Corners and normals in layout space."""
    me = ob.data; n = len(me.vertices); co = np.empty(n * 3, np.float32); no = np.empty(n * 3, np.float32); me.vertices.foreach_get('co', co); me.vertices.foreach_get('normal', no); t = lambda v: (lambda q: np.stack([q[:, 0], q[:, 2], -q[:, 1]], 1))(v.reshape(-1, 3)); return t(co), t(no)


def put(ob, frame):
    """From the head's own frame to where the head is."""
    if frame is None: return ob
    at, turn = frame; co, _ = arrays(ob); co = co * SCALE @ turn.T + at; ob.data.vertices.foreach_set('co', np.stack([co[:, 0], -co[:, 2], co[:, 1]], 1).ravel()); ob.data.update(); return ob


def lay_out(ob):
    bpy.ops.object.select_all(action='DESELECT'); ob.select_set(True); bpy.context.view_layer.objects.active = ob
    while ob.data.uv_layers: ob.data.uv_layers.remove(ob.data.uv_layers[0])
    ob.data.uv_layers.new(name='UVMap'); bpy.ops.object.mode_set(mode='EDIT'); bpy.ops.mesh.select_all(action='SELECT'); bpy.ops.uv.smart_project(angle_limit=math.radians(62), island_margin=0.0025, area_weight=0.4, correct_aspect=False); bpy.ops.object.mode_set(mode='OBJECT')


def dots_of(ob, fields):
    """What the corners know, for every dot of the texture that lies on the skin: (rows, columns, values)."""
    me = ob.data; me.calc_loop_triangles(); nt = len(me.loop_triangles); lo = np.empty(nt * 3, np.int32); ve = np.empty(nt * 3, np.int32); me.loop_triangles.foreach_get('loops', lo); me.loop_triangles.foreach_get('vertices', ve)
    uv = np.empty(len(me.loops) * 2, np.float32); me.uv_layers[0].data.foreach_get('uv', uv); uv = uv.reshape(-1, 2)[lo].reshape(nt, 3, 2) * DOTS - 0.5; ve = ve.reshape(nt, 3); rows, cols, vals = [], [], []
    for t in range(nt):
        a, b, c = uv[t]; x0, y0 = np.floor(uv[t].min(0)).astype(int); x1, y1 = np.ceil(uv[t].max(0)).astype(int); det = (b[0] - a[0]) * (c[1] - a[1]) - (c[0] - a[0]) * (b[1] - a[1])
        if abs(det) < 1e-9: continue
        X, Y = np.meshgrid(np.arange(x0, x1 + 1), np.arange(y0, y1 + 1)); v = ((X - a[0]) * (c[1] - a[1]) - (c[0] - a[0]) * (Y - a[1])) / det; w = ((b[0] - a[0]) * (Y - a[1]) - (X - a[0]) * (b[1] - a[1])) / det; u = 1 - v - w; m = (u > -0.02) & (v > -0.02) & (w > -0.02)
        if m.any(): k = np.stack([u[m], v[m], w[m]], 1).astype(np.float32); rows.append(Y[m]); cols.append(X[m]); vals.append(k @ fields[ve[t]])
    r, c = np.concatenate(rows), np.concatenate(cols); ok = (r >= 0) & (r < DOTS) & (c >= 0) & (c < DOTS); return r[ok], c[ok], np.concatenate(vals)[ok]


def save_picture(rgb, known, file):
    """Linear light -> a WebP; what lies between the pieces takes the colour of their edges."""
    for _ in range(12):
        s = np.zeros_like(rgb); n = np.zeros(known.shape, np.float32)
        for dy, dx in ((0, 1), (1, 0), (0, -1), (-1, 0)): k = np.roll(known, (dy, dx), (0, 1)); s += np.roll(rgb, (dy, dx), (0, 1)) * k[..., None]; n += k
        new = ~known & (n > 0); rgb[new] = s[new] / n[new][:, None]; known = known | new
    rgb[~known] = CREAM; s = np.where(rgb < 0.0031308, rgb * 12.92, 1.055 * np.maximum(rgb, 1e-9) ** (1 / 2.4) - 0.055); im = bpy.data.images.new('coat', DOTS, DOTS); im.pixels.foreach_set(np.concatenate([np.clip(s, 0, 1), np.ones((DOTS, DOTS, 1))], 2).astype(np.float32).ravel())
    im.filepath_raw = file; r = bpy.context.scene.render.image_settings; r.file_format = 'WEBP'; r.quality = 88; im.file_format = 'WEBP'; im.save(quality=88) if 'quality' in im.bl_rna.functions['save'].parameters else im.save()


LOCKS = {}


def locks(P, N, F, long, part, j, w, tri, own, frame, body_colour):
    """Long hair, lock by lock: where each lies (four places from root to tip), how wide it is, which way its skin faces, its colour and its bones. In no order, so that any first part of them is spread over the whole cat."""
    r = np.random.default_rng(12); headed = np.isin(part, (1, 2, 3, 4)); at, turn = frame; top = np.zeros(len(P), bool); top[headed] = own(P[headed])[:, 1] > -0.002; top[~headed] = np.linalg.norm(own(P[~headed]) / A(1.05, 0.95, 1.15), axis=1) < 0.043
    a, b, c = P[tri[:, 0]], P[tri[:, 1]], P[tri[:, 2]]; area = np.linalg.norm(np.cross(b - a, c - a), axis=1) / 2; l = long[tri].mean(1); n = r.poisson(area * smooth(0.0105, 0.020, l) * 60000 * np.where((part[tri] == 5).all(1), 2.0, 1) * ~top[tri].any(1) * (P[tri][:, :, 1].mean(1) > 0.016)); t = np.repeat(np.arange(len(tri)), n)
    k = r.random((len(t), 2)); k = np.where(k.sum(1, keepdims=True) > 1, 1 - k, k); k = np.stack([1 - k.sum(1), k[:, 0], k[:, 1]], 1); of = lambda X: (X[tri[t]] * k[..., None]).sum(1); p, nn, f, ll, kind = of(P), unit(of(N)), of(F), (long[tri[t]] * k).sum(1), part[tri[t, 0]]; best = tri[t][np.arange(len(t)), k.argmax(1)]; jj, ww = j[best], w[best]; m = len(p)
    # Out of the ears: long pale hairs.
    more = []
    for s in (1, -1):
        one = A(s, 1, 1); across = np.cross(unit(EARUP * one), EARF * one)
        for _ in range(34): e = r.uniform(0.02, 0.55); o = r.uniform(-0.9, 0.5); more.append(((EAR0 * one + EARUP * one * e + across * o * 0.013 * (1 - e) * s) * SCALE @ turn.T + at, unit(EARF * one + A(0, 0.1, 0)) @ turn.T, unit(EARUP * one + across * o * 0.02 + A(s * 0.02, 0, -0.012)) @ turn.T, r.uniform(0.010, 0.019), 8 if s > 0 else 9))
    p, nn, f, ll = (np.concatenate([x, np.array([q[i] for q in more], np.float32)]) for i, x in enumerate((p, nn, f, ll))); total = len(p); ears = np.arange(total) >= m; kind = np.concatenate([kind, np.zeros(total - m)]); tail = kind == 5; tied = np.zeros((total, 4)), np.zeros((total, 4)); tied[0][:m], tied[1][:m] = jj, ww
    if j.any(): tied[0][m:, 0] = [q[4] for q in more]; tied[0][m:, 1] = 7; tied[1][m:, :2] = 0.6, 0.4
    f = unit(f - nn * dot(f, nn)[:, None]); f = unit(f + np.cross(nn, f) * r.normal(0, 0.20, total)[:, None]); ll = ll * r.uniform(0.75, 1.25, total); lift = np.where(ears, 0.2, 0.42) * r.uniform(0.6, 1.3, total) * np.where(tail, 1.7, 1); hang = np.where(ears, 0.1, np.where(tail, 0.30, 0.55)); pts = [p - nn * 0.0015]; d = unit(f + nn * lift[:, None])
    for i in range(1, 4): pts.append(pts[-1] + d * (ll / 3)[:, None]); d = unit(d + A(0, -1, 0) * (hang * i / 3 * 0.55)[:, None] - nn * (0.18 * lift)[:, None])
    pts = np.stack(pts, 1); pts[..., 1] = np.maximum(pts[..., 1], 0.002); roll = r.normal(0, 0.30, total); wide = np.clip(ll * 0.15, 0.0024, 0.0050) * r.uniform(0.8, 1.25, total); wide[ears] = 0.0022
    col = np.zeros((total, 3), np.float32); hd = np.isin(kind, (1, 2, 3, 4)) & ~ears; bd = ~hd & ~ears; one = lambda q: (np.ones(q.sum()), np.full(q.sum(), 0.5))
    if hd.any(): col[hd] = head_colour(own(p[hd]), nn[hd] @ turn, f[hd] @ turn, *one(hd))
    if bd.any(): col[bd] = body_colour(p[bd], nn[bd], kind[bd])
    col[ears] = mix(WHITE, CREAM, 0.3); col = np.clip(col * r.uniform(0.94, 1.06, total)[:, None], 0, 1); order = r.permutation(total); w4 = np.round(tied[1] * 255); w4[:, 0] += (255 - w4.sum(1)) * (w4.sum(1) > 0)
    return [x[order] for x in (np.round(pts * 32767).astype('<i2').reshape(total, 12), np.stack([np.round(wide * 1e6), np.round(roll * 8000)], 1).astype('<i2'), np.round(nn * 127).astype(np.int8), np.round(np.sqrt(col) * 255).astype(np.uint8), r.integers(0, 8, total).astype(np.uint8)[:, None], tied[0].astype(np.uint8), w4.astype(np.uint8))]


def write_locks(file='public/assets/house/cat-locks.bin'):
    """For asleep, then awake: how many, then each field of all of them."""
    sys.path.insert(0, path('scripts')); import pack; sys.path.pop(0); how = []
    with open(path(file), 'wb') as f:
        for name in ('asleep', 'awake'):
            f.write(np.array([len(LOCKS[name][0])], '<u4').tobytes()); how.append([4, 4, 4])
            # The places along a lock follow each other: from one to the next is a small step.
            for i, x in enumerate(LOCKS[name]): b = np.ascontiguousarray(x); f.write(b.tobytes()); how.append([b.nbytes, 6 if not i else b.nbytes // len(b), b.itemsize])
    pack.pack_fields(path(file), how)
    print('locks', {k: len(v[0]) for k, v in LOCKS.items()})


def dress(name, groups, body_colour, body_hair, frame, tie=None):
    """`groups`: [(object, part)] with part 0 for the body and 5 for the tail, the head's as in head_colour. -> one skin named `name`, with its picture."""
    global AWAKE; AWAKE = name == 'awake'
    for ob, part in groups:
        put(ob, frame if part in (1, 2, 3, 4) else None); a = ob.data.attributes.new('part', 'FLOAT', 'POINT'); a.data.foreach_set('value', np.full(len(ob.data.vertices), part, np.float32))
    bpy.ops.object.select_all(action='DESELECT')
    for ob, _ in groups: ob.select_set(True)
    bpy.context.view_layer.objects.active = groups[0][0]; bpy.ops.object.join(); ob = bpy.context.view_layer.objects.active; ob.name = ob.data.name = name + '-coat'; me = ob.data; me.materials.clear(); me.materials.append(material('fur'))
    for q in me.polygons: q.use_smooth = True
    lay_out(ob); P, N = arrays(ob); part = np.empty(len(P), np.float32); me.attributes['part'].data.foreach_get('value', part); headed = np.isin(part, (1, 2, 3, 4)); F = np.zeros_like(P); L = np.zeros(len(P), np.float32); at, turn = frame; own = lambda p: (p - at) @ turn / SCALE
    F[~headed], L[~headed] = body_hair(P[~headed], N[~headed], part[~headed]); q = own(P[headed]); F[headed] = head_hair(q, part[headed]) @ turn.T; L[headed] = head_long(q, part[headed]) * SCALE; F = unit(F - N * dot(F, N)[:, None]); LONG = L; L = np.minimum(L, SHORT) / SHORT
    r, c, v = dots_of(ob, np.concatenate([P, N, F, part[:, None], L[:, None]], 1)); p, n, d, kind, long = v[:, :3], unit(v[:, 3:6]), unit(v[:, 6:9]), np.round(v[:, 9]), v[:, 10]; hair = strands(p, d, 1500, 0.0085, 1); lock = strands(p, d, 420, 0.020, 2, 7)
    h = np.isin(kind, (1, 2, 3, 4)); col = np.zeros((len(p), 3), np.float32); col[h] = head_colour(own(p[h]), n[h] @ turn, d[h] @ turn, kind[h], hair[h]); col[~h] = body_colour(p[~h] + d[~h] * ((hair[~h] - 0.5) * 0.0085 + (lock[~h] - 0.5) * 0.005)[:, None], n[~h], kind[~h])
    # Every hair a little lighter or darker than the next, some of them tipped with dark; locks lie side by side.
    furry = smooth(0.0, 0.12, long); light = 1 + furry * (0.46 * (hair - 0.5) + 0.20 * (lock - 0.5) + 0.07 * clouds(p, 45, 9)); col = col * light[:, None] * (1 + furry[:, None] * (hair - 0.5)[:, None] * A(0.0, -0.05, -0.12)); tips = smooth(0.86, 0.97, strands(p, d, 1700, 0.004, 11, 5)) * furry * 0.16; col = mix(col, col * 0.45, tips)
    rgb = np.zeros((DOTS, DOTS, 3), np.float32); known = np.zeros((DOTS, DOTS), bool); rgb[r, c] = col; known[r, c] = True; save_picture(rgb, known, path(f'public/assets/house/coat-{name}.webp'))
    q = me.color_attributes.new('Color', 'FLOAT_COLOR', 'POINT'); q.data.foreach_set('color', np.concatenate([F * 0.5 + 0.5, L[:, None]], 1).astype(np.float32).ravel()); me.attributes.remove(me.attributes['part'])
    joints, weights = tie(ob, P, part, own) if tie else (np.zeros((len(P), 4)), np.zeros((len(P), 4))); me.calc_loop_triangles(); LOCKS[name] = locks(P, N, F, LONG, part, joints, weights, np.array([t.vertices[:] for t in me.loop_triangles]), own, frame, body_colour)
    if tie:
        for key, a in (('_JOINTS', joints), ('_WEIGHTS', weights)): q = me.attributes.new(key, 'QUATERNION', 'POINT'); q.data.foreach_set('value', a.astype(np.float32).ravel())
    print(name, 'coat', len(me.loop_triangles), 'triangles, dots used', round(known.mean(), 2)); return ob


# ---------------------------------------------------------------- on its feet
R3 = lambda k: [np.array(v, np.float32) for v in J[k]]
flip = lambda v, s: A(v[0] * s, v[1], v[2])


def body_parts():
    zy = [(-0.158, .186, .026, .031), (-0.140, .184, .038, .046), (-0.110, .183, .0445, .0550), (-0.070, .183, .0480, .0575), (-0.025, .185, .0505, .0560), (0.020, .189, .0500, .0520), (0.065, .195, .0455, .0460), (0.105, .200, .0430, .0450), (0.145, .203, .0380, .0400), (0.166, .206, .0270, .0290)]
    S, E, W, G = R3('fore')[1:5]; B = R3('fore')[0]; H, K, HK, T, TT = R3('hind'); n0, n1 = R3('neck'); top = A(*J['head']); m = lambda *a: both(ball(*a)); r = lambda *a: both(rod(*a))
    p = [(sweep([(0, y, z) for z, y, _, _ in zy], [q[2] for q in zy], [q[3] for q in zy]), 0.004),
         # Neck: thick behind, the throat lower than the nape.
         (rod((0, 0.200, -0.120), n1 + A(0, -0.002, 0.006), 0.0450, 0.0345), 0.024), (rod(n1 + A(0, -0.004, 0.004), top + A(0, -0.006, 0.012), 0.0345, 0.0290), 0.016), (ball((0, 0.176, -0.140), (0.030, 0.036, 0.024)), 0.018),
         # Shoulder blades, the muscle over the shoulder, haunches.
         (both(rod(B + A(0.004, -0.010, 0.002), S + A(-0.003, 0.004, 0.006), 0.0150, 0.0245)), 0.020), (m((0.0335, 0.152, -0.112), (0.0190, 0.0330, 0.0310)), 0.016), (m((0.0325, 0.172, 0.118), (0.0235, 0.0500, 0.0500)), 0.020), (m((0.0345, 0.146, 0.104), (0.0225, 0.0400, 0.0400)), 0.014),
         # The loose skin in front of the thigh.
         (rod((0, 0.158, 0.040), (0, 0.150, 0.085), 0.0260, 0.0200), 0.020)]
    p += [(r(S, E, 0.0225, 0.0165), 0.014), (r(E + A(0, 0.004, 0.002), E, 0.0155, 0.0150), 0.008), (r(E, W, 0.0150, 0.0098), 0.008), (r(W, G + A(0, 0.004, 0), 0.0100, 0.0112), 0.006), (m(W + A(0, -0.004, 0.007), (0.0060, 0.0065, 0.0050)), 0.005), (m(G + A(0, 0.0, 0.000), (0.0138, 0.0112, 0.0150)), 0.007)]
    p += [(r(H, K, 0.0310, 0.0215), 0.018), (r(K + A(-0.001, -0.002, 0.006), HK + A(0, 0.004, -0.004), 0.0200, 0.0095), 0.014), (r(K + A(-0.001, -0.006, 0.030), HK, 0.0130, 0.0068), 0.012), (r(HK, T + A(0, 0.006, 0.002), 0.0088, 0.0100), 0.006), (m(HK + A(0, 0.001, 0.004), (0.0072, 0.0085, 0.0070)), 0.006), (m((T + TT) / 2 + A(0, 0.0, 0), (0.0132, 0.0105, 0.0185)), 0.008)]
    for x, z in ((-0.0098, 0.0025), (-0.0034, -0.0035), (0.0034, -0.0038), (0.0098, 0.0018)): p += [(r(G + A(x * 0.9, -0.001, -0.004 + z), G + A(x, -0.0045, -0.0135 + z), 0.0060, 0.0056), 0.0022), (r(TT + A(x * 0.9, -0.001, 0.002 + z), TT + A(x, -0.0035, -0.0075 + z), 0.0058, 0.0054), 0.0022)]
    # Heavier than most cats: a deep chest, thick legs, big paws.
    zy = [(-0.150, .186, .040, .048), (-0.110, .181, .057, .067), (-0.060, .180, .061, .070), (0.000, .181, .061, .070), (0.060, .186, .060, .067), (0.110, .192, .057, .063), (0.150, .198, .047, .051)]
    p += [(sweep([(0, y, z) for z, y, _, _ in zy], [q[2] for q in zy], [q[3] for q in zy]), 0.010), (ball((0, 0.190, -0.150), (0.040, 0.050, 0.030)), 0.020), (rod(R3('neck')[0], A(*J['head']) + A(0, -0.004, 0.012), 0.044, 0.038), 0.018), (r(S, E, 0.0265, 0.0200), 0.014), (r(E, W, 0.0190, 0.0140), 0.010), (r(W, G + A(0, 0.004, 0), 0.0135, 0.0140), 0.008), (m(G + A(0, 0.001, -0.002), (0.0172, 0.0135, 0.0190)), 0.007), (r(K, HK + A(0, 0.004, -0.004), 0.0240, 0.0130), 0.014), (r(HK, T + A(0, 0.006, 0.002), 0.0120, 0.0130), 0.008), (m((T + TT) / 2 + A(0, 0.001, 0), (0.0165, 0.0130, 0.0225)), 0.008)]
    return p


def awake_long(P, N, part):
    """Metres: a ruff before the chest, britches, a fringe under the belly, a brush of a tail."""
    x, y, z = np.abs(P[:, 0]), P[:, 1], P[:, 2]; L = 0.023 + 0.008 * smooth(-0.04, 0.10, z); front = smooth(-0.100, -0.140, z) * smooth(0.105, 0.150, y); L = L + 0.024 * front; collar = smooth(0.185, 0.225, y) * smooth(-0.080, -0.115, z); L = np.maximum(L, 0.046 * collar)
    belly = smooth(0.2, 0.7, -N[:, 1]) * smooth(0.10, 0.12, y); L = np.maximum(L, 0.030 * belly); leg = smooth(0.120, 0.070, y); behind = smooth(0.0, 0.7, N[:, 2]); hind = z > 0.03; L = L * (1 - leg) + leg * (0.0085 + 0.006 * smooth(0.030, 0.070, y) + behind * np.where(hind, 0.018 * smooth(0.040, 0.080, y), 0.016 * smooth(0.030, 0.060, y))); britches = smooth(0.09, 0.13, z) * smooth(0.075, 0.105, y) * smooth(0.215, 0.180, y) * smooth(-0.2, 0.4, N[:, 2]); L = np.maximum(L, 0.036 * britches); L = np.minimum(L, 0.0015 + 0.20 * np.maximum(0, y - 0.006)); t = part == 5
    if t.any(): s, _, _ = nearest(P[t], np.asarray(R3('tail'))); L[t] = 0.026 + 0.030 * smooth(0.0, 0.10, s)
    return L


def awake_hair(P, N, part):
    """Backward along the trunk and a little down, down the legs, outward along the tail."""
    F = np.tile(A(0, -0.10, 1), (len(P), 1)) + A(0, -0.55, 0) * smooth(0.6, -0.2, N[:, 1])[:, None]; front = smooth(-0.115, -0.150, P[:, 2]) * smooth(0.27, 0.22, P[:, 1]); F = F * (1 - front)[:, None] + A(0, -1, 0.15) * front[:, None]
    down = smooth(0.150, 0.115, P[:, 1]) * (np.abs(P[:, 0]) > 0.012); F = F * (1 - down)[:, None] + A(0, -1, 0.12) * down[:, None]; toes = smooth(0.030, 0.012, P[:, 1]); F = F * (1 - toes)[:, None] + A(0, -0.6, -0.8) * toes[:, None]
    t = part == 5
    if t.any(): line = np.asarray(R3('tail')); s, _, _ = nearest(P[t], line); k = np.clip(np.searchsorted(lengths(line), s, 'right') - 1, 0, len(line) - 2); F[t] = unit(np.diff(line, axis=0))[k];
    return F, awake_long(P, N, part)


def tail_colour(P, line): s, _, _ = nearest(P, np.asarray(line, np.float32)); return mix(mix(BROWN * 1.5, SEAL * 1.6, smooth(0.0, 0.07, s)), SEAL, smooth(0.10, 0.22, s))


def awake_colour(P, N, part):
    x, y, z = np.abs(P[:, 0]), P[:, 1], P[:, 2]; wob = 0.010 * clouds(P, 26, 51) + 0.004 * clouds(P, 80, 52); up = np.clip((y - 0.165 + wob) / 0.075, -1, 1)
    c = mix(CREAM * 0.95, FAWN * 1.05, smooth(-0.25, 0.6, up)); c = mix(c, BROWN * 1.5, 0.55 * smooth(0.45, 1.1, up)); c = mix(c, mix(CREAM, WHITE, 0.5), smooth(-0.10, -0.65, up)); c = mix(c, WHITE, np.maximum.reduce([smooth(0.150, 0.125, y + wob + 0.040 * smooth(0.02, 0.10, z)), smooth(-0.010, 0.010, wob * 0.8 - (y - 0.214) * 0.68 - (z + 0.142) * 0.73) * smooth(-0.040, -0.075, z), smooth(0.35, 0.7, -N[:, 1])])); t = part == 5
    if t.any(): c[t] = tail_colour(P[t], R3('tail'))
    for J0, z0 in ((J['fore'][4], -0.012), (J['hind'][4], -0.004)):
        for gap in (-0.0066, 0.0, 0.0066): near = (np.abs(z - J0[2] - z0) < 0.013) & (y < 0.019); c = mix(c, A(.42, .33, .27), 0.6 * smooth(0.0011, 0.0003, np.abs(x - J0[0] - gap)) * near)
    return c


def bones():
    """The same order as in src/world/CatBody.ts: five along the back, two in the neck, head, ears, seven in the tail; then for each side blade, upper arm, forearm, paw, its toes, thigh, shank, foot, toes."""
    n0, n1 = J['neck']; b = [*zip(J['spine'], J['spine'][1:] + [n0]), (n0, n1), (n1, J['head']), (J['head'], (0, 0.277, -0.235))]; e = J['ear']; b += [(e[0], e[1]), (flip(e[0], -1), flip(e[1], -1))] + list(zip(J['tail'], J['tail'][1:]))
    for s in (1, -1): f, h = ([flip(v, s) for v in J[k]] for k in ('fore', 'hind')); b += [*zip(f, f[1:]), *zip(h, h[1:])]
    return b


def tie(ob, P, part, own):
    """Hangs every corner of the skin on up to four bones."""
    B = bones(); n = len(P); w = np.zeros((n, len(B)), np.float32); trunk = np.asarray(J['spine'] + [(np.array(J['neck'][0]) + J['neck'][1]) / 2, (np.array(J['neck'][1]) + J['head']) / 2, A(*J['head']) + A(0, 0.0, -0.005)], np.float32); s = lengths(trunk)
    def along(P, line, first):
        """Shares of the two joints of a line one lies between."""
        t, _, _ = nearest(P, line); l = lengths(line); i = np.clip(np.searchsorted(l, t, 'right') - 1, 0, len(line) - 2); k = smooth(0, 1, (t - l[i]) / (l[i + 1] - l[i])); out = np.zeros((len(P), len(B)), np.float32); r = np.arange(len(P)); out[r, first + i] = 1 - k; out[r, first + i + 1] += k; return out
    body = part == 0; p = P[body]; W = np.zeros((len(p), len(B)), np.float32); core = sweep(J['spine'] + J['neck'], [.046, .046, .050, .050, .046, .040, .032], [.046, .050, .056, .060, .058, .046, .034])(p); near = [core]; SOFT = [0.010]; THICK = (0.021, 0.021, 0.013, 0.0115, 0.0110, 0.034, 0.018, 0.0098, 0.0115); ids = []
    for k in range(17, 35):
        a, b = (np.array(v, np.float32) for v in B[k]); _, d, _ = nearest(p, [a, b]); d = d - THICK[(k - 17) % 9]; d = d + 0.05 * ((np.sign(a[0]) != np.sign(p[:, 0])) & (np.abs(p[:, 0]) > 0.003)); near.append(d); SOFT.append((0.010, 0.008, 0.005, 0.0035, 0.0035, 0.010, 0.006, 0.004, 0.0035)[(k - 17) % 9]); ids.append(k)
    near = np.stack(near, 1); soft = np.exp(-np.maximum(0, near - near.min(1, keepdims=True)) / np.array(SOFT, np.float32)); soft /= soft.sum(1, keepdims=True); W = along(p, trunk, 0) * soft[:, :1]; W[:, ids] += soft[:, 1:]
    # Up in the neck nothing hangs on the shoulders.
    high = smooth(0.225, 0.245, p[:, 1]) * smooth(-0.125, -0.145, p[:, 2]); W = W * (1 - high)[:, None] + along(p, trunk, 0) * high[:, None]; w[body] = W
    # Evened out over the skin, more on the trunk than on the thin legs.
    e = np.empty(len(ob.data.edges) * 2, np.int32); ob.data.edges.foreach_get('vertices', e); e = e.reshape(-1, 2); e = e[body[e[:, 0]]]; much = (0.25 + 0.75 * smooth(0.085, 0.130, P[:, 1]))[:, None]
    for _ in range(14):
        s_ = np.zeros_like(w); c = np.zeros(n, np.float32); np.add.at(s_, e[:, 0], w[e[:, 1]]); np.add.at(s_, e[:, 1], w[e[:, 0]]); np.add.at(c, e[:, 0], 1); np.add.at(c, e[:, 1], 1); m = c > 0; w[m] += ((s_[m] / c[m][:, None]) - w[m]) * 0.6 * much[m]
    t = part == 5; joints = np.asarray([np.array(J['tail'][0]) - A(0, 0, 0.03)] + [(np.array(a) + b) / 2 for a, b in zip(J['tail'], J['tail'][1:])], np.float32); W = along(P[t], joints, 9); W[:, 0] = W[:, 9]; W[:, 9] = 0; w[t] = W
    h = np.isin(part, (1, 2, 3, 4)); w[h, 7] = 1; q = own(P[h]); low = 0.55 * smooth(0.020, 0.045, q[:, 2]) * smooth(0.012, -0.010, q[:, 1]) * (part[h] == 1); w[h, 7] -= low; w[h, 6] += low
    e = part == 3; q = own(P[e]); t = smooth(0.0230, 0.0330, q[:, 1]); i = np.where(P[e, 0] > 0, 8, 9); k = np.where(e)[0]; w[k, 7] = 1 - t; w[k, i] = t
    best = np.argsort(-w, 1)[:, :4]; v = np.take_along_axis(w, best, 1); v = np.round(v / v.sum(1, keepdims=True) * 255) / 255; v[:, 0] += 1 - v.sum(1); return best, v


def awake():
    body = skin(body_parts(), (-0.080, -0.006, -0.200), (0.080, 0.330, 0.215), 0.0024, 13000, 'body'); line = R3('tail'); tail = tube([A(0, 0.212, 0.135)] + line, [0.0160, 0.0140, 0.0118, 0.0108, 0.0102, 0.0096, 0.0090, 0.0082, 0.0045], None, segs=16, smooth_path=5)
    coated, bare = head(True); frame = (A(*J['head']), np.array(Matrix.Rotation(math.radians(J['eye']['tilt']), 3, 'X'), np.float32)); ob = dress('awake', [(body, 0), (tail, 5), *coated], awake_colour, awake_hair, frame, tie); return [ob, *[put(b, frame) for b in bare]]


# ---------------------------------------------------------------- curled up
def asleep():
    """Curled up on its side, chin on its paws, the tail round them."""
    at = lambda deg, r, y: A(math.cos(math.radians(deg)) * r, y, math.sin(math.radians(deg)) * r)
    # From the rump along the back to the shoulders and up the neck: high at the haunch, lower at the waist, high again at the shoulder. Half width across the ring, half height.
    keys = [(-6, .098, .066, .056, .062), (24, .110, .073, .066, .071), (56, .118, .070, .066, .069), (95, .122, .061, .062, .060), (135, .121, .060, .061, .058), (175, .116, .064, .064, .061), (207, .108, .069, .061, .061), (232, .106, .073, .050, .053), (252, .112, .077, .040, .043)]
    deg = np.linspace(-6, 252, 30); val = lambda n: np.interp(deg, [k[0] for k in keys], [k[n] for k in keys]); spine = np.stack([at(d, r, y) for d, r, y in zip(deg, val(1), val(2))])
    here = at(274, 0.132, 0.077); face = unit(at(330, 0.165, 0.055) - here); tilt = 0.30; up = A(0, 1, 0) + at(274, 1, 0) * tilt; up = unit(up - face * (up @ face)); side = np.cross(face, up); turn = np.stack([side, up, -face], 1); m = lambda *a: (ball(*a[:-1]), a[-1])
    R = lambda a, b, ra, rb, k: (rod(a, b, ra, rb), k)
    parts = [(sweep(spine, val(3), val(4)), 0.004), R(spine[-1], here + A(0, -0.008, 0), 0.038, 0.029, 0.018), m((0, 0.034, 0), (0.078, 0.036, 0.078), 0.020),
             # The thigh lies over the belly, the hind foot sticks out beneath it; two forelegs under the chin.
             R(at(10, 0.088, 0.088), at(332, 0.086, 0.058), 0.047, 0.037, 0.012), R(at(332, 0.086, 0.058), at(314, 0.106, 0.028), 0.036, 0.018, 0.010), R(at(320, 0.126, 0.017), at(296, 0.121, 0.014), 0.0150, 0.0125, 0.007), m(at(290, 0.121, 0.0135), (0.0145, 0.0125, 0.0165), 0.006),
             R(at(222, 0.100, 0.043), at(258, 0.128, 0.020), 0.028, 0.0155, 0.012), R(at(258, 0.128, 0.020), at(286, 0.152, 0.0145), 0.0150, 0.0125, 0.007), m(at(291, 0.155, 0.0135), (0.0160, 0.0125, 0.0150), 0.006), R(at(232, 0.120, 0.033), at(272, 0.162, 0.015), 0.022, 0.0125, 0.010)]
    body = skin(parts, (-0.20, -0.012, -0.21), (0.21, 0.165, 0.21), 0.0030, 13000, 'body'); line = [at(18, 0.176, 0.046), at(358, 0.194, 0.028), at(338, 0.200, 0.020), at(318, 0.198, 0.0175), at(300, 0.195, 0.017), at(282, 0.193, 0.017), at(266, 0.191, 0.018), at(252, 0.187, 0.019)]
    tail = tube(line, [0.0165, 0.0150, 0.0140, 0.0132, 0.0125, 0.0115, 0.0105, 0.0055], None, segs=16, smooth_path=5); coated, bare = head(False); feet = [at(293, 0.153, 0.014), at(292, 0.121, 0.014), at(274, 0.163, 0.015)]; back = np.concatenate([spine, [here]])
    def frame_of(P): s, _, q = nearest(P, back); d = P - q; out = unit(q * A(1, 0, 1)); high = np.clip((d @ A(0, 0.82, 0) + dot(d, out) * 0.57) / 0.062, -1, 1); return s, high, d @ A(0, 0.57, 0) - dot(d, out) * 0.82, out
    def hair(P, N, part):
        s, high, _, out = frame_of(P); k = np.clip(np.searchsorted(lengths(back), s, 'right') - 1, 0, len(back) - 2); F = -unit(np.diff(back, axis=0))[k] + A(0, -0.35, 0) * smooth(0.7, 0.0, N[:, 1])[:, None]; near = np.minimum.reduce([np.linalg.norm(P - f, axis=1) for f in feet]); L = np.minimum(0.022 + 0.012 * smooth(0.6, 0.0, N[:, 1]), 0.0035 + 0.45 * np.maximum(0, near - 0.017)); t = part == 5
        if t.any(): l = np.asarray(line, np.float32); s, _, _ = nearest(P[t], l); F[t] = unit(np.diff(l, axis=0))[np.clip(np.searchsorted(lengths(l), s, 'right') - 1, 0, len(l) - 2)]; L[t] = 0.026 + 0.022 * smooth(0.0, 0.10, s)
        return F, L
    def colour(P, N, part):
        s, high, x, _ = frame_of(P); wob = 0.004 * clouds(P, 75, 51) + 0.004 * clouds(P, 30, 52); up = high + 18 * wob; c = mix(CREAM * 0.95, FAWN * 1.05, smooth(-0.35, 0.5, up)); c = mix(c, BROWN * 1.5, 0.55 * smooth(0.45, 1.1, up)); c = mix(c, mix(CREAM, WHITE, 0.5), smooth(-0.30, -0.95, up))
        near = np.minimum.reduce([np.linalg.norm(P - f, axis=1) - r for f, r in zip(feet, (0.040, 0.046, 0.040))]); throat = smooth(0.006, -0.006, np.linalg.norm(P - at(262, 0.155, 0.045), axis=1) - 0.038 + wob); c = mix(c, WHITE, np.maximum(smooth(0.005, -0.005, near + wob), throat)); t = part == 5
        if t.any(): c[t] = tail_colour(P[t], line)
        return c
    frame = (here, turn.astype(np.float32)); ob = dress('asleep', [(body, 0), (tail, 5), *coated], colour, hair, frame); return [ob, *[put(b, frame) for b in bare]]


def face():
    coated, bare = head(True); frame = (A(0, 0.06, 0), np.eye(3, dtype=np.float32)); ob = dress('awake', coated, None, lambda P, N, part: (np.zeros_like(P), np.zeros(len(P))), frame); return [ob, *[put(b, frame) for b in bare]]


if __name__ == '__main__':
    args = sys.argv[sys.argv.index('--') + 1:]; s = reset(); import scene
    obs = {'cat-awake': awake, 'cat-asleep': asleep, 'face': face}[args[1]](); coat = obs[0]
    if 'clay' not in args:
        m = coat.data.materials[0].copy(); coat.data.materials[0] = m; m.use_nodes = True; nt = m.node_tree; tex = nt.nodes.new('ShaderNodeTexImage'); tex.image = bpy.data.images.load(path(f"public/assets/house/coat-{'asleep' if 'asleep' in args[1] else 'awake'}.webp")); b = next(n for n in nt.nodes if n.type == 'BSDF_PRINCIPLED'); nt.links.new(tex.outputs[0], b.inputs['Base Color'])
    box((8, 0.02, 8), (0, -0.01, 0), 'oak'); scene.light(); c = bpy.data.objects.new('Cam', bpy.data.cameras.new('Cam')); s.collection.objects.link(c); s.camera = c; s.cycles.samples = 40; s.cycles.use_denoising = True; s.render.resolution_x, s.render.resolution_y = 900, 640; s.view_settings.view_transform = 'AgX'; s.view_settings.exposure = -0.6; s.render.image_settings.file_format = 'JPEG'; s.render.image_settings.quality = 92
    for i, look in enumerate([a for a in args[3:] if ',' in a] or ['1,0.35,0,0.16']):
        x, y, z, aim, *far = map(float, look.split(',')); mid = V(0, aim, 0); c.location = mid + V(x, y, z) * (far[0] if far else 1); c.rotation_euler = (mid - c.location).to_track_quat('-Z', 'Y').to_euler(); c.data.angle = math.radians(38); s.render.filepath = args[2].replace('.jpg', f'{i}.jpg'); bpy.ops.render.render(write_still=True)
