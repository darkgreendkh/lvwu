"""What stands at the back of the hall: the figure (blender/buddha.py) on its lotus throne before a carved halo, the dais, and the altar with its cloth and all that is laid out on it.
In the hall's own place: x across, y up from the hall's floor, z toward the door."""
from hillkit import *
import buddha

PINK, GREEN, GOLD, RED, BLUE, GLAZE = (.90, .33, .30), (.12, .24, .09), (.62, .33, .07), (.27, .035, .025), (.03, .07, .12), (.33, .44, .33)


def solid(v, f, mat, color=None, smooth=True, uv=(0, 1)):
    """Spots and faces in layout axes; `color`: one, or one for every spot."""
    assert np.isfinite(np.asarray(v, float)).all()
    me = bpy.data.meshes.new('carved'); me.from_pydata([V(*p) for p in v], [], f); o = bpy.data.objects.new('carved', me); bpy.context.scene.collection.objects.link(o); me.materials.append(material(mat)); me.polygons.foreach_set('use_smooth', [smooth] * len(me.polygons))
    li = np.empty(len(me.loops), np.int32); me.loops.foreach_get('vertex_index', li); a = np.asarray(v, np.float32); me.uv_layers.new(name='UVMap').data.foreach_set('uv', a[li][:, list(uv)].ravel())
    if color is not None: c = np.asarray(color, np.float32); c = np.tile(c, (len(a), 1)) if c.ndim == 1 else c; me.color_attributes.new('Color', 'BYTE_COLOR', 'CORNER').data.foreach_set('color', np.concatenate([c[li], np.ones((len(li), 1), np.float32)], 1).ravel())
    me.validate(); return o


def sheet_of(P_, us, vs, flip=False):
    """A curved sheet: P_(u, v) over a grid."""
    v = [P_(a, b) for b in vs for a in us]; n = len(us); f = [(i + j * n, i + 1 + j * n, i + 1 + (j + 1) * n, i + (j + 1) * n) for j in range(len(vs) - 1) for i in range(n - 1)]; return v, [q[::-1] for q in f] if flip else f


def merged(parts):
    v, f = [], []
    for a, b in parts: n = len(v); v += [tuple(p) for p in a]; f += [tuple(i + n for i in q) for q in b]
    return v, f


def charts(o, fine):
    """Cuts a carved thing into sheets for the baked light: each as large as it goes while it faces one way. `fine`: how much closer the dots of light lie on it."""
    me = o.data; n = len(me.polygons); no = np.empty(n * 3, np.float32); me.polygons.foreach_get('normal', no); no = no.reshape(-1, 3); axes = np.array([[1, 0, 0], [-1, 0, 0], [0, 1, 0], [0, -1, 0], [0, 0, 1], [0, 0, -1]], np.float32); score = no @ axes.T
    edge = {}
    for p in me.polygons:
        for k in p.edge_keys: edge.setdefault(k, []).append(p.index)
    e = np.array([(q[0], q[1]) for q in edge.values() if len(q) == 2], np.int64).reshape(-1, 2)
    for _ in range(14): s = score * 1.0; np.add.at(s, e[:, 0], score[e[:, 1]] * .8); np.add.at(s, e[:, 1], score[e[:, 0]] * .8); score = s / np.linalg.norm(s, axis=1, keepdims=True)
    lab = score.argmax(1); root = np.arange(n)
    for _ in range(4):
        root = np.arange(n); same = e[lab[e[:, 0]] == lab[e[:, 1]]]
        while True:
            m = np.minimum(root[same[:, 0]], root[same[:, 1]]); new = root.copy(); np.minimum.at(new, same[:, 0], m); np.minimum.at(new, same[:, 1], m); new = new[new]
            if (new == root).all(): break
            root = new
        size = np.bincount(root, minlength=n); small = size[root] < 60; gain = np.zeros((n, 6)); a, b = e[:, 0], e[:, 1]; ok = small[a] & ~small[b]; np.add.at(gain, (root[a[ok]], lab[b[ok]]), 1); ok = small[b] & ~small[a]; np.add.at(gain, (root[b[ok]], lab[a[ok]]), 1); has = gain.sum(1) > 0; take = small & has[root]; lab = np.where(take, gain.argmax(1)[root], lab)
        if not take.any(): break
    co = np.empty(len(me.vertices) * 3, np.float32); me.vertices.foreach_get('co', co); co = co.reshape(-1, 3); li = np.empty(len(me.loops), np.int32); me.loops.foreach_get('vertex_index', li); per = np.repeat(np.arange(n), [p.loop_total for p in me.polygons]); ids = np.unique(root, return_inverse=True)[1]; uv = np.zeros((len(li), 2), np.float32)
    for k, (i, j, s) in enumerate(((1, 2, 1), (1, 2, -1), (0, 2, -1), (0, 2, 1), (0, 1, 1), (0, 1, -1))): m = lab[per] == k; uv[m, 0] = co[li[m], i] * s; uv[m, 1] = co[li[m], j]
    uv += 20; uv[:, 0] += ids[per] * 8.0; me.uv_layers.new(name='Flat').data.foreach_set('uv', uv.ravel()); me.attributes.new('Fine', 'FLOAT', 'FACE').data.foreach_set('value', np.full(n, fine, np.float32)); return o


