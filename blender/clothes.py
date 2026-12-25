"""What the two people wear, cut from the surface MakeHuman keeps for that (CC0) and left to settle on the body as cloth: tops, trousers, a scarf.
Everything is made on the body standing at rest (blender/human.py) and hangs on the same joints.
blender -b -P blender/clothes.py -- woman|man trousers tee knit jumper scarf   -> build/person/<who>-<garment>.npz; the trousers come first, the scarf after the jumper."""
import math, os, sys
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import bmesh, bpy
import numpy as np
from mathutils import Vector
from mathutils.bvhtree import BVHTree
from mathutils.kdtree import KDTree
import human as H

SIDES = {'L': -1, 'R': 1}
SIZE = 0.0125         # how finely cloth is woven, metres
KEEP = os.path.join(H.ROOT, 'build', 'person')
# How the tops are cut: how low they come, how long the sleeves are (upper arm 1, lower arm 2), the neck (wide, front, back), how loose, how stiff, how heavy.
TOPS = {
    'tee': dict(hem=0.80, sleeve=0.62, neck=(0.076, 0.082, 0.012), ease=0.014, slope=0.07, arm_ease=0.012, arm_slope=0.30, bend=1.6, mass=0.16),
    'knit': dict(hem=0.79, sleeve=1.97, neck=(0.074, 0.070, 0.010), ease=0.010, slope=0.08, arm_ease=0.008, arm_slope=0.30, bend=2.4, mass=0.26, cuff=0.004, band=0.009, ribs=0.05, drop=0.006),
    'jumper': dict(hem=0.775, sleeve=1.98, neck=(0.074, 0.070, 0.010), ease=0.014, slope=0.08, arm_ease=0.012, arm_slope=0.30, bend=4.0, mass=0.36, cuff=0.006, band=0.012, ribs=0.065, drop=0.010)}
# How thick their edges are, and how wide the band at the neck.
EDGES = {'tee': (0.0016, 0.016), 'knit': (0.0030, 0.022), 'jumper': (0.0050, 0.032)}


def B(v):
    """Layout axes -> Blender's."""
    v = np.asarray(v, float)
    return np.stack([v[..., 0], -v[..., 2], v[..., 1]], -1)


def P(v):
    v = np.asarray(v, float)
    return np.stack([v[..., 0], v[..., 2], -v[..., 1]], -1)


def new_object(name, v, faces, smooth=True):
    me = bpy.data.meshes.new(name); me.from_pydata(B(v).tolist(), [], [list(f) for f in faces]); me.polygons.foreach_set('use_smooth', [smooth] * len(me.polygons))
    ob = bpy.data.objects.new(name, me); bpy.context.scene.collection.objects.link(ob)
    return ob


def corners(ob):
    v = np.empty(len(ob.data.vertices) * 3); ob.data.vertices.foreach_get('co', v)
    return P(v.reshape(-1, 3))


def place(ob, v):
    ob.data.vertices.foreach_set('co', B(v).ravel()); ob.data.update()


def bake_modifiers(ob):
    dg = bpy.context.evaluated_depsgraph_get(); me = bpy.data.meshes.new_from_object(ob.evaluated_get(dg), preserve_all_data_layers=True, depsgraph=dg)
    old = ob.data; ob.modifiers.clear(); ob.data = me; bpy.data.meshes.remove(old)
    return ob


SLOPE = 8.0           # how far shoulders come down when the arms hang, degrees: src/person/Body.ts


class Hung:
    """The person as one stands about: arms down beside the body. Clothes are cut on that, for that is how they are mostly seen; `back` takes them to the rest everything else is made in."""

    def __init__(self, h, side=(11.0, 6.0), ahead=(1.0, 12.0)):
        self.h = h; self.who = h.who; turn = {}; j = h.joint
        for s, k in SIDES.items():
            up, low = j[f'fore{s}'] - j[f'arm{s}'], j[f'hand{s}'] - j[f'fore{s}']; want = lambda out, fore: np.array([k * math.sin(math.radians(out)), -math.cos(math.radians(out)), -math.tan(math.radians(fore))])
            a, b = want(side[0], ahead[0]), want(side[1], ahead[1]); turn[f'arm{s}'] = H.frame(a, b) @ H.frame(up, low).T; turn[f'fore{s}'] = H.frame(b, -a) @ H.frame(low, -up).T; turn[f'hand{s}'] = turn[f'fore{s}']; turn[f'clav{s}'] = H.about([0, 0, 1], k * -SLOPE)
        self.W, self.at = h.spread(turn); self.weights = h.weights; self.v = h.posed(turn, h.v); self.joint = {n: self.at.get(n, j[n]) for n in j}; self.scale = h.scale; self.eyes = h.eyes

    def back(self, v, w, n=None):
        """Corners (and which way they face) from here to the rest, each the way its own joints go."""
        w = w / w.sum(1, keepdims=True); M = np.zeros((len(v), 3, 3)); t = np.zeros((len(v), 3))
        for i, name in enumerate(H.JOINTS):
            if name in self.W: M += w[:, i, None, None] * self.W[name]; t += w[:, i, None] * (self.at[name] - self.W[name] @ self.h.joint[name])
        out = np.linalg.solve(M, (v - t)[..., None])[..., 0]
        if n is None: return out
        nn = np.einsum('kji,kj->ki', M, n); return out, nn / np.linalg.norm(nn, axis=1, keepdims=True)


class Suit:
    """The tight suit clothes are cut from, and ways to measure the body under it."""

    def __init__(self, h):
        self.h = h; g = H.groups()['helper-tights']; _, _, faces = H.base(); at = {int(i): k for k, i in enumerate(g)}
        self.v = h.v[g]; self.w = h.weights[g]; self.faces = [[at[i] for i in f[0]] for f in faces if f[2] == 'helper-tights']
        self.tree = BVHTree.FromPolygons(self.v.tolist(), self.faces)
        arm = share(self.w, *ARM); self.trunk = [f for f in self.faces if arm[f].mean() < 0.5]; self.arms = [f for f in self.faces if arm[f].mean() >= 0.3]; leg = lambda k: [f for f in self.faces if self.v[f][:, 0].mean() * k > 0 and arm[f].mean() < 0.5]
        self.arm_tree = BVHTree.FromPolygons(self.v.tolist(), self.arms); self.leg_tree = {s: BVHTree.FromPolygons(self.v.tolist(), leg(k)) for s, k in SIDES.items()}

    def trunk_tree(self, *over):
        """The trunk and legs, with whatever is worn over them already."""
        v, faces = [self.v], list(self.trunk)
        for ob in over: n = sum(len(x) for x in v); v.append(corners(ob)); faces += [[i + n for i in p.vertices] for p in ob.data.polygons]
        return BVHTree.FromPolygons(np.concatenate(v).tolist(), faces)

    def weights(self, points):
        """What the spots of the suit nearest to `points` hang on."""
        out = np.zeros((len(points), self.w.shape[1]))
        for k, p in enumerate(points):
            near, _, face, _ = self.tree.find_nearest(p.tolist()); f = self.faces[face]; c = self.v[f]; d = np.linalg.norm(c - np.array(near), axis=1)
            share = 1 / np.maximum(d, 1e-5) ** 1.5; out[k] = (self.w[f] * share[:, None]).sum(0) / share.sum()
        return out

    def fine(self, levels=1):
        """The same surface with four times as many corners."""
        ob = new_object('suit', self.v, self.faces); m = ob.modifiers.new('S', 'SUBSURF'); m.levels = m.render_levels = levels
        return bake_modifiers(ob)


def share(w, *names):
    """How much of each corner hangs on these joints; a name without a side means both."""
    cols = [i for i, n in enumerate(H.JOINTS) if any(n == a or n[:-1] == a and n[-1] in 'LR' for a in names)]
    return w[:, cols].sum(1)


ARM = ('arm', 'armb', 'fore', 'foreb', 'hand', *(f'{f}{k}' for f in H.FINGERS for k in (1, 2, 3)))
LEG = ('thigh', 'thighb', 'shin', 'shinb', 'foot', 'toes')


