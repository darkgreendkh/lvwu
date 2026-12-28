"""The bamboo behind the gate, only for the shade it gives: src/world/Bamboo.ts draws it. Places come from the layout (src/layout/bamboo.ts)."""
from lib import *

LEAF = [.085, .150, .032]


def culm(k):
    r = random.Random(200 + k); H = 7.4 + .32 * k; a = r.uniform(0, 6.28); bend = r.uniform(.5, 1.5); o = Vector((math.cos(a), 0, math.sin(a))); v, f = [], []; at = lambda h: o * (bend * (h / H) ** 2.6) + Vector((0, h - .25 * bend * (h / H) ** 4, 0))
    for i in range(9):
        h = H * i / 8; R = .034 * (1 - (h / H) ** 1.5 * .88); p = at(h); v += [p + Vector((R * math.cos(b * 2.094), 0, R * math.sin(b * 2.094))) for b in range(3)]
        if i: f += [((i - 1) * 3 + b, i * 3 + b, i * 3 + (b + 1) % 3, (i - 1) * 3 + (b + 1) % 3) for b in range(3)]
    for _ in range(330):
        t = r.uniform(.36, 1); b = r.uniform(0, 6.28); reach = r.uniform(.1, 1.2) * (1.15 - .55 * t); c = at(H * t) + Vector((math.cos(b) * reach, r.uniform(-.35, .35), math.sin(b) * reach)); d = Vector((r.uniform(-1, 1), r.uniform(-1.2, .1), r.uniform(-1, 1))).normalized(); s = d.cross(Vector((r.uniform(-1, 1), r.uniform(-1, 1), r.uniform(-1, 1)))).normalized(); L_ = r.uniform(.14, .22); n = len(v); v += [c, c + d * L_ * .4 + s * .020, c + d * L_, c + d * L_ * .4 - s * .020]; f.append((n, n + 1, n + 2, n + 3))
    me = bpy.data.meshes.new(f'culm-{k}'); me.from_pydata([V(*p) for p in v], [], f); me.uv_layers.new(name='UVMap'); me.materials.append(material('bamboo-leaf')); return me


def build():
    MATS.setdefault('bamboo-leaf', {'color': LEAF, 'rough': .6, 'translucent': .4}); kinds = [culm(k) for k in range(6)]; root = bpy.data.collections.new('grove'); bpy.context.scene.collection.children.link(root); out = []
    for c in LAYOUT['bamboo']:
        o = bpy.data.objects.new('culm', kinds[c['kind']]); root.objects.link(o); o.location = V(c['x'], c['y'], c['z']); o.scale = (c['wide'], c['wide'], c['tall']); o.rotation_euler = (c['lean'][0], c['lean'][1], c['yaw']); out.append(o)
    return out
