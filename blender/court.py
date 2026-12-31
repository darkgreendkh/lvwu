"""The court between the front door and the foot of the hill: rings of granite round the great maple like the years in its trunk, long slabs from the porch to the gate, moss, a bench bent round it all, a long table, a bowl of water.
Its numbers are layout/court.json, the same that src/layout/court.ts reads. The trees themselves are blender/maples.py, the paper lanterns blender/lanterns.py. Light-map group `court`; the paving, all but flat, takes its light as seen from above (bake.py unwrap_court)."""
import sys; sys.path.insert(0, __file__.replace("\\", "/").rsplit("/", 1)[0])
from pile import *
from things import GROUNDS

C = json.load(open(path('layout/court.json'))); Y = C['level']; TX, TZ = C['tree']['at']; LIFT = C['lift']
RAD = math.pi / 180; ease = lambda a, b, v: (lambda t: t * t * (3 - 2 * t))(min(1, max(0, (v - a) / (b - a))))
DRIFT = C['rings']['drift']; TO = math.atan2(DRIFT[1], DRIFT[0])


def reach(a):
    """How far out the rings are laid, by the direction: src/layout/court.ts ringReach."""
    q = C['rings']; b = abs((a - q['toward'] * RAD + 3 * math.pi) % (2 * math.pi) - math.pi); return q['to'] + q['beyond'] * ease(q['wide'][1] * RAD, q['wide'][0] * RAD, b)


def level_away(x, z): p = C['plan']; return math.hypot(max(abs(x - p['at'][0]) - p['half'][0], 0), max(abs(z - p['at'][1]) - p['half'][1], 0)) - p['round']


def way_slabs():
    """The long slabs from the step of the porch to the gate, and two beyond it: (middle, along, length, how far to the side)."""
    from porch import WAY as home
    WAY = home[::-1]; out = []; run = np.concatenate([[0], np.cumsum([(b - a).length for a, b in zip(WAY, WAY[1:])])]); s = .24; i = 0
    while s < run[-1] - .10:
        j = min(len(WAY) - 2, max(0, int(np.searchsorted(run, min(s, run[-1] - .01))) - 1)); t = (WAY[j + 1] - WAY[j]).normalized(); at = WAY[j] + t * (s - run[j]); past = max(0, s - run[-1] + 1.55)
        out.append((np.array(at), np.array(t), [1.62, 1.90, 1.42, 1.76, 1.30, 1.84, 1.54][i % 7] * (1 - .26 * min(1, past)), [.10, -.06, .16, -.14, .04, .12, -.10][i % 7] * (1 - min(1, past)))); s += .475; i += 1
    return out