def trace(bm, field, within=None):
    """Lays edges along the line where `field`, a value per corner, passes through nothing, only among the corners `within`. Corners close to it move onto it, so that no slivers are left."""
    bm.verts.ensure_lookup_table(); f = {v: float(x) for v, x in zip(bm.verts, field)}; free = {v: within is None or bool(within[v.index]) for v in bm.verts}; snap = {}
    crossed = lambda e: f[e.verts[0]] * f[e.verts[1]] < 0 and free[e.verts[0]] and free[e.verts[1]]
    # What lies on an edge or a seam already stays on it.
    may = lambda v, e: e.is_boundary if v.is_boundary else e.seam if any(x.seam for x in v.link_edges) else True
    for e in bm.edges:
        if crossed(e):
            a, b = e.verts; t = f[a] / (f[a] - f[b]); at = a.co.lerp(b.co, t); long = e.calc_length()
            for v, d in ((a, t), (b, 1 - t)):
                if d < 0.42 and d * long < snap.get(v, (1e9,))[0] and may(v, e): snap[v] = (d * long, at)
    for v, (_, at) in snap.items(): v.co = at; f[v] = 0.0
    for e in list(bm.edges):
        if crossed(e): a, b = e.verts; seam = e.seam; other, new = bmesh.utils.edge_split(e, a, f[a] / (f[a] - f[b])); other.seam = seam; f[new] = 0.0; free[new] = True
    for face in list(bm.faces):
        if all(free[v] for v in face.verts) and min(f[v] for v in face.verts) < 0 < max(f[v] for v in face.verts):
            on = [v for v in face.verts if f[v] == 0]
            if len(on) >= 2 and not any(set(on[:2]) == set(e.verts) for e in face.edges): bmesh.utils.face_split(face, on[0], on[1])
    return f


def seam(ob, field, within=None):
    """Sews a seam along a line: the pattern of the cloth starts anew there."""
    bm = bmesh.new(); bm.from_mesh(ob.data); free = {v: within is None or bool(within[v.index]) for v in bm.verts}; f = trace(bm, field, within)
    # Every face now lies on one side of the line or on the other: the seam runs between them.
    side = {x: (1 if sum(f[v] for v in x.verts) >= 0 else -1) if all(free.get(v, True) for v in x.verts) else 0 for x in bm.faces}
    for e in bm.edges:
        if len(e.link_faces) == 2 and side[e.link_faces[0]] * side[e.link_faces[1]] < 0: e.seam = True
    bmesh.ops.triangulate(bm, faces=[x for x in bm.faces if len(x.verts) > 3]); bm.to_mesh(ob.data); bm.free(); ob.data.update()
    return ob


def pieces(ob):
    """The pieces between the seams: which one every face belongs to."""
    f = [tuple(p.vertices) for p in ob.data.polygons]; piece = list(range(len(f))); sewn_ = {tuple(sorted(e.vertices)) for e in ob.data.edges if e.use_seam}; first = {}
    def root(i):
        while piece[i] != i: piece[i] = piece[piece[i]]; i = piece[i]
        return i
    for i, t in enumerate(f):
        for a, b in zip(t, t[1:] + t[:1]):
            e = (a, b) if a < b else (b, a)
            if e in sewn_: continue
            if e in first: piece[root(i)] = root(first[e])
            else: first[e] = i
    return np.array([root(i) for i in range(len(f))])


def corners_of(ob, faces):
    """Which corners belong to these faces."""
    out = np.zeros(len(ob.data.vertices), bool)
    for p, yes in zip(ob.data.polygons, faces):
        if yes: out[list(p.vertices)] = True
    return out


def cut(ob, field):
    """Trims away everything where `field` is below nothing."""
    bm = bmesh.new(); bm.from_mesh(ob.data); f = trace(bm, field)
    bmesh.ops.delete(bm, geom=[face for face in bm.faces if min(f[v] for v in face.verts) < 0 or max(f[v] for v in face.verts) <= 0], context='FACES')
    bmesh.ops.delete(bm, geom=[v for v in bm.verts if not v.link_faces], context='VERTS')
    # Only the one big piece.
    seen, best = set(), []
    for v in bm.verts:
        if v in seen: continue
        stack, piece = [v], [v]; seen.add(v)
        while stack:
            for e in stack.pop().link_edges:
                for o in e.verts:
                    if o not in seen: seen.add(o); stack.append(o); piece.append(o)
        if len(piece) > len(best): best = piece
    bmesh.ops.delete(bm, geom=list(set(bm.verts) - set(best)), context='VERTS'); bm.to_mesh(ob.data); bm.free(); ob.data.update()
    return ob


def even(ob, size, rounds=6):
    """The same surface in triangles all of one size: cloth folds as it likes only where it is woven evenly."""
    bm = bmesh.new(); bm.from_mesh(ob.data); bmesh.ops.triangulate(bm, faces=bm.faces); src = BVHTree.FromBMesh(bm)
    for turn in range(rounds):
        long = [e for e in bm.edges if e.calc_length() > size * 4 / 3]
        for e in long: bmesh.utils.edge_split(e, e.verts[0], 0.5)
        bmesh.ops.triangulate(bm, faces=[f for f in bm.faces if len(f.verts) > 3], quad_method='SHORT_EDGE', ngon_method='BEAUTY')
        moved = set()
        for e in sorted((e for e in bm.edges if e.calc_length() < size * 0.72), key=lambda e: e.calc_length()):
            if not e.is_valid: continue
            a, b = e.verts
            if a in moved or b in moved or a.is_boundary and b.is_boundary and not e.is_boundary: continue
            # Two corners become one only where they share just the two at their sides.
            if len({x.other_vert(a) for x in a.link_edges} & {x.other_vert(b) for x in b.link_edges}) != (1 if e.is_boundary else 2): continue
            if b.is_boundary and not a.is_boundary: a, b = b, a
            at = a.co.copy() if a.is_boundary and not b.is_boundary else (a.co + b.co) / 2; ring = {x.other_vert(b) for x in b.link_edges} | {x.other_vert(a) for x in a.link_edges}
            if any((x.co - at).length > size * 4 / 3 for x in ring): continue
            bmesh.ops.pointmerge(bm, verts=[a, b], merge_co=at); moved |= {v for v in ring if v.is_valid}
        for e in list(bm.edges):
            if len(e.link_faces) != 2: continue
            a, b = e.verts; c, d = (next(v for v in f.verts if v not in (a, b)) for f in e.link_faces); want = lambda v: 4 if v.is_boundary else 6; n = [len(v.link_edges) - want(v) for v in (a, b, c, d)]
            if sum(x * x for x in n) > (n[0] - 1) ** 2 + (n[1] - 1) ** 2 + (n[2] + 1) ** 2 + (n[3] + 1) ** 2 and not any(x.other_vert(c) is d for x in c.link_edges):
                # Not across a sharp turn, and never into a face that folds back on itself.
                if e.link_faces[0].normal.dot(e.link_faces[1].normal) > 0.5:
                    m = (a.co + b.co) / 2; n1, n2 = (c.co - a.co).cross(d.co - a.co), (d.co - b.co).cross(c.co - b.co)
                    if n1.dot(n2) > 0 and m is not None: bmesh.utils.edge_rotate(e, True)
        bm.normal_update()
        for _ in range(3):
            to = {}
            for v in bm.verts:
                if v.is_boundary:
                    s = [x.other_vert(v).co for x in v.link_edges if x.is_boundary]
                    if len(s) == 2:
                        d = (s[1] - s[0]).normalized(); to[v] = v.co + d * ((s[0] + s[1]) / 2 - v.co).dot(d) * 0.6
                else: m = sum((x.other_vert(v).co for x in v.link_edges), Vector()) / len(v.link_edges) - v.co; to[v] = v.co + (m - v.normal * m.dot(v.normal)) * 0.6
            for v, at in to.items(): v.co = at if v.is_boundary else src.find_nearest(at)[0]
        bm.normal_update()
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    # Outside is where the body is not.
    mid = sum((f.calc_center_median() for f in bm.faces), Vector()) / len(bm.faces)
    if sum(f.normal.dot(f.calc_center_median() - mid) * f.calc_area() for f in bm.faces) < 0: bmesh.ops.reverse_faces(bm, faces=bm.faces)
    bm.to_mesh(ob.data); bm.free(); ob.data.polygons.foreach_set('use_smooth', [True] * len(ob.data.polygons)); ob.data.update()
    return ob


def neighbours(ob):
    e = np.empty(len(ob.data.edges) * 2, int); ob.data.edges.foreach_get('vertices', e); e = e.reshape(-1, 2)
    return np.concatenate([e, e[:, ::-1]])


def smooth(values, pairs, times, hold=None, amount=0.6):
    """Evens out a value per corner over the surface."""
    n = len(values); count = np.maximum(np.bincount(pairs[:, 0], minlength=n), 1)
    out = values.astype(float).copy(); flat = out.ndim == 1
    if flat: out = out[:, None]
    for _ in range(times):
        mean = np.stack([np.bincount(pairs[:, 0], out[pairs[:, 1], k], n) / count for k in range(out.shape[1])], 1); new = out + (mean - out) * amount
        out = new if hold is None else np.where(hold[:, None], out, new)
    return out[:, 0] if flat else out