def creases(obs, far=.09, deep=1.0, tone=(.42, .20, .12), others=()):
    """Gold rubbed bright where hands and dusters reach, dark in the folds: how open each spot is, reckoned once, goes into its colour."""
    s = bpy.context.scene; hidden = {o: o.hide_render for o in bpy.data.objects}
    for o in hidden: o.hide_render = o not in obs and o not in others
    e = s.render.engine; k = s.cycles.samples; s.render.engine = 'CYCLES'; s.cycles.samples = 48; w = s.world or bpy.data.worlds.new('w'); s.world = w; w.light_settings.distance = far
    for o in obs:
        a = o.data.color_attributes.new('open', 'FLOAT_COLOR', 'POINT'); o.data.color_attributes.active_color = a; bpy.ops.object.select_all(action='DESELECT'); o.select_set(True); bpy.context.view_layer.objects.active = o; bpy.ops.object.bake(type='AO', target='VERTEX_COLORS')
        a = o.data.color_attributes['open']; v = np.empty(len(a.data) * 4, np.float32); a.data.foreach_get('color', v); v = np.clip(v.reshape(-1, 4)[:, :1], 0, 1); li = np.empty(len(o.data.loops), np.int32); o.data.loops.foreach_get('vertex_index', li); t = np.clip((v[li] - .18) / .62, 0, 1) ** .9 * deep + 1 - deep
        c = o.data.color_attributes['Color']; old = np.empty(len(li) * 4, np.float32); c.data.foreach_get('color', old); old = old.reshape(-1, 4); old[:, :3] *= np.array(tone, np.float32) * (1 - t) + t; c.data.foreach_set('color', old.ravel()); o.data.color_attributes.remove(o.data.color_attributes['open']); o.data.color_attributes.active_color = o.data.color_attributes['Color']
    for o, h in hidden.items(): o.hide_render = h
    s.render.engine = e; s.cycles.samples = k; return obs


# ---------------------------------------------------------------- the throne and the halo
def petal(wide, tall, belly, curl, n=6, m=7):
    """One petal of the throne: stands at the origin, its back to -z; a ridge down the middle, swelling, its tip bent outward."""
    prof = lambda t: (math.sin(math.pi * min(1, t * .92 + .10) ** .82)) ** .62 if t < .98 else .06
    def at(u, t): w = wide / 2 * max(.05, prof(t)) * u; bulge = belly * math.sin(math.pi * min(1, t * .95)) * (1 - .55 * u * u) + .10 * wide * (1 - abs(u)) ** 1.5 * math.sin(math.pi * t); return (w, tall * (t - .10 * max(0, t - .72) ** 1.2 * 3), bulge + curl * max(0, t - .60) ** 1.7 * 4.6)
    us, ts = np.linspace(-1, 1, n), np.linspace(0, 1, m); a = sheet_of(at, us, ts); b = sheet_of(lambda u, t: (at(u * .94, t * .985)[0], at(u, t)[1] - .001, at(u, t)[2] - .010), us, ts, flip=True); rim = []
    k = n * m; ring = [i for i in range(n)] + [n * j + n - 1 for j in range(1, m)] + [n * (m - 1) + i for i in range(n - 2, -1, -1)] + [n * j for j in range(m - 2, 0, -1)]
    v, f = merged([a, b]); return np.array(v), f + [(i, i + k, j + k, j) for i, j in zip(ring, ring[1:] + ring[:1])]


def ring_of(p, n, r, y, lean, start=0., sx=1.0, down=False):
    """n petals round a circle, leaning out by `lean` degrees."""
    out = []; v, f = p; c, s = math.cos(math.radians(lean)), math.sin(math.radians(lean)); q = v.copy(); q = np.stack([v[:, 0], v[:, 1] * c - v[:, 2] * s, v[:, 1] * s + v[:, 2] * c], 1)
    if down: q[:, 1] *= -1; f = [k[::-1] for k in f]
    for i in range(n): a = 2 * math.pi * (i + start) / n; ca, sa = math.cos(a), math.sin(a); z = q[:, 2] + r; out.append((np.stack([(q[:, 0] * ca + z * sa) * sx, q[:, 1] + y, -q[:, 0] * sa + z * ca], 1), f))
    return out


def turned(profile, segs=48, sx=1.0, y=0.):
    v = [(r_ * math.sin(2 * math.pi * j / segs) * sx, h + y, r_ * math.cos(2 * math.pi * j / segs)) for r_, h in profile for j in range(segs)]; return v, [(i * segs + j, i * segs + (j + 1) % segs, (i + 1) * segs + (j + 1) % segs, (i + 1) * segs + j) for i in range(len(profile) - 1) for j in range(segs)]


def throne():
    """Foot, waist and lotus, `TH` high; round, a little wider than deep."""
    sx = 1.10; body_ = turned([(.665, 0), (.665, .018), (.650, .026), (.640, .026), (.640, .040), (.625, .048), (.52, .098), (.445, .130), (.435, .135), (.435, .195), (.445, .205), (.462, .25), (.505, .34), (.548, .385), (.556, .405), (.548, .420), (.525, .420), (.495, .420), (.455, .420), (0.001, .420)], 56, sx)
    red = turned([(.436, .141), (.441, .145), (.441, .185), (.436, .189)], 56, sx); beads = [(np.array(buddha.ball((math.sin(a) * .447 * sx, .165, math.cos(a) * .447), (.015, .015, .012), 8, 6)[0]), buddha.ball((0, 0, 0), (1, 1, 1), 8, 6)[1]) for a in np.linspace(0, 2 * math.pi, 28, endpoint=False)]
    up = ring_of(petal(.205, .235, .030, .045), 18, .485, .195, 14, 0, sx) + ring_of(petal(.200, .205, .026, .034), 18, .500, .225, 8, .5, sx) + ring_of(petal(.13, .10, .016, .02, 5, 5), 24, .52, .325, 2, 0, sx); dn = ring_of(petal(.225, .185, .026, .022), 16, .462, .150, 55, 0, sx, True)
    return [solid(*merged([body_] + beads + up + dn), 'gold-leaf', (1, 1, 1)), solid(*red, 'carved-paint', RED)]


