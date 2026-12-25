"""The two people who walk here: head, hands and feet from MakeHuman (CC0), hair from strips (blender/hair.py), clothes cut and settled (blender/clothes.py), shoes (blender/shoes.py).
blender -b -P blender/person.py -- woman|man   -> build/person/<who>-*.npz; `pack` writes public/assets/person/<who>*.glbz and layout/person.json."""
import math, os, sys
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import numpy as np
from mathutils.bvhtree import BVHTree
import human as H, hair as K

KEEP = os.path.join(H.ROOT, 'build', 'person')


def smooth_normals(v, f):
    n = np.zeros_like(v); a = np.cross(v[f[:, 1]] - v[f[:, 0]], v[f[:, 2]] - v[f[:, 0]])
    for k in range(3): np.add.at(n, f[:, k], a)
    return n / np.maximum(np.linalg.norm(n, axis=1, keepdims=True), 1e-12)


def split(v, n, w, faces, uv):
    """One corner for each place in the picture. `faces`: (spots, picture spots)."""
    pair = {}; f = []
    for spots, pic in faces:
        q = [pair.setdefault((s, p), len(pair)) for s, p in zip(spots, pic)]; f += [(q[0], q[i], q[i + 1]) for i in range(1, len(q) - 1)]
    s, p = np.array(list(pair)).T
    return v[s], n[s], uv[p], w[s], np.array(f)


def eyes(h):
    """The clear front of MakeHuman's eyes with the picture laid on from ahead: under the lids it fits exactly."""
    p = h.fitted('eyes/high-poly/high-poly'); par = list(range(len(p.v)))
    def root(i):
        while par[i] != i: par[i] = par[par[i]]; i = par[i]
        return i
    for f in p.faces:
        for b in f[1:]: par[root(b)] = root(f[0])
    groups = {}
    for i in range(len(p.v)): groups.setdefault(root(i), []).append(i)
    out = []
    for s, k in (('L', -1), ('R', 1)):
        g = np.array(min((x for x in groups.values() if p.v[x][:, 0].mean() * k > 0), key=len)); at = {int(i): n for n, i in enumerate(g)}; v = p.v[g]; f = np.array([(at[q[0]], at[q[i]], at[q[i + 1]]) for q in p.faces if q[0] in at for i in range(1, len(q) - 1)]); c = np.linalg.lstsq(np.concatenate([2 * v, np.ones((len(v), 1))], 1), (v ** 2).sum(1), rcond=None)[0][:3]
        n = smooth_normals(v, f)
        if (n * (v - c)).sum() < 0: f = f[:, ::-1]; n = -n
        uv = 0.5 + (v[:, :2] - c[:2]) / 0.0150 * 0.497; w = np.zeros((len(v), len(H.JOINTS))); w[:, H.JOINTS.index(f'eye{s}')] = 1; out.append((v, n, uv, w, f + sum(len(o[0]) for o in out)))
    return tuple(np.concatenate([o[i] for o in out]) for i in range(5))


def on_skin(h, v, off):
    """The spots moved to `off` above the skin of the face, seen from inside the head."""
    _, t, faces = H.base(); tree = BVHTree.FromPolygons(h.v.tolist(), [x[0] for x in faces if x[2] == 'body' and t[x[1]].mean(0)[0] > 0.64 and t[x[1]].mean(0)[1] > 0.145]); out = v.copy()
    for i, p in enumerate(v):
        d = K.unit(p - K.INSIDE); hit = tree.ray_cast((p + d * 0.02).tolist(), (-d).tolist(), 0.05)
        if hit[0] is not None: out[i] = np.array(hit[0]) + d * off
    return out