def normals(ob):
    n = np.empty(len(ob.data.vertices) * 3); ob.data.vertices.foreach_get('normal', n)
    return P(n.reshape(-1, 3))


class Hang:
    """How far from its axis a tube of cloth stands all round a trunk or a limb when it falls straight from the widest place above. `tree`: what it falls over, measured from outside."""

    def __init__(self, tree, start, end, side, ahead, steps, limit, slope, least, turns=72, even_=0):
        self.start, self.end = np.array(start, float), np.array(end, float); d = self.end - self.start; self.long = np.linalg.norm(d); self.d = d / self.long
        self.a = np.array(side, float); self.a -= self.d * (self.a @ self.d); self.a /= np.linalg.norm(self.a); self.b = np.cross(self.d, self.a)
        if self.b @ np.array(ahead, float) < 0: self.b = -self.b
        self.steps, self.turns = steps, turns; r = np.zeros((steps, turns))
        for i in range(steps):
            c = self.start + d * i / (steps - 1)
            for k in range(turns):
                t = 2 * math.pi * k / turns; ray = math.cos(t) * self.a + math.sin(t) * self.b; hit = tree.ray_cast((c + ray * limit).tolist(), (-ray).tolist(), limit)
                r[i, k] = limit - hit[3] if hit[0] is not None else np.nan
        # Where a ray left through an opening its neighbours answer for it.
        for i in range(steps):
            bad = np.isnan(r[i])
            if bad.all(): r[i] = r[i - 1] if i else least
            elif bad.any(): r[i, bad] = np.interp(np.flatnonzero(bad), np.flatnonzero(~bad), r[i, ~bad], period=turns)
        self.body = r.copy(); step = self.long / (steps - 1)
        for i in range(1, steps): r[i] = np.maximum(r[i], r[i - 1] - slope * step)
        # Cloth bridges hollows round the body as well.
        for _ in range(6): r = np.maximum(r, (np.roll(r, 1, 1) + np.roll(r, -1, 1)) / 2 * 0.999)
        for _ in range(3): r = (np.roll(r, 1, 1) + np.roll(r, -1, 1) + 2 * r) / 4
        # And from one height to the next it goes over smoothly, never into the body.
        if even_:
            for _ in range(even_): q = np.concatenate([r[:1], r, r[-1:]]); r = np.maximum((q[:-2] + q[2:] + 2 * r) / 4, self.body)
        self.r = r

    def where(self, p):
        q = p - self.start; s = q @ self.d; x, y = q @ self.a, q @ self.b
        return s, np.arctan2(y, x) % (2 * math.pi), np.hypot(x, y)

    def look(self, table, s, t):
        i = np.clip(s / self.long, 0, 1) * (self.steps - 1); i0 = np.minimum(i.astype(int), self.steps - 2); f = i - i0; k = t / (2 * math.pi) * self.turns; k0 = k.astype(int) % self.turns; g = k - np.floor(k); k1 = (k0 + 1) % self.turns
        return (table[i0, k0] * (1 - g) + table[i0, k1] * g) * (1 - f) + (table[i0 + 1, k0] * (1 - g) + table[i0 + 1, k1] * g) * f

    def out(self, p, radius):
        """The points moved to `radius` from the axis."""
        s, t, _ = self.where(p)
        return self.start + s[:, None] * self.d + (np.cos(t) * radius)[:, None] * self.a + (np.sin(t) * radius)[:, None] * self.b


def settle(ob, colliders, frames, mass=0.2, tension=15, bend=0.5, gap=0.003, pins=None, stiff=None, hold=1.0, damp=2.0, friction=12, own=0.0025, quality=8, shrink=0.0):
    """Lets the cloth fall into place. `stiff`: 0 to 1, where it is sewn double."""
    for c in colliders:
        m = c.modifiers.new('Collision', 'COLLISION'); c.collision.thickness_outer = gap; c.collision.thickness_inner = 0.05; c.collision.cloth_friction = friction; c.collision.use_culling = True
    md = ob.modifiers.new('Cloth', 'CLOTH'); s = md.settings; s.quality, s.mass = quality, mass; s.tension_stiffness = s.compression_stiffness = tension; s.shear_stiffness = tension * 0.4; s.bending_stiffness = bend; s.air_damping = damp
    s.tension_damping = s.compression_damping = 5; s.bending_damping = 0.5; s.shrink_min = shrink
    if pins is not None:
        g = ob.vertex_groups.new(name='pin')
        for i, w in enumerate(pins):
            if w > 0: g.add([i], float(w), 'REPLACE')
        s.vertex_group_mass = 'pin'; s.pin_stiffness = hold
    if stiff is not None:
        g = ob.vertex_groups.new(name='stiff')
        for i, w in enumerate(stiff): g.add([i], float(w), 'REPLACE')
        s.vertex_group_bending = 'stiff'; s.bending_stiffness_max = bend * 12 + 6
    c = md.collision_settings; c.collision_quality = 4; c.distance_min = gap; c.use_self_collision = own > 0; c.self_distance_min = max(own, 0.001)
    sc = bpy.context.scene; sc.frame_start, sc.frame_end = 1, frames; md.point_cache.frame_start, md.point_cache.frame_end = 1, frames
    for f in range(1, frames + 1): sc.frame_set(f)
    bake_modifiers(ob); sc.frame_set(1)
    for c in colliders:
        for m in [m for m in c.modifiers if m.type == 'COLLISION']: c.modifiers.remove(m)
    return ob


# ---------------------------------------------------------------- the garments

def iron(ob, cut_, much, rounds, ends=()):
    """Takes the crumples out of settled cloth: of what it moved since it was cut only the wide, soft swings stay, `much` of them. `ends`: for every hem how far each corner is from it and which way it runs; there the cloth stays as it was cut, level."""
    pairs = neighbours(ob); d = smooth(corners(ob) - cut_, pairs, rounds) * much
    for far, way in ends: near = np.clip(far / 0.10, 0, 1); near = near * near * (3 - 2 * near); d = d - way * ((d @ way) * (1 - near))[:, None]
    v = cut_ + d
    # Even all over, without drawing in.
    hold = np.zeros(len(v), bool)
    for loop in rims(ob): hold[loop] = True
    for _ in range(5): v = smooth(v, pairs, 1, hold, 0.55); v = smooth(v, pairs, 1, hold, -0.57)
    place(ob, v)


def ridge(x, wide):
    return np.exp(-(x / wide) ** 2)


# The soft folds of a top that hangs: where each begins and ends round the body (0 in front, half a turn at the back, for one side) and how high, how wide it is there (radians) and how far it stands out (metres).
FALLS = [((1.50, 1.215), (0.62, 0.99), 0.10, 0.0050), ((1.62, 1.19), (0.98, 0.90), 0.11, 0.0055), ((0.80, 1.09), (0.52, 0.80), 0.11, 0.0045), ((1.72, 1.205), (2.42, 0.96), 0.11, 0.0055),
         ((1.66, 1.10), (1.50, 0.80), 0.10, 0.0050), ((2.50, 1.12), (2.62, 0.79), 0.12, 0.0050), ((2.95, 1.05), (2.88, 0.86), 0.10, 0.0035)]


def drape(h, v, on_arm, mid, hem, much, sleeve):
    """How far cloth stands out in soft folds, for every corner `v` of a top: from under the arms to the waist, down from chest and shoulder blades, and inside the elbows. Never the same on both sides."""
    out = np.zeros(len(v)); y = v[:, 1]; round_ = np.arctan2(v[:, 0], -(v[:, 2] - mid)); j = h.joint; body = np.clip(1 - on_arm * 2, 0, 1)
    for k, side in enumerate((-1, 1)):
        for i, ((a0, y0), (a1, y1), wide, high) in enumerate(FALLS):
            odd = np.sin(i * 2.4 + k * 1.9); y0_, y1_ = y0 + 0.018 * odd, max(y1 - 0.02 * odd, hem - 0.02) if y1 > hem + 0.05 else hem - 0.02
            f = (y0_ - y) / (y0_ - y1_); g = np.clip(f, 0, 1); at = a0 + (a1 - a0) * g ** 0.85 + 0.07 * odd * np.sin(np.pi * g); ends = np.clip(f / 0.30, 0, 1) * (1 if y1_ < hem else np.clip((1 - f) / 0.35, 0, 1)); ends = ends * ends * (3 - 2 * ends)
            out += body * ends * high * (1 + 0.25 * np.cos(i * 1.7 + k)) * ridge(round_ * side - at, wide * (1 + 0.35 * g))
        s = 'LR'[k]; a, b, c = j[f'arm{s}'], j[f'fore{s}'], j[f'hand{s}']; mine = on_arm * (v[:, 0] * side > 0)
        if sleeve > 1:
            d = (c - a) / np.linalg.norm(c - a); far = (v - b) @ d; across = v - b - far[:, None] * d; ahead = np.clip(-across[:, 2] / np.maximum(np.linalg.norm(across, axis=1), 1e-6) + 0.35, 0, 1)
            for n, (at, high) in enumerate(((-0.075, 0.0025), (-0.036, 0.0040), (0.004, 0.0045), (0.044, 0.0035), (0.150, 0.0022))): out += mine * ahead * high * ridge(far - at - 0.010 * np.sin(k + n) - 0.25 * across[:, 0] * side, 0.013)
        else:
            d = (b - a) / np.linalg.norm(b - a); far = (v - a) @ d; across = v - a - far[:, None] * d; turn = np.arctan2(across[:, 2], across[:, 0] * side); start = np.clip((far - 0.03) / 0.08, 0, 1)
            for at, high in ((-1.25, 0.0030), (1.35, 0.0035)): out += mine * start * high * ridge(turn - at - 1.2 * (far - 0.1), 0.30)
    return out * much


