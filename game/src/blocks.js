// The island's block vocabulary: type ids, a lookup key for the voxel map, colours and the
// unit-cube geometry for each type. Colours are baked in as vertex colours on one shared cube
// per type, so a single material and a single instanced mesh draw every block of that type.

import * as THREE from '../vendor/three.module.min.js';

export const BLOCK = Object.freeze({
  GRASS: 1,
  DIRT: 2,
  STONE: 3,
  WOOD: 4,
  LEAVES: 5,
});

export function blockKey(x, y, z) {
  return `${x},${y},${z}`;
}

// Side faces are split into rows so a grass block can carry a green band along its top edge
// and dirt below, instead of one smeared gradient over the whole face.
const CUBE = new THREE.BoxGeometry(1, 1, 1, 1, 8, 1);

function color(hex) {
  return new THREE.Color(hex);
}

// Paints a copy of the cube: top face one colour, bottom another, sides a third, and optionally
// a turf colour for the top rows of the sides (grass). TURF_BAND is the lowest side row that
// still belongs to the turf, as a fraction of the block height.
const TURF_BAND = 0.45;

function paintBlock({ top, side, bottom, turf = null, turfReach = TURF_BAND }) {
  const geometry = CUBE.clone();
  const positions = geometry.getAttribute('position');
  const colors = new Float32Array(positions.count * 3);

  const topColor = color(top);
  const sideColor = color(side);
  const bottomColor = color(bottom);
  const turfColor = turf ? color(turf) : null;

  for (let i = 0; i < positions.count; i += 1) {
    const y = positions.getY(i);
    let picked;
    if (y > 0.49) picked = topColor;
    else if (y < -0.49) picked = bottomColor;
    else if (turfColor && y + 0.5 >= turfReach) picked = turfColor;
    else picked = sideColor;

    colors[i * 3] = picked.r;
    colors[i * 3 + 1] = picked.g;
    colors[i * 3 + 2] = picked.b;
  }

  geometry.setAttribute('color', new THREE.BufferAttribute(colors, 3));
  return geometry;
}

const GEOMETRY = {
  [BLOCK.GRASS]: () =>
    paintBlock({
      top: '#6fb443',
      turf: '#6fb443',
      side: '#8a5c36',
      bottom: '#754b2a',
    }),
  [BLOCK.DIRT]: () => paintBlock({ top: '#8a5c36', side: '#845530', bottom: '#734728' }),
  [BLOCK.STONE]: () => paintBlock({ top: '#a5a8ae', side: '#969aa1', bottom: '#868a91' }),
  [BLOCK.WOOD]: () => paintBlock({ top: '#b38454', side: '#7d5531', bottom: '#6b4728' }),
  [BLOCK.LEAVES]: () => paintBlock({ top: '#56a843', side: '#4a9739', bottom: '#3f8531' }),
};

export function blockGeometry(type) {
  return GEOMETRY[type]();
}

// One material for every instanced block mesh: vertex colours carry the block palette, and
// per-instance colours vary each block slightly and darken the deeper ones.
export function blockMaterial() {
  return new THREE.MeshLambertMaterial({ vertexColors: true });
}
