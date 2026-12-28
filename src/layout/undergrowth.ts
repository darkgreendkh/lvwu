import { glasshouseDistance, stoneDistance } from './glasshouse';
import { GROUNDS, JETTY, WATER_Y, beach, groundHeight, headland, houseDistance, pathMask, shoreDistance, shorePoint } from './grounds';
import data from '../../layout/house.json';
import { builtDistance } from './porch';
import { HILL, HILL_FROM, POND, SPRING, TRAILS, hillBuilt, inGrove, onTemple, onWay, trailAway, underfoot } from './hill';
import { chance, treeSpots } from './trees';

export type PlantKind = 'shrub-a' | 'shrub-b' | 'fern' | 'reed' | 'rock-0' | 'rock-1' | 'rock-2' | 'log' | 'flower-0' | 'flower-1' | 'flower-2';
export interface PlantSpot { kind: PlantKind; x: number; z: number; scale: number; yaw: number; /** There only in spring. */ spring?: true; /** Set where someone would have planted it, not where it would seed itself. */ byHand?: true }

const [PX, PZ] = GROUNDS.play.center;
/** Rocks this big (radius, metres) stop the player. */
export const SOLID_ROCK = 0.3;
/** Radius of a rock model at scale 1. */
export const ROCK_RADIUS = 0.5;

let laidOut: readonly PlantSpot[] | null = null;
/** Everything that grows or lies between the trees. Nothing on paths, by the house or the glasshouse, or on the jetty. Worked out once: it takes a tenth of a second. */
export function undergrowth(): readonly PlantSpot[] { return laidOut ??= layOut(); }

