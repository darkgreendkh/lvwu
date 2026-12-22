"""Trees: twig cards photographed from real leaf pictures, grown onto scripted branches, plus flat pictures for the distance.
blender -b -P blender/plants.py   -> public/assets/plants/"""
import sys; sys.path.insert(0, __file__.replace('\\', '/').rsplit('/', 1)[0])
from lib import *

OUT = path('public/assets/plants')
# Leaves in shrub_01's picture, in 700ths from the top left; each one's stalk is at the bottom.
LEAVES = [(308, 8, 478, 262), (142, 285, 330, 562), (498, 275, 652, 537), (520, 88, 618, 243), (403, 495, 467, 616)]
CARD = {'broad': 0.62, 'conifer': 0.80}            # metres covered by one card picture


# ------------------------------------------------------------- twig cards

def leaf_material(kind):
    m = bpy.data.materials.new(f'twig-{kind}'); m.use_nodes = True
    n, l = m.node_tree.nodes, m.node_tree.links
    n.remove(n['Principled BSDF'])
    e, out = n.new('ShaderNodeEmission'), n['Material Output']
    vc = n.new('ShaderNodeVertexColor'); vc.layer_name = 'Color'
    if kind == 'normal':
        g, mp = n.new('ShaderNodeNewGeometry'), n.new('ShaderNodeVectorMath')
        flip = n.new('ShaderNodeVectorMath'); flip.operation = 'SCALE'
        s = n.new('ShaderNodeMath'); s.operation = 'MULTIPLY_ADD'; s.inputs[1].default_value = -2; s.inputs[2].default_value = 1
        l.new(g.outputs['Backfacing'], s.inputs[0]); l.new(g.outputs['Normal'], flip.inputs[0])
        mp.operation = 'MULTIPLY_ADD'; mp.inputs[1].default_value = (.5, .5, .5); mp.inputs[2].default_value = (.5, .5, .5)
        l.new(flip.outputs[0], mp.inputs[0]); l.new(mp.outputs[0], e.inputs[0])
        flip.inputs[3].default_value = 1
    uv = n.new('ShaderNodeUVMap'); uv.uv_map = 'UVMap'
    c, a = n.new('ShaderNodeTexImage'), n.new('ShaderNodeTexImage')
    c.image, a.image = image(path('assets/raw/shrub_01/shrub_01_diff_2k.jpg')), image(path('assets/raw/shrub_01/shrub_01_alpha_2k.jpg'), True)
    l.new(uv.outputs[0], c.inputs[0]); l.new(uv.outputs[0], a.inputs[0])
    # Alpha channel of the vertex colour: 1 = photo leaf, 0 = plain colour (stems, needles).
    mix = n.new('ShaderNodeMix'); mix.data_type = 'RGBA'; mix.blend_type = 'MULTIPLY'; mix.inputs[0].default_value = 1
    pick = n.new('ShaderNodeMix'); pick.data_type = 'RGBA'
    pick.inputs[6].default_value = (1, 1, 1, 1)
    l.new(vc.outputs['Alpha'], pick.inputs[0]); l.new(c.outputs[0], pick.inputs[7])
    l.new(pick.outputs[2], mix.inputs[6]); l.new(vc.outputs[0], mix.inputs[7])
    if kind == 'color': l.new(mix.outputs[2], e.inputs[0])
    solid = n.new('ShaderNodeMath'); solid.operation = 'SUBTRACT'; solid.inputs[0].default_value = 1
    l.new(vc.outputs['Alpha'], solid.inputs[1])
    cut = n.new('ShaderNodeMath'); cut.operation = 'GREATER_THAN'; cut.inputs[1].default_value = 0.5
    l.new(a.outputs[0], cut.inputs[0])
    vis = n.new('ShaderNodeMath'); vis.operation = 'MAXIMUM'; l.new(cut.outputs[0], vis.inputs[0]); l.new(solid.outputs[0], vis.inputs[1])
    t, ms = n.new('ShaderNodeBsdfTransparent'), n.new('ShaderNodeMixShader')
    l.new(vis.outputs[0], ms.inputs[0]); l.new(t.outputs[0], ms.inputs[1]); l.new(e.outputs[0], ms.inputs[2]); l.new(ms.outputs[0], out.inputs[0])
    return m


