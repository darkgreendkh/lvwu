"""The building: one seamless shell from the layout solids, plus frames, glass, fireplace, beams, trims, stairs, deck."""
from lib import *

S = HOUSE['solids']
F1 = HOUSE['levels']['f1']
F2 = HOUSE['levels']['f2']
CEIL = F1 + 2.72
HANDRAIL = 0.92      # above the step edges; src/world/meshes.ts
lo = lambda s: [s['center'][i] - s['size'][i] / 2 for i in range(3)]
hi = lambda s: [s['center'][i] + s['size'][i] / 2 for i in range(3)]


def voxel_faces(solids):
    """Union of axis-aligned boxes -> boundary quads (corners, normal). No hidden or doubled faces, no T-gaps."""
    cuts = [np.array(sorted({round(v, 4) for s in solids for v in (lo(s)[a], hi(s)[a])})) for a in range(3)]
    full = np.zeros([len(c) + 1 for c in cuts], bool)          # one empty layer all round
    for s in solids:
        i = [slice(np.searchsorted(cuts[a], round(lo(s)[a], 4)) + 1, np.searchsorted(cuts[a], round(hi(s)[a], 4)) + 1) for a in range(3)]
        full[tuple(i)] = True
    for a in range(3):
        d = np.diff(full.astype(np.int8), axis=a)
        for idx in np.argwhere(d != 0):
            n = [0, 0, 0]; n[a] = -int(d[tuple(idx)])
            u, v = [i for i in range(3) if i != a]
            c = []
            for du, dv in ((0, 0), (1, 0), (1, 1), (0, 1)):
                p = [0, 0, 0]
                p[a] = cuts[a][idx[a]]
                p[u] = cuts[u][idx[u] - 1 + du]
                p[v] = cuts[v][idx[v] - 1 + dv]
                c.append(p)
            yield c, n


def quad_mesh(name, faces, grain_of):
    """faces: (corners, normal, material name). Coplanar neighbours of one material are merged."""
    bm = bmesh.new()
    names = sorted({m for _, _, m in faces})
    verts = {}
    for c, n, m in faces:
        q = [verts.setdefault(tuple(round(x, 4) for x in p), None) or verts.__setitem__(tuple(round(x, 4) for x in p), bm.verts.new(p)) or verts[tuple(round(x, 4) for x in p)] for p in c]
        f = bm.faces.new(q)
        f.normal_update()
        if f.normal.dot(Vector(n)) < 0: f.normal_flip()
        f.material_index = names.index(m)
    bmesh.ops.dissolve_limit(bm, angle_limit=0.01, verts=bm.verts[:], edges=bm.edges[:], delimit={'MATERIAL', 'NORMAL'})
    bm.normal_update()
    layer = bm.loops.layers.uv.new('UVMap')
    for f in bm.faces:
        for lp in f.loops: lp[layer].uv = project(lp.vert.co, f.normal, grain_of(names[f.material_index], f.normal))
    ob = finish(bm, name, None, uv=True, smooth=False)
    for m in names: ob.data.materials.append(material(m))
    return ob


ROOMS = ('bed', 'bath', 'study', 'landing')


def room_at(x, z):
    """Upstairs room a point belongs to."""
    if x < BED_E: return 'bed'
    if x < STAIR_W and z < BATH_S: return 'bath'
    return 'study' if z > STUDY_N else 'landing'


def shell():
    solids = [s for s in S if s['kind'] in ('wall', 'wall-exterior', 'slab', 'roof')]
    f1, rest, upper = [], [], {r: [] for r in ROOMS}
    for c, n in voxel_faces(solids):
        m = [sum(p[i] for p in c) / 4 for i in range(3)]
        x, y, z = (m[i] + n[i] * 0.03 for i in range(3))       # a little into the air the face looks at
        hut = HX0 + 0.12 < x < HX1 - 0.12 and HZ0 + 0.12 < z < HZ1 - 0.12 and 6.29 < y < 8.7
        within = OX0 + 0.001 < m[0] < OX1 - 0.001 and OZ0 + 0.001 < m[2] < OZ1 - 0.001
        ground, first = within and F1 - 0.01 < m[1] < F2 - 0.001, within and F2 - 0.001 <= m[1] < 6.299 and y < 6.3
        if ground or first or hut:
            room = 'landing' if hut else room_at(x, z)
            tiled = first and room == 'bath'
            mat = ('stone-tile' if tiled else 'floor') if n[1] > 0 else 'ceiling' if n[1] < 0 and any(abs(m[1] - t) < 0.01 for t in (3.02, 6.02, 8.7)) else 'plaster'
            (f1 if ground else upper[room]).append((c, n, mat))
        else: rest.append((c, n, 'cladding' if n[1] <= 0 else 'deck' if m[1] < 6.5 else 'black-metal'))
    grain = lambda m, n: {'floor': 2, 'ceiling': 0, 'deck': 0, 'cladding': 1}.get(m)
    return quad_mesh('shell-f1', f1, grain), {r: quad_mesh(f'shell-{r}', q, grain) for r, q in upper.items()}, quad_mesh('shell-rest', rest, grain)


def frames():
    """Frames of all windows by the room they are in, whose light falls on them: 'hall' downstairs."""
    out = {r: [] for r in ('hall', *ROOMS)}
    for s in S:
        if s['kind'] != 'frame': continue
        c, z = s['center'], s['size']
        out['hall' if F1 - 0.1 < c[1] < F2 else 'landing' if c[1] > 6.3 else room_at(c[0], c[2])].append(box(z, c, 'frame', bevel=0.004))
    return out