def creases(h, v, crotch, hem):
    """The same for trousers: across the lap from the crotch, behind the knees, and where they rest on the shoes."""
    out = np.zeros(len(v)); j = h.joint
    for k, side in enumerate((-1, 1)):
        s = 'LR'[k]; hip, knee, ankle = j[f'thigh{s}'], j[f'shin{s}'], j[f'foot{s}']; mine = np.clip(v[:, 0] * side / 0.02, 0, 1); f = np.clip((hip[1] - v[:, 1]) / (hip[1] - ankle[1]), 0, 1); mid = hip + (ankle - hip) * f[:, None]; to = v - mid; to[:, 1] = 0; r = np.maximum(np.linalg.norm(to, axis=1), 1e-6); front = np.clip(0.4 - to[:, 2] / r, 0, 1); back = np.clip(0.4 + to[:, 2] / r, 0, 1); aside = v[:, 0] * side
        for at, high, tilt in ((0.035, 0.0032, 0.35), (-0.012, 0.0036, 0.10), (-0.060, 0.0026, -0.25)): out += mine * front * high * ridge(v[:, 1] - crotch - at - tilt * aside, 0.014) * np.clip((0.15 - aside) / 0.07, 0, 1)
        for at, high in ((0.040, 0.0030), (0.004, 0.0040), (-0.034, 0.0034)): out += mine * back * high * ridge(v[:, 1] - knee[1] - at - 0.12 * (aside - hip[0] * side) * (1 if k else -1), 0.014)
        for at, high in ((0.050, 0.0042), (0.092, 0.0036), (0.140, 0.0022)): out += mine * (0.35 + 0.65 * front) * high * ridge(v[:, 1] - hem - at - 0.22 * (aside - ankle[0] * side) * (-1 if k else 1), 0.015)
    return out


def off_from(ob, tree, gap, which):
    """No spot of the corners `which` closer than `gap` to what is worn under it, nor in it."""
    pairs = neighbours(ob)
    for _ in range(3):
        v = corners(ob); d = np.zeros((len(v), 3))
        for i in np.flatnonzero(which):
            at, normal, _, _ = tree.find_nearest(v[i].tolist())
            if at is None: continue
            n = np.array(normal); far = (v[i] - np.array(at)) @ n
            if far < gap: d[i] = n * (gap - far)
        # What lies beside comes along, so that no dents are left.
        size = np.linalg.norm(d, axis=1); wide = smooth(d, pairs, 4) * 1.4; keep = np.linalg.norm(wide, axis=1) > size; place(ob, v + np.where(keep[:, None], wide, d))


def hangs_on(h, v, w):
    """What a top hangs on, evened out: in front the hem lies on the lap of whoever sits."""
    J = H.JOINTS.index; w = w.copy(); j = h.joint
    hip = j['thighL'][1]; lap = np.clip((hip + 0.05 - v[:, 1]) / 0.09, 0, 1) * np.clip((j['thighL'][2] + 0.02 - v[:, 2]) / 0.05, 0, 1) * (share(w, *ARM) < 0.2) * 0.6; legs = [J(f'{n}{s}') for s in 'LR' for n in ('thigh', 'thighb')]; had = w[:, legs].sum(1); more = np.maximum(lap - had, 0)
    right = np.clip(0.5 + v[:, 0] / 0.14, 0, 1); rest = np.maximum(1 - had, 1e-6)
    for k in range(w.shape[1]):
        if k not in legs: w[:, k] *= (1 - had - more) / rest
    for s, part in (('L', 1 - right), ('R', right)): w[:, J(f'thigh{s}')] += more * part
    return w / w.sum(1, keepdims=True)


def level(ob, picked, at, way):
    """A hem lies in one plane: `at` a place in it, `way` across it. The cloth above comes along a little."""
    v = corners(ob); near = np.zeros(len(v)); off = np.zeros(len(v))
    for loop in rims(ob):
        q = v[loop]
        if not picked(q): continue
        d = np.sqrt(((v[:, None] - q[None]) ** 2).sum(2)); k = d.argmin(1); need = -((q - at) @ way); share = np.clip(1 - d.min(1) / 0.06, 0, 1); near = share * share * (3 - 2 * share); off = off + need[k] * near
    place(ob, v + off[:, None] * way)


def sewn(ob, deep, only=None):
    """How firm each corner is made by the hem beside it: 1 at an open edge, nothing `deep` metres in."""
    v = corners(ob); out = np.zeros(len(v))
    for loop in rims(ob):
        if only and not only(v[loop]): continue
        q = v[loop]; near = np.sqrt(((v[:, None] - q[None]) ** 2).sum(2)).min(1); out = np.maximum(out, np.clip(1.4 - near / deep, 0, 1))
    return out


def ankles_up(suit, y):
    """The body without its feet: what cloth falls on."""
    f = [f for f in suit.faces if suit.v[f][:, 1].max() > y]
    return new_object('body', suit.v, f)


def trousers(suit, body, waist, hem, ease, slope, foot, bend, mass, frames=36):
    """Straight trousers. `hem`: how high they end; `foot`: how far they stand from the middle of the leg down there."""
    h = suit.h; j = h.joint; ob = suit.fine(); v = corners(ob); arm = share(suit.weights(v), *ARM)
    even(cut(ob, np.where(arm > 0.4, -1, np.minimum(waist - v[:, 1], v[:, 1] - hem))), SIZE)
    # Sewn in the middle, down the sides and up the inside.
    v = corners(ob); seam(ob, v[:, 0]); v = corners(ob); top_, low = j['thighL'], j['footL']; seam(ob, v[:, 2] - (top_[2] + (low[2] - top_[2]) * np.clip((top_[1] - v[:, 1]) / (top_[1] - low[1]), 0, 1)))
    v = corners(ob); n = normals(ob); w = suit.weights(v); new = v + n * ease
    crotch = v[np.abs(v[:, 0]) < 0.012][:, 1].min()
    trunk = Hang(suit.trunk_tree(), (0, waist, j['thighL'][2]), (0, crotch, j['thighL'][2]), (1, 0, 0), (0, 0, -1), 30, 0.4, slope, 0.1)
    s, t, r = trunk.where(v); wide = trunk.out(v, np.maximum(trunk.look(trunk.r, s, t), r) + ease)
    above = np.clip((v[:, 1] - crotch) / 0.10, 0, 1); new = new + (wide - new) * above[:, None]
    for sd, k in SIDES.items():
        hip, ankle = j[f'thigh{sd}'], j[f'foot{sd}']; mine = v[:, 0] * k > 0
        leg = Hang(suit.leg_tree[sd], (hip[0] + k * 0.004, crotch - 0.01, hip[2]), (ankle[0], hem, ankle[2] - 0.008), (k, 0, 0), (0, 0, -1), 50, 0.16, slope, 0.06)
        # Straight down from the thigh, and at the ankle as wide as it is meant to be.
        s, t, r = leg.where(v); f = np.clip(s / leg.long, 0, 1); full = leg.look(leg.r, s, t) + ease; full = full + (foot - full) * f ** 1.4
        tube = leg.out(v, np.maximum(full, r + 0.004)); below = np.clip((crotch + 0.03 - v[:, 1]) / 0.09, 0, 1); new = np.where(mine[:, None], new + (tube - new) * below[:, None], new)
        # The two legs of it do not run into each other.
        new[:, 0] = np.where(mine & (v[:, 1] < crotch + 0.02), k * np.maximum(new[:, 0] * k, 0.009), new[:, 0])
    pairs = neighbours(ob); d = smooth(new - v, pairs, 6); d[np.abs(v[:, 0]) < 1e-3, 0] = 0
    place(ob, v + d); near = np.clip(1.5 - np.hypot(v[:, 0] / 0.11, (v[:, 1] - crotch) / 0.11), 0, 1) * (v[:, 1] > crotch - 0.10); soft = v + d
    # Seat and crotch are one easy curve, not a ledge.
    for _ in range(45): soft = soft + (smooth(soft, pairs, 1, None, 0.6) - soft) * near[:, None]
    soft[np.abs(v[:, 0]) < 1e-3, 0] = 0; place(ob, soft); cut_ = corners(ob); pins = np.clip((v[:, 1] - (waist - 0.06)) / 0.04, 0, 1)
    settle(ob, [body], frames, mass=mass, tension=22, bend=bend, pins=pins, stiff=sewn(ob, 0.03), gap=0.0035, friction=6)
    iron(ob, cut_, 0.75, 14, [(v[:, 1] - hem, np.array([0, 1.0, 0]))]); level(ob, lambda q: q[:, 1].mean() < 0.5, np.array([0, hem, 0]), np.array([0, 1.0, 0])); place(ob, corners(ob) + normals(ob) * creases(h, corners(ob), crotch, hem)[:, None])
    # The ends hang on the shins, whatever the feet do.
    w = smooth(w, pairs, 4); low = np.clip((0.26 - v[:, 1]) / 0.06, 0, 1)
    for s_ in 'LR':
        i, j_ = H.JOINTS.index(f'shin{s_}'), [H.JOINTS.index(f'{n}{s_}') for n in ('foot', 'toes')]; t = w[:, j_].sum(1) * low; w[:, j_] *= (1 - low)[:, None]; w[:, i] += t
    ob.name = 'trousers'
    return ob, w


