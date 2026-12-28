"""Puts what blender/monk.py has made into one file for the page: python blender/monk.py pack. Read by src/world/monkData.ts."""
import json, math, os, struct, zlib
import numpy as np
import monk as M
from monk import H, J, V3, h, unit
from PIL import Image

KEEP = 64            # ways the robe can move, the weightiest first
BONES = M.SEEN


def normals(v, tri):
    n = np.zeros_like(v); c = np.cross(v[tri[:, 1]] - v[tri[:, 0]], v[tri[:, 2]] - v[tri[:, 0]])
    for k in range(3): np.add.at(n, tri[:, k], c)
    return n / np.maximum(np.linalg.norm(n, axis=1, keepdims=True), 1e-9)


def split(quads): return np.array([t for q in quads for t in ([(q[0], q[1], q[2]), (q[0], q[2], q[3])] if q[3] != q[0] else [(q[0], q[1], q[2])])])


def finer(v, w, faces, uvs):
    """One round of Catmull and Clark; what hangs on the corners goes along."""
    F = np.array(faces); T = np.array(uvs); n = len(v); fp, fw = v[F].mean(1), w[F].mean(1); edge, of = {}, {}
    for k, f in enumerate(F):
        for a, b in zip(f, np.roll(f, -1)): of.setdefault((min(a, b), max(a, b)), []).append(k)
    ev, ew = [], []
    for i, ((a, b), ks) in enumerate(of.items()): edge[a, b] = i; m = (v[a] + v[b]) / 2; ev.append((m * 2 + fp[ks[0]] + fp[ks[1]]) / 4 if len(ks) == 2 else m); ew.append((w[a] + w[b]) / 2)
    nv = v.copy(); q, r, c = np.zeros_like(v), np.zeros_like(v), np.zeros(n); rc = np.zeros(n); rim = np.zeros(n, bool)
    for k, f in enumerate(F): q[f] += fp[k]; c[f] += 1
    for (a, b), ks in of.items(): m = (v[a] + v[b]) / 2; r[a] += m; r[b] += m; rc[a] += 1; rc[b] += 1; rim[[a, b]] |= len(ks) < 2
    ok = (c > 0) & ~rim; k_ = c[ok][:, None]; nv[ok] = (q[ok] / k_ + 2 * r[ok] / rc[ok][:, None] + (k_ - 3) * v[ok]) / k_
    out, outT = [], []; e0, f0 = n, n + len(ev)
    for k, f in enumerate(F):
        t = T[k]; mid = t.mean(0); e = [e0 + edge[min(f[i], f[(i + 1) % 4]), max(f[i], f[(i + 1) % 4])] for i in range(4)]
        for i in range(4): out.append((f[i], e[i], f0 + k, e[i - 1])); outT.append((t[i], (t[i] + t[(i + 1) % 4]) / 2, mid, (t[i] + t[i - 1]) / 2))
    return np.concatenate([nv, ev, fp]), np.concatenate([w, ew, fw]), out, outT


def four(w):
    """The four bones that pull most, as bytes."""
    i = np.argsort(-w, 1)[:, :4]; s = np.take_along_axis(w, i, 1); s = s / np.maximum(s.sum(1, keepdims=True), 1e-9); b = np.round(s * 255).astype(int); b[:, 0] += 255 - b.sum(1); return i.astype(np.uint8), b.astype(np.uint8)


def on_bones(w):
    """Shares in MakeHuman's joints -> in the page's bones: whatever is not told apart there goes with the nearest one that is."""
    out = np.zeros((len(w), len(BONES))); near = {'chest': 'neck', 'waist': 'neck', 'belly': 'neck', 'hips': 'neck', 'eyeL': 'head', 'eyeR': 'head'}
    for i, n in enumerate(H.JOINTS):
        to = n if n in BONES else near.get(n) or {'clav': 'neck', 'cap': 'neck', 'arm': 'fore', 'armb': 'fore', 'thigh': 'shin', 'thighb': 'shin'}.get(n[:-1], None); to = to if to is None or to in BONES else to + n[-1]
        if to: out[:, BONES.index(to)] += w[:, i]
    return out / np.maximum(out.sum(1, keepdims=True), 1e-9)


