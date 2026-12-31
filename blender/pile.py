"""Many separate pieces in one mesh, quicker than a Blender object each: slabs cut to an outline, boards, skins over rings, turned things. Every piece has a tone of its own, in the corners' colour."""
from lib import *


class Pile:
    def __init__(s, seed=1): s.v, s.f, s.u, s.t, s.m, s.names, s.r = [], [], [], [], [], [], random.Random(seed)

    def add(s, v, f, u, tone, mat):
        """v: points; f: lists of corners; u: per face a list of (u, v)."""
        if mat not in s.names: s.names.append(mat)
        n = len(s.v); s.v += [tuple(p) for p in v]; s.f += [tuple(n + i for i in q) for q in f]; s.u += u; s.m += [s.names.index(mat)] * len(f); s.t += [tone] * len(f)

    def slab(s, ring, y0, y1, mat, tone=1.0, soft=.006, spin=None, tilt=(0, 0), low=False):
        """Cut to the outline `ring` [(x, z), ...], from y0 up to y1, its upper edge taken off by `soft`. Open below. spin: how its picture lies (None: any way). low: its sides lean in, without an edge of their own, for the hundreds that lie all but flush."""
        r = s.r; q = np.array(ring, float); nxt = np.roll(q, -1, 0); q = q[::-1] if float(np.sum(q[:, 0] * nxt[:, 1] - nxt[:, 0] * q[:, 1])) > 0 else q; c = q.mean(0); n = len(q)
        e = np.roll(q, -1, 0) - q; e /= np.linalg.norm(e, axis=1, keepdims=True) + 1e-9; nor = np.stack([e[:, 1], -e[:, 0]], 1); mit = nor + np.roll(nor, 1, 0); mit /= np.maximum(.35, (mit * mit).sum(1, keepdims=True)) / 2; out = -mit if ((q - c) * mit).sum() < 0 else mit
        rows = [(q, y0), (q, y1 - soft * .7), (q - out * soft, y1)]; rows = rows[::2] if low else rows; a = r.uniform(0, 6.283) if spin is None else spin; ca, sa = math.cos(a), math.sin(a); off = (r.uniform(0, 7), r.uniform(0, 7)); v = [(x, y + (x - c[0]) * tilt[0] + (z - c[1]) * tilt[1], z) for p, y in rows for x, z in p]
        flat = lambda i, side=0: (v[i][0] * ca - v[i][2] * sa + off[0] + side * v[i][1], v[i][0] * sa + v[i][2] * ca + off[1] + side * v[i][1]); f, u = [], []
        for k in range(len(rows) - 1):
            for i in range(n): w = (k * n + i, k * n + (i + 1) % n, (k + 1) * n + (i + 1) % n, (k + 1) * n + i); f.append(w); u.append([flat(t, k == 0 and not low) for t in w])
        lid = tuple((len(rows) - 1) * n + i for i in range(n)); s.add(v, f + [lid], u + [[flat(t) for t in lid]], tone, mat)

    def loft(s, rings, mat, tone=1.0, caps=True, close=True):
        """Skin over rings of equal length; the picture runs along them. Closed, it finds out by itself which way is out."""
        R = [np.array(q, float) for q in rings]; m = len(R[0]); v = [p for q in R for p in q]; o = (s.r.uniform(0, 7), s.r.uniform(0, 7)); f, u, w, g = [], [], [0], [0]
        for a, b in zip(R, R[1:]): w.append(w[-1] + float(np.linalg.norm(b.mean(0) - a.mean(0)) or np.linalg.norm(b[0] - a[0])))
        for i in range(m): g.append(g[-1] + float(np.linalg.norm(R[0][(i + 1) % m] - R[0][i])))
        for k in range(len(R) - 1):
            for i in range(m if close else m - 1): j = (i + 1) % m; f.append((k * m + i, k * m + j, (k + 1) * m + j, (k + 1) * m + i)); u.append([(g[i] + o[0], w[k] + o[1]), (g[i + 1] + o[0], w[k] + o[1]), (g[i + 1] + o[0], w[k + 1] + o[1]), (g[i] + o[0], w[k + 1] + o[1])])
        if caps and close:
            for k, back in ((0, True), (len(R) - 1, False)): q = [k * m + i for i in range(m)]; q = q[::-1] if back else q; f.append(tuple(q)); u.append([(v[i][0] + o[0], v[i][2] + v[i][1] + o[1]) for i in q])
            p = np.array([tuple(V(*q)) for q in v]); p -= p.mean(0); vol = sum(float(p[q[0]] @ np.cross(p[q[i]], p[q[i + 1]])) for q in f for i in range(1, len(q) - 1))
            if vol < 0: f, u = [q[::-1] for q in f], [q[::-1] for q in u]
        s.add(v, f, u, tone, mat)

    def turned(s, prof, at, mat, tone=1.0, segs=28):
        """Turned on a lathe: prof [(radius, height), ...] from the foot up."""
        a = np.linspace(0, 2 * math.pi, segs, endpoint=False); s.loft([np.stack([at[0] + q * np.cos(a), np.full(segs, at[1] + h), at[2] + q * np.sin(a)], 1)[::-1] for q, h in prof], mat, tone)

    def object(s, name):
        """Faces that share no corner with their neighbours stay sharp; the rest is smooth up to 40 degrees. Outward is settled piece by piece."""
        me = bpy.data.meshes.new(name); me.from_pydata([tuple(V(*p)) for p in s.v], [], s.f); me.uv_layers.new(name='UVMap').data.foreach_set('uv', np.array([c for q in s.u for c in q], np.float32).ravel()); me.polygons.foreach_set('material_index', np.array(s.m, np.int32))
        t = np.repeat(np.array([x if isinstance(x, (tuple, list)) else (x, x, x) for x in s.t], np.float32), [len(q) for q in s.f], 0); at = me.color_attributes.new('Color', 'FLOAT_COLOR', 'CORNER'); at.data.foreach_set('color', np.concatenate([t, np.ones((len(t), 1), np.float32)], 1).ravel())
        for k in s.names: me.materials.append(material(k))
        me.polygons.foreach_set('use_smooth', [True] * len(me.polygons)); me.set_sharp_from_angle(angle=math.radians(40)); me.update(); o = bpy.data.objects.new(name, me); bpy.context.scene.collection.objects.link(o); return o