def glass():
    parts = []
    for s in S:
        if s['kind'] == 'glass': parts.append(box([v - (0.0 if v > 0.1 else 0.022) for v in s['size']], s['center'], 'glass', bevel=0))
    return join('glass', parts)


def rails():
    """Terrace: glass panels under an oak handrail."""
    parts, panes = [], []
    for s in S:
        if s['kind'] != 'rail': continue
        c, z = s['center'], s['size']
        long = 0 if z[0] > z[2] else 2
        top = c[1] + z[1] / 2
        size = [0.05, 0.035, 0.05]; size[long] = z[long]
        parts.append(box(size, (c[0], top - 0.018, c[2]), 'trim', bevel=0.006))
        n = max(1, round(z[long] / 1.5))
        for i in range(n):
            w = z[long] / n
            p = [c[0], c[1] - 0.02, c[2]]; p[long] = c[long] - z[long] / 2 + w * (i + 0.5)
            g = [0.01, z[1] - 0.1, 0.01]; g[long] = w - 0.02
            panes.append(box(g, p, 'glass', bevel=0))
        for i in range(n + 1):
            p = [c[0], c[1] - 0.02, c[2]]; p[long] = c[long] - z[long] / 2 + min(max(i * z[long] / n, 0.02), z[long] - 0.02)
            parts.append(box([0.025, z[1] - 0.04, 0.025], p, 'black-metal'))
    return parts, join('rail-glass', panes)


def stairs(lower):
    """Oak treads on plastered steps, a rail on either side of the well."""
    parts = []
    for s in S:
        if s['kind'] not in ('tread', 'landing') or not s['id'].startswith(f'stairs-{lower}'): continue
        c, z = s['center'], s['size']
        top = c[1] + z[1] / 2
        parts.append(box((z[0] - 0.004, 0.04, z[2] + (0.02 if s['kind'] == 'tread' else -0.002)), (c[0], top - 0.02, c[2]), 'trim', bevel=0.005, grain='x'))
        parts.append(box((z[0] - 0.006, z[1] - 0.04, z[2] - 0.006), (c[0], c[1] - 0.02, c[2]), 'plaster', bevel=0.002))
    first = 0 if lower == 'f1' else 2
    for r in HOUSE['handrails'][first:first + 2]:
        x, line = r['x'], r['points']
        at = lambda z: float(np.interp(-z, [-q[1] for q in line], [q[0] for q in line])) if line[0][1] > line[-1][1] else float(np.interp(z, [q[1] for q in line], [q[0] for q in line]))
        parts.append(tube([(x, y + HANDRAIL, z) for y, z in line], 0.024, 'trim', segs=14, smooth_path=4 if len(line) > 2 else 0))
        # A flat steel stringer covers the folded edge of the steps; the balusters stand on it.
        for (y0, z0), (y1, z1) in zip(line, line[1:]):
            tilt, long = math.degrees(math.atan2(y1 - y0, z1 - z0)), math.hypot(y1 - y0, z1 - z0)
            if abs(y1 - y0) > 0.01: parts.append(box((0.012, 0.2, long + 0.03), (x, (y0 + y1) / 2 - 0.115, (z0 + z1) / 2), 'black-metal', bevel=0.002, rot=(-tilt, 0, 0)))
        a, b = min(q[1] for q in line), max(q[1] for q in line); n = round((b - a) / 0.105)
        for i in range(1, n):
            z = a + (b - a) * i / n; parts.append(tube([(x, at(z) - 0.03, z), (x, at(z) + HANDRAIL - 0.01, z)], 0.0065, 'black-metal', segs=8, caps=False))
    # Oak boards where steps and landing meet the walls.
    s = RAW['stairs']
    for r, wall in zip(HOUSE['handrails'][first:first + 2], (s['up'][1] - 0.007, s['back'][0] + 0.007)):
        (y0, z0), (y1, z1) = r['points'][:2]
        parts.append(box((0.014, 0.3, math.hypot(y1 - y0, z1 - z0) + 0.34), (wall, (y0 + y1) / 2 - 0.02, (z0 + z1) / 2), 'trim', bevel=0.002, grain='z', rot=(-math.degrees(math.atan2(y1 - y0, z1 - z0)) if z1 > z0 else 180 - math.degrees(math.atan2(y1 - y0, z1 - z0)), 0, 0)))
    y, zl = HOUSE['handrails'][first]['points'][1]; ze = s['zEnd']
    for x in (s['up'][1] - 0.007, s['back'][0] + 0.007): parts.append(box((0.014, 0.1, zl - ze), (x, y + 0.05, (zl + ze) / 2), 'trim', bevel=0.002, grain='z'))
    parts.append(box((s['up'][1] - s['back'][0], 0.1, 0.014), ((s['up'][1] + s['back'][0]) / 2, y + 0.05, ze + 0.007), 'trim', bevel=0.002, grain='x'))
    # One post where two rails meet: at the foot, on the landing, at the head.
    s, (y0, y1) = RAW['stairs'], (HOUSE['levels'][lower], HOUSE['levels']['f2' if lower == 'f1' else 'f3'])
    rise = (y1 - y0) / s['risers']; x = sum(s['divider']) / 2
    for y, z, more in ((y0, s['zStart'], rise), (y0 + s['firstFlightRisers'] * rise, s['zStart'] - (s['firstFlightRisers'] - 1) * s['tread'], rise), *(((y1, s['zStart'], 0),) if lower == 'f2' else ())):
        parts.append(box((0.1, HANDRAIL + more + 0.07 + 0.12, 0.06), (x, y + (HANDRAIL + more + 0.07 - 0.12) / 2, z + 0.012), 'trim', bevel=0.006, grain='y'))
    return parts


