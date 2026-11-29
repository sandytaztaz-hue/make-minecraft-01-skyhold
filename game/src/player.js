// First-person player body: gravity, walking, jumping, mouse look and collision against voxels.
// Movement is resolved one axis at a time and backed off to the last clear fraction of a step, so
// sliding along a wall works instead of catching on it. A single block-high ledge is stepped up.

import * as THREE from '../vendor/three.module.min.js';

const GRAVITY = 26;
const JUMP_SPEED = 8.6;
const WALK_SPEED = 4.8;
const GROUND_ACCEL = 46;
const AIR_ACCEL = 14;
const FALL_CAP = 24;
const LOOK_RADIANS_PER_PIXEL = 0.0022;
const HALF_WIDTH = 0.3;
const BODY_HEIGHT = 1.8;
export const EYE_HEIGHT = 1.62;
const STEP_UP = 1.02;
const SUBSTEP = 0.2;
const SKIN = 1e-4;

export class Player {
  constructor(spawn) {
    this.spawn = { ...spawn };
    this.position = new THREE.Vector3(spawn.x, spawn.y, spawn.z);
    this.velocity = new THREE.Vector3();
    this.yaw = 0;
    this.pitch = -0.1;
    this.onGround = false;
  }

  respawn() {
    this.position.set(this.spawn.x, this.spawn.y, this.spawn.z);
    this.velocity.set(0, 0, 0);
    this.onGround = false;
  }

  update(dt, input, world) {
    const look = input.takeLook();
    this.yaw -= look.dx * LOOK_RADIANS_PER_PIXEL;
    this.pitch = clamp(this.pitch - look.dy * LOOK_RADIANS_PER_PIXEL, -1.52, 1.52);

    // WASD becomes a direction in the world, relative to where the player is facing.
    const forward = (input.isDown('KeyW') ? 1 : 0) - (input.isDown('KeyS') ? 1 : 0);
    const strafe = (input.isDown('KeyD') ? 1 : 0) - (input.isDown('KeyA') ? 1 : 0);
    const sin = Math.sin(this.yaw);
    const cos = Math.cos(this.yaw);
    let wishX = forward * -sin + strafe * cos;
    let wishZ = forward * -cos + strafe * -sin;
    const wishLength = Math.hypot(wishX, wishZ);
    if (wishLength > 1) {
      wishX /= wishLength;
      wishZ /= wishLength;
    }

    const grounded = this.onGround;
    const accel = (grounded ? GROUND_ACCEL : AIR_ACCEL) * dt;
    this.velocity.x += clamp(wishX * WALK_SPEED - this.velocity.x, -accel, accel);
    this.velocity.z += clamp(wishZ * WALK_SPEED - this.velocity.z, -accel, accel);

    if (grounded && input.isDown('Space')) {
      this.velocity.y = JUMP_SPEED;
    } else {
      this.velocity.y = Math.max(this.velocity.y - GRAVITY * dt, -FALL_CAP);
    }

    const stepX = this.velocity.x * dt;
    const stepZ = this.velocity.z * dt;

    this.stepUpIfNeeded(world, stepX, stepZ, grounded);
    this.onGround = false;
    this.moveAxis(world, 'x', stepX);
    this.moveAxis(world, 'z', stepZ);
    this.moveAxis(world, 'y', this.velocity.y * dt);
  }

  // If a one-block ledge blocks the horizontal move and there is headroom on top of it, climb it.
  stepUpIfNeeded(world, stepX, stepZ, grounded) {
    if (!grounded || Math.hypot(stepX, stepZ) < SKIN) return;
    const { position } = this;
    if (!this.collides(world, position.x + stepX, position.y, position.z + stepZ)) return;

    const lifted = position.y + STEP_UP;
    const clearHere = !this.collides(world, position.x, lifted, position.z);
    const clearAhead = !this.collides(world, position.x + stepX, lifted, position.z + stepZ);
    if (clearHere && clearAhead) position.y = lifted;
  }

  moveAxis(world, axis, amount) {
    if (amount === 0) return;
    const passes = Math.max(1, Math.ceil(Math.abs(amount) / SUBSTEP));
    const step = amount / passes;

    for (let pass = 0; pass < passes; pass += 1) {
      const before = this.position[axis];
      this.position[axis] = before + step;
      if (!this.collides(world, this.position.x, this.position.y, this.position.z)) continue;

      // Blocked: binary-search the furthest fraction of the step that is still clear.
      let clear = 0;
      let blocked = 1;
      for (let round = 0; round < 8; round += 1) {
        const mid = (clear + blocked) / 2;
        this.position[axis] = before + step * mid;
        if (this.collides(world, this.position.x, this.position.y, this.position.z)) blocked = mid;
        else clear = mid;
      }
      this.position[axis] = before + step * clear;

      if (axis === 'y') {
        if (amount < 0) this.onGround = true;
        this.velocity.y = 0;
      } else {
        this.velocity[axis] = 0;
      }
      return;
    }
  }

  // Does the player box overlap any solid voxel at this position?
  collides(world, x, y, z) {
    const minX = Math.floor(x - HALF_WIDTH + SKIN);
    const maxX = Math.floor(x + HALF_WIDTH - SKIN);
    const minY = Math.floor(y + SKIN);
    const maxY = Math.floor(y + BODY_HEIGHT - SKIN);
    const minZ = Math.floor(z - HALF_WIDTH + SKIN);
    const maxZ = Math.floor(z + HALF_WIDTH - SKIN);

    for (let bx = minX; bx <= maxX; bx += 1) {
      for (let by = minY; by <= maxY; by += 1) {
        for (let bz = minZ; bz <= maxZ; bz += 1) {
          if (world.isSolid(bx, by, bz)) return true;
        }
      }
    }
    return false;
  }

  // Would a block at this cell intersect the player's body? Used to refuse placing blocks inside
  // the player's own space.
  overlapsBlock(x, y, z) {
    const p = this.position;
    return (
      p.x + HALF_WIDTH > x &&
      p.x - HALF_WIDTH < x + 1 &&
      p.y + BODY_HEIGHT > y &&
      p.y < y + 1 &&
      p.z + HALF_WIDTH > z &&
      p.z - HALF_WIDTH < z + 1
    );
  }

  eyePosition(target = new THREE.Vector3()) {
    return target.set(this.position.x, this.position.y + EYE_HEIGHT, this.position.z);
  }

  lookDirection(target = new THREE.Vector3()) {
    const cosPitch = Math.cos(this.pitch);
    return target.set(
      -Math.sin(this.yaw) * cosPitch,
      Math.sin(this.pitch),
      -Math.cos(this.yaw) * cosPitch,
    );
  }

  applyToCamera(camera) {
    camera.position.set(this.position.x, this.position.y + EYE_HEIGHT, this.position.z);
    camera.rotation.set(this.pitch, this.yaw, 0);
  }
}

function clamp(value, min, max) {
  return Math.min(max, Math.max(min, value));
}