class Twig:
    """Collects quads in picture space: x right, y up the twig, z toward the viewer."""
    def __init__(self): self.v, self.f, self.uv, self.c = [], [], [], []

    def quad(self, pts, uvs, color):
        i = len(self.v); self.v += [tuple(p) for p in pts]; self.f.append((i, i + 1, i + 2, i + 3)); self.uv += uvs; self.c += [color] * 4

    def leaf(self, base, direction, size, r, shade):
        x0, y0, x1, y1 = LEAVES[r.choice((0, 1, 2, 3))]
        d = Vector(direction).normalized()
        side = d.cross(Vector((0, 0, 1))).normalized()
        n = side.cross(d)
        w = size * (x1 - x0) / (y1 - y0)
        tint = shade * r.uniform(0.8, 1.15)
        col = (tint * r.uniform(0.85, 1.1), tint, tint * r.uniform(0.75, 1.0), 1)
        fold, droop = r.uniform(0.15, 0.5), r.uniform(0.1, 0.45)
        at = lambda u, t: Vector(base) + d * size * t + side * w * (u - 0.5) + n * (abs(u - 0.5) * w * fold * 2 - droop * size * t * t)
        tex = lambda u, t: ((x0 + (x1 - x0) * u) / 700, 1 - (y1 + (y0 - y1) * t) / 700)
        for u0 in (0, 0.5):
            for k in range(4):
                q = ((u0, k / 4), (u0 + 0.5, k / 4), (u0 + 0.5, (k + 1) / 4), (u0, (k + 1) / 4))
                self.quad([at(*p) for p in q], [tex(*p) for p in q], col)

    def stick(self, a, b, ra, rb, color):
        a, b = Vector(a), Vector(b)
        s = (b - a).cross(Vector((0, 0, 1))).normalized()
        up = Vector((0, 0, 1))
        for k in range(2):
            off = [(-1, 0, 0, 0.8)[k], 0]
            self.quad([a - s * ra * (1 - k) + up * ra * k * 0.8, a + up * ra * 0.8 * (1 - k) + s * ra * k, b + up * rb * 0.8 * (1 - k) + s * rb * k, b - s * rb * (1 - k) + up * rb * k * 0.8], [(0, 0)] * 4, (*color, 0))

    def object(self):
        me = bpy.data.meshes.new('twig'); me.from_pydata(self.v, [], self.f)
        me.uv_layers.new(name='UVMap').data.foreach_set('uv', np.array(self.uv, np.float32).ravel())
        me.color_attributes.new('Color', 'FLOAT_COLOR', 'CORNER').data.foreach_set('color', np.array(self.c, np.float32).ravel())
        ob = bpy.data.objects.new('twig', me); bpy.context.scene.collection.objects.link(ob)
        return ob


