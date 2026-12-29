"""The figure in the hall: Shakyamuni in the lotus seat, hands laid in his lap, on a lotus throne before a carved halo. Face and hands from MakeHuman's body (CC0), the robe carved by reckoning.
Worked in a person's own size, y up, looking along -z, left hand at -x, the seat at y = 0; `build` turns it round and makes it larger than life."""
import os, sys; sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import numpy as np, math
import human as H, monk as M

H.WHO['buddha'] = {'sex': 'male', 'muscle': .22, 'weight': .66, 'ideal': .5, 'brows': 'eyebrow012', 'lashes': 'eyelashes01', 'face': {
    'head-fat-incr': .35, 'head-oval': .55, '?-cheek-volume-incr': .35, '?-cheek-bones-decr': .5, 'chin-prominent-incr': -.1, 'chin-width-decr': .1, 'mouth-corner-puller': .24, 'mouth-scale-horiz-decr': .35, 'mouth-cupidsbow-incr': .5,
    'mouth-lowerlip-volume-decr': -.2, 'eyebrows-?-inner-up': .15, 'eyebrows-?-extern-up': .25, 'eyebrows-trans-up': .2, 'nose-greek-incr': .55, 'nose-scale-horiz-decr': .45, 'nose-point-width-decr': .3, 'nose-nostrils-width-decr': .5, 'nose-volume-decr': .25,
    '?-eye-scale-incr': .35, '?-eye-eyefold-up': .3, 'eye-?-closure': .72, '?-eye-corner2-up': .35, '?-eye-bag-decr': .8}}


def body():
    """Skin, joints, and what hangs on what, sitting."""
    h = H.Human('buddha'); J = h.joint; keep = M.h, M.J, M.REST; rest = {}
    for s in 'LR':
        k = -1 if s == 'L' else 1; d = M.unit(J[f'middle1{s}'] - J[f'hand{s}']); rest[s] = (d, M.unit(-k * np.cross(d, J[f'index1{s}'] - J[f'little1{s}'])))
    M.h, M.J, M.REST = h, J, rest; hip = J['hips'].copy()
    LAP = lambda up: dict(finger=(4, 10, 14), thumb=(up, 4, 8))
    p = {'move': (0, .115 - hip[1], -hip[2]), 'hips': (2, 0, 0), 'belly': (1, 0, 0), 'waist': (-1, 0, 0), 'chest': (-2, 0, 0), 'neck': (-7, 0, 0), 'neck2': (-9, 0, 0), 'head': (-9, 0, 0),
         'feet': {'L': (M.V3(.10, .10, -.26), 0, 80), 'R': (M.V3(-.10, .13, -.27), 0, -80)}, 'knee': {'L': (-1, .0, -.35), 'R': (1, .0, -.35)},
         # The right hand lies in the left, palms up, the thumbs' tips together.
         'hands': {'L': (M.V3(-.090, .186, -.262), (.965, -.02, -.16), (0, .98, .14), (-1, -.55, .45), LAP(-20)), 'R': (M.V3(.090, .204, -.262), (-.965, -.02, -.16), (0, .98, .14), (1, -.55, .45), LAP(2))}}
    turn, W, at = M.pose(p); v = M.skin_at(turn, at['hips'] - J['hips'], h.v, h.weights); w = h.weights; M.h, M.J, M.REST = keep
    return h, v, W, at



# ---------------------------------------------------------------- the robe, as distances on a grid
STEP = .003; LOW, HIGH = np.array([-.42, -.030, -.575]), np.array([.42, .660, .16])
S = lambda t: (lambda c: c * c * (3 - 2 * c))(np.clip(t, 0, 1))
def meet(a, b, k): t = np.clip(.5 + .5 * (b - a) / k, 0, 1); return b * (1 - t) + a * t - k * t * (1 - t)          # smoothly the nearer of two
def pill(X, a, b, ra, rb):
    """Distance to a limb, thicker at one end."""
    a, b = np.array(a, np.float32), np.array(b, np.float32); d = b - a; t = np.clip(sum((X[i] - a[i]) * d[i] for i in range(3)) / (d @ d), 0, 1); return np.sqrt(sum((X[i] - a[i] - d[i] * t) ** 2 for i in range(3))) - (ra + (rb - ra) * t)
