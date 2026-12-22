// Writes the expanded layout (the same one the game collides with) for the Blender scripts.
import { mkdir, writeFile } from 'node:fs/promises';
import { createServer } from 'vite';

const vite = await createServer({ server: { middlewareMode: true, ws: false, watch: null }, appType: 'custom', logLevel: 'error', optimizeDeps: { noDiscovery: true } });
const { expandHouse } = await vite.ssrLoadModule('/src/layout/house.ts');
const g = await vite.ssrLoadModule('/src/layout/grounds.ts');
const { treeSpots } = await vite.ssrLoadModule('/src/layout/trees.ts');
const { SUN } = await vite.ssrLoadModule('/src/config.ts');

const [cx, cz] = g.GROUNDS.play.center;
const n = 201;
const size = 100;
const heights = [];
for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) {
  heights.push(+g.groundHeight(cx - size / 2 + (i * size) / (n - 1), cz - size / 2 + (j * size) / (n - 1)).toFixed(4));
}
await mkdir('build', { recursive: true });
await writeFile('build/layout.json', JSON.stringify({
  house: expandHouse(), decks: g.groundSolids(), sun: SUN, waterY: g.WATER_Y,
  ground: { center: [cx, cz], size, samples: n, heights }, trees: treeSpots(),
}));
await vite.close();
console.log('build/layout.json');
