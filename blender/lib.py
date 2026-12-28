"""Modelling helpers. Everything is described in layout coordinates (metres, x east, y up, z south);
item-local shapes have their front toward -z. `V()` turns a layout point into a Blender one."""
import json, math, os, random, sys, time
import bmesh, bpy
import numpy as np
from mathutils import Matrix, Vector, noise

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
path = lambda *p: os.path.join(ROOT, *p)
LAYOUT = json.load(open(path('build/layout.json')))
HOUSE = LAYOUT['house']
MATS = json.load(open(path('layout/materials.json')))
TEX = json.load(open(path('layout/textures.json')))
RAW = json.load(open(path('layout/house.json'), encoding='utf8'))
# Outer and inner faces of the exterior walls; the stair hut's outside.
(OX0, OX1), (OZ0, OZ1) = RAW['outer']['x'], RAW['outer']['z']
X0, X1, Z0, Z1 = OX0 + RAW['exteriorThickness'], OX1 - RAW['exteriorThickness'], OZ0 + RAW['exteriorThickness'], OZ1 - RAW['exteriorThickness']
(HX0, HX1), (HZ0, HZ1) = RAW['hut']['x'], RAW['hut']['z']
wall_line = lambda id: next(w for w in RAW['walls'] if w['id'] == id)['from']
BED_E, STAIR_W, BATH_S, STUDY_N = wall_line('f2-bedroom-e')[0], wall_line('f2-stair-w')[0], wall_line('f2-bath-s')[1], wall_line('f2-study-n')[1]
rng = random.Random(7)
GLOW = 2.2       # the light strips that are always on; src/render/surfaces.ts shows the same strength


def patient(write, tries=60):
    """Writes a file, waiting for its turn: the page, git or the virus scanner may be reading the old one just now."""
    for left in range(tries, -1, -1):
        try: return write()
        except (OSError, RuntimeError) as e:
            if not left: raise
            print('not written yet:', str(e).strip()[:160], flush=True); time.sleep(0.5)


def slim(file):
    """Packs an exported model tighter for the browser, <name>.glb -> <name>.glbz: scripts/slim_glb.py, scripts/pack.py. Returns its size."""
    sys.path.insert(0, path('scripts')); import slim_glb, pack; sys.path.pop(0)
    slim_glb.slim(file)
    return patient(lambda: pack.pack_model(file)[1])


def sky_photo(name):
    """The sky photo a scene is lit with. Only the packed one is kept with the project."""
    file = path('build/sky', f'{name}.hdr')
    if not os.path.exists(file):
        sys.path.insert(0, path('scripts')); import pack; sys.path.pop(0)
        pack.write_hdr(file, pack.open_sky(path('public/assets/sky', f'{name}.hdrz')))
    return file


def V(x, y, z):
    return Vector((x, -z, y))


def reset():
    bpy.ops.wm.read_factory_settings(use_empty=True)
    s = bpy.context.scene
    s.render.engine = 'CYCLES'
    prefs = bpy.context.preferences.addons['cycles'].preferences
    prefs.compute_device_type = 'CUDA'      # this machine's driver cannot compile Blender 5.2's OptiX kernel
    prefs.get_devices()
    for d in prefs.devices: d.use = d.type == 'CUDA'
    s.cycles.device = 'GPU'
    return s


# ---------------------------------------------------------------- materials

def image(file, data=False):
    img = bpy.data.images.load(file, check_existing=True)
    if data: img.colorspace_settings.name = 'Non-Color'
    return img


def tile_size(tex):
    s = TEX[tex]['size']
    return (s, s) if not isinstance(s, list) else tuple(s)


def material(name):
    """The same surface the web page builds from layout/materials.json."""
    if name in bpy.data.materials: return bpy.data.materials[name]
    d = MATS[name.split('@')[0]]        # what follows the @ says which lamps a glowing part belongs to
    m = bpy.data.materials.new(name)
    m.use_nodes = True
    n, l = m.node_tree.nodes, m.node_tree.links
    b = n['Principled BSDF']
    c = d.get('color', [1, 1, 1])
    b.inputs['Roughness'].default_value = d.get('rough', 1)
    b.inputs['Metallic'].default_value = d.get('metal', 0)
    b.inputs['Base Color'].default_value = (*c, 1)
    if d.get('glow'): b.inputs['Emission Color'].default_value = (*d['glow'], 1); b.inputs['Emission Strength'].default_value = GLOW
    if d.get('sheen'): b.inputs['Sheen Weight'].default_value = d['sheen']
    if d.get('glass'):
        out = n['Material Output']
        t, g, mix, f = n.new('ShaderNodeBsdfTransparent'), n.new('ShaderNodeBsdfGlossy'), n.new('ShaderNodeMixShader'), n.new('ShaderNodeFresnel')
        g.inputs['Roughness'].default_value = 0.0
        f.inputs['IOR'].default_value = 1.45
        geo, front = n.new('ShaderNodeNewGeometry'), n.new('ShaderNodeMath')      # back faces: no total internal reflection
        front.operation = 'MULTIPLY_ADD'; front.inputs[1].default_value = -1; front.inputs[2].default_value = 1
        only = n.new('ShaderNodeMath'); only.operation = 'MULTIPLY'
        l.new(geo.outputs['Backfacing'], front.inputs[0]); l.new(front.outputs[0], only.inputs[0]); l.new(f.outputs[0], only.inputs[1])
        l.new(only.outputs[0], mix.inputs[0]); l.new(t.outputs[0], mix.inputs[1]); l.new(g.outputs[0], mix.inputs[2]); l.new(mix.outputs[0], out.inputs[0])
        return m
    if d.get('vertexColor'):
        v = n.new('ShaderNodeVertexColor'); v.layer_name = 'Color'
        l.new(v.outputs[0], b.inputs['Base Color'])
    if 'tex' in d:
        uv, mp = n.new('ShaderNodeUVMap'), n.new('ShaderNodeMapping')
        uv.uv_map = 'UVMap'
        su, sv = tile_size(d['tex'])
        mp.inputs['Scale'].default_value = (1 / su, 1 / sv, 1)
        l.new(uv.outputs[0], mp.inputs[0])

        def tex(kind, data):
            t = n.new('ShaderNodeTexImage')
            t.image = image(path(f"public/assets/textures/{d['tex']}_{kind}.webp"), data)
            l.new(mp.outputs[0], t.inputs[0])
            return t
        mul = n.new('ShaderNodeMix'); mul.data_type = 'RGBA'; mul.blend_type = 'MULTIPLY'
        mul.inputs[0].default_value = 1
        l.new(tex('color', False).outputs[0], mul.inputs[6]); mul.inputs[7].default_value = (*c, 1)
        l.new(mul.outputs[2], b.inputs['Base Color'])
        sep = n.new('ShaderNodeSeparateColor'); l.new(tex('arm', True).outputs[0], sep.inputs[0])
        r = n.new('ShaderNodeMath'); r.operation = 'MULTIPLY'; r.inputs[1].default_value = d.get('rough', 1)
        l.new(sep.outputs[1], r.inputs[0]); l.new(r.outputs[0], b.inputs['Roughness'])
        nm = n.new('ShaderNodeNormalMap'); nm.uv_map = 'UVMap'; nm.inputs[0].default_value = d.get('normal', 1)
        l.new(tex('normal', True).outputs[0], nm.inputs[1]); l.new(nm.outputs[0], b.inputs['Normal'])
    # `through`: only the baked light knows that it passes; the page takes such a thing as solid.
    if d.get('translucent') or d.get('through'):
        out = n['Material Output']
        t, mix = n.new('ShaderNodeBsdfTranslucent' if d.get('translucent') else 'ShaderNodeBsdfTransparent'), n.new('ShaderNodeMixShader')
        t.inputs[0].default_value = (*c, 1)
        if d.get('vertexColor'): l.new(v.outputs[0], t.inputs[0])
        mix.inputs[0].default_value = d.get('translucent') or d['through']
        l.new(b.outputs[0], mix.inputs[1]); l.new(t.outputs[0], mix.inputs[2]); l.new(mix.outputs[0], out.inputs[0])
    return m