def egg(X, c, r):
    q = np.sqrt(sum(((X[i] - c[i]) / r[i]) ** 2 for i in range(3))); g = np.sqrt(sum(((X[i] - c[i]) / r[i] ** 2) ** 2 for i in range(3))); return q * (q - 1) / np.maximum(g, 1e-6)
def blur(a, metres):
    """Three times the mean of its neighbours, along each axis: as good as a bell curve."""
    r = max(1, round(metres / STEP))
    for ax in range(3):
        for _ in range(3):
            p = np.concatenate([np.repeat(np.take(a, [0], ax), r + 1, ax), a, np.repeat(np.take(a, [-1], ax), r, ax)], ax); c = np.cumsum(p, ax, dtype=np.float64); n = a.shape[ax]
            a = ((np.take(c, np.arange(2 * r + 1, 2 * r + 1 + n), ax) - np.take(c, np.arange(n), ax)) / (2 * r + 1)).astype(np.float32)
    return a
def fold(p): return 1 - np.abs(2 * (p - np.floor(p)) - 1) ** 2.4          # a round back, and a narrow valley between two of them


def solid(v, faces):
    """Distance to the skin on the grid; eyes and mouth stopped up."""
    import openvdb, bpy, bmesh
    bm = bmesh.new(); vs = [bm.verts.new(p) for p in v]
    for f in faces: bm.faces.new([vs[i] for i in f])
    bmesh.ops.delete(bm, geom=[x for x in bm.verts if not x.link_faces], context='VERTS'); bmesh.ops.holes_fill(bm, edges=[e for e in bm.edges if e.is_boundary], sides=0); bmesh.ops.triangulate(bm, faces=bm.faces[:]); bm.verts.index_update()
    g = openvdb.FloatGrid.createLevelSetFromPolygons(np.array([x.co for x in bm.verts], np.float32), triangles=np.array([[x.index for x in f.verts] for f in bm.faces], np.uint32), transform=openvdb.createLinearTransform(STEP), halfWidth=24.0); bm.free()
    n = np.ceil((HIGH - LOW) / STEP).astype(int); a = np.empty(n, np.float32); g.copyToArray(a, ijk=tuple(int(x) for x in np.round(LOW / STEP))); return a


