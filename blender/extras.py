"""What moves or comes and goes: the kettle, the rowing boat with its oars, the cat (blender/cat.py), the ducks. No light is baked for them, so they may change without touching the house.
blender -b -P blender/extras.py [-- look <node> <picture.jpg>]   -> public/assets/house/extras.glb"""
import sys; sys.path.insert(0, __file__.replace('\\', '/').rsplit('/', 1)[0])
from lib import *
import time
from furniture import mug
import cat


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


MAKE = {'kettle': kettle, 'cup': lambda: mug((0, 0, 0)), 'boat': boat, 'oar': oar, 'boat-cap': cap, 'cat-asleep': cat.asleep, 'cat-awake': cat.awake, 'drake': lambda: duck(True), 'duck': lambda: duck(False)}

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
    bpy.ops.export_scene.gltf(filepath=file, use_selection=True, export_format='GLB', export_materials='EXPORT', export_image_format='NONE', export_normals=True, export_tangents=False, export_vertex_color='ACTIVE', export_attributes=True, export_active_vertex_color_when_no_material=False, export_animations=False, export_yup=True)
    cat.write_locks(); size = slim(file)
    stamps = path('public/assets/house/manifest.json'); made = json.load(open(stamps)); made['extras'] = int(time.time()); json.dump(made, open(stamps, 'w'))
    print('extras', size, 'bytes', {o.name: sum(len(p.vertices) - 2 for p in o.data.polygons) for o in obs})