def top(suit, body, over, hem, sleeve, neck, ease, slope, arm_ease, arm_slope, bend, mass, tension=22, cuff=None, band=None, frames=36, drop=0.012, ribs=None):
    """A shirt or a jumper. `over`: what it is worn over. `sleeve`: how far down the arm it goes, 1 is the elbow and 2 the wrist; `neck`: how far its neckline stands from the middle of the neck: sideways, in front, behind;
    `cuff` and `band`: how tight it closes round the wrist and the hips; `drop`: how far past the shoulder the sleeve is set in; `ribs`: how deep the ribbed ends are."""
    h = suit.h; j = h.joint; ob = suit.fine(); v = corners(ob); w = suit.weights(v); arm = share(w, *ARM)
    f = np.where(arm > 0.5, 1.0, v[:, 1] - hem)
    for s, k in SIDES.items():
        a, b, c = j[f'arm{s}'], j[f'fore{s}'], j[f'hand{s}']; at, d = (a + (b - a) * sleeve, b - a) if sleeve <= 1 else (b + (c - b) * (sleeve - 1), c - b)
        f = np.where((arm > 0.5) & (v[:, 0] * k > 0), (at - v) @ (d / np.linalg.norm(d)), f)
    # Round the neck: an egg, seen along the neck.
    axis = j['head'] - j['neck']; axis /= np.linalg.norm(axis); front = np.cross(axis, [1, 0, 0]); front *= -np.sign(front[2]); q = v - j['neck']; ahead = q @ front; side, before, behind = neck
    # In front it dips, behind it runs straight across.
    dip = (np.hypot(v[:, 0] / side, ahead / before) - 1) * before; back = np.maximum(np.abs(v[:, 0]) - side, -behind - q @ axis)
    f = np.where(v[:, 1] > 1.2, np.minimum(f, np.where(v[:, 2] < j['neck'][2], dip, back)), f)
    even(cut(ob, f), SIZE); mid = (j['chest'][2] + j['waist'][2]) / 2 - 0.02
    # The sleeves are set in along a line from the armpit to the shoulder; seams run down the sides, over the shoulders and under the arms.
    arm = share(suit.w, *ARM); edge = {s: suit.v[(arm > 0.3) & (arm < 0.7) & (suit.v[:, 0] * k > 0)] for s, k in SIDES.items()}; pit = {s: e[np.argsort(e[:, 1])[:6]].mean(0) for s, e in edge.items()}
    look = KDTree(len(suit.v))
    for i, c in enumerate(suit.v): look.insert(c.tolist(), i)
    look.balance()
    def sleeve_side(v):
        """How far past the line where the sleeves are set in; below the armpit whatever hangs on the arm is past it."""
        out = np.full(len(v), -1.0); on = np.array([arm[[i for _, i, _ in look.find_n(c.tolist(), 3)]].mean() for c in v]) > 0.5
        for s, k in SIDES.items():
            x0, y0 = abs(pit[s][0]) + 0.004, pit[s][1]; x1, y1 = abs(j[f'arm{s}'][0]) + drop, j[f'arm{s}'][1] + 0.05; d = v[:, 0] * k - (x0 + (x1 - x0) * np.clip((v[:, 1] - y0) / (y1 - y0), 0, 2)); low = v[:, 1] < y0
            out = np.where(v[:, 0] * k > 0, np.where(low, np.where(on, np.maximum(d, 0.002), np.minimum(d, -0.002)), d), out)
        return out
    def sleeves():
        """For every face: 0 on the trunk, or the side its sleeve is on."""
        part = pieces(ob); v = corners(ob); out = np.zeros(len(part)); mid_ = np.array([v[list(p.vertices)].mean(0) for p in ob.data.polygons]); far = sleeve_side(mid_)
        for i in np.unique(part): m = part == i; out[m] = np.sign(mid_[m, 0].mean()) if far[m].mean() > 0 else 0
        return out
    seam(ob, sleeve_side(corners(ob))); seam(ob, corners(ob)[:, 2] - mid, corners_of(ob, sleeves() == 0))
    for s, k in SIDES.items():
        v = corners(ob); a, b, c = j[f'arm{s}'], j[f'fore{s}'], j[f'hand{s}']; far = (v - b) @ (c - b) > 0; axis = np.where(far[:, None], b, a); d = np.where(far[:, None], (c - b) / np.linalg.norm(c - b), (b - a) / np.linalg.norm(b - a))
        q = v - axis; q = q - d * (q * d).sum(1, keepdims=True); inner = np.cross(d, [0, 0, 1.0]); inner *= np.sign(inner[:, :1] * -k); seam(ob, q[:, 2] - (mid - a[2]) * np.clip(1 - np.linalg.norm(v - a, axis=1) / 0.2, 0, 1), corners_of(ob, sleeves() == k) & ((q * inner).sum(1) > 0))
    if ribs:
        seam(ob, corners(ob)[:, 1] - hem - ribs, corners_of(ob, sleeves() == 0))
        for s, k in SIDES.items(): v = corners(ob); b, c = j[f'fore{s}'], j[f'hand{s}']; long = np.linalg.norm(c - b); seam(ob, long * (sleeve - 1) - ribs - (v - b) @ (c - b) / long, corners_of(ob, sleeves() == k))
        v = corners(ob); sl = sleeves(); part = np.zeros(len(ob.data.polygons), int)
        for i, face in enumerate(ob.data.polygons):
            m = v[list(face.vertices)].mean(0); s = 'L' if m[0] < 0 else 'R'; b, c = j[f'fore{s}'], j[f'hand{s}']; long = np.linalg.norm(c - b)
            part[i] = int((long * (sleeve - 1) - ribs < (m - b) @ (c - b) / long) if sl[i] else m[1] < hem + ribs)
        for k in range(2): ob.data.materials.append(bpy.data.materials.new(f'part{k}'))
        ob.data.polygons.foreach_set('material_index', part)
    v = corners(ob); n = normals(ob); w = suit.weights(v); new = v + n * ease * 0.5
    trunk = Hang(suit.trunk_tree(*over), (0, 1.27, mid), (0, hem, mid), (1, 0, 0), (0, 0, -1), 50, 0.34, slope, 0.1, even_=24)
    s, t, r = trunk.where(v); wide = trunk.look(trunk.r, s, t) + ease
    if band is not None: near = trunk.look(trunk.body, s, t) + band; wide = near + (wide - near) * np.clip((v[:, 1] - hem - 0.045) / 0.05, 0, 1) ** 0.7
    on_arm = np.clip(share(w, *ARM) * 1.3 - 0.1, 0, 1); under = np.clip((1.25 - v[:, 1]) / 0.10, 0, 1) * (1 - on_arm); new = new + (trunk.out(v, wide) - new) * under[:, None]
    for sd, k in SIDES.items():
        a, b, c = j[f'arm{sd}'], j[f'fore{sd}'], j[f'hand{sd}']; mine = (v[:, 0] * k > 0) * on_arm
        for (p, q), first in (((a, b), True), ((b, c), False)):
            if not first and sleeve <= 1: continue
            tube = Hang(suit.arm_tree, p, q, (k, 0, 0), (0, 0, -1), 30, 0.10, arm_slope, 0.045, even_=6); s, t, r = tube.where(v); full = np.maximum(tube.look(tube.r, s, t), np.minimum(r, 0.09)) + arm_ease
            if cuff is not None and not first: near = r + cuff; end = np.linalg.norm(c - b) * (sleeve - 1); full = near + (full - near) * np.clip((end - 0.045 - s) / 0.05, 0, 1) ** 0.7
            half = np.linalg.norm(b - a); along = (v - a) @ ((b - a) / half); upper = np.clip((half + 0.03 - along) / 0.06, 0, 1); part = mine * (upper if first else 1 - upper); start = np.clip((along - 0.02) / 0.09, 0, 1) if first else 1.0
            new = new + (tube.out(v, full) - new) * (part * start)[:, None]
    pairs = neighbours(ob); d = smooth(new - v, pairs, 5); d[np.abs(v[:, 0]) < 1e-3, 0] = 0; place(ob, v + d); cut_ = corners(ob)
    # The neckline is sewn to its band and stays where it is.
    rim = np.zeros(len(v)); high = {i for loop in rims(ob) for i in loop if v[loop, 1].min() > 1.2}; rim[list(high)] = 1.0; pins = np.minimum(1, smooth(rim, pairs, 2) * 1.6 + rim)
    # It hangs from the shoulders.
    pins = np.maximum(pins, smooth(np.where((n[:, 1] > 0.5) & (v[:, 1] > 1.22) & (np.abs(v[:, 0]) < abs(j['armL'][0])), 0.9, 0.0), pairs, 3))
    settle(ob, [body, *over], frames, mass=mass, tension=tension, bend=bend, pins=pins, stiff=sewn(ob, 0.025), gap=0.004, friction=16)
    ends = [(np.where(on_arm < 0.5, v[:, 1] - hem, 1.0), np.array([0, 1.0, 0]))]; cuffs = {}
    for s_, k in SIDES.items():
        a, b, c = j[f'arm{s_}'], j[f'fore{s_}'], j[f'hand{s_}']; p, d_ = (a + (b - a) * sleeve, b - a) if sleeve <= 1 else (b + (c - b) * (sleeve - 1), c - b); d_ = d_ / np.linalg.norm(d_); cuffs[s_] = (p, d_); ends.append((np.where((on_arm >= 0.5) & (v[:, 0] * k > 0), (p - v) @ d_, 1.0), d_))
    iron(ob, cut_, 0.6, 16, ends); level(ob, lambda q: q[:, 1].mean() < 1.0 and np.ptp(q[:, 0]) > 0.2, np.array([0, hem, 0]), np.array([0, 1.0, 0]))
    for s_, k in SIDES.items(): level(ob, lambda q: q[:, 1].max() < 1.25 and np.ptp(q[:, 0]) < 0.2 and q[0, 0] * k > 0, *cuffs[s_])
    place(ob, corners(ob) + normals(ob) * drape(h, v, on_arm, mid, hem, 1.0 if sleeve <= 1 else 0.85, sleeve)[:, None])
    off_from(ob, suit.trunk_tree(*over), 0.0055, share(w, *ARM) < 0.3); w = hangs_on(h, v, smooth(w, pairs, 6))
    ob.name = 'top'
    return ob, w, v


