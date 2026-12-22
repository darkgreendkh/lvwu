"""Quick look: blender -P blender/preview.py -- <what> <view[,view]> [samples] [width] [scene]"""
import sys; sys.path.insert(0, __file__.rsplit('\\', 1)[0].rsplit('/', 1)[0])
from lib import *
import scene

args = sys.argv[sys.argv.index('--') + 1:]
if len(args) > 4: scene.NOW['scene'] = args[4]
s = reset()
scene.assemble(args[0].split('+'))
scene.render(args[1].split(','), int(args[2]) if len(args) > 2 else 64, int(args[3]) if len(args) > 3 else 1280)
