"""Puts the pieces together and lights them exactly like the web page: sky photo + one sun."""
import re
from lib import *

SCENES = json.load(open(path('layout/scenes.json')))
NOW = {'scene': 'summer-clear'}       # the season and weather being lit
weather = lambda: SCENES[NOW['scene']]
to_sun = lambda: (lambda a, e: V(math.sin(a) * math.cos(e), math.sin(e), -math.cos(a) * math.cos(e)))(math.radians(weather()['sun']['azimuthDeg']), math.radians(weather()['sun']['elevationDeg']))


def light(sky=True, sun=True):
    s = bpy.context.scene
    w = bpy.data.worlds.get('Sky')
    if not w:
        w = bpy.data.worlds.new('Sky'); w.use_nodes = True
        n, l = w.node_tree.nodes, w.node_tree.links
        t = n.new('ShaderNodeTexEnvironment'); t.image = image(sky_photo(weather()['sky']))
        l.new(t.outputs[0], n['Background'].inputs[0])
        w.cycles.sampling_method = 'MANUAL'; w.cycles.sample_map_resolution = 2048
        d = bpy.data.lights.new('Sun', 'SUN'); d.color = weather()['sun']['color']; d.angle = math.radians(0.6)
        o = bpy.data.objects.new('Sun', d); s.collection.objects.link(o)
        o.rotation_mode = 'QUATERNION'; o.rotation_quaternion = to_sun().to_track_quat('Z', 'Y')
    s.world = w
    w.node_tree.nodes['Background'].inputs[1].default_value = 1.0 if sky else 0.0
    bpy.data.lights['Sun'].energy = weather()['sun']['intensity'] if sun else 0.0
    # The light strips count once: with the sky.
    for m in bpy.data.materials:
        if MATS.get(m.name, {}).get('glow'): m.node_tree.nodes['Principled BSDF'].inputs['Emission Strength'].default_value = GLOW if sky else 0.0


def firelight(color=(1.0, 0.40, 0.115)):
    """The hearth alone: three small glowing balls where the flames stand. Nothing else shines."""
    light(False, False)
    for i, (y, z, radius, power) in enumerate(((0.88, 0.30, 0.09, 26), (0.82, 0.17, 0.07, 15), (0.82, 0.44, 0.07, 13))):
        d = bpy.data.lights.new(f'Lamp-flame{i}', 'POINT'); d.shadow_soft_size = radius; d.energy = power; d.color = color
        o = bpy.data.objects.new(f'Lamp-flame{i}', d); bpy.context.scene.collection.objects.link(o); o.location = V(-5.33, y, z)


def terrain():
    """Bare ground and water: what bounces light into the rooms."""
    g = LAYOUT['ground']
    n, size, (cx, cz) = g['samples'], g['size'], g['center']
    h = np.array(g['heights']).reshape(n, n)
    bm = bmesh.new(); layer = bm.loops.layers.uv.new('UVMap')
    at = lambda i: -size / 2 + i * size / (n - 1)
    v = [[bm.verts.new((cx + at(i), h[j, i], cz + at(j))) for i in range(n)] for j in range(n)]
    for j in range(n - 1):
        for i in range(n - 1):
            f = bm.faces.new((v[j][i], v[j + 1][i], v[j + 1][i + 1], v[j][i + 1]))
            for lp in f.loops: lp[layer].uv = (lp.vert.co.x, lp.vert.co.z)
    ground = finish(bm, 'ground', 'ground', uv=True)
    bm = bmesh.new(); bm.loops.layers.uv.new('UVMap')
    f = bm.faces.new([bm.verts.new((x, LAYOUT['waterY'], z)) for x, z in LAYOUT['shoreline']]); f.normal_update()
    if f.normal.y < 0: f.normal_flip()
    water = finish(bm, 'water', 'water', uv=True)
    return [ground, water]


def shut_doors(ids=('entry', 'terrace')):
    """The outside doors stand closed while light is baked, or daylight lands on their jambs and looks like a leak."""
    out = []
    for d in HOUSE['doors']:
        if d['id'] not in ids: continue
        (x, y, z), w, h = d['center'], d['width'], d['height']
        if d.get('glazed'):
            import doors; out.append(join('leaf', doors.glazed(w - 0.01, h - 0.01, 'glasshouse-frame'), (x, y, z), math.pi / 2 if abs(d['along'][2] if len(d['along']) > 2 else d['along'][1]) > 0.5 else 0))
        else: out.append(box((w, h, 0.046) if abs(d['along'][0]) > 0.5 else (0.046, h, w), (x, y + h / 2, z), 'oak', bevel=0))
        out[-1].name = f"shut-{d['id']}"
    return out