# ---------------------------------------------------------------- meshes

def project(co, no, grain=None, shift=(0, 0)):
    """Box projection in metres. co/no in layout axes; the texture's V runs along `grain` where it can."""
    a = max(range(3), key=lambda i: abs(no[i]))
    rest = [i for i in range(3) if i != a]
    v = grain if grain in rest else (1 if 1 in rest else 2)
    u = next(i for i in rest if i != v)
    return (co[u] + shift[0], co[v] + shift[1])


def finish(bm, name, mat, uv=None, grain=None, smooth=True):
    """bmesh in layout-local coordinates -> object. Without a ready UV layer, box-projects one."""
    if uv is None:
        layer = bm.loops.layers.uv.new('UVMap')
        shift = (rng.random() * 5, rng.random() * 5)
        bm.normal_update()
        for f in bm.faces:
            for lp in f.loops: lp[layer].uv = project(lp.vert.co, f.normal, grain, shift)
    for vert in bm.verts: vert.co = V(*vert.co)
    for f in bm.faces: f.smooth = smooth
    me = bpy.data.meshes.new(name)
    bm.to_mesh(me); bm.free()
    ob = bpy.data.objects.new(name, me)
    bpy.context.scene.collection.objects.link(ob)
    if mat: me.materials.append(material(mat))
    return ob


AX = {'x': 0, 'y': 1, 'z': 2, None: None}


def outward(bm):
    """Turns a closed skin's faces outward. A dented one can be taken for inside out, so its volume has the last word."""
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces[:])
    if bm.calc_volume(signed=True) < 0: bmesh.ops.reverse_faces(bm, faces=bm.faces[:])


def box(size, at, mat, bevel=0.003, grain=None, rot=(0, 0, 0), seg=2, taper=None):
    """Bevelled box centred at `at`; `rot` = degrees about layout x, y, z; the grain defaults to the longest side."""
    bm = bmesh.new()
    bmesh.ops.create_cube(bm, size=1)
    for v in bm.verts:
        k = 1 if taper is None or v.co.y > 0 else taper
        v.co = Vector((v.co.x * size[0] * k, v.co.y * size[1], v.co.z * size[2] * k))
    b = min(bevel, min(size) * 0.3)
    if b > 0: bmesh.ops.bevel(bm, geom=bm.edges[:], offset=b, segments=seg, profile=0.5, affect='EDGES')
    g = AX[grain] if grain else max(range(3), key=lambda i: size[i])
    layer = bm.loops.layers.uv.new('UVMap')
    shift = (rng.random() * 5, rng.random() * 5)
    bm.normal_update()
    for f in bm.faces:
        # Tiles keep one grid across neighbouring pieces.
        for lp in f.loops: lp[layer].uv = project(lp.vert.co + Vector(at), f.normal, 1) if mat in ('zellige', 'celadon', 'stone-tile') else project(lp.vert.co, f.normal, g, shift)
    m = Matrix.Translation(at) @ Matrix.Rotation(math.radians(rot[1]), 4, 'Y') @ Matrix.Rotation(math.radians(rot[0]), 4, 'X') @ Matrix.Rotation(math.radians(rot[2]), 4, 'Z')
    bm.transform(m)
    return finish(bm, 'box', mat, uv=True)


def slab(size, at, mat, radius=0.05, bevel=0.004, grain='x', corner=8, rot=0):
    """A top with rounded corners in plan (table tops, trays, cushions of wood)."""
    w, h, d = size
    r = min(radius, w / 2 - 1e-4, d / 2 - 1e-4)
    ring = []
    for cx, cz, a0 in ((1, 1, 0), (-1, 1, 90), (-1, -1, 180), (1, -1, 270)):
        for i in range(corner + 1):
            a = math.radians(a0 + 90 * i / corner)
            ring.append((cx * (w / 2 - r) + r * math.cos(a), cz * (d / 2 - r) + r * math.sin(a)))
    bm = bmesh.new()
    layers = []
    for y, inset in ((-h / 2, bevel), (-h / 2 + bevel, 0), (h / 2 - bevel, 0), (h / 2, bevel)):
        k = [(x * (1 - inset * 2 / w), z * (1 - inset * 2 / d)) for x, z in ring]
        layers.append([bm.verts.new((x, y, z)) for x, z in k])
    n = len(ring)
    for a, b in zip(layers, layers[1:]):
        for i in range(n): bm.faces.new((a[i], b[i], b[(i + 1) % n], a[(i + 1) % n]))
    bm.faces.new(layers[0]); bm.faces.new(layers[-1][::-1])
    outward(bm)
    layer = bm.loops.layers.uv.new('UVMap')
    s = (rng.random() * 5, rng.random() * 5)
    bm.normal_update()
    for f in bm.faces:
        for lp in f.loops: lp[layer].uv = project(lp.vert.co, f.normal, AX[grain], s)
    bm.transform(Matrix.Translation(at) @ Matrix.Rotation(math.radians(rot), 4, 'Y'))
    return finish(bm, 'slab', mat, uv=True)


