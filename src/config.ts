export const PLAYER = {
  walkSpeed: 1.5, runSpeed: 3.5, gravity: -18, eyeHeight: 1.62,
  accelTime: 0.24, decelTime: 0.22, lookSmooth: 0.04,
  capsuleRadius: 0.25, capsuleHalfHeight: 0.6, stepHeight: 0.25, maxSlopeDeg: 40,
  mouseSensitivity: 0.002, pitchLimitDeg: 85, fovDeg: 65, fallResetY: -20,
};
export const INTERACT = { reach: 2.4, occlusionSlack: 0.12, highlightColor: 0xffc070, highlightIntensity: 0.22 };
export const DOOR = { swingSeconds: 0.9, slideSeconds: 1.4, openAngle: 1.55, leafThickness: 0.045, closeClearance: 0.75 };
export const FRAME = { maxDt: 0.1 };
/** Toward the sun: south-west, 35 degrees up. */
export const SUN = { azimuthDeg: 225, elevationDeg: 35 };
/** Same numbers as blender/scene.py. */
export const SUNLIGHT = { color: [1, 0.93, 0.82] as [number, number, number], intensity: 8 };
/** Indoors: per room, in src/world/rooms.ts. */
export const EXPOSURE = { outside: 1, seconds: 0.7 };
