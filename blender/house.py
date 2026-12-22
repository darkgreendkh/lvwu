"""The building: one seamless shell from the layout solids, plus frames, glass, fireplace, beams, trims, stairs, deck."""
from lib import *

S = HOUSE['solids']
F1 = HOUSE['levels']['f1']
F2 = HOUSE['levels']['f2']
CEIL = F1 + 2.72
X0, X1, Z0, Z1 = -5.75, 5.75, -3.75, 3.75       # inside faces of the exterior walls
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
    if x < -0.24: return 'bed'
    if x < 3.49 and z < -0.54: return 'bath'
    return 'study' if z > 0.66 else 'landing'


def shell():
    solids = [s for s in S if s['kind'] in ('wall', 'wall-exterior', 'slab', 'roof')]
    f1, rest, upper = [], [], {r: [] for r in ROOMS}
    for c, n in voxel_faces(solids):
        m = [sum(p[i] for p in c) / 4 for i in range(3)]
        x, y, z = (m[i] + n[i] * 0.03 for i in range(3))       # a little into the air the face looks at
        hut = 3.55 < x < 5.88 and -3.88 < z < 0.5 and 6.29 < y < 8.7
        within = abs(m[0]) < 5.999 and abs(m[2]) < 3.999
        ground, first = within and F1 - 0.01 < m[1] < F2 - 0.001, within and F2 - 0.001 <= m[1] < 6.299 and y < 6.3
        if ground or first or hut:
            room = 'landing' if hut else room_at(x, z)
            tiled = first and room == 'bath'
            mat = ('stone-tile' if tiled else 'floor') if n[1] > 0 else 'ceiling' if n[1] < 0 and any(abs(m[1] - t) < 0.01 for t in (3.02, 6.02, 8.7)) else 'plaster'
            (f1 if ground else upper[room]).append((c, n, mat))
        else: rest.append((c, n, 'cladding' if n[1] <= 0 else 'deck' if m[1] < 6.5 else 'black-metal'))
    grain = lambda m, n: {'floor': 2, 'ceiling': 0, 'deck': 0, 'cladding': 1}.get(m)
    return quad_mesh('shell-f1', f1, grain), {r: quad_mesh(f'shell-{r}', q, grain) for r, q in upper.items()}, quad_mesh('shell-rest', rest, grain)


def frames(level_f1):
    out = []
    for s in S:
        if s['kind'] != 'frame': continue
        c, z = s['center'], s['size']
        if (F1 - 0.1 < c[1] < F2) != level_f1: continue
        out.append(box(z, c, 'frame', bevel=0.004))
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
    """Oak treads on dark risers' undersides, slatted screen."""
    parts = []
    for s in S:
        if s['kind'] not in ('tread', 'landing', 'slats') or not s['id'].startswith(f'stairs-{lower}'): continue
        c, z = s['center'], s['size']
        if s['kind'] == 'slats':
            n = round(z[2] / 0.12)
            for i in range(n):
                parts.append(box((0.035, z[1], 0.045), (c[0], c[1], c[2] - z[2] / 2 + (i + 0.5) * z[2] / n), 'trim', bevel=0.004))
            continue
        top = c[1] + z[1] / 2
        parts.append(box((z[0] - 0.004, 0.04, z[2] + (0.02 if s['kind'] == 'tread' else -0.002)), (c[0], top - 0.02, c[2]), 'trim', bevel=0.005, grain='x'))
        parts.append(box((z[0] - 0.006, z[1] - 0.04, z[2] - 0.006), (c[0], c[1] - 0.02, c[2]), 'plaster', bevel=0.002))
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
            parts.append(box((z[0] - 0.03, z[1] - 0.04, z[2] - 0.03), (c[0], c[1] - 0.02, c[2]), 'cladding', bevel=0))
    return parts