def paving():
    p = Pile(4); r = p.r; slabs = way_slabs(); rings = C['rings']; a0_, a1_ = rings['from'], rings['to']
    def on_way(x, z, grow):
        for at, t, L, off in slabs:
            u, v = (x - at[0]) * t[0] + (z - at[1]) * t[1], (x - at[0]) * -t[1] + (z - at[1]) * t[0]
            if abs(u) < .24 + grow and abs(v - off) < L / 2 + grow: return True
        return False
    # The outer rings lie a little to one side, as a tree's own do.
    out = lambda b, q: a0_ + (q - a0_) * (1 + .06 * math.cos(b - TO)); fray = [r.uniform(0, 6.283) for _ in range(2)]; rad, k = a0_, 0; soft_, dark_ = 'granite', 'basalt'
    while rad < 7.6:
        dark = k % 7 == 6; w = .052 if dark else [.128, .112, .146, .120, .100, .138][k % 7] * r.uniform(.95, 1.08); a = r.uniform(0, 1); end = a + 6.283
        while a < end - .02:
            da = min((.24 if dark else r.uniform(.17, .34)) / rad, end - a); mid = a + da / 2; far = reach(mid) + .22 * math.sin(3 * mid + fray[0]) + .16 * math.sin(7 * mid + fray[1]); keep = rad < far - .75 or r.random() < ease(far + .15, far - .75, rad) * .92 if rad < far + .15 else False
            g0, g1 = .0045 / rad, .0045; pts = [(TX + out(b, q) * math.cos(b) + r.uniform(-.003, .003), TZ + out(b, q) * math.sin(b) + r.uniform(-.003, .003)) for q, b in ((rad + g1, a + g0), (rad + g1, a + da - g0), (rad + w - g1, a + da - g0), (rad + w - g1, a + g0))]; cx, cz = np.mean(pts, 0)
            if keep and not on_way(cx, cz, .10) and level_away(cx, cz) < .35:
                v = r.uniform(.76, 1.22) * (1 if r.random() > .10 else .72); tint = r.uniform(-.05, .05); p.slab(pts, Y - .02, Y + LIFT + r.uniform(-.003, .003), dark_ if dark or r.random() < .045 else soft_, (v * (1 + tint), v, v * (1 - tint)), .006, low=True, tilt=(r.uniform(-.010, .010), r.uniform(-.010, .010)))
            a += da
        rad += w; k += 1
    # Into the ring the bowl stands in.
    b_ = C['basin']; (bx, bz), rad, k = b_['at'], b_['r'] + .10, 0
    while rad < b_['ring']:
        w, n = .10, max(12, int(6.283 * rad / .21))
        for i in range(n):
            a = 6.283 * (i + .5 * (k % 2)) / n; da = 6.283 / n - .009 / rad
            if rad < 1.15 or r.random() < .55: v = r.uniform(.8, 1.15); p.slab([(bx + q * math.cos(b), bz + q * math.sin(b)) for q, b in ((rad + .004, a), (rad + .004, a + da), (rad + w - .004, a + da), (rad + w - .004, a))], Y - .02, Y + LIFT + r.uniform(-.003, .003), soft_, v, .006, low=True)
        rad += w; k += 1
    from lanterns import ground_at
    for at, t, L, off in slabs:
        side = np.array([-t[1], t[0]]); y = max(Y, *(ground_at(*(at + side * (off + e * L / 2) + t * f)) for e in (-1, 1) for f in (-.2, .2))); q = [at + t * (a * .205) + side * (off + b * L / 2) for a, b in ((-1, -1), (1, -1), (1, 1), (-1, 1))]; unit = lambda d: d / np.linalg.norm(d)
        q = [c for z in range(4) for c in (q[z] + unit(q[z - 1] - q[z]) * .014, q[z] + unit(q[(z + 1) % 4] - q[z]) * .014)]; v = r.uniform(.90, 1.10); p.slab(q, y - .10, y + LIFT + .006, 'granite-warm', (v * 1.01, v, v * .985), .009)
    return p.object('court-paving')


def arc_at(q, y, b): return (TX + q * math.cos(b), y, TZ + q * math.sin(b))


def band(p, q0, q1, y0, y1, a0, a1, mat, tone=1.0, m=40, soft=.004):
    """A strip bent round the tree."""
    s = soft; p.loft([[arc_at(q, y, b) for q, y in ((q0 + s, y0), (q1 - s, y0), (q1, y0 + s), (q1, y1 - s), (q1 - s, y1), (q0 + s, y1), (q0, y1 - s), (q0, y0 + s))] for b in np.linspace(a0, a1, m)], mat, tone)


def moss():
    p = Pile(6); r = p.r; bed, kerb = C['bed'], C['kerb']; a = np.linspace(0, 2 * math.pi, 64, endpoint=False)
    rings = [np.stack([TX + q * np.cos(a), Y + h + .028 * np.sin(3 * a + 1) * (q < 1.5) + .016 * np.sin(7 * a + 9 * q) * (q < 1.55), TZ + q * np.sin(a)], 1) for q, h in ((bed + .02, .02), (bed - .03, .10), (1.35, .155), (1.05, .215), (.7, .27), (.3, .31), (.02, .32))]
    p.loft(rings, 'moss-cushion'); n = 34
    # Seen from above its picture lies flat, not wound round the trunk.
    p.u = [[(p.v[i][0], p.v[i][2]) for i in q] for q in p.f]
    for i in range(n): b0, b1 = 6.283 * i / n + .003, 6.283 * (i + 1) / n - .003; p.slab([(TX + q * math.cos(b), TZ + q * math.sin(b)) for q, b in ((bed, b0), (bed, (b0 + b1) / 2), (bed, b1), (kerb - .006, b1), (kerb - .006, (b0 + b1) / 2), (kerb - .006, b0))], Y - .05, Y + .115, 'basalt', r.uniform(.9, 1.1), .010)
    return p.object('court-bed')


