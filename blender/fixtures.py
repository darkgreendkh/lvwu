"""The lamps of layout/house.json `lights`: their bodies, their wall switches, and the light they give when baked.
Glowing parts wear `lamp@<circuit>`; src/world/Circuit.ts lights those up."""
from lib import *

LIGHTS = RAW['lights']


def turned(face):
    """Degrees about the upright that point an item's front (-z) along `face`."""
    return math.degrees(math.atan2(-face[0], -face[1])) if face else 0.0


def rod(x, z, y0, y1):
    return [tube([(x, y0, z), (x, y1, z)], 0.004, 'black-metal', segs=8), lathe([(0.055, 0), (0.055, -0.012), (0.03, -0.022), (0, -0.022)], (x, y1, z), 'black-metal', segs=28)]


def drum(glow, up):
    """Linen drum, open above and below, with a frosted disc inside its lower rim."""
    r, h = 0.25, 0.26
    p = [lathe([(r, -h / 2), (r, h / 2), (r - 0.004, h / 2), (r - 0.004, -h / 2)], (0, 0, 0), f'lamp-shade@{glow}', segs=56), lathe([(r - 0.006, -h / 2 + 0.018), (0, -h / 2 + 0.014)], (0, 0, 0), f'lamp@{glow}', segs=40)]
    for y in (-h / 2, h / 2): p.append(tube([(math.cos(a) * (r - 0.002), y, math.sin(a) * (r - 0.002)) for a in np.linspace(0, 2 * math.pi, 49)], 0.003, 'brass', segs=6, caps=False))
    for a in (0, 120, 240): p.append(tube([(0, h / 2 + 0.03, 0), (math.cos(math.radians(a)) * (r - 0.004), h / 2 - 0.002, math.sin(math.radians(a)) * (r - 0.004))], 0.0022, 'brass', segs=6))
    return p + rod(0, 0, h / 2 + 0.02, up)


def dome(glow, up):
    """Spun metal dome over the island, pale inside; `y` is its rim."""
    out = [(0.138, 0), (0.138, 0.004), *[(0.024 + 0.111 * math.cos(a), 0.006 + 0.124 * math.sin(a) ** 0.9) for a in np.linspace(0, math.pi / 2, 14)], (0.024, 0.136)]
    return [lathe(out, (0, 0, 0), 'enamel', segs=48), lathe([(0.024, 0.134), (0.026, 0.138), (0.024, 0.142), (0.017, 0.146), (0.015, 0.166), (0.006, 0.174), (0, 0.174)], (0, 0, 0), 'brass', segs=28), tube([(math.cos(a) * 0.1375, 0.001, math.sin(a) * 0.1375) for a in np.linspace(0, 2 * math.pi, 49)], 0.0022, 'brass', segs=6, caps=False), lathe([(0.03, 0.122), (0.073, 0.107), (0.112, 0.072), (0.13, 0.03), (0.133, 0.0)], (0, 0, 0), 'linen-white', segs=48),
            lathe([(0.0, 0.028), (0.028, 0.036), (0.038, 0.062), (0.026, 0.095), (0, 0.10)], (0, 0, 0), f'lamp@{glow}', segs=24)] + rod(0, 0, 0.155, up)


def opal(glow, up):
    """Milk-glass globe on a brass collar, right under the ceiling."""
    r = 0.115
    ball = [(r * math.sin(a), -0.05 - r + r * math.cos(a)) for a in np.linspace(0.42, math.pi, 18)]
    return [lathe([(0.07, 0), (0.07, -0.014), (0.05, -0.024), (0.05, -0.06), (0.045, -0.062)], (0, 0, 0), 'brass', segs=32), lathe(ball, (0, 0, 0), f'lamp@{glow}', segs=36)]


def disc(glow, up):
    return [lathe([(0.115, 0), (0.12, -0.004), (0.12, -0.05), (0.11, -0.05)], (0, 0, 0), 'black-metal', segs=36), lathe([(0.112, -0.046), (0.066, -0.054), (0, -0.056)], (0, 0, 0), f'lamp@{glow}', segs=36)]