class Shape:
    """Pieces that make one mesh."""
    def __init__(self): self.v, self.n, self.c, self.t, self.k = [], [], [], [], 0
    def add(self, v, tri, color, n=None):
        v = np.asarray(v, float); tri = np.asarray(tri); self.v.append(v); self.n.append(normals(v, tri) if n is None else n); self.c.append(np.broadcast_to(np.asarray(color, float), (len(v), 3))); self.t.append(tri + self.k); self.k += len(v)
    def tube(self, a, b, r0, r1, color, k=10, caps=True):
        a, b = V3(*a), V3(*b); d = unit(b - a); x = unit(np.cross(d, [.31, .2, .93])); y = np.cross(d, x); ang = np.arange(k) / k * 2 * math.pi; o = np.cos(ang)[:, None] * x + np.sin(ang)[:, None] * y; tri = [t for i in range(k) for t in ((i, (i + 1) % k, k + i), ((i + 1) % k, k + (i + 1) % k, k + i))]; self.add(np.concatenate([a + o * r0, b + o * r1]), tri, color, np.concatenate([o, o]))
        if caps:
            for c, r, s in ((a, r0, -1), (b, r1, 1)): self.add(np.concatenate([[c], c + o * r]), [(0, 1 + (i + (s < 0)) % k, 1 + (i + (s > 0)) % k) for i in range(k)], color, np.tile(d * s, (k + 1, 1)))
    def lathe(self, line, color, k=24, at=(0, 0, 0)):
        for (r0, y0), (r1, y1) in zip(line, line[1:]):
            ang = np.arange(k) / k * 2 * math.pi; o = np.stack([np.cos(ang), 0 * ang, np.sin(ang)], 1); n = np.stack([np.cos(ang) * (y1 - y0), 0 * ang + (r0 - r1), np.sin(ang) * (y1 - y0)], 1); n /= np.maximum(np.linalg.norm(n, axis=1, keepdims=True), 1e-9); self.add(np.concatenate([o * r0 + [0, y0, 0], o * r1 + [0, y1, 0]]) + V3(*at), [t for i in range(k) for t in ((i, k + i, (i + 1) % k), ((i + 1) % k, k + i, k + (i + 1) % k))], color, np.concatenate([n, n]))
    def done(self): return np.concatenate(self.v), np.concatenate(self.n), np.concatenate(self.c), np.concatenate(self.t)