def broad_twig(seed):
    r, t, s = random.Random(seed), Twig(), CARD['broad']
    wood = (0.10, 0.075, 0.05)

    def shoot(base, ang, length, n, depth):
        p, a = Vector(base), ang
        step = length / n
        for i in range(n):
            a += r.uniform(-0.12, 0.12) - (a) * 0.05
            q = p + Vector((math.sin(a), math.cos(a), r.uniform(-0.05, 0.12))) * step
            k = 1 - i / n
            t.stick(p, q, 0.0032 * (0.4 + k) * depth, 0.0032 * (0.4 + k * 0.9) * depth, wood)
            side = 1 if i % 2 else -1
            if i > 0 or depth < 2:
                la = a + side * r.uniform(0.7, 1.25)
                t.leaf(q, (math.sin(la), math.cos(la), r.uniform(-0.25, 0.5)), r.uniform(0.058, 0.09), r, 0.72 + 0.35 * r.random())
            if depth == 2 and 0 < i < n - 1: shoot(q, a + side * r.uniform(0.55, 0.95), length * (0.34 + 0.22 * k), max(3, int(n * 0.45)), 1)
            p = q
        for d in (-0.35, 0.05, 0.4): t.leaf(p, (math.sin(a + d), math.cos(a + d), r.uniform(0, 0.4)), r.uniform(0.055, 0.085), r, 0.95)
    shoot((0, 0.004, 0), r.uniform(-0.08, 0.08), s * 0.70, 12, 2)
    return t.object()


def needle_twig(seed):
    r, t = random.Random(seed), Twig()

    def shoot(base, ang, length, depth):
        p, a = Vector(base), ang
        n = max(4, int(length / 0.02))
        for i in range(n):
            a += r.uniform(-0.05, 0.05)
            q = p + Vector((math.sin(a), math.cos(a), 0)) * length / n
            k = 1 - i / n
            t.stick(p, q, 0.004 * depth * (0.3 + 0.7 * k) + 0.0012, 0.004 * depth * (0.3 + 0.7 * k) + 0.001, (0.12, 0.085, 0.05))
            for side in (-1, 1):
                for m in range(5):
                    b = p.lerp(q, (m + r.random()) / 5)
                    na = a + side * r.uniform(0.5, 1.15)
                    ln = r.uniform(0.018, 0.028) * (0.75 + 0.25 * k)
                    e = b + Vector((math.sin(na), math.cos(na), r.uniform(-0.2, 0.7))) * ln
                    g = r.uniform(0.75, 1.25) * (1.25 if depth == 0 and i > n - 4 else 1)
                    t.stick(b, e, 0.0013, 0.0007, (0.055 * g, 0.088 * g, 0.026 * g))
            if depth and i > 1 and i % 2 == 0 and i < n - 3: 
                for side in (-1, 1): shoot(q, a + side * r.uniform(0.75, 1.0), length * (0.10 + 0.36 * k) * r.uniform(0.85, 1.1), depth - 1)
            p = q
    shoot((0, 0.004, 0), 0, CARD['conifer'] * 0.96, 1)
    return t.object()


def ortho(size, height, res, frame=None):
    s = bpy.context.scene
    c = bpy.data.objects.new('OCam', bpy.data.cameras.new('OCam')); s.collection.objects.link(c)
    c.data.type = 'ORTHO'; c.data.ortho_scale = size; c.data.clip_end = 200
    s.camera = c
    s.render.resolution_x = s.render.resolution_y = res
    s.render.film_transparent = True
    s.render.image_settings.file_format = 'PNG'; s.render.image_settings.color_mode = 'RGBA'; s.render.image_settings.color_depth = '8'
    s.view_settings.view_transform = 'Standard'; s.view_settings.look = 'None'; s.view_settings.exposure = 0
    s.cycles.samples = 48; s.cycles.use_denoising = False; s.cycles.transparent_max_bounces = 64
    return c


def shoot_picture(file, raw=False):
    s = bpy.context.scene
    s.view_settings.view_transform = 'Raw' if raw else 'Standard'
    s.render.filepath = path('build/plants', file)
    bpy.ops.render.render(write_still=True)


def make_cards():
    os.makedirs(path('build/plants'), exist_ok=True)
    mats = {k: leaf_material(k) for k in ('color', 'normal')}
    for i, (kind, seed) in enumerate((('broad', 3), ('broad', 8), ('conifer', 2), ('conifer', 5))):
        ob = broad_twig(seed) if kind == 'broad' else needle_twig(seed)
        c = ortho(CARD[kind], 0, 1024); c.location = (0, CARD[kind] / 2, 3)
        for k in mats:
            ob.data.materials.clear(); ob.data.materials.append(mats[k])
            shoot_picture(f'card{i}_{k}.png', raw=k == 'normal')
        bpy.data.objects.remove(ob, do_unlink=True); bpy.data.objects.remove(c, do_unlink=True)


