"""The temple on the hill: a court on a wall of stone, the gate, the hall with its gilded figure, the bell, the house of the old monk, a bed of greens. Light-map group `temple`; places from layout/hill.json."""
from hillkit import *

r = random.Random(9)
T = HILL['temple']; TX, TZ = T['at']; TY = T['y']; HWID, HDEP = T['half']; WEST, EAST, FR, BACK = TX - HWID, TX + HWID, TZ + HDEP, TZ - HDEP
HZ, F1, CH = T['hallZ'], T['hallFloor'], 3.30


def ceiling(a, b, y, top, sides=True):
    """Boards under an open roof, 2a by 2b, and what closes them up to the tiles all round."""
    n = round(2 * a / .24); w = 2 * a / n; p = one_light([box((w + .006, .025, 2 * b), (-a + w * (i + .5), y + .012 + .004 * (i % 2), 0), W, bevel=.002, grain='z') for i in range(n)], (-a, y - .01, -b), (2 * a, 0, 0), (0, 0, 2 * b))
    for s in (-1, 1):
        p += [box((2 * a, top - y, .03), (0, (y + top) / 2, s * b), W, bevel=.003, grain='x')]
        if sides: p += [box((.03, top - y, 2 * b), (s * a, (y + top) / 2, 0), W, bevel=.003, grain='z')]
    return p


def court():
    """Slabs in rows, all in the light of a few cards; between them mossy joints."""
    out = [box((2 * HWID, .5, 2 * HDEP), (TX, TY - .30, TZ), 'joint', bevel=0)]; W_, D_ = .92, .62; x0, x1, z0, z1 = WEST + .30, EAST - .30, BACK + .35, FR
    nx, nz = 5, 6; cells = {}; j = 0; z = z1
    while z > z0 + .05:
        d = min(D_, z - z0); x = x0 - (W_ / 2 if j % 2 else 0)
        while x < x1 - .02:
            a0, a1 = max(x, x0), min(x + W_, x1)
            if a1 - a0 > .08:
                c = ((a0 + a1) / 2, z - d / 2); k = (min(nx - 1, int((c[0] - x0) / (x1 - x0) * nx)), min(nz - 1, int((c[1] - z0) / (z1 - z0) * nz)))
                cells.setdefault(k, []).append(box((a1 - a0 - .014, .10, d - .014), (c[0], TY - .03 + r.uniform(-.004, .004), c[1]), ST, bevel=.006, grain='x'))
            x += W_
        z -= D_; j += 1
    w, d = (x1 - x0) / nx, (z1 - z0) / nz
    for (i, j), slabs in cells.items(): out += one_light(slabs, (x0 + i * w, TY + .026, z0 + (j + 1) * d), (w, 0, 0), (0, 0, -d))
    return out


def rail():
    p = []
    for x0, x1 in ((WEST - .25, TX - 1.92), (TX + 1.92, EAST + .25)):
        p += [box((x1 - x0, 2.9, .55), ((x0 + x1) / 2, TY - 1.49, FR + .20), 'stone', bevel=0, grain='y'), box((x1 - x0 + .06, .13, .66), ((x0 + x1) / 2, TY + .03, FR + .20), ST, bevel=.015, grain='x')]; n = max(2, round((x1 - x0) / 1.55))
        for i in range(n + 1):
            x = x0 + .12 + (x1 - x0 - .24) * i / n; p += [box((.19, .92, .19), (x, TY + .55, FR + .20), ST, bevel=.012, grain='y'), lathe([(0, 0), (.085, 0), (.085, .03), (.055, .05), (.070, .09), (.045, .13), (0, .15)], (x, TY + 1.01, FR + .20), ST, segs=10)]
            if i < n: L_ = (x1 - x0 - .24) / n; m_ = x + L_ / 2; p += [box((L_ - .19, .11, .13), (m_, TY + .82, FR + .20), ST, bevel=.02, grain='x'), box((L_ - .19, .36, .085), (m_, TY + .32, FR + .20), ST, bevel=.012, grain='x'), *[box((.13, .22, .09), (m_ + a * L_ * .24, TY + .63, FR + .20), ST, bevel=.02) for a in (-1, 0, 1)]]
    return p