def draw_in(suit, ob, w, rest, over, hem, sleeve, ribs, cuff, band):
    """Ribs pull themselves in: close round the wrist, less so round the hips. `rest`: the corners before the cloth fell."""
    j = suit.h.joint; now = corners(ob); arm = share(w, *ARM)
    for s, k in SIDES.items():
        b, c = j[f'fore{s}'], j[f'hand{s}']; long = np.linalg.norm(c - b); end = long * (sleeve - 1); far = (rest - b) @ (c - b) / long
        for i in np.flatnonzero((far > end - ribs * 1.25) & (arm > 0.5) & (rest[:, 0] * k > 0)): now[i] = hug(suit.arm_tree, now[i], cuff, np.clip((end - far[i]) / (ribs * 1.25), 0, 1))
    mid = (j['chest'][2] + j['waist'][2]) / 2 - 0.02; trunk = Hang(suit.trunk_tree(*over), (0, hem + ribs * 1.5, mid), (0, hem - 0.03, mid), (1, 0, 0), (0, 0, -1), 12, 0.34, 0.12, 0.1); low = (rest[:, 1] < hem + ribs * 1.25) & (arm < 0.5)
    q = now[low]; s, t, r = trunk.where(q); near = np.minimum(r, trunk.look(trunk.r, np.clip(s, 0, trunk.long), t) + band); f = np.clip((rest[low, 1] - hem) / (ribs * 1.25), 0, 1); f = f * f * (3 - 2 * f); now[low] = trunk.out(q, near + (r - near) * f)
    place(ob, now)


TURNS = 72          # stations round the neck


def scarf(h, over, side=-1, turns=TURNS, across=44, wide=0.30, frames=26):
    """A scarf wound round the neck with one end down the front. `over`: what it lies on. Gives two pieces of cloth, the winding and the end, each with its picture corners."""
    j = h.joint; low, high = j['neck'], j['neck2']; axis = high - low; axis /= np.linalg.norm(axis); axis = axis * [1, 1, 0.55]; axis /= np.linalg.norm(axis); ahead = np.cross(axis, [1, 0, 0]); ahead *= -np.sign(ahead[2]); right = np.array([1.0, 0, 0]); c = low + axis * 0.034 + ahead * 0.006
    t = np.arange(turns) / turns * 2 * math.pi; s = np.linspace(0, 1, across); T, S = np.meshgrid(t, s, indexing='ij'); front = np.maximum(np.sin(T), 0) ** 1.5
    # Its folds climb by one in going round: that is how it is wound. They are not all alike.
    wander = 0.5 * np.sin(T * 2 + 0.6) + 0.35 * np.sin(T * 3 + 2.1); ph = 2 * math.pi * 2.7 * S ** 1.1 + T + wander * (0.4 + S); fat = 1 + 0.22 * np.sin(2 * T + 0.4) + 0.16 * np.sin(5 * T + S * 4)
    r = 0.074 + 0.030 * S ** 0.8 + 0.0125 * fat * np.sin(ph) + 0.0032 * np.sin(2.1 * ph + 2 * T + 1.0); y = 0.046 - 0.100 * S + 0.0125 * fat * np.cos(ph) + 0.0025 * np.cos(2.3 * ph + T) - (0.012 + 0.030 * S) * front
    v = c + (np.cos(T) * r * 0.98)[..., None] * right + (np.sin(T) * r * 1.04)[..., None] * ahead + y[..., None] * axis; v = v.reshape(-1, 3)
    # It rests on the shoulders, not in them.
    tree = BVHTree.FromPolygons(np.concatenate([corners(o) for o in over]).tolist(), [[i + k for i in p.vertices] for o, k in zip(over, np.cumsum([0] + [len(o.data.vertices) for o in over[:-1]])) for p in o.data.polygons])
    faces = [[a * across + b, ((a + 1) % turns) * across + b, ((a + 1) % turns) * across + b + 1, a * across + b + 1] for a in range(turns) for b in range(across - 1)]; ring = new_object('scarf', v, faces); pairs = neighbours(ring); lift = np.zeros(len(v))
    for i, p in enumerate(v):
        hit = tree.ray_cast((p + axis * 0.25).tolist(), (-axis).tolist(), 0.6)
        if hit[0] is not None: lift[i] = max(0, (np.array(hit[0]) - p) @ axis + 0.004 + 0.010 * max(0, math.sin(ph.reshape(-1)[i])))
    lift = np.maximum(lift, smooth(lift, pairs, 25)); v = smooth(v + lift[:, None] * axis, pairs, 1, amount=0.4); place(ring, v)
    # The end: out from under the winding, down over the chest.
    n, m = 46, 15; q, u = np.linspace(0, 1, n), np.linspace(-1, 1, m); top_ = c + ahead * 0.084 - axis * 0.022 + right * side * 0.040; pts = np.zeros((n, m, 3))
    for a in range(n):
        for b in range(m):
            p = top_ + [side * 0.016 * q[a] + u[b] * (0.036 + 0.030 * min(1, q[a] * 2.5)), -0.42 * q[a], 0]; hit = tree.ray_cast((p + [0, 0, -0.3]).tolist(), (0, 0, 1), 0.6); z = hit[0][2] - 0.012 if hit[0] is not None else p[2]; f = min(1, q[a] / 0.16)
            pts[a, b] = [p[0], p[1], top_[2] * (1 - f) + min(z, top_[2]) * f - 0.007 * math.sin(u[b] * 4.5 + 1.0)]
    end = new_object('scarf-end', pts.reshape(-1, 3), [[a * m + b, a * m + b + 1, (a + 1) * m + b + 1, (a + 1) * m + b] for a in range(n - 1) for b in range(m - 1)]); pins = np.repeat(np.clip((0.16 - q) / 0.05, 0, 1), m)
    settle(end, list(over), frames, mass=0.35, tension=14, bend=1.0, gap=0.004, friction=16, own=0.003, pins=pins, damp=4)
    uv1 = np.stack([S * wide, T / (2 * math.pi) * 0.54], -1).reshape(-1, 2); uv2 = np.stack(np.broadcast_arrays(u[None] * 0.07, -q[:, None] * 0.40), -1).reshape(-1, 2)
    return ring, uv1, end, uv2, (n, m)