def facade():
    """What stands proud of the walls outside: battens, window surrounds, stone plinth, roof edges, the entrance canopy."""
    walls = json.load(open(path('layout/house.json'), encoding='utf8'))['walls']
    level = HOUSE['levels']
    parts = []

    def put(axis, plane, sign, u, y, w, h, out, mat, back=0.0, **more):
        """A box on a wall: `u` along it, `out` how far it sticks out, `back` how far it reaches in."""
        d = plane + sign * (out - back) / 2
        size, at = ((w, h, out + back), (u, y, d)) if axis == 0 else ((out + back, h, w), (d, y, u))
        parts.append(box(size, at, mat, **more))

    holes = {}
    sides = {'south': (0, 4.0, 1), 'north': (0, -4.0, -1), 'west': (2, -6.0, -1), 'east': (2, 6.0, 1),
             'hut-n': (0, -4.0, -1), 'hut-e': (2, 6.0, 1), 'hut-w': (2, 3.43, -1), 'hut-s': (0, 0.62, 1)}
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

    runs = [('south', -6, 6, 0.28, 6.14), ('north', -6, 6, 0.28, 6.14), ('west', -4, 4, 0.28, 6.14), ('east', -4, 4, 0.28, 6.14),
            ('hut-n', 3.43, 6, 6.14, 8.7), ('hut-e', -4, 0.62, 6.14, 8.7), ('hut-w', -3.88, 0.62, 6.3, 8.7), ('hut-s', 3.43, 6, 6.3, 8.7)]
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
    for size, at in (((12.09, 0.7, 0.045), (0, -0.07, 4.0225)), ((12.09, 0.7, 0.045), (0, -0.07, -4.0225)), ((0.045, 0.7, 8), (-6.0225, -0.07, 0)), ((0.045, 0.7, 8), (6.0225, -0.07, 0))):
        parts.append(box(size, at, 'stone', bevel=0.004, grain='y'))
    # Metal edge round the terrace and the stair hut's roof.
    black((12.07, 0.18, 0.13), (0, 6.225, 3.97)); black((9.43 + 0.035, 0.18, 0.13), (-1.302, 6.225, -3.97))
    black((0.13, 0.18, 7.82), (-5.97, 6.225, 0)); black((0.13, 0.18, 3.29), (5.97, 6.225, 2.265))
    for z in (-4.13, 0.81): black((2.86, 0.19, 0.03), (4.71, 8.785, z))
    for x in (3.29, 6.13): black((0.03, 0.19, 4.97), (x, 8.785, -1.66))
    # Entrance: canopy on two rods, a lamp each side; a rainwater pipe at the corner.
    parts.append(box((2.1, 0.05, 1.05), (-1.1, 2.66, -4.53), 'ceiling', bevel=0.002, grain='x'))
    for size, at in (((2.16, 0.11, 0.03), (-1.1, 2.69, -5.07)), ((0.03, 0.11, 1.08), (-2.165, 2.69, -4.54)), ((0.03, 0.11, 1.08), (-0.035, 2.69, -4.54)), ((2.1, 0.012, 1.05), (-1.1, 2.692, -4.53))): black(size, at)
    for x in (-2.0, -0.2): parts.append(tube([(x, 2.73, -4.95), (x, 3.5, -4.0)], 0.009, 'black-metal', segs=8))
    for x in (-1.85, -0.35):
        black((0.07, 0.2, 0.09), (x, 2.05, -4.06))
        parts.append(box((0.05, 0.012, 0.05), (x, 1.945, -4.07), 'wax', bevel=0.002))
    parts.append(tube([(-5.8, 6.12, -4.075), (-5.8, 0.05, -4.075)], 0.036, 'black-metal', segs=12))
    for y in (0.7, 2.4, 4.1, 5.8): black((0.1, 0.03, 0.1), (-5.8, y, -4.05))
    return parts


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
        if s['size'][1] < 0.3: continue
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
    for x in np.arange(-4.55, 5.0, 1.42):
        z1 = Z1 if x < 3.4 else Z1
        z0 = Z0 if x < 3.4 else -0.45
        parts.append(box((0.11, 0.17, z1 - z0), (float(x), CEIL - 0.085, (z0 + z1) / 2), 'beam', bevel=0.006, grain='z'))
    # Oak window boards on the raised windows.
    parts.append(box((0.24, 0.03, 1.66), (-5.76, F1 + 0.5 - 0.0, 2.5), 'trim', bevel=0.005))
    parts.append(box((0.24, 0.03, 1.86), (5.76, F1 + 0.9 - 0.0, 2.0), 'trim', bevel=0.005))
    parts.append(box((1.26, 0.03, 0.2), (1.5, F1 + 1.1 - 0.0, -3.78), 'trim', bevel=0.005))
    # Hand-made tiles behind the worktops.
    for x0, x1, top in ((0.1, 0.87, 1.47), (0.87, 2.13, 1.085), (2.13, 3.43, 1.47)): parts.append(box((x1 - x0, top - 0.9, 0.012), ((x0 + x1) / 2, F1 + (top + 0.9) / 2, -3.744), 'zellige', bevel=0.001))
    parts.append(box((0.012, 0.57, 1.9), (3.424, F1 + 1.185, -2.8), 'zellige', bevel=0.001))
    return parts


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
    rooms = {'bed': (-5.75, -3.75, -0.30, 3.75), 'bath': (-0.18, -3.75, 3.43, -0.60), 'study': (-0.18, 0.72, 5.75, 3.75), 'landing': (-0.18, -0.48, 5.75, 0.60)}
    gaps = {('bed', 'e'): (-0.365, 0.485), ('landing', 'w'): (-0.365, 0.485), ('bath', 's'): (1.0, 1.8), ('landing', 'n'): (1.0, 1.8), ('study', 'n'): (0.075, 0.925), ('landing', 's'): (0.075, 0.925),
            ('bed', 's'): (-5.2, -0.8), ('study', 's'): (0.3, 5.3)}
    def run(room, side, y0, y1, t, mat, cut=None, **more):
        """A strip along one wall, with the door or window left out."""
        x0, z0, x1, z1 = rooms[room]
        a, b = (x0, x1) if side in 'ns' else (z0, z1)
        if (room, side) == ('landing', 'n'): b = 3.43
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
    for side in 'nswe': run('bath', side, 0, 1.2, 0.012, 'zellige', bevel=0); run('bath', side, 1.2, 1.222, 0.026, 'oak', bevel=0.004)
    run('bath', 'n', 1.222, 2.3, 0.0125, 'zellige', cut=(2.42, 3.43), bevel=0.001); run('bath', 'e', 1.222, 2.3, 0.0125, 'zellige', cut=(-3.75, -2.72), bevel=0.001)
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
    out['bed'].append(box((0.24, 0.03, 1.46), (-5.76, F2 + 0.8, 2.4), 'trim', bevel=0.005))
    out['study'].append(box((0.24, 0.03, 1.46), (5.76, F2 + 0.8, 2.3), 'trim', bevel=0.005))
    out['landing'].append(box((0.24, 0.03, 0.96), (5.76, F2 + 1.2, -2.2), 'trim', bevel=0.005))
    out['bath'].append(box((1.96, 0.03, 0.2), (1.0, F2 + 1.3, -3.78), 'trim', bevel=0.005))
    # Bedroom curtains.
    y, z = F2 + 2.6, 3.56
    out['bed'].append(tube([(-5.6, y, z), (-0.45, y, z)], 0.011, 'black-metal', segs=10))
    for x in (-5.55, -3.0, -0.5): out['bed'].append(box((0.016, 0.03, 0.19), (x, y, 3.66), 'black-metal'))
    for x0, x1, seed in ((-5.6, -4.95, 5), (-1.05, -0.45, 6)): out['bed'].append(curtain(x0, x1, y - 0.03, F2 + 0.012, z, seed, 8))
    # Small round ceiling lights.
    for room, x, z in (('bath', 1.6, -2.1), ('landing', 1.4, 0.06), ('landing', 4.4, 0.06)):
        out[room] += [lathe([(0.105, 0), (0.11, -0.004), (0.11, -0.05), (0.10, -0.05)], (x, F2 + 2.72, z), 'black-metal', segs=32), lathe([(0.102, -0.046), (0.06, -0.053), (0, -0.055)], (x, F2 + 2.72, z), 'glow', segs=32)]
    return out


