"""Puts the pieces together and lights them exactly like the web page: sky photo + one sun."""
import re
from lib import *

SCENES = json.load(open(path('layout/scenes.json')))
NOW = {'scene': 'summer-clear'}       # the season and weather being lit
weather = lambda: SCENES[NOW['scene']]
to_sun = lambda: (lambda a, e: V(math.sin(a) * math.cos(e), math.sin(e), -math.cos(a) * math.cos(e)))(math.radians(weather()['sun']['azimuthDeg']), math.radians(weather()['sun']['elevationDeg']))


# Daylight through the paper of the temple's hall: a soft light behind it, as (centre, width, height), facing north. blender/bake.py names it.
PAPER = []
def through_paper(on, picture):
    """Too little of the sky finds its way through lattice and paper for the path tracer to see it evenly: it is laid on just inside instead."""
    for i, (at, wide, high) in enumerate(PAPER):
        o = bpy.data.objects.get(f'Paper-{i}')
        if not o:
            px = np.empty(picture.size[0] * picture.size[1] * 4, np.float32); picture.pixels.foreach_get(px); px = np.minimum(px.reshape(picture.size[1], picture.size[0], 4)[picture.size[1] // 2:, :, :3], 6); up = np.sin(np.linspace(0, math.pi / 2, len(px)))[::1, None, None]; tone = (px * np.cos(np.arcsin(up))).sum((0, 1)) / (np.cos(np.arcsin(up)).sum() * px.shape[1])
            d = bpy.data.lights.new(f'Paper-{i}', 'AREA'); d.shape = 'RECTANGLE'; d.size = wide; d.size_y = high; top = max(float(tone.max()), 1e-6); d.color = tuple(float(c) / top for c in tone); d['full'] = 0.30 * top * math.pi * wide * high; o = bpy.data.objects.new(f'Paper-{i}', d); bpy.context.scene.collection.objects.link(o); o.location = V(*at); o.rotation_mode = 'QUATERNION'; o.rotation_quaternion = Vector((0, 1, -.12)).to_track_quat('-Z', 'Z'); print('paper lets in', round(d['full'], 1), [round(float(c), 3) for c in tone])
        o.data.energy = o.data['full'] if on else 0.0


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
    if PAPER: through_paper(sky, w.node_tree.nodes['Environment Texture'].image)
    # The light strips count once: with the sky.
    for m in bpy.data.materials:
        if MATS.get(m.name, {}).get('glow'): m.node_tree.nodes['Principled BSDF'].inputs['Emission Strength'].default_value = GLOW if sky else 0.0


def firelight(color=(1.0, 0.40, 0.115)):
    """The hearth alone: three small glowing balls where the flames stand. Nothing else shines."""
    light(False, False)
    for i, (y, z, radius, power) in enumerate(((0.88, 0.30, 0.09, 26), (0.82, 0.17, 0.07, 15), (0.82, 0.44, 0.07, 13))):
        d = bpy.data.lights.new(f'Lamp-flame{i}', 'POINT'); d.shadow_soft_size = radius; d.energy = power; d.color = color
        o = bpy.data.objects.new(f'Lamp-flame{i}', d); bpy.context.scene.collection.objects.link(o); o.location = V(-5.33, y, z)


def terrain(g=None):
    """Bare ground and water: what bounces light into the rooms. With the hill's square: the slope behind the gate and its two pools."""
    hill = g is not None; g = g or LAYOUT['ground']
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
    if hill:
        h_ = json.load(open(path('layout/hill.json'), encoding='utf8')); pools = []
        for k in ('pond', 'spring'): bpy.ops.mesh.primitive_circle_add(vertices=48, radius=1, fill_type='NGON', location=V(h_[k]['at'][0], h_[k]['y'], h_[k]['at'][1])); o = bpy.context.object; o.scale = (*[v * 1.06 for v in h_[k]['r']], 1); o.data.materials.append(material('water')); pools.append(o)
        return [ground, *pools]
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
        out.append(box((w, h, 0.046) if abs(d['along'][0]) > 0.5 else (0.046, h, w), (x, y + h / 2, z), 'oak', bevel=0))
        out[-1].name = f"shut-{d['id']}"
    return out


def assemble(what):
    out = {}
    MATS.setdefault('ground', {'color': [0.80, 0.815, 0.84], 'rough': 0.9} if weather()['snow'] else {'tex': 'grass', 'color': {'autumn': [1.0, 0.72, 0.42], 'spring': [0.88, 1.0, 0.70]}.get(weather()['plants'], [1, 1, 1])})
    MATS.setdefault('water', {'color': [0.02, 0.035, 0.03], 'rough': 0.05})
    if 'house' in what:
        import house, porch; out.update(house.build()); shut_doors()
        for k, obs in porch.build().items(): out[k] = out.get(k, []) + obs
    if 'room' in what:
        import furniture; out.update(furniture.build())
    if 'suite' in what:
        import upstairs; out.update(upstairs.build())
    if 'terrace' in what:
        import terrace; out.update(terrace.build())
    if 'glasshouse' in what:
        import glasshouse
        for k, obs in glasshouse.build(weather()['plants']).items(): out[k] = out.get(k, []) + obs
    if 'court' in what: import court; out['court'] = court.build()
    if 'ground' in what: out['ground'] = terrain()
    if 'hill' in what:          # behind the gate, lit by itself: too far from the house to matter to it
        import grove, hill, plants, temple; out['hill'] = terrain(LAYOUT['hill']); out['tea'], out['temple'] = hill.build(), temple.build(); out['plants'] = grove.build(); plants.SEASON['now'] = weather()['plants']; out['plants'] += plants.build(field='hill'); import maples; out['plants'] += maples.build(weather()['plants'])
    if 'creeper' in what:
        import border, creeper, maples, wisteria; out['creeper'] = maples.build(weather()['plants']) + creeper.build(weather()['plants']) + wisteria.build(weather()['plants']) + border.build(weather()['plants'])
    if 'plants' in what:
        import plants; plants.SEASON['now'] = weather()['plants']; out['plants'] = plants.build()
    if 'snow' in what:
        import snow
        out['snow'] = [snow.build([o for k in ('outside', 'upper', 'shell-f1', 'terrace', 'glasshouse', 'green', 'glass', 'creeper') for o in out.get(k, []) if (k != 'green' or not weather()['snow']) and (k != 'creeper' or o.name in ('wisteria-wood', 'maple-wood'))])]
        # Lavender and vines die back: their boxes are filled with snow.
        for o in out.get('green', []): o.hide_render = True
    for k, obs in out.items():
        if k not in ('ground', 'hill', 'plants', 'creeper'): obs += split_cards(obs)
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