def tube(points, radii, mat, segs=12, caps=True, smooth_path=0):
    """A round bar along points; radii: one number or one per point. UV: u round it, v along it, in metres."""
    pts = [Vector(p) for p in points]
    # Fewer radii than points: spread along them.
    if not isinstance(radii, (int, float)) and len(radii) < len(pts): radii = list(np.interp(np.linspace(0, 1, len(pts)), np.linspace(0, 1, len(radii)), radii))
    if smooth_path:
        out = []
        for i in range(len(pts) - 1):
            p0, p1, p2, p3 = pts[max(0, i - 1)], pts[i], pts[i + 1], pts[min(len(pts) - 1, i + 2)]
            for k in range(smooth_path):
                t = k / smooth_path
                out.append(0.5 * ((2 * p1) + (p2 - p0) * t + (2 * p0 - 5 * p1 + 4 * p2 - p3) * t * t + (3 * p1 - p0 - 3 * p2 + p3) * t ** 3))
        n0 = len(pts)
        pts = out + [pts[-1]]
        if not isinstance(radii, (int, float)): radii = list(np.interp(np.linspace(0, n0 - 1, len(pts)), range(n0), radii))
    if isinstance(radii, (int, float)): radii = [radii] * len(pts)
    bm = bmesh.new()
    layer = bm.loops.layers.uv.new('UVMap')
    rings, length = [], [0]
    t = (pts[1] - pts[0]).normalized()
    side = t.cross(Vector((0, 0, 1)) if abs(t.z) < 0.9 else Vector((1, 0, 0))).normalized()
    for i, p in enumerate(pts):
        d = (pts[min(i + 1, len(pts) - 1)] - pts[max(i - 1, 0)]).normalized()
        side = (side - d * side.dot(d)).normalized()
        up = d.cross(side)
        rings.append([bm.verts.new(p + (side * math.cos(2 * math.pi * k / segs) + up * math.sin(2 * math.pi * k / segs)) * radii[i]) for k in range(segs)])
        if i: length.append(length[-1] + (p - pts[i - 1]).length)
    girth = 2 * math.pi * max(radii)
    off = rng.random() * 3
    for i in range(len(pts) - 1):
        for k in range(segs):
            f = bm.faces.new((rings[i][k], rings[i][(k + 1) % segs], rings[i + 1][(k + 1) % segs], rings[i + 1][k]))
            for lp, (u, v) in zip(f.loops, ((k, i), (k + 1, i), (k + 1, i + 1), (k, i + 1))):
                lp[layer].uv = (girth * u / segs, length[v] + off)
    if caps:
        for ring in (rings[0][::-1], rings[-1]):
            f = bm.faces.new(ring)
            for k, lp in enumerate(f.loops): lp[layer].uv = (math.cos(6.283 * k / segs) * radii[0], math.sin(6.283 * k / segs) * radii[0])
    outward(bm)
    return finish(bm, 'tube', mat, uv=True)


def lathe(profile, at, mat, segs=32, scale=(1, 1, 1), rot=(0, 0, 0)):
    """Turned shape: profile = [(radius, y), ...] from the inside bottom or outside bottom upward."""
    bm = bmesh.new()
    layer = bm.loops.layers.uv.new('UVMap')
    rings, length = [], [0]
    for i, (r, y) in enumerate(profile):
        rings.append([bm.verts.new((r * math.cos(6.28318 * k / segs), y, r * math.sin(6.28318 * k / segs))) for k in range(segs)] if r > 1e-5 else [bm.verts.new((0, y, 0))])
        if i: length.append(length[-1] + math.hypot(r - profile[i - 1][0], y - profile[i - 1][1]))
    girth = 6.28318 * max(r for r, _ in profile)
    for i in range(len(rings) - 1):
        a, b = rings[i], rings[i + 1]
        for k in range(segs):
            j = (k + 1) % segs
            q = [(a[k % len(a)], k, i), (a[j % len(a)], k + 1, i), (b[j % len(b)], k + 1, i + 1), (b[k % len(b)], k, i + 1)]
            seen, vs = set(), []
            for v, uu, vv in q:
                if v not in seen: seen.add(v); vs.append((v, uu, vv))
            if len(vs) < 3: continue
            f = bm.faces.new([v for v, _, _ in vs])
            for lp, (_, uu, vv) in zip(f.loops, vs): lp[layer].uv = (girth * uu / segs, length[vv])
    outward(bm)
    m = Matrix.Translation(at) @ Matrix.Rotation(math.radians(rot[1]), 4, 'Y') @ Matrix.Rotation(math.radians(rot[0]), 4, 'X') @ Matrix.Rotation(math.radians(rot[2]), 4, 'Z') @ Matrix.Diagonal((*scale, 1))
    bm.transform(m)
    return finish(bm, 'lathe', mat, uv=True)


def pot(r, h, at, mat, wall=0.004, lip=0.6, foot=0.8, **kw):
    """Cup, bowl or vase body with real wall thickness."""
    return lathe([(0, 0), (r * foot, 0), (r * foot + 0.002, 0.003), (r, h * lip), (r, h - 0.002), (r - wall / 2, h), (r - wall, h - 0.002),
                  (r - wall, h * lip), (r * foot - wall, wall + 0.002), (0, wall)], at, mat, **kw)


def loft(rings, at, mat, segs=48, power=2.6):
    """Skin over rounded-oblong rings [(half width, half depth, y), ...]: tubs, basins, seats."""
    bm = bmesh.new(); layer = bm.loops.layers.uv.new('UVMap')
    e = 2 / power
    unit = [(math.copysign(abs(math.cos(a)) ** e, math.cos(a)), math.copysign(abs(math.sin(a)) ** e, math.sin(a))) for a in (6.283185 * k / segs for k in range(segs))]
    rows = [[bm.verts.new((x * rx, y, z * rz)) for x, z in unit] if rx > 1e-5 else [bm.verts.new((0, y, 0))] for rx, rz, y in rings]
    for a, b in zip(rows, rows[1:]):
        for k in range(segs):
            q = list(dict.fromkeys((a[k % len(a)], a[(k + 1) % segs % len(a)], b[(k + 1) % segs % len(b)], b[k % len(b)])))
            if len(q) > 2:
                f = bm.faces.new(q); f.normal_update()
                for lp in f.loops: lp[layer].uv = project(lp.vert.co, f.normal)
    outward(bm)
    bm.transform(Matrix.Translation(at))
    return finish(bm, 'loft', mat, uv=True)


