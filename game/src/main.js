// Entry point: build the sky, island, clouds, player, input and HUD, then run the frame loop.
// The title screen holds the run until Play is pressed; after that left click mines the block
// under the crosshair, right click places the selected block, and the number keys 1-6 choose what
// gets placed. Everything is served from this folder; no network.
//
// The twist: the island hangs above the clouds and its height is a budget. Mining a block lifts it,
// placing one weighs it down, and it drifts slowly downwards on its own. Reach the cloud line and
// the run is lost; dig out all twelve sunstones and it is won.

import * as THREE from '../vendor/three.module.min.js';
import { BLOCK, BLOCK_INFO, PICKABLE } from './blocks.js';
import { Clouds } from './clouds.js';
import { Hud } from './hud.js';
import { Input } from './input.js';
import { generateIsland } from './island.js';
import { Player } from './player.js';
import { Sfx } from './sfx.js';
import { Sky } from './sky.js';
import { World } from './world.js';

const PHASE = Object.freeze({ PLAYING: 'playing', WON: 'won', LOST: 'lost' });

const REACH = 6; // how far the crosshair can pick a block
const REPEAT_SECONDS = 0.2; // mining / placing while the button is held

// Island buoyancy. One unit of block mass lifts or drops the island by LIFT_PER_MASS blocks; the
// island also loses SINK_DRIFT blocks a second on its own, faster the more overloaded it is.
const LIFT_PER_MASS = 0.15;
const SINK_DRIFT = 0.09; // blocks per second with a load at its starting weight
const STRAIN_SINK = 5; // extra drift multiplier once the island is at its weight limit
const ISLAND_EASE = 3; // how quickly the island moves to a new height (higher = snappier)
const WARNING_FRACTION = 0.25; // gauge fraction at which the meter flashes and the alarm sounds
const WARNING_INTERVAL = 1.15; // seconds between alarm tones

const canvas = document.getElementById('game');
const params = new URLSearchParams(location.search);

const seedArgument = Number(params.get('seed'));
const seed = Number.isFinite(seedArgument) && seedArgument > 0 ? seedArgument : 20261128;
const sceneName = params.get('scene'); // only used to stage screenshots, see shots.js

const sky = new Sky(canvas);
const island = generateIsland(seed);
const world = new World(island, sky.scene);
const clouds = new Clouds(sky.scene, world.bounds.min.y, seed);
const player = new Player(island.spawn);
const input = new Input(canvas);
const hud = new Hud();
const sfx = new Sfx();

const ISLAND_FLOOR = world.bounds.min.y;
const START_ALTITUDE = Math.max(1, ISLAND_FLOOR - 0.5 - clouds.cloudLine);
const START_WEIGHT = world.weight;
const MAX_ALTITUDE = START_ALTITUDE * 2.2;
const GAUGE_CEILING = START_ALTITUDE * 1.5;
const DANGER_ALTITUDE = START_ALTITUDE * WARNING_FRACTION;

let selectedType = PICKABLE[0];
let sunstonesFound = 0;
let phase = PHASE.PLAYING;
let started = false;
let elapsed = 0;
let altitude = START_ALTITUDE;
let altitudeGoal = START_ALTITUDE;
let mineCooldown = 0;
let placeCooldown = 0;
let hudTimer = 0;
let warningTimer = 0;
let warningOn = false;
let warningShown = false;

hud.setSelected(selectedType);
input.onLockChange = (locked) => hud.setLocked(locked);

const title = document.getElementById('title');
const playButton = document.querySelector('[data-play]');

// The title screen holds the island at its starting height until the player is ready. Play is the
// first user gesture, so it is also where audio is unlocked.
function startRun() {
  if (started) return;
  started = true;
  document.body.classList.remove('is-title');
  if (title) title.hidden = true;
  sfx.unlock();
  player.applyToCamera(sky.camera);
  if (phase === PHASE.PLAYING) input.lock();
}

playButton?.addEventListener('click', startRun);
window.addEventListener('keydown', (event) => {
  if (!started && (event.code === 'Enter' || event.code === 'NumpadEnter')) startRun();
});

