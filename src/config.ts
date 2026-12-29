export const PLAYER = {
  walkSpeed: 2.1, runSpeed: 4.6, gravity: -18, eyeHeight: 1.5,
  /** How high the feet get in a jump: enough for one step twice as high as usual. In the air one still gets over an edge this much higher, and turns only slowly. */
  jumpHeight: 0.45, airStep: 0.14, airTime: 0.7,
  /** Squatting: how high the eyes are, how fast one creeps, half the straight part of the capsule. */
  crouchEye: 0.95, crouchSpeed: 0.9, crouchHalfHeight: 0.3,
  accelTime: 0.24, decelTime: 0.22, lookSmooth: 0.04,
  capsuleRadius: 0.25, capsuleHalfHeight: 0.6, stepHeight: 0.25, maxSlopeDeg: 40,
  mouseSensitivity: 0.002, pitchLimitDeg: 85, fovDeg: 65, fallResetY: -20,
};
export const INTERACT = { reach: 2.4, occlusionSlack: 0.12, highlightColor: 0xffc070, highlightIntensity: 0.22 };
export const DOOR = { swingSeconds: 0.9, slideSeconds: 1.4, openAngle: 1.55, leafThickness: 0.045, closeClearance: 0.75 };
export const FRAME = { maxDt: 0.1 };
/** Indoors: per room, in src/world/rooms.ts. Each scene in layout/scenes.json shifts both.
 *  `window`: how much brighter the outdoors looks from a room than from outside. */
export const EXPOSURE = { outside: 1, window: 1.5, night: 0.7, seconds: 0.7 };