def grid_box(w, h, d, step):
    """Closed box of near-square quads, UVs per face in metres (start shape for cushions)."""
    bm = bmesh.new()
    layer = bm.loops.layers.uv.new('UVMap'); cut = bm.loops.layers.uv.new('Flat')
    dims = (w, h, d)
    n = [max(2, round(s / step)) for s in dims]
    verts = {}

    def vert(i, j, k):
        key = (i, j, k)
        if key not in verts: verts[key] = bm.verts.new(((i / n[0] - 0.5) * w, (j / n[1] - 0.5) * h, (k / n[2] - 0.5) * d))
        return verts[key]
    for a in range(3):
        u, v = [i for i in range(3) if i != a]
        for end in (0, n[a]):
            ox, oy = sheet()
            for i in range(n[u]):
                for j in range(n[v]):
                    q = []
                    for di, dj in ((0, 0), (1, 0), (1, 1), (0, 1)):
                        key = [0, 0, 0]; key[a] = end; key[u] = i + di; key[v] = j + dj
                        q.append(vert(*key))
                    f = bm.faces.new(q)
                    for lp in f.loops: lp[layer].uv = project(lp.vert.co, [1 if x == a else 0 for x in range(3)], 2 if a != 2 else 1); lp[cut].uv = (ox + lp.vert.co[u] + dims[u] / 2, oy + lp.vert.co[v] + dims[v] / 2)
    outward(bm)
    return bm, dims


def apply_modifiers(ob):
    dg = bpy.context.evaluated_depsgraph_get()
    me = bpy.data.meshes.new_from_object(ob.evaluated_get(dg), preserve_all_data_layers=True, depsgraph=dg)
    old = ob.data
    ob.modifiers.clear()
    ob.data = me
    bpy.data.meshes.remove(old)
    return ob


def simulate(cloths, frames):
    s = bpy.context.scene
    s.frame_start, s.frame_end = 1, frames
    for c in cloths: c.point_cache.frame_start, c.point_cache.frame_end = 1, frames
    for f in range(1, frames + 1): s.frame_set(f)


def cushion(w, h, d, at, mat, puff=2.2, slack=0.05, step=0.03, rot=(0, 0, 0), crown=0.35, seed=0, frames=22):
    """A stuffed cushion: a slightly loose cover blown up in a cloth simulation, so it wrinkles at the seams."""
    bm, _ = grid_box(w, h, d, step)
    for v in bm.verts:
        n = noise.noise(Vector((v.co.x * 9 + seed * 3.1, v.co.y * 9, v.co.z * 9)))
        v.co += Vector((0, n * 0.004, n * 0.003))
    ob = finish(bm, 'cushion', mat, uv=True)
    md = ob.modifiers.new('Cloth', 'CLOTH')
    c = md.settings
    c.quality = 6
    c.mass = 0.25
    c.tension_stiffness = c.compression_stiffness = 18
    c.shear_stiffness = 8
    c.bending_stiffness = 0.4
    c.use_pressure = True
    c.uniform_pressure_force = puff
    c.shrink_min = -slack
    c.effector_weights.gravity = 0
    md.collision_settings.use_collision = False
    simulate([md], frames)
    apply_modifiers(ob)
    bpy.context.scene.frame_set(1)
    co = np.empty(len(ob.data.vertices) * 3); ob.data.vertices.foreach_get('co', co); co = co.reshape(-1, 3)
    # Bring it back to the asked size (Blender axes: x, depth, height); `crown` keeps some of the bulge.
    want = np.array([w, d, h]); got = co.max(0) - co.min(0)
    k = want * (1 + crown * np.array([0.0, 0.0, 0.35])) / got
    co = (co - (co.max(0) + co.min(0)) / 2) * k
    ob.data.vertices.foreach_set('co', co.ravel())
    m = Matrix.Translation(V(*at)) @ Matrix.Rotation(math.radians(rot[1]), 4, 'Z') @ Matrix.Rotation(math.radians(rot[0]), 4, 'X') @ Matrix.Rotation(math.radians(-rot[2]), 4, 'Y')
    ob.data.transform(m)
    for p in ob.data.polygons: p.use_smooth = True
    return ob


_sheets = [0]