def walls(): return yard_wall(WEST + .1, FR - 0.02, WEST + .1, BACK + .2, TY) + yard_wall(EAST - .1, FR - 0.02, EAST - .1, BACK + .2, TY) + yard_wall(WEST + .1, BACK + .15, EAST - .1, BACK + .15, TY)


def gate():
    m = placed(TX, TY, T['gateZ']); p = []
    for x in (-1.75, 1.75):
        for z in (-1.0, 1.0): p += [tube([(x, .12, z), (x, 3.12, z)], [.135, .125], P, segs=14), lathe([(0, 0), (.21, 0), (.225, .06), (.18, .13), (0, .13)], (x, 0, z), ST, segs=14)]
        p += [box((.11, .30, 2.0), (x, 2.92, 0), W, bevel=.012, grain='z')]
    for z in (-1.0, 1.0): p += [box((3.9, .30, .16), (0, 2.95, z), W, bevel=.014, grain='x'), box((4.3, .09, .26), (0, 3.15, z), W, bevel=.01, grain='x')]; p += [q_ for x in (-1.75, 0, 1.75) for q_ in bracket(x, 3.19, z, 1 if z > 0 else -1, .62)]
    # Its sill is let into the paving: one walks over it.
    p += [box((3.35, .05, .26), (0, .025, 0), ST, bevel=.01, grain='x'), box((3.35, .16, .14), (0, 2.62, 0), W, bevel=.01, grain='x')]
    for s in (-1, 1): p += [box((.12, 2.5, .14), (s * 1.42, 1.33, 0), W, bevel=.008, grain='y'), box((.20, 2.4, .05), (s * 1.57, 1.33, 0), 'ochre', bevel=0)]
    for s in (-1, 1):
        leaf = [box((1.33, 2.38, .06), (.665, 1.34, 0), P, bevel=.006, grain='y')] + one_light([lathe([(0, 0), (.028, 0), (.022, .018), (0, .026)], (.18 + i * .245, .42 + j * .46, s * -.03), 'bronze', segs=8, rot=(s * -90, 0, 0)) for i in range(5) for j in range(5)], (0.02, .2, s * -.07), (1.29, 0, 0), (0, 2.3, 0))
        p += set_down(leaf, placed(s * 1.34, 0, -.10, math.radians(83 if s < 0 else 97)))
    p += plaque('望湖寺', 1.55, .56, 3.02, 1.17); p += cased('temple', m, -1.05, 2.40, 1.05, 12) + cased('temple', m, 1.05, 2.40, 1.05, 12); p += roof(2.75, 2.15, 3.52, 1.45, g=0, lift=.26, corner=1.5, small=.9, wall_in=1.15) + ceiling(2.46, 1.13, 3.60, 3.96, sides=False); set_down(p, m)
    for s in (-1, 1): x0, x1 = TX + s * 1.95, TX + s * 4.3; p += yard_wall(min(x0, x1), T['gateZ'], max(x0, x1), T['gateZ'], TY, 1.95)
    return p