def halo(tall, wide, z):
    """A pointed leaf of carved wood behind him: a ring of petals round the head, one round the body, scrolls between, flames along the rim. Its ground is painted, whatever stands out of it is gilt."""
    HY, BY = tall * .700, tall * .335; R1, R2 = wide * .285, wide * .43; nx, ny = 150, 230; xs, ys = np.linspace(-wide / 2, wide / 2, nx), np.linspace(0, tall, ny)
    X, Y = np.meshgrid(xs, ys); t = Y / tall; half = wide / 2 * np.where(t < .42, .86 + .14 * np.sin(np.pi / 2 * np.clip(t / .42, 0, 1)), np.sqrt(np.clip(1 - np.clip((t - .42) / .58, 0, 1) ** 2.1, 0, 1)) * (1 - .10 * np.clip((t - .42) / .58, 0, 1) ** 2) + .0); edge = (1 - np.abs(X) / np.maximum(half, 1e-4)) * np.maximum(half, 1e-4); edge = np.minimum(edge, (tall - Y) * 1.2)
    ridge = lambda d, w: np.clip(1 - np.abs(d) / w, 0, 1) ** .7; h = np.zeros_like(X)
    r1, a1 = np.hypot(X, Y - HY), np.arctan2(X, Y - HY); r2, a2 = np.hypot(X, Y - BY), np.arctan2(X, Y - BY)
    # The rim, and flames licking up inside of it.
    band = .165; f = np.clip(edge / band, 0, 1); lean = (Y * 1.0 + np.abs(X) * .35) / .105; wob = lean - 1.15 * f ** .8 * np.sign(1); u = wob - np.floor(wob); tongue = np.clip(1 - np.abs(u - .5) * 2.1 - .75 * np.abs(f - .45) ** 1.6, 0, 1) ** .8 * (f < 1) * (f > .06)
    curl = np.clip(np.sin((u - .5) * 9 + f * 7), 0, 1) * .35; flames = tongue * (.75 + curl)
    inside = f >= .98; ring = np.maximum.reduce([ridge(edge - band - .006, .012), ridge(r2 - R2, .013) * (r1 > R1), ridge(r1 - R1, .014), ridge(r1 - R1 * .80, .007), ridge(r1 - R1 * .50, .008)])
    n = 16; q = a1 / (2 * math.pi) * n; p = np.abs(q - np.round(q)) * 2; s_ = np.clip((r1 / R1 - .50) / .27, 0, 1); pet = np.clip(np.sin(np.pi * s_ ** .8) ** .6 - p * .95, 0, 1) ** .5 * (r1 < R1 * .785) * (r1 > R1 * .52)
    pearl = np.clip(1 - np.hypot((a1 / (2 * math.pi) * 40 - np.round(a1 / (2 * math.pi) * 40)) * 2 * math.pi * R1 * .90 / 40, r1 - R1 * .90) / .013, 0, 1) ** .5
    # A vine winds round the body's ring and up beside the head: a wave with a curl in every bend.
    def vine(s, d, long, w): ph = s / long * 2 * math.pi; c = d - w * .45 * np.sin(ph); stem = ridge(c, .010); k = np.round(ph / math.pi - .5); cx = (k + .5) * long / 2 - s; cy = d + np.where(k % 2 == 0, 1, -1) * w * .12; rr = np.hypot(cx, cy); th = np.arctan2(cy, cx); sp = ridge(((rr / .019 - th / (2 * math.pi)) % 1) - .5, .34) * (rr < w * .42) * (rr > .004); return np.maximum(stem, sp)
    w2 = (R2 - .020) * .30; b = vine(a2 * (R2 - w2 / 2), r2 - (R2 - w2 / 2 - .012), .20, w2) * (r2 < R2 - .014) * (r2 > R2 - w2 - .02) * (r1 > R1 + .014); ring = np.maximum(ring, ridge(r2 - (R2 - w2 - .026), .008) * (r1 > R1))
    side = vine(Y - .4, np.abs(X) - np.maximum(half - band - .075, .02), .19, .10) * (edge > band + .02) * (r1 > R1 + .02) * (r2 > R2 + .02)
    h = np.maximum.reduce([ring, flames, pet * .85, pearl * .9, b * .8, side * .8]); gilt = np.clip(h * 3.2, 0, 1)
    # Only outside of the leaf nothing is left.
    ok = edge > 0; Z = z + .10 * t ** 2.2 - .03 * (X / (wide / 2)) ** 2 + .026 * h; ground = np.where((r1 < R1 * .785)[..., None], np.array(BLUE), np.array(RED)); ground = np.where((r1 < R1 * .49)[..., None], np.array(GOLD), ground); G_ = np.array((.74, .40, .085)); col = ground * (1 - gilt[..., None]) + G_ * gilt[..., None]
    # The rim itself runs smoothly: outer spots are drawn in to it.
    Xr = np.where(np.abs(X) > half, np.sign(X) * half, X); idx = np.arange(nx * ny).reshape(ny, nx); f_ = []
    keep = np.abs(X) < half + wide / nx * 1.01
    for j in range(ny - 1):
        for i in range(nx - 1):
            k = (idx[j, i], idx[j, i + 1], idx[j + 1, i + 1], idx[j + 1, i])
            if keep[j, i] and keep[j, i + 1] and keep[j + 1, i + 1] and keep[j + 1, i]: f_.append(tuple(int(a) for a in k))
    v = np.stack([Xr, Y, Z], -1).reshape(-1, 3); o = solid(v, f_, 'carved-paint', col.reshape(-1, 3)); bpy.context.view_layer.objects.active = o
    m = o.modifiers.new('D', 'DECIMATE'); m.ratio = .30; apply_modifiers(o); back = solid(v[::1] - [0, 0, .035], [], 'temple-wood')
    bpy.data.objects.remove(back); th = np.linspace(0, 1, 40); hw = lambda t_: wide / 2 * (.86 + .14 * math.sin(math.pi / 2 * min(1, t_ / .42)) if t_ < .42 else math.sqrt(max(0, 1 - ((t_ - .42) / .58) ** 2.1)) * (1 - .10 * ((t_ - .42) / .58) ** 2)); line = [(hw(t_), t_ * tall) for t_ in th]; line = [(-a, b_) for a, b_ in line][::1] + line[::-1][1:]
    zz = lambda x_, y_: z + .10 * (y_ / tall) ** 2.2 - .03 * (x_ / (wide / 2)) ** 2; rim = [[(x_, y_, zz(x_, y_) + d) for x_, y_ in line] for d in (.012, -.04)]; vr = rim[0] + rim[1]; L_ = len(line); fr = [(i, i + 1, i + 1 + L_, i + L_) for i in range(L_ - 1)]; plate = [(-hw(t_) * k, t_ * tall, zz(hw(t_), t_ * tall) - .04) for k in (1, -1) for t_ in th]; n_ = len(th)
    return [o, solid(vr, fr, 'gold-leaf', (1, 1, 1)), solid(plate, [(i + n_, i, i + 1, i + 1 + n_) for i in range(n_ - 1)], 'temple-wood')]


