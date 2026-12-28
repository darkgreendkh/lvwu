export type Vec3 = [number, number, number];
export type LevelId = 'f1' | 'f2' | 'f3';

/** An upright box, turned `rotY` radians about Y. */
export interface Solid {
  id: string;
  kind: 'wall' | 'wall-exterior' | 'slab' | 'glass' | 'frame' | 'rail' | 'stone' | 'roof' | 'tread' | 'landing' | 'handrail' | 'furniture' | 'deck' | 'glasshouse';
  center: Vec3;
  size: Vec3;
  rotY: number;
  /** False: drawn but never blocks the player (stair treads: the ramp does that). */
  collide: boolean;
}

/** A sloped walking surface along Z: its top runs from (zLow, yLow) up to (zHigh, yHigh). */
export interface Ramp { id: string; x: [number, number]; zLow: number; yLow: number; zHigh: number; yHigh: number }

/** The rail beside one flight: its foot line along the step edges, as [y, z] points. */
export interface Handrail { x: number; points: [number, number][] }

export interface DoorSpec {
  id: string;
  name: string;
  /** `double`: two leaves that meet in the middle, hung on the outer face of the wall. */
  type: 'door' | 'slider' | 'double';
  /** Threshold centre at floor height. */
  center: Vec3;
  /** Unit vector along the wall, from the opening's start to its end. */
  along: [number, number];
  width: number;
  height: number;
  thickness: number;
  hinge: 'start' | 'end';
  /** Horizontal direction the leaf swings toward. */
  swing: [number, number];
  /** Radians each leaf opens, from the start of the opening; without it DOOR.openAngle. */
  open?: number[];
}

export interface PlacedItem {
  id: string;
  type: string;
  level: LevelId;
  /** Centre of the footprint, y at the bottom of the item. */
  base: Vec3;
  size: Vec3;
  rotY: number;
  solid: boolean | 'posts';
  lamp?: string;
}

export interface SeatPlace {
  id: string;
  position: Vec3;
  yaw: number;
  stand: Vec3;
  eyeOffset?: number;
}

export interface House {
  solids: Solid[];
  ramps: Ramp[];
  handrails: Handrail[];
  doors: DoorSpec[];
  furniture: PlacedItem[];
  seats: SeatPlace[];
  levels: Record<LevelId, number>;
}
