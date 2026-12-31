"""Settled snow: a rounded layer grown on every surface that lies open to the sky, one model for both winter scenes.

A fine grid looks straight down on the house. Whatever is narrower than NARROW (rails, slats, chair arms) carries its own
strip of snow and is then looked past, because snow drifts in below it; whatever is wider keeps the floor under it clear.
A layer ends in three ways: rounded off where its support drops away, full height against a wall, thinning out under a roof."""
from lib import *
from mathutils.bvhtree import BVHTree

STEP = 0.02
NARROW = 0.2
DEPTH = 0.07
EDGE = 0.055          # radius of the rounded rim
UNDER = 0.30          # how far the thinning under a roof takes
NOTHING = -100.0
ROOF = RAW['glasshouse']['roof']; GX0, GZ0, GX1, GZ1 = ROOF['rect']      # the arbour's glass
TRIANGLES = 210000


def _noise(x, z, size, seed):
    """Smooth value noise 0..1 at points given in metres."""
    g = np.random.default_rng(seed).random((257, 257)); x, z = x / size + 100, z / size + 100
    i, j = np.floor(x).astype(int), np.floor(z).astype(int); u, v = x - i, z - j
    u, v = u * u * (3 - 2 * u), v * v * (3 - 2 * v)
    at = lambda a, b: g[(j + b) % 257, (i + a) % 257]
    return (at(0, 0) * (1 - u) + at(1, 0) * u) * (1 - v) + (at(0, 1) * (1 - u) + at(1, 1) * u) * v


def _shift(a, dj, di, fill):
    out = np.full_like(a, fill); h, w = a.shape
    out[max(0, dj):h + min(0, dj), max(0, di):w + min(0, di)] = a[max(0, -dj):h + min(0, -dj), max(0, -di):w + min(0, -di)]
    return out


def _open(a, r):
    """Without anything narrower than about 2r cells."""
    for pick, fill in ((np.minimum, np.inf), (np.maximum, -np.inf)):
        for axis in (0, 1):
            best = a.copy()
            for k in range(1, r + 1):
                for s in (-k, k): best = pick(best, _shift(a, *((s, 0) if axis == 0 else (0, s)), fill))
            a = best
    return a


def _spread(seeds, inside, reach):
    """Distance in metres from the seed points, walking only inside; `reach` where farther."""
    d = np.where(seeds, 0.0, np.inf)
    for _ in range(int(reach / STEP) + 1):
        best = d
        for dj, di in ((0, 1), (1, 0), (0, -1), (-1, 0), (1, 1), (1, -1), (-1, 1), (-1, -1)): best = np.minimum(best, _shift(d, dj, di, np.inf) + STEP * math.hypot(dj, di))
        d = np.where(inside, np.minimum(d, best), d)
    return np.minimum(d, reach)


class Down:
    """Looks straight down on a set of objects."""
    def __init__(self, obs):
        v, f, n = [], [], 0
        for o in obs:
            me = o.data; co = np.empty(len(me.vertices) * 3, np.float32); me.vertices.foreach_get('co', co)
            w = np.array(o.matrix_world, np.float32); v.append(co.reshape(-1, 3) @ w[:3, :3].T + w[:3, 3])
            me.calc_loop_triangles(); t = np.empty(len(me.loop_triangles) * 3, np.int32); me.loop_triangles.foreach_get('vertices', t); f.append(t.reshape(-1, 3) + n); n += len(me.vertices)
        self.v = np.concatenate(v); self.tree = BVHTree.FromPolygons(self.v.tolist(), np.concatenate(f).tolist())

    def hit(self, x, z, y=40.0, clear=False):
        """Height and upward tilt of the first face looking up below `y`. `clear`: `y` lies in the open, so the first face met is a top,
        whichever way it was modelled."""
        while True:
            p, n, _, _ = self.tree.ray_cast((x, -z, y), (0, 0, -1))
            if p is None: return NOTHING, 0.0
            if clear and abs(n.z) > 0.05 or n.z > 0.05: return p.z, abs(n.z)
            y = p.z - 0.0005

    def blocked(self, x, z, y, out):
        """Whether something stands right beside a spot, `out` being a unit step on the ground."""
        return self.tree.ray_cast((x, -z, y), (out[0], -out[1], 0), STEP * 2.5)[0] is not None


