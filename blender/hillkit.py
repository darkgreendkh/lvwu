"""What the buildings behind the gate are put together from: tiled roofs, brackets, lattice doors, stone lanterns, walls under tiles, words in gold.
Layout coordinates as everywhere (metres, x east, y up, z south). Finished pieces are moved from a building's own place to where it stands by `set_down`."""
from furniture import *
import lib, porch
from porch import chunk

HILL = json.load(open(path('layout/hill.json'), encoding='utf8'))
G = LAYOUT['hill']; _h = np.array(G['heights']).reshape(G['samples'], -1)
LAMPS = {'tea': [], 'temple': []}        # where light comes from, by circuit: (x, y, z, watts, radius)
W, P, ST = 'temple-wood', 'temple-post', 'kerb'


def ground(x, z):
    u, v = ((a - c + G['size'] / 2) / G['size'] * (G['samples'] - 1) for a, c in zip((x, z), G['center'])); i, j = int(u), int(v); fu, fv = u - i, v - j
    return float((_h[j, i] * (1 - fu) + _h[j, i + 1] * fu) * (1 - fv) + (_h[j + 1, i] * (1 - fu) + _h[j + 1, i + 1] * fu) * fv)


def box(size, at, mat, bevel=0.003, grain=None, rot=(0, 0, 0), seg=1, taper=None):
    """Big things seen in passing: one cut along the edges is enough, and thin things need none."""
    return lib.box(size, at, mat, bevel if min(size) > .05 else 0, grain, rot, seg, taper)


def beam(a, b, w, h, mat, soft=0.0):
    """A squared timber from `a` to `b`, w wide and h high, its grain along it."""
    a, b = Vector(a), Vector(b); d = b - a; bm = bmesh.new(); bmesh.ops.create_cube(bm, size=1); z = d.normalized(); up = Vector((0, 1, 0)); up = (up - z * up.dot(z)).normalized(); x = up.cross(z); layer = bm.loops.layers.uv.new('UVMap'); s = rng.random() * 5
    for v in bm.verts: v.co = Vector((v.co.x * w, v.co.y * h, v.co.z * d.length))
    if soft: bmesh.ops.bevel(bm, geom=bm.edges[:], offset=min(w, h) * soft, segments=1, affect='EDGES')
    bm.normal_update()
    for f in bm.faces:
        for lp in f.loops: lp[layer].uv = project(lp.vert.co, f.normal, 2, (s, s))
    m = Matrix((x, up, z)).transposed().to_4x4(); m.translation = (a + b) / 2; bm.transform(m); return finish(bm, 'beam', mat, uv=True, smooth=False)


def placed(x, y, z, turn=0.0): return Matrix.Translation(Vector((x, y, z))) @ Matrix.Rotation(turn, 4, 'Y')


def set_down(obs, m):
    k = Matrix(((1, 0, 0, 0), (0, 0, -1, 0), (0, 1, 0, 0), (0, 0, 0, 1))); b = k @ m @ k.inverted()
    for o in flat(obs): o.data.transform(b @ o.matrix_world); o.matrix_world = Matrix()
    return flat(obs)


def lamp(circuit, m, x, y, z, watts, r=.045): v = m @ Vector((x, y, z)); LAMPS[circuit].append((*v, watts, r))