def body(who):
    """Everything that does not change with the season: name -> corners, normals, picture corners, tints, weights, triangles."""
    h = H.Human(who); skin = H.Skin(h); tri = np.array([(f[0][0], f[0][i], f[0][i + 1]) for f in H.base()[2] if f[2] == 'body' for i in range(1, len(f[0]) - 1)]); n = smooth_normals(h.v, tri); uv = skin.uv(); out = {}
    for part, faces in skin.faces.items(): v, nn, t, w, f = split(h.v, n, h.weights, faces, uv); out[part] = (v, nn, t, np.ones((len(v), 3)), w, f)
    v, nn, t, w, f = eyes(h); out['eyes'] = (v, nn, t, np.ones((len(v), 3)), w, f)
    look = H.WHO[who]; pieces = [K.back_hair(h) if who == 'woman' else K.short_hair(h)]; tone = np.array([0.055, 0.038, 0.030]) if who == 'woman' else np.array([0.045, 0.033, 0.028]); pieces[0] = (*pieces[0][:3], pieces[0][3] * tone, *pieces[0][4:])
    for name, push, tint in ((f"eyebrows/{look['brows']}/{look['brows']}", 0.0007, 0.034), (f"eyelashes/{look['lashes']}/{look['lashes']}", 0.0, 0.012)):
        p = h.fitted(name); t = p.t.copy(); lash = 'lash' in name; t = np.stack([0.5 + t[:, 0] * 0.5, t[:, 1] * 0.25], 1) if lash else np.stack([t[:, 0] * 0.5, t[:, 1] * 0.25], 1); f0 = [(a, b) for a, b in zip(p.faces, p.tfaces)]; tr = np.array([(q[0], q[i], q[i + 1]) for q in p.faces for i in range(1, len(q) - 1)]); nn = smooth_normals(p.v, tr); ahead = K.unit(p.v - K.INSIDE); nn = np.where((nn * ahead).sum(1, keepdims=True) < 0, -nn, nn); v = p.v
        if not lash:
            # The inner ends a little higher, the outer ones lower: a calm look.
            x = np.abs(v[:, 0]); lo, hi = x.min(), x.max(); g = (x - lo) / (hi - lo); v = v + np.stack([0 * x, (0.0010 if who == 'woman' else 0.0020) * (1 - g) ** 1.5 - 0.0008 * g ** 2, 0 * x], 1); v = on_skin(h, v, push); nn = ahead
        a = split(v, K.unit(nn + ahead), p.weights, f0, t); pieces.append((a[0], a[1], a[2], np.full((len(a[0]), 3), tint), a[3], a[4]))
    at = np.cumsum([0] + [len(x[0]) for x in pieces]); out['hair'] = tuple(np.concatenate([x[i] for x in pieces]) for i in range(5)) + (np.concatenate([x[5] + k for x, k in zip(pieces, at)]),)
    return h, out


# ---------------------------------------------------------------- on the way to the page

# What is worn: the top and how low it comes, the shoes. Spring and autumn share.
WEAR = {'warm': ('tee', 0.80, 'canvas'), 'mild': ('knit', 0.79, 'canvas'), 'cold': ('jumper', 0.775, 'boot')}
SHOES = {'canvas': {'woman': dict(upper=(.62, .58, .50), sole=(.74, .72, .66), lace=(.76, .74, .68), lining=(.60, .56, .48)), 'man': dict(upper=(.050, .070, .110), sole=(.74, .72, .66), lace=(.72, .70, .65), lining=(.45, .43, .38))},
         'boot': {'woman': dict(upper=(.17, .085, .045), sole=(.05, .04, .035), welt=(.30, .20, .12), lining=(.35, .24, .15)), 'man': dict(upper=(.075, .05, .035), sole=(.035, .03, .028), welt=(.20, .13, .08), lining=(.25, .18, .12))}}


def pick(p, keep):
    """Only these triangles, and only the corners they use."""
    f = p[5][keep]; used, back = np.unique(f, return_inverse=True); return (*(x[used] for x in p[:5]), back.reshape(-1, 3))


def socks(h):
    """From inside the shoe up the shin; seen when one sits."""
    g = H.groups()['helper-tights']; at = {int(i): k for k, i in enumerate(g)}; v, w = h.v[g], h.weights[g]; faces = [[at[i] for i in f[0]] for f in H.base()[2] if f[2] == 'helper-tights']; faces = [f for f in faces if 0.055 < v[f][:, 1].mean() < 0.33 and v[f][:, 2].min() > -0.10]; tri = np.array([(f[0], f[i], f[i + 1]) for f in faces for i in range(1, len(f) - 1)]); n = smooth_normals(v, tri); n = np.where(np.isfinite(n), n, 0); a = np.arctan2(v[:, 0] - np.sign(v[:, 0]) * 0.105, v[:, 2])
    return pick((v + n * 0.0005, n, np.stack([a * 0.045, v[:, 1]], 1), np.full((len(v), 3), 0.62), w, tri), np.ones(len(tri), bool))