def robe(v, at):
    """What he wears: a wide robe over both shoulders, open on the chest, an under-robe tied there, all of it gathered over the crossed legs. Returns distances: robe, and all there is."""
    faces = [f[0] for f in H.base()[2] if f[2] == 'body']; mid = np.array([v[f].mean(0) for f in faces]); d = solid(v, [f for f, c in zip(faces, mid) if not ((abs(c[0]) < .105 and c[1] > .155 and c[2] < -.215 and np.abs(c - at['handL'])[1] < .12) and np.linalg.norm(c - at['handL']) < .22)]); n = d.shape
    x, y, z = np.meshgrid(*(((np.round(LOW[i] / STEP) + np.arange(n[i])) * STEP).astype(np.float32) for i in range(3)), indexing='ij'); X = (x, y, z); ax = np.abs(x)
    J = {k: a.astype(np.float32) for k, a in at.items()}; slow = lambda a, b, c, k=0.: np.sin(a * x + k) * np.sin(b * y + 1.7 * k + 1) + np.sin(c * z + 2.3 * k)
    # Under it all: the body without its hollows, cloth spanning from arm to side and from leg to leg.
    lap = egg(X, (0, .045, -.22), (.30, .070, .25)); hang = np.full(n, 9., np.float32); mx = (ax, y, z)
    # Sleeves hang from the forearms down to the thighs.
    for a, b, r0, r1 in (((.262, .30, -.105), (.292, .13, -.13), .062, .055), ((.235, .265, -.125), (.262, .11, -.21), .052, .050), ((.185, .225, -.185), (.215, .10, -.29), .046, .046), ((.142, .198, -.225), (.168, .105, -.32), .040, .042)): hang = meet(hang, pill(mx, a, b, r0, r1), .03)
    whole = meet(meet(d, lap, .04), hang, .03); soft = blur(whole, .010); cloth = soft - .015
    knees = np.minimum(pill(mx, (.265, .075, -.33), (.10, .085, -.33), .066, .052), 9); cloth = meet(cloth, blur(knees, .008) - .006, .04)
    # A hem on the seat, wavy, with a fan of pleats before the crossed ankles.
    ang = np.arctan2(x, -(z + .20)); far = np.hypot(x / 1.16, z + .20); rim = .318 + .008 * np.sin(ang * 9 + 1) + .005 * np.sin(ang * 23); fan = np.exp(-(ang / .42) ** 2); rim = rim + .030 * fan
    hem = np.maximum(far - rim, np.abs(y - .006 - .012 * fan * S((rim - far) / .1)) - .010 - .006 * fold(ang * 5.2) * S((far - .20) / .08)); cloth = meet(cloth, hem, .022)

    # Folds: which way they run here, how deep.
    side = np.sign(x) + (x == 0)
    open_at = np.interp(y, [.10, .24, .31, .40, .50, .56, .61, .70], [.030, .052, .078, .102, .108, .100, .088, .080]).astype(np.float32)
    away = ax - open_at          # beside the opening
    up = S((y - .30) / .10); arm = np.clip((ax - .155) / .05, 0, 1); front = S((-.06 - z) / .05)
    chest = away / .026 + .35 * slow(9, 14, 11); sleeve = (y + .55 * ax + .35 * z) / .034 + .5 * slow(11, 7, 13, 1)
    # Over the legs they run from the ankles to the knees, all round the shin.
    leg = (y + .62 * z - .30 * ax + .55 * ax * ax) / .0235 + .42 * slow(8, 5, 9, 2)
    drop = (ax * 1.0 - .30 * z) / .027 + .4 * slow(10, 12, 8, 3)          # what hangs from the forearms
    low = 1 - S((y - .095 - .10 * S((z + .30) / .2)) / .06); mid = (1 - low) * (1 - S((y - .29) / .05)) * S((ax - .10) / .05)
    w_arm = (1 - low - mid).clip(0, 1) * arm; w_chest = (1 - low - mid).clip(0, 1) * (1 - arm)
    deep = low * fold(leg) * .0085 * S((y - .005) / .03) + mid * fold(drop) * .0085 + w_arm * fold(sleeve) * .0062 + w_chest * fold(chest) * .0060
    cloth = cloth + .0045 - deep * (.72 + .28 * slow(6, 5, 7, 4))
    # The opening: a thick rolled edge, then nothing; and the collar round the back of the neck.
    ahead = S((-.085 - z) / .02); lip = np.exp(-((away - .009) / .0085) ** 2) * ahead * S((y - .20) / .03); cloth = cloth - .0065 * lip
    neck = np.hypot(ax, (z + .105) * .9); collar = np.maximum(y - .598 - .10 * np.clip(z + .10, -.1, .06), 0) if False else None
    cut = np.where(y > .205, -away * ahead - 9 * (1 - ahead), -9.); cloth = np.maximum(cloth, cut * .9)
    top = y - (.600 + .30 * np.clip(z + .11, -.05, .05)); cloth = np.maximum(cloth, np.where(neck < .13, top, -9.))
    # The under-robe: a slanting edge across the chest, a sash below it.
    edge = .418 + .10 * x; under = blur(d, .010) - .0065 - .0040 * fold((y + .22 * x - .8 * ax * ax) / .024 + .2 * slow(14, 6, 9, 5)) * S((edge - y) / .03) - .0045 * np.exp(-((y - edge + .007) / .006) ** 2); under = np.maximum(under, y - edge)
    s = y - .300 - .25 * ax * ax; sash = np.maximum(blur(d, .010) - .0155 + .10 * np.abs(s) ** 1.0 * 0, np.abs(s) - .0125); under = np.minimum(under, sash)
    zf = -.232
    for c, r in (((0, .300, zf), (.017, .015, .015)), ((.026, .309, zf + .003), (.020, .011, .009)), ((-.026, .309, zf + .003), (.020, .011, .009))): under = meet(under, egg(X, c, r), .004)
    for e in (-1, 1): under = meet(under, pill(X, (0, .295, zf), (e * .020, .245, zf - .004), .006, .009), .004)
    under = np.maximum(under, np.where(z < -.05, -9., 9.)); cloth = np.minimum(cloth, np.maximum(under, away - .02))
    base = np.maximum(cloth, -(y + .012)); return base, d


