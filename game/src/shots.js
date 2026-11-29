// Staged stills for screenshots/: loaded only when the page is opened with ?scene=<name>.
// Each scene rearranges the live island, camera and HUD once, then returns a function the frame
// loop calls so the pose stays put while the clouds drift. Nothing here runs in a normal game.

import * as THREE from '../vendor/three.module.min.js';
import { BLOCK } from './blocks.js';

const BODY_TITLE = 'is-title';

function setBodyTitle(on) {
  document.body.classList.toggle(BODY_TITLE, on);
  const title = document.getElementById('title');
  if (title) title.hidden = !on;
}

function paintHud(state, { sunstones = state.sunstonesFound, warning = false } = {}) {
  state.hud.setLocked(true); // hides the "click to capture the mouse" hint in stills
  state.hud.update({
    altitude: state.altitude,
    ceiling: state.gaugeCeiling,
    weight: state.world.weight,
    capacity: state.world.capacity,
    sunstones,
    sunstoneTotal: state.world.sunstoneTotal,
  });
  state.hud.setWarning(warning);
}

// A still cannot show a flash, so the shot freezes the warning meter at full strength.
function freezeWarningPulse() {
  if (document.getElementById('shot-warning-style')) return;
  const style = document.createElement('style');
  style.id = 'shot-warning-style';
  style.textContent =
    '.altitude.is-low .altitude-fill, .altitude.is-low .altitude-readout strong { animation: none; opacity: 1; }';
  document.head.append(style);
}

function pose(state, eye, target) {
  state.camera.position.set(eye[0], eye[1], eye[2]);
  state.camera.lookAt(target[0], target[1], target[2]);
}

// Highest block in each column, so scenes can find the ground and the rim.
function surfaceHeights(island) {
  const heights = new Map();
  for (const block of island.blocks) {
    const key = `${block.x},${block.z}`;
    const current = heights.get(key);
    if (current === undefined || block.y > current) heights.set(key, block.y);
  }
  return heights;
}

function replaceBlock(world, x, y, z, type) {
  world.removeBlock(x, y, z);
  return world.addBlock(x, y, z, type);
}

// Every scene but the title sits at the default altitude unless it says otherwise.
function clearTitle(state) {
  setBodyTitle(false);
  paintHud(state);
}

function titleShot(state) {
  setBodyTitle(true);
  return () => pose(state, [-30, 4, -34], [0, 13, 0]);
}

// A pocket dug out of the rock around one buried sunstone, lit by two lanterns.
function caveShot(state) {
  clearTitle(state);
  const world = state.world;
  const gems = [...state.island.sunstones].sort((a, b) => a.y - b.y || a.x - b.x);
  const gem = gems[Math.floor(gems.length / 2)] ?? gems[0];

  for (let dx = -3; dx <= 3; dx += 1) {
    for (let dz = -3; dz <= 3; dz += 1) {
      for (let dy = 0; dy <= 2; dy += 1) {
        if (dx * dx + dz * dz > 9) continue;
        if (dx === 0 && dz === 0 && dy === 0) continue; // keep the sunstone itself
        world.removeBlock(gem.x + dx, gem.y + dy, gem.z + dz);
      }
    }
  }

  replaceBlock(world, gem.x - 2, gem.y, gem.z - 2, BLOCK.LANTERN);
  replaceBlock(world, gem.x + 2, gem.y, gem.z - 2, BLOCK.LANTERN);

  // Underground: pull the sky light down and let two lanterns plus a small lamp do the work.
  for (const child of state.sky.scene.children) {
    if (child.isHemisphereLight) child.intensity = 0.42;
    else if (child.isAmbientLight) child.intensity = 0.12;
    else if (child.isDirectionalLight) child.intensity = 0.55;
  }
  const lamp = new THREE.PointLight(0xffce7d, 12, 14, 2);
  lamp.position.set(gem.x + 0.5, gem.y + 1.5, gem.z + 0.5);
  state.sky.scene.add(lamp);

  const eye = [gem.x + 2.15, gem.y + 1.15, gem.z + 2.15];
  const target = [gem.x + 0.5, gem.y + 0.5, gem.z + 0.5];

  return () => {
    pose(state, eye, target);
    paintHud(state);
  };
}

// A light timber bridge running off the rim into open sky.
function bridgeShot(state) {
  clearTitle(state);
  const world = state.world;
  const heights = surfaceHeights(state.island);

  // Pick the highest rim row on the +z side of the island.
  let rim = { x: 0, z: 0, y: 0 };
  for (const [key, y] of heights) {
    const [x, z] = key.split(',').map(Number);
    if (z < 2 || z > 6) continue;
    if (x > rim.x || (x === rim.x && y > rim.y)) rim = { x, z, y };
  }

  const length = 8;
  for (let step = 1; step <= length; step += 1) {
    for (let wide = 0; wide < 2; wide += 1) {
      world.addBlock(rim.x + step, rim.y, rim.z + wide, BLOCK.WOOD);
    }
  }
  // A lantern post marks the far end of the span.
  world.addBlock(rim.x + length, rim.y + 1, rim.z, BLOCK.LANTERN);

  // Standing on the first planks, looking along the freshly laid span.
  const eye = [rim.x + 1.6, rim.y + 2.6, rim.z + 0.7];
  const target = [rim.x + 9, rim.y + 0.2, rim.z - 2.5];

  return () => {
    pose(state, eye, target);
    paintHud(state);
  };
}

// Low over the cloud deck: the altitude meter flashing in its danger band.
function warningShot(state) {
  clearTitle(state);
  const heights = surfaceHeights(state.island);

  let rim = { x: 0, z: 0, y: 0 };
  for (const [key, y] of heights) {
    const [x, z] = key.split(',').map(Number);
    if (x < 0) continue;
    if (x > rim.x || (x === rim.x && y > rim.y)) rim = { x, z, y };
  }

  state.setAltitude(state.dangerAltitude * 0.45);
  freezeWarningPulse();

  // Above and outside the rim: the island hangs in the cloud deck that has risen to meet it.
  const eye = [rim.x + 14, rim.y + 17, rim.z + 20];
  const target = [0, -8, 0];

  return () => {
    pose(state, eye, target);
    paintHud(state, { warning: true });
  };
}

const SCENES = {
  title: titleShot,
  cave: caveShot,
  bridge: bridgeShot,
  warning: warningShot,
};

export function arrangeShot(name, state) {
  document.getElementById('ending')?.setAttribute('hidden', '');
  const scene = SCENES[name];
  if (!scene) return () => {};
  return scene(state);
}
