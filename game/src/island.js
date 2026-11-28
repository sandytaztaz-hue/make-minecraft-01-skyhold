// Generates one floating island: a round, gently rolling grass cap over dirt and stone that
// tapers to a thin rocky underside, with a few trees on top. Pure data in, pure data out: no
// three.js here, so the shape can be inspected and tested without a renderer.

import { BLOCK } from './blocks.js';
import { fbm2, makeRng, valueNoise2 } from './random.js';

export const ISLAND_RADIUS = 15;

// Layered terrain: grass on top, two or three dirt blocks beneath, stone below that, thinning
// towards the rim so the island hangs in the sky like a torn-out piece of land.
function surfaceHeight(x, z, seed) {
  const distance = Math.hypot(x, z) / ISLAND_RADIUS;
  const rolling = fbm2(x * 0.2, z * 0.2, seed) - 0.5; // -0.5 .. 0.5
  const rimDrop = Math.pow(distance, 2.6) * 3.6;
  return Math.round(2.8 + rolling * 4.4 - rimDrop);
}

function undersideDepth(x, z, seed) {
  const distance = Math.hypot(x, z) / ISLAND_RADIUS;
  const lumpy = valueNoise2(x * 0.26 + 17, z * 0.26 - 9, seed) - 0.5;
  const taper = Math.pow(1 - distance, 0.85) * 11;
  return Math.max(2, Math.round(1.5 + taper + lumpy * 2.5));
}

export function generateIsland(seed = 20261128) {
  const rng = makeRng(seed ^ 0x9e3779b9);
  const blocks = [];
  const lookup = new Map();
  const heights = new Map();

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
      // Ragged outline: the rim wobbles a little instead of being a perfect circle.
      const edge = ISLAND_RADIUS + (valueNoise2(x * 0.35 - 5, z * 0.35 + 3, seed) - 0.5) * 2.2;
      if (distance > edge) continue;

      const top = surfaceHeight(x, z, seed);
      const bottom = top - undersideDepth(x, z, seed);
      heights.set(`${x},${z}`, top);

      for (let y = bottom; y <= top; y += 1) {
        const depth = top - y;
        let type = BLOCK.STONE;
        if (depth === 0) type = BLOCK.GRASS;
        else if (depth <= 3) type = BLOCK.DIRT;
        place(x, y, z, type, depth);
      }
    }
  }

  plantTrees(place, heights, rng, seed);

  const centerTop = heights.get('0,0') ?? surfaceHeight(0, 0, seed);
  const spawn = { x: 0.5, y: centerTop + 1, z: 0.5 };

  return { blocks, lookup, spawn, radius: ISLAND_RADIUS, seed };
}

// Trees stand on the grass, clear of the spawn point and of each other.
function plantTrees(place, heights, rng, seed) {
  const spots = [];
  const wanted = 5;
  let attempts = 0;

  while (spots.length < wanted && attempts < 200) {
    attempts += 1;
    const angle = rng() * Math.PI * 2;
    const distance = 5.5 + rng() * 6.5;
    const x = Math.round(Math.cos(angle) * distance);
    const z = Math.round(Math.sin(angle) * distance);
    const top = heights.get(`${x},${z}`);
    if (top === undefined) continue;
    if (spots.some((spot) => Math.hypot(spot.x - x, spot.z - z) < 4.5)) continue;
    spots.push({ x, z, top });
  }

  for (const spot of spots) {
    const height = 4 + Math.floor(rng() * 3); // 4 to 6 trunk blocks
    for (let i = 1; i <= height; i += 1) {
      place(spot.x, spot.top + i, spot.z, BLOCK.WOOD);
    }

    // A roundish crown: an ellipsoid around the top of the trunk, with a few blocks
    // flicked off the surface so it is leafy rather than a solid ball.
    const crownY = spot.top + height;
    for (let dx = -2; dx <= 2; dx += 1) {
      for (let dz = -2; dz <= 2; dz += 1) {
        for (let dy = -2; dy <= 2; dy += 1) {
          const distance = Math.sqrt((dx / 2.15) ** 2 + (dz / 2.15) ** 2 + (dy / 2.1) ** 2);
          if (distance > 1) continue;
          if (distance > 0.6 && valueNoise2(spot.x + dx * 3, spot.z + dz * 3, seed) < 0.34) continue;
          place(spot.x + dx, crownY + dy, spot.z + dz, BLOCK.LEAVES);
        }
      }
    }
  }
}
