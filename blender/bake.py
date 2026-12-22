"""Models + baked light for the web page.
blender -b -P blender/bake.py -- [samples] [group,...]   -> public/assets/house/<group>.glb, <group>.exr, manifest.json

Baked light = sky (direct and bounced) + sun (bounced only). The web page adds the sun itself.
Stored as Cycles' colourless diffuse light, i.e. irradiance / pi."""
import sys, time; sys.path.insert(0, __file__.replace('\\', '/').rsplit('/', 1)[0])
from lib import *
import subprocess
import scene

args = sys.argv[sys.argv.index('--') + 1:] if '--' in sys.argv else []
SAMPLES = int(args[0]) if args else 192
SIZE = {'shell': 2048, 'room': 2048, 'outside': 2048}
only = args[1].split(',') if len(args) > 1 else [*SIZE, 'ground']
OUT = path('public/assets/house')
os.makedirs(OUT, exist_ok=True)
clock = time.time()
def say(*a): print(f'[{time.time() - clock:5.1f}s]', *a, flush=True)


def select(obs):
    bpy.ops.object.select_all(action='DESELECT')
    for o in obs: o.select_set(True)
    bpy.context.view_layer.objects.active = obs[0]


def unwrap(obs, size):
    for o in obs:
        uv = o.data.uv_layers.get('Lightmap') or o.data.uv_layers.new(name='Lightmap')
        o.data.uv_layers.active = uv
    select(obs)
    bpy.ops.object.mode_set(mode='EDIT')
    bpy.ops.mesh.select_all(action='SELECT')
    bpy.ops.uv.select_all(action='SELECT')
    bpy.ops.uv.smart_project(angle_limit=math.radians(60), island_margin=0, area_weight=0.6, correct_aspect=False, scale_to_bounds=False)
    bpy.ops.uv.average_islands_scale()
    bpy.ops.uv.pack_islands(rotate=True, rotate_method='CARDINAL', scale=True, margin_method='FRACTION', margin=(6 if len(obs) == 1 else 4) / size, shape_method='AABB')
    bpy.ops.object.mode_set(mode='OBJECT')


def spread(a, r):
    """Box sum over (2r+1) texels both ways."""
    for ax in (0, 1):
        c = np.cumsum(np.concatenate([np.zeros_like(np.take(a, [0], ax)), a], ax), ax, dtype=np.float64)
        n = a.shape[ax]; hi = np.minimum(np.arange(n) + r + 1, n); lo = np.maximum(np.arange(n) - r, 0)
        a = (np.take(c, hi, ax) - np.take(c, lo, ax)).astype(np.float32)
    return a


def tidy(rgb, pos, nor):
    """Smooths the light in space, then grows every patch outward so filtering at its rim never picks up black."""
    work, done = path('build', 'light.npz'), path('build', 'light.npy')
    np.savez(work, light=rgb, pos=pos, nor=nor)
    env = {k: v for k, v in os.environ.items() if not k.startswith('PYTHON')}
    print(subprocess.run(['python', path('scripts/smooth_light.py'), work, done], check=True, capture_output=True, text=True, env=env).stdout)
    rgb = np.load(done)
    m = (rgb.sum(2, keepdims=True) > 0).astype(np.float32)
    for _ in range(10):
        w = spread(m, 1); fill = spread(rgb * m, 1) / np.maximum(w, 1e-6)
        rgb = np.where(m > 0, rgb, fill); m = np.maximum(m, (w > 0).astype(np.float32))
    # Far from any patch: the average light, so the denoiser sees no hard black edges.
    return np.where(m > 0, rgb, (rgb * m).sum((0, 1)) / max(1, m.sum()))


