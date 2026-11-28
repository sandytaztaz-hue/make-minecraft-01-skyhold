// The first-person player: a box the size of a person, gravity, walking, jumping, looking
// around, and collision against the voxel world. Movement is applied one axis at a time and
// backed off to the first blocked millimetre, so walls are slid along rather than stuck to.

import * as THREE from '../vendor/three.module.min.js';

const GRAVITY = 26;
const JUMP_SPEED = 8.6;
const WALK_SPEED = 4.8;
const GROUND_ACCEL = 46;
const AIR_ACCEL = 14;
const MAX_FALL_SPEED = 24;
const LOOK_SPEED = 0.0022; // radians per pixel of mouse movement
const HALF_WIDTH = 0.3;
const BODY_HEIGHT = 1.8;
const EYE_HEIGHT = 1.62;
const STEP_HEIGHT = 1.02; // block-sized rises are climbed without jumping
const MAX_STEP = 0.2; // longest move per collision pass, in blocks
const EPSILON = 1e-4;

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
    const look = input.consumeLook();
    this.yaw -= look.dx * LOOK_SPEED;
    this.pitch = clamp(this.pitch - look.dy * LOOK_SPEED, -1.52, 1.52);

    // Wish direction in the world, from WASD relative to where the player is looking.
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
      this.velocity.y = Math.max(this.velocity.y - GRAVITY * dt, -MAX_FALL_SPEED);
    }

    const stepX = this.velocity.x * dt;
    const stepZ = this.velocity.z * dt;

    this.tryStepUp(world, stepX, stepZ, grounded);
    this.onGround = false;
    this.moveAxis(world, 'x', stepX);
    this.moveAxis(world, 'z', stepZ);
    this.moveAxis(world, 'y', this.velocity.y * dt);
  }

  // A one-block ledge in the way is climbed: lift the player if the higher spot is clear.
  tryStepUp(world, stepX, stepZ, grounded) {
    if (!grounded || Math.hypot(stepX, stepZ) < EPSILON) return;
    const { position } = this;
    if (!this.collides(world, position.x + stepX, position.y, position.z + stepZ)) return;
    const lifted = position.y + STEP_HEIGHT;
    const highNow = !this.collides(world, position.x, lifted, position.z);
    const highAhead = !this.collides(world, position.x + stepX, lifted, position.z + stepZ);
    if (highNow && highAhead) position.y = lifted;
  }

  moveAxis(world, axis, amount) {
    if (amount === 0) return;
    const passes = Math.max(1, Math.ceil(Math.abs(amount) / MAX_STEP));
    const step = amount / passes;

    for (let i = 0; i < passes; i += 1) {
      const start = this.position[axis];
      this.position[axis] = start + step;
      if (!this.collides(world, this.position.x, this.position.y, this.position.z)) continue;

      // Blocked: settle on the furthest fraction of this step that stays clear.
      let clear = 0;
      let blocked = 1;
      for (let i2 = 0; i2 < 8; i2 += 1) {
        const mid = (clear + blocked) / 2;
        this.position[axis] = start + step * mid;
        if (this.collides(world, this.position.x, this.position.y, this.position.z)) blocked = mid;
        else clear = mid;
      }
      this.position[axis] = start + step * clear;

      if (axis === 'y') {
        if (amount < 0) this.onGround = true;
        this.velocity.y = 0;
      } else {
        this.velocity[axis] = 0;
      }
      return;
    }
  }

  collides(world, x, y, z) {
    const minX = Math.floor(x - HALF_WIDTH + EPSILON);
    const maxX = Math.floor(x + HALF_WIDTH - EPSILON);
    const minY = Math.floor(y + EPSILON);
    const maxY = Math.floor(y + BODY_HEIGHT - EPSILON);
    const minZ = Math.floor(z - HALF_WIDTH + EPSILON);
    const maxZ = Math.floor(z + HALF_WIDTH - EPSILON);

    for (let bx = minX; bx <= maxX; bx += 1) {
      for (let by = minY; by <= maxY; by += 1) {
        for (let bz = minZ; bz <= maxZ; bz += 1) {
          if (world.isSolid(bx, by, bz)) return true;
        }
      }
    }
    return false;
  }

  applyToCamera(camera) {
    camera.position.set(this.position.x, this.position.y + EYE_HEIGHT, this.position.z);
    camera.rotation.set(this.pitch, this.yaw, 0);
  }
}

function clamp(value, min, max) {
  return Math.min(max, Math.max(min, value));
}
