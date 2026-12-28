"""The beds on the way to the front door (src/layout/border.ts, by way of build/layout.json). They are only here to throw their shade into the baked light: src/world/Border.ts draws them."""
from lib import *

LEAF = {'spring': (0.105, 0.185, 0.038), 'summer': (0.061, 0.127, 0.032), 'autumn': (0.19, 0.15, 0.035)}
HOSTA = {'spring': (0.09, 0.175, 0.054), 'summer': (0.057, 0.122, 0.053), 'autumn': (0.31, 0.25, 0.063)}


def _object(name, blades, rgb):
    """Each blade a folded diamond: from where, which way, how long, how wide."""
    v, f = [], []
    for p, out, long, wide in blades:
        side = out.cross(Vector((0, 1, 0))); side = side.normalized() if side.length > 1e-3 else Vector((1, 0, 0)); n = len(v); m = p + out * (long * 0.45)
        v += [p, m - side * (wide / 2), p + out * long, m + side * (wide / 2)]; f.append((n, n + 1, n + 2, n + 3))
    me = bpy.data.meshes.new(name); me.from_pydata([V(*p) for p in v], [], f); MATS[name] = {**MATS['leaf'], 'color': rgb}; me.materials.append(material(name)); me.uv_layers.new(name='UVMap')
    o = bpy.data.objects.new(name, me); bpy.context.scene.collection.objects.link(o); return o


def build(plants):
    # In winter only sticks and dry heads are left: next to no shade.
    if plants == 'winter': return []
    r = random.Random(41); bush, low = [], []; wall = RAW['porch']['rect'][3] - 0.05
    for p in LAYOUT['border']:
        foot, s = Vector((p['x'], p['y'], p['z'])), p['size']
        if p['kind'] == 'hosta':
            for k in range(26):
                t = k / 25; a = p['turn'] + k * 2.39996; o = Vector((math.cos(a), 0, math.sin(a))); low.append((foot + o * ((0.20 - 0.14 * t) * s) + Vector((0, (0.10 + 0.24 * t) * s, 0)), (o + Vector((0, 0.1 + 0.5 * t, 0))).normalized(), 0.25 * s, 0.18 * s))
            continue
        for _ in range(int(190 * s)):
            up, a, deep = r.uniform(-0.1, 1), r.uniform(0, 6.283), math.sqrt(r.uniform(0.32, 1)); k = math.sqrt(1 - up * up); o = Vector((k * math.cos(a), up, k * math.sin(a))); at = foot + Vector((o.x * 0.47, 0, o.z * 0.47)) * (deep * s) + Vector((0, (0.19 + 0.56 * up * deep) * s, 0))
            if at.z < wall - 0.1: bush.append((at, (o + Vector((r.uniform(-.6, .6), r.uniform(-.5, .3), r.uniform(-.6, .6)))).normalized(), 0.15 * s, 0.10 * s))
    return [_object('border-leaf', bush, LEAF[plants]), _object('border-hosta', low, HOSTA[plants])]