def sheet():
    """Where a cloth's pattern piece lies in the 'Flat' layer: each in a place of its own, never at 0, which stands for "none". blender/bake.py cuts the light's picture along these pieces."""
    _sheets[0] += 1
    return ((_sheets[0] % 40) * 4 + 4, (_sheets[0] // 40) * 4 + 4)


def _along(points):
    out = [0.0]
    for a, b in zip(points, points[1:]): out.append(out[-1] + (Vector(b) - Vector(a)).length)
    return out


def _steps(half, r, step):
    """Places along one side of a box: close together where it is rounded, wider between."""
    a = [half - r * (1 - math.cos(math.pi / 2 * k / 5)) if k else half for k in range(6)][::-1]
    n = max(2, round((2 * half - 2 * r) / step))
    mid = [-(half - r) + (2 * half - 2 * r) * i / n for i in range(1, n)]
    return [-v for v in a[::-1]] + mid + a


def soft_box(w, h, d, at, mat, r=0.035, puff=(0, 0.012, 0), step=0.036, rot=(0, 0, 0), wrinkle=0.0035, sag=0.0, seed=0, piping=True, weave=1.0):
    """An upholstered block: evenly rounded, a little domed, faint creases running in from its seams, and a welt along the edges of its top and bottom."""
    half = np.array([w, h, d]) / 2; r = min(r, min(half) * 0.8)
    axes = [_steps(half[a], r, step) for a in range(3)]

    def shape(p):
        p = Vector(p); core = Vector([max(-half[i] + r, min(half[i] - r, p[i])) for i in range(3)])
        out = p - core; n = out.normalized() if out.length > 1e-9 else Vector((0, 1, 0))
        q = [p[i] / half[i] for i in range(3)]; e = core + n * r
        for a in range(3):
            b, c = [i for i in range(3) if i != a]
            k = abs(q[a]) ** 6 * (1 - q[b] ** 2) ** 0.7 * (1 - q[c] ** 2) ** 0.7 if abs(q[b]) < 1 and abs(q[c]) < 1 else 0
            e[a] += math.copysign(puff[a], q[a]) * k
            if a == 1 and q[1] > 0 and sag: e[1] -= sag * k * (0.8 + 0.5 * noise.noise(Vector((q[0] * 1.7, seed, q[2] * 1.7))))
        # Metres to the nearest edge of the face this lies on.
        gaps = sorted(half[i] - abs(p[i]) for i in range(3)); near = gaps[1]
        along = p.x * 21 + p.z * 23 + p.y * 19
        crease = noise.noise(Vector((along, near * 6, seed * 3.7))) * math.exp(-near / 0.07) * min(1, near / 0.012)
        e += n * (wrinkle * (1.7 * crease + 0.9 * noise.noise(Vector((p.x * 6, p.y * 6 + seed, p.z * 6)))))
        return e
    bm = bmesh.new(); layer = bm.loops.layers.uv.new('UVMap'); cut = bm.loops.layers.uv.new('Flat'); verts = {}
    shift = (rng.random() * 5, rng.random() * 5)
    for a in range(3):
        u, v = [i for i in range(3) if i != a]
        for end in (0, len(axes[a]) - 1):
            ox, oy = sheet(); mid = [0, 0, 0]; mid[a] = axes[a][end]
            fu = _along([shape([x if k == u else mid[k] for k in range(3)]) for x in axes[u]]); fv = _along([shape([x if k == v else mid[k] for k in range(3)]) for x in axes[v]])
            for i in range(len(axes[u]) - 1):
                for j in range(len(axes[v]) - 1):
                    q = []
                    for di, dj in ((0, 0), (1, 0), (1, 1), (0, 1)):
                        key = [0, 0, 0]; key[a] = end; key[u] = i + di; key[v] = j + dj; key = tuple(key)
                        if key not in verts: verts[key] = bm.verts.new(shape([axes[k][key[k]] for k in range(3)]))
                        q.append((verts[key], (axes[u][i + di], axes[v][j + dj]), (ox + fu[i + di], oy + fv[j + dj])))
                    f = bm.faces.new([x[0] for x in q])
                    for lp, (_, (s_, t_), here) in zip(f.loops, q): lp[layer].uv = (s_ * weave + shift[0], t_ * weave + shift[1]); lp[cut].uv = here
    outward(bm)
    m = Matrix.Translation(at) @ Matrix.Rotation(math.radians(rot[1]), 4, 'Y') @ Matrix.Rotation(math.radians(rot[0]), 4, 'X') @ Matrix.Rotation(math.radians(rot[2]), 4, 'Z')
    bm.transform(m)
    out = [finish(bm, 'soft', mat, uv=True)]
    if piping:
        for y in (-half[1], half[1]):
            xs, zs = axes[0], axes[2]
            ring = [(x, y, -half[2]) for x in xs] + [(half[0], y, z) for z in zs[1:]] + [(x, y, half[2]) for x in xs[::-1][1:]] + [(-half[0], y, z) for z in zs[::-1][1:]]
            out.append(tube([m @ shape(q) for q in ring], 0.0042, mat, segs=6, caps=False))
    return out


def pillow(s, t, at, mat, rot=(0, 0, 0), chop=0.0, seed=0, n=24, tall=None):
    """A scatter cushion: thin at the seam, full in the middle, its sides drawn in between pointed corners; `chop` dents the top."""
    hs, ht = s / 2, (tall or s) / 2
    grid = [math.sin(math.pi / 2 * (i / n * 2 - 1)) * 0.55 + (i / n * 2 - 1) * 0.45 for i in range(n + 1)]

    def spot(u, v, side):
        x = hs * u * (1 - 0.075 * (1 - v * v) * u * u); y = ht * v * (1 - 0.075 * (1 - u * u) * v * v)
        full = max(0.0, (1 - u ** 4) * (1 - v ** 4)) ** 0.62
        dent = chop * math.exp(-(u / 0.22) ** 2) * max(0, v) ** 1.5
        y -= dent * 0.16 * ht * 2
        edge = 1 - max(abs(u), abs(v))
        crease = noise.noise(Vector((u * 7 + side * 3, v * 7, seed * 1.9))) * 0.10 + noise.noise(Vector(((u if abs(v) > abs(u) else v) * 13, edge * 2.5, seed + side))) * 0.17 * math.exp(-edge * 4)
        return (x, y, side * t / 2 * full * (1 - 0.55 * dent) * (1 + crease) + 0.004 * noise.noise(Vector((u * 2, v * 2, seed))))
    bm = bmesh.new(); layer = bm.loops.layers.uv.new('UVMap'); cut = bm.loops.layers.uv.new('Flat'); rim = {}
    for side in (-1, 1):
        ox, oy = sheet()
        fu, fv = _along([spot(u, 0, side) for u in grid]), _along([spot(0, v, side) for v in grid])
        rows = []
        for j, v in enumerate(grid):
            row = []
            for i, u in enumerate(grid):
                if i in (0, n) or j in (0, n):
                    if (i, j) not in rim: rim[i, j] = bm.verts.new(spot(u, v, 1))
                    row.append(rim[i, j])
                else: row.append(bm.verts.new(spot(u, v, side)))
            rows.append(row)
        for j in range(n):
            for i in range(n):
                f = bm.faces.new((rows[j][i], rows[j][i + 1], rows[j + 1][i + 1], rows[j + 1][i]))
                for lp, (a, b) in zip(f.loops, ((i, j), (i + 1, j), (i + 1, j + 1), (i, j + 1))): lp[layer].uv = (grid[a] * hs + side, grid[b] * ht); lp[cut].uv = (ox + fu[a], oy + fv[b])
    outward(bm)
    m = Matrix.Translation(at) @ Matrix.Rotation(math.radians(rot[1]), 4, 'Y') @ Matrix.Rotation(math.radians(rot[0]), 4, 'X') @ Matrix.Rotation(math.radians(rot[2]), 4, 'Z')
    bm.transform(m)
    ring = [(u, -1) for u in grid] + [(1, v) for v in grid[1:]] + [(u, 1) for u in grid[::-1][1:]] + [(-1, v) for v in grid[::-1][1:]]
    return [finish(bm, 'pillow', mat, uv=True), tube([m @ Vector(spot(u, v, 1)) for u, v in ring], 0.0032, mat, segs=6, caps=False)]


def two_skins(middle, long, wide, mat, thick, bands=(), hems=False):
    """Cloth with a front, a back and closed sides round the points `middle`[along][across]; `long` = metres along at each row. `bands`: (from, to, material) woven in along the way."""
    last, n = len(middle) - 1, len(middle[0]) - 1; out = []; fu = _along(middle[len(middle) // 2])
    def up(i, j): return ((middle[min(i + 1, last)][j] - middle[max(i - 1, 0)][j]).cross(middle[i][min(j + 1, n)] - middle[i][max(j - 1, 0)])).normalized()
    of = [next((k for k, (a, b, _) in enumerate(bands) if a <= (long[i] + long[i + 1]) / 2 < b), -1) for i in range(last)]
    for piece in sorted(set(of)):
        bm = bmesh.new(); layer = bm.loops.layers.uv.new('UVMap'); cut = bm.loops.layers.uv.new('Flat')
        for side in (-1, 1):
            ox, oy = sheet(); rows = [[bm.verts.new(middle[i][j] + up(i, j) * side * thick / 2) for j in range(n + 1)] for i in range(last + 1)]
            for i in range(last):
                if of[i] != piece: continue
                for j in range(n):
                    corners = ((i, j), (i, j + 1), (i + 1, j + 1), (i + 1, j))[::-side]; f = bm.faces.new([rows[a][b] for a, b in corners])
                    for lp, (a, b) in zip(f.loops, corners): lp[layer].uv = (b / n * wide, long[a]); lp[cut].uv = (ox + fu[b], oy + long[a])
        for v in [v for v in bm.verts if not v.link_faces]: bm.verts.remove(v)
        out.append(finish(bm, 'cloth', bands[piece][2] if piece >= 0 else mat, uv=True))
    # The selvedge closes the two layers along the sides, a hem at the ends.
    for j in (0, n): out.append(tube([row[j] for row in middle], thick * 0.62, mat, segs=6))
    if hems:
        for i in (0, last): out.append(tube(middle[i], thick * 0.62, mat, segs=6))
    return out


def smooth_way(points, k=8, marks=()):
    """A soft curve through (x, y) points, and the metres along it; `marks` = metres where a row must lie, from the end when negative."""
    pts = [Vector((x, y, 0)) for x, y in points]; fine = []
    for i in range(len(pts) - 1):
        p0, p1, p2, p3 = pts[max(0, i - 1)], pts[i], pts[i + 1], pts[min(len(pts) - 1, i + 2)]
        for q in range(k):
            t = q / k; fine.append(0.5 * ((2 * p1) + (p2 - p0) * t + (2 * p0 - 5 * p1 + 4 * p2 - p3) * t * t + (3 * p1 - p0 - 3 * p2 + p3) * t ** 3))
    fine.append(pts[-1]); long = _along(fine)
    for m in marks:
        m = m if m >= 0 else long[-1] + m; i = next(i for i, l in enumerate(long) if l > m)
        if min(m - long[i - 1], long[i] - m) > 1e-4: fine.insert(i, fine[i - 1].lerp(fine[i], (m - long[i - 1]) / (long[i] - long[i - 1]))); long = _along(fine)
    return fine, long


def towel_over(points, wide, mat, thick=0.008, bands=(), bend=lambda x: 0.0, ripple=0.004, seed=0, step=0.014, lift=0.0):
    """A folded towel hung over something, lying smooth: `points` is its way over, [(out, y), ...] from one hem to the other; `bend`(x) = how much further out what it hangs over lies there.
    Item-local: it runs along x and hangs down on the -z side."""
    fine, long = smooth_way(points, marks=[m for a, b, _ in bands for m in (a, b)]); top = max(p.y for p in fine); n = max(6, round(wide / step))
    def spot(i, x):
        d = (fine[min(i + 1, len(fine) - 1)] - fine[max(i - 1, 0)]).normalized(); q = fine[i]; hang = min(1, (top - q.y) / 0.2)
        nx, ny = (-d.y, d.x); s = 1 if (nx * (q.x - fine[len(fine) // 2].x) + ny * 0.2) >= 0 else -1
        # Falls in a few long, shallow waves that open towards the hem.
        wave = ripple * hang * (math.sin(x * 34 + seed) + 0.6 * math.sin(x * 57 + seed * 2.3 + long[i] * 2)); out = q.x + s * nx * lift + wave; y = q.y + s * ny * lift
        return Vector((x * (1 - 0.035 * hang) + 0.006 * hang * math.sin(seed + long[i] * 4), y, -(bend(x) + out)))
    return two_skins([[spot(i, (j / n - 0.5) * wide) for j in range(n + 1)] for i in range(len(fine))], long, wide, mat, thick, bands, hems=True)


def throw_over(path_, wide, at, mat, thick=0.007, seed=0, turn=0, fringe=0.05):
    """A woollen throw lying over an edge: `path_` is its way across, [(x, y), ...]; it runs `wide` metres along z in soft folds that deepen where it hangs."""
    pts = [Vector((x, y, 0)) for x, y in path_]; fine = []
    for i in range(len(pts) - 1):
        p0, p1, p2, p3 = pts[max(0, i - 1)], pts[i], pts[i + 1], pts[min(len(pts) - 1, i + 2)]
        for k in range(8):
            t = k / 8; fine.append(0.5 * ((2 * p1) + (p2 - p0) * t + (2 * p0 - 5 * p1 + 4 * p2 - p3) * t * t + (3 * p1 - p0 - 3 * p2 + p3) * t ** 3))
    fine.append(pts[-1]); top = max(p.y for p in fine); long = [0.0]
    for a, b in zip(fine, fine[1:]): long.append(long[-1] + (b - a).length)
    nz = 64
    def spot(i, z):
        p = fine[i]; d = (fine[min(i + 1, len(fine) - 1)] - fine[max(i - 1, 0)]).normalized(); n = Vector((-d.y, d.x, 0))
        if n.y < 0 and abs(d.x) > 0.3: n = -n
        hang = min(1, (top - p.y) / 0.16); u = z / wide
        fold = (0.5 + 0.5 * math.sin(u * 31 + 1.4 * math.sin(u * 9 + seed) + long[i] * 1.5)) * (0.004 + 0.022 * hang) + 0.004 * noise.noise(Vector((z * 9, long[i] * 9, seed)))
        skew = 0.035 * math.sin(long[i] * 5 + seed)
        return p + n * (0.004 + fold) + Vector((0, 0, z * (1 - 0.10 * hang) + skew))
    middle = [[spot(i, (j / nz - 0.5) * wide) for j in range(nz + 1)] for i in range(len(fine))]
    m = Matrix.Translation(at) @ Matrix.Rotation(math.radians(turn), 4, 'Y')
    out = two_skins([[m @ q for q in row] for row in middle], long, wide, mat, thick)
    if fringe:
        for i, down in ((0, -1), (len(fine) - 1, 1)):
            for j in range(1, nz, 2):
                a = spot(i, (j / nz - 0.5) * wide); q = rng.uniform(-0.006, 0.006)
                out.append(tube([m @ a, m @ (a + Vector((q * 0.4, -fringe * 0.5, q))), m @ (a + Vector((q, -fringe * rng.uniform(0.85, 1.1), q * 2)))], [0.0028, 0.0024, 0.0012], mat, segs=5))
    return out


def drape(w, d, at, mat, colliders, rot=0, frames=70, step=0.022, thickness=0.006, tilt=(0, 0)):
    """A cloth dropped from `at` onto the collider objects."""
    nx, nz = round(w / step), round(d / step)
    bm = bmesh.new()
    layer = bm.loops.layers.uv.new('UVMap')
    grid = [[bm.verts.new(((i / nx - 0.5) * w, 0.004 * math.sin(i * 1.7) * math.cos(j * 1.3), (j / nz - 0.5) * d)) for i in range(nx + 1)] for j in range(nz + 1)]
    for j in range(nz):
        for i in range(nx):
            f = bm.faces.new((grid[j][i], grid[j + 1][i], grid[j + 1][i + 1], grid[j][i + 1]))
            for lp, (a, b) in zip(f.loops, ((i, j), (i, j + 1), (i + 1, j + 1), (i + 1, j))): lp[layer].uv = (a / nx * w, b / nz * d)
    bm.transform(Matrix.Translation(at) @ Matrix.Rotation(math.radians(rot), 4, 'Y') @ Matrix.Rotation(math.radians(tilt[0]), 4, 'X') @ Matrix.Rotation(math.radians(tilt[1]), 4, 'Z'))
    ob = finish(bm, 'drape', mat, uv=True)
    for c in colliders:
        c.modifiers.new('Collision', 'COLLISION')
        c.collision.thickness_outer = 0.008
        c.collision.cloth_friction = 25
    md = ob.modifiers.new('Cloth', 'CLOTH')
    c = md.settings
    c.quality, c.mass = 8, 0.35
    c.tension_stiffness = c.compression_stiffness = 12
    c.bending_stiffness = 0.6
    c.air_damping = 2
    md.collision_settings.collision_quality = 4
    md.collision_settings.distance_min = 0.006
    md.collision_settings.use_self_collision = True
    md.collision_settings.self_distance_min = 0.006
    simulate([md], frames)
    apply_modifiers(ob)
    bpy.context.scene.frame_set(1)
    for c2 in colliders:
        for m in [m for m in c2.modifiers if m.type == 'COLLISION']: c2.modifiers.remove(m)
    so = ob.modifiers.new('Solidify', 'SOLIDIFY'); so.thickness = thickness; so.offset = 1
    apply_modifiers(ob)
    for p in ob.data.polygons: p.use_smooth = True
    return ob


def bedding(half, z0, z1, top, drop, mat, foot=True, r=0.06, lift=0.0, thick=0.02, soft=1.0, seed=0, step=0.03, skew=0.0, fringe=0.0):
    """Bedclothes lying on a bed `half` wide to either side of x = 0, from `z1` at the head to `z0`, and hanging `drop` metres over the sides, and over the foot too with `foot`; there its corners fall in a cone, as cloth does.
    Layers with the same `seed` follow each other's folds, `lift` metres apart. `soft`: how much its top rises and creases."""
    far = 9.0; edge = r * math.pi / 2; most = edge + drop * 1.16
    x_end = half - r + edge + drop; z_end = z0 + r - edge - drop if foot else z0

    def lie(u, v):
        core = Vector((max(-half + r, min(half - r, u)), max(z0 + r, v) if foot else v)); out = Vector((u, v)) - core; a = out.length
        way = out / a if a > 1e-7 else Vector((0, 0)); a = min(a, most - 0.02) if a < most - 0.02 else most - 0.02 * math.exp(-(a - most + 0.02) / 0.02)
        if a < edge: side, down = (r + lift) * math.sin(a / r), r - (r + lift) * math.cos(a / r)
        else: side, down = r + lift + 0.05 * (a - edge), r + a - edge
        hang = max(0.0, min(1.0, (a - r * 0.6) / 0.22)); q = core + way * 0.2
        # Slow folds that open towards the hem, and one deep one where the two sides meet.
        fold = 0.034 * noise.noise(Vector((q.x * 5.2, q.y * 5.2, seed))) + 0.018 * noise.noise(Vector((q.x * 12, q.y * 12, seed + 5)))
        side += hang * (fold + 0.045 * (2 * way.x * way.y) ** 2)
        flat = 1 - max(0.0, min(1.0, a / edge)); crease = noise.noise(Vector((u * 3.4 + 0.8 * v, v * 2.1, seed + 9)))
        rise = soft * (0.016 * noise.noise(Vector((u * 2.6, v * 2.6, seed))) + 0.008 * noise.noise(Vector((u * 7, v * 5, seed + 2))) + 0.026 * max(0.0, 1 - abs(crease) * 5) ** 2 * noise.noise(Vector((u, v * 1.3, seed + 3)))) * (0.35 + 0.65 * flat)
        return Vector((core.x + way.x * side, top - down + rise, core.y + way.y * side + skew * u))
    def places(a, b, bends):
        # Closer together where the cloth bends over an edge.
        out = [a]
        while out[-1] < b - 1e-6: out.append(min(b, out[-1] + (step * 0.42 if any(lo - step * 0.4 < out[-1] < hi for lo, hi in bends) else step)))
        if out[-1] - out[-2] < step * 0.2: del out[-2]
        return out
    us, vs = places(-x_end, x_end, ((-half + r - edge, -half + r), (half - r, half - r + edge))), places(z_end, z1, ((z0 + r - edge, z0 + r),) if foot else ()); nu, nv = len(us) - 1, len(vs) - 1; e = 0.004

    def skin(i, j):
        u, v = us[i], vs[j]; n = (lie(u, v + e) - lie(u, v - e)).cross(lie(u + e, v) - lie(u - e, v)).normalized()
        # Rounds off to nothing at the hem.
        gap = min(u - us[0], us[-1] - u, v - vs[0], vs[-1] - v); k = min(1.0, gap / 0.045)
        return lie(u, v) + n * thick * math.sqrt(max(0.0, 1 - (1 - k) ** 2)), n
    bm = bmesh.new(); layer = bm.loops.layers.uv.new('UVMap'); cut = bm.loops.layers.uv.new('Flat'); ox, oy = sheet(); at_ = (rng.random() * 5, rng.random() * 5)
    pts = [[skin(i, j) for i in range(nu + 1)] for j in range(nv + 1)]; grid = [[bm.verts.new(q) for q, _ in row] for row in pts]
    def face(vs_, uvs):
        f = bm.faces.new(vs_)
        for lp, (a, b) in zip(f.loops, uvs): lp[layer].uv = (a + at_[0], b + at_[1]); lp[cut].uv = (ox + a - us[0] + 0.1, oy + b - vs[0] + 0.1)
        return f
    for j in range(nv):
        for i in range(nu): face([grid[b][a] for a, b in ((i, j), (i, j + 1), (i + 1, j + 1), (i + 1, j))], [(us[a], vs[b]) for a, b in ((i, j), (i, j + 1), (i + 1, j + 1), (i + 1, j))])
    # The hem turns under, so that nobody looks into a hollow.
    rim = [(i, 0) for i in range(nu)] + [(nu, j) for j in range(nv)] + [(i, nv) for i in range(nu, 0, -1)] + [(0, j) for j in range(nv, 0, -1)]; under = []
    for i, j in rim:
        inner = lie(us[i] - math.copysign(0.05, us[i]) if i in (0, nu) else us[i], vs[j] + (0.05 if j == 0 else -0.05 if j == nv else 0)); under.append(bm.verts.new(inner - pts[j][i][1] * (0.004 + 0.4 * lift)))
    for k, (i, j) in enumerate(rim):
        m = (k + 1) % len(rim); a, b = rim[m]; o = lambda p, q: (us[p] + (-0.05 if p == 0 else 0.05 if p == nu else 0), vs[q] + (-0.05 if q == 0 else 0.05 if q == nv else 0))
        face([grid[j][i], grid[b][a], under[m], under[k]], [(us[i], vs[j]), (us[a], vs[b]), o(a, b), o(i, j)])
    bm.normal_update()
    middle = min(bm.faces, key=lambda f: (f.calc_center_median() - Vector((0, top, (z0 + z1) / 2))).length)
    if middle.normal.y < 0: bmesh.ops.reverse_faces(bm, faces=bm.faces[:])
    out = [finish(bm, 'spread', mat, uv=True)]
    if fringe:
        for i, s in ((0, -1), (nu, 1)):
            for k in range(round((vs[-1] - vs[0]) / 0.013)):
                v = vs[0] + 0.006 + k * 0.013; a = lie(us[i], v); q = rng.uniform(-0.006, 0.006)
                out.append(tube([a + Vector((-s * 0.004, 0.004, 0)), a + Vector((s * 0.002, -fringe * 0.5, q * 0.4)), a + Vector((s * 0.001, -fringe * rng.uniform(0.85, 1.1), q))], [0.0026, 0.0023, 0.0012], mat, segs=5))
    return out


_cards = [0]


def one_light(parts, corner, across, up):
    """Rows of things thinner than a dot of the baked light (reeds, slats, cords) would each pick up a neighbour's. So light falls on a smooth card before them instead, from `corner` along `across` and `up`,
    and each of them takes what the card has at its place. The card itself never shows: see `split_cards`. Item-local layout coordinates."""
    parts = flat(parts); _cards[0] += 1; k = _cards[0]; c, a, b = Vector(corner), Vector(across), Vector(up)
    bm = bmesh.new(); f = bm.faces.new([bm.verts.new(q) for q in (c, c + a, c + a + b, c + b)]); f.normal_update()
    card = finish(bm, 'card', None); card.data.materials.append(parts[0].data.materials[0])
    for o, v in [(card, k)] + [(o, -k) for o in parts]: o.data.attributes.new('Card', 'INT', 'FACE').data.foreach_set('value', np.full(len(o.data.polygons), v, np.int32))
    return parts + [card]


def card_of(me):
    """Per face: 0, the number of the card it is, or minus the number of the card it takes its light from."""
    a = me.attributes.get('Card'); v = np.zeros(len(me.polygons), np.int32)
    if a: a.data.foreach_get('value', v)
    return v


def drop_faces(me, which):
    bm = bmesh.new(); bm.from_mesh(me); bm.faces.ensure_lookup_table()
    bmesh.ops.delete(bm, geom=[bm.faces[i] for i in np.nonzero(which)[0]], context='FACES'); bm.to_mesh(me); bm.free()


def split_cards(obs):
    """Takes the cards out of what `join` made one: objects of their own, unseen but while light is baked onto them."""
    out = []
    for o in obs:
        v = card_of(o.data)
        if not (v > 0).any(): continue
        c = o.copy(); c.data = o.data.copy(); c.name = c.data.name = f'{o.name}~card'; bpy.context.scene.collection.objects.link(c)
        drop_faces(c.data, v <= 0); drop_faces(o.data, v > 0); c.hide_render = True; c['card'] = True; out.append(c)
    return out


def borrow_light(obs):
    """Lays the light picture's coordinates of whatever borrows from a card onto that card."""
    cards = {}
    for o in obs:
        if not o.get('card'): continue
        me = o.data; uv = me.uv_layers['Lightmap'].data; w = o.matrix_world
        for p, k in zip(me.polygons, card_of(me)):
            q = [(w @ me.vertices[me.loops[i].vertex_index].co, uv[i].uv.copy()) for i in p.loop_indices]
            cards[o.name.split('~')[0], int(k)] = (q[0], q[1], q[3])
    for o in obs:
        v = card_of(o.data)
        if o.get('card') or not (v < 0).any(): continue
        me = o.data; uv = me.uv_layers['Lightmap'].data; w = o.matrix_world
        for p in me.polygons:
            if v[p.index] >= 0: continue
            (c, c_), (a, a_), (b, b_) = cards[o.name, int(-v[p.index])]; a, b = a - c, b - c
            for i in p.loop_indices:
                q = w @ me.vertices[me.loops[i].vertex_index].co - c; s, t = (max(0.004, min(0.996, q.dot(e) / e.length_squared)) for e in (a, b)); uv[i].uv = c_ + (a_ - c_) * s + (b_ - c_) * t


def color_faces(ob, rgb):
    a = ob.data.color_attributes.get('Color') or ob.data.color_attributes.new('Color', 'BYTE_COLOR', 'CORNER')
    n = len(a.data)
    a.data.foreach_set('color', np.tile([*rgb, 1.0], n).astype(np.float32))
    return ob


def join(name, parts, at=(0, 0, 0), rot=0.0):
    """Parts in item-local space -> one object standing at `at`, turned `rot` radians, one primitive per material."""
    parts = [p for p in parts if p]
    if any('Color' in p.data.color_attributes for p in parts):
        for p in parts:
            if 'Color' not in p.data.color_attributes: color_faces(p, (1, 1, 1))
    bpy.ops.object.select_all(action='DESELECT')
    for p in parts: p.select_set(True)
    bpy.context.view_layer.objects.active = parts[0]
    if len(parts) > 1: bpy.ops.object.join()
    ob = bpy.context.view_layer.objects.active
    ob.name = ob.data.name = name
    w = ob.modifiers.new('WeightedNormal', 'WEIGHTED_NORMAL'); w.keep_sharp = True
    apply_modifiers(ob)
    ob.data.name = name
    ob.matrix_world = Matrix.Translation(V(*at)) @ Matrix.Rotation(rot, 4, 'Z')
    return ob


def flat(parts):
    """Flattens nested lists of parts."""
    out = []
    for p in parts if isinstance(parts, (list, tuple)) else [parts]:
        out += flat(p) if isinstance(p, (list, tuple)) else [p]
    return out


def move(ob, at=(0, 0, 0), rot=0):
    ob.data.transform(Matrix.Translation(V(*at)) @ Matrix.Rotation(math.radians(rot), 4, 'Z'))
    return ob
