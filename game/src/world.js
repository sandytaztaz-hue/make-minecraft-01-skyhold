// The live voxel world: block data plus one instanced mesh per block kind. Blocks can be removed
// and added at runtime — only the mesh of the affected kind is rebuilt. Also answers the two
// questions the rest of the game asks: "is this cell solid?" and "what block am I aiming at?".

import * as THREE from '../vendor/three.module.min.js';
import { BLOCK, BLOCK_INFO, blockGeometry, blockKey, blockMaterial } from './blocks.js';

const ALL_TYPES = Object.values(BLOCK);
const CELL_FLOOR = -64;
const CELL_CEILING = 160;

function massOf(type) {
  return BLOCK_INFO[type]?.mass ?? 1;
}

export class World {
  constructor(island, scene) {
    this.scene = scene;
    this.blocks = island.lookup;
    this.sunstoneTotal = island.sunstoneTotal ?? 0;

    this.byType = new Map(ALL_TYPES.map((type) => [type, []]));
    for (const block of this.blocks.values()) {
      this.byType.get(block.type)?.push(block);
    }

    this.meshes = new Map();
    this.materials = new Map();
    for (const type of ALL_TYPES) this.buildMesh(type);

    this.weight = 0;
    for (const block of this.blocks.values()) this.weight += massOf(block.type);

    // Building room on top of the starting load. Once the bar fills, no more blocks can be placed.
    this.capacity = Math.round(this.weight * 1.25);

    this.bounds = this.computeBounds();
  }

  materialFor(type) {
    let material = this.materials.get(type);
    if (!material) {
      material = blockMaterial(type);
      this.materials.set(type, material);
    }
    return material;
  }

  // Rebuild the instanced mesh for one kind from its current block list.
  buildMesh(type) {
    const previous = this.meshes.get(type);
    if (previous) {
      this.scene.remove?.(previous);
      previous.geometry.dispose();
      this.meshes.delete(type);
    }

    const list = this.byType.get(type);
    if (!list || list.length === 0) return;

    const mesh = new THREE.InstancedMesh(blockGeometry(type), this.materialFor(type), list.length);
    mesh.name = `blocks-${type}`;
    mesh.frustumCulled = false;

    const matrix = new THREE.Matrix4();
    const tint = new THREE.Color();

    for (let i = 0; i < list.length; i += 1) {
      const block = list[i];
      matrix.makeTranslation(block.x, block.y, block.z);
      mesh.setMatrixAt(i, matrix);

      // A little per-block grain, and buried blocks sit slightly darker.
      const grain = 0.94 + ((block.x * 37 + block.z * 17 + block.y * 7) % 11) * 0.011;
      const sheltered = 1 - Math.min(block.depth * 0.014, 0.16);
      tint.setRGB(grain * sheltered, grain * sheltered, grain * sheltered);
      mesh.setColorAt(i, tint);
    }

    mesh.instanceMatrix.needsUpdate = true;
    if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
    this.scene.add(mesh);
    this.meshes.set(type, mesh);
  }

  typeAt(x, y, z) {
    return this.blocks.get(blockKey(x, y, z))?.type ?? 0;
  }

  isSolid(x, y, z) {
    if (y < CELL_FLOOR || y > CELL_CEILING) return false;
    return this.blocks.has(blockKey(x, y, z));
  }

  addBlock(x, y, z, type) {
    const key = blockKey(x, y, z);
    if (this.blocks.has(key)) return false;
    const list = this.byType.get(type);
    if (!list) return false;

    const block = { x, y, z, type, depth: 0 };
    this.blocks.set(key, block);
    list.push(block);
    this.weight += massOf(type);
    this.buildMesh(type);
    this.bounds = this.computeBounds();
    return true;
  }

  removeBlock(x, y, z) {
    const key = blockKey(x, y, z);
    const block = this.blocks.get(key);
    if (!block) return null;

    this.blocks.delete(key);
    const list = this.byType.get(block.type);
    if (list) {
      const index = list.indexOf(block);
      if (index !== -1) list.splice(index, 1);
    }
    this.weight -= massOf(block.type);
    this.buildMesh(block.type);
    this.bounds = this.computeBounds();
    return block;
  }

  // Am I allowed to add one more block of this kind? Used to refuse placement when the island is
  // already carrying its maximum load.
  canCarry(type) {
    return this.weight + massOf(type) <= this.capacity;
  }

  // Voxel ray march (Amanatides & Woo): step cell by cell from the eye along the look direction
  // and return the first solid block, with the face normal the ray crossed to enter it. The
  // normal is what tells a placement where the new block should go.
  raycast(origin, direction, reach = 6) {
    let x = Math.floor(origin.x);
    let y = Math.floor(origin.y);
    let z = Math.floor(origin.z);

    const stepX = Math.sign(direction.x);
    const stepY = Math.sign(direction.y);
    const stepZ = Math.sign(direction.z);

    const deltaX = direction.x === 0 ? Infinity : Math.abs(1 / direction.x);
    const deltaY = direction.y === 0 ? Infinity : Math.abs(1 / direction.y);
    const deltaZ = direction.z === 0 ? Infinity : Math.abs(1 / direction.z);

    let maxX = stepX === 0 ? Infinity : (stepX > 0 ? x + 1 - origin.x : origin.x - x) * deltaX;
    let maxY = stepY === 0 ? Infinity : (stepY > 0 ? y + 1 - origin.y : origin.y - y) * deltaY;
    let maxZ = stepZ === 0 ? Infinity : (stepZ > 0 ? z + 1 - origin.z : origin.z - z) * deltaZ;

    let normal = { x: 0, y: 0, z: 0 };
    let travelled = 0;

    while (travelled <= reach) {
      if (this.isSolid(x, y, z)) {
        return {
          x,
          y,
          z,
          type: this.typeAt(x, y, z),
          normal,
          distance: travelled,
        };
      }

      if (maxX <= maxY && maxX <= maxZ) {
        x += stepX;
        travelled = maxX;
        maxX += deltaX;
        normal = { x: -stepX, y: 0, z: 0 };
      } else if (maxY <= maxZ) {
        y += stepY;
        travelled = maxY;
        maxY += deltaY;
        normal = { x: 0, y: -stepY, z: 0 };
      } else {
        z += stepZ;
        travelled = maxZ;
        maxZ += deltaZ;
        normal = { x: 0, y: 0, z: -stepZ };
      }
    }

    return null;
  }

  computeBounds() {
    const box = new THREE.Box3();
    for (const block of this.blocks.values()) {
      box.expandByPoint(new THREE.Vector3(block.x, block.y, block.z));
    }
    return box;
  }
}
