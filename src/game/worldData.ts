import type { ClearingInfo } from './types';

export const WORLD_SIZE = 240;
export const WORLD_HALF = WORLD_SIZE / 2;
export const POND_CENTER = { x: -12, z: -8 };
export const POND_RADII = { rx: 19, rz: 15 };
export const START_POS = { x: 2.2, z: 22 };
export const START_YAW = 0.12; // Facing down the winding trail toward the pond clearing & rings

export function mulberry32(seed: number): () => number {
  let a = seed >>> 0;
  return function () {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export function hash2(x: number, y: number): number {
  let h = (Math.imul(x | 0, 374761393) + Math.imul(y | 0, 668265263)) | 0;
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
}

export function pondEdgeFactor(angle: number): number {
  return (
    1 +
    0.08 * Math.sin(3 * angle + 0.6) +
    0.045 * Math.sin(5 * angle + 1.8) +
    0.025 * Math.sin(8 * angle + 0.3)
  );
}

export function pondNormalizedDist(x: number, z: number): number {
  const dx = (x - POND_CENTER.x) / POND_RADII.rx;
  const dz = (z - POND_CENTER.z) / POND_RADII.rz;
  const ang = Math.atan2(dz, dx);
  return Math.sqrt(dx * dx + dz * dz) / pondEdgeFactor(ang);
}

// Main winding trail + 4 radiating forest paths
export function pathSignedDistance(x: number, z: number): number {
  // Primary S-curve trail leading straight past the pond into the sunlit woods
  const trailCenterX =
    Math.sin(z * 0.055) * 4.5 + Math.cos(z * 0.024) * 2.2 + 2.5;
  const trailHalfW = 2.6 + 0.6 * Math.sin(z * 0.09);
  const dMain =
    Math.abs(z) < 92 ? Math.abs(x - trailCenterX) - trailHalfW : 999;

  // Cross-paths branching toward birch grove & meadows
  const eastBranchZ = -18 + Math.sin(x * 0.08) * 3.8;
  const dEast =
    x > 2 && x < 72 ? Math.abs(z - eastBranchZ) - 2.2 : 999;

  const westBranchZ = 14 + Math.cos(x * 0.07) * 3.4;
  const dWest =
    x < -2 && x > -72 ? Math.abs(z - westBranchZ) - 2.1 : 999;

  return Math.min(dMain, dEast, dWest);
}

export function groundHeightAt(x: number, z: number): number {
  const pondN = pondNormalizedDist(x, z);
  const distFromCenter = Math.hypot(x, z);

  // Rolling forest floor undulation, flattened along the trail and near the pond
  const rawHills =
    Math.sin(x * 0.045) * Math.cos(z * 0.042) * 1.15 +
    Math.sin((x + z) * 0.026) * 0.85;
  const trailFlatten = Math.min(1, Math.max(0, (pathSignedDistance(x, z) + 1) / 8));
  let h = rawHills * trailFlatten * 0.65;

  // Gentle rise near outer forest rim
  if (distFromCenter > 68) {
    h += Math.pow((distFromCenter - 68) / 36, 1.45) * 3.8;
  }

  // Smooth pond depression with shallow banks & deeper center
  if (pondN < 1.25) {
    const t = Math.max(0, Math.min(1, (1.25 - pondN) / 0.55));
    const smooth = t * t * (3 - 2 * t);
    h = h * (1 - smooth) - smooth * 2.05;
  }

  return h;
}

export const INITIAL_CLEARINGS: ClearingInfo[] = [
  {
    id: 'pond',
    name: 'Pond Clearing',
    x: -2,
    z: -4,
    radius: 14,
    discovered: false,
  },
  {
    id: 'birch',
    name: 'Birch Hollow',
    x: 34,
    z: -20,
    radius: 13,
    discovered: false,
  },
  {
    id: 'sunlit',
    name: 'Sunlit Meadow',
    x: 4,
    z: -46,
    radius: 14,
    discovered: false,
  },
  {
    id: 'fern',
    name: 'Fern Arch',
    x: -38,
    z: 14,
    radius: 13,
    discovered: false,
  },
  {
    id: 'mossy',
    name: 'Mossy Crossing',
    x: 36,
    z: 28,
    radius: 13,
    discovered: false,
  },
  {
    id: 'oak',
    name: 'Ancient Oak Glade',
    x: -26,
    z: -44,
    radius: 14,
    discovered: false,
  },
];
