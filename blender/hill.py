"""Behind the gate, up to the temple's door: rough steps up the bank, flags through the bamboo, the hot spring and the long stairs; the tea house by its pond and the hut one changes in are blender/huts.py. Light-map group `tea`.
Places come from layout/hill.json, as in src/layout/hill.ts; what grows, the water and the rocks round it are drawn by the page."""
from hillkit import *
from huts import hut, ladle, tea_house

r = random.Random(5)
SPRING = HILL['spring']
main, to_tea, to_spring, to_hut = (smooth_line(HILL[k], 24) for k in ('main', 'toTea', 'toSpring', 'toHut'))


def bank():
    """Broad rough steps, two stones each."""
    p, rise = [], 0.98
    for i in range(2, len(main) - 1):
        x, z, y = main[i]
        if y < rise + .165: continue
        if y > HILL['bank']: break
        d = Vector((main[i + 1][0] - x, 0, main[i + 1][1] - z)).normalized(); rise = y; s = Vector((-d.z, 0, d.x)); w = r.uniform(1.30, 1.62); c = Vector((x, 0, z)) + d * .20 + s * r.uniform(-.07, .07); a = r.uniform(.40, .58)
        for w_, off in ((w * a - .02, -w * (1 - a) / 2), (w * (1 - a) - .02, w * a / 2)): p.append(chunk((w_, .30, r.uniform(.49, .53)), (c.x + s.x * off, y - .13, c.z + s.z * off), s, r, 'old-stone'))
    return p


def paths():
    i0 = next(i for i, q_ in enumerate(main) if q_[2] > 6.1); p = flags([(a[0], a[1]) for a in main[i0::14]] + [(-6.0, -49.2)], 1.25, .46, 3)
    return p + flags([(a[0], a[1]) for a in to_tea[18:-6:12]], .85, .46, 5) + flags([(a[0], a[1]) for a in to_spring[14::12]], .85, .46, 7) + flags([(a[0], a[1]) for a in to_hut[4:-8:12]], .80, .44, 9)


def stair():
    p = []; X = HILL['stair']['x']; half = HILL['stair']['half']
    for z0, z1, y0, y1 in HILL['flights']:
        n = round((y1 - y0) / HILL['stair']['rise']); L_ = (z0 - z1) / n; h = (y1 - y0) / n
        for i in range(n):
            x0 = -half
            for w in r.choice(((1.1, .9, 1.0), (.8, 1.3, .9), (1.25, 1.75), (1.6, 1.4))): p.append(box((w - .008, h + .10, L_ + .04), (X + x0 + w / 2, y0 + h * (i + 1) - (h + .10) / 2 + r.uniform(-.005, .005), z0 - L_ * (i + .5)), ST, bevel=.014, grain='x')); x0 += w
        for s in (-1, 1): p.append(beam((X + s * 1.72, y0, z0 + .20), (X + s * 1.72, y1, z1), .40, .42, ST, .05))
    for (_, za, _, y), (zb, *_) in zip(HILL['flights'], HILL['flights'][1:]):
        k = round((za - zb) / .8); d = (za - zb) / k
        for i in range(k):
            for j in range(4): p.append(box((.93, .2, d - .012), (X - 1.42 + .95 * j, y - .092 + r.uniform(-.004, .004), za - d * (i + .5)), ST, bevel=.012, grain='x'))
    return p


def basin():
    """Water runs from a bamboo spout into a bowl of stone."""
    x, z = 4.1, -33.35; y = ground(x, z)
    return [lathe([(0, 0), (.30, 0), (.36, .10), (.37, .34), (.33, .36), (.28, .34), (.24, .22), (0, .20)], (x, y - .05, z), 'old-stone', segs=20), tube([(x - .75, y + .72, z + .1), (x - .02, y + .60, z)], .030, 'bamboo-pole', segs=8), tube([(x - .62, y - .1, z + .08), (x - .62, y + .86, z + .08)], .034, 'bamboo-pole', segs=8)] + ladle((x + .10, y + .315, z + .16), (x + .44, y + .36, z - .14))