def outfit(who, h, wear):
    """name -> corners, normals, picture corners, tints, weights, triangles."""
    import shoes as S
    top, hem, foot = WEAR[wear]; load = lambda n: np.load(os.path.join(KEEP, f'{who}-{n}.npz')); arrays = lambda d: (d['v'], d['n'], d['uv'], d['tint'], d['w'], d['f']); d = load(top); g = arrays(d); out = {}
    out['top'] = pick(g, d['part'] == 0) if (d['part'] == 0).any() else g
    if (d['part'] == 1).any() and wear != 'warm': out['rib'] = pick(g, d['part'] == 1)
    elif wear == 'warm': out['top'] = g
    t = arrays(load('trousers')); out['trousers'] = pick(t, t[0][t[5]][:, :, 1].min(1) < hem + 0.075)
    if wear == 'cold': out['scarf'] = arrays(load('scarf'))
    v, uv, c, stuff, f, w = S.pair(h, foot, SHOES[foot][who]); tri = np.array([(q[0], q[i], q[i + 1]) for q in f for i in range(1, len(q) - 1)]); cloth = stuff[tri[:, 0]] == 'canvas'
    # Creases stay sharp: corners are shared only where the drawing shared them.
    n = smooth_normals(v, tri); shoe = (v, n, uv, c, w, tri); out['shoes'] = pick(shoe, ~cloth) if cloth.any() else shoe
    if cloth.any(): out['canvas'] = pick(shoe, cloth)
    out['socks'] = socks(h)
    return out


def shade(parts, others, reach=0.05, rays=20):
    """Darkens each corner by how much of what lies near it closes it in. `others`: what else stands in the way."""
    from mathutils import Vector
    every = [p for p in (*parts.values(), *others)]; at = np.cumsum([0] + [len(p[0]) for p in every]); tree = BVHTree.FromPolygons(np.concatenate([p[0] for p in every]).tolist(), np.concatenate([p[5] + k for p, k in zip(every, at)]).tolist()); rng = np.random.default_rng(5); z = 1 - (np.arange(rays) + 0.5) / rays; a = np.arange(rays) * 2.39996; r = np.sqrt(1 - z * z); ball = np.stack([r * np.cos(a), r * np.sin(a), z], 1)
    for name, p in parts.items():
        v, n = p[0], p[1]; t = K.unit(np.cross(n, np.array([0.3, 0.9, 0.2]))); b = np.cross(n, t); open_ = np.zeros(len(v))
        for i in range(len(v)):
            o = v[i] + n[i] * 0.0012; ways = ball[:, :1] * t[i] + ball[:, 1:2] * b[i] + ball[:, 2:] * n[i]; hit = 0.0
            for q, way in enumerate(ways):
                h = tree.ray_cast(o.tolist(), way.tolist(), reach)
                if h[0] is not None: hit += (1 - h[3] / reach) * z[q]
            open_[i] = 1 - hit / z.sum()
        # Cloth moves: what is dark under an arm that hangs would look soiled once it is raised.
        least = 0.74 if name in ('top', 'rib', 'trousers') else 0.35; p[3][:] = p[3] * (least + (1 - least) * np.clip(open_, 0, 1) ** 1.3)[:, None]


def glb(parts, file):
    """Writes the parts as one packed model: 36 bytes a corner."""
    import json, struct
    sys.path.insert(0, os.path.join(H.ROOT, 'scripts')); from pack import pack_model
    body, views, accessors, meshes, nodes = bytearray(), [], [], [], []
    def put(a, kind, comp, norm=False, target=34962, stride=None, box=False):
        while len(body) % 4: body.append(0)
        raw = np.ascontiguousarray(a).tobytes(); views.append({'buffer': 0, 'byteOffset': len(body), 'byteLength': len(raw), 'target': target, **({'byteStride': stride} if stride else {})}); body.extend(raw); accessors.append({'bufferView': len(views) - 1, 'componentType': comp, 'count': len(a) if kind != 'SCALAR' else a.size, 'type': kind, **({'normalized': True} if norm else {}), **({'min': [float(x) for x in a.min(0)], 'max': [float(x) for x in a.max(0)]} if box else {})}); return len(accessors) - 1
    for name, (v, n, uv, c, w, f) in parts.items():
        four = np.argsort(-w, axis=1)[:, :4]; share = np.take_along_axis(w, four, 1); share = share / np.maximum(share.sum(1, keepdims=True), 1e-9); q = np.floor(share * 255 + 1e-6).astype(int); q[:, 0] += 255 - q.sum(1); pad = lambda a, last: np.concatenate([a, np.full((len(a), 1), last)], 1)
        at = {'POSITION': put(v.astype(np.float32), 'VEC3', 5126, box=True), 'NORMAL': put(pad(np.round(K.unit(n) * 127), 0).astype(np.int8), 'VEC3', 5120, True, stride=4), 'TEXCOORD_0': put(np.stack([uv[:, 0], 1 - uv[:, 1]], 1).astype(np.float32), 'VEC2', 5126), 'COLOR_0': put(pad(np.round(np.clip(c, 0, 1) * 255), 255).astype(np.uint8), 'VEC4', 5121, True, stride=4), '_JOINTS': put(four.astype(np.uint8), 'VEC4', 5121, stride=4), '_WEIGHTS': put(q.astype(np.uint8), 'VEC4', 5121, True, stride=4)}
        ix = f.astype(np.uint16 if len(v) < 65536 else np.uint32).reshape(-1); meshes.append({'name': name, 'primitives': [{'attributes': at, 'indices': put(ix, 'SCALAR', 5123 if len(v) < 65536 else 5125, target=34963)}]}); nodes.append({'name': name, 'mesh': len(meshes) - 1})
    while len(body) % 4: body.append(0)
    doc = {'asset': {'version': '2.0'}, 'extensionsUsed': ['KHR_mesh_quantization'], 'extensionsRequired': ['KHR_mesh_quantization'], 'scene': 0, 'scenes': [{'nodes': list(range(len(nodes)))}], 'nodes': nodes, 'meshes': meshes, 'accessors': accessors, 'bufferViews': views, 'buffers': [{'byteLength': len(body)}]}; text = json.dumps(doc, separators=(',', ':')).encode(); text += b' ' * (-len(text) % 4)
    with open(file, 'wb') as out: out.write(struct.pack('<4sII', b'glTF', 2, 28 + len(text) + len(body)) + struct.pack('<I4s', len(text), b'JSON') + text + struct.pack('<I4s', len(body), b'BIN\0') + body)
    a, b = pack_model(file); return b