def assemble(what):
    out = {}
    MATS.setdefault('ground', {'color': [0.80, 0.815, 0.84], 'rough': 0.9} if weather()['snow'] else {'tex': 'grass', 'color': {'autumn': [1.0, 0.72, 0.42], 'spring': [0.88, 1.0, 0.70]}.get(weather()['plants'], [1, 1, 1])})
    MATS.setdefault('water', {'color': [0.02, 0.035, 0.03], 'rough': 0.05})
    if 'house' in what:
        import house; out.update(house.build()); shut_doors()
    if 'room' in what:
        import furniture; out.update(furniture.build())
    if 'suite' in what:
        import upstairs; out.update(upstairs.build())
    if 'terrace' in what:
        import terrace; out.update(terrace.build())
    if 'glasshouse' in what:
        import glasshouse
        for k, obs in glasshouse.build().items(): out[k] = out.get(k, []) + obs
        shut_doors(('glasshouse-west',))
    if 'ground' in what: out['ground'] = terrain()
    if 'creeper' in what:
        import creeper; out['creeper'] = creeper.build(weather()['plants'])
    if 'plants' in what:
        import plants; plants.SEASON['now'] = weather()['plants']; out['plants'] = plants.build()
    if 'snow' in what:
        import snow
        out['snow'] = [snow.build([o for k in ('outside', 'upper', 'shell-f1', 'terrace', 'glasshouse', 'green', 'glass') for o in out.get(k, []) if k != 'green' or not weather()['snow']])]
        # Lavender and vines die back: their boxes are filled with snow.
        for o in out.get('green', []): o.hide_render = True
    for k, obs in out.items():
        if k not in ('ground', 'plants', 'creeper'): obs += split_cards(obs)
    light()
    return out


def views():
    src = open(path('src/views.ts'), encoding='utf8').read()
    r = {}
    for m in re.finditer(r"id: '([\w-]+)'.*?feet: \[([^\]]+)\], yaw: (-?[\d.]+)(?:, pitch: (-?[\d.]+))?", src):
        r[m[1]] = ([float(v) for v in m[2].split(',')], float(m[3]), float(m[4] or 0))
    return r


def camera(view, eye=1.5, fov=65):
    feet, yaw, pitch = views()[view]
    c = bpy.data.objects.get('Cam')
    if not c:
        c = bpy.data.objects.new('Cam', bpy.data.cameras.new('Cam')); bpy.context.scene.collection.objects.link(c)
    c.location = V(feet[0], feet[1] + eye, feet[2])
    c.rotation_euler = (math.radians(90 + pitch), 0, math.radians(yaw))
    c.data.sensor_fit = 'VERTICAL'; c.data.angle = math.radians(fov); c.data.clip_start = 0.05; c.data.clip_end = 1500
    bpy.context.scene.camera = c


def render(names, samples=64, width=1280, exposure=None, folder='build/renders'):
    s = bpy.context.scene
    s.cycles.samples = samples
    s.cycles.use_denoising = True; s.cycles.denoiser = 'OPENIMAGEDENOISE'; s.cycles.denoising_use_gpu = True
    s.cycles.max_bounces = 8; s.cycles.diffuse_bounces = 6; s.cycles.transparent_max_bounces = 24
    s.cycles.sample_clamp_indirect = 8
    s.render.resolution_x, s.render.resolution_y = width, round(width * 9 / 16)
    s.view_settings.view_transform = 'AgX'; s.view_settings.look = 'AgX - Medium High Contrast'
    s.render.image_settings.file_format = 'JPEG'; s.render.image_settings.quality = 92
    for n in names:
        camera(n)
        inside = n in ('living', 'kitchen', 'sofa', 'stairs', 'fireside', 'dining', 'bedroom', 'study', 'bath', 'bed', 'landing', 'vanity', 'desk', 'books', 'tub', 'worktop')
        s.view_settings.exposure = exposure if exposure is not None else (1.9 if inside else 0.0)
        s.render.filepath = path(folder, f'{n}.jpg')
        bpy.ops.render.render(write_still=True)
