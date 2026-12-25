// Regenerates public/assets from the scripts and photo textures: `npm run assets [step ...]`.
// Needs Python 3 (numpy, opencv-python, Pillow, scipy) and Blender 5.2 at tools/blender, or its path in BLENDER.
import { spawnSync } from 'node:child_process';
import { existsSync, readFileSync } from 'node:fs';

const blender = process.env.BLENDER ?? 'tools/blender/blender.exe';
const blend = (script, ...args) => [blender, '-b', '--factory-startup', '--python-exit-code', '1', '-P', `blender/${script}.py`, '--', ...args];
const SCENES = JSON.parse(readFileSync('layout/scenes.json', 'utf8'));
const SEASONS = [...new Set(Object.values(SCENES).map((s) => s.plants))];
const PEOPLE = ['woman', 'man'];
const STEPS = {
  fetch: [['node', 'scripts/fetch-assets.mjs']],
  layout: [['node', 'scripts/export-layout.mjs']],
  textures: [['python', 'scripts/prepare_textures.py'], ['python', 'scripts/make_tiles.py'], ['python', 'scripts/make_ivy.py']],
  sky: [blend('sky_air'), ['python', 'scripts/prepare_sky.py']],
  // The radio's music, the kettle, the cat and the rest: reckoned, not recorded.
  sounds: [blend('sounds')],
  plants: [blend('plants', 'summer', 'models'), ...SEASONS.flatMap((s) => ['cards', 'far'].flatMap((k) => [blend('plants', s, k), ['python', 'scripts/pack_plants.py', s, k]]))],
  // The two who can walk here. Their clothes are left to settle first, which takes a few minutes.
  person: [['python', 'scripts/person_pictures.py'], ...PEOPLE.map((w) => blend('clothes', w, 'trousers', 'tee', 'knit', 'jumper', 'scarf')), blend('person', 'skeleton'), ...PEOPLE.map((w) => blend('person', w, 'pack')), ['python', 'scripts/motions.py']],
  // The first scene makes the models, so it has to come before the others. Nights only light them. What the lamps throw outside is shared by all nights.
  bake: [...Object.entries(SCENES).map(([s, { night }]) => blend('bake', s, '256', ...(night ? ['light'] : []))), blend('bake', 'fire', '256'), blend('bake', 'lamps', '384'), blend('bake', 'fridge', '2048'), blend('lanterns'), blend('extras'), blend('bake', 'glow', '192'), blend('bake', 'glow-snow', '192')],
};

const wanted = process.argv.slice(2);
const unknown = wanted.filter((s) => !(s in STEPS));
if (unknown.length) { console.error(`Unknown step ${unknown.join(', ')}; steps: ${Object.keys(STEPS).join(', ')}`); process.exit(1); }
const steps = wanted.length ? wanted : Object.keys(STEPS);
if (steps.some((s) => s === 'plants' || s === 'bake' || s === 'person') && !existsSync(blender)) { console.error(`Blender not found at ${blender}; set BLENDER to its path.`); process.exit(1); }
for (const s of steps) for (const [cmd, ...args] of STEPS[s]) {
  console.log(`\n== ${s}: ${args.find((a) => a.includes('/')) ?? cmd}`);
  const r = spawnSync(cmd, args, { stdio: 'inherit' });
  if (r.status !== 0) { console.error(`${s} failed`); process.exit(r.status ?? 1); }
}