def skin_of(field, much):
    """The surface of a field, thinned out to so many faces, as (spots, triangles)."""
    import openvdb, bpy
    g = openvdb.FloatGrid(1.0); g.transform = openvdb.createLinearTransform(STEP); g.copyFromArray(np.clip(field, -.02, .02).astype(np.float32), ijk=tuple(int(x) for x in np.round(LOW / STEP)))
    p, t, q = g.convertToPolygons(0.0, 0.0); f = q.tolist() + t.tolist()
    me = bpy.data.meshes.new('cloth'); me.from_pydata(p.tolist(), [], f); o = bpy.data.objects.new('cloth', me); bpy.context.scene.collection.objects.link(o); a = o.modifiers.new('D', 'DECIMATE'); a.ratio = min(1, much / (2 * len(q) + len(t)))
    e = o.evaluated_get(bpy.context.evaluated_depsgraph_get()).data; v = np.empty(len(e.vertices) * 3, np.float32); e.vertices.foreach_get('co', v); out = v.reshape(-1, 3).copy(), [tuple(k.vertices) for k in e.polygons]; bpy.data.objects.remove(o); return out



HEAD = 1.13          # carved heads are a little larger than life
def bigger(q, at, much=HEAD): c = at['neck'] + [0, -.02, 0]; return q + (q - c) * (much - 1) * S((q[:, 1:2] - c[1]) / .07)


def subdivided(v, faces):
    """Once finer and rounder."""
    import bpy
    me = bpy.data.meshes.new('skin'); me.from_pydata(v.tolist(), [], faces); o = bpy.data.objects.new('skin', me); bpy.context.scene.collection.objects.link(o); used = np.zeros(len(v), bool); used[np.unique(np.concatenate(faces))] = True
    me.attributes.new('hair', 'FLOAT', 'POINT'); o.modifiers.new('S', 'SUBSURF').levels = 1; return o