BOARD = 0.145       # the seams are drawn by the web page's shader on this grid of world z (src/render/surfaces.ts)


def deck():
    """Boards edge to edge, all running along x, on dark skirts; jetty on posts."""
    parts = []
    for p in LAYOUT['decks']:
        c, z = p['center'], p['size']
        top, z0, z1 = c[1] + z[1] / 2, c[2] - z[2] / 2, c[2] + z[2] / 2
        for i in range(math.floor(z0 / BOARD + 1e-6), math.ceil(z1 / BOARD - 1e-6)):
            a, b = max(z0, i * BOARD), min(z1, (i + 1) * BOARD)
            if b - a > 0.01: parts.append(box((z[0] - rng.random() * 0.006, 0.028, b - a), (c[0], top - 0.014, (a + b) / 2), 'deck', bevel=0, grain='x'))
        if p['id'] == 'jetty':
            for sx in (-1, 1):
                parts.append(box((0.08, 0.14, z[2] - 0.1), (c[0] + sx * (z[0] / 2 - 0.12), top - 0.1, c[2]), 'deck', bevel=0.004))
                for k in range(5):
                    x, at = c[0] + sx * (z[0] / 2 - 0.02), z0 + 0.6 + k * 2.15
                    parts.append(tube([(x, -3.2, at), (x, top + (0.32 if k in (0, 2, 4) else -0.03), at)], 0.065, 'log-bark', segs=12))
            for k in range(5):      # cross beams between the posts
                parts.append(box((z[0] - 0.1, 0.12, 0.08), (c[0], top - 0.23, z0 + 0.6 + k * 2.15), 'deck', bevel=0.004))
        else:
            parts.append(box((z[0] - 0.03, z[1] - 0.04, z[2] - 0.03), (c[0], c[1] - 0.02, c[2]), 'deck-skirt', bevel=0))
    return parts


def outline(points, steps=4):
    """One closed outline of a character (layout/sign.json) as a row of points: between two points that only pull at the line there is one on it, half way."""
    ring = []
    for i, (x, y, on) in enumerate(points):
        nx, ny, after = points[(i + 1) % len(points)]; ring.append((x, y, on))
        if not on and not after: ring.append(((x + nx) / 2, (y + ny) / 2, 1))
    first = next(i for i, p in enumerate(ring) if p[2]); ring = ring[first:] + ring[:first]; out, i = [], 0
    while i < len(ring):
        x, y, _ = ring[i]; out.append((x, y)); cx, cy, on = ring[(i + 1) % len(ring)]
        if on: i += 1; continue
        ex, ey, _ = ring[(i + 2) % len(ring)]
        out += [((1 - t) ** 2 * x + 2 * t * (1 - t) * cx + t * t * ex, (1 - t) ** 2 * y + 2 * t * (1 - t) * cy + t * t * ey) for t in (k / steps for k in range(1, steps))]; i += 2
    return out


def name_board():
    """Walnut beside the front door, the house's name cut 4 mm deep into it and gilded."""
    sign = json.load(open(path('layout/sign.json'), encoding='utf8')); x, y, w, h, deep, tall = -1.87, 1.50, 0.28, 0.68, 0.004, 0.225
    face, floor = OZ0 - 0.0625, OZ0 - 0.0625 + deep
    # Seen from the north, a line of writing runs toward -x.
    marks = [[(x - (px / 1000 - 0.5) * tall, at + (py / 1000 - 0.38) * tall) for px, py in outline(o)] for glyph, at in zip(sign['glyphs'].values(), (1.65, 1.35)) for o in glyph]

    def sheet(rings, z, mat):
        """The area between closed lines, flat, looking north."""
        c = bpy.data.curves.new('sheet', 'CURVE'); c.dimensions = '2D'; c.fill_mode = 'BOTH'
        for ring in rings:
            s = c.splines.new('POLY'); s.points.add(len(ring) - 1); s.use_cyclic_u = True
            for p, (u, v) in zip(s.points, ring): p.co = (u, v, 0, 1)
        o = bpy.data.objects.new('sheet', c); bpy.context.scene.collection.objects.link(o); bpy.context.view_layer.update()
        me = bpy.data.meshes.new_from_object(o.evaluated_get(bpy.context.evaluated_depsgraph_get())); bpy.data.objects.remove(o, do_unlink=True)
        bm = bmesh.new(); bm.from_mesh(me); bmesh.ops.triangulate(bm, faces=bm.faces[:]); layer = bm.loops.layers.uv.get('UVMap') or bm.loops.layers.uv.new('UVMap')
        for v in bm.verts: v.co.z = z
        for f in bm.faces:
            f.normal_update()
            if f.normal.z > 0: f.normal_flip()
            for lp in f.loops: lp[layer].uv = (lp.vert.co.y, lp.vert.co.x)
        assert bm.faces, 'nothing to carve'
        return finish(bm, 'sheet', mat, uv=True)

    def band(ring, z0, z1, mat, more=None):
        """A strip along a closed line from depth z0 to z1, at which it may have become another line."""
        bm = bmesh.new(); layer = bm.loops.layers.uv.new('UVMap'); n = len(ring); a, b = ([bm.verts.new((u, v, z)) for u, v in r] for r, z in ((ring, z0), (more or ring, z1)))
        for i in range(n):
            f = bm.faces.new((a[i], a[(i + 1) % n], b[(i + 1) % n], b[i]))
            for lp in f.loops: lp[layer].uv = (lp.vert.co.y, lp.vert.co.x + lp.vert.co.z)
        return bm, mat

    rim = lambda e: [(x - w / 2 + e, y - h / 2 + e), (x + w / 2 - e, y - h / 2 + e), (x + w / 2 - e, y + h / 2 - e), (x - w / 2 + e, y + h / 2 - e)]
    parts = [box((w, h, 0.0405), (x, y, floor + 0.02025), 'walnut', bevel=0, grain='y'), sheet([rim(0.003), *marks], face, 'walnut'), sheet(marks, floor - 0.0003, 'gilt')]
    bm, mat = band(rim(0.003), face, face + 0.003, 'walnut', rim(0)); bmesh.ops.recalc_face_normals(bm, faces=bm.faces[:])
    c = Vector((x, y, floor))
    for f in bm.faces:
        if f.normal.dot(f.calc_center_median() - c) < 0: f.normal_flip()
    parts.append(finish(bm, 'rim', mat, uv=True))
    for ring in marks:
        bm, mat = band(ring, face, floor, 'gilt'); bm.normal_update()
        # The walls of a cut look into it. Which side that is, an even or odd number of outlines around tells.
        f = max(bm.faces, key=lambda q: q.calc_area()); m = f.calc_center_median() + f.normal * 0.0004; inside = False
        for other in marks:
            for (x0, y0), (x1, y1) in zip(other, other[1:] + other[:1]):
                if (y0 > m.y) != (y1 > m.y) and m.x < (x1 - x0) * (m.y - y0) / (y1 - y0) + x0: inside = not inside
        if not inside: bmesh.ops.reverse_faces(bm, faces=bm.faces[:])
        parts.append(finish(bm, 'cut', mat, uv=True))
    return parts