def sconce(glow, up):
    """Brass plate and arm, a small opal cylinder standing off the wall."""
    return [lathe([(0.05, 0), (0.05, 0.008), (0.044, 0.012), (0, 0.012)], (0, 0, 0), 'brass', segs=32, rot=(-90, 0, 0)), tube([(0, 0, -0.01), (0, -0.01, -0.06), (0, -0.075, -0.09)], 0.006, 'brass', segs=10, smooth_path=5),
            lathe([(0, -0.082), (0.03, -0.08), (0.034, -0.066), (0.03, -0.062)], (0, 0, -0.09), 'brass', segs=28), lathe([(0.0, -0.066), (0.038, -0.064), (0.042, 0.0), (0.042, 0.09), (0.034, 0.10), (0, 0.10)], (0, 0, -0.09), f'lamp@{glow}', segs=32)]


ARM = 0.52      # how far the picture lights over the bookcase reach


def arm(glow, up):
    p = [lathe([(0.03, 0), (0.03, 0.01), (0, 0.012)], (0, 0, 0), 'brass', segs=24, rot=(-90, 0, 0)), tube([(0, 0, -0.01), (0, 0.05, -0.2), (0, 0.03, -ARM), (0, -0.01, -ARM - 0.02)], 0.006, 'brass', segs=10, smooth_path=6)]
    return p + [lathe([(0.0, 0.0), (0.012, -0.002), (0.04, -0.05), (0.042, -0.085), (0.038, -0.085)], (0, 0, -ARM - 0.02), 'brass', segs=32), lathe([(0.037, -0.076), (0, -0.074)], (0, 0, -ARM - 0.02), f'lamp@{glow}', segs=24)]


MAKE = {'drum': drum, 'dome': dome, 'opal': opal, 'disc': disc, 'sconce': sconce, 'arm': arm, 'bulb': lambda g, up: []}      # the bulbs belong to the washstand


def plate(name, s, y):
    p = [box((0.084, 0.084, 0.009), (0, 0, -0.0045), 'ceramic', bevel=0.003, seg=3), box((0.03, 0.05, 0.008), (0, 0, -0.0105), 'ceramic', bevel=0.002, rot=(5, 0, 0)), box((0.036, 0.056, 0.002), (0, 0, -0.0095), 'brass', bevel=0.0005)]
    return join(name, p, (s['at'][0], y, s['at'][1]), math.radians(turned(s['face'])))


def build(room_at):
    """Lamps by room as loose parts, switches by room as finished objects."""
    lamps, switches = ({r: [] for r in ('hall', 'bed', 'bath', 'study', 'landing')} for _ in range(2))
    def room(s, y):
        fx, fz = s.get('face', (0, 0))
        return 'hall' if y < 3.02 + 0.01 else 'landing' if y > 6.1 else room_at(s['at'][0] + fx * 0.2, s['at'][1] + fz * 0.2)
    for g in LIGHTS:
        for f in g['fixtures']:
            y = HOUSE['levels'][f['level']] + f['y']
            lamps[room(f, y)] += [move(o, (f['at'][0], y, f['at'][1]), turned(f.get('face'))) for o in MAKE[f['type']](g['id'], 2.72 - f['y'])]
        for i, s in enumerate(g['switches']):
            y = HOUSE['levels'][s['level']] + s['y']; r = room(s, y)
            o = plate(f"switch-{g['id']}-{i}", s, y); switches[r].append(o)
            if r != 'hall': o['room'] = r
    return lamps, switches