def skin(h, v, at):
    """Head, chest and hands: long lobes, arched brows, the crown of the head raised, hair where the hair is. Returns spots, faces, and how far within the hair."""
    import bpy
    name = np.array(H.JOINTS)[h.weights.argmax(1)]; body_ = [f[0] for f in H.base()[2] if f[2] == 'body']; upper = {'chest', 'neck', 'neck2', 'head', 'waist', 'clavL', 'clavR', 'capL', 'capR', 'armL', 'armR', *(f'{a}{s}' for a in ('eye', 'lid') for s in 'LR')}; hand = {f'{b}{s}' for s in 'LR' for b in ('hand', 'foreb', *(f'{f}{k}' for f in H.FINGERS for k in (1, 2, 3)))}
    faces = [f for f in body_ if name[f[0]] in upper and v[f][:, 1].mean() > .36 and v[f][:, 2].mean() < .02 and np.abs(v[f][:, 0]).mean() < .165 or name[f[0]] in hand and np.abs(v[f][:, 0]).mean() < .150]
    hair = H.hairline('man', h.v + [0, 1.50 - h.eyes[0, 1], 0], -.02 + h.joint['neck'][2] * 0)
    o = subdivided(v, faces); o.data.attributes['hair'].data.foreach_set('value', np.where(np.isin(name, ['head', 'neck2', 'eyeL', 'eyeR', 'lidL', 'lidR']), hair, -1).astype(np.float32))
    e = o.evaluated_get(bpy.context.evaluated_depsgraph_get()).data; q = np.empty(len(e.vertices) * 3, np.float32); e.vertices.foreach_get('co', q); q = q.reshape(-1, 3).astype(float); hl = np.empty(len(q), np.float32); e.attributes['hair'].data.foreach_get('value', hl); nor = np.empty(len(q) * 3, np.float32); e.vertices.foreach_get('normal', nor); nor = nor.reshape(-1, 3); fs = [tuple(k.vertices) for k in e.polygons]; bpy.data.objects.remove(o)
    used = np.zeros(len(q), bool); used[np.unique(np.concatenate(fs))] = True; head = used & (q[:, 1] > at['neck2'][1])
    # Lobes down to the jaw.
    far = np.abs(q[:, 0]); ear = q[head][far[head].argmax()]; wide = abs(ear[0]); m = S((far - (wide - .017)) / .006) * S((.050 - np.hypot(q[:, 1] - ear[1], q[:, 2] - ear[2])) / .012) * head; low = ear[1] + .004 - q[:, 1]
    q[:, 1] -= m * .030 * S(low / .030); q[:, 0] += np.sign(q[:, 0]) * m * .003 * S(low / .03)
    hl = np.where(m > .02, np.minimum(hl, -.002), hl)
    ey = (at['eyeL'] + at['eyeR']) / 2; face = head & (q[:, 2] < at['head'][2] - .02)
    # Brows: two bows from the root of the nose, crisp as cut with a chisel.
    t = np.linspace(0, 1, 40); bow = np.stack([.0085 + .043 * t, ey[1] + .0115 + .0175 * np.sin(np.pi * (.12 + .80 * t)) ** .9 - .0085 * t], 1); d = np.min(np.hypot(np.abs(q[:, 0])[:, None] - bow[:, 0], q[:, 1][:, None] - bow[:, 1]), 1)
    q += nor * (.0021 * np.exp(-(d / .0021) ** 2) * face)[:, None]
    # Hair stands off the skin; the crown is raised.
    q += nor * (.0045 * S(hl / .004) * head)[:, None]; top = q[head][q[head][:, 1].argmax()] + [0, 0, .012]; rr = np.hypot(q[:, 0] - top[0], q[:, 2] - top[2]); q[:, 1] += .030 * S(1 - (rr - .016) / .040) * head * S((q[:, 1] - top[1] + .035) / .02)
    return q, fs, np.where(head, hl, -1), nor


def curls(q, fs, hl, at):
    """Snail-shell curls in rows round the crown, one turned as the next."""
    from mathutils.bvhtree import BVHTree; from mathutils import Vector
    f = [k for k in fs if min(hl[i] for i in k) > -.5]; tree = BVHTree.FromPolygons(q.tolist(), f); c = Vector(at['head'] + [0, .035, .012]); gap = .0128; v, out = [], []; row = 0; th = .0; SEG, RING = 10, 4; last = None
    def on(th, a): d = Vector((math.sin(th) * math.cos(a), math.cos(th), math.sin(th) * math.sin(a))); return d, tree.ray_cast(c + d * .25, -d)
    while th < 2.3:
        # As far from the row before as the curls are wide, on the raised crown as well.
        here = [on(th, a)[1][0] for a in (-1.57, 0, 1.57, 3.14)]; here = [p for p in here if p]
        if last and here and len(here) == len(last) and np.mean([(p - k).length for p, k in zip(here, last)]) < gap * .90 and th: th += .004; continue
        last = here; n = max(1, round(2 * math.pi * np.mean([math.hypot(p.x - c.x, p.z - c.z) for p in here]) / gap)) if here and th else 1
        for i in range(n):
            a = 2 * math.pi * (i + .5 * (row % 2)) / n - math.pi / 2; d, hit = on(th, a)
            if hit[0] is None or np.mean([hl[k] for k in f[hit[2]]]) < .0028: continue
            up = hit[1]; up = up if up.dot(d) > 0 else -up; side = up.cross(Vector((0, 1, .01))).normalized(); fore = side.cross(up); n0 = len(v); R = gap * .60; p0 = hit[0] - up * .0012
            v.append(tuple(p0 + up * .0070))
            for k in range(1, RING + 1):
                for j in range(SEG):
                    b = 2 * math.pi * j / SEG; s_ = k / RING; hgt = .0070 * (1 - s_ ** 2.2) + .0016 * math.cos(2 * math.pi * (s_ * 2 - j / SEG)) * (1 - s_) * 1.3; v.append(tuple(p0 + up * hgt + side * (R * s_ * math.cos(b)) + fore * (R * s_ * math.sin(b))))
            for j in range(SEG):
                j2 = (j + 1) % SEG; out.append((n0, n0 + 1 + j, n0 + 1 + j2))
                for k in range(RING - 1): out.append((n0 + 1 + k * SEG + j, n0 + 1 + (k + 1) * SEG + j, n0 + 1 + (k + 1) * SEG + j2, n0 + 1 + k * SEG + j2))
        row += 1; th += .004
    return np.array(v), out


