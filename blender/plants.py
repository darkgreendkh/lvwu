"""Trees: twig cards photographed from real leaf pictures, grown onto scripted branches, plus flat pictures for the distance.
blender -b -P blender/plants.py -- <season> cards|far|models ...   -> public/assets/plants/
The tree models are the same all year; `cards` and `far`, the pictures on them, are made for each season (plants/<season>/)."""
import sys; sys.path.insert(0, __file__.replace('\\', '/').rsplit('/', 1)[0])
from lib import *
from mathutils import noise

OUT = path('public/assets/plants')
SEASON = {'now': 'summer'}
winter = lambda: SEASON['now'] == 'winter'
pictures = lambda name: path(OUT, SEASON['now'], name)
SNOW = (0.80, 0.82, 0.86)
# The share of broadleaf twigs missing from the crowns: `SHED` in src/weather/season.ts.
SHED = {'spring': 0.22, 'summer': 0, 'autumn': 0.16, 'winter': 0.55}
shed = lambda: SHED[SEASON['now']]
# Leaves in the photos: box in fractions of the picture (from the top left) and where the stalk is.
def _leaves(boxes, unit, stalk): return [(x0 / unit, y0 / unit, x1 / unit, y1 / unit, stalk) for x0, y0, x1, y1 in boxes]
PHOTO = {
    'shrub_01': _leaves([(308, 8, 478, 262), (142, 285, 330, 562), (498, 275, 652, 537), (520, 88, 618, 243)], 700, 'bottom'),
    'tree_small_02': _leaves([(35, 30, 118, 88), (18, 108, 108, 170), (36, 190, 125, 245), (145, 245, 245, 302), (158, 320, 250, 375), (45, 432, 135, 490), (170, 525, 268, 585), (158, 450, 250, 512)], 600, 'right'),
    'celandine_01': _leaves([(168, 440, 247, 522), (273, 486, 339, 554), (38, 495, 115, 575)], 600, 'bottom'),
}
# How bright the leaves in each photo are, for leaves that take on a colour of their own.
BRIGHT = {'shrub_01': 0.23, 'tree_small_02': 0.135, 'celandine_01': 0.4}
FILES = {'shrub_01': 'shrub_01_%s_2k.jpg', 'tree_small_02': 'tree_small_02_leaves_%s_2k.jpg', 'celandine_01': 'celandine_01_%s_2k.jpg'}
SHEET = 4        # card pictures per row and column of the atlas
FAR = (6, 5)     # columns and rows of the far-tree atlas
PICTURE = 14.6   # metres shown by a far-tree picture; its bottom edge lies 0.15 m below ground


# ------------------------------------------------------------- twig cards

def leaf_material(kind, photo, dyed=False):
    m = bpy.data.materials.new(f'twig-{kind}-{photo}'); m.use_nodes = True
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
    c.image, a.image = image(path('assets/raw', photo, FILES[photo] % 'diff')), image(path('assets/raw', photo, FILES[photo] % 'alpha'), True)
    l.new(uv.outputs[0], c.inputs[0]); l.new(uv.outputs[0], a.inputs[0])
    # Alpha channel of the vertex colour: 1 = photo leaf, 0 = plain colour (stems, needles).
    mix = n.new('ShaderNodeMix'); mix.data_type = 'RGBA'; mix.blend_type = 'MULTIPLY'; mix.inputs[0].default_value = 1
    pick = n.new('ShaderNodeMix'); pick.data_type = 'RGBA'
    pick.inputs[6].default_value = (1, 1, 1, 1)
    l.new(vc.outputs['Alpha'], pick.inputs[0]); l.new(c.outputs[0], pick.inputs[7])
    if dyed:        # only the photo's veins and shading: the colour comes from the corners
        g, e2 = n.new('ShaderNodeRGBToBW'), n.new('ShaderNodeMath'); e2.operation = 'DIVIDE'; e2.inputs[1].default_value = BRIGHT[photo]
        l.new(c.outputs[0], g.inputs[0]); l.new(g.outputs[0], e2.inputs[0]); l.new(e2.outputs[0], pick.inputs[7])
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
    def __init__(self, photo='shrub_01'): self.v, self.f, self.uv, self.c, self.photo = [], [], [], [], photo; self.axes = []; self.dyed = False

    def quad(self, pts, uvs, color):
        i = len(self.v); self.v += [tuple(p) for p in pts]; self.f.append((i, i + 1, i + 2, i + 3)); self.uv += uvs; self.c += [color] * 4

    def leaf(self, base, direction, size, r, shade, hue=(1, 1, 1), dye=None):
        """`dye`: pairs of colours, at the stalk and at the tip; each leaf takes one pair."""
        x0, y0, x1, y1, stalk = r.choice(PHOTO[self.photo])
        d = Vector(direction).normalized()
        side = d.cross(Vector((0, 0, 1))).normalized()
        n = side.cross(d)
        w = size * ((x1 - x0) / (y1 - y0) if stalk == 'bottom' else (y1 - y0) / (x1 - x0))
        tint = shade * r.uniform(0.8, 1.15)
        col = (tint * r.uniform(0.85, 1.1) * hue[0], tint * hue[1], tint * r.uniform(0.75, 1.0) * hue[2], 1)
        if dye:
            self.dyed = True; ends = r.choice(dye); g = shade * r.uniform(0.8, 1.2)
        fold, droop = r.uniform(0.15, 0.5), r.uniform(0.1, 0.45)
        at = lambda u, t: Vector(base) + d * size * t + side * w * (u - 0.5) + n * (abs(u - 0.5) * w * fold * 2 - droop * size * t * t)
        tex = (lambda u, t: (x0 + (x1 - x0) * u, 1 - (y1 + (y0 - y1) * t))) if stalk == 'bottom' else (lambda u, t: (x1 + (x0 - x1) * t, 1 - (y0 + (y1 - y0) * u)))
        for u0 in (0, 0.5):
            for k in range(4):
                q = ((u0, k / 4), (u0 + 0.5, k / 4), (u0 + 0.5, (k + 1) / 4), (u0, (k + 1) / 4))
                self.quad([at(*p) for p in q], [tex(*p) for p in q], (*(g * (a + (b - a) * k / 3) for a, b in zip(*ends)), 1) if dye else col)

    def petal(self, at, ang, length, width, color, lift=0.3):
        """One rounded petal in plain colour, narrow where it is attached."""
        d, s = Vector((math.sin(ang), math.cos(ang), lift)).normalized(), Vector((math.cos(ang), -math.sin(ang), 0))
        shape = ((0, 0.22), (0.35, 0.8), (0.65, 1.0), (0.88, 0.78), (1.0, 0.34))
        for (t0, w0), (t1, w1) in zip(shape, shape[1:]):
            g = 0.86 + 0.14 * t1
            self.quad([at + d * length * t0 - s * width * w0 / 2, at + d * length * t0 + s * width * w0 / 2, at + d * length * t1 + s * width * w1 / 2, at + d * length * t1 - s * width * w1 / 2], [(0, 0)] * 4, (*(v * g for v in color), 0))

    def stick(self, a, b, ra, rb, color):
        a, b = Vector(a), Vector(b)
        s = (b - a).cross(Vector((0, 0, 1))).normalized()
        up = Vector((0, 0, 1))
        for k in range(2):
            off = [(-1, 0, 0, 0.8)[k], 0]
            self.quad([a - s * ra * (1 - k) + up * ra * k * 0.8, a + up * ra * 0.8 * (1 - k) + s * ra * k, b + up * rb * 0.8 * (1 - k) + s * rb * k, b - s * rb * (1 - k) + up * rb * k * 0.8], [(0, 0)] * 4, (*color, 0))

    def snow(self, at, r, q, flat=0.6):
        """A small heap of snow lying on the twig, seen from above: a lumpy dome."""
        n, ph = 22, [q.uniform(0, 6.28) for _ in range(3)]
        rim = [1 + 0.12 * math.sin(2 * a + ph[0]) + 0.08 * math.sin(3 * a + ph[1]) + 0.05 * math.sin(5 * a + ph[2]) for a in (2 * math.pi * k / n for k in range(n + 1))]
        rim[-1] = rim[0]
        stretch, turn = q.uniform(0.75, 1.3), q.uniform(0, 3.14)
        def pt(k, u):
            a = 2 * math.pi * k / n
            x, y = math.cos(a) * r * rim[k] * u * stretch, math.sin(a) * r * rim[k] * u / stretch
            return Vector(at) + Vector((x * math.cos(turn) - y * math.sin(turn), x * math.sin(turn) + y * math.cos(turn), 0.03 + r * flat * math.sqrt(max(0, 1 - u * u))))
        g = q.uniform(0.94, 1.03)
        for u0, u1 in ((0, 0.45), (0.45, 0.8), (0.8, 1.0)):
            for k in range(n): self.quad([pt(k, u0), pt(k, u1), pt(k + 1, u1), pt(k + 1, u0)], [(0, 0)] * 4, (*(v * g for v in SNOW), 0))

    def rime(self, pts, widths, q):
        """Snow lying along a bare twig: long runs, a hair to one side of it, with short gaps."""
        side, on = q.choice((-1, 1)), q.random() < 0.6
        for a, b, w in zip(pts, pts[1:], widths):
            for k in range(3):
                if q.random() < (0.14 if on else 0.22): on = not on
                if not on: continue
                p0, p1 = a.lerp(b, k / 3), a.lerp(b, (k + 1.08) / 3)
                off = (p1 - p0).cross(Vector((0, 0, 1))).normalized() * side * w * 0.38 + Vector((0, 0, w * 2 + 0.002))
                self.stick(p0 + off, p1 + off, w * q.uniform(0.62, 0.85), w * q.uniform(0.62, 0.85), SNOW)

    def object(self):
        me = bpy.data.meshes.new('twig'); me.from_pydata(self.v, [], self.f)
        me.uv_layers.new(name='UVMap').data.foreach_set('uv', np.array(self.uv, np.float32).ravel())
        me.color_attributes.new('Color', 'FLOAT_COLOR', 'CORNER').data.foreach_set('color', np.array(self.c, np.float32).ravel())
        ob = bpy.data.objects.new('twig', me); bpy.context.scene.collection.objects.link(ob)
        return ob