def figure():
    """The one who sits in the half-dark."""
    bm = bmesh.new()
    for c, s in (((0, .16, .05), (.62, .16, .36)), ((-.40, .17, .12), (.24, .14, .22)), ((.40, .17, .12), (.24, .14, .22)), ((0, .48, -.04), (.27, .38, .20)), ((0, .74, -.03), (.33, .15, .18)), ((-.33, .55, .02), (.11, .27, .13)), ((.33, .55, .02), (.11, .27, .13)), ((-.19, .30, .19), (.22, .08, .10)), ((.19, .30, .19), (.22, .08, .10)), ((0, .93, 0), (.09, .14, .09)), ((0, 1.10, .02), (.145, .185, .16)), ((0, 1.27, 0), (.075, .075, .08)), ((-.145, 1.07, .0), (.025, .085, .04)), ((.145, 1.07, .0), (.025, .085, .04)), ((0, 1.075, .175), (.022, .035, .02))): bmesh.ops.create_uvsphere(bm, u_segments=24, v_segments=16, radius=1, matrix=Matrix.Translation(V(*c)) @ Matrix.Diagonal((s[0], s[2], s[1], 1)))
    me = bpy.data.meshes.new('figure'); bm.to_mesh(me); bm.free(); o = bpy.data.objects.new('figure', me); bpy.context.scene.collection.objects.link(o)
    a = o.modifiers.new('R', 'REMESH'); a.mode = 'VOXEL'; a.voxel_size = .018; o.modifiers.new('S', 'SMOOTH').iterations = 5; d = o.modifiers.new('D', 'DECIMATE'); d.ratio = .22; apply_modifiers(o); me = o.data; me.materials.clear(); me.materials.append(material('gilt'))
    for l in list(me.uv_layers): me.uv_layers.remove(l)
    uv = me.uv_layers.new(name='UVMap'); me.polygons.foreach_set('use_smooth', [True] * len(me.polygons))
    for lp in me.loops: c = me.vertices[lp.vertex_index].co; uv.data[lp.index].uv = (c.x, c.z)
    return [o]