def ball(c, r, seg=12, ring=8):
    v = [(c[0], c[1] + r[1], c[2])] + [(c[0] + r[0] * math.sin(math.pi * i / ring) * math.cos(2 * math.pi * j / seg), c[1] + r[1] * math.cos(math.pi * i / ring), c[2] + r[2] * math.sin(math.pi * i / ring) * math.sin(2 * math.pi * j / seg)) for i in range(1, ring) for j in range(seg)] + [(c[0], c[1] - r[1], c[2])]
    f = [(0, 1 + (j + 1) % seg, 1 + j) for j in range(seg)] + [(1 + (i - 1) * seg + j, 1 + (i - 1) * seg + (j + 1) % seg, 1 + i * seg + (j + 1) % seg, 1 + i * seg + j) for i in range(1, ring - 1) for j in range(seg)] + [(1 + (ring - 2) * seg + j, 1 + (ring - 2) * seg + (j + 1) % seg, len(v) - 1) for j in range(seg)]; return np.array(v), f


def thinner(v, f, share):
    """Fewer faces where it is smooth."""
    import bpy
    used = np.unique(np.concatenate(f)); at = np.zeros(len(v), int); at[used] = np.arange(len(used)); me = bpy.data.meshes.new('x'); me.from_pydata(np.asarray(v)[used].tolist(), [], [tuple(int(at[i]) for i in k) for k in f]); o = bpy.data.objects.new('x', me); bpy.context.scene.collection.objects.link(o); o.modifiers.new('D', 'DECIMATE').ratio = share
    e = o.evaluated_get(bpy.context.evaluated_depsgraph_get()).data; q = np.empty(len(e.vertices) * 3, np.float32); e.vertices.foreach_get('co', q); out = q.reshape(-1, 3).astype(float), [tuple(k.vertices) for k in e.polygons]; bpy.data.objects.remove(o); return out


def carved():
    """All of him: a list of (kind, spots, faces)."""
    h, v, W, at = body(); field, d = robe(v, at); out = [('robe', *skin_of(field, 34000))]; q, fs, hl, nor = skin(h, v, at); bald = [f for f in fs if max(hl[i] for i in f) < .0070]; scalp = [f for f in fs if max(hl[i] for i in f) >= .0070]
    cv, cf = curls(q, fs, hl, at); ey = (at['eyeL'] + at['eyeR']) / 2; front = lambda y, x=0.: q[(hl > -.9) & (np.abs(q[:, 1] - y) < .004) & (np.abs(q[:, 0] - x) < .006)][:, 2].min()
    out += [('skin', *thinner(q, bald, .42)), ('hair', q, scalp), ('hair', cv, cf), ('skin', *ball((0, ey[1] + .020, front(ey[1] + .020) + .0005), (.0036, .0036, .0028)))] + [('skin', *ball(at[f'eye{s}'], (.0121,) * 3, 16, 12)) for s in 'LR']
    yj = max(p[1] for p in q[hl > -.9]) - .040; out.append(('jewel', *ball((0, yj, front(yj) - .004), (.0085, .0095, .0065))))
    return [(k, a if k == 'robe' else bigger(np.asarray(a, float), at), b) for k, a, b in out]


def kept():
    """The same, carved once and kept for as long as these files stay as they are."""
    import hashlib, pickle
    here = os.path.dirname(os.path.abspath(__file__)); mark = hashlib.md5(b''.join(open(os.path.join(here, f), 'rb').read() for f in ('buddha.py', 'human.py'))).hexdigest()[:12]; file = os.path.join(here, '..', 'build', f'buddha-{mark}.pkl')
    if not os.path.exists(file): pickle.dump(carved(), open(file, 'wb'))
    return pickle.load(open(file, 'rb'))