def facade():
    """What stands proud of the walls outside: battens, window surrounds, stone plinth, roof edges, the entrance canopy."""
    walls = RAW['walls']
    level = HOUSE['levels']
    parts = []

    def put(axis, plane, sign, u, y, w, h, out, mat, back=0.0, **more):
        """A box on a wall: `u` along it, `out` how far it sticks out, `back` how far it reaches in."""
        d = plane + sign * (out - back) / 2
        size, at = ((w, h, out + back), (u, y, d)) if axis == 0 else ((out + back, h, w), (d, y, u))
        parts.append(box(size, at, mat, **more))

    holes = {}
    sides = {'south': (0, OZ1, 1), 'north': (0, OZ0, -1), 'west': (2, OX0, -1), 'east': (2, OX1, 1),
             'hut-n': (0, HZ0, -1), 'hut-e': (2, HX1, 1), 'hut-w': (2, HX0, -1), 'hut-s': (0, HZ1, 1)}
    for wall in walls:
        if not wall.get('exterior'): continue
        side = wall['id'].split('-', 1)[1]
        axis, plane, sign = sides[side]
        for o in wall.get('openings', []):
            u, y0, w, h = wall['from'][0 if axis == 0 else 1] + o['at'], level[wall['level']] + o['sill'], o['width'], o['height']
            holes.setdefault(side, []).append((u - w / 2, u + w / 2, y0, y0 + h))
            t = 0.05
            for e in (-1, 1): put(axis, plane, sign, u + e * (w / 2 + t / 2 - 0.012), y0 + h / 2 + (t if o['sill'] else 0) / 2, t, h + t, 0.05, 'frame', 0.06, bevel=0.002)
            put(axis, plane, sign, u, y0 + h + t / 2 - 0.012, w, t, 0.05, 'frame', 0.06, bevel=0.002)
            if o['sill']: put(axis, plane, sign, u, y0 - t / 2 + 0.012, w + 2 * t, t, 0.07, 'frame', 0.06, bevel=0.002)

    runs = [('south', OX0, OX1, 0.28, 6.14), ('north', OX0, OX1, 0.28, 6.14), ('west', OZ0, OZ1, 0.28, 6.14), ('east', OZ0, OZ1, 0.28, 6.14),
            ('hut-n', HX0, HX1, 6.14, 8.7), ('hut-e', HZ0, HZ1, 6.14, 8.7), ('hut-w', HZ0 + 0.12, HZ1, 6.3, 8.7), ('hut-s', HX0, HX1, 6.3, 8.7)]
    for side, u0, u1, y0, y1 in runs:
        axis, plane, sign = sides[side]
        n = round((u1 - u0) / 0.29)
        for i in range(n + 1):
            u = u0 + 0.0225 + (u1 - u0 - 0.045) * i / n
            spans = [(y0, y1)]
            for a, b, c, d in holes.get(side, []):
                if a - 0.07 < u < b + 0.07: spans = [q for p0, p1 in spans for q in ((p0, min(p1, c - 0.03)), (max(p0, d + 0.03), p1)) if q[1] - q[0] > 0.06]
            for a, b in spans: put(axis, plane, sign, u, (a + b) / 2, 0.045, b - a, 0.022, 'cladding', bevel=0, grain='y')

    black = lambda size, at: parts.append(box(size, at, 'black-metal', bevel=0.003))
    # Plinth of split stone, the wall's cladding overlapping it.
    w, d, cx, cz = OX1 - OX0, OZ1 - OZ0, (OX0 + OX1) / 2, (OZ0 + OZ1) / 2
    for size, at in (((w + 0.09, 0.7, 0.045), (cx, -0.07, OZ1 + 0.0225)), ((w + 0.09, 0.7, 0.045), (cx, -0.07, OZ0 - 0.0225)), ((0.045, 0.7, d), (OX0 - 0.0225, -0.07, cz)), ((0.045, 0.7, d), (OX1 + 0.0225, -0.07, cz))):
        parts.append(box(size, at, 'stone', bevel=0.004, grain='y'))
    # Metal edge round the terrace and the stair hut's roof.
    black((w + 0.07, 0.18, 0.13), (cx, 6.225, OZ1 - 0.03)); black((HX0 - OX0 + 0.035, 0.18, 0.13), ((HX0 + OX0 - 0.035) / 2, 6.225, OZ0 + 0.03))
    black((0.13, 0.18, d - 0.18), (OX0 + 0.03, 6.225, cz)); black((0.13, 0.18, OZ1 - 0.09 - HZ1), (OX1 - 0.03, 6.225, (OZ1 - 0.09 + HZ1) / 2))
    (rx0, _, rz0), (rx1, _, rz1) = next((b['min'], b['max']) for b in RAW['blocks'] if b['id'] == 'hut-roof')
    for z in (rz0 - 0.01, rz1 + 0.01): black((rx1 - rx0 + 0.04, 0.19, 0.03), ((rx0 + rx1) / 2, 8.785, z))
    for x in (rx0 - 0.01, rx1 + 0.01): black((0.03, 0.19, rz1 - rz0 + 0.05), (x, 8.785, (rz0 + rz1) / 2))
    # Entrance: canopy on two rods, a lamp each side; a rainwater pipe at the corner.
    parts.append(box((2.1, 0.05, 1.05), (-1.1, 2.66, OZ0 - 0.53), 'ceiling', bevel=0.002, grain='x'))
    for size, at in (((2.16, 0.11, 0.03), (-1.1, 2.69, OZ0 - 1.07)), ((0.03, 0.11, 1.08), (-2.165, 2.69, OZ0 - 0.54)), ((0.03, 0.11, 1.08), (-0.035, 2.69, OZ0 - 0.54)), ((2.1, 0.012, 1.05), (-1.1, 2.692, OZ0 - 0.53))): black(size, at)
    for x in (-2.0, -0.2): parts.append(tube([(x, 2.73, OZ0 - 0.95), (x, 3.5, OZ0)], 0.009, 'black-metal', segs=8))
    for x in (-1.85, -0.35):
        black((0.07, 0.2, 0.09), (x, 2.05, OZ0 - 0.06))
        parts.append(box((0.05, 0.012, 0.05), (x, 1.945, OZ0 - 0.07), 'wax', bevel=0.002))
    parts.append(tube([(-5.8, 6.12, OZ0 - 0.075), (-5.8, 0.05, OZ0 - 0.075)], 0.036, 'black-metal', segs=12))
    for y in (0.7, 2.4, 4.1, 5.8): black((0.1, 0.03, 0.1), (-5.8, y, OZ0 - 0.05))
    return parts + name_board()