def hall():
    m = placed(TX, TY, HZ); p = []; XC = (-5.0, -3.15, -1.4, 1.4, 3.15, 5.0); ZF, ZW, ZB = 3.3, 1.95, -3.1
    p += [box((12.2, F1 - .08, 8.9), (0, (F1 - .08) / 2 - .02, .15), 'stone', bevel=0, grain='y'), box((12.4, .11, 9.1), (0, F1 - .055, .15), ST, bevel=.014, grain='x')] + [box((3.4, .195, .36), (0, .195 * (3 - i) - .0975, 4.70 + .18 + .34 * i), ST, bevel=.012, grain='x') for i in range(3)] + [box((3.4, .10, .36), (0, -.02, 5.90), ST, bevel=0, grain='x')] + [beam((s * 1.86, F1 - .02, 4.55), (s * 1.86, .10, 6.05), .30, .26, ST, .05) for s in (-1, 1)]
    for x in XC:
        for z in (ZF, ZW, ZB): p += [tube([(x, F1 + .12, z), (x, F1 + CH, z)], [.165, .150], P, segs=14), lathe([(0, 0), (.25, 0), (.27, .07), (.21, .14), (0, .14)], (x, F1, z), ST, segs=14)]
    for z in (ZF, ZB): p += [box((10.5, .34, .20), (0, F1 + CH - .16, z), W, bevel=.016, grain='x'), box((11.0, .11, .34), (0, F1 + CH + .065, z), W, bevel=.012, grain='x')]; p += [q_ for x in XC + ((-2.27, 0, 2.27) if z == ZF else ()) for q_ in bracket(x, F1 + CH + .12, z, 1 if z > 0 else -1, .85)]
    for x in (-5.0, 5.0): p += [box((.20, .34, ZF - ZB + .3), (x, F1 + CH - .16, (ZF + ZB) / 2), W, bevel=.016, grain='z'), box((.34, .11, ZF - ZB + .7), (x, F1 + CH + .065, (ZF + ZB) / 2), W, bevel=.012, grain='z')]; p += [q_ for z in (ZW, -.6) for q_ in set_down(bracket(0, 0, 0, 1, .85), placed(x, F1 + CH + .12, z, math.pi / 2 * (1 if x > 0 else -1)))]
    # Between the brackets the wall goes on up to the rafters.
    p += [box((10.0, .92, .05), (0, F1 + CH + .56, z), 'ochre', bevel=0) for z in (ZF - .03, ZB + .03)] + [box((.05, .92, ZF - ZB), (x, F1 + CH + .56, (ZF + ZB) / 2), 'ochre', bevel=0) for x in (-4.97, 4.97)]
    for x in XC: p.append(box((.12, .24, ZF - ZW), (x, F1 + CH - .35, (ZF + ZW) / 2), W, bevel=.01, grain='z'))
    p += [box((.16, CH - .3, ZW - ZB - .3), (x, F1 + (CH - .3) / 2, (ZW + ZB) / 2), 'ochre', bevel=0) for x in (-5.0, 5.0)] + [box((9.8, CH - .3, .16), (0, F1 + (CH - .3) / 2, ZB), 'ochre', bevel=0)] + [box((10, .05, 5.3), (0, F1 + CH + .10, -.6), W, bevel=0, grain='x'), box((10, .16, .12), (0, F1 + CH - .42, ZW), W, bevel=.01, grain='x')]
    for a, b in zip(XC, XC[1:]):
        k = 4 if b - a > 2 else 2; w = (b - a - .32) / k
        for i in range(k):
            x = a + .16 + w * i
            # The two in the middle stand open.
            if k == 4 and i == 1: p += lattice(w, 2.72, x, F1 + .02, ZW, 86)
            elif k == 4 and i == 2: p += lattice(w, 2.72, x + w, F1 + .02, ZW, 93)
            else: p += lattice(w, 2.72, x, F1 + .02, ZW)
    p += plaque('大雄寶殿', 2.05, .62, F1 + CH - .12, ZF + .26, 14)
    for s in (-1, 1): p += [box((.27, 2.05, .035), (s * 1.4, F1 + 1.82, ZF + .185), W, bevel=0, grain='y')]; p += words('山靜松聲遠' if s > 0 else '湖平月色寬', .27, 'gilt', placed(s * 1.4, F1 + 1.82, ZF + .205), down=True)
    p += [box((2.6, .09, .75), (0, F1 + .98, -.7), P, bevel=.012, grain='x'), box((2.4, .93, .55), (0, F1 + .47, -.7), 'linen-rust', bevel=.01), box((3.2, .85, 1.5), (0, F1 + .42, -2.1), W, bevel=.015, grain='x')]
    for s in (-1, 1): p += [lathe([(0, 0), (.07, 0), (.03, .05), (.025, .16), (.06, .19), (0, .19)], (s * .95, F1 + 1.02, -.7), 'brass', segs=16), lathe([(0, 0), (.026, 0), (.024, .16), (0, .165)], (s * .95, F1 + 1.21, -.7), 'wax', segs=10), lathe([(0, 0), (.012, .015), (0, .055)], (s * .95, F1 + 1.39, -.7), 'lamp@temple', segs=8)]; lamp('temple', m, s * .95, F1 + 1.50, -.62, 9, .03); p += cased('temple', m, s * 1.7, F1 + 2.35, .8, 16, 1.1)
    p += [lathe([(0, 0), (.13, 0), (.16, .08), (.13, .15), (.10, .15), (.11, .08), (0, .06)], (0, F1 + 1.02, -.62), 'bronze', segs=20), box((.62, .10, .62), (0, F1 + .07, .75), 'linen-rust', bevel=.04, seg=2)]
    p += set_down(figure(), placed(0, F1 + 1.10, -2.05) @ Matrix.Scale(1.12, 4)) + [lathe([(0, 0), (.62, 0), (.70, .05), (.52, .12), (.62, .22), (.72, .27), (0, .27)], (0, F1 + .84, -2.05), 'gilt', segs=32), lathe([(0, 0), (.78, 0), (.80, .02), (.78, .045), (0, .03)], (0, F1 + 1.95, -2.62), 'gilt', segs=36, rot=(90, 0, 0))]
    return set_down(p, m), set_down(roof(6.75, 5.0, F1 + CH + .22, 3.5, g=2.0, lift=.55, corner=2.8, wall_in=1.7, ridge=.52), m)


