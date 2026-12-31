"""The lamps outdoors: layout/house.json `outdoorLights`. They have a model file of their own (public/assets/house/lanterns.glb) and no baked light of
their own, so the house's models, and the light baked for them, stay as they are.
blender -b -P blender/lanterns.py   -> the model.   blender/bake.py `glow` bakes what they and the lit rooms throw on the outside."""
import sys; sys.path.insert(0, __file__.replace('\\', '/').rsplit('/', 1)[0])
from lib import *
import time
import fixtures

OUTDOOR = RAW['outdoorLights']
POST = 0.56      # height of a path light; its lamp sits POST - 0.075 up (src/layout/house.ts `bulbsOf`)
OUT = 0.13       # how far a wall lantern's lamp stands off the wall


def ground_at(x, z):
    g = LAYOUT['ground']; n, size, (cx, cz) = g['samples'], g['size'], g['center']
    u, v = (x - cx + size / 2) / size * (n - 1), (z - cz + size / 2) / size * (n - 1)
    i, j = int(u), int(v); fu, fv = u - i, v - j; h = lambda a, b: g['heights'][b * n + a]
    return (h(i, j) * (1 - fu) + h(i + 1, j) * fu) * (1 - fv) + (h(i, j + 1) * (1 - fu) + h(i + 1, j + 1) * fu) * fv


def foot(f):
    """Height of the fixture's own zero."""
    return ground_at(*f['at']) if f.get('ground') else f['base'] if 'base' in f else HOUSE['levels'][f['level']] + f['y']


def hang(f):
    """Bulbs along a string that sags between two hooks."""
    a, b = Vector(f['from']), Vector(f['to'])
    return [a.lerp(b, t) + Vector((0, -4 * f['sag'] * t * (1 - t), 0)) for t in ((i + 0.5) / f['bulbs'] for i in range(f['bulbs']))]


def bulbs(f):
    """Where the light comes from: the same points as `bulbsOf` in src/layout/house.ts."""
    if f['type'] == 'string': return [p - Vector((0, 0.075, 0)) for p in hang(f)]
    if f['type'] == 'strip': (x, z), (a, b) = f['at'], f['arc']; return [Vector((x + f['r'] * math.cos(t), f['base'] - 0.02, z + f['r'] * math.sin(t))) for t in (math.radians(a + (b - a) * (i + 0.5) / f['bulbs']) for i in range(f['bulbs']))]
    (x, z), y = f['at'], foot(f); fx, fz = f.get('face', (0, 0))
    if f['type'] == 'lantern': return [Vector((x + fx * OUT, y, z + fz * OUT))]
    return [Vector((x, y + {'post': POST - 0.075, 'downlight': 0.0, 'candle': 0.0, 'pendant': 0.0, 'woven': 0.0, 'eaves': 0.0, 'paper': 0.0}[f['type']], z))]


def lantern(glow):
    """Wall lantern: back plate, arm, a frosted cylinder between two dark rings with four thin bars. Front toward -z."""
    m = 'black-metal'
    p = [box((0.09, 0.26, 0.012), (0, 0.01, -0.006), m), box((0.02, 0.02, OUT), (0, 0.125, -OUT / 2), m)]
    p += [lathe([(0, 0.128), (0.03, 0.128), (0.068, 0.108), (0.068, 0.098), (0, 0.098)], (0, 0, -OUT), m, segs=32), lathe([(0, -0.105), (0.058, -0.105), (0.062, -0.1), (0.062, -0.09), (0, -0.09)], (0, 0, -OUT), m, segs=32)]
    p += [tube([(math.cos(a) * 0.056, -0.095, -OUT + math.sin(a) * 0.056), (math.cos(a) * 0.056, 0.1, -OUT + math.sin(a) * 0.056)], 0.003, m, segs=6) for a in (0.785 + 1.571 * k for k in range(4))]
    return p + [lathe([(0, -0.09), (0.043, -0.09), (0.043, 0.075), (0.036, 0.085), (0, 0.085)], (0, 0, -OUT), f'lamp@{glow}', segs=32)]


def post(glow):
    """Path light: a slim dark post, a ring of frosted glass under its cap."""
    return [lathe([(0.045, -0.12), (0.045, POST - 0.115), (0, POST - 0.115)], (0, 0, 0), 'black-metal', segs=28), lathe([(0.036, POST - 0.115), (0.036, POST - 0.035)], (0, 0, 0), f'lamp@{glow}', segs=28),
            lathe([(0, POST - 0.036), (0.05, POST - 0.036), (0.052, POST - 0.03), (0.052, POST - 0.004), (0.048, POST), (0, POST)], (0, 0, 0), 'black-metal', segs=28)]