def bench():
    q = C['bench']; p = Pile(7); r = p.r; (r0, r1), b0, b1, top = q['r'], q['from'] * RAD, q['to'] * RAD, Y + q['top']; n = int((b1 - b0) * r1 / .064); st = (b1 - b0) / n
    for i in range(n): a0, a1 = b0 + st * i + .0016, b0 + st * (i + 1) - .0016; mid = (a0 + a1) / 2; p.slab([(TX + k * math.cos(b), TZ + k * math.sin(b)) for k, b in ((r0, a0), (r0, a1), (r1, a1), (r1, a0))], top - .043, top, 'bench-teak', r.uniform(.80, 1.16), .0035, spin=math.atan2(math.cos(mid), math.sin(mid)))
    for k0, k1 in ((r0 + .03, r0 + .07), (r1 - .07, r1 - .03)): band(p, k0, k1, top - .093, top - .043, b0 + .004, b1 - .004, 'black-metal', m=64)
    # Closed below, so that nobody sitting low looks up through it.
    band(p, r0 + .012, r1 - .012, top - .050, top - .040, b0 + .003, b1 - .003, 'black-metal', m=64, soft=.002)
    # Its feet stand back from the edge, so that it seems to float.
    for b in np.linspace(b0 + .13, b1 - .13, 7): p.slab([(TX + k * math.cos(b + e / k), TZ + k * math.sin(b + e / k)) for k, e in ((1.985, -.09), (1.985, .09), (2.33, .09), (2.33, -.09))], Y - .02, top - .092, 'basalt', r.uniform(.9, 1.1), .010)
    return p.object('court-bench')


def table():
    q = C['table']; p = Pile(8); r = p.r; mid, w, a, b, top = q['r'], q['wide'], q['from'] * RAD, q['to'] * RAD, Y + q['top']
    for i in range(6): e = w / 6; band(p, mid - w / 2 + e * i + .002, mid - w / 2 + e * (i + 1) - .002, top - .045, top, a, b, 'table-cedar', r.uniform(.86, 1.12), 26, .005)
    def feet(k, half, y1, thick, wide, inset):
        for c in np.linspace(a + inset, b - inset, 3):
            n = np.array([math.cos(c), math.sin(c)]); t = np.array([-n[1], n[0]]); o = np.array([TX, TZ]) + n * k; p.slab([o + n * half * s0 + t * thick * s1 for s0, s1 in ((-1, -1), (1, -1), (1, 1), (-1, 1))], Y - .01, y1, 'black-metal', 1.0, .003)
    band(p, mid - .025, mid + .025, top - .09, top - .045, a + .05, b - .05, 'black-metal', m=20); feet(mid, .28, top - .088, .009, .56, .10)
    for k in q['seats']:
        s, d = Y + q['seat'], q['deep']
        for i in range(3): e = d / 3; band(p, k - d / 2 + e * i + .002, k - d / 2 + e * (i + 1) - .002, s - .04, s, a + .03, b - .03, 'table-cedar', r.uniform(.86, 1.12), 24, .005)
        band(p, k - .02, k + .02, s - .07, s - .04, a + .05, b - .05, 'black-metal', m=18); feet(k, .13, s - .068, .007, .26, .11)
    # Tea for whoever comes: a pot, cups on their saucers.
    for i, c in enumerate(np.linspace(a + .09, b - .09, 4)):
        for sd in (-1, 1):
            if (i + sd) % 4 == 3: continue
            x, _, z = arc_at(mid + sd * .27, 0, c); p.turned([(.0, 0), (.055, 0), (.125, .012), (.130, .017), (.122, .016), (.06, .007), (0, .007)], (x, top, z), 'clay', .9 if i % 2 else 1.1, 24); x, _, z = arc_at(mid + sd * .22, 0, c + .032); p.turned([(0, 0), (.022, 0), (.036, .022), (.040, .052), (.037, .052), (.031, .022), (0, .012)], (x, top, z), 'ceramic-dark', 1.0, 18)
    x, _, z = arc_at(mid, 0, (a + b) / 2); p.turned([(0, 0), (.05, 0), (.085, .05), (.092, .10), (.07, .16), (.030, .20), (.026, .235), (.034, .245), (.026, .24), (.02, .2), (0, .19)], (x, top, z), 'ceramic-dark', 1.0, 28)
    for x, z in [f['at'] for f in RAW['outdoorLights'][0]['fixtures'] if f['type'] == 'candle']: p.turned([(0, 0), (.040, 0), (.044, .004), (.044, .012), (.034, .014), (.034, .05), (.030, .052), (0, .052)], (x, top, z), 'brass', 1.0, 20)
    return p.object('court-table')