SIZE_, TH = 1.40, .42
def seated(y, z):
    """The figure with all that belongs to it, its throne standing at height y."""
    gold = []; paint = []; put = lambda v: np.stack([-v[:, 0], v[:, 1] + .010, -(v[:, 2] + .20)], 1) * SIZE_ + [0, y + TH, z]
    for kind, v, f in buddha.kept():
        f = [tuple(int(i) for i in k) for k in f]; v = put(np.asarray(v, float)); used = np.unique(np.concatenate([np.array(k) for k in f])); at = np.zeros(len(v), int); at[used] = np.arange(len(used)); v = v[used]; f = [tuple(int(at[i]) for i in k) for k in f]
        (gold if kind in ('robe', 'skin') else paint).append(solid(v, f, 'gold-leaf' if kind in ('robe', 'skin') else 'carved-paint', {'hair': (.022, .045, .085), 'jewel': (.45, .03, .02)}.get(kind, (1, 1, 1))))
    seat = set_down(throne(), placed(0, y, z)); shell = halo(2.18, 1.72, 0); shell = set_down(shell, placed(0, y - .02, z - .60)); fine = gold + [paint[0], paint[1]]
    creases(gold + paint, others=seat + shell); creases(gold[1:], .024, .75, others=gold[:1] + paint); creases(seat, .07, others=gold); creases([shell[0]], .05, .8, others=gold)
    for o in gold + paint: charts(o, 3.0)
    for o in seat + shell: charts(o, 2.0)
    return gold + paint + seat + shell


# ---------------------------------------------------------------- dais and altar
def moulded(w, d, steps, mat):
    """Boards one on another, each (height, how far it stands out, stuff)."""
    out = []; y = 0
    for h, o_, m in steps: out.append(box((w + 2 * o_, h, d + 2 * o_), (0, y + h / 2, 0), m or mat, bevel=min(.012, h * .3), grain='x', seg=2)); y += h
    return out


def dais():
    """A stepped seat of dark wood, 3.2 by 1.5 and .84 high, with framed panels round its waist."""
    p = moulded(2.98, 1.28, [(.09, .11, W), (.05, .075, W), (.030, .045, 'gilt'), (.05, .02, W), (.38, -.045, P), (.05, .02, W), (.030, .045, 'gilt'), (.05, .075, W), (.11, .11, W)], W); n = 5; w = 2.89 / n
    for i in range(n + 1): p.append(box((.07, .38, .03), (-1.445 + w * i + (.035 if i == 0 else -.035 if i == n else 0), .41, .605), W, bevel=.006, grain='y'))
    for i in range(n):          # in every panel a cloud-shaped frame of gold and a flower
        x = -1.445 + w * (i + .5); a, b = w / 2 - .085, .135; pts = [(x + a * math.copysign(abs(math.cos(t)) ** .45, math.cos(t)) * (1 - .10 * math.cos(4 * t) ** 8 * 0), .41 + b * math.copysign(abs(math.sin(t)) ** .45, math.sin(t)), .598) for t in np.linspace(0, 2 * math.pi, 33)[:-1]]; p.append(tube(pts + pts[:1], .0065, 'gilt', segs=5, caps=False)); fl = []
        for k in range(8): t = math.pi / 4 * k; fl.append(((x + .045 * math.cos(t), .41 + .045 * math.sin(t), .600), t))
        v, f = merged([(np.array([(c[0] + r_ * math.cos(t + s_), c[1] + r_ * math.sin(t + s_), c[2] + h_) for r_, s_, h_ in ((-.040, 0, .004), (.0, .9, .004), (.042, 0, .002), (.0, -.9, .004), (0, 0, .012))] if False else [(c[0] + math.cos(t) * u_ - math.sin(t) * w_, c[1] + math.sin(t) * u_ + math.cos(t) * w_, c[2] + h_) for u_, w_, h_ in ((-.036, 0, .004), (.006, -.019, .003), (.040, 0, .002), (.006, .019, .003), (.004, 0, .013))]), [(0, 1, 4), (1, 2, 4), (2, 3, 4), (3, 0, 4)]) for c, t in fl]); p.append(solid(v, f, 'gilt')); p.append(solid(*buddha.ball((x, .41, .606), (.013, .013, .008), 8, 6), 'gilt'))
    return p