def broad_twig(seed, photo='shrub_01', leaf=(0.058, 0.09), size=0.62, spread=1.0, wood=(0.10, 0.075, 0.05), tint=(1, 1, 1), droop=0.0, dye=None, gaps=0.0):
    r, t, s = random.Random(seed), Twig(photo), size

    def shoot(base, ang, length, n, depth):
        p, a = Vector(base), ang
        step = length / n
        for i in range(n):
            a += r.uniform(-0.12, 0.12) - a * 0.05
            q = p + Vector((math.sin(a), math.cos(a), r.uniform(-0.05, 0.12))) * step
            k = 1 - i / n
            t.stick(p, q, 0.0032 * (0.4 + k) * depth, 0.0032 * (0.4 + k * 0.9) * depth, wood)
            side = 1 if i % 2 else -1
            if (i > 0 or depth < 2) and not (gaps and r.random() < gaps):
                la = a + side * r.uniform(0.7, 1.25) * (1 + droop)
                t.leaf(q, (math.sin(la), math.cos(la), r.uniform(-0.25, 0.5)), r.uniform(*leaf), r, 0.72 + 0.35 * r.random(), tint, dye)
            if depth == 2 and 0 < i < n - 1: shoot(q, a + side * r.uniform(0.55, 0.95) * spread, length * (0.34 + 0.22 * k), max(3, int(n * 0.45)), 1)
            p = q
        for d in (-0.35, 0.05, 0.4): t.leaf(p, (math.sin(a + d), math.cos(a + d), r.uniform(0, 0.4)), r.uniform(*leaf) * 0.95, r, 0.95, tint, dye)
    shoot((0, 0.004, 0), r.uniform(-0.08, 0.08), s * 0.72, 12, 2)
    return t


def blossom_twig(seed, size=0.60):
    """Wild cherry in flower: white, faintly pink bunches along every shoot, the first small bronze leaves between them."""
    r, t = random.Random(seed), Twig()

    def flower(at, s):
        turn, tilt = r.uniform(0, 6.28), Vector((r.uniform(-0.3, 0.3), r.uniform(-0.3, 0.3), 0)) * s
        pink = r.uniform(0.0, 1.0) ** 2; white = (0.86, 0.80 - 0.13 * pink, 0.82 - 0.06 * pink)
        for k in range(5): t.petal(at, turn + k * 1.2566 + r.uniform(-0.1, 0.1), s * r.uniform(0.48, 0.56), s * 0.46, tuple(v * r.uniform(0.9, 1.03) for v in white), r.uniform(0.1, 0.6))
        for k in range(7):
            a = turn + k * 0.9; e = at + Vector((math.sin(a) * s * 0.17, math.cos(a) * s * 0.17, s * 0.3))
            t.stick(at + Vector((0, 0, s * 0.1)) + tilt * 0.2, e, s * 0.012, s * 0.03, (0.62, 0.42, 0.16))
        t.stick(at + Vector((0, -s * 0.07, s * 0.12)), at + Vector((0, s * 0.07, s * 0.12)), s * 0.07, s * 0.07, (0.50, 0.30, 0.20))

    def bunch(at, a):
        for _ in range(r.randint(4, 7)):
            b = a + r.uniform(-1.5, 1.5); reach = r.uniform(0.012, 0.042)
            c = at + Vector((math.sin(b) * reach, math.cos(b) * reach, r.uniform(0.0, 0.05)))
            t.stick(at, c, 0.0009, 0.0009, (0.17, 0.20, 0.06)); flower(c, r.uniform(0.026, 0.034))
        if r.random() < 0.55:
            b = a + r.uniform(-0.9, 0.9); t.leaf(at, (math.sin(b), math.cos(b), 0.5), r.uniform(0.022, 0.036), r, 0.9, (1.6, 0.85, 0.9))

    def shoot(base, ang, length, n, depth):
        p, a = Vector(base), ang
        for i in range(n):
            a += r.uniform(-0.12, 0.12) - a * 0.04
            q = p + Vector((math.sin(a), math.cos(a), r.uniform(-0.04, 0.08))) * length / n; k = 1 - i / n
            t.stick(p, q, 0.0030 * (0.45 + k) * depth ** 0.8, 0.0030 * (0.45 + 0.9 * k) * depth ** 0.8, (0.085, 0.055, 0.045))
            side = 1 if i % 2 else -1
            if depth > 1 and 0 < i < n - 1: shoot(q, a + side * r.uniform(0.5, 0.9), length * (0.30 + 0.24 * k), max(3, int(n * 0.5)), depth - 1)
            if i > 0 and r.random() < 0.8: bunch(q, a + side * 1.1)
            p = q
        bunch(p, a)
    shoot((0, 0.004, 0), r.uniform(-0.08, 0.08), size * 0.72, 10, 2)
    return t