# ------------------------------------------------------------- trees

class Mesh:
    def __init__(self): self.v, self.n, self.uv, self.c, self.f = [], [], [], [], []


def bough(mesh, pts, radii, segs, sway):
    """Bark tube; v runs up the branch."""
    pts = [Vector(p) for p in pts]
    base = len(mesh.v); length = 0
    side = (pts[1] - pts[0]).cross(Vector((0.3, 0.1, 1))).normalized()
    turns = max(1, round(2 * math.pi * radii[0] / 0.5))
    for i, p in enumerate(pts):
        d = (pts[min(i + 1, len(pts) - 1)] - pts[max(i - 1, 0)]).normalized()
        side = (side - d * side.dot(d)).normalized(); up = d.cross(side)
        if i: length += (p - pts[i - 1]).length
        for k in range(segs + 1):
            a = 2 * math.pi * k / segs
            n = side * math.cos(a) + up * math.sin(a)
            mesh.v.append(p + n * radii[i]); mesh.n.append(n); mesh.uv.append((turns * 0.5 * k / segs, length)); mesh.c.append((sway(p), 0.5, 1))
    for i in range(len(pts) - 1):
        for k in range(segs):
            a = base + i * (segs + 1) + k
            mesh.f.append((a, a + 1, a + segs + 2, a + segs + 1))