def cloth_z(x, y, top): t = max(0.0, 1 - y / top); return .012 * math.sin(x * 9.2 + .6) * t ** .8 + .006 * math.sin(x * 21 + 1.3) * t + .010 * t


def lotus_sign(cx, cy, s, z_of):
    """A lotus in gold thread with a scroll on either side, laid on the cloth."""
    parts = []
    def leaf(ax_, ay, ang, L_, w): m = 7; pts = [(t, w * math.sin(math.pi * t ** .8) ) for t in np.linspace(0, 1, m)]; ring = [(t * L_, a) for t, a in pts] + [(t * L_, -a) for t, a in pts[-2:0:-1]]; c, d = math.cos(ang), math.sin(ang); v = [(ax_ + u * c - q_ * d, ay + u * d + q_ * c) for u, q_ in ring]; mid = (ax_ + L_ * .5 * c, ay + L_ * .5 * d); v = [(a, b, z_of(a, b)) for a, b in v] + [(*mid, z_of(*mid))]; n = len(ring); parts.append((v, [((i + 1) % n, i, n)[::-1] for i in range(n)]))
    for deg, L_, w in ((90, .135, .026), (62, .130, .024), (118, .130, .024), (36, .120, .021), (144, .120, .021), (12, .105, .017), (168, .105, .017)): leaf(cx + .016 * s * math.cos(math.radians(deg)), cy + .016 * s * math.sin(math.radians(deg)), math.radians(deg), L_ * s, w * s)
    for e in (-1, 1):
        key = [(.012, -.030), (.075, -.070), (.150, -.066), (.205, -.012), (.262, .052), (.330, .040), (.348, -.018), (.306, -.050), (.272, -.022), (.290, .004)]; way = smooth_way(key, 5)[0]; pts = [(cx + e * q_[0] * s, cy + q_[1] * s) for q_ in way]; v, f = [], []          # a stem that curls up at its end
        for i, (a, b) in enumerate(pts): q0, q1 = pts[max(0, i - 1)], pts[min(len(pts) - 1, i + 1)]; d = math.hypot(q1[0] - q0[0], q1[1] - q0[1]) or 1; nx, ny = -(q1[1] - q0[1]) / d, (q1[0] - q0[0]) / d; w = .0062 * s * (1 - .5 * i / len(pts)); v += [(a + nx * w, b + ny * w, z_of(a + nx * w, b + ny * w)), (a - nx * w, b - ny * w, z_of(a - nx * w, b - ny * w))]
        f = [(2 * i, 2 * i + 1, 2 * i + 3, 2 * i + 2) if e > 0 else (2 * i + 1, 2 * i, 2 * i + 2, 2 * i + 3) for i in range(len(pts) - 1)]; f = [k if e > 0 else k for k in f]; parts.append((v, f)); leaf(cx + e * .125 * s, cy - .074 * s, math.radians(90 - e * 128), .075 * s, .015 * s); leaf(cx + e * .185 * s, cy - .036 * s, math.radians(90 - e * 2), .072 * s, .014 * s); leaf(cx + e * .305 * s, cy + .058 * s, math.radians(90 - e * 52), .066 * s, .013 * s)
    v, f = merged(parts); v = np.array(v); out = []
    for k in f:          # all of it faces the door
        a, b, c = (v[i] for i in k[:3]); out.append(k if (b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0]) > 0 else k[::-1])
    return v, out