def bowl():
    q = C['basin']; p = Pile(9); (x, z), k, h = q['at'], q['r'], q['tall']; p.turned([(0, -.02), (k * .62, -.02), (k * .80, .08), (k * .95, .22), (k, h - .045), (k * .99, h - .005), (k * .93, h), (k * .90, h - .035), (k * .80, h - .125), (0, h - .185)], (x, Y, z), 'basalt', 1.0, 64); p.loft([[(x + r * math.cos(a), Y + h - .02, z + r * math.sin(a)) for a in np.linspace(0, 2 * math.pi, 64, endpoint=False)] for r in (k * .912, .001)], 'still-water', caps=False)
    o = p.object('court-bowl')
    for f in o.data.polygons:
        if o.data.materials[f.material_index].name == 'still-water' and f.normal.z < 0: f.flip()
    return o


def topped(o, mat, heights):
    """What one sits on and eats from, as an object of its own: it takes its light as seen from above, since boards this narrow would each have to make do with a texel or two."""
    names = [m.name for m in o.data.materials]; up = [f.normal.z > .9 and names[f.material_index].split('.')[0] == mat and any(abs(f.center.z - h) < .02 for h in heights) for f in o.data.polygons]; assert any(up)
    top = o.copy(); top.data = o.data.copy(); top.name = o.name + '-top'; bpy.context.scene.collection.objects.link(top)
    for q, gone in ((o, True), (top, False)):
        bm = bmesh.new(); bm.from_mesh(q.data); bm.faces.ensure_lookup_table(); bmesh.ops.delete(bm, geom=[bm.faces[i] for i, u in enumerate(up) if u == gone], context='FACES'); bm.to_mesh(q.data); bm.free()
    return [o, top]


def build(): return [paving(), moss(), *topped(bench(), 'bench-teak', [Y + C['bench']['top']]), *topped(table(), 'table-cedar', [Y + C['table']['top'], Y + C['table']['seat']]), bowl()]


if __name__ == '__main__':
    # A look at it by itself, the backs of all faces magenta.   blender -b -P blender/court.py
    reset(); obs = build(); print('made', [(o.name, sum(len(p.vertices) - 2 for p in o.data.polygons)) for o in obs])
    for m in bpy.data.materials:
        n, l = m.node_tree.nodes, m.node_tree.links; out = n['Material Output']; was = out.inputs['Surface'].links[0].from_socket; g, e, mix = n.new('ShaderNodeNewGeometry'), n.new('ShaderNodeEmission'), n.new('ShaderNodeMixShader'); e.inputs[0].default_value = (1, 0, 1, 1); e.inputs[1].default_value = 3; l.new(g.outputs['Backfacing'], mix.inputs[0]); l.new(was, mix.inputs[1]); l.new(e.outputs[0], mix.inputs[2]); l.new(mix.outputs[0], out.inputs['Surface'])
    s = bpy.context.scene; w = bpy.data.worlds.new('w'); s.world = w; w.use_nodes = True; w.node_tree.nodes['Background'].inputs[0].default_value = (.7, .8, 1, 1); d = bpy.data.lights.new('s', 'SUN'); d.energy = 3; o = bpy.data.objects.new('s', d); o.rotation_euler = (.7, .3, 0); s.collection.objects.link(o)
    bpy.ops.mesh.primitive_plane_add(size=40, location=(0, 13, Y)); bpy.context.object.data.materials.append(material('soil')); s.render.resolution_x, s.render.resolution_y = 1000, 640; s.cycles.samples = 24; s.view_settings.view_transform = 'AgX'
    for i, (a, b, f) in enumerate((((-1.0, 1.9, -7.0), (2.0, .3, -14), 70), ((9.5, 2.0, -18.5), (5.0, .6, -14.5), 60), ((3, 14, -8), (2.4, 0, -13), 55))):
        c = bpy.data.objects.new('c', bpy.data.cameras.new('c')); s.collection.objects.link(c); c.location = V(*a); c.rotation_euler = (V(*b) - V(*a)).to_track_quat('-Z', 'Y').to_euler(); c.data.angle = math.radians(f); s.camera = c; s.render.image_settings.file_format = 'JPEG'; s.render.filepath = path(f'build/court-{i}.jpg'); bpy.ops.render.render(write_still=True)