class Bulk:
    """Many faces in one mesh; picture corners in metres. With `cut` it brings its own place in the baked light: whole sheets instead of a scrap for every tile."""
    def __init__(s): s.v, s.f, s.u, s.c, s.sheets = [], [], [], [], 0
    def grid(s, rows, close=False, flip=False, cut=None, skip=None):
        n0 = len(s.v); m = len(rows[0])
        for r_ in rows: s.v.extend(tuple(p) for p in r_)
        us = [0.0]
        for a, b in zip(rows[0], rows[0][1:]): us.append(us[-1] + (Vector(b) - Vector(a)).length)
        if close: us.append(us[-1] + (Vector(rows[0][0]) - Vector(rows[0][-1])).length)
        w = [0.0]
        for a, b in zip(rows, rows[1:]): w.append(w[-1] + (Vector(b[m // 2]) - Vector(a[m // 2])).length)
        off = (n0 * .37 % 5, n0 * .73 % 5); s.sheets += 1; base = s.sheets * 40.0
        for i in range(len(rows) - 1):
            for j in range(m if close else m - 1):
                k = (j + 1) % m; f = (n0 + i * m + j, n0 + i * m + k, n0 + (i + 1) * m + k, n0 + (i + 1) * m + j)
                if len({s.v[q_] for q_ in f}) < 3 or skip and skip(i, j): continue
                u = [(a + off[0], b + off[1]) for a, b in ((us[j], w[i]), (us[j + 1], w[i]), (us[j + 1], w[i + 1]), (us[j], w[i + 1]))]
                c = [(cut[q_ - n0][0] + base, cut[q_ - n0][1] + 2) for q_ in f] if cut else [(0, 0)] * 4
                s.f.append(f[::-1] if flip else f); s.u.append(u[::-1] if flip else u); s.c.append(c[::-1] if flip else c)
    def fan(s, ring, flip=False):
        n0 = len(s.v); s.v.extend(tuple(p) for p in ring); f = tuple(range(n0, n0 + len(ring))); u = [(p[0] + p[2], p[1]) for p in ring]; s.f.append(f[::-1] if flip else f); s.u.append(u[::-1] if flip else u); s.c.append([(0, 0)] * len(f))
    def object(s, name, mat, smooth=True):
        me = bpy.data.meshes.new(name); me.from_pydata([V(*p) for p in s.v], [], s.f); me.uv_layers.new(name='UVMap').data.foreach_set('uv', np.array([c for f in s.u for c in f], np.float32).ravel())
        cut = np.array([c for f in s.c for c in f], np.float32)
        if (cut > 1).any(): me.uv_layers.new(name='Flat').data.foreach_set('uv', cut.ravel())
        me.polygons.foreach_set('use_smooth', [smooth] * len(me.polygons)); me.materials.append(material(mat)); o = bpy.data.objects.new(name, me); bpy.context.scene.collection.objects.link(o); return o


def halves(p, side, up, r, n=4):
    """Half a ring over p: the round back of a tile."""
    return [p + side * (r * math.cos(math.pi * i / (n - 1))) + up * (r * math.sin(math.pi * i / (n - 1))) for i in range(n)]


def roof(A, B, ye, H, g=9.0, lift=.35, corner=2.2, over=.25, rib=.25, wall_in=1.5, ridge=.36, small=1.0, course=.42, curl=True, gables=True, close=None):
    """A tiled roof over a rectangle 2A by 2B (its eaves), ridge along x. g: how far in the gables stand (0: a plain gable roof; B or more: all four sides meet at the top).
    Every side is one sheet, ribs and the step at each row of tiles in it. Without `curl` the ridge ends plainly; without `gables` whoever calls closes them. close: (x, z, y) of the walls under a plain gable: it stands on them, half as wide as z, from y up."""
    curve = lambda d: H * (.60 * (d / B) + .40 * (d / B) ** 2); hipped = g > 0; g_ = min(g, B); rib *= small ** .5
    def y(d, s): return ye + curve(d) + lift * max(0.0, 1 - s / corner) ** 2.2 * max(0.0, 1 - d / (B * .75))          # d: in from the eave, s: along it from the nearest corner
    out = lambda d, s: .16 * max(0.0, 1 - s / corner) ** 2 * max(0.0, 1 - d / 1.2) if hipped else 0
    top = A - g_ + over if hipped else A; tiles, obs, wood = Bulk(), [], []
    def slope(P_, half, reach):
        n = max(2, round(2 * half / rib)); step = 2 * half / n; us, hs = [], []
        for i in range(n):          # one rib and one hollow
            u = -half + step * i
            for du, h in ((0, .062), (.17, .046), (.28, .004), (.5, -.012), (.72, .004), (.83, .046)): us.append(u + step * du); hs.append(h * small)
        us.append(half); hs.append(.062 * small)
        if hipped and top < half and g < B:          # the sheet ends sharply at the gable
            more = [e * (top + v) for e in (-1, 1) for v in (0, 1e-3)]; hs += [float(np.interp(u, us, hs)) for u in more]; us += more; at = sorted(range(len(us)), key=lambda i: us[i]); us, hs = [us[i] for i in at], [hs[i] for i in at]
        R_ = max(reach(abs(u)) for u in us); k = max(2, round(R_ / course)); ds = [0.0]
        for j in range(k): ds += [R_ * j / k + (.0 if j else 1e-3), R_ * (j + 1) / k - 1e-3]
        rows, cut = [], []
        for j, d in enumerate(ds):
            row = []
            for u, h in zip(us, hs):
                r_ = max(0.0, reach(abs(u))); e = min(d, r_); p = P_(u, e); lap = 0 if j == 0 else (.016 if j % 2 else 0.0) * small
                row.append(p + Vector((0, ((-.084 if curl else -.075) if j == 0 else h + lap), 0))); cut.append((u + 20, e + (0 if j else -.12)))
            rows.append(row)
        tiles.grid(rows, cut=cut, skip=lambda i, j: abs(reach(abs(us[j])) - reach(abs(us[j + 1]))) > .5 and ds[i + 1] > min(reach(abs(us[j])), reach(abs(us[j + 1]))) + .02)
        # From below: boards and rafters, which take their light from one card under the eave.
        # A deep one bends away from a flat card: it gets several, one behind the other.
        vs = np.linspace(-half, half, max(5, round(half * 2 / (.2 if curl else .8))) + 1); deep = min(R_, wall_in + .3); m = max(2, round(2 * half / .42)); bands = 1 if curl and deep < 2.1 else max(1, round(deep / .7))
        for q in range(bands):
            d0, d1 = deep * q / bands, deep * (q + 1) / bands; under = Bulk()
            rows = [[P_(u, min(d0 + (d1 - d0) * t, max(0, reach(abs(u))))) - Vector((0, .091 if curl else .085, 0)) for u in vs] for t in (0, .5, 1)]
            if curl and not q: rows.insert(0, [p + Vector((0, .0075, 0)) for p in rows[0]])          # its edge meets the lip of the tiles
            under.grid(rows, flip=True); parts = [under.object('under', W, smooth=False)]
            for i in range(m):
                u = -half + 2 * half * (i + .5) / m; L_ = min(d1, reach(abs(u)))
                if L_ < .5 and not q: continue
                parts.append(beam(P_(u, max(d0, .05)) - Vector((0, .13, 0)), P_(u, L_) - Vector((0, .13, 0)), .07 * small, .08 * small, W))
            a, b, c = P_(-half, d0), P_(half, d0), P_(0, d1); mid = P_(0, d0); inn = c - mid; drop = Vector((0, -.20 * small - .02, 0)); a.y = b.y = mid.y
            obs.extend(one_light(parts, b + drop, a - b, inn))      # it looks down, as the boards do
    for s in (1, -1):
        slope(lambda u, d, s=s: Vector((s * (u + math.copysign(out(d, A - abs(u)), u)), y(d, max(0, A - abs(u))), s * (B - d + out(d, A - abs(u))))), A, (lambda u: B if u <= top else max(0, A - u)) if hipped else (lambda u: B))
        if hipped: slope(lambda u, d, s=s: Vector((s * (A - d + out(d, B - abs(u))), y(d, max(0, B - abs(u))), -s * (u + math.copysign(out(d, B - abs(u)), u)))), B, lambda u: min(g_, B - u))
    def spine(pts, w, h, foot=.05 if curl else .15):
        """A ridge of stacked tiles with a round back; `foot`: how far it goes down into the hollows of the tiles."""
        b = Bulk(); rows, cut = [], []; run = 0.0
        for i, p in enumerate(pts):
            t = (pts[min(i + 1, len(pts) - 1)] - pts[max(i - 1, 0)]).normalized(); side = t.cross(Vector((0, 1, 0))).normalized(); up = Vector((0, 1, 0)); w2 = w / 2; run += (p - pts[i - 1]).length if i else 0
            half_ = [(1.25, -foot / h), (1.25, .22), (.8, .24), (.8, .62), (1.12, .65), (.9, .86), (.4, 1)]; prof = half_ + [(-a, c) for a, c in half_[::-1]]
            rows.append([p + side * w2 * a + up * h * c for a, c in prof]); cut += [(k * .07 + 20, run) for k in range(len(prof))]
        b.grid(rows, flip=True, cut=cut); b.fan(rows[0]); b.fan(rows[-1], True)
        if curl: b.grid([[q[-1], q[0]] for q in rows], flip=True, cut=[(20 + u, c[1]) for c in cut[::len(prof)] for u in (0, w * 1.25)])      # from below
        return b.object('ridge', 'tile-grey', smooth=False)
    yt = ye + H
    if not hipped or g < B:
        n = 8; obs.append(spine([Vector((top * (2 * i / n - 1), yt + (.10 + .16 * abs(2 * i / n - 1) ** 3 if curl else .02 + .03 * abs(2 * i / n - 1) ** 3) * small, 0)) for i in range(n + 1)], .24 * small, ridge * small, .30 if curl else .15))
        for s in (-1, 1):            # the curl at each end, then down along the gable
            if curl: obs.append(tube([(s * (top + .02 + .20 * small * math.sin(a_) - .10 * small), yt + ridge * small * .5 + .42 * small * (1 - math.cos(a_)) * .8, 0) for a_ in np.linspace(0, 2.5, 8)], [(.11 * (1 - i / 8) + .025) * small for i in range(8)], 'tile-grey', segs=8))
            for z_ in (-1, 1): obs.append(spine([Vector((s * (top - .06), y(d, 9 if hipped else 0) + .05, z_ * (B - d))) for d in np.linspace(g_ if hipped else .02, B, 7)], .17 * small, .20 * small))
    if hipped:
        for s in (-1, 1):
            for z_ in (-1, 1): obs.append(spine([Vector((s * (A - d + out(d, d)), y(d, d) + .05 + .10 * max(0, 1 - d / .5) ** 2, z_ * (B - d + out(d, d)))) for d in np.linspace(-.10, g_, 9)], .17 * small, .22 * small))
        if g >= B: obs.append(lathe([(0, .52), (.05, .46), (.10, .36), (.07, .25), (.13, .16), (.17, .06), (.15, 0)], (0, yt, 0), 'tile-grey', segs=16))
    if not hipped or g < B:          # gable walls and barge boards
        for s in (-1, 1):
            if not gables: continue
            lo = g_ if hipped else 0; b = Bulk(); ds = np.linspace(lo, B, 13); x_, z1, foot = close or (top - over, B - lo, None); x_ *= s; e_ = 9 if hipped else top - abs(x_); up = [(z, y(B - abs(z), e_) - .073) for z in np.linspace(-z1, z1, 25)]
            wall = lambda x: [Vector((x, h, z)) for z, h in ([(-z1, foot)] if close else []) + up + ([(z1, foot)] if close else [])]
            b.fan(wall(x_), s < 0); b.fan(wall(x_ - s * .02), s > 0); b.grid([wall(x_ - s * .02), wall(x_)], close=True, flip=s < 0); obs.append(b.object('gable', W, smooth=False))
            if hipped: b = Bulk(); b.grid([[Vector((s * x, h - .012, z)) for z, h in up] for x in (top - over - .02, top)], flip=s > 0); obs.append(b.object('under', W, smooth=False))
            # The board along the slope is one piece over the top; a thinner one on it carries the last tiles.
            line = [(-(B - d + (.02 if d == lo else 0)), y(d, 9 if hipped else 0)) for d in ds]; line += [(-z, h) for z, h in line[-2::-1]]
            for x0, x1, up, dn in ((top - .048, top + .004, -.03, -.12 - .155 * small), (top - .044, top - .058 + .106 * small, .012, -.045)):
                b = Bulk(); rows = [[Vector((s * u, h + v, z)) for u, v in ((x0, up), (x1, up), (x1, dn), (x0, dn))] for z, h in line]; b.grid(rows, close=True, flip=s > 0); b.fan(rows[0], s < 0); b.fan(rows[-1], s > 0); wood.append(b.object('barge', W, smooth=False))
    return obs + wood + [tiles.object('tiles', 'tile-grey')]


def bracket(x, y, z, face, s=1.0):
    """One set of brackets on top of a post; face: +1 when it reaches out along +z."""
    p = [box((.30 * s, .16 * s, .30 * s), (x, y + .08 * s, z), W, bevel=.012)]
    for k, (L_, h) in enumerate(((.80, .24), (1.20, .46))):
        p += [box((L_ * s, .13 * s, .11 * s), (x, y + h * s, z), W, bevel=.02), box((.11 * s, .13 * s, (.70 + .45 * k) * s), (x, y + h * s, z + face * .10 * k), W, bevel=.02)]
        p += [box((.15 * s, .09 * s, .15 * s), (x + a * (L_ / 2 - .07) * s, y + (h + .11) * s, z), W, bevel=0) for a in (-1, 1)] + [box((.15 * s, .09 * s, .15 * s), (x, y + (h + .11) * s, z + face * (.27 + .23 * k) * s), W, bevel=0)]
    return p


def lattice(w, h, x, y, z, turn=0, solid=.30, cell=.125, P=P):
    """One leaf of a lattice door, its foot at y, hinged at its left when turned. All of it takes the light of one card before it; its back is a plain board."""
    p = [box((.055, h, .05), (a, h / 2, 0), P, bevel=0, grain='y') for a in (.0275, w - .0275)] + [box((w - .11, .06, .048), (w / 2, b, 0), P, bevel=0, grain='x') for b in (.03, h * solid, h * solid + .20, h - .03) if b != h * solid or b > .06]
    p += ([box((w - .11, h * solid - .06, .022), (w / 2, h * solid / 2, 0), P, bevel=0, grain='y'), box((w - .20, h * solid - .17, .034), (w / 2, h * solid / 2, 0), P, bevel=0, grain='y')] if h * solid > .2 else []) + [box((w - .11, .14, .024), (w / 2, h * solid + .10, 0), P, bevel=0, grain='x')]
    y0, y1 = h * solid + .23, h - .06; nx, ny = max(2, round((w - .11) / cell)), max(3, round((y1 - y0) / cell))
    p += [box((.016, y1 - y0, .020), (.055 + (w - .11) * i / nx, (y0 + y1) / 2, .004), P, bevel=0, grain='y') for i in range(1, nx)] + [box((w - .11, .016, .018), (w / 2, y0 + (y1 - y0) * j / ny, .004), P, bevel=0, grain='x') for j in range(1, ny)]
    p.append(box((w - .10, y1 - y0, .003), (w / 2, (y0 + y1) / 2, -.012), 'paper-glow', bevel=0))
    # The card must not stand in the way of what light comes through the paper.
    p = one_light(p, (0, 0, .04), (w, 0, 0), (0, h, 0)); p[-1].data.materials[0] = material('card-clear')
    return set_down(p + [box((w - .02, h * solid + .2, .008), (w / 2, h * solid / 2 + .1, -.030), P, bevel=0, grain='y'), box((w - .02, h - h * solid - .22, .006), (w / 2, (h + h * solid + .2) / 2, -.029), 'paper-glow', bevel=0)], placed(x, y, z, math.radians(turn)))


def stone_lantern(circuit, x, z, s=1.0, y=None, watts=10, turn=0.0, mat='old-stone'):
    """A stone lamp: foot, shaft, a chamber open on four sides, a hat."""
    y = ground(x, z) if y is None else y; six = dict(segs=6); p = [lathe([(0, 0), (.30, 0), (.30, .10), (.24, .16), (.13, .22), (0, .22)], (0, -.04, 0), mat, **six), lathe([(.11, 0), (.095, .3), (.105, .58), (0, .58)], (0, .16, 0), mat, segs=10), lathe([(0, 0), (.13, 0), (.25, .09), (.25, .15), (0, .15)], (0, .72, 0), mat, **six)]
    for i in range(4): a = math.pi / 4 + i * math.pi / 2; p.append(box((.065, .27, .065), (.135 * math.cos(a), 1.00, .135 * math.sin(a)), mat, bevel=.006, rot=(0, 45, 0)))
    p += [box((.20, .035, .20), (0, .885, 0), mat, bevel=0), box((.20, .035, .20), (0, 1.12, 0), mat, bevel=0), lathe([(0, 0), (.29, .035), (.315, .085), (.19, .15), (.10, .235), (0, .25)], (0, 1.12, 0), mat, **six), lathe([(.05, 0), (.075, .05), (.06, .11), (0, .17)], (0, 1.38, 0), mat, segs=8), lathe([(0, -.05), (.045, -.03), (.05, .02), (.02, .07), (0, .08)], (0, .985, 0), f'lamp@{circuit}', segs=10)]
    lamp(circuit, Matrix(), x, y + .99 * s, z, watts * s, .04); return set_down(p, placed(x, y, z, turn) @ Matrix.Scale(s, 4))


def cased(circuit, m, x, y, z, watts=8, s=1.0):
    """A hanging lantern of wood and paper; m: where its building will stand."""
    p = [box((.03 * s, .34 * s, .03 * s), (x + a * .11 * s, y, z + b * .11 * s), W, bevel=0) for a in (-1, 1) for b in (-1, 1)] + [box((.29 * s, .025, .29 * s), (x, y + k * .17 * s, z), W, bevel=0) for k in (-1, 1)] + [box((.205 * s, .31 * s, .205 * s), (x, y, z), f'lamp@{circuit}', bevel=0), tube([(x, y + .17 * s, z), (x, y + .5 * s, z)], .005, 'black-metal', segs=5)]
    for k in (-.5, .5): p += [box((.225 * s, .010, .225 * s), (x, y + k * .2 * s, z), W, bevel=0)]
    lamp(circuit, m, x, y, z, watts, .06); return p


def planks(x0, x1, z0, z1, top, mat, wide=.15, t=.03):
    """Boards along x, all in the light of one card."""
    n = max(1, round((z1 - z0) / wide)); w = (z1 - z0) / n; p = [box((x1 - x0, t, w - .006), ((x0 + x1) / 2, top - t / 2, z0 + w * (i + .5)), mat, bevel=0, grain='x') for i in range(n)]
    return one_light(p, (x0, top + .004, z1), (x1 - x0, 0, 0), (0, 0, z0 - z1))


def round_wall(w, h, cx, cy, R0, n=40, t=.07):
    """A plaster wall with a round window."""
    b = Bulk(); ring = [(cx + R0 * math.cos(6.28318 * i / n), cy + R0 * math.sin(6.28318 * i / n)) for i in range(n)]
    def edge(a): dx, dy = math.cos(a), math.sin(a); k = min((w / 2 * (1 if dx > 0 else -1) - cx) / dx if abs(dx) > 1e-6 else 9, ((h if dy > 0 else 0) - cy) / dy if abs(dy) > 1e-6 else 9); return (cx + dx * k, cy + dy * k)
    corners = sorted(math.atan2(y - cy, x - cx) % 6.28318 for x in (-w / 2, w / 2) for y in (0, h))
    for z, fl in ((t / 2, False), (-t / 2, True)):
        for i in range(n):
            a0, a1 = 6.28318 * i / n, 6.28318 * (i + 1) / n; q0, q1 = edge(a0), edge(a1); r0, r1 = ring[i], ring[(i + 1) % n]; mid = [edge(c) for c in corners if a0 < c < a1]
            b.fan([(r0[0], r0[1], z), *[(q_[0], q_[1], z) for q_ in (q0, *mid, q1)], (r1[0], r1[1], z)], fl)
    return [b.object('round-wall', 'lime', smooth=False), tube([(x, y, 0) for x, y in ring + ring[:2]], .045, W, segs=8, caps=False)]


def yard_wall(ax, az, bx, bz, y, h=2.05, t=.34):
    """A wall washed in ochre under a small roof of tiles."""
    L_ = math.hypot(bx - ax, bz - az); turn = math.atan2(-(bz - az) / L_, (bx - ax) / L_); out = [box((L_, h - .35, t), (0, .35 + (h - .35) / 2, 0), 'ochre', bevel=0), box((L_ + .02, .40, t + .08), (0, .18, 0), 'stone', bevel=.01, grain='y'), box((L_ + .05, .10, t + .16), (0, h + .04, 0), 'tile-grey', bevel=.01), box((L_ + .05, .03, .70), (0, h + .069, 0), 'tile-grey', bevel=0)]; b = Bulk(); n = round(L_ / .25); step = (L_ + .06) / n
    for sd in (-1, 1):
        us = [(-L_ / 2 - .03 + step * (i + du), e) for i in range(n) for du, e in ((0, .048), (.2, .03), (.35, 0), (.65, 0), (.8, .03))] + [(L_ / 2 + .03, .048)]
        rows = [[Vector((-sd * u if False else u, h + .30 + e - .30 * d / .36 * .7, sd * d)) for u, e in us] for d in (0, .18, .36)] + [[Vector((u, h + .05, sd * .36)) for u, _ in us]]
        b.grid(rows, flip=sd > 0, cut=[(u + 20, d) for d in (0, .2, .4, .45) for u, _ in us])
    # Its ridge reaches down into the hollows; both ends are closed.
    back = [[Vector((x, h + .20, .085)), *halves(Vector((x, h + .30, 0)), Vector((0, 0, 1)), Vector((0, 1, 0)), .085, 6), Vector((x, h + .20, -.085))] for x in (-L_ / 2 - .06, L_ / 2 + .06)]; b.grid(back, flip=True, cut=[(k * .06 + 20, v) for v in (0, L_) for k in range(8)])
    for row, e in zip(back, (-1, 1)): x = e * (L_ / 2 + .028); b.fan(row, e > 0); b.fan([Vector((x, h + .05, -.355)), Vector((x, h + .10, -.355)), Vector((x, h + .33, 0)), Vector((x, h + .10, .355)), Vector((x, h + .05, .355))], e < 0)
    out.append(b.object('wall-tiles', 'tile-grey')); return set_down(out, placed((ax + bx) / 2, y, (az + bz) / 2, turn))


def words(text, tall, mat, m, down=False):
    c = bpy.data.curves.new('words', 'FONT'); c.font = bpy.data.fonts.load('C:/Windows/Fonts/SIMLI.TTF', check_existing=True); c.body = '\n'.join(text) if down else text; c.size = tall; c.align_x = 'CENTER'; c.align_y = 'CENTER'; c.extrude = .004; c.resolution_u = 3; c.space_character = 1.12; c.space_line = .95; o = bpy.data.objects.new('words', c); bpy.context.scene.collection.objects.link(o); bpy.context.view_layer.update(); me = bpy.data.meshes.new_from_object(o.evaluated_get(bpy.context.evaluated_depsgraph_get())); bpy.data.objects.remove(o)
    me.transform(Matrix(((1, 0, 0, 0), (0, 0, -1, 0), (0, 1, 0, 0), (0, 0, 0, 1)))); me.materials.clear(); me.materials.append(material(mat)); o = bpy.data.objects.new('words', me); bpy.context.scene.collection.objects.link(o)
    if not me.uv_layers: me.uv_layers.new(name='UVMap')
    me.uv_layers[0].name = 'UVMap'; w = tall * (1.3 if down else len(text) * 1.2); h = tall * (len(text) if down else 1.2)
    return set_down(one_light([o], (-w / 2, -h / 2, .012), (w, 0, 0), (0, h, 0)), m)


def plaque(text, w, h, y, z, tilt=12):
    k = placed(0, y, z) @ Matrix.Rotation(math.radians(tilt), 4, 'X'); return set_down([box((w, h, .05), (0, 0, 0), W, bevel=.01, grain='x'), box((w - .10, h - .10, .02), (0, 0, .022), 'ceramic-dark', bevel=0)], k) + words(text, h * .70, 'gilt', k @ Matrix.Translation(Vector((0, -.01, .036))))


def smooth_line(line, k=8):
    """The same curve as `smooth` in src/layout/hill.ts: points (x, z, y)."""
    out = []
    for i in range(len(line) - 1):
        a, b, c, d = (line[min(len(line) - 1, max(0, j))] for j in (i - 1, i, i + 1, i + 2))
        for s in range(k): t = s / k; out.append(tuple(.5 * (2 * b[n] + (c[n] - a[n]) * t + (2 * a[n] - 5 * b[n] + 4 * c[n] - d[n]) * t * t + (3 * b[n] - 3 * c[n] + d[n] - a[n]) * t ** 3) for n in range(3)))
    return out + [tuple(line[-1])]


def flags(pts, wide, size=.46, seed=3, lift=.03, mat='old-stone', joint=.022, floor=None):
    """Broken slabs along a path [(x, z), ...]: every stone has the shape its neighbours leave it. Tops and rims only."""
    r = random.Random(seed); pts = [Vector(p) for p in pts]; s = porch.lengths(pts); rows = round(s[-1] / (size * .86)); across = max(1, round(wide / size)); sites, out = [], []; high = floor or ground
    for i in range(rows + 1):
        d = s[-1] * i / rows; k = min(len(s) - 2, max(j for j in range(len(s)) if s[j] <= d + 1e-9)); t = (pts[k + 1] - pts[k]).normalized(); p = pts[k].lerp(pts[k + 1], (d - s[k]) / max(1e-6, s[k + 1] - s[k])); n = Vector((-t.y, t.x))
        for j in range(-1, across + 1): u = (j + .5 + (.25 if i % 2 else -.25)) / across - .5; sites.append((p + n * (u * wide + r.uniform(-.09, .09)) + t * r.uniform(-.10, .10), 0 <= j < across and 0 < i < rows))
    for k, (c, real) in enumerate(sites):
        if not real: continue
        poly = [c + Vector(v) for v in ((-1, -1), (1, -1), (1, 1), (-1, 1))]
        for m, (o, _) in enumerate(sites):
            L_ = (o - c).length
            if m != k and L_ < 1.6 and len(poly) > 2: poly = porch.clip(poly, c + (o - c) / 2 - (o - c) / L_ * joint, (o - c) / L_)
        if len(poly) < 3 or sum(a.x * b.y - b.x * a.y for a, b in zip(poly, poly[1:] + poly[:1])) < .03: continue
        poly = [v for a, b in zip(poly, poly[1:] + poly[:1]) for v in (a.lerp(b, .16), a.lerp(b, .84))]; mid = sum(poly, Vector((0, 0))) / len(poly); top = lift * r.uniform(.8, 1.2); bm = bmesh.new(); rings = []
        for dy, q_ in ((-.07, 1.0), (top - .008, 1.0), (top, .955)): rings.append([bm.verts.new((v.x, high(v.x, v.y) + dy, v.y)) for v in (mid + (w - mid) * q_ for w in poly)])
        for a, b in zip(rings, rings[1:]):
            for i in range(len(a)): bm.faces.new((a[i], a[(i + 1) % len(a)], b[(i + 1) % len(a)], b[i]))
        lid = bm.faces.new(rings[-1]); outward(bm); bm.normal_update()
        if lid.normal.y < 0: bmesh.ops.reverse_faces(bm, faces=bm.faces[:])
        layer = bm.loops.layers.uv.new('UVMap'); bm.normal_update(); a = r.uniform(0, 6.28); turned = lambda c_: ((c_.x - mid.x) * math.cos(a) - (c_.z - mid.y) * math.sin(a), (c_.x - mid.x) * math.sin(a) + (c_.z - mid.y) * math.cos(a)); T_ = porch.TILE; f_ = min(1, .45 * T_ / max(abs(v) for q_ in bm.verts for v in turned(q_.co))); off = [(r.randrange(4) + .5) * T_ for _ in 'uv']
        for f in bm.faces:
            for lp in f.loops: u, v = turned(lp.vert.co); lp[layer].uv = (u * f_ + off[0], v * f_ + off[1])
        out.append(finish(bm, 'flag', mat, uv=True, smooth=False))
    return out