def card(mesh, at, along, normal, size, tile, centre, crown, r, sway):
    """One bent twig picture. Shading normals lean outward from the crown so the tree reads as a volume."""
    along = along.normalized(); side = along.cross(normal).normalized(); normal = side.cross(along)
    base = len(mesh.v)
    u0, v0 = (tile % 2) * 0.5, 0.5 - (tile // 2) * 0.5
    curl, hue = r.uniform(0.1, 0.35), r.random()
    rows = 2
    for j in range(rows + 1):
        t = j / rows
        for i in (0, 1):
            p = at + along * size * (t - 0.03) + side * size * (i - 0.5) - normal * (curl * size * t * t)
            out = Vector(((p.x - centre.x) / crown.x, (p.y - centre.y) / crown.y, (p.z - centre.z) / crown.z))
            depth = min(1, out.length)
            n = (out.normalized() * 0.75 + normal * 0.45 + Vector((0, 0.15, 0))).normalized()
            mesh.v.append(p); mesh.n.append(n); mesh.uv.append((u0 + 0.004 + 0.492 * i, v0 + 0.004 + 0.492 * t))
            mesh.c.append((sway(p) * (0.7 + 0.3 * t), hue, 0.25 + 0.75 * depth ** 1.6))
    for j in range(rows):
        a = base + j * 2
        mesh.f.append((a, a + 1, a + 3, a + 2))


def broad_tree(seed, height=10.0, spread=3.4, lod=0):
    r = random.Random(seed)
    bark, leaf = Mesh(), Mesh()
    centre, crown = Vector((0, height * 0.60, 0)), Vector((spread, height * 0.42, spread))
    sway = lambda p: min(1, max(0, (p.y - 1) / height)) ** 1.5
    lean = Vector((r.uniform(-0.3, 0.3), 0, r.uniform(-0.3, 0.3)))
    spine = [Vector((lean.x * t * t * 2 + 0.10 * math.sin(t * 5 + seed), height * 0.93 * t - 0.25 * (t == 0), lean.z * t * t * 2 + 0.10 * math.cos(t * 4 + seed))) for t in np.linspace(0, 1, 13)]
    rad = [0.155 * (1 - t) ** 0.75 + 0.012 + (0.07 * (1 - t * 12) if t < 1 / 12 else 0) for t in np.linspace(0, 1, 13)]
    bough(bark, spine, rad, 12 if lod == 0 else 6, sway)
    at = lambda t: spine[min(11, int(t * 12))].lerp(spine[min(12, int(t * 12) + 1)], t * 12 - int(t * 12))
    n1 = 30
    for i in range(n1):
        t = 0.24 + 0.74 * (i + r.random() * 0.6) / n1
        a = i * 2.399 + r.uniform(-0.35, 0.35)
        p0 = at(min(t, 0.99))
        k = (p0.y - (centre.y - crown.y)) / (2 * crown.y)
        reach = spread * max(0.18, math.sin(math.pi * min(0.97, max(0.10, k)) ** 0.85)) * r.uniform(0.78, 1.12)
        rise = 0.28 + 0.9 * k
        pts, p = [], p0.copy()
        d = Vector((math.cos(a), rise, math.sin(a))).normalized()
        steps = 7
        for j in range(steps + 1):
            pts.append(p.copy())
            d = (d + Vector((r.uniform(-0.16, 0.16), 0.05 - 0.10 * (j / steps) * (1 - k), r.uniform(-0.16, 0.16)))).normalized()
            p += d * reach / steps
        r0 = (0.055 * (1 - t) + 0.016) * (0.7 + 0.3 * reach / spread)
        if lod == 0 or i % 2 == 0: bough(bark, pts, [r0 * (1 - 0.85 * j / steps) for j in range(steps + 1)], 7 if lod == 0 else 4, sway)
        n2 = 9
        for j in range(n2):
            tt = 0.28 + 0.72 * (j + r.random() * 0.5) / n2
            q = min(steps - 1, int(tt * steps)); b0 = pts[q].lerp(pts[q + 1], tt * steps - q)
            main = (pts[q + 1] - pts[q]).normalized()
            s = 1 if j % 2 else -1
            sd = main.cross(Vector((0, 1, 0))).normalized() * s
            d2 = (main * r.uniform(0.35, 0.9) + sd * r.uniform(0.6, 1.0) + Vector((0, r.uniform(-0.15, 0.55), 0))).normalized()
            l2 = (0.35 + 0.75 * (1 - tt)) * reach * 0.42 + 0.25
            tip = [b0]
            for m in range(3): tip.append(tip[-1] + (d2 + Vector((r.uniform(-0.2, 0.2), r.uniform(-0.12, 0.2) - 0.05 * m, r.uniform(-0.2, 0.2)))).normalized() * l2 / 3)
            if lod == 0: bough(bark, tip, [0.011, 0.008, 0.005, 0.002], 4, sway)
            nc = 11 if lod == 0 else 4
            for m in range(nc):
                u = (m + r.random()) / nc
                g = min(2, int(u * 3)); c0 = tip[g].lerp(tip[g + 1], u * 3 - g)
                along = (d2 * r.uniform(0.3, 1.0) + Vector((r.uniform(-0.9, 0.9), r.uniform(-0.45, 0.6), r.uniform(-0.9, 0.9)))).normalized()
                nrm = (Vector((r.uniform(-0.6, 0.6), 1.0, r.uniform(-0.6, 0.6))) + (c0 - centre).normalized() * 0.5).normalized()
                card(leaf, c0, along, nrm, r.uniform(0.44, 0.66) * (1 if lod == 0 else 1.62), r.randrange(2), centre, crown, r, sway)
    return bark, leaf


def conifer(seed, height=12.0, spread=2.1, lod=0):
    r = random.Random(seed)
    bark, leaf = Mesh(), Mesh()
    centre, crown = Vector((0, height * 0.42, 0)), Vector((spread, height * 0.6, spread))
    sway = lambda p: min(1, max(0, (p.y - 1) / height)) ** 1.6
    spine = [Vector((0.05 * math.sin(t * 4 + seed), height * t - 0.25 * (t == 0), 0.05 * math.cos(t * 3 + seed))) for t in np.linspace(0, 1, 11)]
    bough(bark, spine, [0.15 * (1 - t) ** 0.9 + 0.008 for t in np.linspace(0, 1, 11)], 10 if lod == 0 else 5, sway)
    whorls = 34
    for w in range(whorls):
        t = 0.10 + 0.885 * (w / whorls)
        y = height * t
        reach0 = spread * (1 - t) ** 0.82 * (0.55 + 0.45 * min(1, (t - 0.06) * 7)) + 0.16
        n = 6 if t < 0.8 else 5
        for i in range(n):
            a = w * 1.1 + i * 2 * math.pi / n + r.uniform(-0.25, 0.25)
            reach = reach0 * r.uniform(0.75, 1.12)
            pts = []
            for j in range(5):
                q = j / 4
                pts.append(Vector((math.cos(a) * reach * q, y + r.uniform(-0.05, 0.05) - reach * (0.36 * q - 0.24 * q * q) * (1.2 - t) + 0.32 * reach * q * t, math.sin(a) * reach * q)))
            if lod == 0 and reach > 0.5: bough(bark, pts, [0.022 * (1 - 0.8 * j / 4) * (1.1 - t) + 0.004 for j in range(5)], 4, sway)
            nc = max(2, int(reach / (0.17 if lod == 0 else 0.42)))
            for m in range(nc):
                u = (m + 0.7) / nc
                g = min(3, int(u * 4)); c0 = pts[g].lerp(pts[g + 1], u * 4 - g)
                main = (pts[g + 1] - pts[g]).normalized()
                sd = Vector((-math.sin(a), 0, math.cos(a))) * (1 if m % 2 else -1)
                along = main * (1.0 if m == nc - 1 else r.uniform(0.6, 0.95)) + sd * (0 if m == nc - 1 else r.uniform(0.45, 0.95)) + Vector((0, r.uniform(-0.32, 0.04), 0))
                size = (0.42 + 0.34 * min(1, reach)) * r.uniform(0.85, 1.1) * (1 if lod == 0 else 1.5)
                card(leaf, c0, along, Vector((r.uniform(-0.3, 0.3), 1, r.uniform(-0.3, 0.3))), size, 2 + r.randrange(2), centre, crown, r, sway)
    return bark, leaf


def to_object(name, m, mat):
    me = bpy.data.meshes.new(name)
    me.from_pydata([V(*p) for p in m.v], [], m.f)
    loops = np.empty(len(me.loops), np.int32); me.loops.foreach_get('vertex_index', loops)
    me.uv_layers.new(name='UVMap').data.foreach_set('uv', np.array(m.uv, np.float32)[loops].ravel())
    ca = me.color_attributes.new('Color', 'FLOAT_COLOR', 'POINT')
    ca.data.foreach_set('color', np.array([(*c, 1) for c in m.c], np.float32).ravel())
    me.color_attributes.active_color = ca
    me.materials.append(mat)
    me.normals_split_custom_set_from_vertices([V(*n) for n in m.n])
    ob = bpy.data.objects.new(name, me); bpy.context.scene.collection.objects.link(ob)
    return ob


SPECIES = {'broad-a': (broad_tree, 11, 10.0, 3.5), 'broad-b': (broad_tree, 29, 10.0, 2.9), 'conifer': (conifer, 4, 12.0, 2.2)}


def foliage_material():
    if 'foliage' in bpy.data.materials: return bpy.data.materials['foliage']
    m = bpy.data.materials.new('foliage'); m.use_nodes = True
    n, l = m.node_tree.nodes, m.node_tree.links
    b, out = n['Principled BSDF'], n['Material Output']
    t = n.new('ShaderNodeTexImage'); t.image = image(path('public/assets/plants/cards_color.webp'))
    l.new(t.outputs[0], b.inputs['Base Color']); b.inputs['Roughness'].default_value = 0.6
    tr, mix, cut, clear = n.new('ShaderNodeBsdfTranslucent'), n.new('ShaderNodeMixShader'), n.new('ShaderNodeMixShader'), n.new('ShaderNodeBsdfTransparent')
    l.new(t.outputs[0], tr.inputs[0]); mix.inputs[0].default_value = 0.4
    l.new(b.outputs[0], mix.inputs[1]); l.new(tr.outputs[0], mix.inputs[2])
    g = n.new('ShaderNodeMath'); g.operation = 'GREATER_THAN'; g.inputs[1].default_value = 0.4; l.new(t.outputs[1], g.inputs[0])
    l.new(g.outputs[0], cut.inputs[0]); l.new(clear.outputs[0], cut.inputs[1]); l.new(mix.outputs[0], cut.inputs[2]); l.new(cut.outputs[0], out.inputs[0])
    return m


def models(lod):
    MATS.setdefault('bark', {'tex': 'bark'})
    r = {}
    for k, (fn, seed, h, s) in SPECIES.items():
        bark, leaf = fn(seed, h, s, lod)
        r[k] = (to_object(f'{k}-{lod}-bark', bark, material('bark')), to_object(f'{k}-{lod}-leaf', leaf, foliage_material()), h)
        print(k, 'lod', lod, sum(len(f) - 2 for f in bark.f), '+', sum(len(f) - 2 for f in leaf.f), 'triangles')
    return r


def build(lod=1, radius=75):
    """The woods round the house, as in the game, for renders and light baking."""
    src = models(lod)
    root = bpy.data.collections.new('woods'); bpy.context.scene.collection.children.link(root)
    out = []
    cx, cz = LAYOUT['ground']['center']
    g = LAYOUT['ground']; h = np.array(g['heights']).reshape(g['samples'], -1)
    def ground(x, z):
        i, j = ((v - c + g['size'] / 2) / g['size'] * (g['samples'] - 1) for v, c in ((x, cx), (z, cz)))
        return float(h[min(200, max(0, round(j))), min(200, max(0, round(i)))])
    for t in LAYOUT['trees']:
        if math.hypot(t['x'] - cx, t['z'] - cz) > radius: continue
        k = tree_kind(t)
        for part in src[k][:2]:
            o = bpy.data.objects.new(part.name, part.data); root.objects.link(o)
            s = t['height'] / src[k][2]
            o.location = V(t['x'], ground(t['x'], t['z']), t['z']); o.rotation_euler = (0, 0, t['x'] * 13.7); o.scale = (s, s, s)
            out.append(o)
    for k in src:
        for part in src[k][:2]: part.hide_render = True; part.hide_viewport = True
    return out


def tree_kind(t):
    return 'conifer' if t['conifer'] else ('broad-a' if math.floor(t['x'] * 7.3 + 1000) % 2 else 'broad-b')


def impostors():
    """Flat pictures of each tree from two sides, colour and normals, for the far woods."""
    src = models(0)
    for i, (k, (bark, leaf, h)) in enumerate(src.items()):
        for o in (bark, leaf): o.hide_render = True
    size = 12.6
    c = ortho(size, 0, 1024)
    def flat_mat(kind, tex, alpha):
        m = bpy.data.materials.new(f'flat-{kind}-{alpha}'); m.use_nodes = True
        n, l = m.node_tree.nodes, m.node_tree.links; n.remove(n['Principled BSDF'])
        e, out, t = n.new('ShaderNodeEmission'), n['Material Output'], n.new('ShaderNodeTexImage')
        t.image = image(path(tex))
        vc = n.new('ShaderNodeVertexColor'); vc.layer_name = 'Color'
        if kind == 'color':
            sep, mul = n.new('ShaderNodeSeparateColor'), n.new('ShaderNodeVectorMath'); mul.operation = 'SCALE'
            l.new(vc.outputs[0], sep.inputs[0]); l.new(t.outputs[0], mul.inputs[0]); l.new(sep.outputs[2], mul.inputs[3]); l.new(mul.outputs[0], e.inputs[0])
        else:
            g, tr, mp = n.new('ShaderNodeNewGeometry'), n.new('ShaderNodeVectorTransform'), n.new('ShaderNodeVectorMath')
            tr.vector_type = 'NORMAL'; tr.convert_from = 'WORLD'; tr.convert_to = 'CAMERA'
            at = n.new('ShaderNodeAttribute'); at.attribute_name = 'Shade'
            mp.operation = 'MULTIPLY_ADD'; mp.inputs[1].default_value = (.5, .5, -.5); mp.inputs[2].default_value = (.5, .5, .5)
            l.new(at.outputs['Vector'], tr.inputs[0]); l.new(tr.outputs[0], mp.inputs[0]); l.new(mp.outputs[0], e.inputs[0])
        if alpha:
            ms, clear, g2 = n.new('ShaderNodeMixShader'), n.new('ShaderNodeBsdfTransparent'), n.new('ShaderNodeMath'); g2.operation = 'GREATER_THAN'; g2.inputs[1].default_value = 0.4
            l.new(t.outputs[1], g2.inputs[0]); l.new(g2.outputs[0], ms.inputs[0]); l.new(clear.outputs[0], ms.inputs[1]); l.new(e.outputs[0], ms.inputs[2]); l.new(ms.outputs[0], out.inputs[0])
        else: l.new(e.outputs[0], out.inputs[0])
        return m
    mats = {(k, a): flat_mat(k, 'public/assets/plants/cards_color.webp' if a else 'public/assets/textures/bark_color.webp', a) for k in ('color', 'normal') for a in (0, 1)}
    s = bpy.context.scene
    for i, (k, (bark, leaf, h)) in enumerate(src.items()):
        for ob, m in ((bark, None), (leaf, None)):
            ob.hide_render = False
            # The outward-leaning shading normals, readable by the shader.
            nn = np.empty(len(ob.data.loops) * 3, np.float32); ob.data.corner_normals.foreach_get('vector', nn)
            ob.data.attributes.new('Shade', 'FLOAT_VECTOR', 'CORNER').data.foreach_set('vector', nn)
        for v in range(2):
            a = v * 1.9
            c.location = (math.sin(a) * 60, -math.cos(a) * 60, size / 2 - 0.15); c.rotation_euler = (math.radians(90), 0, a)
            for kind in ('color', 'normal'):
                bark.data.materials[0], leaf.data.materials[0] = mats[(kind, 0)], mats[(kind, 1)]
                shoot_picture(f'far{i * 2 + v}_{kind}.png', raw=kind == 'normal')
        bark.data.materials[0], leaf.data.materials[0] = material('bark'), foliage_material()
        bark.hide_render = leaf.hide_render = True


def export_models():
    obs = [o for lod in (0, 1) for t in models(lod).values() for o in t[:2]]
    bpy.ops.object.select_all(action='DESELECT')
    for o in obs: o.select_set(True)
    bpy.ops.export_scene.gltf(filepath=path(OUT, 'plants.glb'), use_selection=True, export_format='GLB', export_materials='EXPORT', export_image_format='NONE', export_normals=True,
                              export_vertex_color='ACTIVE', export_all_vertex_colors=False, export_animations=False, export_yup=True)


if __name__ == '__main__':
    what = sys.argv[sys.argv.index('--') + 1:] if '--' in sys.argv else ['cards']
    os.makedirs(OUT, exist_ok=True)
    reset()
    if 'cards' in what: make_cards()
    if 'trees' in what:
        impostors()
        for o in list(bpy.data.objects): bpy.data.objects.remove(o, do_unlink=True)
        export_models()