def bell():
    m = placed(T['bell'][0], TY, T['bell'][1]); p = [box((3.1, .30, 3.1), (0, .13, 0), ST, bevel=.02)]
    for x in (-1.05, 1.05):
        for z in (-1.05, 1.05): p += [tube([(x, .28, z), (x, 2.95, z)], [.10, .092], P, segs=12), lathe([(0, 0), (.16, 0), (.17, .05), (.13, .10), (0, .10)], (x, .28, z), ST, segs=12)]
    for s in (-1.05, 1.05): p += [box((2.6, .20, .13), (0, 2.86, s), W, bevel=.012, grain='x'), box((.13, .20, 2.6), (s, 2.70, 0), W, bevel=.012, grain='z')]
    p += [box((2.3, .20, .20), (0, 2.80, 0), W, bevel=.014, grain='x'), lathe([(0, 1.02), (.10, 1.01), (.24, .96), (.33, .84), (.365, .60), (.385, .30), (.43, .04), (.45, 0), (.41, 0), (.35, .30), (.32, .6), (.2, .86), (0, .9)], (0, 1.42, 0), 'bronze', segs=40), tube([(-.10, 2.42, 0), (-.08, 2.56, 0), (.08, 2.56, 0), (.10, 2.42, 0)], .035, 'bronze', segs=8), tube([(0, 2.55, 0), (0, 2.75, 0)], .03, 'black-metal', segs=6)]
    for h, a in ((1.55, .444), (1.86, .398), (2.12, .375), (2.28, .345)): p.append(lathe([(a - .02, 0), (a + .008, .004), (a + .008, .022), (a - .02, .026)], (0, h, 0), 'bronze', segs=40))
    return set_down(p + roof(2.15, 2.15, 2.96, 1.75, g=9, lift=.42, corner=1.4, small=.85, wall_in=1.0) + ceiling(1.10, 1.10, 3.02, 3.52), m)


def striker():
    """The log on two cords that sounds the bell: an object of its own, turned about the beam it hangs from."""
    o = join('temple-striker', [tube([(.62, -1.14, .0), (1.75, -1.14, .0)], .065, 'log-bark', segs=12), tube([(.85, -1.14, 0), (.80, 0, 0)], .010, 'cord', segs=5), tube([(1.5, -1.14, 0), (1.05, 0, 0)], .010, 'cord', segs=5)]); o.location = V(T['bell'][0], TY + 2.80, T['bell'][1]); return o


def monk_house():
    (x, z) = T['monkHouse']; m = placed(x, TY, z, math.pi / 2); a, b = 3.1, 1.45; p = [box((2 * a + .5, .28, 2 * b + 1.5), (0, .12, .3), ST, bevel=.015)]
    for x in (-a, -a / 3, a / 3, a): p += [box((.14, 2.5, .14), (x, .26 + 1.25, z), P, bevel=.008, grain='y') for z in (b, -b)]
    p += [box((2 * a, 2.3, .12), (0, .26 + 1.15, -b), 'ochre', bevel=0)] + [box((.12, 2.3, 2 * b), (x, .26 + 1.15, 0), 'ochre', bevel=0) for x in (-a, a)] + [beam((-a - .3, 2.72, z), (a + .3, 2.72, z), .13, .18, W) for z in (-b, b)]
    for i in range(3):
        x0 = -a + 2 * a / 3 * i + .07; w = (2 * a / 3 - .14) / 2
        if i == 1: p += lattice(w, 2.25, x0, .28, b - .02) + lattice(w, 2.25, x0 + w, .28, b - .02)
        else: p += [box((2 * w, .95, .12), (x0 + w, .26 + .47, b), 'ochre', bevel=0)] + lattice(w, 1.36, x0, 1.21, b - .02, solid=.02) + lattice(w, 1.36, x0 + w, 1.21, b - .02, solid=.02)
    p += [box((2 * a, .46, .06), (0, 2.73, z), W, bevel=0, grain='x') for z in (b - .02, -b + .02)]
    p += cased('temple', m, 0, 2.2, b + .5, 10, .85); return set_down(p + roof(a + .55, b + 1.0, 2.52, 1.25, g=0, lift=.12, corner=1.2, small=.85, wall_in=.9), m)


