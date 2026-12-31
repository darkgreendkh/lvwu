"""Models + baked light for the web page.
blender -b -P blender/bake.py -- <scene> [samples] [group,...] [light]   -> public/assets/scenes/<scene>/<group>.exr, manifest.json

The first scene (BASE) also makes the models, public/assets/house/<group>.glb, and lays out their light texture; the others
light the same layout, kept in build/uv. The settled snow comes from the first winter scene in the same way. `light`: only light the models there are, make none, so the other scenes stay valid. `fire` as the scene bakes the hearth's glow on the hall, `lamps` that of the lamps on every room; all scenes share both.
`fridge` bakes and exports what is inside the fridge (blender/fridge.py), by its own lamp: it stands apart from the house's models.
`mend` with the first scene: lays out anew only the smallest faces of the groups named, over the light there is, and exports them; all scenes stay valid.
`tea,temple,hill` as the groups, in any scene and in `glow`: the hill behind the gate (blender/hill.py, temple.py) and its ground. It is lit by itself, in a run of its own, without the house.
`glow` bakes what every lamp, indoors and out, throws on the outside of the house, the terrace, the glasshouse and the ground, `glow-snow` the same on the settled snow; the nights share these.
Baked light = sky (direct and bounced) + sun (bounced only). The web page adds the sun itself.
Stored as Cycles' colourless diffuse light, i.e. irradiance / pi; at night KEEP times that, for the file's sake."""
import sys, time; sys.path.insert(0, __file__.replace('\\', '/').rsplit('/', 1)[0])
from lib import *
import subprocess
from mathutils import kdtree
from grey import save_grey
import scene

if os.name == 'nt':
    # Windows slows programs without a window to a third once nobody is at the screen: not this one.
    import ctypes; k = ctypes.windll.kernel32; k.GetCurrentProcess.restype = ctypes.c_void_p; k.SetProcessInformation(ctypes.c_void_p(k.GetCurrentProcess()), 4, (ctypes.c_ulong * 3)(1, 1, 0), 12)
args = sys.argv[sys.argv.index('--') + 1:] if '--' in sys.argv else []
LIGHT = 'light' in args
MEND = 'mend' in args
args = [a for a in args if a not in ('light', 'mend')]
BASE = 'summer-clear'
WINTER = 'winter-snow'
SCENE = args[0] if args else BASE
FIRE, LAMPS, SPILT = SCENE == 'fire', SCENE == 'lamps', SCENE in ('glow', 'glow-snow')
SHARED = FIRE or LAMPS or SPILT or SCENE == 'fridge'
if not SHARED: scene.NOW['scene'] = SCENE; scene.weather()
if SCENE == 'glow-snow': scene.NOW['scene'] = WINTER
KEEP = 16 if not SHARED and scene.weather().get('night') else 1      # src/render/assets.ts divides by it
SAMPLES = int(args[1]) if len(args) > 1 else 192
# The hall's bare walls are few and large, and their light is smoothed over 10 cm anyway.
SIZE = {'shell': 1024, 'room': 2048, 'outside': 2048, 'upper': 2048, 'suite': 2048, 'terrace': 2048, 'glasshouse': 1024, 'court': 1024}
if (not SHARED or SPILT) and scene.weather()['snow']: SIZE['snow'] = 2048
HILLSIDE = len(args) > 2 and args[2].split(',')[0] in ('tea', 'temple', 'hill')
if HILLSIDE: scene.PAPER = [((-6, 20.05, -91.6), 9.2, 1.7)]      # inside the hall's doors
if HILLSIDE: SIZE = {'tea': 2048, 'temple': 2048}
# PASS=-c with `glow`: only that one of the lamps' pictures, when only a lamp of its circuits has moved.
only_part = lambda passes: [p for p in passes if os.environ.get('PASS', p[0]) == p[0]]
makes = lambda group: not LIGHT and not MEND and SCENE == (WINTER if group == 'snow' else BASE)      # this run makes the group's model
only = args[2].split(',') if len(args) > 2 else ['shell', 'room'] if FIRE else ['shell', 'room', 'upper', 'suite'] if LAMPS else ['snow'] if SCENE == 'glow-snow' else ['outside', 'terrace', 'glasshouse', 'court', 'ground'] if SPILT else [*SIZE, 'ground']
OUT = path('public/assets/house')
LIT = OUT if SHARED else path('public/assets/scenes', SCENE)
for d in (OUT, LIT, path('build/uv')): os.makedirs(d, exist_ok=True)
clock = time.time()
def say(*a): print(f'[{time.time() - clock:5.1f}s]', *a, flush=True)


def read_json(f): return json.load(open(f)) if os.path.exists(f) else {}


def select(obs):
    bpy.ops.object.select_all(action='DESELECT')
    for o in obs: o.select_set(True)
    bpy.context.view_layer.objects.active = obs[0]