def spring():
    x0, z0 = SPRING['at'][0] + 5.35, SPRING['at'][1] + .5; Y = SPRING['y']; p = []
    p += one_light([box((.155, .05, 2.1), (x0 - .95 + i * .162, Y + .33, z0), 'teak', bevel=0, grain='z') for i in range(9)], (x0 - 1.03, Y + .36, z0 + 1.05), (1.46, 0, 0), (0, 0, -2.1))
    for z in (z0 - .8, z0 + .8): p.append(box((1.4, .12, .10), (x0 - .3, Y + .25, z), W, bevel=0, grain='x'))
    p += [box((.09, .5, .09), (x0 + a, Y + .06, z0 + b), W, bevel=0) for a in (-.95, .32) for b in (-.95, .95)]
    for i in range(2): p.append(chunk((1.0, .16, .42), (SPRING['at'][0] + 3.95 - .32 * i, Y + .10 - .20 * i, z0 - .1), (0, 0, 1), r, 'old-stone'))
    f = Y + .355; bucket = [lathe([(0, .02), (.11, .02), (.12, .17), (.132, .17), (.122, 0), (0, 0)], (x0 - .55, f, z0 - .72), 'teak', segs=20)] + [lathe([(a, y), (a + .004, y), (a + .005, y + .013), (a + .001, y + .013)], (x0 - .55, f, z0 - .72), 'copper', segs=20) for a, y in ((.1265, .045), (.1295, .125))]
    return p + bucket + [box((.40, .055, .26), (x0 + .05, f + .03, z0 - .70), 'towel', bevel=.022, seg=2), box((.38, .055, .25), (x0 + .05, f + .085, z0 - .70), 'towel', bevel=.022, seg=2), box((.30, .02, .20), (x0 - .55, f + .01, z0 + .72), 'walnut', bevel=0), lathe([(0, 0), (.028, 0), (.034, .06), (.018, .10), (.018, .12), (0, .12)], (x0 - .60, f + .02, z0 + .72), 'celadon', segs=14), lathe([(0, 0), (.016, 0), (.024, .03), (.021, .03), (0, .008)], (x0 - .49, f + .02, z0 + .74), 'celadon', segs=12)]


def loose():
    """What moves when one makes tea: kettle, pot and cups, each about its own foot; public/assets/house/tea-things.glb."""
    kettle = join('hill-kettle', [lathe([(0, 0), (.085, .01), (.125, .07), (.12, .13), (.07, .17), (.05, .175), (.05, .185), (0, .20)], (0, 0, 0), 'black-metal', segs=28), lathe([(0, 0), (.010, .004), (.012, .014), (0, .020)], (0, .198, 0), 'bronze', segs=12), tube([(.105, .09, 0), (.155, .12, 0), (.175, .165, 0)], [.018, .013, .010], 'black-metal', segs=10), tube([(-.10, .14, 0), (-.11, .29, 0), (0, .34, 0), (.11, .29, 0), (.10, .14, 0)], .006, 'black-metal', segs=8, smooth_path=4)])
    pot_ = join('hill-pot', [lathe([(0, 0), (.045, 0), (.072, .03), (.075, .055), (.05, .085), (.028, .092), (0, .10)], (0, 0, 0), 'clay', segs=28), tube([(.07, .045, 0), (.11, .06, 0), (.135, .092, 0)], [.011, .008, .006], 'clay', segs=8), tube([(-.07, .075, 0), (-.115, .07, 0), (-.115, .035, 0), (-.07, .022, 0)], .006, 'clay', segs=8, smooth_path=3), lathe([(0, 0), (.012, .004), (.010, .014), (0, .016)], (0, .10, 0), 'clay', segs=12)])
    cup = join('hill-cup', [lathe([(0, .004), (.018, 0), (.030, .02), (.034, .04), (.031, .04), (.027, .02), (0, .012)], (0, 0, 0), 'celadon', segs=22)]); return [kettle, pot_, cup]


def build():
    house, tiles = tea_house(); shed, tiles_ = hut()
    stones = []
    for q_ in LAYOUT['hillLanterns']: stones += stone_lantern('tea', q_['x'], q_['z'], q_['s'], watts=8 if q_['s'] < .7 else 14)
    return [join('hill-ways', bank() + paths()), join('hill-stair', stair()), join('hill-tea', house + basin()), join('hill-tea-roof', tiles), join('hill-spring', spring() + shed), join('hill-hut-roof', tiles_), join('hill-lanterns', stones)]