def pendant(glow, up):
    """Work lamp under the arbour's glass roof: a wide dark green enamel shade, pale inside, on a cord. Its zero is the bulb, `up` the length to the bar it hangs from."""
    skin = [(0.19, -0.062), (0.19, -0.056), (0.155, -0.020), (0.105, 0.022), (0.062, 0.050), (0.044, 0.072), (0.036, 0.105), (0.030, 0.135)]
    lining = [(r - 0.003, y - 0.001) for r, y in skin[1:6]]
    return [lathe(skin, (0, 0, 0), 'enamel-green', segs=56), lathe([*lining, *[(max(r - 0.004, 0.0), y - 0.003) for r, y in lining[::-1]], lining[0]], (0, 0, 0), 'enamel', segs=56),
            lathe([(0.030, 0.133), (0.026, 0.142), (0.014, 0.146), (0.012, 0.166), (0.005, 0.172), (0, 0.172)], (0, 0, 0), 'brass', segs=24),
            lathe([(0, -0.052), (0.020, -0.047), (0.033, -0.030), (0.036, -0.010), (0.030, 0.012), (0.018, 0.034), (0.016, 0.050), (0, 0.050)], (0, 0, 0), f'lamp@{glow}', segs=28),
            tube([(0, 0.165, 0), (0, up, 0)], 0.0035, 'black-metal', segs=6), lathe([(0.026, up - 0.022), (0.024, up - 0.004), (0, up - 0.004)], (0, 0, 0), 'black-metal', segs=20)]


def woven(glow, up):
    """Over the bench in the porch: a bell of rattan, open below. `up`: to the boards it hangs from."""
    r, h = .23, .24; wide = lambda t: r * (.30 + .70 * math.sin(math.pi / 2 * (1 - t) ** .75)); at = lambda a, t: (wide(t) * math.cos(a), h * t - h / 2 + .02, wide(t) * math.sin(a))
    p = [tube([at(a, i / 12) for a in np.linspace(0, 2 * math.pi, 33)], .0045, 'rattan', segs=4, caps=False) for i in range(13)] + [tube([at(2 * math.pi * i / 20, t) for t in np.linspace(0, 1, 7)], .003, 'rattan', segs=4, caps=False) for i in range(20)]
    return p + [lathe([(0, -.045), (.035, -.03), (.045, .005), (.03, .045), (0, .055)], (0, 0, 0), f'lamp@{glow}', segs=24), tube([(0, .05, 0), (0, up, 0)], .004, 'black-metal', segs=6), lathe([(.030, up - .02), (.028, up), (0, up)], (0, 0, 0), 'black-metal', segs=20)]


def eaves(glow):
    """Small, under the beam of the gate."""
    return [lathe([(.026, .095), (.05, .075), (.078, -.005), (.081, -.025), (.075, -.025), (.045, .06), (0, .085)], (0, 0, 0), 'black-metal', segs=28), lathe([(0, -.03), (.03, -.026), (.050, -.008), (.045, .025), (0, .045)], (0, 0, 0), f'lamp@{glow}', segs=24)]


def paper(glow, r, up):
    """A paper lantern in the maple: a slightly flat ball on thin hoops, open above, on a cord from the bough."""
    ball = lambda t: r * math.sin(t) ** .92; n = 14; skin = []
    for i in range(n + 1):          # the paper sinks in a little between the hoops
        t = .22 + (math.pi - .36) * i / n; skin.append((ball(t), .90 * r * math.cos(t)))
        if i < n: u = t + (math.pi - .36) / n / 2; skin.append((ball(u) * .985, .90 * r * math.cos(u)))
    return [lathe(skin[::-1], (0, 0, 0), f'lamp-paper@{glow}', segs=40), lathe([(ball(.22) + .004, .90 * r * math.cos(.22) - .004), (ball(.22) + .004, .90 * r * math.cos(.22) + .008), (0, .90 * r * math.cos(.22) + .008)], (0, 0, 0), 'black-metal', segs=24), tube([(0, .88 * r, 0), (0, up, 0)], .0028, 'black-metal', segs=5)]


def strip(f, glow):
    """A flat line of light on the underside of the bench."""
    (x, z), (a, b) = f['at'], f['arc']; bm = bmesh.new(); layer = bm.loops.layers.uv.new('UVMap'); n = 72; rows = [[bm.verts.new((x + r * math.cos(t), f['base'], z + r * math.sin(t))) for t in np.radians(np.linspace(a, b, n + 1))] for r in (f['r'] - .012, f['r'] + .012)]
    for i in range(n): bm.faces.new((rows[0][i], rows[1][i], rows[1][i + 1], rows[0][i + 1]))
    bm.normal_update()
    if next(iter(bm.faces)).normal.y > 0: bmesh.ops.reverse_faces(bm, faces=bm.faces[:])
    return [finish(bm, 'strip', f'lamp@{glow}', uv=True, smooth=False)]


