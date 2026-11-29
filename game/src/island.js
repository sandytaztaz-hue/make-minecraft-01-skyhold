// Builds the floating island as plain block data: a rolling grass cap over dirt and stone, a
// tapering rocky underside, a handful of trees, and twelve sunstones hidden in the rock. Nothing
// here touches three.js, so the whole shape can be generated and inspected without a renderer.

import { BLOCK } from './blocks.js';
import { fbm2, makeRng, valueNoise2 } from './random.js';

export const ISLAND_RADIUS = 15;
export const SUNSTONE_TOTAL = 12;

// Height of the grass surface at a column: gentle noise in the middle, dropping away quickly
// towards the rim so the island reads as a torn-out disc rather than a plateau.
function surfaceHeight(x, z, seed) {
  const distance = Math.hypot(x, z) / ISLAND_RADIUS;
  const rolling = fbm2(x * 0.2, z * 0.2, seed) - 0.5;
  const rimDrop = Math.pow(distance, 2.6) * 3.6;
  return Math.round(2.8 + rolling * 4.4 - rimDrop);
}

// How much rock hangs under the surface at a column: deep in the middle, thin at the edge.
function undersideDepth(x, z, seed) {
  const distance = Math.hypot(x, z) / ISLAND_RADIUS;
  const lumps = valueNoise2(x * 0.26 + 17, z * 0.26 - 9, seed) - 0.5;
  const taper = Math.pow(1 - distance, 0.85) * 11;
  return Math.max(2, Math.round(1.5 + taper + lumps * 2.5));
}

export function generateIsland(seed = 20261128) {
  const rng = makeRng(seed ^ 0x9e3779b9);
  const blocks = [];
  const lookup = new Map();
  const surface = new Map();

  const place = (x, y, z, type, depth = 0) => {
    const key = `${x},${y},${z}`;
    if (lookup.has(key)) return;
    const block = { x, y, z, type, depth };
    lookup.set(key, block);
    blocks.push(block);
  };

  for (let x = -ISLAND_RADIUS; x <= ISLAND_RADIUS; x += 1) {
    for (let z = -ISLAND_RADIUS; z <= ISLAND_RADIUS; z += 1) {
      const distance = Math.hypot(x, z);
      // The outline wobbles a little so the rim is ragged instead of a clean circle.
      const rim = ISLAND_RADIUS + (valueNoise2(x * 0.35 - 5, z * 0.35 + 3, seed) - 0.5) * 2.2;
      if (distance > rim) continue;

      const top = surfaceHeight(x, z, seed);
      const bottom = top - undersideDepth(x, z, seed);
      surface.set(`${x},${z}`, top);

      for (let y = bottom; y <= top; y += 1) {
        const depth = top - y;
        let type = BLOCK.STONE;
        if (depth === 0) type = BLOCK.GRASS;
        else if (depth <= 3) type = BLOCK.DIRT;
        place(x, y, z, type, depth);
      }
    }
  }

  growTrees(place, surface, rng, seed);
  const sunstones = hideSunstones(lookup, seed);

  const middleTop = surface.get('0,0') ?? surfaceHeight(0, 0, seed);
  const spawn = { x: 0.5, y: middleTop + 1, z: 0.5 };

  return {
    blocks,
    lookup,
    spawn,
    radius: ISLAND_RADIUS,
    seed,
    sunstones,
    sunstoneTotal: SUNSTONE_TOTAL,
  };
}

// Trunks and roundish leaf crowns, spread out and kept away from the spawn point.
function growTrees(place, surface, rng, seed) {
  const spots = [];
  const WANTED = 5;
  let tries = 0;

  while (spots.length < WANTED && tries < 200) {
    tries += 1;
    const angle = rng() * Math.PI * 2;
    const distance = 5.5 + rng() * 6.5;
    const x = Math.round(Math.cos(angle) * distance);
    const z = Math.round(Math.sin(angle) * distance);
    const top = surface.get(`${x},${z}`);
    if (top === undefined) continue;
    if (spots.some((spot) => Math.hypot(spot.x - x, spot.z - z) < 4.5)) continue;
    spots.push({ x, z, top });
  }

  for (const spot of spots) {
    const trunk = 4 + Math.floor(rng() * 3);
    for (let i = 1; i <= trunk; i += 1) {
      place(spot.x, spot.top + i, spot.z, BLOCK.WOOD);
    }

    const crownY = spot.top + trunk;
    for (let dx = -2; dx <= 2; dx += 1) {
      for (let dz = -2; dz <= 2; dz += 1) {
        for (let dy = -2; dy <= 2; dy += 1) {
          const reach = Math.sqrt((dx / 2.15) ** 2 + (dz / 2.15) ** 2 + (dy / 2.1) ** 2);
          if (reach > 1) continue;
          // Nibble at the shell so the crown looks leafy instead of like a solid ball.
          if (reach > 0.6 && valueNoise2(spot.x + dx * 3, spot.z + dz * 3, seed) < 0.34) continue;
          place(spot.x + dx, crownY + dy, spot.z + dz, BLOCK.LEAVES);
        }
      }
    }
  }
}

// Bury twelve sunstones in the rock, spread out so they are not all in one spot. Blocks are
// switched in place, so the terrain holes and tree layout stay exactly as generated.
function hideSunstones(lookup, seed) {
  const rng = makeRng(seed ^ 0x51ed270b);
  const candidates = [];
  for (const block of lookup.values()) {
    if (block.type === BLOCK.STONE && block.depth >= 2) candidates.push(block);
  }

  const chosen = [];
  const MIN_GAP = 4;
  let tries = 0;

  while (chosen.length < SUNSTONE_TOTAL && tries < 4000) {
    tries += 1;
    const candidate = candidates[Math.floor(rng() * candidates.length)];
    if (!candidate || candidate.type !== BLOCK.STONE) continue;
    if (chosen.some((gem) => Math.hypot(gem.x - candidate.x, gem.z - candidate.z) < MIN_GAP)) continue;
    candidate.type = BLOCK.SUNSTONE;
    chosen.push(candidate);
  }

  // On a very unlucky seed the gap rule can run out of room; fill the rest greedily.
  for (const candidate of candidates) {
    if (chosen.length >= SUNSTONE_TOTAL) break;
    if (candidate.type !== BLOCK.STONE) continue;
    if (chosen.includes(candidate)) continue;
    candidate.type = BLOCK.SUNSTONE;
    chosen.push(candidate);
  }

  return chosen.map((block) => ({ x: block.x, y: block.y, z: block.z }));
}
