"""The creeper on the outer walls, as the page grows it (src/layout/creeper.ts, by way of build/layout.json). It is only here to throw its shade into the
baked light: src/world/Creeper.ts draws it."""
from lib import *

RIM = np.array([(0, 0.02, 0), (0.53, 0.50, -0.06), (0.24, 0.60, -0.02), (0, 1, -0.05), (-0.24, 0.60, -0.02), (-0.53, 0.50, -0.06), (0, 0.42, 0.05)])
# Mean colour by season: the light that leaves throw back needs no more.
COLOR = {'spring': (0.115, 0.185, 0.038), 'summer': (0.060, 0.115, 0.028), 'autumn': (0.33, 0.065, 0.021)}


def leaves(plants):
    small = plants == 'spring'
    all_ = [l for l in LAYOUT['creeper']['leaves'] if not small or l['tip'] <= 0.75]
    at, out, down = (np.array([l[k] for l in all_], float) for k in ('at', 'out', 'down')); size = np.array([l['size'] for l in all_]) * (0.6 if small else 1) * 0.75      # more light finds its way past real leaves, which stir, than past these
    side = np.cross(down, out)
    v = (at[:, None] + size[:, None, None] * (RIM[None, :, :1] * side[:, None] + RIM[None, :, 1:2] * down[:, None] + RIM[None, :, 2:] * out[:, None])).reshape(-1, 3)
    f = [(7 * i + 6, 7 * i + k, 7 * i + (k + 1) % 6) for i in range(len(all_)) for k in range(6)]
    me = bpy.data.meshes.new('creeper-leaves'); me.from_pydata([V(*p) for p in v], [], f)
    MATS['creeper-leaf'] = {**MATS['leaf'], 'color': COLOR[plants]}; me.materials.append(material('creeper-leaf')); me.uv_layers.new(name='UVMap')
    o = bpy.data.objects.new('creeper-leaves', me); bpy.context.scene.collection.objects.link(o); return o


def build(plants):
    wood = [tube([tuple(p) for p in s['points']], list(np.linspace(s['radius'], s['radius'] * 0.35, len(s['points']))), 'vine', segs=5, caps=False) for s in LAYOUT['creeper']['shoots']]
    return [join('creeper-wood', wood)] + ([] if plants == 'winter' else [leaves(plants)])