def loose():
    """What lies on the ground, four to a tile. Autumn: four single leaves. Spring: three sprinklings of petals and one petal by itself."""
    r, t = random.Random(12), Twig()
    for k in range(4):
        x, y = (k % 2) * 0.1 - 0.05, (k // 2) * 0.1
        # These the page shows as they are.
        if SEASON['now'] == 'autumn': t.leaf((x + 0.004, y + 0.008, 0), (r.uniform(-0.12, 0.12), 1, 0.1), 0.082, r, 1.0, dye=[tuple(tuple(v * g for v, g in zip(c, GREENED)) for c in (OAK, BEECH, BIRCH, OAK)[k][(1, 0, 1, 2)[k]])])
        elif k == 3: t.petal(Vector((x, y + 0.008, 0)), 0, 0.084, 0.072, (0.88, 0.78, 0.81), 0.1)
        else:
            for _ in range((9, 13, 6)[k]):
                a = r.uniform(0, 6.28); d = 0.036 * math.sqrt(r.random()); pink = r.random()
                t.petal(Vector((x + math.cos(a) * d, y + 0.05 + math.sin(a) * d, r.uniform(0, 0.004))), r.uniform(0, 6.28), r.uniform(0.009, 0.0125), r.uniform(0.007, 0.010), (0.88, 0.82 - 0.12 * pink, 0.84 - 0.07 * pink), 0.2)
    return t


def bare_twig(seed, size=0.62, spread=1.0, wood=(0.085, 0.062, 0.048), fine=1.0, droop=0.0):
    """The same branching as broad_twig in winter: three orders of twigs, buds at the tips, snow lying along them."""
    r, t = random.Random(seed), Twig()

    def shoot(base, ang, length, n, depth):
        p, a, pts, widths = Vector(base), ang, [Vector(base)], []
        for i in range(n):
            a += r.uniform(-0.15, 0.15) - a * 0.03
            q = p + Vector((math.sin(a), math.cos(a), r.uniform(-0.05, 0.1))) * length / n
            k = 1 - i / n
            w = 0.0017 * fine * (0.55 + k * 0.75) * depth ** 0.85
            g = r.uniform(0.8, 1.2)
            t.stick(p, q, w * 1.05, w, tuple(v * g for v in wood))
            pts.append(q); widths.append(w)
            side = 1 if i % 2 else -1
            if depth > 1 and i > 0: shoot(q, a + side * r.uniform(0.45, 0.95) * spread, length * (0.25 + 0.30 * k) * (1.0 if depth == 3 else 0.85), max(4, int(n * 0.62)), depth - 1)
            elif depth == 1: t.stick(q, q + Vector((math.sin(a + side * 0.7), math.cos(a + side * 0.7), 0.1)) * r.uniform(0.006, 0.02), 0.0015 * fine, 0.0010 * fine, tuple(v * 1.2 for v in wood))
            p = q
        t.rime(pts, widths, r)
        t.stick(p, p + Vector((math.sin(a), math.cos(a), 0)) * 0.011, 0.0022 * fine, 0.0009 * fine, tuple(v * 1.5 for v in wood))
    shoot((0, 0.004, 0), r.uniform(-0.08, 0.08), size * 0.76, 14, 3)
    return t


def laden(make, seed, thick, reach=0.86, start=0.0):
    """A needle twig with snow lying along every shoot; the needles stick out of it on both sides and at the tips."""
    t, r = make(seed), random.Random(seed * 7 + 1)
    for axis in t.axes:
        length = sum((b - a).length for a, b in zip(axis, axis[1:])); at, ph = 0.0, r.uniform(0, 50)
        heavy = thick * min(1.0, 0.55 + length * 1.2)
        for a, b in zip(axis, axis[1:]):
            step = (b - a).length; n = max(1, round(step / 0.006))
            for k in range(n):
                u = (at + step * k / n) / length
                load = 0.5 + 0.9 * noise.noise(Vector((ph + u * length * 22, seed, 0)))
                if u < start or u > reach or load < 0.18: continue
                p = a.lerp(b, k / n)
                t.snow((p.x + r.uniform(-1, 1) * heavy * 0.35, p.y, r.uniform(0, 0.01)), heavy * (0.45 + 0.65 * load) * r.uniform(0.7, 1.15) * (1 - 0.45 * u), r)
            at += step
    return t


def needle_twig(seed):
    r, t = random.Random(seed), Twig()

    def shoot(base, ang, length, depth):
        p, a = Vector(base), ang
        n = max(4, int(length / 0.02))
        t.axes.append([p]); axis = t.axes[-1]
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
            p = q; axis.append(p)
    shoot((0, 0.004, 0), 0, 0.80 * 0.96, 1)
    return t


def pine_twig(seed):
    """Bottle-brush shoots of long paired needles."""
    r, t = random.Random(seed), Twig()

    def brush(base, ang, length):
        p, a = Vector(base), ang
        n = int(length / 0.012)
        t.axes.append([p]); axis = t.axes[-1]
        for i in range(n):
            a += r.uniform(-0.03, 0.03)
            q = p + Vector((math.sin(a), math.cos(a), 0)) * length / n
            k = i / n
            t.stick(p, q, 0.0045 - 0.002 * k, 0.0044 - 0.002 * k, (0.16, 0.10, 0.055))
            if k > 0.25:
                for _ in range(16):
                    na = a + r.uniform(-1.15, 1.15) * (1.1 - 0.5 * k)
                    ln = r.uniform(0.07, 0.11)
                    g = r.uniform(0.7, 1.3)
                    t.stick(p, p + Vector((math.sin(na), math.cos(na), r.uniform(-0.3, 0.8))) * ln, 0.0012, 0.0006, (0.075 * g, 0.115 * g, 0.04 * g))
            p = q; axis.append(p)
        return p
    brush((0, 0.004, 0), 0, 0.62)
    for y, a, l in ((0.14, 0.75, 0.36), (0.17, -0.7, 0.38), (0.30, 0.6, 0.30), (0.33, -0.62, 0.28)): brush((0, y, 0), a + r.uniform(-0.1, 0.1), l)
    return t


def fern_frond(seed):
    """Triangular frond; clear gaps between the side leaves, each cut into small lobes."""
    r, t = random.Random(seed), Twig()
    n = 19
    green = (lambda g: (0.34 * g, 0.36 * g * (g - 0.35), 0.045 * g)) if SEASON['now'] == 'autumn' else lambda g: (0.085 * g, 0.155 * g, 0.035 * g)
    bend = lambda k: 0.05 * math.sin(k * 2.4)
    for i in range(n * 2):
        k0, k1 = i / n / 2, (i + 1) / n / 2
        t.stick((bend(k0), 0.79 * k0, 0), (bend(k1), 0.79 * k1, 0), 0.0045 * (1 - k0) + 0.001, 0.0045 * (1 - k1) + 0.001, (0.14, 0.13, 0.05))
    for i in range(n):
        k = 0.16 + 0.82 * (i / n) ** 0.92
        ln = 0.27 * min(1, (k - 0.06) * 5) * (1 - k) ** 0.75 + 0.012
        for side in (-1, 1):
            y = 0.79 * k + (0.008 if side > 0 else 0)
            a = side * (1.32 - 0.55 * k) + r.uniform(-0.05, 0.05)
            m = max(4, int(ln / 0.0125))
            tip = Vector((bend(k), y, 0))
            for j in range(m):
                u = (j + 1) / m
                c = Vector((bend(k), y, 0)) + Vector((math.sin(a), math.cos(a) + 0.18 * u, 0)) * ln * u
                w = 0.019 * (1 - u) ** 0.7 * (0.35 + 0.65 * min(1, ln * 6)) + 0.003
                for s2 in (-1, 1):
                    la = a + s2 * 1.0
                    t.stick(c, c + Vector((math.sin(la), math.cos(la), r.uniform(0, 0.5))) * w, 0.0052, 0.0024, green(r.uniform(0.8, 1.2)))
                t.stick(tip, c, 0.0016, 0.0013, (0.10, 0.13, 0.04)); tip = c
    return t


def flower_heads():
    """Four heads: two photographed buttercups, a daisy, a lilac scabious. Bottom middle: plain stem green."""
    r, t = random.Random(4), Twig('celandine_01')
    for k, (cx, cy) in enumerate(((0.25, 0.75), (0.75, 0.75))):
        x0, y0, x1, y1, _ = PHOTO['celandine_01'][k]
        t.quad([Vector((cx + sx * 0.2, cy + sy * 0.2, 0)) for sx, sy in ((-1, -1), (1, -1), (1, 1), (-1, 1))], [(x0, 1 - y1), (x1, 1 - y1), (x1, 1 - y0), (x0, 1 - y0)], (1.25, 1.2, 1, 1))
    def ring(cx, cy, n, r0, r1, w, color, z):
        for i in range(n):
            a = 2 * math.pi * (i + r.uniform(-0.2, 0.2)) / n
            d, s = Vector((math.cos(a), math.sin(a), 0)), Vector((-math.sin(a), math.cos(a), 0))
            g = r.uniform(0.85, 1.05); c = (*[v * g for v in color], 0)
            at = Vector((cx, cy, z))
            t.quad([at + d * r0 - s * w * 0.4, at + d * r0 + s * w * 0.4, at + d * r1 * 0.75 + s * w, at + d * r1 * 0.75 - s * w], [(0, 0)] * 4, c)
            t.quad([at + d * r1 * 0.75 - s * w, at + d * r1 * 0.75 + s * w, at + d * r1 + s * w * 0.45, at + d * r1 - s * w * 0.45], [(0, 0)] * 4, c)
    ring(0.25, 0.27, 21, 0.03, 0.19, 0.017, (0.86, 0.86, 0.82), 0)
    ring(0.25, 0.27, 14, 0.0, 0.055, 0.011, (0.80, 0.52, 0.04), 0.01)
    ring(0.75, 0.27, 17, 0.05, 0.19, 0.026, (0.42, 0.30, 0.66), 0)
    ring(0.75, 0.27, 13, 0.0, 0.11, 0.018, (0.55, 0.42, 0.76), 0.01)
    t.stick((0.4, 0.03, 0), (0.6, 0.03, 0), 0.03, 0.03, (0.11, 0.17, 0.045))
    return t


def reed_clump(seed):
    """1.7 m of reeds and a few bulrushes, seen from the side."""
    r, t = random.Random(seed), Twig()
    for i in range(46):
        x = r.gauss(0, 0.17); h = r.uniform(0.7, 1.55); lean = x * 0.55 + r.uniform(-0.12, 0.12)
        g = r.uniform(0.75, 1.2); c = (0.12 * g, 0.175 * g, 0.045 * g) if r.random() > {'summer': 0.18, 'spring': 0.45, 'autumn': 0.72, 'winter': 1}[SEASON['now']] else (0.36 * g, 0.29 * g, 0.13 * g)
        if winter(): h *= 0.62 + 0.38 * r.random(); lean *= 1.6; c = (0.33 * g, 0.255 * g, 0.135 * g)
        p = Vector((x, 0, 0)); w = r.uniform(0.006, 0.0095); bend = r.uniform(0.2, 1.0)
        for k in range(7):
            u = (k + 1) / 7
            q = Vector((x + lean * u * u * (1 + bend * u), h * u * (1 - 0.10 * bend * u * u), r.uniform(0, 0.1)))
            t.stick(p, q, w * (1 - 0.9 * (k / 7) ** 2), w * (1 - 0.9 * u ** 2), tuple(v * (0.55 + 0.45 * u) for v in c)); p = q
    for i in range(6):
        x = r.gauss(0, 0.15); h = r.uniform(1.15, 1.6); lean = x * 0.3
        t.stick((x, 0, 0.12), (x + lean, h, 0.12), 0.004, 0.0035, (0.30, 0.23, 0.12) if winter() else (0.16, 0.19, 0.07))
        t.stick((x + lean * 0.88, h * 0.86, 0.13), (x + lean * 0.97, h * 0.96, 0.13), 0.013, 0.012, (0.10, 0.052, 0.022))
        if winter(): t.snow((x + lean * 0.97, h * 0.975, 0.14), 0.017, r)
    return t


# Autumn leaves as (colour at the stalk, colour at the tip). The page still lays its summer green over every leaf: take that out beforehand.
GREENED = (0.74, 0.81, 0.51)
def _dyes(*pairs): return [tuple(tuple(v / g for v, g in zip(c, GREENED)) for c in p) for p in pairs]
OAK = _dyes(((.34, .17, .030), (.40, .12, .020)), ((.42, .20, .030), (.47, .15, .020)), ((.24, .10, .030), (.30, .10, .025)), ((.22, .20, .035), (.38, .20, .030)))
BEECH = _dyes(((.46, .27, .040), (.42, .19, .030)), ((.50, .34, .050), (.50, .25, .035)), ((.30, .26, .040), (.46, .28, .040)), ((.34, .16, .040), (.36, .15, .035)))
BIRCH = _dyes(((.56, .42, .045), (.60, .42, .040)), ((.50, .42, .050), (.58, .40, .035)), ((.36, .36, .050), (.52, .42, .045)), ((.48, .30, .040), (.50, .28, .030)))

# tile -> what it shows and how many metres of it
CARDS = [
    (lambda: broad_twig(3), 0.62), (lambda: broad_twig(8), 0.62),
    (lambda: broad_twig(21, 'tree_small_02', (0.075, 0.105), 0.66, 1.05), 0.66), (lambda: broad_twig(26, 'tree_small_02', (0.075, 0.105), 0.66, 1.05), 0.66),
    (lambda: broad_twig(31, 'shrub_01', (0.036, 0.055), 0.56, 0.75, (0.07, 0.05, 0.04), (1.12, 1.05, 0.8), 0.3), 0.56), (lambda: broad_twig(37, 'shrub_01', (0.036, 0.055), 0.56, 0.75, (0.07, 0.05, 0.04), (1.12, 1.05, 0.8), 0.3), 0.56),
    (lambda: needle_twig(2), 0.80), (lambda: needle_twig(5), 0.80),
    (lambda: pine_twig(1), 0.74), (lambda: pine_twig(6), 0.74),
    (lambda: fern_frond(1), 0.82), (flower_heads, 1.0), (lambda: reed_clump(5), 1.7), (lambda: reed_clump(9), 1.7),
]
# The same tiles in winter. Ferns and flowers lie under the snow: their tiles are not used.
WINTER = [
    (lambda: bare_twig(3, 0.62, 1.05), 0.62), (lambda: bare_twig(8, 0.62, 1.05), 0.62),
    (lambda: bare_twig(21, 0.66, 0.9, (0.10, 0.075, 0.06), 0.95), 0.66), (lambda: bare_twig(26, 0.66, 0.9, (0.10, 0.075, 0.06), 0.95), 0.66),
    (lambda: bare_twig(31, 0.56, 0.7, (0.075, 0.045, 0.045), 0.75, 0.3), 0.56), (lambda: bare_twig(37, 0.56, 0.7, (0.075, 0.045, 0.045), 0.75, 0.3), 0.56),
    (lambda: laden(needle_twig, 2, 0.0135), 0.80), (lambda: laden(needle_twig, 5, 0.0135), 0.80),
    (lambda: laden(pine_twig, 1, 0.030, 0.84, 0.32), 0.74), (lambda: laden(pine_twig, 6, 0.030, 0.84, 0.32), 0.74),
    None, None, (lambda: reed_clump(5), 1.7), (lambda: reed_clump(9), 1.7),
]
AUTUMN = [
    *[((lambda n=n: broad_twig(n, dye=OAK, gaps=0.14)), 0.62) for n in (3, 8)],
    *[((lambda n=n: broad_twig(n, 'tree_small_02', (0.075, 0.105), 0.66, 1.05, dye=BEECH, gaps=0.10)), 0.66) for n in (21, 26)],
    *[((lambda n=n: broad_twig(n, 'shrub_01', (0.036, 0.055), 0.56, 0.75, (0.07, 0.05, 0.04), droop=0.3, dye=BIRCH, gaps=0.22)), 0.56) for n in (31, 37)],
    *CARDS[6:11], None, *CARDS[12:14], None, (loose, 0.2),
]
# Young leaves: smaller, paler, and the twigs show between them. Tile 14 is the flowering cherry.
SPRING = [
    *[((lambda n=n: broad_twig(n, leaf=(0.036, 0.062), tint=(1.45, 1.22, 1.1), gaps=0.10)), 0.62) for n in (3, 8)],
    *[((lambda n=n: broad_twig(n, 'tree_small_02', (0.048, 0.076), 0.66, 1.05, tint=(2.2, 1.9, 1.0), gaps=0.08)), 0.66) for n in (21, 26)],
    *[((lambda n=n: broad_twig(n, 'shrub_01', (0.022, 0.040), 0.56, 0.75, (0.07, 0.05, 0.04), (1.40, 1.24, 0.9), 0.3, gaps=0.10)), 0.56) for n in (31, 37)],
    *CARDS[6:14], (lambda: blossom_twig(4), 0.60), (loose, 0.2),
]
SHEETS = {'spring': SPRING, 'summer': CARDS, 'autumn': AUTUMN, 'winter': WINTER}
TILES = {'oak': (0, 1), 'beech': (2, 3), 'birch': (4, 5), 'spruce': (6, 7), 'pine': (8, 9), 'fern': (10, 10), 'flower': (11, 11), 'reed': (12, 13)}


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
    s.render.filepath = path('build/plants', SEASON['now'], file)
    bpy.ops.render.render(write_still=True)


def make_cards(only=()):
    os.makedirs(path('build/plants', SEASON['now']), exist_ok=True)
    bpy.context.scene.cycles.samples = 32
    for i, entry in enumerate(SHEETS[SEASON['now']]):
        if not entry or only and str(i) not in only: continue
        make, size = entry
        twig = make(); ob = twig.object()
        c = ortho(size, 0, 1024); c.location = (size / 2 if make is flower_heads else 0, size / 2, 3)
        for k in ('color', 'normal'):
            ob.data.materials.clear(); ob.data.materials.append(leaf_material(k, twig.photo, twig.dyed))
            shoot_picture(f'card{i}_{k}.png', raw=k == 'normal')
        bpy.data.objects.remove(ob, do_unlink=True); bpy.data.objects.remove(c, do_unlink=True)


# ------------------------------------------------------------- trees

class Mesh:
    def __init__(self): self.v, self.n, self.uv, self.c, self.f = [], [], [], [], []


def bough(mesh, pts, radii, segs, sway, kind=0.5):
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
            mesh.v.append(p + n * radii[i]); mesh.n.append(n); mesh.uv.append((turns * 0.5 * k / segs, length)); mesh.c.append((sway(p), kind, 1))
    for i in range(len(pts) - 1):
        for k in range(segs):
            a = base + i * (segs + 1) + k
            mesh.f.append((a, a + 1, a + segs + 2, a + segs + 1))


FINE = {'on': False}     # for the flat pictures: every twig becomes a spray of smaller ones, or crowns look daubed from afar


def card(mesh, at, along, normal, size, tile, centre, crown, r, sway, rows=2, curl=None):
    """One bent twig picture. Shading normals lean outward from the crown so the tree reads as a volume."""
    if FINE['on']:
        # The tree's own dice roll as often as for the model, so both have the same shape.
        if curl is None: curl = r.uniform(0.1, 0.35)
        own = random.Random(r.random()); FINE['on'] = False
        loose = 0.8 if tile < 6 else 0.45      # needles keep to their bough
        for k in range(4):
            turn = Vector((own.uniform(-1, 1), own.uniform(-0.75, 0.75), own.uniform(-1, 1))) * loose
            spot = at + along.normalized() * size * own.uniform(0.0, 0.62) + turn * size * 0.30
            card(mesh, spot, along.normalized() + turn * 0.8, normal + turn * 0.5, size * own.uniform(0.38, 0.56), tile, centre, crown, own, sway, rows, curl)
        FINE['on'] = True
        return
    along = along.normalized(); side = along.cross(normal).normalized(); normal = side.cross(along)
    base = len(mesh.v)
    u0, v0 = (tile % SHEET) / SHEET, 1 - (tile // SHEET + 1) / SHEET
    curl, hue = r.uniform(0.1, 0.35) if curl is None else curl, r.random()
    for j in range(rows + 1):
        t = j / rows
        for i in (0, 1):
            p = at + along * size * (t - 0.03) + side * size * (i - 0.5) - normal * (curl * size * t * t)
            out = Vector(((p.x - centre.x) / crown.x, (p.y - centre.y) / crown.y, (p.z - centre.z) / crown.z))
            depth = min(1, out.length)
            n = (out.normalized() * 0.75 + normal * 0.45 + Vector((0, 0.15, 0))).normalized()
            mesh.v.append(p); mesh.n.append(n); mesh.uv.append((u0 + (0.008 + 0.984 * i) / SHEET, v0 + (0.008 + 0.984 * t) / SHEET))
            mesh.c.append((sway(p) * (0.7 + 0.3 * t), hue, 0.25 + 0.75 * depth ** 1.6))
    for j in range(rows):
        a = base + j * 2
        mesh.f.append((a, a + 1, a + 3, a + 2))


def broad_tree(seed, height, spread, lod, tiles, base=0.24, trunk=0.155, leaf=1.0, rise=0.28, droop=0.0, lumpy=0.35, boughs=30, bark_kind=0.5):
    """Trunk, spiralling boughs whose reach follows the crown's outline, twigs, cards. `lumpy` breaks the outline into masses."""
    r = random.Random(seed)
    bark, leaves = Mesh(), Mesh()
    mid = (base * 0.8 + 1) / 2
    centre, crown = Vector((0, height * mid, 0)), Vector((spread, height * (1 - mid) * 1.05, spread))
    sway = lambda p: min(1, max(0, (p.y - 1) / height)) ** 1.5
    lean = Vector((r.uniform(-0.4, 0.4), 0, r.uniform(-0.4, 0.4)))
    spine = [Vector((lean.x * t * t * 2 + 0.12 * math.sin(t * 5 + seed), height * 0.93 * t - 0.25 * (t == 0), lean.z * t * t * 2 + 0.12 * math.cos(t * 4 + seed))) for t in np.linspace(0, 1, 13)]
    rad = [trunk * (1 - t) ** 0.75 + 0.012 + (trunk * 0.45 * (1 - t * 12) if t < 1 / 12 else 0) for t in np.linspace(0, 1, 13)]
    bough(bark, spine, rad, 12 if lod == 0 else 6, sway, bark_kind)
    at = lambda t: spine[min(11, int(t * 12))].lerp(spine[min(12, int(t * 12) + 1)], t * 12 - int(t * 12))
    for i in range(boughs):
        t = base + (0.98 - base) * (i + r.random() * 0.6) / boughs
        a = i * 2.399 + r.uniform(-0.35, 0.35)
        p0 = at(min(t, 0.99))
        k = (t - base) / (1 - base)
        mass = 1 + lumpy * noise.noise(Vector((math.cos(a) * 1.3 + seed, k * 3.1, math.sin(a) * 1.3))) * 2
        reach = spread * max(0.18, math.sin(math.pi * min(0.97, max(0.10, k)) ** 0.85)) * r.uniform(0.85, 1.1) * mass
        pts, p = [], p0.copy()
        d = Vector((math.cos(a), rise + 0.9 * k, math.sin(a))).normalized()
        steps = 6
        for j in range(steps + 1):
            pts.append(p.copy())
            d = (d + Vector((r.uniform(-0.16, 0.16), 0.05 - (0.10 + droop * 0.25) * (j / steps) * (1.2 - k), r.uniform(-0.16, 0.16)))).normalized()
            p += d * reach / steps
        r0 = (trunk * 0.35 * (1 - t) + 0.014) * (0.7 + 0.3 * reach / spread)
        if lod == 0 or i % 2 == 0: bough(bark, pts, [r0 * (1 - 0.85 * j / steps) for j in range(steps + 1)], 6 if lod == 0 else 4, sway, bark_kind if bark_kind > 0.7 and k < 0.3 else 0.5)
        n2 = max(4, round(9 * min(1.15, reach / spread)))
        for j in range(n2):
            tt = 0.28 + 0.72 * (j + r.random() * 0.5) / n2
            q = min(steps - 1, int(tt * steps)); b0 = pts[q].lerp(pts[q + 1], tt * steps - q)
            main = (pts[q + 1] - pts[q]).normalized()
            sd = main.cross(Vector((0, 1, 0))).normalized() * (1 if j % 2 else -1)
            d2 = (main * r.uniform(0.35, 0.9) + sd * r.uniform(0.6, 1.0) + Vector((0, r.uniform(-0.15, 0.55) - droop, 0))).normalized()
            l2 = (0.35 + 0.75 * (1 - tt)) * reach * 0.42 + 0.25
            tip = [b0]
            for m in range(3): tip.append(tip[-1] + (d2 + Vector((r.uniform(-0.2, 0.2), r.uniform(-0.12, 0.2) - (0.05 + droop * 0.4) * m, r.uniform(-0.2, 0.2)))).normalized() * l2 / 3)
            if lod == 0: bough(bark, tip, [0.011, 0.008, 0.005, 0.002], 3, sway)
            nc = 10 if lod == 0 else 4
            for m in range(nc):
                u = (m + r.random()) / nc
                g = min(2, int(u * 3)); c0 = tip[g].lerp(tip[g + 1], u * 3 - g)
                along = (d2 * r.uniform(0.3, 1.0) + Vector((r.uniform(-0.9, 0.9), r.uniform(-0.45, 0.6) - droop * 1.3, r.uniform(-0.9, 0.9)))).normalized()
                nrm = (Vector((r.uniform(-0.6, 0.6), 1.0, r.uniform(-0.6, 0.6))) + (c0 - centre).normalized() * 0.5).normalized()
                card(leaves, c0, along, nrm, leaf * r.uniform(0.44, 0.66) * (1 if lod == 0 else 1.62), tiles[r.randrange(2)], centre, crown, r, sway)
    return bark, leaves


def spruce(seed, height, spread, lod, tiles, tidy=1.0):
    r = random.Random(seed)
    bark, leaf = Mesh(), Mesh()
    centre, crown = Vector((0, height * 0.42, 0)), Vector((spread, height * 0.6, spread))
    sway = lambda p: min(1, max(0, (p.y - 1) / height)) ** 1.6
    spine = [Vector((0.05 * math.sin(t * 4 + seed), height * t - 0.25 * (t == 0), 0.05 * math.cos(t * 3 + seed))) for t in np.linspace(0, 1, 11)]
    bough(bark, spine, [0.15 * (1 - t) ** 0.9 + 0.008 for t in np.linspace(0, 1, 11)], 10 if lod == 0 else 5, sway, 0.3)
    whorls = 34
    for w in range(whorls):
        t = 0.10 + 0.885 * (w / whorls)
        y = height * t
        reach0 = spread * (1 - t) ** 0.82 * (0.55 + 0.45 * min(1, (t - 0.06) * 7)) + 0.16
        n = 6 if t < 0.8 else 5
        for i in range(n):
            a = w * 1.1 + i * 2 * math.pi / n + r.uniform(-0.25, 0.25)
            # Gaps and overlong branches: no two sides alike.
            reach = reach0 * r.uniform(1 - 0.32 * tidy, 1.12) * (1 + 0.22 * tidy * noise.noise(Vector((math.cos(a) + seed, t * 6, math.sin(a)))) * 2)
            if r.random() < 0.05 * tidy: continue
            pts = []
            for j in range(5):
                q = j / 4
                pts.append(Vector((math.cos(a) * reach * q, y + r.uniform(-0.05, 0.05) - reach * (0.36 * q - 0.24 * q * q) * (1.2 - t) + 0.32 * reach * q * t, math.sin(a) * reach * q)))
            if lod == 0 and reach > 0.5: bough(bark, pts, [0.022 * (1 - 0.8 * j / 4) * (1.1 - t) + 0.004 for j in range(5)], 3, sway, 0.3)
            nc = max(2, int(reach / (0.17 if lod == 0 else 0.42)))
            for m in range(nc):
                u = (m + 0.7) / nc
                g = min(3, int(u * 4)); c0 = pts[g].lerp(pts[g + 1], u * 4 - g)
                main = (pts[g + 1] - pts[g]).normalized()
                sd = Vector((-math.sin(a), 0, math.cos(a))) * (1 if m % 2 else -1)
                along = main * (1.0 if m == nc - 1 else r.uniform(0.6, 0.95)) + sd * (0 if m == nc - 1 else r.uniform(0.45, 0.95)) + Vector((0, r.uniform(-0.32, 0.04), 0))
                size = (0.42 + 0.34 * min(1, reach)) * r.uniform(0.85, 1.1) * (1 if lod == 0 else 1.5)
                card(leaf, c0, along, Vector((r.uniform(-0.3, 0.3), 1, r.uniform(-0.3, 0.3))), size, tiles[r.randrange(2)], centre, crown, r, sway)
    return bark, leaf


def pine(seed, height, spread, lod, tiles):
    """Tall bare reddish trunk; needles in cushions at the ends of crooked boughs."""
    r = random.Random(seed)
    bark, leaf = Mesh(), Mesh()
    base = r.uniform(0.40, 0.52)
    centre, crown = Vector((0, height * (base + 1) / 2, 0)), Vector((spread, height * (1 - base) * 0.6, spread))
    sway = lambda p: min(1, max(0, (p.y - 1) / height)) ** 1.6
    bend = r.uniform(0, 6.28)
    spine = [Vector((0.35 * math.cos(bend) * math.sin(t * 2.6), height * 0.96 * t - 0.25 * (t == 0), 0.35 * math.sin(bend) * math.sin(t * 2.6))) for t in np.linspace(0, 1, 13)]
    bough(bark, spine, [0.17 * (1 - t) ** 0.7 + 0.012 + (0.06 * (1 - t * 12) if t < 1 / 12 else 0) for t in np.linspace(0, 1, 13)], 12 if lod == 0 else 6, sway, 0.0)
    at = lambda t: spine[min(11, int(t * 12))].lerp(spine[min(12, int(t * 12) + 1)], t * 12 - int(t * 12))
    def cushion(p, out, size):
        for m in range(11 if lod == 0 else 4):
            d = (out * r.uniform(0.1, 0.9) + Vector((r.uniform(-1, 1), r.uniform(0.0, 1.0), r.uniform(-1, 1)))).normalized()
            card(leaf, p + Vector((r.uniform(-.2, .2), r.uniform(-.08, .12), r.uniform(-.2, .2))) * size, d, Vector((r.uniform(-0.6, 0.6), 1, r.uniform(-0.6, 0.6))), size * r.uniform(0.5, 0.72) * (1 if lod == 0 else 1.6), tiles[r.randrange(2)], centre, crown, r, sway, curl=0.05)
    for i in range(4):          # dead stubs below the crown
        t = r.uniform(0.2, base); a = r.uniform(0, 6.28); p = at(t); l = r.uniform(0.3, 0.8)
        if lod == 0: bough(bark, [p, p + Vector((math.cos(a) * l, -0.05 * l, math.sin(a) * l))], [0.018, 0.006], 4, sway, 0.4)
    n1 = 19
    for i in range(n1):
        t = base + (0.97 - base) * (i + r.random() * 0.7) / n1
        k = (t - base) / (1 - base)
        a = i * 2.399 + r.uniform(-0.5, 0.5)
        reach = spread * (1 - k ** 1.8 * 0.75) * r.uniform(0.6, 1.1)
        p, d, pts = at(t), Vector((math.cos(a), r.uniform(-0.05, 0.25) + 0.7 * k, math.sin(a))).normalized(), []
        for j in range(6):
            pts.append(p.copy()); d = (d + Vector((r.uniform(-.25, .25), r.uniform(-.1, .24), r.uniform(-.25, .25)))).normalized(); p += d * reach / 5
        if lod == 0 or i % 2 == 0: bough(bark, pts, [(0.045 * (1 - t) + 0.02) * (1 - 0.8 * j / 5) for j in range(6)], 6 if lod == 0 else 4, sway, 0.1)
        cushion(pts[-1], d, 1.0)
        for j in (2, 3, 4):
            for s in (-1, 1):
                sd = d.cross(Vector((0, 1, 0))).normalized() * s
                q = pts[j] + (sd * r.uniform(0.35, 0.75) + Vector((0, r.uniform(0.02, 0.3), 0)) + d * 0.2) * (0.5 + 0.5 * reach / spread)
                if lod == 0: bough(bark, [pts[j], pts[j].lerp(q, 0.5) + Vector((0, -0.03, 0)), q], [0.013, 0.009, 0.004], 3, sway, 0.2)
                cushion(q, (sd + d * 0.4).normalized(), 0.85)
    return bark, leaf


# ------------------------------------------------------------- low plants, stones, a fallen trunk

def shrub(seed, tiles, height=1.25, spread=0.85):
    r = random.Random(seed)
    bark, leaf = Mesh(), Mesh()
    centre, crown = Vector((0, height * 0.45, 0)), Vector((spread, height * 0.6, spread))
    sway = lambda p: 0.10 * max(0, p.y)
    for i in range(13):
        a, out = i * 2.399, math.sqrt((i + 0.5) / 13)
        tip = Vector((math.cos(a) * spread * out, height * (1.0 - 0.55 * out * out) * r.uniform(0.8, 1.1), math.sin(a) * spread * out))
        pts = [Vector((math.cos(a) * 0.07, -0.05, math.sin(a) * 0.07)), Vector((tip.x * 0.4, tip.y * 0.5, tip.z * 0.4)), tip]
        bough(bark, pts, [0.013, 0.009, 0.003], 3, sway)
        for m in range(8):
            u = 0.25 + 0.75 * (m + r.random()) / 8
            c0 = pts[0].lerp(pts[1], u * 2) if u < 0.5 else pts[1].lerp(pts[2], u * 2 - 1)
            d = ((c0 - Vector((0, height * 0.2, 0))).normalized() * 0.7 + Vector((r.uniform(-0.8, 0.8), r.uniform(-0.2, 0.7), r.uniform(-0.8, 0.8)))).normalized()
            card(leaf, c0, d, Vector((r.uniform(-0.6, 0.6), 1, r.uniform(-0.6, 0.6))), r.uniform(0.34, 0.5), tiles[r.randrange(2)], centre, crown, r, sway)
    return bark, leaf


def fern(seed):
    r, leaf = random.Random(seed), Mesh()
    for i in range(11):
        a = i * 2.399 + r.uniform(-0.2, 0.2); up = r.uniform(0.75, 1.5)
        d = Vector((math.cos(a), up, math.sin(a))).normalized()
        card(leaf, Vector((math.cos(a) * 0.03, -0.02, math.sin(a) * 0.03)), d, Vector((-math.cos(a) * up, 1, -math.sin(a) * up)), r.uniform(0.55, 0.8), 10, Vector((0, -0.2, 0)), Vector((0.6, 0.9, 0.6)), r, lambda p: 0.12 * max(0, p.y), rows=4, curl=0.55)
    return None, leaf


def reed(seed):
    r, leaf = random.Random(seed), Mesh()
    for i in range(5):
        a = i * math.pi / 5 + r.uniform(-0.15, 0.15); off = Vector((r.uniform(-.25, .25), -0.35, r.uniform(-.25, .25)))
        card(leaf, off, Vector((0, 1, 0)), Vector((math.cos(a), 0, math.sin(a))), r.uniform(1.45, 1.85), 12 + i % 2, Vector((0, 0, 0)), Vector((0.8, 1.6, 0.8)), r, lambda p: 0.30 * max(0, p.y) ** 1.5, rows=3, curl=0.04)
    return None, leaf


def flowers(seed, head):
    """A loose handful of one kind on thin stems."""
    r, leaf = random.Random(seed), Mesh()
    hu, hv = (head % 2) * 0.5, (0.5 if head < 2 else 0.0)
    u0, v0 = (11 % SHEET) / SHEET, 1 - (11 // SHEET + 1) / SHEET
    uv = lambda x, y: (u0 + x / SHEET, v0 + y / SHEET)
    def quad(ps, uvs, n, sw):
        b = len(leaf.v)
        for p, t in zip(ps, uvs): leaf.v.append(p); leaf.n.append(n); leaf.uv.append(uv(*t)); leaf.c.append((0.35 * max(0, p.y), 0.5, 1))
        leaf.f.append((b, b + 1, b + 2, b + 3))
    for i in range(9):
        a, q = r.uniform(0, 6.28), 0.34 * math.sqrt(r.random()); h = r.uniform(0.17, 0.33)
        foot = Vector((math.cos(a) * q, -0.02, math.sin(a) * q)); top = foot + Vector((r.uniform(-0.04, 0.04), h, r.uniform(-0.04, 0.04)))
        w = Vector((0.0022, 0, 0.0012))
        quad([foot - w, foot + w, top + w, top - w], [(0.45, 0.02), (0.55, 0.02), (0.55, 0.045), (0.45, 0.045)], Vector((0, 1, 0)), 1)
        n = Vector((r.uniform(-0.45, 0.45), 1, r.uniform(-0.45, 0.45))).normalized(); x = n.cross(Vector((0, 0, 1))).normalized(); z = n.cross(x)
        s = r.uniform(0.022, 0.032)
        quad([top - x * s - z * s, top + x * s - z * s, top + x * s + z * s, top - x * s + z * s], [(hu + 0.04, hv + (0.04 if head < 2 else 0.06)), (hu + 0.46, hv + (0.04 if head < 2 else 0.06)), (hu + 0.46, hv + 0.48), (hu + 0.04, hv + 0.48)], n, 1)
    return None, leaf


def rock(seed):
    """Weathered boulder, radius about half a metre, flat side down."""
    bm = bmesh.new(); bmesh.ops.create_icosphere(bm, subdivisions=4, radius=0.5)
    r = random.Random(seed)
    cuts = [(Vector((r.gauss(0, 1), r.gauss(0, 1), r.gauss(0, 0.8))).normalized(), r.uniform(0.30, 0.43)) for _ in range(9)]
    for v in bm.verts:
        p = v.co.copy()
        for n, d in cuts:            # broken faces with softened edges
            over = p.dot(n) - d
            if over > 0: p -= n * over * 0.88
        q = p * 3 + Vector((seed * 7.3, 0, 0))
        p += p.normalized() * (0.045 * noise.noise(q) + 0.022 * noise.noise(q * 2.7) + 0.010 * noise.noise(q * 7))
        v.co = Vector((p.x * 1.08, p.z * 0.72 + 0.10, p.y))
    bm.normal_update()
    m = Mesh(); 
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    for v in bm.verts: m.v.append(v.co.copy()); m.n.append(v.normal.copy()); m.uv.append((v.co.x, v.co.z)); m.c.append((0, 0.5, 1))
    m.f = [tuple(v.index for v in f.verts) for f in bm.faces]
    bm.free()
    return m


def log(seed):
    """A trunk that fell years ago: sunk into the ground, snapped off in splinters at both ends, the bark gone in places, stubs of branches, a fungus on its flank.
    Corner colours, read by `logMaterial` in src/outdoors/undergrowth.ts: red fungus, green bare wood, blue how deep in a crack."""
    r, m = random.Random(seed), Mesh(); rows, segs = 44, 22; L_ = 1.62; lump = lambda *q: noise.noise(Vector(q) + Vector((seed * 5.1, 0, 0)))
    mid = lambda x: Vector((x, 0.075 - 0.012 * x - 0.030 * x * x + 0.02 * math.sin(x * 1.7 + 1), 0.10 * math.sin(x * 0.9 + 0.4)))
    girth = lambda x: 0.182 - 0.022 * x + 0.05 * max(0.0, -x - 1.05) + 0.016 * math.sin(x * 3.1 + 2)
    bare = lambda x, a: max(0.0, min(1.0, 2.2 * lump(x * 1.1, math.cos(a) * .8, math.sin(a) * .8) - 0.05)) if abs(x) < 1.35 else 0.0
    def skin(x, a, k=1.0): return mid(x) + Vector((0, math.sin(a), math.cos(a))) * girth(x) * k * (1 + 0.10 * lump(x * 1.6, math.cos(a), math.sin(a)) + 0.05 * lump(x * 5, 3 * math.cos(a), 3 * math.sin(a)) - 0.05 * bare(x, a))
    # How far each splinter of the ends reaches.
    ends = {s: [0.09 * max(-.5, lump(9 * s, 1.6 * math.cos(q), 1.6 * math.sin(q)) * 1.9) + 0.07 * r.random() ** 2 + (0.08 if s < 0 else 0.03) * math.sin(q) for q in (2 * math.pi * k / segs for k in range(segs))] for s in (-1, 1)}
    def put(p, n, uv, c): m.v.append(p); m.n.append(n); m.uv.append(uv); m.c.append(c); return len(m.v) - 1
    grid = []
    for i in range(rows + 1):
        t = 2 * i / rows - 1; row = []
        for k in range(segs + 1):
            a = 2 * math.pi * k / segs; s = -1 if t < 0 else 1; x = L_ * t + s * ends[s][k % segs] * max(0.0, abs(t) * 4 - 3) ** 1.5; p = skin(x, a)
            n = (skin(x, a + .05) - skin(x, a - .05)).cross(skin(x + .02, a) - skin(x - .02, a)).normalized(); n = n if n.dot(p - mid(x)) > 0 else -n
            row.append(put(p, n, (k / segs, x), (0, bare(x, a), 0.72 + 0.28 * min(1, 1 + 1.6 * lump(x * 5, 3 * math.cos(a), 3 * math.sin(a))))))
        grid.append(row)
    for i in range(rows):
        for k in range(segs): m.f.append((grid[i][k], grid[i + 1][k], grid[i + 1][k + 1], grid[i][k + 1]))
    # Within the splinters the wood is rotten: a ragged hollow, dark toward the middle.
    for s, row in ((-1, 0), (1, rows)):
        rim = []
        for depth, k_, dark in ((0.0, .93, .95), (.03, .74, .85), (.08, .50, .60), (.13, .22, .30)):
            ring = []
            for k in range(segs + 1):
                a = 2 * math.pi * k / segs; x = L_ * s + s * (ends[s][k % segs] * (1 - depth * 3.4) - depth * (1 + .8 * lump(4 * k_, a, s))); p = skin(x, a, k_ * (1 + .12 * lump(a * 2, k_ * 5, s)))
                ring.append(put(p, (Vector((s, 0, 0)) * .8 - Vector((0, math.sin(a), math.cos(a))) * .5).normalized(), (k / segs, depth), (0, 1, dark)))
            rim.append(ring)
        edge = [put(m.v[v].copy(), Vector((s, 0, 0)), (0, 0), (0, 1, .95)) for v in grid[row]]
        for a_, b_ in zip([edge] + rim, rim):
            for k in range(segs): q = (a_[k], b_[k], b_[k + 1], a_[k + 1]); m.f.append(q if s > 0 else q[::-1])
        c = put(sum((m.v[v] for v in rim[-1][:-1]), Vector()) / segs - Vector((s * .03, 0, 0)), Vector((s, 0, 0)), (0, 0), (0, 1, .2))
        for k in range(segs): q = (rim[-1][k], c, rim[-1][k + 1]); m.f.append(q if s > 0 else q[::-1])
    # Stubs snapped off short, and one bough that still lies beside it.
    for x, a, long, thick in ((-0.62, 1.05, .13, .042), (0.36, 2.35, .20, .036), (0.95, .75, .10, .030), (0.70, -.12, .62, .030)):
        p = mid(x) + Vector((0, math.sin(a), math.cos(a))) * girth(x) * .8; d = Vector((.55, math.sin(a), math.cos(a))).normalized(); n0 = len(m.v)
        way = [p + d * long * t + Vector((0, -.10 * t * t if long > .5 else .01 * t, .0)) for t in (0, .3, .6, .85, 1)]
        if long > .5:
            for i_, q in enumerate(way): q.y = max(.018, q.y - .05 * i_)
        bough(m, way, [thick * 1.7, thick * 1.1, thick, thick * .86, thick * .60], 9, lambda p: 0, 0.0); tip = way[-1]; c = put(tip + d * thick * .9, d, (0, 0), (0, 1, .8)); last = c - 10
        for k in range(9): m.c[last + k] = (0, 1, .9); m.f.append((last + k, last + k + 1, c))
        for k in range(n0, c): m.c[k] = (0, m.c[k][1], .85)
    # Brackets of a fungus, one above the other on the shady side.
    for x, a, w in ((-.95, -.45 + math.pi, .075), (-.84, -.15 + math.pi, .055), (-1.03, .05 + math.pi, .045), (.12, .5, .06), (.22, .28, .045)):
        o = mid(x) + Vector((0, math.sin(a), math.cos(a))) * girth(x) * .90; out = Vector((0, 0, math.copysign(1, math.cos(a)))); n = 10; top, low = [], []
        for ring, k_, y, shade in ((top, 0, .012, .75), (top, .6, .010, .85), (top, 1, .0, 1.25), (low, 1, -.004, 1.2), (low, .4, -.022, .7)):
            ring.append([put(o + (Vector((1, 0, 0)) * math.cos(q) + out * math.sin(q)) * w * k_ * (1 + .08 * math.sin(q * 5)) + Vector((0, y, 0)), Vector((0, 1 if ring is top else -1, 0)), (0, 0), (1, 0, shade)) for q in (math.pi * k / n * 1.10 - .16 for k in range(n + 1))])
        for rings in (top, low):
            for a_, b_ in zip(rings, rings[1:]):
                for k in range(n):
                    q = (a_[k], b_[k], b_[k + 1], a_[k + 1]); g = (m.v[q[1]] - m.v[q[0]]).cross(m.v[q[2]] - m.v[q[1]]); up = g.y > 0; m.f.append(q if up == (rings is top) else q[::-1])
    # Faces look the way their corners' normals do.
    for i, f in enumerate(m.f):
        g = (m.v[f[1]] - m.v[f[0]]).cross(m.v[f[2]] - m.v[f[0]])
        if g.dot(sum((m.n[v] for v in f), Vector())) < 0: m.f[i] = f[::-1]
    return m, None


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


HEIGHT = {'oak': 10.0, 'beech': 11.0, 'birch': 11.0, 'spruce': 12.0, 'pine': 13.0}     # as in src/outdoors/forest.ts


def grow(species, variant, lod):
    v, h, t = variant, HEIGHT[species], TILES[species]
    if species == 'oak': return broad_tree(11 + v * 18, h, (4.1, 3.5, 4.4)[v], lod, t, base=(0.20, 0.25, 0.17)[v], trunk=0.18, rise=0.22, lumpy=0.5, boughs=30)
    if species == 'beech': return broad_tree(5 + v * 13, h, (2.9, 3.3, 2.6)[v], lod, t, base=(0.22, 0.16, 0.28)[v], trunk=0.15, rise=0.55, lumpy=0.35, boughs=31, bark_kind=0.6)
    if species == 'birch': return broad_tree(7 + v * 11, h, (1.8, 2.1, 1.6)[v], lod, t, base=(0.30, 0.22, 0.36)[v], trunk=0.095, leaf=0.98, rise=0.75, droop=0.45, lumpy=0.45, boughs=28, bark_kind=1.0)
    if species == 'spruce': return spruce(4 + v * 9, h, (2.2, 1.8, 2.5)[v], lod, t, tidy=(0.7, 1.0, 1.3)[v])
    return pine(3 + v * 7, h, (2.5, 2.1, 2.9)[v], lod, t)


TREES = [(s, v) for s in HEIGHT for v in range(3)]


def thinned(m, shows):
    """Crowns are thinner outside summer: the same share of broadleaf twigs is left out as in src/outdoors/shared.ts. `shows`: 1 where the picture has a twig."""
    n, l = m.node_tree.nodes, m.node_tree.links
    def math_(op, a, b, c=None):
        x = n.new('ShaderNodeMath'); x.operation = op
        for i, v in enumerate((a, b, c)):
            if hasattr(v, 'links'): l.new(v, x.inputs[i])
            elif v is not None: x.inputs[i].default_value = v
        return x
    uv, at, vc, hue = n.new('ShaderNodeUVMap'), n.new('ShaderNodeSeparateXYZ'), n.new('ShaderNodeVertexColor'), n.new('ShaderNodeSeparateColor')
    vc.layer_name = 'Color'; l.new(uv.outputs[0], at.inputs[0]); l.new(vc.outputs[0], hue.inputs[0])
    left = math_('LESS_THAN', at.outputs[0], 0.5)       # the first six tiles: the top row, and the left half of the next
    broad = math_('GREATER_THAN', math_('MULTIPLY_ADD', left.outputs[0], 0.25, at.outputs[1]).outputs[0], 0.75)
    gone = math_('MULTIPLY', broad.outputs[0], math_('LESS_THAN', hue.outputs[1], shed()).outputs[0])
    keep = math_('SUBTRACT', shows, gone.outputs[0]); keep.use_clamp = True
    return keep.outputs[0]


def foliage_material():
    # Its own name: `foliage` in layout/materials.json is another surface (the terrace's green), coloured by its corners.
    if 'twigs' in bpy.data.materials: return bpy.data.materials['twigs']
    m = bpy.data.materials.new('twigs'); m.use_nodes = True
    n, l = m.node_tree.nodes, m.node_tree.links
    b, out = n['Principled BSDF'], n['Material Output']
    t = n.new('ShaderNodeTexImage'); t.image = image(pictures('cards_color.webp'))
    l.new(t.outputs[0], b.inputs['Base Color']); b.inputs['Roughness'].default_value = 0.6
    tr, mix, cut, clear = n.new('ShaderNodeBsdfTranslucent'), n.new('ShaderNodeMixShader'), n.new('ShaderNodeMixShader'), n.new('ShaderNodeBsdfTransparent')
    l.new(t.outputs[0], tr.inputs[0]); mix.inputs[0].default_value = 0.4
    l.new(b.outputs[0], mix.inputs[1]); l.new(tr.outputs[0], mix.inputs[2])
    g = n.new('ShaderNodeMath'); g.operation = 'GREATER_THAN'; g.inputs[1].default_value = 0.4; l.new(t.outputs[1], g.inputs[0])
    l.new(thinned(m, g.outputs[0]) if shed() else g.outputs[0], cut.inputs[0]); l.new(clear.outputs[0], cut.inputs[1]); l.new(mix.outputs[0], cut.inputs[2]); l.new(cut.outputs[0], out.inputs[0])
    return m


def models(lod):
    MATS.setdefault('bark', {'tex': 'bark'})
    r = {}
    for s, v in TREES:
        bark, leaf = grow(s, v, lod)
        k = f'{s}-{v}'
        r[k] = (to_object(f'{k}-{lod}-bark', bark, material('bark')), to_object(f'{k}-{lod}-leaf', leaf, foliage_material()), HEIGHT[s])
        if v == 0: print(k, 'lod', lod, sum(len(f) - 2 for f in bark.f), '+', sum(len(f) - 2 for f in leaf.f), 'triangles')
    return r


def low_plants():
    MATS.setdefault('bark', {'tex': 'bark'})
    made = {'shrub-a': shrub(3, TILES['beech']), 'shrub-b': shrub(8, TILES['oak'], 1.05, 0.95), 'fern': fern(2), 'reed': reed(4), 'log': log(2)}
    for i, head in enumerate((0, 2, 3)): made[f'flower-{i}'] = flowers(20 + i, head)
    for i in range(3): made[f'rock-{i}'] = (rock(5 + i * 4), None)
    out = {}
    for k, (hard, leaf) in made.items():
        out[k] = [to_object(f'{k}-{part}', m, mat) for part, m, mat in (('bark', hard, material('bark')), ('leaf', leaf, foliage_material())) if m]
    return out


def build(lod=1, radius=75, field='ground'):
    """The woods round the house, as in the game, for renders and light baking."""
    src = models(lod)
    root = bpy.data.collections.new('woods'); bpy.context.scene.collection.children.link(root)
    out = []
    g = LAYOUT[field]; cx, cz = g['center']; h = np.array(g['heights']).reshape(g['samples'], -1)
    def ground(x, z):
        i, j = ((v - c + g['size'] / 2) / g['size'] * (g['samples'] - 1) for v, c in ((x, cx), (z, cz)))
        return float(h[min(200, max(0, round(j))), min(200, max(0, round(i)))])
    for t in LAYOUT['trees']:
        if math.hypot(t['x'] - cx, t['z'] - cz) > radius: continue
        k = f"{t['species']}-{t['variant']}"
        for part in src[k][:2]:
            o = bpy.data.objects.new(part.name, part.data); root.objects.link(o)
            s = t['height'] / src[k][2]
            o.location = V(t['x'], ground(t['x'], t['z']), t['z']); o.rotation_euler = (0, 0, t['x'] * 13.7); o.scale = (s, s, s)
            out.append(o)
    for k in src:
        for part in src[k][:2]: part.hide_render = True; part.hide_viewport = True
    return out


def impostors():
    """Flat pictures of each tree from two sides for the far woods: colour, normals, and how open each spot is to the sky."""
    FINE['on'] = True; src = models(0); FINE['on'] = False
    for i, (k, (bark, leaf, h)) in enumerate(src.items()):
        for o in (bark, leaf): o.hide_render = True
    size = PICTURE
    c = ortho(size, 0, 512)
    bpy.context.scene.cycles.samples = 40
    def flat_mat(kind, tex, alpha):
        m = bpy.data.materials.new(f'flat-{kind}-{alpha}'); m.use_nodes = True
        n, l = m.node_tree.nodes, m.node_tree.links; n.remove(n['Principled BSDF'])
        e, out, t = n.new('ShaderNodeEmission'), n['Material Output'], n.new('ShaderNodeTexImage')
        t.image = image(tex)
        vc = n.new('ShaderNodeVertexColor'); vc.layer_name = 'Color'
        if kind == 'open':
            # White, lit from either side by the sky alone.
            e, over, under = n.new('ShaderNodeMixShader'), n.new('ShaderNodeBsdfDiffuse'), n.new('ShaderNodeBsdfTranslucent')
            for b in (over, under): b.inputs[0].default_value = (1, 1, 1, 1)
            l.new(over.outputs[0], e.inputs[1]); l.new(under.outputs[0], e.inputs[2])
        elif kind == 'color':
            sep, mul = n.new('ShaderNodeSeparateColor'), n.new('ShaderNodeVectorMath'); mul.operation = 'SCALE'
            l.new(vc.outputs[0], sep.inputs[0]); l.new(sep.outputs[2], mul.inputs[3]); l.new(mul.outputs[0], e.inputs[0])
            # Snow lies on top: from below a twig shows its dark underside, and wood is white where it faces up (as in src/weather/snow.ts).
            geo, up, top = n.new('ShaderNodeNewGeometry'), n.new('ShaderNodeSeparateXYZ'), n.new('ShaderNodeMapRange')
            lay = n.new('ShaderNodeMix'); lay.data_type = 'RGBA'; lay.inputs[0].default_value = 0
            l.new(geo.outputs['True Normal' if alpha else 'Normal'], up.inputs[0]); l.new(up.outputs[2], top.inputs[0]); top.interpolation_type = 'SMOOTHSTEP'
            if winter() and alpha:
                b, white, both = n.new('ShaderNodeSeparateColor'), n.new('ShaderNodeMath'), n.new('ShaderNodeMath')
                l.new(t.outputs[0], b.inputs[0]); white.operation = 'GREATER_THAN'; white.inputs[1].default_value = 0.4; l.new(b.outputs[2], white.inputs[0])
                top.inputs[1].default_value, top.inputs[2].default_value, top.inputs[3].default_value, top.inputs[4].default_value = -0.3, 0.3, 0.85, 0.0
                both.operation = 'MULTIPLY'; l.new(white.outputs[0], both.inputs[0]); l.new(top.outputs[0], both.inputs[1]); l.new(both.outputs[0], lay.inputs[0])
                lay.inputs[7].default_value = (0.07, 0.075, 0.055, 1)
            elif winter():
                top.inputs[1].default_value, top.inputs[2].default_value = 0.25, 0.55
                l.new(top.outputs[0], lay.inputs[0]); lay.inputs[7].default_value = (*SNOW, 1)
            if alpha:
                l.new(t.outputs[0], lay.inputs[6])
                if winter(): l.new(lay.outputs[2], mul.inputs[0])
                else:       # no two twigs of the same green, as in src/outdoors/shared.ts; shared out evenly round 1
                    hue, each = n.new('ShaderNodeMix'), n.new('ShaderNodeVectorMath'); hue.data_type = 'RGBA'; each.operation = 'MULTIPLY'
                    hue.inputs[6].default_value = (0.70, 0.80, 0.90, 1); hue.inputs[7].default_value = (1.30, 1.20, 1.10, 1)
                    l.new(sep.outputs[1], hue.inputs[0]); l.new(lay.outputs[2], each.inputs[0]); l.new(hue.outputs[2], each.inputs[1]); l.new(each.outputs[0], mul.inputs[0])
            else:       # green channel: 0 reddish pine ... 1 white birch, as in src/outdoors/forest.ts
                ramp, tint = n.new('ShaderNodeValToRGB'), n.new('ShaderNodeMix'); tint.data_type = 'RGBA'; tint.blend_type = 'MULTIPLY'; tint.inputs[0].default_value = 1
                ramp.color_ramp.elements[0].color = (1.7, 1.05, 0.7, 1); ramp.color_ramp.elements[1].position = 0.5; ramp.color_ramp.elements[1].color = (1, 1, 1, 1)
                last = ramp.color_ramp.elements.new(0.95); last.color = (4.5, 4.8, 5.2, 1)
                l.new(sep.outputs[1], ramp.inputs[0]); l.new(t.outputs[0], tint.inputs[6]); l.new(ramp.outputs[0], tint.inputs[7]); l.new(tint.outputs[2], lay.inputs[6]); l.new(lay.outputs[2], mul.inputs[0])
        else:
            g, tr, mp = n.new('ShaderNodeNewGeometry'), n.new('ShaderNodeVectorTransform'), n.new('ShaderNodeVectorMath')
            tr.vector_type = 'NORMAL'; tr.convert_from = 'WORLD'; tr.convert_to = 'CAMERA'
            at = n.new('ShaderNodeAttribute'); at.attribute_name = 'Shade'
            mp.operation = 'MULTIPLY_ADD'; mp.inputs[1].default_value = (.5, .5, -.5); mp.inputs[2].default_value = (.5, .5, .5)
            l.new(at.outputs['Vector'], tr.inputs[0]); l.new(tr.outputs[0], mp.inputs[0]); l.new(mp.outputs[0], e.inputs[0])
        if alpha:
            ms, clear, g2 = n.new('ShaderNodeMixShader'), n.new('ShaderNodeBsdfTransparent'), n.new('ShaderNodeMath'); g2.operation = 'GREATER_THAN'; g2.inputs[1].default_value = 0.4
            l.new(t.outputs[1], g2.inputs[0]); l.new(g2.outputs[0], ms.inputs[0])
            if shed(): l.new(thinned(m, g2.outputs[0]), ms.inputs[0])
            l.new(clear.outputs[0], ms.inputs[1]); l.new(e.outputs[0], ms.inputs[2]); l.new(ms.outputs[0], out.inputs[0])
        else: l.new(e.outputs[0], out.inputs[0])
        return m
    mats = {(k, a): flat_mat(k, pictures('cards_color.webp') if a else path('public/assets/textures/bark_color.webp'), a) for k in ('color', 'normal', 'open') for a in (0, 1)}
    s = bpy.context.scene
    # The sky is bright above and dim below, where the wood stands.
    w = bpy.data.worlds.new('Open'); s.world = w; w.use_nodes = True; n, l = w.node_tree.nodes, w.node_tree.links
    way, up, sky = n.new('ShaderNodeTexCoord'), n.new('ShaderNodeSeparateXYZ'), n.new('ShaderNodeMapRange')
    sky.inputs[1].default_value, sky.inputs[2].default_value, sky.inputs[3].default_value, sky.inputs[4].default_value = -0.4, 0.8, 0.1, 1.0
    l.new(way.outputs['Generated'], up.inputs[0]); l.new(up.outputs[2], sky.inputs[0]); l.new(sky.outputs[0], n['Background'].inputs[0])
    s.cycles.max_bounces = 64; s.cycles.diffuse_bounces = s.cycles.transmission_bounces = s.cycles.glossy_bounces = 0
    for i, (k, (bark, leaf, h)) in enumerate(src.items()):
        for ob, m in ((bark, None), (leaf, None)):
            ob.hide_render = False
            # The outward-leaning shading normals, readable by the shader.
            nn = np.empty(len(ob.data.loops) * 3, np.float32); ob.data.corner_normals.foreach_get('vector', nn)
            ob.data.attributes.new('Shade', 'FLOAT_VECTOR', 'CORNER').data.foreach_set('vector', nn)
        for v in range(2):
            a = v * 1.9
            c.location = (math.sin(a) * 60, -math.cos(a) * 60, size / 2 - 0.15); c.rotation_euler = (math.radians(90), 0, a)
            for kind in ('color', 'normal', 'open'):
                bark.data.materials[0], leaf.data.materials[0] = mats[(kind, 0)], mats[(kind, 1)]
                shoot_picture(f'far{i * 2 + v}_{kind}.png', raw=kind != 'color')
        bark.data.materials[0], leaf.data.materials[0] = material('bark'), foliage_material()
        bark.hide_render = leaf.hide_render = True


def export_models():
    obs = [o for lod in (0, 1) for t in models(lod).values() for o in t[:2]] + [o for g in low_plants().values() for o in g]
    bpy.ops.object.select_all(action='DESELECT')
    for o in obs: o.select_set(True)
    bpy.ops.export_scene.gltf(filepath=path(OUT, 'plants.glb'), use_selection=True, export_format='GLB', export_materials='EXPORT', export_image_format='NONE', export_normals=True,
                              export_vertex_color='ACTIVE', export_all_vertex_colors=False, export_animations=False, export_yup=True)
    slim(path(OUT, 'plants.glb'))


if __name__ == '__main__':
    SEASON['now'], *what = sys.argv[sys.argv.index('--') + 1:]
    os.makedirs(OUT, exist_ok=True)
    reset()
    if 'cards' in what: make_cards([w for w in what if w.isdigit()])
    if 'far' in what: impostors()
    if 'models' in what: export_models()
