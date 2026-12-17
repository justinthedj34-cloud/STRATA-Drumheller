import type { EraId } from '../types/paleo';
import { ERAS } from '../data/drumhellerSpecies';

function hash2D(ix: number, iz: number, seed: number): number {
  let n = Math.imul(ix, 374761393) + Math.imul(iz, 668265263) + Math.imul(seed, 1442695041);
  n = (n ^ (n >>> 13)) | 0;
  n = Math.imul(n, 1274126177);
  return ((n ^ (n >>> 16)) >>> 0) / 4294967296;
}

function smoothstep(t: number): number {
  return t * t * (3 - 2 * t);
}

export function valueNoise2D(x: number, z: number, seed: number): number {
  const ix = Math.floor(x);
  const iz = Math.floor(z);
  const fx = smoothstep(x - ix);
  const fz = smoothstep(z - iz);

  const v00 = hash2D(ix, iz, seed);
  const v10 = hash2D(ix + 1, iz, seed);
  const v01 = hash2D(ix, iz + 1, seed);
  const v11 = hash2D(ix + 1, iz + 1, seed);

  const vx0 = v00 + (v10 - v00) * fx;
  const vx1 = v01 + (v11 - v01) * fx;
  return vx0 + (vx1 - vx0) * fz;
}

export function fbm2D(
  x: number,
  z: number,
  seed: number,
  octaves = 4,
): number {
  let total = 0;
  let amp = 0.5;
  let freq = 1;
  let norm = 0;
  for (let i = 0; i < octaves; i++) {
    total += valueNoise2D(x * freq, z * freq, seed + i * 31) * amp;
    norm += amp;
    amp *= 0.5;
    freq *= 2.02;
  }
  return total / norm;
}

const ERA_SEEDS: Record<EraId, number> = {
  drumheller_park: 1985, // Royal Tyrrell Museum opening year!
  horseshoe_canyon: 2071,
  morrison_jurassic: 1504,
  bearpaw_sea: 4450,
};

/**
 * Deterministic terrain elevation (meters) for each geological formation.
 */
export function getTerrainHeight(era: EraId, x: number, z: number): number {
  const seed = ERA_SEEDS[era];

  if (era === 'drumheller_park') {
    // Winding Red Deer River valley cutting near z ≈ -42 + meander
    const riverCenterZ = -40 + Math.sin(x * 0.022) * 22 + Math.cos(x * 0.009) * 14;
    const distRiver = Math.abs(z - riverCenterZ);

    // Base rolling badlands + terraced sedimentary plateaus
    const base = fbm2D(x * 0.011, z * 0.011, seed, 4);
    const detail = fbm2D(x * 0.045, z * 0.045, seed + 17, 3) - 0.5;

    // Terraced badlands strata step shaping
    let h = base * 22 - 4.5;
    const terrace = Math.floor(h / 3.5) * 3.5 + smoothstep((h % 3.5 + 3.5) % 3.5 / 3.5) * 3.5;
    h = h * 0.55 + terrace * 0.45 + detail * 1.4;

    // Carve smooth walkable Red Deer River valley
    if (distRiver < 34) {
      const t = smoothstep(distRiver / 34);
      const riverBedY = -6.2 + detail * 0.6;
      h = riverBedY + (h - riverBedY) * t;
    }

    // Sculpt the scenic Drumheller crash-site cliff plateau around (0, 0) overlooking the valley
    const distSpawn = Math.hypot(x, z);
    if (distSpawn < 24) {
      const plateauFactor = 1 - smoothstep(distSpawn / 24);
      const targetPlateau = 4.2 + detail * 0.35;
      h = h * (1 - plateauFactor) + targetPlateau * plateauFactor;
    }

    return h;
  }

  if (era === 'horseshoe_canyon') {
    // Mossy coastal hills, volcanic basalt ridges, tidal bayou channels
    const n1 = fbm2D(x * 0.012, z * 0.012, seed, 4);
    const ridge = 1 - Math.abs(fbm2D(x * 0.022, z * 0.022, seed + 53, 3) * 2 - 1);
    const channel = Math.abs(x + Math.sin(z * 0.025) * 28 - 32);
    let h = n1 * 18 + Math.pow(ridge, 2.2) * 9 - 5.5;
    if (channel < 24) {
      const t = smoothstep(channel / 24);
      h = -5.2 + (h + 5.2) * t;
    }
    const distSpawn = Math.hypot(x, z);
    if (distSpawn < 18) {
      const f = 1 - smoothstep(distSpawn / 18);
      h = h * (1 - f) + 2.5 * f;
    }
    return h;
  }

  if (era === 'morrison_jurassic') {
    // Broad sun-drenched braided river floodplain with low mesas
    const n1 = fbm2D(x * 0.01, z * 0.01, seed, 4);
    const n2 = fbm2D(x * 0.035, z * 0.035, seed + 99, 3) - 0.5;
    const river = Math.abs(z - Math.sin(x * 0.018) * 26 + 26);
    let h = n1 * 14 - 3.5 + n2 * 1.1;
    if (river < 28) {
      const t = smoothstep(river / 28);
      h = -5.6 + (h + 5.6) * t;
    }
    const distSpawn = Math.hypot(x, z);
    if (distSpawn < 18) {
      const f = 1 - smoothstep(distSpawn / 18);
      h = h * (1 - f) + 1.8 * f;
    }
    return h;
  }

  // bearpaw_sea: High water plane (waterLevel = 4.5) with coastal sandbars & deep reef basins
  const reef = fbm2D(x * 0.016, z * 0.016, seed, 4);
  const sandbar = fbm2D(x * 0.008, z * 0.008, seed + 41, 3);
  let h = (sandbar * 14 - 5.5) + (reef - 0.5) * 4.5;

  // Create a welcoming dry sandy coastal cay right around spawn (0, 0) dropping smoothly into clear reef water
  const distSpawn = Math.hypot(x, z);
  if (distSpawn < 26) {
    const island = 1 - smoothstep(distSpawn / 26);
    h = h * (1 - island) + 6.4 * island;
  } else if (distSpawn < 55) {
    // Surrounding reef lagoon guaranteed below water level for marine fauna
    const lagoon = Math.sin(((distSpawn - 26) / 29) * Math.PI);
    h -= lagoon * 5.2;
  }
  return h;
}

export function getTerrainSlope(era: EraId, x: number, z: number): number {
  const e = 1.2;
  const hL = getTerrainHeight(era, x - e, z);
  const hR = getTerrainHeight(era, x + e, z);
  const hD = getTerrainHeight(era, x, z - e);
  const hU = getTerrainHeight(era, x, z + e);
  const dx = (hR - hL) / (2 * e);
  const dz = (hU - hD) / (2 * e);
  return Math.hypot(dx, dz);
}

export function isUnderwater(era: EraId, x: number, z: number, margin = 0.6): boolean {
  return getTerrainHeight(era, x, z) < ERAS[era].waterLevel - margin;
}

export function isWalkableLand(era: EraId, x: number, z: number): boolean {
  const h = getTerrainHeight(era, x, z);
  if (h < ERAS[era].waterLevel + 0.35) return false;
  return getTerrainSlope(era, x, z) < 0.72;
}