def altar():
    """A long table with turned-up ends, its top at 1.025 as before; a red cloth hangs before it, with a gold valance and tassels."""
    T_ = 1.025; w, d = 2.6, .75; p = [box((w - .30, .055, d), (0, T_ - .0275, 0), W, bevel=.012, grain='x', seg=2), box((w - .36, .022, d - .05), (0, T_ - .066, 0), 'gilt', bevel=.006), box((w - .40, .070, d - .09), (0, T_ - .112, 0), P, bevel=.008, grain='x')]
    for e in (-1, 1):          # the ends turn up like the eaves
        pts = [(w / 2 - .16, 0), (w / 2 - .06, .003), (w / 2 - .02, .018), (w / 2, .052), (w / 2 - .006, .078)]; v = [(e * (x_ + dx), T_ - .0275 + y_ + dy, z_) for x_, y_ in pts for dx, dy, z_ in ((0, .0275, d / 2), (0, .0275, -d / 2), (.016 * (y_ / .078), -.0275 * (1 - .6 * y_ / .078), -d / 2), (.016 * (y_ / .078), -.0275 * (1 - .6 * y_ / .078), d / 2))]; f = []
        for i in range(len(pts) - 1): f += [tuple(4 * i + a for a in q_) for q_ in ((0, 1, 5, 4), (1, 2, 6, 5), (2, 3, 7, 6), (3, 0, 4, 7))]
        f += [(16, 17, 18, 19)]; f = [k[::-1] if e > 0 else k for k in f]; p.append(solid(v, f, W, smooth=False, uv=(2, 0)))
        for z_ in (-1, 1): p += [box((.085, T_ - .15, .085), (e * (w / 2 - .22), (T_ - .15) / 2 + .02, z_ * (d / 2 - .09)), P, bevel=.012, grain='y', seg=2), box((.115, .04, .115), (e * (w / 2 - .22), .02, z_ * (d / 2 - .09)), W, bevel=.01)]
        p += [box((.05, .06, d - .26), (e * (w / 2 - .22), .22, 0), P, bevel=.008, grain='z'), box((.022, .44, d - .24), (e * (w / 2 - .22), .60, 0), P, bevel=0, grain='y')]
    # The cloth, in slow folds; the sides of the table stay open.
    top = T_ - .055; low = .075; half = w / 2 - .27; zf = d / 2 + .006; xs, ys = np.linspace(-half, half, 78), np.linspace(low, top, 9); Z = lambda x_, y_: zf + cloth_z(x_, y_, top)
    p.append(solid(*sheet_of(lambda a, b: (a, b, Z(a, b)), xs, ys), 'altar-cloth')); hem = [(np.array([(a, b, Z(a, b) + .0025) for b in (low, low + .035) for a in xs]), sheet_of(lambda a, b: (a, b, 0), xs, (0, 1))[1]), (np.array([(a, b, Z(a, b) + .0025) for b in (low + .048, low + .056) for a in xs]), sheet_of(lambda a, b: (a, b, 0), xs, (0, 1))[1])]
    # The valance hangs over it in points, each with a tassel.
    n = 9; vh = .175; vx = np.linspace(-half - .012, half + .012, n * 10 + 1); step = (2 * half + .024) / n; low_v = lambda x_: top - vh * (.60 + .40 * abs(math.sin(math.pi * (x_ + half + .012) / step)) ** .75); ZV = lambda x_, y_: zf + .014 + .45 * cloth_z(x_, y_, top) + .006 * (top - y_) / vh
    v = [(a, b, ZV(a, b)) for t in np.linspace(0, 1, 4) for a in vx for b in (low_v(a) + (top + .004 - low_v(a)) * t,)]; m = len(vx); p.append(solid(v, [(i + j * m, i + 1 + j * m, i + 1 + (j + 1) * m, i + (j + 1) * m) for j in range(3) for i in range(m - 1)], 'altar-gold')); edge = [(a, low_v(a), ZV(a, low_v(a)) + .001) for a in vx]; p += [tube(edge, .0055, 'altar-cloth', segs=5, caps=False), tube([(a, top - .004, ZV(a, top) + .001) for a in vx[::6]], .008, 'altar-cloth', segs=6)]; tas = []
    for i in range(n + 1):
        x_ = -half - .012 + step * i; x_ = max(-half + .004, min(half - .004, x_)); y0 = low_v(-half - .012 + step * i); z_ = ZV(x_, y0) + .006; tas += [buddha.ball((x_, y0 - .012, z_), (.0105, .013, .0105), 8, 6), (lambda q_: (np.array(q_[0]) + [x_, y0 - .118, z_], q_[1]))(turned([(.015, 0), (.0145, .035), (.011, .07), (.007, .088), (.0105, .095), (.004, .104)], 9))]
    for i in range(n): x_ = -half - .012 + step * (i + .5); c = (x_, top - .072); ring = []; k = 12; pts = [(c[0] + r_ * math.cos(2 * math.pi * j / k), c[1] + r_ * math.sin(2 * math.pi * j / k)) for r_ in (.034, .025) for j in range(k)]; tas.append((np.array([(a, b, ZV(a, b) + .0025) for a, b in pts]), [(j, (j + 1) % k, k + (j + 1) % k, k + j) for j in range(k)])); tas.append((np.array([(c[0] + r_ * math.cos(math.pi * j / 4 + .39), c[1] + r_ * math.sin(math.pi * j / 4 + .39), ZV(*c) + .0025) for j in range(8) for r_ in ((.018, .009)[j % 2],)]), [tuple(range(8))]))
    p += [solid(*merged(hem), 'altar-gold'), solid(*merged([q_ for q_ in tas if len(q_[0]) in (24, 8)]), 'altar-cloth'), solid(*merged([q_ for q_ in tas if len(q_[0]) not in (24, 8)]), 'altar-gold')]; zs = lambda a, b: Z(a, b) + .0028
    for x_, s_ in ((0, 1.50), (-.76, .72), (.76, .72)): p.append(solid(*lotus_sign(x_, .40 if s_ > 1 else .41, s_, zs), 'altar-gold'))
    return p


def bloom(at, lean, turn, open_, s):
    """A cut lotus: rounds of petals, the pod within. Returns (petals, colours), and the pod."""
    v, f, c = [], [], []; tilt = Matrix.Rotation(turn, 3, 'Y') @ Matrix.Rotation(lean, 3, 'X')
    for ring_, (n, L_, w, out) in enumerate(((8, .105, .055, 62), (7, .098, .050, 40), (6, .085, .042, 20))):
        for i in range(n):
            a = 2 * math.pi * (i + .5 * ring_) / n; o_ = math.radians(out * open_); n0 = len(v)
            for t in np.linspace(0, 1, 7):
                for u in (-1, -.5, .5, 1):
                    b = o_ * (1 - .55 * t); r_ = .010 + L_ * t * math.sin(b) + .030 * math.sin(math.pi * min(1, t * .8)) * open_; y_ = L_ * t * math.cos(b); hw = w / 2 * math.sin(math.pi * min(1, .16 + .84 * t ** .85)) ** .7 if t < 1 else .002; cup = .22 * w * u * u * (1 - .3 * t); r2 = r_ - cup; q_ = Vector((r2 * math.cos(a) - hw * u * math.sin(a), y_ + cup * .4, r2 * math.sin(a) + hw * u * math.cos(a))) * s; v.append(tuple(Vector(at) + tilt @ q_)); k = .15 + .85 * t ** 1.4; c.append(tuple(x_ * (1 - k) + y2 * k for x_, y2 in zip((.93, .84, .72), PINK)))
            f += [(n0 + j * 4 + i2, n0 + j * 4 + i2 + 1, n0 + j * 4 + i2 + 5, n0 + j * 4 + i2 + 4) for j in range(6) for i2 in range(3)]
    n_ = len(v); v += [(a, b - .0008, c_) for a, b, c_ in v]; c += c; f += [tuple(i + n_ for i in k[::-1]) for k in f]; pod = buddha.ball((0, .028 * s, 0), (.017 * s, .020 * s, .017 * s), 10, 6); v += [tuple(Vector(at) + tilt @ Vector(q_)) for q_ in pod[0]]; f += [tuple(i + len(v) - len(pod[0]) for i in k) for k in pod[1]]; c += [(.55, .50, .12)] * len(pod[0]); return v, f, c


