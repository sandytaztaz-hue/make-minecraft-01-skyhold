// Turns the island's block data into the 3D world: one instanced mesh per block type and a
// fast solid-block lookup for the player's collision.

import * as THREE from '../vendor/three.module.min.js';
import { BLOCK, blockGeometry, blockKey, blockMaterial } from './blocks.js';

const TYPE_ORDER = [BLOCK.GRASS, BLOCK.DIRT, BLOCK.STONE, BLOCK.WOOD, BLOCK.LEAVES];

export class World {
  constructor(island, scene) {
    this.island = island;
    this.blocks = island.blocks;
    this.lookup = island.lookup;
    this.meshes = [];

    const grouped = new Map(TYPE_ORDER.map((type) => [type, []]));
    for (const block of this.blocks) {
      grouped.get(block.type)?.push(block);
    }

    const material = blockMaterial();
    for (const type of TYPE_ORDER) {
      const list = grouped.get(type);
      if (list.length === 0) continue;
      const mesh = new THREE.InstancedMesh(blockGeometry(type), material, list.length);
      mesh.name = `blocks-${type}`;
      // The island is small, so skip per-instance frustum maths and always draw it.
      mesh.frustumCulled = false;
      const matrix = new THREE.Matrix4();
      const tint = new THREE.Color();
      list.forEach((block, index) => {
        matrix.makeTranslation(block.x, block.y, block.z);
        mesh.setMatrixAt(index, matrix);
        const grain = 0.94 + ((block.x * 37 + block.z * 17 + block.y * 7) % 11) * 0.011;
        const occlusion = 1 - Math.min(block.depth * 0.014, 0.16);
        tint.setRGB(grain * occlusion, grain * occlusion, grain * occlusion);
        mesh.setColorAt(index, tint);
      });
      mesh.instanceMatrix.needsUpdate = true;
      if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
      scene.add(mesh);
      this.meshes.push(mesh);
    }

    this.bounds = this.computeBounds();
  }

  isSolid(x, y, z) {
    if (y < -40 || y > 80) return false;
    return this.lookup.has(blockKey(x, y, z));
  }

  computeBounds() {
    const box = new THREE.Box3();
    for (const block of this.blocks) box.expandByPoint(new THREE.Vector3(block.x, block.y, block.z));
    return box;
  }
}