canvas.addEventListener('click', () => {
  if (!started) return;
  sfx.unlock();
  if (phase === PHASE.PLAYING) input.lock();
});

// A wide look at the island behind the title card, until the run begins.
function showMenuCamera() {
  sky.camera.position.set(-30, 4, -34);
  sky.camera.lookAt(0, 13, 0);
}

document.querySelector('[data-restart]')?.addEventListener('click', () => location.reload());

const aimOrigin = sky.camera.position; // applyToCamera keeps this at eye level
const aimDirection = new THREE.Vector3();

// Falls forever once you walk off the rim; put the player back on the grass.
const VOID_Y = world.bounds.min.y - 40;

function liftIsland(mass) {
  altitudeGoal = Math.min(MAX_ALTITUDE, altitudeGoal + mass * LIFT_PER_MASS);
}

function weighDownIsland(mass) {
  altitudeGoal = Math.max(-2, altitudeGoal - mass * LIFT_PER_MASS);
}

function mineAtAim() {
  if (phase !== PHASE.PLAYING) return null;

  const hit = world.raycast(aimOrigin, aimDirection, REACH);
  if (!hit) return null;

  const removed = world.removeBlock(hit.x, hit.y, hit.z);
  if (!removed) return null;

  sfx.mine();

  // Anything taken out of the island makes it lighter, so it rises.
  liftIsland(BLOCK_INFO[removed.type]?.mass ?? 1);

  if (removed.type === BLOCK.SUNSTONE) {
    sunstonesFound += 1;
    sfx.sunstone();
    if (sunstonesFound >= world.sunstoneTotal) {
      endRun(PHASE.WON);
    } else {
      hud.flash(`Sunstone recovered — ${sunstonesFound} of ${world.sunstoneTotal}`, 1.5);
    }
  }
  return removed;
}

function placeAtAim() {
  if (phase !== PHASE.PLAYING) return false;

  const hit = world.raycast(aimOrigin, aimDirection, REACH);
  if (!hit) return false;

  const x = hit.x + hit.normal.x;
  const y = hit.y + hit.normal.y;
  const z = hit.z + hit.normal.z;

  if (world.isSolid(x, y, z)) return false;
  if (player.overlapsBlock(x, y, z)) {
    hud.flash('No room to build there', 1.2);
    return false;
  }
  if (!world.canCarry(selectedType)) {
    hud.flash('Island at capacity — mine something first', 1.6);
    return false;
  }

  const placed = world.addBlock(x, y, z, selectedType);
  if (placed) {
    weighDownIsland(BLOCK_INFO[selectedType]?.mass ?? 1);
    sfx.place();
  }
  return placed;
}

function altitudeAboveClouds() {
  return Math.max(0, world.bounds.min.y - 0.5 - clouds.cloudLine);
}

function endRun(outcome) {
  if (phase !== PHASE.PLAYING) return;
  phase = outcome;
  input.unlock();
  hud.setWarning(false);
  warningOn = false;
  refreshHud(true); // make sure the panel behind the ending shows the final tally
  hud.showEnd({
    outcome,
    sunstones: sunstonesFound,
    sunstoneTotal: world.sunstoneTotal,
    seconds: elapsed,
  });
}

function refreshHud(force = false) {
  if (!force) {
    hudTimer += 1;
    if (hudTimer < 5) return;
  }
  hudTimer = 0;
  hud.update({
    altitude: altitudeAboveClouds(),
    ceiling: GAUGE_CEILING,
    weight: world.weight,
    capacity: world.capacity,
    sunstones: sunstonesFound,
    sunstoneTotal: world.sunstoneTotal,
  });
}