def vase(x, z, flip):
    """A celadon vase with three lotus flowers, a bud and two leaves."""
    p = [color_faces(lathe([(0, 0), (.048, 0), (.050, .008), (.044, .016), (.062, .050), (.074, .092), (.070, .130), (.044, .172), (.030, .200), (.031, .218), (.045, .236), (.041, .238), (.027, .218), (.0, .205)], (x, 0, z), 'carved-paint', segs=28), GLAZE)]; v, f, c = [], [], []; stems = []
    def add(a): n = len(v); v.extend(a[0]); f.extend(tuple(i + n for i in k) for k in a[1]); c.extend(a[2])
    for dx, y_, dz, lean, turn, o_, s_ in ((.00, .435, .015, .30, .2, 1.0, 1.0), (-.095, .365, .03, .55, -.9, .80, .88), (.090, .335, .02, .55, 1.0, .92, .84), (.045, .480, -.03, .12, .5, .22, .72)): t = (x + flip * dx, y_, z + dz); add(bloom(t, lean, turn * flip, o_, s_)); stems.append(tube([(x, .20, z), (x + flip * dx * .35, .20 + (y_ - .20) * .55, z + dz * .4), t], [.0038, .0036, .0034], 'carved-paint', segs=5))
    for dx, y_, dz, r_, tip in ((-.13, .285, -.02, .080, .35), (.125, .405, -.045, .070, -.45)):
        n = len(v); cx = Vector((x + flip * dx, y_, z + dz)); k = 18; ti = Matrix.Rotation(tip * flip, 3, 'Z') @ Matrix.Rotation(.45, 3, 'X'); ring = [(0, 0)] + [(q_, 2 * math.pi * j / k) for q_ in (.5, 1) for j in range(k)]; v += [tuple(cx + ti @ Vector((r_ * q_ * math.cos(a), r_ * (.22 * q_ * q_ + .05 * q_ * math.sin(a * 5)), r_ * q_ * math.sin(a)))) for q_, a in ring]; c += [tuple(g * (1.25 - .35 * q_) for g in GREEN) for q_, a in ring]; g_ = [(n, n + 1 + (j + 1) % k, n + 1 + j) for j in range(k)] + [(n + 1 + j, n + 1 + (j + 1) % k, n + 1 + k + (j + 1) % k, n + 1 + k + j) for j in range(k)]; f += g_ + [q_[::-1] for q_ in g_]; stems.append(tube([(x, .20, z), (x + flip * dx * .4, .20 + (y_ - .20) * .6, z + dz * .4), tuple(cx)], [.0034] * 3, 'carved-paint', segs=5))
    for s_ in stems: color_faces(s_, tuple(1.3 * g for g in GREEN))
    return p + stems + [solid(v, f, 'carved-paint', c)]


def dish(x, z, what):
    """Fruit on a footed dish."""
    p = [lathe([(0, 0), (.052, 0), (.048, .010), (.020, .024), (.018, .050), (.060, .062), (.108, .078), (.112, .084), (.104, .083), (.055, .070), (0, .068)], (x, 0, z), 'ceramic', segs=28)]; r_ = .0375 if what == 'orange' else .040; rows = [(6, .066, .110), (3, .036, .110 + r_ * 1.45), (1, 0, .110 + r_ * 2.85)]; v, f, c = [], [], []; rnd = random.Random(3 if what == 'orange' else 8)
    for n, ro, y_ in rows:
        for i in range(n):
            a = 2 * math.pi * i / n + (.3 if n == 3 else 0); q_, g_ = buddha.ball((0, 0, 0), (r_, r_ * (.92 if what == 'orange' else .98), r_), 14, 10); q_ = np.array(q_); top = q_[:, 1] / r_
            if what == 'orange': col = np.tile((.80, .27, .025), (len(q_), 1)) * rnd.uniform(.88, 1.08); q_[:, 1] -= .006 * np.exp(-((1 - top) / .10)); col[0] = (.16, .20, .05)
            else: ang = np.arctan2(q_[:, 2], q_[:, 0]) - rnd.uniform(0, 6); q_[:, 1] += .009 * np.clip(top - .55, 0, 1) ** 1.2 * 2; cleft = np.exp(-(np.angle(np.exp(1j * ang)) / .22) ** 2); q_[:, [0, 2]] *= (1 - .07 * cleft)[:, None]; k = np.clip(.35 + .75 * top + .25 * np.cos(ang), 0, 1)[:, None]; col = np.array((.86, .62, .34)) * (1 - k) + np.array((.80, .24, .20)) * k
            m = np.array((Matrix.Rotation(rnd.uniform(0, 6), 3, 'Y') @ Matrix.Rotation(rnd.uniform(-.35, .35), 3, 'X'))); q_ = q_ @ m.T + [x + ro * math.cos(a), y_, z + ro * math.sin(a)]; n0 = len(v); v += [tuple(t) for t in q_]; f += [tuple(i2 + n0 for i2 in k) for k in g_]; c += [tuple(t) for t in col]
    return p + [solid(v, f, 'carved-paint', c)]