function layOut(): PlantSpot[] {
  const out: PlantSpot[] = [];
  const trees = treeSpots().filter((t) => Math.hypot(t.x - PX, t.z - PZ) < 62);
  const treeGap = (x: number, z: number): number => trees.reduce((m, t) => Math.min(m, Math.hypot(t.x - x, t.z - z)), 99);
  const onPath = (x: number, z: number, r: number): boolean => [[0, 0], [r, 0], [-r, 0], [0, r], [0, -r]].some(([a, b]) => pathMask(x + a, z + b) > 0);
  const byJetty = (x: number, z: number): boolean => x > JETTY.x0 - 1.2 && x < JETTY.x1 + 1.2 && z > JETTY.z0 - 1.5 && z < JETTY.z1 + 1;
  const put = (kind: PlantKind, x: number, z: number, scale: number, r: number, spring?: true): void => {
    if (houseDistance(x, z) < 1 + r || Math.min(glasshouseDistance(x, z), stoneDistance(x, z)) < 0.2 + r || builtDistance(x, z) < 0.1 + r || z < HILL_FROM && (hillBuilt(x, z) < 0.1 + r || underfoot(x, z, 0.35 + r) || inGrove(x, z)) || byJetty(x, z) || onPath(x, z, r)) return;
    out.push({ kind, x, z, scale, yaw: chance(x, z, 9) * Math.PI * 2, ...(spring && { spring }) });
  };

  // Ferns along the flagstones and about the gate, and the stones its walls run out against.
  const { ferns, rocks } = data.porch as unknown as Record<'ferns' | 'rocks', [number, number, number][]>; const set = (kind: PlantKind, [x, z, scale]: [number, number, number]): void => { out.push({ kind, x, z, scale, yaw: chance(x, z, 9) * Math.PI * 2, byHand: true }); };
  for (const f of ferns) set('fern', f); rocks.forEach((r, i) => set(`rock-${i % 3}` as PlantKind, r));

  // A loose grid with jitter covers the woods evenly without clumps on top of each other.
  const step = 2.1;
  for (let i = -30; i <= 30; i++) for (let j = -30; j <= 30; j++) {
    const x = PX + (i + chance(i, j, 1) * 0.9) * step;
    const z = PZ + (j + chance(i, j, 2) * 0.9) * step;
    const r = Math.hypot(x - PX, z - PZ);
    const d = shoreDistance(x, z);
    // On the far shores the bushes come down to the water; from the house the view stays open.
    if (r > 60 || d < (z > 26 ? 1.7 : 4.6)) continue;
    const near = treeGap(x, z);
    const pick = chance(i, j, 3);
    const size = 0.7 + 0.7 * chance(i, j, 4);
    // Along the edge of the walkable circle the bushes close up, so the invisible wall has a reason.
    const edge = r > GROUNDS.play.radius - 1.5 && r < GROUNDS.play.radius + 5;
    if (near < 0.7) continue;
    if (edge && pick < 0.72) put(pick < 0.36 ? 'shrub-a' : 'shrub-b', x, z, size * 1.25, 0.8);
    else if (near < 4 && houseDistance(x, z) > 7) {
      if (pick < 0.10) put('shrub-a', x, z, size, 0.8);
      else if (pick < 0.19) put('shrub-b', x, z, size, 0.8);
      else if (pick < 0.52) put('fern', x, z, size, 0.4);
      else if (pick < 0.56) put(`rock-${Math.floor(size * 7) % 3}` as PlantKind, x, z, size * 0.9, 0.7);
      else if (pick < 0.57) put('log', x, z, size, 1.8);
    }
  }
  onHill(put);
  // Stones round the pond and the spring, half in the water.
  for (const [i, x, z, s] of rimStones()) out.push({ kind: `rock-${i % 3}` as PlantKind, x, z, scale: s, yaw: chance(x, z, 9) * Math.PI * 2, byHand: true });
  for (let i = 0; i < 520; i++) {
    const along = chance(i, 1, 5); const a = along * Math.PI * 2;
    const [sx, sz] = shorePoint(along, 0);
    const [pebbly, rocky] = [beach(sx, sz), headland(sx, sz)];
    // Stones along the waterline: gathered in places on the beaches, boulders round the headland, hardly any where grass meets the water.
    const crowd = pebbly * 0.5 * (0.5 + 0.5 * Math.sin(a * 9 + 1.7)) + 0.95 * rocky + 0.06;
    if (chance(i, 2, 5) < crowd) {
      const [x, z] = shorePoint(along, rocky > 0.3 ? -0.9 + 1.7 * chance(i, 3, 5) : -0.7 + 1.7 * chance(i, 3, 5));
      put(`rock-${i % 3}` as PlantKind, x, z, 0.12 + 0.55 * chance(i, 4, 5) ** 3 + 1.5 * rocky * chance(i, 7, 5) ** 2, 0.3);
    }
    // Reeds in the shallows along the grassy banks, in beds with gaps between; the house keeps its open view.
    if (pebbly < 0.35 && rocky < 0.25 && Math.sin(a * 5 + 0.6) + 0.6 * Math.sin(a * 13 + 2) > -0.15) {
      const [x, z] = shorePoint(along, -0.15 - 1.5 * chance(i, 5, 5) ** 1.3);
      if (z > 24 || Math.abs(x) > 14) put('reed', x, z, 0.7 + 0.45 * chance(i, 6, 5), 0.2);
    }
    // A few single stones lie on the bottom.
    if (i % 9 === 0) { const [x, z] = shorePoint(along, -1.3 - 3 * chance(i, 8, 5)); put(`rock-${i % 3}` as PlantKind, x, z, 0.16 + 0.3 * chance(i, 9, 5), 0.3); }
  }
  for (let i = 0; i < 1500; i++) {
    const x = PX - 40 + 80 * chance(i, 1, 6);
    const z = PZ - 40 + 80 * chance(i, 2, 6);
    // Each flower keeps to its own patches of meadow.
    const kind = i % 3;
    const patch = Math.sin(x * 0.31 + kind * 2.1) * Math.cos(z * 0.27 + kind * 1.3) + 0.3 * Math.sin((x - z) * 0.6);
    if (patch < 0.15 || shoreDistance(x, z) < 1 || Math.hypot(x - PX, z - PZ) > 41 || treeGap(x, z) < 1.5) continue;
    put(`flower-${kind}` as PlantKind, x, z, 0.75 + 0.5 * chance(i, 3, 6), 0.35);
  }
  // Spring: the meadow in full flower, closer to the house and the path as well.
  for (let i = 0; i < 4200; i++) {
    const x = PX - 34 + 68 * chance(i, 1, 7); const z = PZ - 40 + 74 * chance(i, 2, 7);
    const kind = chance(i, 4, 7) < 0.45 ? 1 : i % 3;
    const patch = Math.sin(x * 0.37 + kind * 2.6 + 1) * Math.cos(z * 0.33 + kind * 1.9) + 0.35 * Math.sin((x + z) * 0.8);
    if (patch < 0.02 || shoreDistance(x, z) < 1 || Math.hypot(x - PX, z - PZ) > 41 || treeGap(x, z) < 1.2) continue;
    put(`flower-${kind}` as PlantKind, x, z, 0.75 + 0.55 * chance(i, 3, 7), 0.35, true);
  }
  return out;
}