# Watts of Blender light per lamp: kind, radius, watts, offset (up, out of the wall).
SHINE = {'drum': ('POINT', 0.09, 60, 0.0, 0), 'dome': ('POINT', 0.03, 24, 0.045, 0), 'opal': ('POINT', 0.10, 34, -0.165, 0), 'disc': ('DISK', 0.10, 26, -0.062, 0),
         'sconce': ('POINT', 0.04, 9, 0.02, 0.09), 'bulb': ('POINT', 0.04, 9, 0.0, 0), 'arm': ('DISK', 0.035, 8, -0.09, ARM + 0.02)}


# The lamps that stand or hang as furniture, by item: watts, radius, height above the item's foot, and x and z beside it.
STANDING = {'floor-lamp': (40, 0.03, 1.46, ((0, 0),)), 'dining-pendant': (45 / 3, 0.02, 0.095, ((-0.28, 0), (0, 0), (0.28, 0))), 'bed-lamp': (18, 0.025, 0.325, ((0, 0),)), 'desk-lamp': (18, 0.02, 0.375, ((0, -0.02),))}


def shine(circuits):
    """Only these circuits give light: {id: (r, g, b)}."""
    for o in [o for o in bpy.data.objects if o.name.startswith('Lamp-')]: bpy.data.objects.remove(o, do_unlink=True)
    for f in HOUSE['furniture']:
        if f['id'] not in circuits or f['id'] not in STANDING: continue
        watts, r, up, spots = STANDING[f['id']]
        for k, (dx, dz) in enumerate(spots):
            d = bpy.data.lights.new(f"Lamp-{f['id']}-{k}", 'POINT'); d.energy = watts; d.color = circuits[f['id']]; d.shadow_soft_size = r
            o = bpy.data.objects.new(d.name, d); bpy.context.scene.collection.objects.link(o)
            c, s = math.cos(f['rotY']), math.sin(f['rotY']); x, y, z = f['base']
            o.location = V(x + dx * c + dz * s, y + up, z - dx * s + dz * c)
    if 'fridge' in circuits:
        # What comes out of the open fridge: a pale sheet of light before its mouth, turned away from the door that stands open.
        x, y, z = next(f['base'] for f in HOUSE['furniture'] if f['id'] == 'fridge')
        d = bpy.data.lights.new('Lamp-fridge', 'AREA'); d.shape = 'RECTANGLE'; d.size, d.size_y = 0.5, 1.1; d.energy = 9; d.color = circuits['fridge']; d.spread = math.radians(150)
        o = bpy.data.objects.new(d.name, d); bpy.context.scene.collection.objects.link(o); o.location = V(x - 0.40, y + 1.2, z); o.rotation_euler = V(-1, -0.06, 0.24).to_track_quat('-Z', 'Y').to_euler()
    for g in LIGHTS:
        if g['id'] not in circuits: continue
        for i, f in enumerate(g['fixtures']):
            kind, r, watts, up, out = SHINE[f['type']]; fx, fz = f.get('face', (0, 0))
            d = bpy.data.lights.new(f"Lamp-{g['id']}-{i}", 'AREA' if kind == 'DISK' else 'POINT'); d.energy = watts; d.color = circuits[g['id']]
            if kind == 'DISK': d.shape = 'DISK'; d.size = r * 2
            else: d.shadow_soft_size = r
            o = bpy.data.objects.new(d.name, d); bpy.context.scene.collection.objects.link(o)
            o.location = V(f['at'][0] + fx * out, HOUSE['levels'][f['level']] + f['y'] + up, f['at'][1] + fz * out)      # an area light looks down by itself