def quaternion(R):
    """x, y, z, w."""
    w = math.sqrt(max(0, 1 + R[0, 0] + R[1, 1] + R[2, 2])) / 2
    if w > 1e-3: return [(R[2, 1] - R[1, 2]) / (4 * w), (R[0, 2] - R[2, 0]) / (4 * w), (R[1, 0] - R[0, 1]) / (4 * w), w]
    i = int(np.argmax(np.diag(R))); j, k = (i + 1) % 3, (i + 2) % 3; s = math.sqrt(max(0, 1 + R[i, i] - R[j, j] - R[k, k])) * 2; q = [0, 0, 0, (R[k, j] - R[j, k]) / s]; q[i] = s / 4; q[j] = (R[j, i] + R[i, j]) / s; q[k] = (R[k, i] + R[i, k]) / s; return q


def skeleton(people):
    """What the page needs to know of the joints: layout/person.json."""
    import json
    r = lambda a: [round(float(x), 5) for x in a]; out = {'joints': H.JOINTS, 'parent': H.PARENT, 'people': {}}
    for who, h in people.items():
        A, thumb = h.aligned(); out['people'][who] = {'at': [r(h.joint[n]) for n in H.JOINTS], 'align': [r(quaternion(A[n])) for n in H.JOINTS], 'thumb': [r(thumb['L']), r(thumb['R'])], 'tips': {f'{f}{s}': r(h.joint[f'{f}tip{s}']) for f in H.FINGERS for s in 'LR'}, 'toes': [r(h.joint['toetipL']), r(h.joint['toetipR'])]}
    text = json.dumps(out, separators=(',', ':')).replace('"people"', '\n"people"').replace('"woman"', '\n"woman"').replace('"man"', '\n"man"').replace('"align"', '\n "align"'); open(os.path.join(H.ROOT, 'layout', 'person.json'), 'w', encoding='utf8', newline='\n').write(text + '\n')


if __name__ == '__main__':
    who, *what = sys.argv[sys.argv.index('--') + 1:]; os.makedirs(KEEP, exist_ok=True)
    if who == 'skeleton': skeleton({w: H.Human(w) for w in H.WHO}); print('skeleton written'); sys.exit()
    h, parts = body(who); np.savez(os.path.join(KEEP, f'{who}-body.npz'), **{f'{k}_{i}': x for k, p in parts.items() for i, x in enumerate(p)}); print({k: (len(p[0]), len(p[5])) for k, p in parts.items()})
    if 'pack' in what:
        out = os.path.join(H.ROOT, 'public', 'assets', 'person'); os.makedirs(out, exist_ok=True); bare = [parts['skin']]; sizes = {'body': glb(parts, os.path.join(out, f'{who}.glb'))}
        for wear in WEAR:
            o = outfit(who, h, wear); shade(o, bare); tone = {k: len(p[5]) for k, p in o.items()}; sizes[wear] = glb(o, os.path.join(out, f'{who}-{wear}.glb')); np.savez(os.path.join(KEEP, f'{who}-{wear}-all.npz'), **{f'{k}_{i}': x for k, p in o.items() for i, x in enumerate(p)}); print(wear, tone)
        print('bytes', sizes)