def scarf_finish(h, suit, ring, uv1, end, uv2, grid):
    """The two pieces and a fringe as one garment."""
    j = h.joint; J = H.JOINTS.index; n, m = grid; parts = []
    def piece(ob, uv, w):
        v, nn = corners(ob), normals(ob); f = [list(p.vertices) for p in ob.data.polygons]; tri = np.array([x for q in f for x in ((q[0], q[1], q[2]), (q[0], q[2], q[3]))]); parts.append((v, nn, uv, w, tri))
    v = corners(ring); w = np.zeros((len(v), len(H.JOINTS))); up = np.clip((v[:, 1] - j['neck'][1] + 0.02) / 0.10, 0, 1); w[:, J('neck')] = 0.55 * up; w[:, J('chest')] = 1 - 0.55 * up
    # Going round, the picture must meet itself: the last strip has its own corners.
    across = len(v) // TURNS; ids = np.arange(len(v)); f = np.array([list(p.vertices) for p in ring.data.polygons]); wrap = f.reshape(TURNS, across - 1, 4)[-1]; nn = normals(ring); extra = np.arange(across); new = {k: len(v) + k for k in extra}; f = f.copy(); last = f.reshape(TURNS, across - 1, 4); last[-1] = np.where(wrap < across, wrap + len(v), wrap)
    V, N, W, U = np.concatenate([v, v[:across]]), np.concatenate([nn, nn[:across]]), np.concatenate([w, w[:across]]), np.concatenate([uv1, uv1[:across] + [0, 0.54]]); tri = np.array([x for q in f for x in ((q[0], q[1], q[2]), (q[0], q[2], q[3]))]); parts.append((V, N, U, W, tri))
    v = corners(end); hang = suit.weights(v); piece(end, uv2, hang)
    # The fringe: loose threads, each a flat strip.
    rng = np.random.default_rng(8); low = v.reshape(n, m, 3)[-1]; nn = normals(end).reshape(n, m, 3)[-1]; lw = hang.reshape(n, m, -1)[-1]; count = 26; vv, nv, uu, ww, ff = [], [], [], [], []
    for k in range(count):
        x = (k + 0.5) / count * (m - 1); i = min(int(x), m - 2); g = x - i; p = low[i] * (1 - g) + low[i + 1] * g; o = nn[i]; d = low[i + 1] - low[i]; d /= np.linalg.norm(d); long = 0.045 * rng.uniform(0.85, 1.12); bend = rng.normal(0, 0.10); wd = 0.0019
        for r in range(4):
            q = r / 3; at = p + np.array([bend * long * q * q, -long * q, 0]) + o * 0.002 * math.sin(q * 3 + k); vv += [at - d * wd, at + d * wd]; nv += [o, o]; uu += [[0.02 + k * 0.004, -q * long], [0.024 + k * 0.004, -q * long]]; ww += [lw[i], lw[i]]
        b = k * 8; ff += [x for r in range(3) for x in ((b + 2 * r, b + 2 * r + 1, b + 2 * r + 3), (b + 2 * r, b + 2 * r + 3, b + 2 * r + 2))]
    parts.append((np.array(vv), np.array(nv), np.array(uu), np.array(ww), np.array(ff))); at = np.cumsum([0] + [len(p[0]) for p in parts])
    g = Garment(*(np.concatenate([p[i] for p in parts]) for i in range(4)), np.concatenate([p[4] + k for p, k in zip(parts, at)]), np.zeros(sum(len(p[4]) for p in parts), int))
    return g


def hug(tree, p, near, t):
    """A corner drawn in to `near` from the surface below it, fully where t is 0, not at all where it is 1."""
    at, normal, _, d = tree.find_nearest(p.tolist())
    if d <= near: return p
    return np.array(at) + (p - np.array(at)) / d * (near + (d - near) * t * t * (3 - 2 * t))


def rims(ob):
    """The open edges, each a loop of corners in order."""
    bm = bmesh.new(); bm.from_mesh(ob.data); open_ = {e for e in bm.edges if e.is_boundary}; out = []
    while open_:
        e = open_.pop(); first, at = e.verts; loop = [first.index, at.index]
        while True:
            nxt = next((x for x in at.link_edges if x in open_), None)
            if nxt is None: break
            open_.discard(nxt); at = nxt.other_vert(at)
            if at is first: break
            loop.append(at.index)
        out.append(loop)
    bm.free()
    return out


def unwrap(ob, up):
    """Lays the pieces between the seams flat, in metres, the thread of each running along `up`, a direction per face. Gives picture corners for every face's corners."""
    for o in bpy.context.selected_objects: o.select_set(False)
    ob.select_set(True); bpy.context.view_layer.objects.active = ob; me = ob.data
    if not me.uv_layers: me.uv_layers.new(name='UVMap')
    bpy.ops.object.mode_set(mode='EDIT'); bpy.ops.mesh.select_all(action='SELECT'); bpy.ops.uv.unwrap(method='ANGLE_BASED', margin=0.001); bpy.ops.object.mode_set(mode='OBJECT'); me = ob.data
    uv = np.empty(len(me.loops) * 2); me.uv_layers.active.data.foreach_get('uv', uv); uv = uv.reshape(-1, 3, 2); f = np.empty(len(me.loops), int); me.loops.foreach_get('vertex_index', f); f = f.reshape(-1, 3); v = corners(ob)
    piece = pieces(ob); e1, e2 = v[f[:, 1]] - v[f[:, 0]], v[f[:, 2]] - v[f[:, 0]]; area = np.linalg.norm(np.cross(e1, e2), axis=1) / 2; u1, u2 = uv[:, 1] - uv[:, 0], uv[:, 2] - uv[:, 0]; flat = (u1[:, 0] * u2[:, 1] - u1[:, 1] * u2[:, 0]) / 2
    # `up` in each face's own two edges, and so in the picture.
    g11, g12, g22 = (e1 * e1).sum(1), (e1 * e2).sum(1), (e2 * e2).sum(1); b1, b2 = (up * e1).sum(1), (up * e2).sum(1); det = np.maximum(g11 * g22 - g12 ** 2, 1e-14); s, t = (g22 * b1 - g12 * b2) / det, (g11 * b2 - g12 * b1) / det; way = s[:, None] * u1 + t[:, None] * u2
    out = uv.copy(); told = []
    for k in np.unique(piece):
        m = piece == k; k_ = math.sqrt(area[m].sum() / max(abs(flat[m].sum()), 1e-12)); d = (way[m] * area[m, None]).sum(0); a = math.pi / 2 - math.atan2(d[1], d[0]); R = np.array([[math.cos(a), math.sin(a)], [-math.sin(a), math.cos(a)]]); q = uv[m] @ R * k_
        out[m] = q - [(q[..., 0].min() + q[..., 0].max()) / 2, q[..., 1].min()]; told.append((int(m.sum()), round(float(area[m].sum()), 3), round(float(np.std(np.abs(flat[m]) * k_ ** 2 / np.maximum(area[m], 1e-12))), 2)))
    return out, f, piece, told


class Garment:
    """A finished piece as plain arrays: corners `v`, normals, picture corners in metres, tints, what they hang on, triangles, and the part (0 cloth, 1 ribs) of every triangle."""

    def __init__(self, v, n, uv, w, f, part, tint=None):
        self.v, self.n, self.uv, self.w, self.f, self.part = v, n, uv, w, np.asarray(f, int).reshape(-1, 3), np.asarray(part, int); self.tint = np.ones((len(v), 3)) if tint is None else tint

    def save(self, file): np.savez(file, v=self.v, n=self.n, uv=self.uv, w=self.w, f=self.f, part=self.part, tint=self.tint)

    @staticmethod
    def load(file): d = np.load(file); return Garment(d['v'], d['n'], d['uv'], d['w'], d['f'], d['part'], d['tint'])