def curtains():
    y, z = F1 + 2.62, 3.56
    parts = [tube([(-5.6, y, z), (5.6, y, z)], 0.011, 'black-metal', segs=10)]
    for x in (-5.6, -1.6, 1.6, 5.6): parts.append(box((0.016, 0.03, 0.19), (x * 0.99, y, 3.66), 'black-metal'))
    spans = [(-5.66, -5.18, 1), (-1.55, -1.24, 2), (1.24, 1.55, 3), (5.18, 5.66, 4)]
    spans = [spans[0], spans[3]]
    for x0, x1, seed in spans:
        parts.append(curtain(x0, x1, y - 0.03, F1 + 0.012, z, seed, 7))
        for i in range(8): parts.append(lathe([(0.016, -0.002), (0.019, 0), (0.016, 0.002), (0.0145, 0)], (x0 + (x1 - x0) * i / 7, y, z), 'black-metal', segs=14, rot=(0, 0, 90)))
    return parts


def build():
    f1, upper, rest = shell()
    stone, chimney = fireplace()
    rail_parts, rail_glass = rails()
    fixed = upper_fixed()
    fixed['landing'] += stairs('f2')
    fixed['bed'].append(chimney[0])
    import upstairs
    import things
    for more in (upstairs.hangings(), things.upstairs_things()):
        for room, parts in more.items(): fixed[room] += flat(parts)
    rooms = []
    for r in ROOMS:
        rooms += [upper[r], join(f'fixed-{r}', flat(fixed[r]))]
        for o in rooms[-2:]: o['room'] = r
    return {
        'shell-f1': [f1],
        'fixed-f1': [join('fixed-f1', flat([frames(True), stairs('f1'), stone, trims(), curtains(), things.hall()]))],
        'upper': rooms,
        'outside': [rest, join('fixed-rest', flat([frames(False), chimney[1:], rail_parts, facade()])), join('deck', deck()), *things.yard()],
        'glass': [glass(), rail_glass],
    }