def string(f, glow):
    a, b = Vector(f['from']), Vector(f['to'])
    line = [tuple(a.lerp(b, t) + Vector((0, -4 * f['sag'] * t * (1 - t), 0))) for t in np.linspace(0, 1, 40)]
    p = [tube(line, 0.0035, 'black-metal', segs=6)]
    for q in hang(f):
        p += [lathe([(0, -0.034), (0.011, -0.034), (0.012, -0.004), (0.005, 0.004), (0, 0.004)], tuple(q), 'black-metal', segs=12),
              lathe([(0, -0.107), (0.016, -0.102), (0.0265, -0.088), (0.0285, -0.074), (0.024, -0.058), (0.0125, -0.04), (0.0105, -0.03), (0, -0.03)], tuple(q), f'lamp@{glow}', segs=20)]
    for q in (a, b): p.append(lathe([(0, -0.012), (0.012, -0.012), (0.012, 0.012), (0, 0.012)], tuple(q), 'black-metal', segs=12))
    return p


def glass_above(x):
    r = RAW['glasshouse']['roof']; x0, _, x1, _ = r['rect']; return r['west'] + (r['east'] - r['west']) * (x - x0) / (x1 - x0)


def build():
    lamps, plates = [], []
    for g in OUTDOOR:
        for f in g['fixtures']:
            t = f['type']
            if t == 'string': lamps += string(f, g['id']); continue
            if t == 'strip': lamps += strip(f, g['id']); continue
            at = (f['at'][0], foot(f), f['at'][1])
            if t == 'lantern': lamps += [move(o, at, fixtures.turned(f['face'])) for o in lantern(g['id'])]
            elif t == 'post': lamps += [move(o, at) for o in post(g['id'])]
            elif t == 'pendant': lamps += [move(o, at) for o in pendant(g['id'], glass_above(at[0]) - 0.105 - at[1])]
            elif t == 'woven': r = RAW['porch']['roof']; lamps += [move(o, at) for o in woven(g['id'], r['wall'] - (r['wall'] - r['eave']) * (r['rect'][3] - at[2]) / (r['rect'][3] - r['rect'][1]) - 0.03 - at[1])]
            elif t == 'paper': lamps += [move(o, at) for o in paper(g['id'], f['size'], f['from'] - at[1])]
            elif t == 'eaves': lamps += [move(o, at) for o in eaves(g['id'])]
            elif t == 'downlight': lamps.append(box((0.046, 0.004, 0.046), at, f"lamp@{g['id']}", bevel=0.001))      # the lens under the box that hangs there already (blender/house.py)
            else: lamps.append(lathe([(0, -0.014), (0.0055, -0.008), (0.007, 0.0), (0.004, 0.012), (0, 0.022)], at, f"lamp@{g['id']}", segs=12))
        for i, s in enumerate(g['switches']):
            # Outside the plate sits on a block that bridges the battens.
            y = HOUSE['levels'][s['level']] + s['y']; o = fixtures.plate(f"switch-{g['id']}-{i}", s, y)
            plates.append(o)
    return [join('lanterns', lamps), *plates]


# Watts and radius of one bulb.
SHINE = {'lantern': (11, 0.045), 'post': (4, 0.036), 'string': (1.5, 0.028), 'downlight': (9, 0.022), 'candle': (2.5, 0.01), 'pendant': (24, 0.03), 'woven': (12, 0.045), 'eaves': (6, 0.04), 'paper': (13, 0.12), 'strip': (1.7, 0.03)}


def shine(circuits):
    """Adds the lamps out here to what fixtures.shine has lit: {id: (r, g, b)}."""
    for g in OUTDOOR:
        if g['id'] not in circuits: continue
        for f in g['fixtures']:
            watts, r = SHINE[f['type']]
            if f['type'] == 'paper': watts, r = watts * (f['size'] / .16) ** 1.2, f['size'] * .9
            for k, p in enumerate(bulbs(f)):
                down = f['type'] == 'downlight'
                d = bpy.data.lights.new(f"Lamp-{g['id']}-{k}", 'AREA' if down else 'SPOT' if f['type'] == 'pendant' else 'POINT'); d.energy = watts; d.color = circuits[g['id']]
                if down: d.shape = 'DISK'; d.size = r * 2
                else: d.shadow_soft_size = r
                # As far up as its shade lets it, also where the shade itself is not there to stop it (`lamps`).
                if d.type == 'SPOT': d.spot_size = math.radians(146); d.spot_blend = 0.12
                o = bpy.data.objects.new(d.name, d); bpy.context.scene.collection.objects.link(o)
                # Free of the lens and the box it sits in.
                o.location = V(p.x, p.y - (0.008 if down else 0), p.z)


if __name__ == '__main__':
    reset()
    obs = build()
    bpy.ops.object.select_all(action='DESELECT')
    for o in obs: o.select_set(True)
    bpy.context.view_layer.objects.active = obs[0]
    file = path('public/assets/house/lanterns.glb')
    bpy.ops.export_scene.gltf(filepath=file, use_selection=True, export_format='GLB', export_materials='EXPORT', export_image_format='NONE', export_normals=True, export_tangents=False, export_animations=False, export_yup=True)
    size = slim(file)
    stamps = path('public/assets/house/manifest.json'); made = json.load(open(stamps)); made['lanterns'] = int(time.time()); json.dump(made, open(stamps, 'w'))
    print('lanterns', size, 'bytes', sum(len(p.vertices) - 2 for o in obs for p in o.data.polygons), 'triangles')