def things():
    bz = T['burnerZ']; p = [lathe([(0, 0), (.62, 0), (.62, .16), (.52, .22), (0, .22)], (TX, TY, bz), ST, segs=8), lathe([(0, .22), (.30, .24), (.43, .36), (.47, .52), (.42, .66), (.45, .72), (.50, .73), (.50, .78), (.40, .78), (.38, .70), (0, .68)], (TX, TY + .22, bz), 'bronze', segs=32)]
    for i in range(3): a = i * 2.094 + .5; p.append(tube([(TX + k * math.cos(a), TY + h, bz + k * math.sin(a)) for k, h in ((.28, .22), (.34, .42), (.28, .60))], [.05, .06, .09], 'bronze', segs=8))
    for s in (-1, 1): p.append(tube([(TX + s * k, TY + h, bz) for k, h in ((.44, .88), (.60, .95), (.60, 1.16), (.47, 1.20))], .035, 'bronze', segs=8))
    for x in (TX - 2.6, TX + 2.6): p += stone_lantern('temple', x, -88.0, 1.1, TY, 14)
    for x in (TX - 4.6, TX + 4.6): p += [lathe([(0, 0), (.26, 0), (.36, .16), (.38, .40), (.42, .43), (.42, .47), (.35, .47), (.33, .40), (0, .38)], (x, TY, -88.3), 'ceramic-dark', segs=24)]
    x0, z0, x1, z1 = T['bed']; p += [box((x1 - x0, .30, .10), ((x0 + x1) / 2, TY + .12, z), 'old-stone', bevel=.02) for z in (z0, z1)] + [box((.10, .30, z1 - z0), (x, TY + .12, (z0 + z1) / 2), 'old-stone', bevel=.02) for x in (x0, x1)] + [box((x1 - x0 - .1, .22, z1 - z0 - .1), ((x0 + x1) / 2, TY + .10, (z0 + z1) / 2), 'soil', bevel=0)]
    p += [lathe([(0, 0), (.30, 0), (.42, .25), (.42, .55), (.34, .72), (.36, .75), (.30, .75), (.30, .62), (0, .62)], (T['jar'][0], TY, T['jar'][1]), 'terracotta', segs=24)]
    for s in (-1, 1): p.append(lathe([(0, 0), (.15, 0), (.22, .22), (.24, .34), (.20, .34), (.19, .28), (0, .28)], (TX + s * 2.9, TY, -77.4), 'terracotta', segs=20))
    gx, gz = T['ginkgo']
    for i in range(20): a = 6.28318 * i / 20; p.append(chunk((.38, .30, .24), (gx + 1.25 * math.cos(a), TY + .10, gz + 1.25 * math.sin(a)), (-math.sin(a), 0, math.cos(a)), r, 'old-stone'))
    # A bench of stone under it, where one can look out over the lake.
    p += [box((1.5, .10, .42), (WEST + 3.0, TY + .44, FR - 1.3), ST, bevel=.02, grain='x')] + [box((.16, .40, .36), (WEST + 3.0 + s * .55, TY + .20, FR - 1.3), 'old-stone', bevel=.02) for s in (-1, 1)]
    return p + [lathe([(0, .17), (.7, .15), (1.16, .10), (1.18, 0)], (gx, TY, gz), 'soil', segs=24)]


def build():
    inner, tiles = hall()
    return [join('temple-court', court() + rail()), join('temple-walls', walls()), join('temple-gate', gate()), join('temple-hall', inner), join('temple-hall-roof', tiles), join('temple-bell', bell()), join('temple-house', monk_house()), join('temple-things', things()), striker()]
