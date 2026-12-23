"""The bare evening and morning air: Blender's own model of scattered sunlight, for scenes with `air` in layout/scenes.json.
blender -b -P blender/sky_air.py [-- scene ...]   -> build/air/<sky>.hdr   (scripts/prepare_sky.py lays clouds over it)"""
import sys; sys.path.insert(0, __file__.replace('\\', '/').rsplit('/', 1)[0])
from lib import *

SCENES = json.load(open(path('layout/scenes.json')))
wanted = sys.argv[sys.argv.index('--') + 1:] if '--' in sys.argv else [k for k, c in SCENES.items() if 'air' in c]
s = reset()
w = bpy.data.worlds.new('Air'); w.use_nodes = True; s.world = w
sky = w.node_tree.nodes.new('ShaderNodeTexSky'); w.node_tree.links.new(sky.outputs[0], w.node_tree.nodes['Background'].inputs[0])
sky.sky_type = 'MULTIPLE_SCATTERING'; sky.sun_disc = False; sky.altitude = 300
cam = bpy.data.objects.new('Cam', bpy.data.cameras.new('Cam')); s.collection.objects.link(cam); s.camera = cam
cam.data.type = 'PANO'; cam.data.panorama_type = 'EQUIRECTANGULAR'; cam.rotation_euler = (math.radians(90), 0, 0)
s.cycles.samples = 4; s.cycles.use_denoising = False
s.render.resolution_x, s.render.resolution_y = 2048, 1024
s.view_settings.view_transform = 'Raw'; s.render.image_settings.file_format = 'HDR'
os.makedirs(path('build/air'), exist_ok=True)
for k in wanted:
    c = SCENES[k]; air = c['air']
    sky.sun_elevation = math.radians(c['sun']['elevationDeg'] if 'sunAt' not in air else air['sunAt'])
    sky.air_density, sky.aerosol_density, sky.ozone_density = air.get('air', 1), air.get('dust', 1), air.get('ozone', 1)
    s.render.filepath = path('build/air', f"{c['sky']}.hdr"); bpy.ops.render.render(write_still=True)