def unwrap(obs, size):
    for o in obs:
        uv = o.data.uv_layers.get('Lightmap') or o.data.uv_layers.new(name='Lightmap')
        o.data.uv_layers.active = uv
        # What takes its light from a card needs no place of its own; hidden faces are left alone.
        o.data.polygons.foreach_set('hide', card_of(o.data) < 0)
    select(obs)
    bpy.ops.object.mode_set(mode='EDIT')
    bpy.ops.mesh.select_all(action='SELECT')
    bpy.ops.uv.select_all(action='SELECT')
    bpy.ops.uv.smart_project(angle_limit=math.radians(60), island_margin=0, area_weight=0.6, correct_aspect=False, scale_to_bounds=False)
    bpy.ops.object.mode_set(mode='OBJECT')
    # Cloth brings its own cut: whole pieces, where its folds would otherwise fall into a hundred scraps.
    for o in obs:
        cut = o.data.uv_layers.get('Flat')
        if not cut: continue
        n = len(o.data.loops); a, b = np.empty(n * 2, np.float32), np.empty(n * 2, np.float32)
        cut.data.foreach_get('uv', a); o.data.uv_layers['Lightmap'].data.foreach_get('uv', b)
        a, b = a.reshape(-1, 2), b.reshape(-1, 2); mine = a.min(1) > 1; b[mine] = a[mine]
        o.data.uv_layers['Lightmap'].data.foreach_set('uv', b.ravel()); o.data.uv_layers.remove(cut)
        o.data.uv_layers.active = o.data.uv_layers['Lightmap']
    bpy.ops.object.mode_set(mode='EDIT')
    bpy.ops.mesh.select_all(action='SELECT')
    bpy.ops.uv.select_all(action='SELECT')
    bpy.ops.uv.average_islands_scale()
    # Carved things may ask for more light than their size gives them.
    bpy.ops.object.mode_set(mode='OBJECT')
    for o in obs:
        if not (fine := o.data.attributes.get('Fine')): continue
        a = np.empty(len(o.data.polygons), np.float32); fine.data.foreach_get('value', a); k = np.repeat(np.where(a > 0, a, 1), [p.loop_total for p in o.data.polygons]); t = np.empty(len(o.data.loops) * 2, np.float32); uv = o.data.uv_layers['Lightmap'].data; uv.foreach_get('uv', t); uv.foreach_set('uv', (t.reshape(-1, 2) * k[:, None]).ravel()); o.data.attributes.remove(fine)
    bpy.ops.object.mode_set(mode='EDIT')
    bpy.ops.uv.pack_islands(rotate=True, rotate_method='CARDINAL', scale=True, margin_method='FRACTION', margin=(6 if len(obs) == 1 else 2.5) / size, shape_method='AABB')
    bpy.ops.object.mode_set(mode='OBJECT')
    for o in obs: o.data.polygons.foreach_set('hide', np.zeros(len(o.data.polygons), bool))
    borrow_light(obs)


def unwrap_court(obs, size):
    """What is all but flat, a few thousand stones and the boards of bench and table, each as one piece seen from above: the paving over the lower three fifths, the boards at the left of the rest, all else beside them."""
    # In shares of the picture: from the left, from below, how wide, how tall.
    places = {'court-paving': (0, 0, 1, .60), 'court-bench-top': (0, .60, .37, .40), 'court-table-top': (.37, .60, .27, .40)}; rest = [o for o in obs if o.name not in places]; unwrap(rest, size); uv = lambda o: o.data.uv_layers['Lightmap'].data
    for o in rest: t = np.empty(len(o.data.loops) * 2, np.float32); uv(o).foreach_get('uv', t); t = t.reshape(-1, 2) * (.355, .395) + (.645, .605); uv(o).foreach_set('uv', t.astype(np.float32).ravel())
    for o in obs:
        if o.name not in places: continue
        me = o.data; me.uv_layers.new(name='Lightmap'); co = np.empty(len(me.vertices) * 3, np.float32); me.vertices.foreach_get('co', co); co = co.reshape(-1, 3)[:, :2]; li = np.empty(len(me.loops), np.int32); me.loops.foreach_get('vertex_index', li)
        if o.name == 'court-table-top': co = min((co @ np.array(((math.cos(a), -math.sin(a)), (math.sin(a), math.cos(a))), np.float32) for a in np.radians(range(0, 180, 5))), key=lambda c: float(np.prod(np.ptp(c, 0))) if np.ptp(c, 0)[0] < np.ptp(c, 0)[1] else 1e9)
        x, y, w, h = places[o.name]; low, wide = co.min(0), np.ptp(co, 0); k = min((w - .01) / wide[0], (h - .01) / wide[1]); print(o.name, 'a texel is', round(1000 / size / k), 'mm')
        uv(o).foreach_set('uv', ((co[li] - low) * k + (x + .005, y + .005)).astype(np.float32).ravel()); me.uv_layers.active = me.uv_layers['Lightmap']


def unwrap_flat(ob, size):
    """Snow is all tops: every patch as seen from above."""
    me = ob.data; uv = me.uv_layers.new(name='Lightmap')
    co = np.empty(len(me.vertices) * 3, np.float32); me.vertices.foreach_get('co', co)
    li = np.empty(len(me.loops), np.int32); me.loops.foreach_get('vertex_index', li); t = co.reshape(-1, 3)[li][:, :2].ravel(); uv.data.foreach_set('uv', t / 40 + 0.5)
    me.uv_layers.active = uv
    select([ob])
    bpy.ops.object.mode_set(mode='EDIT')
    bpy.ops.mesh.select_all(action='SELECT'); bpy.ops.uv.select_all(action='SELECT')
    bpy.ops.uv.pack_islands(rotate=True, rotate_method='CARDINAL', scale=True, margin_method='FRACTION', margin=3 / size, shape_method='AABB')
    bpy.ops.object.mode_set(mode='OBJECT')