def fireplace():
    """Slate-clad chimney breast with real relief, an open firebox, an oak mantel and laid logs."""
    solids = [s for s in S if s['kind'] == 'stone']
    ground = [s for s in solids if s['center'][1] < F2]
    box_lo, box_hi = (-5.6, F1 + 0.24, -0.12), (-5.1, F1 + 0.86, 0.72)
    disp = cv_gray('castle_wall_slates_disp_2k.jpg', 'castle_wall_slates')
    size = TEX['stone']['size']

    def rough(solids_, hole):
        step = 0.03
        lo_all, hi_all = [min(lo(s)[a] for s in solids_) for a in range(3)], [max(hi(s)[a] for s in solids_) for a in range(3)]
        cuts = []
        for a in range(3):
            keys = sorted({round(v, 4) for s in solids_ for v in (lo(s)[a], hi(s)[a])} | ({round(hole[0][a], 4), round(hole[1][a], 4)} if hole else set()))
            keys = [k for k in keys if lo_all[a] - 1e-6 <= k <= hi_all[a] + 1e-6]
            line = [keys[0]]
            for p, q in zip(keys, keys[1:]):
                m = max(1, round((q - p) / step)); line += [p + (q - p) * i / m for i in range(1, m + 1)]
            cuts.append(np.array(line))
        mid = [(c[1:] + c[:-1]) / 2 for c in cuts]
        g = np.meshgrid(*mid, indexing='ij')
        full = np.zeros(g[0].shape, bool)
        for s in solids_:
            full |= np.all([(g[a] > lo(s)[a]) & (g[a] < hi(s)[a]) for a in range(3)], 0)
        if hole: full &= ~np.all([(g[a] > hole[0][a]) & (g[a] < hole[1][a]) for a in range(3)], 0)
        full = np.pad(full, 1)
        bm = bmesh.new(); verts = {}; layer = bm.loops.layers.uv.new('UVMap')
        for a in range(3):
            d = np.diff(full.astype(np.int8), axis=a)
            u, v = [i for i in range(3) if i != a]
            for idx in np.argwhere(d != 0):
                sign = -int(d[tuple(idx)])
                at = cuts[a][idx[a]]
                if a == 0 and at < X0 + 0.01: continue                     # against the wall
                if a == 1 and (at < F1 + 0.01 or abs(at - CEIL) < 0.01): continue
                q = []
                for du, dv in ((0, 0), (1, 0), (1, 1), (0, 1)):
                    p = [0, 0, 0]; p[a] = idx[a]; p[u] = idx[u] - 1 + du; p[v] = idx[v] - 1 + dv
                    k = tuple(int(i) for i in p)
                    if k not in verts: verts[k] = bm.verts.new([cuts[i][k[i]] for i in range(3)])
                    q.append(verts[k])
                f = bm.faces.new(q); f.normal_update()
                n = [0, 0, 0]; n[a] = sign
                if f.normal.dot(Vector(n)) < 0: f.normal_flip()
                for lp in f.loops: lp[layer].uv = project(lp.vert.co, n)
        bm.normal_update()
        move_ = []
        for v in bm.verts:
            if v.is_boundary: continue
            h = np.mean([disp[int((1 - (lp[layer].uv.y / size) % 1) * 1023), int(((lp[layer].uv.x / size) % 1) * 1023)] for lp in v.link_loops])
            move_.append((v, v.normal * ((h - 0.55) * 0.045)))
        for v, m in move_: v.co += m
        return finish(bm, 'stone', 'stone', uv=True)
    parts = [rough(ground, (box_lo, box_hi))]
    others = [rough([s], None) for s in solids if s['center'][1] >= F2]
    zc = (box_lo[2] + box_hi[2]) / 2
    w, h = box_hi[2] - box_lo[2], box_hi[1] - box_lo[1]
    # Firebox lining, set inside the stone, and its steel surround.
    parts += [box((0.02, h, w), (-5.6, (box_lo[1] + box_hi[1]) / 2, zc), 'soot', bevel=0)]
    for z in (box_lo[2] + 0.012, box_hi[2] - 0.012): parts.append(box((0.44, h, 0.02), (-5.37, (box_lo[1] + box_hi[1]) / 2, z), 'soot', bevel=0))
    parts += [box((0.44, 0.02, w), (-5.37, box_hi[1] - 0.012, zc), 'soot', bevel=0), box((0.44, 0.03, w), (-5.37, box_lo[1] + 0.015, zc), 'soot', bevel=0)]
    for z in (box_lo[2] + 0.005, box_hi[2] - 0.005): parts.append(box((0.05, h + 0.03, 0.03), (-5.135, (box_lo[1] + box_hi[1]) / 2, z), 'black-metal'))
    for y in (box_lo[1], box_hi[1]): parts.append(box((0.05, 0.03, w + 0.04), (-5.135, y, zc), 'black-metal'))
    parts.append(box((0.70, 0.075, 1.98), (-5.41, F1 + 1.25 + 0.03, 0.3), 'beam', bevel=0.008, grain='z'))
    # Logs on a grate.
    for z in (0.12, 0.3, 0.48): parts.append(box((0.3, 0.012, 0.012), (-5.36, box_lo[1] + 0.08, z), 'black-metal'))
    for i, (x, y, r, a) in enumerate(((-5.45, 0.14, 0.05, 4), (-5.33, 0.135, 0.045, -5), (-5.39, 0.22, 0.05, 9))):
        parts += log((x, box_lo[1] + y, zc), 0.5, r, a, i)
    return parts, others