def prepare():
    """For baking lamp light: lamps let it through, and every surface is grey, so circuits can share a picture as red, green and blue."""
    for m in bpy.data.materials:
        if not m.node_tree or not (b := m.node_tree.nodes.get('Principled BSDF')): continue
        n, l = m.node_tree.nodes, m.node_tree.links
        if m.name.split('@')[0].split('.')[0] in ('shade', 'lamp-shade'):
            # Light that has to find its way out of a small bright shade by chance leaves blotches on every wall. So the shade only dims what passes through it
            # (each of its two skins a little), and is cloth to nothing but the picture of its own light.
            glass = n.new('ShaderNodeBsdfTransparent'); glass.inputs[0].default_value = (0.68, 0.68, 0.68, 1) if m.name.startswith('shade') else (1, 1, 1, 1)
            seen, either, mix = n.new('ShaderNodeLightPath'), n.new('ShaderNodeMath'), n.new('ShaderNodeMixShader'); either.operation = 'MAXIMUM'
            l.new(seen.outputs['Is Shadow Ray'], either.inputs[0]); l.new(seen.outputs['Is Diffuse Ray'], either.inputs[1]); l.new(either.outputs[0], mix.inputs[0])
            cloth = n.new('ShaderNodeBsdfDiffuse'); cloth.inputs[0].default_value = (0.8, 0.8, 0.8, 1)
            l.new(cloth.outputs[0], mix.inputs[1]); l.new(glass.outputs[0], mix.inputs[2]); l.new(mix.outputs[0], n['Material Output'].inputs['Surface']); continue
        if m.name.startswith('lamp'):
            l.new(n.new('ShaderNodeBsdfTransparent').outputs[0], n['Material Output'].inputs['Surface']); continue
        c = b.inputs['Base Color']; bw = n.new('ShaderNodeRGBToBW')
        if c.links: l.new(c.links[0].from_socket, bw.inputs[0])
        else: bw.inputs[0].default_value = c.default_value
        l.new(bw.outputs[0], c)
        for t in [t for t in n if t.type == 'BSDF_TRANSLUCENT']:
            v = sum(k * x for k, x in zip((0.21, 0.72, 0.07), t.inputs[0].default_value))
            for k in list(t.inputs[0].links): l.remove(k)
            t.inputs[0].default_value = (v, v, v, 1)


RGB = ((1, 0, 0), (0, 1, 0), (0, 0, 1))
# What one group of meshes is lit by. The hall has six circuits, the corridor's lamps shine down the stairwell into it, the open fridge throws its light on the floor, and the lamp in the glasshouse shines in through the double door: three pictures there.
# `channel` in layout/house.json and STANDING_CHANNEL in src/world/Circuit.ts say where to find each.
PASSES = {g: [('', {'living': RGB[0], 'kitchen': RGB[1], 'stairs': RGB[2]}), ('-a', {'entry': RGB[0], 'corridor': RGB[1], 'floor-lamp': RGB[2]}), ('-b', {'dining-pendant': RGB[0], 'fridge': RGB[1], 'glasshouse': RGB[2]})] for g in ('shell', 'room')}
PASSES |= {g: [('', {'corridor': RGB[0], 'bath': RGB[0], 'bedroom': RGB[0], 'study': RGB[0], 'vanity': RGB[1], 'bed-lamp': RGB[1], 'desk-lamp': RGB[1], 'stairs': RGB[2]})] for g in ('upper', 'suite')}
# What the lamps throw on everything out of doors, through the windows and from the lamps out there: six pictures, in the order of GLOW in src/render/glow.ts.
GLOW_PASSES = [('-a', {'living': RGB[0], 'dining-pendant': RGB[1], 'kitchen': RGB[2]}), ('-b', {'bedroom': RGB[0], 'study': RGB[1], 'stairs': RGB[2], 'corridor': RGB[2]}),
               ('-c', {'porch': RGB[0], 'garden': RGB[1], 'roof': RGB[2]}), ('-d', {'entry': RGB[0], 'bath': RGB[1], 'fire': RGB[2]}), ('-e', {'floor-lamp': RGB[0], 'bed-lamp': RGB[1], 'desk-lamp': RGB[2]}), ('-f', {'glasshouse': RGB[0], 'tea': RGB[1]})]
# The hill behind the gate has two circuits of its own, in the last picture; no other lamp reaches it. On the house's side only the lanterns next to the gate count.
HILL_PASSES = [('-f', {'tea': RGB[1], 'temple': RGB[2]})]
