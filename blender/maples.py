"""The maples of the court as the page draws them (src/world/Maples.ts), from the same file, public/assets/house/maples.binz (scripts/grow_maples.py). They are only here to throw their shade into the baked light, and the great one's boughs to be snowed on."""
from lib import *
from lanterns import ground_at

COURT = json.load(open(path('layout/court.json')))
LEAF = {'spring': (.205, .29, .038), 'summer': (.112, .20, .030)}; AUTUMN = {'great': (.62, .22, .018), 'red': (.63, .17, .015), 'gold': (.68, .37, .028), 'fire': (.64, .165, .015)}; WINE = (.27, .030, .018)
_file = None


def grown(kind):
    global _file
    if _file is None: sys.path.insert(0, path('scripts')); import pack; sys.path.pop(0); raw = pack.open_fields(path('public/assets/house/maples.binz')); i = raw.index(b'\n') + 1; _file = json.loads(raw[:i]), raw[i:]
    head, raw = _file; k = head['kinds'][kind]; part = lambda n, t: np.frombuffer(raw, t, k[n][1], k[n][0]); sprays = part('sprays', np.int16).reshape(-1, 6) / 32767; sprays[:, :3] *= head['reach']
    return part('at', np.int16).reshape(-1, 3) / 32767 * head['reach'], part('index', np.uint32), k['stout'], sprays


def stands():
    """(kind, x, foot, z, turn, scale, colour name) as src/layout/court.ts MAPLES."""
    t = COURT['tree']; x, z = t['at']; out = [('great', x, ground_at(x, z) + .22, z, t['turn'], t['scale'], 'great')]
    return out + [(k, x, ground_at(x, z) - .03, z, turn, s, tone) for k, x, z, turn, s, tone in COURT['maples']]


def _object(name, v, f, rgb):
    me = bpy.data.meshes.new(name); me.from_pydata([tuple(V(*p)) for p in v], [], f); MATS[name] = {**MATS['leaf' if 'leaf' in name else 'wisteria-bark'], 'color': rgb}; me.materials.append(material(name)); me.uv_layers.new(name='UVMap'); o = bpy.data.objects.new(name, me); bpy.context.scene.collection.objects.link(o); return o


def build(plants):
    """Of every spray of leaves five kites; their shade is what counts."""
    out = []; r = np.random.default_rng(4)
    for n, (kind, x, y, z, turn, s, tone) in enumerate(stands()):
        at, index, stout, sprays = grown(kind); c, q = math.cos(turn), math.sin(turn); put = lambda p: np.stack([x + s * (p[:, 0] * c + p[:, 2] * q), y + s * p[:, 1], z + s * (-p[:, 0] * q + p[:, 2] * c)], 1); way = lambda p: np.stack([p[:, 0] * c + p[:, 2] * q, p[:, 1], -p[:, 0] * q + p[:, 2] * c], 1)
        if n == 0: out.append(_object('maple-wood', put(at), index[:stout].reshape(-1, 3).tolist(), (.20, .18, .16))); index = index[stout:]
        out.append(_object(f'maple-twigs-{n}', put(at), index.reshape(-1, 3).tolist(), (.20, .18, .16)))
        if plants == 'winter': continue
        p, h = put(sprays[:, :3]), way(sprays[:, 3:]); h[:, 1] = h[:, 1] * .35 - .06; h /= np.linalg.norm(h, axis=1, keepdims=True); side = np.cross(h, [0, 1, 0]); side /= np.linalg.norm(side, axis=1, keepdims=True); up = np.cross(side, h); V_, k = [], .82 if plants == 'spring' else 1
        for t, a in ((.35, 1.0), (.40, -1.0), (.75, .8), (.8, -.8), (1.0, 0)):
            b = a + r.uniform(-.25, .25, len(p)); d = h * np.cos(b)[:, None] + side * np.sin(b)[:, None] - up * r.uniform(.05, .5, len(p))[:, None]; e = np.cross(d, up); e /= np.linalg.norm(e, axis=1, keepdims=True); o = p + h * (.25 * t * s * k); L = .125 * s * k * r.uniform(.85, 1.15, len(p))[:, None]; V_ += [np.stack([o + d * L * .2, o + d * L * .62 - e * L * .40, o + d * L * 1.15, o + d * L * .62 + e * L * .40], 1)]
        v = np.concatenate(V_).reshape(-1, 3); f = np.arange(len(v)).reshape(-1, 4).tolist(); colour = AUTUMN[tone] if plants == 'autumn' else WINE if tone == 'red' else LEAF[plants]; out.append(_object(f'maple-leaf-{n}', v, f, colour))
    return out