def keep_layout(group, obs):
    data = {}
    for o in obs:
        t = np.empty(len(o.data.loops) * 2, np.float32); o.data.uv_layers['Lightmap'].data.foreach_get('uv', t); data[o.name] = t
    np.savez(path('build/uv', f'{group}.npz'), build=stamp[group], **data)


def use_layout(group, obs):
    file = path('build/uv', f'{group}.npz')
    if not os.path.exists(file): raise SystemExit(f'{file} is missing: bake {WINTER if group == "snow" else BASE} first')
    data = np.load(file)
    if int(data['build']) != stamp.get(group): raise SystemExit(f'{group}: the kept layout belongs to other models; bake {BASE} again')
    for o in obs:
        t = data[o.name]
        if len(t) != len(o.data.loops) * 2: raise SystemExit(f'{o.name} has changed since {BASE} was baked; bake that again')
        # The cut that cloth brings is in the layout already; left here, it would be exported in the light's place.
        if cut := o.data.uv_layers.get('Flat'): o.data.uv_layers.remove(cut)
        uv = o.data.uv_layers.get('Lightmap') or o.data.uv_layers.new(name='Lightmap')
        uv.data.foreach_set('uv', t); o.data.uv_layers.active = uv


def spread(a, r):
    """Box sum over (2r+1) texels both ways."""
    for ax in (0, 1):
        c = np.cumsum(np.concatenate([np.zeros_like(np.take(a, [0], ax)), a], ax), ax, dtype=np.float64)
        n = a.shape[ax]; hi = np.minimum(np.arange(n) + r + 1, n); lo = np.maximum(np.arange(n) - r, 0)
        a = (np.take(c, hi, ax) - np.take(c, lo, ax)).astype(np.float32)
    return a


def tidy(rgb, pos, nor, wide=False):
    """Smooths the light in space, then grows every patch outward so filtering at its rim never picks up black."""
    work, done = path('build', 'light.npz'), path('build', 'light.npy')
    np.savez(work, light=rgb, pos=pos, nor=nor)
    env = {k: v for k, v in os.environ.items() if not k.startswith('PYTHON')}
    print(subprocess.run(['python', path('scripts/smooth_light.py'), work, done, *(['wide'] if wide else [])], check=True, capture_output=True, text=True, env=env).stdout)
    rgb = np.load(done)
    m = (rgb.sum(2, keepdims=True) > 0).astype(np.float32)
    for _ in range(10):
        w = spread(m, 1); fill = spread(rgb * m, 1) / np.maximum(w, 1e-6)
        rgb = np.where(m > 0, rgb, fill); m = np.maximum(m, (w > 0).astype(np.float32))
    # Far from any patch: the average light, so the denoiser sees no hard black edges.
    return np.where(m > 0, rgb, (rgb * m).sum((0, 1)) / max(1, m.sum()))


