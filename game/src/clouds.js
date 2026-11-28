// Drifting clouds, far below the island: flat clusters of white boxes on their own slow wind,
// each cloud wrapping around to the other side once it sails out of view.

import * as THREE from '../vendor/three.module.min.js';
import { makeRng } from './random.js';

const WIND = 1.1; // blocks per second
const FIELD = 280; // clouds wrap within +/- FIELD
const CLOUD_COUNT = 13;

export class Clouds {
  constructor(scene, islandFloorY, seed = 7) {
    const rng = makeRng(seed ^ 0x51ed270b);
    const puffs = [];

    for (let i = 0; i < CLOUD_COUNT; i += 1) {
      // Clusters sit apart from each other, in two rough layers, so the sky keeps its gaps.
      const angle = (i / CLOUD_COUNT) * Math.PI * 2 + rng() * 0.7;
      const distance = 45 + rng() * (FIELD - 70);
      const cloud = {
        x: Math.cos(angle) * distance,
        y: islandFloorY - (i % 3 === 0 ? 22 + rng() * 8 : 34 + rng() * 22),
        z: Math.sin(angle) * distance,
        speed: WIND * (0.5 + rng() * 0.9),
        scale: 0.75 + rng() * 0.8,
      };
      const pieces = 3 + Math.floor(rng() * 3);
      for (let p = 0; p < pieces; p += 1) {
        puffs.push({
          x: cloud.x + (rng() - 0.5) * 20 * cloud.scale,
          y: cloud.y + (rng() - 0.5) * 3,
          z: cloud.z + (rng() - 0.5) * 13 * cloud.scale,
          sx: (9 + rng() * 13) * cloud.scale,
          sy: (2 + rng() * 2.2) * cloud.scale,
          sz: (7 + rng() * 10) * cloud.scale,
          yaw: (rng() - 0.5) * 0.7,
          speed: cloud.speed,
        });
      }
    }

    const geometry = new THREE.BoxGeometry(1, 1, 1);
    const material = new THREE.MeshLambertMaterial({
      color: 0xffffff,
      transparent: true,
      opacity: 0.94,
    });
    this.mesh = new THREE.InstancedMesh(geometry, material, puffs.length);
    this.mesh.frustumCulled = false;
    this.mesh.name = 'clouds';

    this.puffs = puffs;
    this.matrix = new THREE.Matrix4();
    this.quaternion = new THREE.Quaternion();
    this.scale = new THREE.Vector3();
    this.position = new THREE.Vector3();
    this.axis = new THREE.Vector3(0, 1, 0);
    const tint = new THREE.Color();
    puffs.forEach((puff, index) => {
      this.writeMatrix(index, puff);
      const shade = 0.92 + rng() * 0.08;
      tint.setRGB(shade, shade, Math.min(1, shade + 0.03));
      this.mesh.setColorAt(index, tint);
    });
    this.mesh.instanceMatrix.needsUpdate = true;
    if (this.mesh.instanceColor) this.mesh.instanceColor.needsUpdate = true;
    scene.add(this.mesh);
  }

  writeMatrix(index, puff) {
    this.position.set(puff.x, puff.y, puff.z);
    this.scale.set(puff.sx, puff.sy, puff.sz);
    this.quaternion.setFromAxisAngle(this.axis, puff.yaw);
    this.matrix.compose(this.position, this.quaternion, this.scale);
    this.mesh.setMatrixAt(index, this.matrix);
  }

  update(dt) {
    let changed = false;
    for (let i = 0; i < this.puffs.length; i += 1) {
      const puff = this.puffs[i];
      puff.x += puff.speed * dt;
      if (puff.x > FIELD) puff.x -= FIELD * 2;
      this.writeMatrix(i, puff);
      changed = true;
    }
    if (changed) this.mesh.instanceMatrix.needsUpdate = true;
  }
}
