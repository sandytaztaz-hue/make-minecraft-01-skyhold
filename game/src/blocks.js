// Everything the game knows about a single block kind lives here: its numeric id, the name and
// colour the HUD shows, how much it weighs on the island, and the little coloured cube geometry
// it is drawn with. Vertex colours are baked into one cube per kind, so every block of that kind
// can be drawn by a single instanced mesh sharing one material.

import * as THREE from '../vendor/three.module.min.js';

export const BLOCK = Object.freeze({
  GRASS: 1,
  DIRT: 2,
  STONE: 3,
  WOOD: 4,
  LEAVES: 5,
  LANTERN: 6,
  SUNSTONE: 7,
});

// HUD name, swatch colour and the load each block adds to the floating island.
export const BLOCK_INFO = Object.freeze({
  [BLOCK.GRASS]: { name: 'Grass', swatch: '#7ccf8a', mass: 1 },
  [BLOCK.DIRT]: { name: 'Dirt', swatch: '#c98a5a', mass: 1.2 },
  [BLOCK.STONE]: { name: 'Stone', swatch: '#a7b0d6', mass: 2.4 },
  [BLOCK.WOOD]: { name: 'Wood', swatch: '#e8b878', mass: 1.6 },
  [BLOCK.LEAVES]: { name: 'Leaves', swatch: '#aecb5e', mass: 0.25 },
  [BLOCK.LANTERN]: { name: 'Lantern', swatch: '#ffc36e', mass: 0.9 },
  [BLOCK.SUNSTONE]: { name: 'Sunstone', swatch: '#ffcf46', mass: 3.5 },
});

// The six kinds the player can place, in hotbar order (keys 1 through 6).
export const PICKABLE = Object.freeze([
  BLOCK.GRASS,
  BLOCK.DIRT,
  BLOCK.STONE,
  BLOCK.WOOD,
  BLOCK.LEAVES,
  BLOCK.LANTERN,
]);

export function blockKey(x, y, z) {
  return x + ',' + y + ',' + z;
}

// The base cube is subdivided vertically so side faces have enough rows to carry a grass turf
// band at the top instead of one flat smear of colour down the whole side.
const TEMPLATE = new THREE.BoxGeometry(1, 1, 1, 1, 8, 1);
const TURF_FROM = 0.45; // fraction of the side height that belongs to the turf, from the top

// Clone the template and paint each vertex: lid on top, base underneath, walls between, and an
// optional turf colour over the upper part of the walls.
function tintedCube({ lid, wall, base, turf = null }) {
  const geometry = TEMPLATE.clone();
  const position = geometry.getAttribute('position');
  const colors = new Float32Array(position.count * 3);

  const lidColor = new THREE.Color(lid);
  const wallColor = new THREE.Color(wall);
  const baseColor = new THREE.Color(base);
  const turfColor = turf === null ? null : new THREE.Color(turf);

  for (let i = 0; i < position.count; i += 1) {
    const height = position.getY(i);
    let picked;
    if (height > 0.49) picked = lidColor;
    else if (height < -0.49) picked = baseColor;
    else if (turfColor !== null && height + 0.5 >= TURF_FROM) picked = turfColor;
    else picked = wallColor;

    colors[i * 3] = picked.r;
    colors[i * 3 + 1] = picked.g;
    colors[i * 3 + 2] = picked.b;
  }

  geometry.setAttribute('color', new THREE.BufferAttribute(colors, 3));
  return geometry;
}

// SKYHOLD's own palette: mint turf over terracotta clay, cool periwinkle rock, honey timber and
// sunlit lime leaves. Warm and bright, and deliberately unlike any other block game.
const PALETTES = {
  [BLOCK.GRASS]: { lid: '#7ccf8a', turf: '#7ccf8a', wall: '#c98a5a', base: '#a86c44' },
  [BLOCK.DIRT]: { lid: '#c98a5a', wall: '#bf7d4d', base: '#a5663d' },
  [BLOCK.STONE]: { lid: '#a7b0d6', wall: '#98a1c8', base: '#8790b4' },
  [BLOCK.WOOD]: { lid: '#e8b878', wall: '#c98a4c', base: '#ad7038' },
  [BLOCK.LEAVES]: { lid: '#b9d76a', wall: '#a6c95a', base: '#8fae45' },
  [BLOCK.LANTERN]: { lid: '#fff2c6', wall: '#ffc36e', base: '#e89a3f' },
  [BLOCK.SUNSTONE]: { lid: '#fff8c9', wall: '#ffcf46', base: '#e3a01c' },
};

export function blockGeometry(type) {
  return tintedCube(PALETTES[type] ?? PALETTES[BLOCK.STONE]);
}

// Shared material per kind. Lanterns and sunstones get a little self-illumination so they read as
// light sources even when they sit in a dark hollow.
export function blockMaterial(type) {
  if (type === BLOCK.LANTERN) {
    return new THREE.MeshLambertMaterial({
      vertexColors: true,
      emissive: new THREE.Color(0x8a5a12),
    });
  }
  if (type === BLOCK.SUNSTONE) {
    return new THREE.MeshLambertMaterial({
      vertexColors: true,
      emissive: new THREE.Color(0x9a6a00),
    });
  }
  return new THREE.MeshLambertMaterial({ vertexColors: true });
}