def grow(top, tilt, down, first, X, Z):
    """One layer of surfaces -> vertices and faces of the snow on it. `first`: what the sky sees at every spot."""
    ok = (top > NOTHING) & (tilt > 0.42)
    gx, gz = np.meshgrid(X, Z)
    # Quads join spots of nearly the same height.
    c = [top[:-1, :-1], top[:-1, 1:], top[1:, 1:], top[1:, :-1]]; g = [ok[:-1, :-1], ok[:-1, 1:], ok[1:, 1:], ok[1:, :-1]]
    quad = np.logical_and.reduce(g) & (np.maximum.reduce(c) - np.minimum.reduce(c) < STEP * 2.2)
    def corners(q):
        n = np.zeros(top.shape, int)
        n[:-1, :-1] += q; n[:-1, 1:] += q; n[1:, 1:] += q; n[1:, :-1] += q
        return n
    count = corners(quad); used = count > 0
    if not used.any(): return None
    rim = used & (count < 4)
    # What stops the snow at each rim point?
    drop, wall, under = (np.zeros(top.shape, bool) for _ in range(3)); push = np.zeros((*top.shape, 2))
    for j, i in zip(*np.nonzero(rim)):
        y = top[j, i]; out = np.zeros(2)
        for dj in (-1, 0, 1):
            for di in (-1, 0, 1):
                a, b = j + dj, i + di
                if (dj or di) and not (0 <= a < top.shape[0] and 0 <= b < top.shape[1] and used[a, b]): out += (di, dj)
        length = np.linalg.norm(out)
        if length < 0.5: drop[j, i] = True; continue
        out /= length
        x, z = X[i] + out[0] * STEP, Z[j] + out[1] * STEP
        if down.blocked(X[i], Z[j], y + 0.02, out): wall[j, i] = True
        # Same floor, but something hangs over it.
        elif abs(down.hit(x, z, y + 0.1)[0] - y) < 0.03 and down.hit(x, z, clear=True)[0] > y + 0.1: under[j, i] = True
        else: drop[j, i] = True
        # Out to the true edge, found by halving.
        near, far = 0.0, STEP * 1.05
        for _ in range(5):
            m = (near + far) / 2
            if abs(down.hit(X[i] + out[0] * m, Z[j] + out[1] * m, y + 0.02, True)[0] - y) < 0.02: near = m
            else: far = m
        push[j, i] = out * near
    depth = DEPTH * (0.78 + 0.42 * _noise(gx, gz, 0.9, 3) + 0.12 * (_noise(gx, gz, 0.17, 4) - 0.5))
    edge = np.minimum(1, (_spread(drop, used, EDGE) + 0.006) / EDGE)
    thick = depth * np.sqrt(1 - (1 - edge) ** 2)
    if under.any():
        k = np.clip((_spread(under, used, UNDER) - 0.12 * _noise(gx, gz, 0.33, 5)) / (UNDER - 0.12), 0, 1)
        # Ends just below the floor, so the outline is where the two surfaces cross.
        thick = np.where(k < 1, thick * k * k * (3 - 2 * k) - 0.02 * (1 - k) ** 2, thick)
    quad &= np.minimum.reduce([thick[:-1, :-1], thick[:-1, 1:], thick[1:, 1:], thick[1:, :-1]]) > -0.018
    used = corners(quad) > 0
    # Snow evens out folds and seams below it.
    even = np.where(used, top, NOTHING)
    for _ in range(2):
        for axis in (0, 1):
            e, m = even.copy(), np.ones(top.shape)
            for s in (-1, 1):
                by = _shift(even, *((s, 0) if axis == 0 else (0, s)), NOTHING); near = np.abs(by - even) < 0.05
                e += np.where(near, by, 0); m += near
            even = e / m
    height = np.maximum(even, top) + np.maximum(thick, -0.018)
    index = np.full(top.shape, -1); index[used] = np.arange(used.sum())
    bulge = np.where(drop, 0.005, 0.0)[..., None] * np.sign(push)
    v = np.stack([gx + push[..., 0] + bulge[..., 0], height, gz + push[..., 1] + bulge[..., 1]], -1)[used]
    f = np.stack([index[:-1, :-1][quad], index[1:, :-1][quad], index[1:, 1:][quad], index[:-1, 1:][quad]], 1)
    # Skirt down to the surface along open rims.
    e = np.concatenate([f[:, [k, (k + 1) % 4]] for k in range(4)]); key = np.sort(e, 1) @ np.array([len(v), 1])
    _, at, times = np.unique(key, return_index=True, return_counts=True); e = e[at[times == 1]]
    ring = np.unique(e); foot = np.full(len(v), -1); foot[ring] = len(v) + np.arange(len(ring))
    low = v[ring].copy(); low[:, 1] = (top[used] - 0.004)[ring]
    return np.concatenate([v, low]), np.concatenate([f, np.stack([e[:, 1], e[:, 0], foot[e[:, 0]], foot[e[:, 1]]], 1)]), len(v)


