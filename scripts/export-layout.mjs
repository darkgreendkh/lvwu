// Writes the expanded layout (the same one the game collides with) for the Blender scripts.
import { mkdir, writeFile } from 'node:fs/promises';
import { createServer } from 'vite';

const vite = await createServer({ server: { middlewareMode: true, ws: false, watch: null }, appType: 'custom', logLevel: 'error', optimizeDeps: { noDiscovery: true } });
const { expandHouse } = await vite.ssrLoadModule('/src/layout/house.ts');
const g = await vite.ssrLoadModule('/src/layout/grounds.ts');
const { treeSpots } = await vite.ssrLoadModule('/src/layout/trees.ts');
const { creeper } = await vite.ssrLoadModule('/src/layout/creeper.ts');
const { border } = await vite.ssrLoadModule('/src/layout/border.ts');
const hill = await vite.ssrLoadModule('/src/layout/hill.ts');
const { bamboo } = await vite.ssrLoadModule('/src/layout/bamboo.ts');
const { wisteria, BLOOM, FOLIAGE } = await vite.ssrLoadModule('/src/layout/wisteria.ts');

const [cx, cz] = g.GROUNDS.play.center;
const n = 201;
const size = 100;
const heights = [];
for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) {
  heights.push(+g.groundHeight(cx - size / 2 + (i * size) / (n - 1), cz - size / 2 + (j * size) / (n - 1)).toFixed(4));
}
// The hill behind the gate, a square of its own.
const hillCentre = [cx, hill.HILL.field.z0 + size / 2]; const hillHeights = [];
for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) hillHeights.push(+g.groundHeight(cx - size / 2 + (i * size) / (n - 1), hillCentre[1] - size / 2 + (j * size) / (n - 1)).toFixed(4));
// The land about the court as it was before: what scripts/shape_court.py lays it into.
if (process.argv.includes('bare')) { const c = { x0: -19, z0: -36, step: 0.5, nx: 77, nz: 60 }; await mkdir('build', { recursive: true }); await writeFile('build/bare.json', JSON.stringify({ ...c, heights: Array.from({ length: c.nx * c.nz }, (_, k) => +g.bareHeight(c.x0 + c.step * (k % c.nx), c.z0 + c.step * Math.floor(k / c.nx)).toFixed(4)), main: hill.TRAILS.main.points })); await vite.close(); console.log('build/bare.json'); process.exit(); }
const fine = (_, v) => (typeof v === 'number' ? +v.toFixed(4) : v);
await mkdir('build', { recursive: true });
await writeFile('build/layout.json', JSON.stringify({
  house: expandHouse(), decks: g.groundSolids(), waterY: g.WATER_Y, shoreline: g.SHORELINE,
  ground: { center: [cx, cz], size, samples: n, heights }, trees: treeSpots(),
  hill: { center: hillCentre, size, samples: n, heights: hillHeights }, hillLanterns: hill.LANTERNS.map((l) => ({ ...l, y: g.groundHeight(l.x, l.z) })), hillSolids: hill.hillSolids(),
  hillWays: Object.entries(hill.TRAILS).map(([name, t]) => [t.points.map(([x, z]) => [x, z]), { main: 0.62, tea: 0.42, spring: 0.42, hut: 0.4, stair: 1.95 }[name]]), bamboo: JSON.parse(JSON.stringify(bamboo(), fine)), border: border(), creeper: JSON.parse(JSON.stringify(creeper(), fine)), wisteria: JSON.parse(JSON.stringify({ ...wisteria(), bloom: BLOOM, foliage: FOLIAGE }, fine)),
}));
await vite.close();
console.log('build/layout.json');