def bake(group, obs):
    size = SIZE[group]
    s = bpy.context.scene
    # One joined copy: a single bake instead of one per object.
    copies = []
    for o in obs:
        c = o.copy(); c.data = o.data.copy(); s.collection.objects.link(c); copies.append(c)
    select(copies)
    if len(copies) > 1: bpy.ops.object.join()
    whole = bpy.context.view_layer.objects.active
    whole.data.uv_layers.active = whole.data.uv_layers['Lightmap']
    for o in obs: o.hide_render = True
    img = bpy.data.images.new(f'bake-{group}', size, size, float_buffer=True, alpha=False)
    img.colorspace_settings.name = 'Non-Color'
    for m in {m for m in whole.data.materials}:
        n = m.node_tree.nodes.get('BakeTarget') or m.node_tree.nodes.new('ShaderNodeTexImage')
        n.name = 'BakeTarget'; n.image = img; m.node_tree.nodes.active = n
    s.cycles.samples = SAMPLES
    s.cycles.diffuse_bounces = 7; s.cycles.max_bounces = 9; s.cycles.transparent_max_bounces = 24
    s.cycles.sample_clamp_indirect = 6; s.cycles.caustics_reflective = s.cycles.caustics_refractive = False
    total = np.zeros(size * size * 4, np.float32)
    for sky, sun, passes in ((True, False, {'DIRECT', 'INDIRECT'}), (False, True, {'INDIRECT'})):
        scene.light(sky, sun)
        select([whole])
        bpy.ops.object.bake(type='DIFFUSE', pass_filter=passes, margin=0, use_clear=True)
        a = np.empty_like(total); img.pixels.foreach_get(a); total += a
    scene.light()
    def look(kind, **more):
        s.cycles.samples = 1
        select([whole]); bpy.ops.object.bake(type=kind, margin=0, use_clear=True, **more)
        a = np.empty(size * size * 4, np.float32); img.pixels.foreach_get(a); return a.reshape(size, size, 4)[..., :3].copy()
    total = total.reshape(size, size, 4)
    total[..., :3] = tidy(total[..., :3], look('POSITION'), look('NORMAL', normal_space='OBJECT'))
    img.pixels.foreach_set(total.ravel()); img.update()
    bpy.data.objects.remove(whole, do_unlink=True)
    for o in obs: o.hide_render = False
    denoise(img, path(OUT, f'{group}.exr'))
    lum = total.reshape(-1, 4)[:, 1]
    say(group, 'baked', size, 'median light', round(float(np.median(lum[lum > 1e-4])), 4), 'filled', round(float((lum > 1e-4).mean()), 2))


def denoise(img, file):
    """Runs the picture through Blender's denoiser in the compositor and writes a half-float EXR."""
    keep = bpy.context.window.scene if bpy.context.window else bpy.context.scene
    s = bpy.data.scenes.new('Denoise')
    s.render.engine = 'CYCLES'; s.cycles.samples = 1; s.cycles.device = 'GPU'
    s.render.resolution_x, s.render.resolution_y = img.size
    cam = bpy.data.objects.new('DCam', bpy.data.cameras.new('DCam')); s.collection.objects.link(cam); s.camera = cam
    t = bpy.data.node_groups.new('DenoiseTree', 'CompositorNodeTree')
    t.interface.new_socket('Image', in_out='OUTPUT', socket_type='NodeSocketColor')
    i, d, o = t.nodes.new('CompositorNodeImage'), t.nodes.new('CompositorNodeDenoise'), t.nodes.new('NodeGroupOutput')
    i.image = img
    t.links.new(i.outputs['Image'], d.inputs['Image']); t.links.new(d.outputs[0], o.inputs[0])
    s.compositing_node_group = t; s.render.use_compositing = True
    f = s.render.image_settings
    f.file_format = 'OPEN_EXR'; f.color_mode = 'RGB'; f.color_depth = '16'; f.exr_codec = 'DWAA'; f.quality = 90
    s.view_settings.view_transform = 'Raw'
    s.render.filepath = file
    bpy.ops.render.render(write_still=True, scene=s.name)
    bpy.data.scenes.remove(s); bpy.data.node_groups.remove(t)