def build(obs):
    """Snow on `obs`; leaves them as they are."""
    bpy.context.view_layer.update()       # or things moved since the last redraw are still where they were
    down = Down(obs)
    # Only what stands outside matters; the grid covers all of it.
    x0, x1, z0, z1 = down.v[:, 0].min() - 0.05, down.v[:, 0].max() + 0.05, -down.v[:, 1].max() - 0.05, -down.v[:, 1].min() + 0.05
    X, Z = np.arange(x0, x1, STEP), np.arange(z0, z1, STEP)
    top, tilt = np.full((len(Z), len(X)), NOTHING), np.zeros((len(Z), len(X)))
    for j, z in enumerate(Z):
        for i, x in enumerate(X): top[j, i], tilt[j, i] = down.hit(x, z, clear=True)
    first = top.copy()
    # Where a look down slips through the crack between a wall and what stands on it, it lands on a floor indoors.
    indoors = lambda x, z, y: OX0 + 0.2 < x < OX1 - 0.2 and OZ0 + 0.2 < z < OZ1 - 0.2 and 0 < y < 5.9
    for j, i in zip(*np.nonzero(top > NOTHING)):
        if indoors(X[i], Z[j], top[j, i]): top[j, i], tilt[j, i] = NOTHING, 0
    # Nothing gets past the glass roof, however narrow its bars.
    gx, gz = np.meshgrid(X, Z); glass = (gx > GX0) & (gx < GX1) & (gz > GZ0) & (gz < GZ1) & (top > ROOF['west'] - 0.02)
    layers = []
    for _ in range(16):
        thin = (top - _open(top, round(NARROW / 2 / STEP)) > 0.03) & ~glass
        if not thin.any(): break
        layers.append((np.where(thin, top, NOTHING), np.where(thin, tilt, 0)))
        for j, i in zip(*np.nonzero(thin)):
            top[j, i], tilt[j, i] = down.hit(X[i], Z[j], top[j, i] - 0.003)
            if indoors(X[i], Z[j], top[j, i]): top[j, i], tilt[j, i] = NOTHING, 0
    layers.append((top, tilt))
    vs, fs, n, free = [], [], 0, []
    for t, l in layers:
        made = grow(t, l, down, first, X, Z)
        if made:
            vs.append(made[0]); fs.append(made[1] + n); n += len(made[0])
            # How far each point may be smoothed: strips on rails would shrink to nothing, and the foot stays where it stands.
            w = np.zeros(len(made[0])); w[:made[2]] = 1.0 if t is top else 0.4; free.append(w)
    v, f = np.concatenate(vs), np.concatenate(fs)
    me = bpy.data.meshes.new('snow'); me.from_pydata(np.stack([v[:, 0], -v[:, 2], v[:, 1]], 1).tolist(), [], f.tolist())
    ob = bpy.data.objects.new('snow', me); bpy.context.scene.collection.objects.link(ob)
    # Snow has no sharp corners.
    g = ob.vertex_groups.new(name='free'); w = np.concatenate(free)
    for k in np.unique(w): g.add(np.nonzero(w == k)[0].tolist(), float(k), 'REPLACE')
    m = ob.modifiers.new('soft', 'SMOOTH'); m.factor = 0.45; m.iterations = 4; m.vertex_group = 'free'
    m = ob.modifiers.new('fewer', 'DECIMATE'); m.ratio = min(1, TRIANGLES / (2 * len(f)))
    apply_modifiers(ob)
    me = ob.data
    me.polygons.foreach_set('use_smooth', np.ones(len(me.polygons), bool))
    co = np.empty(len(me.vertices) * 3, np.float32); me.vertices.foreach_get('co', co); li = np.empty(len(me.loops), np.int32); me.loops.foreach_get('vertex_index', li)
    # The photo is laid on from above, and round the sides where the rim is steep.
    at = co.reshape(-1, 3)[li]; up = np.empty(len(me.polygons) * 3, np.float32); me.polygons.foreach_get('normal', up); sides = np.empty(len(me.polygons), np.int32); me.polygons.foreach_get('loop_total', sides); steep = np.repeat(np.abs(up.reshape(-1, 3)[:, 2]) < 0.6, sides)[:, None]
    me.uv_layers.new(name='UVMap').data.foreach_set('uv', np.where(steep, np.stack([at[:, 0] + at[:, 1], at[:, 2]], 1), at[:, :2]).astype(np.float32).ravel())
    me.materials.append(material('snow'))
    print('snow:', len(f), 'quads ->', len(me.polygons), 'triangles,', len(layers), 'layers')
    return ob
