"""The wisteria on the arbour, as the page grows it (src/layout/wisteria.ts, by way of build/layout.json). It is only here to throw its shade into the baked
light, and to be snowed on: src/world/Wisteria.ts draws it."""
from lib import *

COLOR = {'spring': (0.150, 0.225, 0.055), 'summer': (0.082, 0.160, 0.040), 'autumn': (0.38, 0.27, 0.05)}
FLOWER, POD = (0.40, 0.25, 0.66), (0.20, 0.165, 0.09)
# Leaflets along a leaf one metre long: from where, which way, how long.
PARTS = [(0.20 + 0.125 * i + (0.03 if s > 0 else 0), s * math.radians(62 - 5 * i), 0.34) for i in range(5) for s in (-1, 1)] + [(0.72, 0.0, 0.30)]


def _object(name, v, f, rgb):
    me = bpy.data.meshes.new(name); me.from_pydata([V(*p) for p in v], [], f); MATS[name] = {**MATS['leaf'], 'color': rgb}; me.materials.append(material(name)); me.uv_layers.new(name='UVMap')
    o = bpy.data.objects.new(name, me); bpy.context.scene.collection.objects.link(o); return o


def leaves(plants):
    W = LAYOUT['wisteria']; share, k = W['foliage'][plants]['share'], W['foliage'][plants]['size']; v, f = [], []
    for l in W['leaves']:
        if l['late'] >= share: continue
        at, out, up = (Vector(l[n]) for n in ('at', 'out', 'up')); side = out.cross(up); size = l['size'] * k
        for t, a, long in PARTS:
            d = (side * math.sin(a) + out * math.cos(a) - up * 0.25).normalized(); e = d.cross(up).normalized(); p = at + out * (t * size) - up * (0.16 * t * t * size); n = len(v); m = p + d * (0.4 * long * size)
            v += [p, m - e * (0.062 * size), p + d * (long * size), m + e * (0.062 * size)]; f.append((n, n + 1, n + 2, n + 3))
    return _object('wisteria-leaf', v, f, COLOR[plants])


def hanging(plants):
    """Flowers, or pods: slim spindles."""
    v, f = [], []
    for r in LAYOUT['wisteria']['racemes'][:LAYOUT['wisteria']['bloom'][plants]['hang']]:
        x, y, z = r['at']; n = len(v); long, wide = (r['length'], 0.042) if plants != 'autumn' else (r['length'] * 0.75, 0.010)
        v += [Vector((x, y, z)), Vector((x, y - long, z))] + [Vector((x + wide * math.cos(a), y - long * 0.25, z + wide * math.sin(a))) for a in (0, 1.257, 2.513, 3.770, 5.027)]
        f += [(n, n + 2 + (k + 1) % 5, n + 2 + k) for k in range(5)] + [(n + 1, n + 2 + k, n + 2 + (k + 1) % 5) for k in range(5)]
    return _object('wisteria-hanging', v, f, POD if plants == 'autumn' else FLOWER)


def build(plants):
    stems = LAYOUT['wisteria']['stems']; tubes = lambda some, segs: [tube([tuple(p) for p in s['points']], list(np.linspace(*s['radius'], len(s['points']))), 'wisteria-bark', segs=segs, caps=False) for s in some]
    # Snow settles on the stout ones only.
    out = [join('wisteria-wood', tubes([s for s in stems if s['radius'][0] > 0.008], 7)), join('wisteria-shoots', tubes([s for s in stems if s['radius'][0] <= 0.008], 4))]
    return out if plants == 'winter' else out + [leaves(plants), hanging(plants)]
