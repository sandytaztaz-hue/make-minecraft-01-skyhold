// Fat white clouds drifting well below the island. Each cluster is a handful of boxes that share
// one wind speed; when a cluster sails out of the field it wraps around to the far side. The
// average altitude of the clusters is published as `cloudLine`, which the HUD measures against.

import * as THREE from '../vendor/three.module.min.js';
import { makeRng } from './random.js';

const WIND_SPEED = 1.1; // blocks per second
const FIELD = 280; // clusters wrap inside +/- FIELD on the x axis
const CLUSTER_COUNT = 13;

export class Clouds {
  constructor(scene, islandFloorY, seed = 7) {
    const rng = makeRng(seed ^ 0x51ed270b);
    const puffs = [];
    let altitudeSum = 0;

    for (let i = 0; i < CLUSTER_COUNT; i += 1) {
      // Clusters are spaced around a rough ring, in two layers, so the sky keeps open gaps.
      const angle = (i / CLUSTER_COUNT) * Math.PI * 2 + rng() * 0.7;
      const distance = 45 + rng() * (FIELD - 70);
      const altitude = islandFloorY - (i % 3 === 0 ? 22 + rng() * 8 : 34 + rng() * 22);
      altitudeSum += altitude;

      const cluster = {
        x: Math.cos(angle) * distance,
        y: altitude,
        z: Math.sin(angle) * distance,
        speed: WIND_SPEED * (0.5 + rng() * 0.9),
        scale: 0.75 + rng() * 0.8,
      };

      const pieces = 4 + Math.floor(rng() * 4);
      for (let p = 0; p < pieces; p += 1) {
        puffs.push({
          x: cluster.x + (rng() - 0.5) * 20 * cluster.scale,
          y: cluster.y + (rng() - 0.5) * 3,
          z: cluster.z + (rng() - 0.5) * 13 * cluster.scale,
          sx: (9 + rng() * 13) * cluster.scale,
          sy: (2 + rng() * 2.2) * cluster.scale,
          sz: (7 + rng() * 10) * cluster.scale,
          yaw: (rng() - 0.5) * 0.7,
          speed: cluster.speed,
        });
      }
    }

    this.cloudLine = altitudeSum / CLUSTER_COUNT;

    // Rounded low-poly puffs read as cloud rather than as flat slabs when seen from above.
    const geometry = new THREE.SphereGeometry(0.62, 7, 5);
    const material = new THREE.MeshLambertMaterial({
      color: 0xfffaf0,
      transparent: true,
      opacity: 0.94,
    });

    this.mesh = new THREE.InstancedMesh(geometry, material, puffs.length);
    this.mesh.name = 'clouds';
    this.mesh.frustumCulled = false;

    this.puffs = puffs;
    this.matrix = new THREE.Matrix4();
    this.rotation = new THREE.Quaternion();
    this.up = new THREE.Vector3(0, 1, 0);
    this.offset = new THREE.Vector3();
    this.dimensions = new THREE.Vector3();

    const shade = new THREE.Color();
    puffs.forEach((puff, index) => {
      this.writePuff(index, puff);
      const brightness = 0.92 + rng() * 0.08;
      shade.setRGB(brightness, brightness, Math.min(1, brightness + 0.03));
      this.mesh.setColorAt(index, shade);
    });

    this.mesh.instanceMatrix.needsUpdate = true;
    if (this.mesh.instanceColor) this.mesh.instanceColor.needsUpdate = true;
    scene.add(this.mesh);
  }

  // Hold the deck a fixed distance below the island floor. The island itself never moves in world
  // space — the clouds rise to meet it instead — so the voxel grid, the player and every collision
  // answer keep their coordinates while the gap still closes.
  followAltitude(altitude, islandFloorY) {
    const line = islandFloorY - 0.5 - altitude;
    const delta = line - this.cloudLine;
    if (delta === 0) return;
    this.cloudLine = line;
    for (const puff of this.puffs) puff.y += delta;
  }

  writePuff(index, puff) {
    this.offset.set(puff.x, puff.y, puff.z);
    this.dimensions.set(puff.sx, puff.sy, puff.sz);
    this.rotation.setFromAxisAngle(this.up, puff.yaw);
    this.matrix.compose(this.offset, this.rotation, this.dimensions);
    this.mesh.setMatrixAt(index, this.matrix);
  }

  update(dt) {
    for (let i = 0; i < this.puffs.length; i += 1) {
      const puff = this.puffs[i];
      puff.x += puff.speed * dt;
      if (puff.x > FIELD) puff.x -= FIELD * 2;
      this.writePuff(i, puff);
    }
    this.mesh.instanceMatrix.needsUpdate = true;
  }
}