WOOD, TWIG, DARK, PALE = (.40, .28, .14), (.26, .18, .09), (.10, .065, .04), (.50, .37, .20)
def props():
    """Broom and ladle hang down from their upper end at the origin; pail and stool stand on the ground."""
    r = np.random.default_rng(4); out = {}; s = Shape(); L = M.LONG; s.tube((0, .02, 0), (0, -L, 0), .0125, .0135, PALE)
    # The fan lies across (x), its tips on the ground a little beyond the stick's end.
    for i in range(300):
        a = r.uniform(0, 2 * math.pi); q = math.sqrt(r.random()); p0 = V3(math.cos(a) * .020 * q, -L + r.uniform(.30, .40), math.sin(a) * .020 * q); p1 = V3(math.cos(a) * .165 * q, -L - .015 + .05 * q * r.random(), math.sin(a) * .045 * q); w = unit(np.cross(p1 - p0, [r.uniform(-1, 1), .2, r.uniform(-1, 1)])) * .0030; pts = []
        for k in range(4): t = k / 3; c = p0 * (1 - t) + p1 * t + V3(math.cos(a), 0, 0) * .02 * math.sin(math.pi * t); pts += [c + w * (1 - .6 * t), c - w * (1 - .6 * t)]
        o = np.tile(unit(V3(math.cos(a), .15, math.sin(a) * 1.6)), (8, 1)); s.add(pts, [t for k in range(3) for t in ((2 * k, 2 * k + 1, 2 * k + 3), (2 * k, 2 * k + 3, 2 * k + 2))], np.array(TWIG) * r.uniform(.7, 1.35), o)
    for y in (.36, .27): s.tube((0, -L + y, 0), (0, -L + y - .028, 0), .029 + (.36 - y) * .1, .031 + (.36 - y) * .1, DARK, 14)
    out['broom'] = s.done(); s = Shape(); s.tube((0, 0, 0), (0, -.80, 0), .0085, .0095, PALE); out['ladle'] = s.done()
    s = Shape(); s.lathe([(0, -.045), (.042, -.045), (.050, .035), (.045, .035), (.038, -.036), (0, -.036)], WOOD, 20); out['bowl'] = s.done()
    s = Shape(); [s.tube((x, 0, z), (x, .235, z), .0016, .0016, (.30, .10, .05), 5) for x, z in ((-.005, 0), (.005, .002), (0, -.005))]; [s.tube((x, .235, z), (x, .24, z), .0021, .0018, (1.5, .4, .1), 5) for x, z in ((-.005, 0), (.005, .002), (0, -.005))]; out['incense'] = s.done()
    s = Shape(); s.lathe([(0, 0), (.125, 0), (.155, .24), (.140, .24), (.115, .03), (0, .03)], WOOD, 28); [s.lathe([(a, y), (a + .004, y), (a + .006, y + .018), (a + .002, y + .018)], DARK, 28) for a, y in ((.131, .045), (.149, .185))]; s.lathe([(0, .185), (.136, .185)][::-1], (.030, .040, .036), 28); out['pail'] = s.done()
    s = Shape(); s.lathe([(0, .40), (.165, .40), (.172, .39), (.172, .372), (.160, .365), (0, .365)][::-1], WOOD, 28); [s.tube((.10 * x, .37, .10 * z), (.145 * x, 0, .145 * z), .017, .013, WOOD, 8) for x in (-1, 1) for z in (-1, 1)]; out['stool'] = s.done(); return out