def bake_ground(ground, water):
    """Sky light on the grass (soft, so coarse), and where the sun reaches it, over the 100 m square round the lake (v runs south)."""
    s = bpy.context.scene
    g = LAYOUT['ground']; x0, z0 = (c - g['size'] / 2 for c in g['center'])
    uv = ground.data.uv_layers.new(name='Lightmap')
    co = np.empty(len(ground.data.vertices) * 3, np.float32); ground.data.vertices.foreach_get('co', co); co = co.reshape(-1, 3)
    li = np.empty(len(ground.data.loops), np.int32); ground.data.loops.foreach_get('vertex_index', li)
    uv.data.foreach_set('uv', np.stack([(co[li, 0] - x0) / g['size'], (-co[li, 1] - z0) / g['size']], 1).ravel())
    ground.data.uv_layers.active = uv
    n = ground.data.materials[0].node_tree.nodes; t = n.new('ShaderNodeTexImage'); n.active = t
    water.hide_render = True

    def pass_(size, sky, sun, passes, samples):
        img = bpy.data.images.new(f'bake-ground-{size}', size, size, float_buffer=True); img.colorspace_settings.name = 'Non-Color'
        t.image = img
        scene.light(sky, sun); s.cycles.samples = samples
        select([ground]); bpy.ops.object.bake(type='DIFFUSE', pass_filter=passes, margin=2, use_clear=True)
        a = np.empty(size * size * 4, np.float32); img.pixels.foreach_get(a)
        return img, a

    _, sky = pass_(1024, True, False, {'DIRECT', 'INDIRECT'}, 48)
    say('ground sky')
    img, bounce = pass_(1024, False, True, {'INDIRECT'}, 32)
    img.pixels.foreach_set(sky + bounce); img.update()
    denoise(img, path(OUT, 'ground.exr'))
    _, sun = pass_(2048, False, True, {'DIRECT'}, 16)
    water.hide_render = False
    scene.light()
    # Direct light over what an unshaded slope would get = how much sun arrives.
    lit = sun.reshape(-1, 4)[:, 1]; full = np.percentile(lit, 98)
    mask = np.ones(len(sun), np.float32); mask.reshape(-1, 4)[:, :3] = np.clip(lit / full, 0, 1)[:, None]
    m = bpy.data.images.new('sunmask', 2048, 2048); m.colorspace_settings.name = 'Non-Color'; m.pixels.foreach_set(mask); m.update()
    m.filepath_raw = path(OUT, 'ground_sun.png'); m.file_format = 'PNG'; m.save()
    say('ground baked, sunlit share', round(float(np.clip(lit / full, 0, 1).mean()), 2))


def export(name, obs):
    select(obs)
    for o in obs:
        o.data.uv_layers.active = o.data.uv_layers[0]
        if 'Color' in o.data.color_attributes: o.data.color_attributes.active_color = o.data.color_attributes['Color']
    bpy.ops.export_scene.gltf(filepath=path(OUT, f'{name}.glb'), use_selection=True, export_format='GLB', export_materials='EXPORT', export_image_format='NONE',
                              export_normals=True, export_tangents=False, export_vertex_color='ACTIVE', export_all_vertex_colors=False, export_active_vertex_color_when_no_material=False, export_apply=False, export_animations=False, export_yup=True, export_extras=True)
    tris = sum(len(p.vertices) - 2 for o in obs for p in o.data.polygons)
    say(name, 'exported', len(obs), 'objects', f'{tris / 1000:.0f}k tris', round(os.path.getsize(path(OUT, f'{name}.glb')) / 1e6, 1), 'MB')


bpy.context.preferences.view.show_splash = False
reset()
made = scene.assemble(['house', 'room', 'ground', 'plants'])
groups = {'shell': made['shell-f1'], 'room': made['fixed-f1'] + made['room'], 'outside': made['outside']}
say('built')
file = path(OUT, 'manifest.json')
stamp = json.load(open(file)) if os.path.exists(file) else {}
bpy.ops.object.select_all(action='DESELECT')
light_ground = 'ground' in only
only = [g for g in only if g != 'ground']
for g in only:
    unwrap(groups[g], SIZE[g]); say(g, 'unwrapped')
# Bump maps are finer than the light texels: bake on the plain surface.
for m in bpy.data.materials:
    if m.node_tree and (b := m.node_tree.nodes.get('Principled BSDF')):
        for l in list(b.inputs['Normal'].links): m.node_tree.links.remove(l)
for g in only:
    stamp[g] = int(time.time())
    for o in groups[g]: o['build'] = stamp[g]
    bake(g, groups[g]); export(g, groups[g])
    json.dump(stamp, open(file, 'w'))
if 'room' in only:
    import doors
    export('glass', made['glass']); export('doors', doors.build())
    stamp['glass'] = stamp['doors'] = stamp['room']
if light_ground: bake_ground(*made['ground']); stamp['ground'] = int(time.time())
json.dump(stamp, open(file, 'w'))
say('done')