def rescue(obs, size, pos, nor_at, light, mask):
    """Faces smaller than a light texel land between texels and pick up a neighbour patch's light.
    Points each of them at a texel close by that faces the same way, and not at one buried between layers."""
    ys, xs = np.nonzero(mask)
    keep = slice(None, None, max(1, len(ys) // 700000))
    ys, xs = ys[keep], xs[keep]
    faces, bright = nor_at[ys, xs], light[ys, xs].sum(1)
    tree = kdtree.KDTree(len(ys))
    for i, p in enumerate(pos[ys, xs].tolist()): tree.insert(p, i)
    tree.balance()
    moved = 0
    for o in obs:
        me = o.data; uv = me.uv_layers['Lightmap'].data
        n, f = len(me.loops), len(me.polygons)
        t = np.empty(n * 2, np.float32); uv.foreach_get('uv', t); t = t.reshape(-1, 2)
        vi = np.empty(n, np.int32); me.loops.foreach_get('vertex_index', vi)
        co = np.empty(len(me.vertices) * 3, np.float32); me.vertices.foreach_get('co', co)
        w = np.array(o.matrix_world, np.float32); at = (co.reshape(-1, 3) @ w[:3, :3].T + w[:3, 3])[vi]
        x, y = (np.clip((t[:, i] * size).astype(int), 0, size - 1) for i in (0, 1))
        near = np.full(n, np.inf, np.float32)
        for dy in (-1, 0, 1):
            for dx in (-1, 0, 1):
                a, b = np.clip(y + dy, 0, size - 1), np.clip(x + dx, 0, size - 1)
                near = np.minimum(near, np.where(mask[a, b], np.abs(pos[a, b] - at).max(1), np.inf))
        count = np.empty(f, np.int32); me.polygons.foreach_get('loop_total', count)
        first = np.concatenate([[0], np.cumsum(count)[:-1]])
        lost = np.maximum.reduceat(near, first) > 0.04
        mid = np.add.reduceat(at, first) / count[:, None]
        nor = np.empty(f * 3, np.float32); me.polygons.foreach_get('normal', nor); nor = nor.reshape(-1, 3) @ w[:3, :3].T
        size_of = np.maximum.reduceat(np.linalg.norm(at - np.repeat(mid, count, 0), axis=1), first)
        # What borrows its light from a card lies away from it on purpose.
        for i in np.nonzero(lost & (size_of < 0.35) & (card_of(me) >= 0))[0]:
            near_by = np.array([k for _, k, _ in tree.find_n((mid[i] + nor[i] * 0.004).tolist(), 48)])
            facing = faces[near_by] @ nor[i]
            same = near_by[facing > 0.7]
            if len(same) < 4: same = near_by[np.argsort(-facing)[:8]]
            # Upper middle: buried spots are the dark ones, stray sparks the very bright ones.
            k = same[np.argsort(bright[same])[int(len(same) * 0.65)]]
            t[first[i]:first[i] + count[i]] = ((xs[k] + 0.5) / size, (ys[k] + 0.5) / size); moved += 1
        moved += lean(me, t, size, first, count, vi, np.maximum.reduceat(near, first) > 0.04, light)
        uv.foreach_set('uv', t.ravel())
    return moved


def lean(me, t, size, first, count, vi, lost, light):
    """Long faces narrower than a texel (the top of a skirting, the rounding of a board) show the gaps between patches as a dotted black line.
    They take the light at the rim of the wider face next to them. A wall whose corners fall between texels is `lost` as well, but wide: it keeps its own.
    Of its neighbours the one lends that is brightest where they meet: the others are backs, dark against a wall."""
    ends = [slice(a, a + n) for a, n in zip(first, count)]
    thin, broad = {}, np.zeros(len(ends))
    lent = card_of(me) < 0
    for i, e in enumerate(ends):
        q = t[e] * size; step = np.roll(q, -1, 0) - q; long = np.linalg.norm(step, axis=1).max(); x, y = q.T
        broad[i] = abs(np.dot(x, np.roll(y, -1)) - np.dot(y, np.roll(x, -1))) / 2 / max(long, 1e-6)      # its width in texels
        if long > 24 and broad[i] < (5 if lost[i] else 1.8) and not lent[i]: thin[i] = long
    if not thin: return 0
    span = lambda vs: max((me.vertices[int(a)].co - me.vertices[int(b)].co).length for a in vs for b in vs)
    touch = {}
    for i, e in enumerate(ends):
        for v in vi[e]: touch.setdefault(int(v), []).append(i)
    left, done, moved = dict(thin), set(), 0
    at = lambda v: np.array(me.vertices[int(v)].co)
    def rim(i, g, same):
        """Where the corners of `i` would lie on `g`, and how light it is along there."""
        there = {int(v): t[ends[g]][k] for k, v in enumerate(vi[ends[g]])}; mid = t[ends[g]].mean(0); out = np.empty((count[i], 2), np.float32)
        for k, v in enumerate(vi[ends[i]]):
            uv = there[int(v) if v in same else min((int(s) for s in same), key=lambda s: np.linalg.norm(at(s) - at(v)))]
            # Two texels in from the rim, unless that one leans on another itself.
            if g not in done: d = mid - uv; uv = uv + np.sign(d) * np.minimum(np.abs(d), 2 / size)
            out[k] = uv
        way = np.concatenate([p + (q - p) * np.linspace(0, 1, 9)[:, None] for p, q in zip(out, np.roll(out, -1, 0))])
        x, y = np.clip(way * size, 0, size - 1).astype(int).T
        return out, float(np.median(light[y, x].sum(1)))
    for _ in range(8):
        now = []
        for i in left:
            mine = vi[ends[i]]; best = None
            for g in {g for v in mine for g in touch[int(v)]} - {i}:
                if g in left or lent[g]: continue
                same = np.intersect1d(mine, vi[ends[g]])
                # Side by side, not end to end: what they share is as long as the thin one.
                if len(same) < 2 or span(same) < 0.5 * span(mine): continue
                out, bright = rim(i, g, same)
                if best is None or bright > best[1]: best = (out, bright)
            if best: now.append((i, best[0]))
        for i, out in now: t[ends[i]] = out; done.add(i); del left[i]; moved += 1
        if not now: break
    return moved


def bake(group, obs, name=None):
    size = SIZE[group]
    s = bpy.context.scene
    # One joined copy: a single bake instead of one per object.
    copies = []
    for o in obs:
        c = o.copy(); c.data = o.data.copy(); s.collection.objects.link(c); copies.append(c); c.hide_render = False
        if (lent := card_of(c.data) < 0).any(): drop_faces(c.data, lent)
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
    # Bare walls show every blotch.
    s.cycles.samples = SAMPLES * ({'shell': 3, 'upper': 2}.get(group, 1) if not SHARED else 1)
    s.cycles.diffuse_bounces = 7; s.cycles.max_bounces = 9; s.cycles.transparent_max_bounces = 24
    s.cycles.sample_clamp_indirect = 6; s.cycles.caustics_reflective = s.cycles.caustics_refractive = False
    total = np.zeros(size * size * 4, np.float32)
    both = {'DIRECT', 'INDIRECT'}
    for sky, sun, passes in ((False, False, both),) if SHARED else ((True, False, both), (False, True, {'INDIRECT'})):
        if sun and not scene.weather()['sun']['intensity']: continue
        if not SHARED: scene.light(sky, sun)
        select([whole])
        bpy.ops.object.bake(type='DIFFUSE', pass_filter=passes, margin=0, use_clear=True)
        a = np.empty_like(total); img.pixels.foreach_get(a); total += a
    def look(kind, **more):
        s.cycles.samples = 1
        select([whole]); bpy.ops.object.bake(type=kind, margin=0, use_clear=True, **more)
        a = np.empty(size * size * 4, np.float32); img.pixels.foreach_get(a); return a.reshape(size, size, 4)[..., :3].copy()
    total = total.reshape(size, size, 4) * KEEP
    pos = look('POSITION')
    nor = look('NORMAL', normal_space='OBJECT')
    # Surfaces no lamp reaches are dark, not empty: their neighbours' light must not flow into them.
    if LAMPS or SPILT: total[..., :3] += 1e-6 * (np.abs(pos).sum(2, keepdims=True) > 0)
    total[..., :3] = tidy(total[..., :3], pos, nor, group in ('upper', 'suite') if LAMPS else group == 'fridge' or group in ('shell', 'upper') and not SHARED)
    turn = np.array(whole.matrix_world.to_3x3().normalized(), np.float32)
    # By where the surface lies, not by its light: what stands wedged between two books is black and still has a place of its own.
    moved = rescue(obs, size, pos, (nor * 2 - 1) @ turn.T, total[..., :3], np.abs(pos).sum(2) > 0) if SCENE in (BASE, 'fridge') else 0
    if SPILT:
        # Soft enough for half the resolution.
        total = total.reshape(size // 2, 2, size // 2, 2, 4).mean((1, 3)); img = bpy.data.images.new(f'half-{group}', size // 2, size // 2, float_buffer=True); img.colorspace_settings.name = 'Non-Color'
    img.pixels.foreach_set(total.ravel()); img.update()
    bpy.data.objects.remove(whole, do_unlink=True)
    for o in obs: o.hide_render = bool(o.get('card'))
    denoise(img, path(LIT, f"{'fire-' if FIRE else ''}{name or group}.exr"))
    lum = total.reshape(-1, 4)[:, 1]
    say(name or group, 'baked', size, 'median light', round(float(np.median(lum[lum > 1e-4])), 4), 'tiny faces moved', moved)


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
    f.file_format = 'OPEN_EXR'; f.color_mode = 'RGB'; f.color_depth = '16'; f.exr_codec = 'DWAA'; f.quality = 80 if FIRE or LAMPS or SPILT else 90
    s.view_settings.view_transform = 'Raw'
    s.render.filepath = file
    patient(lambda: bpy.ops.render.render(write_still=True, scene=s.name))
    bpy.data.scenes.remove(s); bpy.data.node_groups.remove(t)


def clear_steps(a, size, x0, z0, metres):
    """No light arrives beneath a stepping stone, and a texel is wide: left so, dark rims would show round each. The stones take the light of the open ground about them."""
    n = size; step = metres / n; x = x0 + (np.arange(n) + 0.5) * step; z = z0 + (np.arange(n) + 0.5) * step; px = a.reshape(n, n, 4)
    def within(s, grow):
        (cx, _, cz), (sx, _, sz) = s['center'], s['size']; return np.abs(z - cz)[:, None] < sz / 2 + grow, np.abs(x - cx)[None, :] < sx / 2 + grow
    stones = [s for s in HOUSE['solids'] if s['id'].startswith('stone-')]; dark, closed = np.zeros((n, n), bool), np.zeros((n, n), bool)
    for s in stones: v, u = within(s, 0.16); dark |= v & u
    for s in HOUSE['solids']:
        if s['center'][1] - s['size'][1] / 2 < 0.7: v, u = within(s, 0.12); closed |= v & u
    fill_in(px, dark, closed, step)


def clear_ways(a, size, x0, z0, metres):
    """The same on the hill: beneath the flags, the steps and whatever is built there."""
    n = size; step = metres / n; X, Z = np.meshgrid(x0 + (np.arange(n) + 0.5) * step, z0 + (np.arange(n) + 0.5) * step); closed = np.zeros((n, n), bool); dark = np.zeros((n, n), bool)
    for q in LAYOUT['hillSolids']:
        (cx, cy, cz), (sx, sy, sz), t = q['center'], q['size'], q['rotY']; c, s_ = math.cos(t), math.sin(t); u, v = (X - cx) * c - (Z - cz) * s_, (X - cx) * s_ + (Z - cz) * c; closed |= (np.abs(u) < sx / 2 + .12) & (np.abs(v) < sz / 2 + .12)
    for line, half in LAYOUT['hillWays']:
        best = np.full((n, n), 9.0)
        for (ax, az), (bx, bz) in zip(line, line[1:]): dx, dz = bx - ax, bz - az; t = np.clip(((X - ax) * dx + (Z - az) * dz) / max(1e-9, dx * dx + dz * dz), 0, 1); best = np.minimum(best, np.hypot(X - ax - t * dx, Z - az - t * dz))
        dark |= best < half + .12
    fill_in(a.reshape(n, n, 4), dark & ~closed, closed, step)


def fill_in(px, dark, closed, step):
    n = len(px); reach = round(1.2 / step); d = np.arange(-reach, reach + 1) * step; bell = np.exp(-(d[:, None] ** 2 + d[None, :] ** 2) / (2 * 0.35 ** 2)); before = px.copy()
    for j, i in zip(*np.nonzero(dark)):
        if not (reach <= j < n - reach and reach <= i < n - reach): continue
        part = np.s_[j - reach:j + reach + 1, i - reach:i + reach + 1]; w = bell * ~(dark | closed)[part]
        if w.sum() > 1e-3: px[j, i, :3] = (before[part][..., :3] * w[..., None]).sum((0, 1)) / w.sum()


def bake_ground(ground, *water):
    """Sky light on the grass (soft, so coarse), and where the sun reaches it, over the 100 m square round the lake or the one on the hill (v runs south)."""
    s = bpy.context.scene; name = 'hill' if HILLSIDE else 'ground'; clear_stones = clear_ways if HILLSIDE else clear_steps
    g = LAYOUT[name]; x0, z0 = (c - g['size'] / 2 for c in g['center'])
    uv = ground.data.uv_layers.new(name='Lightmap')
    co = np.empty(len(ground.data.vertices) * 3, np.float32); ground.data.vertices.foreach_get('co', co); co = co.reshape(-1, 3)
    li = np.empty(len(ground.data.loops), np.int32); ground.data.loops.foreach_get('vertex_index', li)
    uv.data.foreach_set('uv', np.stack([(co[li, 0] - x0) / g['size'], (-co[li, 1] - z0) / g['size']], 1).ravel())
    ground.data.uv_layers.active = uv
    n = ground.data.materials[0].node_tree.nodes; t = n.new('ShaderNodeTexImage'); n.active = t
    for o in water: o.hide_render = True
    # Between its stones the ground shows: it takes the light of open ground, not of the dark beneath them; so do the ferns in the moss.
    for o in made.get('court', []): o.hide_render |= o.name in ('court-paving', 'court-bed')

    def pass_(size, sky, sun, passes, samples):
        img = bpy.data.images.new(f'bake-ground-{size}', size, size, float_buffer=True); img.colorspace_settings.name = 'Non-Color'
        t.image = img
        scene.light(sky, sun); s.cycles.samples = samples
        select([ground]); bpy.ops.object.bake(type='DIFFUSE', pass_filter=passes, margin=2, use_clear=True)
        a = np.empty(size * size * 4, np.float32); img.pixels.foreach_get(a)
        return img, a

    if SPILT:
        # The lamps of court and gate shine across onto the foot of the hill.
        for part, circuits in only_part([('-c', {'porch': fixtures.RGB[0]}), *fixtures.HILL_PASSES] if HILLSIDE else fixtures.GLOW_PASSES):
            kindle(circuits)
            img, spilt = pass_(1024, False, False, {'DIRECT', 'INDIRECT'}, 256); clear_stones(spilt, 1024, x0, z0, g['size']); img.pixels.foreach_set(spilt); img.update()
            denoise(img, path(OUT, f'glow-{name}{part}.exr')); say('ground', part)
        return
    shines = scene.weather()['sun']['intensity'] > 0
    img, sky = pass_(1024, True, False, {'DIRECT', 'INDIRECT'}, 48); sky *= KEEP
    say('ground sky')
    if shines:
        img, bounce = pass_(1024, False, True, {'INDIRECT'}, 32)
        sky += bounce * KEEP
    clear_stones(sky, 1024, x0, z0, g['size'])
    img.pixels.foreach_set(sky); img.update()
    denoise(img, path(LIT, f'{name}.exr'))
    if not shines: return
    face, sun = pass_(2048, False, True, {'DIRECT'}, 16)
    s.cycles.samples = 1; bpy.ops.object.bake(type='NORMAL', normal_space='OBJECT', margin=2, use_clear=True)
    nor = np.empty(2048 * 2048 * 4, np.float32); face.pixels.foreach_get(nor)
    scene.light()
    # Direct light over what this very slope would get unshaded = how much sun arrives. The page reckons the slope itself.
    lit = sun.reshape(-1, 4)[:, 1]; lamp = scene.weather()['sun']
    full = np.maximum((nor.reshape(-1, 4)[:, :3] * 2 - 1) @ np.array(scene.to_sun(), np.float32), 0.04) * lamp['intensity'] * lamp['color'][1] / math.pi
    save_grey(path(LIT, f'{name}_sun.png'), np.clip(lit / full, 0, 1).reshape(2048, 2048)[::-1])
    say('ground baked, sunlit share', round(float(np.clip(lit / full, 0, 1).mean()), 2))


def export(name, obs):
    obs = [o for o in obs if not o.get('card')]
    select(obs)
    for o in obs:
        o.data.uv_layers.active = o.data.uv_layers[0]
        if 'Color' in o.data.color_attributes: o.data.color_attributes.active_color = o.data.color_attributes['Color']
    bpy.ops.export_scene.gltf(filepath=path(OUT, f'{name}.glb'), use_selection=True, export_format='GLB', export_materials='EXPORT', export_image_format='NONE',
                              export_normals=True, export_tangents=False, export_vertex_color='ACTIVE', export_all_vertex_colors=False, export_active_vertex_color_when_no_material=False, export_apply=False, export_animations=False, export_yup=True, export_extras=True)
    size = slim(path(OUT, f'{name}.glb'))
    tris = sum(len(p.vertices) - 2 for o in obs for p in o.data.polygons)
    say(name, 'exported', len(obs), 'objects', f'{tris / 1000:.0f}k tris', round(size / 1e6, 1), 'MB')


bpy.context.preferences.view.show_splash = False
reset()
if SCENE == 'fridge':
    import fridge, kitchen
    SIZE['fridge'] = 1024; stamp = read_json(path(OUT, 'manifest.json')); obs = fridge.build(); rng.seed(sum(map(ord, 'fridge')))
    around = [join('fridge', flat(kitchen.fridge(*fridge.ITEMS['fridge']['size'])), fridge.ITEMS['fridge']['base'], fridge.ITEMS['fridge']['rotY']), *kitchen.doors()]
    unwrap(obs, SIZE['fridge']); fridge.swing(obs + around, fridge.AJAR); scene.light(False, False); fridge.lamp(); bake('fridge', obs); fridge.swing(obs, 0)
    stamp['fridge'] = int(time.time())
    for o in obs: o['build'] = stamp['fridge']
    export('fridge', obs); json.dump(stamp, open(path(OUT, 'manifest.json'), 'w')); say('done'); sys.exit()
made = scene.assemble(['hill']) if HILLSIDE else scene.assemble(['house', 'room', 'suite', 'terrace', 'glasshouse', 'creeper', 'court', 'ground', 'plants'] + (['snow'] if 'snow' in SIZE else []))
groups = {'tea': made['tea'], 'temple': made['temple']} if HILLSIDE else {'shell': made['shell-f1'], 'room': made['fixed-f1'] + made['room'], 'outside': made['outside'], 'upper': made['upper'], 'suite': made['suite'], 'terrace': made['terrace'], 'glasshouse': made['glasshouse'], 'court': made['court'], 'snow': made.get('snow')}
say('built')
file, lit_file = path(OUT, 'manifest.json'), path(LIT, 'manifest.json')
read = read_json
# stamp: which build of the models. lit: which build this scene's light belongs to, and when it was made.
stamp = read(file)
lit = {} if SHARED else read(lit_file)
bpy.ops.object.select_all(action='DESELECT')
light_ground = 'ground' in only or 'hill' in only
only = [g for g in only if g not in ('ground', 'hill')]
for g in only:
    if makes(g): unwrap_flat(groups[g][0], SIZE[g]) if g == 'snow' else unwrap_court(groups[g], SIZE[g]) if g == 'court' else unwrap(groups[g], SIZE[g]); say(g, 'unwrapped')
    else: use_layout(g, groups[g])
# Bump maps are finer than the light texels: bake on the plain surface.
for m in bpy.data.materials:
    if m.node_tree and (b := m.node_tree.nodes.get('Principled BSDF')):
        for l in list(b.inputs['Normal'].links): m.node_tree.links.remove(l)
if FIRE: scene.firelight()
if LAMPS or SPILT:
    import fixtures, lanterns
    scene.light(False, False)
    if not HILLSIDE: scene.shut_doors(('bedroom', 'bath', 'study'))
    if SPILT and not HILLSIDE: lanterns.build()
    fixtures.prepare()


def lit_stones(circuits):
    """The lamps on the hill. For the house's side the lanterns nearest the gate are enough, and only their light: they are not built there."""
    if HILLSIDE: import hillkit; spots = hillkit.LAMPS
    else: spots = {'tea': [(q['x'], q['y'] + .99 * q['s'], q['z'], (8 if q['s'] < .7 else 14) * q['s'], .04) for q in LAYOUT['hillLanterns'] if q['z'] > -30]}
    for id, list_ in spots.items():
        if id not in circuits: continue
        for k, (x, y, z, watts, r) in enumerate(list_):
            d = bpy.data.lights.new(f'Lamp-{id}-{k}', 'POINT'); d.energy = watts; d.color = circuits[id]; d.shadow_soft_size = r; o = bpy.data.objects.new(d.name, d); bpy.context.scene.collection.objects.link(o); o.location = V(x, y, z)


def kindle(circuits):
    fixtures.shine(circuits); lanterns.shine(circuits); lit_stones(circuits)
    if 'fire' in circuits: scene.firelight(circuits['fire'])


def put(path, what):
    """Waits for its turn: the page may be reading the file just now."""
    text = json.dumps(what)
    if os.path.exists(path) and open(path).read() == text: return
    for left in range(40, -1, -1):
        try:
            with open(path, 'w') as f: f.write(text)
            return
        except OSError:
            if not left: raise
            time.sleep(0.25)


def note():
    put(file, stamp)
    if not SHARED: put(lit_file, {**lit, 'made': int(time.time())})


def bare_boards():
    """The snow as it is once the cloth on the terrace has been out for a while: none beneath it, so what then shows has light."""
    x, y, z = V(*next(f for f in HOUSE['furniture'] if f['type'] == 'awning')['base']); w, _, d = next(f for f in HOUSE['furniture'] if f['type'] == 'awning')['size']
    whole = made['snow'][0]; part = whole.copy(); part.data = whole.data.copy(); bpy.context.scene.collection.objects.link(part); whole.hide_render = True
    bm = bmesh.new(); bm.from_mesh(part.data)
    under = [f for f in bm.faces if abs((c := f.calc_center_median()).x - x) < w / 2 - 0.1 and abs(c.y - y) < d / 2 - 0.09 and z - 0.1 < c.z < z + 1.9]
    say('left out', len(under), 'of', len(bm.faces), 'pieces of snow'); assert under
    bmesh.ops.delete(bm, geom=under, context='FACES'); bm.to_mesh(part.data); bm.free()
    return whole, part


def mend(group, obs):
    """The light texture stays; `rescue` reads it from the file."""
    size = SIZE[group]; s = bpy.context.scene; copies = []
    for o in obs:
        c = o.copy(); c.data = o.data.copy(); s.collection.objects.link(c); copies.append(c); c.hide_render = False
        if (lent := card_of(c.data) < 0).any(): drop_faces(c.data, lent)
    select(copies)
    if len(copies) > 1: bpy.ops.object.join()
    whole = bpy.context.view_layer.objects.active; whole.data.uv_layers.active = whole.data.uv_layers['Lightmap']
    img = bpy.data.images.new('mend', size, size, float_buffer=True, alpha=False); img.colorspace_settings.name = 'Non-Color'
    for m in {m for m in whole.data.materials}: n = m.node_tree.nodes.new('ShaderNodeTexImage'); n.image = img; m.node_tree.nodes.active = n
    # So little work that it need not wait for room on the graphics card.
    s.cycles.samples = 1; s.cycles.device = 'CPU'
    def look(kind, **more):
        select([whole]); bpy.ops.object.bake(type=kind, margin=0, use_clear=True, **more); a = np.empty(size * size * 4, np.float32); img.pixels.foreach_get(a); return a.reshape(size, size, 4)[..., :3].copy()
    pos, nor = look('POSITION'), look('NORMAL', normal_space='OBJECT'); turn = np.array(whole.matrix_world.to_3x3().normalized(), np.float32); bpy.data.objects.remove(whole, do_unlink=True)
    file = bpy.data.images.load(path(LIT, f'{group}.exr')); file.colorspace_settings.name = 'Non-Color'; light = np.empty(size * size * file.channels, np.float32); file.pixels.foreach_get(light)
    say(group, 'mended', rescue(obs, size, pos, (nor * 2 - 1) @ turn.T, light.reshape(size, size, file.channels)[..., :3], np.abs(pos).sum(2) > 0), 'faces')
    export(group, obs)


if MEND:
    for g in only:
        for o in groups[g]: o['build'] = stamp[g]
        mend(g, groups[g])
    say('done'); sys.exit()
for g in only:
    if makes(g):
        stamp[g] = int(time.time())
        for o in groups[g]: o['build'] = stamp[g]
        # Kept as unwrapped, before `rescue` moves the smallest faces: in every later bake they must still cover the texels others now borrow from them.
        keep_layout(g, groups[g])
    for part, circuits in fixtures.PASSES[g] if LAMPS else only_part(fixtures.HILL_PASSES if HILLSIDE else fixtures.GLOW_PASSES) if SPILT else (('', None),):
        if LAMPS or SPILT: kindle(circuits)
        snow = bare_boards() if g in ('terrace', 'outside') and made.get('snow') else None
        bake(g, groups[g], f'lamps-{g}{part}' if LAMPS else f'glow-{g}{part}' if SPILT else None)
        if snow: bpy.data.objects.remove(snow[1], do_unlink=True); snow[0].hide_render = False
    if makes(g): export(g, groups[g])
    if SHARED: stamp[f"{'glow' if SPILT else SCENE}-{g}"] = stamp[g]
    else: lit[g] = stamp[g]
    note()
if SCENE == BASE and not LIGHT:
    if 'room' in only or 'glasshouse' in only:
        import doors
        export('glass', made['glass']); export('doors', doors.build())
        stamp['glass'] = stamp['doors'] = int(time.time())
    if 'terrace' in only: export('green', made['green']); stamp['green'] = stamp['terrace']
    if 'tea' in only: import hill; export('tea-things', hill.loose()); stamp['tea-things'] = stamp['tea']; json.dump({k: [[round(v, 3) for v in l] for l in q] for k, q in hill.LAMPS.items()}, open(path('layout/hill-lamps.json'), 'w'))
    if 'glasshouse' in only: export('garden', made['garden']); stamp['garden'] = stamp['glasshouse']
if light_ground:
    bake_ground(*made['hill' if HILLSIDE else 'ground'])
    if SPILT: stamp['glow-hill' if HILLSIDE else 'glow-ground'] = stamp['tea' if HILLSIDE else 'outside']
note()
say('done')