def run():
    W_ = M.WORK; base, dress = np.load(f'{W_}/base.npz'), np.load(f'{W_}/dress.npz'); arrays, meta = {}, {'bones': [{'name': b, 'at': J[b].round(5).tolist()} for b in BONES], 'fps': M.FPS}; quads = base['quads']; tri = split(quads); nb = int(dress['nband']); hold = dress['hold']; ti = hold[:, :3].astype(int); sh = hold[:, 3:6]; off = hold[:, 6:7]; btri = split(dress['faces']); nr = len(base['robe'])
    P, N, place, turn, prop, clips = [], [], [], [], [], {}
    for name, (what, T, loop, speed) in M.CLIPS.items():
        d = np.load(f'{W_}/{name}.npz'); clips[name] = {'start': len(P), 'frames': len(d['robe']), 'loop': loop, 'seconds': T if loop else (len(d['robe']) - 1) / M.FPS, 'speed': round(speed, 4)}
        for v in d['robe'].astype(float):
            n = normals(v, tri); A, B, C = v[ti[:, 0]], v[ti[:, 1]], v[ti[:, 2]]; fn = np.cross(B - A, C - A); fn /= np.maximum(np.linalg.norm(fn, axis=1, keepdims=True), 1e-9); on = A * sh[:, :1] + B * sh[:, 1:2] + C * sh[:, 2:3] + fn * off; bn = normals(on[:nb], btri); P.append(np.concatenate([v, on])); N.append(np.concatenate([n, bn, np.zeros((len(on) - nb, 3))]))
        for k in range(len(d['robe'])):
            t = k / M.FPS; q = what(t % T if loop else t); _, W, at = M.pose(q); place.append([at[b] for b in BONES]); turn.append([W[b] for b in BONES]); prop.append(np.concatenate([*(np.concatenate([q[x][0], q[x][1], [1]]) if x in q else np.zeros(7) for x in M.PROPS), [q.get('tip', 0)]]))
    # The band's outer side must look out.
    P, N = np.array(P), np.array(N); mid = P[0][nr:nr + nb]; flip = (N[0][nr:nr + nb] * (mid - [0, 0, mid[:, 2].mean() + .15])).sum() < 0
    if flip: N[:, nr:nr + nb] *= -1; btri = btri[:, ::-1]
    F, n = P.shape[:2]; mp, mn = P.mean(0), N.mean(0); X = np.concatenate([(P - mp).reshape(F, -1), .03 * (N - mn).reshape(F, -1)], 1); val, vec = np.linalg.eigh(X @ X.T); order = np.argsort(-val)[:KEEP]; co = vec[:, order] * np.sqrt(np.maximum(val[order], 1e-12)); bas = (X.T @ vec[:, order]) / np.sqrt(np.maximum(val[order], 1e-12)); err = np.linalg.norm((co @ bas.T - X)[:, :3 * n].reshape(F, n, 3), axis=2)
    worst = {k: round(float(err[c['start']:c['start'] + c['frames']].max()) * 1000, 1) for k, c in clips.items()}; print('robe', n, 'frames', F, 'off by mm: mean', round(err.mean() * 1000, 2), 'most', worst)
    pb = bas[:3 * n].reshape(n, 3, KEEP).transpose(0, 2, 1); nbas = bas[3 * n:].reshape(n, 3, KEEP).transpose(0, 2, 1) / .03; sp, sn = np.abs(pb).max((0, 2)), np.abs(nbas).max((0, 2)); arrays['robeP'] = np.round(pb / sp[None, :, None] * 32767).astype(np.int16); arrays['robeN'] = np.round(nbas / sn[None, :, None] * 127).astype(np.int8); arrays['robeMean'] = mp.astype(np.float32); arrays['robeMeanN'] = mn.astype(np.float32); arrays['robeCo'] = co.astype(np.float32); meta['robe'] = {'keep': KEEP, 'scaleP': sp.tolist(), 'scaleN': sn.tolist(), 'cloth': nr, 'band': nb, 'beads': n - nr - nb}
    # Which way round the robe's own faces look.
    c = P[0][:nr]; out_ = (normals(c, tri) * (c - [0, 0, c[:, 2].mean()]) * [1, 0, 1]).sum(1); print('outward', round(float((out_ > 0).mean()), 2)); arrays['robeRest'] = base['robe'].astype(np.float32); arrays['robeTri'] = tri.astype(np.uint16); arrays['bandTri'] = (btri + nr).astype(np.uint16)
    # ---- turns as quaternions, place by place
    R = np.array(turn).reshape(-1, 3, 3).astype(float); q = np.empty((len(R), 4)); K = np.empty((len(R), 4, 4)); m = R
    K[:, 0, 0] = m[:, 0, 0] - m[:, 1, 1] - m[:, 2, 2]; K[:, 1, 1] = m[:, 1, 1] - m[:, 0, 0] - m[:, 2, 2]; K[:, 2, 2] = m[:, 2, 2] - m[:, 0, 0] - m[:, 1, 1]; K[:, 3, 3] = m[:, 0, 0] + m[:, 1, 1] + m[:, 2, 2]
    for a, b in ((0, 1), (0, 2), (1, 2)): K[:, a, b] = K[:, b, a] = m[:, a, b] + m[:, b, a]
    K[:, 0, 3] = K[:, 3, 0] = m[:, 2, 1] - m[:, 1, 2]; K[:, 1, 3] = K[:, 3, 1] = m[:, 0, 2] - m[:, 2, 0]; K[:, 2, 3] = K[:, 3, 2] = m[:, 1, 0] - m[:, 0, 1]; q = np.linalg.eigh(K)[1][:, :, -1]; q[q[:, 3] < 0] *= -1
    arrays['turn'] = np.round(q.reshape(F, len(BONES), 4) * 32767).astype(np.int16); arrays['place'] = np.array(place).astype(np.float32); arrays['props'] = np.array(prop).astype(np.float32); meta['clips'] = clips; meta['props'] = M.PROPS
    # ---- skin: head and hands
    skin = H.Skin(h); w = on_bones(h.weights); v = h.v; quad = [(f, t) for f, t in skin.faces['skin'] if len(f) == 4]; uv = skin.uv(); hd = [i for i, (f, t) in enumerate(quad) if v[f].mean(0)[1] > J['neck'][1] - .02]; rest = [i for i in range(len(quad)) if i not in set(hd)]
    v2, w2, f2, t2 = finer(v, w, [quad[i][0] for i in hd], [uv[quad[i][1]] for i in hd]); f2 = [tuple(f) for f in f2]; k0 = len(v2); f2 += [tuple(k0 + j for j in quad[i][0]) for i in rest]; t2 += [tuple(uv[quad[i][1]]) for i in rest]; v2 = np.concatenate([v2, v]); w2 = np.concatenate([w2, w]); t_ = np.array([(a, b, c) for f in f2 for a, b, c in ((f[0], f[1], f[2]), (f[0], f[2], f[3]))]); n2 = normals(v2, t_); seen, idx, vv, uu = {}, [], [], []
    for f, t in zip(f2, t2):
        c = []
        for a, b in zip(f, t):
            key = (a, round(float(b[0]) * 4096), round(float(b[1]) * 4096))
            if key not in seen: seen[key] = len(vv); vv.append(a); uu.append(b)
            c.append(seen[key])
        idx += [(c[0], c[1], c[2]), (c[0], c[2], c[3])]
    b, s = four(w2[vv]); arrays |= {'skinP': v2[vv].astype(np.float32), 'skinN': np.round(n2[vv] * 127).astype(np.int8), 'skinUv': np.array(uu, np.float32), 'skinB': b, 'skinW': s, 'skinTri': np.array(idx, np.uint16)}; print('skin', len(vv), len(idx))
    # ---- eyes
    p = h.fitted('eyes/high-poly/high-poly'); near = {}
    for f in p.faces:
        for a in f: near.setdefault(a, set()).update(f)
    todo, parts = set(near), []
    while todo:
        st, part = [todo.pop()], set()
        while st: a = st.pop(); part.add(a); st += [x for x in near[a] if x in todo]; todo -= set(near[a])
        parts.append(part)
    parts.sort(key=len); keep = set().union(*(parts[:-2] if len(parts) > 2 else parts)); print('eye parts', [len(x) for x in parts]); tri_e, vv, uu, seen = [], [], [], {}
    for f, t in zip(p.faces, p.tfaces):
        if f[0] not in keep: continue
        c = []
        for a, b in zip(f, t):
            if (a, b) not in seen: seen[a, b] = len(vv); vv.append(a); uu.append(p.t[b])
            c.append(seen[a, b])
        tri_e += [(c[0], c[i], c[i + 1]) for i in range(1, len(c) - 1)]
    full = normals(p.v, np.array([(f[0], f[i], f[i + 1]) for f in p.faces for i in range(1, len(f) - 1)])); arrays |= {'eyeP': p.v[vv].astype(np.float32), 'eyeN': full[vv].astype(np.float32), 'eyeUv': np.array(uu, np.float32), 'eyeTri': np.array(tri_e, np.uint16)}
    # ---- hair: lit as the round it grows on
    hv = base['hair']; hf = base['hairf']; c = J['head'] + [0, .04, -.03]; hn = hv - c; hn /= np.linalg.norm(hn, axis=1, keepdims=True); arrays |= {'hairP': hv.astype(np.float32), 'hairN': np.round(hn * 127).astype(np.int8), 'hairC': np.round(np.clip(base['hairs'], 0, 1) * 255).astype(np.uint8), 'hairTri': split(np.array([(*f,) for f in hf])).astype(np.uint16)}
    # ---- socks and shoes
    fs = [f[0] for f in H.base()[2] if f[2] == 'body']; allt = np.array([(f[0], f[i], f[i + 1]) for f in fs for i in range(1, len(f) - 1)]); nn = normals(v, allt); low = [f for f in fs if .045 < v[f][:, 1].mean() < .40 and abs(v[f][:, 0].mean()) < .3]; ids = sorted({i for f in low for i in f}); at = {i: k for k, i in enumerate(ids)}; sv = v[ids] + nn[ids] * np.interp(v[ids, 1:2], (.05, .12, .30, .38), (.004, .006, .003, -.012)); st = np.array([(at[f[0]], at[f[i]], at[f[i + 1]]) for f in low for i in range(1, len(f) - 1)]); sw = w[ids]
    # Toes under cloth are one.
    shoe, sq = dress['shoe'], split(dress['shoef']); w3 = np.zeros((len(shoe), len(BONES)))
    for k, s_ in enumerate(np.where(shoe[:, 0] < 0, 'L', 'R')): t = np.clip((J[f'toes{s_}'][2] + .012 - shoe[k, 2]) / .03, 0, 1); w3[k, BONES.index(f'foot{s_}')] = 1 - t; w3[k, BONES.index(f'toes{s_}')] = t
    fv = np.concatenate([sv, shoe]); ft = np.concatenate([st, sq + len(sv)]); b, s = four(np.concatenate([sw, w3])); arrays |= {'footP': fv.astype(np.float32), 'footN': np.round(normals(fv, ft) * 127).astype(np.int8), 'footC': np.concatenate([np.full(len(sv), 200), np.full(len(shoe), 18)]).astype(np.uint8), 'footB': b, 'footW': s, 'footTri': ft.astype(np.uint16)}
    for name, (a, b, c, t) in props().items(): arrays |= {f'{name}P': a.astype(np.float32), f'{name}N': np.round(b * 127).astype(np.int8), f'{name}C': c.astype(np.float32), f'{name}Tri': t.astype(np.uint16)}
    # No finer than the eye can tell (0.05 mm in the robe's folds, 0.03 mm elsewhere): what is left packs far better.
    for name, scale, most, off in (('robeP', 'scaleP', 32767, .05e-3), ('robeN', 'scaleN', 127, .006)):
        s = np.array(meta['robe'][scale]); step = np.maximum(1, off * most / (s * np.abs(arrays['robeCo']).max(0))); arrays[name] = np.round(arrays[name] / step[None, :, None]).astype(arrays[name].dtype); meta['robe'][scale] = [float(x) for x in s * step]
    for name, a in arrays.items():
        if a.dtype == np.float32 and name != 'robeCo': arrays[name] = (np.round(a.astype(float) * 32768) / 32768).astype(np.float32)
    os.makedirs(M.OUT, exist_ok=True); table, blob, pos = {}, [], 0
    for k, a in arrays.items(): raw = a.tobytes(); table[k] = [a.dtype.name, pos, a.size]; raw += b'\0' * (-len(raw) % 4); blob.append(raw); pos += len(raw)
    meta['arrays'] = table; j = json.dumps(meta).encode(); j += b' ' * (-len(j) % 4); data = zlib.compress(struct.pack('<I', len(j)) + j + b''.join(blob), 9); open(f'{M.OUT}/monk.bin', 'wb').write(data); print('monk.bin', round(len(data) / 1e6, 2), 'MB')
    for kind in ('color', 'normal'):
        big = Image.open(f'{W_}/skin_{kind}.png').convert('RGB'); small = Image.new('RGB', skin.size, (150, 110, 85) if kind == 'color' else (128, 128, 255))
        for x0, y0, x1, y1, dx, dy, sc in skin.moves: c = big.crop((x0, y0, x1, y1)); small.paste(c.resize((max(1, round(c.width * sc)), max(1, round(c.height * sc))), Image.LANCZOS), (dx, dy))
        small.save(f'{M.OUT}/skin_{kind}.webp', quality=88, method=6)
    Image.open(f'{W_}/eye.png').convert('RGB').resize((256, 256), Image.LANCZOS).save(f'{M.OUT}/eye_color.webp', quality=88); print({f: round(os.path.getsize(f'{M.OUT}/{f}') / 1000) for f in os.listdir(M.OUT)})