def cv_gray(file, folder):
    img = bpy.data.images.load(path('assets/raw', folder, file)); img.scale(1024, 1024)
    a = np.empty(1024 * 1024 * 4, np.float32); img.pixels.foreach_get(a)
    bpy.data.images.remove(img)
    return a.reshape(1024, 1024, 4)[::-1, :, 0]


def log(at, length, r, turn, seed):
    """One split-free log lying along z, turned about the vertical."""
    a = math.radians(turn)
    pts, radii = [], []
    for i in range(7):
        t = i / 6 - 0.5
        pts.append((at[0] + math.sin(a) * t * length + 0.006 * math.sin(seed + i), at[1] + 0.004 * math.cos(seed * 2 + i), at[2] + math.cos(a) * t * length))
        radii.append(r * (1 + 0.06 * math.sin(seed * 5 + i * 2.1)))
    body = tube(pts, radii, 'log-bark', segs=14, caps=False)
    ends = []
    for p, d in ((pts[0], -1), (pts[-1], 1)):
        e = lathe([(r * 0.97, 0), (r * 0.9, 0.003), (0, 0.004)], (0, 0, 0), 'log-end', segs=14)
        e.data.transform(Matrix.Translation(V(*p)) @ Matrix.Rotation(a, 4, 'Z') @ Matrix.Rotation(math.radians(90 if d > 0 else -90), 4, 'X'))
        ends.append(e)
    return [body, *ends]