function updateIsland(dt) {
  const strain = Math.max(0, world.weight / START_WEIGHT - 1);
  altitudeGoal = Math.max(
    -2,
    altitudeGoal - SINK_DRIFT * (1 + strain * STRAIN_SINK) * dt,
  );
  altitude += (altitudeGoal - altitude) * Math.min(1, dt * ISLAND_EASE);
  clouds.followAltitude(altitude, ISLAND_FLOOR);

  const low = altitude <= DANGER_ALTITUDE;
  if (low !== warningOn) {
    warningOn = low;
    hud.setWarning(low);
    if (low && !warningShown && phase === PHASE.PLAYING) {
      warningShown = true;
      hud.flash('The clouds are rising — mine blocks to lift the island', 3);
    }
  }

  if (low) {
    warningTimer -= dt;
    if (warningTimer <= 0) {
      warningTimer = WARNING_INTERVAL;
      sfx.warning();
    }
  } else {
    warningTimer = 0;
  }

  if (phase === PHASE.PLAYING && altitude <= 0) {
    altitude = 0;
    altitudeGoal = 0;
    clouds.followAltitude(altitude, ISLAND_FLOOR);
    endRun(PHASE.LOST);
  }
}

refreshHud(true);

const state = {
  seed,
  island,
  world,
  clouds,
  player,
  input,
  hud,
  sfx,
  sky,
  camera: sky.camera,
  startAltitude: START_ALTITUDE,
  dangerAltitude: DANGER_ALTITUDE,
  gaugeCeiling: GAUGE_CEILING,
  mine: mineAtAim,
  place: placeAtAim,
  endRun,
  start: startRun,
  get started() {
    return started;
  },
  get selectedType() {
    return selectedType;
  },
  get sunstonesFound() {
    return sunstonesFound;
  },
  get altitude() {
    return altitude;
  },
  get phase() {
    return phase;
  },
  get elapsed() {
    return elapsed;
  },
  setAltitude(value) {
    altitude = value;
    altitudeGoal = value;
    clouds.followAltitude(altitude, ISLAND_FLOOR);
  },
  frames: 0,
  ready: false,
};
window.__skyhold = state;

// Staged stills for the screenshots: ?scene=title|cave|bridge|warning. This is the only extra
// code path and it is not reached in a normal run.
let shot = null;
if (sceneName) {
  const { arrangeShot } = await import('./shots.js');
  shot = arrangeShot(sceneName, state);
  window.__shotScene = sceneName;
} else if (!started) {
  showMenuCamera();
}

let lastFrame = performance.now();

function frame(now) {
  const dt = Math.min((now - lastFrame) / 1000, 0.05);
  lastFrame = now;

  if (shot) {
    shot();
  } else if (started && phase === PHASE.PLAYING) {
    elapsed += dt;

    // Hotbar: the latest number key wins.
    let slot = input.takeSlot();
    while (slot !== null) {
      if (slot >= 0 && slot < PICKABLE.length) {
        selectedType = PICKABLE[slot];
        hud.setSelected(selectedType);
      }
      slot = input.takeSlot();
    }

    player.update(dt, input, world);
    if (player.position.y < VOID_Y) player.respawn();
    player.applyToCamera(sky.camera);

    mineCooldown = Math.max(0, mineCooldown - dt);
    placeCooldown = Math.max(0, placeCooldown - dt);

    if (input.locked) {
      sky.camera.getWorldDirection(aimDirection);

      for (const button of input.takeClicks()) {
        if (button === 0) {
          mineAtAim();
          mineCooldown = REPEAT_SECONDS;
        } else if (button === 2) {
          placeAtAim();
          placeCooldown = REPEAT_SECONDS;
        }
      }

      if (input.isButtonDown(0) && mineCooldown === 0) {
        mineAtAim();
        mineCooldown = REPEAT_SECONDS;
      }
      if (input.isButtonDown(2) && placeCooldown === 0) {
        placeAtAim();
        placeCooldown = REPEAT_SECONDS;
      }
    }

    if (phase === PHASE.PLAYING) updateIsland(dt);
    refreshHud();
  } else {
    input.takeClicks();
    input.takeSlot();
    if (!started) showMenuCamera();
  }

  clouds.update(dt);
  sky.render();

  state.frames += 1;
  if (!state.ready) {
    state.ready = true;
    window.__shotReady = true;
  }
  requestAnimationFrame(frame);
}

requestAnimationFrame(frame);