def burner():
    """The tripod with its two ears, sand in it and three sticks burnt down to different heights."""
    p = [lathe([(0, .060), (.070, .062), (.118, .085), (.136, .125), (.128, .160), (.112, .176), (.112, .190), (.132, .197), (.132, .208), (.112, .208), (.104, .196), (.104, .186)], (0, 0, 0), 'bronze', segs=36), lathe([(0, .190), (.105, .187)], (0, 0, 0), 'ceramic', segs=20), tube([(.1365 * math.cos(a), .128, .1365 * math.sin(a)) for a in np.linspace(0, 2 * math.pi, 37)], .0042, 'bronze', segs=5, caps=False)]
    for k in range(3): a = math.pi / 2 + 2 * math.pi * k / 3; c, s = math.cos(a), math.sin(a); p.append(tube([(.080 * c, .092, .080 * s), (.104 * c, .060, .104 * s), (.100 * c, .028, .100 * s), (.112 * c, 0, .112 * s)], [.030, .023, .015, .019], 'bronze', segs=10))
    for e in (-1, 1): p.append(tube([(e * .122, .196, -.030), (e * .146, .235, -.034), (e * .152, .268, -.026), (e * .153, .275, 0), (e * .152, .268, .026), (e * .146, .235, .034), (e * .122, .196, .030)], .0085, 'bronze', segs=7))
    for x, h_, l in ((-.022, .150, .10), (.002, .125, -.05), (.024, .165, .06)): p += [tube([(x, .185, 0), (x + l * h_ * .2, .19 + h_, .004)], .0022, 'clay', segs=5), tube([(x + l * h_ * .2, .19 + h_, .004), (x + l * h_ * .22, .197 + h_, .004)], .0024, 'lamp@temple', segs=5)]
    return p


def candle(x, z):
    """A brass stand, a candle; the flame just where it was, for the lamp is reckoned from there."""
    return [lathe([(0, 0), (.066, 0), (.068, .008), (.050, .018), (.022, .030), (.016, .050), (.026, .066), (.028, .076), (.016, .090), (.013, .120), (.020, .140), (.030, .150), (.058, .172), (.060, .180), (.052, .178), (.020, .172), (.0, .172)], (x, 0, z), 'brass', segs=24), lathe([(0, .172), (.0235, .172), (.0235, .182), (.0215, .185), (.0205, .345), (.017, .350), (.006, .346), (0, .346)], (x, 0, z), 'wax', segs=14), tube([(x + .021, .345, z), (x + .0225, .30, z + .002), (x + .0225, .275, z + .003)], [.004, .0035, .005], 'wax', segs=6), lathe([(0, .350), (.011, .366), (.009, .382), (0, .408)], (x, 0, z), 'lamp@temple', segs=10)]


def lit(parts, x, z, wide, high):
    """Small round things: light falls evenly on them, from a card before each; what turns down or away is a little darker by its colour."""
    for o in parts:
        if not o.data.materials[0].name.startswith('carved-paint'): continue
        me = o.data; n = np.empty(len(me.loops) * 3, np.float32); me.corner_normals.foreach_get('vector', n); n = n.reshape(-1, 3); c = me.color_attributes['Color']; q = np.empty(len(me.loops) * 4, np.float32); c.data.foreach_get('color', q); q = q.reshape(-1, 4); q[:, :3] *= (.74 + .20 * n[:, 2] - .10 * n[:, 1]).clip(.4, 1)[:, None]; c.data.foreach_set('color', q.ravel())
    parts = sorted(parts, key=lambda o: o.data.materials[0].name.split('@')[0] in ('brass', 'bronze', 'lamp'))          # the card is of the first one's stuff, and metal takes no light
    out = one_light(parts, (x - wide / 2, 0, z), (wide, 0, 0), (0, high, 0)); out[-1].data.attributes.new('Fine', 'FLOAT', 'FACE').data.foreach_set('value', [3.0]); return out


def offerings():
    p = lit(burner(), 0, .16, .32, .36)
    for e in (-1, 1): p += lit(vase(e * .60, -.13, -e), e * .60, 0, .36, .56) + lit(candle(e * .95, 0), e * .95, .26, .16, .40) + lit(dish(e * .335, .10, 'orange' if e > 0 else 'peach'), e * .335, .22, .24, .24)
    # Before the sand: a small bowl of clear water, a stick box.
    return p + lit([lathe([(0, .004), (.022, 0), (.026, .008), (.040, .034), (.0415, .040), (.038, .038), (.024, .012), (0, .010)], (0, 0, .235), 'ceramic', segs=20), lathe([(0, .030), (.0355, .030)], (0, 0, .235), 'ceramic-dark', segs=16)], 0, .29, .16, .12)


def build():
    """At the hall's middle, on its floor."""
    return set_down(dais(), placed(0, 0, -2.10)) + set_down(altar(), placed(0, 0, -.70)) + set_down(offerings(), placed(0, 1.025, -.70)) + seated(.84, -2.02)