def finish(ob, w, up, edges):
    """Turns settled cloth into a finished piece. `edges(loop)` says for the corners of an open edge how it ends: (thickness, how deep it is turned in, a band to knit on: (how wide, how it leans) or None), or None to leave it cut."""
    uv, f, piece, told = unwrap(ob, up); print('pieces', told); part = np.empty(len(ob.data.polygons), np.int32); ob.data.polygons.foreach_get('material_index', part); v, n = corners(ob), normals(ob)
    # One corner for each place in the picture.
    key = np.concatenate([f.reshape(-1, 1).astype(float), np.round(uv.reshape(-1, 2), 5)], 1); _, first, back = np.unique(key, axis=0, return_index=True, return_inverse=True); at = f.reshape(-1)[first]; F = back.reshape(-1, 3)
    V, N, T, W, parts, faces = [v[at]], [n[at]], [uv.reshape(-1, 2)[first]], [w[at]], [part], [F]; tint = [np.ones((len(at), 3))]; count = len(at)
    # The open edges, in pieces wherever a seam ends at one: each side of a seam has its own corners.
    near = {}
    for i, t in enumerate(F):
        for a, b in ((0, 1), (1, 2), (2, 0)): near.setdefault((f[i][a], f[i][b]), (t[a], t[b], t[3 - a - b]))
    v = v.copy(); n = n.copy(); loops = rims(ob)
    # An edge sewn double runs smoothly.
    for loop in loops:
        for _ in range(4): v[loop] = v[loop] * 0.4 + (np.roll(v[loop], 1, 0) + np.roll(v[loop], -1, 0)) * 0.3; n[loop] = n[loop] * 0.4 + (np.roll(n[loop], 1, 0) + np.roll(n[loop], -1, 0)) * 0.3
        n[loop] /= np.linalg.norm(n[loop], axis=1, keepdims=True)
    V[0], N[0] = v[at], n[at]
    for loop in loops:
        q = v[loop]; how = edges(q)
        if how is None: continue
        thick, deep, band = how; loop = loop if (loop[0], loop[1]) in near else loop[::-1]; m = len(loop); ids = np.array(loop); nn = n[ids]; q = v[ids]
        d = np.roll(q, -1, 0) - np.roll(q, 1, 0); d /= np.maximum(np.linalg.norm(d, axis=1, keepdims=True), 1e-9); out = np.cross(d, nn); out /= np.maximum(np.linalg.norm(out, axis=1, keepdims=True), 1e-9)
        # `out` points away from the cloth.
        inside = np.array([v[f[0][0]]]); mid = np.stack([V[0][near[(loop[k], loop[(k + 1) % m])][2]] for k in range(m)]); out *= -np.sign(((mid - (q + np.roll(q, -1, 0)) / 2) * out).sum(1, keepdims=True).mean())
        rows = [(q, nn, 0.0, 1.0)]; base, face_n, lean = q, nn, out
        if band:
            wide, lean_in = band; steps = max(2, int(round(wide / 0.007)))
            for k in range(1, steps + 1):
                s = k / steps; way = out * math.cos(lean_in * s) - nn * math.sin(lean_in * s) * (1 if lean_in >= 0 else 1); base = base + way / np.linalg.norm(way, axis=1, keepdims=True) * wide / steps; face_n = nn * math.cos(lean_in * s) + out * math.sin(lean_in * s); lean = way; rows.append((base, face_n, s * wide, 1.0))
        r = thick / 2; far = band[0] if band else 0.0
        rows += [(base + lean * r * 0.7 - face_n * r * 0.3, lean * 0.7 + face_n * 0.7, far + r, 1.0), (base + lean * r * 0.7 - face_n * r * 1.7, lean * 0.7 - face_n * 0.7, far + 2 * r, 0.85), (base - face_n * thick, -face_n, far + 3 * r, 0.6), (base - face_n * (thick + 0.0022) - lean * deep, -face_n, far + 3 * r + deep, 0.25)]
        long = np.concatenate([[0], np.cumsum(np.linalg.norm(np.roll(q, -1, 0) - q, axis=1))])
        # Along the edge the picture goes on from the cloth's own corners.
        for k in range(m):
            a, b, _ = near[(loop[k], loop[(k + 1) % m])]; k1 = (k + 1) % m; ta, tb = T[0][a], T[0][b]; e = tb - ta; e = e / max(np.linalg.norm(e), 1e-9); o = np.array([e[1], -e[0]]); ps = []
            c = near[(loop[k], loop[k1])][2]; o = o if (T[0][c] - ta) @ o < 0 else -o
            for p, nrm, s, dark in rows:
                for i, tt in ((k, ta), (k1, tb)): V.append(p[i][None]); N.append((nrm[i] / max(np.linalg.norm(nrm[i]), 1e-9))[None]); T.append((tt + o * s)[None] if not band else np.array([[long[k] if i == k else long[k] + np.linalg.norm(q[k1] - q[k]), s]])); W.append(w[loop[i]][None]); tint.append(np.full((1, 3), dark))
                ps.append((count, count + 1)); count += 2
            for (a0, b0), (a1, b1) in zip(ps, ps[1:]): faces.append(np.array([[b0, a0, a1], [b0, a1, b1]])); parts.append(np.array([1, 1] if band else [part[0] * 0] * 2))
    g = Garment(np.concatenate(V), np.concatenate(N), np.concatenate(T), np.concatenate(W), np.concatenate(faces), np.concatenate(parts), np.concatenate(tint))
    return weld(g)


def weld(g):
    """Joins corners that are the same in every way."""
    key = np.round(np.concatenate([g.v * 1e5, g.n * 60, g.uv * 1e4, g.tint * 50], 1)); _, first, back = np.unique(key, axis=0, return_index=True, return_inverse=True); f = back.reshape(-1)[g.f]; ok = (f[:, 0] != f[:, 1]) & (f[:, 1] != f[:, 2]) & (f[:, 0] != f[:, 2])
    return Garment(g.v[first], g.n[first], g.uv[first], g.w[first], f[ok], g.part[ok], g.tint[first])


def settled(name):
    """A garment as it lay when it had settled, for others to lie on."""
    d = np.load(os.path.join(KEEP, f'{name}-raw.npz')); return new_object(name, d['v'], d['f'].tolist())


def make(who, what):
    """Cuts one garment, lets it settle, and keeps it."""
    bpy.ops.wm.read_factory_settings(use_empty=True); h = H.Human(who); hung = Hung(h) if what in TOPS else None; suit = Suit(hung or h); os.makedirs(KEEP, exist_ok=True); file = os.path.join(KEEP, f'{who}-{what}'); up = lambda ob: np.tile([0, 1.0, 0], (len(ob.data.polygons), 1)); keep = lambda ob, w: np.savez(f'{file}-raw.npz', v=hung.back(corners(ob), w) if hung else corners(ob), f=[list(p.vertices) for p in ob.data.polygons])
    if what == 'scarf': return scarf_finish(h, suit, *scarf(h, [settled(f'{who}-jumper')], -1 if who == 'woman' else 1)).save(f'{file}.npz')
    body = ankles_up(suit, 0.10)
    if what == 'trousers':
        ob, w = trousers(suit, body, 0.985, 0.084, 0.010, 0.24, 0.070, 2.6, 0.22); keep(ob, w); return finish(ob, w, up(ob), lambda q: (0.0022, 0.018, None) if q[:, 1].mean() < 0.5 else None).save(f'{file}.npz')
    k = TOPS[what]; under = settled(f'{who}-trousers'); ob, w, rest = top(suit, body, [under], **k)
    if k.get('ribs'): draw_in(suit, ob, w, rest, [under], k['hem'], k['sleeve'], k['ribs'], k['cuff'], k['band']); off_from(ob, suit.trunk_tree(under), 0.005, share(w, *ARM) < 0.3)
    keep(ob, w); v = corners(ob); face = np.array([v[list(p.vertices)].mean(0) for p in ob.data.polygons]); arm = np.array([share(w[list(p.vertices)], *ARM).mean() for p in ob.data.polygons]); lie = up(ob)
    # On the sleeves the weave runs along the arm.
    for s, side in SIDES.items(): d = suit.h.joint[f'arm{s}'] - suit.h.joint[f'hand{s}']; lie[(arm > 0.5) & (face[:, 0] * side > 0)] = d / np.linalg.norm(d)
    thick, wide = EDGES[what]; g = finish(ob, w, lie, lambda q: (thick, 0.018, (wide, 0.35)) if q[:, 1].min() > 1.2 else (thick, 0.009, None)); g.v, g.n = hung.back(g.v, g.w, g.n); g.save(f'{file}.npz')


if __name__ == '__main__':
    who, *what = sys.argv[sys.argv.index('--') + 1:]
    for name in what: make(who, name); print('made', who, name)