/** Open toward the veranda at the pond, and at the spring where one gets in from the platform; there bigger ones stand at the back. */
function rimStones(): [i: number, x: number, z: number, scale: number][] {
  const out: [number, number, number, number][] = [];
  for (let i = 0; i < 36; i++) { const a = (i + 0.7 * chance(i, 1, 31)) / 36 * Math.PI * 2; if (Math.sin(a) < -0.86) continue; const p = 1.05 + 0.10 * chance(i, 2, 31); out.push([i, POND.at[0] + POND.r[0] * p * Math.cos(a), POND.at[1] + POND.r[1] * p * Math.sin(a), 0.42 + 0.75 * chance(i, 3, 31) ** 2]); }
  for (let i = 0; i < 34; i++) { const a = (i + 0.6 * chance(i, 4, 31)) / 34 * Math.PI * 2; if (Math.cos(a) > 0.92) continue; const p = 1.04 + 0.08 * chance(i, 5, 31); out.push([i + 1, SPRING.at[0] + SPRING.r[0] * p * Math.cos(a), SPRING.at[1] + SPRING.r[1] * p * Math.sin(a), Math.sin(a) < -0.45 ? 0.45 + 0.14 * chance(i, 6, 31) : 0.55 + 0.75 * chance(i, 6, 31) ** 1.5]); }
  for (let i = 0; i < 14; i++) { const a = Math.PI * (0.46 + 0.62 * (i + chance(i, 7, 31)) / 14); const p = 1.28 + 0.3 * chance(i, 8, 31); out.push([i, SPRING.at[0] + SPRING.r[0] * p * Math.cos(a), SPRING.at[1] + SPRING.r[1] * p * Math.sin(a), 0.9 + 1.0 * chance(i, 9, 31)]); }
  return out;
}

/** The woods behind the gate: ferns along the paths, bushes farther off, thick at the edge, where one gets no farther. */
function onHill(put: (kind: PlantKind, x: number, z: number, scale: number, r: number) => void): void {
  for (let i = 0; i < 3400; i++) {
    const x = -44 + 70 * chance(i, 1, 21); const z = -106 + 88 * chance(i, 2, 21);
    // The lake's side has laid out its own as far as this.
    if (Math.hypot(x - PX, z - PZ) < 60 && z > -34 || onTemple(x, z, 1)) continue;
    const e = Math.min(...(Object.keys(TRAILS) as (keyof typeof TRAILS)[]).map((n) => trailAway(n, x, z, 14))); const k = chance(i, 3, 21); const size = 0.65 + 0.5 * chance(i, 4, 21);
    if (e > 8 && k < 0.5) continue;
    const pick = chance(i, 5, 21); const fern = pick < (e < 5 ? 0.72 : 0.42);
    if (fern) put('fern', x, z, size, 0.3); else if (chance(i, 6, 21) < 0.55) put('shrub-a', x, z, size, 0.7); else if (chance(i, 6, 21) < 0.88) put('shrub-b', x, z, size, 0.7); else put(`rock-${i % 3}` as PlantKind, x, z, size * 1.05, 0.5);
  }
  for (const [kind, x, z, scale] of HILL.plants as unknown as [PlantKind, number, number, number][]) if (!onWay(x, z, 0.1)) put(kind, x, z, scale, -0.5);
}

export interface WeedSpot { x: number; z: number; /** Height in metres. */ tall: number; yaw: number }

/** Tufts of waterweed on the bottom, in loose beds, never up to the surface. Most stand in the shallow arm. */
export function waterweed(): WeedSpot[] {
  const out: WeedSpot[] = [];
  for (let i = 0; i < 2600; i++) {
    const x = -24 + 50 * chance(i, 1, 8); const z = 15 + 41 * chance(i, 2, 8);
    if (shoreDistance(x, z) > -1) continue;
    const deep = WATER_Y - groundHeight(x, z);
    const bed = Math.sin(x * 0.55 + 1.4) * Math.cos(z * 0.47 + 0.8) + 0.45 * Math.sin((x + z) * 0.9);
    if (deep < 0.45 || deep > 2 || beach(x, z) > 0.5 || bed < 0.42 || chance(i, 3, 8) > 0.55) continue;
    out.push({ x, z, tall: Math.min(0.75, deep * 0.72) * (0.55 + 0.45 * chance(i, 4, 8)), yaw: chance(i, 5, 8) * Math.PI * 2 });
  }
  return out;
}

/** The rocks that need a collision shape: centre on the ground and radius. */
export function solidRocks(): { x: number; y: number; z: number; r: number }[] {
  return undergrowth().filter((p) => p.kind.startsWith('rock') && p.scale * ROCK_RADIUS >= SOLID_ROCK && (Math.hypot(p.x - PX, p.z - PZ) < GROUNDS.play.radius + 1 || p.z < -14 && p.z > -76 && p.x > -40 && p.x < 22))
    .map((p) => ({ x: p.x, y: groundHeight(p.x, p.z), z: p.z, r: p.scale * ROCK_RADIUS * 0.9 }));
}