def trims():
    """Skirting boards, ceiling beams, window boards and the front door mat of the ground floor."""
    parts = []
    h, t = 0.09, 0.014
    for s in S:
        if s['kind'] not in ('wall', 'wall-exterior') or abs(lo(s)[1] - F1) > 0.01: continue
        if s['size'][1] < 0.3 or 'under' in s['id']: continue
        a, b = lo(s), hi(s)
        alongx = '-south' in s['id'] or '-north' in s['id'] or 'closet' in s['id'] or s['size'][0] > s['size'][2] and 'west' not in s['id'] and 'east' not in s['id'] and 'stair-w' not in s['id']
        faces = []
        if alongx:
            if b[2] < Z1 + 0.01: faces.append((b[2] + t / 2, 1))
            if a[2] > Z0 - 0.01: faces.append((a[2] - t / 2, -1))
            for z, _ in faces: parts.append(box((b[0] - a[0], h, t), ((a[0] + b[0]) / 2, F1 + h / 2, z), 'plaster', bevel=0.003))
        else:
            if b[0] < X1 + 0.01: faces.append((b[0] + t / 2, 1))
            if a[0] > X0 - 0.01: faces.append((a[0] - t / 2, -1))
            for x, _ in faces: parts.append(box((t, h, b[2] - a[2]), (x, F1 + h / 2, (a[2] + b[2]) / 2), 'plaster', bevel=0.003))
    for x in np.arange(-4.55, X1 - 0.2, 1.42):
        z0 = Z0 if x < HX0 else RAW['stairs']['zStart'] + 0.06
        parts.append(box((0.11, 0.17, Z1 - z0), (float(x), CEIL - 0.085, (z0 + Z1) / 2), 'beam', bevel=0.006, grain='z'))
    parts += [b for _, b in window_boards('f1')]
    # Hand-made tiles behind the worktops, lower under the sink window.
    sink, east, fridge = next(o for o in opening_list('f1') if o[0]['id'] == 'f1-sink-window'), HX0, next(f for f in HOUSE['furniture'] if f['id'] == 'fridge')
    a, b = sink[1] - sink[0]['width'] / 2 - 0.03, sink[1] + sink[0]['width'] / 2 + 0.03
    for x0, x1, top in ((0.1, a, 1.47), (a, b, 1.085), (b, east, 1.47)): parts.append(box((x1 - x0, top - 0.9, 0.012), ((x0 + x1) / 2, F1 + (top + 0.9) / 2, Z0 + 0.006), 'zellige', bevel=0.001))
    z1 = fridge['base'][2] - fridge['size'][0] / 2
    parts.append(box((0.012, 0.57, z1 - Z0), (east - 0.006, F1 + 1.185, (Z0 + z1) / 2), 'zellige', bevel=0.001))
    parts.append(box((0.012, 0.18, 0.66), (east - 0.006, F1 + 1.56, z1 - 0.33), 'zellige', bevel=0.001))      # up to the hood
    return parts


def opening_list(level):
    """(opening, its middle along the wall, wall runs along x?, inner face, direction into the room) for the outside walls of one storey."""
    for wall in RAW['walls']:
        if not wall.get('exterior') or wall['level'] != level: continue
        alongx = wall['to'][0] != wall['from'][0]
        plane, u0 = wall['from'][1 if alongx else 0], wall['from'][0 if alongx else 1]
        into = -1 if plane > 0 else 1
        for o in wall.get('openings', []): yield o, u0 + o['at'], alongx, plane + into * wall.get('thickness', RAW['exteriorThickness']) / 2, into


def window_boards(level):
    """Oak boards on the raised windows: (a spot in the room, board)."""
    out = []
    for o, u, alongx, face, into in opening_list(level):
        if o['type'] != 'window' or o['sill'] < 0.1: continue
        # Over the sink it ends short of the tap that rises before it.
        y, w, over = HOUSE['levels'][level] + o['sill'], o['width'] + 0.06, 0.022 if o['id'] == 'f1-sink-window' else 0.09
        deep = (0.11 if alongx else 0.15) + over
        at = face - into * (deep / 2 - over)
        out.append(((u, face + into * 0.3) if alongx else (face + into * 0.3, u), box((w, 0.03, deep) if alongx else (deep, 0.03, w), (u, y, at) if alongx else (at, y, u), 'trim', bevel=0.005)))
    return out


def curtain(x0, x1, top, bottom, z, seed, folds):
    """Linen hanging in soft folds, gathered between x0 and x1."""
    bm = bmesh.new(); layer = bm.loops.layers.uv.new('UVMap')
    nx, ny = folds * 14, 26
    full = (x1 - x0) * 2.1
    g = []
    for j in range(ny + 1):
        t = j / ny
        y = top + (bottom - top) * t
        row = []
        for i in range(nx + 1):
            u = i / nx
            ph = u * folds * 2 * math.pi + 0.5 * math.sin(u * 11 + seed) + 0.25 * noise.noise(Vector((u * 5, t * 1.6, seed)))
            amp = 0.028 + 0.022 * t + 0.014 * noise.noise(Vector((u * 7, t * 2.2, seed + 9)))
            wide = 1 + 0.05 * t
            x = x0 + (x1 - x0) * (0.5 + (u - 0.5) * wide) + 0.014 * math.cos(ph) + 0.01 * noise.noise(Vector((u * 9, t * 3, seed + 4)))
            row.append(bm.verts.new((x, y, z + amp * math.sin(ph))))
        g.append(row)
    for j in range(ny):
        for i in range(nx):
            f = bm.faces.new((g[j][i], g[j][i + 1], g[j + 1][i + 1], g[j + 1][i]))
            for lp, (a, b) in zip(f.loops, ((i, j), (i + 1, j), (i + 1, j + 1), (i, j + 1))): lp[layer].uv = (a / nx * full, b / ny * (top - bottom))
    return finish(bm, 'curtain', 'curtain', uv=True)


def upper_fixed():
    """Skirting, door casings, window boards, tiles and hangings upstairs, by room."""
    out = {r: [] for r in ROOMS}
    h = 0.06
    rooms = {'bed': (X0, Z0, BED_E - h, Z1), 'bath': (BED_E + h, Z0, STAIR_W - h, BATH_S - h), 'study': (BED_E + h, STUDY_N + h, X1, Z1), 'landing': (BED_E + h, BATH_S + h, X1, STUDY_N - h)}
    span = {}
    for d in HOUSE['doors']: m, w = d['center'][0 if d['along'][0] else 2], d['width'] / 2; span[d['id']] = (m - w, m + w)
    for o, u, *_ in opening_list('f2'): span[o['id']] = (u - o['width'] / 2, u + o['width'] / 2)
    gaps = {('bed', 'e'): span['bedroom'], ('landing', 'w'): span['bedroom'], ('bath', 's'): span['bath'], ('landing', 'n'): span['bath'], ('study', 'n'): span['study'], ('landing', 's'): span['study'],
            ('bed', 's'): span['f2-bed-window'], ('study', 's'): span['f2-study-window']}
    def run(room, side, y0, y1, t, mat, cut=None, **more):
        """A strip along one wall, with the door or window left out."""
        x0, z0, x1, z1 = rooms[room]
        a, b = (x0, x1) if side in 'ns' else (z0, z1)
        if (room, side) == ('landing', 'n'): b = STAIR_W - h
        spans = [(a, b)]
        g = gaps.get((room, side))
        if g: spans = [(a, g[0] - 0.07), (g[1] + 0.07, b)]
        if cut: spans = [(max(p, cut[0]), min(q, cut[1])) for p, q in spans]
        for p, q in spans:
            if q - p < 0.02: continue
            y = F2 + (y0 + y1) / 2
            if side in 'ns': out[room].append(box((q - p, y1 - y0, t), ((p + q) / 2, y, z0 + t / 2 if side == 'n' else z1 - t / 2), mat, **more))
            else: out[room].append(box((t, y1 - y0, q - p), (x0 + t / 2 if side == 'w' else x1 - t / 2, y, (p + q) / 2), mat, **more))
    for room in ('bed', 'study', 'landing'):
        for side in 'nswe': run(room, side, 0, 0.09, 0.014, 'plaster', bevel=0)
    # Bathroom: tiles to shoulder height under an oak ledge, to the top round the shower.
    for side in 'nswe': run('bath', side, 0, 1.2, 0.012, 'celadon', bevel=0); run('bath', side, 1.2, 1.222, 0.026, 'oak', bevel=0.004)
    run('bath', 'n', 1.222, 2.3, 0.0125, 'celadon', cut=(2.98, X1), bevel=0.001); run('bath', 'e', 1.222, 2.3, 0.0125, 'celadon', cut=(Z0, -3.5), bevel=0.001)
    # Oak casings round the doors, both faces.
    for d in HOUSE['doors']:
        if d['id'] not in ('bedroom', 'bath', 'study'): continue
        (x, y, z), w, h = d['center'], d['width'], d['height']
        alongx = abs(d['along'][0]) > 0.5
        for s in (-1, 1):
            face = 0.06 + 0.006
            px, pz = (x, z + s * face) if alongx else (x + s * face, z)
            room = room_at(px, pz)
            for e in (-1, 1):
                o = e * (w / 2 + 0.03)
                out[room].append(box((0.07, h + 0.065, 0.013) if alongx else (0.013, h + 0.065, 0.07), (px + (o if alongx else 0), y + (h + 0.065) / 2, pz + (0 if alongx else o)), 'oak', bevel=0.003, grain='y'))
            out[room].append(box((w - 0.01, 0.07, 0.013) if alongx else (0.013, 0.07, w - 0.01), (px, y + h + 0.03, pz), 'oak', bevel=0.003))
    for (x, z), board in window_boards('f2'): out[room_at(x, z)].append(board)
    # Bedroom curtains.
    y, z = F2 + 2.6, 3.56
    out['bed'].append(tube([(-5.6, y, z), (-0.45, y, z)], 0.011, 'black-metal', segs=10))
    for x in (-5.55, -3.0, -0.5): out['bed'].append(box((0.016, 0.03, 0.19), (x, y, 3.66), 'black-metal'))
    for x0, x1, seed in ((-5.6, -4.95, 5), (-1.05, -0.45, 6)): curtain(x0, x1, y - 0.03, F2 + 0.012, z, seed, 8)
    return out


def curtains():
    """The rail. The cloth itself is drawn by the game, where it can be pulled to (src/world/Curtains.ts); while light is baked it hangs here pushed aside."""
    y, z = F1 + 2.62, 3.56
    parts = [tube([(-5.6, y, z), (X1 - 0.15, y, z)], 0.011, 'black-metal', segs=10)]
    for x in (-5.55, -1.6, 1.6, 4.4, X1 - 0.2): parts.append(box((0.016, 0.03, 0.19), (x, y, 3.66), 'black-metal'))
    for x0, x1, seed in ((-5.66, -5.18, 1), (X1 - 0.57, X1 - 0.09, 4)):
        curtain(x0, x1, y - 0.03, F1 + 0.012, z, seed, 7)
    return parts


def build():
    f1, upper, rest = shell()
    stone, chimney = fireplace()
    rail_parts, rail_glass = rails()
    fixed = upper_fixed()
    held = frames()
    for room in ROOMS: fixed[room] += held[room]
    fixed['landing'] += stairs('f2')
    fixed['bed'].append(chimney[0])
    import upstairs
    import things
    import fixtures
    lamps, switches = fixtures.build(room_at)
    for more in (upstairs.hangings(), things.upstairs_things(), lamps):
        for room in ROOMS: fixed[room] += flat(more[room])
    rooms = []
    for r in ROOMS:
        rooms += [upper[r], join(f'fixed-{r}', flat(fixed[r]))]
        for o in rooms[-2:]: o['room'] = r
    return {
        'shell-f1': [f1],
        'fixed-f1': [join('fixed-f1', flat([held['hall'], stairs('f1'), stone, trims(), curtains(), things.hall(), lamps['hall']])), *switches['hall']],
        'upper': rooms + [o for r in ROOMS for o in switches[r]],
        'outside': [rest, join('fixed-rest', flat([chimney[1:], rail_parts, facade()])), join('deck', deck()), *things.yard()],
        'glass': [glass(), rail_glass],
    }
